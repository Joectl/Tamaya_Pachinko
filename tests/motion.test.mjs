import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {Simulation} from '../web/sim.mjs';
import {BALL,STEP} from '../web/machines.mjs';

test('A slowly sliding ball on either Dragon roof slopes downhill without a centre kick',()=>{
  // A saved ball on the slope one tick before the old idle timer fired.
  for(const side of [-1,1]){
    const s=new Simulation(0,5355);
    const b=s.ball(500+side*90.93526584,308.67426104,side*11.7953,2.1446);
    s.balls=[b];Object.assign(b,{stale:117,lx:b.x,ly:b.y});
    for(let tick=0;tick<140;tick++){
      const {x,y,vx}=b;
      s.step();
      assert.ok(side*(b.x-x)>0&&b.y>y,'motion should stay downhill');
      assert.ok(side*b.vx>0&&b.vy>0);
      assert.ok(Math.abs(b.vx-vx)<1.1,'no sudden velocity change');
      assert.equal(s.rng,s.seed,'no random steering');
    }
    assert.ok(Math.abs(b.x-500)>140);
    while(s.balls.length&&s.time<30)s.step();
    assert.equal(s.hits+s.missed,1);assert.equal(s.recovered,0);
  }
});
test('Rolling contacts never add a tangent impulse on a flat surface or reverse motion',()=>{
  const s=new Simulation(0,11);
  for(const speed of [-12,-.01,-1e-7,0,1e-7,.01,12]){
    const b=s.ball(500,100,speed,0);
    for(let tick=0;tick<540;tick++){
      const before=b.vx;
      b.vy=1510*STEP;
      s.impact(b,0,-1,.01,.4);
      b.contact=Math.min(8,b.contact+1);
      assert.equal(Math.sign(b.vx),Math.sign(speed));
      assert.ok(Math.abs(b.vx)<=Math.abs(before));
      assert.equal(b.vy,0);
    }
  }
});
test('A ball exactly balanced on a pin tips gradually under gravity on all four machines',()=>{
  for(let i=0;i<4;i++){
    const s=new Simulation(i,33422),p=s.board.pegs[4];
    const b=s.ball(p.x,p.y-p.r-BALL,0,0);
    s.balls=[b];
    for(let tick=0;tick<30;tick++){
      s.step();
      assert.ok(Math.abs(b.vx)<.001&&Math.abs(b.vy)<.001,'no launch impulse');
    }
    assert.equal(s.rng,s.seed);
    while(s.balls.length&&s.time<25)s.step();
    assert.equal(s.hits+s.missed,1);assert.equal(s.recovered,0);
  }
});
test('Low-speed slide replays identically after a save, including a legacy ball without contact state',()=>{
  for(const legacy of [false,true]){
    const a=new Simulation(0,338);
    a.balls=[a.ball(590.93526584,308.67426104,11.7953,2.1446)];
    for(let t=0;t<5;t++)a.step();
    if(legacy){
      const b=a.balls[0];delete b.contact;delete b.supported;
      Object.assign(b,{stale:117,lx:b.x,ly:b.y});
    }
    const copy=new Simulation(0).restore(a.save());
    for(let n=0;n<900;n++){a.step();copy.step()}
    assert.deepEqual(a.save(),copy.save());
  }
});
test('The recorded 1.5.0 reversal now rolls across the same slope from the exact saved state',()=>{
  const {initial,frames,jump}=JSON.parse(readFileSync(new URL('../build/slide-example.json',import.meta.url),'utf8'));
  const s=new Simulation(0).restore(initial),ball=s.balls[0];
  assert.deepEqual([ball.x,ball.y,ball.vx,ball.vy,ball.phase],frames[0]);
  assert.ok(frames[jump-1][2]>0&&frames[jump][2]<-190);
  for(let n=1;n<frames.length;n++){
    const {x,y,vx,vy}=ball;
    s.step();
    assert.ok(ball.x>x&&ball.y>y&&ball.vx>0);
    assert.ok(Math.hypot(ball.vx-vx,ball.vy-vy)<1.1);
    assert.equal(s.rng,initial.rng);
  }
  assert.ok(ball.x>630&&frames.at(-1)[0]<520);
});
test('A genuine collision can still knock a slow ball back',()=>{
  const s=new Simulation(0,55),a=s.ball(400,300,3,0),b=s.ball(400+BALL*2-.3,300,-130,0);
  s.collide(a,b);
  assert.ok(a.vx<0&&Math.abs(b.vx)<130);
  assert.ok(Math.abs((a.vx+b.vx)+127)<1e-8);
});
