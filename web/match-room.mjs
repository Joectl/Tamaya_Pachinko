import {Race,MAX_PLAYERS,DEFAULT_RULES,validRules} from './race.mjs';
import {validPool} from './progressive.mjs';
import {MACHINES} from './machines.mjs';

// Match transport is versioned separately from the hall's draw protocol.
export const MATCH_PROTOCOL=14;
export const prefix='tamaya-pachi-v'+MATCH_PROTOCOL+'-';
export const cleanName=v=>Array.from(String(v).replace(/[^\p{L}\p{N} ._'\-]/gu,'').trim()).slice(0,16).join('').trimEnd();
const now=()=>performance.now();
const validTag=v=>typeof v==='string'&&/^[0-9a-f]{32}$/.test(v);
const validId=n=>Number.isInteger(n)&&n>=0&&n<MAX_PLAYERS;
const validName=v=>typeof v==='string'&&v.length<=32&&!!cleanName(v)&&cleanName(v)===v;
const badRoom='The room sent invalid match data.';
const disconnected='The room owner disconnected.';
const seed=()=>crypto.getRandomValues(new Uint32Array(1))[0];

export class MatchRoom{
  constructor(api){
    this.api=api;
    this.links=new Map();
    this.generation=0;this.mode='closed';this.race=null;this.rules={...DEFAULT_RULES};
  }
  get host(){return this.role==='host'}
  get me(){return this.members.find(p=>p.id===this.id)}
  get canStart(){
    return this.host&&this.members.length>=2&&this.links.size===this.members.length-1&&
      this.members.every(p=>p.ready);
  }
  setup(role,name,index,rules,privateRoom=false){
    this.privateRoom=privateRoom===true;
    if(!validRules(rules))throw Error('Invalid match settings.');
    this.jackpots=null;this.preparing=false;
    this.role=role;this.name=name;this.index=index;this.rules={...rules};
    this.id=this.host?0:null;
    this.members=this.host?[{name,id:0,tag:this.api.scoreTag,ready:true,wins:0}]:[];
    this.revision=0;this.round=0;this.synced=this.host;this.offset=0;this.ping=0;
    this.mode='connecting';this.editing=false;
  }
  opened(){
    clearTimeout(this.timeout);
    if(this.host){this.mode='lobby';this.render()}
  }
  attach(channel){
    if(!channel){this.fail('The connection could not be opened.');return}
    if(this.host&&(this.mode!=='lobby'||this.links.size>=MAX_PLAYERS-1||
      channel.metadata?.version!==MATCH_PROTOCOL||channel.metadata?.game!=='tamaya')){
      const reason=this.mode==='lobby'?'full':'playing';
      const reject=()=>{try{channel.send({t:reason})}finally{setTimeout(()=>channel.close(),350)}};
      if(channel.open)reject();else channel.on('open',reject);
      return;
    }
    const id=this.host?Array.from({length:MAX_PLAYERS-1},(_,i)=>i+1).find(i=>!this.links.has(i)):0;
    const link={channel,id,last:now(),joined:false};
    this.links.set(id,link);
    const live=()=>this.links.get(id)===link;
    const opened=()=>{
      if(!live()||link.opened)return;
      link.opened=true;
      link.last=now();
      if(!this.host)this.send(link,{t:'hello',v:MATCH_PROTOCOL,name:this.name,tag:this.api.scoreTag,invite:this.code||''});
      this.probe(link);
    };
    channel.on('open',opened);
    channel.on('data',m=>{
      if(!live())return;
      try{this.receive(link,m)}
      catch(err){this.lost(link,err.message||badRoom)}
    });
    channel.on('close',()=>{if(live())this.lost(link,disconnected)});
    channel.on('error',()=>{if(live())this.lost(link,'The peer connection failed.')});
    link.loop=setInterval(()=>{
      if(!live())return;
      if(now()-link.last>30000||(!link.joined&&now()-link.created>24000)){
        this.lost(link,'A player stopped responding. Check the room code or try again.');return;
      }
      if(channel.open)this.probe(link);
    },2400);
    link.created=now();
    if(channel.open)opened();
    if(this.host)this.render();
  }
  probe(link){
    link.probe=now();this.send(link,{t:'ping',at:link.probe});
  }
  send(link,m){
    if(!link||!link.channel.open)return;
    try{link.channel.send(m)}
    catch{queueMicrotask(()=>{if(this.links.get(link.id)===link)this.lost(link,disconnected)})}
  }
  broadcast(packet,except=-1){
    for(const link of this.links.values())if(link.joined&&link.id!==except)this.send(link,packet);
  }
  sync(){
    for(const link of this.links.values())if(link.joined)this.send(link,{
      t:'room',v:MATCH_PROTOCOL,id:link.id,index:this.index,rules:this.rules,revision:this.revision,privateRoom:this.privateRoom,
      members:this.members,round:this.round,results:this.mode==='results'
    });
    this.render();
  }
  changeRules(rules,privateRoom=this.privateRoom){
    if(!this.host||this.mode!=='lobby'||!validRules(rules))return false;
    this.privateRoom=privateRoom===true;
    this.rules={tray:rules.tray,seconds:rules.seconds};this.revision++;
    for(const p of this.members)p.ready=p.id===0;
    this.sync();return true;
  }
  receive(link,m){
    if(!m||typeof m.t!=='string')throw Error(badRoom);
    link.last=now();
    if(m.t==='ping'&&Number.isFinite(m.at)){this.send(link,{t:'pong',at:m.at,clock:now()});return}
    if(m.t==='pong'&&Number.isFinite(m.clock)){
      // A delayed response can arrive after a newer probe has been sent.
      if(m.at!==link.probe)return;
      const time=now(),ping=time-m.at;
      if(!this.host&&ping>=0&&ping<5000){
        this.offset=m.clock-(time+m.at)/2;
        this.ping=Math.round(ping);
        const first=!this.synced;this.synced=true;
        if(first&&this.mode==='lobby')this.render();
      }
      return;
    }
    if(this.host){
      if(m.t==='hello'&&!link.joined&&this.mode==='lobby'){
        if(m.v!==MATCH_PROTOCOL||!validName(m.name))throw Error(badRoom);
        if(this.api.rooms&&(!validTag(m.tag)||this.members.some(p=>p.tag===m.tag)))throw Error(badRoom);
        if(this.privateRoom&&(!this.code||m.invite!==this.code)){
          this.send(link,{t:'private'});
          setTimeout(()=>this.lost(link,'Private room'),350);
          return;
        }
        link.joined=true;
        let name=m.name;
        if(this.members.some(p=>p.name.toLowerCase()===name.toLowerCase())){
          let n=2;
          do{name=Array.from(m.name).slice(0,12).join('')+' '+n++}
          while(this.members.some(p=>p.name.toLowerCase()===name.toLowerCase()));
        }
        this.members.push({id:link.id,name,tag:m.tag,ready:false,wins:0});
        this.sync();return;
      }
      if(!link.joined)throw Error(badRoom);
      if(m.t==='scored'){
        if(this.mode==='race'&&m.round===this.round&&m.seed===this.race.seed&&m.seats===this.lineup()){
          link.scored=true;this.checkEnd();
        }
        return;
      }
      if(m.t==='ready'){
        if((this.mode==='lobby'||this.mode==='results')&&m.revision===this.revision&&m.round===this.round){
          this.members.find(p=>p.id===link.id).ready=m.yes===true;this.sync();
        }
        return;
      }
    }else{
      if(m.t==='private')throw Error('This room is private. Ask the owner for the code.');
      if(m.t==='full')throw Error('This room is full. Up to '+MAX_PLAYERS+' players can join.');
      if(m.t==='playing')throw Error('This match has already started. Ask the owner to return to the lobby after the round.');
      if(m.t==='room'){this.readRoom(link,m);return}
      if(m.t==='go'){
        if(!['lobby','results'].includes(this.mode)||!this.synced||!this.me?.ready||
           m.revision!==this.revision||m.round!==this.round+1||!Number.isInteger(m.seed)||
           m.seed<0||m.seed>4294967295||!Number.isFinite(m.when))throw Error(badRoom);
        const start=m.when-this.offset;
        if(start<now()-3000||start>now()+8000)throw Error('Room clocks are out of sync. Rejoin the room.');
        if(this.api.rooms){
          if(!m.jackpots||typeof m.jackpots.key!=='string'||!/^[a-f0-9]{32}$/.test(m.jackpots.key)||
             !validPool(m.jackpots.meters)||!validTag(m.jackpots.roundKey)||
             this.jackpots&&(this.jackpots.key!==m.jackpots.key||this.jackpots.roundKey===m.jackpots.roundKey))throw Error(badRoom);
          this.jackpots=m.jackpots;
        }
        this.begin(m.seed,start);return;
      }
      if(this.mode==='race'&&m.round===this.round){
        if(m.t==='left'){
          if(!m.id||m.id===this.id||!this.race.remotes.has(m.id))throw Error(badRoom);
          this.members=this.members.filter(p=>p.id!==m.id);
          this.race.drop(m.id);this.resetReports();this.checkEnd();return;
        }
        if(m.t==='finish'){this.verified=true;this.checkEnd();return}
      }
    }
    if(this.mode!=='race'||m.round!==this.round||!['frames','tally'].includes(m.t))return;
    // A peer can only submit inputs for its own connection. Relay just the
    // fields replayed by the owner, never an arbitrary guest-supplied packet.
    const id=this.host?link.id:m.id;
    const packet=m.t==='frames'?{t:m.t,seed:m.seed,at:m.at,shots:m.shots,hold:m.hold}:
      {t:m.t,seed:m.seed,score:m.score,fired:m.fired};
    if(this.race.receive(packet,now(),id)&&this.host)this.broadcast({...packet,id,round:this.round},id);
    this.checkEnd();
  }
  readRoom(link,m){
    if(m.v!==MATCH_PROTOCOL||typeof m.privateRoom!=='boolean'||!validId(m.id)||m.id===0||!Number.isInteger(m.index)||!MACHINES[m.index]||
       !validRules(m.rules)||!Array.isArray(m.members)||m.members.length<2||m.members.length>MAX_PLAYERS||
       !Number.isSafeInteger(m.revision)||m.revision<0||!Number.isSafeInteger(m.round)||m.round<0||
       !m.members.every(p=>p&&validId(p.id)&&validName(p.name)&&typeof p.ready==='boolean'&&
         Number.isSafeInteger(p.wins)&&p.wins>=0)||m.members[0].id!==0||
       !m.members.some(p=>p.id===m.id)||new Set(m.members.map(p=>p.id)).size!==m.members.length||
       (this.id!==null&&this.id!==m.id))throw Error(badRoom);
    if(this.api.rooms&&(!m.members.every(p=>validTag(p.tag))||
       new Set(m.members.map(p=>p.tag)).size!==m.members.length||
       m.members.find(p=>p.id===m.id)?.tag!==this.api.scoreTag))throw Error(badRoom);
    if(this.mode==='race'||m.results&&this.mode!=='results')throw Error(badRoom);
    if(this.mode==='results'&&!m.results){this.api.hide();this.race=null;this.api.exit()}
    link.joined=true;
    this.privateRoom=m.privateRoom;
    this.id=m.id;this.index=m.index;this.revision=m.revision;this.round=m.round;
    this.rules={tray:m.rules.tray,seconds:m.rules.seconds};
    this.members=m.members.map(({id,name,tag,ready,wins})=>({id,name,tag,ready,wins}));
    this.mode=m.results?'results':'lobby';this.render();
  }
  readyClick(){
    if(!this.synced||!['lobby','results'].includes(this.mode))return;
    if(!this.host){
      this.send(this.links.get(0),{t:'ready',yes:!this.me.ready,revision:this.revision,round:this.round});return;
    }
    if(!this.canStart)return;
    const number=seed(),when=now()+3400;
    this.broadcast({t:'go',jackpots:this.jackpots,seed:number,when,round:this.round+1,revision:this.revision});
    this.begin(number,when);
  }
  begin(number,start){
    this.mode='race';this.round++;this.verified=false;
    this.resetReports();
    for(const p of this.members)p.ready=p.id===0;
    this.api.hide();
    const send=frame=>{
      const packet={...frame,round:this.round,id:this.id};
      if(this.host)this.broadcast(packet);else this.send(this.links.get(0),packet);
    };
    this.race=new Race(this.index,number,start,send,this.api.event,this.rules,this.members,this.id,this.jackpots?.roundKey);
    this.race.lastTime=now();
    this.api.enter(this.race,this.jackpots);
    clearInterval(this.backup);
    this.backup=setInterval(()=>{
      if(document.hidden&&this.mode==='race')this.step(false,50);
    },230);
  }
  step(firing,power){
    if(this.mode!=='race')return;
    const time=now(),r=this.race;
    const wasDone=r.localComplete;
    r.advance(time,firing,power,this.api.dragonBonus?.());
    if(!wasDone&&r.localComplete)this.api.flush?.();
    if(time-r.start>(r.duration+43)*1000){
      if(this.host){
        for(const [id,remote] of r.remotes){
          if(this.mode!=='race')return;
          if(!remote.done&&this.links.has(id))this.lost(this.links.get(id),'Timed out');
        }
        if(this.mode==='race'&&r.roundKey){this.fail('The hall could not confirm the match result. Check your connection and try again.');return}
      }else if(!this.verified){this.fail('The owner did not finish the round in time.');return}
    }
    this.checkEnd();
  }
  lineup(){
    return this.members.map(p=>p.id).sort().join('');
  }
  resetReports(){
    this.reported=false;this.confirmed=false;this.reporting=null;this.nextAttempt=0;this.finalizing=false;
    for(const link of this.links.values())link.scored=false;
  }
  async report(){
    const race=this.race,seats=this.lineup();
    this.reporting=seats;
    if(this.host)this.finalizing=true;
    const results=race.standings().filter(p=>!p.left).map(({id,regular})=>({id,regular}));
    let reply;
    try{
      reply=await this.api.rooms({op:'report',roomKey:this.jackpots.key,roundKey:race.roundKey,cabinet:this.index,results});
    }catch{} // A lost response can be retried with the same round and seat.
    if(this.mode!=='race'||this.race!==race||this.reporting!==seats)return;
    this.reporting=null;
    if(!reply?.ok||(this.host&&!reply.confirmed)){
      this.nextAttempt=now()+750;return;
    }
    this.reported=true;
    this.checkEnd();
  }
  checkEnd(){
    if(this.mode!=='race'||!this.race.completed)return;
    if(this.race.roundKey){
      // Finish only after each connected cabinet has read the final hall
      // totals. A rematch may replace the score sheet immediately.
      if(this.api.revealing?.()&&!document.hidden&&now()-this.race.start<(this.race.duration+25)*1000)return;
      if(this.host){
        if([...this.links.values()].some(l=>!l.scored))return;
      }
      // Guests file first. The owner's matching report commits all records
      // before any results screen, lobby change or rematch can occur.
      if(!this.reported){
        if(!this.reporting&&now()>=this.nextAttempt)this.report();
        return;
      }
      if(!this.host&&!this.confirmed){
        this.confirmed=true;
        this.send(this.links.get(0),{t:'scored',round:this.round,seed:this.race.seed,seats:this.lineup()});
      }
    }
    if(!this.host&&!this.verified)return;
    clearInterval(this.backup);this.mode='results';
    if(this.host)this.broadcast({t:'finish',round:this.round});
    this.final=this.race.standings();
    const top=this.final.filter(p=>p.rank===1);
    if(top.length===1)this.members.find(p=>p.id===top[0].id).wins++;
    this.api.record?.(this.index,this.final.find(p=>p.id===this.id).score,top.length===1&&top[0].id===this.id);
    if(this.host&&this.members.length!==this.links.size+1){
      this.members=this.members.filter(p=>p.id===0||this.links.has(p.id));
      this.sync();
    }else this.render();
  }
  backToLobby(){
    if(!this.host||this.mode!=='results')return;
    this.api.hide();this.api.exit();this.race=null;
    this.mode='lobby';this.changeRules(this.rules);
  }
  lost(link,why){
    if(!link||this.links.get(link.id)!==link)return;
    this.links.delete(link.id);clearInterval(link.loop);
    try{link.channel.close()}catch{}
    if(!this.host){this.fail(why);return}
    // Once the owner posts the agreed finish, a dropped connection can
    // only affect the next round. A retry must send that same finish.
    if(this.mode==='race'&&this.finalizing)return;
    this.members=this.members.filter(p=>p.id!==link.id);
    if(this.mode==='race'){
      if(this.members.length<2){this.fail('The last guest left. This round has no winner.');return}
      this.race.drop(link.id);
      this.resetReports();
      this.broadcast({t:'left',id:link.id,round:this.round});
      this.checkEnd();
    }else if(this.mode==='lobby'||this.mode==='results')this.sync();
  }
  leave(){
    this.generation++;
    clearTimeout(this.timeout);clearInterval(this.backup);
    const active=!!this.race,links=[...this.links.values()];
    this.mode='closed';this.race=null;this.links.clear();this.editing=false;
    for(const link of links){clearInterval(link.loop);try{link.channel.close()}catch{}}
    try{this.peer?.destroy()}catch{}
    this.peer=null;
    if(active)this.api.exit();
  }
}
