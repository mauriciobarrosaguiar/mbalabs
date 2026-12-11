-- Proposta de migração para revisão. NÃO executar automaticamente na produção.
-- Tabela isolada, sem acesso direto de visitantes ou usuários autenticados.
begin;
create table public.mba_training_certificates (
  id uuid primary key default gen_random_uuid(),
  verification_code text not null unique default ('MBA-' || upper(replace(gen_random_uuid()::text, '-', ''))),
  public_name text not null check (length(btrim(public_name)) between 1 and 150),
  course_title text not null check (length(btrim(course_title)) between 1 and 200),
  theory_hours integer not null check (theory_hours >= 0),
  practice_hours integer not null check (practice_hours >= 0),
  completed_on date not null,
  city text not null check (length(btrim(city)) between 1 and 120),
  aircraft_model text check (aircraft_model is null or length(aircraft_model) <= 120),
  instructor text not null check (length(btrim(instructor)) between 1 and 150),
  status text not null default 'issued' check (status in ('issued','revoked')),
  issued_at timestamptz not null default now(),
  revoked_at timestamptz,
  constraint mba_training_code_format check (verification_code ~ '^MBA-[A-F0-9]{32}$'),
  constraint mba_training_hours check (theory_hours + practice_hours between 1 and 10000),
  constraint mba_training_revoke_state check ((status = 'issued' and revoked_at is null) or (status = 'revoked' and revoked_at is not null))
);
alter table public.mba_training_certificates enable row level security;
revoke all on table public.mba_training_certificates from public, anon, authenticated;
grant select, insert, update on table public.mba_training_certificates to service_role;
comment on table public.mba_training_certificates is 'Registro de certificados de cursos livres MBA; sem CPF ou outros dados privados; consulta mediada pelo servidor por código aleatório.';
commit;
