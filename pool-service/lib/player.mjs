import {handleRooms,validRoomKey,scoreTag,recordDraws,matchRecords} from './rooms.mjs';
import {basePool,settle,ballCount,validAward,validProgress,validStream} from './progressive.mjs';

const key=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(x))),v=>v.toString(16).padStart(2,'0')).join('');
const random=()=>crypto.randomUUID().replaceAll('-','');
const login={error:'login'},stale={error:'stale'},invalid={error:'invalid'};
const integer=x=>Number.isSafeInteger(x)&&x>=0&&x<1e12;
const row=(db,sql,...values)=>db.prepare(sql).bind(...values);
const current='SELECT state,version FROM pools WHERE id=1';
const readPlayer='SELECT state,edited_balance,revision,seen,platform,active,receipt,allowance,expires,device,link,deadline FROM players WHERE id=?';
const timeout=24000;
function valid(s){
  const a=s?.account;
  return s?.version===2&&integer(s.wallet)&&integer(s.index)&&s.index<4&&
    Array.isArray(s.powers)&&s.powers.length===4&&s.powers.every(n=>integer(n)&&n<=100)&&
    Array.isArray(s.returns)&&s.returns.length===4&&s.returns.every(r=>r&&[r.shots,r.regular,r.chances].every(integer))&&
    Array.isArray(s.cabinets)&&s.cabinets.length===4&&s.cabinets.every((c,i)=>c?.index===i&&
      [c.tick,c.shots,c.prizes,c.hits,c.jackpots,c.queue].every(integer)&&c.queue<=10&&
      Array.isArray(c.balls)&&c.balls.length<=48&&c.balls.every(b=>Number.isFinite(b?.x+b.y+b.vx+b.vy+b.age))&&
      Array.isArray(c.digits)&&c.digits.length===3&&c.digits.every(n=>integer(n)&&n<=9))&&
    a&&[a.chances,a.earned,a.jpWins,a.exWins].every(integer)&&validProgress(a.progress)&&
    Array.isArray(a.history)&&a.history.length<=20&&a.history.every(x=>validAward(x)&&Number.isSafeInteger(x.time)&&x.time>0)&&
    typeof a.pending==='string'&&a.pending.length<=1024&&/^[MHROWVABCDEKL!]*$/i.test(a.pending);
}
function initial(s){
  // A one-time, explicitly selected pre-account save. Never copy an anonymous
  // seat credential or re-submit its already attempted jackpot requests.
  const {progress,chances,earned,jpWins,exWins,history}=s.account;
  return {...s,account:{progress,chances,earned,jpWins,exWins,history,
    token:'',size:0,seq:0,pending:'',pool:basePool()}};
}
function validateChange(old,s,reduced){
  let balance=old.wallet,shots=0,regular=0;
  for(let i=0;i<4;i++){
    const before=old.returns[i],after=s.returns[i];
    const fired=after.shots-before.shots,won=after.regular-before.regular;
    const c=s.cabinets[i],prev=old.cabinets[i];
    if(fired<0||won<0||c.shots-prev.shots!==fired||c.prizes-prev.prizes!==won||
       c.hits<prev.hits||c.jackpots<prev.jackpots||c.tick<prev.tick)return false;
    shots+=fired;regular+=won;
    after.chances=before.chances;
  }
  if(shots>160||regular>5000)return false;
  balance+=regular-shots;
  // A refill is available once the last ball has been spent, even when a
  // previous award settles between the button press and this checkpoint.
  return s.wallet===balance||(reduced&&balance<0&&s.wallet===0)||(old.wallet<=shots&&s.wallet===balance+1000);
}
function award(s,x,now){
  const a=s.account;
  a.chances++;
  if(x.duel){
    x.points=true;
    a.matchPoints=(a.matchPoints||0)+x.value;
  }else{
    a.earned+=x.value;s.wallet+=x.value;
    s.returns[x.board].chances+=x.value;
  }
  if(x.kind==='JP')a.jpWins++;
  if(x.kind==='EXJP')a.exWins++;
  a.history.unshift({...x,time:now});
  if(a.history.length>20)a.history.pop();
}
async function save(db,id,m,auth){
  const s=m.save;
  if(!valid(s)||!integer(m.revision)||!/^[-a-f0-9]{36}$/.test(m.ticket))return invalid;
  // Retry only the compare-and-swap on the shared pot. A receipt and both
  // balances become visible in one D1 batch, even if the response gets lost.
  const session=await key(m.run);
  const input=s.account.pending;
  // Keep each write within one jackpot ledger. A marker opens a new
  // match segment. Its key travels with the pending queue across retries.
  const match=/^[!a-z]/.test(input);
  const stream=match?input.match(/^(?:![a-z]{0,39}|[a-z]{1,40})/)[0]:(input.match(/^[A-Z]{1,40}/)?.[0]||'');
  const keys=s.account.roomKeys??[];
  if(!Array.isArray(keys)||keys.length>(input.match(/!/g)||[]).length||!keys.every(k=>k===null||validRoomKey(k)))return invalid;
  const supplied=s.account.roomRounds??[];
  if(!Array.isArray(supplied)||supplied.length>keys.length||!supplied.every(k=>k===null||validRoomKey(k)))return invalid;
  // A cabinet from before match scoring may have only queued room keys.
  const rounds=keys.map((_,i)=>supplied[i]??null);
  const tag=match?await scoreTag(session):null;
  if(stream&&!validStream(stream))return invalid;
  for(let attempt=0;attempt<8;attempt++){
    const [profile,hall]=await db.batch([row(db,readPlayer,id),db.prepare(current)]);
    const p=profile.results[0],live=hall.results[0],now=Date.now();
    if(!p||p[auth.key]!==auth.hash||p[auth.expiry]<=now)return login;
    if(p.active!==session)return stale;
    if(p.revision!==m.revision){
      const last=p.receipt&&JSON.parse(p.receipt);
      if(last&&last.ticket===m.ticket)return last;
      return stale;
    }
    const old=JSON.parse(p.state);
    if(old.account.roomKeys?.some((k,i)=>k!==keys[i]))return invalid;
    if(old.account.roomRounds?.some((k,i)=>k!==rounds[i]))return invalid;
    const next=structuredClone(s);
    if(!validateChange(old,next,p.receipt&&JSON.parse(p.receipt).adjustment<0)||!input.startsWith(old.account.pending))return invalid;
    // An admin edit applies to the last committed balance. The active client
    // still plays from the prior snapshot until this ticket is acknowledged.
    const adjusted=p.edited_balance===null?next.wallet:Math.max(0,next.wallet+p.edited_balance-old.wallet);
    const adjustment=adjusted-next.wallet;
    next.wallet=adjusted;
    const cost=Math.max(stream.length*90,ballCount(stream)*370);
    const allowance=Math.max(p.allowance,now-26000)+cost;
    if(allowance>now+1500)return {error:'slow'};
    const pool=JSON.parse(live.state);
    const markerAtStart=stream.startsWith('!');
    const roomKey=(markerAtStart?keys[0]:old.account.roomKey)||null;
    const roundKey=(markerAtStart?rounds[0]:old.account.roundKey)||null;
    const room=match&&roomKey?await row(db,'SELECT state,version FROM match_pots WHERE id=?',roomKey).first():null;
    // Old clients and late receipts from expired rooms use isolated meters.
    // They can never fall back to contributing to the solo pot.
    const meters=room?JSON.parse(room.state):!markerAtStart?old.account.legacyMeters:null;
    const source=match&&meters?{...pool,match:meters}:pool;
    const draw=stream?settle(source,old.account.progress,stream):{pool,progress:old.account.progress,awards:[]};
    const solo=match?pool:draw.pool;
    next.account={...old.account,pool:solo,progress:draw.progress,pending:input.slice(stream.length),
      roomKey,roundKey,roomKeys:keys.slice(markerAtStart?1:0),roomRounds:rounds.slice(markerAtStart?1:0)};
    if(room&&roundKey)recordDraws(draw.pool.match,roundKey,tag,stream,draw.awards);
    if(match)next.account.legacyMeters=room?null:draw.pool.match;
    for(const x of draw.awards)award(next,x,now);
    const result={ticket:m.ticket,revision:p.revision+1,pool:solo,progress:draw.progress,
      count:stream.length,awards:draw.awards,now,wallet:next.wallet,adjustment};
    if(match){result.roomKey=roomKey;result.roundKey=roundKey;result.meters=draw.pool.match}
    const marker=random(),commands=[];
    const guard=' AND EXISTS (SELECT 1 FROM players WHERE id=? AND active=? AND revision=? AND edited_balance IS ?)';
    const params=[id,session,p.revision,p.edited_balance];
    let check='',bind=[];
    if(room){
      commands.push(row(db,'UPDATE match_pots SET version=?,state=?,writer=?,updated=? WHERE id=? AND version=?'+guard,
        room.version+1,JSON.stringify(result.meters),marker,now,roomKey,room.version,...params));
      check=' AND EXISTS (SELECT 1 FROM match_pots WHERE writer=? AND id=?)';bind=[marker,roomKey];
    }else if(stream&&!match){
      commands.push(row(db,'UPDATE pools SET version=?,state=?,writer=? WHERE id=1 AND version=?'+guard,
        solo.version,JSON.stringify(solo),marker,live.version,...params));
      check=' AND EXISTS (SELECT 1 FROM pools WHERE writer=? AND id=1)';bind=[marker];
    }
    commands.push(row(db,'UPDATE players SET state=?,edited_balance=NULL,revision=revision+1,receipt=?,allowance=?,seen=?,active=? WHERE id=? AND active=? AND revision=? AND edited_balance IS ?'+check,
      JSON.stringify(next),JSON.stringify(result),allowance,now,m.end?null:session,...params,...bind));
    const changes=await db.batch(commands);
    if(changes.at(-1).meta.changes===1)return result;
  }
  return {error:'busy'};
}

