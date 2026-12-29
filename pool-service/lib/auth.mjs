import {scryptSync, pbkdf2Sync, randomBytes, timingSafeEqual, createHash} from 'node:crypto';
import {Buffer} from 'node:buffer';

const iterations=16384;
const digest=value=>createHash('sha256').update(value).digest('hex');
export const ADMIN_ID=digest('tamaya:admin69');
const tokenKey=token=>digest('session:'+token);
export const isAdmin=record=>record?.role==='admin'&&record.id===ADMIN_ID&&record.username==='Admin69';
// Never promote a pre-existing registration. Only the server's installation
// secret can seed this reserved account. Replays never reset the password.
export async function provisionAdmin(db,config){
  if(!config||!/^[a-f0-9]{32}$/.test(config.salt)||!/^[a-f0-9]{64}$/.test(config.verifier)||
    !/^[a-f0-9]{64}$/.test(config.activation))return false;
  await stmt(db,"INSERT OR IGNORE INTO accounts (id,username,salt,verifier,iterations,role) VALUES (?,'Admin69',?,?,?,'admin')",
    ADMIN_ID,config.salt,config.verifier,iterations).run();
  const row=await stmt(db,'SELECT id,role,username FROM accounts WHERE id=?',ADMIN_ID).first();
  return isAdmin(row);
}
const fields=native=>native?['device','expires','Windows']:['link','deadline','Browser'];
const stmt=(db,sql,...args)=>db.prepare(sql).bind(...args);
const valid=v=>typeof v==='string'&&v.length<=40&&Array.from(v).length>=6&&Array.from(v).length<=20&&!/[\u0000-\u001f\u007f]/.test(v);
// N=16384, r=8, p=5. Keep the prior format readable for any pre-release accounts.
function derive(word,salt,count){
  const bytes=Buffer.from(salt,'hex');
  if(count===220000)return pbkdf2Sync(word,bytes,count,32,'sha512');
  if(count!==iterations)throw Error('Verifier format');
  return scryptSync(word,bytes,32,{N:iterations,r:8,p:5,maxmem:32*1024*1024});
}
async function throttle(db,id,address,now){
  const bucket=(key,ttl)=>stmt(db,
    'INSERT INTO login_limits(id,attempts,until) VALUES (?,1,?) ON CONFLICT(id) DO UPDATE SET attempts=CASE WHEN until<=? THEN 1 ELSE attempts+1 END, until=CASE WHEN until<=? THEN excluded.until ELSE until END RETURNING attempts',
    key,now+ttl,now,now);
  const [name,source]=await db.batch([bucket('u'+id,120000),bucket('s'+digest('ip:'+address),60000)]);
  if(Math.random()<.025)await stmt(db,'DELETE FROM login_limits WHERE id IN (SELECT id FROM login_limits WHERE until<? LIMIT 100)',now).run();
  return name.results[0].attempts<=10&&source.results[0].attempts<=(address?60:150);
}
export async function authenticate(db,m,native,address){
  const now=Date.now();
  if(!valid(m.username)||!valid(m.password)||m.username!==m.username.trim()||
      /[\p{Cf}\p{Cs}]/u.test(m.username))return {error:'length'};
  const username=m.username.normalize('NFC');
  if(!valid(username))return {error:'length'};
  const id=digest('tamaya:'+username.toLowerCase());
  if(m.action==='register'&&id===ADMIN_ID)return {error:'taken'};
  if(!await throttle(db,id,address,now))return {error:'limited'};
  const register=m.action==='register';
  const record=register?null:await stmt(db,'SELECT id,username,role,salt,verifier,iterations FROM accounts WHERE id=?',id).first();
  const salt=record?.salt??randomBytes(16).toString('hex');
  let hash;
  try{hash=derive(m.password,salt,record?.iterations??iterations)}
  catch(err){
    console.error('Tamaya password processing unavailable',err instanceof RangeError?'range':err instanceof TypeError?'type':'runtime');
    return {error:'unavailable'};
  }
  if(register){
    const created=await stmt(db,'INSERT OR IGNORE INTO accounts(id,username,salt,verifier,iterations) VALUES (?,?,?,?,?)',
      id,username,salt,hash.toString('hex'),iterations).run();
    if(!created.meta.changes)return {error:'taken'};
  }else if(!record||!timingSafeEqual(hash,Buffer.from(record.verifier,'hex')))return {error:'credentials'};
  if(id===ADMIN_ID||record?.role==='admin'){
    if(!isAdmin(record))return {error:'credentials'};
    return {needsKey:true};
  }
  return issueSession(db,id,native);
}
export async function issueSession(db,id,native){
  const now=Date.now(),admin=id===ADMIN_ID;
  if(admin&&!await stmt(db,"SELECT account FROM security_keys WHERE account=?",id).first())return {error:'key'};
  // Only the hash of each random grant is saved. Rotate on every login.
  const [key,expiry,platform]=fields(native);
  const token=randomBytes(32).toString('hex');
  await db.batch([
    stmt(db,'INSERT OR IGNORE INTO players(id) VALUES (?)',id),
    stmt(db,'UPDATE players SET '+key+'=?, '+expiry+'=?, active=CASE WHEN platform=? THEN NULL ELSE active END WHERE id=?',
      tokenKey(token),now+(admin?3600000:7*86400000),platform,id),
    stmt(db,'DELETE FROM login_limits WHERE id=?','u'+id)
  ]);
  return {token,role:admin?'admin':'user'};
}
export async function resolveSession(db,token,native){
  if(typeof token!=='string'||!/^[0-9a-f]{64}$/.test(token))return null;
  const [key,expiry,platform]=fields(native),hash=tokenKey(token);
  const who=await stmt(db,'SELECT players.id,accounts.username,accounts.role FROM players JOIN accounts ON players.id=accounts.id WHERE players.'+key+'=? AND players.'+expiry+'>?',hash,Date.now()).first();
  if(who&&(who.id===ADMIN_ID||who.role==='admin')&&(!isAdmin(who)||
    !await stmt(db,'SELECT account FROM security_keys WHERE account=?',ADMIN_ID).first()))return null;
  return who?{...who,key,expiry,hash,platform}:null;
}
export async function logout(db,auth){
  const {id,key,expiry,hash,platform}=auth;
  await stmt(db,'UPDATE players SET '+key+'=NULL,'+expiry+'=NULL,active=CASE WHEN platform=? THEN NULL ELSE active END WHERE id=? AND '+key+'=?',platform,id,hash).run();
  return {ok:true};
}
