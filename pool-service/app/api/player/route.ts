import { env } from "cloudflare:workers";
import { authenticate, provisionAdmin, resolveSession, logout } from "../../../lib/auth.mjs";
import { beginKey, keyStep } from "../../../lib/keys.mjs";
import { handleAdmin } from "../../../lib/admin.mjs";
import { handlePlayer } from "../../../lib/player.mjs";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const desktop = origin === "https://tamaya.invalid";
  const headers = new Headers({"Cache-Control":"private, no-store", "Vary":"Cookie, Origin", "X-Content-Type-Options":"nosniff"});
  const respond = (value: object, status = 200) => Response.json(value, {status, headers});
  if (desktop) headers.set("Access-Control-Allow-Origin", origin);
  else if (origin !== new URL(request.url).origin ||
           request.headers.get("content-type")?.split(";")[0] !== "application/json")
    return respond({error:"origin"}, 403);
  if (!request.body || Number(request.headers.get("content-length")) > 131072) return respond({error:"size"},413);
  const reader = request.body.getReader();
  let input;
  try {
    const data = new TextDecoder();
    let text = "", size = 0;
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      if ((size += value.byteLength) > 131072) {
        await reader.cancel();
        return respond({error:"size"},413);
      }
      text += data.decode(value, {stream:true});
    }
    input = JSON.parse(text + data.decode());
    if (!input || typeof input.action !== "string") throw Error();
  } catch { return respond({error:"invalid"},400); }
  let stage='database';
  try {
    if (!env.DB) return respond({error:"unavailable"},503);
    const local = ["localhost","127.0.0.1"].includes(new URL(request.url).hostname);
    const name = local ? "tamaya-preview" : "__Host-tamaya";
    function cookie(value:string, seconds=604800) {
      headers.append("Set-Cookie",name+"="+value+"; Path=/; HttpOnly; SameSite=Strict; Max-Age="+(value?seconds:0)+(local?"":"; Secure"));
    }
    if (["keyOptions","keyClaim","keyVerify"].includes(input.action)) {
      stage="security key";
      const checked = await keyStep(env.DB,input,desktop);
      if (checked.token && !desktop) {
        cookie(checked.token,3600);
        return respond({ok:true});
      }
      return respond(checked,checked.error?403:200);
    }
    if (input.action==="login" || input.action==="register") {
      stage='credentials';
      let config=null;
      if (input.action==="login" && typeof input.username==="string" && input.username.toLowerCase()==="admin69") {
        const seed=(env as unknown as {TAMAYA_ADMIN69?:string}).TAMAYA_ADMIN69;
        if (seed) {
          config=JSON.parse(seed);
          if (!await provisionAdmin(env.DB,config)) return respond({error:"unavailable"},503);
        }
      }
      const logged = await authenticate(env.DB,input,desktop,request.headers.get("cf-connecting-ip") || "");
      if (logged.needsKey) {
        stage="security key";
        const check=await beginKey(env.DB,desktop,input.activation,config);
        return respond(check,check.error?403:200);
      }
      if (!logged.token) return respond(logged, logged.error==="unavailable"?503:logged.error==="limited"?429:400);
      if (desktop) return respond({token:logged.token});
      cookie(logged.token);
      return respond({ok:true});
    }
    const token=desktop ? input.device : request.headers.get("cookie")?.split(/;\s*/).find(s=>s.startsWith(name+"="))?.slice(name.length+1);
    stage='session';
    const auth=await resolveSession(env.DB,token,desktop);
    if (!auth) return respond({error:"login"},401);
    if (input.action==="logout") {
      await logout(env.DB,auth);
      if (!desktop) cookie("");
      return respond({ok:true});
    }
    if(input.action==="admin"){
      stage='admin';
      const result=await handleAdmin(env.DB,input,auth);
      return respond(result,result.error==="forbidden"?403:result.error==="invalid"?400:result.error?409:200);
    }
    stage='save';
    const result=await handlePlayer(env.DB,input,auth);
    if (result.error) return respond(result, result.error==="login"?401:result.error==="invalid"?400:result.error==="busy"?503:409);
    return respond(result);
  } catch {
    console.error('Tamaya account request failed at '+stage);
    return respond({error:"unavailable"},503);
  }
}
