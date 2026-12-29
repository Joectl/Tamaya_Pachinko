// Replay real 180 Hz solo sessions, including the spin queue and chance clock.
// No network or saved player data is used. See README for repeatable commands.
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';
import {availableParallelism} from 'node:os';
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {Simulation} from '../web/sim.mjs';
import {STEP,MACHINES,fixtures} from '../web/machines.mjs';
import {basePool,resolveChance,chanceRates} from '../web/progressive.mjs';
import {nextPower,interval} from '../web/strategy.mjs';
import {LANDING_MS,chanceTime} from '../web/timing.mjs';

export function sample(i,policy,count,seed){
  const {quiet=false}=policy;
  let draws=0,held=0,overflow=0,spinPaid=0,randomSeed=seed^0x9074312,peak=0;
  let normal=0,featureShots=0,rush=0,activeHits=0;
  let rushHolds=0,pausedTicks=0,pausedStarts=0;
  const roll=n=>{
    randomSeed=(Math.imul(1664525,randomSeed)+1013904223)>>>0;
    return Math.floor(randomSeed/4294967296*n);
  };
  const sim=new Simulation(i,seed,(kind,d)=>{
    if(kind==='recover'&&!Number.isFinite(d.x+d.y))throw Error('Invalid trajectory');
    if(kind==='catch'&&sim.feature>0){
      activeHits++;
      if(i===0&&sim.spinHeld&&d.pocket.type==='start')pausedStarts++;
    }
    if(kind==='payout'){
      if(d.tag==='Full reserve')overflow++;
      if(d.tag==='Start'&&sim.feature>0||d.tag==='Festival'&&!d.big)rush+=d.value;
    }
    if(kind==='result'){
      spinPaid+=d.value;
      if(d.code!=='D'&&d.code!=='K')return;
      draws++;
      if(i===0&&sim.feature>0)rushHolds++;
      const award=resolveChance(basePool(),i,roll);
      held=Math.round((LANDING_MS+chanceTime(award,quiet))/(1000*STEP));
    }
  });
  let next=0;
  while(sim.shots<count||sim.balls.length||sim.spin||sim.queue){
    if(sim.shots<count&&sim.ready&&sim.tick>=next){
      const aim=nextPower(sim,policy);
      if(aim!==null){
        if(sim.feature>0)featureShots++;else normal++;
        sim.fire(aim);next=sim.tick+interval(sim,policy);
      }
    }
    const pause=held>0;if(pause)held--;
    const left=sim.feature;
    sim.step(pause);
    if(i===0&&pause&&left>0&&sim.feature===left)pausedTicks++;
    if(sim.queue>peak)peak=sim.queue;
    if(sim.tick>count*8000+180000)throw Error('Stalled');
  }
  if(sim.hits+sim.missed!==count||!Number.isFinite(sim.prizes))throw Error('Unsettled');
  return {i,seed,policy,shots:count,hits:sim.hits,prizes:sim.prizes,spins:sim.spins,
    spinPaid,draws:i===0||i===2?draws:sim.jackpots,overflow,peak,normal,featureShots,rush,activeHits,
    rushHolds,pausedTicks,pausedStarts,catches:sim.catches,ticks:sim.tick,recovered:sim.recovered};
}

export function tasksFor({boards=[0,1,2,3],policies,powers,plans=[{}],count,counts,seed,repeat=1}){
  const tasks=[];
  for(let k=0;k<repeat;k++)for(const i of boards){
    const table=policies?.[i]??plans.flatMap(plan=>(powers??Array.from({length:101},(_,j)=>j)).map(power=>({power,...plan})));
    for(const policy of table)tasks.push({i,policy,count:counts?.[i]??count,seed:(seed+Math.imul(tasks.length+1,0x9e3779b9))>>>0});
  }
  return tasks;
}
export async function measure(config,progress=null){
  const tasks=tasksFor(config),rows=new Array(tasks.length);
  let next=0,done=0;
  const jobs=Math.max(1,Math.min(tasks.length,config.jobs||6,availableParallelism()-1));
  await Promise.all(Array.from({length:jobs},()=>new Promise((resolve,reject)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:{measure:true},execArgv:[]});
    let index;
    const send=()=>{
      index=next++;
      if(index>=tasks.length){w.terminate().then(resolve,reject);return}
      w.postMessage(tasks[index]);
    };
    w.on('message',r=>{
      rows[index]=r;done++;progress?.(done,tasks.length,r);
      send();
    });
    w.on('error',reject);
    send();
  })));
  return {config,machines:MACHINES.map(m=>m.name),fixtures,chanceRates,rows};
}
if(!isMainThread&&workerData?.measure){
  parentPort.on('message',({i,policy,count,seed})=>parentPort.postMessage(sample(i,policy,count,seed)));
}else if(isMainThread&&process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [, ,input,output]=process.argv;
  if(!input||!output)throw Error('node tools/measure.mjs config.json results.json');
  const config=JSON.parse(readFileSync(input,'utf8').replace(/^\uFEFF/,''));
  const start=Date.now();
  const results=await measure(config,(n,total)=>{
    if(n%Math.ceil(total/10)===0||n===total)console.log(n+'/'+total+' sessions · '+Math.round((Date.now()-start)/1000)+' s');
  });
  writeFileSync(output,JSON.stringify(results)+'\n');
  console.log('Wrote '+output);
}
