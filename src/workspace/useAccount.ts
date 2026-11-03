"use client";
// hx generated 261102 — immediate browser recovery with revision-checked account saves.
import {useCallback, useEffect, useRef, useState} from "react";
import {blankAccount, mergeAccounts, parseAccount, request, RequestError, type AccountState} from "./model";
type Cloud = {state: unknown; revision: number; storage: "cloud"};
type Local = {state: AccountState; revision: number; dirty: boolean; writer: string};
export function useAccount(userId: string) {
  const [state,setState] = useState<AccountState>(blankAccount), [ready,setReady] = useState(false), [status,setStatus] = useState("Loading saved work…"), [conflict,setConflict] = useState<Cloud|null>(null), [tick,setTick] = useState(0),[locked,setLocked]=useState(false);
  const current = useRef(state), revision = useRef(0), dirty = useRef(false), inFlight = useRef(false), writer = useRef(""), conflictRef = useRef<Cloud|null>(null), generation = useRef(0), seen = useRef<string|null>(null), initialized=useRef(false), browserSaved=useRef(false);
  const storageKey = `barthes:account:1:${userId}`;
  const lockedRef=useRef(false);
  const lock=useCallback(()=>{lockedRef.current=true;setLocked(true);setStatus("Your account changed in another tab. This account’s drafts are preserved. Reload to reconnect.");},[]);
  const persist = useCallback(() => {
    const data: Local = {state:current.current,revision:revision.current,dirty:dirty.current,writer:writer.current};
    const raw = JSON.stringify(data);
    let saved=false;
    try {sessionStorage.setItem(storageKey,raw);} catch {/* Account saving and localStorage remain available independently. */}
    try {localStorage.setItem(storageKey,raw);seen.current=raw;saved=true;} catch {/* Keep the in-memory and possible tab copy. */}
    browserSaved.current=saved;return saved;
  },[storageKey]);
  const install = useCallback((next: AccountState) => {current.current=next;setState(next);generation.current++;},[]);
  useEffect(() => {
    let active = true; writer.current=crypto.randomUUID();
    const init = async () => {
      let local: Local|null = null;
      try {const raw=localStorage.getItem(storageKey),tabRaw=sessionStorage.getItem(storageKey);seen.current=raw;let chosen=raw;if(tabRaw){const tab=JSON.parse(tabRaw);if(tab.dirty===true){parseAccount(tab.state);chosen=tabRaw;}}if(chosen){const parsed=JSON.parse(chosen);local={state:parseAccount(parsed.state),revision:Number(parsed.revision)||0,dirty:parsed.dirty===true,writer:String(parsed.writer||"")};}}
      catch { try{const raw=localStorage.getItem(storageKey);if(raw)sessionStorage.setItem(`${storageKey}:invalid`,raw);}catch{}setStatus("The browser recovery copy could not be read."); }
      if (local) {install(local.state);revision.current=local.revision;dirty.current=local.dirty;}
      try {
        const cloud=await request<Cloud>("/api/workspace/state",{},userId);if(!active)return;
        const saved=parseAccount(cloud.state);
        if(local?.dirty && local.revision!==cloud.revision && JSON.stringify(local.state)!==JSON.stringify(saved)) {conflictRef.current=cloud;setConflict(cloud);setStatus("Account changes need review. This browser’s drafts are preserved.");}
        else {revision.current=cloud.revision;if(!local?.dirty){install(saved);dirty.current=false;}const savedHere=persist();setStatus(dirty.current?(savedHere?"Saved in this browser · account save pending":"Browser recovery unavailable · account save pending"):"Saved to account");}
      } catch (error) {if(!active)return;if(error instanceof RequestError&&error.code==="account_changed")lock();else setStatus(local?"Saved in this browser · account unavailable":`Account storage unavailable. ${error instanceof Error?error.message:"Try again."}`);}
      if(active){initialized.current=true;setReady(true);setTick(value=>value+1);}
    };void init();
    const changed=(event: StorageEvent)=>{if(event.key!==storageKey||event.newValue===seen.current||!event.newValue)return;try{const other=JSON.parse(event.newValue) as Local;if(other.writer===writer.current)return;const next=parseAccount(other.state);const cloud:Cloud={state:next,revision:other.revision,storage:"cloud"};conflictRef.current=cloud;setConflict(cloud);setStatus("This net changed in another tab. Review both copies before saving.");}catch{/* Invalid incoming state is never installed. */}};
    window.addEventListener("storage",changed);return()=>{active=false;window.removeEventListener("storage",changed);};
  },[install,persist,storageKey,userId,lock]);
  const save = useCallback(async () => {
    if(lockedRef.current||inFlight.current||conflictRef.current||!dirty.current)return;
    inFlight.current=true;const sent=generation.current;setStatus(browserSaved.current?"Saved in this browser · saving to account…":"Saving to account · browser recovery unavailable…");
    try {
      const saved=await request<Cloud>("/api/workspace/state",{method:"PUT",body:JSON.stringify({state:current.current,revision:revision.current})},userId);
      revision.current=saved.revision;dirty.current=generation.current!==sent||!!conflictRef.current;const savedHere=persist();setStatus(conflictRef.current?"Account conflict needs review; both copies are retained":dirty.current?(savedHere?"Saved in this browser · account save pending":"Browser recovery unavailable · account save pending"):"Saved to account");
      if(dirty.current)setTick(value=>value+1);
    }catch(error){
      if(error instanceof RequestError&&error.code==="account_changed")lock();
      else if(error instanceof RequestError&&error.status===409&&error.data&&typeof error.data.revision==="number") {const other={state:error.data.state,revision:error.data.revision,storage:"cloud" as const};conflictRef.current=other;setConflict(other);setStatus("Newer account changes found. Both copies are available below.");}
      else setStatus(`${browserSaved.current?"Saved in this browser":"Unsaved — download a backup"} · ${error instanceof Error?error.message:"account save failed"}`);
    }finally{inFlight.current=false;}
  },[persist,userId,lock]);
  useEffect(()=>{if(!ready)return;const timer=setTimeout(()=>void save(),700);return()=>clearTimeout(timer);},[ready,tick,save]);
  const update = useCallback((change:(old:AccountState)=>AccountState)=>{
    if(!initialized.current||lockedRef.current)return;
    install(change(current.current));dirty.current=true;const savedHere=persist();setStatus(`${savedHere?"Saved in this browser":"Browser recovery unavailable — download a backup"} · ${conflictRef.current?"resolve account conflict":"account save pending"}`);setTick(value=>value+1);
  },[install,persist]);
  const resolve = useCallback((choice:"account"|"merge")=>{
    const other=conflictRef.current;if(!other||lockedRef.current)return;
    const remote=parseAccount(other.state);
    const next=choice==="merge"?mergeAccounts(remote,current.current,()=>crypto.randomUUID()):remote;
    // Retain the displaced version for explicit export even after choosing the account copy.
    try {sessionStorage.setItem(`${storageKey}:recovery`,JSON.stringify(current.current));} catch {/* The visible export remains available before resolving. */}
    revision.current=other.revision;conflictRef.current=null;setConflict(null);install(next);dirty.current=true;const savedHere=persist();setStatus(`${choice==="merge"?"Copies combined as drafts":"Selected copy restored"} · ${savedHere?"account save pending":"browser recovery unavailable — download a backup"}`);setTick(value=>value+1);
  },[install,persist,storageKey]);
  const retry = useCallback(async()=>{if(!initialized.current||conflictRef.current||lockedRef.current)return;if(!dirty.current){const started=generation.current;try{const cloud=await request<Cloud>("/api/workspace/state",{},userId);const remote=parseAccount(cloud.state);if(generation.current!==started){conflictRef.current=cloud;setConflict(cloud);setStatus("The account was refreshed while you edited. Both copies are preserved.");return;}revision.current=cloud.revision;install(remote);persist();setStatus("Saved to account");}catch(error){if(error instanceof RequestError&&error.code==="account_changed")lock();else setStatus(error instanceof Error?error.message:"Account unavailable.");}}else void save();},[install,persist,save,userId,lock]);
  return {userId,state,ready,status,conflict,locked,lock,update,resolve,retry};
}
