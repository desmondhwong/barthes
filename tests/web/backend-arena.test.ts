// hx generated 261102 — real permission and publication failure scenarios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { WebArena, type PublicationLock } from "../../src/lib/web-arena";
import { WebError } from "../../src/lib/web-http";

const user = { id: 2471, name: "D", slug: "dhw" };
const channel = { id: 12, type: "Channel", title: "Test", slug: "test", visibility: "closed", owner: { id: 2471, type: "User" }, can: { add_to: true } };
const note = { id: 1, type: "Text", state: "available", title: "Before", content: { markdown: "Before text" }, updated_at: "2026-11-02T00:00:00Z", user: { id: 2471 }, can: { manage: true }, metadata: {} as Record<string, unknown> };
const existing = { localId: "draft-123456", id: "1", title: "After", content: "After text", baseTitle: "Before", baseContent: "Before text", baseUpdatedAt: note.updated_at };
function fixture(options: { row?: typeof note; channel?: typeof channel; membership?: boolean; lock?: boolean; failWrite?: boolean; acknowledgement?: "json" | "shape" | "wrong-body" } = {}) {
  let row = structuredClone(options.row ?? note), creates = 0, updates = 0, releases = 0, claims = 0;
  const lockKeys: string[] = [];
  const malformed = () => options.acknowledgement === "json" ? new Response("unreadable") : options.acknowledgement === "shape" ? Response.json({ ok: true }) : options.acknowledgement === "wrong-body" ? Response.json({ ...row, content: { markdown: "different acknowledgement" } }) : null;
  const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
    assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer token"); assert.equal(init?.redirect, "error"); assert.equal(init?.cache, "no-store");
    const path = new URL(String(url)).pathname;
    if (path.endsWith("/me")) return Response.json(user);
    if (/^\/v3\/channels\/\d+$/.test(path)) return Response.json(options.channel ?? channel);
    if (path.endsWith("/contents")) return Response.json({ data: options.membership === false ? [] : [row], meta: { current_page: 1, has_more_pages: false, next_page: null } });
    if (path === "/v3/blocks" && init?.method === "POST") {
      creates++; if (options.failWrite) throw new Error("lost connection");
      const body = JSON.parse(String(init.body)); row = { ...note, id: 2, title: body.title, content: { markdown: body.value }, metadata: body.metadata }; return malformed() ?? Response.json(row);
    }
    if (/\/blocks\/\d+$/.test(path)) {
      if (init?.method === "PUT") { updates++; if (options.failWrite) throw new Error("lost connection"); const body = JSON.parse(String(init.body)); row = { ...row, title: body.title, content: { markdown: body.content } }; }
      return (init?.method ? malformed() : null) ?? Response.json(row);
    }
    throw new Error(`Unhandled ${path}`);
  }) as typeof fetch;
  const lock: PublicationLock = async (_token, action, channelId, localId) => { if (action === "release-publication") { releases++; return true; } claims++; lockKeys.push(`${channelId}:${localId}`); return options.lock !== false; };
  return { arena: new WebArena("token", fetcher, lock), counts: () => ({ creates, updates, releases, claims }), lockKeys };
}

test("existing updates preserve identity and require reviewed baseline", async () => {
  const { arena, counts } = fixture(); const result = await arena.publish("12", existing);
  assert.equal(result.block.id, "1"); assert.equal(result.block.content, "After text"); assert.equal(result.created, false);
  assert.deepEqual(counts(), { creates: 0, updates: 1, releases: 1, claims: 1 });
});

test("remote changes preserve the remote copy in a conflict and cause no write", async () => {
  const { arena, counts } = fixture({ row: { ...note, content: { markdown: "Changed elsewhere" } } });
  await assert.rejects(arena.publish("12", existing), error => error instanceof WebError && error.status === 409 && error.code === "conflict" && (error.detail?.remote as { content: string }).content === "Changed elsewhere");
  assert.equal(counts().updates, 0); assert.equal(counts().releases, 1);
});

test("block permission and membership are rechecked even when caller supplies a known ID", async () => {
  const denied = fixture({ row: { ...note, can: { manage: false } } });
  await assert.rejects(denied.arena.publish("12", existing), error => error instanceof WebError && error.code === "permission_denied");
  assert.equal(denied.counts().updates, 0);
  const absent = fixture({ membership: false });
  await assert.rejects(absent.arena.publish("12", existing), error => error instanceof WebError && error.code === "membership_changed");
  assert.equal(absent.counts().updates, 0);
});

