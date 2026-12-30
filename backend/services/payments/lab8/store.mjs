import { readFileSync } from 'node:fs';
import { assert, id, now } from '../../../shared/runtime.mjs';
import { publishEvent } from '../../../communication/kafka.mjs';
import { publishShipment } from '../../../communication/rabbitmq.mjs';
import { db, transaction } from './db.mjs';

export const initialize = () => db.query(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
const fields = 'id,order_id AS "orderId",user_id AS "userId",amount::float8 AS amount,method,status,created_at AS "createdAt"';
export const byOrder = async (orderId, c = db) =>
  (await c.query('SELECT '+fields+' FROM payments WHERE order_id=$1',[orderId])).rows[0];
export const byUser = async userId =>
  (await db.query('SELECT '+fields+' FROM payments WHERE user_id=$1 ORDER BY created_at,id',[userId])).rows;
export const allPayments = async () =>
  (await db.query('SELECT '+fields+' FROM payments ORDER BY created_at,id')).rows;

const queue = (c, transport, payload) =>
  c.query('INSERT INTO outbox(transport,payload) VALUES ($1,$2)',[transport,payload]);
async function event(c, p, type) {
  await queue(c,'kafka',{eventId:id(), version:1, source:'payments', type, orderId:p.orderId,
    occurredAt:now(), data:{paymentId:p.id, amount:p.amount, status:p.status, method:p.method}});
}
export function validAmount(n) {
  return Number.isFinite(n) && n>0 && n<1e12 && Math.round(n*100)/100===n;
}
export async function insert(c,p,imported=false) {
  assert(validAmount(p.amount),'Invalid amount');
  await c.query('INSERT INTO payments(id,order_id,user_id,amount,method,status,created_at) VALUES($1,$2,$3,$4,$5,$6,$7)',
    [p.id,p.orderId,p.userId,p.amount,p.method,p.status,p.createdAt]);
  await event(c,p,imported ? 'payment.imported' : 'payment.captured');
}
// Serialize capture/refund for one order across all service replicas, including first insert.
export function change(orderId, action, body) {
  return transaction(async c => {
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[orderId]);
    const previous = await byOrder(orderId,c);
    if (action==='refund') {
      await c.query('INSERT INTO cancelled_orders VALUES ($1) ON CONFLICT DO NOTHING',[orderId]);
      if (previous?.status==='SUCCESS') {
        await c.query("UPDATE payments SET status='REFUNDED' WHERE order_id=$1",[orderId]);
        await event(c,{...previous,status:'REFUNDED'},'payment.refunded');
      }
      return {success:true};
    }
    const {order,method}=body;
    assert(order?.id===orderId && typeof order.userId==='string' && order.userId.length &&
      validAmount(order.total) && ['CARD','CASH'].includes(method),'Invalid payment');
    if(previous) {
      assert(previous.status==='SUCCESS','Payment already refunded',409);
      assert(previous.amount===order.total && previous.userId===order.userId && previous.method===method,
        'Idempotency conflict',409);
      return previous;
    }
    assert(!(await c.query('SELECT 1 FROM cancelled_orders WHERE order_id=$1',[orderId])).rowCount,
      'Order cancelled',409);
    const payment={id:id(),orderId,userId:order.userId,amount:order.total,method,status:'SUCCESS',createdAt:now()};
    await insert(c,payment);
    if (process.env.LAB4==='1') {
      await queue(c,'rabbitmq',{type:'shipment.prepare',version:1,messageId:payment.id,
        order:{id:orderId,userId:order.userId,customer:order.customer,status:'PAID'}});
    }
    return payment;
  });
}

function dispatch(transport, send) {
  async function drain() {
    try {
      while (await transaction(async c => {
        // One publisher per transport. Retry after a crash can deliver the same eventId twice.
        const {rows:[row]}=await c.query(
          'SELECT seq,payload FROM outbox WHERE transport=$1 ORDER BY seq LIMIT 1 FOR UPDATE',[transport]);
        if(!row) return false;
        await send(row.payload);
        await c.query('DELETE FROM outbox WHERE seq=$1',[row.seq]);
        return true;
      })) { /* drain */ }
    } catch (e) {
      console.warn('Outbox retry',transport,e.code || e.name);
    } finally {
      setTimeout(drain,500).unref();
    }
  }
  void drain();
}
export async function start() {
  await initialize();
  dispatch('kafka',publishEvent);
  if(process.env.LAB4==='1') dispatch('rabbitmq',publishShipment);
}
