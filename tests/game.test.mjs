import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MACHINES,STEP} from '../web/machines.mjs';
import {Simulation} from '../web/sim.mjs';
import {Race,playTicks,totalTicks,supply} from '../web/race.mjs';

for(const [index,m] of MACHINES.entries()){
  test(m.name+' can pause in mid-flight, reload and advance deterministically',()=>{
    const a=new Simulation(index,856443);
    for(let n=0;n<2663;n++){if(a.ready)a.fire(20+(a.shots*19)%75);a.step()}
    const save=JSON.parse(JSON.stringify(a.save()));
    assert.ok(save.balls.length>0);
    const b=new Simulation(index,56).restore(save);
    for(let n=0;n<9000;n++){
      if(a.ready){const power=(a.shots*41)%101;a.fire(power);assert.equal(b.fire(power),true)}
      a.step();b.step();
    }
    assert.deepEqual(b.save(),a.save());
    assert.throws(()=>b.restore({...save,index:(index+1)%4}));
    assert.throws(()=>b.restore({...save,balls:[{vx:null}]}));
  });

  test(m.name+' resolves every ball exactly once and reaches all pockets',()=>{
    let catches=0,misses=0,balls=0;
    const sim=new Simulation(index,729458,(k,d)=>{
      if(k==='drain'||k==='recover')misses++;
      if(k==='catch')catches++;
      if(k==='payout')balls+=d.value;
    });
    while(sim.shots<1500){
      if(sim.ready){
        const p=(sim.shots*19)%101;
        assert.equal(sim.fire(p),true);assert.equal(sim.fire(p),false);
      }
      sim.step();
    }
    for(let n=0;n<60/STEP;n++)sim.step();
    assert.equal(sim.balls.length,0);assert.equal(sim.queue,0);assert.equal(sim.spin,null);
    assert.equal(catches+misses,1500);assert.equal(catches,sim.hits);
    assert.equal(misses,sim.missed);assert.equal(balls,sim.prizes);
    assert.ok(sim.catches.every(x=>x>0),String(sim.catches));
    assert.ok(sim.jackpots>0);assert.equal(sim.recovered,0);
  });

  test(m.name+' duel with varying frame rates has matching replays and charged balls',()=>{
    const tx=[],rx=[];
    let firedA=0,firedB=0;
    const tag=k=>['catch','drain','recover','finalBall'].includes(k);
    const a=new Race(index,43839,300,packet=>tx.push(packet),k=>{if(tag(k))firedA++});
    const b=new Race(index,43839,300,packet=>rx.push(packet),k=>{if(tag(k))firedB++});
    for(let ms=0;ms<69000;ms+=33){
      a.advance(ms,true,17+Math.floor(ms/1311)%77);
      if(ms%3===0&&ms%7<3)b.advance(ms,ms%5100>=340,84-Math.floor(ms/900)%54);
      if(ms%7===0){
        while(rx.length)a.receive(rx.shift(),ms);
        while(tx.length)b.receive(tx.shift(),ms);
      }
    }
    a.advance(71000,false,30);b.advance(71000,false,30);
    while(rx.length)a.receive(rx.shift(),71000);
    while(tx.length)b.receive(tx.shift(),71000);
    assert.equal(a.completed&&b.completed,true);
    assert.equal(firedA,a.mine.shots);assert.equal(firedB,b.mine.shots);
    assert.ok(a.mine.shots<=supply&&b.mine.shots<=supply);
    assert.deepEqual(a.mine.save(),b.other.save());
    assert.deepEqual(a.other.save(),b.mine.save());
    assert.equal(a.mine.balls.length,0);
  });
}
test('A rolling ball above the Dragon display survives the old 36-second limit',()=>{
  // A late roof crossing recorded at 30% power with simulation seed 2122078015.
  const events=[];
  const s=new Simulation(0,2122078015,kind=>{if(['catch','drain','recover'].includes(kind))events.push(kind)});
  const b=s.ball(637.2024475,317.0864759,73.3400499,13.3345545);
  b.age=36-STEP/2;
  s.balls.push(b);
  s.step();
  assert.ok(b.age>36&&!b.dead);
  for(let i=0;s.balls.length&&i<24/STEP;i++)s.step();
  assert.equal(s.balls.length,0);
  assert.equal(s.recovered,0);
  assert.equal(s.hits+s.missed,1);
  assert.equal(events.length,1);
});
test('Each feature has distinct controls and payout behavior',()=>{
  const [d,s,w,n]=MACHINES.map((_,i)=>new Simulation(i,531));
  d.forceFeature();w.forceFeature();
  for(let i=0;i<5/STEP;i++){d.step();w.step()}
  assert.deepEqual(d.digits,[7,7,7]);assert.equal(d.prizes,0);assert.equal(d.jackpots,1);assert.equal(d.feature,0);
  assert.equal(w.prizes,0);assert.equal(w.jackpots,1);assert.equal(w.feature,0);
  s.catch(s.board.pockets.find(p=>p.type==='open'));assert.equal(s.feature,7);
  s.catch(s.board.pockets.find(p=>p.type==='wing'));assert.equal(s.prizes,20);assert.equal(s.feature,0);
  for(const tint of [0,1,2])n.catch(n.board.pockets.find(p=>p.tint===tint));
  assert.equal(n.feature,10);assert.equal(n.jackpots,1);assert.equal(n.prizes,15);
  n.catch(n.board.pockets[0]);assert.equal(n.prizes,20);assert.equal(n.jackpots,1);
});
test('Duel validation rejects impossible shots and unverified final scores',()=>{
  const race=()=>new Race(0,929,0,()=>{},null);
  const run=(shots,at=10)=>race().receive({t:'frames',seed:929,shots,at},75000);
  assert.throws(()=>run([[0,80],[1,80]]));
  assert.throws(()=>run([[0,-1]]));assert.throws(()=>run([[0,101]]));
  assert.throws(()=>run([[playTicks,50]],playTicks+2));
  assert.throws(()=>run([[0,40]],totalTicks+1));
  const r=race();
  r.receive({t:'frames',at:totalTicks,shots:[],seed:929},75000);
  assert.throws(()=>r.receive({t:'tally',score:1000000,fired:0,seed:929},75000));
});

