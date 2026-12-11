-- Proposta de migração para revisão. NÃO executar automaticamente na produção.
-- Tabela isolada, sem acesso direto de visitantes ou usuários autenticados.
begin;
create table public.mba_training_certificates (
  id uuid primary key default gen_random_uuid(),
  verification_code text not null unique default ('MBA-' || upper(replace(gen_random_uuid()::text, '-', ''))),
  public_name text not null check (length(btrim(public_name)) between 1 and 150),
  course_title text not null check (length(btrim(course_title)) between 1 and 200),
  theory_hours integer not null check (theory_hours >= 0),
  practice_hours integer not null check (practice_hours >= 0),
  completed_on date not null,
  city text not null check (length(btrim(city)) between 1 and 120),
  aircraft_model text check (aircraft_model is null or length(aircraft_model) <= 120),
  instructor text not null check (length(btrim(instructor)) between 1 and 150),
  status text not null default 'issued' check (status in ('issued','revoked')),
  issued_at timestamptz not null default now(),
  revoked_at timestamptz,
  constraint mba_training_code_format check (verification_code ~ '^MBA-[A-F0-9]{32}$'),
  constraint mba_training_hours check (theory_hours + practice_hours between 1 and 10000),
  constraint mba_training_revoke_state check ((status = 'issued' and revoked_at is null) or (status = 'revoked' and revoked_at is not null))
);
alter table public.mba_training_certificates enable row level security;
revoke all on table public.mba_training_certificates from public, anon, authenticated;
grant select, insert, update on table public.mba_training_certificates to service_role;
comment on table public.mba_training_certificates is 'Registro de certificados de cursos livres MBA; sem CPF ou outros dados privados; consulta mediada pelo servidor por código aleatório.';


create table public.mba_training_students (
 id uuid primary key default gen_random_uuid(), full_name text not null check(length(trim(full_name)) between 1 and 150),
 email text check(length(email)<=200), phone text check(length(phone)<=30),
 created_by uuid not null, created_at timestamptz not null default now()
);
create table public.mba_training_sessions (
 id uuid primary key default gen_random_uuid(), title text not null check(length(trim(title)) between 1 and 200),
 city text not null check(length(trim(city)) between 1 and 120), starts_on date not null, ends_on date not null check(ends_on>=starts_on),
 capacity integer not null check(capacity between 1 and 999), aircraft_model text check(length(aircraft_model)<=120),
 created_by uuid not null, created_at timestamptz not null default now()
);
create table public.mba_training_enrollments (
 id uuid primary key default gen_random_uuid(), student_id uuid not null references public.mba_training_students(id),
 session_id uuid not null references public.mba_training_sessions(id), unique(student_id,session_id),
 attendance numeric check(attendance between 0 and 100), theory numeric check(theory between 0 and 100), practice numeric check(practice between 0 and 100),
 safety boolean not null default false,
 approved boolean generated always as (coalesce(attendance=100 and theory>=70 and practice>=80 and safety,false)) stored,
 created_by uuid not null, created_at timestamptz not null default now(), assessed_by uuid, assessed_at timestamptz
);
alter table public.mba_training_certificates add column enrollment_id uuid not null unique references public.mba_training_enrollments(id),
 add column student_name text not null check(length(trim(student_name)) between 1 and 150),
 add column issued_by uuid not null, add column revoked_by uuid, add column revocation_reason text check(length(revocation_reason)<=300),
 add column started_on date not null, add constraint mba_training_dates check(started_on<=completed_on);
alter table public.mba_training_students enable row level security;
alter table public.mba_training_sessions enable row level security;
alter table public.mba_training_enrollments enable row level security;
revoke all on table public.mba_training_students,public.mba_training_sessions,public.mba_training_enrollments from public,anon,authenticated;
grant select,insert,update on table public.mba_training_students,public.mba_training_sessions,public.mba_training_enrollments to service_role;
create function public.mba_training_enroll(p_student uuid,p_session uuid,p_actor uuid) returns uuid language plpgsql security invoker set search_path='' as $$
declare v_capacity int; v_id uuid;
begin
 select capacity into strict v_capacity from public.mba_training_sessions where id=p_session for update;
 if (select count(*) from public.mba_training_enrollments where session_id=p_session)>=v_capacity then raise exception 'Turma lotada'; end if;
 insert into public.mba_training_enrollments(student_id,session_id,created_by) values(p_student,p_session,p_actor) returning id into v_id;
 return v_id;
end $$;
create function public.mba_training_assess(p_enrollment uuid,p_attendance numeric,p_theory numeric,p_practice numeric,p_safety boolean,p_actor uuid) returns void language plpgsql security invoker set search_path='' as $$
begin
 perform id from public.mba_training_enrollments where id=p_enrollment for update;
 if not found then raise exception 'Matrícula não localizada'; end if;
 if exists(select 1 from public.mba_training_certificates where enrollment_id=p_enrollment) then raise exception 'Certificado já emitido'; end if;
 if p_attendance is null or p_theory is null or p_practice is null or p_safety is null then raise exception 'Avaliação incompleta'; end if;
 update public.mba_training_enrollments set attendance=p_attendance,theory=p_theory,practice=p_practice,safety=p_safety,assessed_by=p_actor,assessed_at=now() where id=p_enrollment;
end $$;
create function public.mba_training_issue(p_enrollment uuid,p_public_name text,p_actor uuid) returns uuid language plpgsql security invoker set search_path='' as $$
declare e public.mba_training_enrollments%rowtype; s public.mba_training_sessions%rowtype; a public.mba_training_students%rowtype; v_id uuid;
begin
 select * into strict e from public.mba_training_enrollments where id=p_enrollment for update;
 if not e.approved then raise exception 'Aluno não aprovado'; end if;
 select * into strict s from public.mba_training_sessions where id=e.session_id;
 select * into strict a from public.mba_training_students where id=e.student_id;
 if s.ends_on > (now() at time zone 'America/Araguaina')::date then raise exception 'Turma ainda não concluída'; end if;
 if p_public_name is null or length(trim(p_public_name)) not between 1 and 150 then raise exception 'Nome inválido'; end if;
 insert into public.mba_training_certificates(enrollment_id,student_name,public_name,course_title,theory_hours,practice_hours,started_on,completed_on,city,aircraft_model,instructor,issued_by)
 values(e.id,a.full_name,trim(p_public_name),'Pilotagem e Operação de Drones Agrícolas',4,8+8,s.starts_on,s.ends_on,s.city,s.aircraft_model,'Maurício Barros de Aguiar',p_actor) returning id into v_id;
 return v_id;
end $$;
revoke all on function public.mba_training_enroll(uuid,uuid,uuid),public.mba_training_assess(uuid,numeric,numeric,numeric,boolean,uuid),public.mba_training_issue(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.mba_training_enroll(uuid,uuid,uuid),public.mba_training_assess(uuid,numeric,numeric,numeric,boolean,uuid),public.mba_training_issue(uuid,text,uuid) to service_role;
commit;
