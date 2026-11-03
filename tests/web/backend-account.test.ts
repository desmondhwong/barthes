// hx generated 261102 — a tab's account identity must match its current shared session cookie.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cookieName, requireAccountSession, seal } from "../../src/lib/web-auth";
import { WebError } from "../../src/lib/web-http";
import { GET as getState, PUT as putState } from "../../src/app/api/workspace/state/route";
import { GET as getChannels, POST as createChannel } from "../../src/app/api/workspace/channels/route";
import { GET as getChannel } from "../../src/app/api/workspace/channels/[id]/route";
import { POST as publish } from "../../src/app/api/workspace/channels/[id]/publish/route";
import { POST as logout } from "../../src/app/api/auth/logout/route";

const config = { clientId: "test-client", secret: "test-secret-with-at-least-thirty-two-bytes", origin: "https://barthes.network" };
const accountB = { token: "token-for-B", user: { id: "222", name: "B", slug: "b" }, expires: Date.now() + 60_000 };
function request(method: string, path: string, expected?: string): Request {
  return new Request(`${config.origin}${path}`, { method, headers: { Origin: config.origin, Cookie: `${cookieName("session", config)}=${seal(accountB, "session", config.secret)}`, ...(expected === undefined ? {} : { "X-Barthes-Account": expected }), ...(method === "GET" ? {} : { "Content-Type": "application/json" }) }, ...(method === "GET" ? {} : { body: JSON.stringify({ state: { privateDraft: "A's private draft" }, revision: 0, title: "A", visibility: "private" }) }) });
}

test("a shared cookie account change cannot authorize a stale tab's account", () => {
  for (const expected of ["111", undefined, ""]) {
    assert.throws(() => requireAccountSession(request("GET", "/api/workspace/state", expected), config), error => error instanceof WebError && error.status === 409 && error.code === "account_changed" && error.detail === undefined);
  }
  assert.equal(requireAccountSession(request("GET", "/api/workspace/state", "222"), config).user.id, "222");
});

test("every private API rejects stale-account reads and writes before service access", async () => {
  const previous = { client: process.env.ARENA_CLIENT_ID, secret: process.env.BARTHES_SESSION_SECRET, origin: process.env.BARTHES_APP_ORIGIN };
  process.env.ARENA_CLIENT_ID = config.clientId; process.env.BARTHES_SESSION_SECRET = config.secret; process.env.BARTHES_APP_ORIGIN = config.origin;
  const originalFetch = globalThis.fetch; let calls = 0;
  globalThis.fetch = (async () => { calls++; throw new Error("No service should receive this stale-account request"); }) as typeof fetch;
  try {
    const context = { params: Promise.resolve({ id: "12" }) };
    const responses = [
      await getState(request("GET", "/api/workspace/state", "111")),
      await putState(request("PUT", "/api/workspace/state", "111")),
      await getChannels(request("GET", "/api/workspace/channels", "111")),
      await createChannel(request("POST", "/api/workspace/channels", "111")),
      await getChannel(request("GET", "/api/workspace/channels/12", "111"), context),
      await publish(request("POST", "/api/workspace/channels/12/publish", "111"), context),
      await logout(request("POST", "/api/auth/logout", "111")),
    ];
    for (const response of responses) {
      assert.equal(response.status, 409);
      const body = await response.json(); assert.equal(body.code, "account_changed");
      assert.equal(body.state, undefined); assert.equal(body.user, undefined); assert.equal(body.remote, undefined);
      assert.equal(response.headers.get("Set-Cookie"), null);
      assert.doesNotMatch(JSON.stringify(body), /token-for-B|privateDraft|A's private draft/);
    }
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of [["ARENA_CLIENT_ID", previous.client], ["BARTHES_SESSION_SECRET", previous.secret], ["BARTHES_APP_ORIGIN", previous.origin]] as const) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
});
