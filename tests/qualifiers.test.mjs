import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Simulation} from '../web/sim.mjs';
import {reelPosition} from '../web/displays.mjs';
import {TAU,STEP,wheelValues,DRAGON_LOCKS} from '../web/machines.mjs';
import {settle,basePool,ballCount} from '../web/progressive.mjs';

function stop(s){
  for(let n=0;n<6/STEP&&s.spin;n++)s.step();
  assert.equal(s.spin,null);
}
function observe(index,seed=99231){
  let stream='',stops=[],payouts=[];
  const s=new Simulation(index,seed,(k,d)=>{
    if(k==='result'||k==='catch')stream+=d.code;
    if(k==='result')stops.push(d);
    if(k==='payout')payouts.push(d.value);
  });
  const p=s.board.pockets.find(p=>p.type===(index===0?'start':'wheel'));
  return {s,p,stops,payouts,check(want){
    assert.equal(stops.length,1);
    assert.equal(ballCount(stream),1);
    for(const input of [stream,'!'+stream.toLowerCase()]){
      const a=settle(basePool(),0,input,n=>n-1);
      assert.equal(a.progress,0);
      const match=input.startsWith('!');
      assert.equal(a.pool.hits,match?0:1);
      if(match)assert.equal(a.pool.match.hits,1);
      assert.equal((match?a.pool.match:a.pool).misses,0);
      assert.equal(a.awards.length,Number(want));
      if(want)assert.equal(a.awards[0].board,index);
    }
  }};
}

test('Every Koi slice lines up with its printed prize. Only the gold JP Chance slice awards a draw',()=>{
  const values=['JP Chance',3,6,2,25,3,5,2,8,4];
  assert.deepEqual(wheelValues,values);
  for(const [slot,prize] of values.entries()){
    for(const reload of [false,true]){
      const {s,p,stops,payouts,check}=observe(2);
      s.random=()=>(slot+.5)/values.length;
      s.catch(p);
      delete s.random; // Only the choice of slice was fixed.
      assert.equal(s.spin.slot,slot);
      for(let n=0;n<120;n++)s.step();
      if(reload){
        // The previous executable saved an extra cached 40 / 10 field.
        const saved=s.save();
        saved.spin.prize=slot===0?40:slot===4?10:prize;
        s.restore(JSON.parse(JSON.stringify(saved)));
      }
      stop(s);
      const actual=(Math.round(-s.angle/TAU*values.length)+values.length)%values.length;
      assert.equal(actual,slot);
      const gold=prize==='JP Chance';
      assert.equal(stops[0].face,prize);
      assert.equal(s.prizes,1+(gold?0:prize));
      assert.deepEqual(payouts,gold?[1]:[1,prize]);
      assert.equal(s.jackpots,Number(gold));
      check(gold);
    }
  }
});

test('Crimson pays pairs and other triples normally. Only three sevens start a draw in solo and duels',()=>{
  for(const [roll,prize] of [[0,0],[.04999999,0],[.05,33],[.12999999,33],[.13,4],[.37999999,4],[.38,0],[.99999999,0]]){
    const {s,p,stops,check}=observe(0);
    const rng=s.random.bind(s);
    let next=roll;
    s.random=bonus=>{
      if(next!=null&&bonus){const v=next;next=null;return v}
      return rng(bonus);
    };
    s.catch(p);
    stop(s);
    const qualifies=roll<.05;
    assert.equal(stops[0].value,prize);
    assert.equal(s.digits.join('')==='777',qualifies);
    assert.equal(s.prizes,2+prize);
    assert.equal(s.feature>0,prize>=33);
    assert.equal(s.jackpots,Number(qualifies||prize===33));
    check(qualifies);
  }
});

test('A regular 776 rings for a matching pair, pays four and reports an ordinary spin',()=>{
  const events=[],s=new Simulation(0,298,(kind,data)=>events.push({kind,data}));
  s.catch(s.board.pockets.find(p=>p.type==='start'));
  assert.equal(s.spin.symbols.join(''),'776');
  stop(s);
  const stops=events.filter(x=>x.kind==='stop');
  assert.deepEqual(stops.map(x=>x.data.pair),[false,true,false]);
  assert.deepEqual(s.digits,[7,7,6]);
  assert.equal(s.prizes,6);
  assert.equal(s.feature,0);
  assert.equal(events.find(x=>x.kind==='result').data.code,'E');
});

test('All 300 decimal reel paths start and brake on the actual symbols at the mechanical locks',()=>{
  for(const [i,lock] of DRAGON_LOCKS.entries())for(let a=0;a<=9;a++)for(let b=0;b<=9;b++){
    const pos=t=>reelPosition(a,b,i,t);
    const symbol=x=>Math.round(x)%10;
    assert.equal(symbol(pos(0)),a);
    assert.equal(symbol(pos(lock)),b);
    assert.equal(pos(lock+.01),pos(lock));
    assert.ok(pos(lock)-pos(lock-STEP)<.001);
    assert.ok(pos(lock)-pos(lock-.1)<pos(lock-.1)-pos(lock-.2));
    let last=pos(0);
    for(let t=STEP;t<lock;t+=STEP){
      const p=pos(t);
      assert.ok(p>=last&&p-last<.12);
      last=p;
    }
  }
});

test('One million independent regular Crimson spin selections produce about one 777 in twenty',t=>{
  const s=new Simulation(0,0x58906232);
  let sevens=0,others=0,pairs=0,misses=0,front=0;
  const patterns=new Set(),allStops=new Set();
  const n=1000000;
  for(let i=0;i<n;i++){
    s.startSpin();
    const {symbols:[a,b,c],prize}=s.spin;
    allStops.add(''+a+b+c);
    if(a===7&&b===7&&c===7){sevens++;assert.equal(prize,0)}
    else if(a===b&&b===c){others++;assert.equal(prize,33)}
    else if(a===b||b===c||c===a){pairs++;assert.equal(prize,4);if(a===b)front++;patterns.add(''+a+b+c)}
    else {misses++;assert.equal(prize,0)}
  }
  assert.ok(Math.abs(sevens/n-.05)<.001);
  assert.ok(Math.abs(others/n-.08)<.002);
  assert.ok(Math.abs(pairs/n-.25)<.003);
  assert.equal(others+pairs+sevens+misses,n);
  assert.equal(allStops.size,1000);
  assert.equal(patterns.size,10*9*3);
  assert.ok(Math.abs(front/pairs-.75)<.003);
  assert.ok(Math.abs(front/n-.1875)<.002);
  t.diagnostic(front+' of '+pairs+' four-ball pairs match on reels one and two');
  t.diagnostic(sevens+' / '+n+' normal spins were 777 ('+(100*sevens/n).toFixed(4)+'%)');
});

test('All ten saved Koi turns and the current turn use the new face and grant exactly one chance per gold stop',()=>{
  let codes='',stops=0;
  const s=new Simulation(2,731,(k,d)=>{
    if(k==='catch'||k==='result')codes+=d.code;
    if(k==='result')stops++;
  });
  const p=s.board.pockets.find(p=>p.type==='wheel');
  s.random=()=>0;
  for(let n=0;n<11;n++)s.catch(p);
  assert.equal(s.queue,10);
  for(let n=0;n<40/STEP;n++)s.step();
  assert.deepEqual([s.queue,s.spin,s.prizes,stops],[0,null,11,11]);
  const r=settle(basePool(),0,codes,n=>n-1);
  assert.deepEqual([r.progress,r.awards.length,r.pool.hits,r.pool.misses],[0,11,11,0]);
});

