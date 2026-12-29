import {hostedPool} from './pool-config.mjs';
import {validPool,rulesVersion} from './progressive.mjs';
const pref='tamaya.connection.v1';
const $=id=>document.getElementById(id);

// Accept a server's public root or its explicit pool endpoint. Never store
// a user name, password, query string, fragment or cross-protocol redirect.
export function endpointFor(text){
  if(typeof text!=='string'||text.length>380)return '';
  try{
    const u=new URL(text.trim());
    if(u.username||u.password||u.search||u.hash||u.hostname==='tamaya.invalid')return '';
    const local=u.hostname==='localhost'||u.hostname==='127.0.0.1';
    if(u.protocol!=='https:'&&!(local&&u.protocol==='http:'))return '';
    if(u.pathname==='/')u.pathname='/api/pool';
    return u.pathname.endsWith('/api/pool')?u.href:'';
  }catch{return ''}
}
function read(){
  try{return JSON.parse(localStorage.getItem(pref))||{}}catch{return {}}
}
function locate(){
  const desktop=location.hostname==='tamaya.invalid';
  return {mode:'server',endpoint:desktop?hostedPool:new URL('/api/pool',location.href).href,
    desktop,editable:false,local:false,suffix:''};
}
export const net=locate();

export function connectionScreen(api){
  const saved=read();
  const choices=[['community','Online hall'],['server','My server'],['practice','Practice']];
  let mode=net.mode,inFlight=0;
  const intro={
    community:hostedPool?'Every player in the online hall shares JP and EXJP across all four machines and matches. Both pots keep their totals even when everyone leaves.':'All connected players share the same two pots. One game hosts the hall. When everyone leaves, the next group starts from its latest available copy.',
    server:'Connect to a persistent Tamaya server. All players who choose the same server share its JP and EXJP, even across restarts.',
    practice:'Keep both pots on this device. Practice works without a network connection. Online matches are disabled in this mode.'
  };
  api.modal('Settings','Jackpot connection',
    '<div class="tabbar">'+choices.map(([k,t])=>'<button data-mode="'+k+'">'+t+'</button>').join('')+'</div>'+
    '<p id="modeHelp"></p>'+
    '<div id="customPool"><label class="nameForm">Server address<input id="address" type="text" maxlength="380" autocomplete="off" spellcheck="false" placeholder="https://your-server.example/api/pool"></label>'+
    '<p class="fine">Use a trusted HTTPS address. For a server running on this PC, use http://127.0.0.1:8787.</p></div>'+
    '<p class="fine" id="privacy"></p>'+
    '<div class="notice">Switching saves your game and reloads the cabinets. Each hall has its own tray, history and pending draws.</div>'+
    '<p class="problem" id="netProblem" hidden></p>'+
    '<div class="buttonRow"><button class="secondary" id="back">Back</button><button class="action" id="applyNet">Reconnect</button></div>');
  const address=$('address'),apply=$('applyNet'),error=$('netProblem');
  address.value=endpointFor(saved.url);
  const choose=k=>{
    mode=k;inFlight++;apply.disabled=false;
    for(const el of document.querySelectorAll('[data-mode]'))el.setAttribute('aria-pressed',String(el.dataset.mode===mode));
    $('modeHelp').textContent=intro[mode];
    $('customPool').hidden=mode!=='server';
    $('privacy').hidden=mode==='practice';
    $('privacy').textContent=mode==='community'&&!hostedPool?
        'The hall uses PeerJS and WebRTC. Peers can see network addresses, anonymous ball results and recent payouts.':
        'The server receives an anonymous session identifier, catches, misses and cabinet results. It does not receive your display name.';
    error.hidden=true;
    apply.textContent=mode===net.mode?'Reconnect':'Save & switch';
  };
  for(const el of document.querySelectorAll('[data-mode]'))el.onclick=()=>choose(el.dataset.mode);
  choose(mode);
  $('back').onclick=api.back;
  address.oninput=()=>{error.hidden=true;inFlight++;apply.disabled=false;apply.textContent='Save & switch'};
  apply.onclick=async()=>{
    const cur=++inFlight;
    const url=mode==='server'?endpointFor(address.value):endpointFor(saved.url);
    const problem=t=>{error.hidden=false;error.textContent=t;apply.textContent='Try again';apply.disabled=false};
    if(mode==='server'){
      if(!url){problem('Enter an HTTPS server address or a local server on this PC.');return}
      apply.disabled=true;apply.textContent='Checking…';
      try{
        const res=await fetch(url,{cache:'no-store',redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(6500)});
        const body=await res.json();
        if(res.ok&&Number.isInteger(body.v)&&body.v!==rulesVersion){
          if(cur===inFlight&&mode==='server')problem('Update the game and jackpot server to the same version.');
          return;
        }
        if(!res.ok||body.v!==rulesVersion||!validPool(body.pool))throw Error();
      }catch{
        if(cur===inFlight&&mode==='server')problem('Could not reach a compatible Tamaya pool. Check the server and try again.');
        return;
      }
      if(mode!=='server'||cur!==inFlight||!apply.isConnected||!$('sheet').open)return;
    }
    if(mode==='server'&&url===hostedPool)mode='community';
    try{localStorage.setItem(pref,JSON.stringify({mode,url}))}catch{problem('Could not save the connection on this device.');return}
    api.save();location.reload();
  };
}

