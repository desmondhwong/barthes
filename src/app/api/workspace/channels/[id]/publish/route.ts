// hx generated 261102 — publish one reviewed note; each result is independently recoverable.
import { revalidateTag } from "next/cache";
import { requireOrigin, requireAccountSession } from "@/lib/web-auth";
import { WebArena } from "@/lib/web-arena";
import { failure, json, readJSON } from "@/lib/web-http";
export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireOrigin(request); const session = requireAccountSession(request), { id } = await context.params, body = await readJSON(request);
    const result = await new WebArena(session.token).publish(id, body);
    let readerRefreshPending = false;
    try { revalidateTag(`arena:${result.channelId}`, { expire: 0 }); } catch { readerRefreshPending = true; }
    return json({ ...result, ...(readerRefreshPending ? { readerRefreshPending } : {}) });
  } catch (error) { return failure(error); }
}
