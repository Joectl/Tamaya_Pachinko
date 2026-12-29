// All motion is a function of the presentation clock. No game randomness,
// timers or result selection in this layer. Coordinates inside the display
// use the 840 x 480 glass, the outer lights use the cabinet's steel rail.
import {TAU,MACHINES,RAIL,clamp} from './machines.mjs';
import {glow,disk,ring,line,path,lin,rect,star,font} from './finish.mjs';

const sun={ink:'#630d06',beam:'#ff5b19',rim:'#ffb321',light:'#ffe584',hot:'#fffbc8'};
const ice={ink:'#25105a',beam:'#9446ff',rim:'#ec79ff',light:'#59edff',hot:'#f2ffff'};
const sat=x=>clamp(x,0,1);
const frac=x=>x-Math.floor(x);
const noise=(i,k)=>frac(Math.sin(i*113.42+k*36.76)*4739.31);
const mod=(x,n)=>((x%n)+n)%n;
const fade=(time,span)=>time>=0?sat(1-time/span)**2:0;
const flare=(t,n)=>Math.pow(.5+.5*Math.cos(t),n);
const particles=Array.from({length:84},(_,i)=>[noise(i,1),noise(i,2),noise(i,3),noise(i,4)]);
export function lighting(i,ex,t,u,guide,quiet,age,hitAge,won,upgrade){
  const landed=age>=0;
  const cool=ex||(landed&&upgrade&&age>.29);
  const c=cool?ice:sun;
  const hit=quiet?0:fade(hitAge,i===0?.6:i===1?.39:.16);
  const impact=quiet?0:fade(age,.82);
  const energy=guide?.23:landed?(won?1:upgrade?.85:.26):.32+.58*u;
  return {i,ex,t,u,guide,quiet,age,hitAge,won:won&&landed,upgrade:upgrade&&landed,landed,cool,c,hit,impact,energy};
}

// A tapered trail following an actual circular lens. White center, colored
// penumbra and a long decay make the motion readable on a reflective frame.
function comet(g,x,y,r,a,dir,c,length,size){
  g.save();g.translate(x,y);g.lineCap='round';
  for(let j=10;j>=0;j--){
    const f=1-j/11,h=a-dir*length*j/11,tail=h-dir*length/10;
    g.globalAlpha=f*f*.55;
    ring(g,0,0,r,size*2.9,c.beam,Math.min(h,tail),Math.max(h,tail));
    g.globalAlpha=f*.95;
    ring(g,0,0,r,size*(.24+.76*f),j<3?c.hot:c.light,Math.min(h,tail),Math.max(h,tail));
  }
  const px=r*Math.cos(a),py=r*Math.sin(a);
  glow(g,px,py,size*6,c.rim,.84);star(g,px,py,size*2.5,c.hot,a);
  g.restore();
}
function bloom(g,x,y,r,t,c,turn){
  if(t<=0||t>=1.55)return;
  g.save();g.translate(x,y);g.rotate(turn);
  const u=sat(t/1.55),a=sat(1.5-1.55*u);
  const reach=r*(1-(1-u)**3.4);
  glow(g,0,0,reach*.86+5,c.beam,.68*a);
  for(let j=0;j<24;j++){
    const b=j*TAU/24,dx=Math.cos(b),dy=Math.sin(b);
    const d=reach*(j%2?.78:1),tail=d*(.33+.63*u),h=22*u*u;
    const col=j%3===0?c.hot:j%2?c.rim:c.light;
    g.globalAlpha=a*.78;
    line(g,dx*tail,dy*tail+h*.5,dx*d,dy*d+h,1.6,col);
    g.globalAlpha=a;
    disk(g,dx*d,dy*d+h,2.1,col);
    if(j%4===0)star(g,dx*d,dy*d+h,4+3*u,c.hot,b+.2);
  }
  g.restore();
}
export function railLights(g,f,board=f.i){
  const side=g.canvas.width,[cx,cy,r]=MACHINES[board].art;
  const scale=side/1254,k=scale*r/400;
  g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,side,side);
  if(f.quiet)return;
  const {cool,c,energy:e,t,won,upgrade,age,impact,hit}=f;
  g.save();g.setTransform(k,0,0,k,cx*scale,cy*scale);
  const afterglow=fade(t,.82)+impact+hit*.52;
  const phase=(cool?-1:1)*(t*(cool?1.38:1.02)+(f.u**2)*2.15);
  if(f.brake)brakeRail(g,f.brake,c);
  // The acrylic covers line up with the lamps in cabinet.mjs. The feeder
  // channel, drain and screws are left clear.
  g.globalCompositeOperation='lighter';
  ring(g,0,0,RAIL,22,c.beam+'30',-2.135,1.41);
  ring(g,0,0,RAIL,22,c.beam+'30',1.735,2.25);
  for(let j=-4;j<73;j++){
    const a=-1.91+j*.0577;
    if(j%6===2||a>1.416&&a<1.72)continue;
    const x=Math.cos(a)*RAIL,y=Math.sin(a)*RAIL;
    const light=flare((a-phase)*4,3);
    const strength=sat(.12+.66*light+.26*e+.4*afterglow);
    g.globalAlpha=strength;
    g.save();g.translate(x,y);g.rotate(a);
    rect(g,-8.3,-9,16.6,18,2,j%3?c.rim:c.light);
    if(light>.22||afterglow>.6){
      glow(g,0,0,28+18*strength,j%3?c.beam:c.light,.85);
      rect(g,-2.2,-7,4.4,14,1.5,c.hot);
    }
    g.restore();
  }
  g.globalAlpha=1;
  // Twin runners ride the brass outer lip. A reflected sweep travels
  // farther out in the sculpted surround on each contact.
  for(let j=0;j<2;j++){
    const a=phase+j*Math.PI;
    comet(g,0,0,399,a,cool?-1:1,c,.79+e*.53,3+e*1.4);
    const b=1.65-a;
    glow(g,434*Math.cos(b),434*Math.sin(b),82,c.beam,.33+afterglow*.28);
    if(cool)comet(g,0,0,410,b,1,c,.56,2.1);
  }
  if(impact>0){
    g.globalAlpha=impact;
    ring(g,0,0,401+age*135,3,c.light);
    ring(g,0,0,404+age*90,10,c.rim+'64');
  }
  g.globalAlpha=1;
  // Fireworks are exclusive to actual upgrades and jackpot receipts.
  if(won||upgrade)for(let j=0;j<(won?8:2);j++){
    const b=(.125+.25*(j%4))*TAU+.08*Math.sin(j*2);
    bloom(g,446*Math.cos(b),446*Math.sin(b),won?90:74,age-.24*j,c,.08*j);
  }
  g.restore();
}

