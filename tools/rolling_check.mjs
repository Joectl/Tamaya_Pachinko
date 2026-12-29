// Exercise every integer launch power on all four physical boards. Inspect
// each roll before the separate ball-to-ball collision solver runs, so a
// genuine hit from another moving ball cannot count as self-acceleration.
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
// The optional old build comes from a separate 1.5.0 source archive.
const baseline=process.argv.includes('--baseline');
const {Simulation}=await import(baseline?'../build/ref150/sim.mjs':'../web/sim.mjs');
const {MACHINES}=await import(baseline?'../build/ref150/machines.mjs':'../web/machines.mjs');

const rows=[];
for(const single of [false,true])for(const [i,machine] of MACHINES.entries()){
  const seed=7712345+i,s=new Simulation(i,seed);
  let samples=0,maxSpeedChange=0,kicks=0,slowReversals=0;
  const roll=s.roll;
  s.roll=function(b){
    const {track,vx,vy}=b;
    roll.call(this,b);
    if(track||b.dead||vx*vx+vy*vy>=625)return;
    samples++;
    const change=Math.hypot(b.vx-vx,b.vy-vy);
    maxSpeedChange=Math.max(maxSpeedChange,change);
    if(change>90){
      kicks++;
      if(vx*b.vx+vy*b.vy<0)slowReversals++;
    }
  };
  while(s.shots<18000||s.balls.length||s.spin||s.queue){
    if(s.shots<18000&&s.ready&&(!single||!s.balls.length))s.fire((s.shots*17)%101);
    s.step();
  }
  assert.equal(s.hits+s.missed,s.shots);
  assert.equal(s.recovered,0);
  assert.ok(samples>0);if(!baseline)assert.equal(kicks,0);
  const row={i,seed,single,shots:s.shots,samples,maxSpeedChange,kicks,slowReversals,recovered:s.recovered};
  rows.push(row);
  console.log(machine.name,single?'single':'continuous',s.shots,'shots,',samples,'slow ticks, maximum change',maxSpeedChange.toFixed(3),'units/s');
}
if(baseline)assert.ok(rows.some(row=>row.slowReversals>0),'Expected a recorded legacy reversal');
writeFileSync(new URL(baseline?'../build/rolling-baseline.json':'../build/rolling.json',import.meta.url),JSON.stringify(rows,null,2)+'\n');

