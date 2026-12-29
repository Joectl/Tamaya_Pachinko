import {randomBytes,createHash,timingSafeEqual,X509Certificate} from 'node:crypto';
import {Buffer} from 'node:buffer';
import {verifyAuthenticationResponse,verifyRegistrationResponse} from '@simplewebauthn/server';
import {decodeAttestationObject} from '@simplewebauthn/server/helpers';
import {trusted} from './yubico-roots.mjs';
import {ADMIN_ID,issueSession} from './auth.mjs';

// Both clients perform the ceremony on this HTTPS site. Never derive the
// relying party or expected origin from a caller-supplied host or URL.
export const rpID='tamaya-pachinko-jackpots.pithypassionflower8.chatgpt.site';
const expectedOrigin='https://'+rpID;
const digest=v=>createHash('sha256').update(v).digest('hex');
const random=()=>randomBytes(32).toString('base64url');
const query=(db,sql,...values)=>db.prepare(sql).bind(...values);
const keyRow=db=>query(db,'SELECT credential,public_key,counter FROM security_keys WHERE account=?',ADMIN_ID).first();
const denied={error:'key'},expired={error:'expiredKey'};
const ttl=180000;
const b64=b=>Buffer.from(b).toString('base64url');

function options(record,challenge){
  if(record)return {challenge,rpId:rpID,timeout:110000,userVerification:'preferred',
    allowCredentials:[{type:'public-key',id:record.credential,transports:['usb','nfc']}],hints:['security-key']};
  return {challenge,rp:{id:rpID,name:'Tamaya Pachinko'},
    user:{id:b64(Buffer.from(ADMIN_ID,'hex')),name:'Admin69',displayName:'Tamaya administrator'},
    pubKeyCredParams:[{type:'public-key',alg:-7}],timeout:110000,
    authenticatorSelection:{authenticatorAttachment:'cross-platform',residentKey:'discouraged',userVerification:'preferred'},
    attestation:'direct',hints:['security-key']};
}
export async function beginKey(db,desktop,activation,config){
  const record=await keyRow(db);
  if(!record&&(!desktop||typeof activation!=='string'||!/^[a-f0-9]{64}$/.test(activation)||
     !/^[a-f0-9]{64}$/.test(config?.activation)||!timingSafeEqual(Buffer.from(digest(activation)),Buffer.from(config.activation))))
    return {error:'setupRequired'};
  const flow=random(),challenge=random();
  const code=desktop?randomBytes(8).toString('hex').toUpperCase():null;
  const kind=!record?'enroll':desktop?'desktop':'browser';
  await db.batch([
    query(db,'DELETE FROM key_checks WHERE expires<=?',Date.now()),
    query(db,'INSERT INTO key_checks (id,code,challenge,kind,expires) VALUES (?,?,?,?,?)',
      digest(flow),code?digest(code):null,challenge,kind,Date.now()+ttl),
  ]);
  return {keyRequired:true,flow,kind,...(desktop?{code}:{options:options(record,challenge)})};
}

