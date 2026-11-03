// hx generated 261102 — server-only Are.na OAuth and authenticated encrypted cookies.
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { WebError, boundedResponse, object } from "./web-http";

export type WebUser = { id: string; name: string; slug: string };
export type WebSession = { token: string; user: WebUser; expires: number };
export type AuthConfig = { clientId: string; secret: string; origin: string; clientSecret?: string };
type Pending = { state: string; verifier: string; next: string; created: number };
export const SESSION_SECONDS = 7 * 24 * 60 * 60;
export const AUTH_SECONDS = 10 * 60;

export function authConfig(env: NodeJS.ProcessEnv = process.env): AuthConfig {
  const clientId = env.ARENA_CLIENT_ID || "", secret = env.BARTHES_SESSION_SECRET || "", origin = env.BARTHES_APP_ORIGIN || "";
  let url: URL;
  try { url = new URL(origin); } catch { throw new WebError("Are.na sign-in is not configured yet.", 503, "not_configured"); }
  const local = env.NODE_ENV !== "production" && ["localhost", "127.0.0.1"].includes(url.hostname);
  if (!clientId || secret.length < 32 || (url.protocol !== "https:" && !(local && url.protocol === "http:")) || url.origin !== origin || url.username || url.password) throw new WebError("Are.na sign-in is not configured yet.", 503, "not_configured");
  return { clientId, secret, origin, ...(env.ARENA_CLIENT_SECRET ? { clientSecret: env.ARENA_CLIENT_SECRET } : {}) };
}

export function seal(value: unknown, purpose: string, secret: string): string {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", createHash("sha256").update(secret).digest(), iv);
  cipher.setAAD(Buffer.from(`barthes:1:${purpose}`));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}

