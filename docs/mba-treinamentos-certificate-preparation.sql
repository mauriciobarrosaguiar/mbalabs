begin;
alter table public.mba_training_enrollments add column certificate_preview_code text unique check(certificate_preview_code is null or certificate_preview_code ~ '^MBA-[A-F0-9]{32}$');
create function public.mba_training_prepare_certificate(p_enrollment uuid) returns text language plpgsql security invoker set search_path='' as $$
declare e public.mba_training_enrollments%rowtype; a public.mba_training_students%rowtype; v text;
begin
 select * into strict e from public.mba_training_enrollments where id=p_enrollment for update;
 select * into strict a from public.mba_training_students where id=e.student_id;
 if a.cpf is null or a.birth_date is null then raise exception 'Identificação incompleta'; end if;
 if exists(select 1 from public.mba_training_certificates where enrollment_id=e.id) then raise exception 'Certificado já registrado'; end if;
 if e.certificate_preview_code is not null then return e.certificate_preview_code; end if;
 v:='MBA-'||upper(replace(gen_random_uuid()::text,'-',''));
 update public.mba_training_enrollments set certificate_preview_code=v where id=e.id;
 return v;
end $$;
revoke all on function public.mba_training_prepare_certificate(uuid) from public,anon,authenticated;
grant execute on function public.mba_training_prepare_certificate(uuid) to service_role;
create function public.mba_training_use_prepared_code() returns trigger language plpgsql security invoker set search_path='' as $$
declare v text;
begin
 select certificate_preview_code into v from public.mba_training_enrollments where id=new.enrollment_id for update;
 if v is not null then new.verification_code:=v; end if;
 return new;
end $$;
revoke all on function public.mba_training_use_prepared_code() from public,anon,authenticated;
grant execute on function public.mba_training_use_prepared_code() to service_role;
create trigger mba_training_use_prepared_code before insert on public.mba_training_certificates for each row execute function public.mba_training_use_prepared_code();
commit;