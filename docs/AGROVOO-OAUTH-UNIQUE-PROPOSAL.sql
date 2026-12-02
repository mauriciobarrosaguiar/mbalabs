-- PROPOSTA PARA REVISÃO. NÃO EXECUTADA. NÃO É UMA MIGRATION APLICADA.
-- Requer autorização do proprietário antes de executar.
-- Pré-condições: provisionar RPC de AGROVOO-OAUTH-BIND-PROPOSAL.sql com
-- autorização separada; publicar e verificar callback compatível. Transferência
-- autorizada limpa subject/credenciais da origem na mesma transação da associação
-- do destino, sem mover históricos. Disconnect comum continua reservando subject.
-- Revisar conflitos existentes e preparar o callback para tratar
-- SQLSTATE 23505 como conta Google já vinculada, sem expor detalhes do banco.
-- A conta Google permanece exclusiva mesmo se a conexão estiver desconectada,
-- conforme a checagem de aplicação atual. Não apaga ou altera documentos.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.agrodoc_cloud_connections
    WHERE account_subject IS NOT NULL
    GROUP BY provider, account_subject HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Há identidades Google duplicadas. Revisar vínculos e preservar históricos antes de continuar.';
  END IF;
END $$;

CREATE UNIQUE INDEX agrodoc_cloud_google_identity_unique
ON public.agrodoc_cloud_connections (provider, account_subject)
WHERE account_subject IS NOT NULL;

COMMIT;
-- Validação posterior necessária: duas autorizações simultâneas com a mesma
-- identidade e empresas distintas; somente uma pode persistir, com mensagem
-- segura na outra. Verificar também reconexão no mesmo escopo e históricos.
