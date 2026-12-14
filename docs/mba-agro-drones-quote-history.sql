begin;
create table public.mba_training_quote_revisions (
 owner_id uuid not null references auth.users(id),
 quote_id uuid not null,
 revision integer not null check (revision between 1 and 100000),
 reference text not null check (length(reference) between 10 and 80),
 company text not null check (length(trim(company)) between 1 and 180),
 net_cents bigint not null check (net_cents >= 0 and net_cents <= 1400000000),
 participants integer not null check (participants between 1 and 10),
 issued_at timestamptz not null,
 created_at timestamptz not null default now(),
 snapshot jsonb not null check (jsonb_typeof(snapshot)='object' and octet_length(snapshot::text)<=32000),
 pdf_base64 text not null check (length(pdf_base64) between 100 and 600000 and pdf_base64 like 'JVBERi0%'),
 primary key (owner_id,quote_id,revision),
 unique(owner_id,reference)
);
create index mba_training_quote_history_idx on public.mba_training_quote_revisions(owner_id,created_at desc,quote_id,revision);
alter table public.mba_training_quote_revisions enable row level security;
revoke all on public.mba_training_quote_revisions from public,anon,authenticated,service_role;
grant select,insert on public.mba_training_quote_revisions to service_role;
-- No public or authenticated policies: only the existing owner-checked server actions may access quotes.
commit;