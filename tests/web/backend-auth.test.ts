// hx generated 261102 — authentication, CSRF and bounded-input regressions.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { authConfig, cookie, cookieName, finishAuthorization, readSession, requireOrigin, requestOrigin, safeNext, seal, startAuthorization, unseal, SESSION_SECONDS } from "../../src/lib/web-auth";
import { readJSON, WebError } from "../../src/lib/web-http";

const config = { clientId: "client", secret: "a-secret-with-at-least-thirty-two-bytes", origin: "https://barthes.network" };
const now = 1_800_000_000_000;
function pendingRequest(pending: unknown, query: string) { return new Request(`${config.origin}/api/auth/callback?${query}`, { headers: { Cookie: `${cookieName("oauth", config)}=${seal(pending, "oauth", config.secret)}` } }); }

test("authenticated encryption binds payload, key and purpose and hides credentials", () => {
  const value = { token: "sensitive-arena-token", user: { id: "2471", name: "D", slug: "dhw" }, expires: now + 60_000 };
  const encoded = seal(value, "session", config.secret);
  assert.doesNotMatch(encoded, /sensitive-arena-token/);
  assert.deepEqual(unseal(encoded, "session", config.secret), value);
  assert.equal(unseal(encoded, "oauth", config.secret), null);
  assert.equal(unseal(encoded, "session", "wrong-key"), null);
  assert.equal(unseal(encoded.slice(0, 20) + (encoded[20] === "A" ? "B" : "A") + encoded.slice(21), "session", config.secret), null);
});

test("sessions reject expiry, future lifespan, malformed identity and tampering", () => {
  const value = { token: "token", user: { id: "2471", name: "D", slug: "dhw" }, expires: now + 60_000 };
  const request = (payload: unknown) => new Request(config.origin, { headers: { Cookie: `${cookieName("session", config)}=${seal(payload, "session", config.secret)}` } });
  assert.equal(readSession(request(value), config, now)?.user.id, "2471");
  assert.equal(readSession(request({ ...value, expires: now }), config, now), null);
  assert.equal(readSession(request({ ...value, expires: now + (SESSION_SECONDS + 120) * 1000 }), config, now), null);
  assert.equal(readSession(request({ ...value, user: { ...value.user, id: "../other" } }), config, now), null);
  const header = cookie("session", "abc", 3600, config);
  for (const marker of ["__Host-barthes_session", "HttpOnly", "Secure", "SameSite=Lax", "Path=/"]) assert.ok(header.includes(marker));
  assert.ok(!header.includes("Domain="));
});

