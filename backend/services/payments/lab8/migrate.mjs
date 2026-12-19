import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { db, transaction } from './db.mjs';
import { initialize, byOrder, insert } from './store.mjs';

const file=process.argv[2];
const source=new DatabaseSync(file,{readOnly:true});
try {
  assert.equal(source.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  if(source.prepare("SELECT 1 FROM sqlite_master WHERE name='outbox'").get())
    assert.equal(source.prepare('SELECT count(*) AS n FROM outbox').get().n,0,'Drain legacy outbox before migration');
  const rows=source.prepare('SELECT id,body FROM documents ORDER BY id').all();
  await initialize();
  const result=await transaction(async c=>{
    await c.query('LOCK TABLE payments IN SHARE ROW EXCLUSIVE MODE');
    let inserted=0;
    for(const row of rows) {
      const p=JSON.parse(row.body);
      assert.equal(row.id,p.id);
      if(!await byOrder(p.orderId,c)){
        await insert(c,p,true);
        inserted++;
      }
      const saved=await byOrder(p.orderId,c);
      assert.deepEqual(JSON.parse(JSON.stringify(saved)),p,'Inconsistent record, rolling back import');
    }
    return {sourceRows:rows.length,inserted,identical:rows.length-inserted,verified:rows.length};
  });
  console.log(JSON.stringify({at:new Date(),sha256:createHash('sha256').update(readFileSync(file)).digest('hex'),...result}));
} finally {
  source.close();
  await db.end();
}
