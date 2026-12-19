import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {existsSync,writeFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {resolve} from 'node:path';
const root=fileURLToPath(new URL('../../',import.meta.url));
const env=resolve(root,'labs/lab8/.env');
if(!existsSync(env)){
  const entries=['INTERNAL_KEY','PAYMENT_DB_PASSWORD','DASHBOARD_DB_PASSWORD'].map(k=>k+'='+randomBytes(32).toString('hex'));
  writeFileSync(env,[...entries,'GATEWAY_HOST_PORT=18880',''].join('\n'),{flag:'wx',mode:0o600});
}
export function dc(args,options={}){
  return execFileSync('docker',['compose','--env-file','labs/lab8/.env','-p','msoa-payment-lab8','-f','compose.yaml','-f','labs/lab8/compose.yaml',...args],
    {cwd:root,encoding:'utf8',maxBuffer:16*1024*1024,...options});
}
if(import.meta.main) dc(process.argv.slice(2),{stdio:'inherit'});
