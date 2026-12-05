-- Candidate only: do not apply to hosted database until authorized.
-- All mutations are server-side. No browser/worker has a service_role key.
create table public.geomap_remote_jobs (
  id text primary key check (id ~ '^[0-9a-f]{32}$'),
  owner_id uuid not null,
  device_id uuid not null,
  local_project integer not null check (local_project > 0),
  name text not null check (length(btrim(name)) between 1 and 150),
  photos jsonb not null check (jsonb_typeof(photos) = 'array' and jsonb_array_length(photos) between 5 and 30),
  state text not null default 'queued' check (state in ('uploading','queued','receiving','staged','processing','local_ready','local_partial','review_required','available','available_partial','expired')),
  lease uuid,
  lease_until timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check ((state in ('receiving','processing') and lease is not null and lease_until is not null) or
         (state not in ('receiving','processing') and lease is null and lease_until is null))
);
-- Result publication is fenced by the processing lease.
alter table public.geomap_remote_jobs add column progress integer check(progress between 0 and 100),
 add column stage text check(stage in ('checking','submitting','queued','processing','collecting','generating','reporting','organizing','uploading_results')),
 add column result_bytes bigint check(result_bytes between 1 and 1073741824),
 add column result_sha text check(result_sha ~ '^[0-9a-f]{64}$'),
 add column available_at timestamptz, add column expires_at timestamptz,
 add column cleaned_at timestamptz;

create index geomap_remote_jobs_queue_idx on public.geomap_remote_jobs(device_id,created_at,id);
create unique index geomap_remote_jobs_active_device_idx on public.geomap_remote_jobs(device_id) where state in ('receiving','staged','processing','review_required');
alter table public.geomap_remote_jobs enable row level security;
revoke all on public.geomap_remote_jobs from public,anon,authenticated;
grant select,insert,update on public.geomap_remote_jobs to service_role;

create function public.geomap_remote_claim(p_owner uuid,p_device uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.geomap_remote_jobs%rowtype;
begin
  -- Serializes claims for a device, including claims when no active row exists.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('geomap-remote:'||p_device::text,0));
  select * into j from public.geomap_remote_jobs
    where device_id=p_device and state in ('receiving','staged','processing','review_required')
    for update;
  if found then
    if j.owner_id<>p_owner or j.state<>'receiving' or j.lease_until>clock_timestamp() then return null; end if;
  else
    select * into j from public.geomap_remote_jobs
      where owner_id=p_owner and device_id=p_device and state='queued'
      order by created_at,id limit 1 for update;
    if not found then return null; end if;
  end if;
  update public.geomap_remote_jobs set state='receiving',lease=gen_random_uuid(),
    lease_until=clock_timestamp()+interval '120 seconds',updated_at=clock_timestamp()
    where id=j.id returning * into j;
  return jsonb_build_object('job',j.id,'lease',j.lease,'project',j.local_project,'name',j.name,'photos',j.photos);
end $$;

create function public.geomap_remote_heartbeat(p_owner uuid,p_device uuid,p_job text,p_lease uuid)
returns boolean language sql security invoker set search_path='' as $$
  with changed as (
    update public.geomap_remote_jobs set lease_until=clock_timestamp()+interval '120 seconds',updated_at=clock_timestamp()
    where id=p_job and owner_id=p_owner and device_id=p_device and lease=p_lease
    and state in ('receiving','processing') and lease_until>clock_timestamp() returning 1
  ) select exists(select 1 from changed);
$$;

create function public.geomap_remote_staged(p_owner uuid,p_device uuid,p_job text,p_lease uuid)
returns boolean language sql security invoker set search_path='' as $$
  with changed as (
    update public.geomap_remote_jobs set state='staged',lease=null,lease_until=null,updated_at=clock_timestamp()
    where id=p_job and owner_id=p_owner and device_id=p_device and lease=p_lease
    and state='receiving' and lease_until>clock_timestamp() returning 1
  ) select exists(select 1 from changed);
