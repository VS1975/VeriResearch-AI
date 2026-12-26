-- Server-side report persistence. No direct public/client access.
create table if not exists public.portfolio_reports (
  id text primary key,
  payload jsonb not null check (jsonb_typeof(payload) = 'object')
);
alter table public.portfolio_reports enable row level security;
revoke all on table public.portfolio_reports from public, anon, authenticated;
grant select, insert, update, delete on table public.portfolio_reports to service_role;
