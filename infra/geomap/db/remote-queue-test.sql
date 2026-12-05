-- Run only in a scratch database inside a transaction that is rolled back.
do $$
declare
  o uuid := '11111111-1111-4111-8111-111111111111';
  o2 uuid := '22222222-2222-4222-8222-222222222222';
  d uuid := '33333333-3333-4333-8333-333333333333';
  d2 uuid := '44444444-4444-4444-8444-444444444444';
  j text := repeat('a',32); j2 text := repeat('b',32);
  c jsonb; l uuid; l2 uuid;
begin
  if has_table_privilege('authenticated','public.geomap_remote_jobs','SELECT') or has_function_privilege('anon','public.geomap_remote_claim(uuid,uuid)','EXECUTE') then raise exception 'public access'; end if;
  insert into public.geomap_remote_jobs(id,owner_id,device_id,local_project,name,photos,created_at)
    values(j,o,d,1,'QA','[1,2,3,4,5]',clock_timestamp()-interval '1 second'),(j2,o,d,1,'QA2','[1,2,3,4,5]',clock_timestamp());
  if public.geomap_remote_claim(o2,d) is not null or public.geomap_remote_claim(o,d2) is not null then raise exception 'wrong scope'; end if;
  c:=public.geomap_remote_claim(o,d); l:=(c->>'lease')::uuid;
  if c->>'job'<>j or l is null then raise exception 'first claim'; end if;
  if public.geomap_remote_claim(o,d) is not null then raise exception 'double claim'; end if;
  if not public.geomap_remote_heartbeat(o,d,j,l) then raise exception 'heartbeat'; end if;
  if public.geomap_remote_heartbeat(o2,d,j,l) or public.geomap_remote_staged(o,d2,j,l) then raise exception 'scope escape'; end if;
  update public.geomap_remote_jobs set lease_until=clock_timestamp()-interval '1 second' where id=j;
  if public.geomap_remote_heartbeat(o,d,j,l) then raise exception 'expired lease renewed'; end if;
  c:=public.geomap_remote_claim(o,d);l2:=(c->>'lease')::uuid;
  if c->>'job'<>j or l2 is null or l=l2 then raise exception 'recovery'; end if;
  if public.geomap_remote_staged(o,d,j,l) then raise exception 'stale lease accepted'; end if;
  if not public.geomap_remote_staged(o,d,j,l2) then raise exception 'stage failed'; end if;
  if public.geomap_remote_claim(o,d) is not null then raise exception 'staged job must block next claim'; end if;
  if (select state from public.geomap_remote_jobs where id=j2)<>'queued' then raise exception 'next job lost'; end if;
  raise notice 'QUEUE QA PASSED: ACL, owner/device, FIFO, exclusive claim, heartbeat, expiry, fencing, staging, pending preservation';
end $$;

do $$
declare
 o uuid:='55555555-5555-4555-8555-555555555555'; d uuid:='66666666-6666-4666-8666-666666666666';
 m jsonb; i integer; j text:=repeat('c',32);
begin
 select jsonb_agg(jsonb_build_object('size',1024,'sha256',repeat(x::text,64)) order by x) into m from generate_series(1,5) x;
 if has_function_privilege('authenticated','public.geomap_remote_enqueue(uuid,uuid,text,integer,text,jsonb)','EXECUTE') then raise exception 'enqueue public'; end if;
 if not public.geomap_remote_enqueue(o,d,j,7,'QA',m) then raise exception 'enqueue'; end if;
 if not public.geomap_remote_enqueue(o,d,j,7,'QA',m) then raise exception 'idempotency'; end if;
 if public.geomap_remote_enqueue(o,d,j,8,'QA',m) then raise exception 'overwrite'; end if;
 if public.geomap_remote_enqueue(o,d,repeat('d',32),7,'QA',jsonb_build_array(m->0,m->0,m->0,m->0,m->0)) then raise exception 'duplicate photo'; end if;
 for i in 1..4 loop
   if not public.geomap_remote_enqueue(o,d,repeat(i::text,32),7,'QA',m) then raise exception 'quota underflow'; end if;
 end loop;
 if public.geomap_remote_enqueue(o,d,repeat('e',32),7,'QA',m) then raise exception 'queue cap exceeded'; end if;
 raise notice 'ENQUEUE QA PASSED: private ACL, sealed manifest, idempotency, duplicate rejection, owner cap';
end $$;

