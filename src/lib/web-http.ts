// hx generated 261102 — bounded, non-cacheable account API responses.
export class WebError extends Error {
  constructor(message: string, readonly status = 400, readonly code = "invalid_request", readonly detail?: Record<string, unknown>, readonly retryAfter?: number) { super(message); }
}

export function json(value: unknown, status = 200, extra?: HeadersInit): Response {
  return Response.json(value, { status, headers: { "Cache-Control": "private, no-store", "Pragma": "no-cache", "X-Content-Type-Options": "nosniff", ...Object.fromEntries(new Headers(extra)) } });
}

export function failure(error: unknown): Response {
  if (error instanceof WebError) return json({ error: error.message, code: error.code, ...error.detail }, error.status, error.retryAfter ? { "Retry-After": String(error.retryAfter) } : undefined);
  return json({ error: "This request could not finish. Keep your draft and refresh before retrying.", code: "unavailable" }, 503);
}

export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new WebError("Expected a JSON object.");
  return value as Record<string, unknown>;
}

export async function readJSON(request: Request, limit = 2_100_000): Promise<Record<string, unknown>> {
  if (!/^application\/json(?:;|$)/i.test(request.headers.get("content-type") || "")) throw new WebError("Send JSON for this operation.", 415);
  if (Number(request.headers.get("content-length") || 0) > limit) throw new WebError("This request is too large.", 413, "too_large");
  const reader = request.body?.getReader();
  if (!reader) throw new WebError("The request body is missing.");
  const chunks: Uint8Array[] = []; let length = 0;
  for (;;) {
    const { value, done } = await reader.read(); if (done) break;
    length += value.byteLength;
    if (length > limit) { await reader.cancel(); throw new WebError("This request is too large.", 413, "too_large"); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return object(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes))); }
  catch (error) { if (error instanceof WebError) throw error; throw new WebError("The request is not valid JSON."); }
}

export async function boundedResponse(response: Response, limit = 8_000_000): Promise<unknown> {
  if (Number(response.headers.get("content-length") || 0) > limit) throw new WebError("The service response is too large.", 502, "upstream_response");
  const text = await response.text();
  if (Buffer.byteLength(text) > limit) throw new WebError("The service response is too large.", 502, "upstream_response");
  try { return JSON.parse(text); } catch { throw new WebError("The service returned an unreadable response.", 502, "upstream_response"); }
}
