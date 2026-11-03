-- hx generated 261102 — private Are.na-authenticated web drafts and publication leases.
create table public.web_workspaces (
  user_id text primary key check (user_id ~ '^[1-9][0-9]{0,18}$'),
  state jsonb not null check (jsonb_typeof(state) = 'object' and octet_length(state::text) <= 2200000),
  revision bigint not null check (revision > 0),
  updated_at timestamptz not null default now()
);
alter table public.web_workspaces enable row level security;
revoke all on public.web_workspaces from public, anon, authenticated;
grant select, insert, update, delete on public.web_workspaces to service_role;
comment on table public.web_workspaces is 'Private web drafts. Edge function authenticates Are.na /me before using service_role. Never exposed by public reader.';

create table public.web_publication_locks (
  user_id text not null check (user_id ~ '^[1-9][0-9]{0,18}$'),
  channel_id text not null check (channel_id ~ '^[1-9][0-9]{0,18}$'),
  local_id text not null check (length(local_id) between 1 and 160),
  lease_id uuid not null,
  expires_at timestamptz not null,
  primary key (user_id, channel_id, local_id)
);
alter table public.web_publication_locks enable row level security;
revoke all on public.web_publication_locks from public, anon, authenticated;
grant select, insert, update, delete on public.web_publication_locks to service_role;

create function public.barthes_save_workspace(p_user_id text, p_state jsonb, p_revision bigint)
returns jsonb language plpgsql set search_path = '' as $$
declare saved public.web_workspaces; did_save boolean := false;
begin
  if p_revision < 0 then raise exception 'Invalid revision'; end if;
  if p_revision = 0 then
    insert into public.web_workspaces (user_id, state, revision)
    values (p_user_id, p_state, 1) on conflict (user_id) do nothing returning * into saved;
    did_save := found;
  else
    update public.web_workspaces set state = p_state, revision = revision + 1, updated_at = now()
    where user_id = p_user_id and revision = p_revision returning * into saved;
    did_save := found;
  end if;
  if not did_save then select * into saved from public.web_workspaces where user_id = p_user_id; end if;
  return jsonb_build_object('saved', did_save, 'state', saved.state, 'revision', coalesce(saved.revision, 0));
end;
$$;
revoke all on function public.barthes_save_workspace(text,jsonb,bigint) from public, anon, authenticated;
grant execute on function public.barthes_save_workspace(text,jsonb,bigint) to service_role;

create function public.barthes_claim_publication(p_user_id text, p_channel_id text, p_local_id text, p_lease_id uuid)
returns boolean language plpgsql set search_path = '' as $$
declare claimed boolean;
begin
  insert into public.web_publication_locks (user_id, channel_id, local_id, lease_id, expires_at)
  values (p_user_id, p_channel_id, p_local_id, p_lease_id, now() + interval '120 seconds')
  on conflict (user_id, channel_id, local_id) do update
  set lease_id = excluded.lease_id, expires_at = excluded.expires_at
  where public.web_publication_locks.expires_at < now()
     or public.web_publication_locks.lease_id = excluded.lease_id;
  claimed := found;
  return claimed;
end;
$$;
revoke all on function public.barthes_claim_publication(text,text,text,uuid) from public, anon, authenticated;
grant execute on function public.barthes_claim_publication(text,text,text,uuid) to service_role;
