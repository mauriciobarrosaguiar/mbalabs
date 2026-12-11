begin;
alter table public.mba_training_sessions add column total_hours integer not null default 20 check(total_hours in (20,40));
alter table public.mba_training_sessions alter column total_hours set default 40;
alter table public.mba_training_enrollments add column complementary_hours numeric not null default 0 check(complementary_hours between 0 and 20), add column complementary_evidence text check(length(complementary_evidence)<=1000), add column complementary_recorded_at timestamptz, add column complementary_recorded_by uuid;
create or replace function public.mba_training_record_complementary(p_enrollment uuid,p_hours numeric,p_evidence text,p_actor uuid) returns void language plpgsql security invoker set search_path='' as $$
begin
 perform id from public.mba_training_enrollments where id=p_enrollment for update;
 if not found then raise exception 'Matrícula não encontrada'; end if;
 if exists(select 1 from public.mba_training_certificates where enrollment_id=p_enrollment) then raise exception 'Certificado já emitido'; end if;
 if p_hours is null or p_hours<0 or p_hours>20 or (p_hours>0 and length(trim(coalesce(p_evidence,'')))=0) then raise exception 'Carga complementar sem comprovação'; end if;
 update public.mba_training_enrollments set complementary_hours=p_hours,complementary_evidence=nullif(trim(p_evidence),''),complementary_recorded_at=now(),complementary_recorded_by=p_actor where id=p_enrollment;
end $$;
revoke all on function public.mba_training_record_complementary(uuid,numeric,text,uuid) from public,anon,authenticated;
grant execute on function public.mba_training_record_complementary(uuid,numeric,text,uuid) to service_role;
create or replace function public.mba_training_issue(p_enrollment uuid,p_public_name text,p_actor uuid) returns uuid language plpgsql security invoker set search_path='' as $$
declare e public.mba_training_enrollments%rowtype; s public.mba_training_sessions%rowtype; a public.mba_training_students%rowtype; v_id uuid;
begin
 select * into strict e from public.mba_training_enrollments where id=p_enrollment for update;
 if not e.approved then raise exception 'Aluno não aprovado'; end if;
 select * into strict s from public.mba_training_sessions where id=e.session_id;
 select * into strict a from public.mba_training_students where id=e.student_id;
 if s.ends_on > (now() at time zone 'America/Araguaina')::date then raise exception 'Turma ainda não concluída'; end if;
 if s.total_hours=40 and (e.complementary_hours<>20 or length(trim(coalesce(e.complementary_evidence,'')))=0) then raise exception 'Carga complementar de 20 horas não comprovada'; end if;
 if p_public_name is null or length(trim(p_public_name)) not between 1 and 150 then raise exception 'Nome inválido'; end if;
 insert into public.mba_training_certificates(enrollment_id,student_name,public_name,course_title,theory_hours,practice_hours,started_on,completed_on,city,aircraft_model,instructor,issued_by)
 values(e.id,a.full_name,trim(p_public_name),'Pilotagem e Operação de Drones Agrícolas',s.total_hours-16,16,s.starts_on,s.ends_on,s.city,s.aircraft_model,'Maurício Barros de Aguiar',p_actor) returning id into v_id;
 return v_id;
end $$;
commit;