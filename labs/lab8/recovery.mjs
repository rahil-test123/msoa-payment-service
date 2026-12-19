import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {dc} from './dc.mjs';
import {sql,save,request,dashboard,until} from './helpers.mjs';

const started=new Date();
const {user,token}=await request('/api/auth/login',{body:{email:'demo@msoa.shop',password:'demo123'}});
const post=(path,body)=>request(path,{token,body});
const before=await dashboard();
const order=await post('/api/orders',{userId:user.id,customer:{name:'Test Recovery',city:'Tanger',address:'1 Test'},items:[{productId:1,quantity:1}]});
const id=order.id;
assert.match(id,/^[0-9a-f-]{36}$/);
const payment=()=>request('/api/payments/order/'+id,{token});
const state=()=>{
  const rows=sql("SELECT row_to_json(p) FROM payments p ORDER BY id");
  const pending=sql("SELECT payload->>'eventId' FROM outbox WHERE transport='kafka' AND payload->>'orderId'='"+id+"'");
  return {rows:rows.split('\n').length,sha256:createHash('sha256').update(rows).digest('hex'),pending};
};
const run=(...args)=>dc(args,{stdio:['ignore','pipe','pipe']});
const container=()=>run('ps','-q','payment-db').trim();
let paid,initial,restored,oldDb,newDb;
try {
  run('stop','-t','12','kafka');
  paid=await post('/api/payments',{orderId:id,method:'CARD'});
  assert.equal(paid.status,'SUCCESS');
  initial=state();
  assert.match(initial.pending,/^[a-f0-9-]{36}$/);
  assert.equal((await dashboard()).payments,before.payments);
  console.log('PASS Kafka arrêté, paiement enregistré avec événement en attente');
  oldDb=container();
  run('stop','-t','6','payments');
  run('up','-d','--no-deps','--force-recreate','--wait','payment-db');
  newDb=container();
  assert.ok(oldDb && newDb && newDb!==oldDb);
  restored=state();
  assert.deepEqual(restored,initial);
  console.log('PASS Conteneur PostgreSQL recréé, lignes et événement conservés');
} finally {
  run('start','kafka','payments');
}
await until(async()=>assert.equal((await payment()).id,paid.id),180000);
const after=await until(async()=>{
  const snapshot=await dashboard();
  assert.equal(snapshot.payments,before.payments+1);
  assert.equal(Number(snapshot.net),Number(before.net)+paid.amount);
  return snapshot;
},180000);
assert.equal(state().pending,'');
assert.equal(sql("SELECT count(*) FROM processed WHERE event_id='"+initial.pending+"'",true),'1');
console.log('PASS Reprise Kafka, même événement projeté une fois');
await post('/api/orders/'+id+'/cancel',{});
const final=await until(async()=>{
  const snapshot=await dashboard();
  assert.equal(snapshot.refunds,before.refunds+1);
  assert.equal(Number(snapshot.net),Number(before.net));
  return snapshot;
});
assert.equal((await payment()).status,'REFUNDED');
console.log('PASS Remboursement après reprise');
save('reprise.json',{status:'PASS',started,ended:new Date(),orderId:id,paymentId:paid.id,
 oldDb:oldDb.slice(0,12),newDb:newDb.slice(0,12),initial,restored,processedCopies:1,before,after,final});
