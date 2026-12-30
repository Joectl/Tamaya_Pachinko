import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Store} from '../server/host.mjs';
import {schema} from '../server/files.mjs';
import {handlePlayer} from '../pool-service/lib/player.mjs';
import {RoomPublisher,roomAddress} from '../web/room-directory.mjs';
import {basePool,playPool,settle,chanceRates} from '../web/progressive.mjs';
import {Simulation} from '../web/sim.mjs';
import {Race} from '../web/race.mjs';

async function directory(t){
  const db=new Store(':memory:',schema);
  t.after(()=>db.close());
  const join=async(id,platform)=>{
    const run=randomUUID(),hash=randomUUID();
    const auth={id,platform,key:'link',expiry:'deadline',hash};
    db.prepare('INSERT INTO players(id,link,deadline) VALUES(?,?,?)').bind(id,hash,Date.now()+3600000).run();
    const request=data=>handlePlayer(db,{run,action:'rooms',...data},auth);
    const initial={version:2,index:0,powers:[7,0,30,33],wallet:1000,
      returns:[0,1,2,3].map(()=>({shots:0,regular:0,chances:0})),
      cabinets:[0,1,2,3].map(i=>new Simulation(i,1).save()),
      account:{progress:0,history:[],pending:'',chances:0,earned:0,exWins:0,jpWins:0}};
    const start=await request({action:'start',initial});
    assert.equal(start.revision,0);
    request.tag=start.scoreTag;
    return request;
  };
  const host=await join('owner','Browser'),guest=await join('guest','Windows');
  const room={public:true,nickname:'小桜',cabinet:0,seats:1,tray:120,seconds:60,address:await roomAddress('ABCDEFGH')};
  const list=async()=>structuredClone((await guest({op:'list'})).rooms);
  const publish=(fields={})=> host({op:'publish',room:{...room,...fields}});
  return {db,host,guest,list,publish,room};
}
test('directory shows public fields only, updates one listing per host and guards removal',async t=>{
  const {list,host,publish,room,guest}=await directory(t);
  assert.deepEqual(await list(),[]);
  assert.ok((await publish({code:'ABCDEFGH',account:'ignored'})).ok);
  const {public:visible,...listing}=room;
  assert.deepEqual(await list(),[listing]);
  assert.equal((await host({op:'list'})).rooms.length,0);
  assert.equal(JSON.stringify(listing).includes('ABCDEFGH'),false);
  await guest({op:'hide',address:room.address});
  assert.equal((await list()).length,1);
  const updates={tray:9999,seconds:1800,seats:7,cabinet:3};
  await publish(updates);
  assert.deepEqual(await list(),[{...listing,...updates}]);
  await host({op:'hide',address:room.address});
  assert.deepEqual(await list(),[]);
});
test('invalid, private, closed and full rooms never appear',async t=>{
  const {publish,host,room,list}=await directory(t);
  for(const params of [{public:false},{public:1},{address:'BAD'},{nickname:'<h>'},{nickname:' '},
    {seats:0},{seats:8},{cabinet:4},{tray:0},{tray:10000},{seconds:9},{seconds:1801},{seconds:40.1}]){
    assert.equal((await publish(params)).error,'invalid');
  }
  assert.equal((await host({op:'publish',room,run:randomUUID()})).error,'stale');
  assert.equal((await host({op:'list',run:randomUUID()})).error,'stale');
  assert.deepEqual(await list(),[]);
});
test('expired rooms and old sessions disappear even after a dropped connection',async t=>{
  const {db,publish,host,list}=await directory(t);
  await publish();assert.equal((await list()).length,1);
  db.prepare('UPDATE match_rooms SET expires=0').run();
  assert.deepEqual(await list(),[]);
  await publish();
  db.prepare("UPDATE players SET seen=0 WHERE id='owner'").run();
  assert.deepEqual(await list(),[]);
  await host({action:'ping'});
  assert.equal((await list()).length,1);
  await host({action:'start',takeover:true,run:randomUUID()});
  assert.deepEqual(await list(),[]);
  assert.equal((await publish()).error,'stale');
});
test('publisher serializes delayed heartbeats and hides without republishing on close',async()=>{
  const ops=[];let release;
  const publisher=new RoomPublisher(async m=>{
    ops.push(m);
    if(m.op==='publish')await new Promise(resolve=>{release=resolve});
    return {ok:true};
  },()=>{});
  const room={address:await roomAddress('1234ABCD')};
  publisher.update(room);await Promise.resolve();
  publisher.update(room);
  const hidden=publisher.update(null);
  release();await hidden;
  assert.deepEqual(ops,[{op:'publish',room},{op:'hide',address:room.address}]);
  assert.equal(publisher.current,null);
});
test('mixed saves keep solo and match misses, wins and meters independent',()=>{
  const original={...basePool(),jp:2501.87,ex:9200.76};
  const mixed=settle(original,0,'M!mmmMm');
  const p=mixed.pool;
  assert.deepEqual([p.jp,p.ex,p.misses],[2501.97,9201.26,2]);
  assert.deepEqual([p.match.jp,p.match.ex,p.match.misses],[2502.12,9202.01,4]);
  const match=settle(p,0,'m'.repeat(20)+'rd',()=>0);
  assert.equal(match.awards[0].value,2503);
  assert.equal(match.awards[0].duel,true);
  assert.equal(match.pool.match.jp,1000);
  assert.deepEqual([match.pool.jp,match.pool.ex,match.pool.jpWins],[p.jp,p.ex,0]);
  const rolls=[chanceRates[0].jp,0];
  const ex=settle(match.pool,0,'!rd',()=>rolls.shift());
  assert.equal(ex.awards[0].value,9207);
  assert.equal(ex.pool.match.ex,5000);
  assert.equal(ex.pool.ex,p.ex);
  const solo=settle(ex.pool,0,'RD',()=>0);
  assert.equal(solo.awards[0].value,2501);
  assert.deepEqual(solo.pool.match,ex.pool.match);
  assert.equal(playPool(solo.pool,true).jpWins,1);
  assert.equal(playPool(solo.pool,false).jpWins,1);
  assert.deepEqual(playPool(original,true),original);
  assert.equal(original.match,undefined);
  assert.equal(p.match.jp,2502.12);
});
test('rooms snapshot solo on first start, share with guests and retain their own totals on rematch',async t=>{
  const {host,guest,db}=await directory(t);
  const a='a'.repeat(32),b='b'.repeat(32);
  const begin=(send,roomKey)=>send({op:'begin',roomKey});
  const read=async roomKey=>(await guest({op:'meters',roomKey})).meters;
  const solo=()=>JSON.parse(db.prepare('SELECT state FROM pools WHERE id=1').first().state);
  const original={...basePool(),jp:1234.75,ex:9678.25,exWins:6};
  db.prepare('UPDATE pools SET state=?').bind(JSON.stringify(original)).run();
  const start=await begin(host,a);
  assert.deepEqual(start.meters,{...basePool(),jp:1234.75,ex:9678.25});
  assert.equal((await begin(guest,a)).error,'invalid');
  assert.equal((await begin(host,'bad')).error,'invalid');
  for(const [send,misses] of [[host,3],[guest,6]]){
    const {save,revision}=await send({action:'start'});
    save.account.pending='!mmm';save.account.roomKeys=[a];
    const request={action:'save',save,revision,ticket:randomUUID()};
    const result=await send(request);
    assert.equal(result.meters.misses,misses);
    assert.deepEqual(result.pool,original);
    assert.deepEqual(await send(request),result);
    assert.deepEqual(await read(a),result.meters);
  }
  assert.deepEqual(solo(),original);
  const changed={...original,jp:1800,ex:7500};
  db.prepare('UPDATE pools SET state=?').bind(JSON.stringify(changed)).run();
  const rematch=(await begin(host,a)).meters;
  assert.equal(rematch.jp,1235.05);assert.equal(rematch.ex,9679.75);
  const other=(await begin(guest,b)).meters;
  assert.equal(other.jp,1800);assert.equal(other.ex,7500);
  assert.deepEqual(await read(a),rematch);
  assert.deepEqual(solo(),changed);
  // A receipt may cross room changes or arrive after a rematch starts.
  let {save,revision}=await host({action:'start'});
  save.account.pending='mmM!m!mm';save.account.roomKeys=[b,a];
  const counts=[];
  while(save.account.pending){
    const result=await host({action:'save',save,revision,ticket:randomUUID()});
    counts.push(result.count);
    ({save,revision}=await host({action:'start'}));
  }
  assert.deepEqual(counts,[2,1,2,3]);
  assert.equal((await read(a)).misses,10);
  assert.equal((await read(b)).misses,1);
  assert.equal(solo().misses,1);
  assert.equal(solo().jp,1800.05);
});
test('every chance tier is paid once to its room seat and never to the solo tray',async t=>{
  const {host,guest,db}=await directory(t);
  const roomKey='1'.repeat(32),roundKey='2'.repeat(32);
  const roster=[{id:0,tag:host.tag},{id:3,tag:guest.tag}];
  const start={op:'begin',roomKey,roundKey,roster};
  const solo={...basePool(),jp:1356.65,ex:7894.25};
  db.prepare('UPDATE pools SET state=?').bind(JSON.stringify(solo)).run();
  assert.equal((await host({...start,roster:[roster[0],roster[0]]})).error,'invalid');
  assert.equal((await guest(start)).error,'invalid');
  assert.deepEqual((await host(start)).meters.scores.rows.map(s=>s.points),[0,0]);
  // The four boards produce JP, EXJP, small and medium respectively,
  // then a zero-value Dragon upgrade. No production odds are changed.
  const rolls=[0,chanceRates[1].jp,0,9999,2,chanceRates[3].jp,9999,1,chanceRates[0].jp,9999,0];
  t.mock.method(crypto,'getRandomValues',arr=>{assert.ok(rolls.length);arr[0]=rolls.shift();return arr});
  const {save,revision}=await guest({action:'start'});
  save.account.pending='!rdovwkabcrd';save.account.roomKeys=[roomKey];save.account.roomRounds=[roundKey];
  const packet={action:'save',ticket:randomUUID(),revision,save,points:999999,tag:host.tag};
  const result=await guest(packet);
  assert.equal(result.wallet,1000);
  assert.deepEqual(result.pool,solo);
  assert.deepEqual(result.awards.map(a=>[a.kind,a.value,a.points]),[
    ['JP',1356,true],['EXJP',7894,true],['small',8,true],['medium',40,true],['medium',0,true]]);
  const total=1356+7894+8+40;
  assert.equal(rolls.length,0);
  assert.deepEqual(await guest(packet),result);
  assert.deepEqual(result.meters.scores.rows.map(s=>[s.points,s.draws]),[[0,0],[total,5]]);
  assert.equal(result.meters.jp,1000);assert.equal(result.meters.ex,5000);
  assert.deepEqual((await host(start)).meters.scores,result.meters.scores);
  assert.deepEqual((await host({op:'meters',roomKey})).meters,result.meters);
  const next=await guest({action:'start'});
  assert.equal(next.save.wallet,1000);assert.equal(next.save.account.earned,0);
  assert.equal(next.save.account.matchPoints,total);
  assert.ok(next.save.account.history.every(a=>a.duel&&a.points));
  assert.ok(next.save.returns.every(p=>p.chances===0));
  const rematch=await host({...start,roundKey:'3'.repeat(32)});
  assert.equal(rematch.meters.jp,1000);assert.equal(rematch.meters.ex,5000);
  assert.deepEqual(rematch.meters.scores.rows.map(p=>p.points),[0,0]);
  // A delayed previous-round receipt still belongs to the old score.
  next.save.account.pending='rd';
  rolls.push(9999,284);
  const delayed=await guest({action:'save',save:next.save,revision:next.revision,ticket:randomUUID()});
  assert.equal(delayed.wallet,1000);
  assert.equal(delayed.roundKey,roundKey);
  assert.deepEqual(delayed.meters.scores,rematch.meters.scores);
});