// Engraved gold fan ribs open from below the stage. The two banks trace
// the outline of a traditional folding fan and the sparks drift upwards.
function fan(g,x,y,angle,side,size,c,open){
  g.save();g.translate(x,y);g.scale(side,1);g.rotate(angle);
  const start=-Math.PI*.5-open*.5;
  for(let i=0;i<16;i++){
    const a=start+open*i/16,b=a+open/16;
    const point=(a,r)=>[Math.cos(a)*size*r,Math.sin(a)*size*r];
    path(g,[point(a,.18),point(a,1),point(b,1),point(b,.18)],i%2?c.rim+'36':c.beam+'45');
    line(g,...point(a,.03),...point(a,1),1.3,c.light+'89');
    if(i%2===0)disk(g,...point(a,.85),2.4,c.hot+'9e');
  }
  for(const r of [.56,.63,.92,.97,1])ring(g,0,0,size*r,r===1?3:1.2,c.light+'bd',start,start+open);
  disk(g,0,0,7,c.light,c.beam,2);
  g.restore();
}
function festival(g,f){
  const {t,energy:e,c}=f;
  g.save();g.translate(420,275);
  const spread=sat(t*1.7);
  g.rotate(.09*t);
  for(let j=0;j<32;j++){
    const a=j*TAU/32,r=486,theta=.035+.03*flare(j+1.6*t,2);
    g.beginPath();g.moveTo(0,0);g.arc(0,0,r,a,a+theta);g.closePath();
    g.fillStyle=j%2?'#ff810526':'#ffcd4d22';g.fill();
  }
  g.restore();
  for(const d of [-1,1]){
    fan(g,420+311*d,335,-.22+.08*Math.sin(t*1.32),d,143+10*e,c,(1.85+.18*e)*(.49+.51*spread));
    glow(g,420+328*d,306,173,c.beam,.64+e*.25);
  }
  for(let j=0;j<50;j++){
    const [h,q,b,s]=particles[j],z=frac(q+t*(.105+.14*b));
    const x=40+764*h+13*Math.sin(z*7+q),y=454-430*z;
    const w=2.1+3.5*b;
    g.globalAlpha=.8*Math.sin(Math.PI*z);
    g.save();g.translate(x,y);g.rotate(q*TAU+t*(1.4+s));g.scale(.32+.68*Math.abs(Math.cos(4*t+j)),1);
    rect(g,-w*.5,-w,w,1.95*w,.6,j%3?c.light:c.hot);
    g.restore();
    if(j%5===0)star(g,x,y,w*1.7,c.hot,t*.4);
  }
  g.globalAlpha=1;
}

