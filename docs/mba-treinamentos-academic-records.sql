begin;
alter table public.mba_training_students add column ra bigint generated always as identity unique, add column rg text check(length(rg)<=40);
alter table public.mba_training_enrollments add column rm bigint generated always as identity unique;
alter table public.mba_training_certificates
 add column student_ra bigint,
 add column enrollment_rm bigint,
 add column student_cpf text check(student_cpf is null or student_cpf ~ '^[0-9]{11}$'),
 add column student_birth_date date,
 add column attendance_snapshot numeric check(attendance_snapshot between 0 and 100),
 add column theory_snapshot numeric check(theory_snapshot between 0 and 100),
 add column practice_snapshot numeric check(practice_snapshot between 0 and 100),
 add column safety_snapshot boolean;
revoke all on sequence public.mba_training_students_ra_seq,public.mba_training_enrollments_rm_seq from public,anon,authenticated;
grant usage,select on sequence public.mba_training_students_ra_seq,public.mba_training_enrollments_rm_seq to service_role;
create function public.mba_training_certificate_snapshot() returns trigger language plpgsql security invoker set search_path='' as $$
declare e public.mba_training_enrollments%rowtype; a public.mba_training_students%rowtype;
begin
 select * into strict e from public.mba_training_enrollments where id=new.enrollment_id for update;
 select * into strict a from public.mba_training_students where id=e.student_id for share;
 if not e.approved then raise exception 'Aluno não aprovado'; end if;
 if a.cpf is null or a.birth_date is null then raise exception 'CPF e nascimento obrigatórios para emissão'; end if;
 new.student_ra:=a.ra;new.enrollment_rm:=e.rm;new.student_cpf:=a.cpf;new.student_birth_date:=a.birth_date;
 new.attendance_snapshot:=e.attendance;new.theory_snapshot:=e.theory;new.practice_snapshot:=e.practice;new.safety_snapshot:=e.safety;
 return new;
end $$;
revoke all on function public.mba_training_certificate_snapshot() from public,anon,authenticated;
grant execute on function public.mba_training_certificate_snapshot() to service_role;
create trigger mba_training_snapshot_before_insert before insert on public.mba_training_certificates for each row execute function public.mba_training_certificate_snapshot();
commit;
