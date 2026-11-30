-- Esquema financeiro versionado, validado no CI antes da implantação.
begin;
create table public.agrovoo_finance_entries (
  id uuid primary key default gen_random_uuid(),
  scope_kind text not null check (scope_kind in ('empresa','usuario')),
  scope_id uuid not null,
  created_by uuid not null,
  request_id uuid not null default gen_random_uuid(),
  request_hash text check (request_hash is null or request_hash ~ '^[0-9a-f]{64}
  kind text not null check (kind in ('receita','despesa')),
  description text not null check (length(btrim(description)) between 1 and 180),
  category text not null check (length(btrim(category)) between 1 and 80),
  amount_cents bigint not null check (amount_cents between 1 and 99999999999),
  due_date date not null,
  competence_date date not null,
  os_id uuid,
  os_label text check (length(os_label) <= 120),
  cost_center text not null default '' check (length(cost_center) <= 120),
  counterparty text not null default '' check (length(counterparty) <= 120),
  status text not null default 'pendente' check (status in ('pendente','liquidado','cancelado')),
  settled_date date,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique(scope_kind,scope_id,request_id),
  check ((status='liquidado' and settled_date is not null) or (status<>'liquidado' and settled_date is null))
);
create index agrovoo_finance_scope_due_idx on public.agrovoo_finance_entries(scope_kind,scope_id,due_date);
create index agrovoo_finance_scope_comp_idx on public.agrovoo_finance_entries(scope_kind,scope_id,competence_date);
create index agrovoo_finance_scope_os_idx on public.agrovoo_finance_entries(scope_kind,scope_id,os_id);
alter table public.agrovoo_finance_entries enable row level security;
revoke all on public.agrovoo_finance_entries from public, anon, authenticated;
grant select,insert,update on public.agrovoo_finance_entries to service_role;
-- Sem políticas permissivas: acesso exclusivamente via API de servidor autorizada.
create table public.agrovoo_finance_audit (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.agrovoo_finance_entries(id),
  scope_kind text not null check (scope_kind in ('empresa','usuario')),
  scope_id uuid not null,
  actor_id uuid not null,
  action text not null check (action in ('criado','editado','liquidado','cancelado')),
  previous_row jsonb,
  new_row jsonb not null,
  created_at timestamptz not null default now()
);
create index agrovoo_finance_audit_scope_idx on public.agrovoo_finance_audit(scope_kind,scope_id,created_at);
alter table public.agrovoo_finance_audit enable row level security;
revoke all on public.agrovoo_finance_audit from public,anon,authenticated,service_role;
grant select,insert on public.agrovoo_finance_audit to service_role;
create function public.agrovoo_finance_record_audit() returns trigger
language plpgsql security invoker set search_path = '' as $
begin
  if TG_OP='UPDATE' then
    if old.status<>'pendente' or new.id<>old.id or new.scope_kind<>old.scope_kind
       or new.scope_id<>old.scope_id or new.created_by<>old.created_by
       or new.request_id<>old.request_id or new.request_hash is distinct from old.request_hash
       or new.created_at<>old.created_at or new.kind<>old.kind then
      raise exception 'Lançamento imutável ou alteração de identidade inválida' using errcode='23514';
    end if;
  end if;
  insert into public.agrovoo_finance_audit(entry_id,scope_kind,scope_id,actor_id,action,previous_row,new_row)
  values(new.id,new.scope_kind,new.scope_id,coalesce(new.updated_by,new.created_by),
    case when TG_OP='INSERT' then 'criado' when new.status='liquidado' then 'liquidado' when new.status='cancelado' then 'cancelado' else 'editado' end,
    case when TG_OP='UPDATE' then to_jsonb(old)-'request_hash' else null end,to_jsonb(new)-'request_hash');
  return new;
end;
$;
revoke all on function public.agrovoo_finance_record_audit() from public,anon,authenticated;
grant execute on function public.agrovoo_finance_record_audit() to service_role;
create trigger agrovoo_finance_audit_trigger after insert or update on public.agrovoo_finance_entries
for each row execute function public.agrovoo_finance_record_audit();
commit;
),
  kind text not null check (kind in ('receita','despesa')),
  description text not null check (length(btrim(description)) between 1 and 180),
  category text not null check (length(btrim(category)) between 1 and 80),
  amount_cents bigint not null check (amount_cents between 1 and 99999999999),
  due_date date not null,
  competence_date date not null,
  os_id uuid,
  os_label text check (length(os_label) <= 120),
  cost_center text not null default '' check (length(cost_center) <= 120),
  counterparty text not null default '' check (length(counterparty) <= 120),
  status text not null default 'pendente' check (status in ('pendente','liquidado','cancelado')),
  settled_date date,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check ((status='liquidado' and settled_date is not null) or (status<>'liquidado' and settled_date is null))
);
create index agrovoo_finance_scope_due_idx on public.agrovoo_finance_entries(scope_kind,scope_id,due_date);
create index agrovoo_finance_scope_comp_idx on public.agrovoo_finance_entries(scope_kind,scope_id,competence_date);
create index agrovoo_finance_scope_os_idx on public.agrovoo_finance_entries(scope_kind,scope_id,os_id);
alter table public.agrovoo_finance_entries enable row level security;
revoke all on public.agrovoo_finance_entries from public, anon, authenticated;
grant select,insert,update on public.agrovoo_finance_entries to service_role;
-- Sem políticas permissivas: acesso exclusivamente via API de servidor autorizada.
commit;
