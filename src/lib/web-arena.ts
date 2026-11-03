// hx generated 261102 — authenticated editing with explicit permissions and conflict preservation.
import { createHash, randomUUID } from "node:crypto";
import type { WebUser } from "./web-auth";
import { WebError, boundedResponse, object } from "./web-http";
import { workspaceStore } from "./web-store";

export type WebChannel = { id: string; title: string; slug: string; visibility: "public" | "closed" | "private"; userId: string; canAdd: boolean };
export type WebBlock = { id: string; title: string; content: string; updatedAt: string; canUpdate: boolean; metadata: Record<string, unknown> };
export type PublishDraft = { localId: string; id?: string; title: string; content: string; baseTitle?: string; baseContent?: string; baseUpdatedAt?: string };
export type PublicationLock = (token: string, action: "claim-publication" | "release-publication", channelId: string, localId: string, leaseId: string) => Promise<boolean>;

export function stableId(value: unknown): string {
  const id = String(value); if (!/^[1-9]\d{0,18}$/.test(id)) throw new WebError("An invalid Are.na identity was supplied."); return id;
}
function channelId(value: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,150}$/.test(value)) throw new WebError("Enter a channel ID or slug."); return value;
}
function userRow(value: unknown): WebUser {
  const row = object(value);
  if (typeof row.name !== "string" || typeof row.slug !== "string") throw new WebError("Are.na returned an invalid account.", 502, "upstream_response");
  return { id: stableId(row.id), name: row.name.slice(0, 300), slug: row.slug.slice(0, 200) };
}
function channelRow(value: unknown): WebChannel {
  const row = object(value), owner = object(row.owner), can = row.can ? object(row.can) : {};
  if (row.type !== "Channel" || row.state === "deleted" || typeof row.title !== "string" || typeof row.slug !== "string" || !["public", "closed", "private"].includes(String(row.visibility))) throw new WebError("Are.na returned an unavailable channel.", 502, "upstream_response");
  return { id: stableId(row.id), title: row.title, slug: row.slug, visibility: row.visibility as WebChannel["visibility"], userId: owner.type === "User" ? stableId(owner.id) : "", canAdd: can.add_to === true };
}
function blockRow(value: unknown, userId: string, authoritative = false): WebBlock {
  const row = object(value), body = object(row.content), can = row.can ? object(row.can) : {}, owner = row.user ? object(row.user) : {};
  if (row.type !== "Text" || row.state === "deleted" || typeof body.markdown !== "string" || Buffer.byteLength(body.markdown) > 1_000_000) throw new WebError("This block cannot be edited as a Markdown note.", 400, "unsupported_block");
  return { id: stableId(row.id), title: typeof row.title === "string" ? row.title : "", content: body.markdown, updatedAt: typeof row.updated_at === "string" ? row.updated_at : "", canUpdate: can.manage === true || (!authoritative && String(owner.id) === userId), metadata: row.metadata ? object(row.metadata) : {} };
}

export function validateDraft(value: unknown): PublishDraft {
  const row = object(value);
  if (typeof row.localId !== "string" || !/^[A-Za-z0-9_-]{1,120}$/.test(row.localId)) throw new WebError("The draft identity is invalid.");
  if (typeof row.title !== "string" || !row.title.trim() || row.title.length > 500 || typeof row.content !== "string" || !row.content.trim() || Buffer.byteLength(row.content) > 1_000_000) throw new WebError("A note needs a title and Markdown content (up to 1 MB).");
  if (row.id !== undefined) {
    stableId(row.id);
    if (typeof row.baseTitle !== "string" || typeof row.baseContent !== "string" || Buffer.byteLength(row.baseContent) > 1_000_000) throw new WebError("Reload this note before publishing so its remote version can be checked.", 409, "baseline_missing");
  }
  return { localId: row.localId, title: row.title, content: row.content, ...(row.id === undefined ? {} : { id: stableId(row.id), baseTitle: String(row.baseTitle), baseContent: String(row.baseContent), ...(typeof row.baseUpdatedAt === "string" ? { baseUpdatedAt: row.baseUpdatedAt } : {}) }) };
}

const cloudLock: PublicationLock = async (token, action, channelId, localId, leaseId) => {
  const result = await workspaceStore(token, "POST", { action, channelId, localId, leaseId }, fetch, action === "release-publication" ? 5_000 : 20_000);
  return result.acquired === true;
};

export class WebArena {
  private user?: WebUser;
  private deadline = Date.now() + 50_000;
  constructor(private readonly token: string, private readonly fetcher: typeof fetch = fetch, private readonly lock: PublicationLock = cloudLock) {}

