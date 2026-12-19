import { db, transaction } from './db.mjs';
import { kafka,topic,ensureTopic } from '../../../communication/kafka.mjs';
import { serve,fail,requireInternal } from '../../../shared/runtime.mjs';

await db.query(`
  CREATE TABLE IF NOT EXISTS processed(event_id text PRIMARY KEY, kind text NOT NULL, order_id text NOT NULL);
  CREATE TABLE IF NOT EXISTS summary(
    order_id text PRIMARY KEY, payment_state text, amount numeric(14,2),
    order_state text, shipment_state text
  )`);
export async function project(e) {
  if(e.version!==1 || !e.eventId || !e.orderId) return;
  const payment=e.source==='payments' && ['payment.captured','payment.refunded','payment.imported'].includes(e.type);
  const order=e.source==='orders' && ['order.created','order.cancelled'].includes(e.type);
  const shipment=e.source==='shipping' && e.type.startsWith('shipment.');
  if(!payment && !order && !shipment) return;
  await transaction(async c=>{
    const recorded=await c.query('INSERT INTO processed VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
      [e.eventId,e.type,e.orderId]);
    if(!recorded.rowCount) return;
    if(payment) {
      const state=e.type==='payment.refunded' ? 'REFUNDED' : e.type==='payment.captured' ? 'SUCCESS' : e.data.status;
      await c.query(`INSERT INTO summary(order_id,payment_state,amount) VALUES($1,$2,$3)
        ON CONFLICT(order_id) DO UPDATE SET payment_state=excluded.payment_state,amount=excluded.amount
        WHERE summary.payment_state IS DISTINCT FROM 'REFUNDED'`,[e.orderId,state,e.data.amount]);
    } else {
      const field=order?'order_state':'shipment_state';
      await c.query(`INSERT INTO summary(order_id,${field}) VALUES($1,$2)
        ON CONFLICT(order_id) DO UPDATE SET ${field}=excluded.${field}
        WHERE summary.${field} IS DISTINCT FROM 'CANCELLED'`,[e.orderId,e.data.status]);
    }
  });
}
await ensureTopic();
const consumer=kafka.consumer({groupId:'lab8-payment-dashboard-v1'});
await consumer.connect();
await consumer.subscribe({topic,fromBeginning:true});
await consumer.run({eachMessage:async ({message})=>await project(JSON.parse(message.value.toString()))});

serve('dashboard',async (req,url)=>{
  if(req.method!=='GET'||url.pathname!=='/api/dashboard/payments') fail(404,'Not found');
  requireInternal(req);
  return (await db.query(`SELECT
    count(order_state)::int AS orders,
    count(*) FILTER (WHERE order_state='CANCELLED')::int AS "cancelledOrders",
    count(shipment_state)::int AS shipments,
    count(payment_state)::int AS payments,
    count(*) FILTER (WHERE payment_state='SUCCESS')::int AS "activePayments",
    count(*) FILTER (WHERE payment_state='REFUNDED')::int AS refunds,
    coalesce(sum(amount),0) AS gross,
    coalesce(sum(amount) FILTER (WHERE payment_state='REFUNDED'),0) AS refunded,
    coalesce(sum(amount) FILTER (WHERE payment_state='SUCCESS'),0) AS net
    FROM summary`)).rows[0];
});
