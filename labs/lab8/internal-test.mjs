// Run through stdin inside the Payments container. No credentials in command-line arguments.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { db,transaction } from './backend/services/payments/lab8/db.mjs';
import { insert,byOrder } from './backend/services/payments/lab8/store.mjs';
const order=JSON.parse(process.env.TEST_ORDER);
const results={};
async function post(action,body,expected=200,authenticate=true){
  const response=await fetch('http://127.0.0.1:8085/internal/payments/'+body.order.id+'/'+action,{
    method:'POST',headers:{'Content-Type':'application/json',...(authenticate?{'x-internal-key':process.env.INTERNAL_KEY}:{})},
    body:JSON.stringify(body),signal:AbortSignal.timeout(20000)
  });
  assert.equal(response.status,expected);
  return response.json();
}
const base={order,method:'CASH'};
await post('capture',base,403,false);
for(const total of [0,-1,1.001]) await post('capture',{...base,order:{...order,total}},400);
assert(!await byOrder(order.id));
results.validation={forbidden:403,invalidAmounts:[0,-1,1.001],expected:400};
const copies=await Promise.all(Array.from({length:8},()=>post('capture',base)));
assert.equal(new Set(copies.map(x=>x.id)).size,1);
await post('capture',{...base,order:{...order,total:order.total+1}},409);
results.concurrency={requests:8,uniquePayments:1,id:copies[0].id,conflictingTotal:409};
const cancelled={...base,order:{...order,id:randomUUID()}};
await post('refund',cancelled);
await post('capture',cancelled,409);
assert(!await byOrder(cancelled.order.id));
results.lateCapture=409;
const fake={...copies[0],id:randomUUID(),orderId:randomUUID()};
await assert.rejects(transaction(async c=>{
  await insert(c,fake);
  throw Error('simulated failure before commit');
}),/simulated failure/);
assert(!await byOrder(fake.orderId));
const count=await db.query("SELECT count(*)::int n FROM outbox WHERE payload->>'orderId'=$1",[fake.orderId]);
assert.equal(count.rows[0].n,0);
results.rollback={paymentRows:0,outboxRows:0};
await db.end();
console.log(JSON.stringify(results));
