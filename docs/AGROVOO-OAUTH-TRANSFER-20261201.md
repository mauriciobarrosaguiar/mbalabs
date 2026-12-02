# OAuth — transferência controlada (01/12/2026)

Continuação do head 224ea60 e do checkpoint sanitizado da PR #210. Nenhum dado/estrutura produtiva, conexão existente ou variável foi alterado. Propostas SQL executadas apenas em PGlite descartável local.

## Implementação

- Mantido tratamento de SQLSTATE 23505 com mensagem segura; demais falhas RPC também não expõem SQL.
- POST `/api/dronegestor/cloud/google/transfer`, mesma origem HTTP e gestor autenticado: `action: authorize`, `targetOwnerType`, `targetOwnerId`. A origem é sempre derivada da sessão. Retorna autorização criptografada AES-GCM, limitada a dez minutos, identidade, versão do vínculo e destino explícito. Emitir autorização não desconecta nem altera o vínculo. Tratar o valor como segredo transitório; nunca pôr em URL, logs ou evidências.
- Na sessão do gestor do destino, o mesmo POST com `action: accept` e `authorization` valida o destino e cria cookie HttpOnly/Secure/SameSite. Iniciar OAuth pelo endpoint start já existente; o estado criptografado inclui a autorização, usuário e empresa. Callback exige mesma sessão e identidade Google indicada, além de novo consentimento Google. Não há aprovação automática por saber email, subject ou por encontrar conexão desconectada. Procedimento por API, sem novo painel de transferência nesta etapa.
- RPC exclusiva de service_role serializa callbacks com advisory transaction lock; revalida versão/identidade/proprietário da origem, destino e prazo; limpa apenas identidade/credenciais da origem e associa destino atomicamente. Qualquer erro reverte tudo. Reconexão/renovação/desconexão que mudar versão invalida autorização anterior. Replay não funciona após remoção do subject. Uma autorização curta é uma capacidade delegada: permanece válida até expirar ou mudar a versão do vínculo de origem.
- IDs de conexões, arquivos, pastas e respectivos proprietários não são transferidos. Upload pendente da origem impede transferência. Troca de identidade do destino bloqueada com qualquer histórico, inclusive failed. Pastas continuam segregadas por conta + proprietário; downloads mantêm filtros de proprietário e appProperties já existentes.
- A origem transferida perde o acesso pelo aplicativo ao conteúdo remoto até um procedimento posterior de recuperação; catálogo histórico permanece nela. Esta implementação não copia documentos, não transfere propriedade dos arquivos Google e não promete esconder arquivos do próprio titular da conta no Google Drive. A origem com histórico não pode conectar outra identidade. Requisições externas já em andamento não são revogadas retroativamente.

## Publicação em etapas — ainda pendente

1. Revisar/autorizar provisionamento separado da RPC em `AGROVOO-OAUTH-BIND-PROPOSAL.sql`. Arquivo em docs, sem migration automática. NÃO EXECUTADO em produção. Sem a RPC, o novo callback falha de modo fechado; não publicar o callback isoladamente antes de provisioná-la. Nenhuma rota usa fallback para escrita sem lock.
2. Publicar código compatível mediante autorização e verificar reconexão em ambiente apropriado. Não houve merge ou publicação produtiva nesta missão.
3. Só então, com nova autorização, revalidar duplicidades e aplicar `AGROVOO-OAUTH-UNIQUE-PROPOSAL.sql`, com lock_timeout 3s e statement_timeout 30s. O índice inclui desconectados e continua compatível: somente a transferência autorizada libera subject na origem, dentro da mesma transação. Disconnect comum mantém a reserva. NULL não participa do índice. Proposta preservada, não aplicada.

## Evidências direcionadas

Comando: `node --experimental-strip-types --test tests/dronegestor-oauth-conflict.test.mjs tests/dronegestor-oauth-transfer.test.mjs` em apps/mba-labs-core.
Resultado: 15 testes, 15 aprovados, zero falhas. Rotas com dependências simuladas; SQL real das propostas em PGlite descartável com schema mínimo original e índice proposto.

Cobertura: 23505 sanitizado; erro genérico; empresa externa; troca de sessão; reconexão própria; histórico; grant expirado/destino incorreto/identidade incorreta; falta de gestão; origem HTTP inválida; emissão sem mutação; confirmação RPC; transferência bem-sucedida; versão antiga; replay; reversão integral após falha de escrita; remoção de credenciais da origem; histórico failed preservado; exclusividade da identidade; execução RPC negada a authenticated. TypeScript (`npm run typecheck --workspace=mba-labs-core`) aprovado.

Limites: PGlite desta execução usa uma conexão; não é uma nova prova de duas sessões PostgreSQL concorrentes. O ensaio concorrente anterior do índice permanece como evidência anterior, sem repetição, e não homologa a nova RPC. Antes de liberar em produção, validar lock/transferência concorrente em PostgreSQL descartável com duas conexões. Nenhuma sessão Google real usada nem conta existente desconectada.
