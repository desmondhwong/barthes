// hx generated 261102 — folder identity, conflict and interrupted-write acceptance.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FolderSession, type FolderIO } from "../../src/lib/folder/browser";
import { createManifest, importEntry, MANIFEST_NAME, parseManifest, planFolder, safePath, sourceKey } from "../../src/lib/folder/model";
import type { FolderManifest, FolderNote } from "../../src/lib/folder/types";

function memory(initial: Record<string,string> = {}) {
  const files = new Map(Object.entries(initial));
  let fail: string | undefined;
  const writes: string[] = [];
  const io: FolderIO = {
    name:"Selected net",
    async read(path) { return files.get(path) ?? null; },
    async list() { return [...files].filter(([path]) => /\.md$/i.test(path)).map(([path,content]) => ({path,content})); },
    async write(path,text,expected) {
      assert.equal(files.get(path) ?? null,expected,"refuse stale writes");
      if (path === fail) throw new Error("Disk full");
      writes.push(path); files.set(path,text);
    },
  };
  return {files,writes,io,session:new FolderSession(io,"1","2"),failOn:(path:string|undefined) => {fail=path;}};
}
const note: FolderNote = {id:"11",title:"First note",content:"Original"};
function mapped(): FolderManifest {
  const manifest = createManifest("1","2");
  manifest.files = [{blockId:"11",path:"First.md",baseLocal:"Original",baseRemote:"Original",baseTitle:"First note"}];
  return manifest;
}

test("folder paths reject traversal, hidden files, ambiguous separators and device names",() => {
  for (const path of ["../private.md","/absolute.md","a/../private.md","a//x.md",".obsidian/x.md","a\\x.md","CON.md","a /b.md","bad\0.md","x.txt"]) assert.throws(() => safePath(path),/Markdown|ordinary/);
  assert.equal(safePath("essays/μετωνυμία.md"),"essays/μετωνυμία.md");
});

test("manifest isolates accounts/channels and refuses duplicate block or case-folded path identity",() => {
  const manifest = mapped();
  assert.throws(() => parseManifest(JSON.stringify(manifest),"3","2"),/different/);
  assert.throws(() => parseManifest(JSON.stringify(manifest),"1","3"),/different/);
  manifest.files.push({...manifest.files[0],blockId:"12",path:"first.md"});
  assert.throws(() => parseManifest(JSON.stringify(manifest),"1","2"),/conflicting/);
});

test("initial export preserves colliding human file and retains new mapping",async () => {
  const f = memory({"11 First note.md":"Human work"});
  const snapshot = await f.session.read();
  const result = await f.session.savePublished(snapshot,[note]);
  assert.equal(result.written,1); assert.equal(f.files.get("11 First note.md"),"Human work");
  assert.equal(f.files.get("11 First note (1).md"),"Original");
  const next = await f.session.read();
  assert.equal(next.manifest.files[0].blockId,"11");
  assert.equal(next.manifest.files[0].path,"11 First note (1).md");
  assert.equal(next.manifest.files[0].pending,undefined);
});

test("local and remote changes become a conflict, preserving both and writing neither note",async () => {
  const f = memory({[MANIFEST_NAME]:JSON.stringify(mapped()),"First.md":"Local version"});
  const remote = {...note,content:"Remote version"}, snapshot = await f.session.read();
  assert.equal(planFolder(snapshot.manifest,snapshot.files,[remote])[0].action,"conflict");
  const saved = await f.session.savePublished(snapshot,[remote]);
  assert.equal(saved.written,0); assert.equal(saved.preserved,1);
  assert.equal(f.files.get("First.md"),"Local version");
});

test("remote update preserves YAML metadata and refuses stale local content",async () => {
  const manifest = mapped(); manifest.files[0].baseLocal = "---\nprivate: value\n---\nOriginal";
  const f = memory({[MANIFEST_NAME]:JSON.stringify(manifest),"First.md":manifest.files[0].baseLocal});
  const snapshot = await f.session.read(), remote = {...note,content:"Remote update"};
  assert.equal(planFolder(snapshot.manifest,snapshot.files,[remote])[0].action,"update");
  f.files.set("First.md","Incoming edit");
  await assert.rejects(f.session.savePublished(snapshot,[remote]),/changed after review/);
  assert.equal(f.writes.length,0); assert.equal(f.files.get("First.md"),"Incoming edit");
  f.files.set("First.md",manifest.files[0].baseLocal);
  await f.session.savePublished(await f.session.read(),[remote]);
  assert.equal(f.files.get("First.md"),"---\nprivate: value\n---\nRemote update");
});

