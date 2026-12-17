alter table public.mba_training_enrollments add column original_price_cents integer check(original_price_cents between 0 and 100000000);
alter table public.mba_training_enrollments add constraint mba_training_original_price_check check(original_price_cents is null or original_price_cents>=coalesce(agreed_price_cents,0));
-- Additive: existing enrollments, receipts, signed legacy files and certificates stay intact.
create table public.mba_training_contract_templates (
 version bigint generated always as identity primary key,
 title text not null check(length(title) between 1 and 180),
 body text not null check(length(body) between 1 and 40000),
 provider jsonb not null check(jsonb_typeof(provider)='object'),
 logo_base64 text not null check(length(logo_base64) between 100 and 2000000),
 logo_type text not null check(logo_type in ('image/png','image/jpeg')),
 approved boolean not null default false,
 created_by uuid not null references auth.users,
 created_at timestamptz not null default now()
);
create table public.mba_training_contracts (
 id uuid primary key default gen_random_uuid(),
 number bigint generated always as identity unique,
 enrollment_id uuid not null references public.mba_training_enrollments,
 parent_id uuid references public.mba_training_contracts,
 template_version bigint not null references public.mba_training_contract_templates,
 status text not null default 'rascunho' check(status in ('rascunho','gerado','aguardando','assinado','cancelado')),
 revision int not null default 1 check(revision>0),
 title text not null check(length(title) between 1 and 180),
 body text not null check(length(body) between 1 and 40000),
 finance jsonb not null check(jsonb_typeof(finance)='object'),
 created_by uuid not null references auth.users,
 updated_by uuid not null references auth.users,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 generated_at timestamptz,
 signed_at timestamptz,
 cancelled_at timestamptz
);
create index mba_training_contract_enrollment on public.mba_training_contracts(enrollment_id);
create index mba_training_contract_parent on public.mba_training_contracts(parent_id);
create unique index mba_training_contract_one_active on public.mba_training_contracts(enrollment_id)
 where parent_id is null and status<>'cancelado';
create unique index mba_training_contract_one_addendum on public.mba_training_contracts(parent_id)
 where parent_id is not null and status in ('rascunho','gerado','aguardando');
