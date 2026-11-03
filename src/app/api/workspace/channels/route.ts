// hx generated 261102 — channel discovery and explicit creation.
import { requireOrigin, requireAccountSession } from "@/lib/web-auth";
import { WebArena } from "@/lib/web-arena";
import { failure, json, readJSON } from "@/lib/web-http";
export const runtime = "nodejs";
export const maxDuration = 60;
export async function GET(request: Request) {
  try { const session = requireAccountSession(request); return json({ channels: await new WebArena(session.token).channels() }); }
  catch (error) { return failure(error); }
}
export async function POST(request: Request) {
  try {
    requireOrigin(request); const session = requireAccountSession(request), body = await readJSON(request, 8_000);
    return json({ channel: await new WebArena(session.token).createChannel(body.title, body.visibility) }, 201);
  } catch (error) { return failure(error); }
}
