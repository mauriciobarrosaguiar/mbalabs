-- Complemento transacional à operação de contato existente; não altera as tabelas.
create or replace function public.mba_training_update_contact(
 actor_id uuid, owner_id uuid, request_id uuid, op text, target_id uuid, d jsonb
) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare l public.mba_training_leads; staff public.mba_training_staff; v jsonb; v_agent uuid; v_session uuid; v_result uuid;
begin
 if op is distinct from 'contact' or jsonb_typeof(d->'edit') is distinct from 'object' then raise exception 'invalid';end if;
 -- Mesmo lock/idempotência do comando original, sem sobrescrever uma edição posterior em reenvio.
 perform pg_advisory_xact_lock(hashtextextended(request_id::text,0));
 if exists(select 1 from public.mba_training_events where id=request_id) then
  return public.mba_training_command(actor_id,owner_id,request_id,op,target_id,d);
 end if;
 select * into strict l from public.mba_training_leads where id=target_id for update;
 v=d->'edit';
 v_agent=l.agent;v_session=(v->>'session')::uuid;
 if v ? 'agent' and (v->>'agent')::uuid is distinct from l.agent then
  select * into staff from public.mba_training_staff where id=actor_id and enabled;
  if actor_id is distinct from owner_id and not coalesce(staff.profile='admin',false) then raise exception 'denied';end if;
  v_agent=(v->>'agent')::uuid;
  if v_agent is null or (v_agent is distinct from owner_id and not exists(select 1 from public.mba_training_staff where id=v_agent and enabled and (profile='admin' or 'crm'=any(rights)))) then raise exception 'agent';end if;
 end if;
 if v_session is distinct from l.session_id and v_session is not null and not exists(select 1 from public.mba_training_sessions where id=v_session and cancelled_at is null) then raise exception 'session';end if;
 -- O comando base autentica o ator, valida CRM/escopo, impede edição de convertido, audita e atualiza o funil.
 v_result=public.mba_training_command(actor_id,owner_id,request_id,op,target_id,d);
 update public.mba_training_leads set name=trim(v->>'name'),phone=v->>'phone',city=trim(v->>'city'),uf=v->>'uf',email=nullif(v->>'email',''),course=v->>'course',source=v->>'source',agent=v_agent,session_id=v_session where id=target_id;
 -- Inclui os valores anteriores sem alterar o conteúdo necessário à idempotência.
 update public.mba_training_events set detail=detail||jsonb_build_object('previous_contact',jsonb_build_object('name',l.name,'phone',l.phone,'city',l.city,'uf',l.uf,'email',l.email,'course',l.course,'source',l.source,'agent',l.agent,'session',l.session_id)) where id=request_id;
 return v_result;
end;
$$;
revoke all on function public.mba_training_update_contact(uuid,uuid,uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.mba_training_update_contact(uuid,uuid,uuid,text,uuid,jsonb) to service_role;
