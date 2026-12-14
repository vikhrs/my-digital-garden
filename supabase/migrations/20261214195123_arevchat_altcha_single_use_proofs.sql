create table public.arev_altcha_used (
  nonce text primary key check (nonce ~ '^[0-9a-f]{32}$'),
  expires_at timestamptz not null
);
create index arev_altcha_used_expiry on public.arev_altcha_used (expires_at);
alter table public.arev_altcha_used enable row level security;
revoke all on public.arev_altcha_used from public, anon, authenticated;
grant select, insert, delete on public.arev_altcha_used to service_role;
