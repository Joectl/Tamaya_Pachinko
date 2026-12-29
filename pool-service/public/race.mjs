import {ROUND,STEP,SETTLE,clamp} from './machines.mjs';
import {Simulation,MAX_BALL_TIME} from './sim.mjs';
import {SPIN_CAPACITY,settle,basePool} from './progressive.mjs';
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
export const MAX_PLAYERS=8;
export const DEFAULT_RULES=Object.freeze({tray:supply,seconds:ROUND});
export const LIMITS=Object.freeze({minTray:1,maxTray:9999,minSeconds:10,maxSeconds:1800});
export function validRules(r){
  return !!r&&Number.isInteger(r.tray)&&r.tray>=LIMITS.minTray&&r.tray<=LIMITS.maxTray&&
    Number.isInteger(r.seconds)&&r.seconds>=LIMITS.minSeconds&&r.seconds<=LIMITS.maxSeconds;
}
export function clockText(seconds){
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
}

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

// Replay the same qualification rules using fixed non-jackpot rolls. We
// check the number of draws, never try to predict a server prize value.
function expectedDraws(stream){
  let progress=0,count=0;
  for(let i=0;i<stream.length;i+=40){
    const result=settle(basePool(),progress,stream.slice(i,i+40),n=>n-1);
    count+=result.awards.length;progress=result.progress;
  }
  return count;
}
const outcomeKinds=new Set(['catch','drain','recover','result','finalBall','finalSpin']);
// All players integrate the same fixed-step board. The wire format includes
// increasing ticks, launch inputs and bounded bonus holds. Scores aren't accepted
// as inputs. The end-of-round totals are checked against the local replay.
export class Race {
  constructor(index,seed,start,send,events,rules=DEFAULT_RULES,players=[{id:0},{id:1}],self=0,roundKey=null){
    if(!validRules(rules)||players.length<2||players.length>MAX_PLAYERS||
       new Set(players.map(p=>p.id)).size!==players.length||!players.some(p=>p.id===self))
      throw Error('Invalid match rules or player list.');
    this.duration=rules.seconds;
    this.supply=rules.tray;
    this.playTicks=Math.round(this.duration/STEP);
    this.totalTicks=Math.round((this.duration+SETTLE)/STEP);
    this.self=self;
    this.players=players.map(p=>({...p,left:false}));
    this.remotes=new Map();
    this.seed=seed;
    this.start=start;
    this.send=send;
    this.roundKey=roundKey;
    this.scoreVersion=-1;
    this.tracks=new Map();
    const observe=(id,callback)=>{
      if(!roundKey)return callback;
      const track={stream:'!',points:0,draws:0,received:0,misses:0};
      this.tracks.set(id,track);
      return (kind,data)=>{
        if(outcomeKinds.has(kind))track.stream+=(data.code||'M').toLowerCase();
        callback?.(kind,data);
      };
    };
    const local=cabinet(index,seed,observe(self,events));
    this.mine=local.sim;
    this.localClock=local.clock;
    // Replays have independent physics, input cursors and bonus clocks.
    // Only the local cabinet emits events that can credit this account.
    for(const p of players)if(p.id!==self){
      this.remotes.set(p.id,{...cabinet(index,seed,observe(p.id,null)),seen:0,done:false});
    }
    this.firstRemote=this.remotes.keys().next().value;
    this.rushPaused=false;
    this.sent=0;
    this.pending=[];
    this.localComplete=false;
    this.tapped=false;
    this.lastTime=start;
  }
  get other(){return this.remotes.get(this.firstRemote).sim}
  get remoteComplete(){return [...this.remotes.values()].every(r=>r.done)}
  drop(id){
    const remote=this.remotes.get(id);
    if(!remote)return;
    remote.done=true;
    this.players.find(p=>p.id===id).left=true;
  }
  // Only authenticated player receipts and direct hall reads enter here.
  // A room owner's "go" packet and peer tallies cannot supply bonus points.
  acceptScores(meters){
    const board=meters?.scores;
    if(!this.roundKey||board?.key!==this.roundKey||!Number.isSafeInteger(meters.version)||
       this.scoreVersion>meters.version||!Array.isArray(board.rows)||board.rows.length!==this.players.length)return false;
    const updates=[];
    for(const p of this.players){
      const row=board.rows.find(q=>q.id===p.id&&q.tag===p.tag);
      const track=this.tracks.get(p.id);
      if(!row||![row.points,row.events,row.draws,row.misses].every(n=>Number.isSafeInteger(n)&&n>=0)||
        row.points<track.points||row.events<track.received||row.draws<track.draws)return false;
      updates.push([track,row]);
    }
    for(const [track,row] of updates){
      track.points=row.points;track.draws=row.draws;track.received=row.events;track.misses=row.misses;
    }
    this.scoreVersion=meters.version;
    return true;
  }
  get settled(){
    if(!this.roundKey)return true;
    return this.players.every(p=>{
      if(p.left)return true;
      const t=this.tracks.get(p.id);
      if(t.received!==t.stream.length)return false;
      t.expected??=expectedDraws(t.stream);
      t.expectedMisses??=(t.stream.match(/m/g)||[]).length;
      return t.expected===t.draws&&t.expectedMisses===t.misses;
    });
  }
  points(id){return this.tracks.get(id)?.points||0}
  get score(){return this.mine.prizes+this.points(this.self)}
  standings(shown=Infinity){
    const rows=this.players.map(p=>{
      const s=p.id===this.self?this.mine:this.remotes.get(p.id).sim;
      const chance=Math.min(this.points(p.id),p.id===this.self?shown:Infinity);
      return {...p,score:s.prizes+chance,regular:s.prizes,chance,shots:s.shots,bonuses:s.jackpots};
    }).sort((a,b)=>Number(a.left)-Number(b.left)||b.score-a.score||a.id-b.id);
    rows.forEach((row,i)=>{row.rank=row.left?null:i&&row.score===rows[i-1].score?rows[i-1].rank:i+1});
    return rows;
  }
  get completed(){return this.localComplete&&this.remoteComplete&&this.settled}
  get seconds(){return Math.max(0,this.duration-(this.lastTime-this.start)*.001)}
  get settling(){return this.mine.tick>=this.playTicks}
  get playing(){return this.lastTime>=this.start && !this.settling && this.mine.shots<this.supply}
  get balance(){return this.supply-this.mine.shots}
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
    const end=clamp(Math.floor((now-this.start)/1000/STEP),0,this.totalTicks);
    const s=this.mine;
    for(let n=s.tick;n<end;n++){
      const hold=holdTick(this.localClock,bonus);
      // Split a packet exactly at each boundary. The match clock and
      // live ball trajectories keep advancing normally on both devices.
      if(hold!==this.rushPaused){this.flush(n);this.rushPaused=hold}
      if(n<this.playTicks && (held||this.tapped) && s.ready && s.shots<this.supply){
        const strength=clamp(Math.round(power),0,100);
        s.fire(strength);
        this.pending.push([n,strength]);
        this.tapped=false;
      }
      s.step(hold);
    }
    if(end-this.sent>=20||end===this.totalTicks||this.pending.length)this.flush(end);
    if(end===this.totalTicks){
      finishSpins(s);this.localComplete=true;
      this.send({t:'tally',seed:this.seed,score:s.prizes,fired:s.shots});
    }
  }
  receive(msg,now,id=this.firstRemote){
    const remote=this.remotes.get(id);
    if(!remote)throw Error('Unknown player.');
    if(msg.seed!==this.seed||remote.done)return false;
    const s=remote.sim;
    if(msg.t==='tally'){
      if(remote.seen!==this.totalTicks)throw Error('Missing final play data.');
      finishSpins(s);
      if(msg.score!==s.prizes||msg.fired!==s.shots)throw Error('The final score did not match its replay.');
      remote.done=true;return true;
    }
    if(msg.t!=='frames')return false;
    const {at:end,shots,hold=false}=msg;
    if(typeof hold!=='boolean')throw Error('Invalid bonus hold.');
    if(!Number.isInteger(end)||end<=remote.seen||end>this.totalTicks||
        end>(now-this.start+5000)/1000/STEP||!Array.isArray(shots)||
        s.shots+shots.length>this.supply)throw Error('Out-of-sequence match update.');
    let cursor=0;
    while(s.tick<end){
      if(holdTick(remote.clock,hold)!==hold)throw Error('Invalid bonus hold.');
      const next=shots[cursor];
      if(next && next[0]===s.tick){
        if(!Array.isArray(next)||next.length!==2 || s.tick>=this.playTicks ||
          !Number.isInteger(next[1])||next[1]<0||next[1]>100||!s.fire(next[1]))throw Error('Invalid launch received.');
        cursor++;
      }
      s.step(hold);
    }
    if(cursor!==shots.length)throw Error('Incomplete match update.');
    remote.seen=end;
    return true;
  }
}

