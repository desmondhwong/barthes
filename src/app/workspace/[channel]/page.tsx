import Workspace from '@/workspace/Workspace';
export const metadata = {title:'Workspace',robots:{index:false,follow:false}};
export default async function Page({params}:{params:Promise<{channel:string}>}){const {channel}=await params;return <Workspace channelId={channel}/>;}
