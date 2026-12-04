-- PROPOSTA V2: substituir (não somar) à proposta anterior. NÃO APLICAR EM PRODUÇÃO.
-- Escopo: projeto OAuth exclusivo do AgroDoc; subject Google é imutável nesse escopo.
CREATE TABLE public.agrodoc_oauth_epoch (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 epoch bigint NOT NULL DEFAULT 0
);
INSERT INTO public.agrodoc_oauth_epoch VALUES(true,0);
CREATE TABLE public.agrodoc_oauth_operations (
 id uuid PRIMARY KEY,
 kind text NOT NULL CHECK(kind IN ('exchange','refresh','revoke')),
 phase text NOT NULL DEFAULT 'reserved' CHECK(phase IN ('reserved','remote_started','remote_observed','remote_accepted')),
 owner_type text NOT NULL CHECK(owner_type IN ('empresa','usuario')),
 owner_id uuid NOT NULL,
 subject text,
 connection_id uuid,
 connection_version timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK ((kind='exchange' AND subject IS NULL) OR (kind<>'exchange' AND subject IS NOT NULL AND connection_id IS NOT NULL AND connection_version IS NOT NULL))
);
CREATE UNIQUE INDEX agrodoc_oauth_ops_identity ON public.agrodoc_oauth_operations(subject) WHERE subject IS NOT NULL;
CREATE UNIQUE INDEX agrodoc_oauth_ops_exchange ON public.agrodoc_oauth_operations(kind) WHERE kind='exchange';
CREATE UNIQUE INDEX agrodoc_oauth_ops_owner ON public.agrodoc_oauth_operations(owner_type,owner_id);
ALTER TABLE public.agrodoc_oauth_epoch ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agrodoc_oauth_operations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.agrodoc_oauth_epoch,public.agrodoc_oauth_operations FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.agrodoc_oauth_epoch,public.agrodoc_oauth_operations TO service_role;

CREATE FUNCTION public.agrodoc_oauth_v2_epoch() RETURNS text
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp SET lock_timeout='3s' SET statement_timeout='30s' AS $$
DECLARE v bigint;
BEGIN
 SELECT epoch INTO STRICT v FROM public.agrodoc_oauth_epoch WHERE singleton FOR SHARE;
 IF EXISTS(SELECT 1 FROM public.agrodoc_oauth_operations WHERE kind IN ('revoke','exchange')) THEN RETURN NULL; END IF;
 RETURN v::text;
END $$;

CREATE FUNCTION public.agrodoc_oauth_v2_claim(p_id uuid,p_kind text,p_owner_type text,p_owner uuid,
 p_epoch text DEFAULT NULL,p_connection uuid DEFAULT NULL,p_version timestamptz DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp SET lock_timeout='3s' SET statement_timeout='30s' AS $$
DECLARE v bigint; c public.agrodoc_cloud_connections;
BEGIN
 IF p_id IS NULL OR p_kind IS NULL OR p_kind NOT IN ('exchange','refresh','revoke')
 OR p_owner_type IS NULL OR p_owner_type NOT IN ('empresa','usuario') OR p_owner IS NULL THEN RETURN false; END IF;
 SELECT epoch INTO STRICT v FROM public.agrodoc_oauth_epoch WHERE singleton FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.agrodoc_oauth_operations WHERE owner_type=p_owner_type AND owner_id=p_owner) THEN RETURN false; END IF;
 IF p_kind='exchange' THEN
   IF p_epoch IS DISTINCT FROM v::text OR EXISTS(SELECT 1 FROM public.agrodoc_oauth_operations WHERE kind IN ('exchange','revoke')) THEN RETURN false; END IF;
   INSERT INTO public.agrodoc_oauth_operations(id,kind,owner_type,owner_id) VALUES(p_id,p_kind,p_owner_type,p_owner);
 ELSE
   SELECT * INTO c FROM public.agrodoc_cloud_connections WHERE id=p_connection AND owner_type=p_owner_type AND owner_id=p_owner AND provider='google_drive' AND updated_at=p_version AND status='connected';
   IF NOT FOUND OR coalesce(c.account_subject,'')='' OR c.refresh_token_encrypted IS NULL THEN RETURN false; END IF;
   IF EXISTS(SELECT 1 FROM public.agrodoc_oauth_operations WHERE subject=c.account_subject) THEN RETURN false; END IF;
   IF p_kind='revoke' THEN
     IF EXISTS(SELECT 1 FROM public.agrodoc_oauth_operations WHERE kind='exchange') OR EXISTS(
       SELECT 1 FROM public.agrodoc_cloud_files WHERE owner_type=p_owner_type AND owner_id=p_owner AND provider='google_drive' AND status='pending'
     ) THEN RETURN false; END IF;
     IF EXISTS(SELECT 1 FROM public.agrodoc_cloud_connections WHERE provider='google_drive' AND account_subject=c.account_subject AND id<>c.id) THEN RETURN false; END IF;
     UPDATE public.agrodoc_oauth_epoch SET epoch=epoch+1 WHERE singleton;
   END IF;
   INSERT INTO public.agrodoc_oauth_operations(id,kind,owner_type,owner_id,subject,connection_id,connection_version)
     VALUES(p_id,p_kind,p_owner_type,p_owner,c.account_subject,c.id,c.updated_at);
 END IF;
 RETURN true;
