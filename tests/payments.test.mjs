import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';

test('Payments REST, access control, idempotency, discovery and durable recovery', { timeout: 120000 }, async () => {
  const source = resolve(process.env.PAYMENTS_SOURCE_DIR || '.');
  const image = process.env.TEST_CONTAINER_IMAGE;
  const version = process.env.PAYMENTS_LAB || 'lab6';
  const messaging = !['lab2', 'lab3'].includes(version);
  const discovery = ['lab5', 'lab6'].includes(version);
  const key = randomBytes(32).toString('hex');
  const directory = mkdtempSync(join(tmpdir(), 'msoa-payments-'));
  const name = 'msoa-payments-test-' + randomUUID().slice(0, 8);
  const volume = name + '-data';
  const results = [];
  let child, logs = '', paymentUrl;
  let registered;
  const orders = new Map([
    ['order-one', { id: 'order-one', userId: 'alice', total: 249.5 }],
    ['order-cash', { id: 'order-cash', userId: 'alice', total: 30 }],
    ['order-bob', { id: 'order-bob', userId: 'bob', total: 10 }],
  ].map(([id, order]) => [id, { ...order, customer: { name: 'Test', address: '12 Test Street', city: 'Casablanca' }, status: 'PENDING_PAYMENT' }]));

  // HTTP fixtures exercise Payments independently; full real-service coverage is in test:compose.
  const fixture = createServer(async (req, res) => {
    try {
      res.setHeader('Content-Type', 'application/json');
      let raw = ''; for await (const chunk of req) raw += chunk;
      const body = raw ? JSON.parse(raw) : {};
      if (req.url === '/api/auth/me') {
        const user = { 'Bearer alice-token': 'alice', 'Bearer bob-token': 'bob' }[req.headers.authorization];
        res.statusCode = user ? 200 : 401;
        return res.end(JSON.stringify(user ? { id: user, role: 'CUSTOMER' } : { message: 'Invalid token' }));
      }
      if (req.headers['x-internal-key'] !== key) { res.statusCode = 403; return res.end('{}'); }
      if (req.url.startsWith('/registry/services')) {
        if (req.method === 'POST') registered = body;
        res.statusCode = req.method === 'POST' ? 201 : 200;
        return res.end(JSON.stringify({ leaseMs: 9000 }));
      }
      const match = /^\/api\/orders\/([^/]+)$/.exec(req.url);
      if (match) {
        const order = orders.get(match[1]); res.statusCode = order ? 200 : 404;
        return res.end(JSON.stringify(order || { message: 'Order not found' }));
      }
      const action = /^\/internal\/orders\/([^/]+)\/action$/.exec(req.url);
      if (action) {
        assert.equal(body.action, 'PAY');
        const response = await fetch(paymentUrl + '/internal/payments/' + action[1] + '/capture', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Internal-Key': key, Connection: 'close' },
          body: JSON.stringify({ order: orders.get(action[1]), method: body.method }),
        });
        res.statusCode = response.status; return res.end(await response.text());
      }
      res.statusCode = 404; res.end('{}');
    } catch { res.statusCode = 500; res.end('{}'); }
  });
  fixture.listen(0, '0.0.0.0'); await once(fixture, 'listening');
  const fixturePort = fixture.address().port;
  const reservation = createServer(); reservation.listen(0, '127.0.0.1'); await once(reservation, 'listening');
  const port = reservation.address().port; await new Promise(r => reservation.close(r));
  paymentUrl = `http://127.0.0.1:${port}`;
  const upstream = `http://${image ? 'host.docker.internal' : '127.0.0.1'}:${fixturePort}`;
  const env = { INTERNAL_KEY: key, HOST: '0.0.0.0', PORT: String(port), LAB4: '1',
    AUTH_URL: upstream, ORDERS_URL: upstream, REGISTRY_URL: discovery ? upstream : '',
    GATEWAY_INTERNAL_URL: '', INSTANCE_ID: 'payments-test', ADVERTISE_HOST: 'payments',
    RABBITMQ_URL: 'amqp://127.0.0.1:1', KAFKA_BROKERS: '127.0.0.1:1', DATA_DIR: directory };

  async function request(path, { body, token = 'alice-token', internal = false, status = 200, method } = {}) {
    const response = await fetch(paymentUrl + path, {
      method: method || (body === undefined ? 'GET' : 'POST'),
      headers: { 'Content-Type': 'application/json', Connection: 'close', ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(internal ? { 'X-Internal-Key': key } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(8000),
    });
    const data = await response.json(); assert.equal(response.status, status, JSON.stringify(data)); return data;
  }
  async function until(fn) {
    let last;
    for (let i = 0; i < 100; i++) { try { return await fn(); } catch (error) { last = error; } await delay(150); }
    throw new Error('Service did not become ready: ' + logs.slice(-2000), { cause: last });
  }
  async function start() {
    if (image) {
      const args = ['run', '-d', '--name', name, '--add-host=host.docker.internal:host-gateway',
        '-p', `127.0.0.1:${port}:8085`, '-v', volume + ':/app/data'];
      for (const [k, v] of Object.entries({ ...env, PORT: '8085', DATA_DIR: '/app/data' })) args.push('-e', `${k}=${v}`);
      args.push(image); execFileSync('docker', args, { stdio: 'pipe' });
    } else {
      child = spawn(process.execPath, ['backend/services/payments/index.mjs'], { cwd: source,
        env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
      child.stdout.on('data', data => { logs += data; }); child.stderr.on('data', data => { logs += data; });
    }
    await until(async () => assert.equal((await request('/health', { token: null })).service, 'payments'));
  }
  async function stop() {
    if (image) { execFileSync('docker', ['rm', '-f', name], { stdio: 'pipe' }); }
    else if (child?.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit'); child.kill(); await exited;
    }
  }
  function inspect() {
    const sql = 'SELECT transport, COUNT(*) AS count FROM outbox GROUP BY transport ORDER BY transport';
    if (image) {
      const script = `const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync('/app/data/payments.sqlite',{readOnly:true});console.log(JSON.stringify(d.prepare(${JSON.stringify(sql)}).all()));d.close()`;
      return JSON.parse(execFileSync('docker', ['exec', name, 'node', '-e', script], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
    }
    const db = new DatabaseSync(join(directory, 'payments.sqlite'), { readOnly: true });
    try { return JSON.parse(JSON.stringify(db.prepare(sql).all())); } finally { db.close(); }
  }
  function pass(label) { results.push({ test: label, status: 'PASS' }); console.log('PASS', label); }

  try {
    await start(); pass('Independent health endpoint');
    if (discovery) {
      await until(() => assert.equal(registered?.host, 'payments'));
      assert.equal(registered.name, 'payments'); pass('Service discovery advertises a container DNS name');
    }
    await request('/api/payments', { token: null, status: 401 });
    await request('/api/payments', { token: 'invalid', status: 401 });
    await request('/internal/payments/order-one/capture', { token: null, body: {}, status: 403 });
    pass('Public authentication and private capture protection');
    await request('/api/payments', { body: { orderId: 'order-one', method: 'BITCOIN' }, status: 400 });
    await request('/api/payments', { body: { orderId: 'order-bob', method: 'CARD' }, status: 403 });
    await request('/api/payments/order/order-bob', { status: 403 });
    await request('/api/payments/order/order-one', { status: 404 });
    pass('Invalid payment, cross-user access and missing payment rejected');
    const payment = await request('/api/payments', { body: { orderId: 'order-one', method: 'CARD', amount: 0.01 } });
    assert.equal(payment.amount, 249.5); assert.equal(payment.status, 'SUCCESS');
    assert.equal(payment.userId, 'alice'); pass('CARD capture uses the authoritative Orders amount');
    assert.equal((await request('/api/payments', { body: { orderId: 'order-one', method: 'CARD' } })).id, payment.id);
    assert.equal((await request('/api/payments/order/order-one')).id, payment.id);
    assert.equal((await request('/api/payments')).length, 1);
    assert.equal((await request('/api/payments', { token: 'bob-token' })).length, 0);
    pass('Repeated payment is idempotent and payment listing is isolated');
    if (messaging) {
      assert.deepEqual(inspect(), [{ transport: 'kafka', count: 1 }, { transport: 'rabbitmq', count: 1 }]);
      pass('Capture and both pending messages are persisted with brokers offline');
    }
    await stop(); await start();
    assert.equal((await request('/api/payments/order/order-one')).id, payment.id);
    if (messaging) assert.deepEqual(inspect(), [{ transport: 'kafka', count: 1 }, { transport: 'rabbitmq', count: 1 }]);
    pass(image ? 'Recreated container preserves payment and pending outbox in its named volume' : 'Restart preserves payment and pending outbox');
    const cash = await request('/api/payments', { body: { orderId: 'order-cash', method: 'CASH' } });
    assert.equal(cash.method, 'CASH'); pass('CASH capture remains functional');
    await request('/internal/payments/order-one/refund', { internal: true, body: {} });
    await request('/internal/payments/order-one/refund', { internal: true, body: {} });
    assert.equal((await request('/api/payments/order/order-one')).status, 'REFUNDED');
    await request('/internal/payments/order-one/capture', { internal: true,
      body: { order: orders.get('order-one'), method: 'CARD' }, status: 409 });
    pass('Refund is idempotent and a refunded payment cannot be captured again');
    if (messaging) assert.deepEqual(inspect(), [{ transport: 'kafka', count: 3 }, { transport: 'rabbitmq', count: 2 }]);
    mkdirSync('evidence', { recursive: true });
    writeFileSync(`evidence/${image ? 'container' : version}-payments-tests.json`, JSON.stringify({
      observedAt: new Date().toISOString(), mode: image ? 'docker' : 'node', image,
      dependencies: 'HTTP fixtures for Auth/Orders/Registry; brokers intentionally offline. Real stack: npm run test:compose.', results,
    }, null, 2) + '\n');
  } finally {
    try { await stop(); } catch { /* Already stopped after a failure. */ }
    if (image) { try { execFileSync('docker', ['volume', 'rm', volume], { stdio: 'pipe' }); } catch {} }
    await new Promise(r => fixture.close(r));
    rmSync(directory, { recursive: true, force: true });
  }
});
