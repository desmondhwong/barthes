// hx generated 261102 — Are.na authorization entry.
import { authConfig, startAuthorization, safeNext, seal, cookie, AUTH_SECONDS, requestOrigin } from "@/lib/web-auth";
import { failure } from "@/lib/web-http";
export const runtime = "nodejs";
export async function GET(request: Request) {
  try {
    const config = authConfig(), incoming = new URL(request.url), next = safeNext(incoming.searchParams.get("next"));
    if (requestOrigin(request) !== config.origin) return new Response(null, { status: 303, headers: { Location: `${config.origin}/api/auth/login?next=${encodeURIComponent(next)}`, "Cache-Control": "no-store" } });
    const { url, pending } = startAuthorization(config, next);
    return new Response(null, { status: 303, headers: { Location: url, "Set-Cookie": cookie("oauth", seal(pending, "oauth", config.secret), AUTH_SECONDS, config), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  } catch (error) { return failure(error); }
}
