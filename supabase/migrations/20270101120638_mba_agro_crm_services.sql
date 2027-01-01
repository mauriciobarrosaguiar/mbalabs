-- Isolated agricultural commercial records; no changes to training payment or enrollment logic.
create table public.mba_agro_service_leads (
 id uuid primary key default gen_random_uuid(),
 created_at timestamptz not null default now(),
 name text not null check(length(name) between 2 and 150),
 phone text not null check(phone ~ '^55[1-9][0-9]{9,10}$'),
 city text not null check(length(city) between 2 and 100),
 uf text not null check(uf ~ '^[A-Z]{2}$'),
 service text not null check(service in ('pulverizacao','solidos','mapeamento')),
 email text check(length(email)<=200),
 farm text check(length(farm)<=200),
 source text not null check(length(source) between 1 and 120),
 agent uuid not null references auth.users,
 stage text not null default 'novo' check(stage in ('novo','contato','negociacao','aguardando','convertido','perdido')),
 follow_up timestamptz, notes text check(length(notes)<=2000),
 offer integer check(offer between 0 and 100000000),
 loss text, check(stage<>'perdido' or coalesce(length(trim(loss)),0)>0)
);
create index mba_agro_service_agent on public.mba_agro_service_leads(agent,stage);
create table public.mba_agro_service_quotes (
 id uuid primary key references public.mba_training_events,
 lead_id uuid not null references public.mba_agro_service_leads,
 actor uuid not null references auth.users,
 created_at timestamptz not null default now(),
 service text not null check(service in ('pulverizacao','solidos','mapeamento')),
 area numeric(12,2) not null check(area>0 and area<=1000000),
 rate integer not null check(rate>0),
 fixed integer not null check(fixed>=0),
 total integer generated always as ((round(area*rate)+fixed)::integer) stored check(total between 1 and 100000000),
 notes text check(length(notes)<=2000)
);
create index mba_agro_quotes_lead on public.mba_agro_service_quotes(lead_id,created_at desc);
alter table public.mba_agro_service_leads enable row level security;
alter table public.mba_agro_service_quotes enable row level security;
revoke all on public.mba_agro_service_leads,public.mba_agro_service_quotes from public,anon,authenticated,service_role;
grant select on public.mba_agro_service_leads,public.mba_agro_service_quotes to service_role;

-- Service-only RPC: privileged internal functions follow the existing server-only actor model.
create function public.mba_agro_move_lead(actor_id uuid,owner_id uuid,request_id uuid,target_id uuid,old_stage text,new_stage text,reason text,is_service boolean)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare staff public.mba_training_staff; is_admin boolean; current_stage text; assigned uuid; enrolled uuid;
begin
 if actor_id is null or owner_id is null or request_id is null or target_id is null or is_service is null or old_stage is null or new_stage is null or old_stage=new_stage or new_stage not in ('novo','contato','negociacao','aguardando','convertido','perdido') or (new_stage='perdido' and (coalesce(length(btrim(reason)),0)=0 or length(reason)>300)) then raise exception 'invalid'; end if;
 select * into staff from public.mba_training_staff where id=actor_id and enabled for share;
 is_admin:=actor_id=owner_id or coalesce(staff.profile='admin',false);
 if not is_admin and not coalesce('crm'=any(staff.rights),false) then raise exception 'denied'; end if;
 if is_service then
  select stage,agent into strict current_stage,assigned from public.mba_agro_service_leads where id=target_id for update;
 else
  select stage,agent,enrollment_id into strict current_stage,assigned,enrolled from public.mba_training_leads where id=target_id for update;
  if enrolled is not null or new_stage='convertido' or current_stage='convertido' then raise exception 'converted'; end if;
 end if;
 if not is_admin and not coalesce(staff.all_leads,false) and assigned<>actor_id then raise exception 'denied'; end if;
 if current_stage<>old_stage then raise exception 'stale'; end if;
 if is_service then
  update public.mba_agro_service_leads set stage=new_stage,loss=case when new_stage='perdido' then btrim(reason) else null end where id=target_id;
 else
  update public.mba_training_leads set stage=new_stage,loss=case when new_stage='perdido' then btrim(reason) else null end where id=target_id;
 end if;
 insert into public.mba_training_events(id,actor,action,target,detail) values(request_id,actor_id,case when is_service then 'service_stage_move' else 'stage_move' end,target_id,jsonb_build_object('previous_stage',current_stage,'stage',new_stage,'reason',case when new_stage='perdido' then btrim(reason) end));
 return target_id;
end $$;
revoke all on function public.mba_agro_move_lead(uuid,uuid,uuid,uuid,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.mba_agro_move_lead(uuid,uuid,uuid,uuid,text,text,text,boolean) to service_role;

create function public.mba_agro_service_command(actor_id uuid,owner_id uuid,request_id uuid,op text,target_id uuid,d jsonb)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare staff public.mba_training_staff; is_admin boolean; lead public.mba_agro_service_leads; assigned uuid; total_cents integer;
begin
 if actor_id is null or owner_id is null or request_id is null or target_id is null or op is null or d is null or length(d::text)>12000 or op not in ('create','edit','quote') then raise exception 'invalid'; end if;
 select * into staff from public.mba_training_staff where id=actor_id and enabled for share;
 is_admin:=actor_id=owner_id or coalesce(staff.profile='admin',false);
 if not is_admin and not coalesce('crm'=any(staff.rights),false) then raise exception 'denied'; end if;
 if op<>'create' then
  select * into strict lead from public.mba_agro_service_leads where id=target_id for update;
  if not is_admin and not coalesce(staff.all_leads,false) and lead.agent<>actor_id then raise exception 'denied'; end if;
 end if;
 insert into public.mba_training_events(id,actor,action,target,detail) values(request_id,actor_id,'service_'||op,target_id,d);
 if op='quote' then
  insert into public.mba_agro_service_quotes(id,lead_id,actor,service,area,rate,fixed,notes)
   values(request_id,target_id,actor_id,lead.service,(d->>'area')::numeric,(d->>'rate')::integer,(d->>'fixed')::integer,d->>'notes') returning total into total_cents;
  update public.mba_agro_service_leads set offer=total_cents where id=target_id;
 else
  assigned:=coalesce(case when is_admin then nullif(d->>'agent','')::uuid end,lead.agent,actor_id);
  if assigned<>actor_id and assigned<>owner_id and assigned is distinct from lead.agent and not exists(select from public.mba_training_staff s where s.id=assigned and s.enabled and (s.profile='admin' or 'crm'=any(s.rights))) then raise exception 'agent'; end if;
  if op='create' then
   insert into public.mba_agro_service_leads(id,name,phone,city,uf,service,email,farm,source,agent,notes,follow_up)
   values(target_id,d->>'name',d->>'phone',d->>'city',d->>'uf',d->>'service',d->>'email',d->>'farm',d->>'source',assigned,d->>'notes',(d->>'follow_up')::timestamptz);
  else
   -- Keep already issued quotes intact. A changed service must receive a new quote.
   update public.mba_agro_service_leads set name=d->>'name',phone=d->>'phone',city=d->>'city',uf=d->>'uf',service=d->>'service',email=d->>'email',farm=d->>'farm',source=d->>'source',agent=assigned,notes=d->>'notes',follow_up=(d->>'follow_up')::timestamptz,offer=case when service=d->>'service' then offer else null end where id=target_id;
  end if;
 end if;
 return target_id;
end $$;
revoke all on function public.mba_agro_service_command(uuid,uuid,uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.mba_agro_service_command(uuid,uuid,uuid,text,uuid,jsonb) to service_role;
