// Bonus sound follows the same contact events as the lamps. It uses the
// game's steel recording and pin voices through the user's effects bus.
// A cue schedules only its short reflections, never the rest of a draw.
const clamp=x=>Math.max(-1,Math.min(1,x));
const cuts={key:[.217,.14],snap:[.932,.136],gate:[1.71,.21],coin:[2.228,.212],tray:[2.225,.77]};
// A short, damped flywheel sound. Noise excites the steel housing as the
// clutch slips. It is rendered once, then pitched for the three mechanisms.
function clutch(ctx){
  const buffer=ctx.createBuffer(1,Math.ceil(.8*ctx.sampleRate),ctx.sampleRate);
  const data=buffer.getChannelData(0);
  let seed=0x218571,low=0,mid=0,phase=0;
  for(let j=0;j<data.length;j++){
    const t=j/ctx.sampleRate,u=t/.8;
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const noise=seed/2147483648-1;
    low+=.045*(noise-low);mid+=.23*(noise-mid);
    phase+=2*Math.PI*(73+153*(1-u)**2)/ctx.sampleRate;
    const edge=Math.min(1,t/.015)*(1-u)**1.7;
    data[j]=edge*((mid-low)*(.35+.23*Math.sin(phase*1.47))+
      Math.sin(phase)*.23+Math.sin(phase*3.172)*.079+low*.41);
  }
  return buffer;
}
export class ChanceAudio{
  constructor(rig){
    this.rig=rig;this.live=new Set();this.clutch=clutch(rig.ctx);
  }
  stop(when=this.rig.ctx.currentTime){
    for(const shot of this.live){
      // Fade out a partial strike. Also silence any reflections that had
      // been scheduled just after cancel, pause, mute or a debug reset.
      const {node,gain}=shot;
      gain.gain.cancelScheduledValues(when);
      gain.gain.setTargetAtTime(0,when,.006);
      node.stop(when+.028);
    }
    this.live.clear();
  }
  trigger(event,{i,ex,number:n=0,quiet=false,pan=0,regular=false,progress=0},when=this.rig.ctx.currentTime){
    const {ctx,fx,prefs,active,tones,clips}=this.rig;
    if(!active||prefs.mute||!prefs.effects)return;
    const put=(buffer,offset,len,amp,rate,pan,delay)=>{
      if(!buffer||offset>=buffer.duration)return;
      const node=ctx.createBufferSource(),gain=ctx.createGain(),position=ctx.createStereoPanner();
      const at=when+delay,duration=Math.min(len,buffer.duration-offset)/rate;
      node.buffer=buffer;node.playbackRate.value=rate;
      position.pan.value=clamp(pan);
      gain.gain.setValueAtTime(0,at);
      gain.gain.linearRampToValueAtTime(amp,at+.0015);
      gain.gain.setValueAtTime(amp,at+duration-Math.min(.034,duration*.26));
      gain.gain.linearRampToValueAtTime(0,at+duration);
      node.connect(gain);gain.connect(position);position.connect(fx);
      const shot={node,gain};
      this.live.add(shot);
      node.onended=()=>{this.live.delete(shot);node.disconnect();gain.disconnect();position.disconnect()};
      node.start(at,offset,len);
    };
    const metal=(k,amp,rate,pan=0,dt=0)=>put(clips.steel,...cuts[k],amp,rate,pan,dt);
    const pin=(j,amp,rate,pan=0,dt=0)=>put(tones[j],0,.152,amp,rate,pan,dt);
    const sweep=(sides,amp,dt=0)=>{
      for(let j=0;j<sides;j++){
        const a=j/(sides-1);
        pin((j*5+3)%8,amp*(1-a*.64),.48+.51*a,(a*2-1)*.89,dt+a*.38);
      }
    };
    if(quiet||prefs.quiet){
      if(event==='enter'||event==='upgrade')metal('gate',.42,ex?1.28:.81);
      if(event==='win')put(clips.prize,0,3.5,.52,1,0,0);
      if(event==='pay')metal('coin',.48,1);
      return;
    }
    if(event==='enter'){
      if(ex){
        // A wide fan of bright metal reflections converges on the glass.
        metal('tray',.63,1.49,-.48);
        metal('gate',.57,1.28,.48,.065);
        sweep(11,.34);
        for(let j=0;j<4;j++)pin(7,.21-j*.04,.51,(j%2?1:-1)*.65,.31+j*.121);
      }else{
        // Two heavy latch strokes followed by a dry, low pin resonance.
        metal('gate',.91,.58,-.22);pin(0,.55,.135,-.16,.016);
        metal('snap',.72,.72,.24,.164);pin(2,.37,.223,.2,.183);
        metal('coin',.52,.79,.08,.37);
      }
    }else if(event==='draw'){
      if(i===0)metal('tray',.47,ex?1.26:.79,-.1);
      else if(i===1)pin(3,.29,ex?.79:.45,0,.34);
      else if(i===2)metal('key',.55,ex?1.42:.82,.21,.19);
      else metal('snap',.39,ex?1.47:.85,-.31,.21);
    }else if(event==='tooth'){
      // The free reel passes the detent. The gaps grow as the strip slows.
      const pan=Math.sin(n*.32)*.54;
      if(ex){
        pin(n%3===0?5:2,.075+.025*Math.cos(n*.71),.61+.22*Math.sin(n*.117),pan);
        metal('key',.31,1.32,-pan,.016);
      }else metal('key',.58+.14*Math.cos(n*.49),.91-.0045*n,pan);
    }else if(event==='pair'){
      // Open the clutch with a left-to-right mechanical sweep. No part
      // of this treatment reads the result or anticipates a win.
      const gear=regular?.93:ex?1.64:.71;
      put(this.clutch,0,.8,.66,gear,-.26,.012);
      metal('gate',.59,gear,.32,.065);
      pin(ex?6:1,.26,gear*.38,.46,.092);
      metal('snap',.38,gear*1.28,.69,.145);
      if(ex)sweep(7,.19,.051);
      else pin(0,.18,.148,-.47,.17);
    }else if(event==='brake'){
      // Detents fall farther apart and hit harder near the final stop.
      const v=progress,side=.49+.24*Math.sin(n*.52);
      const gear=regular?1.09:ex?1.68:.84;
      metal('key',.41+.19*v,gear*(1.21-.47*v),side);
      pin(ex?6:regular?2:0,.09+.16*v,gear*(.54-.23*v),side,.004);
      if(n<=4){
        metal('snap',.28+v*.16,gear*.72,.61,.026);
        pin(ex?7:3,.13,gear*.46,-.23,.071);
      }else if(ex&&n%3===0)pin(7,.13,.84,-side,.027);
    }else if(event==='latch'){
      metal('gate',.71,regular?.91:ex?1.21:.64,.43);
      pin(0,.42,ex?.284:.132,-.07,.012);
      metal('snap',.48,ex?1.61:.99,-.29,.083);
      if(ex)pin(7,.23,.8,.58,.123);
    }else if(event==='hit'){
      if(i===0){
        const side=(n-2)*.59;
        metal('snap',.88,ex?1.34:.84,side);
        pin(ex?5:0,.34,ex?.77:.23,side,.018);
        if(ex)pin(7,.2,.87,-side,.084);
      }else if(i===1){
        // Catch points use the same stereo azimuth as the visible ball.
        const side=pan;
        pin(n%4+1,.41,ex?1.05:.68,side);
        metal('key',.81,ex?1.35:.87,side);
        if(ex)pin(6,.15,.85,-side,.087);
      }else if(i===2){
        metal('gate',n%4?.24:.41,ex?1.63:1.07,.04);
        if(ex||n%4===0)pin(n%4,.13,ex?.97:.47,.04,.011);
      }else{
        const side=(n%3-1)*.61;
        metal('key',.78,ex?1.3:.91,side);
        pin([0,3,1][n%3],.23,ex?.81:.42,side);
      }
    }else if(event==='upgrade'){
      metal('gate',.78,.71);metal('tray',.52,1.02,-.54,.06);
      sweep(9,.27,.14);sweep(7,.18,.49);
      metal('coin',.54,1.57,.5,.74);
    }else if(event==='win'){
      put(clips.prize,0,3.5,.75,ex?1.04:1,0,0);
      metal('tray',.74,ex?1.22:.9,-.31,.05);
      metal('tray',.57,ex?1.39:.73,.41,.32);
      if(ex){sweep(10,.21,.68);sweep(8,.14,1.01)}
      else metal('gate',.47,.62,.1,.85);
    }else if(event==='pay'){
      metal(ex?'tray':'coin',.57,ex?1.21:1.02);
      pin(ex?4:1,.22,ex?.81:.51,.19,.04);
      if(ex)pin(6,.16,.75,-.29,.134);
    }else if(event==='empty')metal('key',.56,.77);
  }
}
