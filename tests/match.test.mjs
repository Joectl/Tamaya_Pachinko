import test from 'node:test';
import assert from 'node:assert/strict';
import {Race,validRules,MAX_PLAYERS,clockText} from '../web/race.mjs';
import {basePool} from '../web/progressive.mjs';
import {matchTable,recordFinish} from '../web/records.mjs';
import {MATCH_PROTOCOL,MatchRoom} from '../web/match-room.mjs';

// Reliable, ordered links with separately cloned messages. The same transport
// handlers run in the browser, where PeerJS supplies these events.
function hall(t,count,rules={tray:9,seconds:10},index=0){
  let clock=200;
  t.mock.method(performance,'now',()=>clock);
  const queue=[],rooms=[];
  const drain=()=>{while(queue.length)queue.shift()()};
  const make=(role,name)=>{
    const r=new MatchRoom({scoreTag:(rooms.length+1).toString(16).padStart(32,'0'),hide(){},exit(){},enter(){},event(type){
      if(['drain','catch','recover','finalBall'].includes(type))r.balls++;
    }});
    r.render=()=>{};r.balls=0;
    r.fail=reason=>{r.reason=reason;r.leave()};
    r.setup(role,name,index,rules);r.opened();rooms.push(r);
    return r;
  };
  const host=make('host','Owner');
  const join=(name='Guest',invite='')=>{
    const guest=make('guest',name);guest.code=invite;
    const endpoint=()=>({
      open:false,metadata:{version:MATCH_PROTOCOL,game:'tamaya'},events:{},
      on(k,f){this.events[k]=f},send(m){
        const packet=structuredClone(m);queue.push(()=>this.remote.events.data?.(packet));
      },
      close(){
        if(!this.open)return;
        this.open=this.remote.open=false;
        queue.push(()=>this.remote.events.close?.());
      }
    });
    const a=endpoint(),b=endpoint();a.remote=b;b.remote=a;
    host.attach(a);guest.attach(b);a.open=b.open=true;
    a.events.open();b.events.open?.();drain();
    return guest;
  };
  for(let n=1;n<count;n++)join();
  const ready=()=>{
    for(const r of rooms.slice(1))if(r.mode!=='closed'&&!r.me.ready)r.readyClick();
    drain();
  };
  const start=()=>{ready();assert.ok(host.canStart);host.readyClick();drain()};
  const play=(ms,fire=true,power=null)=>{
    clock=host.race.start+ms;
    for(const r of rooms)if(r.mode==='race')r.step(fire,power??(10+r.id*11));
    drain();
  };
  t.after(()=>{for(const r of rooms)r.leave()});
  return {host,rooms,drain,join,ready,start,play};
}
test('match history distinguishes zero from unplayed and weights win rate by games played',()=>{
  const records=Array.from({length:4},()=>({played:0,wins:0,highest:0}));
  recordFinish(records,0,6000,true);
  recordFinish(records,0,10,false);
  recordFinish(records,0,12,false);
  recordFinish(records,1,0,false);
  const html=matchTable(records);
  assert.ok(html.includes('<td>3</td><td>1</td><td>33.3%</td><td>6,000</td>'));
  assert.ok(html.includes('<td>1</td><td>0</td><td>0%</td><td>0</td>'));
  assert.ok(html.includes('<td>0</td><td>0</td><td>—</td><td>—</td>'));
  assert.ok(html.includes('All machines</th><td>4</td><td>1</td><td>25%</td><td>6,000</td>'));
});

