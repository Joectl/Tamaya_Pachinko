// Built-in room-independent progressive hall. One running copy owns a stable
// PeerJS ID. The other copies send that owner ordered hit/miss batches. Only
// anonymous counters and bounded settlement receipts replicate to the peers.
import {rulesVersion,basePool,settle,validPool,validAward,validProgress,validStream,ballCount,JP_BASE,JP_STEP,EXJP_BASE,EXJP_STEP} from './progressive.mjs';
const hallKey=`tamaya-community-pots-v${rulesVersion}-hc92`;
const key='tamaya.hall-cache.v2';
const maxRecords=128;
const count=p=>p.misses+p.hits+(p.match?p.match.misses+p.match.hits:0);
function possible(p){
  return validPool(p)&&p.jp<=(100*JP_BASE+p.misses*JP_STEP)/100&&p.ex<=(100*EXJP_BASE+p.misses*EXJP_STEP)/100&&
    p.jpWins+p.exWins<=p.hits&&
    p.version>=Math.ceil(count(p)/40)&&count(p)<1e12;
}
const validId=id=>typeof id==='string'&&/^[0-9a-f]{36}$/.test(id);
const validPlayer=p=>p&&validId(p.id)&&Number.isSafeInteger(p.seq)&&p.seq>0&&validProgress(p.progress)&&
  validStream(p.outcomes)&&Array.isArray(p.awards)&&p.awards.length<=40&&
  p.awards.every(validAward);
