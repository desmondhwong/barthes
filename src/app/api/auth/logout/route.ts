// hx generated 261102 — explicit origin-checked sign-out.
import { authConfig, cookie, requireOrigin, readSession, requireAccountSession } from "@/lib/web-auth";
import { failure, json } from "@/lib/web-http";
export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    const config = authConfig(); requireOrigin(request, config);
    if (readSession(request, config)) requireAccountSession(request, config);
    const response = json({ ok: true });
    response.headers.append("Set-Cookie", cookie("session", "", 0, config));
    response.headers.append("Set-Cookie", cookie("oauth", "", 0, config));
    return response;
  } catch (error) { return failure(error); }
}
