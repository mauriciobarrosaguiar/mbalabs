alter table public.mba_training_sessions drop constraint mba_training_sessions_curriculum_version_check, drop constraint mba_training_sessions_total_hours_check;
alter table public.mba_training_sessions add constraint mba_training_sessions_curriculum_version_check check(curriculum_version in (1,2,3)), add constraint mba_training_sessions_total_hours_check check(total_hours in (20,24,40)), add constraint mba_training_curriculum_v3_hours check(curriculum_version<>3 or total_hours=24);
alter table public.mba_training_sessions alter column curriculum_version set default 3, alter column total_hours set default 24;
update public.mba_training_sessions s set curriculum_version=3,total_hours=24 where curriculum_version=2 and not exists(select 1 from public.mba_training_enrollments e left join public.mba_training_certificates c on c.enrollment_id=e.id where e.session_id=s.id and (c.id is not null or e.complementary_hours>0 or e.operational_hours>0 or exists(select 1 from storage.objects o where o.bucket_id='mba-training-signed-contracts' and o.name=e.id::text||'.pdf')));
CREATE OR REPLACE FUNCTION public.mba_training_issue(p_enrollment uuid, p_public_name text, p_actor uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare e public.mba_training_enrollments%rowtype; s public.mba_training_sessions%rowtype; a public.mba_training_students%rowtype; v_id uuid;
begin
 select * into strict e from public.mba_training_enrollments where id=p_enrollment for update;
 if not e.approved then raise exception 'Aluno não aprovado'; end if;
 select * into strict s from public.mba_training_sessions where id=e.session_id;
 select * into strict a from public.mba_training_students where id=e.student_id;
 if s.ends_on > (now() at time zone 'America/Araguaina')::date then raise exception 'Turma ainda não concluída'; end if;
 if s.curriculum_version=3 and (e.operational_hours<>8 or length(trim(coalesce(e.operational_evidence,'')))=0) then raise exception 'Prática operacional de 8 horas não comprovada'; end if;
 if s.curriculum_version=2 and (e.operational_hours<>28 or length(trim(coalesce(e.operational_evidence,'')))=0) then raise exception 'Prática operacional de 28 horas não comprovada'; end if;
 if s.curriculum_version=1 and s.total_hours=40 and (e.complementary_hours<>20 or length(trim(coalesce(e.complementary_evidence,'')))=0) then raise exception 'Carga complementar de 20 horas não comprovada'; end if;
 if p_public_name is null or length(trim(p_public_name)) not between 1 and 150 then raise exception 'Nome inválido'; end if;
 insert into public.mba_training_certificates(enrollment_id,student_name,public_name,course_title,theory_hours,practice_hours,started_on,completed_on,city,aircraft_model,instructor,issued_by)
 values(e.id,a.full_name,trim(p_public_name),'Pilotagem e Operação de Drones Agrícolas',case when s.curriculum_version=3 then 8 when s.curriculum_version=2 then 4 else s.total_hours-16 end,case when s.curriculum_version=2 then 36 else 16 end,s.starts_on,s.ends_on,s.city,s.aircraft_model,'Maurício Barros de Aguiar',p_actor) returning id into v_id;
 return v_id;
end $function$
;
CREATE OR REPLACE FUNCTION public.mba_training_record_operational(p_enrollment uuid, p_hours numeric, p_evidence text, p_actor uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v integer;
begin
 select s.curriculum_version into strict v from public.mba_training_enrollments e join public.mba_training_sessions s on s.id=e.session_id where e.id=p_enrollment for update of e;
 if v not in (2,3) then raise exception 'Grade anterior'; end if;
 if exists(select 1 from public.mba_training_certificates where enrollment_id=p_enrollment) then raise exception 'Certificado já emitido'; end if;
 if p_hours is null or p_hours<0 or p_hours>(case when v=3 then 8 else 28 end) or (p_hours>0 and length(trim(coalesce(p_evidence,'')))=0) or length(coalesce(p_evidence,''))>1000 then raise exception 'Carga operacional inválida ou sem comprovação'; end if;
 update public.mba_training_enrollments set operational_hours=p_hours,operational_evidence=nullif(trim(p_evidence),''),operational_recorded_at=now(),operational_recorded_by=p_actor where id=p_enrollment;
end $function$
;
revoke all on function public.mba_training_issue(uuid,text,uuid),public.mba_training_record_operational(uuid,numeric,text,uuid) from public,anon,authenticated;
grant execute on function public.mba_training_issue(uuid,text,uuid),public.mba_training_record_operational(uuid,numeric,text,uuid) to service_role;