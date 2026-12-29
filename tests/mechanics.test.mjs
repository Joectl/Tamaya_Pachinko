import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MACHINES,STEP,BALL} from '../web/machines.mjs';
import {Simulation} from '../web/sim.mjs';
import {basePool,settle,ballCount,SPIN_CAPACITY} from '../web/progressive.mjs';

test('Crimson Dragon START accepts both widened edges, keeps a clear approach and honours rush',()=>{
  for(const side of [-1,1])for(const rush of [false,true]){
    const sim=new Simulation(0,12051);
    const p=sim.board.pockets.find(p=>p.type==='start');
    assert.equal(p.w,34);
    assert.deepEqual(sim.board.pockets.filter(p=>p.type==='return').map(p=>p.w),[35,35]);
    const guard=sim.board.pegs.find(q=>q.x===p.x&&q.y===p.y-36);
    assert.ok(guard?.gold);
    for(const q of sim.board.pegs.filter(q=>q!==guard))
      assert.ok(Math.hypot(q.x-guard.x,q.y-guard.y)>2*BALL+q.r+guard.r);
    if(rush){sim.feature=6;sim.wings[p.id]=1}
    // A 17.3-unit ball this far off-centre would have touched the old lip.
    const offset=side*8.3;
    assert.ok(Math.abs(offset)+BALL>32/2+4-3.4);
    assert.ok(Math.abs(offset)+BALL<p.w/2+4-3.4);
    sim.shots++;
    sim.balls.push(sim.ball(p.x+offset,p.y-15,0,190));
    for(let tick=0;tick<50&&sim.balls.length;tick++)sim.step();
    assert.equal(sim.hits,1);assert.equal(sim.catches[p.id],1);
    assert.equal(sim.spins,1);assert.equal(sim.prizes,2);
    assert.equal(sim.balls.length,0);
  }
});

// Compare what physically happened with what the server can reconstruct.
// Force small awards only, so both fractional totals stay easy to verify.
function replay(stream){
  let pool=basePool(),progress=0,awards=[],count=0;
  for(let i=0;i<stream.length;i+=23){
    const batch=stream.slice(i,i+23);
    const receipt=settle(pool,progress,batch,limit=>limit-1);
    pool=receipt.pool;
    progress=receipt.progress;
    awards.push(...receipt.awards);
    count+=ballCount(batch);
  }
  return {pool,progress,awards,count};
}
function runOut(s){
  for(let i=0;i<210/STEP&&(s.balls.length||s.spin||s.queue);i++)s.step();
  assert.equal(s.queue,0);
  assert.equal(s.spin,null);
  assert.equal(s.balls.length,0);
}
for(const [index,m] of MACHINES.entries()){
  test(m.name+' physics events earn exactly the cabinet-specific JP Chances',()=>{
    let stream='',expected=0;
    const s=new Simulation(index,729458,(k,d)=>{
      if(k==='drain'||k==='recover')stream+='M';
      if(k==='catch'||k==='result')stream+=d.code;
      if(index===0&&k==='result'&&s.digits.join('')==='777')expected++;
      if(index===1&&k==='catch'&&d.pocket.type==='wing')expected++;
      if(index===2&&k==='result'&&Math.round(10*s.angle/(2*Math.PI))%10===0)expected++;
      if(index===3&&k==='payout'&&d.tag==='Festival'&&d.big)expected++;
    });
    while(s.shots<1500){
      if(s.ready)s.fire((s.shots*19)%101);
      s.step();
    }
    runOut(s);
    const {count,pool,awards,progress}=replay(stream);
    assert.equal(count,s.shots);
    assert.deepEqual([pool.hits,pool.misses],[s.hits,s.missed]);
    assert.deepEqual([pool.jp,pool.ex],[(100000+5*s.missed)/100,(500000+25*s.missed)/100]);
    assert.ok(expected>0);
    assert.equal(awards.length,expected);
    assert.equal(pool.chances,expected);
    assert.ok(awards.every(x=>x.board===index&&x.kind==='small'&&x.value===(index===0?26:8)));
    if(index===0||index===2)assert.equal(progress,0);
    else assert.equal(s.spins,0);
  });
}

