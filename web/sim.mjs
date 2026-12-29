import {makeBoard, BALL, C, RAIL, FIELD, STEP, TAU, wheelValues, KOI_CHANCE, DRAGON_777_RATE, DRAGON_TRIPLE, dragonPrize, dragonDuration, dragonLock, dragonPair, clamp} from './machines.mjs';
import {regularBrake,regularRemaining,detent} from './reels.mjs';
import {SPIN_CAPACITY} from './progressive.mjs';

const BOARDS = Array.from({length:4},(_,i)=>makeBoard(i));
const FLIGHT = 2.37; // angle at the foot of the rail, clockwise around the left wall
const EXIT = 4.058;
const GRAVITY = 1510;
const COOLDOWN = [91,89,86,98];
const speedLimit = 1450;
// Repeated collisions can keep a moving ball above the display for more
// than 36 seconds. Allow a full minute for it to roll into play.
export const MAX_BALL_TIME = 60;
const cell = 52, stride=20;
for(const board of BOARDS){
  const grid=Array.from({length:stride*stride},()=>[]);
  for(const p of board.pegs){
    const gap=BALL+p.r+4;
    for(let i=Math.floor((p.x-gap)/cell);i<=Math.floor((p.x+gap)/cell);i++)
      for(let j=Math.floor((p.y-gap)/cell);j<=Math.floor((p.y+gap)/cell);j++)
        grid[j*stride+i].push(p);
  }
  board.grid=grid;
}
const ease=x=>x*x*(3-2*x);
// The metal arms and collision segments use the same endpoints. A shorter
// V guide and shallower tulips keep frequent features from dominating.
export const wingReach = p => p.type==='wing'?34:p.type==='start'?54:16;
export function armEnd(p, amount, side){
  const rise=p.type==='tulip'?1.4:27;
  return [p.x+side*(p.w*.5+5+wingReach(p)*amount),p.y-8-(rise-8)*amount];
}
const featureValue = 10; // seconds
export class Simulation {
  constructor(index=0,seed=1234,event=null){
    this.board=BOARDS[index];
    this.index=index;
    this.event=event;
    this.seed=seed>>>0;
    this.rng=this.seed;
    this.rewardRng=(this.seed^0x12f7a183)>>>0;
    this.tick=0;
    this.shots=0;
    this.prizes=0;
    this.jackpots=0;
    this.lastAward=0;
    this.best=0;
    this.hits=0;
    this.missed=0;
    this.recovered=0;
    this.contacts=0;
    this.contactTime=-100;
    this.next=0;
    this.cooldown=COOLDOWN[index];
    this.balls=[];
    this.feature=0;
    this.colors=0;
    this.tulips=[0,0,0];
    this.wings=this.board.pockets.map(()=>0);
    this.wind=this.board.wheels.map((_,i)=>({angle:i*.4,omega:0}));
    this.catches=this.board.pockets.map(()=>0);
    this.lastCatch=this.board.pockets.map(()=>-999);
    this.spins=0;
    this.spin=null;
    this.queue=0;
    this.spinHeld=false;
    this.digits=[7,3,7];
    this.angle=Math.PI*.2;
    this.outcome=0;
    this.lastSpin=-100;
    this.lastFeature=-100;
    this.gravity=1;
    this.bounce=1;
    this.trails=false;
  }
  random(reward=false){
    const key=reward?'rewardRng':'rng';
    let z=this[key]=(this[key]+0x6d2b79f5)>>>0;
    z=Math.imul(z^(z>>>15),z|1);
    z^=z+Math.imul(z^(z>>>7),z|61);
    return ((z^(z>>>14))>>>0)/4294967296;
  }
  get time(){return this.tick*STEP}
  get ready(){return this.tick>=this.next && this.balls.length<48}
  emit(k,e){if(this.event)this.event(k,e)}
  ball(x,y,vx,vy){
    return {x,y,vx,vy,age:0,born:this.tick,track:0,contact:0,supported:false,
      spin:0,trail:[],phase:this.shots*.71,dead:false,lastHit:-1};
  }
  fire(power){
    if(!this.ready)return false;
    this.next=this.tick+this.cooldown;
    this.shots++;
    const f=clamp(power,0,100)/100;
    const a=FLIGHT, v=230+f*975+(this.random()-.5)*98;
    const b=this.ball(C+Math.cos(a)*RAIL,C+Math.sin(a)*RAIL,0,0);
    b.track=1;
    b.release=v;
    b.drift=(this.random()-.5)*47;
    b.duration=.585-.24*f;
    this.balls.push(b);
    this.emit('launch',{x:b.x,y:b.y,f});
    return true;
  }
  drop(x,y,velocity=0){
    if(this.balls.length>47 || Math.hypot(x-C,y-C)>FIELD-BALL)return false;
    if(this.index<2){
      const o=this.board.obstacle;
      if(Math.abs(x-C)<o.W+BALL && y>o.y-BALL&&y<o.base+BALL)return false;
    }
    if(this.index===2 && Math.hypot(x-C,y-410)<151)return false;
    this.balls.push(this.ball(x,y,velocity,6)); return true;
  }
  pay(value,x,y,tag,big=false,displayValue=value){
    if(value<=0)return;
    this.prizes+=value;
    this.lastAward=value;
    this.best=Math.max(this.best,value);
    if(big){this.jackpots++;this.lastFeature=this.time}
    this.emit('payout',{value,x,y,tag,big,displayValue});
  }
  forceFeature(face){
    if(this.index===0){
      this.spin=null;this.startSpin(true,face);
    }else if(this.index===1){
      this.feature=7;
      this.emit('open',{x:500,y:630});
    }else if(this.index===2){
      this.spin=null;this.startSpin(true);
    }else{
      this.feature=featureValue;
      this.colors=0;
      this.pay(8,500,450,'Festival',true);
    }
  }
  startSpin(force=false,face='777'){
    this.spins++;
    if(this.index===0){
      // Each outcome has an explicit payout class. Non-paying symbols must differ.
      const roll=force?0:this.random(true), digit=()=>Math.floor(this.random(true)*10);
      let a=digit(),b=digit(),c=digit();
      if(force){
        [a,b,c]=Array.from(face,Number);
      }else if(roll<DRAGON_777_RATE){
        a=b=c=7;
      }else if(roll<.13){
        const triple=Math.floor(this.random(true)*9);
        a=b=c=triple>=7?triple+1:triple;
      }else{
        while(b===a)b=digit();
        while(c===a||c===b)c=digit();
        if(roll<.38){
          const v=this.random(true);
          // The payout class is already fixed. Three quarters of the paid
          // pairs now lock the match on the left, leaving reel three different.
          if(v<.75)b=a;else if(v<.875)c=a;else c=b;
        }
      }
      const symbols=[a,b,c];
      this.spin={elapsed:0,duration:dragonDuration(symbols),prize:dragonPrize(symbols),symbols,locks:0};
    } else if(this.index===2){
      const slot=force?0:Math.floor(this.random(true)*wheelValues.length);
      const dest=TAU*(3+(this.random(true)>.45?1:0))-slot*TAU/wheelValues.length;
      // A shorter turn keeps the reserve available during continuous fire.
      this.spin={elapsed:0,duration:1.8,from:this.angle%TAU,to:dest,slot,locks:0};
    }
    this.emit('spin',{});
  }
  requestSpin(x,y,pocketPrize=0,holdSpins=this.spinHeld){
    if(!holdSpins&&!this.spin&&!this.queue&&this.time-this.lastSpin>.65)this.startSpin();
    else if(this.queue<SPIN_CAPACITY)this.queue++;
    else this.pay(5,x,y,'Full reserve',false,5+pocketPrize);
  }
  advanceBonus(pauseRush=this.spinHeld){
    // Only the Dragon rush clock stops. Gate motion, collision detection,
    // pocket payouts and the reserve still run during both chance stages.
    if(this.index!==0||!pauseRush)this.feature=Math.max(0,this.feature-STEP);
    for(let i=0;i<3;i++)this.tulips[i]=Math.max(0,this.tulips[i]-STEP);
    for(const p of this.board.pockets){
      const open=this.isOpen(p), old=this.wings[p.id];
      this.wings[p.id]=clamp(old+(open?1:-1)*STEP*6,0,1);
    }
    // Chance draws cover the display. The pins, gates and moving balls stay live,
    // but no regular spin can finish unseen behind the jackpot animation.
    if(this.spinHeld)return;
    if(this.spin){
      const s=this.spin;
      s.elapsed+=STEP;
      const t=clamp(s.elapsed/s.duration,0,1);
      if(this.index===0){
        const paired=dragonPair(s.symbols);
        if(s.locks<3&&s.elapsed+1e-10>=dragonLock(s.locks,paired)){
          this.digits[s.locks]=s.symbols[s.locks];s.locks++;
          this.emit('stop',{n:s.locks,pair:s.locks===2&&paired,final:s.locks===3&&paired});
        }else if(this.event&&s.locks===2&&paired){
          const start=this.digits[2],target=s.symbols[2];
          const tooth=detent(regularRemaining(start,target,2,s.elapsed,true));
          if(tooth!==detent(regularRemaining(start,target,2,s.elapsed-STEP,true))){
            this.emit('brake',{number:tooth,progress:regularBrake(s.elapsed)});
          }
        }
      }else{
        this.angle=s.from+(s.to-s.from)*(1-(1-t)**2.65);
        const locks=Math.floor(this.angle*10/TAU);
        if(locks>s.locks){s.locks=locks;this.emit('stop',{n:locks})}
      }
      if(t>=1){
        // Resolve the actual symbols or slice. A saved wheel in motion also
        // uses the current face, even if an older build stored a numeric prize.
        const dragon=this.index===0;
        const face=dragon?s.symbols.join(''):wheelValues[s.slot];
        const qualifies=dragon?face==='777':face===KOI_CHANCE;
        const value=dragon?dragonPrize(s.symbols):qualifies?0:face;
        const big=dragon?value===DRAGON_TRIPLE:qualifies;
        if(dragon&&big)this.feature=featureValue;
        if(!dragon)this.angle=(s.to+TAU)%TAU;
        this.spin=null;
        this.outcome=value;
        this.lastSpin=this.time;
        if(qualifies){
          this.jackpots++;
          this.lastFeature=this.time;
        }else this.pay(value,C,423,dragon?(big?'Dragon rush':'Pair'):'Wheel',big);
        const code=dragon?(qualifies?'D':'E'):(qualifies?'K':'L');
        this.emit('result',{value,face,big,code});
      }
    }else if(this.queue>0 && this.time-this.lastSpin>.65){
      this.queue--;this.startSpin();
    }else if(this.index===2 && this.time-this.lastSpin>2.5){
      this.angle=(this.angle+STEP*.135)%TAU;
    }
  }
  isOpen(p){
    if(p.type==='open'||p.type==='return'||p.type==='wheel')return false;
    return this.feature>0||(p.type==='tulip' && this.tulips[p.tint]>0);
  }
  catch(p,holdSpins=this.spinHeld){
    this.hits++;
    this.catches[p.id]++;
    this.lastCatch[p.id]=this.time;
    // The server remembers pending spins separately from resolved shots.
    // START grants the same shot and spin while its rush gate is open.
    const slot=this.queue<SPIN_CAPACITY;
    let code='H';
    if(p.type==='start'&&slot)code='R';
    if(p.type==='wheel'&&slot)code='W';
    if(p.type==='open')code='O';
    if(p.type==='wing'&&this.feature>0)code='V';
    if(p.type==='tulip'&&this.feature<=0)code='ABC'[p.tint];
    this.emit('catch',{pocket:p,code});
    const give=(n,t,b=false)=>this.pay(n,p.x,p.y,t,b);
    // Keep separate accounting for the pocket and overflow. Show a single
    // total at the pocket so the two numbers cannot cover each other.
    const spinCatch=(n,tag)=>{
      this.pay(n,p.x,p.y,tag,false,slot?n:0);
      this.requestSpin(p.x,p.y,n,holdSpins);
    };
    switch(p.type){
      case 'return': give(3,'Catch');break;
      case 'start':
        spinCatch(2,'Start');
        break;
      case 'open':
        give(2,'Open');this.feature=7;
        this.emit('open',{x:C,y:641});break;
      case 'wing':
        this.feature=0;
        give(18,'Sakura V',true);break;
      case 'wheel':
        spinCatch(1,'Spin');break;
      case 'tulip':
        if(this.feature>0){give(5,'Festival');break}
        give(this.isOpen(p)?3:1,'Tulip');
        this.tulips[(p.tint+1)%3]=7;
        this.colors|=1<<p.tint;
        if(this.colors===7){
          this.colors=0;
          this.feature=featureValue;
          give(8,'Festival',true);
        }
        break;
    }
  }
  impact(b,nx,ny,depth,elasticity,pin=null,surface=0){
    b.x+=nx*(depth+.002);
    b.y+=ny*(depth+.002);
    const normal=b.vx*nx+b.vy*ny;
    if(normal>=0)return;
    const speed=-normal;
    const bounce=speed<27?0:Math.min(.93,elasticity*this.bounce);
    const tangent=b.vy*nx-b.vx*ny;
    let limit=.18*speed;
    // Over sustained low-speed contact, blend from sliding to rolling.
    // A solid sphere uses 2/7 of downhill gravity for rotation. Limit
    // friction to a fraction of slip so it cannot reverse a slow roll.
    if(speed<27&&surface===0){
      const along=Math.abs(nx)*this.gravity*GRAVITY*STEP;
      const rolling=Math.min(limit,(2/7)*along+.008*speed);
      limit-=(limit-rolling)*clamp((b.contact||0)/8,0,1);
      b.supported=true;
    }
    const friction=clamp((tangent-surface)*.105,-limit,limit);
    b.vx+=(1+bounce)*speed*nx+friction*ny;
    b.vy+=(1+bounce)*speed*ny-friction*nx;
    b.spin=b.spin*.78+tangent*.022;
    if(speed>44){
      this.contacts++;
      if(this.event&&this.time-b.lastHit>.022){
        b.lastHit=this.time;
        this.emit('hit',{x:b.x-nx*BALL,y:b.y-ny*BALL,speed,pin});
      }
    }
  }
  circle(b,x,y,r,e,pin=null,surface=0){
    let dx=b.x-x;
    const dy=b.y-y,R=BALL+r;
    // A mathematically exact dead centre on a round nail has no downhill
    // side. Use a subpixel contact offset only at rest, never while sliding.
    if(dx===0&&pin!==null&&b.vx===0&&dy<0&&b.contact>=3){
      dx=((pin+b.born)&1) ? .0001 : -.0001;
    }
    const d2=dx*dx+dy*dy;
    if(d2>=R*R)return false;
    const d=Math.sqrt(d2)||.0001;
    this.impact(b,dx/d,dy/d,R-d,e,pin,surface);
    return true;
  }
  segment(b,x1,y1,x2,y2,r,e){
    const gap=r+BALL;
    if (b.x+gap<Math.min(x1,x2)||b.x-gap>Math.max(x1,x2)||b.y+gap<Math.min(y1,y2)||b.y-gap>Math.max(y1,y2))return;
    const dx=x2-x1,dy=y2-y1;
    const t=clamp(((b.x-x1)*dx+(b.y-y1)*dy)/(dx*dx+dy*dy),0,1);
    this.circle(b,x1+t*dx,y1+t*dy,r,e);
  }
  interact(b){
    const board=this.board;
    const ux=b.x-C, uy=b.y-C, lim=FIELD-BALL;
    if(uy>323 && Math.abs(ux)<34 && b.vy>0){
      b.dead=true;this.missed++;
      this.emit('drain',{x:b.x,y:b.y});return;
    }
    if(ux*ux+uy*uy>lim*lim){
      const d=Math.sqrt(ux*ux+uy*uy);
      this.impact(b,-ux/d,-uy/d,d-lim,.41);
    }
    for(const p of board.pockets){
      const dx=b.x-p.x,dy=b.y-p.y,half=p.w*.5;
      if(Math.abs(dx)>half+91||dy>46||dy< -48)continue;
      const shut=p.type==='wing'&&this.feature<=0;
      if(!shut && Math.abs(dx)<half-1 && dy>=0 && dy<16 && b.vy>=0){
        b.dead=true;this.catch(p);return;
      }
      if(shut){
        // The wings can snap shut between two arrivals in a single tick.
        // Lift any ball caught below the closing cap onto its upper face.
        // Otherwise the closed V can trap the second ball indefinitely.
        if(Math.abs(dx)<half&&dy>=-12&&dy<12){
          const cap=-11+11*Math.abs(dx)/(half+5);
          if(dy>=cap-1){b.y=p.y+cap-1.1;b.vy=Math.min(0,b.vy)}
        }
        this.segment(b,p.x-half-5,p.y,p.x,p.y-11,4,.49);
        this.segment(b,p.x,p.y-11,p.x+half+5,p.y,4,.49);
      }
      for(let side=-1;side<=1;side+=2){
        const x=p.x+side*(half+4);
        this.segment(b,x,p.y-2,x,p.y+17,3.4,.44);
        const value=this.wings[p.id];
        if(value>.005){
          const end=armEnd(p,ease(value),side);
          this.segment(b,x,p.y-1,end[0],end[1],3.6,.30);
        }
      }
      this.segment(b,p.x-half-4,p.y+18,p.x+half+4,p.y+18,4,.44);
    }
    const pins=board.grid[Math.floor(b.y/cell)*stride+Math.floor(b.x/cell)];
    for(const pin of pins)this.circle(b,pin.x,pin.y,pin.r,.57,pin.id);
    if(this.index===2)this.circle(b,C,410,142,.46,null,this.spin?40:12);
    for (const s of board.rails)this.segment(b,s.x1,s.y1,s.x2,s.y2,s.r,s.kind==='screen'?.34:.38);
    for(let i=0;i<board.wheels.length;i++){
      const w=board.wheels[i],spin=this.wind[i];
      if(Math.abs(b.x-w.x)>w.r+BALL+1||Math.abs(b.y-w.y)>w.r+BALL+1)continue;
      const vx=b.vx,vy=b.vy;
      if(this.circle(b,w.x,w.y,w.r,.69,null,spin.omega*w.r)){
        const v=((b.x-w.x)*vy-(b.y-w.y)*vx)/(w.r+BALL);
        spin.omega=clamp(.55*spin.omega+v*.041,-25,25);
        this.emit('wheel',{x:w.x,y:w.y,i});
      }
    }
  }
  roll(b){
    b.age+=STEP;
    if(this.trails&&this.tick%3===0){
      b.trail.push([b.x,b.y]);if(b.trail.length>62)b.trail.shift();
    }
    if(b.track){
      const t=Math.min(1,b.age/b.duration);
      const a=FLIGHT+(EXIT-FLIGHT)*(1.46*t-.46*t*t);
      const r=RAIL-30*ease(clamp((t-.79)/.21,0,1));
      b.x=C+Math.cos(a)*r;
      b.y=C+Math.sin(a)*r;
      b.phase+=.44;
      if(t>=1){
        b.track=0;
        const inward=107+b.drift;
        b.vx=-Math.sin(EXIT)*b.release-Math.cos(EXIT)*inward;
        b.vy=Math.cos(EXIT)*b.release-Math.sin(EXIT)*inward;
        b.spin=27;
      }
      return;
    }
    b.vy+=GRAVITY*STEP*this.gravity;
    const factor=Math.min(.99978,speedLimit/Math.sqrt(b.vx*b.vx+b.vy*b.vy));
    b.vy*=factor;b.vx*=factor;
    b.x+=b.vx*STEP;b.y+=b.vy*STEP;b.phase+=b.spin*STEP;b.spin*=.995;
    b.supported=false;
    this.interact(b);
    if(b.dead)return;
    b.contact=b.supported?Math.min(8,(b.contact||0)+1):0;
    if(b.age>MAX_BALL_TIME||!Number.isFinite(b.x+b.y)){
      b.dead=true;this.recovered++;this.missed++;
      this.emit('recover',{x:b.x,y:b.y});
    }
  }
  collide(a,b){
    const dx=b.x-a.x,dy=b.y-a.y,dd=dx*dx+dy*dy;
    if(dd>=4*BALL*BALL||dd<.00001)return;
    const d=Math.sqrt(dd), nx=dx/d,ny=dy/d,dr=BALL-d*.5;
    a.x-=dr*nx;a.y-=dr*ny;b.x+=dr*nx;b.y+=dr*ny;
    const v=(a.vx-b.vx)*nx+(a.vy-b.vy)*ny;
    if(v>0){
      const j=v*.862;
      a.vx-=j*nx;a.vy-=j*ny;b.vx+=j*nx;b.vy+=j*ny;
      if(v>80)this.emit('hit',{x:a.x+BALL*nx,y:a.y+BALL*ny,speed:v,pin:null});
    }
  }
  step(holdSpins=false,pauseRush=holdSpins){
    this.spinHeld=holdSpins;
    this.tick++;
    this.advanceBonus(pauseRush);
    for(const spin of this.wind){spin.angle+=spin.omega*STEP;spin.omega*=.982}
    let live=0;
    for(let i=0;i<this.balls.length;i++){
      const b=this.balls[i];
      this.roll(b);
      if(b.dead)continue;
      if(!b.track){
        for(let j=0;j<live;j++){
          const a=this.balls[j];
          if(!a.track)this.collide(a,b);
        }
      }
      this.balls[live++]=b;
    }
    this.balls.length=live;
    this.spinHeld=false;
  }
  // A snapshot is a list of gameplay fields, never code, callbacks or geometry.
  save(){
    const copy={};
    for(const k of Object.keys(this)){
      if(['board','event','trails','gravity','bounce','spinHeld'].includes(k))continue;
      copy[k]=k==='balls'?this.balls.map(b=>({...b,trail:[]})):this[k];
    }
    return structuredClone(copy);
  }
  restore(save){
    if(!save || save.index!==this.index||!Number.isSafeInteger(save.tick)||save.tick<0
       ||!Number.isInteger(save.queue)||save.queue<0||save.queue>SPIN_CAPACITY
       ||!Array.isArray(save.balls)||save.balls.length>48)throw new Error('Invalid save');
    const fields=this.save();
    for(const k of Object.keys(fields)){
      const value=save[k],original=fields[k];
      if(typeof original==='number'&&!Number.isFinite(value))throw new Error('Bad field '+k);
      if(Array.isArray(original)&&(!Array.isArray(value)||(k!=='balls'&&original.length!==value.length)))throw new Error('Bad counter '+k);
      if(k==='spin' && value!==null && (!Number.isFinite(value?.duration)||!Number.isFinite(value.elapsed)))throw new Error('Bad spin');
      if(k==='spin'&&value!==null&&this.index===2&&(!Number.isInteger(value.slot)||wheelValues[value.slot]===undefined))throw new Error('Bad wheel slot');
      this[k]=structuredClone(value);
    }
    if(this.index===0&&this.spin){
      const s=this.spin;
      if(!Array.isArray(s.symbols)||s.symbols.length!==3||s.symbols.some(d=>!Number.isInteger(d)||d<0||d>9)||
         !Number.isInteger(s.locks)||s.locks<0||s.locks>3)throw new Error('Bad Dragon spin');
      // In-flight saves from 1.4 may still carry the former 77-ball prize.
      s.prize=dragonPrize(s.symbols);
      if(s.locks<3)s.duration=dragonDuration(s.symbols);
    }
    for(const b of this.balls){
      if(!Number.isFinite(b.x+b.y+b.vx+b.vy+b.age)||!Array.isArray(b.trail))throw new Error('Bad ball');
    }
    return this;
  }
}