  private async request(path: string, init: RequestInit = {}): Promise<unknown> {
    if (!this.token) throw new WebError("Sign in with Are.na to continue.", 401, "unauthenticated");
    const remaining = this.deadline - Date.now();
    if (remaining < 500) throw new WebError("This operation took too long. Your pending work is preserved.", 503, "upstream_timeout");
    let response: Response;
    try { response = await this.fetcher(`https://api.are.na/v3${path}`, { ...init, headers: { Authorization: `Bearer ${this.token}`, Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}) }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(Math.min(20_000, remaining)) }); }
    catch { throw new WebError(init.method ? "Are.na did not confirm the write. Keep this draft and retry to recover its result." : "Are.na could not be reached. Try again when connected.", 503, init.method ? "publish_uncertain" : "upstream_unavailable"); }
    if (!response.ok) {
      const retry = Number(response.headers.get("retry-after"));
      if (response.status === 401) throw new WebError("Your Are.na session expired or was revoked. Sign in again.", 401, "unauthenticated");
      if (response.status === 403) throw new WebError("Your Are.na account cannot perform this action.", 403, "permission_denied");
      if (response.status === 404) throw new WebError("This channel or note is no longer available to your account.", 404, "not_found");
      if (response.status === 429) throw new WebError("Are.na is limiting requests. Wait before trying again.", 429, "rate_limited", undefined, Number.isFinite(retry) && retry > 0 ? Math.min(retry, 3600) : 30);
      throw new WebError(init.method ? "Are.na did not confirm the write. Keep this draft and retry to recover its result." : "Are.na could not complete this request.", 503, init.method ? "publish_uncertain" : "upstream_unavailable");
    }
    try { return await boundedResponse(response); }
    catch (error) {
      if (init.method) throw new WebError("Are.na did not confirm the write. Keep this draft and retry to recover its result.", 503, "publish_uncertain");
      throw error;
    }
  }

  async currentUser(): Promise<WebUser> { this.user = userRow(await this.request("/me")); return this.user; }
  async channel(id: string): Promise<WebChannel> { return channelRow(await this.request(`/channels/${encodeURIComponent(channelId(id))}`)); }

  private async pages(path: string, maxPages: number): Promise<Record<string, unknown>[]> {
    const rows: Record<string, unknown>[] = [], seen = new Set<string>();
    for (let page = 1; page <= maxPages; page++) {
      const data = object(await this.request(`${path}${path.includes("?") ? "&" : "?"}page=${page}&per=100`)), meta = object(data.meta);
      if (!Array.isArray(data.data) || data.data.length > 100 || meta.current_page !== page || typeof meta.has_more_pages !== "boolean" || (meta.has_more_pages && meta.next_page !== page + 1) || (!meta.has_more_pages && meta.next_page != null)) throw new WebError("Are.na returned inconsistent pagination. Refresh before editing.", 502, "upstream_response");
      for (const item of data.data) {
        const row = object(item), id = `${row.type}:${stableId(row.id)}`;
        if (seen.has(id)) throw new WebError("The channel changed while loading. Refresh before editing.", 409, "channel_changed");
        seen.add(id); rows.push(row);
      }
      if (!meta.has_more_pages) return rows;
    }
    throw new WebError(`This view supports up to ${maxPages * 100} items. No changes were made.`, 422, "capacity_limit");
  }

  async channels(): Promise<WebChannel[]> {
    const user = this.user ?? await this.currentUser();
    return (await this.pages(`/users/${user.id}/contents?type=Channel&sort=updated_at_desc`, 10)).map(channelRow).filter(channel => channel.userId === user.id);
  }

  async createChannel(title: unknown, visibility: unknown): Promise<WebChannel> {
    if (typeof title !== "string" || !title.trim() || title.length > 200 || !["public", "closed", "private"].includes(String(visibility))) throw new WebError("Choose a channel name and visibility.");
    return channelRow(await this.request("/channels", { method: "POST", body: JSON.stringify({ title: title.trim(), visibility }) }));
  }

  async contents(id: string): Promise<{ channel: WebChannel; blocks: WebBlock[]; unsupportedCount: number; externalItems: { id: string; title: string; type: string; url: string }[] }> {
    const channel = await this.channel(id), user = this.user ?? await this.currentUser(), rows = await this.pages(`/channels/${channel.id}/contents?sort=position_asc`, 20);
    const blocks: WebBlock[] = [], externalItems: { id: string; title: string; type: string; url: string }[] = [];
    for (const row of rows) {
      if (row.type === "Text" && row.state !== "deleted") blocks.push(blockRow(row, user.id));
      else externalItems.push({ id: stableId(row.id), title: typeof row.title === "string" ? row.title : "Untitled", type: String(row.type), url: `https://www.are.na/${row.type === "Channel" ? "channel" : "block"}/${stableId(row.id)}` });
    }
    return { channel, blocks, unsupportedCount: externalItems.length, externalItems };
  }

  private async fullBlock(id: string, userId: string): Promise<WebBlock> { return blockRow(await this.request(`/blocks/${stableId(id)}`), userId, true); }
  private async update(id: string, draft: PublishDraft, userId: string): Promise<WebBlock> {
    const acknowledgement = await this.request(`/blocks/${id}`, { method: "PUT", body: JSON.stringify({ title: draft.title, content: draft.content }) });
    try {
      const block = blockRow(acknowledgement, userId, true);
      if (block.id !== id || block.title !== draft.title || block.content !== draft.content) throw new Error("Unconfirmed update");
      return block;
    }
    catch { throw new WebError("Are.na did not return a valid write acknowledgement. Keep this draft and retry to recover its result.", 503, "publish_uncertain"); }
  }

  async publish(id: string, value: unknown): Promise<{ block: WebBlock; created: boolean; channelId: string }> {
    const draft = validateDraft(value), user = this.user ?? await this.currentUser(), channel = await this.channel(id), leaseId = randomUUID();
    // A block can occur in several channels: serialize updates by block identity across this account.
    const lockChannel = draft.id ?? channel.id, lockId = draft.id ? "existing-block" : draft.localId;
    if (!await this.lock(this.token, "claim-publication", lockChannel, lockId, leaseId)) throw new WebError("This draft is already being published. Wait a moment, then refresh or retry.", 409, "publication_busy");
    let uncertain = false;
    try {
      const rows = await this.pages(`/channels/${channel.id}/contents?sort=position_asc`, 20);
      if (draft.id) {
        if (!rows.some(row => String(row.id) === draft.id && row.type === "Text")) throw new WebError("This note no longer belongs to the selected channel.", 409, "membership_changed");
        const remote = await this.fullBlock(draft.id, user.id);
        if (!remote.canUpdate) throw new WebError("Your account cannot edit this Are.na block.", 403, "permission_denied");
        // A lost successful response is safe to acknowledge without writing twice.
        if (remote.title === draft.title && remote.content === draft.content) return { block: remote, created: false, channelId: channel.id };
        if (remote.title !== draft.baseTitle || remote.content !== draft.baseContent || (draft.baseUpdatedAt && remote.updatedAt !== draft.baseUpdatedAt)) throw new WebError("This note changed on Are.na. Resolve both versions before publishing.", 409, "conflict", { remote });
        return { block: await this.update(remote.id, draft, user.id), created: false, channelId: channel.id };
      }
      if (!channel.canAdd) throw new WebError("Your account cannot add notes to this channel.", 403, "permission_denied");
      const operation = createHash("sha256").update(`${user.id}:${channel.id}:${draft.localId}`).digest("hex");
      const matching = rows.filter(row => row.metadata && object(row.metadata).barthes_web_draft === operation);
      if (matching.length > 1) throw new WebError("More than one block has this draft identity. Review the channel before continuing.", 409, "duplicate_identity");
      let remote: WebBlock;
      if (matching.length) remote = await this.fullBlock(stableId(matching[0].id), user.id);
      else {
        // Force a Text resource even when the final Markdown is only a URL.
        const acknowledgement = await this.request("/blocks", { method: "POST", body: JSON.stringify({ title: draft.title, value: "Publication in progress.", metadata: { barthes_web_draft: operation, barthes_web_initial_title: draft.title }, channels: [{ id: channel.id }] }) });
        try {
          remote = blockRow(acknowledgement, user.id, true);
          if (remote.title !== draft.title || remote.content !== "Publication in progress." || remote.metadata.barthes_web_draft !== operation) throw new Error("Unconfirmed creation");
        }
        catch { throw new WebError("Are.na did not return a valid creation acknowledgement. Keep this draft and retry to recover its result.", 503, "publish_uncertain"); }
      }
      if (!remote.canUpdate) remote = await this.fullBlock(remote.id, user.id);
      if (!remote.canUpdate) throw new WebError("Your account cannot finish this block's publication.", 403, "permission_denied");
      if (remote.title === draft.title && remote.content === draft.content) return { block: remote, created: true, channelId: channel.id };
      if (remote.content !== "Publication in progress." || remote.title !== remote.metadata.barthes_web_initial_title) throw new WebError("This recovered block has changed. Keep both versions before continuing.", 409, "conflict", { remote });
      return { block: await this.update(remote.id, draft, user.id), created: true, channelId: channel.id };
    } catch (error) {
      uncertain = error instanceof WebError && error.code === "publish_uncertain";
      throw error;
    } finally {
      // An uncertain write keeps the lease until expiry so immediate retries cannot race it.
      if (!uncertain) { try { await this.lock(this.token, "release-publication", lockChannel, lockId, leaseId); } catch { /* expiry preserves safety if release is unavailable */ } }
    }
  }
}