export function unseal(value: string, purpose: string, secret: string): unknown | null {
  try {
    if (!/^[A-Za-z0-9_-]{40,4000}$/.test(value)) return null;
    const bytes = Buffer.from(value, "base64url"), decipher = createDecipheriv("aes-256-gcm", createHash("sha256").update(secret).digest(), bytes.subarray(0, 12));
    decipher.setAAD(Buffer.from(`barthes:1:${purpose}`)); decipher.setAuthTag(bytes.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8"));
  } catch { return null; }
}

export function cookieName(kind: "session" | "oauth", config: AuthConfig): string { return `${config.origin.startsWith("https:") ? "__Host-" : ""}barthes_${kind}`; }
export function cookieValue(request: Request, name: string): string {
  return request.headers.get("cookie")?.split(";").map(x => x.trim()).find(x => x.startsWith(`${name}=`))?.slice(name.length + 1) || "";
}
export function cookie(kind: "session" | "oauth", value: string, maxAge: number, config: AuthConfig): string {
  if (value.length > 3800) throw new WebError("The sign-in credential exceeds the supported session size.", 502, "oauth_failed");
  return `${cookieName(kind, config)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${config.origin.startsWith("https:") ? "; Secure" : ""}`;
}

export function readSession(request: Request, config = authConfig(), now = Date.now()): WebSession | null {
  const value = unseal(cookieValue(request, cookieName("session", config)), "session", config.secret) as WebSession | null;
  if (!value || typeof value.token !== "string" || !value.token || value.token.length > 2048 || !value.user || !/^[1-9]\d{0,18}$/.test(value.user.id) || typeof value.user.name !== "string" || typeof value.user.slug !== "string" || !Number.isFinite(value.expires) || value.expires <= now || value.expires > now + SESSION_SECONDS * 1000 + 60_000) return null;
  return value;
}

export function requireSession(request: Request, config = authConfig()): WebSession {
  const session = readSession(request, config);
  if (!session) throw new WebError("Sign in with Are.na to continue.", 401, "unauthenticated");
  return session;
}

/** Bind a request to the account whose drafts are visible in this tab, not only to its shared cookie. */
export function requireAccountSession(request: Request, config = authConfig()): WebSession {
  const session = requireSession(request, config);
  if (request.headers.get("x-barthes-account") !== session.user.id) throw new WebError("The signed-in account changed in another tab. Your browser drafts are preserved. Reload to continue with the current account.", 409, "account_changed");
  return session;
}

/** Next may build request.url with its listener hostname; Host retains the requested authority. */
export function requestOrigin(request: Request): string | null {
  const url = new URL(request.url), host = request.headers.get("host");
  if (!["http:", "https:"].includes(url.protocol)) return null;
  if (host === null) return url.origin;
  // Do not use Forwarded or X-Forwarded-Host as an authority supplied by a client.
  if (host.length > 260 || !/^[A-Za-z0-9.-]+(?::\d{1,5})?$/.test(host)) return null;
  try { return new URL(`${url.protocol}//${host}`).origin; } catch { return null; }
}

export function requireOrigin(request: Request, config = authConfig()): void {
  if (request.headers.get("origin") !== config.origin || requestOrigin(request) !== config.origin || request.headers.get("sec-fetch-site") === "cross-site") throw new WebError("This action must be sent from the Barthes app.", 403, "origin_mismatch");
}

export function safeNext(value: string | null): string {
  return value && /^\/(?:my|workspace\/[a-zA-Z0-9][a-zA-Z0-9-]{0,150})(?:\?[A-Za-z0-9=&%._~-]*)?$/.test(value) ? value : "/my";
}

export function startAuthorization(config: AuthConfig, next: string | null, now = Date.now()): { url: string; pending: Pending } {
  const pending = { state: randomBytes(32).toString("base64url"), verifier: randomBytes(48).toString("base64url"), next: safeNext(next), created: now };
  const url = new URL("https://www.are.na/oauth/authorize");
  url.search = new URLSearchParams({ client_id: config.clientId, redirect_uri: `${config.origin}/api/auth/callback`, response_type: "code", scope: "write", state: pending.state, code_challenge: createHash("sha256").update(pending.verifier).digest("base64url"), code_challenge_method: "S256" }).toString();
  return { url: url.href, pending };
}

export async function finishAuthorization(request: Request, config: AuthConfig, fetcher: typeof fetch = fetch, now = Date.now()): Promise<{ token: string; next: string; expires: number }> {
  const pending = unseal(cookieValue(request, cookieName("oauth", config)), "oauth", config.secret) as Pending | null, query = new URL(request.url).searchParams;
  const state = query.get("state") || "";
  if (!pending || typeof pending.state !== "string" || state.length !== pending.state.length || !timingSafeEqual(Buffer.from(state), Buffer.from(pending.state)) || !/^[A-Za-z0-9_-]{64}$/.test(pending.verifier) || !Number.isFinite(pending.created) || pending.created > now || now - pending.created > AUTH_SECONDS * 1000) throw new WebError("This sign-in request expired. Please try again.", 400, "oauth_expired");
  if (query.has("error")) throw new WebError("Are.na sign-in was cancelled.", 400, "oauth_cancelled");
  const code = query.get("code");
  if (!code || code.length > 2048) throw new WebError("Are.na did not return a valid sign-in code.", 400, "oauth_failed");
  let response: Response;
  try {
    response = await fetcher("https://api.are.na/v3/oauth/token", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ grant_type: "authorization_code", client_id: config.clientId, redirect_uri: `${config.origin}/api/auth/callback`, code, code_verifier: pending.verifier, ...(config.clientSecret ? { client_secret: config.clientSecret } : {}) }), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20_000) });
  } catch { throw new WebError("Are.na could not finish sign-in. Please try again.", 503, "oauth_failed"); }
  if (!response.ok) throw new WebError("Are.na rejected this sign-in. Please try again.", 400, "oauth_failed");
  const payload = object(await boundedResponse(response, 32_000));
  if (typeof payload.access_token !== "string" || !payload.access_token || payload.access_token.length > 2048 || String(payload.token_type).toLowerCase() !== "bearer" || typeof payload.scope !== "string" || !payload.scope.split(/\s+/).includes("write")) throw new WebError("Are.na did not grant the access needed to publish.", 400, "oauth_failed");
  const seconds = typeof payload.expires_in === "number" && payload.expires_in > 0 ? Math.min(payload.expires_in, SESSION_SECONDS) : SESSION_SECONDS;
  return { token: payload.access_token, next: safeNext(pending.next), expires: now + seconds * 1000 };
}
