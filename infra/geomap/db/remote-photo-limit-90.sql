alter table public.geomap_remote_jobs drop constraint geomap_remote_jobs_photos_check;
alter table public.geomap_remote_jobs add constraint geomap_remote_jobs_photos_check check (jsonb_typeof(photos)='array' and jsonb_array_length(photos) between 5 and 90);
create or replace function public.geomap_remote_enqueue(p_owner uuid,p_device uuid,p_job text,p_project integer,p_name text,p_photos jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare photo jsonb; bytes bigint:=0; n integer; hashes text[]:='{}'; h text; j public.geomap_remote_jobs%rowtype;
begin
  if p_owner is null or p_device is null or p_job is null or p_job !~ '^[0-9a-f]{32}$' or p_project is null or p_project<1 or p_name is null or length(btrim(p_name)) not between 1 and 150 or p_photos is null or jsonb_typeof(p_photos)<>'array' then return false; end if;
  if jsonb_array_length(p_photos) not between 5 and 90 then return false; end if;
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
