import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LANDING_MS,stageTiming,chanceTime} from '../web/timing.mjs';
import {MACHINES,STEP,BALL} from '../web/machines.mjs';
import {Simulation} from '../web/sim.mjs';
import {strategies,nextPower,interval} from '../web/strategy.mjs';

for(const [board,{name}] of MACHINES.entries()){
  test(name+' gives both draws longer motion and separately timed reading periods',()=>{
    const jp={board,stage:'JP',kind:'small'},ex={board,stage:'EXJP',kind:'medium'};
    const round=stageTiming(jp,false),first=stageTiming(ex,false),last=stageTiming(ex,true);
    assert.equal(round.duration,[5000,4600,4800,4500][board]);
    assert.equal(last.duration,round.duration+1000);
    assert.equal(first.duration,round.duration+(board?0:3400));
    assert.equal(first.hold,1600);
    assert.equal(round.hold,2250);
    assert.equal(last.hold,2600);
    assert.equal(chanceTime(jp),round.lead+round.duration+round.hold);
    assert.equal(chanceTime(ex),first.total+last.total);
    assert.equal(stageTiming({...ex,kind:'EXJP'},true).hold,3250);
    assert.ok(chanceTime(ex,false,true)<chanceTime(ex));
    assert.ok(chanceTime(ex,true)<chanceTime(ex,false,true));
    assert.ok(stageTiming(jp,false,false,true).duration>[2620,1660,2010,1870][board]*.69);
    if(board===0)assert.ok(first.lead>=1500&&last.lead>=1000);
  });
  test(name+' starts guided play with a legal dial value and launch rate',()=>{
    const s=new Simulation(board,5678),p=strategies[board];
    assert.equal(nextPower(s,p),p.power);
    for(const colors of [0,1,2,3,4,5,6])for(const feature of [0,.1,2,5,10]){
      s.feature=feature;s.colors=colors;
      const v=nextPower(s,p);
      assert.ok(v===null||Number.isInteger(v)&&v>=0&&v<=100);
      assert.ok(Number.isInteger(interval(s,p))&&interval(s,p)>=s.cooldown);
    }
    for(const pocket of s.board.pockets){
      assert.ok(pocket.w+8-2*3.4>2*BALL,'ball can pass the two metal sides');
    }
  });
}
for(const i of [0,2]){
  test(MACHINES[i].name+' holds ten extra turns across both full jackpot stages',()=>{
    const sim=new Simulation(i,555);
    const pocket=sim.board.pockets.find(p=>p.type===(i?'wheel':'start'));
    const ms=LANDING_MS+chanceTime({board:i,stage:'EXJP',kind:'EXJP',reels:'777'});
    for(let t=0;t<Math.ceil(ms/(1000*STEP));t++){
      if(t%150===0&&t<1500)sim.balls.push(sim.ball(pocket.x,pocket.y-.01,0,0));
      sim.step(true);
    }
    assert.equal(sim.spins,0);
    assert.equal(sim.queue,10);
    assert.equal(sim.hits,10);
    for(let t=0;t<180/STEP&&sim.spins<10;t++)sim.step();
    assert.equal(sim.spins,10);
    assert.equal(sim.queue,0);
  });
}
test('A closing Sakura V cap pushes a second ball out and never grants a duplicate catch',()=>{
  const s=new Simulation(1,1402467752),v=s.board.pockets.find(p=>p.type==='wing');
  s.feature=4;
  s.balls.push(s.ball(v.x,v.y-.01,0,10),s.ball(v.x+.1,v.y-2,0,80));
  s.step();assert.equal(s.catches[v.id],1);
  assert.equal(s.balls.length,1);
  assert.ok(s.balls[0].y<v.y-11);
  while(s.balls.length&&s.time<20)s.step();
  assert.equal(s.balls.length,0);
  assert.equal(s.recovered,0);
  assert.equal(s.catches[v.id],1);
  assert.equal(s.hits+s.missed,2);
});
