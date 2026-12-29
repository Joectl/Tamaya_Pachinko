"""Compare a captured 1.5 Dragon slide and a fresh run of the same save on the current engine."""
from bonus_preview import video,ROOT,ART,serve,sync_playwright,browser,SHELL
import base64,json,shutil,subprocess

PLAYER="""async ({version,initial,frames,jump})=>{
  const [{Renderer,loadArt},{Simulation}]=await Promise.all([import('/renderer.mjs'),import('/sim.mjs')]);
  const el=id=>document.getElementById(id),out=el('output'),g=out.getContext('2d',{alpha:false});
  const sim=new Simulation().restore(initial),art=await loadArt(),board=el('board');
  board.hidden=false;
  const view=new Renderer(board,art);view.quality=1.5;view.quiet=true;view.prepare(sim.board);
  await Promise.all(['800 52px Barlow','700 24px Barlow','700 20px "DM Sans"','800 20px Cinzel'].map(f=>document.fonts.load(f)));
  const fresh=[];
  for(let n=0;n<frames.length;n++){
    const b=sim.balls[0];
    if(b.vx<=0||b.vy<0)throw Error('New ball changed direction');
    fresh.push([b.x,b.y,b.vx,b.vy,b.phase]);sim.step();
  }
  if(!frames[0].every((v,j)=>v===fresh[0][j])||frames[jump][2]>=0)throw Error('Bad saved trajectory');
  sim.balls=[];view.draw(sim,sim.time);
  const planes=board.querySelectorAll('canvas'),size=planes[0].width;
  const [cx,cy,r]=sim.board.m.art,z=size/1254*r/400;
  const boardX=x=>size*cx/1254+(x-500)*z,boardY=y=>size*cy/1254+(y-500)*z;
  const ink='#fff1d7',gold='#ffce80',sub='#dbbeaa',rose='#ffa98b';
  function type(t,x,y,f,col=ink,align='left'){
    g.font=f;g.fillStyle=col;g.textBaseline='middle';g.textAlign=align;g.fillText(t,x,y)
  }
  function box(x,y,w,h,a,fill,stroke=undefined){
    g.beginPath();g.roundRect(x,y,w,h,a);if(fill){g.fillStyle=fill;g.fill()}
    if(stroke){g.strokeStyle=stroke;g.lineWidth=1.6;g.stroke()}
  }
  const base=document.createElement('canvas');base.width=1280;base.height=720;
  const light=g.createRadialGradient(190,-155,20,190,-155,1050);
  light.addColorStop(0,'#622018');light.addColorStop(.55,'#210f14');light.addColorStop(1,'#100b0f');
  g.fillStyle=light;g.fillRect(0,0,1280,720);
  g.letterSpacing='3px';type('TAMAYA   /   CRIMSON DRAGON',45,40,'700 15px "DM Sans"',gold);g.letterSpacing='0px';
  type('Slow roll on the Dragon ramp',44,92,'800 53px Barlow');
  type('Same saved ball   ·   180 Hz physics',1234,91,'700 19px "DM Sans"',sub,'right');
  const bw=580,bh=298,left=497,top=260,scale=bw/160;
  const lists=[frames,fresh];
  for(const j of [0,1]){
    const px=44+612*j;
    box(px,145,bw,400,18,j?'#2d1718':'#201418',j?'#b17d52':'#754c42');
    type(j?'Smooth roll':'Previous motion',px+22,179,'800 29px Barlow',j?gold:ink);
    type(j?'1.6.0':version,px+bw-20,179,'700 20px "DM Sans"',sub,'right');
    g.save();g.beginPath();g.rect(px+1,208,bw-2,bh);g.clip();
    for(const a of planes)g.drawImage(a,boardX(left),boardY(top),160*z,bh/scale*z,px,208,bw,bh);
    g.restore();
    type('Horizontal speed',px+22,525,'700 16px "DM Sans"',sub);
  }
  base.getContext('2d').drawImage(out,0,0);
  const previous=frames[jump-1][2].toFixed(1),next=Math.abs(frames[jump][2]).toFixed(1);
  const draw=window.renderSlide=idx=>{
    // A one-frame-per-tick replay with short holds for reading the change.
    const frame=Math.max(0,idx-25),freeze=frame>=jump&&frame<jump+36;
    const t=Math.min(frames.length-1,frame<jump?frame:freeze?jump:frame-36);
    const end=t===frames.length-1;
    g.drawImage(base,0,0);
    type(freeze?'PAUSED AT REVERSAL':end?'END OF REPLAY':'1/6 SPEED',1234,40,'700 16px "DM Sans"',gold,'right');
    for(const j of [0,1]){
      const px=44+612*j,series=lists[j],color=j?gold:rose;
      const [x,y,vx,vy,phase]=series[t];
      g.save();g.beginPath();g.rect(px+1,208,bw-2,bh);g.clip();
      g.translate(px-left*scale,208-top*scale);g.scale(scale,scale);
      g.beginPath();g.lineCap='round';g.lineJoin='round';
      series.slice(0,t+1).forEach(([x,y],k)=>k?g.lineTo(x,y):g.moveTo(x,y));
      g.lineWidth=2.1;g.strokeStyle='#170b0cc4';g.stroke();
      g.lineWidth=1;g.strokeStyle=color;g.stroke();
      view.balls(g,{index:0,balls:[{x,y,phase,trail:[]}]});
      g.restore();
      const dir=Math.sign(vx),cy=208+(y-top)*scale-54,mid=px+(x-left)*scale;
      const len=Math.min(60,26+Math.abs(vx)*.25),start=mid-dir*len*.45,tip=start+dir*len;
      g.save();g.shadowBlur=6;g.shadowColor='#000';g.strokeStyle=color;g.lineCap='round';g.lineWidth=4;
      g.beginPath();g.moveTo(start,cy);g.lineTo(tip,cy);g.moveTo(tip-dir*10,cy-7);g.lineTo(tip,cy);g.lineTo(tip-dir*10,cy+7);g.stroke();g.restore();
      type(Math.abs(vx).toFixed(1)+' units/s  '+(vx>0?'right':'left'),px+bw-22,525,'700 18px "DM Sans"',color,'right');
    }
    type(t<jump?'Both balls start on the same slope.':freeze?'The earlier version reverses in a single tick.':'The updated ball continues downhill.',640,595,'800 32px Barlow',ink,'center');
    type(t<jump?'The ball is above the reels. Nothing hits it.':freeze?previous+' units/s right to '+next+' units/s left, with no collision.':'Gravity and rolling friction control its speed.',640,634,'600 19px "DM Sans"',sub,'center');
    box(46,675,1030,5,3,'#4d3130');box(46,675,Math.max(1,1030*t/(frames.length-1)),5,3,gold);
    box(46+1030*jump/(frames.length-1)-2,668,4,19,2,rose);
    type((t/180).toFixed(3)+' s',1234,677,'700 21px "DM Sans"',gold,'right');
  };
  let framesOut=[],desc,problem;
  const bytes=a=>{const data=new Uint8Array(a);let result='';for(let j=0;j<data.length;j+=16384)result+=String.fromCharCode(...data.subarray(j,j+16384));return btoa(result)};
  const enc=new VideoEncoder({output(chunk,meta){
    if(meta?.decoderConfig?.description)desc=bytes(meta.decoderConfig.description);
    const a=new Uint8Array(chunk.byteLength);chunk.copyTo(a);framesOut.push([chunk.type==='key',bytes(a)]);
  },error:e=>{problem=e.message}});
  enc.configure({codec:'avc1.42001f',width:1280,height:720,bitrate:6000000,framerate:30,latencyMode:'realtime',hardwareAcceleration:'prefer-software',avc:{format:'avc'}});
  window.encode=async ()=>{
    for(let k=0;k<255;k++){
      draw(k);
      const frame=new VideoFrame(out,{timestamp:Math.round(k*1e6/30)});
      enc.encode(frame,{keyFrame:k%60===0});frame.close();
      if(enc.encodeQueueSize>6)await enc.flush();
    }
    await enc.flush();enc.close();if(problem)throw Error(problem);
    return {framesOut,desc}
  }
}"""

