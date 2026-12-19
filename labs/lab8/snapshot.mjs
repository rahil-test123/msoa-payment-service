import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
const file = new URL('./data/payments.sqlite',import.meta.url);
mkdirSync(new URL('./data/',import.meta.url),{recursive:true});
const source = `
import { DatabaseSync, backup } from 'node:sqlite';
import { readFileSync, unlinkSync } from 'node:fs';
const db = new DatabaseSync('/app/data/payments.sqlite',{readOnly:true});
const tmp='/tmp/payments-${randomUUID()}.db';
try { await backup(db,tmp); process.stdout.write(readFileSync(tmp)); }
finally { db.close(); unlinkSync(tmp); }`;
const buf = execFileSync('kubectl',['-n','lab7-payments','exec','-i','deploy/payments','--','node','--input-type=module','-'],{input:source,maxBuffer:128*1024*1024});
writeFileSync(file,buf,{flag:'wx'});
const db=new DatabaseSync(file,{readOnly:true});
console.log(db.prepare("select json_extract(body,'$.status') status,count(*) n from documents group by 1").all());
console.log(db.prepare("select count(*) pending from outbox").get());
db.close();
