// Build the policy trials and an independent confirmation for each cabinet.
// Only the public strategy and previous batches determine the next choices.
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {model,score,hall,compare,read} from './balance.mjs';
import {candidates} from './strategy_comparison.mjs';
import {strategies} from '../web/strategy.mjs';

const load=name=>read(new URL('../build/'+name+'.json',import.meta.url));
const checks=()=>['check-a','check-b'].map(load);
const key=policy=>JSON.stringify(policy);
const guide=r=>key(r.policy)===key(strategies[r.i]);
export function nearby(){
  const p=strategies;
  const dragon=[p[0],{power:7},{power:10},{power:12,active:7,delay:1},{power:9},
    {power:8,active:7,delay:1},{power:16,active:7,delay:1}];
  return [
    [...new Map(dragon.map(s=>[key(s),s])).values()].slice(0,5),
    [0,1,2,3,4].map(power=>({power})),
    [-2,-1,0,1,2].map(offset=>({power:p[2].power+offset,single:true})),
    [-2,-1,0,1,2].map(offset=>({power:p[3].power+offset}))
  ];
}
export function leaders(scan,samples){
  const prices=hall(compare(samples));
  return nearby().map((trials,i)=>{
    // Switching to the same power with no firing restriction is identical
    // to a steady launch. Give its duplicate seat to a different strategy.
    const distinct=p=>p.active===p.power&&Object.keys(p).every(k=>['power','active','delay'].includes(k))
      ?key({power:p.power}):key(p);
    const tested=new Set(trials.map(distinct));
    const ranked=scan.rows.filter(r=>r.i===i)
      .map(r=>({policy:r.policy,rate:score(model(r),prices).total}))
      .sort((a,b)=>b.rate-a.rate);
    const selected=[];
    for(const {policy} of ranked){
      const id=distinct(policy);
      if(tested.has(id))continue;
      tested.add(id);selected.push(policy);
      if(selected.length===5)break;
    }
    return selected;
  });
}
export function confirm(groups,samples){
  return candidates(groups,samples).map(list=>{
    const own=list.find(guide),other=list.find(r=>!guide(r));
    if(!own||!other)throw Error('Missing guided or alternative trial');
    return [own.policy,other.policy];
  });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const save=(name,conf)=>writeFileSync(new URL('../build/'+name+'-config.json',import.meta.url),JSON.stringify(conf,null,2)+'\n');
  const mode=process.argv[2],jobs=Number(process.argv[3])||5;
  if(mode==='trials'){
    save('nearby',{jobs,seed:67526529,count:50000,repeat:10,policies:nearby()});
    save('leaders',{jobs,seed:77133942,count:50000,repeat:5,policies:leaders(load('sweep'),checks())});
  }else if(mode==='confirm'){
    const policies=confirm(['nearby','leaders'].map(load),checks());
    save('confirm',{jobs,seed:48669031,count:60000,counts:[200000,60000,60000,60000],repeat:50,policies});
    console.log('Guided and alternative settings',JSON.stringify(policies));
  }else throw Error('Use trials or confirm');
}