test("private channels stay editable through authenticated data path", async () => {
  const { arena } = fixture({ channel: { ...channel, visibility: "private" } });
  assert.equal((await arena.contents("12")).channel.visibility, "private");
});

test("new publication creates a Text identity first and updates URL-only Markdown exactly", async () => {
  const { arena, counts } = fixture();
  const result = await arena.publish("12", { localId: "new-draft-12345", title: "URL", content: "https://example.test" });
  assert.equal(result.block.id, "2"); assert.equal(result.block.content, "https://example.test");
  assert.equal(counts().creates, 1); assert.equal(counts().updates, 1);
});

test("distributed contention stops a second publisher before creation", async () => {
  const { arena, counts } = fixture({ lock: false });
  await assert.rejects(arena.publish("12", { localId: "new-draft-12345", title: "Title", content: "Body" }), error => error instanceof WebError && error.code === "publication_busy");
  assert.deepEqual(counts(), { creates: 0, updates: 0, releases: 0, claims: 1 });
});

test("uncertain writes retain the lease while preserving the retry identity", async () => {
  const { arena, counts } = fixture({ failWrite: true });
  await assert.rejects(arena.publish("12", existing), error => error instanceof WebError && error.code === "publish_uncertain");
  assert.equal(counts().updates, 1); assert.equal(counts().releases, 0);
});

test("recovering an already completed creation performs no second write", async () => {
  const localId = "new-draft-12345", operation = createHash("sha256").update(`2471:12:${localId}`).digest("hex");
  const { arena, counts } = fixture({ row: { ...note, title: "Done", content: { markdown: "Done body" }, metadata: { barthes_web_draft: operation } } });
  const result = await arena.publish("12", { localId, title: "Done", content: "Done body" });
  assert.equal(result.block.id, "1"); assert.equal(result.created, true);
  assert.equal(counts().creates, 0); assert.equal(counts().updates, 0);
});

test("recovering an interrupted placeholder resumes its existing identity", async () => {
  const localId = "new-draft-12345", operation = createHash("sha256").update(`2471:12:${localId}`).digest("hex");
  const { arena, counts } = fixture({ row: { ...note, title: "Title", content: { markdown: "Publication in progress." }, metadata: { barthes_web_draft: operation, barthes_web_initial_title: "Title" } } });
  const result = await arena.publish("12", { localId, title: "Title", content: "Finished" });
  assert.equal(result.block.id, "1"); assert.equal(result.block.content, "Finished");
  assert.equal(counts().creates, 0); assert.equal(counts().updates, 1);
});

test("foreign notes in embedded content remain read-only without authoritative manage permission", async () => {
  const { arena } = fixture({ row: { ...note, user: { id: 999 }, can: { manage: false } } });
  assert.equal((await arena.contents("12")).blocks[0].canUpdate, false);
});

test("malformed successful write acknowledgements remain uncertain and retain the lease", async () => {
  for (const acknowledgement of ["json", "shape", "wrong-body"] as const) {
    const current = fixture({ acknowledgement });
    await assert.rejects(current.arena.publish("12", existing), error => error instanceof WebError && error.code === "publish_uncertain");
    assert.equal(current.counts().updates, 1); assert.equal(current.counts().releases, 0);
  }
  for (const acknowledgement of ["json", "shape", "wrong-body"] as const) {
    const current = fixture({ acknowledgement });
    await assert.rejects(current.arena.publish("12", { localId: "new-note", title: "New", content: "Body" }), error => error instanceof WebError && error.code === "publish_uncertain");
    assert.equal(current.counts().creates, 1); assert.equal(current.counts().releases, 0);
  }
});

test("the same block shares a publication lock across channel and local draft identities", async () => {
  const first = fixture(), second = fixture({ channel: { ...channel, id: 13 } });
  await first.arena.publish("12", existing);
  await second.arena.publish("13", { ...existing, localId: "another-draft" });
  assert.deepEqual(first.lockKeys, ["1:existing-block"]);
  assert.deepEqual(second.lockKeys, first.lockKeys);
});
