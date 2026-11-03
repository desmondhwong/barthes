import test from "node:test";
import assert from "node:assert/strict";
import {blankAccount,blankNet,channelIdentity,draftFor,isChanged,mergeAccounts,parseAccount,remoteChanged,type Block} from "../../src/workspace/model";

const block:Block={id:"101",title:"First",content:"Baseline",updatedAt:"2026-11-02T00:00:00Z",canUpdate:true};
test("channel entry accepts stable IDs and channel URLs, rejecting block and foreign URLs",()=>{
  assert.equal(channelIdentity("5949370"),"5949370");
  assert.equal(channelIdentity("https://www.are.na/dhw/net-aleph-1"),"net-aleph-1");
  for(const value of ["https://www.are.na/block/101","https://evil.test/dhw/net","javascript:alert(1)","//are.na/dhw/net","https://are.na@evil.test/dhw/net"])assert.throws(()=>channelIdentity(value));
});
test("draft editing retains its first remote baseline and recognizes title or body changes",()=>{
  const draft=draftFor(block);assert.equal(isChanged(draft),false);
  assert.equal(isChanged({...draft,title:"Changed"}),true);
  assert.equal(remoteChanged(draft,{...block,content:"Remote changed"}),true);
  assert.equal(remoteChanged({...draft,content:"Local changed"},block),false);
});
test("workspace backup round trip retains identities, Unicode, source mapping and baseline",()=>{
  const state=blankAccount();state.nets["777"]={...blankNet(),drafts:[{...draftFor(block),content:"Δίκτυο\n\n[Note](https://www.are.na/block/102)",sourceKey:"folder:777:note.md"}],sources:{"101":"folder:777:note.md"},selected:"block-101"};
  assert.deepEqual(parseAccount(JSON.parse(JSON.stringify(state))),state);
});
test("invalid workspace imports reject missing baseline, duplicated draft IDs and hostile channel keys",()=>{
  const state=blankAccount();state.nets["777"]={...blankNet(),drafts:[draftFor(block)]};
  const missing=JSON.parse(JSON.stringify(state));delete missing.nets["777"].drafts[0].baseContent;assert.throws(()=>parseAccount(missing));
  const duplicate=JSON.parse(JSON.stringify(state));duplicate.nets["777"].drafts.push({...duplicate.nets["777"].drafts[0]});assert.throws(()=>parseAccount(duplicate));
  assert.throws(()=>parseAccount(JSON.parse('{"version":1,"theme":"light","nets":{"__proto__":{"drafts":[],"sources":{},"selected":null}}}')));
  assert.deepEqual(state.nets["777"].drafts,[draftFor(block)].map(item=>({...item,updatedAt:state.nets["777"].drafts[0].updatedAt})));
});
test("explicit account merge preserves competing edits as unpublished copies without overwriting remote IDs",()=>{
  const remote=blankAccount(),local=blankAccount();remote.nets["777"]={...blankNet(),drafts:[{...draftFor(block),content:"Account edit"}]};local.nets["777"]={...blankNet(),drafts:[{...draftFor(block),content:"Device edit"}]};
  const merged=mergeAccounts(remote,local,()=>"recovered-123");
  assert.equal(merged.nets["777"].drafts.length,2);assert.equal(merged.nets["777"].drafts[0].id,"101");assert.equal(merged.nets["777"].drafts[0].content,"Account edit");assert.equal(merged.nets["777"].drafts[1].id,undefined);assert.equal(merged.nets["777"].drafts[1].content,"Device edit");
  assert.equal(remote.nets["777"].drafts.length,1);
});
test("merge combines disjoint nets without duplicating equal drafts",()=>{
  const first=blankAccount(),second=blankAccount();first.nets["777"]={...blankNet(),drafts:[draftFor(block)]};second.nets["777"]={...blankNet(),drafts:[draftFor(block)]};second.nets["778"]={...blankNet(),drafts:[{...draftFor(block),id:"102",localId:"block-102"}]};
  const combined=mergeAccounts(first,second,()=>"recovered");assert.equal(combined.nets["777"].drafts.length,1);assert.equal(combined.nets["778"].drafts[0].id,"102");
});
test("large allowed text drafts can recover from their own backup",()=>{
  const state=blankAccount();state.nets["777"]={...blankNet(),drafts:[{...draftFor(block),title:"a".repeat(500),content:"x".repeat(1_000_000)}]};assert.equal(parseAccount(state).nets["777"].drafts[0].content.length,1_000_000);
});
