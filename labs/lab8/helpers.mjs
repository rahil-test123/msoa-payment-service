import { dc } from './dc.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';
const env=parseEnv(readFileSync(new URL('.env',import.meta.url),'utf8'));
const gateway='http://127.0.0.1:18880';
export const dataDir=new URL('preuves/',import.meta.url);
mkdirSync(dataDir,{recursive:true});
export function save(file,obj){
  writeFileSync(new URL(file,dataDir),JSON.stringify(obj,null,2)+'\n');
}
export async function until(fn,ms=90000){
  let last;
  const end=Date.now()+ms;
  do {
    try {return await fn()} catch(e){last=e}
    await wait(1000);
  } while(Date.now()<end);
  throw last;
}
export async function dashboard(authorized=true){
  const r=await fetch('http://127.0.0.1:18890/api/dashboard/payments',{
    headers:{Connection:'close',...(authorized?{'x-internal-key':env.INTERNAL_KEY}:{})},signal:AbortSignal.timeout(10000)
  });
  assert.equal(r.status,authorized?200:403);
  return r.json();
}
export async function request(path,{body,token,status=200,key}={}){
  const headers={Connection:'close','Content-Type':'application/json','User-Agent':'Mozilla/5.0 (X11; Linux x86_64)'};
  if(token) headers.Authorization='Bearer '+token;
  if(key) headers['Idempotency-Key']=key;
  const res=await fetch(gateway+path,{method:body===undefined?'GET':'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
  const data=await res.json();
  assert.equal(res.status,status,path+' returned '+res.status+' '+(data.message||''));
  return data;
}
export function sql(query,read=false) {
  const name=read?'dashboard':'payment';
  return dc(['exec','-T',name+'-db','psql','-v','ON_ERROR_STOP=1','-XAt','-U',name,'-d',read?'dashboard':'payments','-c',query]).trim();
}
if(import.meta.main) console.table(await dashboard());
