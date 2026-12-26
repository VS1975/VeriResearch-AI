-- Secure serverless edition: separate owner-scoped reports and atomic limits.
create table if not exists public.portfolio_secure_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  created_at timestamptz not null default now(),
  payload jsonb not null check (jsonb_typeof(payload) = 'object')
);
create index if not exists portfolio_secure_reports_owner_idx on public.portfolio_secure_reports(user_id, created_at desc);
create table if not exists public.portfolio_research_usage (
  day date not null,
  user_id uuid not null,
  count integer not null default 0,
  last_at timestamptz not null default now(),
  primary key(day, user_id)
);
create table if not exists public.portfolio_research_gate (
  id integer primary key check (id = 1),
  lease uuid,
  expires_at timestamptz
);
insert into public.portfolio_research_gate(id) values (1) on conflict do nothing;
alter table public.portfolio_secure_reports enable row level security;
alter table public.portfolio_research_usage enable row level security;
alter table public.portfolio_research_gate enable row level security;
revoke all on public.portfolio_secure_reports, public.portfolio_research_usage, public.portfolio_research_gate from public, anon, authenticated;
grant select, insert, update, delete on public.portfolio_secure_reports, public.portfolio_research_usage, public.portfolio_research_gate to service_role;

create or replace function public.portfolio_claim_research(p_user uuid)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  d date := (now() at time zone 'UTC')::date;
  t uuid := gen_random_uuid();
  existing_count integer;
  last_request timestamptz;
  expiry timestamptz;
begin
  select expires_at into expiry from public.portfolio_research_gate where id = 1 for update;
  if expiry > now() then return null; end if;
  if (select coalesce(sum(count),0) from public.portfolio_research_usage where day = d) >= 8 then return null; end if;
  select count, last_at into existing_count, last_request from public.portfolio_research_usage where day = d and user_id = p_user;
  if coalesce(existing_count,0) >= 3 or last_request > now() - interval '60 seconds' then return null; end if;
  insert into public.portfolio_research_usage(day,user_id,count,last_at) values(d,p_user,1,now())
    on conflict (day,user_id) do update set count = public.portfolio_research_usage.count + 1, last_at = now();
  update public.portfolio_research_gate set lease=t, expires_at=now() + interval '120 seconds' where id=1;
  return t;
end $$;

create or replace function public.portfolio_release_research(p_lease uuid)
returns void language sql security invoker set search_path = '' as $$
  update public.portfolio_research_gate set lease=null, expires_at=null where id=1 and lease=p_lease;
$$;
revoke all on function public.portfolio_claim_research(uuid), public.portfolio_release_research(uuid) from public, anon, authenticated;
grant execute on function public.portfolio_claim_research(uuid), public.portfolio_release_research(uuid) to service_role;
