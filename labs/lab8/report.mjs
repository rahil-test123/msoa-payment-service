import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {dc} from './dc.mjs';
import {request,save,sql,dashboard,dataDir} from './helpers.mjs';
const read=name=>JSON.parse(readFileSync(new URL(name+'.json',dataDir),'utf8'));
const write=(name,body)=>writeFileSync(new URL(name,dataDir),body.trimEnd()+'\n');
const tests=read('tests'), recovery=read('reprise'), migration=read('migration'), legacy=read('regression-sqlite');
assert.equal(tests.results.length,13);
assert(tests.results.every(x=>x.status==='PASS'));
assert(legacy.results.every(x=>x.status==='PASS'));
assert.equal(recovery.status,'PASS');
assert.deepEqual(recovery.initial,recovery.restored);
assert.equal(migration.first.verified,migration.second.identical);
const {token}=await request('/api/auth/login',{body:{email:'demo@msoa.shop',password:'demo123'}});
const raw=await request('/api/analytics/events?limit=500',{token});
const events=raw.filter(e=>['payments','shipping','orders'].includes(e.source))
  .map(({eventId,type,orderId,occurredAt,source,data})=>({eventId,type,orderId,occurredAt,source,status:data.status,amount:data.amount}));
assert.equal(events.filter(e=>e.eventId===recovery.initial.pending).length,1);
const totals=await dashboard();
assert.equal(totals.payments,Number(sql('select count(*) from payments')));
assert.equal(totals.refunds,Number(sql("select count(*) from payments where status='REFUNDED'")));
const services=dc(['ps','--format','{{.Service}} {{.Image}} {{.State}} {{.Health}}']).trim().split(/\r?\n/);
assert.equal(services.length,14);
assert(services.every(s=>s.endsWith('running healthy')));
write('containers.txt',services.sort().join('\n'));
save('kafka.json',events);
save('dashboard.json',{at:new Date(),endpoint:'GET /api/dashboard/payments',totals});
function output(name,service,user,database,queries) {
  const text=queries.map(q=>'$ '+q+'\n'+dc(['exec','-T',service,'psql','-X','-v','ON_ERROR_STOP=1','-U',user,'-d',database,'-c',q]).trimEnd()).join('\n\n');
  write(name,text.replace(/[ \t]+$/gm,''));
}
output('postgres.txt','payment-db','payment','payments',['SHOW server_version;', '\\dt',
  'SELECT method,status,count(*),sum(amount) FROM payments GROUP BY method,status ORDER BY method;',
  'SELECT count(*) AS pending FROM outbox;']);
output('projection.txt','dashboard-db','dashboard','dashboard',[
 'SELECT kind,count(*) FROM processed GROUP BY kind ORDER BY kind;',
 'SELECT order_state,shipment_state,payment_state,count(*) FROM summary GROUP BY 1,2,3;']);
const checks=tests.results;
const date=new Date(tests.ended).toLocaleDateString('fr-FR',{timeZone:'Africa/Casablanca'});
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const mid=checks[4].details.afterCapture;
const last=checks[11].details;
const amount=n=>Number(n).toLocaleString('fr-FR',{minimumFractionDigits:2});
const proof=checks.map(x=>'<details><summary>'+escape(x.test)+'</summary><pre>'+escape(JSON.stringify(x.details,null,2))+'</pre></details>').join('\n');
write('bilan.html',`<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Lab 8 — Preuves Payment</title><style>
*{box-sizing:border-box}body{margin:0;background:#f2f5f8;color:#183146;font:16px/1.5 system-ui,sans-serif}
main{max-width:900px;margin:auto;padding:36px 5%;background:white}
header{border-top:5px solid #0c7169;padding-top:20px}small{font-size:13px;color:#436578;font-weight:600}
h1{font-size:34px;letter-spacing:-1px;margin:6px 0}h2{font-size:20px;margin-top:30px}
b{color:#00645c}table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}th,td{text-align:right;padding:9px;border-bottom:1px solid #d5e1e9}th:first-child,td:first-child{text-align:left}th{background:#edf4f7}
summary{cursor:pointer;padding:10px 0;font-weight:550}details{border-bottom:1px solid #d5e1e9;break-inside:avoid}
summary::before{content:"Réussi  ";color:#00645c;font-size:14px;margin-right:8px}pre{padding:12px;background:#f2f5f8;white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px}code{overflow-wrap:anywhere}a{color:#00645c}footer{margin-top:30px}
@media(max-width:570px){table{font-size:12px}th,td{padding:4px}h1{font-size:27px}}
@media print{main{padding:0}body{font-size:11pt}summary{padding:4px}h2{break-after:avoid}}
</style><main>
<header><small>LAB 8 &nbsp; / &nbsp; RAHIL MSOUHLI &nbsp; / &nbsp; ${date}</small><h1>Payment — résultats des essais</h1>
<b>${checks.length} contrôles d’intégration réussis</b> sur Docker Compose. Les paiements et remboursements sont simulés. Les bases de données et les courtiers de messages sont réels.</header>
<h2>Migration de SQLite vers PostgreSQL</h2>
<p>${migration.first.verified} paiements du Lab 7 vérifiés champ par champ. Le second passage a ajouté ${migration.second.inserted} ligne. Les ${legacy.results.length} vérifications de compatibilité SQLite ont réussi.</p>
<h2>Évolution du tableau de bord</h2>
<table><thead><tr><th>Étape</th><th>Paiements</th><th>Remboursés</th><th>Montant net</th></tr></thead><tbody>
${[['Avant les tests',checks[4].details.before],['Après capture CARD',mid],['Après les deux annulations',last],['Après reprise et remboursement',recovery.final]].map(([label,d])=>'<tr><td>'+label+'</td><td>'+d.payments+'</td><td>'+d.refunds+'</td><td>'+amount(d.net)+'</td></tr>').join('')}
</tbody></table>
<p>Huit demandes simultanées ont créé un seul paiement. Dans le scénario de rejet de l’adresse, le client de test a demandé l’annulation à Orders. Payment a remboursé le client et le stock est revenu à ${checks[5].details.stockRestored} unités.</p>
<h2>Panne de Kafka et persistance</h2>
<p>Le conteneur PostgreSQL <code>${recovery.oldDb}</code> a été remplacé par <code>${recovery.newDb}</code>. Les ${recovery.initial.rows} lignes ont conservé la même empreinte SHA-256. L’événement resté en attente a été traité une seule fois après reprise.</p>
<pre>${recovery.initial.sha256}</pre>
<h2>Contrôles détaillés</h2><p>Ouvrir une ligne pour voir les valeurs observées.</p>${proof}
<footer><a href="tests.json">Tests</a> / <a href="migration.json">Migration</a> / <a href="reprise.json">Reprise</a> / <a href="kafka.json">Événements</a> / <a href="postgres.txt">SQL</a> / <a href="dashboard.json">API</a></footer></main></html>`);
console.log('Bilan vérifié',date,totals,events.length,'événements');
