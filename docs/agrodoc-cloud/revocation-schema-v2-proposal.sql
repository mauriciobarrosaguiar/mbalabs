-- PROPOSTA V2.2 (isolamento por projeto OAuth): substituir (não somar) à proposta anterior. NÃO APLICAR EM PRODUÇÃO.
-- Escopo: projetos Google independentes, comprovados pelo operador; subject permanece globalmente exclusivo.
-- Provisionar metadados e vínculos existentes em transação autorizada antes de abrir tráfego.
CREATE TABLE public.agrodoc_oauth_epoch (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 epoch bigint NOT NULL DEFAULT 0
);
INSERT INTO public.agrodoc_oauth_epoch VALUES(true,0);
-- A linha acima é apenas mutex transacional curto; nenhuma reserva remota a mantém bloqueada.
CREATE TABLE public.agrodoc_oauth_projects (
 project_key text PRIMARY KEY CHECK(project_key ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
 google_project_number text NOT NULL UNIQUE CHECK(google_project_number ~ '^[0-9]+$'),
 oauth_client_id text NOT NULL UNIQUE CHECK(length(oauth_client_id)>0),
 epoch bigint NOT NULL DEFAULT 0
);
CREATE TABLE public.agrodoc_oauth_owner_projects (
 owner_type text NOT NULL CHECK(owner_type IN ('empresa','usuario')),
 owner_id uuid NOT NULL,
 project_key text NOT NULL REFERENCES public.agrodoc_oauth_projects(project_key),
 PRIMARY KEY(owner_type,owner_id)
);
-- Cada novo projeto registrado pertence exclusivamente a um cadastro.
-- 'legacy' é a única exceção, para conexões existentes verificadas no corte.
CREATE UNIQUE INDEX agrodoc_oauth_dedicated_owner ON public.agrodoc_oauth_owner_projects(project_key) WHERE project_key<>'legacy';
ALTER TABLE public.agrodoc_oauth_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agrodoc_oauth_owner_projects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.agrodoc_oauth_projects,public.agrodoc_oauth_owner_projects FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.agrodoc_oauth_projects,public.agrodoc_oauth_owner_projects TO service_role;
GRANT UPDATE(epoch) ON public.agrodoc_oauth_projects TO service_role;

-- Provisionamento fora da aplicação: projeto/client ID não podem ser trocados.
CREATE FUNCTION public.agrodoc_oauth_project_immutable() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'OAuth project metadata immutable'; END IF;
 IF OLD.project_key IS DISTINCT FROM NEW.project_key OR OLD.google_project_number IS DISTINCT FROM NEW.google_project_number
 OR OLD.oauth_client_id IS DISTINCT FROM NEW.oauth_client_id THEN RAISE EXCEPTION 'OAuth project metadata immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER agrodoc_oauth_project_immutable BEFORE UPDATE OR DELETE ON public.agrodoc_oauth_projects FOR EACH ROW EXECUTE FUNCTION public.agrodoc_oauth_project_immutable();
CREATE FUNCTION public.agrodoc_oauth_owner_project_immutable() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'OAuth owner project immutable'; END IF;
 -- Existing Google grants must remain with the original project. No implicit migration.
 IF NEW.project_key<>'legacy' AND EXISTS(SELECT 1 FROM public.agrodoc_cloud_connections WHERE provider='google_drive' AND owner_type=NEW.owner_type AND owner_id=NEW.owner_id)
 THEN RAISE EXCEPTION 'Existing Google connection requires legacy assignment'; END IF;
 IF NEW.project_key='legacy' AND NOT EXISTS(SELECT 1 FROM public.agrodoc_cloud_connections WHERE provider='google_drive' AND owner_type=NEW.owner_type AND owner_id=NEW.owner_id)
 THEN RAISE EXCEPTION 'New owner requires dedicated OAuth project'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER agrodoc_oauth_owner_project_immutable BEFORE INSERT OR UPDATE OR DELETE ON public.agrodoc_oauth_owner_projects FOR EACH ROW EXECUTE FUNCTION public.agrodoc_oauth_owner_project_immutable();

CREATE FUNCTION public.agrodoc_oauth_v2_project(p_owner_type text,p_owner uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
 SELECT jsonb_build_object('projectKey',p.project_key,'projectNumber',p.google_project_number,'clientId',p.oauth_client_id)
 FROM public.agrodoc_oauth_owner_projects a JOIN public.agrodoc_oauth_projects p USING(project_key)
 WHERE a.owner_type=p_owner_type AND a.owner_id=p_owner;
$$;
CREATE TABLE public.agrodoc_oauth_operations (
 id uuid PRIMARY KEY,
 kind text NOT NULL CHECK(kind IN ('exchange','refresh','revoke')),
 phase text NOT NULL DEFAULT 'reserved' CHECK(phase IN ('reserved','remote_started','remote_observed','remote_acknowledged','remote_accepted','local_quarantined')),
 owner_type text NOT NULL CHECK(owner_type IN ('empresa','usuario')),
 owner_id uuid NOT NULL,
 project_key text NOT NULL REFERENCES public.agrodoc_oauth_projects(project_key),
 subject text,
 connection_id uuid,
 connection_version timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 sent_at timestamptz,
 provider_ack_at timestamptz,
 local_disconnected_at timestamptz,
 CHECK ((kind='exchange' AND subject IS NULL) OR (kind<>'exchange' AND subject IS NOT NULL AND connection_id IS NOT NULL AND connection_version IS NOT NULL))
);
CREATE UNIQUE INDEX agrodoc_oauth_ops_identity ON public.agrodoc_oauth_operations(subject) WHERE subject IS NOT NULL;
CREATE UNIQUE INDEX agrodoc_oauth_ops_exchange ON public.agrodoc_oauth_operations(project_key) WHERE kind='exchange';
CREATE UNIQUE INDEX agrodoc_oauth_ops_owner ON public.agrodoc_oauth_operations(owner_type,owner_id);
ALTER TABLE public.agrodoc_oauth_epoch ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agrodoc_oauth_operations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.agrodoc_oauth_epoch,public.agrodoc_oauth_operations FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.agrodoc_oauth_epoch,public.agrodoc_oauth_operations TO service_role;

CREATE FUNCTION public.agrodoc_oauth_v2_epoch(p_owner_type text,p_owner uuid,p_project text) RETURNS text
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp SET lock_timeout='3s' SET statement_timeout='30s' AS $$
DECLARE v bigint;
BEGIN
 PERFORM 1 FROM public.agrodoc_oauth_epoch WHERE singleton FOR SHARE;
 SELECT p.epoch INTO v FROM public.agrodoc_oauth_owner_projects a JOIN public.agrodoc_oauth_projects p USING(project_key)
 WHERE a.owner_type=p_owner_type AND a.owner_id=p_owner AND a.project_key=p_project;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM public.agrodoc_oauth_operations WHERE project_key=p_project AND kind IN ('revoke','exchange')) THEN RETURN NULL; END IF;
 RETURN v::text;
END $$;

CREATE FUNCTION public.agrodoc_oauth_v2_claim(p_id uuid,p_kind text,p_owner_type text,p_owner uuid,
 p_project text,p_epoch text DEFAULT NULL,p_connection uuid DEFAULT NULL,p_version timestamptz DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp SET lock_timeout='3s' SET statement_timeout='30s' AS $$
DECLARE v bigint; c public.agrodoc_cloud_connections;
BEGIN
 IF p_id IS NULL OR p_kind IS NULL OR p_kind NOT IN ('exchange','refresh','revoke')
 OR p_owner_type IS NULL OR p_owner_type NOT IN ('empresa','usuario') OR p_owner IS NULL THEN RETURN false; END IF;
 PERFORM 1 FROM public.agrodoc_oauth_epoch WHERE singleton FOR UPDATE;
 SELECT p.epoch INTO v FROM public.agrodoc_oauth_owner_projects a JOIN public.agrodoc_oauth_projects p USING(project_key)
 WHERE a.owner_type=p_owner_type AND a.owner_id=p_owner AND a.project_key=p_project;
 IF NOT FOUND THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM public.agrodoc_oauth_operations WHERE owner_type=p_owner_type AND owner_id=p_owner) THEN RETURN false; END IF;
 IF p_kind='exchange' THEN
   IF p_epoch IS DISTINCT FROM v::text OR EXISTS(SELECT 1 FROM public.agrodoc_oauth_operations WHERE project_key=p_project AND kind IN ('exchange','revoke')) THEN RETURN false; END IF;
   INSERT INTO public.agrodoc_oauth_operations(id,kind,owner_type,owner_id,project_key) VALUES(p_id,p_kind,p_owner_type,p_owner,p_project);
 ELSE
   SELECT * INTO c FROM public.agrodoc_cloud_connections WHERE id=p_connection AND owner_type=p_owner_type AND owner_id=p_owner AND provider='google_drive' AND updated_at=p_version AND status='connected';
   IF NOT FOUND OR coalesce(c.account_subject,'')='' OR c.refresh_token_encrypted IS NULL THEN RETURN false; END IF;
   IF EXISTS(SELECT 1 FROM public.agrodoc_oauth_operations WHERE subject=c.account_subject) THEN RETURN false; END IF;
   IF p_kind='revoke' THEN
     IF EXISTS(SELECT 1 FROM public.agrodoc_oauth_operations WHERE project_key=p_project AND kind='exchange') OR EXISTS(
       SELECT 1 FROM public.agrodoc_cloud_files WHERE owner_type=p_owner_type AND owner_id=p_owner AND provider='google_drive' AND status='pending'
     ) THEN RETURN false; END IF;
     IF EXISTS(SELECT 1 FROM public.agrodoc_cloud_connections WHERE provider='google_drive' AND account_subject=c.account_subject AND id<>c.id) THEN RETURN false; END IF;
     UPDATE public.agrodoc_oauth_projects SET epoch=epoch+1 WHERE project_key=p_project;
   END IF;
   INSERT INTO public.agrodoc_oauth_operations(id,kind,owner_type,owner_id,project_key,subject,connection_id,connection_version)
     VALUES(p_id,p_kind,p_owner_type,p_owner,p_project,c.account_subject,c.id,c.updated_at);
 END IF;
 RETURN true;
END $$;

CREATE FUNCTION public.agrodoc_oauth_v2_sent(p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp SET lock_timeout='3s' SET statement_timeout='30s' AS $$
BEGIN
 PERFORM 1 FROM public.agrodoc_oauth_epoch WHERE singleton FOR UPDATE;
 UPDATE public.agrodoc_oauth_operations SET phase='remote_started',sent_at=clock_timestamp() WHERE id=p_id AND phase='reserved';
 RETURN FOUND;
END $$;
CREATE FUNCTION public.agrodoc_oauth_v2_observed(p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp SET lock_timeout='3s' SET statement_timeout='30s' AS $$
BEGIN
 PERFORM 1 FROM public.agrodoc_oauth_epoch WHERE singleton FOR UPDATE;
 UPDATE public.agrodoc_oauth_operations SET phase='remote_observed' WHERE id=p_id AND phase='remote_started' AND kind IN ('exchange','refresh');
 RETURN FOUND;
END $$;
CREATE FUNCTION public.agrodoc_oauth_v2_release(p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp SET lock_timeout='3s' SET statement_timeout='30s' AS $$
BEGIN
 PERFORM 1 FROM public.agrodoc_oauth_epoch WHERE singleton FOR UPDATE;
 DELETE FROM public.agrodoc_oauth_operations WHERE id=p_id AND phase IN ('reserved','remote_observed');
 RETURN FOUND;
END $$;

-- Força toda gravação de credenciais a passar pela RPC com operação correspondente.
CREATE FUNCTION public.agrodoc_oauth_v2_connection_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp SET lock_timeout='3s' SET statement_timeout='30s' AS $$
DECLARE op public.agrodoc_oauth_operations; allowed boolean:=false; changed boolean; target public.agrodoc_cloud_connections;
BEGIN
 IF TG_OP='DELETE' THEN target:=OLD; ELSE target:=NEW; END IF;
 IF target.provider<>'google_drive' THEN
   IF TG_OP='UPDATE' AND OLD.provider='google_drive' THEN RAISE EXCEPTION 'OAuth provider immutable'; END IF;
   IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
 END IF;
 PERFORM 1 FROM public.agrodoc_oauth_epoch WHERE singleton FOR SHARE;
 SELECT * INTO op FROM public.agrodoc_oauth_operations WHERE id::text=current_setting('agrodoc.oauth_operation',true)
   AND owner_type=target.owner_type AND owner_id=target.owner_id
   AND project_key=(SELECT project_key FROM public.agrodoc_oauth_owner_projects WHERE owner_type=target.owner_type AND owner_id=target.owner_id);
 IF TG_OP='DELETE' THEN RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='OAuth identity cannot be deleted'; END IF;
 IF TG_OP='INSERT' THEN changed:=true;
 ELSE
   IF OLD.id IS DISTINCT FROM NEW.id OR OLD.owner_type IS DISTINCT FROM NEW.owner_type OR OLD.owner_id IS DISTINCT FROM NEW.owner_id OR OLD.provider IS DISTINCT FROM NEW.provider THEN
     RAISE EXCEPTION 'OAuth scope immutable';
   END IF;
   changed:=OLD.account_subject IS DISTINCT FROM NEW.account_subject OR OLD.account_email IS DISTINCT FROM NEW.account_email
      OR OLD.access_token_encrypted IS DISTINCT FROM NEW.access_token_encrypted OR OLD.refresh_token_encrypted IS DISTINCT FROM NEW.refresh_token_encrypted
      OR OLD.token_expires_at IS DISTINCT FROM NEW.token_expires_at OR OLD.root_folder_id IS DISTINCT FROM NEW.root_folder_id OR OLD.status IS DISTINCT FROM NEW.status;
 END IF;
 IF op.id IS NOT NULL THEN
   allowed:=(op.kind='exchange' AND op.phase='remote_observed')
     OR (op.kind='refresh' AND op.phase='remote_observed' AND op.connection_id=target.id AND op.subject=target.account_subject)
     OR (op.kind='revoke' AND op.phase IN ('remote_started','remote_acknowledged') AND op.connection_id=target.id AND op.subject=target.account_subject
       AND target.status='disconnected' AND target.access_token_encrypted IS NULL AND target.refresh_token_encrypted IS NULL);
 END IF;
 IF changed AND NOT allowed THEN RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='OAuth credential write requires reservation'; END IF;
 IF NOT allowed AND EXISTS(SELECT 1 FROM public.agrodoc_oauth_operations WHERE owner_type=target.owner_type AND owner_id=target.owner_id) THEN
   RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='OAuth connection operation pending';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER agrodoc_oauth_v2_connection_guard BEFORE INSERT OR UPDATE OR DELETE ON public.agrodoc_cloud_connections
FOR EACH ROW EXECUTE FUNCTION public.agrodoc_oauth_v2_connection_guard();

CREATE FUNCTION public.agrodoc_oauth_v2_pending_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp SET lock_timeout='3s' SET statement_timeout='30s' AS $$
BEGIN
 IF NEW.provider='google_drive' AND NEW.status='pending' THEN
   PERFORM 1 FROM public.agrodoc_oauth_epoch WHERE singleton FOR SHARE;
   IF EXISTS(SELECT 1 FROM public.agrodoc_oauth_operations WHERE kind='revoke' AND owner_type=NEW.owner_type AND owner_id=NEW.owner_id) THEN
     RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='OAuth revocation prevents upload';
   END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER agrodoc_oauth_v2_pending_guard BEFORE INSERT OR UPDATE OF status,owner_type,owner_id,provider ON public.agrodoc_cloud_files
FOR EACH ROW EXECUTE FUNCTION public.agrodoc_oauth_v2_pending_guard();

CREATE FUNCTION public.agrodoc_oauth_v2_bind(p_id uuid,p_connection jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp SET lock_timeout='3s' SET statement_timeout='30s' AS $$
DECLARE op public.agrodoc_oauth_operations;
BEGIN
 PERFORM 1 FROM public.agrodoc_oauth_epoch WHERE singleton FOR UPDATE;
 SELECT * INTO op FROM public.agrodoc_oauth_operations WHERE id=p_id AND kind='exchange' AND phase='remote_observed';
 IF NOT FOUND OR p_connection->>'owner_type' IS DISTINCT FROM op.owner_type OR p_connection->>'owner_id' IS DISTINCT FROM op.owner_id::text
 OR coalesce(p_connection->>'account_subject','')='' THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.agrodoc_oauth_owner_projects WHERE owner_type=op.owner_type AND owner_id=op.owner_id AND project_key=op.project_key)
 OR EXISTS(SELECT 1 FROM public.agrodoc_oauth_operations WHERE subject=p_connection->>'account_subject') THEN RETURN false; END IF;
 PERFORM set_config('agrodoc.oauth_operation',p_id::text,true);
 PERFORM public.agrodoc_bind_google_identity(p_connection,NULL);
 PERFORM set_config('agrodoc.oauth_operation','',true);
 DELETE FROM public.agrodoc_oauth_operations WHERE id=p_id;
 RETURN true;
END $$;

CREATE FUNCTION public.agrodoc_oauth_v2_refresh(p_id uuid,p_access text,p_refresh text,p_expires timestamptz) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp SET lock_timeout='3s' SET statement_timeout='30s' AS $$
DECLARE op public.agrodoc_oauth_operations;
BEGIN
 PERFORM 1 FROM public.agrodoc_oauth_epoch WHERE singleton FOR UPDATE;
 SELECT * INTO op FROM public.agrodoc_oauth_operations WHERE id=p_id AND kind='refresh' AND phase='remote_observed';
 IF NOT FOUND OR coalesce(p_access,'')='' OR p_expires IS NULL THEN RETURN false; END IF;
 PERFORM set_config('agrodoc.oauth_operation',p_id::text,true);
 UPDATE public.agrodoc_cloud_connections SET access_token_encrypted=p_access,
 refresh_token_encrypted=coalesce(p_refresh,refresh_token_encrypted),token_expires_at=p_expires,updated_at=clock_timestamp()
 WHERE id=op.connection_id AND owner_type=op.owner_type AND owner_id=op.owner_id AND provider='google_drive'
 AND account_subject=op.subject AND updated_at=op.connection_version AND status='connected';
 IF NOT FOUND THEN PERFORM set_config('agrodoc.oauth_operation','',true); RETURN false; END IF;
 PERFORM set_config('agrodoc.oauth_operation','',true);
 DELETE FROM public.agrodoc_oauth_operations WHERE id=p_id;
 RETURN true;
END $$;

-- Apenas o servidor que recebeu HTTP 200 chama esta RPC. Nenhum cliente pode
-- atestar a resposta do Google. Registro durável ANTES da remoção local.
CREATE FUNCTION public.agrodoc_oauth_v2_ack_revoke(p_id uuid,p_actor uuid,p_owner_type text,p_owner uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp SET lock_timeout='3s' SET statement_timeout='30s' AS $$
DECLARE op public.agrodoc_oauth_operations;
BEGIN
 PERFORM 1 FROM public.agrodoc_oauth_epoch WHERE singleton FOR UPDATE;
 SELECT * INTO op FROM public.agrodoc_oauth_operations WHERE id=p_id AND kind='revoke' AND owner_type=p_owner_type AND owner_id=p_owner;
 IF NOT FOUND OR p_actor IS NULL THEN RETURN false; END IF;
 IF op.phase IN ('remote_acknowledged','remote_accepted') AND op.provider_ack_at IS NOT NULL THEN RETURN true; END IF;
 IF op.phase NOT IN ('remote_started','local_quarantined') OR op.sent_at IS NULL THEN RETURN false; END IF;
 -- Uma confirmação tardia após quarentena local não restaura credenciais.
 IF op.phase='local_quarantined' AND NOT EXISTS (
   SELECT 1 FROM public.agrodoc_cloud_connections WHERE id=op.connection_id AND owner_type=op.owner_type AND owner_id=op.owner_id
   AND provider='google_drive' AND account_subject=op.subject AND status='disconnected'
   AND access_token_encrypted IS NULL AND refresh_token_encrypted IS NULL
 ) THEN RETURN false; END IF;
 UPDATE public.agrodoc_oauth_operations SET provider_ack_at=clock_timestamp(),
   phase=CASE WHEN op.phase='local_quarantined' THEN 'remote_accepted' ELSE 'remote_acknowledged' END WHERE id=p_id;
 INSERT INTO public.agrodoc_cloud_events(owner_type,owner_id,actor_id,action,details)
 VALUES(op.owner_type,op.owner_id,p_actor,'connection_revocation_acknowledged',jsonb_build_object('operation_id',p_id));
 RETURN true;
END $$;

-- Consulta sanitizada: sem subject, email, tokens ou IDs de outras empresas.
CREATE FUNCTION public.agrodoc_oauth_v2_revocation_status(p_owner_type text,p_owner uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
 SELECT jsonb_build_object('id',id,'phase',phase,'createdAt',created_at,'sentAt',sent_at,
   'providerAckAt',provider_ack_at,'localDisconnectedAt',local_disconnected_at)
 FROM public.agrodoc_oauth_operations WHERE kind='revoke' AND owner_type=p_owner_type AND owner_id=p_owner;
$$;

-- Recuperação local, sem novo tráfego Google. Idempotência por operação e escopo.
-- Nenhuma ação libera uma reserva que já possa ter alcançado o provedor.
CREATE FUNCTION public.agrodoc_oauth_v2_reconcile_revoke(p_id uuid,p_actor uuid,p_owner_type text,p_owner uuid,p_mode text)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp SET lock_timeout='3s' SET statement_timeout='30s' AS $$
DECLARE op public.agrodoc_oauth_operations; target_phase text; event_name text;
BEGIN
 IF p_id IS NULL OR p_actor IS NULL OR p_owner IS NULL OR p_owner_type IS NULL OR p_owner_type NOT IN ('empresa','usuario')
 OR p_mode IS NULL OR p_mode NOT IN ('cancel_before_send','finish_acknowledged','quarantine_uncertain') THEN RETURN NULL; END IF;
 PERFORM 1 FROM public.agrodoc_oauth_epoch WHERE singleton FOR UPDATE;
 SELECT * INTO op FROM public.agrodoc_oauth_operations WHERE id=p_id AND kind='revoke' AND owner_type=p_owner_type AND owner_id=p_owner;
 IF NOT FOUND THEN
   IF p_mode='cancel_before_send' AND EXISTS(SELECT 1 FROM public.agrodoc_cloud_events WHERE owner_type=p_owner_type AND owner_id=p_owner
       AND action='connection_revocation_cancelled_before_send' AND details->>'operation_id'=p_id::text) THEN RETURN 'cancelled'; END IF;
   RETURN NULL;
 END IF;
 IF p_mode='cancel_before_send' THEN
   IF op.phase<>'reserved' OR op.sent_at IS NOT NULL THEN RETURN NULL; END IF;
   INSERT INTO public.agrodoc_cloud_events(owner_type,owner_id,actor_id,action,details)
   VALUES(op.owner_type,op.owner_id,p_actor,'connection_revocation_cancelled_before_send',jsonb_build_object('operation_id',p_id));
   DELETE FROM public.agrodoc_oauth_operations WHERE id=p_id;
   RETURN 'cancelled';
 END IF;
 IF p_mode='finish_acknowledged' THEN
   IF op.phase='remote_accepted' AND op.provider_ack_at IS NOT NULL AND op.local_disconnected_at IS NOT NULL THEN RETURN op.phase; END IF;
   IF op.phase<>'remote_acknowledged' OR op.provider_ack_at IS NULL THEN RETURN NULL; END IF;
   target_phase:='remote_accepted'; event_name:='connection_revocation_accepted';
 ELSE
   IF op.phase='local_quarantined' AND op.local_disconnected_at IS NOT NULL THEN RETURN op.phase; END IF;
   IF op.phase<>'remote_started' OR op.provider_ack_at IS NOT NULL OR op.sent_at IS NULL THEN RETURN NULL; END IF;
   target_phase:='local_quarantined'; event_name:='connection_revocation_quarantined';
 END IF;
 IF EXISTS(SELECT 1 FROM public.agrodoc_cloud_files WHERE owner_type=op.owner_type AND owner_id=op.owner_id AND provider='google_drive' AND status='pending') THEN RETURN NULL; END IF;
 PERFORM set_config('agrodoc.oauth_operation',p_id::text,true);
 UPDATE public.agrodoc_cloud_connections SET status='disconnected',access_token_encrypted=NULL,refresh_token_encrypted=NULL,token_expires_at=NULL,last_error=NULL,updated_at=clock_timestamp()
 WHERE id=op.connection_id AND owner_type=op.owner_type AND owner_id=op.owner_id AND provider='google_drive'
 AND account_subject=op.subject AND updated_at=op.connection_version AND status='connected';
 IF NOT FOUND THEN PERFORM set_config('agrodoc.oauth_operation','',true); RETURN NULL; END IF;
 PERFORM set_config('agrodoc.oauth_operation','',true);
 INSERT INTO public.agrodoc_cloud_events(owner_type,owner_id,actor_id,action,details)
 VALUES(op.owner_type,op.owner_id,p_actor,event_name,jsonb_build_object('operation_id',p_id,'provider_acknowledged',op.provider_ack_at IS NOT NULL));
 UPDATE public.agrodoc_oauth_operations SET phase=target_phase,local_disconnected_at=clock_timestamp() WHERE id=p_id;
 RETURN target_phase;
END $$;

REVOKE ALL ON FUNCTION public.agrodoc_oauth_v2_project(text,uuid),public.agrodoc_oauth_v2_epoch(text,uuid,text),public.agrodoc_oauth_v2_claim(uuid,text,text,uuid,text,text,uuid,timestamptz),
 public.agrodoc_oauth_v2_sent(uuid),public.agrodoc_oauth_v2_observed(uuid),public.agrodoc_oauth_v2_release(uuid),
 public.agrodoc_oauth_v2_bind(uuid,jsonb),public.agrodoc_oauth_v2_refresh(uuid,text,text,timestamptz),public.agrodoc_oauth_v2_ack_revoke(uuid,uuid,text,uuid),public.agrodoc_oauth_v2_revocation_status(text,uuid),public.agrodoc_oauth_v2_reconcile_revoke(uuid,uuid,text,uuid,text),
 public.agrodoc_oauth_v2_connection_guard(),public.agrodoc_oauth_v2_pending_guard() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.agrodoc_oauth_v2_project(text,uuid),public.agrodoc_oauth_v2_epoch(text,uuid,text),public.agrodoc_oauth_v2_claim(uuid,text,text,uuid,text,text,uuid,timestamptz),
 public.agrodoc_oauth_v2_sent(uuid),public.agrodoc_oauth_v2_observed(uuid),public.agrodoc_oauth_v2_release(uuid),
 public.agrodoc_oauth_v2_bind(uuid,jsonb),public.agrodoc_oauth_v2_refresh(uuid,text,text,timestamptz),public.agrodoc_oauth_v2_ack_revoke(uuid,uuid,text,uuid),public.agrodoc_oauth_v2_revocation_status(text,uuid),public.agrodoc_oauth_v2_reconcile_revoke(uuid,uuid,text,uuid,text) TO service_role;

REVOKE ALL ON FUNCTION public.agrodoc_oauth_project_immutable(),public.agrodoc_oauth_owner_project_immutable() FROM PUBLIC,anon,authenticated;