test('authenticated finishers save one per-machine result even on retries and tied rematches',async t=>{
  const {host,guest}=await directory(t);
  const roomKey='a'.repeat(32),roster=[{id:0,tag:host.tag},{id:3,tag:guest.tag}];
  const read=async who=>(await who({action:'start'})).matchRecords;
  const empty={played:0,wins:0,highest:0};
  assert.deepEqual(await read(host),[empty,empty,empty,empty]);
  const begin=async (key,cabinet)=>{
    const roundKey=key.repeat(32);
    await host({op:'begin',roomKey,roundKey,roster,cabinet});
    for(const who of [host,guest]){
      const {save,revision}=await who({action:'start'});
      save.account.roomKeys=[roomKey];save.account.roomRounds=[roundKey];save.account.pending='!mmmm';
      save.account.matchRecords=[{played:500,wins:500,highest:999999}];
      assert.equal((await who({action:'save',save,revision,ticket:randomUUID()})).wallet,1000);
    }
    return (a,b)=>({op:'report',roomKey,roundKey,cabinet,results:[{id:0,regular:a},{id:3,regular:b}]});
  };
  const first=await begin('b',1);
  for(const input of [first(-1,3),first(10000,3),first(3.2,2),{...first(1,0),cabinet:2},
    {...first(1,0),results:[{id:0,regular:8},{id:0,regular:0}]},
    {...first(1,0),results:[{id:3,regular:8}]},{...first(1,0),roundKey:roomKey}]){
    assert.equal((await guest(input)).error,'invalid');
  }
  assert.equal((await guest({...first(28,3),run:randomUUID()})).error,'stale');
  const report=first(28,3);
  assert.deepEqual(await guest({...report,won:1,score:999999,player:'owner'}),{ok:true,confirmed:false});
  assert.equal((await host(first(27,3))).error,'busy');
  assert.deepEqual((await read(guest))[1],empty);
  assert.deepEqual((await read(host))[1],empty);
  for(const who of [host,guest,host])assert.deepEqual(await who(report),{ok:true,confirmed:true});
  assert.deepEqual((await read(host))[1],{played:1,wins:1,highest:28});
  assert.deepEqual((await read(guest))[1],{played:1,wins:0,highest:3});
  const replay=await begin('c',1);
  assert.equal((await host(report)).error,'invalid');
  await guest(replay(15,15));assert.ok((await host(replay(15,15))).confirmed);
  const other=await begin('d',2);
  await guest(other(0,50));assert.ok((await host(other(0,50))).confirmed);
  const abandoned=await begin('e',0);
  await guest(abandoned(0,300));
  await begin('f',0);
  assert.deepEqual(await read(host),[empty,{played:2,wins:1,highest:28},{played:1,wins:0,highest:0},empty]);
  assert.deepEqual(await read(guest),[empty,{played:2,wins:0,highest:15},{played:1,wins:1,highest:50},empty]);
});

