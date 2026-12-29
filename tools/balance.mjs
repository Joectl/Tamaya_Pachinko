// Exact conditional prize means applied to observed physics sessions.
// The influence of a win on future play (open gates, queues, etc.) remains
// in each simulation, while the rare award itself is integrated analytically.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {MACHINES,DRAGON_777_RATE,DRAGON_TRIPLE,wheelValues,KOI_CHANCE} from '../web/machines.mjs';
import {RATE_SCALE,chanceRates,dragonTicket,dragonTicketCount,JP_BASE,EXJP_BASE,JP_STEP,EXJP_STEP} from '../web/progressive.mjs';

export const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const dragonAverage=[false,true].map(ex=>mean(Array.from({length:dragonTicketCount(ex)},(_,j)=>dragonTicket(ex,j).value)));
const koiGold=wheelValues.filter(x=>x===KOI_CHANCE).length/wheelValues.length;
const spinMean=[DRAGON_TRIPLE*(.13-DRAGON_777_RATE)+4*(.38-.13),0,
  mean(wheelValues.map(x=>x===KOI_CHANCE?0:x)),0];
export function combine(rows){
  if(!rows.length||rows.some(d=>d.i!==rows[0].i))throw Error('Need one machine per group');
  const o={i:rows[0].i,policy:rows[0].policy,catches:rows[0].catches.map(()=>0),peak:0};
  for(const r of rows){
    for(const k of ['shots','hits','spins','prizes','spinPaid','draws','overflow','normal','featureShots','rush','activeHits','recovered','ticks','rushHolds','pausedTicks','pausedStarts'])o[k]=(o[k]||0)+r[k];
    r.catches.forEach((n,j)=>o.catches[j]+=n);o.peak=Math.max(o.peak,r.peak);
  }
  return o;
}
export function model(r,rates=chanceRates,observed=false){
  const {i,shots,hits,spins,prizes,spinPaid,draws}=r;
  const {jp,upgrade,ex}=Object.fromEntries(Object.entries(rates[i]).map(([k,x])=>[k,x/RATE_SCALE]));
  const entries=(observed?draws:i===0?spins*DRAGON_777_RATE:i===2?spins*koiGold:draws)/shots;
  const ordinary=(1-jp-upgrade)*(i===0?dragonAverage[0]:mean([3,5,8]))+
    upgrade*(1-ex)*(i===0?dragonAverage[1]:mean([25,40,60]));
  const base=(observed?prizes:prizes-spinPaid+spinMean[i]*spins)/shots;
  const jpWins=entries*jp,exWins=entries*upgrade*ex,minor=entries*ordinary;
  const fixed=base+minor+JP_BASE*jpWins+EXJP_BASE*exWins;
  return {i,name:MACHINES[i].name,shots,misses:1-hits/shots,entries,base,jpWins,exWins,minor,fixed};
}
// If the hall gets m misses and w wins per shot, the number of misses M
// between wins in the random-mix model is geometric. E[floor(M/k)] is the
// following sum of geometric tails (k = 20 for JP and 4 for EXJP).
export const increment=(m,w,step)=>m>0&&w>0?1/Math.expm1((100/step)*Math.log1p(w/m)):0;
export function hall(rows){
  const m=mean(rows.map(x=>x.misses));
  return {jp:increment(m,mean(rows.map(x=>x.jpWins)),JP_STEP),ex:increment(m,mean(rows.map(x=>x.exWins)),EXJP_STEP)};
}
export function score(row,pool=hall([row])){
  const growth=pool.jp*row.jpWins+pool.ex*row.exWins;
  return {...row,growth,total:row.fixed+growth};
}
// In any mixture of these players the ratio of wins to misses is a
// weighted average of the individual ratios, with miss volume as the
// weight. The progressive growth is decreasing in that ratio. Bounding
// the two pots separately gives conservative point-estimate bounds.
export function mixBounds(rows){
  if(!rows.length||rows.some(r=>!(r.misses>0&&r.jpWins>0&&r.exWins>0)))
    throw Error('All cabinets must contribute misses and both jackpots');
  const prices=rows.map(r=>hall([r]));
  const edge=choose=>({jp:choose(...prices.map(p=>p.jp)),ex:choose(...prices.map(p=>p.ex))});
  const low=edge(Math.min),high=edge(Math.max);
  return rows.map(r=>({min:score(r,low).total,max:score(r,high).total}));
}
export function compare(samples,rates=chanceRates,observed=false){
  const stats=MACHINES.map((_,i)=>combine(samples.flatMap(x=>x.rows.filter(d=>d.i===i))));
  const rows=stats.map(x=>model(x,rates,observed)),pool=hall(rows);
  return rows.map((x,i)=>({...score(x,pool),solo:score(x).total,stats:stats[i]}));
}
// Leave one independent four-cabinet session out at a time. Recompute
// both progressive pot prices on every replicate, preserving their
// covariance with each cabinet's ordinary payouts and entry frequency.
export function estimate(samples){
  const groups=MACHINES.map((_,i)=>samples.flatMap(s=>s.rows.filter(r=>r.i===i)));
  const n=groups[0].length;
  if(n<3||groups.some(rs=>rs.length!==n||rs.some(r=>r.shots!==rs[0].shots||
      JSON.stringify(r.policy)!==JSON.stringify(rs[0].policy))))throw Error('Need replicated runs of a fixed strategy');
  const rows=compare(samples);
  const leaveOne=Array.from({length:n},(_,skip)=>{
    const models=groups.map(rs=>model(combine(rs.filter((_,j)=>j!==skip))));
    const mix=hall(models);
    return models.map(m=>score(m,mix).total);
  });
  return rows.map((r,i)=>{
    const terms=leaveOne.map(list=>list[i]),avg=mean(terms);
    const se=Math.sqrt((n-1)*mean(terms.map(x=>(x-avg)**2)));
    return {...r,se,low:r.total-1.96*se,high:r.total+1.96*se};
  });
}
export const read=path=>JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''));
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const samples=process.argv.slice(2).map(read);
  if(!samples.length)throw Error('Pass the results of tools/measure.mjs');
  const rows=compare(samples),obs=compare(samples,chanceRates,true);
  console.log('Cabinet              Shots    Base   Other   Fixed  Growth   Mixed    Solo  Observed*');
  for(const [i,r] of rows.entries())console.log(r.name.padEnd(16),String(r.shots).padStart(9),
    ...[r.base,r.minor,r.fixed,r.growth,r.total,r.solo,obs[i].total].map(x=>x.toFixed(5).padStart(7)));
  console.log('*Observed regular reel and wheel results. All columns use exact chance means.');
  if(samples.every(s=>s.config.repeat>=3)){
    for(const r of estimate(samples))console.log(r.name.padEnd(16)+'approximate 95% interval '+(100*r.low).toFixed(2)+'–'+(100*r.high).toFixed(2)+'%');
  }
}
