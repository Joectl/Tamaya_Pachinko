// One rule set for the online service, private tables and debug sessions.
// Meters are published in balls. Arithmetic below uses integer hundredths
// so that repeated additions cannot lose a ball at an integer boundary.
export const JP_BASE=1000, EXJP_BASE=5000, JP_STEP=5, EXJP_STEP=25;
export const rulesVersion=10;
export const SPIN_CAPACITY=10;
export const goals=['777','Catch V','Gold slice','3 colors'];
export const qualify=[
  'Only 777 starts a JP Chance. Each regular spin has a 5% chance of 777.',
  'Catch V while the wings are open.',
  'Land on the gold JP Chance slice. Numbered slices pay balls only.',
  'Collect all three tulip colors to begin a festival.'
];
export const reveal=['Dragon reels','Sakura wings','Koi wheel','Festival tulips'];
// One basis point is 0.01%. These are fixed rates. Player history, balance
// and pot size never change the chance of winning. EXJP is conditional on
// entering the second round. The different entry frequencies are measured
// from actual ball trajectories in tools/measure.mjs.
export const RATE_SCALE=10000;
export const chanceRates=Object.freeze([
  {jp:195,upgrade:725,ex:1080}, // Crimson Dragon
  {jp:34,upgrade:1069,ex:127}, // Sakura Moon
  {jp:74,upgrade:1990,ex:149}, // Koi Current
  {jp:35,upgrade:755,ex:187}, // Lucky Neko
].map(row=>Object.freeze({...row,small:RATE_SCALE-row.jp-row.upgrade,medium:RATE_SCALE-row.ex})));
export const rateText=bp=>(bp/100)+'%';
export const dragonGuide='777 wins JP. 999 opens EXJP Chance. All other results pay the sum of the three digits, including zeros.';
export const dragonExGuide='777 wins EXJP. All three reels can show zero. Every other result pays its numeric value, from 000 to 999.';
export const ordinaryStopCount=ex=>ex?999:998;
// Enumerate each ordinary stop once, in numeric order, skipping reserved results.
export function ordinaryDragon(ex,rank){
  const size=ordinaryStopCount(ex);
  if(!Number.isInteger(rank)||rank<0||rank>=size)throw Error('Invalid ordinary reel index');
  // Both strips have ten digits. Skip 777. The JP range also ends before 999.
  const value=rank+(rank>=777?1:0),reels=String(value).padStart(3,'0');
  return {reels,value:ex?value:Number(reels[0])+Number(reels[1])+Number(reels[2])};
}
// Tickets are drawn only after the jackpot and upgrade tests have failed.
// Each block contains all ordinary ranks. Only the last block is weighted,
// leaving at least one ticket for every legal stop, including EXJP 000.
export const dragonTicketCount=ex=>ordinaryStopCount(ex)*(ex?2:4);
export function dragonTicket(ex,ticket){
  const n=ordinaryStopCount(ex),count=dragonTicketCount(ex);
  if(!Number.isInteger(ticket)||ticket<0||ticket>=count)throw Error('Invalid Dragon ticket');
  const stop=ordinaryDragon(ex,ticket%n);
  if(ticket<count-n)return stop;
  if(ex){
    // For each last digit other than 7, the two prices 77x ± 10d have
    // the same total as two 77x stops. Use d = 2..13 in matched pairs.
    // In particular, no ticket can create a 777 or change the prize mean.
    const last=stop.value%10,d=Math.abs(Math.floor(stop.value/10)-77);
    if(last!==7&&d>=2&&d<=13)return {reels:'77'+last,value:770+last};
  }else{
    // JP can use the exact same digit sum. Split overlapping sums between
    // the 77 and 99 prefixes, excluding both reserved triples.
    const a=stop.value-14,b=stop.value-18;
    const sevens=a>=0&&a<=9&&a!==7,nines=b>=0&&b<=8;
    if(sevens||nines)return {reels:sevens&&(!nines||ticket%2===0)?'77'+a:'99'+b,value:stop.value};
  }
  return stop;
}
export const validBoard=n=>Number.isInteger(n)&&n>=0&&n<=3;
// Recheck reel labels against the credit amount before they reach the HUD.
// v3 receipts have no reel field and can still be replayed after an update.
export function validAward(a){
  if(!a||!validBoard(a.board)||!Number.isSafeInteger(a.value)||a.value<0||a.value>=1e11)return false;
  const {stage,kind,reels,value}=a,ex=stage==='EXJP';
  if(!ex&&stage!=='JP')return false;
  // 000 completes a draw with no credit. No other award may be zero.
  if(value===0)return a.board===0&&kind===(ex?'medium':'small')&&reels==='000';
  if(a.board!==0||reels===undefined){
    if(reels!==undefined)return false;
    return kind===stage||(ex?kind==='medium'&&[25,40,60].includes(value):kind==='small'&&[3,5,8].includes(value));
  }
  if(typeof reels!=='string'||!/^[0-9]{3}$/.test(reels))return false;
  if(kind===stage)return reels==='777';
  if(reels==='777')return false;
  if(ex)return kind==='medium'&&Number(reels)===value;
  return kind==='small'&&reels!=='999'&&
    Number(reels[0])+Number(reels[1])+Number(reels[2])===value;
}
export const potText=n=>n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
export const validProgress=n=>Number.isInteger(n)&&n>=0&&n<16777216;
export const validStream=s=>typeof s==='string'&&/^[MHROWVABCDEKL!]{1,40}$/i.test(s);
export const ballCount=s=>s.replace(/[!DEKL]/gi,'').length;
export function basePool(){
  return {jp:JP_BASE,ex:EXJP_BASE,version:0,misses:0,hits:0,chances:0,jpWins:0,exWins:0,
    previous:'',lastWin:0};
}
const hundredths=n=>Math.round(n*100);
const exact=n=>Number.isSafeInteger(hundredths(n))&&hundredths(n)/100===n;
function validMeters(p){
  return !!p&&['version','misses','hits','jpWins','exWins','lastWin'].every(
    k=>Number.isSafeInteger(p[k])&&p[k]>=0)&&p.jp>=JP_BASE&&p.ex>=EXJP_BASE&&exact(p.jp)&&exact(p.ex)&&
    ['','JP','EXJP'].includes(p.previous);
}
export function validPool(p){
  return validMeters(p)&&(p.match===undefined||validMeters(p.match));
}
export function playPool(pool,match){
  return match?(pool.match??{...basePool(),jp:pool.jp,ex:pool.ex}):pool;
}
export function choose(limit){
  const word=new Uint32Array(1),end=4294967296-4294967296%limit;
  do{crypto.getRandomValues(word)}while(word[0]>=end);
  return word[0]%limit;
}
export function resolveChance(pool,board,roll=choose){
  if(!validBoard(board))throw Error('Unknown cabinet');
  const rate=chanceRates[board],x=roll(RATE_SCALE);
  const ex=x>=rate.jp&&x<rate.jp+rate.upgrade;
  const stage=ex?'EXJP':'JP';
  pool.chances=(pool.chances||0)+1;
  if(ex?roll(RATE_SCALE)<rate.ex:x<rate.jp){
    const key=ex?'ex':'jp',value=Math.floor(hundredths(pool[key])/100);
    pool[key]=ex?EXJP_BASE:JP_BASE;
    pool[key+'Wins']++;pool.previous=stage;pool.lastWin=value;
    return {board,stage,kind:stage,value,...(board===0?{reels:'777'}:{})};
  }
  const kind=ex?'medium':'small';
  if(board===0){
    // The final digits are part of the durable receipt. The client always
    // shows 999 for the first leg of any Dragon upgrade, then these digits.
    return {board,stage,kind,...dragonTicket(ex,roll(dragonTicketCount(ex)))};
  }
  return {board,stage,kind,value:(ex?[25,40,60]:[3,5,8])[roll(3)]};
}
// Compact per-seat state fits the original integer progress column. One
// 12-bit record per play mode keeps an unfinished solo spin or flower set
// separate from a match. A new match clears only the latter record.
const unpack=n=>({dragon:n&15,wheel:(n>>4)&15,open:(n>>8)&1,colors:(n>>9)&7});
const pack=s=>s.dragon|(s.wheel<<4)|(s.open<<8)|(s.colors<<9);
export function settle(input,progress,stream,roll=choose){
  if(!validPool(input)||!validProgress(progress)||!validStream(stream))throw Error('Invalid play data');
  const pool={...input},solo=unpack(progress);
  let duel=unpack(progress>>12);
  const awards=[];
  // Online saves supply the owner's room meters. For legacy saves with
  // no room identifier, start an isolated copy at the first match event.
  let match=input.match?{...input.match}:null;
  if(match)pool.match=match;
  const award=(board,source)=>{
    const result=resolveChance(source===duel?match:pool,board,roll);
    if(source===duel)result.duel=true;
    awards.push(result);
  };
  for(const letter of stream){
    const c=letter.toUpperCase();
    if(!match&&(letter!==c||c==='!')){
      match=playPool(pool,true);pool.match=match;
    }
    if(c==='!'){duel=unpack(0);continue}
    const s=c===letter?solo:duel;
    const pots=s===solo?pool:match;
    if(c==='M'){
      pots.misses++;
      pots.jp=(hundredths(pots.jp)+JP_STEP)/100;
      pots.ex=(hundredths(pots.ex)+EXJP_STEP)/100;
      continue;
    }
    // The only qualifying stops are a Dragon 777 (D) and the Koi
    // JP Chance slice (K). All other Dragon and Koi stops are E and L.
    // Each stop consumes one previously accepted turn, never a second ball.
    if(c==='D'||c==='E'){
      if(s.dragon>0){s.dragon--;if(c==='D')award(0,s)}
      continue;
    }
    if(c==='K'||c==='L'){
      if(s.wheel>0){s.wheel--;if(c==='K')award(2,s)}
      continue;
    }
    pots.hits++;
    switch(c){
      case 'H':break; // Plain catch or a feature already in progress.
      case 'R':s.dragon=Math.min(SPIN_CAPACITY+1,s.dragon+1);break;
      case 'W':s.wheel=Math.min(SPIN_CAPACITY+1,s.wheel+1);break;
      case 'O':s.open=1;break;
      case 'V':if(s.open){s.open=0;award(1,s)}break;
      case 'A':case 'B':case 'C':
        s.colors|=1<<(c.charCodeAt(0)-65);
        if(s.colors===7){s.colors=0;award(3,s)}
        break;
    }
  }
  if(/[a-z]/.test(stream))match.version++;
  pool.version++;
  return {pool,progress:pack(solo)|(pack(duel)<<12),awards};
}

