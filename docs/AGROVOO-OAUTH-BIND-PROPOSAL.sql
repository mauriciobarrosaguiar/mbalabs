-- PROPOSTA NÃO APLICADA. Instalar somente com autorização separada.
-- Primeiro provisionar esta RPC; depois publicar código compatível; somente
-- após validação/publicação aplicar AGROVOO-OAUTH-UNIQUE-PROPOSAL.sql.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
CREATE OR REPLACE FUNCTION public.agrodoc_bind_google_identity(p_connection jsonb, p_transfer jsonb DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
 c public.agrodoc_cloud_connections;
 src public.agrodoc_cloud_connections;
 dst public.agrodoc_cloud_connections;
 subject text:=p_connection->>'account_subject';
 owner_kind text:=p_connection->>'owner_type';
 owner uuid:=(p_connection->>'owner_id')::uuid;
BEGIN
 -- Serializa todos os callbacks, inclusive antes do índice. Limite da chamada
 -- configurado na função, sem lock de longa duração no servidor de aplicação.
 PERFORM pg_advisory_xact_lock(620121001);
 IF subject IS NULL OR subject='' OR owner_kind NOT IN ('empresa','usuario') OR
    owner IS NULL OR p_connection->>'provider' IS DISTINCT FROM 'google_drive' THEN
   RAISE EXCEPTION 'Invalid binding';
 END IF;
 SELECT * INTO dst FROM public.agrodoc_cloud_connections
 WHERE owner_type=owner_kind AND owner_id=owner AND provider='google_drive' FOR UPDATE;
 IF dst.account_subject IS DISTINCT FROM subject AND EXISTS (
   SELECT 1 FROM public.agrodoc_cloud_files WHERE owner_type=owner_kind AND owner_id=owner
 ) THEN RAISE EXCEPTION 'Historical identity cannot be replaced'; END IF;
 IF p_transfer IS NOT NULL AND p_transfer<>'null'::jsonb THEN
   IF p_transfer->>'purpose' IS DISTINCT FROM 'google-identity-transfer' OR p_transfer->>'expires' IS NULL OR
      (p_transfer->>'expires')::numeric<=extract(epoch FROM clock_timestamp())*1000 OR
      (p_transfer->>'expires')::numeric>extract(epoch FROM clock_timestamp())*1000+600000 OR
      p_transfer->>'subject' IS DISTINCT FROM subject OR
      p_transfer->>'targetOwnerType' IS DISTINCT FROM owner_kind OR
      p_transfer->>'targetOwnerId' IS DISTINCT FROM owner::text OR
      p_transfer->>'actorId' IS NULL THEN RAISE EXCEPTION 'Invalid transfer'; END IF;
   SELECT * INTO src FROM public.agrodoc_cloud_connections
   WHERE id=(p_transfer->>'sourceId')::uuid FOR UPDATE;
   IF src.id IS NULL OR src.provider<>'google_drive' OR src.account_subject IS DISTINCT FROM subject OR
      src.owner_type IS DISTINCT FROM p_transfer->>'sourceOwnerType' OR
      src.owner_id::text IS DISTINCT FROM p_transfer->>'sourceOwnerId' OR
      src.updated_at IS DISTINCT FROM (p_transfer->>'sourceVersion')::timestamptz OR
      (src.owner_type=owner_kind AND src.owner_id=owner) THEN
     RAISE EXCEPTION 'Stale transfer';
   END IF;
   IF EXISTS(SELECT 1 FROM public.agrodoc_cloud_files WHERE owner_type=src.owner_type AND owner_id=src.owner_id AND status='pending') THEN
     RAISE EXCEPTION 'Pending uploads prevent transfer';
   END IF;
   -- Nunca mover IDs de conexão, catálogo, pastas ou arquivos históricos.
   -- A origem fica sem credenciais; não revogar no Google (afetaria o destino).
   UPDATE public.agrodoc_cloud_connections SET account_subject=NULL,account_email=NULL,
     access_token_encrypted=NULL,refresh_token_encrypted=NULL,token_expires_at=NULL,
     root_folder_id=NULL,status='disconnected',last_error=NULL,updated_at=clock_timestamp()
   WHERE id=src.id;
 END IF;
 IF EXISTS(SELECT 1 FROM public.agrodoc_cloud_connections
   WHERE provider='google_drive' AND account_subject=subject
     AND (owner_type<>owner_kind OR owner_id<>owner)) THEN
   RAISE EXCEPTION USING ERRCODE='23505',MESSAGE='Identity already reserved';
 END IF;
 c:=jsonb_populate_record(NULL::public.agrodoc_cloud_connections,p_connection);
 INSERT INTO public.agrodoc_cloud_connections
 (owner_type,owner_id,provider,account_email,account_subject,access_token_encrypted,
 refresh_token_encrypted,token_expires_at,root_folder_id,status,last_error,last_tested_at,updated_at,created_by)
 VALUES(c.owner_type,c.owner_id,'google_drive',c.account_email,c.account_subject,c.access_token_encrypted,
 c.refresh_token_encrypted,c.token_expires_at,c.root_folder_id,'connected',NULL,c.last_tested_at,clock_timestamp(),c.created_by)
 ON CONFLICT(owner_type,owner_id,provider) DO UPDATE SET
 account_email=excluded.account_email,account_subject=excluded.account_subject,
 access_token_encrypted=excluded.access_token_encrypted,refresh_token_encrypted=excluded.refresh_token_encrypted,
 token_expires_at=excluded.token_expires_at,root_folder_id=excluded.root_folder_id,
 status='connected',last_error=NULL,last_tested_at=excluded.last_tested_at,updated_at=clock_timestamp(),created_by=excluded.created_by;
 IF src.id IS NOT NULL THEN
 INSERT INTO public.agrodoc_cloud_events(owner_type,owner_id,actor_id,action,details)
 VALUES(src.owner_type,src.owner_id,(p_transfer->>'actorId')::uuid,'identity_transfer_authorized','{}'),
 (owner_kind,owner,c.created_by,'identity_transfer_accepted','{}');
 END IF;
END $$;
ALTER FUNCTION public.agrodoc_bind_google_identity(jsonb,jsonb) SET lock_timeout='3s';
ALTER FUNCTION public.agrodoc_bind_google_identity(jsonb,jsonb) SET statement_timeout='30s';
REVOKE ALL ON FUNCTION public.agrodoc_bind_google_identity(jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.agrodoc_bind_google_identity(jsonb,jsonb) TO service_role;
COMMIT;
