begin;
create table public.mba_training_contract_settings (
 id boolean primary key default true check(id),
 provider_cpf text not null check(provider_cpf ~ '^[0-9]{11}$'),
 provider_address text not null check(length(trim(provider_address)) between 1 and 350),
 provider_contact text not null check(length(trim(provider_contact)) between 1 and 200),
 updated_by uuid not null,
 updated_at timestamptz not null default now()
);
alter table public.mba_training_contract_settings enable row level security;
revoke all on public.mba_training_contract_settings from public,anon,authenticated;
grant select,insert,update on public.mba_training_contract_settings to service_role;
create policy mba_training_contracts_private on storage.objects as restrictive for all to anon, authenticated using (bucket_id <> 'mba-training-signed-contracts') with check (bucket_id <> 'mba-training-signed-contracts');
commit;