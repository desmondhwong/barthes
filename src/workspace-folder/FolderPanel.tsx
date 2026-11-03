'use client';
// hx generated 261102 — optional folder access; remote publication remains a separate review.
import { useEffect, useMemo, useState } from "react";
import { FolderSession, folderSupported, pickFolder } from "../lib/folder/browser";
import { importEntry, planFolder } from "../lib/folder/model";
import type { FolderEntry, FolderImport, FolderNote, FolderSnapshot } from "../lib/folder/types";

export type { FolderImport, FolderNote } from "../lib/folder/types";
export default function FolderPanel({userId,channelId,notes,onImport}:{userId:string;channelId:string;notes:FolderNote[];onImport:(values:FolderImport[]) => void}) {
  const [session,setSession] = useState<FolderSession | null>(null);
  const [snapshot,setSnapshot] = useState<FolderSnapshot | null>(null);
  const [busy,setBusy] = useState(false), [status,setStatus] = useState(""), [error,setError] = useState("");
  const [supported,setSupported] = useState(false);
  useEffect(() => { setSupported(folderSupported()); },[]);
  useEffect(() => { setSession(null); setSnapshot(null); setStatus(""); setError(""); },[userId,channelId]);
  const review = useMemo(() => {
    if (!snapshot) return {entries:[] as FolderEntry[],error:""};
    try { return {entries:planFolder(snapshot.manifest,snapshot.files,notes),error:""}; }
    catch (cause) { return {entries:[] as FolderEntry[],error:cause instanceof Error ? cause.message : "The folder could not be reviewed."}; }
  },[snapshot,notes]);
  async function operate(action: () => Promise<void>) {
    if (busy) return; setBusy(true); setError(""); setStatus("");
    try { await action(); }
    catch (cause) {
      setError(cause instanceof Error ? cause.message : "Folder access failed. Reconnect and try again.");
      if (session) try { setSnapshot(await session.read()); } catch { /* Preserve last readable review. */ }
    } finally { setBusy(false); }
  }
  async function connect() {
    await operate(async () => {
      const io = await pickFolder(); if (!io) {setStatus("Folder selection cancelled.");return;}
      const next = new FolderSession(io,userId,channelId), read = await next.read();
      setSession(next); setSnapshot(read); setStatus("Folder connected. No notes have been written or published.");
    });
  }
  async function importFile(entry: FolderEntry) {
    if (!session || !snapshot) return;
    await operate(async () => {
      const value = importEntry(snapshot.manifest,snapshot.files,review.entries,entry);
      await session.prepareImport(snapshot,[entry.path]);
      onImport([value]); setSnapshot(await session.read());
      setStatus("Local content added to drafts for review. The file and Are.na were not changed.");
    });
  }
  const saves = review.entries.filter(entry => ["export","update","missing-local","adopt"].includes(entry.action)).length;
  return <details className="folder-panel">
    <summary>Local folder{session ? ` · ${session.io.name}` : " (optional)"}</summary>
    <p>Connect a Markdown folder on this device. Import local changes as drafts, or save published notes to files. Publishing stays a separate action.</p>
    {!supported && <p>Folder access is unavailable in this browser. Use the workspace’s Markdown import and download controls.</p>}
    <div className="workspace-actions">
      <button type="button" disabled={busy || !supported} onClick={connect}>{session ? "Reconnect folder" : "Connect folder"}</button>
      {session && <>
        <button type="button" disabled={busy} onClick={() => operate(async () => {setSnapshot(await session.read());setStatus("Folder refreshed.");})}>Refresh folder</button>
        <button type="button" disabled={busy || !!review.error || !saves} onClick={() => operate(async () => {
          const result = await session.savePublished(snapshot!,notes);setSnapshot(await session.read());
          setStatus(`${result.written} ${result.written === 1 ? "file" : "files"} saved. ${result.preserved ? `${result.preserved} local or conflicting ${result.preserved === 1 ? "file was" : "files were"} preserved.` : "Mappings saved."}`);
        })}>Save published notes{ saves ? ` (${saves})` : ""}</button>
        <button type="button" disabled={busy} onClick={() => {setSession(null);setSnapshot(null);setStatus("Folder disconnected. Files and mappings are retained.");}}>Disconnect folder</button>
      </>}
    </div>
    {(error || review.error) && <p role="alert">{error || review.error}</p>}
    <p role="status" aria-live="polite">{busy ? "Working with folder…" : status}</p>
    {session && <>
      <p>Sync runs when requested while this page is open. Reconnect after reopening. Pause any Obsidian publisher for this folder before publishing here.</p>
      {review.entries.length === 0 ? <p>This folder and net have no Markdown notes yet.</p> : <ul className="folder-files">
        {review.entries.map(entry => <li key={entry.path}>
          <span>{entry.path}</span> <small>{entry.message}</small>
          {entry.local !== null && ["import","conflict"].includes(entry.action) && <button type="button" disabled={busy} onClick={() => importFile(entry)}>Import {entry.action === "conflict" ? "local version" : "as draft"}</button>}
        </li>)}
      </ul>}
      <small>Only Markdown is included. A .barthes-net.json file retains mappings and comparison baselines. Local changes are checked again before writing; avoid editing the same file in another app during a save.</small>
    </>}
  </details>;
}
