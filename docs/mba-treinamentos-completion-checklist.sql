alter table public.mba_training_enrollments add column completion_attested_at timestamptz, add column completion_attested_by uuid, add constraint mba_training_attestation_pair check ((completion_attested_at is null)=(completion_attested_by is null));
CREATE OR REPLACE FUNCTION public.mba_training_issue(p_enrollment uuid, p_public_name text, p_actor uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare e public.mba_training_enrollments%rowtype; s public.mba_training_sessions%rowtype; a public.mba_training_students%rowtype; v_id uuid;
begin
 select * into strict e from public.mba_training_enrollments where id=p_enrollment for update;
 select * into strict s from public.mba_training_sessions where id=e.session_id;
 if not e.approved and not (s.curriculum_version=3 and e.completion_attested_at is not null and e.completion_attested_by is not null and e.attendance=100 and e.safety and (e.theory is null or e.theory>=70) and (e.practice is null or e.practice>=80)) then raise exception 'Aluno não aprovado'; end if;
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
CREATE OR REPLACE FUNCTION public.mba_training_certificate_snapshot()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare e public.mba_training_enrollments%rowtype; a public.mba_training_students%rowtype; s public.mba_training_sessions%rowtype;
begin
 select * into strict e from public.mba_training_enrollments where id=new.enrollment_id for update;
 select * into strict a from public.mba_training_students where id=e.student_id for share;
 select * into strict s from public.mba_training_sessions where id=e.session_id;
 if not e.approved and not (s.curriculum_version=3 and e.completion_attested_at is not null and e.completion_attested_by is not null and e.attendance=100 and e.safety and (e.theory is null or e.theory>=70) and (e.practice is null or e.practice>=80)) then raise exception 'Aluno não aprovado'; end if;
 if a.cpf is null or a.birth_date is null then raise exception 'CPF e nascimento obrigatórios para emissão'; end if;
 new.student_ra:=a.ra;new.enrollment_rm:=e.rm;new.student_cpf:=a.cpf;new.student_birth_date:=a.birth_date;
 new.attendance_snapshot:=e.attendance;new.theory_snapshot:=e.theory;new.practice_snapshot:=e.practice;new.safety_snapshot:=e.safety;
 return new;
end $function$
;
create function public.mba_training_finalize_checklist(p_enrollment uuid,p_attendance boolean,p_theory boolean,p_technical boolean,p_operational boolean,p_safety boolean,p_consent boolean,p_actor uuid) returns uuid language plpgsql security invoker set search_path='' as $$
declare e public.mba_training_enrollments%rowtype; s public.mba_training_sessions%rowtype; a public.mba_training_students%rowtype; v_id uuid; v_status text;
begin
 if p_actor is null or not coalesce(p_attendance and p_theory and p_technical and p_operational and p_safety and p_consent,false) then raise exception 'Confirme todas as etapas efetivamente concluídas'; end if;
 select * into strict e from public.mba_training_enrollments where id=p_enrollment for update;
 select * into strict s from public.mba_training_sessions where id=e.session_id for share;
 if s.curriculum_version<>3 or s.total_hours<>24 then raise exception 'Checklist exclusivo da grade de 24 horas'; end if;
 select id,status into v_id,v_status from public.mba_training_certificates where enrollment_id=e.id;
 if found then
  if v_status='issued' then return v_id; end if;
  raise exception 'Certificado já registrado e revogado';
 end if;
 if s.ends_on>(now() at time zone 'America/Araguaina')::date then raise exception 'Turma ainda não concluída'; end if;
 select * into strict a from public.mba_training_students where id=e.student_id for share;
 if a.cpf is null or a.birth_date is null then raise exception 'Identificação incompleta'; end if;
 if (e.attendance is not null and e.attendance<>100) or (e.theory is not null and e.theory<70) or (e.practice is not null and e.practice<80) or (e.assessed_at is not null and not e.safety) then raise exception 'Avaliação registrada divergente; revise os dados acadêmicos'; end if;
 update public.mba_training_enrollments set attendance=100,safety=true,operational_hours=8,operational_evidence=coalesce(nullif(trim(operational_evidence),''),'8h de prática operacional supervisionada confirmadas pelo instrutor no checklist de conclusão.'),operational_recorded_at=now(),operational_recorded_by=p_actor,completion_attested_at=now(),completion_attested_by=p_actor where id=e.id;
 return public.mba_training_issue(e.id,a.full_name,p_actor);
end $$;
revoke all on function public.mba_training_finalize_checklist(uuid,boolean,boolean,boolean,boolean,boolean,boolean,uuid) from public,anon,authenticated;
grant execute on function public.mba_training_finalize_checklist(uuid,boolean,boolean,boolean,boolean,boolean,boolean,uuid) to service_role;