// A blue/violet aurora, orbiting tracks and rotating crystal facets.
// Filaments are continuous sine displacements, never frame-random flashes.
function aurora(g,f){
  const {c,t,hit,energy:e}=f;
  for(const d of [-1,1]){
    g.save();g.translate(420,240);g.scale(d,1);
    glow(g,302,4,236,c.beam,.8);
    for(let j=0;j<4;j++){
      const k=t*(1.45+j*.2)+j*1.2;
      g.beginPath();g.moveTo(80,400);
      g.bezierCurveTo(450,-25+80*Math.sin(k),210,50+128*Math.cos(k),395,-246);
      g.strokeStyle=[c.light+'55',c.rim+'3f',c.beam+'60',c.light+'31'][j];g.lineWidth=[3,22,8,11][j];g.stroke();
    }
    g.restore();
  }
  for(let j=0;j<2;j++){
    g.save();g.translate(420,246);g.rotate((j?1:-1)*(.14+.07*Math.sin(t)));g.scale(1,.51);
    const r=320+49*j;
    ring(g,0,0,r,1.9,c.light+'85');
    comet(g,0,0,r,t*(j?1.19:-1.56)+2*j,j?1:-1,c,1.48,4.4);
    g.restore();
  }
  for(let j=0;j<74;j++){
    const [a,b,v,k]=particles[j],q=frac(b+t*(.12+.16*k));
    const x=420+Math.cos(a*TAU)*(90+q*393),y=239+Math.sin(a*TAU)*(50+q*212);
    const w=(1.5+4*v)*(.6+q);
    g.globalAlpha=Math.sin(Math.PI*q)*(.75+.25*flare(j+2*t,1));
    if(j%3===0){
      g.save();g.translate(x,y);g.rotate(t*.7+a*TAU);
      path(g,[[-w,0],[0,-w*2],[w,0],[0,w*2]],c.light+'9b',c.hot,.9);
      path(g,[[0,-w*2],[w,0],[0,w*2]],c.rim);g.restore();
    }else if(j%3===1)star(g,x,y,w*1.75,c.hot,a+.36*t);
    else disk(g,x,y,w*.42,c.light);
  }
  g.globalAlpha=1;
  for(const d of [-1,1]){
    g.save();g.translate(420,240);g.scale(d,1);
    const pts=[];
    for(let l=0;l<21;l++)pts.push([323+35*Math.sin(l*.24+t*1.55)+13*Math.sin(l*15.05+t*6)+10*Math.cos(7*l+t*4),l*15-145]);
    g.globalAlpha=.25+e*.4+.3*hit;
    path(g,pts,null,c.beam+'81',11);path(g,pts,null,c.light,2.2);
    g.restore();
  }
}
export function backdrop(g,f){
  if(f.quiet)return;
  const {t,c,cool,hit,impact,energy:e}=f;
  g.save();g.globalCompositeOperation='lighter';
  glow(g,420,240,407,c.beam,.26+.18*e+.27*hit);
  if(f.upgrade&&f.age<.9){
    // The new color pours outward from the settled mechanism, with the
    // digits and printed award staying above both layers of the transition.
    festival(g,{...f,c:sun});
    const u=sat((f.age-.10)/.8),r=492*u*u*(3-2*u);
    g.save();g.beginPath();g.arc(420,239,r,0,TAU);g.clip();
    g.globalCompositeOperation='source-over';
    g.fillStyle='#290744b9';g.fillRect(20,15,800,440);
    g.globalCompositeOperation='lighter';
    aurora(g,{...f,c:ice});
    g.restore();
    if(r>10){
      ring(g,420,239,r,22,ice.beam+'5e');
      ring(g,420,239,r,4,ice.light);
      ring(g,420,239,r+5,1.6,ice.hot);
    }
  }else if(cool)aurora(g,f);else festival(g,f);
  if(f.won||f.upgrade){
    for(let j=0;j<6;j++)bloom(g,j%2?724:116,190+68*Math.cos(j*2),97,f.age-j*.31,c,j*.1);
  }
  if(impact||t<.8){
    const tail=impact||fade(t,.8);
    g.globalAlpha=.66*tail;
    ring(g,420,240,(1-tail)*460+26,8,c.light);
  }
  g.restore();
}

