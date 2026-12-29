import {basePool} from './progressive.mjs';
export const validRoomKey=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
// Public lobbies are short leases, owned by the same run as the active save.
// The invite code stays on the owner's device. Guests see an opaque peer address.
const lease=45000;
const invalid={error:'invalid'},stale={error:'stale'};
const address=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const between=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
const valid=r=>r&&address(r.address)&&typeof r.nickname==='string'&&
  r.nickname===r.nickname.trim()&&/^[\p{L}\p{N} ._'\-]{1,16}$/u.test(r.nickname)&&
  between(r.cabinet,0,3)&&between(r.tray,1,9999)&&between(r.seconds,10,1800)&&between(r.seats,1,7);

export async function handleRooms(db,m,auth,session){
  const now=Date.now(),owner=auth.id;
  const query=(sql,...args)=>db.prepare(sql).bind(...args);
  // Login on the other platform and an old game on the same platform must
  // never be able to publish over the current game.
  const active='SELECT id FROM players WHERE id=? AND active=? AND platform=? AND '+auth.key+'=? AND '+auth.expiry+'>?';
  const args=[owner,session,auth.platform,auth.hash,now];
  if(m.op==='begin'||m.op==='meters'){
    if(!validRoomKey(m.roomKey))return invalid;
    if(!await query(active,...args).first())return stale;
    if(m.op==='meters'){
      const row=await query('SELECT state FROM match_pots WHERE id=?',m.roomKey).first();
      return row?{meters:JSON.parse(row.state)}:invalid;
    }
    // The first insert snapshots only the two decimal amounts, never the
    // solo win counters. Repeating start is safe after a lost response.
    const [,,result]=await db.batch([
      query('DELETE FROM match_pots WHERE id IN (SELECT id FROM match_pots WHERE updated<? AND id<>? LIMIT 32)',now-86400000,m.roomKey),
      query("INSERT OR IGNORE INTO match_pots(id,owner,session,version,state,writer,updated) "+
        "SELECT ?,?,?,0,json_set(?,'$.jp',json_extract(state,'$.jp'),'$.ex',json_extract(state,'$.ex')),'',? FROM pools WHERE id=1",
        m.roomKey,owner,session,JSON.stringify(basePool()),now),
      query('UPDATE match_pots SET updated=? WHERE id=? AND owner=? AND session=? RETURNING state',now,m.roomKey,owner,session)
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
