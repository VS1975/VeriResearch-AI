-- Apply after guest-research.sql. Browser guest IDs are verified by the API,
-- not Supabase Auth. Preserve old reports and reuse the atomic quota gate.
grant create on schema public to portfolio_guest_worker;
create table public.portfolio_browser_reports (
  id uuid primary key,
  user_id uuid not null,
  created_at timestamptz not null default now(),
  payload jsonb not null check (jsonb_typeof(payload)='object' and octet_length(payload::text)<=40000)
);
create index portfolio_browser_reports_owner_idx on public.portfolio_browser_reports(user_id,created_at desc);
alter table public.portfolio_browser_reports enable row level security;
alter table public.portfolio_browser_reports force row level security;
revoke all on public.portfolio_browser_reports from public,anon,authenticated,service_role;
grant select,insert on public.portfolio_browser_reports to portfolio_guest_worker;
create policy portfolio_browser_read on public.portfolio_browser_reports for select to portfolio_guest_worker
  using (user_id=nullif(current_setting('portfolio.guest_id',true),'')::uuid);
create policy portfolio_browser_write on public.portfolio_browser_reports for insert to portfolio_guest_worker
  with check (user_id=nullif(current_setting('portfolio.guest_id',true),'')::uuid);

create function public.portfolio_save_browser_report(p_user uuid,p_lease uuid,p_payload jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.portfolio_research_gate where id=1 and lease=p_lease and guest_user=p_user and expires_at>now() for update;
  if not found then raise exception 'Invalid report lease'; end if;
  perform set_config('portfolio.guest_id',p_user::text,true);
  insert into public.portfolio_browser_reports(id,user_id,payload) values(p_lease,p_user,p_payload);
end $$;
create function public.portfolio_read_browser_reports(p_user uuid,p_id uuid default null)
returns table(id uuid,created_at timestamptz,payload jsonb)
language plpgsql security definer set search_path='' as $$
begin
  perform set_config('portfolio.guest_id',p_user::text,true);
  return query select r.id,r.created_at,r.payload from public.portfolio_browser_reports r
    where r.user_id=p_user and (p_id is null or r.id=p_id) order by r.created_at desc limit 20;
end $$;
alter function public.portfolio_save_browser_report(uuid,uuid,jsonb) owner to portfolio_guest_worker;
alter function public.portfolio_read_browser_reports(uuid,uuid) owner to portfolio_guest_worker;
revoke create on schema public from portfolio_guest_worker;
revoke all on function public.portfolio_save_browser_report(uuid,uuid,jsonb),public.portfolio_read_browser_reports(uuid,uuid) from public,anon,authenticated;
grant execute on function public.portfolio_save_browser_report(uuid,uuid,jsonb),public.portfolio_read_browser_reports(uuid,uuid) to service_role;