// A continuous run of inset lenses follows the chamfered metal housing.
const rim=[[76,19],[764,19],[820,75],[820,405],[764,461],[76,461],[20,405],[20,75]];
const lamps=[];
for(let j=0;j<8;j++){
  const [x,y]=rim[j],[a,b]=rim[(j+1)%8];
  const count=[32,4,16,4][j%4];
  for(let i=0;i<count;i++)lamps.push([x+(a-x)*i/count,y+(b-y)*i/count,Math.atan2(b-y,a-x)]);
}
export function marquee(g,f){
  const {c,t,energy:e,quiet,hit,impact,cool,u}=f;
  g.save();g.lineCap='round';
  const offset=f.brake?(cool?-1:1)*(100-f.brake.left)*2.2:(t*(cool?-19:16)+(cool?-1:1)*u*u*31);
  const n=lamps.length;
  for(let j=0;j<n;j++){
    const [x,y,a]=lamps[j];
    const q=mod(j-offset,n/4)/(n/4);
    const w=quiet?.21:sat(.07+.82*(1-q)**3+.21*e+.42*hit+.58*impact);
    const ink=j%3?c.rim:c.light;
    g.save();g.translate(x,y);g.rotate(a);
    rect(g,-7.3,-4.3,14.6,8.6,3.7,'#1c060b','#fcdca99b',1.2);
    g.globalAlpha=w;
    rect(g,-6.6,-3.6,13.2,7.2,3.2,ink);
    if(w>.46){
      glow(g,0,0,17+8*w,ink,w*.92);
      line(g,-4,-1,4,-1,2.7,c.hot);
    }
    g.restore();
  }
  g.restore();
}
export function titleWings(g,f,top,y,h){
  if(f.quiet)return;
  const {t,c,energy:e,won}=f;
  g.save();g.font='800 '+h+'px '+font;
  const half=g.measureText(top).width*.5;
  g.translate(420,y);g.globalCompositeOperation='lighter';
  const reach=351-half,v=frac(t*.64);
  if(reach>35)for(const d of [-1,1]){
    g.save();g.scale(d,1);g.translate(half+14,0);
    const w=reach-15;
    const metal=lin(g,0,0,w,0,[c.hot,c.rim,c.beam+'50']);
    path(g,[[0,0],[18,-6],[w,-1],[18,6]],metal);
    for(const k of [-1,1])path(g,[[7,9*k],[16,14*k],[w*.81,9*k]],metal);
    const x=w*v;
    glow(g,x,0,24+8*e,c.rim,Math.sin(v*Math.PI)*.94);
    star(g,x,0,Math.sin(v*Math.PI)*(won?19:12),c.hot,.08);
    g.restore();
  }
  g.restore();
}
// The cabinet lamps run down in time with the strip, then converge on the
// payline. A passing numeral only brightens its two small pointer lamps.
const flame={beam:'#ff2913',rim:'#ff8620',light:'#ffcd59',hot:'#fff8be'};
export function brakeRail(g,brake,c=flame){
  const {progress:v,left}=brake;
  g.save();g.globalCompositeOperation='lighter';
  const turn=(c===ice?-1:1)*(-left*.283),r=399;
  for(const sign of [-1,1]){
    comet(g,0,0,r,turn+(sign>0?0:Math.PI),c===ice?-1:1,c,.87+v*.75,3.9);
    // On the last half turn the two crescents close toward the right.
    const a=sign*(.06+1.04*(1-v)**1.5);
    const b=a+sign*(.22+.63*v);
    const lo=Math.min(a,b),hi=Math.max(a,b);
    ring(g,0,0,382,16,c.beam+'59',lo,hi);
    ring(g,0,0,382,4,c.light,lo,hi);
    glow(g,Math.cos(a)*382,Math.sin(a)*382,42,c.rim,.86);
    star(g,Math.cos(a)*382,Math.sin(a)*382,10+5*v,c.hot,a);
  }
  g.restore();
}

