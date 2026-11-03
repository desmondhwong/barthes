// hx generated 261102 — identity-preserving folder review; never implies deletion.
import { publishMarkdown } from "../../../packages/sync/links";
import type { NoteMapping } from "../../../packages/sync/types";
import type { FolderEntry, FolderFile, FolderImport, FolderManifest, FolderMapping, FolderNote } from "./types";

export const MANIFEST_NAME = ".barthes-net.json";
export const MAX_FILE_BYTES = 1_000_000;
export const MAX_TOTAL_BYTES = 20_000_000;
export const MAX_FILES = 1000;
const numeric = (value: unknown): value is string => typeof value === "string" && /^[1-9]\d{0,18}$/.test(value);
const fold = (path: string) => path.normalize("NFC").toLocaleLowerCase("en-US");
const frontmatter = /^\uFEFF?---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)(?:\r?\n|$)/;

export function safePath(path: string): string {
  if (!path || path.length > 1000 || path.includes("\\") || /[\u0000-\u001f\u007f]/.test(path) || path.split("/").some(part => !part || part.startsWith(".") || /[<>:"|?*]/.test(part) || /[. ]$/.test(part) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) throw new Error("Use ordinary relative Markdown paths without hidden or parent folders.");
  if (!/\.md$/i.test(path)) throw new Error("Only Markdown files are included in a local net.");
  return path;
}

export function sourceKey(manifest: FolderManifest, path: string): string {
  return `folder:${manifest.folderId}:${encodeURIComponent(safePath(path))}`;
}

export function createManifest(userId: string, channelId: string): FolderManifest {
  if (!numeric(userId) || !numeric(channelId)) throw new Error("A local folder needs a valid account and channel.");
  return {format:"barthes-folder",version:1,folderId:crypto.randomUUID(),userId,channelId,files:[]};
}

export function parseManifest(text: string, userId: string, channelId: string): FolderManifest {
  if (new TextEncoder().encode(text).length > MAX_TOTAL_BYTES * 2) throw new Error("The folder manifest is too large.");
  let value: FolderManifest;
  try { value = JSON.parse(text) as FolderManifest; } catch { throw new Error("The folder manifest is unreadable. Existing files were preserved."); }
  if (!value || value.format !== "barthes-folder" || value.version !== 1 || typeof value.folderId !== "string" || !/^[a-zA-Z0-9-]{1,80}$/.test(value.folderId) || !numeric(value.userId) || !numeric(value.channelId) || !Array.isArray(value.files) || value.files.length > MAX_FILES) throw new Error("This folder manifest format is not supported.");
  if (value.userId !== userId || value.channelId !== channelId) throw new Error("This folder belongs to a different Are.na account or net. Select its matching workspace or another folder.");
  const paths = new Set<string>(), blocks = new Set<string>();
  for (const file of value.files) {
    if (!file || !numeric(file.blockId) || typeof file.path !== "string" || typeof file.baseLocal !== "string" || typeof file.baseRemote !== "string" || typeof file.baseTitle !== "string" || (file.pending !== undefined && typeof file.pending !== "boolean")) throw new Error("The folder manifest contains an invalid mapping.");
    safePath(file.path);
    if (paths.has(fold(file.path)) || blocks.has(file.blockId)) throw new Error("The folder manifest contains conflicting identities.");
    if (file.baseLocal.length > MAX_FILE_BYTES || file.baseRemote.length > MAX_FILE_BYTES || file.baseTitle.length > 2000) throw new Error("A folder baseline exceeds the supported note size.");
    paths.add(fold(file.path)); blocks.add(file.blockId);
  }
  return structuredClone(value);
}

export function filename(note: FolderNote, occupied: Set<string>): string {
  const title = note.title.normalize("NFC").replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g," ").replace(/\s+/g," ").trim().replace(/[. ]+$/g,"").slice(0,70) || "Untitled";
  let suffix = 0, result: string;
  do { result = `${note.id} ${title}${suffix ? ` (${suffix})` : ""}.md`; suffix++; } while (occupied.has(fold(result)));
  occupied.add(fold(result)); return result;
}

function resolvePath(source: string, target: string, paths: Set<string>): string | null {
  function resolve(value: string): string | null {
    const parts: string[] = [];
    for (const part of value.split("/")) { if (part === "." || part === "") continue; if (part === "..") { if (!parts.length) return null; parts.pop(); } else parts.push(part); }
    const result = parts.join("/");
    return paths.has(result) ? result : paths.has(`${result}.md`) ? `${result}.md` : null;
  }
  const direct = resolve(`${source.slice(0,source.lastIndexOf("/")+1)}${target}`) ?? resolve(target);
  if (direct) return direct;
  const matches = [...paths].filter(path => path.split("/").at(-1)!.replace(/\.md$/i,"") === target.replace(/\.md$/i,""));
  return matches.length === 1 ? matches[0] : null;
}

export function publicationContent(content: string, path: string, mappings: readonly FolderMapping[], files: readonly FolderFile[]): string {
  const notes: NoteMapping[] = mappings.map(file => ({id:file.blockId,netId:"folder",path:file.path,blockId:file.blockId}));
  const paths = new Set(files.map(file => file.path));
  const converted = publishMarkdown(content.replace(frontmatter,""),path,notes,{resolveLink:(source,target) => resolvePath(source,target,paths)});
  if (converted.issues.length) throw new Error(converted.issues.map(issue => issue.message).join(" "));
  return converted.content;
}

export function planFolder(manifest: FolderManifest, files: readonly FolderFile[], notes: readonly FolderNote[]): FolderEntry[] {
  const local = new Map<string,string>(), occupied = new Set<string>(), remote = new Map<string,FolderNote>();
  for (const file of files) {
    safePath(file.path);
    if (occupied.has(fold(file.path))) throw new Error("The folder contains filenames that differ only by case or Unicode normalization. Resolve them before syncing.");
    occupied.add(fold(file.path)); local.set(file.path,file.content);
  }
  for (const note of notes) {
    if (!numeric(note.id) || remote.has(note.id) || typeof note.title !== "string" || typeof note.content !== "string" || note.content.length > MAX_FILE_BYTES) throw new Error("The net contains an invalid or duplicated note identity.");
    remote.set(note.id,note);
  }
  const entries: FolderEntry[] = [], claimed = new Set<string>();
  for (const mapping of manifest.files) {
    const content = local.get(mapping.path) ?? null, note = remote.get(mapping.blockId) ?? null;
    claimed.add(mapping.path); remote.delete(mapping.blockId); occupied.add(fold(mapping.path));
    let action: FolderEntry["action"], message: string;
    if (!note) { action = "missing-remote"; message = "Published note unavailable; local file preserved."; }
    else if (content === null) { action = "missing-local"; message = "File missing; published note preserved. Save to restore a local copy."; }
    else {
      let same = false;
      try { same = publicationContent(content,mapping.path,manifest.files,files) === note.content; } catch { /* Invalid local links remain visible through import validation. */ }
      const localChanged = content !== mapping.baseLocal;
      const remoteChanged = note.content !== mapping.baseRemote || note.title !== mapping.baseTitle;
      if (same) { action = localChanged || remoteChanged || mapping.pending ? "adopt" : "unchanged"; message = action === "adopt" ? "Contents match; save to update the comparison baseline." : "Contents match."; }
      else if (mapping.pending || (localChanged && remoteChanged)) { action = "conflict"; message = "Both versions need review. Neither is overwritten."; }
      else if (localChanged) { action = "import"; message = "Local changes can become a draft for review."; }
      else if (remoteChanged) { action = "update"; message = "Published changes can be saved to this file."; }
      else { action = "unchanged"; message = "No changes."; }
    }
    entries.push({path:mapping.path,action,local:content,remote:note,mapping,message});
  }
  for (const note of remote.values()) {
    const matching = files.filter(file => !claimed.has(file.path) && sourceKey(manifest,file.path) === note.sourceKey);
    if (matching.length === 1) {
      const file = matching[0]; claimed.add(file.path);
      const temporary: FolderMapping = {blockId:note.id,path:file.path,baseLocal:file.content,baseRemote:note.content,baseTitle:note.title};
      let matches = false;
      try { matches = publicationContent(file.content,file.path,[...manifest.files,temporary],files) === note.content; } catch { /* Keep conflict visible. */ }
      entries.push({path:file.path,action:matches ? "adopt" : "conflict",local:file.content,remote:note,mapping:temporary,message:matches ? "Published file identity found; save to retain its mapping." : "Imported file was published, but its contents differ. Review both versions."});
    } else entries.push({path:filename(note,occupied),action:"export",local:null,remote:note,message:"New published note; save a Markdown copy."});
  }
  for (const file of files) if (!claimed.has(file.path)) entries.push({path:file.path,action:"import",local:file.content,remote:null,message:"Unmapped file; importing creates a draft, not a publication."});
  return entries.sort((a,b) => a.path.localeCompare(b.path));
}

export function importEntry(manifest: FolderManifest, files: readonly FolderFile[], entries: readonly FolderEntry[], entry: FolderEntry): FolderImport {
  if (entry.local === null || !["import","conflict"].includes(entry.action)) throw new Error("This file has no local changes to import.");
  const mappings = [...manifest.files];
  for (const row of entries) if (row.mapping && !mappings.some(mapping => mapping.blockId === row.mapping!.blockId)) mappings.push(row.mapping);
  return {title:entry.remote?.title ?? entry.path.split("/").at(-1)!.replace(/\.md$/i,""),content:publicationContent(entry.local,entry.path,mappings,files),...(entry.remote ? {blockId:entry.remote.id} : {}),sourcePath:entry.path,sourceKey:sourceKey(manifest,entry.path)};
}

export function localContents(entry: FolderEntry): string {
  if (!entry.remote) throw new Error("The published note is unavailable.");
  return (entry.local?.match(frontmatter)?.[0] ?? "") + entry.remote.content;
}
