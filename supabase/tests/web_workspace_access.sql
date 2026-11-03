begin;
do $$
declare r jsonb; ok boolean;
begin
 if has_table_privilege('anon','public.web_workspaces','SELECT') or has_table_privilege('authenticated','public.web_workspaces','SELECT') then raise exception 'Draft table publicly readable'; end if;
 if has_function_privilege('anon','public.barthes_save_workspace(text,jsonb,bigint)','EXECUTE') or has_function_privilege('authenticated','public.barthes_claim_publication(text,text,text,uuid)','EXECUTE') then raise exception 'Private RPC exposed'; end if;
 r := public.barthes_save_workspace('9999999999999999991','{"test":"first"}',0);
 if (r->>'revision')::bigint <> 1 or not (r->>'saved')::boolean then raise exception 'Create failed'; end if;
 r := public.barthes_save_workspace('9999999999999999991','{"test":"wrong"}',0);
 if (r->>'saved')::boolean or r->'state'->>'test' <> 'first' then raise exception 'Stale write overwrote'; end if;
 r := public.barthes_save_workspace('9999999999999999991','{"test":"second"}',1);
 if (r->>'revision')::bigint <> 2 then raise exception 'Update failed'; end if;
 ok := public.barthes_claim_publication('9999999999999999991','1','test','00000000-0000-0000-0000-000000000001');
 if not ok then raise exception 'Lease claim failed'; end if;
 ok := public.barthes_claim_publication('9999999999999999991','1','test','00000000-0000-0000-0000-000000000002');
 if ok then raise exception 'Second publisher entered'; end if;
 ok := public.barthes_claim_publication('9999999999999999992','1','test','00000000-0000-0000-0000-000000000002');
 if not ok then raise exception 'User isolation failed'; end if;
end $$;
rollback;
select 'passed: private grants, compare-and-swap drafts, exclusive publication leases, account isolation; fixtures rolled back' as verification;
