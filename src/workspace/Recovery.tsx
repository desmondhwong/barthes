"use client";
import {downloadFile} from "./model";
import {useAccount} from "./useAccount";
export function AccountRecovery({account}:{account:ReturnType<typeof useAccount>}) {
  if(account.locked)return <section className="ws-banner ws-error" role="alert"><p>Your account changed in another tab. This account’s drafts are preserved. Reload to reconnect before editing or publishing.</p><button onClick={()=>location.reload()}>Reload to reconnect</button><button onClick={()=>downloadFile("barthes-account-recovery.json",JSON.stringify({format:"barthes-workspace",version:1,userId:account.userId,state:account.state},null,2),"application/json")}>Download preserved drafts</button></section>;
  if(!account.conflict)return null;
  const backup=(state:unknown)=>JSON.stringify({format:"barthes-workspace",version:1,userId:account.userId,state},null,2);
  return <section className="ws-banner ws-recovery" aria-label="Account conflict"><h2>Two saved copies need review</h2><p>This browser and your account or another tab have different work. Combining keeps competing edits as separate unpublished recovery notes.</p><div className="ws-inline"><button onClick={()=>downloadFile("barthes-browser-recovery.json",backup(account.state),"application/json")}>Download this browser’s copy</button><button onClick={()=>downloadFile("barthes-account-recovery.json",backup(account.conflict!.state),"application/json")}>Download account copy</button><button onClick={()=>account.resolve("merge")}>Keep both as drafts</button><button onClick={()=>account.resolve("account")}>Use account copy</button></div></section>;
}