END $$;

CREATE FUNCTION public.agrodoc_oauth_v2_sent(p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp SET lock_timeout='3s' SET statement_timeout='30s' AS $$
BEGIN
 PERFORM 1 FROM public.agrodoc_oauth_epoch WHERE singleton FOR UPDATE;
 UPDATE public.agrodoc_oauth_operations SET phase='remote_started' WHERE id=p_id AND phase='reserved';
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
   AND owner_type=target.owner_type AND owner_id=target.owner_id;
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
     OR (op.kind='revoke' AND op.phase='remote_started' AND op.connection_id=target.id AND op.subject=target.account_subject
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
 IF EXISTS(SELECT 1 FROM public.agrodoc_oauth_operations WHERE subject=p_connection->>'account_subject') THEN RETURN false; END IF;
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

CREATE FUNCTION public.agrodoc_oauth_v2_accept_revoke(p_id uuid,p_actor uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp SET lock_timeout='3s' SET statement_timeout='30s' AS $$
DECLARE op public.agrodoc_oauth_operations;
BEGIN
 PERFORM 1 FROM public.agrodoc_oauth_epoch WHERE singleton FOR UPDATE;
 SELECT * INTO op FROM public.agrodoc_oauth_operations WHERE id=p_id AND kind='revoke' AND phase='remote_started';
 IF NOT FOUND OR p_actor IS NULL OR EXISTS(SELECT 1 FROM public.agrodoc_cloud_files WHERE owner_type=op.owner_type AND owner_id=op.owner_id AND provider='google_drive' AND status='pending') THEN RETURN false; END IF;
 PERFORM set_config('agrodoc.oauth_operation',p_id::text,true);
 UPDATE public.agrodoc_cloud_connections SET status='disconnected',access_token_encrypted=NULL,refresh_token_encrypted=NULL,token_expires_at=NULL,last_error=NULL,updated_at=clock_timestamp()
 WHERE id=op.connection_id AND owner_type=op.owner_type AND owner_id=op.owner_id AND provider='google_drive'
 AND account_subject=op.subject AND updated_at=op.connection_version AND status='connected';
 IF NOT FOUND THEN PERFORM set_config('agrodoc.oauth_operation','',true); RETURN false; END IF;
 PERFORM set_config('agrodoc.oauth_operation','',true);
 INSERT INTO public.agrodoc_cloud_events(owner_type,owner_id,actor_id,action,details)
 VALUES(op.owner_type,op.owner_id,p_actor,'connection_revocation_accepted','{}');
 UPDATE public.agrodoc_oauth_operations SET phase='remote_accepted' WHERE id=p_id;
 RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.agrodoc_oauth_v2_epoch(),public.agrodoc_oauth_v2_claim(uuid,text,text,uuid,text,uuid,timestamptz),
 public.agrodoc_oauth_v2_sent(uuid),public.agrodoc_oauth_v2_observed(uuid),public.agrodoc_oauth_v2_release(uuid),
 public.agrodoc_oauth_v2_bind(uuid,jsonb),public.agrodoc_oauth_v2_refresh(uuid,text,text,timestamptz),public.agrodoc_oauth_v2_accept_revoke(uuid,uuid),
 public.agrodoc_oauth_v2_connection_guard(),public.agrodoc_oauth_v2_pending_guard() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.agrodoc_oauth_v2_epoch(),public.agrodoc_oauth_v2_claim(uuid,text,text,uuid,text,uuid,timestamptz),
 public.agrodoc_oauth_v2_sent(uuid),public.agrodoc_oauth_v2_observed(uuid),public.agrodoc_oauth_v2_release(uuid),
 public.agrodoc_oauth_v2_bind(uuid,jsonb),public.agrodoc_oauth_v2_refresh(uuid,text,text,timestamptz),public.agrodoc_oauth_v2_accept_revoke(uuid,uuid) TO service_role;
