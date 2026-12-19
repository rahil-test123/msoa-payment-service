import { dc } from './dc.mjs';
import { readFileSync,writeFileSync,mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
const source=readFileSync(process.argv[2] || new URL('data/payments.sqlite',import.meta.url));
const path='/tmp/lab8-'+randomUUID()+'.sqlite';
const exec=(args,options)=>dc(['exec','-T','payments','node',...args],options);
try {
  exec(['-e','require("node:fs").writeFileSync(process.argv[1],require("node:fs").readFileSync(0),{flag:"wx"})',path],{input:source});
  const run=()=>JSON.parse(exec(['backend/services/payments/lab8/migrate.mjs',path]));
  const first=run(),second=run();
  assert.equal(second.inserted,0);
  assert.equal(second.verified,first.sourceRows);
  const name=first.inserted?'migration':'migration-replay';
  mkdirSync(new URL('preuves/',import.meta.url),{recursive:true});
  const evidence=JSON.stringify({first,second},null,2)+'\n';
  writeFileSync(new URL('preuves/'+name+'.json',import.meta.url),evidence);
  console.log(evidence);
} finally {
  exec(['-e','require("node:fs").rmSync(process.argv[1],{force:true})',path]);
}
