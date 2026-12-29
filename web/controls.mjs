import {TAU,clamp} from './machines.mjs';
import {disk,radial,lin,metal,ring,line,brass,steel,ink,path,glow,sphere} from './finish.mjs';
const first=TAU*.372, span=TAU*.756, n=45;
function point(a,r){return [Math.cos(a)*r,Math.sin(a)*r]}
const dialMetal=['#180e0b','#6e6157','#e6d7b9','#ffffdf','#867669','#2c2019','#291e19','#b8a273','#f3e3c4','#756552','#251e1c','#a1835a'];
function plate(g){
  const edge=metal(g,0,0,1.69,dialMetal);
  disk(g,0,2,141,'#090808d1',edge,2.1);
  disk(g,0,0,137,metal(g,0,0,.24,ink),'#130e10',2);
  disk(g,0,0,133,radial(g,0,0,133,['#2e282a','#100f13','#19171d']));
  ring(g,0,0,136,1.3,'#080609');
  // Etched minor graduation marks, a stepped brass bezel and knurled steel.
  for(let i=0;i<=n*2;i++){
    const a=first+span*i/(n*2);
    line(g,...point(a,147),...point(a,i%10===0?157:151),i%10===0?2.5:1.3,i%10===0?'#d2ba8c':'#9e8c778e');
  }
  ring(g,0,0,107,2,'#5e503f');
  disk(g,0,1,105,'#040305');
  disk(g,0,0,102,metal(g,0,0,2.4,steel),'#0c0a09',2);
  for(let j=0;j<147;j++){
    const a=TAU*j/147;
    line(g,...point(a,93.5),...point(a+.005,101),2.15,'#040309bb');
    line(g,...point(a+.018,93.5),...point(a+.023,100),1.1,'#ffffff7e');
  }
  disk(g,0,0,94,metal(g,0,0,1.35,dialMetal),'#121011',1);
  disk(g,0,0,88.4,metal(g,0,0,1.68,['#171619','#36353c','#17181c','#272932','#141419','#24232a']),'#101014',1.4);
  for(let j=0;j<32;j++){
    ring(g,0,0,56+j,.5,j%2?'#04050960':'#ffffff13');
  }
  ring(g,0,0,83.9,1.1,'#fff6d833');
  disk(g,0,0,70,lin(g,-25,-65,25,50,['#050608','#332f34']),'#0d0c10',1.4);
  disk(g,0,0,66.8,radial(g,0,0,67,['#302f35','#1d1c22','#121117'],0,-28),'#403836',1.6);
  ring(g,0,0,85.4,1.6,'#fff5cd36',3.68,5.24);
  ring(g,0,0,131,1,'#fff4db26',first,first+span);
  const base=TAU*1.25;
  for(let j=-1;j<=1;j++){
    const a=base+j*.1;
    const [x,y]=point(a,121);
    disk(g,x,y,j===0?3:2,j===0?'#edd2a1':'#917454');
  }
}
export function dialControl(onInput){
  const canvas=document.querySelector('#dial'),el=canvas.parentNode;
  const bg=document.createElement('canvas');bg.width=bg.height=canvas.width;
  const bgctx=bg.getContext('2d');
  bgctx.translate(340,340);bgctx.scale(2,2);plate(bgctx);
  const ctx=canvas.getContext('2d');
  let value=0,drag=null;
  const draw=v=>{
    value=v;
    el.setAttribute('aria-valuenow',v);
    el.setAttribute('aria-valuetext',v+' percent');
    document.querySelector('#powerValue').textContent=v;
    const g=ctx;g.clearRect(0,0,680,680);g.drawImage(bg,0,0);g.save();
    g.translate(340,340);g.scale(2,2);
    if(v>0){
      g.save();g.shadowColor='#ffbb3a';g.shadowBlur=18;
      ring(g,0,0,120,7,'#d8931a7d',first,first+span*v/100);g.restore();
    }
    for(let j=0;j<n;j++){
      const a=first+j*span/n,b=a+span/n*.73,lit=j<n*v/100;
      const shade=j>38?'#fc4a28':j>29?'#fe9727':'#ffca56';
      ring(g,0,0,120,15.5,'#070608',a,b);
      ring(g,0,0,120.5,14.4,lit?shade:'#4c4644',a,b);
      ring(g,0,0,125,3,lit?'#fff1ad':'#756561',a,b);
      ring(g,0,0,115,1.8,lit?'#fff28d6f':'#39363b',a,b);
    }
    const angle=first+span*v/100;
    g.rotate(angle);
    glow(g,104,0,19,'#ffa527',.62);
    path(g,[[101,0],[78,-9],[78,9]],'#180f0c','#050304',3);
    path(g,[[100,0],[78,-8],[78,8]],lin(g,77,0,100,0,['#f68b23','#fee39c','#ffffff']),'#de9531',1.1);
    line(g,107,-2,114,-2,3,'#fffbeb');
    g.restore();
  };
  const set=(v,large=false)=>{const n=clamp(Math.round(v),0,100); if(n!==value){draw(n);onInput(n,large)}};
  const angle=e=>{
    const r=el.getBoundingClientRect(),u=(e.clientX-r.x)/r.width-.5,v=(e.clientY-r.y)/r.height-.5;
    const norm=(Math.atan2(v,u)+Math.PI*.5+Math.PI*3)%TAU-Math.PI;
    return {f:(norm/span+.5)*100,d:Math.hypot(u,v)};
  };
  el.addEventListener('pointerdown',e=>{
    if(e.button!==0||drag)return;
    e.preventDefault();el.setPointerCapture(e.pointerId);
    const a=angle(e);drag={id:e.pointerId,mode:a.d>.248?'arc':'delta',y:e.clientY,x:e.clientX,v:value};
    if(drag.mode==='arc'&&(a.f>=-6&&a.f<=106))set(a.f);
  });
  el.addEventListener('pointermove',e=>{
    if(e.pointerId!==drag?.id)return;
    if(drag.mode==='arc'){
      const a=angle(e);
      if(a.d>.1&&Math.abs(a.f-value)<55)set(a.f);
    }else set(drag.v+100*(e.clientX-drag.x+drag.y-e.clientY)/(el.clientWidth*.84));
  });
  const release=e=>{if(e.pointerId===drag?.id)drag=null};
  el.addEventListener('lostpointercapture',release);
  el.addEventListener('pointerup',release);
  el.addEventListener('pointercancel',release);
  el.addEventListener('wheel',e=>{e.preventDefault();set(value-Math.sign(e.deltaY)*(e.shiftKey?5:2))},{passive:false});
  el.addEventListener('keydown',e=>{
    if(e.key==='Home'||e.key==='End'){e.preventDefault();set(e.key==='Home'?0:100)}
  });
  for(const [k,dir] of [['minus',-1],['plus',1]]){
    const node=document.getElementById(k);
    let timer,loop;
    const stop=()=>{clearTimeout(timer);clearInterval(loop)};
    node.addEventListener('pointerdown',e=>{
      if(e.button!==0)return;
      stop();node.setPointerCapture(e.pointerId);set(value+dir);
      timer=setTimeout(()=>{loop=setInterval(()=>set(value+dir),55)},340);
    });
    ['pointercancel','lostpointercapture','pointerup'].forEach(ev=>node.addEventListener(ev,stop));
    node.addEventListener('click',e=>{if(!e.detail)set(value+dir)});
    window.addEventListener('blur',stop);
  }
  return {draw,add:d=>set(value+d),get value(){return value}};
}
export function tray(){
  const g=document.getElementById('stack').getContext('2d');
  g.save();g.translate(5,4);g.scale(2.1,2.1);
  sphere(g,51,24,22.05,.4,'#f58251');
  sphere(g,26,53,22.9,1.8,'#de6532');
  sphere(g,70,55,23.6,1,'#d3522f');g.restore();
}

