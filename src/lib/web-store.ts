// hx generated 261102 — server proxy to the Are.na-authorized private draft store.
import { WebError, boundedResponse, object } from "./web-http";

export async function workspaceStore(token: string, method: "GET" | "PUT" | "POST", body?: unknown, fetcher: typeof fetch = fetch, timeoutMs = 25_000): Promise<Record<string, unknown>> {
  const origin = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!origin || !key) throw new WebError("Account draft storage is unavailable. Your browser copy is preserved.", 503, "storage_unavailable");
  let url: URL;
  try { url = new URL("/functions/v1/barthes-workspace", origin); } catch { throw new WebError("Account draft storage is unavailable.", 503, "storage_unavailable"); }
  if (url.protocol !== "https:") throw new WebError("Account draft storage is unavailable.", 503, "storage_unavailable");
  let response: Response;
  try { response = await fetcher(url, { method, headers: { apikey: key, "x-arena-token": token, "Content-Type": "application/json", Accept: "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(timeoutMs) }); }
  catch { throw new WebError("Account draft storage could not be reached. Your browser copy is preserved.", 503, "storage_unavailable"); }
  const payload = object(await boundedResponse(response, 2_200_000));
  if (!response.ok) {
    if (response.status === 409) throw new WebError("Your account has a newer saved workspace. Keep both copies before resolving.", 409, "state_conflict", { state: payload.state, revision: payload.revision });
    throw new WebError(response.status === 401 ? "Your Are.na session has expired. Sign in again." : "Account storage could not complete this request. Your browser copy is preserved.", response.status === 401 ? 401 : 503, response.status === 401 ? "unauthenticated" : "storage_unavailable");
  }
  return payload;
}