def render():
    example=json.loads((ROOT/'build'/'slide-example.json').read_text('utf-8'))
    with serve() as url,sync_playwright() as pw:
        b=browser(pw)
        p=b.new_page(viewport={'width':1280,'height':720})
        p.goto(url+'sim.mjs')
        p.set_content(SHELL)
        p.evaluate(PLAYER,example)
        for frame in (103,158,222):
            p.evaluate('i=>window.renderSlide(i)',frame)
            p.locator('#output').screenshot(path=ART/('rolling-'+str(frame)+'.png'))
        packet=p.evaluate('()=>window.encode()')
        b.close()
    frames=packet['framesOut']
    assert len(frames)==255
    movie=video([base64.b64decode(d) for _,d in frames],[i+1 for i,(key,_) in enumerate(frames) if key],base64.b64decode(packet['desc']))
    target=ROOT/'build'/'Dragon-rolling.mp4'
    target.write_bytes(movie)
    ffmpeg=shutil.which('ffmpeg') or ROOT/'build'/'win32-x64'/'package'/'ffmpeg.exe'
    subprocess.run([ffmpeg,'-v','error','-xerror','-i',target,'-map','0:v:0','-f','null','-'],check=True)
    print('Rendered',len(frames),'frames. Saved ball started at',round(example['frames'][0][2],4),'units per second.')

if __name__=='__main__':render()