test("missing local or remote notes never delete the surviving counterpart",async () => {
  const manifest = mapped();
  const missingLocal = planFolder(manifest,[],[note])[0];
  assert.equal(missingLocal.action,"missing-local"); assert.equal(missingLocal.remote?.content,"Original");
  const missingRemote = planFolder(manifest,[{path:"First.md",content:"Original"}],[])[0];
  assert.equal(missingRemote.action,"missing-remote"); assert.equal(missingRemote.local,"Original");
  const f = memory({[MANIFEST_NAME]:JSON.stringify(manifest),"First.md":"Original"});
  await f.session.savePublished(await f.session.read(),[]);
  assert.equal(f.files.get("First.md"),"Original");
});

test("local import keeps private frontmatter in folder and resolves only mapped note links",() => {
  const manifest = mapped();
  const files = [{path:"First.md",content:"Original"},{path:"New.md",content:"---\nsecret: yes\n---\nSee [[First|First note]]."}];
  const plan = planFolder(manifest,files,[note]);
  const imported = importEntry(manifest,files,plan,plan.find(entry => entry.path === "New.md")!);
  assert.equal(imported.content,"See [First note](https://www.are.na/block/11).");
  assert.equal(imported.sourceKey,sourceKey(manifest,"New.md")); assert.equal(imported.blockId,undefined);
  assert.ok(files[1].content.includes("secret: yes"));
  files[1].content = "See [[unpublished]].";
  const changed = planFolder(manifest,files,[note]);
  assert.throws(() => importEntry(manifest,files,changed,changed.find(entry => entry.path === "New.md")!),/Unresolved/);
});

test("source identity survives reconnect and adopts the published block without filename guessing",async () => {
  const f = memory({"Draft.md":"Local draft"});
  const snapshot = await f.session.read();
  const entries = planFolder(snapshot.manifest,snapshot.files,[]);
  const imported = importEntry(snapshot.manifest,snapshot.files,entries,entries[0]);
  await f.session.prepareImport(snapshot,["Draft.md"]);
  const reconnected = new FolderSession(f.io,"1","2"), next = await reconnected.read();
  assert.equal(sourceKey(next.manifest,"Draft.md"),imported.sourceKey);
  const published = {id:"22",title:imported.title,content:imported.content,sourceKey:imported.sourceKey};
  const adoption = planFolder(next.manifest,next.files,[published]);
  assert.equal(adoption.length,1); assert.equal(adoption[0].action,"adopt");
  await reconnected.savePublished(next,[published]);
  assert.equal((await reconnected.read()).manifest.files[0].path,"Draft.md");
  assert.equal(f.files.get("Draft.md"),"Local draft");
});

test("a published imported file changed locally remains one mapped conflict, never another new draft",async () => {
  const f = memory({"Draft.md":"Current local"}), snapshot = await f.session.read();
  const published = {id:"22",title:"Draft",content:"Previously published",sourceKey:sourceKey(snapshot.manifest,"Draft.md")};
  const entries = planFolder(snapshot.manifest,snapshot.files,[published]);
  assert.equal(entries.length,1); assert.equal(entries[0].action,"conflict");
  const imported = importEntry(snapshot.manifest,snapshot.files,entries,entries[0]);
  assert.equal(imported.blockId,"22");
});

test("failed file creation retains identity before the write and retries the same path",async () => {
  const f = memory(); f.failOn("11 First note.md");
  await assert.rejects(f.session.savePublished(await f.session.read(),[note]),/Disk full/);
  const interrupted = await f.session.read();
  assert.equal(interrupted.manifest.files[0].pending,true);
  assert.equal(planFolder(interrupted.manifest,interrupted.files,[note])[0].action,"missing-local");
  f.failOn(undefined); await f.session.savePublished(interrupted,[note]);
  assert.equal(f.files.get("11 First note.md"),"Original");
  assert.equal((await f.session.read()).manifest.files.length,1);
});

test("changed manifest and incoming edit after review refuse imports without touching notes",async () => {
  const f = memory({"Draft.md":"Local"}), snapshot = await f.session.read();
  f.files.set("Draft.md","Incoming");
  await assert.rejects(f.session.prepareImport(snapshot,["Draft.md"]),/changed after review/);
  assert.equal(f.writes.length,0);
  f.files.set(MANIFEST_NAME,JSON.stringify(mapped()));
  await assert.rejects(f.session.prepareImport(snapshot,["Draft.md"]),/mapping changed/);
});

test("identical imported publication is recognized even while local links retain wiki syntax",() => {
  const manifest = mapped();
  manifest.files.push({blockId:"12",path:"Second.md",baseLocal:"Before",baseRemote:"Before",baseTitle:"Second"});
  const files = [{path:"First.md",content:"Original"},{path:"Second.md",content:"See [[First]]."}];
  const notes = [note,{id:"12",title:"Second",content:"See [First](https://www.are.na/block/11)."}];
  assert.equal(planFolder(manifest,files,notes).find(entry => entry.path === "Second.md")!.action,"adopt");
});
