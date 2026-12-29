import {basePool,settle,rulesVersion,ballCount,validStream,chanceRates} from './progressive.mjs';

const keyOf=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
const errors = {bad:400,busy:503,expired:401,conflict:409,slow:429};
const parse=s=>JSON.parse(s);
const encode=JSON.stringify;
const liveSQL='SELECT state,version FROM pools WHERE id=1';
const seatSQL='SELECT seq, collected, receipt, allowance, updated FROM seats WHERE id=?';
// A short, in-memory burst limit on new anonymous seats. Active seats do not
// use this bucket and we never need an IP address to implement it.
let openAfter=0;
function allowSeat(){
  const now=Date.now();
  openAfter=Math.max(openAfter,now-15000);
  if(openAfter>now)return false;
  openAfter+=150;
  return true;
}
function read(stmt){return stmt.first()}
export async function snapshot(db){
  const row=await read(db.prepare(liveSQL));return row?parse(row.state):basePool();
}
export async function processMessage(db,m,rand){
  if(!m||typeof m!=='object'||m.v!==rulesVersion)return {error:'bad'};
  if(m.action==='open'){
    // Opaque session capabilities are only returned once and never stored in
    // plaintext. No account, contact or device information is collected.
    const token=crypto.randomUUID()+crypto.randomUUID();
    const id=await keyOf(token);
    const now=Date.now();
    const [,,live]=await db.batch([
      db.prepare('INSERT OR IGNORE INTO pools (id,version,state,writer) VALUES (1,0,?,?)').bind(encode(basePool()),''),
      db.prepare('INSERT INTO seats (id,seq,collected,receipt,allowance,updated) VALUES (?,0,0,?,?,?)').bind(id,'',now-24000,now),
      db.prepare(liveSQL),
    ]);
    return {token,pool:parse(live.results[0].state),seq:0,progress:0};
  }
  if(m.action!=='play'||typeof m.token!=='string'||!/^[-a-f0-9]{72}$/.test(m.token)||
    !Number.isSafeInteger(m.seq)||m.seq<1||m.seq>2000000000||
    !validStream(m.outcomes))return {error:'bad'};
  const id=await keyOf(m.token);
  // Reads can race. A conditional update writes a unique marker, then the
  // same atomic D1 batch writes the receipt only for its own winning marker.
  // A retry returns the original award, never a second roll or contribution.
  for(let trial=0;trial<8;trial++){
    const [a,b]=await db.batch([db.prepare(liveSQL),db.prepare(seatSQL).bind(id)]);
    const player=b.results[0],state=a.results[0];
    if(!player||!state)return {error:'expired'};
    const live=parse(state.state);
    if(player.seq===m.seq){
      const prior=parse(player.receipt);
      if(prior.outcomes!==m.outcomes)return {error:'conflict'};
      return {...prior,pool:live};
    }
    if(player.seq+1!==m.seq)return {error:'conflict'};
    const cost=Math.max(m.outcomes.length*90,ballCount(m.outcomes)*370);
    const now=Date.now(), allowance=Math.max(player.allowance,now-26000)+cost;
    if(allowance>now+1500)return {error:'slow',retry:allowance-now};
    const {pool,progress,awards}=settle(live,player.collected,m.outcomes,rand);
    const receipt={seq:m.seq,outcomes:m.outcomes,progress,awards};
    const writer=crypto.randomUUID();
    const [claim,record]=await db.batch([
      db.prepare('UPDATE pools SET state=?, version=?, writer=? WHERE id=1 AND version=? AND EXISTS (SELECT 1 FROM seats WHERE id=? AND seq=?)')
        .bind(encode(pool),pool.version,writer,state.version,id,player.seq),
      db.prepare('UPDATE seats SET seq=?, collected=?, receipt=?, allowance=?, updated=? WHERE id=? AND seq=? AND EXISTS (SELECT 1 FROM pools WHERE id=1 AND writer=?)')
        .bind(m.seq,progress,encode(receipt),allowance,now,id,player.seq,writer),
    ]);
    if(claim.meta.changes===1 && record.meta.changes===1)return {...receipt,pool};
  }
  return {error:'busy'};
}

export async function servePool(request,db,extraOrigin=''){
  const origin=request.headers.get('origin')||'';
  const allowed=!origin||origin==='https://tamaya.invalid'||origin===new URL(request.url).origin||
    origin===extraOrigin||/^http:\/\/(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?$/.test(origin);
  const headers={'Content-Type':'application/json;charset=utf-8','Cache-Control':'no-store',
    'Vary':'Origin','X-Content-Type-Options':'nosniff','Access-Control-Allow-Methods':'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600'};
  if(allowed&&origin)headers['Access-Control-Allow-Origin']=origin;
  const reply=(data,status=200)=>new Response(JSON.stringify({v:rulesVersion,...data}),{status,headers});
  if(!allowed)return reply({error:'origin'},403);
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
  try{
    if(request.method==='GET')return reply({pool:await snapshot(db),rates:chanceRates});
    if(request.method!=='POST')return reply({error:'method'},405);
    if(Number(request.headers.get('content-length')||0)>768||!request.body)return reply({error:'bad'},400);
    const reader=request.body.getReader();
    const decoder=new TextDecoder();
    let body='',size=0;
    while(true){
      const {value,done}=await reader.read();if(done)break;
      size+=value.byteLength;
      if(size>768){reader.cancel();return reply({error:'bad'},413)}
      body+=decoder.decode(value,{stream:true});
    }
    let input;
    try{input=JSON.parse(body+decoder.decode())}catch{return reply({error:'bad'},400)}
    if(input?.action==='open'&&!allowSeat())return reply({error:'slow',retry:1200},429);
    const result=await processMessage(db,input);
    return reply(result,errors[result.error]||200);
  }catch{return reply({error:'busy'},503)}
}

