// hx generated 261102 — real HTTP route checks, with no login or content mutation.
export async function webApiSmoke(baseURL) {
  const origin = new URL(baseURL).origin, checks = [];
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const check = async (name, operation) => { await operation(); checks.push({name,status:'passed'}); };
  await check('anonymous session summary contains no token', async () => {
    const response = await fetch(`${origin}/api/auth/session`), body = await response.json();
    assert(response.status === 200 && body.user === null && body.configured === true && !body.token, 'Session endpoint is not configured or exposed unexpected data.');
    assert(response.headers.get('cache-control')?.includes('no-store'), 'Session response can be cached.');
  });
  await check('anonymous private routes fail closed', async () => {
    for (const route of ['/api/workspace/state','/api/workspace/channels','/api/workspace/channels/5949370']) {
      const response = await fetch(origin+route); assert(response.status === 401, `${route} did not require authentication.`);
    }
  });
  await check('canonical origin reaches authentication; foreign origin is rejected', async () => {
    const request = (from) => fetch(`${origin}/api/workspace/channels`, {method:'POST',headers:{Origin:from,'Content-Type':'application/json'},body:'{}'});
    assert((await request(origin)).status === 401, 'Canonical-origin request failed before authentication (possible host reconstruction bug).');
    assert((await request('https://untrusted.example')).status === 403, 'Foreign-origin write was not rejected.');
  });
  await check('OAuth entry issues PKCE and browser-bound transaction cookie', async () => {
    const response = await fetch(`${origin}/api/auth/login?next=/workspace/5949370`,{redirect:'manual'});
    const location = new URL(response.headers.get('location')), cookie = response.headers.get('set-cookie') || '';
    assert(response.status === 303 && location.origin === 'https://www.are.na' && location.pathname === '/oauth/authorize', 'OAuth entry loops or does not reach Are.na.');
    assert(location.searchParams.get('redirect_uri') === `${origin}/api/auth/callback` && location.searchParams.get('code_challenge_method') === 'S256', 'OAuth callback/PKCE mismatch.');
    assert(cookie.includes('HttpOnly') && cookie.includes('SameSite=Lax') && (!origin.startsWith('https:') || cookie.includes('Secure')), 'OAuth cookie is missing its security attributes.');
  });
  await check('unbound callback clears transaction and reports expiry', async () => {
    const response = await fetch(`${origin}/api/auth/callback?code=invalid&state=invalid`,{redirect:'manual'});
    const location = new URL(response.headers.get('location'));
    assert(response.status === 303 && location.origin === origin && location.searchParams.get('error') === 'oauth_expired', 'Invalid callback did not fail with transaction expiry.');
  });
  return {ok:true,checks};
}
