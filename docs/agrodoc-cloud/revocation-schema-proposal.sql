-- PROPOSTA PARA QA DESCARTAVEL. NAO EXECUTAR EM PRODUCAO.
-- Reserva duravel por projeto OAuth AgroDoc. Sem TTL nem desbloqueio automatico.
-- Todos os emissores/renovadores devem adquirir esta reserva antes de chamar Google.
CREATE TABLE public.agrodoc_oauth_fence (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  epoch bigint NOT NULL DEFAULT 0,
  operation_id uuid,
  kind text CHECK (kind IN ('exchange','refresh','revoke')),
  phase text CHECK (phase IN ('reserved','remote_started','remote_observed','remote_accepted')),
  owner_type text CHECK (owner_type IN ('empresa','usuario')),
  owner_id uuid,
  connection_id uuid,
  connection_version timestamptz,
  started_at timestamptz,
  CHECK ((operation_id IS NULL AND kind IS NULL AND phase IS NULL)
      OR (operation_id IS NOT NULL AND kind IS NOT NULL AND phase IS NOT NULL))
);
INSERT INTO public.agrodoc_oauth_fence(singleton) VALUES(true);
ALTER TABLE public.agrodoc_oauth_fence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.agrodoc_oauth_fence FROM PUBLIC,anon,authenticated;
GRANT SELECT,UPDATE ON public.agrodoc_oauth_fence TO service_role;

-- epoch invalida estados OAuth anteriores quando uma revogacao e reservada.
CREATE FUNCTION public.agrodoc_oauth_fence_claim(
  p_operation uuid,p_kind text,p_expected_epoch bigint,p_owner_type text,p_owner uuid,
  p_connection uuid DEFAULT NULL,p_version timestamptz DEFAULT NULL
) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE locked boolean;
BEGIN
  IF p_operation IS NULL OR p_kind IS NULL OR p_kind NOT IN ('exchange','refresh','revoke') OR
     p_owner_type IS NULL OR p_owner_type NOT IN ('empresa','usuario') OR p_owner IS NULL OR (p_kind='exchange' AND p_expected_epoch IS NULL) THEN
    RAISE EXCEPTION 'Invalid OAuth operation';
  END IF;
  SELECT true INTO locked FROM public.agrodoc_oauth_fence
    WHERE singleton AND operation_id IS NULL AND (p_expected_epoch IS NULL OR epoch=p_expected_epoch) FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_kind='revoke' THEN
    IF p_connection IS NULL OR p_version IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.agrodoc_cloud_connections c
      WHERE c.id=p_connection AND c.owner_type=p_owner_type AND c.owner_id=p_owner
        AND c.provider='google_drive' AND c.updated_at=p_version AND c.status='connected'
        AND c.account_subject IS NOT NULL AND c.refresh_token_encrypted IS NOT NULL
    ) THEN RETURN false; END IF;
    IF EXISTS(SELECT 1 FROM public.agrodoc_cloud_files
      WHERE owner_type=p_owner_type AND owner_id=p_owner AND provider='google_drive' AND status='pending')
    THEN RETURN false; END IF;
  END IF;
  UPDATE public.agrodoc_oauth_fence SET operation_id=p_operation,kind=p_kind,phase='reserved',
    owner_type=p_owner_type,owner_id=p_owner,connection_id=p_connection,connection_version=p_version,
    started_at=clock_timestamp(),epoch=epoch+CASE WHEN p_kind='revoke' THEN 1 ELSE 0 END
  WHERE singleton;
  RETURN true;
END $$;

