// Loopback only. All profiles and credentials here are disposable.
import assert from 'node:assert/strict';
import {Simulation} from '../web/sim.mjs';
import {basePool} from '../web/progressive.mjs';
import {randomUUID} from 'node:crypto';
const server='http://127.0.0.1:49897';
const run=randomUUID(),other=randomUUID(),label='test-'+randomUUID().slice(0,12),secret=randomUUID().slice(0,20);
const sessions=new Map();
const desk='https://tamaya.invalid';
async function request(message,who=label,route='/api/player'){
  const native=who===desk;
  const r=await fetch(server+route,{method:'POST',redirect:'error',
    headers:{Origin:native?desk:server,'content-type':native?'text/plain;charset=UTF-8':'application/json',
      ...(!native&&sessions.has(who)?{cookie:sessions.get(who)}:{})},
    body:JSON.stringify(message)});
  if(!native&&r.headers.has('set-cookie'))sessions.set(who,r.headers.get('set-cookie').split(';')[0]);
  if(!r.headers.get('content-type')?.includes('application/json'))throw Error('Request '+message.action+' failed with '+r.status);
  if(native&&route==='/api/player')assert.equal(r.headers.get('access-control-allow-origin'),desk);
  return await r.json();
}
function fresh(){
  return {version:2,wallet:1000,index:0,powers:[7,0,30,33],
    cabinets:[0,1,2,3].map(i=>new Simulation(i,47).save()),
    returns:[0,1,2,3].map(()=>({shots:0,regular:0,chances:0})),
    account:{progress:0,chances:0,jpWins:0,exWins:0,earned:0,history:[],pending:'',pool:basePool()}};
}
const info={action:'info'};
assert.equal((await request(info,null)).error,'login');
assert.equal((await request({action:'start',run,initial:fresh()},null)).error,'login');
for(const n of [5,21]){
  for(const field of ['username','password']){
    const d={action:'register',username:label,password:secret,[field]:'a'.repeat(n)};
    assert.equal((await request(d)).error,'length');
  }
}
for(const n of [6,20]){
  const user=randomUUID().replaceAll('-','').slice(0,n);
  const creds={username:user,password:secret.slice(0,n)};
  assert.equal((await request({action:'register',...creds},user)).ok,true);
  assert.equal((await request({action:'logout'},user)).ok,true);
  assert.equal((await request({action:'login',...creds},user)).ok,true);
  assert.equal((await request({action:'logout'},user)).ok,true);
}
const register={action:'register',username:label,password:secret,role:'admin'};
assert.equal((await request({...register,username:'ADMIN69'})).error,'taken');
assert.equal((await request(register)).ok,true);
assert.equal((await request({...register,username:label.toUpperCase()})).error,'taken');
const first=await request(info);
assert.equal(first.player,label);
assert.equal(first.role,'user');
for(const op of ['access','list','details','edit','pots']){
  const admin={action:'admin',op,role:'admin',username:'Admin69'};
  assert.deepEqual(await request(admin),{error:'forbidden'});
  assert.deepEqual(await request(admin,null),{error:'login'});
}
assert.equal(first.saved,false);
const signIn={...register,action:'login'};
assert.equal((await request({...signIn,password:'abcdef'},desk)).error,'credentials');
const {token}=await request({...signIn,username:label.toUpperCase()},desk);
assert.equal(typeof token,'string');
const app=data=>request({...data,device:token},desk);
assert.equal((await app(info)).player,first.player);
assert.deepEqual(await app({action:'admin',op:'access',role:'admin'}),{error:'forbidden'});
const started=await request({action:'start',run,initial:fresh()});
assert.equal(started.revision,0,started.error);
const save=started.save;
assert.equal(save.wallet,1000);
assert.equal((await app({action:'start',run:other})).error,'occupied');
const c=save.cabinets[0],r=save.returns[0];
save.wallet=999;c.shots=3;c.hits=1;c.prizes=2;r.shots=3;r.regular=2;
save.account.pending='MMRD';
const commit={action:'save',save,run,ticket:randomUUID(),revision:0};
const result=await request(commit);
assert.equal(result.revision,1,result.error);
assert.equal(result.awards.length,1);
assert.equal(result.wallet,999+result.awards[0].value);
const replay=await request(commit);
assert.equal(replay.wallet,result.wallet);
assert.equal(replay.pool.version,result.pool.version);
assert.equal((await request({...commit,ticket:randomUUID()})).error,'stale');
const w=await app({action:'start',run:other,takeover:true});
assert.equal(w.save.wallet,result.wallet);
assert.equal(w.save.returns[0].shots,3);
assert.equal(w.save.returns[0].chances,result.awards[0].value);
assert.equal(w.save.account.history.length,1);
assert.equal((await request({action:'ping',run})).error,'stale');
assert.equal((await request(commit)).error,'stale');
const edit={action:'save',run:other,save:w.save,revision:1,ticket:randomUUID()};
w.save.wallet+=10000;
assert.equal((await app(edit)).error,'invalid');
w.save.wallet-=10001;
w.save.index=2;w.save.cabinets[2].shots++;w.save.returns[2].shots++;w.save.account.pending='M';
const closed=await app({...edit,end:true});assert.equal(closed.revision,2,closed.error);
assert.equal(closed.pool.misses,result.pool.misses+1);
const restored=await request({action:'start',run});
assert.equal(restored.save.wallet,result.wallet-1);
assert.equal(restored.save.index,2);
assert.equal(restored.save.cabinets[2].shots,1);
assert.equal(restored.save.account.history.length,1);
assert.equal((await request({...register,username:label+'B',password:'123456'},label+'B')).ok,true);
assert.equal((await request(info,label+'B')).saved,false);
assert.equal((await request({action:'ping',run},label+'B')).error,'stale');
assert.equal((await app({action:'logout'})).ok,true);
assert.equal((await app(info)).error,'login');
assert.equal((await request({action:'logout'})).ok,true);
assert.equal((await request({action:'ping',run})).error,'login');
assert.equal((await request(signIn)).ok,true);
assert.equal((await request({action:'start',run})).save.wallet,result.wallet-1);
const legacy=fresh();legacy.wallet=802;legacy.cabinets[1].shots=198;legacy.returns[1].shots=198;
legacy.account.token='old';legacy.account.pending='M';
const migration=await request({action:'start',run,initial:legacy},label+'B');
assert.equal(migration.save.wallet,802);
assert.equal(migration.save.account.token,'');
assert.equal(migration.save.account.pending,'');
assert.equal((await request({action:'start',run,initial:fresh()},label+'B')).save.wallet,802);
const room={public:true,address:randomUUID().replaceAll('-','').repeat(2),nickname:'Yuki',seats:1,tray:50,seconds:90,cabinet:1};
const rooms=(op,args={})=>request({action:'rooms',run,op,...args},label+'B');
assert.ok((await rooms('publish',{room})).ok);
const nativeGuest=await request(signIn,desk);
const guestRequest=data=>request({...data,device:nativeGuest.token},desk);
const invited=await guestRequest({action:'start',run:other,takeover:true});
assert.ok(invited.save);
const browse=()=>guestRequest({action:'rooms',run:other,op:'list'});
assert.ok((await browse()).rooms.some(r=>r.address===room.address&&r.nickname===room.nickname));
assert.ok((await rooms('hide',{address:room.address})).ok);
assert.ok(!(await browse()).rooms.some(r=>r.address===room.address));
const roomKey=randomUUID().replaceAll('-','');
const playerB=await request({action:'start',run},label+'B');
const roundKey=randomUUID().replaceAll('-','');
const roster=[{id:0,tag:playerB.scoreTag},{id:2,tag:invited.scoreTag}];
const seed=await rooms('begin',{roomKey,roundKey,roster,cabinet:2});
assert.equal(seed.meters.scores.key,roundKey);
playerB.save.account.pending='!mmwk';
playerB.save.account.roomKeys=[roomKey];playerB.save.account.roomRounds=[roundKey];
const match=await request({action:'save',run,save:playerB.save,revision:playerB.revision,ticket:randomUUID()},label+'B');
assert.deepEqual([match.pool.jp,match.pool.ex],[seed.meters.jp,seed.meters.ex]);
assert.equal(match.meters.misses,2);
assert.equal(match.wallet,playerB.save.wallet);
assert.equal(match.meters.scores.rows[0].points,match.awards[0].value);
assert.equal(match.meters.scores.rows[1].points,0);
assert.deepEqual((await guestRequest({action:'rooms',run:other,op:'meters',roomKey})).meters,match.meters);
assert.deepEqual((await rooms('begin',{roomKey,roundKey,roster})).meters,match.meters);
invited.save.account.pending='!mm';
invited.save.account.roomKeys=[roomKey];invited.save.account.roomRounds=[roundKey];
const guestSave=await guestRequest({action:'save',run:other,save:invited.save,revision:invited.revision,ticket:randomUUID()});
assert.equal(guestSave.wallet,invited.save.wallet);
const report={roomKey,roundKey,cabinet:2,results:[{id:0,regular:21},{id:2,regular:5}]};
const confirm=()=>guestRequest({action:'rooms',run:other,op:'report',...report});
assert.ok((await confirm()).ok);
assert.ok((await rooms('report',report)).confirmed);
assert.ok((await rooms('report',report)).confirmed);
assert.ok((await confirm()).confirmed);
const browserRecord=(await request({action:'start',run},label+'B')).matchRecords;
assert.deepEqual(browserRecord[2],{played:1,wins:1,highest:21+match.awards[0].value});
const nativeRecord=(await guestRequest({action:'start',run:other})).matchRecords;
assert.deepEqual(nativeRecord[2],{played:1,wins:0,highest:5});
assert.deepEqual((await request({action:'start',run,takeover:true})).matchRecords,nativeRecord);
assert.deepEqual((await guestRequest({action:'start',run:other,takeover:true})).matchRecords,nativeRecord);
console.log('Match records survived retries, account isolation and Windows to browser to Windows sign-in.');
const reset=await rooms('begin',{roomKey,roundKey:randomUUID().replaceAll('-',''),roster});
assert.equal(reset.meters.scores.rows[0].points,0);
assert.equal(reset.meters.jp,guestSave.meters.jp);
assert.equal(reset.meters.ex,guestSave.meters.ex);
assert.equal((await request({action:'open',v:10},null,'/api/pool')).error,'login');
console.log('Public rooms, Windows discovery of browser host, removal and separate jackpot accounting passed.');
console.log('Passed: login required, registration, password and length rules, browser → PC → browser, replay, takeover, balance checks, award history, isolation, sign-out and re-login, one-time import.');
