# AgroVoo — páginas públicas e Drive

Base: PR #210, b93707172312f97f365b135995c8aad0365f2bec.

Escopo exclusivo: /agrovoo, /politica-de-privacidade, /termos-de-uso.
Alterações locais antigas no checkout a758ad5717bd preservadas sem inclusão nesta etapa. Trabalho isolado; sem banco, migrations ou login P63/P64.

OAuth conferido em src/app/api/dronegestor/cloud/google/start/route.ts: openid email https://www.googleapis.com/auth/drive.file; include_granted_scopes=false. Callback exige drive.file e consulta userinfo para sub/email. Sem ampliação dos escopos. Configuração do Google Console não alterada ou verificada nesta etapa.

Política e Termos existentes preservados e complementados com finalidade, dados, armazenamento, acesso, retenção, exclusão e consequências de desconectar. /agrovoo é rota pública fora de /apps, sem chamadas de sessão ou banco; páginas legais seguem públicas. Layout raiz e proxy revisados.

Referências oficiais consultadas:
- https://developers.google.com/workspace/drive/api/guides/api-specific-auth
- https://developers.google.com/terms/api-services-user-data-policy

Publicação autorizada apenas em Preview. Validar as três rotas anonimamente no deployment deste commit; status final informado na entrega. Nenhum teste anterior repetido.