CREATE FUNCTION public.agrodoc_oauth_fence_sent(p_operation uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
  UPDATE public.agrodoc_oauth_fence SET phase='remote_started'
  WHERE singleton AND operation_id=p_operation AND phase='reserved';
  RETURN FOUND;
END $$;

-- Apenas emissores/renovadores com resposta e persistencia conhecidas podem liberar.
CREATE FUNCTION public.agrodoc_oauth_fence_observed(p_operation uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
  UPDATE public.agrodoc_oauth_fence SET phase='remote_observed'
  WHERE singleton AND operation_id=p_operation AND phase='remote_started' AND kind IN ('exchange','refresh');
  RETURN FOUND;
END $$;

CREATE FUNCTION public.agrodoc_oauth_fence_release(p_operation uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
  UPDATE public.agrodoc_oauth_fence SET operation_id=NULL,kind=NULL,phase=NULL,owner_type=NULL,
    owner_id=NULL,connection_id=NULL,connection_version=NULL,started_at=NULL
  WHERE singleton AND operation_id=p_operation AND phase IN ('reserved','remote_observed');
  RETURN FOUND;
END $$;

-- HTTP 200 significa aceite pelo Google, nao comprova propagacao integral.
-- A reserva permanece retida; documentos, identidade e pastas nao sao removidos.
CREATE FUNCTION public.agrodoc_oauth_revoke_accepted(p_operation uuid,p_actor uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE f public.agrodoc_oauth_fence;
BEGIN
  SELECT * INTO f FROM public.agrodoc_oauth_fence
  WHERE singleton AND operation_id=p_operation AND kind='revoke' AND phase='remote_started' FOR UPDATE;
  IF NOT FOUND OR p_actor IS NULL THEN RETURN false; END IF;
  IF EXISTS(SELECT 1 FROM public.agrodoc_cloud_files
    WHERE owner_type=f.owner_type AND owner_id=f.owner_id AND provider='google_drive' AND status='pending')
  THEN RETURN false; END IF;
  PERFORM set_config('agrodoc.revocation_operation',p_operation::text,true);
  UPDATE public.agrodoc_cloud_connections SET status='disconnected',access_token_encrypted=NULL,
    refresh_token_encrypted=NULL,token_expires_at=NULL,last_error=NULL,updated_at=clock_timestamp()
  WHERE id=f.connection_id AND owner_type=f.owner_type AND owner_id=f.owner_id AND provider='google_drive'
    AND updated_at=f.connection_version AND status='connected';
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM set_config('agrodoc.revocation_operation','',true);
  INSERT INTO public.agrodoc_cloud_events(owner_type,owner_id,actor_id,action,details)
    VALUES(f.owner_type,f.owner_id,p_actor,'connection_revocation_accepted','{}');
  UPDATE public.agrodoc_oauth_fence SET phase='remote_accepted' WHERE singleton;
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.agrodoc_oauth_fence_claim(uuid,text,bigint,text,uuid,uuid,timestamptz),
 public.agrodoc_oauth_fence_sent(uuid),public.agrodoc_oauth_fence_observed(uuid),
 public.agrodoc_oauth_fence_release(uuid),public.agrodoc_oauth_revoke_accepted(uuid,uuid)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.agrodoc_oauth_fence_claim(uuid,text,bigint,text,uuid,uuid,timestamptz),
 public.agrodoc_oauth_fence_sent(uuid),public.agrodoc_oauth_fence_observed(uuid),
 public.agrodoc_oauth_fence_release(uuid),public.agrodoc_oauth_revoke_accepted(uuid,uuid)
 TO service_role;

-- Serializa o nascimento de uploads pendentes com a reserva de revogacao.
CREATE FUNCTION public.agrodoc_oauth_pending_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE f public.agrodoc_oauth_fence;
BEGIN
  IF NEW.provider='google_drive' AND NEW.status='pending' THEN
    SELECT * INTO STRICT f FROM public.agrodoc_oauth_fence WHERE singleton FOR SHARE;
    IF f.kind='revoke' AND f.owner_type=NEW.owner_type AND f.owner_id=NEW.owner_id THEN
      RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='OAuth revocation reservation prevents pending upload';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER agrodoc_oauth_pending_guard BEFORE INSERT OR UPDATE OF status,owner_type,owner_id,provider
ON public.agrodoc_cloud_files FOR EACH ROW EXECUTE FUNCTION public.agrodoc_oauth_pending_guard();
REVOKE ALL ON FUNCTION public.agrodoc_oauth_pending_guard() FROM PUBLIC,anon,authenticated;

-- Protege o snapshot local enquanto a reserva de revogacao estiver retida.
-- Nao substitui a cerca ANTES da chamada remota em todos os emissores.
CREATE FUNCTION public.agrodoc_oauth_connection_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE f public.agrodoc_oauth_fence; c public.agrodoc_cloud_connections;
BEGIN
  IF TG_OP='DELETE' THEN c:=OLD; ELSE c:=NEW; END IF;
  IF c.provider='google_drive' THEN
    SELECT * INTO STRICT f FROM public.agrodoc_oauth_fence WHERE singleton FOR SHARE;
    IF f.kind='revoke' THEN
      IF f.owner_type=c.owner_type AND f.owner_id=c.owner_id THEN
        IF TG_OP<>'UPDATE' OR current_setting('agrodoc.revocation_operation',true) IS DISTINCT FROM f.operation_id::text
        THEN RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='OAuth revocation snapshot reserved'; END IF;
      ELSIF TG_OP='INSERT' THEN
        RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='OAuth credential issuance reserved';
      ELSIF TG_OP='UPDATE' THEN
        IF NEW.account_subject IS DISTINCT FROM OLD.account_subject OR NEW.access_token_encrypted IS DISTINCT FROM OLD.access_token_encrypted
          OR NEW.refresh_token_encrypted IS DISTINCT FROM OLD.refresh_token_encrypted
        THEN RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='OAuth credential issuance reserved'; END IF;
      END IF;
    END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
CREATE TRIGGER agrodoc_oauth_connection_guard BEFORE INSERT OR UPDATE OR DELETE ON public.agrodoc_cloud_connections
FOR EACH ROW EXECUTE FUNCTION public.agrodoc_oauth_connection_guard();
REVOKE ALL ON FUNCTION public.agrodoc_oauth_connection_guard() FROM PUBLIC,anon,authenticated;