for(const [i,type,code,amount] of [[0,'start','R',2],[2,'wheel','W',1]]){
  test(MACHINES[i].name+' saves one active spin and ten reserved spins, settling each exactly once',()=>{
    let stream='',stops=0,overflows=0;
    const visible=[];
    const log=(k,d)=>{
      if(k==='catch'||k==='result')stream+=d.code;
      if(k==='result')stops++;
      if(k==='payout'&&d.tag==='Full reserve')overflows+=d.value;
      if(k==='payout'&&d.displayValue>0)visible.push(d.displayValue);
    };
    const first=new Simulation(i,96,log);
    const p=first.board.pockets.find(p=>p.type===type);
    first.catch(p);
    assert.ok(first.spin);
    assert.equal(first.queue,0);
    for(let j=1;j<=10;j++){first.catch(p);assert.equal(first.queue,j)}
    first.catch(p);
    assert.equal(first.queue,SPIN_CAPACITY);
    assert.equal(first.spins,1);
    assert.equal(stream,code.repeat(11)+'H');
    assert.equal(first.prizes,12*amount+5);
    assert.equal(overflows,5);
    assert.deepEqual(visible,[...Array(11).fill(amount),amount+5]);
    for(let n=0;n<143;n++)first.step();
    const saved=JSON.parse(JSON.stringify(first.save()));
    assert.throws(()=>new Simulation(i).restore({...saved,queue:11}));
    const second=new Simulation(i,23,log).restore(saved);
    first.event=null;
    runOut(first);
    runOut(second);
    assert.deepEqual(second.save(),first.save());
    assert.equal(stops,11);
    assert.equal(second.spins,11);
    const receipt=replay(stream);
    assert.equal(receipt.progress,0);
    assert.equal(receipt.pool.hits,12);
    assert.equal(receipt.pool.misses,0);
    assert.equal(receipt.awards.length,stream.match(/[DK]/g)?.length||0);
  });

  test(MACHINES[i].name+' catches continue during a jackpot draw while normal spins wait',()=>{
    const s=new Simulation(i,94);
    const p=s.board.pockets.find(p=>p.type===type);
    const land=()=>{
      assert.ok(s.drop(p.x,p.y-0.01));
      s.step(true);
    };
    land();
    assert.equal(s.spin,null);
    assert.equal(s.queue,1);
    s.step();
    assert.equal(s.queue,0);
    assert.ok(s.spin);
    for(let n=0;n<120;n++)s.step();
    const before=structuredClone(s.spin);
    land();
    for(let n=0;n<6/STEP;n++)s.step(true);
    assert.deepEqual(s.spin,before);
    assert.equal(s.hits,2);
    assert.equal(s.queue,1);
    runOut(s);
    assert.equal(s.spins,2);
  });
}
test('Dragon rush runs the reserve, pays two balls and issues one turn per START',()=>{
  let stream='';
  const s=new Simulation(0,61,(k,d)=>{if(k==='catch'||k==='result')stream+=d.code});
  const p=s.board.pockets.find(p=>p.type==='start');
  stream='R';s.startSpin(true,'888');
  s.catch(p);s.catch(p);
  while(s.spin)s.step();
  assert.equal(s.feature,10);
  assert.equal(s.queue,2);
  assert.equal(s.prizes,37);
  s.catch(p);
  assert.equal(s.prizes,39);assert.equal(s.queue,3);
  for(let n=0;n<.8/STEP;n++)s.step();
  assert.ok(s.feature>9&&s.spin);assert.equal(s.queue,2);
  s.catch(p);assert.equal(s.prizes,41);assert.equal(s.queue,3);
  runOut(s);
  assert.equal(s.spins,5);
  assert.equal(replay(stream).progress,0);
  assert.equal(replay(stream).pool.hits,5);
  assert.equal(stream.replace(/[ED]/g,''),'RRRRR');
});

