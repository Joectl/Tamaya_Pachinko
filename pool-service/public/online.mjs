import {Race} from './race.mjs';
import {MACHINES} from './machines.mjs';
import {icon} from './icons.mjs';
import {rulesVersion as protocol} from './progressive.mjs';

const idPrefix='tamaya-pachi-v'+protocol+'-';
const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const $=id=>document.getElementById(id);
const rnd=()=>crypto.getRandomValues(new Uint32Array(1))[0];
const roomCode=()=>Array.from({length:8},()=>chars[rnd()%32]).join('');
const printable=x=>x.slice(0,4)+'-'+x.slice(4);
const cleanName=v=>Array.from(String(v).replace(/[^\p{L}\p{N} ._'\-]/gu,'').trim()).slice(0,16).join('');
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const netFailure='The room service could not be reached. Check your internet connection, or play solo while the service is unavailable.';
const messages={
  'peer-unavailable':'No room answered that code. Check the code and ask the host to keep their room open.',
  'unavailable-id':'That room code is already taken. Please create another room.',
  'browser-incompatible':'This browser could not start a duel. Open the game in a current browser that supports WebRTC.',
  'webrtc':'The peer connection failed. One of the networks may block WebRTC.',
  'network':netFailure,'server-error':netFailure,'socket-error':netFailure,'socket-closed':netFailure
};

function summary(i){
  const m=MACHINES[i];
  return '<div class="guideHero" style="--row:'+(i*100/3)+'%"><span>'+m.kind+'</span><b>'+m.name+'</b></div>';
}
export class Online{
  constructor(api){
    this.api=api;
    this.mode='closed';
    this.role='';this.race=null;this.offset=0;
    this.peer=null;this.connection=null;this.ping=0;this.generation=0;
    this.stats={me:0,other:0,draw:0};
  }
  menu(){
    this.leave();
    this.mode='menu';
    const p=this.api.prefs, i=this.api.index();
    this.api.modal('Two players','Online duel',
      summary(i)+
      '<p>Win more balls than your opponent in <strong>60 seconds</strong>. You both get the same board, 120 shots and a fresh tray.</p>'+
      '<label class="nameForm">Display name<input id="nickname" type="text" value="'+esc(p.name)+'" maxlength="16" autocomplete="off" spellcheck="false" placeholder="Player"></label>'+
      '<button id="makeRoom" class="action">'+icon('online')+'Create room</button>'+
      '<div class="groupTitle">Have a code?</div>'+
      '<div class="buttonRow"><input id="code" type="text" autocapitalize="characters" autocomplete="off" aria-label="Room code" placeholder="Room code" maxlength="12" spellcheck="false" style="flex:1.65;text-transform:uppercase"><button id="joinRoom" class="secondary">Join room</button></div>'+
      '<p class="problem" id="formError" hidden></p>'+
      '<p class="fine">Share a code with someone you trust. PeerJS connects the two devices over WebRTC. Your display name, connection details and game inputs are shared for the duel. Solo progress stays separate.</p>',
      ()=>this.leave());
    $('makeRoom').onclick=()=>this.connect('host');
    $('joinRoom').onclick=()=>this.connect('guest');
    $('code').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();this.connect('guest')}};
  }
  connect(role){
    if(this.mode!=='menu')return;
    const code=role==='host'?roomCode():$('code').value.toUpperCase().replace(/[\s-]/g,'');
    if(code.length!==8||Array.from(code).some(k=>!chars.includes(k))){
      $('formError').textContent='Enter the eight characters shown in the host’s room.';$('formError').hidden=false;$('code').focus();return;
    }
    this.code=code;
    this.index=this.api.index();
    this.role=role;
    this.me=cleanName($('nickname').value)||(role==='host'?'Host':'Guest');
    this.api.prefs.name=cleanName($('nickname').value);this.api.savePrefs();
    this.stats={me:0,other:0,draw:0};
    this.other='';this.mode='connecting';
    this.ready=false;this.guestReady=false;this.synced=false;this.ping=0;
    this.api.modal('Online duel',role==='host'?'Creating room':'Joining room',
      '<p class="waitRow">Connecting to the room service…</p><button id="abort" class="secondary">Cancel</button>',()=>this.leave());
    $('abort').onclick=()=>this.menu();
    if(!window.Peer){this.fail(messages['browser-incompatible']);return}
    const g=++this.generation;
    let peer;
    try{
      const id=idPrefix+(role==='host'?code:'player-'+roomCode()+roomCode());
      peer=new window.Peer(id,{secure:true,host:'0.peerjs.com',port:443,path:'/',debug:0});
    }catch{this.fail(netFailure);return}
    this.peer=peer;
    this.timeout=setTimeout(()=>{if(g===this.generation)this.fail(netFailure)},21000);
    const isCurrent=()=>g===this.generation;
    peer.on('open',()=>{
      if(!isCurrent())return;
      clearTimeout(this.timeout);
      if(role==='host'){
        this.mode='waiting';this.lobby();
      }else{
        const status=document.querySelector('#content .waitRow');
        if(status)status.textContent='Looking for '+printable(code)+'…';
        this.attach(peer.connect(idPrefix+code,{reliable:true,serialization:'json',metadata:{game:'tamaya',version:protocol}}));
      }
    });
    peer.on('connection',c=>{
      if(!isCurrent()||this.role!=='host'||this.connection||c.metadata?.game!=='tamaya'||c.metadata?.version!==protocol){
        c.on('open',()=>{try{c.send({t:'full'});setTimeout(()=>c.close(),250)}catch{c.close()}});return;
      }
      this.attach(c);
    });
    peer.on('call',c=>c.close());
    peer.on('error',err=>{
      if(!isCurrent()||this.connection?.open)return;
      this.fail(messages[err.type]||'The room could not connect. Please try a new room.');
    });
    peer.on('disconnected',()=>{
      if(isCurrent()&&!this.connection?.open)this.fail(netFailure);
    });
  }
  attach(channel){
    if(!channel){this.fail(netFailure);return}
    this.connection=channel;
    const g=this.generation;
    const active=()=>g===this.generation && this.connection===channel;
    clearTimeout(this.timeout);
    this.timeout=setTimeout(()=>{if(active())this.fail('The other player did not answer. Check the invite code or try a network that allows WebRTC.')},24000);
    channel.on('open',()=>{
      if(!active())return;
      this.send({t:'hello',version:protocol,role:this.role,name:this.me,board:this.index});
      this.lastData=performance.now();
      this.connectionStarted=performance.now();
      this.pingLoop=setInterval(()=>{
        if(!active())return;
        if(performance.now()-this.lastData>30000){this.fail('The other player stopped responding.');return}
        this.probe();
      },2400);
      this.probe();
    });
    channel.on('data',m=>{
      if(!active())return;
      if(!m||typeof m!=='object'||typeof m.t!=='string'||m.t.length>12)return;
      this.lastData=performance.now();
      try{this.receive(m)}catch(e){this.fail(e.message||'The duel could not be verified.')}
    });
    channel.on('close',()=>{if(active())this.fail('The other player left the room.')});
    channel.on('error',()=>{if(active())this.fail(messages.webrtc)});
  }
  probe(){
    this.probeAt=performance.now();this.send({t:'ping',at:this.probeAt});
  }
  send(m){
    if(this.connection?.open){
      try{this.connection.send(m)}catch{this.fail('The other player disconnected.')}
    }
  }
  receive(m){
    if(m.t==='full'){this.fail('That room is full. Only two players can join a duel.');return}
    if(m.t==='hello'&&!this.other){
      if(m.version!==protocol||typeof m.name!=='string'||m.name.length>40||!['host','guest'].includes(m.role)||
         m.role===this.role||!Number.isInteger(m.board)||!MACHINES[m.board])throw Error('The other player has a different version of Tamaya.');
      clearTimeout(this.timeout);
      this.other=cleanName(m.name)||'Player';
      if(this.role==='guest')this.index=m.board;
      this.mode='lobby';this.lobby();this.probe();return;
    }
    if(m.t==='ping'&&Number.isFinite(m.at)){this.send({t:'pong',at:m.at,clock:performance.now()});return}
    if(m.t==='pong'&&this.probeAt===m.at&&Number.isFinite(m.clock)){
      const now=performance.now();
      this.ping=Math.round(now-m.at);this.offset=m.clock-(m.at+now)/2;
      if(!this.synced){
        this.synced=true;
        if(this.mode==='lobby')this.lobby();
      }
      if($('ping'))$('ping').textContent=this.ping+' ms';
      return;
    }
    if(!this.other)return;
    if(m.t==='ready'&&this.role==='host'&&(this.mode==='lobby'||this.mode==='results')){
      this.guestReady=m.yes===true;
      if(this.mode==='lobby')this.lobby();else this.results();
      return;
    }
    if(m.t==='go'&&this.role==='guest'&&this.ready&&(this.mode==='lobby'||this.mode==='results')){
      if(!Number.isInteger(m.seed)||m.seed<0||m.seed>4294967295||!Number.isFinite(m.when)||
         m.when>performance.now()+7500||m.when<performance.now()-3000)throw Error('Room timing was out of sync. Create a new room.');
      this.begin(m.seed,m.when);return;
    }
    if(this.mode==='race'&&(m.t==='frames'||m.t==='tally')){
      this.race.receive(m,performance.now());
      this.checkEnd();
    }
  }
  lobby(){
    const waiting=!this.other;
    const host=this.role==='host';
    const info=waiting?'<p class="waitRow">Waiting for a second player…</p>':
      '<div class="guest"><span>'+esc(this.other)+'</span><b class="ok">'+(host?(this.guestReady?'Ready':'Connected'):'Host')+'</b></div>'+
      '<p class="fine">Peer connection · <span id="ping">'+this.ping+' ms</span></p>';
    this.api.modal('Online duel',waiting?'Invite a friend':'Room connected',
      summary(this.index)+
      '<div class="invite"><span class="code" id="roomCode">'+printable(this.code)+'</span><button id="copyCode" class="smButton">'+icon('copy')+'Copy</button></div>'+
      (waiting?'<p>Send this code to a friend. Ask them to choose <strong>Play online</strong> and enter it under <strong>Join room</strong>.</p>':'')+info+
      '<div class="buttonRow"><button class="secondary" id="leaveRoom">Leave room</button>'+
      (!waiting?'<button class="action" id="readyNow" '+(!this.synced||host&&!this.guestReady?'disabled':'')+'>'+(host?(this.guestReady?'Start duel':'Waiting…'):this.ready?'Cancel ready':'Ready')+'</button>':'')+'</div>'+
      (!waiting?'<p class="fine">'+(host?'Start once your opponent is ready.':'The host can start once you mark yourself ready.')+' The duel runs in real time, even if you change windows.</p>':''),
      ()=>this.leave());
    $('copyCode').onclick=async()=>{
      const el=$('copyCode');
      try{await navigator.clipboard.writeText(printable(this.code));el.innerHTML=icon('check')+'Copied'}
      catch{
        const range=document.createRange();range.selectNodeContents($('roomCode'));
        const selection=getSelection();selection.removeAllRanges();selection.addRange(range);el.textContent='Ctrl+C';
      }
    };
    $('leaveRoom').onclick=()=>{this.api.hide();this.leave()};
    if(!waiting)$('readyNow').onclick=()=>this.readyClick();
  }
  readyClick(){
    if(!this.synced)return;
    if(this.role==='host'){
      if(!this.guestReady)return;
      const seed=rnd(),start=performance.now()+3400;
      this.send({t:'go',seed,when:start+this.offset});
      this.begin(seed,start);
    }else{
      this.ready=!this.ready;
      this.send({t:'ready',yes:this.ready});
      this.mode==='lobby'?this.lobby():this.results();
    }
  }
  begin(seed,start){
    this.ready=this.guestReady=false;this.mode='race';
    this.api.hide();
    this.race=new Race(this.index,seed,start,m=>this.send(m),this.api.event);
    this.race.lastTime=performance.now();
    this.api.enter(this.race,this.me,this.other);
    clearInterval(this.backup);
    this.backup=setInterval(()=>{
      if(document.hidden&&this.mode==='race')this.step(false,50);
    },230);
  }
  step(firing,power){
    if(this.mode!=='race')return;
    const now=performance.now();
    this.race.advance(now,firing,power,this.api.dragonBonus?.());
    if(this.race && now-this.race.start>92000){
      this.fail('The other device did not finish the round in time.');return;
    }
    this.checkEnd();
  }
  checkEnd(){
    if(this.mode!=='race'||!this.race.completed)return;
    clearInterval(this.backup);
    this.mode='results';
    const a=this.race.mine.prizes,b=this.race.other.prizes;
    this.stats[a===b?'draw':a>b?'me':'other']++;
    this.results();
  }
  results(){
    const host=this.role==='host',r=this.race, m=r.mine, n=r.other;
    const title=m.prizes===n.prizes?'A draw':m.prizes>n.prizes?'You won!':'Opponent wins';
    const line=(s,name)=>'<div class="resultLine"><span>'+esc(name)+'<br><small class="fine">'+s.shots+' shots · '+s.jackpots+(s.jackpots===1?' bonus':' bonuses')+'</small></span><b>'+s.prizes+'</b></div>';
    this.api.modal('Verified duel · '+MACHINES[this.index].name,title,
      line(m,this.me+' (you)')+line(n,this.other)+
      '<p>Series &nbsp; <strong>'+this.stats.me+' – '+this.stats.other+'</strong>'+(this.stats.draw?' · '+this.stats.draw+' tied':'')+'</p>'+
      '<p class="fine">Both devices replayed the shots and agreed on the scores, including all catches and reserved spins. JP and EXJP Chance awards go to your solo tray.</p>'+
      '<div class="buttonRow"><button class="secondary" id="done">Leave room</button><button class="action" id="again" '+(host&&!this.guestReady?'disabled':'')+'>'+(host?(this.guestReady?'Start rematch':'Waiting…'):this.ready?'Cancel ready':'Rematch')+'</button></div>',()=>this.leave());
    $('done').onclick=()=>{this.api.hide();this.leave()};
    $('again').onclick=()=>this.readyClick();
  }
  confirm(){
    if(this.mode!=='race')return;
    this.api.modal('Online duel','Leave the duel?',
      '<p>The round is still running. If you leave now, the match ends for both players without a winner.</p><div class="buttonRow"><button class="secondary" id="quit">Leave duel</button><button class="action" id="stay">Keep playing</button></div>',()=>{});
    $('stay').onclick=()=>this.api.hide();
    $('quit').onclick=()=>{this.api.hide();this.leave()};
  }
  fail(why){
    const finished=this.mode==='results';
    if(finished&&this.race){
      const a=this.race.mine.prizes,b=this.race.other.prizes;
      this.leave();
      this.api.modal('Verified duel',a===b?'A draw':a>b?'You won!':'Opponent wins',
        '<p>Your final score was <strong>'+a+' – '+b+'</strong>. Your opponent has left the room.</p><button id="soloBack" class="action">Return to solo play</button>',()=>{});
      $('soloBack').onclick=()=>this.api.hide();return;
    }
    this.leave();
    this.api.modal('Online duel','Room closed','<p class="problem">'+esc(why)+'</p><p class="fine">Your solo game was preserved.</p><div class="buttonRow"><button id="soloBack" class="secondary">Play solo</button><button id="retryNet" class="action">New connection</button></div>',()=>{});
    $('soloBack').onclick=()=>this.api.hide();
    $('retryNet').onclick=()=>this.menu();
  }
  leave(){
    this.generation++;
    clearTimeout(this.timeout);clearInterval(this.pingLoop);clearInterval(this.backup);
    const active=!!this.race;
    this.mode='closed';this.race=null;
    try{this.connection?.close()}catch{}
    try{this.peer?.destroy()}catch{}
    this.peer=this.connection=null;
    if(active)this.api.exit();
  }
}

