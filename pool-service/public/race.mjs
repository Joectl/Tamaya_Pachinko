import {ROUND,STEP,SETTLE,clamp} from './machines.mjs';
import {Simulation,MAX_BALL_TIME} from './sim.mjs';
import {SPIN_CAPACITY} from './progressive.mjs';
import {chanceTime} from './timing.mjs';

// Each peer independently observes a qualifying 777 in its replay. Only
// that spin can authorize a pause. The display may take a frame longer at
// each stage boundary, so allow a second beyond the longest possible draw.
const maxHold=Math.ceil((chanceTime({board:0,stage:'EXJP',kind:'EXJP',reels:'777'},false,true)+1000)/(1000*STEP));
function cabinet(index,seed,events){
  const clock={earned:0,remaining:0,active:false};
  const sim=new Simulation(index,seed,index!==0?events:(k,d)=>{
    if(k==='result'&&d.code==='D')clock.earned++;
    events?.(k,d);
  });
  return {sim,clock};
}
function holdTick(clock,requested){
  if(!requested){
    clock.active=false;clock.remaining=0;return false;
  }
  if(!clock.active){
    if(!clock.earned)return false;
    clock.earned--;clock.remaining=maxHold;clock.active=true;
  }
  if(!clock.remaining)return false;
  clock.remaining--;return true;
}

export const playTicks=Math.round(ROUND/STEP);
export const totalTicks=Math.round((ROUND+SETTLE)/STEP);
export const supply=120;

function finishSpins(sim){
  // Wait for airborne balls and eleven complete long spins, including
  // the gap between them. An open Dragon gate does not block the reel.
  const limit=sim.tick+Math.round((MAX_BALL_TIME+(SPIN_CAPACITY+1)*6+1)/STEP);
  const fn=sim.event;
  sim.event=fn?((k,d)=>{
    if(k==='catch'||k==='drain'||k==='recover')fn('finalBall',{hit:k==='catch',code:d.code||'M'});
    if(k==='result')fn('finalSpin',{code:d.code});
  }):null;
  while(sim.tick<limit&&(sim.balls.length||sim.spin||sim.queue))sim.step();
  sim.event=fn;
}

// Both peers integrate the same fixed-step board. The wire format includes
// increasing ticks, launch inputs and bounded bonus holds. Scores aren't accepted
// as inputs. The end-of-round totals are checked against the local replay.
export class Race {
  constructor(index,seed,start,send,events){
    this.seed=seed;
    this.start=start;
    this.send=send;
    const local=cabinet(index,seed,events),remote=cabinet(index,seed,null);
    this.mine=local.sim;this.other=remote.sim;
    this.localClock=local.clock;this.remoteClock=remote.clock;
    this.rushPaused=false;
    this.sent=0;
    this.seen=0;
    this.pending=[];
    this.remoteComplete=false;
    this.localComplete=false;
    this.tapped=false;
    this.lastTime=start;
  }
  get completed(){return this.localComplete&&this.remoteComplete}
  get seconds(){return Math.max(0,ROUND-(this.lastTime-this.start)*.001)}
  get settling(){return this.mine.tick>=playTicks}
  get playing(){return this.lastTime>=this.start && !this.settling && this.mine.shots<supply}
  get balance(){return supply-this.mine.shots}
  tap(){
    if(this.playing)this.tapped=true;
  }
  flush(at){
    if(at<=this.sent)return;
    this.send({t:'frames',seed:this.seed,at,shots:this.pending,hold:this.rushPaused});
    this.sent=at;this.pending=[];
  }
  advance(now,held,power,bonus=false){
    this.lastTime=now;
    if(this.localComplete||now<this.start)return;
    const end=clamp(Math.floor((now-this.start)/1000/STEP),0,totalTicks);
    const s=this.mine;
    for(let n=s.tick;n<end;n++){
      const hold=holdTick(this.localClock,bonus);
      // Split a packet exactly at each boundary. The 60-second clock and
      // live ball trajectories keep advancing normally on both devices.
      if(hold!==this.rushPaused){this.flush(n);this.rushPaused=hold}
      if(n<playTicks && (held||this.tapped) && s.ready && s.shots<supply){
        const strength=clamp(Math.round(power),0,100);
        s.fire(strength);
        this.pending.push([n,strength]);
        this.tapped=false;
      }
      s.step(hold);
    }
    if(end-this.sent>=20||end===totalTicks||this.pending.length)this.flush(end);
    if(end===totalTicks){
      finishSpins(s);this.localComplete=true;
      this.send({t:'tally',seed:this.seed,score:s.prizes,fired:s.shots});
    }
  }
  receive(msg,now){
    if(msg.seed!==this.seed||this.remoteComplete)return;
    if(msg.t==='tally'){
      if(this.seen!==totalTicks)throw Error('Missing final play data.');
      finishSpins(this.other);
      if(msg.score!==this.other.prizes||msg.fired!==this.other.shots)throw Error('The two replays did not match. No winner was recorded.');
      this.remoteComplete=true;return;
    }
    if(msg.t!=='frames')return;
    const {at:end,shots,hold=false}=msg;
    if(typeof hold!=='boolean')throw Error('Invalid bonus hold.');
    if(!Number.isInteger(end)||end<=this.seen||end>totalTicks||
        end>(now-this.start+5000)/1000/STEP||!Array.isArray(shots)||shots.length>supply||
        this.other.shots+shots.length>supply)throw Error('Out-of-sequence duel update.');
    let cursor=0;
    const s=this.other;
    while(s.tick<end){
      if(holdTick(this.remoteClock,hold)!==hold)throw Error('Invalid bonus hold.');
      const next=shots[cursor];
      if(next && next[0]===s.tick){
        if(!Array.isArray(next)||next.length!==2 || s.tick>=playTicks ||
          !Number.isInteger(next[1])||next[1]<0||next[1]>100||!s.fire(next[1]))throw Error('Invalid launch received.');
        cursor++;
      }
      s.step(hold);
    }
    if(cursor!==shots.length)throw Error('Incomplete duel update.');
    this.seen=end;
  }
}

