// hx generated 261102 — public session summary, never credentials.
import { authConfig, readSession } from "@/lib/web-auth";
import { WebArena } from "@/lib/web-arena";
import { failure, json, WebError } from "@/lib/web-http";
export const runtime = "nodejs";
export async function GET(request: Request) {
  try {
    const config = authConfig(), session = readSession(request, config);
    if (!session) return json({ user: null, configured: true });
    try { return json({ user: await new WebArena(session.token).currentUser(), configured: true }); }
    catch (error) { if (error instanceof WebError && error.status === 401) return json({ user: null, configured: true, error: "Your Are.na session expired. Sign in again." }); throw error; }
  } catch (error) {
    if (error instanceof WebError && error.code === "not_configured") return json({ user: null, configured: false });
    return failure(error);
  }
}