function clientChecks(credential){
  const json=JSON.parse(Buffer.from(credential.response.clientDataJSON,'base64url').toString());
  return !json.crossOrigin&&!json.topOrigin&&json.origin===expectedOrigin;
}
function yubicoAttestation(credential){
  // Require full packed or U2F attestation, never an anonymous or self
  // attestation. Only manufacturer-pinned issuers for the FIDO product
  // family are accepted. The library also verifies the attestation signature.
  const att=decodeAttestationObject(Buffer.from(credential.response.attestationObject,'base64url'));
  if(!['packed','fido-u2f'].includes(att.get('fmt')))return false;
  const leafBytes=att.get('attStmt')?.get('x5c')?.[0];
  if(!leafBytes)return false;
  const leaf=new X509Certificate(leafBytes);
  const valid=cert=>Date.parse(cert.validFrom)<=Date.now()&&Date.parse(cert.validTo)>=Date.now();
  return !leaf.ca&&valid(leaf)&&trusted.some(pem=>{
    const signer=new X509Certificate(pem);
    return signer.ca&&valid(signer)&&leaf.checkIssued(signer)&&leaf.verify(signer.publicKey);
  });
}
async function verify(db,check,response){
  if(!response||response.type!=='public-key'||!clientChecks(response))return false;
  const record=await keyRow(db);
  const req={response,expectedChallenge:check.challenge,expectedOrigin,expectedRPID:rpID,requireUserVerification:false};
  if(check.kind==='enroll'){
    if(record||!yubicoAttestation(response))return false;
    const {verified,registrationInfo:info}=await verifyRegistrationResponse({...req,requireUserPresence:true,supportedAlgorithmIDs:[-7]});
    if(!verified||info.credentialDeviceType!=='singleDevice'||info.credentialBackedUp||
       info.credential.id!==response.id)return false;
    const c=info.credential;
    const inserted=await query(db,'INSERT OR IGNORE INTO security_keys (account,credential,public_key,counter,registered) VALUES (?,?,?,?,?)',
      ADMIN_ID,c.id,b64(c.publicKey),c.counter,Date.now()).run();
    return inserted.meta.changes===1;
  }
  if(!record||record.credential!==response.id)return false;
  const {verified,authenticationInfo:info}=await verifyAuthenticationResponse({...req,credential:{
    id:record.credential,publicKey:new Uint8Array(Buffer.from(record.public_key,'base64url')),counter:record.counter
  }});
  if(!verified||info.credentialDeviceType!=='singleDevice'||info.credentialBackedUp)return false;
  const updated=await query(db,'UPDATE security_keys SET counter=? WHERE account=? AND credential=? AND counter=?',
    info.newCounter,ADMIN_ID,record.credential,record.counter).run();
  return updated.meta.changes===1;
}
export async function keyStep(db,m,desktop){
  const now=Date.now();
  if(desktop){
    // A browser may approve a PC but cannot redeem its private ticket.
    if(m.action!=='keyClaim'||!isFlow(m.flow))return denied;
    const id=digest(m.flow);
    const claimed=await query(db,"DELETE FROM key_checks WHERE id=? AND kind IN ('enroll','desktop') AND verified=1 AND expires>? RETURNING id",id,now).first();
    if(claimed)return issueSession(db,ADMIN_ID,true);
    const waiting=await query(db,"SELECT id FROM key_checks WHERE id=? AND kind!='browser' AND expires>? AND verified IN (0,2)",id,now).first();
    return waiting?{waiting:true}:expired;
  }
  if(m.action==='keyOptions'){
    if(typeof m.code!=='string'||!/^[A-F0-9]{16}$/.test(m.code))return denied;
    const row=await query(db,'SELECT * FROM key_checks WHERE code=? AND verified=0 AND expires>?',digest(m.code),now).first();
    if(!row||row.kind==='browser')return expired;
    const record=await keyRow(db);
    if((row.kind==='enroll')!==!record)return expired;
    return {kind:row.kind,options:options(record,row.challenge)};
  }
  if(m.action!=='keyVerify')return denied;
  const direct=isFlow(m.flow);
  if(!direct&&(typeof m.code!=='string'||!/^[A-F0-9]{16}$/.test(m.code)))return denied;
  const condition=direct?"id=? AND kind='browser'":"code=? AND kind IN ('enroll','desktop')";
  // Claim before signature verification. A bad answer spends the challenge.
  const check=await query(db,'UPDATE key_checks SET verified=2 WHERE '+condition+' AND expires>? AND verified=0 RETURNING *',
    digest(direct?m.flow:m.code),now).first();
  if(!check)return expired;
  let ok=false;
  try{ok=await verify(db,check,m.credential)}catch{ok=false}
  if(!ok||check.expires<=Date.now()){
    await query(db,'DELETE FROM key_checks WHERE id=?',check.id).run();
    return denied;
  }
  if(direct){
    await query(db,'DELETE FROM key_checks WHERE id=?',check.id).run();
    return issueSession(db,ADMIN_ID,false);
  }
  const result=await query(db,'UPDATE key_checks SET verified=1,code=NULL WHERE id=? AND verified=2 AND expires>?',check.id,Date.now()).run();
  return result.meta.changes===1?{approved:true}:expired;
}
function isFlow(s){return typeof s==='string'&&/^[A-Za-z0-9_-]{43}$/.test(s)}