test('settings enforce integer limits and per-match countdown, tray and replay bounds',()=>{
  for(const r of [null,{tray:1,seconds:9},{tray:1,seconds:1801},{tray:0,seconds:10},{tray:1.2,seconds:11},{tray:10000,seconds:20},{tray:12,seconds:NaN}])assert.equal(validRules(r),false);
  assert.equal(clockText(1800),'30:00');
  assert.equal(validRules({tray:9999,seconds:1800}),true);
  const r=new Race(2,10,0,()=>{},null,{tray:1,seconds:17});
  r.advance(2000,true,70);
  assert.equal(r.balance,0);assert.equal(r.seconds,15);assert.equal(r.playing,false);
  assert.throws(()=>r.receive({t:'frames',seed:10,at:500,shots:[[0,55],[200,55]]},4000));
  r.advance(17000,true,60);assert.ok(r.settling);assert.equal(r.seconds,0);
  r.advance(25000,false,60);assert.equal(r.localComplete,true);
});
test('eight seats, duplicate names, join limits and owner-only changes',t=>{
  const {rooms,host,join,ready}=hall(t,MAX_PLAYERS);
  assert.equal(new Set(host.members.map(p=>p.name)).size,MAX_PLAYERS);
  assert.equal(host.canStart,false);
  assert.match(join().reason,/full/);
  ready();assert.equal(host.canStart,true);
  assert.equal(rooms[1].changeRules({seconds:300,tray:100}),false);
  assert.equal(host.changeRules({tray:4,seconds:0}),false);
  const rules={tray:21,seconds:16};
  assert.ok(host.changeRules(rules));
  assert.equal(host.canStart,false);
});
test('settings propagate to every player and stale ready messages cannot start play',t=>{
  const {rooms,host,ready,drain,start,join}=hall(t,4);
  ready();const next={tray:12,seconds:90};
  rooms[1].readyClick();host.changeRules(next);drain();
  for(const r of rooms){
    assert.deepEqual(r.rules,next);
    assert.equal(r.members.filter(p=>p.ready).length,1);
  }
  host.readyClick();assert.equal(host.mode,'lobby');
  start();assert.match(join().reason,/already started/);
  for(const r of rooms.slice(0,4)){assert.equal(r.race.supply,12);assert.equal(r.race.duration,90)}
});
for(const index of [0,1,2,3])test('machine '+index+' verifies all eight standings without duplicating local credits',t=>{
  const {rooms,host,start,play,drain}=hall(t,8,{tray:12,seconds:13},index);
  start();
  for(let ms=0;ms<=21200;ms+=200)play(ms);
  for(const r of rooms){
    assert.equal(r.mode,'results',r.reason);
    assert.equal(r.balls,12);assert.equal(r.race.mine.shots,12);
    assert.deepEqual(r.final,host.final);
    for(const other of rooms)if(other!==r){
      assert.deepEqual(r.race.remotes.get(other.id).sim.save(),other.race.mine.save());
    }
  }
  start();assert.equal(host.round,2);play(21500,false);
  for(const r of rooms)assert.ok(r.final.every(p=>p.rank===1));
  host.backToLobby();drain();
  for(const r of rooms){assert.equal(r.race,null);assert.equal(r.mode,'lobby')}
});
test('all eight peers require server-verified awards before ranking, including a draw at the buzzer',async t=>{
  const {host,rooms,start,play,drain}=hall(t,8,{tray:35,seconds:17},2);
  const roundKey='e'.repeat(32);
  t.mock.method(crypto,'getRandomValues',a=>{a[0]=5;return a});
  const reports=[];
  for(const room of rooms)room.api.rooms=async data=>{
    reports.push([room.id,data]);
    return {ok:true,confirmed:room.host};
  };
  host.jackpots={key:'d'.repeat(32),roundKey,meters:basePool()};
  start();
  play(27000,true,30);
  assert.equal(host.mode,'race');
  const rows=host.members.map(({id,tag})=>{
    const stream=host.race.tracks.get(id).stream;
    assert.match(stream,/k/);
    return {id,tag,events:stream.length,misses:(stream.match(/m/g)||[]).length,points:id===7?5000:5,draws:1};
  });
  const board={version:8,scores:{key:roundKey,rows}};
  assert.equal(host.race.acceptScores({...board,scores:{...board.scores,key:'b'.repeat(32)}}),false);
  const early=structuredClone(board);
  early.version--;early.scores.rows[7].draws=0;early.scores.rows[7].points=0;
  for(const r of rooms){
    assert.ok(r.race.acceptScores(early));
    assert.equal(r.race.completed,false);
    assert.ok(r.race.acceptScores(board));
    assert.equal(r.race.acceptScores(early),false);
    assert.equal(r.race.score,r.race.mine.prizes+(r.id===7?5000:5));
    assert.equal(r.race.balance,0);
  }
  for(const r of rooms.slice(0,7))r.checkEnd();
  drain();assert.equal(host.mode,'race');
  rooms[7].checkEnd();
  await Promise.resolve();drain();
  await Promise.resolve();drain();
  assert.equal(reports.length,8);
  assert.equal(reports.at(-1)[0],0);
  for(const [,report] of reports){
    assert.equal(report.cabinet,2);
    assert.equal(report.roundKey,roundKey);
    assert.equal(report.results.length,8);
    assert.ok(report.results.every(p=>p.regular===18));
  }
  for(const r of rooms){
    assert.equal(r.mode,'results',r.reason);
    assert.deepEqual(r.final,host.final);
    assert.equal(r.final[0].id,7);assert.equal(r.final[0].score,5018);
    assert.equal(r.members.find(p=>p.id===7).wins,1);
  }
  host.jackpots={...host.jackpots,roundKey:'c'.repeat(32)};
  start();
  for(const r of rooms){
    assert.equal(r.race.acceptScores(board),false);
    assert.equal(r.race.score,0);
  }
});
test('a lost reply and a departure after all replays agree do not change the finish or record it twice',async t=>{
  const {host,rooms,start,play,drain}=hall(t,3);
  const key='8'.repeat(32),scores={key,rows:host.members.map(({id,tag})=>({id,tag,events:1,misses:0,draws:0,points:0}))};
  host.jackpots={key:'1'.repeat(32),roundKey:key,meters:{...basePool(),scores}};
  let release,attempts=0;
  const calls=[];
  for(const r of rooms){
    r.api.record=(...values)=>calls.push([r.id,...values]);
    r.api.rooms=async data=>{
      assert.equal(data.results.length,3);
      if(!r.host)return {ok:true,confirmed:false};
      if(!attempts++)return await new Promise(resolve=>{release=resolve});
      return {ok:true,confirmed:true};
    };
  }
  start();play(19500,false);
  for(const r of rooms){
    assert.ok(r.race.acceptScores(host.jackpots.meters));
    r.checkEnd();
  }
  await Promise.resolve();drain();
  assert.equal(attempts,1);
  rooms[2].leave();drain();
  release(undefined);await Promise.resolve();await Promise.resolve();
  play(21500,false);await Promise.resolve();drain();
  assert.equal(host.mode,'results');
  assert.deepEqual(host.final,rooms[1].final);
  assert.equal(host.final.length,3);
  assert.equal(host.members.length,2);
  assert.ok(host.final.every(p=>p.rank===1));
  host.checkEnd();rooms[1].checkEnd();
  assert.deepEqual(calls,[[0,0,0,false],[1,0,0,false]]);
});

