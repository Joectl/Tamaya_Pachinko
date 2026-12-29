// Measure only the effect of the bonus hold. Both arms use the same
// hardware, rolling physics, power policy, random seeds and bonus rates.
// The changed clock lives in a worker and never reaches the game.
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {fixtures} from '../web/machines.mjs';
import {chanceRates} from '../web/progressive.mjs';
import {strategies} from '../web/strategy.mjs';
const read=name=>JSON.parse(readFileSync(new URL('../build/'+name+'.json',import.meta.url),'utf8'));
if(isMainThread){
  const recent=read('check-a');
  assert.deepEqual(recent.fixtures,fixtures);
  assert.deepEqual(recent.chanceRates,chanceRates);
  const after=recent.rows.filter(r=>r.i===0).slice(0,5);
  assert.equal(after.length,5);
  assert.equal(after.reduce((s,r)=>s+r.shots,0),1000000);
  for(const r of after)assert.deepEqual(r.policy,strategies[0]);
  const before=Array(after.length);
  const jobs=Math.min(5,Math.max(1,parseInt(process.argv[2])||4));
  let next=0;
  await Promise.all(Array.from({length:jobs},()=>new Promise((resolve,reject)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:{pauseRush:false}});
    let i;
    const send=()=>{
      i=next++;
      if(i>=after.length){w.terminate().then(resolve,reject);return}
      const {seed,shots,policy}=after[i];
      w.postMessage({seed,shots,policy});
    };
    w.on('message',r=>{before[i]=r;send()});
    w.on('error',reject);
    send();
  })));
  const result={current:fixtures[0][1],rates:chanceRates[0],before,after};
  writeFileSync(new URL('../build/rush-comparison.json',import.meta.url),JSON.stringify(result)+'\n');
  const {combine}=await import('./balance.mjs');
  for(const [i,list] of [before,after].entries()){
    const r=combine(list);
    console.log(i?'Current':'Former',r.policy,r.shots,'shots',r.catches[2],'START catches',r.spins,'spins',r.recovered,'recoveries');
  }
}else{
  const {Simulation}=await import('../web/sim.mjs');
  const tick=Simulation.prototype.step;
  Simulation.prototype.step=function(held){
    tick.call(this,held,workerData.pauseRush);
  };
  const {sample}=await import('./measure.mjs');
  parentPort.on('message',({policy,shots,seed})=>parentPort.postMessage(sample(0,policy,shots,seed)));
}
