// hx generated 261102 — Are.na token verification is implemented by the handler.
import { workspaceHandler } from './handler.ts';
Deno.serve(workspaceHandler({url:Deno.env.get('SUPABASE_URL') ?? '',serviceKey:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''}));
