begin;
create unique index mba_training_one_active_certificate on public.mba_training_certificates(enrollment_id) where status='issued';
alter table public.mba_training_certificates drop constraint mba_training_certificates_enrollment_id_key;
alter table public.mba_training_certificates add column replaces_certificate_id uuid references public.mba_training_certificates(id);
create unique index mba_training_certificate_replacement_once on public.mba_training_certificates(replaces_certificate_id) where replaces_certificate_id is not null;
create function public.mba_training_reissue(p_certificate uuid,p_actor uuid) returns uuid
language plpgsql security invoker set search_path='' as $$
declare old_c public.mba_training_certificates%rowtype; e public.mba_training_enrollments%rowtype; new_id uuid;
begin
 if p_actor is null then raise exception 'Responsável obrigatório'; end if;
 select * into strict old_c from public.mba_training_certificates where id=p_certificate;
 select * into strict e from public.mba_training_enrollments where id=old_c.enrollment_id for update;
 select * into strict old_c from public.mba_training_certificates where id=p_certificate for update;
 if old_c.status<>'revoked' then raise exception 'Somente certificado revogado pode ser substituído'; end if;
 if exists(select 1 from public.mba_training_certificates where enrollment_id=e.id and status='issued') then raise exception 'Já existe certificado válido'; end if;
 if exists(select 1 from public.mba_training_certificates where replaces_certificate_id=old_c.id) then raise exception 'Registro já substituído'; end if;
 if exists(select 1 from public.mba_training_certificates where enrollment_id=e.id and (issued_at,id)>(old_c.issued_at,old_c.id)) then raise exception 'Selecione o registro mais recente'; end if;
 update public.mba_training_enrollments set certificate_preview_code='MBA-'||upper(replace(gen_random_uuid()::text,'-','')) where id=e.id;
 new_id:=public.mba_training_issue(e.id,old_c.public_name,p_actor);
 update public.mba_training_certificates set replaces_certificate_id=old_c.id where id=new_id;
 return new_id;
end $$;
revoke all on function public.mba_training_reissue(uuid,uuid) from public,anon,authenticated;
grant execute on function public.mba_training_reissue(uuid,uuid) to service_role;
commit;