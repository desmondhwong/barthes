"use client";
// hx generated 261102 — shared account entry and navigation.
import {useEffect,useState} from "react";
import {channelIdentity, request, type User} from "./model";
export type Session = {user:User|null;configured:boolean};
export function useSession() {
  const [session,setSession]=useState<Session|null>(null),[error,setError]=useState("");
  const load=()=>request<Session>("/api/auth/session").then(setSession).catch(error=>setError(error.message));
  useEffect(()=>{void load();},[]);
  return {session,error,retry:load};
}
export function Frame({children,user,theme="light",onTheme}:{children:React.ReactNode;user?:User|null;theme?:"light"|"dark";onTheme?:()=>void}) {
  const [error,setError]=useState("");
  async function signOut(){try{await request("/api/auth/logout",{method:"POST",body:"{}"},user?.id);location.assign("/");}catch(error){setError(error instanceof Error?error.message:"Sign-out failed. Try again.");}}
  return <div className="barthes-workspace" data-theme={theme}>
    <link rel="stylesheet" href="/workspace.css"/>
    <a className="ws-skip" href="#workspace-main">Skip to work</a>
    <header className="ws-header"><a className="ws-brand" href="/">Barthes</a><nav aria-label="Application"><a href="/my">My nets</a><a href="/s/hlc">Read an example</a></nav><div className="ws-account">{onTheme&&<button type="button" onClick={onTheme} aria-label={`Switch to ${theme==="light"?"dark":"light"} theme`}>{theme==="light"?"Dark":"Light"}</button>}{user&&<><span className="ws-user">{user.name||user.slug}</span><button type="button" onClick={()=>void signOut()}>Sign out</button></>}</div></header>
    {error&&<p role="alert" className="ws-banner ws-error">{error}</p>}{children}
  </div>;
}
export function SignIn({session,error,retry,next="/my"}:{session:Session|null;error?:string;retry:()=>unknown;next?:string}) {
  const [authError,setAuthError]=useState("");
  useEffect(()=>{const code=new URLSearchParams(location.search).get("error");const messages:Record<string,string>={oauth_cancelled:"Sign-in was cancelled. You can try again.",oauth_expired:"That sign-in request expired. Please connect again.",oauth_failed:"Are.na could not complete sign-in. Please try again.",not_configured:"Are.na sign-in is temporarily unavailable."};if(code)setAuthError(messages[code]||"Sign-in could not finish. Please try again.");},[]);
  return <div className="ws-signin"><h1>Write a net. Follow its links.</h1><p>Turn an Are.na channel into a workspace for connected notes. Write, read and publish with your Are.na account.</p>{authError&&<p role="alert" className="ws-error">{authError}</p>}{error&&<p role="alert" className="ws-error">{error} <button onClick={()=>void retry()}>Try again</button></p>}
    {session?.user?<a className="ws-button ws-primary" href="/my">Open my nets</a>:session?.configured===false?<><p role="status">Are.na sign-in is temporarily unavailable.</p><button onClick={()=>void retry()}>Check again</button></>:<a className="ws-button ws-primary" href={`/api/auth/login?next=${encodeURIComponent(next)}`}>Continue with Are.na <span aria-hidden="true">↗</span></a>}
    <p className="ws-caption">Are.na handles sign-up and login. Barthes asks for access to read and publish your notes.</p>
  </div>;
}
export function OpenNet({workspace=false}:{workspace?:boolean}) {
  const [value,setValue]=useState(""),[error,setError]=useState("");
  function submit(event:React.FormEvent){event.preventDefault();try{const channel=channelIdentity(value);location.assign(`${workspace?"/workspace":"/n"}/${encodeURIComponent(channel)}`);}catch(error){setError((error as Error).message);}}
  return <form className="ws-open-form" onSubmit={submit}><label htmlFor={workspace?"workspace-channel":"public-channel"}>{workspace?"Open another channel":"Open a public net"}</label><div className="ws-inline"><input id={workspace?"workspace-channel":"public-channel"} value={value} onChange={event=>setValue(event.target.value)} placeholder="Are.na channel URL or ID" required autoComplete="off"/><button type="submit">Open</button></div>{error&&<p className="ws-error" role="alert">{error}</p>}</form>;
}
