import {player,desktop,bridge} from './session.mjs';
import {available,useKey} from './key-client.mjs';
import {basePool} from './progressive.mjs';
const $=id=>document.getElementById(id);
const entry=$('entry'),options=$('entryOptions');
const legacyKey='tamaya.cabinets.2';
let greeted=false;
function screen(title,detail,html=''){
  if($('sheet')?.open)$('sheet').close();
  $('game').inert=true;$('game').hidden=true;
  $('boot').hidden=true;
  $('entryHall').hidden=desktop;
  entry.scrollTop=0;
  $('entryTitle').textContent=title;$('entryDetail').textContent=detail;
  document.title=title+' • Tamaya Pachinko';
  options.innerHTML=html;
  entry.hidden=false;
  $('entryMessage').textContent='';
  if(!greeted){greeted=true;bridge?.postMessage('ready')}
}
function showError(text){$('entryMessage').textContent=text}
function button(id,title,kind='goldButton'){
  return '<button id="'+id+'" class="'+kind+'">'+title+'</button>';
}
function action(id,handler){
  const node=$(id);
  if(!node)return;
  node.onclick=async()=>{
    node.disabled=true;
    try{await handler()}catch{showError('Could not connect. Check your connection and try again.')}
    finally{node.disabled=false}
  };
}
function clearDevice(){
  bridge?.postMessage('forget-link');
  player.setToken('');
}
async function logout(){
  const res=await player.api({action:'logout'});
  if(res.error&&res.error!=='login')throw Error();
  if(desktop){clearDevice();location.reload()}
  else location.replace('/login');
}
function setupProof(){
  return new Promise(resolve=>{
    const finish=value=>{
      clearTimeout(timer);
      bridge.removeEventListener('message',receive);
      resolve(value);
    };
    function receive(ev){
      if(typeof ev.data==='string'&&ev.data.startsWith('setup:'))finish(ev.data.slice(6));
    }
    const timer=setTimeout(()=>finish(''),3500);
    bridge.addEventListener('message',receive);
    bridge.postMessage('read-setup');
  });
}
function securityPrompt(check){
  const ctrl=new AbortController();
  const cancel=button('cancelKey','Back to sign in','lightAction');
  const expired=()=>signin(false,'Verification expired. Sign in again for a new prompt.');
  if(desktop){
    const enroll=check.kind==='enroll';
    screen(enroll?'Register your YubiKey':'Verify with YubiKey',
      (enroll?'Use the YubiKey you use for ChatGPT. ':'')+'Open the verification page and enter this code within three minutes. Keep this window open.',
      '<code class="pairCode" id="pairCode"></code>'+button('openKey','Open verification page')+
      '<p class="note">Keep the code private. Waiting for your key…</p>'+cancel);
    $('pairCode').textContent=check.code.match(/.{4}/g).join(' ');
    action('openKey',()=>bridge.postMessage('verify-key'));
    const end=Date.now()+180000;
    const poll=async()=>{
      if(ctrl.signal.aborted)return;
      if(Date.now()>=end){expired();return}
      let res;
      try{res=await player.api({action:'keyClaim',flow:check.flow})}catch{}
      if(ctrl.signal.aborted)return;
      if(res?.token){
        // Admin access is held in memory only, never in Credential Manager.
        player.setToken(res.token);
        screen('Verified','Opening your saved game…');
        try{await load(true)}catch{reconnect('offline')}
      }else if(res?.error==='expiredKey'||res?.error==='key')expired();
      else setTimeout(poll,2500);
    };
    setTimeout(poll,2500);
  }else{
    screen('Verify with YubiKey','Insert your registered YubiKey. Select Security key, then touch it when prompted.',
      button('touchKey','Use YubiKey')+cancel);
    if(!available()){
      $('touchKey').disabled=true;
      showError('Open Tamaya directly in a browser that supports security keys.');
    }
    action('touchKey',async()=>{
      showError('');
      let credential;
      try{credential=await useKey(check.options,false,ctrl.signal)}
      catch{if(!ctrl.signal.aborted)showError('Verification cancelled or unavailable. Check your key and try again.');return}
      if(ctrl.signal.aborted)return;
      $('cancelKey').disabled=true;
      try{
        const res=await player.api({action:'keyVerify',flow:check.flow,credential});
        if(res.ok)await load(true);
        else if(res.error==='expiredKey')expired();
        else signin(false,'Could not verify this YubiKey. Sign in again with the registered key.');
      }catch{reconnect('offline')}
    });
  }
  $('cancelKey').onclick=()=>{ctrl.abort();signin()};
}
function signin(register=false,notice=''){
  if(desktop)clearDevice();
  screen(register?'Create account':'Sign in to play',
    register?'Use 6–20 characters for each field.':
      'Your ball balance and records sync across Windows and the web.',
    '<form id="entryForm" novalidate method="post">'+
    '<label>Username<input id="userName" name="username" required autocomplete="username" spellcheck="false" autocapitalize="none" placeholder="6–20 characters"></label>'+
    '<label for="passWord">Password</label><div class="secretField"><input id="passWord" name="password" type="password" required autocomplete="'+(register?'new-password':'current-password')+'" placeholder="6–20 characters">'+
    '<button id="revealSecret" type="button" aria-label="Show password">Show</button></div>'+
    (register?'<label>Confirm password<input id="repeatSecret" name="confirm" type="password" required autocomplete="new-password" placeholder="Repeat password"></label>':'')+
    '<button class="goldButton" id="authenticate" type="submit">'+(register?'Create account':'Sign in')+'</button></form>'+
    '<p class="swap">'+(register?'Already have an account?':'New to Tamaya?')+button('swapLogin',register?'Sign in':'Create account','lightAction')+'</p>'+
    (register?'<p class="note"><span class="steelBalls" aria-hidden="true"><i></i><i></i><i></i></span>Start with 1,000 virtual balls</p>':''));
  const user=$('userName'),pass=$('passWord'),submit=$('authenticate');
  showError(notice);
  $('revealSecret').onclick=()=>{
    const show=pass.type==='password';
    pass.type=show?'text':'password';
    $('revealSecret').textContent=show?'Hide':'Show';
    $('revealSecret').setAttribute('aria-label',show?'Hide password':'Show password');
  };
  $('swapLogin').onclick=()=>{const n=user.value;signin(!register);$('userName').value=n};
  $('entryForm').onsubmit=async event=>{
    event.preventDefault();
    if(submit.disabled)return;
    const username=user.value.normalize('NFC'),password=pass.value;
    const valid=v=>Array.from(v).length>=6&&Array.from(v).length<=20;
    if(!valid(username)||username!==username.trim()||/[\p{Cf}\p{Cs}]/u.test(username)){
      showError('Use 6–20 characters for the username, with no spaces at either end.');user.focus();return;
    }
    if(!valid(password)){showError('Use 6–20 characters for the password.');pass.focus();return}
    if(register&&password!==$('repeatSecret').value){showError('The passwords do not match.');$('repeatSecret').focus();return}
    showError('');submit.disabled=true;$('swapLogin').disabled=true;
    try{
      const request={action:register?'register':'login',username,password};
      let result=await player.api(request);
      if(desktop&&!register&&username.toLowerCase()==='admin69'&&result.error==='setupRequired'){
        const activation=await setupProof();
        if(activation)result=await player.api({...request,activation});
      }
      if(result.error){
        const errors={setupRequired:'First register your YubiKey in Tamaya 1.8 on the original Windows profile.',taken:'This username is already taken.',credentials:'Incorrect username or password.',
          length:'Both fields must be 6–20 characters.',limited:'Too many attempts. Try again in two minutes.'};
        showError(errors[result.error]||'Could not connect. Please try again.');return;
      }
      pass.value='';
      if(register)$('repeatSecret').value='';
      if(result.keyRequired){securityPrompt(result);return}
      if(desktop){
        if(!result.token)throw Error();
        player.setToken(result.token);bridge.postMessage('remember:'+result.token);
      }
      await load(true);
    }catch{showError('Could not connect. Check your connection and try again.')}
    finally{submit.disabled=false;if($('swapLogin'))$('swapLogin').disabled=false}
  };
}
function oldProgress(){
  try{
    if(localStorage.getItem('tamaya.imported.1'))return null;
    const data=JSON.parse(localStorage.getItem(legacyKey));
    if(data?.version===2&&data.cabinets?.length===4&&data.returns?.length===4&&
       (data.wallet!==1000||data.cabinets.some(c=>c.shots>0)))return data;
  }catch{}
  return null;
}
async function initial(existing){
  const [{Simulation},{strategies}]=await Promise.all([import('./sim.mjs'),import('./strategy.mjs')]);
  const empty={pool:basePool(),pending:'',size:0,seq:0,token:'',progress:0,chances:0,jpWins:0,exWins:0,earned:0,history:[]};
  if(existing){
    existing.account={...empty,...existing.account,token:'',seq:0,size:0,pending:''};
    return existing;
  }
  return {version:2,wallet:1000,index:0,powers:strategies.map(p=>p.power),
    cabinets:strategies.map((_,i)=>new Simulation(i,crypto.getRandomValues(new Uint32Array(1))[0]).save()),
    returns:strategies.map(()=>({shots:0,regular:0,chances:0})),account:empty};
}
function reconnect(reason){
  const offline=reason==='offline';
  screen(reason==='stale'?'Game moved':offline?'Connection lost':reason==='login'?'Sign in again':'Play paused',
    reason==='stale'?'Your account is playing in another window. This game has stopped.':
    offline?'Reconnect to resume from your last online save.':reason==='login'?'Your session has ended. Sign in to resume.':'Reopen the game to load your last online save.',
    button('reconnect','Return to Tamaya'));
  action('reconnect',()=>location.reload());
}
function occupied(){
  screen('Continue here?','Your account is already open on another device or tab. Moving here stops that session and loads the latest online save.',
    button('take','Play here')+button('checkAgain','Check again','edgeButton')+
    button('exitLogin','Sign out','lightAction'));
  action('take',()=>begin(null,true));action('checkAgain',load);action('exitLogin',logout);
}
async function begin(existing=null,take=false){
  const data=await player.start(player.info.saved?null:await initial(existing),take);
  if(data.error==='occupied'){occupied();return}
  if(data.error==='login'){signin();return}
  if(data.error||!data.save){reconnect('load');return}
  if(existing){try{localStorage.setItem('tamaya.imported.1','yes')}catch{}}
  if(!desktop&&location.search)history.replaceState(null,'','/play');
  player.reconnect=reconnect;player.logout=logout;
  entry.hidden=true;options.replaceChildren();
  $('game').hidden=false;$('game').inert=false;
  $('boot').hidden=false;
  document.title='Tamaya Pachinko • Play online';
  try{await import('./game.mjs')}catch{reconnect('boot')}
}
async function load(afterLogin=false){
  const profile=await player.api({action:'info'});
  if(profile.error==='login'){signin(false,afterLogin?'Your session could not be saved. Enable cookies and try again.':'');return}
  if(!profile.player)throw Error();
  player.info=profile;
  if(profile.playing){occupied();return}
  const existing=!profile.saved&&oldProgress();
  if(existing){
    screen('Choose your save','This device has '+existing.wallet.toLocaleString('en-US')+' balls and existing records. Use them for player '+profile.player+'? This choice sets your starting balance across devices.',
      button('import','Use this device’s progress')+button('fresh','Start with 1,000 balls','edgeButton')+button('exitLogin','Sign out','lightAction'));
    action('import',()=>begin(existing));action('fresh',()=>begin());action('exitLogin',logout);
    return;
  }
  await begin();
}
async function main(){
  if(desktop){
    const token=await new Promise(resolve=>{
      bridge.addEventListener('message',ev=>{
        if(typeof ev.data==='string'&&ev.data.startsWith('link:'))resolve(ev.data.slice(5));
        if(ev.data==='save'&&!player.live)bridge.postMessage('saved');
      });
      bridge.postMessage('read-link');
    });
    if(!token){signin();return}
    player.setToken(token);
  }
  await load();
}
main().catch(()=>reconnect('offline'));
