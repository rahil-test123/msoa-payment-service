import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

// Run against an isolated test project. Do not point this test at a shared deployment.
const args = ['compose', '-p', process.env.COMPOSE_PROJECT_NAME || 'msoa-payments-lab6-test', '-f', 'compose.yaml'];
const base = process.env.GATEWAY_URL || 'http://127.0.0.1:18080';
const results = [];
const desktop = 'Mozilla/5.0 (X11; Linux x86_64)';
const compose = (...more) => execFileSync('docker', [...args, ...more], { stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 }).toString();
let token;
async function request(path, { body, status = 200, agent = desktop, auth = token } = {}) {
  const response = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', Connection: 'close', 'User-Agent': agent, ...(auth ? { Authorization: 'Bearer ' + auth } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(12000) });
  const data = await response.json(); assert.equal(response.status, status, JSON.stringify(data)); return { data, headers: response.headers };
}
async function until(label, fn) {
  let error;
  for (let i = 0; i < 120; i++) { try { return await fn(); } catch (e) { error = e; } await delay(500); }
  throw new Error(label, { cause: error });
}
function pass(test, details = {}) { results.push({ test, status: 'PASS', ...details }); console.log('PASS', test); }

try {
  const product = await until('Gateway routing', () => request('/products/1'));
  assert.equal(product.data.id, 1); pass('Catalog is reached through Gateway and Service Discovery');
  const login = (await request('/api/auth/login', { body: { email: 'demo@msoa.shop', password: 'demo123' } })).data;
  token = login.token;
  const create = quantity => request('/api/orders', { body: { userId: login.user.id,
    customer: { name: 'Rahil Lab6', address: '12 Test Street', city: 'Casablanca' }, items: [{ productId: 1, quantity }] } });
  await request('/api/orders', { status: 409, body: { userId: login.user.id,
    customer: { name: 'Test', address: '12 Test Street', city: 'Casablanca' }, items: [{ productId: 1, quantity: 10000 }] } });
  const order = (await create(1)).data; assert.equal(order.status, 'PENDING_PAYMENT');
  pass('Orders uses Inventory gRPC and rejects insufficient stock');

  compose('stop', 'shipping');
  const payment = (await request('/api/payments', { body: { orderId: order.id, method: 'CARD' } })).data;
  assert.equal(payment.status, 'SUCCESS');
  const repeated = (await request('/api/payments', { body: { orderId: order.id, method: 'CARD' } })).data;
  assert.equal(repeated.id, payment.id);
  pass('Payment succeeds and remains idempotent with Shipping stopped');
  await until('Shipment request in durable RabbitMQ queue', () => {
    const rows = compose('exec', '-T', 'rabbitmq', 'rabbitmqctl', 'list_queues', 'name', 'messages_ready');
    assert.match(rows, /msoa\.shipping\.prepare\.v1\s+1(?:\s|$)/);
  });
  pass('RabbitMQ retains the shipment request while Shipping is unavailable');
  compose('up', '-d', '--no-deps', '--force-recreate', 'payments');
  await until('Payment after container recreation', async () => assert.equal((await request('/api/payments/order/' + order.id)).data.id, payment.id));
  pass('Named volume preserves payment after container recreation');
  compose('start', 'shipping');
  await until('Shipment consumed', async () => assert.equal((await request('/api/shipments/order/' + order.id)).data.status, 'PREPARING'));
  pass('Shipping resumes and processes the queued request');
  await until('Kafka projection', async () => {
    const events = (await request('/api/analytics/events?limit=500')).data.filter(e => e.orderId === order.id).map(e => e.type).sort();
    assert.deepEqual(events, ['order.created', 'payment.captured', 'shipment.prepared']);
  });
  pass('Kafka delivers order, payment and shipment events to Analytics');
  await request('/api/analytics/summary', { agent: 'Mozilla/5.0 (iPhone; Mobile)', status: 403 });
  await until('Request logs', async () => {
    const logs = (await request('/api/analytics/requests?limit=500')).data;
    assert(logs.some(r => r.path === '/api/analytics/summary' && r.status === 403 && r.deviceType === 'mobile'));
  });
  pass('Gateway keeps the desktop Analytics policy and records mobile denials');
  await request('/_services/payments/health', { status: 403 });
  pass('Gateway protects internal service forwarding');

  // A separate Analytics image instance replays retained events using a new group.
  const group = 'lab6-replay-' + randomUUID().slice(0, 8);
  const replayName = 'msoa-' + group;
  try {
    compose('run', '-d', '--no-deps', '--name', replayName, '-e', 'ANALYTICS_GROUP=' + group,
      '-e', 'INSTANCE_ID=' + group, '-e', 'REGISTRY_URL=', 'analytics');
    await until('Kafka replay in fresh Analytics group', () => {
      const script = `const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync('/app/data/analytics-${group}.sqlite',{readOnly:true});const n=db.prepare("SELECT COUNT(*) AS n FROM events WHERE json_extract(payload,'$.orderId')=?").get(${JSON.stringify(order.id)}).n;if(n!==3)process.exit(1)`;
      execFileSync('docker', ['exec', replayName, 'node', '-e', script], { stdio: 'pipe' });
    });
    pass('A fresh Analytics consumer group replays all three historical events');
  } finally { execFileSync('docker', ['rm', '-f', replayName], { stdio: 'pipe' }); }
  mkdirSync('evidence', { recursive: true });
  writeFileSync('evidence/lab6-compose-tests.json', JSON.stringify({ observedAt: new Date().toISOString(),
    gateway: base, mode: 'real Docker Compose stack', results }, null, 2) + '\n');
} catch (error) {
  console.error(error); process.exitCode = 1;
} finally {
  // Restore the test stack for inspection even if an assertion fails.
  try { compose('start', 'shipping'); } catch {}
}