export function brakeFrame(g,x,y,w,h,brake,c=flame){
  const {progress:v,left}=brake;
  const aligned=flare(left*TAU,4),p=.5+.5*Math.cos(left*.67);
  g.save();g.translate(x,y);
  g.scale(w/176,h/182);g.lineJoin='round';
  rect(g,-89,-92,178,184,13,null,c.beam,8);
  rect(g,-89,-92,178,184,13,null,c.hot,2.2);
  for(const d of [-1,1]){
    // Paired banks of beveled bulbs form an illuminated track.
    for(let j=-5;j<=5;j++){
      const head=flare(TAU*(j/12+left*.094),3);
      const hot=.14+.7*head+.16*v;
      const px=94*d,py=j*15.5;
      rect(g,px-5,py-6.6,10,13.2,2.8,'#341316',c.rim,1.25);
      g.save();g.globalCompositeOperation='lighter';g.globalAlpha=hot;
      rect(g,px-3.5,py-5,7,10,2.3,c.light);
      if(head>.31)glow(g,px,py,17,c.rim,hot);
      g.restore();
    }
    for(const k of [-1,1]){
      const a=-(76-64*v),b=a+(8+4*p);
      line(g,d*8,k*92,d*78,k*92,7,c.beam);
      line(g,d*8,k*92,d*(8+70*v),k*92,5,c.hot);
      star(g,-d*a,k*92,6+3*aligned,c.hot,d*left*.17);
      glow(g,-d*b,k*92,21,c.rim,.73);
    }
    const tip=d*(75-5*aligned);
    glow(g,91*d,0,36+19*aligned,c.rim,.82);
    path(g,[[tip,0],[d*104,-18],[d*100,0],[d*104,18]],c.rim,'#55110e',3.7);
    path(g,[[tip,0],[d*104,-18],[d*100,0],[d*104,18]],c.hot,c.beam,1.75);
    line(g,tip,0,d*96,0,3,c.light);
  }
  g.restore();
}

export function reelLights(g,f,locks,match){
  if(f.quiet||f.guide)return;
  const {t,c,hit,impact,landed}=f;
  g.save();g.globalCompositeOperation='lighter';
  const last=locks-1;
  for(let i=0;i<locks;i++){
    const x=236+i*184;
    const power=i===last?hit:0;
    const intake=match&&i<2&&locks===2;
    g.globalAlpha=sat(.42+power*.55+(intake?.48:0)+impact);
    rect(g,x-85,156,170,176,15,null,c.rim,5);
    rect(g,x-83,158,166,172,13,null,c.hot,1.8);
    if(power>.01){
      const v=1-Math.sqrt(power),w=169*v;
      g.globalAlpha=power;
      rect(g,x-88-8*v,154-v*7,176+16*v,180+14*v,16,null,c.light,4);
      rect(g,x-81,160+w,162,13,5,c.light+'ae');
      for(const d of [-1,1]){
        glow(g,x+72*d,244,82,c.rim,.48);
        star(g,x+76*d,244-74*d,18*power,c.hot,.24+t*1.1);
      }
    }
  }
  // This accent reads the two stopped reels only. A matching pair has
  // exactly the same treatment whether the final reel will match or miss.
  if(locks===2&&match&&f.brake){
    g.save();g.globalCompositeOperation='source-over';g.globalAlpha=1;
    brakeFrame(g,604,244,176,182,f.brake,c);
    g.restore();
  }
  if(landed&&(f.won||f.upgrade))for(let j=0;j<3;j++){
    const angle=t*2+j*TAU/3;
    star(g,236+j*184+82*Math.cos(angle),244+85*Math.sin(angle),12,c.hot,t);
  }
  g.restore();
}

// Short ripples and tracked points of light on non-reel mechanisms.
export function contact(g,x,y,r,f,amount){
  if(f.quiet||amount<=0)return;
  const {c}=f;
  g.save();g.globalCompositeOperation='lighter';
  const u=1-sat(amount);
  g.globalAlpha=sat(amount);
  ring(g,x,y,r*(1+u*.48),2.8,c.light);
  ring(g,x,y,r*(.93+u*.43),1.4,c.hot);
  for(let j=0;j<6;j++){
    const a=j*TAU/6+u*.36,d=r*(1+u*.54);
    star(g,x+d*Math.cos(a),y+d*Math.sin(a),3+amount*5,c.hot,a);
  }
  g.restore();
}

