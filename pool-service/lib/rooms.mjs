import {basePool} from './progressive.mjs';
export const validRoomKey=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
// Anonymous seat identifiers are distinct from the active save token. A
// participant cannot credit someone else's seat by supplying its public tag.
export async function scoreTag(session){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('tamaya-score:'+session));
  return Array.from(new Uint8Array(bytes,0,16),v=>v.toString(16).padStart(2,'0')).join('');
}
function newBoard(key,roster,ownerTag){
  if(!validRoomKey(key)||!Array.isArray(roster)||roster.length<2||roster.length>8||
    !roster.every(p=>p&&between(p.id,0,7)&&validRoomKey(p.tag))||
    new Set(roster.map(p=>p.id)).size!==roster.length||new Set(roster.map(p=>p.tag)).size!==roster.length||
    !roster.some(p=>p.id===0&&p.tag===ownerTag))return null;
  return {key,rows:roster.map(({id,tag})=>({id,tag,points:0,draws:0,events:0,misses:0}))};
}
// Only server-generated draws are added, under the same compare-and-swap
// as the room pots and ticket. Never take a bonus value from a peer.
export function recordDraws(meters,roundKey,tag,stream,awards){
  const board=meters.scores;
  if(!board||board.key!==roundKey)return;
  const seat=board.rows.find(p=>p.tag===tag);
  if(!seat)return;
  seat.events+=stream.length;
  seat.misses+=(stream.match(/m/g)||[]).length;
  for(const award of awards){
    seat.draws++;seat.points+=award.value;
  }
}
// Public lobbies are short leases, owned by the same run as the active save.
// The invite code stays on the owner's device. Guests see an opaque peer address.
const lease=45000;
const invalid={error:'invalid'},stale={error:'stale'};
const address=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const between=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
const valid=r=>r&&address(r.address)&&typeof r.nickname==='string'&&
  r.nickname===r.nickname.trim()&&/^[\p{L}\p{N} ._'\-]{1,16}$/u.test(r.nickname)&&
  between(r.cabinet,0,3)&&between(r.tray,1,9999)&&between(r.seconds,10,1800)&&between(r.seats,1,7);

// A non-null report is provisional. The owner is the last to report, after
// the other finishers have acknowledged their independent replays. Clear
// the matching reports together so a partial round never appears in records.
export async function matchRecords(db,id){
  const {results}=await db.prepare('SELECT cabinet,COUNT(*) AS played,SUM(won) AS wins,MAX(score) AS highest '+
    'FROM match_results WHERE player=? AND report IS NULL GROUP BY cabinet').bind(id).run();
  const records=Array.from({length:4},()=>({played:0,wins:0,highest:0}));
  for(const {cabinet,played,wins,highest} of results)records[cabinet]={played,wins,highest};
  return records;
}

async function reportRound(db,m,auth,session,active,args){
  const {roomKey,roundKey,cabinet,results}=m;
  if(!validRoomKey(roomKey)||!validRoomKey(roundKey)||!between(cabinet,0,3)||
    !Array.isArray(results)||!between(results.length,2,8))return invalid;
  const query=(sql,...params)=>db.prepare(sql).bind(...params);
  const room=await query('SELECT state,version,owner,session FROM match_pots WHERE id=?',roomKey).first();
  const board=room&&JSON.parse(room.state).scores;
  if(board?.key!==roundKey||board.cabinet!==cabinet)return invalid;
  const tag=await scoreTag(session);
  const seat=board.rows.find(p=>p.tag===tag);
  if(!seat||(seat.id===0)!==(room.owner===auth.id&&room.session===session))return invalid;
  // Identify seats from the signed-in game. Derive points and wins rather
  // than accepting a final score, winner or account ID from the client.
  const rows=[];
  for(const item of results){
    const p=board.rows.find(p=>p.id===item?.id);
    if(!p||!p.events||!between(item.regular,0,(p.events-1)*100)||rows.some(r=>r.id===p.id))return invalid;
    rows.push({id:p.id,regular:item.regular,points:p.points});
  }
  rows.sort((a,b)=>a.id-b.id);
  const mine=rows.find(p=>p.id===seat.id);
  if(!mine||rows[0].id!==0)return invalid;
  const report=JSON.stringify(rows),score=mine.regular+mine.points;
  const won=Number(rows.every(p=>p===mine||p.regular+p.points<score));
  const allowed='EXISTS ('+active+" AND json_extract(state,'$.account.roundKey')=? AND json_extract(state,'$.account.roomKey')=?) "+
    'AND EXISTS (SELECT 1 FROM match_pots WHERE id=? AND version=?)';
  const params=[...args,roundKey,roomKey,roomKey,room.version];
  const write=query('INSERT INTO match_results(player,room,round,seat,cabinet,score,won,report) '+
    'SELECT ?,?,?,?,?,?,?,? WHERE '+allowed+
    ' AND NOT EXISTS (SELECT 1 FROM match_results WHERE room=? AND round=? AND report IS NULL) '+
    'ON CONFLICT DO UPDATE SET score=excluded.score,won=excluded.won,report=excluded.report '+
    'WHERE player=excluded.player AND seat=excluded.seat AND report IS NOT NULL AND json_array_length(report)>=?',
    auth.id,roomKey,roundKey,seat.id,cabinet,score,won,report,...params,roomKey,roundKey,rows.length);
  const commands=[write];
  if(seat.id===0){
    commands.push(query('UPDATE match_results SET report=NULL WHERE room=? AND round=? AND report=? AND '+allowed+
      ' AND (SELECT COUNT(*) FROM match_results WHERE room=? AND round=? AND report=? AND cabinet=?)=?',
      roomKey,roundKey,report,...params,roomKey,roundKey,report,cabinet,rows.length));
  }
  commands.push(query('SELECT score,won,report FROM match_results WHERE player=? AND room=? AND round=? AND seat=? AND cabinet=?',
    auth.id,roomKey,roundKey,seat.id,cabinet));
  const result=(await db.batch(commands)).at(-1).results[0];
  if(!result||result.score!==score||result.won!==won)return {error:'busy'};
  if(result.report===null)return {ok:true,confirmed:true};
  return seat.id!==0&&result.report===report?{ok:true,confirmed:false}:{error:'busy'};
}

export async function handleRooms(db,m,auth,session){
  const now=Date.now(),owner=auth.id;
  const query=(sql,...args)=>db.prepare(sql).bind(...args);
  // Login on the other platform and an old game on the same platform must
  // never be able to publish over the current game.
  const active='SELECT id FROM players WHERE id=? AND active=? AND platform=? AND '+auth.key+'=? AND '+auth.expiry+'>?';
  const args=[owner,session,auth.platform,auth.hash,now];
  if(m.op==='report'){
    if(!await query(active,...args).first())return stale;
    return reportRound(db,m,auth,session,active,args);
  }
  if(m.op==='begin'||m.op==='meters'){
    if(!validRoomKey(m.roomKey))return invalid;
    if(!await query(active,...args).first())return stale;
    if(m.op==='meters'){
      const row=await query('SELECT state FROM match_pots WHERE id=?',m.roomKey).first();
      return row?{meters:JSON.parse(row.state)}:invalid;
    }
    const board=m.roundKey===undefined?null:newBoard(m.roundKey,m.roster,await scoreTag(session));
    if(m.roundKey!==undefined&&!board)return invalid;
    if(m.cabinet!==undefined){
      if(!board||!between(m.cabinet,0,3))return invalid;
      board.cabinet=m.cabinet;
    }
    // Start a fresh score sheet on each round, retaining the room's JP and
    // EXJP. An identical start retried after a lost reply leaves scores intact.
    const start=board?query("UPDATE match_pots SET updated=?,version=version+1,state="+
      "CASE WHEN json_extract(state,'$.scores.key')=? THEN state ELSE json_set(state,'$.scores',json(?)) END "+
      "WHERE id=? AND owner=? AND session=? RETURNING state",now,board.key,JSON.stringify(board),m.roomKey,owner,session):
      query('UPDATE match_pots SET updated=? WHERE id=? AND owner=? AND session=? RETURNING state',now,m.roomKey,owner,session);
    // The first insert snapshots only the two decimal amounts, never the
    // solo win counters. Repeating start is safe after a lost response.
    const [,,,result]=await db.batch([
      query('DELETE FROM match_results WHERE report IS NOT NULL AND room IN (SELECT id FROM match_pots WHERE updated<? AND id<>? LIMIT 32)',now-86400000,m.roomKey),
      query('DELETE FROM match_pots WHERE id IN (SELECT id FROM match_pots WHERE updated<? AND id<>? LIMIT 32)',now-86400000,m.roomKey),
      query("INSERT OR IGNORE INTO match_pots(id,owner,session,version,state,writer,updated) "+
        "SELECT ?,?,?,0,json_set(?,'$.jp',json_extract(state,'$.jp'),'$.ex',json_extract(state,'$.ex')),'',? FROM pools WHERE id=1",
        m.roomKey,owner,session,JSON.stringify(basePool()),now),
      start
    ]);
    return result.results[0]?{meters:JSON.parse(result.results[0].state)}:invalid;
  }
  if(m.op==='list'){
    if(!await query(active,...args).first())return stale;
    const rooms=await query('SELECT r.address,r.nickname,r.cabinet,r.tray,r.seconds,r.seats '+
      'FROM match_rooms r JOIN players p ON p.id=r.owner AND p.active=r.session '+
      'WHERE r.owner<>? AND r.expires>? AND p.seen>? ORDER BY r.address LIMIT 100',
      owner,now,now-24000).run();
    return {rooms:rooms.results};
  }
  if(m.op==='hide'&&address(m.address)){
    await query('DELETE FROM match_rooms WHERE owner=? AND session=? AND address=?',owner,session,m.address).run();
    return {ok:true};
  }
  const r=m.room;
  if(m.op!=='publish'||!valid(r)||r.public!==true)return invalid;
  const [,write]=await db.batch([
    query('DELETE FROM match_rooms WHERE owner IN (SELECT owner FROM match_rooms WHERE expires<=? LIMIT 64)',now),
    query('INSERT OR IGNORE INTO match_rooms (owner,session,address,nickname,cabinet,tray,seconds,seats,expires) '+
      'SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS ('+active+') ON CONFLICT(owner) DO UPDATE SET '+
      'session=excluded.session,address=excluded.address,nickname=excluded.nickname,cabinet=excluded.cabinet,'+
      'tray=excluded.tray,seconds=excluded.seconds,seats=excluded.seats,expires=excluded.expires',
      owner,session,r.address,r.nickname,r.cabinet,r.tray,r.seconds,r.seats,now+lease,...args)
  ]);
  return write.meta.changes===1?{ok:true}:stale;
}
