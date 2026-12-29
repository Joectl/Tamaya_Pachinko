import { env } from "cloudflare:workers";
import { servePool } from "../../../lib/service.mjs";
export const dynamic = "force-dynamic";
async function pool(request: Request) {
  if (!env.DB) return Response.json({error:"unavailable"}, {status:503});
  return servePool(request,env.DB);
}
// Public meters are read-only. Draws are committed with the owner's save.
export { pool as GET, pool as OPTIONS };
export function POST() {
  return Response.json({ error: "login", message: "Use the signed-in game." },
    { status: 401, headers: { "Cache-Control": "no-store" } });
}