$$;
revoke all on function public.geomap_remote_claim(uuid,uuid) from public,anon,authenticated;
revoke all on function public.geomap_remote_heartbeat(uuid,uuid,text,uuid) from public,anon,authenticated;
revoke all on function public.geomap_remote_staged(uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.geomap_remote_claim(uuid,uuid) to service_role;
grant execute on function public.geomap_remote_heartbeat(uuid,uuid,text,uuid) to service_role;
grant execute on function public.geomap_remote_staged(uuid,uuid,text,uuid) to service_role;

-- Server may call only after confirming the sealed upload manifest and owner.
-- The worker endpoint intentionally does not expose enqueue.
create function public.geomap_remote_enqueue(p_owner uuid,p_device uuid,p_job text,p_project integer,p_name text,p_photos jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare photo jsonb; bytes bigint:=0; n integer; hashes text[]:='{}'; h text; j public.geomap_remote_jobs%rowtype;
begin
  if p_owner is null or p_device is null or p_job is null or p_job !~ '^[0-9a-f]{32}$' or p_project is null or p_project<1 or p_name is null or length(btrim(p_name)) not between 1 and 150 or p_photos is null or jsonb_typeof(p_photos)<>'array' then return false; end if;
  if jsonb_array_length(p_photos) not between 5 and 30 then return false; end if;
  for photo in select value from jsonb_array_elements(p_photos) loop
    if jsonb_typeof(photo)<>'object' then return false; end if;
    if not (photo ? 'size' and photo ? 'sha256') or (photo - 'size' - 'sha256')<>'{}'::jsonb or jsonb_typeof(photo->'size')<>'number' or jsonb_typeof(photo->'sha256')<>'string' or (photo->>'size') !~ '^[0-9]{1,8}$' then return false; end if;
    n:=(photo->>'size')::integer;h:=photo->>'sha256';
    if n not between 4 and 67108864 or h !~ '^[0-9a-f]{64}$' or h=any(hashes) then return false; end if;
    hashes:=array_append(hashes,h);bytes:=bytes+n;
  end loop;
  if bytes>524288000 then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('geomap-remote-owner:'||p_owner::text,0));
  select * into j from public.geomap_remote_jobs where id=p_job;
  if found then return j.owner_id=p_owner and j.device_id=p_device and j.local_project=p_project and j.name=p_name and j.photos=p_photos; end if;
  if (select count(*) from public.geomap_remote_jobs where owner_id=p_owner and cleaned_at is null)>=5 then return false; end if;
  insert into public.geomap_remote_jobs(id,owner_id,device_id,local_project,name,photos) values(p_job,p_owner,p_device,p_project,p_name,p_photos) on conflict(id) do nothing;
  if found then return true; end if;
  select * into j from public.geomap_remote_jobs where id=p_job;
  return j.owner_id=p_owner and j.device_id=p_device and j.local_project=p_project and j.name=p_name and j.photos=p_photos;
end $$;
revoke all on function public.geomap_remote_enqueue(uuid,uuid,text,integer,text,jsonb) from public,anon,authenticated;
grant execute on function public.geomap_remote_enqueue(uuid,uuid,text,integer,text,jsonb) to service_role;

-- Candidate mobile upload reservation; job cannot be claimed until confirmed.
create function public.geomap_remote_reserve(p_owner uuid,p_device uuid,p_job text,p_project integer,p_name text,p_photos jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare j public.geomap_remote_jobs%rowtype;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('geomap-remote-owner:'||p_owner::text,0));
 select * into j from public.geomap_remote_jobs where id=p_job;
 if found then return j.owner_id=p_owner and j.device_id=p_device and j.local_project=p_project and j.name=p_name and j.photos=p_photos and j.state='uploading'; end if;
 if not public.geomap_remote_enqueue(p_owner,p_device,p_job,p_project,p_name,p_photos) then return false; end if;
 update public.geomap_remote_jobs set state='uploading' where id=p_job and owner_id=p_owner and device_id=p_device and state='queued';
 return found;
end $$;
create function public.geomap_remote_finalize(p_owner uuid,p_device uuid,p_job text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare j public.geomap_remote_jobs%rowtype;
begin
 select * into j from public.geomap_remote_jobs where id=p_job and owner_id=p_owner and device_id=p_device for update;
 if not found then return false; end if;
 if j.state<>'uploading' then return j.state in ('queued','receiving','staged','processing','local_ready','local_partial','review_required','available','available_partial','expired'); end if;
 update public.geomap_remote_jobs set state='queued',updated_at=clock_timestamp() where id=j.id;
 return true;
end $$;
revoke all on function public.geomap_remote_reserve(uuid,uuid,text,integer,text,jsonb) from public,anon,authenticated;
revoke all on function public.geomap_remote_finalize(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.geomap_remote_reserve(uuid,uuid,text,integer,text,jsonb) to service_role;
grant execute on function public.geomap_remote_finalize(uuid,uuid,text) to service_role;

-- A separate lease governs local motor execution; no remote download is claimed.
create function public.geomap_remote_processing_claim(p_owner uuid,p_device uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.geomap_remote_jobs%rowtype;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('geomap-remote:'||p_device::text,0));
 select * into j from public.geomap_remote_jobs where owner_id=p_owner and device_id=p_device and (state='staged' or (state='processing' and lease_until<=clock_timestamp())) for update;
 if not found then return null; end if;
 update public.geomap_remote_jobs set state='processing',lease=gen_random_uuid(),lease_until=clock_timestamp()+interval '120 seconds',updated_at=clock_timestamp() where id=j.id returning * into j;
 return jsonb_build_object('job',j.id,'lease',j.lease,'project',j.local_project);
end $$;
create function public.geomap_remote_processing_finish(p_owner uuid,p_device uuid,p_job text,p_lease uuid,p_state text)
returns boolean language sql security invoker set search_path='' as $$
 with changed as (
 update public.geomap_remote_jobs set state=p_state,lease=null,lease_until=null,updated_at=clock_timestamp()
 where id=p_job and owner_id=p_owner and device_id=p_device and lease=p_lease and state='processing' and lease_until>clock_timestamp()
 and p_state in ('local_ready','local_partial','review_required') returning 1
 ) select exists(select 1 from changed);
$$;
revoke all on function public.geomap_remote_processing_claim(uuid,uuid) from public,anon,authenticated;
revoke all on function public.geomap_remote_processing_finish(uuid,uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.geomap_remote_processing_claim(uuid,uuid) to service_role;
grant execute on function public.geomap_remote_processing_finish(uuid,uuid,text,uuid,text) to service_role;

create function public.geomap_remote_progress(p_owner uuid,p_device uuid,p_job text,p_lease uuid,p_stage text,p_progress integer)
returns boolean language sql security invoker set search_path='' as $$
 with changed as (update public.geomap_remote_jobs set stage=p_stage,progress=p_progress,updated_at=clock_timestamp()
 where id=p_job and owner_id=p_owner and device_id=p_device and state='processing' and lease=p_lease and lease_until>clock_timestamp()
 and p_stage in ('checking','submitting','queued','processing','collecting','generating','reporting','organizing','uploading_results')
 and (p_progress is null or (p_stage='processing' and p_progress between 0 and 100)) returning 1)
 select exists(select 1 from changed);
$$;
create function public.geomap_remote_result_reserve(p_owner uuid,p_device uuid,p_job text,p_lease uuid,p_bytes bigint,p_sha text)
returns boolean language sql security invoker set search_path='' as $$
 with changed as (update public.geomap_remote_jobs set result_bytes=p_bytes,result_sha=p_sha,stage='uploading_results',progress=null,updated_at=clock_timestamp()
 where id=p_job and owner_id=p_owner and device_id=p_device and state='processing' and lease=p_lease and lease_until>clock_timestamp()
 and p_bytes between 1 and 1073741824 and p_sha ~ '^[0-9a-f]{64}$'
 and (result_sha is null or (result_sha=p_sha and result_bytes=p_bytes)) returning 1)
 select exists(select 1 from changed);
$$;
create function public.geomap_remote_result_publish(p_owner uuid,p_device uuid,p_job text,p_lease uuid,p_bytes bigint,p_sha text,p_partial boolean)
returns boolean language sql security invoker set search_path='' as $$
 with changed as (update public.geomap_remote_jobs set state=case when p_partial then 'available_partial' else 'available' end,
 lease=null,lease_until=null,stage=null,progress=null,available_at=clock_timestamp(),expires_at=clock_timestamp()+interval '168 hours',updated_at=clock_timestamp()
 where id=p_job and owner_id=p_owner and device_id=p_device and state='processing' and lease=p_lease and lease_until>clock_timestamp()
 and result_bytes=p_bytes and result_sha=p_sha and p_partial is not null returning 1)
 select exists(select 1 from changed);
$$;
-- No new signed downloads after expiry. Cleanup is idempotent and retains history.
create function public.geomap_remote_cleanup_next(p_owner uuid,p_device uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.geomap_remote_jobs%rowtype;
begin
 select * into j from public.geomap_remote_jobs where owner_id=p_owner and device_id=p_device and cleaned_at is null
 and ((state in ('available','available_partial') and expires_at<=clock_timestamp()) or state='expired')
 order by expires_at,id limit 1 for update skip locked;
 if not found then return null; end if;
 update public.geomap_remote_jobs set state='expired',updated_at=clock_timestamp() where id=j.id;
 return jsonb_build_object('job',j.id,'count',jsonb_array_length(j.photos),'bytes',j.result_bytes,'sha',j.result_sha);
end $$;
create function public.geomap_remote_cleanup_done(p_owner uuid,p_device uuid,p_job text)
returns boolean language sql security invoker set search_path='' as $$
 with changed as (update public.geomap_remote_jobs set cleaned_at=clock_timestamp(),updated_at=clock_timestamp()
 where id=p_job and owner_id=p_owner and device_id=p_device and state='expired' and cleaned_at is null returning 1)
 select exists(select 1 from changed);
$$;
revoke all on function public.geomap_remote_progress(uuid,uuid,text,uuid,text,integer),public.geomap_remote_result_reserve(uuid,uuid,text,uuid,bigint,text),public.geomap_remote_result_publish(uuid,uuid,text,uuid,bigint,text,boolean),public.geomap_remote_cleanup_next(uuid,uuid),public.geomap_remote_cleanup_done(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.geomap_remote_progress(uuid,uuid,text,uuid,text,integer),public.geomap_remote_result_reserve(uuid,uuid,text,uuid,bigint,text),public.geomap_remote_result_publish(uuid,uuid,text,uuid,bigint,text,boolean),public.geomap_remote_cleanup_next(uuid,uuid),public.geomap_remote_cleanup_done(uuid,uuid,text) to service_role;