test('losing a guest leaves a running match intact and permits a new guest between rounds',t=>{
  const {host,rooms,start,play,drain,join}=hall(t,4);
  start();play(3500);rooms[1].leave();drain();
  assert.equal(host.members.length,3);
  play(19000);
  for(const r of [host,rooms[2],rooms[3]]){
    assert.equal(r.mode,'results',r.reason);
    assert.equal(r.final.at(-1).rank,null);
    assert.deepEqual(r.final,host.final);
  }
  host.backToLobby();drain();const again=join();
  assert.equal(again.id,1);start();assert.equal(again.mode,'race');
  host.leave();drain();assert.equal(again.mode,'closed');
});
test('private switch revokes cached public access and requires the right code for new guests',t=>{
  const {host,rooms,join,ready,drain}=hall(t,2);
  host.code='WXYZABCD';
  ready();assert.equal(host.canStart,true);
  host.changeRules(host.rules,true);drain();
  assert.equal(rooms[1].privateRoom,true);
  assert.equal(host.canStart,false);
  assert.match(join().reason,/private/);
  assert.match(join('Other','WRONG123').reason,/private/);
  assert.equal(host.members.length,2);
  assert.equal(join('Invited',host.code).mode,'lobby');
  assert.equal(rooms[1].changeRules(host.rules,false),false);
  host.changeRules(host.rules,false);drain();
  assert.equal(join().mode,'lobby');
  assert.equal(host.members.length,4);
});
test('a delayed pong does not remove a guest, but the last guest leaving cancels play',t=>{
  const {host,rooms,start,drain}=hall(t,2);
  const guest=rooms[1];
  guest.send(guest.links.get(0),{t:'pong',at:0,clock:200});
  drain();
  start();
  guest.leave();drain();
  assert.equal(host.mode,'closed');
  assert.equal(host.race,null);
  assert.match(host.reason,/no winner/);
});
test('forged or malformed launches remove only the sending player',t=>{
  const {host,rooms,start,play,drain}=hall(t,3);
  start();play(1000);
  const guest=rooms[1];
  guest.send(guest.links.get(0),{t:'frames',round:1,seed:host.race.seed,id:2,at:200,shots:[[183,999]]});
  drain();assert.equal(guest.mode,'closed');
  assert.deepEqual(host.members.map(p=>p.id),[0,2]);
  play(19000);assert.equal(host.mode,'results');
  assert.deepEqual(rooms[2].final,host.final);
});
test('two players can still finish a long round and start a rematch',t=>{
  const {rooms,host,start,play}=hall(t,2,{tray:4,seconds:125});
  start();play(95000);assert.equal(host.mode,'race');assert.equal(host.race.seconds,30);
  play(133500);assert.equal(host.mode,'results');assert.deepEqual(rooms[1].final,host.final);
  start();assert.equal(host.race.balance,4);
});
