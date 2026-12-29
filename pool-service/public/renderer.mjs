import {MACHINES,TAU,BALL,FIELD,C,roundPos,clamp} from './machines.mjs';
import {glow,star,sphere,disk,ring,rect,windmill,type,line,path,lin,brassBand,gold,font,ui,metal,brass} from './finish.mjs';
import {setupBackdrop,glass,drawPocket} from './cabinet.mjs';
import {regularTracking} from './reels.mjs';
import {brakeRail} from './chance-lights.mjs';
import {displays} from './displays.mjs';
import {armEnd} from './sim.mjs';

export async function loadArt(){
  const items=MACHINES.map(m=>m.id).concat(['banners','ryu','parlor']);
  const images={};
  await Promise.all(items.map(async k=>{
    const im=new Image();im.src='art/'+k+'.webp';images[k]=im;await im.decode();
  }));
  return images;
}
export function transformFor(g,b,side){
  const [x,y,r]=b.m.art;
  const k=side/1254*r/400;
  g.setTransform(k,0,0,k,x*side/1254-k*500,y*side/1254-k*500);
}
function collisionView(g,s){
  const b=s.board;g.save();g.lineWidth=2;
  g.fillStyle='#0004';disk(g,500,500,FIELD,'#030b22a5');
  ring(g,500,500,FIELD,2,'#28e7fe');
  for(const p of b.pegs){
    disk(g,p.x,p.y,p.r,'#ffd959','#081749',1);
    ring(g,p.x,p.y,p.r+BALL,.8,'#8ed2ff91');
  }
  for(const w of b.wheels)ring(g,w.x,w.y,w.r,2,'#fb70ff');
  g.lineCap='round';
  for(const r of b.rails)line(g,r.x1,r.y1,r.x2,r.y2,r.r*2,'#32e4ffad');
  if(s.index===2)ring(g,500,410,b.obstacle.r,2,'#29dfff');
  for(const p of b.pockets){
    const w=p.w;
    rect(g,p.x-w/2,p.y,w,16,1,p.type==='wing'&&!s.isOpen(p)?'#ff495a88':'#25ff9488','#fff',1);
    type(g,String(s.catches[p.id]),p.x,p.y+23,19,'#caffd0',800,font,'center','#152838',3);
    for(const side of [-1,1]){
      const x=p.x+(w*.5+4)*side;
      line(g,x,p.y-2,x,p.y+17,6,'#89faff');
      if(s.wings[p.id]>0){
        let k=s.wings[p.id];k=k*k*(3-2*k);
        line(g,x,p.y-1,...armEnd(p,k,side),5,'#abf7ff');
      }
    }
    line(g,p.x-w/2-4,p.y+18,p.x+w/2+4,p.y+18,7,'#89faff');
  }
  for(const a of s.balls){
    ring(g,a.x,a.y,BALL,2,'#fff5a1');
    if(!a.track)line(g,a.x,a.y,a.x+a.vx*.06,a.y+a.vy*.06,1.55,'#adff58');
  }
  g.restore();
}