-- Files are private service-only database records, never public URLs.
create table public.mba_training_contract_files (
 contract_id uuid not null references public.mba_training_contracts,
 revision int not null,
 kind text not null check(kind in ('original','assinado')),
 pdf_base64 text not null check(length(pdf_base64) between 100 and 6000000),
 created_by uuid not null references auth.users,
 created_at timestamptz not null default now(),
 primary key(contract_id,revision,kind)
);
create table public.mba_training_contract_history (
 id bigint generated always as identity primary key,
 contract_id uuid not null references public.mba_training_contracts,
 actor uuid not null references auth.users,
 at_time timestamptz not null default now(),
 action text not null,
 revision int not null,
 previous jsonb,
 current jsonb not null
);
create index mba_training_contract_history_id on public.mba_training_contract_history(contract_id,at_time);
do $$ declare t text; begin
 foreach t in array array['mba_training_contract_templates','mba_training_contracts','mba_training_contract_files','mba_training_contract_history'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
  execute format('grant select,insert on public.%I to service_role',t);
 end loop;
end $$;
grant update on public.mba_training_contracts to service_role;
grant usage,select on sequence public.mba_training_contract_templates_version_seq,public.mba_training_contracts_number_seq,public.mba_training_contract_history_id_seq to service_role;

create function public.mba_training_contract_finance(p_enrollment uuid) returns jsonb
 language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('agreed_price_cents',e.agreed_price_cents,'original_price_cents',e.original_price_cents,'entry_cents',e.entry_cents,
 'entry_method',e.entry_method,'entry_due_on',e.entry_due_on,'payment_method',e.payment_method,
 'payment_installments',e.payment_installments,'payment_due_on',e.payment_due_on,
 'payment_terms',e.payment_terms,'payment_plan_version',e.payment_plan_version,
 'received',coalesce((select sum(r.amount) from public.mba_training_receipts r where r.enrollment_id=e.id and r.reversed_by is null),0),
 'deposit_received',coalesce((select sum(r.amount) from public.mba_training_receipts r where r.enrollment_id=e.id and r.reversed_by is null and r.kind='entrada'),0),
 'seat',e.seat)
 from public.mba_training_enrollments e where e.id=p_enrollment
 $$;
revoke all on function public.mba_training_contract_finance(uuid) from public,anon,authenticated;
grant execute on function public.mba_training_contract_finance(uuid) to service_role;

create function public.mba_training_contract_guard() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then
  if new.status<>'rascunho' or new.revision<>1 then raise exception 'invalid_initial_status'; end if;
  if not exists(select from public.mba_training_contract_templates where version=new.template_version and approved) then raise exception 'template_not_approved'; end if;
  if new.parent_id is not null and not exists(select from public.mba_training_contracts where id=new.parent_id and enrollment_id=new.enrollment_id and status='assinado') then raise exception 'invalid_parent'; end if;
  return new;
 end if;
 if old.id<>new.id or old.enrollment_id<>new.enrollment_id or old.number<>new.number or old.template_version<>new.template_version or old.parent_id is distinct from new.parent_id or old.created_by<>new.created_by or old.created_at<>new.created_at then raise exception 'immutable_identity'; end if;
 if old.status='cancelado' then raise exception 'immutable_cancelled'; end if;
 if old.status='assinado' and (new.status<>'cancelado' or new.title<>old.title or new.body<>old.body or new.finance<>old.finance or new.revision<>old.revision or new.signed_at is distinct from old.signed_at or new.generated_at is distinct from old.generated_at) then raise exception 'immutable_signed'; end if;
 if new.status='rascunho' then
   if old.status not in ('rascunho','gerado','aguardando') or new.revision<>old.revision+1 then raise exception 'invalid_revision'; end if;
 elsif new.revision<>old.revision or new.title<>old.title or new.body<>old.body or new.finance<>old.finance then raise exception 'immutable_document'; end if;
 if new.status='gerado' and (old.status<>'rascunho' or not exists(select from public.mba_training_contract_files where contract_id=new.id and revision=new.revision and kind='original')) then raise exception 'invalid_transition'; end if;
 if new.status='aguardando' and old.status<>'gerado' then raise exception 'invalid_transition'; end if;
 if new.status='assinado' and (old.status not in ('gerado','aguardando') or not exists(select from public.mba_training_contract_files where contract_id=new.id and revision=new.revision and kind='assinado')) then raise exception 'invalid_transition'; end if;
 return new;
end $$;
create trigger mba_training_contract_guard before insert or update on public.mba_training_contracts for each row execute function public.mba_training_contract_guard();

create function public.mba_training_contract_audit() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 insert into public.mba_training_contract_history(contract_id,actor,action,revision,previous,current)
 values(new.id,new.updated_by,case when tg_op='INSERT' then 'criado' when old.status<>new.status then new.status else 'editado' end,new.revision,
 case when tg_op='UPDATE' then to_jsonb(old) end,to_jsonb(new));
 return new;
end $$;
create trigger mba_training_contract_audit after insert or update on public.mba_training_contracts for each row execute function public.mba_training_contract_audit();
revoke all on function public.mba_training_contract_guard(),public.mba_training_contract_audit() from public,anon,authenticated;

-- Finalization is atomic, optimistic and locks the enrollment against a concurrent receipt/payment edit.
create function public.mba_training_contract_finalize(p_id uuid,p_revision int,p_pdf text,p_actor uuid) returns void
 language plpgsql security invoker set search_path='' as $$
 declare c public.mba_training_contracts;
 begin
 select * into strict c from public.mba_training_contracts where id=p_id for update;
 if c.status<>'rascunho' or c.revision<>p_revision then raise exception 'stale_draft'; end if;
 perform 1 from public.mba_training_enrollments where id=c.enrollment_id and seat<>'cancelada' for update;
 if not found or c.finance is distinct from public.mba_training_contract_finance(c.enrollment_id) then raise exception 'financial_terms_changed'; end if;
 insert into public.mba_training_contract_files(contract_id,revision,kind,pdf_base64,created_by) values(c.id,c.revision,'original',p_pdf,p_actor);
 update public.mba_training_contracts set status='gerado',generated_at=now(),updated_at=now(),updated_by=p_actor where id=c.id;
 end $$;
create function public.mba_training_contract_sign(p_id uuid,p_revision int,p_pdf text,p_actor uuid) returns void
 language plpgsql security invoker set search_path='' as $$
 declare c public.mba_training_contracts;
 begin
 select * into strict c from public.mba_training_contracts where id=p_id for update;
 if c.status not in ('gerado','aguardando') or c.revision<>p_revision then raise exception 'stale_contract'; end if;
 if not exists(select from public.mba_training_contract_files where contract_id=c.id and revision=c.revision and kind='original') then raise exception 'missing_original'; end if;
 insert into public.mba_training_contract_files(contract_id,revision,kind,pdf_base64,created_by) values(c.id,c.revision,'assinado',p_pdf,p_actor);
 update public.mba_training_contracts set status='assinado',signed_at=now(),updated_at=now(),updated_by=p_actor where id=c.id;
 end $$;
revoke all on function public.mba_training_contract_finalize(uuid,int,text,uuid),public.mba_training_contract_sign(uuid,int,text,uuid) from public,anon,authenticated;
grant execute on function public.mba_training_contract_finalize(uuid,int,text,uuid),public.mba_training_contract_sign(uuid,int,text,uuid) to service_role;

-- Keep old callers compatible through the existing validated pricing routine.
create function public.mba_training_save_payment_details(p_enrollment uuid,p_price integer,p_entry integer,p_entry_method text,p_entry_due date,p_method text,p_installments integer,p_due date,p_terms text,p_actor uuid,p_original integer) returns uuid
 language plpgsql security invoker set search_path='' as $$
 begin
 if p_original is not null and (p_original<p_price or p_original>100000000) then raise exception 'invalid_original'; end if;
 perform 1 from public.mba_training_enrollments where id=p_enrollment for update;
 if not found then raise exception 'missing_enrollment';end if;
 update public.mba_training_enrollments set original_price_cents=null where id=p_enrollment and original_price_cents is not null;
 perform public.mba_training_save_payment(p_enrollment,p_price,p_entry,p_entry_method,p_entry_due,p_method,p_installments,p_due,p_terms,p_actor);
 update public.mba_training_enrollments set original_price_cents=p_original where id=p_enrollment;
 return p_enrollment;
 end $$;
revoke all on function public.mba_training_save_payment_details(uuid,int,int,text,date,text,int,date,text,uuid,int) from public,anon,authenticated;
grant execute on function public.mba_training_save_payment_details(uuid,int,int,text,date,text,int,date,text,uuid,int) to service_role;

-- No changes to contracted commercial terms behind a generated or signed document.
create function public.mba_training_guard_formal_terms() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if current_setting('mba.contract_terms_edit',true)='approved_addendum' then return new; end if;
 if exists(select 1 from public.mba_training_contracts where enrollment_id=old.id and status in ('gerado','aguardando','assinado')) then raise exception 'formal_contract_terms_locked'; end if;
 return new;
end $$;
create trigger mba_training_guard_formal_terms before update of agreed_price_cents,original_price_cents,entry_cents,entry_method,entry_due_on,payment_method,payment_due_on,payment_terms,payment_installments on public.mba_training_enrollments for each row
 when (old.agreed_price_cents is distinct from new.agreed_price_cents or old.original_price_cents is distinct from new.original_price_cents or old.entry_cents is distinct from new.entry_cents or old.entry_method is distinct from new.entry_method or old.entry_due_on is distinct from new.entry_due_on or old.payment_method is distinct from new.payment_method or old.payment_due_on is distinct from new.payment_due_on or old.payment_terms is distinct from new.payment_terms or old.payment_installments is distinct from new.payment_installments)
 execute function public.mba_training_guard_formal_terms();
revoke all on function public.mba_training_guard_formal_terms() from public,anon,authenticated;
create function public.mba_training_contract_update_terms(p_id uuid,p_revision int,p_price int,p_entry int,p_entry_method text,p_entry_due date,p_method text,p_installments int,p_due date,p_terms text,p_actor uuid,p_original int) returns void
 language plpgsql security invoker set search_path='' as $$
 declare c public.mba_training_contracts;
 begin
 select * into strict c from public.mba_training_contracts where id=p_id for update;
 if c.status<>'rascunho' or c.revision<>p_revision then raise exception 'stale_draft'; end if;
 if c.parent_id is not null then
  if not exists(select from public.mba_training_contracts where id=c.parent_id and status='assinado') then raise exception 'invalid_addendum';end if;
  perform set_config('mba.contract_terms_edit','approved_addendum',true);
 end if;
 perform public.mba_training_save_payment_details(c.enrollment_id,p_price,p_entry,p_entry_method,p_entry_due,p_method,p_installments,p_due,p_terms,p_actor,p_original);
 perform set_config('mba.contract_terms_edit','',true);
 update public.mba_training_contracts set finance=public.mba_training_contract_finance(c.enrollment_id),revision=c.revision+1,updated_by=p_actor,updated_at=now() where id=c.id;
 end $$;
revoke all on function public.mba_training_contract_update_terms(uuid,int,int,int,text,date,text,int,date,text,uuid,int) from public,anon,authenticated;
grant execute on function public.mba_training_contract_update_terms(uuid,int,int,int,text,date,text,int,date,text,uuid,int) to service_role;

create unique index mba_training_lead_name_phone on public.mba_training_leads(phone,lower(btrim(name)));
alter table public.mba_training_leads drop constraint mba_training_leads_phone_key;

CREATE OR REPLACE FUNCTION public.mba_training_command(actor_id uuid, owner_id uuid, request_id uuid, op text, target_id uuid, d jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
 staff mba_training_staff; l mba_training_leads; e mba_training_enrollments; r mba_training_receipts;
 sid uuid; student uuid; eid uuid; total bigint; deposit bigint; capacity_limit int;
 privilege text; is_admin boolean; active_seat boolean; past mba_training_events;
begin
 if actor_id is null or owner_id is null or target_id is null or request_id is null or length(d::text)>12000 then raise exception 'invalid'; end if;
 select * into staff from mba_training_staff where id=actor_id and enabled for share;
 is_admin:=actor_id=owner_id or coalesce(staff.profile='admin',false);
 privilege:=case when op in ('lead','contact','convert') then 'crm' when op in ('pay','reverse','clear') then 'finance' else 'admin' end;
 if not is_admin and (privilege='admin' or not coalesce(privilege=any(staff.rights),false)) then raise exception 'denied'; end if;
 perform pg_advisory_xact_lock(hashtextextended(request_id::text,0));
 select * into past from mba_training_events where id=request_id;
 if found then
 if past.actor=actor_id and past.action=op and past.target=target_id and past.detail @> d then
 if op='enroll' then return (select id from mba_training_enrollments where student_id=target_id and session_id=(d->>'session')::uuid); end if;
 if op='convert' then return (select enrollment_id from mba_training_leads where id=target_id); end if;
 return target_id; end if;
 raise exception 'conflict';
 end if;
 insert into mba_training_events values(request_id,actor_id,clock_timestamp(),op,target_id,d);
 if op='staff' then
 if target_id in (actor_id,owner_id) or not exists(select from auth.users where id=target_id and lower(email)=lower(d->>'email') and email_confirmed_at is not null) then raise exception 'account'; end if;
 insert into mba_training_staff values(target_id,d->>'name',lower(d->>'email'),d->>'profile',(d->>'enabled')::boolean,array(select jsonb_array_elements_text(d->'rights')),(d->>'all')::boolean)
 on conflict(id) do update set name=excluded.name,email=excluded.email,profile=excluded.profile,enabled=excluded.enabled,rights=excluded.rights,all_leads=excluded.all_leads;
 elsif op='lead' then
 if not is_admin and (d->>'agent')::uuid is distinct from actor_id then raise exception 'denied'; end if;
 insert into mba_training_leads(id,name,phone,city,uf,email,source,course,agent,session_id,notes,offer,terms,follow_up)
 values(target_id,d->>'name',d->>'phone',d->>'city',d->>'uf',d->>'email',d->>'source',d->>'course',(d->>'agent')::uuid,(d->>'session')::uuid,d->>'notes',(d->>'offer')::int,d->>'terms',(d->>'follow')::timestamptz);
 elsif op='session' then
 perform 1 from mba_training_sessions where id=target_id and cancelled_at is null and ends_on>=(now() at time zone 'America/Araguaina')::date for update;
 if not found or coalesce(length(trim(d->>'notes')),0)<3 then raise exception 'session'; end if;
 if exists(select from mba_training_certificates c join mba_training_enrollments m on m.id=c.enrollment_id where m.session_id=target_id) then raise exception 'history'; end if;
 if (d->>'capacity')::int<(select count(*) from mba_training_enrollments where session_id=target_id and seat in ('paga','autorizada','legado')) then raise exception 'capacity'; end if;
 if (d->>'cancel')::boolean and exists(select from mba_training_enrollments where session_id=target_id and seat<>'cancelada') then raise exception 'active'; end if;
 update mba_training_events set detail=d||jsonb_build_object('previous',(select to_jsonb(g) from mba_training_sessions g where id=target_id)) where id=request_id;
 update mba_training_sessions set title=trim(d->>'title'),city=trim(d->>'city'),venue=d->>'venue',starts_on=(d->>'start')::date,ends_on=(d->>'end')::date,capacity=(d->>'capacity')::int,aircraft_model=d->>'aircraft',cancelled_at=case when (d->>'cancel')::boolean then now() end where id=target_id;
 elsif op='enroll' then
 sid:=(d->>'session')::uuid;
 perform 1 from mba_training_sessions where id=sid and cancelled_at is null for update;
 if not found then raise exception 'closed'; end if;
 insert into mba_training_enrollments(student_id,session_id,created_by) values(target_id,sid,actor_id) returning id into eid;
 return mba_training_save_payment_details(eid,(d->>'p_price')::int,(d->>'p_entry')::int,d->>'p_entry_method',(d->>'p_entry_due')::date,d->>'p_method',(d->>'p_installments')::int,(d->>'p_due')::date,d->>'p_terms',actor_id,(d->>'p_original')::int);
 elsif op in ('contact','convert') then
 select * into strict l from mba_training_leads where id=target_id for update;
 if not is_admin and not staff.all_leads and l.agent<>actor_id then raise exception 'denied'; end if;
 if l.enrollment_id is not null then
 if op='convert' then return l.enrollment_id; end if;
 raise exception 'converted';
 end if;
 if op='contact' then
 update mba_training_leads set stage=d->>'stage',loss=d->>'loss',last_contact=case when nullif(d->>'notes','') is null then last_contact else now() end,
 follow_up=(d->>'follow')::timestamptz,offer=(d->>'offer')::int,terms=d->>'terms' where id=l.id;
 else
 sid:=(d->>'session')::uuid;
 perform 1 from mba_training_sessions where id=sid and cancelled_at is null for update;
 if not found then raise exception 'closed'; end if;
 perform pg_advisory_xact_lock(hashtextextended(l.phone,1));
 if is_admin and nullif(d->>'student','') is not null and d->>'student'<>'new' then
 select id into student from mba_training_students where regexp_replace(phone,'[^0-9]','','g') in (l.phone,substr(l.phone,3)) and id=(d->>'student')::uuid for update;
 if student is null then raise exception 'existing_student';end if;
 end if;
 if student is null then
 if exists(select from mba_training_students where regexp_replace(phone,'[^0-9]','','g') in (l.phone,substr(l.phone,3)) and lower(btrim(full_name))=lower(btrim(l.name))) then raise exception 'existing_student'; end if;
 if is_admin and exists(select from mba_training_students where regexp_replace(phone,'[^0-9]','','g') in (l.phone,substr(l.phone,3))) and (d->>'student') is distinct from 'new' then raise exception 'existing_student';end if;
 insert into mba_training_students(full_name,phone,email,municipality,state,created_by) values(l.name,l.phone,l.email,l.city,l.uf,actor_id) returning id into student;
 end if;
 insert into mba_training_enrollments(student_id,session_id,created_by) values(student,sid,actor_id) returning id into eid;
 perform mba_training_save_payment_details(eid,(d->>'p_price')::int,(d->>'p_entry')::int,d->>'p_entry_method',(d->>'p_entry_due')::date,d->>'p_method',(d->>'p_installments')::int,(d->>'p_due')::date,d->>'p_terms',actor_id,(d->>'p_original')::int);
 update mba_training_leads set stage='convertido',session_id=sid,enrollment_id=eid,follow_up=null,loss=null where id=l.id;
 return eid;
 end if;
 elsif op in ('pay','reverse','clear','reserve','cancel') then
 select * into strict e from mba_training_enrollments where id=target_id for update;
 if e.seat='cancelada' or e.payment_plan_version<>1 then raise exception 'closed'; end if;
 select capacity into strict capacity_limit from mba_training_sessions where id=e.session_id and cancelled_at is null for update;
 if op='pay' then
 if (d->>'method') not in ('cartao_credito','cartao_debito') and (d->>'gross')::int<>(d->>'amount')::int then raise exception 'amount'; end if;
 if (d->>'date')::date>(now() at time zone 'America/Araguaina')::date then raise exception 'future'; end if;
 insert into mba_training_receipts(id,enrollment_id,actor,paid_on,kind,method,amount,gross,fee,reference,notes,cleared_on,actual_fee)
 values(request_id,e.id,actor_id,(d->>'date')::date,d->>'kind',d->>'method',(d->>'amount')::int,(d->>'gross')::int,(d->>'fee')::int,nullif(trim(d->>'reference'),''),d->>'notes',
 case when d->>'method' not in ('cartao_credito','cartao_debito') then (d->>'date')::date end,
 case when d->>'method' not in ('cartao_credito','cartao_debito') then (d->>'fee')::int end);
 elsif op in ('reverse','clear') then
 select * into strict r from mba_training_receipts where enrollment_id=e.id and id=(d->>'receipt')::uuid and reversed_by is null for update;
 if op='reverse' then
 if coalesce(length(trim(d->>'notes')),0)<3 then raise exception 'reason'; end if;
 update mba_training_receipts set reversed_by=request_id where id=r.id;
 else
 if r.cleared_on is not null or (d->>'date')::date is null or (d->>'date')::date>(now() at time zone 'America/Araguaina')::date or d->>'fee' is null then raise exception 'clearing'; end if;
 update mba_training_receipts set cleared_on=(d->>'date')::date,actual_fee=(d->>'fee')::int where id=r.id;
 end if;
 end if;
 select coalesce(sum(amount),0),coalesce(sum(amount) filter(where kind='entrada'),0) into total,deposit from mba_training_receipts where enrollment_id=e.id and reversed_by is null;
 if total>e.agreed_price_cents or deposit>e.entry_cents then raise exception 'overpayment'; end if;
 if op in ('reserve','cancel') and coalesce(length(trim(d->>'notes')),0)<3 then raise exception 'reason'; end if;
 if op='cancel' then
 if (d->>'retain')::int is null or (d->>'retain')::int not between 0 and total then raise exception 'refund'; end if;
 update mba_training_events set detail=d||jsonb_build_object('paid',total,'price',e.agreed_price_cents,'refund',total-(d->>'retain')::int) where id=request_id;
 update mba_training_enrollments set seat='cancelada' where id=e.id;
 return e.id;
 end if;
 active_seat:=op='reserve' or e.seat in ('legado','autorizada') or (deposit>=e.entry_cents and deposit>0) or (total>0 and total=e.agreed_price_cents);
 if active_seat and e.seat='pendente' and (select count(*) from mba_training_enrollments where session_id=e.session_id and seat in ('paga','autorizada','legado'))>=capacity_limit then raise exception 'full'; end if;
 update mba_training_enrollments set seat=case when op='reserve' then 'autorizada' when seat in ('legado','autorizada') then seat when active_seat then 'paga' else 'pendente' end where id=e.id;
 else raise exception 'invalid'; end if;
 return target_id;
end $function$;

create or replace function public.mba_training_capture_interest(
 p_owner uuid,p_name text,p_phone text,p_city text,p_uf text,p_course text,p_profile text,p_experience text,p_fingerprint text
) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_lead uuid;
begin
 if p_owner is null or not exists(select 1 from auth.users where id=p_owner) or
 length(trim(coalesce(p_name,''))) not between 2 and 150 or
 coalesce(p_phone,'') !~ '^55[1-9][0-9]{9,10}$' or
 length(trim(coalesce(p_city,''))) not between 2 and 100 or
 coalesce(p_uf,'') not in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO') or
 coalesce(p_course,'') not in ('Piloto de drone agrícola','Piloto de drone agrícola + CAAR','Treinamento corporativo') or
 (p_profile is not null and p_profile not in ('Busco uma nova profissão','Produtor rural','Prestador de serviços','Profissional do agro','Outro')) or
 (p_experience is not null and p_experience not in ('Nunca pilotei','Tenho alguma experiência','Já opero drones')) or
 coalesce(p_fingerprint,'') !~ '^[0-9a-f]{64}$' then raise exception 'invalid'; end if;
 -- Serialized rate check limits total event volume, even when a bot changes phones.
 perform pg_advisory_xact_lock(hashtextextended('mba-training-public-capture',0));
 if (select count(*) from public.mba_training_events where action='site_interest' and at_time>now()-interval '1 minute')>=40
 or (select count(*) from public.mba_training_events where action='site_interest' and at_time>now()-interval '10 minutes' and detail->>'fingerprint'=p_fingerprint)>=8
 then raise exception 'rate_limit';end if;
 -- Conflict with a pre-existing negotiation: do not change stage, assignment, course or terms.
 insert into public.mba_training_leads(name,phone,city,uf,course,source,agent,notes)
 values(trim(p_name),p_phone,trim(p_city),p_uf,p_course,'Site MBA Agro Drones',p_owner,'Interesse registrado pelo site')
 on conflict(phone,lower(btrim(name))) do nothing;
 select id into strict v_lead from public.mba_training_leads where phone=p_phone and lower(btrim(name))=lower(btrim(p_name));
 -- Repeat same interest within ten minutes is idempotent; different courses remain visible in history.
 if exists(select 1 from public.mba_training_events where action='site_interest' and target=v_lead and detail->>'course'=p_course and at_time>now()-interval '10 minutes') then return;end if;
 if (select count(*) from public.mba_training_events where action='site_interest' and target=v_lead and at_time>now()-interval '1 day')>=10 then raise exception 'rate_limit';end if;
 insert into public.mba_training_events(id,actor,target,action,detail)
 values(gen_random_uuid(),p_owner,v_lead,'site_interest',jsonb_build_object('course',p_course,'city',trim(p_city),'uf',p_uf,'profile',p_profile,'experience',p_experience,'fingerprint',p_fingerprint,'source','Site MBA Agro Drones','notice','2026-12-16','notes','Interesse recebido pelo site'));
end;
$$;
revoke all on function public.mba_training_capture_interest(uuid,text,text,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.mba_training_capture_interest(uuid,text,text,text,text,text,text,text,text) to service_role;

-- Responsible party is separate from the student; all existing values remain nullable.
alter table public.mba_training_students add column payer_name text check(length(payer_name)<=180),
 add column payer_document text check(payer_document is null or payer_document ~ '^([0-9]{11}|[0-9]{14})$'),
 add column payer_contact text check(length(payer_contact)<=400);
create table public.mba_training_receipt_documents (
 id uuid primary key default gen_random_uuid(),
 receipt_id uuid not null unique references public.mba_training_receipts,
 pdf_base64 text not null check(length(pdf_base64) between 100 and 6000000),
 created_by uuid not null references auth.users,
 created_at timestamptz not null default now()
);
alter table public.mba_training_receipt_documents enable row level security;
revoke all on public.mba_training_receipt_documents from public,anon,authenticated,service_role;
grant select,insert on public.mba_training_receipt_documents to service_role;
