// Disposable in-memory account and an ephemeral test authenticator.
// No hosted calls or physical authenticator required.
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,randomBytes,sign,scryptSync} from 'node:crypto';
import {createRequire} from 'node:module';
import {Store} from '../server/host.mjs';
import {schema} from '../server/files.mjs';
import {authenticate,resolveSession,ADMIN_ID,provisionAdmin,logout,issueSession} from '../pool-service/lib/auth.mjs';
import {beginKey,keyStep,rpID} from '../pool-service/lib/keys.mjs';
const {isoCBOR}=createRequire(new URL('../pool-service/package.json',import.meta.url))('@simplewebauthn/server/helpers');
const hash=v=>createHash('sha256').update(v).digest();
const rand=n=>randomBytes(n).toString('hex');
const db=new Store(':memory:',schema);
const login={username:'Admin69',password:rand(8),action:'login'};
const activation=rand(32),salt=rand(16);
const config={salt,activation:hash(activation).toString('hex'),
  verifier:scryptSync(login.password,Buffer.from(salt,'hex'),32,{N:16384,r:8,p:5}).toString('hex')};
assert.equal((await authenticate(db,{...login,username:'aDMIN69',action:'register',role:'admin'},false,'local')).error,'taken');
assert.equal(await provisionAdmin(db,null),false);
assert.equal(await provisionAdmin(db,config),true);
assert.equal(await provisionAdmin(db,{...config,verifier:rand(32)}),true);
assert.equal((await authenticate(db,{...login,password:rand(8)},false,'local')).error,'credentials');
for(const desk of [false,true])assert.deepEqual(await authenticate(db,login,desk,'local'),{needsKey:true});
assert.equal((await issueSession(db,ADMIN_ID,true)).error,'key');
const member=await authenticate(db,{...login,username:'Player01',action:'register',role:'admin'},false,'local');
assert.equal((await resolveSession(db,member.token,false)).role,'user');
assert.equal((await beginKey(db,false,activation,config)).error,'setupRequired');
assert.equal((await beginKey(db,true,rand(32),config)).error,'setupRequired');
const enroll=await beginKey(db,true,activation,config);
assert.equal(enroll.kind,'enroll');
const getOpts=code=>keyStep(db,{action:'keyOptions',code},false);
const claim=flow=>keyStep(db,{action:'keyClaim',flow},true);
const setup=await getOpts(enroll.code);
assert.equal(setup.options.rp.id,rpID);
assert.equal(setup.options.attestation,'direct');
assert.equal(setup.options.authenticatorSelection.authenticatorAttachment,'cross-platform');
assert.equal((await claim(enroll.flow)).waiting,true);
assert.equal((await keyStep(db,{action:'keyClaim',flow:enroll.flow},false)).error,'key');
const origin='https://'+rpID;
const b64=data=>Buffer.from(data).toString('base64url');
const fake={type:'public-key',response:{
  clientDataJSON:b64(JSON.stringify({type:'webauthn.create',origin,challenge:setup.options.challenge})),
  attestationObject:b64(isoCBOR.encode(new Map([['fmt','none'],['attStmt',new Map()]])))}};
assert.equal((await keyStep(db,{action:'keyVerify',code:enroll.code,credential:fake},false)).error,'key');
assert.equal((await claim(enroll.flow)).error,'expiredKey');
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM security_keys').first().n,0);

// Mock only the registration record. All subsequent challenge verification,
// signature validation and session creation use the actual production code.
const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const jwk=publicKey.export({format:'jwk'}),id=b64(randomBytes(32));
const pub=isoCBOR.encode(new Map([[1,2],[3,-7],[-1,1],[-2,Buffer.from(jwk.x,'base64url')],[-3,Buffer.from(jwk.y,'base64url')]]));
db.prepare('INSERT INTO security_keys VALUES (?,?,?,?,?)').bind(ADMIN_ID,id,b64(pub),0,Date.now()).run();
function assertion(challenge,n=1,flags=1,overrides={}){
  const client=JSON.stringify({type:'webauthn.get',origin,crossOrigin:false,challenge,...overrides});
  const bytes=Buffer.concat([hash(rpID),Buffer.from([flags,0,0,0,n])]);
  const sig=sign('sha256',Buffer.concat([bytes,hash(client)]),privateKey);
  return {type:'public-key',id,rawId:id,response:{clientDataJSON:b64(client),authenticatorData:b64(bytes),signature:b64(sig)},clientExtensionResults:{}};
}
const answer=(flow,credential)=>keyStep(db,{action:'keyVerify',flow,credential},false);
for(const [flags,overrides] of [[0,{}],[1,{origin:'https://example.com'}],[1,{crossOrigin:true}],[1,{challenge:rand(16)}],[9,{}]]){
  const req=await beginKey(db,false);
  assert.equal((await answer(req.flow,assertion(req.options.challenge,1,flags,overrides))).error,'key');
  assert.equal((await answer(req.flow,assertion(req.options.challenge))).error,'expiredKey');
}
const browser=await beginKey(db,false);
assert.equal(browser.kind,'browser');
const first=assertion(browser.options.challenge);
const web=await answer(browser.flow,first);
assert.equal(web.role,'admin');
assert.equal((await answer(browser.flow,first)).error,'expiredKey');
assert.equal((await claim(browser.flow)).error,'expiredKey');
const auth=await resolveSession(db,web.token,false);
assert.equal(auth.role,'admin');
assert.equal(auth.username,'Admin69');
assert.equal(await resolveSession(db,web.token,true),null);
const repeat=await beginKey(db,false);
assert.equal((await answer(repeat.flow,assertion(repeat.options.challenge,1))).error,'key');
const pc=await beginKey(db,true,activation,config);
assert.equal(pc.kind,'desktop');
const pcOptions=await getOpts(pc.code);
assert.equal(pcOptions.options.allowCredentials[0].id,id);
const pcResponse={action:'keyVerify',code:pc.code,credential:assertion(pcOptions.options.challenge,2)};
assert.equal((await keyStep(db,pcResponse,true)).error,'key');
assert.deepEqual(await keyStep(db,pcResponse,false),{approved:true});
assert.equal((await keyStep(db,pcResponse,false)).error,'expiredKey');
const win=await claim(pc.flow);
assert.equal((await claim(pc.flow)).error,'expiredKey');
assert.equal((await resolveSession(db,win.token,true)).role,'admin');
assert.equal(await resolveSession(db,win.token,false),null);
await logout(db,auth);
assert.equal(await resolveSession(db,web.token,false),null);
const old=await beginKey(db,true);
db.prepare('UPDATE key_checks SET expires=0').run();
assert.equal((await getOpts(old.code)).error,'expiredKey');
assert.equal((await claim(old.flow)).error,'expiredKey');
db.prepare('UPDATE players SET expires=0 WHERE id=?').bind(ADMIN_ID).run();
assert.equal(await resolveSession(db,win.token,true),null);
db.close();
console.log('Roles, enrollment lock, origin, touch, replay, expiry, browser and Windows key assertions passed.');