// These launch sequences earn one real chance per player on each cabinet.
for(const [board,seed,power] of [[0,4,7],[1,7,0],[2,5,30],[3,6,33]]){
  test('cabinet '+board+' reconciles both scoreboards with the room receipts',async t=>{
    const {host,guest}=await directory(t);
    const roomKey='d'.repeat(32),roundKey='e'.repeat(32);
    const roster=[{id:0,tag:host.tag},{id:1,tag:guest.tag}];
    await host({op:'begin',roomKey,roundKey,roster,cabinet:board});
    const packets=[[],[]],points=[];
    const games=roster.map(({id})=>new Race(board,seed,0,m=>packets[id].push(m),null,
      {tray:35,seconds:17},roster,id,roundKey));
    for(const game of games)game.advance(27000,true,power);
    for(const [id,send] of [host,guest].entries()){
      const game=games[id];
      for(const msg of packets[1-id])game.receive(msg,27000,1-id);
      assert.equal(game.completed,false);
      const {save,revision}=await send({action:'start'});
      save.account.pending=game.tracks.get(id).stream;
      save.account.roomKeys=[roomKey];save.account.roomRounds=[roundKey];
      const receipt=await send({action:'save',save,revision,ticket:randomUUID()});
      assert.equal(receipt.wallet,1000);
      assert.equal(receipt.awards.length,1);
      points.push(receipt.awards[0].value);
    }
    const {meters}=await host({op:'meters',roomKey});
    for(const game of games){
      assert.ok(game.acceptScores(meters));
      assert.equal(game.completed,true);
      assert.equal(game.score,game.mine.prizes+points[game.self]);
      assert.equal(game.balance,35-game.mine.shots);
    }
    const standings=games[0].standings();
    assert.deepEqual(standings,games[1].standings());
    const final={op:'report',roomKey,roundKey,cabinet:board,results:standings.map(({id,regular})=>({id,regular}))};
    assert.ok((await guest(final)).ok);
    assert.ok((await host(final)).confirmed);
    for(const p of standings){
      const saved=await [host,guest][p.id]({action:'start'});
      assert.deepEqual(saved.matchRecords[board],{played:1,wins:Number(p.score>standings[1].score),highest:p.score});
      assert.equal(saved.save.wallet,1000);
    }
  });
}

test('legacy clients cannot contribute to solo pots with unscoped match events',async t=>{
  const {host}=await directory(t);
  const {save,revision}=await host({action:'start'});
  save.account.pending='!mmm';
  const result=await host({action:'save',save,revision,ticket:randomUUID()});
  assert.deepEqual(result.pool,basePool());
  assert.equal(result.meters.misses,3);
});
