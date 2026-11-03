// hx generated 261102 — private workspace content is never publicly cached.
import { requireAccountSession } from "@/lib/web-auth";
import { WebArena } from "@/lib/web-arena";
import { failure, json } from "@/lib/web-http";
export const runtime = "nodejs";
export const maxDuration = 60;
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try { const session = requireAccountSession(request), { id } = await context.params; return json(await new WebArena(session.token).contents(id)); }
  catch (error) { return failure(error); }
}
