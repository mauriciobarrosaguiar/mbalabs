select 'core_logs' as tabela,count(*) as linhas,md5(coalesce(string_agg(to_jsonb(t)::text,'|' order by id::text),'')) as fingerprint from core_logs t where app_slug='dronegestor' and empresa_id in ('0aceb255-f391-45e0-a3cd-00563a11e818','faaae6cf-30c7-4afe-9dff-d374bc6723d7')
union all
select 'agrodoc_cloud_files' as tabela,count(*) as linhas,md5(coalesce(string_agg(to_jsonb(t)::text,'|' order by id::text),'')) as fingerprint from agrodoc_cloud_files t where owner_id in ('0aceb255-f391-45e0-a3cd-00563a11e818','faaae6cf-30c7-4afe-9dff-d374bc6723d7')
union all
select 'agrodoc_cloud_folders' as tabela,count(*) as linhas,md5(coalesce(string_agg(to_jsonb(t)::text,'|' order by id::text),'')) as fingerprint from agrodoc_cloud_folders t where owner_id in ('0aceb255-f391-45e0-a3cd-00563a11e818','faaae6cf-30c7-4afe-9dff-d374bc6723d7')
union all
select 'agrodoc_cloud_events' as tabela,count(*) as linhas,md5(coalesce(string_agg(to_jsonb(t)::text,'|' order by id::text),'')) as fingerprint from agrodoc_cloud_events t where owner_id in ('0aceb255-f391-45e0-a3cd-00563a11e818','faaae6cf-30c7-4afe-9dff-d374bc6723d7')
union all
select 'agrovoo_finance_entries' as tabela,count(*) as linhas,md5(coalesce(string_agg(to_jsonb(t)::text,'|' order by id::text),'')) as fingerprint from agrovoo_finance_entries t where scope_id in ('0aceb255-f391-45e0-a3cd-00563a11e818','faaae6cf-30c7-4afe-9dff-d374bc6723d7')
union all
select 'agrovoo_finance_audit' as tabela,count(*) as linhas,md5(coalesce(string_agg(to_jsonb(t)::text,'|' order by id::text),'')) as fingerprint from agrovoo_finance_audit t where scope_id in ('0aceb255-f391-45e0-a3cd-00563a11e818','faaae6cf-30c7-4afe-9dff-d374bc6723d7')
union all
select 'core_usuarios' as tabela,count(*) as linhas,md5(coalesce(string_agg(to_jsonb(t)::text,'|' order by id::text),'')) as fingerprint from core_usuarios t where empresa_id in ('0aceb255-f391-45e0-a3cd-00563a11e818','faaae6cf-30c7-4afe-9dff-d374bc6723d7')
union all
select 'core_usuario_app_permissoes' as tabela,count(*) as linhas,md5(coalesce(string_agg(to_jsonb(t)::text,'|' order by id::text),'')) as fingerprint from core_usuario_app_permissoes t where empresa_id in ('0aceb255-f391-45e0-a3cd-00563a11e818','faaae6cf-30c7-4afe-9dff-d374bc6723d7');
