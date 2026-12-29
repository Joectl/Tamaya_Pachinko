import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Simulation} from '../web/sim.mjs';
import {Race,totalTicks} from '../web/race.mjs';
import {STEP,dragonSeconds} from '../web/machines.mjs';
import {chanceTime,LANDING_MS} from '../web/timing.mjs';

test('The Dragon clocks agree to one decimal place and never show zero while the gate is active',()=>{
  assert.equal(dragonSeconds(10),'10.0');assert.equal(dragonSeconds(9.27222),'9.3');
  assert.equal(dragonSeconds(3.1333333),'3.1');assert.equal(dragonSeconds(STEP),'0.1');
  assert.equal(dragonSeconds(0),'0.0');
});

const award=(stage,kind,reels)=>({board:0,stage,kind,reels});
const longest=award('EXJP','EXJP','777');
for(const quiet of [false,true])for(const prize of [award('JP','small','001'),award('JP','JP','777'),
  award('EXJP','medium','778'),longest]){
  test('Dragon rush freezes during '+prize.stage+' '+prize.reels+(quiet?' reduced motion':''),()=>{
    const s=new Simulation(0,56),p=s.board.pockets.find(p=>p.type==='start');
    s.feature=8;s.catch(p);while(s.spin)s.step();
    const left=s.feature;
    assert.equal(s.digits.join(''),'777');
    assert.ok(left>3.2&&left<3.3);
    const pause=Math.round((LANDING_MS+chanceTime(prize,quiet))/(STEP*1000));
    for(let t=0;t<pause;t++){
      // Two physical catches, one at the start and one near the end.
      if(t===1||t===pause-50)s.drop(p.x,p.y-9);
      s.step(true);
      assert.equal(s.feature,left);
      assert.equal(s.wings[p.id],1);
      assert.equal(s.spin,null);
    }
    assert.equal(s.prizes,6);assert.equal(s.queue,2);
    const restored=new Simulation().restore(s.save());
    for(const sim of [s,restored]){
      sim.step();
      assert.equal(sim.feature,left-STEP);assert.ok(sim.spin);
      assert.equal(sim.queue,1);
      while(sim.time<(pause+8*180-3)*STEP)sim.step();
      assert.ok(sim.feature>0&&sim.feature<.03);
      for(let t=0;t<6;t++)sim.step();
      assert.equal(sim.feature,0);
    }
    assert.deepEqual(restored.save(),s.save());
  });
}
test('A bonus preserves even the final rush tick and releases a full reserve just once',()=>{
  const s=new Simulation(0,222),p=s.board.pockets.find(p=>p.type==='start');
  s.feature=STEP;s.wings[p.id]=1;
  const last=s.feature;
  for(let n=0;n<11;n++){
    assert.ok(s.drop(p.x,p.y-9));
    for(let t=0;t<s.cooldown;t++)s.step(true);
    assert.equal(s.feature,last);
    assert.equal(s.spin,null);
    assert.equal(s.queue,Math.min(n+1,10));
    assert.equal(s.prizes,2*(n+1)+(n===10?5:0));
  }
  assert.equal(s.hits,11);
  assert.equal(s.wings[p.id],1);
  assert.equal(dragonSeconds(s.feature),'0.1');
  s.step(false);
  assert.equal(s.feature,0);
  assert.equal(s.queue,9);
  assert.equal(s.spins,1);
  assert.ok(s.wings[p.id]<1);
  for(let t=0;t<32;t++)s.step();
  assert.equal(s.wings[p.id],0);
  assert.equal(s.queue,9);assert.equal(s.spins,1);
});
test('A draw never starts a new rush and leaves unrelated feature timers alone',()=>{
  const d=new Simulation();d.startSpin(true);
  while(d.spin)d.step();
  for(let n=0;n<1800;n++)d.step(true);
  d.step();assert.equal(d.feature,0);
  d.feature=1;d.step(true,false);assert.equal(d.feature,1-STEP);
  for(const i of [1,3]){
    const s=new Simulation(i);s.feature=1;s.tulips[1]=1;
    for(let n=0;n<185;n++)s.step(true);
    assert.equal(s.feature,0);assert.equal(s.tulips[1],0);
  }
});
test('Dragon duel peers replay the same bonus boundary, live shots and clock when the display is delayed',()=>{
  const seed=235,remote=new Race(0,seed,0,()=>{}),frames=[];
  let time=0;
  const r=new Race(0,seed,0,m=>{frames.push(m);remote.receive(structuredClone(m),time)});
  for(const s of [r.mine,remote.other]){
    s.feature=10;s.startSpin(true);s.queue=1;
  }
  function step(t,bonus=false,fire=false){
    time=(t+.1)*STEP*1000;
    r.advance(time,fire,23,bonus);
  }
  step(862);step(873);
  const left=r.mine.feature;
  assert.ok(left>5&&left<5.2);
  const duration=Math.ceil(chanceTime(longest,false,true)/(1000*STEP));
  for(let t=1;t<=duration;t+=17)step(873+t,true,true);
  step(873+duration,true,true);
  assert.equal(r.mine.feature,left);assert.ok(r.mine.shots>10);
  assert.ok(r.seconds<40&&r.rushPaused);
  step(874+duration);
  assert.equal(r.mine.feature,left-STEP);assert.equal(r.rushPaused,false);
  assert.deepEqual(frames.filter(f=>f.hold).at(-1).at,873+duration);
  assert.equal(remote.other.feature,left);
  step(900+duration);
  assert.deepEqual(remote.other.save(),r.mine.save());
  step(totalTicks);
  assert.ok(remote.remoteComplete&&r.localComplete);
  assert.deepEqual(remote.other.save(),r.mine.save());
});
test('A duel hold needs a real 777 and cannot be extended or reused',()=>{
  const send=(r,at,hold)=>r.receive({t:'frames',seed:72,at,shots:[],hold},70000);
  for(const i of [0,1,2,3]){
    const r=new Race(i,72,0,()=>{});
    assert.throws(()=>send(r,1,'true'),/Invalid bonus hold/);
    assert.throws(()=>send(r,1,true),/Invalid bonus hold/);
  }
  for(const face of ['888','777']) {
    const r=new Race(0,72,0,()=>{});
    r.other.startSpin(true,face);
    send(r,900,false);
    if(face==='888')assert.throws(()=>send(r,920,true),/Invalid bonus hold/);
    else {
      send(r,921,true);send(r,923,false);
      assert.throws(()=>send(r,924,true),/Invalid bonus hold/);
    }
  }
  const r=new Race(0,72,0,()=>{});
  r.other.startSpin(true);send(r,900,false);
  assert.throws(()=>send(r,900+30*180,true),/Invalid bonus hold/);
});
