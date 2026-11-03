"use client";
import {useEffect} from "react";
import {Frame,OpenNet,SignIn,useSession} from "./Shell";
export default function Home(){const {session,error,retry}=useSession();useEffect(()=>{if(session?.user)location.replace("/my");},[session]);return <Frame><main id="workspace-main" className="ws-home"><SignIn session={session} error={error} retry={retry}/><div className="ws-home-secondary"><OpenNet/><p>Reading a public net needs no login.</p><a href="/s/hlc">Explore HLC field notes <span aria-hidden="true">↗</span></a></div><div className="ws-home-foot"><span>Notes, their links, and the space between.</span><span>Local Markdown folders are optional.</span></div></main></Frame>;}
