// Offline design aid. Print fixed candidate tables from completed simulation
// records. Nothing in the live game reads, writes or adapts odds here.
import {pathToFileURL} from 'node:url';
import {JP_BASE,EXJP_BASE,RATE_SCALE,chanceRates,dragonTicket,dragonTicketCount} from '../web/progressive.mjs';
import {mean,read,model,combine,hall,score,compare,mixBounds} from './balance.mjs';

const dragonMeans=[false,true].map(ex=>mean(Array.from({length:dragonTicketCount(ex)},
  (_,k)=>dragonTicket(ex,k).value)));
const standardMeans=[mean([3,5,8]),mean([25,40,60])];
const scale=RATE_SCALE;

// Approximate the historic frequency of each pot per million misses. Using
// the same ratios across cabinets reduces sensitivity to the hall mix.
export function suggest(rows,{target=.9895,jpPerMillion=55,exPerMillion=22}={}){
  const stats=chanceRates.map((_,i)=>combine(rows.filter(r=>r.i===i)));
  const j=jpPerMillion/1e6,e=exPerMillion/1e6;
  const pool=hall([{misses:1,jpWins:j,exWins:e}]);
  const pots=j*(JP_BASE+pool.jp)+e*(EXJP_BASE+pool.ex);
  const candidates=stats.map((r,i)=>{
    const {entries:d,misses:m,base}=model(r);
    const [small,medium]=i?standardMeans:dragonMeans;
    if(!(d>0&&m>0))throw Error('Incomplete runs for cabinet '+i);
    // Among chance entries J wins JP, U upgrades, Q wins EXJP.
    // Ordinary awards average (1-J-U)*small + (U-Q)*medium per entry.
    const J=j*m/d,Q=e*m/d;
    const U=((target-base-m*pots)/d-small*(1-J)+medium*Q)/(medium-small);
    if(!(Q<U&&U<1-J))throw Error('No fixed solution at these pot frequencies for cabinet '+i);
    const idealJ=scale*J,idealU=scale*U,product=scale*scale*Q;
    let best;
    for(let jp=Math.max(1,Math.round(idealJ)-3);jp<=Math.round(idealJ)+3;jp++){
      const min=Math.max(1,Math.round(idealU)-175),max=Math.min(scale-jp-1,Math.round(idealU)+175);
      for(let upgrade=min;upgrade<=max;upgrade++){
        const mid=Math.round(product/upgrade);
        for(let ex=Math.max(1,mid-4);ex<=Math.min(scale-1,mid+4);ex++){
          const rates={jp,upgrade,ex},x=model(r,{[i]:rates});
          const solo=score(x).total,mixed=score(x,pool).total;
          // Minimize deviations from the target and prefer fairly priced
          // progressive pots across both light and heavy play on this board.
          const loss=Math.abs(target-solo)+Math.abs(target-mixed)+
            .025*Math.abs(jp/idealJ-1)+.075*Math.abs(upgrade*ex/product-1);
          if(!best||loss<best.loss)best={loss,rates};
        }
      }
    }
    if(!best)throw Error('No nearby integer rates for cabinet '+i);
    return best.rates;
  });
  const projected=compare([{rows:stats}],candidates);
  return {candidates,projected,bounds:mixBounds(projected)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const paths=process.argv.slice(2);
  if(!paths.length)throw Error('Pass simulation results for all four cabinets');
  const rows=paths.flatMap(p=>read(p).rows);
  for(const group of Object.values(Object.groupBy(rows,r=>r.i))){
    if(new Set(group.map(r=>JSON.stringify(r.policy))).size!==1)throw Error('Use one policy per board');
  }
  const {candidates,projected,bounds}=suggest(rows);
  console.log('Candidate basis points and provisional mixed, solo, min and max returns');
  for(const [i,r] of projected.entries()){
    const {jp,upgrade,ex}=candidates[i];
    console.log(r.name,jp,upgrade,ex,...[r.total,r.solo,bounds[i].min,bounds[i].max].map(x=>(100*x).toFixed(3)+'%'));
  }
  console.log('Changing bonus odds changes the timing of some draws. Re-run the physics trials at any new settings.');
}
