// Local-only tests. No connection to the live game or its accounts.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {Store} from '../server/host.mjs';
import {schema} from '../server/files.mjs';
import {handleAdmin} from '../pool-service/lib/admin.mjs';
import {handlePlayer} from '../pool-service/lib/player.mjs';
import {ADMIN_ID} from '../pool-service/lib/auth.mjs';
import {Simulation} from '../web/sim.mjs';
import {basePool,settle,validPool} from '../web/progressive.mjs';

const admin={username:'Admin69',id:ADMIN_ID,role:'admin'};
const newId=()=>randomBytes(32).toString('hex');
const fixture=()=>{
  const db=new Store(':memory:',schema);
  const id=newId(),run=randomUUID(),hash=newId();
  const user={id,hash,key:'link',expiry:'deadline',username:'Tester',role:'user',platform:'Browser'};
  const add=(uid,name,role)=>{
    db.prepare('INSERT INTO accounts VALUES(?,?,?,?,?,?)').bind(uid,name,'privateSalt','privateHash',16384,role).run();
    db.prepare('INSERT INTO players(id,link,deadline) VALUES(?,?,?)').bind(uid,uid===id?hash:newId(),Date.now()+100000).run();
  };
  add(id,user.username,'user');add(ADMIN_ID,admin.username,'admin');
  const request=(op,args={})=>handleAdmin(db,{op,...args},admin);
  const play=(action,args={})=>handlePlayer(db,{action,run,...args},user);
  const fresh=()=>({version:2,index:0,wallet:1000,powers:[7,0,30,33],
    cabinets:[0,1,2,3].map(i=>new Simulation(i,47).save()),
    returns:[0,1,2,3].map(()=>({shots:0,regular:0,chances:0})),
    account:{progress:0,chances:0,jpWins:0,exWins:0,earned:0,history:[],pending:'',pool:basePool()}});
  const edit=(target,units,mode='add',expected=0,ticket=randomUUID())=>request('edit',{target,mode,units,expected,ticket});
  return {db,id,user,request,play,edit,add,fresh};
};
test('admin actions and diagnostics require the server-authenticated administrator',async()=>{
  const {db,user,request}=fixture();
  for(const auth of [null,user,{...user,role:'admin'},{...admin,role:'user'}]){
    for(const op of ['access','list','details','pots','edit']){
      assert.deepEqual(await handleAdmin(db,{op,...admin,auth:admin},auth),{error:'forbidden'});
    }
  }
  assert.match((await request('access')).diagnostics,/id="dgGive"/);
  db.close();
});
test('account search, pagination, unplayed accounts and record projections',async()=>{
  const {db,id,request,add,edit,play,fresh}=fixture();
  for(let i=0;i<17;i++)add(newId(),'Player'+i,'user');
  const first=await request('list',{page:0,search:''}),next=await request('list',{page:1,search:''});
  assert.equal(first.total,19);assert.equal(first.accounts.length,12);assert.equal(next.accounts.length,7);
  assert.equal((await request('list',{page:0,search:'TEST'})).accounts[0].id,id);
  assert.equal((await request('list',{page:0,search:'%'})).total,0);
  assert.equal((await request('details',{id})).account.balance,1000);
  assert.equal((await edit(id,250,'set',1000)).amount,250);
  const initial=fresh();initial.wallet=1900;initial.cabinets[0].shots=15;initial.returns[0].shots=15;
  initial.cabinets[0].sensitive='neverExpose';
  const start=await play('start',{initial});
  assert.equal(start.save.wallet,250);
  db.prepare('INSERT INTO match_results VALUES(?,?,?,?,?,?,?,?)').bind(id,'r','1',1,2,5100,1,null).run();
  db.prepare('INSERT INTO match_results VALUES(?,?,?,?,?,?,?,?)').bind(id,'r','2',1,2,9900,0,'pending').run();
  const info=await request('details',{id});
  assert.deepEqual(info.matchRecords[2],{played:1,wins:1,highest:5100});
  assert.equal(info.machines[0].shots,15);assert.equal(info.machines.length,4);
  assert.doesNotMatch(JSON.stringify([first,next,info]),/privateHash|privateSalt|neverExpose|credential|ticket|password|verifier|device|active|link/);
  db.close();
});
test('active edit survives shots, server draw, receipt replay and reconnect',async()=>{
  const {db,id,request,play,edit,fresh}=fixture();
  const {save}=await play('start',{initial:fresh()});
  const ticket=randomUUID();
  const result=await edit(id,50,'add',1000,ticket);
  assert.equal(result.amount,1050);
  assert.deepEqual({...await edit(id,50,'add',1000,ticket)},result);
  assert.equal((await edit(id,915,'set',1000)).error,'conflict');
  assert.equal((await play('ping')).sync,true);
  save.wallet--;save.returns[0].shots++;save.cabinets[0].shots++;save.account.pending='RD';
  const commit={save,ticket:randomUUID(),revision:0};
  const receipt=await play('save',commit);
  assert.equal(receipt.adjustment,50);
  assert.equal(receipt.wallet,1049+receipt.awards[0].value);
  assert.deepEqual(await play('save',commit),receipt);
  assert.equal((await play('ping')).sync,false);
  const info=await request('details',{id});
  assert.equal(info.account.balance,receipt.wallet);assert.equal(info.history.length,1);
  assert.equal(info.machines[0].awards,receipt.awards[0].value);
  await edit(id,0,'set',receipt.wallet);
  assert.equal((await play('start',{takeover:true,run:randomUUID()})).save.wallet,0);
  assert.equal(db.prepare('SELECT count(*) AS n FROM admin_changes').first().n,2);
  db.close();
});
test('edits preserve concurrent missed balls and reset only the winning pool',async()=>{
  const {db,request,play,edit,fresh}=fixture();
  const {save}=await play('start',{initial:fresh()});
  assert.equal((await edit('JP',145678,'set',100000)).amount,145678);
  assert.equal((await edit('EXJP',55555)).amount,555555);
  assert.equal((await edit('JP',50,'subtract')).amount,145628);
  save.wallet--;save.returns[0].shots++;save.cabinets[0].shots++;save.account.pending='M';
  const r=await play('save',{save,ticket:randomUUID(),revision:0});
  assert.equal(r.pool.jp,1456.33);assert.equal(r.pool.ex,5555.8);
  assert.equal(r.pool.version,4);assert.ok(validPool(r.pool));
  const jp=settle(r.pool,0,'RD',()=>0);
  assert.equal(jp.awards[0].value,1456);assert.equal(jp.pool.jp,1000);assert.equal(jp.pool.ex,5555.8);
  const pots=await request('pots');
  assert.equal(pots.JP,145633);assert.equal(pots.EXJP,555580);
  assert.equal((await edit('JP',120000,'set',145628)).error,'conflict');
  db.close();
});
test('invalid amounts, malformed targets, and attempts to exceed limits are rejected',async()=>{
  const {db,id,play,edit,fresh}=fixture();
  await play('start',{initial:fresh()});
  for(const n of [-1,null,'5',NaN,1.2,1000000000])assert.equal((await edit(id,n)).error,'invalid');
  for(const key of ['JP','EXJP'])assert.equal((await edit(key,1,'subtract')).error,'invalid');
  assert.equal((await edit('all',10)).error,'invalid');
  assert.equal((await edit(id,1001,'subtract')).error,'invalid');
  assert.equal(db.prepare('SELECT count(*) AS n FROM admin_changes').first().n,0);
  db.close();
});
