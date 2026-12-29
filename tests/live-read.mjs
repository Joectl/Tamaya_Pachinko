// Verify visibility of the same service with and without the native Origin.
import {hostedPool} from '../web/pool-config.mjs';
import {rulesVersion,validPool,potText,chanceRates} from '../web/progressive.mjs';
let mismatches=0;
for(const suffix of ['','?check=rules','','?check=board','']){
  const r=await fetch(hostedPool+suffix,{headers:suffix?{}:{Origin:'https://tamaya.invalid'},cache:'no-store',signal:AbortSignal.timeout(9000)});
  const v=await r.json();
  console.log(r.status,r.headers.get('cache-control'),'rules',v.v,'JP',potText(v.pool.jp),'EXJP',potText(v.pool.ex));
  if(!r.ok||v.v!==rulesVersion||!validPool(v.pool)||!v.rates||!chanceRates.every((row,i)=>Object.keys(row).every(k=>row[k]===v.rates[i]?.[k])))mismatches++;
}
const d=await fetch(new URL('/hall',hostedPool),{cache:'no-store'});
const html=await d.text();
console.log('Dashboard decimal increments',html.includes('+0.05'),html.includes('+0.25'));
const current=html.includes('Dragon rush pauses')&&html.includes('000')&&html.includes('007')&&html.includes('999')&&html.includes('20.37%')&&html.includes('19.02%')&&html.includes('Bonus odds by machine')&&html.includes('777 only')&&html.includes('gold JP Chance slice');
console.log('Current cabinet rules',current);
if(mismatches||!current||!html.includes('+0.05')||!html.includes('+0.25'))process.exitCode=1;

