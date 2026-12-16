-- Executar em uma única transação pelo migrador. Não apagar as tabelas no rollback.
create table public.mba_training_staff (
 id uuid primary key references auth.users, name text not null check(length(name) between 2 and 120),
 email text unique not null, profile text not null check(profile in ('comercial','financeiro','admin')),
 enabled boolean not null, rights text[] not null, all_leads boolean not null default false
);
create table public.mba_training_leads (
 id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
 name text not null check(length(name) between 2 and 150),
 phone text unique not null check(phone ~ '^55[1-9][0-9]{9,10}$'),
 city text not null check(length(city) between 2 and 100), uf text not null check(uf ~ '^[A-Z]{2}$'),
 course text not null check(length(course) between 2 and 180), email text check(length(email)<=200),
 source text not null, agent uuid not null references auth.users,
 session_id uuid references public.mba_training_sessions,
 stage text not null default 'novo' check(stage in ('novo','contato','negociacao','aguardando','convertido','perdido')),
 last_contact timestamptz, follow_up timestamptz, offer integer check(offer between 0 and 100000000),
 terms text, notes text, loss text, enrollment_id uuid unique references public.mba_training_enrollments,
 check ((stage='convertido')=(enrollment_id is not null)),
 check(stage<>'perdido' or coalesce(length(trim(loss)),0)>0)
);
create index mba_training_agent on public.mba_training_leads(agent,follow_up);
create table public.mba_training_events(
 id uuid primary key, actor uuid not null references auth.users, at_time timestamptz not null default clock_timestamp(),
 action text not null, target uuid not null, detail jsonb not null
);
create index mba_training_history on public.mba_training_events(target,at_time);
alter table public.mba_training_sessions add column venue text check(length(venue)<=300), add column cancelled_at timestamptz;
-- Matrículas anteriores já ocupavam vaga, sem inferir nenhum recebimento.
alter table public.mba_training_enrollments add column seat text not null default 'legado'
 check(seat in ('legado','pendente','autorizada','paga','cancelada'));
alter table public.mba_training_enrollments alter column seat set default 'pendente';
create table public.mba_training_receipts(
 id uuid primary key references public.mba_training_events, enrollment_id uuid not null references public.mba_training_enrollments,
 actor uuid not null references auth.users, paid_on date not null,
 kind text not null check(kind in ('entrada','saldo','outro')),
 method text not null check(method in ('pix','dinheiro','cartao_credito','cartao_debito','boleto','transferencia','outro')),
 amount integer not null check(amount between 1 and 100000000),
 gross integer not null check(gross between amount and 200000000),
 fee integer not null check(fee between 0 and gross), reference text unique,
 notes text, reversed_by uuid unique references public.mba_training_events,
 cleared_on date, actual_fee integer check(actual_fee between 0 and gross),
 check(cleared_on is null or cleared_on>=paid_on)
);
create index mba_training_payments on public.mba_training_receipts(enrollment_id);
do $$
declare t text;
begin
 foreach t in array array['mba_training_staff','mba_training_events','mba_training_leads','mba_training_receipts'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
 execute format('grant select on public.%I to service_role',t);
 end loop;
end $$;

create function public.mba_training_command(actor_id uuid, owner_id uuid, request_id uuid, op text, target_id uuid, d jsonb)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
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
 return mba_training_save_payment(eid,(d->>'p_price')::int,(d->>'p_entry')::int,d->>'p_entry_method',(d->>'p_entry_due')::date,d->>'p_method',(d->>'p_installments')::int,(d->>'p_due')::date,d->>'p_terms',actor_id);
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
 select id into student from mba_training_students where regexp_replace(phone,'[^0-9]','','g') in (l.phone,substr(l.phone,3)) and id=(d->>'student')::uuid and is_admin for update;
 if student is null then
 if exists(select from mba_training_students where regexp_replace(phone,'[^0-9]','','g') in (l.phone,substr(l.phone,3))) then raise exception 'existing_student'; end if;
 insert into mba_training_students(full_name,phone,email,municipality,state,created_by) values(l.name,l.phone,l.email,l.city,l.uf,actor_id) returning id into student;
 end if;
 insert into mba_training_enrollments(student_id,session_id,created_by) values(student,sid,actor_id) returning id into eid;
 perform mba_training_save_payment(eid,(d->>'p_price')::int,(d->>'p_entry')::int,d->>'p_entry_method',(d->>'p_entry_due')::date,d->>'p_method',(d->>'p_installments')::int,(d->>'p_due')::date,d->>'p_terms',actor_id);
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
end $$;
revoke all on function public.mba_training_command(uuid,uuid,uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.mba_training_command(uuid,uuid,uuid,text,uuid,jsonb) to service_role;

create function public.mba_training_guard_terms() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if old.seat='cancelada' or exists(select from mba_training_receipts where enrollment_id=old.id and reversed_by is null)
 then raise exception 'locked'; end if;
 return new;
end $$;
revoke all on function public.mba_training_guard_terms() from public,anon,authenticated;
create trigger training_guard_terms before update of agreed_price_cents,entry_cents,payment_method,payment_due_on,payment_terms,payment_installments on public.mba_training_enrollments for each row execute function public.mba_training_guard_terms();
