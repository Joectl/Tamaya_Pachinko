// Compare additional timing/aim choices against the fixed recommendations.
// Each alternative is a player in the same mixed hall. This holds the
// jackpot prices fixed so a change cannot move its own benchmark.
import {pathToFileURL} from 'node:url';
import {read,combine,compare,model,score,hall,mean} from './balance.mjs';
import {MACHINES,STEP} from '../web/machines.mjs';

export function candidates(samples,validation) {
  const rows=compare(validation),pool=hall(rows);
  return rows.map((r,i)=>{
    const byPolicy=Object.groupBy(samples.flatMap(x=>x.rows.filter(s=>s.i===i)),x=>JSON.stringify(x.policy));
    const baseline=score(r,pool).total;
    const chosen=validation.flatMap(x=>x.rows.filter(s=>s.i===i));
    const varianceOfMean=group=>{
      const rates=group.map(x=>score(model(x),pool).total),avg=mean(rates);
      return mean(rates.map(t=>(t-avg)**2))/(rates.length-1);
    };
    const baseVariance=varianceOfMean(chosen);
    return Object.values(byPolicy).map(records=>{
      const counts=combine(records),total=score(model(counts),pool).total;
      const gap=total-baseline,se=Math.sqrt(varianceOfMean(records)+baseVariance);
      return {i,policy:counts.policy,shots:counts.shots,seconds:counts.ticks*STEP/counts.shots,
        total,baseline,gap,se,repeat:records.length};
    }).sort((a,b)=>b.total-a.total);
  });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const load=k=>read('build/'+k+'.json');
  const checks=['check-a','check-b'].map(load),extra=['nearby','leaders'].map(load);
  const pct=n=>(100*n).toFixed(2);
  console.log('Candidate strategies in the same mixed hall. Gap and sampling error (SE) in percentage points.');
  console.log('Shorter runs have greater uncertainty. Several comparisons can produce a lucky leader.');
  const confirmation=load('confirm');
  for(const [i,rows] of candidates(extra,checks).entries()){
    console.log(MACHINES[i].name,'recommended',pct(rows[0].baseline)+'%');
    for(const x of rows)console.log(' ',x.shots,pct(x.total)+'%', 'gap',pct(x.gap),'SE',pct(x.se),
      x.seconds.toFixed(2)+' s/shot',JSON.stringify(x.policy));
  }
  console.log('Independent runs for guided play and the leading alternative on each machine. Same reference prices.');
  for(const list of candidates([confirmation],checks)){
    for(const r of list)console.log(MACHINES[r.i].name, r.shots, pct(r.total)+'%', 'gap',pct(r.gap),'SE',pct(r.se),
      r.seconds.toFixed(2)+' s/shot',JSON.stringify(r.policy));
  }
}

