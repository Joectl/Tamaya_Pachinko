// The optional local hall keeps its own users and never receives public credentials automatically.
import {authenticate,resolveSession,logout} from '../pool-service/lib/auth.mjs';
import {handlePlayer} from '../pool-service/lib/player.mjs';
export async function accountRequest(db,req,res,external){
  const reply=(data,status=200)=>{
    res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'private, no-store'});
    res.end(JSON.stringify(data));
  };
  const origin=req.headers.origin,local='http://'+req.headers.host;
  const allowed=origin&&((origin===local&&/^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(local))||
    origin===external&&external.startsWith('https://'));
  if(!allowed||req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json'))return reply({error:'origin'},403);
  const name='tamaya-hall-'+req.socket.localPort;
  const cookie=token=>res.setHeader('Set-Cookie',name+'='+token+'; HttpOnly; Path=/; SameSite=Strict; Max-Age='+(token?604800:0)+(origin.startsWith('https:')?'; Secure':''));
  let input;
  try{
    const chunks=[];let bytes=0;
    for await(const chunk of req){
      bytes+=chunk.length;
      if(bytes>131072)return reply({error:'size'},413);
      chunks.push(chunk);
    }
    input=JSON.parse(Buffer.concat(chunks).toString());
    if(typeof input?.action!=='string')throw Error();
  }catch{return reply({error:'invalid'},400)}
  if(['login','register'].includes(input.action)){
    const data=await authenticate(db,input,false,req.socket.remoteAddress);
    if(!data.token)return reply(data,400);
    cookie(data.token);return reply({ok:true});
  }
  const token=req.headers.cookie?.split(/;\s*/).find(s=>s.startsWith(name+'='))?.slice(name.length+1);
  const auth=await resolveSession(db,token,false);
  if(!auth)return reply({error:'login'},401);
  if(input.action==='logout'){await logout(db,auth);cookie('');return reply({ok:true})}
  const result=await handlePlayer(db,input,auth);
  return reply(result,result.error?409:200);
}
