import {test} from 'node:test';
import assert from 'node:assert/strict';
import {STEP,dragonLock,dragonPrize,DRAGON_LOCKS,DRAGON_REACH_LOCK} from '../web/machines.mjs';
import {Simulation} from '../web/sim.mjs';
import {stageTiming} from '../web/timing.mjs';
import {reelPosition,bonusRemaining,stageProgress,regularTracking,stops} from '../web/reels.mjs';
import {basePool,settle} from '../web/progressive.mjs';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' != '+y);
function slowing(position,start,end){
  const dt=(end-start)/300;
  let v=Infinity,initial;
  for(let k=0;k<300;k++){
    const t=start+k*dt;
    const speed=(position(t+dt)-position(t))/dt;
    assert.ok(speed>0&&speed<v,'speed '+speed+' after '+v+' at '+t);
    initial??=speed;v=speed;
  }
  assert.ok(v<initial*.06);
  near(position(end),position(end+dt));
}

test('All hundred final reel paths coast continuously from the second lock to the selected digit',()=>{
  for(let a=0;a<10;a++)for(let b=0;b<10;b++){
    const pos=(t,long=true)=>reelPosition(a,b,2,t,long);
    const start=DRAGON_LOCKS[1],end=dragonLock(2,true);
    near(pos(0)%10,a);
    near(pos(end)%10,b);
    near(pos(start,false)-pos(start),20);
    near(pos(start-.6,false)-pos(start-.6),20);
    assert.ok(Math.abs((pos(start)-pos(start-1e-4))-(pos(start+1e-4)-pos(start)))<1e-6);
    slowing(pos,start,end);
    assert.ok(end-start>3&&end>DRAGON_LOCKS[2]+2.6);
  }
});
test('Bonus motion stretches only the final lock, including the 999 leg of an EXJP result',()=>{
  for(const duel of [false,true])for(const ex of [false,true]){
    const speed=duel?.69:1;
    const base=stageTiming({board:0,stage:ex?'EXJP':'JP',kind:ex?'medium':'small',reels:'405'},ex,false,duel);
    assert.equal(base.reach,false);
    for(const reels of ['000','118','776','777','989','998','999']){
      const award={board:0,stage:ex?'EXJP':'JP',kind:reels==='777'?(ex?'EXJP':'JP'):ex?'medium':'small',reels};
      const timing=stageTiming(award,ex,false,duel);
      assert.equal(timing.reach,reels!=='989');
      assert.equal(timing.baseDuration,base.duration);
      if(!timing.reach){assert.equal(timing.duration,base.duration);continue}
      const quiet=stageTiming(award,ex,true,duel);
      assert.equal(quiet.reach,false);assert.equal(quiet.duration,850);
      const extra=(ex?4200:3400)*speed;
      const start=base.duration*stops[1],end=base.duration*stops[2]+extra;
      for(const u of [0,.33,stops[0],stops[1]])near(stageProgress(base.duration*u,timing),u);
      near(stageProgress(end,timing),stops[2]);
      near(stageProgress(timing.duration,timing),1);
      const pos=t=>-bonusRemaining(2,stageProgress(t,timing),ex,true);
      near(pos(end),0);slowing(pos,start,end);
      assert.ok(Math.abs((pos(start)-pos(start-.01))-(pos(start+.01)-pos(start)))<1e-8);
    }
    assert.ok(stageTiming({board:0,stage:'EXJP',kind:'medium',reels:'405'},false,false,duel).reach);
  }
});
test('Every face settles once at the correct time with the same light and audio rule, including 000 and 777',()=>{
  const s=new Simulation(0,865);
  for(let n=0;n<1000;n++){
    const label=String(n).padStart(3,'0'),digits=Array.from(label,Number);
    const paired=digits[0]===digits[1],pays=dragonPrize(digits),jp=n===777;
    const original=s.prizes,events=[];
    s.feature=0;s.event=(k,d)=>{if(['stop','brake','result','payout'].includes(k))events.push({k,d,time:s.time})};
    s.startSpin(true,label);
    const start=s.time;
    for(let t=0;s.spin&&t<920;t++){
      s.step();
      if(s.spin)assert.equal(!!regularTracking(s),s.spin.locks===2&&paired);
    }
    assert.equal(s.spin,null);
    assert.deepEqual(s.digits,digits);
    const stops=events.filter(e=>e.k==='stop'),clicks=events.filter(e=>e.k==='brake');
    assert.equal(stops.length,3);assert.equal(stops[1].d.pair,paired);
    assert.equal(stops[2].d.final,paired);
    near(stops[1].time-start,1.5);
    assert.ok(Math.abs(stops[2].time-start-(paired?DRAGON_REACH_LOCK:1.99))<STEP);
    assert.equal(events.filter(e=>e.k==='result').length,1);
    assert.equal(events.at(-1).d.code,jp?'D':'E');
    assert.equal(s.feature>0,pays===33);
    assert.equal(s.prizes-original,pays);
    assert.equal(events.filter(e=>e.k==='payout').length,Number(pays>0));
    if(!paired){assert.equal(clicks.length,0);continue}
    assert.ok(clicks.length>=22&&clicks.length<=26);
    assert.equal(clicks.at(-1).d.number,1);
    for(let j=1;j<clicks.length;j++){
      assert.equal(clicks[j-1].d.number,clicks[j].d.number+1);
      assert.ok(clicks[j-1].d.progress<clicks[j].d.progress);
    }
    assert.ok(clicks.at(-1).time-clicks.at(-3).time>2*(clicks[2].time-clicks[0].time));
  }
});
test('A 1.4 in-flight 777 drops its cached 77-ball reward on restore and cannot start or extend rush',()=>{
  for(const feature of [0,7]){
    const s=new Simulation(0,13);s.startSpin(true);s.feature=feature;
    for(let j=0;j<305;j++)s.step();
    const save=s.save();save.spin.prize=77;save.spin.duration=2.04;
    const events=[];
    const restored=new Simulation(0,99,(k,d)=>{if(k==='result'||k==='payout')events.push([k,d.code])}).restore(save);
    assert.equal(restored.spin.prize,0);
    assert.equal(restored.spin.duration,4.75);
    while(restored.spin)restored.step();
    assert.equal(restored.prizes,0);
    assert.ok(Math.abs(restored.feature-Math.max(0,feature-4.75))<=STEP+1e-8);
    assert.deepEqual(events,[['result','D']]);
  }
});
test('Rush can feed a 777 and ten saved turns without resetting the gate or losing a receipt',()=>{
  for(const duel of [false,true]){
    let stream='';
    const s=new Simulation(0,98,(k,d)=>{if(k==='catch'||k==='result')stream+=d.code});
    const p=s.board.pockets.find(p=>p.type==='start');
    s.feature=10;const rng=s.random.bind(s);s.random=()=>0;
    for(let n=0;n<12;n++)s.catch(p);
    s.random=rng;assert.equal(s.prizes,12*2+5);assert.equal(s.queue,10);
    while(s.spin)s.step();
    assert.ok(s.feature<5.26&&s.feature>5.23);
    assert.equal(s.prizes,29);assert.equal(stream,'R'.repeat(11)+'HD');
    const left=s.feature;
    for(let t=0;t<1900;t++)s.step(true);
    assert.equal(s.feature,left);assert.equal(s.queue,10);
    s.step();
    assert.equal(s.feature,left-STEP);assert.equal(s.queue,9);
    while(s.spin||s.queue)s.step();
    const result=settle(basePool(),0,duel?'!'+stream.toLowerCase():stream,n=>n-1);
    assert.equal(result.progress,0);assert.equal(result.pool.hits,duel?0:12);
    if(duel)assert.equal(result.pool.match.hits,12);
    assert.equal(s.spins,11);
    assert.equal(result.awards.length,[...stream].filter(c=>c==='D').length);
    assert.ok(result.awards.every(r=>!!r.duel===duel));
  }
});
