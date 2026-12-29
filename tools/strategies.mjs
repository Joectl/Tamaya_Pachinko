// Fixed protocols for power/cadence screening and independent validation.
// Run from the project root. Results include the full input and raw counts.
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {strategies} from '../web/strategy.mjs';
import {measure} from './measure.mjs';
import {estimate,compare,hall,model,score,read} from './balance.mjs';

const sequence=(a,b,step=1)=>Array.from({length:Math.floor((b-a)/step)+1},(_,j)=>a+j*step);
export function experiment(key,jobs=5){
  if(key==='sweep'){
    const all=sequence(0,100),fifths=sequence(0,100,5);
    const policies=strategies.map((p,i)=>{
      // Keep the former spaced-shot Dragon guide as a control for every
      // dial setting, even if the recommended plan uses continuous fire.
      const control=i===0?{power:7,clear:330,active:7,delay:2}:p;
      const variants=[...all.map(power=>({power})),...all.map(power=>({...control,power})),
        ...fifths.flatMap(power=>[{power,pace:1.55},{power,pace:2.5},{power,single:true}])];
      // These perturbations include aiming for an open gate, waiting for it
      // to close, alternating sides and aiming for a missing tulip color.
      for(const power of fifths){
        if(i===0)variants.push({power,soloUntil:3,delay:3,active:53},{power,clear:330,delay:2,active:53});
        if(i===1)variants.push({power,active:0,delay:3},{power,active:34});
        if(i===2)variants.push({power,limit:4},{power,alternate:35});
        if(i===3)variants.push({power,resumeAt:0},{power,active:37,colors:[power,35,36,38,35,36,95]});
      }
      if(i===0){
        for(const power of all){
          variants.push({...p,power});
          variants.push({power:p.power,active:power,delay:1});
        }
      }
      if(!variants.some(v=>JSON.stringify(v)===JSON.stringify(p)))variants[variants.length-1]=p;
      return Array.from(new Map(variants.map(x=>[JSON.stringify(x),x])).values());
    });
    return {jobs,count:5500,seed:47681362,policies};
  }
  if(['check-a','check-b'].includes(key))return {
    jobs,seed:key==='check-a'?954318274:143882520,
    // Rush can open START repeatedly, so give Dragon more shots per seed.
    count:100000,counts:[200000,100000,100000,100000],repeat:50,policies:strategies.map(s=>[s])
  };
  throw Error('Use sweep, check-a or check-b');
}
export function printValidation(samples){
  const rows=estimate(samples),prices=hall(rows);
  console.log('Mean growth above reset totals',prices);
  const alt=compare(samples,undefined,true);
  for(const r of rows){
    const rate=n=>(100*n).toFixed(3)+'%';
    console.log(r.name,r.shots,rate(r.total),'interval',rate(r.low),rate(r.high),
      'one cabinet',rate(r.solo),'observed regular prizes',rate(alt[r.i].total),
      'recoveries',r.stats.recovered);
  }
}
export function printSweep(sample,validation){
  const prices=hall(compare(validation));
  for(let i=0;i<4;i++){
    const ranked=sample.rows.filter(s=>s.i===i).map(s=>({...score(model(s),prices),policy:s.policy})).sort((a,b)=>b.total-a.total);
    console.log(ranked[0].name,ranked.length,'screening runs. Leading candidates require fresh long runs.');
    for(const {total,policy} of ranked.slice(0,6))console.log(total.toFixed(4),JSON.stringify(policy));
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const key=process.argv[2];
  if(key==='report'){
    const runs=['check-a','check-b'].map(k=>read('build/'+k+'.json'));
    printValidation(runs);
    printSweep(read('build/sweep.json'),runs);
  }else{
    const config=experiment(key,Number(process.argv[3])||5);
    const started=Date.now();
    const data=await measure(config,(n,total)=>{
      if(n%Math.ceil(total/20)===0||n===total)console.log(n+'/'+total+' · '+Math.round((Date.now()-started)/1000)+' s');
    });
    writeFileSync('build/'+key+'.json',JSON.stringify(data)+'\n');
    if(key!=='sweep')printValidation([data]);
  }
}
