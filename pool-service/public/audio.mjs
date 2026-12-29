import {ChanceAudio} from './chance-audio.mjs';

// Mechanical impacts excite short, inharmonic resonances. Clip envelopes are
// pre-rendered once to keep the contact handler small, even on a busy board.
export class AudioRig{
  constructor(prefs,clock=()=>this.ctx.currentTime){
    this.clock=clock;
    this.prefs=prefs;this.ctx=null;this.clips={};this.last={};this.active=true;
    this.primed=false;this.errors=[];
  }
  start(){
    if(!window.AudioContext||this.prefs.mute)return;
    if(this.ctx){
      if(this.ctx.state==='suspended')this.ctx.resume().catch(()=>{});
      return;
    }
    this.connect(new AudioContext({latencyHint:'interactive'}));
  }
  // Offline previews connect this same mixer to an OfflineAudioContext.
  connect(c,includeTheme=true){
    this.ctx=c;
    this.master=c.createGain();this.fx=c.createGain();this.music=c.createGain();
    this.fx.connect(this.master);this.music.connect(this.master);
    const limiter=c.createDynamicsCompressor();
    limiter.threshold.value=-10;limiter.knee.value=5;limiter.ratio.value=8;
    this.master.connect(limiter);limiter.connect(c.destination);
    this.tones=Array.from({length:8},(_,i)=>{
      const b=c.createBuffer(1,Math.ceil(c.sampleRate*.153),c.sampleRate);
      const data=b.getChannelData(0);
      const f=1360+i*203;
      for(let j=0;j<data.length;j++){
        const t=j/c.sampleRate;
        const a=Math.PI*2*f*t;
        const tap=(Math.random()*2-1)*Math.exp(-527*t)*.32;
        const ping=(Math.sin(a)*.36+Math.sin(a*2.376)*.18+Math.sin(a*3.51)*.13)*Math.exp(-(53+4*i)*t);
        data[j]=(tap+ping)*Math.min(1,t/.00035);
      }
      return b;
    });
    this.chance=new ChanceAudio(this);
    this.sync();
    this.ready=Promise.all((includeTheme?['steel','theme','prize']:['steel','prize']).map(async k=>{
      try{
        const r=await fetch('audio/'+k+'.ogg');
        if(!r.ok)throw Error('Audio asset unavailable');
        this.clips[k]=await c.decodeAudioData(await r.arrayBuffer());
      }catch(e){this.errors.push(k);console.warn(k,e)}
    })).then(()=>{
      this.primed=true;
      if(this.clips.theme){
        const node=c.createBufferSource();node.loop=true;
        const theme=this.clips.theme;
        const fade=Math.floor(theme.sampleRate*.07);
        for(let ch=0;ch<theme.numberOfChannels;ch++){
          const a=theme.getChannelData(ch);
          for(let j=0;j<fade;j++)a[a.length-1-j]*=j/fade;
        }
        node.buffer=theme;node.connect(this.music);node.start();
      }
    });
  }
  sync(){
    const c=this.ctx;if(!c)return;
    const p=this.prefs, now=c.currentTime;
    if(p.mute||!this.active||!p.effects)this.chance?.stop();
    this.master.gain.setTargetAtTime(p.mute||!this.active?0:.88,now,.03);
    this.fx.gain.setTargetAtTime(Math.pow(p.effects/100,1.43),now,.025);
    this.music.gain.setTargetAtTime(Math.pow(p.music/100,1.46)*.64,now,.05);
  }
  focus(enabled){
    this.active=enabled;this.sync();
    if(!this.ctx)return;
    if(enabled){if(!this.prefs.mute)this.ctx.resume().catch(()=>{})}
    else setTimeout(()=>{if(!this.active)this.ctx.suspend().catch(()=>{})},95);
  }
  limit(k,span){
    if(!this.ctx||!this.active||this.prefs.mute||!this.prefs.effects)return true;
    const now=this.clock();
    if(this.last[k]!==undefined&&now-this.last[k]<span)return true;
    this.last[k]=now;return false;
  }
  play(buffer,volume=1,rate=1,pan=0,offset=0,len){
    if(!buffer||!this.ctx||this.prefs.mute||!this.active)return;
    const ctx=this.ctx;
    const clip=ctx.createBufferSource();clip.buffer=buffer;clip.playbackRate.value=rate;
    const gain=ctx.createGain();gain.gain.value=volume;
    const panner=ctx.createStereoPanner();panner.pan.value=Math.max(-1,Math.min(1,pan));
    clip.connect(gain);gain.connect(panner);panner.connect(this.fx);
    clip.onended=()=>{clip.disconnect();gain.disconnect();panner.disconnect()};
    if(len)clip.start(this.clock(),offset,len);else clip.start(this.clock(),offset);
  }
  key(){
    if(this.limit('key',.043))return;
    if(this.clips.steel)this.play(this.clips.steel,.62,1.2,0,.20,.19);
    else this.play(this.tones[2],.16,.41);
  }
  tick(){
    if(this.limit('tick',.043))return;
    this.play(this.tones[0],.12,.44);
  }
  event(k,data){
    if(!this.ctx)return;
    const pan=(data.x-500)/720||0;
    if(k==='hit'){
      if(this.limit(k,.024))return;
      const dynamic=Math.min(.29,.042+data.speed*.00033);
      const i=data.pin==null?0:1+data.pin%7;
      this.play(this.tones[i],dynamic,(data.pin==null?.58:.94)+Math.random()*.1,pan);
    }else if(k==='launch'){
      if(this.limit(k,.08))return;
      this.play(this.clips.steel,.6,.86+data.f*.23,-.28,.898,.268);
    }else if(k==='drain'){
      if(!this.limit(k,.065))this.play(this.clips.steel,.47,.64,0,.196,.24);
    }else if(k==='payout'){
      if(data.big){
        if(!this.limit('jingle',1.2)){
          this.play(this.clips.prize,.84,1);
          this.play(this.clips.steel,.84,1,0,2.18,1.32);
        }
      }else if(!this.limit(k,.12)){
        this.play(this.clips.steel,.52,.97+Math.random()*.16,pan,2.197,data.value>=4?.83:.36);
        this.play(this.tones[4],.24,1.19,pan);
      }
    }else if(k==='open'||k==='spin'){
      if(!this.limit(k,.12))this.play(this.clips.steel,.47,1.06,0,1.68,.365);
    }else if(k==='brake'){
      if(!this.limit(k,.029))this.chance.trigger('brake',{...data,i:0,ex:false,regular:true},this.clock());
    }else if(k==='stop'||k==='wheel'){
      if(!this.limit(k,.068)){
        this.play(this.clips.steel,.45,.89+Math.random()*.13,pan,.21,.22);
        if(data.pair||data.final){
          this.chance.trigger(data.pair?'pair':'latch',{i:0,ex:false,regular:true},this.clock());
        }
      }
    }
  }
}

