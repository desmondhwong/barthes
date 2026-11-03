// hx generated 261102 — account-scoped workspace state and lossless recovery helpers.
export type User = {id: string; name: string; slug: string};
export type Channel = {id: string; title: string; slug: string; visibility: "public" | "closed" | "private"; userId: string; canAdd: boolean};
export type Block = {id: string; title: string; content: string; updatedAt?: string; canUpdate: boolean; sourceKey?: string};
export type Draft = {localId: string; id?: string; title: string; content: string; baseTitle?: string; baseContent?: string; baseUpdatedAt?: string; updatedAt: string; sourceKey?: string};
export type NetState = {drafts: Draft[]; selected: string | null; sources: Record<string, string>};
export type AccountState = {version: 1; nets: Record<string, NetState>; theme: "light" | "dark"};
export const blankAccount = (): AccountState => ({version: 1, nets: {}, theme: "light"});
export const blankNet = (): NetState => ({drafts: [], selected: null, sources: {}});
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const id = (value: unknown): value is string => typeof value === "string" && /^[1-9]\d{0,18}$/.test(value);
const localId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(value);

export function parseAccount(value: unknown): AccountState {
  if (value === null) return blankAccount();
  if (!record(value) || value.version !== 1 || !record(value.nets) || !["light", "dark"].includes(String(value.theme))) throw new Error("This workspace backup uses an unsupported format.");
  const nets: AccountState["nets"] = {};
  if (Object.keys(value.nets).length > 1000) throw new Error("This workspace has too many nets.");
  for (const [channelId, raw] of Object.entries(value.nets)) {
    if (!id(channelId) || !record(raw) || !Array.isArray(raw.drafts) || raw.drafts.length > 2000 || !(raw.selected === null || localId(raw.selected)) || !record(raw.sources)) throw new Error("This workspace contains invalid net data.");
    const seen = new Set<string>();
    const drafts = raw.drafts.map((item): Draft => {
      if (!record(item) || !localId(item.localId) || seen.has(item.localId) || (item.id !== undefined && !id(item.id)) || typeof item.title !== "string" || item.title.length > 500 || typeof item.content !== "string" || item.content.length > 1_000_000 || typeof item.updatedAt !== "string" || !Number.isFinite(Date.parse(item.updatedAt))) throw new Error("This workspace contains an invalid draft.");
      for (const field of ["baseTitle", "baseContent", "baseUpdatedAt", "sourceKey"]) if (item[field] !== undefined && (typeof item[field] !== "string" || item[field].length > (field === "baseContent" ? 1_000_000 : field === "sourceKey" ? 12_000 : 1000))) throw new Error("This workspace contains invalid draft history.");
      if (item.id && (typeof item.baseTitle !== "string" || typeof item.baseContent !== "string")) throw new Error("A published draft is missing its comparison baseline.");
      seen.add(item.localId);
      return {localId: item.localId, ...(item.id ? {id:item.id} : {}), title:item.title, content:item.content, updatedAt:item.updatedAt, ...(item.baseTitle !== undefined ? {baseTitle:item.baseTitle as string} : {}), ...(item.baseContent !== undefined ? {baseContent:item.baseContent as string} : {}), ...(item.baseUpdatedAt !== undefined ? {baseUpdatedAt:item.baseUpdatedAt as string} : {}), ...(item.sourceKey !== undefined ? {sourceKey:item.sourceKey as string} : {})};
    });
    const sources: Record<string, string> = {};
    for (const [blockId, source] of Object.entries(raw.sources)) {
      if (!id(blockId) || typeof source !== "string" || source.length > 12_000) throw new Error("This workspace contains an invalid folder mapping.");
      sources[blockId] = source;
    }
    nets[channelId] = {drafts, selected:raw.selected as string | null, sources};
  }
  return {version:1,nets,theme:value.theme as AccountState["theme"]};
}

export function draftFor(block: Block): Draft {
  return {localId:`block-${block.id}`,id:block.id,title:block.title,content:block.content,baseTitle:block.title,baseContent:block.content,baseUpdatedAt:block.updatedAt,updatedAt:new Date().toISOString(),sourceKey:block.sourceKey};
}
export function isChanged(draft: Draft): boolean { return !draft.id || draft.title !== draft.baseTitle || draft.content !== draft.baseContent; }
export function remoteChanged(draft: Draft, block: Block): boolean { return !!draft.id && (block.title !== draft.baseTitle || block.content !== draft.baseContent); }
export function channelIdentity(input: string): string {
  const text = input.trim();
  if (/^[a-zA-Z0-9][a-zA-Z0-9-]{0,150}$/.test(text)) return text;
  try {
    const url = new URL(text);
    if (url.protocol !== "https:" || !["www.are.na", "are.na"].includes(url.hostname) || url.username || url.password || url.port) throw new Error();
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts.length !== 2 || ["block", "settings", "oauth", "developers"].includes(parts[0]) || !/^[a-zA-Z0-9][a-zA-Z0-9-]{0,150}$/.test(parts[1])) throw new Error();
    return parts[1];
  } catch { throw new Error("Enter an Are.na channel URL, channel ID or slug."); }
}

/** An explicit merge retains competing versions as separate unpublished recovery drafts. */
export function mergeAccounts(remote: AccountState, local: AccountState, makeId: () => string): AccountState {
  const result = parseAccount(remote);
  for (const [channel, localNet] of Object.entries(local.nets)) {
    if (!result.nets[channel]) { result.nets[channel] = parseAccount({version:1,theme:local.theme,nets:{[channel]:localNet}}).nets[channel]; continue; }
    const target = result.nets[channel];
    for (const draft of localNet.drafts) {
      const same = target.drafts.find(item => item.localId === draft.localId || (draft.id && item.id === draft.id));
      if (!same) target.drafts.push({...draft});
      else if (same.title !== draft.title || same.content !== draft.content) target.drafts.push({localId:makeId(),title:`${draft.title || "Untitled"} (recovered copy)`.slice(0,300),content:draft.content,updatedAt:draft.updatedAt});
    }
    target.sources = {...localNet.sources,...target.sources};
  }
  return result;
}

export function downloadFile(name: string, body: string, type = "text/markdown;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([body], {type}));
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = name; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function markdownFilename(title: string): string { return (title.replace(/[<>:"/\\|?*\u0000-\u001f]/g,"-").replace(/^\.+/,"").trim().slice(0,120) || "Untitled") + ".md"; }

export class RequestError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string, readonly data?: Record<string, unknown>) { super(message); }
}
export async function request<T>(url: string, options: RequestInit = {}, expectedAccount?: string): Promise<T> {
  let response: Response;
  try { response = await fetch(url, {...options, credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json",...(options.body ? {"Content-Type":"application/json"} : {}),...options.headers,...(expectedAccount?{"X-Barthes-Account":expectedAccount}:{})}}); }
  catch { throw new RequestError("The connection is unavailable. Try again when online.",0); }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new RequestError(typeof data.error === "string" ? data.error : `The request could not finish (${response.status}).`,response.status,data.code,data);
  return data as T;
}
