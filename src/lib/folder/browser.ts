// hx generated 261102 — explicit browser filesystem access with stale-write checks.
import { createManifest, localContents, MANIFEST_NAME, MAX_FILES, MAX_FILE_BYTES, MAX_TOTAL_BYTES, parseManifest, planFolder, safePath } from "./model";
import type { FolderFile, FolderManifest, FolderNote, FolderSnapshot } from "./types";

export interface FolderIO {
  name: string;
  read(path: string): Promise<string | null>;
  write(path: string, text: string, expected: string | null): Promise<void>;
  list(): Promise<FolderFile[]>;
}
type DirectoryPickerWindow = Window & { showDirectoryPicker?: (options: {mode:"readwrite";id:string}) => Promise<FileSystemDirectoryHandle> };
type IterableDirectory = FileSystemDirectoryHandle & { entries(): AsyncIterableIterator<[string,FileSystemHandle]> };
function missing(error: unknown): boolean { return error instanceof Error && error.name === "NotFoundError"; }
function aborted(error: unknown): boolean { return error instanceof Error && error.name === "AbortError"; }
function filePath(path: string): string { return path === MANIFEST_NAME ? path : safePath(path); }

export function folderSupported(): boolean {
  return typeof window !== "undefined" && window.isSecureContext && typeof (window as DirectoryPickerWindow).showDirectoryPicker === "function";
}

export async function pickFolder(): Promise<FolderIO | null> {
  if (!folderSupported()) throw new Error("This browser cannot connect a local folder. Use Markdown import and download, or open Barthes in a browser with folder access.");
  try { return browserFolder(await (window as DirectoryPickerWindow).showDirectoryPicker!({mode:"readwrite",id:"barthes-net"})); }
  catch (error) { if (aborted(error)) return null; throw error; }
}

export function browserFolder(root: FileSystemDirectoryHandle): FolderIO {
  async function parent(path: string): Promise<{directory:FileSystemDirectoryHandle;name:string}> {
    const parts = filePath(path).split("/"), name = parts.pop()!;
    let directory = root;
    for (const part of parts) directory = await directory.getDirectoryHandle(part);
    return {directory,name};
  }
  async function read(path: string): Promise<string | null> {
    try {
      const {directory,name} = await parent(path), handle = await directory.getFileHandle(name), file = await handle.getFile();
      if (file.size > (path === MANIFEST_NAME ? MAX_TOTAL_BYTES * 2 : MAX_FILE_BYTES)) throw new Error(`File exceeds the supported size: ${path}`);
      return await file.text();
    } catch (error) { if (missing(error)) return null; throw error; }
  }
  return {
    name:root.name,
    read,
    async list() {
      const files: FolderFile[] = []; let size = 0, count = 0;
      async function walk(directory: FileSystemDirectoryHandle, prefix: string, depth: number) {
        if (depth > 12) throw new Error("The selected folder is too deeply nested. Choose the net's own folder.");
        for await (const [name,entry] of (directory as IterableDirectory).entries()) {
          if (++count > 5000) throw new Error("The selected folder has too many items. Choose a smaller net folder.");
          if (name === MANIFEST_NAME && prefix) throw new Error("This folder contains another connected net. Select its own folder instead.");
          if (name.startsWith(".")) continue;
          const path = prefix + name;
          if (entry.kind === "directory") await walk(entry as FileSystemDirectoryHandle,`${path}/`,depth + 1);
          else if (/\.md$/i.test(name)) {
            safePath(path);
            const file = await (entry as FileSystemFileHandle).getFile();
            if (file.size > MAX_FILE_BYTES) throw new Error(`This Markdown file exceeds 1 MB: ${path}`);
            size += file.size;
            if (size > MAX_TOTAL_BYTES || files.length >= MAX_FILES) throw new Error("Folder sync supports up to 1,000 Markdown files and 20 MB. Choose a smaller folder.");
            files.push({path,content:await file.text()});
          }
        }
      }
      await walk(root,"",0); return files;
    },
    async write(path,text,expected) {
      filePath(path);
      if (await read(path) !== expected) throw new Error(`The file changed after review: ${path}. Refresh the folder before saving.`);
      const {directory,name} = await parent(path);
      const handle = await directory.getFileHandle(name,{create:expected === null});
      // A second read catches changes between opening the file and acquiring its stream.
      const before = await handle.getFile();
      if (await before.text() !== (expected ?? "")) throw new Error(`The file changed before saving: ${path}. Its content was preserved.`);
      const stream = await handle.createWritable({keepExistingData:false});
      try {
        if (await (await handle.getFile()).text() !== (expected ?? "")) throw new Error(`The file changed before writing: ${path}. Refresh and review again.`);
        await stream.write(text); await stream.close();
      } catch (error) { try { await stream.abort(); } catch { /* A completed or failed stream may already be closed. */ } throw error; }
      if (await read(path) !== text) throw new Error(`The saved file could not be verified: ${path}. Refresh to inspect the current version.`);
    },
  };
}

