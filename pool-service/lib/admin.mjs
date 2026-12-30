import {matchRecords} from './rooms.mjs';
import {isAdmin} from './auth.mjs';
import {diagnostics} from './diagnostics.mjs';
import {JP_BASE,EXJP_BASE,validPool} from './progressive.mjs';

const sql=(db,text,...args)=>db.prepare(text).bind(...args);
const uid=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const invalid={error:'invalid'},conflict={error:'conflict'};
const pageSize=12;
const wallet="COALESCE(p.edited_balance,json_extract(p.state,'$.wallet'),1000)";
const accountFields='a.id,a.username,a.role,'+wallet+' AS balance,p.seen,p.active IS NOT NULL AS playing,p.platform';
const accounts=' FROM accounts a LEFT JOIN players p ON p.id=a.id';
function profile(p){
  return {id:p.id,username:p.username,role:p.role,balance:p.balance,
    platform:p.playing&&p.seen>Date.now()-24000?p.platform:null,seen:p.seen||0};
}
async function list(db,m){
  if(typeof m.search!=='string'||m.search.length>48||!Number.isSafeInteger(m.page)||m.page<0||m.page>1000000)return invalid;
  const match=' WHERE instr(lower(a.username),lower(?))>0';
  const search=m.search.trim().normalize('NFC');
  const [count,page]=await db.batch([
    sql(db,'SELECT count(*) AS total FROM accounts a'+match,search),
    sql(db,'SELECT '+accountFields+accounts+match+' ORDER BY a.username COLLATE NOCASE,a.id LIMIT ? OFFSET ?',search,pageSize,m.page*pageSize)
  ]);
  return {total:count.results[0].total,pageSize,accounts:page.results.map(profile)};
}
async function details(db,id){
  if(!uid(id))return invalid;
  const p=await sql(db,'SELECT '+accountFields+',p.state'+accounts+' WHERE a.id=?',id).first();
  if(!p)return {error:'missing'};
  const s=p.state?JSON.parse(p.state):null,a=s?.account;
  // Return only the record fields displayed in the panel. Never return raw
  // save objects, sign-in details, credential IDs or session identifiers.
  const machines=Array.from({length:4},(_,i)=>{
    const c=s?.cabinets[i],r=s?.returns[i];
    return {shots:c?.shots??0,hits:c?.hits??0,bonuses:c?.jackpots??0,prizes:c?.prizes??0,
      soloShots:r?.shots??0,regular:r?.regular??0,awards:r?.chances??0};
  });
  const history=(a?.history||[]).map(({board,stage,kind,value,time,reels,duel,points})=>
    ({board,stage,kind,value,time,reels,duel:duel===true,points:points===true}));
  return {account:profile(p),machines,matchRecords:await matchRecords(db,id),history,chances:a?.chances??0,earned:a?.earned??0,matchPoints:a?.matchPoints??0,
    jpWins:a?.jpWins??0,exWins:a?.exWins??0};
}
const readPool=db=>db.prepare('SELECT state,version FROM pools WHERE id=1').first();
const meters=p=>({JP:Math.round(p.jp*100),EXJP:Math.round(p.ex*100)});
const receipt=(db,ticket)=>sql(db,'SELECT target,before_units AS previous,after_units AS amount FROM admin_changes WHERE ticket=?',ticket).first();
const audit='INSERT INTO admin_changes(ticket,actor,target,before_units,after_units,at) SELECT ?,?,?,?,?,? FROM ';
// Wallet units are balls. Jackpot units are hundredths of a ball.
// The same predicate guards the audit record and its edit in one transaction.
// Duplicate tickets cannot apply an adjustment twice, even after a lost reply.
async function edit(db,m,auth){
  const {ticket,target,mode,units,expected}=m;
  const player=uid(target);
  if((!player&&target!=='JP'&&target!=='EXJP')||!['set','add','subtract'].includes(mode)||
    typeof ticket!=='string'||! /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(ticket)||
    !Number.isSafeInteger(units)||units<0||!Number.isSafeInteger(expected)||expected<0)return invalid;
  const min=player?0:(target==='JP'?JP_BASE:EXJP_BASE)*100;
  const max=player?999999999:99999999999;
  const prior=await receipt(db,ticket);
  if(prior)return prior.target===target?prior:conflict;
  for(let attempt=0;attempt<6;attempt++){
    const source=player?
      await sql(db,'SELECT '+wallet+' AS balance FROM players p WHERE p.id=?',target).first():
      await readPool(db);
    if(!source)return {error:'missing'};
    const pool=player?null:JSON.parse(source.state);
    const before=player?source.balance:meters(pool)[target];
    if(mode==='set'&&before!==expected)return conflict;
    const amount=mode==='set'?units:before+(mode==='add'?units:-units);
    if(!Number.isSafeInteger(amount)||amount<min||amount>max||before===amount)return invalid;
    const record=[ticket,auth.id,target,before,amount,Date.now()];
    let commands;
    if(player){
      const guard=' WHERE p.id=? AND '+wallet+'=?';
      commands=[sql(db,audit+'players p'+guard,...record,target,before),
        sql(db,'UPDATE players AS p SET edited_balance=?'+guard,amount,target,before)];
    }else{
      const guard=' WHERE id=1 AND version=?';
      pool[target==='JP'?'jp':'ex']=amount/100;
      pool.version++;
      if(!validPool(pool))return invalid;
      commands=[sql(db,audit+'pools'+guard,...record,source.version),
        sql(db,'UPDATE pools SET state=?,version=?,writer=?'+guard,JSON.stringify(pool),pool.version,ticket,source.version)];
    }
    try{
      const [log,change]=await db.batch(commands);
      if(log.meta.changes===1&&change.meta.changes===1)return {target,previous:before,amount};
    }catch(err){
      const found=await receipt(db,ticket);
      if(found)return found.target===target?found:conflict;
      throw err;
    }
  }
  return conflict;
}
export async function handleAdmin(db,m,auth){
  // auth is supplied by resolveSession, never by the request body.
  if(!isAdmin(auth))return {error:'forbidden'};
  switch(m.op){
    case 'access':return {diagnostics};
    case 'list':return list(db,m);
    case 'details':return details(db,m.id);
    case 'pots':{
      const p=await readPool(db);
      if(!p)return {error:'missing'};
      const pool=JSON.parse(p.state);
      return {...meters(pool),jpWins:pool.jpWins,exWins:pool.exWins};
    }
    case 'edit':return edit(db,m,auth);
    default:return invalid;
  }
}
