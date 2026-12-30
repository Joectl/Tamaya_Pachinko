import {hostedPool} from './pool-config.mjs';

export const desktop=location.hostname==='tamaya.invalid'&&!!window.chrome?.webview;
export const bridge=desktop?window.chrome.webview:null;
const path=desktop?new URL('/api/player',hostedPool).href:'/api/player';
const run=crypto.randomUUID();
let backoff=0;
let auth='',revision=0,lease=0,timer=null,live=false,busy=false,closing=false;
let pending=null,retry=null,readState=null,receive=null,stop=null,finish=null,heartbeat=0;
const post=async (data,keepalive=false)=>{
  const response=await fetch(path,{
    method:'POST',credentials:desktop?'omit':'same-origin',cache:'no-store',redirect:'error',
    headers:{'Content-Type':desktop?'text/plain;charset=UTF-8':'application/json'},
    body:JSON.stringify(desktop?{...data,device:auth}:data),referrerPolicy:'no-referrer',
    signal:AbortSignal.timeout(7500),keepalive
  });
  const res=await response.json();
  if(!response.ok&&!res.error)throw Error('Account service unavailable');
  return res;
};
function announce(){
  const item=document.getElementById('syncLabel');
  if(!item)return;
  const waiting=!!(pending||retry||busy);
  item.textContent=retry?'Reconnecting…':waiting?'Saving…':'Saved online';
  item.classList.toggle('waiting',waiting);
}
function lock(reason){
  if(!live)return;
  clearInterval(timer);live=false;
  stop?.(reason);finish?.(false);
}
function handle(data){
  if(data.error){
    if(!['busy','unavailable','slow'].includes(data.error))lock(data.error);
    else backoff=Date.now()+1500;
    return false;
  }
  lease=Date.now()+21000;
  return true;
}
async function pump(){
  if(!live||busy||!readState)return;
  const now=Date.now();
  if(now>lease){lock('offline');return}
  if(now<backoff||(!pending&&!retry&&now<heartbeat))return;
  busy=true;
  try{
    const packet=retry||(pending?{action:'save',ticket:crypto.randomUUID(),revision,run,save:readState(),end:closing}:null);
    if(packet&&!retry)pending=null;
    if(packet)retry=packet;
    const data=await post(packet||{action:'ping',run},!!packet&&JSON.stringify(packet).length<59000);
    if(!live||!handle(data))return;
    heartbeat=Date.now()+8200;
    if(!packet&&data.sync)schedule();
    if(packet){
      if(data.ticket!==packet.ticket||data.revision!==revision+1){lock('stale');return}
      revision=data.revision;
      retry=null;
      receive(data);
      if(packet.end){clearInterval(timer);live=false;finish?.(true);return}
    }
  }catch{
    heartbeat=0;backoff=Date.now()+1200;
  }finally{
    busy=false;announce();
    if(live&&closing&&!retry&&pending&&Date.now()>=backoff)queueMicrotask(pump);
  }
}
function schedule(){
  if(!live||closing)return;
  pending=true;announce();
}
function end(){
  if(!live)return Promise.resolve(false);
  if(closing)return Promise.resolve(false);
  closing=true;pending=true;
  return new Promise(resolve=>{finish=resolve;pump()});
}
export const player={
  info:null,initial:null,api:post,desktop,
  rooms(data){return post({...data,action:'rooms',run},data.op==='hide')},
  setToken(value){auth=value},
  async start(initial,takeover){
    const data=await post({action:'start',initial,takeover,run});
    if(!data.error&&data.save){
      this.initial=data.save;this.scoreTag=data.scoreTag;this.matchRecords=data.matchRecords;
      revision=data.revision;live=true;lease=Date.now()+21000;heartbeat=Date.now()+7500;
    }
    return data;
  },
  bind(snapshot,apply,block){
    readState=snapshot;receive=apply;stop=block;
    timer=setInterval(pump,280);
    if(this.initial.account.pending)schedule();
    addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
    addEventListener('pagehide',()=>{
      if(!live||closing)return;
      // A write in progress already has keepalive. Never send two revisions
      // concurrently or replay a draw after a tab has been closed.
      if(!busy&&!retry)end();
    });
    document.addEventListener('visibilitychange',()=>{
      if(!live)return;
      if(document.hidden){schedule();pump()}
      else{heartbeat=0;pump()}
    });
    addEventListener('online',()=>{heartbeat=0;pump()});
    addEventListener('offline',()=>{if(live)lock('offline')});
  },
  get live(){return live},
  get expired(){return live&&!closing&&Date.now()>=lease},
  get active(){return live&&!closing&&Date.now()<lease},
  schedule,end,announce,lock
};
