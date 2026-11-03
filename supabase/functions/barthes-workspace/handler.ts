// hx generated 261102 — private drafts; only verified Are.na identity reaches storage.
type Environment = {url: string; serviceKey: string};
const MAX_BODY = 2_100_000;
const numericId = /^[1-9]\d{0,18}$/;
const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
function json(value: unknown, status = 200): Response {
  return Response.json(value, {status, headers: {'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff'}});
}
async function readBody(request: Request): Promise<Record<string, unknown>> {
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw new Error('invalid');
  const reader = request.body?.getReader();
  if (!reader) throw new Error('invalid');
  const chunks: Uint8Array[] = []; let length = 0;
  try {
    while (true) { const next = await reader.read(); if (next.done) break; length += next.value.length;
      if (length > MAX_BODY) { await reader.cancel(); throw new Error('large'); } chunks.push(next.value); }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  const data: unknown = JSON.parse(new TextDecoder().decode(bytes));
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('invalid');
  return data as Record<string, unknown>;
}
export function workspaceHandler(environment: Environment, fetcher: typeof fetch = fetch) {
  return async (request: Request): Promise<Response> => {
    if (!['GET','PUT','POST'].includes(request.method)) return json({error:'Method not allowed.'},405);
    const token = request.headers.get('x-arena-token');
    if (!token || token.length > 8192 || /[\r\n]/.test(token)) return json({error:'Sign in with Are.na.'},401);
    if (!environment.url || !environment.serviceKey) return json({error:'Account storage is unavailable.'},503);
    try {
      const identity = await fetcher('https://api.are.na/v3/me', {headers:{Authorization:`Bearer ${token}`,Accept:'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10_000)});
      if (!identity.ok) return json({error:identity.status === 401 ? 'Reconnect Are.na.' : 'Are.na could not verify this account.'}, identity.status === 401 ? 401 : 503);
      const user = await identity.json() as {id?: unknown}; const userId = String(user.id);
      if (!numericId.test(userId)) return json({error:'Are.na returned an invalid account.'},502);
      const database = async (path: string, method = 'GET', body?: unknown) => {
        const response = await fetcher(`${environment.url}/rest/v1/${path}`, {method,headers:{apikey:environment.serviceKey,Authorization:`Bearer ${environment.serviceKey}`,'Content-Type':'application/json'},body:body === undefined ? undefined : JSON.stringify(body),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10_000)});
        if (!response.ok) throw new Error('database');
        return response.status === 204 ? null : response.json();
      };
      if (request.method === 'GET') {
        const rows = await database(`web_workspaces?user_id=eq.${userId}&select=state,revision&limit=1`);
        return json({state:rows[0]?.state ?? null,revision:rows[0]?.revision ?? 0,storage:'cloud'});
      }
      let body: Record<string, unknown>;
      try { body = await readBody(request); } catch (error) { return json({error:error instanceof Error && error.message === 'large' ? 'Workspace is too large. Export or publish drafts before saving more.' : 'Invalid request.'}, error instanceof Error && error.message === 'large' ? 413 : 400); }
      if (request.method === 'PUT') {
        if (!body.state || typeof body.state !== 'object' || Array.isArray(body.state) || !Number.isSafeInteger(body.revision) || Number(body.revision) < 0) return json({error:'Invalid workspace or revision.'},400);
        const result = await database('rpc/barthes_save_workspace','POST',{p_user_id:userId,p_state:body.state,p_revision:body.revision});
        return json({state:result.state,revision:result.revision,storage:'cloud',...(result.saved ? {} : {error:'This account has newer drafts on another device. Both versions are preserved.'})}, result.saved ? 200 : 409);
      }
      if (!['claim-publication','release-publication'].includes(String(body.action)) || !numericId.test(String(body.channelId)) || typeof body.localId !== 'string' || !/^[\w.:/-]{1,160}$/.test(body.localId) || !uuid.test(String(body.leaseId))) return json({error:'Invalid publication lease.'},400);
      if (body.action === 'claim-publication') {
        const acquired = await database('rpc/barthes_claim_publication','POST',{p_user_id:userId,p_channel_id:body.channelId,p_local_id:body.localId,p_lease_id:body.leaseId});
        return json({acquired:acquired === true});
      }
      await database(`web_publication_locks?user_id=eq.${userId}&channel_id=eq.${body.channelId}&local_id=eq.${encodeURIComponent(body.localId)}&lease_id=eq.${body.leaseId}`,'DELETE');
      return json({released:true});
    } catch { return json({error:'Account storage could not be reached. Keep your browser copy and try again.'},503); }
  };
}
