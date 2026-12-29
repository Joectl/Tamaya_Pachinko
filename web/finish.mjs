// Shared material and engraving primitives, in board coordinates.
import {TAU} from './machines.mjs';

export const brass = ['#492404','#ffdc75','#fff9c7','#a86716','#5d3008','#e7972b','#fff5a5','#af6713','#643500'];
export const steel = ['#30323e','#d2dce9','#fff','#8d91a2','#292a32','#555765','#f6fbff','#beb9b0','#3b3840'];
export const ink = ['#16191f','#545462','#22242c','#09080c','#15141e','#3b3a43','#15141d'];
export const gold = ['#fffcd3','#ffdd84','#e5921c','#ffe49b','#ad5e0d'];
export const steelBand = ['#202025','#858584','#fff','#c5cfe3','#747381','#212331','#e3e9ff','#686972','#191822'];
export const brassBand = ['#5a2604','#cc7c11','#fee5a5','#fffea8','#d18110','#7c3005','#ffdf60','#a86506','#532904'];
export const font = '"Barlow","Arial Narrow","Arial",sans-serif';
export const ui = '"DM Sans","Segoe UI",sans-serif';
export const kanji = '"Yu Gothic","MS Gothic",serif';
export function grad(v,colors){
  for(let i=0;i<colors.length;i++){
    const c=colors[i];
    if(Array.isArray(c))v.addColorStop(c[0],c[1]);
    else v.addColorStop(i/(colors.length-1),c);
  }
  return v;
}
export function lin(g,x,y,x2,y2,colors){return grad(g.createLinearGradient(x,y,x2,y2),colors)}
export function radial(g,x,y,r,colors,fx=x,fy=y){return grad(g.createRadialGradient(fx,fy,0,x,y,r),colors)}
export function metal(g,x,y,w=0,colors=steel){
  return grad(g.createConicGradient(w,x,y),[...colors,...colors,colors[0]]);
}
export function fill(g,paint,stroke,weight=1) {
  if(paint){g.fillStyle=paint;g.fill()}
  if(stroke){g.strokeStyle=stroke;g.lineWidth=weight;g.stroke()}
}
export function disk(g,x,y,r,paint,stroke=null,sw=1){
  g.beginPath();g.arc(x,y,r,0,TAU);fill(g,paint,stroke,sw);
}
export function ring(g,x,y,r,w,paint,a=0,b=TAU){
  g.beginPath();g.arc(x,y,r,a,b);g.strokeStyle=paint;g.lineWidth=w;g.stroke();
}
export function rect(g,x,y,w,h,r,paint,stroke,sw=1){
  g.beginPath();g.roundRect(x,y,w,h,r);fill(g,paint,stroke,sw);
}
export function path(g,points,paint,stroke,w=1,closed=!!paint){
  g.beginPath();g.moveTo(...points[0]);
  for(let i=1;i<points.length;i++)g.lineTo(...points[i]);
  if(closed)g.closePath();
  fill(g,paint,stroke,w);
}
export function line(g,x,y,x1,y1,w,color){
  g.beginPath();g.moveTo(x,y);g.lineTo(x1,y1);g.lineWidth=w;g.strokeStyle=color;g.stroke();
}
export function type(g,t,x,y,sz,color,weight=700,face=font,align='center',border=null,bw=1){
  g.font=weight+' '+sz+'px '+face;g.textAlign=align;g.textBaseline='middle';
  if(border){g.lineWidth=bw;g.strokeStyle=border;g.strokeText(t,x,y)}
  g.fillStyle=color;g.fillText(t,x,y);
}
export function star(g,x,y,r,c='#fff6ba',turn=0){
  g.save();g.translate(x,y);g.rotate(turn);
  path(g,[[-r,0],[-r*.12,-r*.13],[0,-r*1.25],[r*.12,-r*.13],[r,0],[r*.12,r*.13],[0,r*1.25],[-r*.12,r*.13]],c);
  g.restore();
}
export function glow(g,x,y,r,color,intensity=1){
  const a=g.globalAlpha;
  g.globalAlpha=a*intensity;
  disk(g,x,y,r,radial(g,x,y,r,[color+'ce',color+'44',color+'00']));
  g.globalAlpha=a;
}
export function bulb(g,x,y,r,shade='#ffb31f',lit=true){
  disk(g,x,y,r+1.6,'#0b0807',lin(g,x,y-r,x,y+r,brass),1.1);
  if(lit)glow(g,x,y,r*3.9,shade,.72);
  const v=lit?['#fff', '#fff8bd',shade,shade,'#60110b']:['#702518','#3a1118','#17070c'];
  disk(g,x,y,r,radial(g,x,y,r,v,x-r*.3,y-r*.36));
  disk(g,x-r*.32,y-r*.4,r*.27,'#ffffffcc');
  ring(g,x,y,r*.83,.58,'#ffffff88',.28,1.9);
}
export function screw(g,x,y,r=5){
  disk(g,x+1,y+1,r+1,'#080509c4');
  disk(g,x,y,r,metal(g,x,y,.5), '#181322',.65);
  disk(g,x,y,r*.77,lin(g,x,y-r,x+.5,y+r,['#fff','#767379','#ceced2']));
  g.save();g.translate(x,y);g.rotate(Math.sin(y+x)*3);
  line(g,-.65*r,.42,.65*r,.42,1.65,'#faf3de');
  line(g,-.65*r,0,.65*r,0,1.15,'#2e2721');
  line(g,0,-.56*r,0,.56*r,1.05,'#2a2522');
  g.restore();
}
export function offsetShadow(g,x=1,y=5,blur=5,col='#060208cb'){
  g.shadowColor=col;g.shadowBlur=blur;g.shadowOffsetX=x;g.shadowOffsetY=y;
}
export function pin(g,p){
  const {x,y,r,gold:yellow}=p;
  // A small stem, a bevelled polished head and a hard crescent of reflected glass.
  disk(g,x+1.9,y+6.5,5.8,radial(g,x+1.9,y+6.5,5.8,['#09050ade','#0b040887','#0000']));
  line(g,x,y,x+1.4,y+4.8,r*1.79,'#160a0bdd');
  line(g,x-.5,y,x+.9,y+4.5,r*1.25,lin(g,x-1.5,y,x+2.8,y,yellow?brassBand:steelBand));
  disk(g,x,y,r+.84,'#210f0c');
  disk(g,x,y,r+.37,lin(g,x,y-r,x+.9,y+r,yellow?brass:steel));
  disk(g,x,y,r*.72,radial(g,x,y,r*.74,yellow?['#fffddd','#fff295','#db8920','#7a3c12']:['#fff','#fff','#c1cedb','#5f6476','#34323d'],x-.98,y-1.35));
  disk(g,x-1.14,y-1.64,.96,'#ffffff');
  ring(g,x,y,r*.83,.7,yellow?'#ffe989':'#e9eeff',.38,1.96);
}
export function sphere(g,x,y,r,t=0,shade='#ff5d28'){
  g.save();g.translate(x,y);g.scale(r/10,r/10);
  const v=Math.cos(t)*.58;
  disk(g,2.1,4.9,13.1,radial(g,2.1,4.9,13.1,['#010108ee','#060511a8','#0000']));
  disk(g,0,0,10.2,'#160e11','#ffe7be',.43);
  disk(g,0,0,9.94,radial(g,0,0,9.94,[[0,'#ffffff'],[.32,'#e5eefd'],[.62,'#7f8291'],[.83,'#151824'],[.94,'#808495'],[1,'#e7edff']],-3.1,-4.1));
  g.beginPath();g.arc(0,0,9.92,0,TAU);g.clip();
  g.beginPath();g.moveTo(-10,1);g.bezierCurveTo(-5,-3+v,4,2+v,10,-1);g.lineTo(10,10);g.lineTo(-10,10);g.closePath();
  g.fillStyle=lin(g,0,-1,0,11,[[0,'#555968'],[.22,'#111424'],[.34,'#292434'],[.7,'#d1deed'],[.9,'#fefff8'],[1,'#464858']]);g.fill();
  ring(g,0,0,8.6,1.18,shade,1.9,3.44);
  ring(g,0,0,9,1.50,'#ffe8b5',-.18,.98);
  ring(g,0,0,8.9,.82,'#eafcff',3.72,5.05);
  ring(g,0,0,6.8,.95,'#ffffff',.86,1.77);
  path(g,[[-7,-4],[-4.5,-7.1],[1,-7.5],[1.5,-4.25],[-4.1,-2.2]],'#fff');
  rect(g,3.8,-6,1.67,3.6,.65,'#fffcfd');
  disk(g,-4.2,-4.8,1.5,'#fff');
  g.restore();
}
export function guard(g,s,shade){
  if(s.kind==='screen')return;
  const {x1,y1,x2,y2,r}=s;
  g.save();g.translate(x1,y1);g.rotate(Math.atan2(y2-y1,x2-x1));
  const w=Math.hypot(x2-x1,y2-y1),stop=s.kind==='stop';
  g.lineJoin='round';g.lineCap='round';
  line(g,1,5,w+1,5,2*r+5,'#0007');
  line(g,0,0,w,0,2*r+3,'#160e10');
  line(g,0,0,w,0,2*r+1.4,lin(g,0,-r,0,r,stop?brassBand:steelBand));
  line(g,0,.3,w,.3,r*.75,stop?'#35252c':shade);
  if(stop){
    for(let i=7;i<w-6;i+=5.4)line(g,i,-4,i+2,4,1.8,'#15121a');
  }else{
    line(g,4,-r*.47,w-5,-r*.47,.9,'#ffffd1');
    for(let i=8;i<w-5;i+=8)disk(g,i,-.5,.85,'#fffccd');
  }
  screw(g,0,0,r+.5);screw(g,w,0,r+.5);g.restore();
}
export function windmill(g,w,m,i,angle,vintage=false){
  const {x,y,r}=w;
  g.save();g.translate(x,y);
  disk(g,1,4,r+5,'#08050b9e');
  disk(g,0,0,r+1.5,metal(g,0,0,.9,vintage?brass:steel),'#351116',1);
  disk(g,0,0,r-1.2,m.dark);
  g.rotate(angle);
  const n=vintage?8:6;
  for(let j=0;j<n;j++){
    const c=j%2===0?m.bright:vintage?'#e53123':'#ffac23';
    g.rotate(TAU/n);
    g.beginPath();g.moveTo(0,1);
    g.quadraticCurveTo(2,-r*.5,r*.05,-r*.95);
    g.quadraticCurveTo(r*.52,-r*.92,r*.685,-r*.53);
    g.quadraticCurveTo(r*.32,-r*.13,1,1);g.closePath();
    fill(g,lin(g,0,-r,r*.5,-r*.2,['#fffcdd',c,c,m.dark]),'#ffefb8',.8);
    line(g,r*.16,-r*.77,r*.36,-r*.49,1.2,'#fff9cf');
  }
  disk(g,0,0,r*.44,metal(g,0,0,.3,brass),'#33140b',1.2);
  bulb(g,0,0,r*.23,i%2?'#ffd64f':m.bright,true);
  g.restore();
}
export function containArt(g,img,left,top,width,height,scale=1,point=.5,row=null){
  const sw=img.naturalWidth||img.width, sh=img.naturalHeight||img.height;
  const fh=(row===null?sh:sh/4)-2, fy=row===null?1:sh*row/4+1;
  const ratio=Math.max(width/sw,height/fh)*scale;
  const w=width/ratio,h=height/ratio;
  const offset=Math.max(0,Math.min(sw-w,sw*point-w*.5));
  g.drawImage(img,offset,fy+(fh-h)*.5,w,h,left,top,width,height);
}

