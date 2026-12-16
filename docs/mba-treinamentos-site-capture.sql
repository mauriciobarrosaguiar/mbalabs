-- MBA Agro Drones: public capture with service-only RPC. Additive, preserves lead and negotiation history.
create index if not exists mba_training_site_interest_time on public.mba_training_events(at_time) where action='site_interest';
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
 coalesce(p_profile,'') not in ('Busco uma nova profissão','Produtor rural','Prestador de serviços','Profissional do agro','Outro') or
 coalesce(p_experience,'') not in ('Nunca pilotei','Tenho alguma experiência','Já opero drones') or
 coalesce(p_fingerprint,'') !~ '^[0-9a-f]{64}$' then raise exception 'invalid'; end if;
 -- Serialized rate check limits total event volume, even when a bot changes phones.
 perform pg_advisory_xact_lock(hashtextextended('mba-training-public-capture',0));
 if (select count(*) from public.mba_training_events where action='site_interest' and at_time>now()-interval '1 minute')>=40
 or (select count(*) from public.mba_training_events where action='site_interest' and at_time>now()-interval '10 minutes' and detail->>'fingerprint'=p_fingerprint)>=8
 then raise exception 'rate_limit';end if;
 -- Conflict with a pre-existing negotiation: do not change stage, assignment, course or terms.
 insert into public.mba_training_leads(name,phone,city,uf,course,source,agent,notes)
 values(trim(p_name),p_phone,trim(p_city),p_uf,p_course,'Site MBA Agro Drones',p_owner,'Interesse registrado pelo site')
 on conflict(phone) do nothing;
 select id into strict v_lead from public.mba_training_leads where phone=p_phone;
 -- Repeat same interest within ten minutes is idempotent; different courses remain visible in history.
 if exists(select 1 from public.mba_training_events where action='site_interest' and target=v_lead and detail->>'course'=p_course and at_time>now()-interval '10 minutes') then return;end if;
 if (select count(*) from public.mba_training_events where action='site_interest' and target=v_lead and at_time>now()-interval '1 day')>=10 then raise exception 'rate_limit';end if;
 insert into public.mba_training_events(id,actor,target,action,detail)
 values(gen_random_uuid(),p_owner,v_lead,'site_interest',jsonb_build_object('course',p_course,'city',trim(p_city),'uf',p_uf,'profile',p_profile,'experience',p_experience,'fingerprint',p_fingerprint,'source','Site MBA Agro Drones','notice','2026-12-16','notes','Interesse recebido pelo site'));
end;
$$;
revoke all on function public.mba_training_capture_interest(uuid,text,text,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.mba_training_capture_interest(uuid,text,text,text,text,text,text,text,text) to service_role;