test("origin, host and request JSON checks fail closed", async () => {
  assert.throws(() => requireOrigin(new Request(config.origin, { method: "POST" }), config), WebError);
  assert.throws(() => requireOrigin(new Request(config.origin, { method: "POST", headers: { Origin: "https://evil.test" } }), config), WebError);
  assert.throws(() => requireOrigin(new Request("https://evil.test", { method: "POST", headers: { Origin: config.origin } }), config), WebError);
  requireOrigin(new Request(config.origin, { method: "POST", headers: { Origin: config.origin } }), config);
  await assert.rejects(readJSON(new Request(config.origin, { method: "POST", body: "{}" })), /Send JSON/);
  await assert.rejects(readJSON(new Request(config.origin, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ data: "x".repeat(200) }) }), 100), /too large/);
  assert.deepEqual(await readJSON(new Request(config.origin, { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"a":1}' })), { a: 1 });
});

test("OAuth uses fresh S256 PKCE and a narrow return-path allowlist", () => {
  const first = startAuthorization(config, "/workspace/12", now), second = startAuthorization(config, "/my", now);
  const url = new URL(first.url);
  assert.notEqual(first.pending.state, second.pending.state);
  assert.notEqual(first.pending.verifier, second.pending.verifier);
  assert.equal(url.searchParams.get("code_challenge"), createHash("sha256").update(first.pending.verifier).digest("base64url"));
  assert.equal(url.searchParams.get("redirect_uri"), `${config.origin}/api/auth/callback`);
  assert.equal(url.searchParams.get("scope"), "write");
  assert.equal(url.searchParams.get("client_secret"), null);
  for (const unsafe of ["https://evil.test", "//evil.test", "/\\evil.test", "/api/auth/logout", "/workspace/../api", "/my#evil"]) assert.equal(safeNext(unsafe), "/my");
  assert.equal(safeNext("/workspace/123"), "/workspace/123");
});

test("OAuth rejects mismatched, expired and cancelled transactions before token exchange", async () => {
  const { pending } = startAuthorization(config, "/my", now); let calls = 0;
  const fetcher = (async () => { calls++; return Response.json({}); }) as typeof fetch;
  await assert.rejects(finishAuthorization(pendingRequest(pending, "state=wrong&code=a"), config, fetcher, now), /expired/);
  await assert.rejects(finishAuthorization(pendingRequest({ ...pending, created: now - 601_000 }, `state=${pending.state}&code=a`), config, fetcher, now), /expired/);
  await assert.rejects(finishAuthorization(pendingRequest(pending, `state=${pending.state}&error=access_denied`), config, fetcher, now), /cancelled/);
  assert.equal(calls, 0);
});

test("OAuth exchanges only the bound code/verifier and requires write scope", async () => {
  const { pending } = startAuthorization(config, "/workspace/12", now);
  const request = pendingRequest(pending, `state=${pending.state}&code=one-use-code`);
  const fetcher = (async (url, init) => {
    assert.equal(url, "https://api.are.na/v3/oauth/token"); assert.equal(init?.redirect, "error"); assert.equal(init?.cache, "no-store");
    const body = JSON.parse(String(init?.body)); assert.equal(body.code_verifier, pending.verifier); assert.equal(body.client_secret, undefined);
    return Response.json({ access_token: "token", token_type: "Bearer", scope: "read write", expires_in: 3600 });
  }) as typeof fetch;
  assert.deepEqual(await finishAuthorization(request, config, fetcher, now), { token: "token", next: "/workspace/12", expires: now + 3_600_000 });
  await assert.rejects(finishAuthorization(request, config, (async () => Response.json({ access_token: "token", token_type: "Bearer", scope: "read" })) as typeof fetch, now), /did not grant/);
});

test("production origin configuration refuses weak secrets and unsafe callback origins", () => {
  assert.throws(() => authConfig({ ARENA_CLIENT_ID: "x", BARTHES_SESSION_SECRET: "short", BARTHES_APP_ORIGIN: config.origin }), /not configured/);
  assert.throws(() => authConfig({ NODE_ENV: "production", ARENA_CLIENT_ID: "x", BARTHES_SESSION_SECRET: config.secret, BARTHES_APP_ORIGIN: "http://localhost:3000" }), /not configured/);
  assert.equal(authConfig({ NODE_ENV: "development", ARENA_CLIENT_ID: "x", BARTHES_SESSION_SECRET: config.secret, BARTHES_APP_ORIGIN: "http://localhost:3000" }).origin, "http://localhost:3000");
});

test("canonical origin uses the validated Host despite Next's listener hostname", () => {
  const local = { ...config, origin: "http://127.0.0.1:3000" };
  const nextRequest = new Request("http://localhost:3000/api/workspace/state", { method: "POST", headers: { Host: "127.0.0.1:3000", Origin: local.origin } });
  assert.equal(requestOrigin(nextRequest), local.origin);
  requireOrigin(nextRequest, local);
  assert.equal(requestOrigin(new Request("https://listener.internal/path", { headers: { Host: "BARTHES.NETWORK:443" } })), config.origin);
  for (const host of ["evil.test", "barthes.network.evil.test", "barthes.network@evil.test", "barthes.network/path", "barthes.network:99999"]) {
    const request = new Request(config.origin, { method: "POST", headers: { Host: host, Origin: config.origin, "X-Forwarded-Host": "barthes.network" } });
    assert.throws(() => requireOrigin(request, config), WebError);
  }
  assert.throws(() => requireOrigin(new Request("http://listener.internal", { method: "POST", headers: { Host: "barthes.network", Origin: config.origin, "X-Forwarded-Proto": "https" } }), config), WebError);
});