function snapshotOK(v){
  return v&&possible(v.pool)&&Array.isArray(v.players)&&v.players.length<=maxRecords&&v.players.every(validPlayer);
}
function cached(){
  try{
    const s=JSON.parse(localStorage.getItem(key));
    if(snapshotOK(s))return s;
  }catch{}
  return {pool:basePool(),players:[]};
}
const tokenId=async token=>{
  if(typeof token!=='string'||!/^[-0-9a-f]{72}$/.test(token))throw Error('Session missing');
  const h=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
  return Array.from(new Uint8Array(h,0,18),v=>v.toString(16).padStart(2,'0')).join('');
};
export class HallLedger{
  constructor(state=cached()){
    this.pool=state.pool;this.players=new Map(state.players.map(p=>[p.id,p]));
    this.limits=new Map();
  }
  snapshot(){
    return {pool:this.pool,players:Array.from(this.players.values())};
  }
  persist(){
    try{localStorage.setItem(key,JSON.stringify(this.snapshot()))}catch{}
  }
  adopt(s){
    if(!snapshotOK(s)||count(s.pool)<count(this.pool)||(count(s.pool)===count(this.pool)&&s.pool.version<=this.pool.version))return false;
    this.players=new Map(s.players.map(p=>[p.id,p]));
    this.pool=s.pool;this.persist();return true;
  }
  record(p){
    this.players.delete(p.id);this.players.set(p.id,p);
    if(this.players.size>maxRecords){
      const oldest=this.players.keys().next().value;
      this.players.delete(oldest);this.limits.delete(oldest);
    }
  }
  async apply(m,roll){
    if(!m||m.action!=='play'||!Number.isSafeInteger(m.seq)||m.seq<1||m.seq>2e9||
        !validStream(m.outcomes))return {error:'bad'};
    const id=await tokenId(m.token),old=this.players.get(id);
    if(old&&old.seq===m.seq){
      if(old.outcomes!==m.outcomes)return {error:'conflict'};
      return {...old,pool:this.pool};
    }
    if(old&&m.seq!==old.seq+1)return {error:'conflict'};
    const now=performance.now();
    const prior=this.limits.get(id)??now-26000;
    const cost=Math.max(prior,now-26000)+Math.max(m.outcomes.length*90,ballCount(m.outcomes)*370);
    if(cost>now+1500)return {error:'slow',retry:cost-now};
    const initial=old?.progress??(validProgress(m.progress)?m.progress:0);
    const next=settle(this.pool,initial,m.outcomes,roll);
    this.pool=next.pool;this.limits.set(id,cost);
    const entry={id,seq:m.seq,progress:next.progress,outcomes:m.outcomes,awards:next.awards};
    this.record(entry);this.persist();
    return {...entry,pool:this.pool,changed:true};
  }
}
const safeSend=(c,m)=>{try{if(c?.open){c.send(m);return true}}catch{}return false};
const options={secure:true,host:'0.peerjs.com',port:443,path:'/',debug:0};
export class CommunityHall{
  constructor(changed,offline,room=hallKey){
    this.room=room;this.ledger=new HallLedger();
    this.changed=changed;this.offline=offline;
    this.link=null;this.peer=null;this.role='';this.peers=new Set();this.waiters=new Map();
    this.sequence=0;this.gen=0;this.closed=false;this.up=false;this.failures=0;
    this.responseAt=0;
    this.start(true);
    this.pulse=setInterval(()=>{
      if(this.up&&this.role==='client'){
        if(Date.now()-this.responseAt>20000){this.rejoin();return}
        safeSend(this.link,{k:'pulse'});
      }
    },3800);
  }
  get detail(){
    return 'All cabinets share solo pots. Each match room has its own pots. A connected copy coordinates the draws. Players keep a copy of the last totals. If everyone leaves, the next group starts with the latest copy available to them.';
  }
  ready(){
    this.up=true;this.failures=0;this.responseAt=Date.now();clearTimeout(this.deadline);
    this.changed(this.ledger.pool);
  }
  start(leader){
    if(this.closed||!window.Peer)return;
    const generation=++this.gen;
    const active=()=>!this.closed&&generation===this.gen;
    const name=leader?this.room:'tamaya-seat-'+crypto.randomUUID();
    let peer;
    try{peer=new window.Peer(name,options)}catch{this.rejoin();return}
    this.peer=peer;this.role=leader?'owner':'client';
    this.deadline=setTimeout(()=>{if(active())this.rejoin()},17000);
    peer.on('open',()=>{
      if(!active())return;
      if(leader){this.ready();return}
      const c=peer.connect(this.room,{reliable:true,serialization:'json',metadata:{potVersion:1}});
      if(!c){this.rejoin();return}
      this.link=c;
      c.on('open',()=>{
        if(active())safeSend(c,{k:'hello',state:this.ledger.snapshot()});
      });
      c.on('data',msg=>{
        if(!active()||!msg||typeof msg!=='object')return;
        this.responseAt=Date.now();
        if(msg.k==='welcome'&&snapshotOK(msg.state)){
          this.ledger=new HallLedger(msg.state);
          this.ledger.persist();this.ready();
        }else if(msg.k==='data'&&possible(msg.pool)&&validPlayer(msg.entry)){
          if(count(msg.pool)>=count(this.ledger.pool)){
            this.ledger.pool=msg.pool;this.ledger.record(msg.entry);
            this.ledger.persist();this.changed(this.ledger.pool);
          }
        }else if(msg.k==='reply'){
          const waiting=this.waiters.get(msg.q);
          if(!waiting)return;
          this.waiters.delete(msg.q);clearTimeout(waiting.timer);
          if(!msg.body?.error&&!possible(msg.body?.pool))waiting.reject(Error('Bad pool receipt'));
          else waiting.resolve(msg.body);
        }
      });
      c.on('error',()=>{if(active())this.rejoin()});
      c.on('close',()=>{if(active())this.rejoin()});
    });
    peer.on('connection',c=>{
      if(!active()||!leader||c.metadata?.potVersion!==1||this.peers.size>=48){
        c.close();return;
      }
      const now=()=>Date.now();
      let accepted=false,start=now(),requests=0,pending=false;
      const stop=()=>{this.peers.delete(c);try{c.close()}catch{}};
      const handshake=setTimeout(()=>{if(!accepted)stop()},14000);
      c.on('data',async m=>{
        try{
          if(!active()||!m||typeof m!=='object')return;
          if(now()-start>10000){start=now();requests=0}
          if(++requests>65){stop();return}
          if(m.k==='hello'&&!accepted&&snapshotOK(m.state)){
            clearTimeout(handshake);accepted=true;
            const advanced=this.ledger.adopt(m.state);
            this.peers.add(c);
            if(advanced){
              this.changed(this.ledger.pool);
              for(const x of this.peers)safeSend(x,{k:'welcome',state:this.ledger.snapshot()});
            }else safeSend(c,{k:'welcome',state:this.ledger.snapshot()});
            return;
          }
          if(!accepted)return;
          if(m.k==='pulse'){safeSend(c,{k:'pong'});return}
          if(m.k!=='op'||!Number.isSafeInteger(m.q)||pending)return;
          pending=true;
          const body=await this.request(m.body);
          if(active())safeSend(c,{k:'reply',body,q:m.q});
          pending=false;
        }catch{stop()}
      });
      c.on('error',stop);c.on('close',()=>{clearTimeout(handshake);this.peers.delete(c)});
    });
    peer.on('call',c=>c.close());
    peer.on('error',err=>{
      if(!active())return;
      if(leader&&err.type==='unavailable-id'&&!this.up){
        this.disconnect();this.start(false);
      }else if(this.up&&leader&&err.type==='webrtc'){
        // A failed route to one guest must not interrupt other seats.
      }else this.rejoin();
    });
    peer.on('disconnected',()=>{if(active())this.rejoin()});
    peer.on('close',()=>{if(active())this.rejoin()});
  }
  async request(m){
    const gen=this.gen;
    const result=await this.ledger.apply(m);
    if(result.changed&&this.gen===gen){
      const {pool,changed,...entry}=result;
      for(const c of this.peers)safeSend(c,{k:'data',pool,entry});
      this.changed(pool);
    }
    return result;
  }
  async ask(m){
    if(!this.up)throw Error('Connecting');
    if(!m)return {pool:this.ledger.pool};
    if(m.action==='open')return {token:crypto.randomUUID()+crypto.randomUUID(),pool:this.ledger.pool};
    if(this.role==='owner')return this.request(m);
    return new Promise((resolve,reject)=>{
      const q=++this.sequence;
      const timer=setTimeout(()=>{
        this.waiters.delete(q);reject(Error('Unconfirmed'));this.rejoin();
      },7800);
      this.waiters.set(q,{resolve,reject,timer});
      if(!safeSend(this.link,{k:'op',q,body:m}))this.rejoin();
    });
  }
  disconnect(){
    this.gen++;this.up=false;clearTimeout(this.deadline);clearTimeout(this.backoff);
    this.peers.clear();
    for(const u of this.waiters.values()){clearTimeout(u.timer);u.reject(Error('Link closed'))}
    this.waiters.clear();
    try{this.peer?.destroy()}catch{}
    this.peer=this.link=null;
  }
  rejoin(){
    if(this.closed)return;
    this.disconnect();this.offline();
    const delay=Math.min(16000,450*2**Math.min(5,this.failures++));
    this.backoff=setTimeout(()=>this.start(true),delay+Math.random()*800);
  }
  close(){this.closed=true;this.disconnect();clearInterval(this.pulse)}
}

