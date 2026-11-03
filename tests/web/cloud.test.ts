// hx generated 261102 — edge trust boundary and revision conflict checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceHandler} from '../../supabase/functions/barthes-workspace/handler';
const env = {url:'https://database.example',serviceKey:'service-only-test-key'};
const req = (method='GET',body?: unknown) => new Request('https://edge.example',{method,headers:{'x-arena-token':'test-arena-token','content-type':'application/json'},body:body === undefined ? undefined : JSON.stringify(body)});
test('unauthenticated calls never reach Are.na or database',async()=>{
  let calls=0; const handler=workspaceHandler(env,async()=>{calls++;throw new Error();});
  assert.equal((await handler(new Request('https://edge.example'))).status,401); assert.equal(calls,0);
});
test('revoked Are.na token never reaches private database',async()=>{
  const urls:string[]=[];const handler=workspaceHandler(env,async input=>{urls.push(String(input));return new Response('',{status:401});});
  assert.equal((await handler(req())).status,401);assert.deepEqual(urls,['https://api.are.na/v3/me']);
});
test('verified identity replaces caller-supplied user identity and credentials stay on their own origins',async()=>{
  const handler=workspaceHandler(env,async(input,init)=>{
    const url=String(input), headers=init?.headers as Record<string,string>;
    if(url.includes('api.are.na')){assert.equal(headers.Authorization,'Bearer test-arena-token');assert.equal(headers.apikey,undefined);return Response.json({id:2471});}
    assert.equal(headers.Authorization,'Bearer service-only-test-key');assert.equal(JSON.parse(String(init?.body)).p_user_id,'2471');
    return Response.json({saved:true,state:{drafts:[]},revision:1});
  });
  const response=await handler(req('PUT',{userId:'999',state:{drafts:[]},revision:0}));
  assert.equal(response.status,200);assert.equal((await response.json()).revision,1);
});
test('conflicting revision returns recoverable remote state and 409',async()=>{
  const handler=workspaceHandler(env,async input=>String(input).includes('api.are.na')?Response.json({id:2471}):Response.json({saved:false,state:{drafts:['remote']},revision:4}));
  const response=await handler(req('PUT',{state:{drafts:['local']},revision:2}));
  assert.equal(response.status,409);assert.deepEqual((await response.json()).state,{drafts:['remote']});
});
test('invalid and oversized payloads never reach database',async()=>{
  let calls=0;const handler=workspaceHandler(env,async()=>{calls++;return Response.json({id:2471});});
  assert.equal((await handler(req('PUT',{state:[],revision:0}))).status,400);
  assert.equal((await handler(req('PUT',{state:{text:'x'.repeat(2_100_001)},revision:0}))).status,413);assert.equal(calls,2);
});
test('publication lock scoped to verified user and unsafe identities rejected',async()=>{
  let calls=0;const handler=workspaceHandler(env,async(input,init)=>{calls++;if(String(input).includes('api.are.na'))return Response.json({id:2471}); const body=JSON.parse(String(init?.body));assert.equal(body.p_user_id,'2471');assert.equal(body.p_channel_id,'5949370');return Response.json(false);});
  const body={action:'claim-publication',channelId:'5949370',localId:'draft-1',leaseId:'00000000-0000-0000-0000-000000000001'};
  assert.deepEqual(await (await handler(req('POST',body))).json(),{acquired:false});
  assert.equal((await handler(req('POST',{...body,localId:'x&user_id=eq.1'}))).status,400);assert.equal(calls,3);
});