do $$
declare o uuid:='77777777-7777-4777-8777-777777777777'; d uuid:='88888888-8888-4888-8888-888888888888'; j text:=repeat('f',32); m jsonb;
begin
 select jsonb_agg(jsonb_build_object('size',1024,'sha256',repeat(x::text,64)) order by x) into m from generate_series(1,5) x;
 if not public.geomap_remote_reserve(o,d,j,7,'QA',m) then raise exception 'reserve'; end if;
 if not public.geomap_remote_reserve(o,d,j,7,'QA',m) then raise exception 'reserve retry'; end if;
 if public.geomap_remote_claim(o,d) is not null then raise exception 'unconfirmed claimed'; end if;
 if public.geomap_remote_finalize(o,'99999999-9999-4999-8999-999999999999',j) then raise exception 'cross device'; end if;
 if not public.geomap_remote_finalize(o,d,j) or not public.geomap_remote_finalize(o,d,j) then raise exception 'finalize'; end if;
 if public.geomap_remote_reserve(o,d,j,7,'QA',m) then raise exception 'reservation reopened'; end if;
 if (public.geomap_remote_claim(o,d)->>'job') is distinct from j then raise exception 'confirmed not claimed'; end if;
 raise notice 'MOBILE QA PASSED: reservation, resume, pending exclusion, ownership, confirmation, claim';
end $$;

do $$
declare o uuid:='11111111-1111-4111-8111-111111111111'; d uuid:='33333333-3333-4333-8333-333333333333'; j text:=repeat('a',32); c jsonb; l uuid; l2 uuid;
begin
 c:=public.geomap_remote_processing_claim(o,d);l:=(c->>'lease')::uuid;
 if c->>'job' is distinct from j or l is null then raise exception 'processing claim'; end if;
 if public.geomap_remote_processing_claim(o,d) is not null or public.geomap_remote_claim(o,d) is not null then raise exception 'double processing'; end if;
 if not public.geomap_remote_heartbeat(o,d,j,l) then raise exception 'processing heartbeat'; end if;
 update public.geomap_remote_jobs set lease_until=clock_timestamp()-interval '1 second' where id=j;
 c:=public.geomap_remote_processing_claim(o,d);l2:=(c->>'lease')::uuid;
 if l2 is null or l2=l then raise exception 'processing recovery'; end if;
 if public.geomap_remote_processing_finish(o,d,j,l,'local_ready') then raise exception 'stale finish'; end if;
 if not public.geomap_remote_processing_finish(o,d,j,l2,'local_ready') then raise exception 'finish'; end if;
 if (public.geomap_remote_claim(o,d)->>'job') is distinct from repeat('b',32) then raise exception 'next job not available'; end if;
 raise notice 'PROCESS QA PASSED: exclusive processing, heartbeat, recovery, fenced completion, next job';
end $$;

do $$
declare o uuid:='11111111-1111-4111-8111-111111111111'; d uuid:='33333333-3333-4333-8333-333333333333'; j text:=repeat('b',32); c jsonb; l uuid; h text:=repeat('a',64); t timestamptz;
begin
 select lease into l from public.geomap_remote_jobs where id=j;
 if not public.geomap_remote_staged(o,d,j,l) then raise exception 'stage'; end if;
 c:=public.geomap_remote_processing_claim(o,d); l:=(c->>'lease')::uuid;
 if not public.geomap_remote_progress(o,d,j,l,'processing',45) then raise exception 'progress'; end if;
 if public.geomap_remote_progress(o,d,j,l,'checking',45) then raise exception 'fabricated progress'; end if;
 if not public.geomap_remote_result_reserve(o,d,j,l,1024,h) then raise exception 'reserve result'; end if;
 if public.geomap_remote_result_reserve(o,d,j,l,1024,repeat('b',64)) then raise exception 'replace result'; end if;
 if public.geomap_remote_result_publish(o,d,j,l,1025,h,false) then raise exception 'size mismatch'; end if;
 if not public.geomap_remote_result_publish(o,d,j,l,1024,h,false) then raise exception 'publish'; end if;
 select expires_at-interval '168 hours' into t from public.geomap_remote_jobs where id=j;
 if abs(extract(epoch from clock_timestamp()-t))>5 then raise exception 'retention'; end if;
 if public.geomap_remote_cleanup_next(o,d) is not null then raise exception 'premature cleanup'; end if;
 update public.geomap_remote_jobs set expires_at=clock_timestamp()-interval '1 second' where id=j;
 c:=public.geomap_remote_cleanup_next(o,d);
 if c->>'job' is distinct from j or c->>'sha' is distinct from h then raise exception 'cleanup claim'; end if;
 if not public.geomap_remote_cleanup_done(o,d,j) then raise exception 'cleanup done'; end if;
 if public.geomap_remote_cleanup_next(o,d) is not null then raise exception 'cleanup repeat'; end if;
 raise notice 'RESULT QA PASSED: progress, immutable reservation, publication, expiry, cleanup';
end $$;