export class Renderer{
  constructor(container,art){
    this.box=container;
    this.canvases=Array.from(container.querySelectorAll('canvas'));
    this.art=art;this.size=0;this.board=null;this.fx=[];this.particles=[];
    this.quality=1;this.quiet=false;this.showCollision=false;
    this.t=0; this.lastSize=0;
    this.potUntil=0;
    this.hotPins=new Map();
    this.previous=new WeakMap();
    this.sprites=new Map();
  }
  prepare(board){
    this.fx.length=0;this.particles.length=0;this.hotPins.clear();this.potUntil=0;
    this.board=board;
    this.size=0;
    this.resize();
  }
  resize(){
    if(!this.board)return;
    const b=this.board;
    const side=this.box.clientWidth;
    const next=Math.round(clamp(side*Math.max(1.5,window.devicePixelRatio)*this.quality,960,2160)/8)*8;
    if(this.size===next)return;
    this.size=next;
    this.canvases.forEach(el=>{el.width=next;el.height=next});
    const [base,dynamic,top]=this.canvases;
    const g=base.getContext('2d',{alpha:false});
    const image=this.art[b.m.id];
    g.imageSmoothingQuality='high';g.drawImage(image,0,0,next,next);
    transformFor(g,b,next);
    setupBackdrop(g,b,this.art);
    const glassSurface=top.getContext('2d');
    glassSurface.setTransform(next/1254,0,0,next/1254,0,0);glassSurface.imageSmoothingQuality='high';
    glass(glassSurface,b,image,next);
    this.context=dynamic.getContext('2d');
  }
  coordinates(e){
    const rect=this.box.getBoundingClientRect(),[x,y,r]=this.board.m.art;
    return [(1254*(e.clientX-rect.left)/rect.width-x)*400/r+500,(1254*(e.clientY-rect.top)/rect.height-y)*400/r+500];
  }
  jackpot(ex){
    if(this.quiet)return;
    const colors=ex?['#f4c6ff','#d087ff','#fff3cc','#ffa9e0']:['#ffc343','#fff7d7','#ff7644','#ffeb91'];
    this.potColor=colors[1];this.potUntil=this.t+2.95;
    // Paired fountains leave most of the visible ball stream unobstructed.
    for(const side of [-1,1]){
      for(let j=0;j<88;j++){
        const speed=475+Math.random()*285;
        this.particles.push({x:500+side*251,y:672,
          vx:-side*(60+Math.random()*285),vy:-speed,
          size:1.8+Math.random()*6.4,start:this.t+j*.013,life:1.25+Math.random()*.96,
          color:colors[j%4]});
      }
    }
  }
  event(k,data){
    if(k==='hit'&&data.pin!==null){
      this.hotPins.set(data.pin,this.t);
    }else if(k==='payout'){
      const {value,x,y,big,tag}=data;
      // The wheel and Dragon display already show these amounts.
      // A second floating number would drift across the same digits.
      if(tag!=='Wheel'&&tag!=='Pair'&&tag!=='Dragon rush'){
        // More than one ball can cross the open gate on the same frame.
        // Give each recent START catch its own readable label.
        const dx=tag==='Start'||tag==='Full reserve'
          ?[0,-48,48,-96,96].find(d=>!this.fx.some(f=>f.x===x+d&&f.y===y&&this.t-f.start<1.1))
          :0;
        this.fx.push({start:this.t,value,x:x+(dx??0),y,big,tag});
      }
      if(!this.quiet){
        const count=big?86:10;
        for(let i=0;i<count;i++){
          const a=Math.random()*TAU,speed=(big?432:136)*(.35+Math.random());
          this.particles.push({x,y,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed-(big?130:40),
            size:1+Math.random()*(big?5:3),start:this.t,life:(big?1.38:.62)*(.58+Math.random()*.8),
            color:['#fffac9','#ffd135',this.board.m.bright,'#fff2c7'][i%4]});
        }
      }
    }
    if(this.fx.length>18)this.fx.shift();
    if(this.particles.length>256)this.particles.splice(0,64);
  }
  balls(g,s){
    for(const b of s.balls){
      if(b.trail.length>1&&s.trails){
        g.save();g.lineCap='round';g.lineJoin='round';
        path(g,b.trail,null,'#022e4766',5);path(g,b.trail,null,'#74f9fc',1.9);
        g.restore();
      }
      const previous=this.previous.get(b);
      if(previous&&!this.quiet){
        const dist=Math.hypot(previous.x-b.x,previous.y-b.y);
        if(dist>5&&dist<75){
          g.save();g.lineCap='round';
          const a=lin(g,previous.x,previous.y,b.x,b.y,['#fff0','#fff1bf1c','#fff4da88']);
          line(g,previous.x,previous.y,b.x,b.y,BALL*1.55,a);
          g.restore();
        }
      }
      this.previous.set(b,{x:b.x,y:b.y});
      const key=s.index*10+Math.round((Math.cos(b.phase)+1)*2);
      if(!this.sprites.has(key)){
        const el=document.createElement('canvas');el.width=el.height=96;
        const ctx=el.getContext('2d');ctx.scale(3,3);sphere(ctx,16,14,BALL,b.phase,this.board.m.bright);
        this.sprites.set(key,el);
      }
      g.drawImage(this.sprites.get(key),b.x-16,b.y-14,32,32);
    }
  }
  shine(g,s){
    const m=s.board.m, t=this.t;
    if(this.quiet)return;
    for(const [i,time] of this.hotPins){
      const p=s.board.pegs[i],age=t-time;
      if(!p||age>.3){this.hotPins.delete(i);continue}
      glow(g,p.x,p.y,12,'#ffb536',.79*(1-age/.3));
      disk(g,p.x,p.y,2.6,'#fffbc2');
    }
    const brake=regularTracking(s);
    if(brake){
      g.save();g.translate(C,C);
      brakeRail(g,brake);
      g.restore();
    }
    const win=t<this.potUntil,big=win||s.time-s.lastFeature<2.4, move=t*(big?8:1.33);
    g.save();g.globalCompositeOperation='lighter';
    for(let i=0;i<73;i++){
      if(i%6===2)continue;
      const a=-1.91+i*.0577;
      if(a>1.416&&a<1.72)continue;
      const w=Math.cos(i*.5-(brake?-brake.left*.67:move*2));
      if(w<.64)continue;
      const [x,y]=roundPos(a,382);
      glow(g,x,y,big?32:19,win?this.potColor:big?'#ffd96c':m.bright,(w-.64)*1.93);
    }
    for(let j=0;j<6;j++){
      const a=TAU*(j/6)+.22;
      const pp=roundPos(a,414);
      const flick=Math.sin(t*1.6+j*3);
      if(flick>.8){
        const r=(flick-.8)*48;
        glow(g,...pp,r*2.2,m.bright,.5);
        star(g,...pp,r,'#fffbd4',.34);
      }
    }
    g.restore();
  }
  rewards(g){
    const t=this.t;
    this.particles=this.particles.filter(p=>{
      const a=t-p.start;
      if(a>p.life||this.quiet)return false;
      if(a<0)return true;
      const x=p.x+a*p.vx,y=p.y+a*p.vy+310*a*a, r=1-a/p.life;
      if((x-500)**2+(y-500)**2>375**2)return false;
      g.globalAlpha=Math.min(1,r*2);
      if(p.size>4)star(g,x,y,p.size,p.color,2*a);
      else rect(g,x,y,p.size,p.size*1.7,1,p.color);
      return true;
    });
    g.globalAlpha=1;
    this.fx=this.fx.filter(f=>{
      const age=t-f.start,life=f.big?2.18:1.17;
      if(age>life)return false;
      const y=(f.big?570:f.y)-24-(this.quiet?0:36*age);
      const x=f.big?500:f.x;
      const alpha=Math.min(1,(life-age)*3);
      g.save();g.globalAlpha=alpha;
      if(f.big){
        g.translate(x,y);const zoom=this.quiet?1:Math.min(1,.65+age*3.1);
        g.scale(zoom,zoom);
        path(g,[[-153,-23],[-132,-40],[133,-40],[154,-23],[132,-3],[154,20],[133,37],[-133,37],[-154,20],[-133,-3]],
          lin(g,0,-40,0,35,['#782000','#b0200a','#58000d','#2c0605']),lin(g,0,-40,0,40,brassBand),4);
        type(g,f.tag.toUpperCase(),0,-18,23,'#fff2b0',800);
        type(g,'+'+f.value+' BALLS',0,12,38,lin(g,0,-2,0,31,gold),800,font,'center','#491400',2.5);
      }else{
        const z=this.quiet?1:1+.15*Math.sin(Math.min(1,age*4)*Math.PI);
        type(g,'+'+f.value,x,y,31*z,'#ffec89',800,font,'center','#311008',5);
      }
      g.restore();
      return true;
    });
    g.globalAlpha=1;
  }
  draw(s,t){
    if(this.board!==s.board)this.prepare(s.board);
    this.t=t;
    const g=this.context,b=s.board;
    g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,this.size,this.size);
    transformFor(g,b,this.size);
    g.lineJoin='round';
    displays(g,s,t,this.art,this.quiet);
    b.wheels.forEach((p,i)=>windmill(g,p,b.m,i,s.wind[i].angle,b.index===3));
    for(const p of b.pockets)drawPocket(g,p,s,t,this.quiet);
    this.shine(g,s);
    this.balls(g,s);
    if(this.showCollision)collisionView(g,s);
    this.rewards(g);
  }
}