export async function handlePlayer(db,m,auth){
  if(!auth)return login;
  const {id,key:field,expiry,hash,platform}=auth;
  const now=Date.now();
  if(m.action==='info'){
    const p=await row(db,'SELECT state IS NOT NULL AS saved,active,platform,seen FROM players WHERE id=?',id).first();
    return {player:auth.username,role:auth.role,saved:!!p.saved,playing:p.active&&p.seen>now-timeout?p.platform:null};
  }
  if(typeof m.run!=='string'||!/^[0-9a-f-]{36}$/.test(m.run))return invalid;
  const session=await key(m.run);
  if(m.action==='rooms')return handleRooms(db,m,auth,session);
  if(m.action==='start'){
    const first=m.initial&&valid(m.initial)?JSON.stringify(initial(m.initial)):null;
    const [_,claimed]=await db.batch([
      row(db,'INSERT OR IGNORE INTO pools (id,version,state,writer) VALUES (1,0,?,?)',JSON.stringify(basePool()),''),
      row(db,"UPDATE players SET state=CASE WHEN edited_balance IS NULL THEN COALESCE(state,?) ELSE json_set(COALESCE(state,?),'$.wallet',edited_balance) END,"+
        ' edited_balance=NULL,active=?,platform=?,seen=? WHERE id=? AND (state IS NOT NULL OR ?=1) AND (active IS NULL OR active=? OR seen<? OR ?=1)'+
        ' AND '+field+'=? AND '+expiry+'>? RETURNING state,revision',
        first,first,session,platform,now,id,first?1:0,session,now-timeout,m.takeover===true?1:0,hash,now)
    ]);
    const p=claimed.results[0];
    return p?{save:JSON.parse(p.state),revision:p.revision,scoreTag:await scoreTag(session),matchRecords:await matchRecords(db,id)}:{error:'occupied'};
  }
  if(m.action==='ping'){
    const p=await row(db,'UPDATE players SET seen=? WHERE id=? AND active=? RETURNING edited_balance IS NOT NULL AS sync',now,id,session).first();
    return p?{ok:true,sync:!!p.sync}:stale;
  }
  if(m.action==='save')return save(db,id,m,auth);
  return invalid;
}
