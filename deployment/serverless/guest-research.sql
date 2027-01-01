-- Apply after secure-research.sql. Reports are read using guest JWT RLS.
-- The narrowly scoped worker is NOLOGIN and NOBYPASSRLS; only trusted RPCs can write.
create role portfolio_guest_worker nologin nobypassrls;
grant portfolio_guest_worker to postgres;
grant usage, create on schema public to portfolio_guest_worker;
create table public.portfolio_guest_reports (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 40000)
);
create index portfolio_guest_reports_owner_idx on public.portfolio_guest_reports(user_id, created_at desc);
alter table public.portfolio_guest_reports enable row level security;
alter table public.portfolio_guest_reports force row level security;
revoke all on public.portfolio_guest_reports from public, anon, authenticated, service_role;
grant select on public.portfolio_guest_reports to authenticated;
grant insert on public.portfolio_guest_reports to portfolio_guest_worker;
create policy portfolio_guest_read on public.portfolio_guest_reports for select to authenticated
  using ((select auth.uid()) = user_id and (select auth.jwt()->>'is_anonymous') = 'true');
create policy portfolio_guest_write on public.portfolio_guest_reports for insert to portfolio_guest_worker
  with check (user_id = nullif(current_setting('portfolio.guest_id',true),'')::uuid);
alter table public.portfolio_research_gate add column guest_user uuid;
grant select, update on public.portfolio_research_gate to portfolio_guest_worker;
grant select, insert, update on public.portfolio_research_usage to portfolio_guest_worker;
create policy portfolio_worker_gate on public.portfolio_research_gate for all to portfolio_guest_worker using (true) with check (true);
create policy portfolio_worker_usage on public.portfolio_research_usage for all to portfolio_guest_worker using (true) with check (true);

create function public.portfolio_claim_guest(p_user uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  d date := (now() at time zone 'UTC')::date;
  t uuid := gen_random_uuid();
  existing_count integer;
  last_request timestamptz;
  expiry timestamptz;
begin
  select expires_at into expiry from public.portfolio_research_gate where id=1 for update;
  if (select coalesce(sum(count),0) from public.portfolio_research_usage where day=d) >= 8 then return 'daily'; end if;
  select count,last_at into existing_count,last_request from public.portfolio_research_usage where day=d and user_id=p_user;
  if coalesce(existing_count,0) >= 3 then return 'daily'; end if;
  if expiry > now() then return 'busy'; end if;
  if last_request > now() - interval '60 seconds' then return 'cooldown'; end if;
  insert into public.portfolio_research_usage(day,user_id,count,last_at) values(d,p_user,1,now())
    on conflict(day,user_id) do update set count=public.portfolio_research_usage.count+1,last_at=now();
  update public.portfolio_research_gate set lease=t,expires_at=now()+interval '120 seconds',guest_user=p_user where id=1;
  return t::text;
end $$;
create function public.portfolio_save_guest(p_user uuid,p_lease uuid,p_payload jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.portfolio_research_gate where id=1 and lease=p_lease and guest_user=p_user and expires_at>now() for update;
  if not found then raise exception 'Invalid report lease'; end if;
  perform set_config('portfolio.guest_id',p_user::text,true);
  insert into public.portfolio_guest_reports(id,user_id,payload) values(p_lease,p_user,p_payload);
end $$;
create function public.portfolio_release_guest(p_lease uuid)
returns void language sql security definer set search_path = '' as $$
  update public.portfolio_research_gate set lease=null,expires_at=null,guest_user=null where id=1 and lease=p_lease;
$$;
alter function public.portfolio_claim_guest(uuid) owner to portfolio_guest_worker;
alter function public.portfolio_save_guest(uuid,uuid,jsonb) owner to portfolio_guest_worker;
alter function public.portfolio_release_guest(uuid) owner to portfolio_guest_worker;
revoke create on schema public from portfolio_guest_worker;
revoke all on function public.portfolio_claim_guest(uuid), public.portfolio_save_guest(uuid,uuid,jsonb), public.portfolio_release_guest(uuid) from public, anon, authenticated;
grant execute on function public.portfolio_claim_guest(uuid), public.portfolio_save_guest(uuid,uuid,jsonb), public.portfolio_release_guest(uuid) to service_role;
