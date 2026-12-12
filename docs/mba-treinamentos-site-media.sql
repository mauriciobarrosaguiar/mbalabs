begin;
create table public.mba_training_site_profile (
 id boolean primary key default true check(id),
 instructor_name text not null check(length(instructor_name) between 1 and 150),
 biography text not null check(length(biography) between 1 and 2500),
 credentials text not null default '' check(length(credentials)<=1200),
 partner_name text not null default '' check(length(partner_name)<=180),
 updated_at timestamptz not null default now(),
 updated_by uuid not null
);
create table public.mba_training_site_media (
 id uuid primary key default gen_random_uuid(),
 category text not null check(category in ('instrutor','turmas','campo','capa')),
 kind text not null check(kind in ('image','video','youtube')),
 title text not null check(length(title) between 1 and 150),
 caption text not null default '' check(length(caption)<=500),
 object_path text unique,
 youtube_id text,
 ready boolean not null default false,
 published boolean not null default false,
 position integer not null default 0 check(position between 0 and 9999),
 rights_confirmed boolean not null check(rights_confirmed),
 created_at timestamptz not null default now(),
 created_by uuid not null,
 check((kind='youtube' and youtube_id ~ '^[A-Za-z0-9_-]{11}$' and object_path is null and ready) or (kind in ('image','video') and object_path ~ '^[0-9a-f-]{36}\.(jpg|png|webp|mp4)$' and youtube_id is null)),
 check(category not in ('instrutor','capa') or kind='image'),
 check(not published or ready)
);
alter table public.mba_training_site_profile enable row level security;
alter table public.mba_training_site_media enable row level security;
revoke all on public.mba_training_site_profile,public.mba_training_site_media from public,anon,authenticated;
grant select,insert,update on public.mba_training_site_profile,public.mba_training_site_media to service_role;
create index mba_training_site_media_public_idx on public.mba_training_site_media(category,position,created_at) where published and ready;
create policy mba_training_site_media_private on storage.objects as restrictive for all to anon,authenticated using(bucket_id <> 'mba-training-site-media') with check(bucket_id <> 'mba-training-site-media');
commit;