export class FolderSession {
  private freshManifest: FolderManifest;
  private busy = false;
  constructor(readonly io: FolderIO, readonly userId: string, readonly channelId: string) { this.freshManifest = createManifest(userId,channelId); }
  async read(): Promise<FolderSnapshot> {
    const manifestText = await this.io.read(MANIFEST_NAME);
    const manifest = manifestText === null ? structuredClone(this.freshManifest) : parseManifest(manifestText,this.userId,this.channelId);
    this.freshManifest = structuredClone(manifest);
    const files = await this.io.list();
    // Validate paths, duplicate names and sizes before exposing any mutation control.
    if (files.length > MAX_FILES || files.reduce((size,file) => size + new TextEncoder().encode(file.content).length,0) > MAX_TOTAL_BYTES) throw new Error("The folder exceeds the supported size.");
    planFolder(manifest,files,[]);
    return {manifest,manifestText,files};
  }
  private async exclusive<T>(operation: () => Promise<T>): Promise<T> {
    if (this.busy) throw new Error("A folder operation is already running.");
    this.busy = true; try { return await operation(); } finally { this.busy = false; }
  }
  async prepareImport(snapshot: FolderSnapshot, paths: readonly string[]): Promise<void> {
    return this.exclusive(async () => {
      if (await this.io.read(MANIFEST_NAME) !== snapshot.manifestText) throw new Error("The folder mapping changed. Refresh before importing.");
      for (const path of paths) if (await this.io.read(safePath(path)) !== snapshot.files.find(file => file.path === path)?.content) throw new Error(`The file changed after review: ${path}. Refresh before importing.`);
      if (snapshot.manifestText === null) {
        const text = JSON.stringify(snapshot.manifest,null,2) + "\n";
        await this.io.write(MANIFEST_NAME,text,null); snapshot.manifestText = text;
      }
    });
  }
  async savePublished(snapshot: FolderSnapshot, notes: readonly FolderNote[]): Promise<{written:number;preserved:number}> {
    return this.exclusive(async () => {
      const entries = planFolder(snapshot.manifest,snapshot.files,notes);
      const safe = entries.filter(entry => ["export","update","missing-local","adopt","unchanged"].includes(entry.action) && entry.remote);
      if (await this.io.read(MANIFEST_NAME) !== snapshot.manifestText) throw new Error("The folder mapping changed. Refresh before saving.");
      for (const entry of safe) if (await this.io.read(entry.path) !== entry.local) throw new Error(`The file changed after review: ${entry.path}. Refresh before saving.`);
      const next = structuredClone(snapshot.manifest);
      for (const entry of safe) {
        const writing = ["export","update","missing-local"].includes(entry.action);
        const mapping = {blockId:entry.remote!.id,path:entry.path,baseLocal:writing ? localContents(entry) : entry.local!,baseRemote:entry.remote!.content,baseTitle:entry.remote!.title,...(writing ? {pending:true} : {})};
        const existing = next.files.findIndex(file => file.blockId === mapping.blockId);
        if (existing >= 0) next.files[existing] = mapping; else next.files.push(mapping);
      }
      // Retain identity before creating files. Interrupted creates become explicit missing-local rows.
      let manifestText = JSON.stringify(next,null,2) + "\n";
      await this.io.write(MANIFEST_NAME,manifestText,snapshot.manifestText);
      let written = 0;
      for (const entry of safe) if (["export","update","missing-local"].includes(entry.action)) {
        await this.io.write(entry.path,localContents(entry),entry.local); written++;
        const mapping = next.files.find(file => file.blockId === entry.remote!.id)!; delete mapping.pending;
        const updated = JSON.stringify(next,null,2) + "\n";
        await this.io.write(MANIFEST_NAME,updated,manifestText); manifestText = updated;
      }
      return {written,preserved:entries.length - safe.length};
    });
  }
}
