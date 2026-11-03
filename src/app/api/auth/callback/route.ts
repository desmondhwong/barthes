// hx generated 261102 — consume the browser-bound PKCE transaction once.
import { authConfig, finishAuthorization, seal, cookie, type AuthConfig, requestOrigin } from "@/lib/web-auth";
import { WebArena } from "@/lib/web-arena";
import { failure, WebError } from "@/lib/web-http";
export const runtime = "nodejs";
export const maxDuration = 60;
export async function GET(request: Request) {
  let config: AuthConfig;
  try { config = authConfig(); } catch (error) { return failure(error); }
  const headers = new Headers({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  headers.append("Set-Cookie", cookie("oauth", "", 0, config));
  try {
    if (requestOrigin(request) !== config.origin) throw new WebError("This callback belongs to another origin.", 400, "oauth_failed");
    const result = await finishAuthorization(request, config), user = await new WebArena(result.token).currentUser();
    headers.append("Set-Cookie", cookie("session", seal({ token: result.token, user, expires: result.expires }, "session", config.secret), Math.max(1, Math.floor((result.expires - Date.now()) / 1000)), config));
    headers.set("Location", new URL(result.next, config.origin).href);
  } catch (error) {
    const code = error instanceof WebError && ["oauth_cancelled", "oauth_expired", "not_configured"].includes(error.code) ? error.code : "oauth_failed";
    headers.set("Location", `${config.origin}/my?error=${code}`);
  }
  return new Response(null, { status: 303, headers });
}
