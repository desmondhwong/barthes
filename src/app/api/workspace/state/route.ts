// hx generated 261102 — proxy private account drafts without exposing Are.na tokens.
import { requireOrigin, requireAccountSession } from "@/lib/web-auth";
import { failure, json, readJSON, WebError, object } from "@/lib/web-http";
import { workspaceStore } from "@/lib/web-store";
export const runtime = "nodejs";
export async function GET(request: Request) {
  try { return json(await workspaceStore(requireAccountSession(request).token, "GET")); }
  catch (error) { return failure(error); }
}
export async function PUT(request: Request) {
  try {
    requireOrigin(request); const session = requireAccountSession(request), body = await readJSON(request);
    if (!Number.isSafeInteger(body.revision) || Number(body.revision) < 0) throw new WebError("The saved workspace revision is missing.");
    object(body.state);
    return json(await workspaceStore(session.token, "PUT", { state: body.state, revision: body.revision }));
  } catch (error) { return failure(error); }
}
