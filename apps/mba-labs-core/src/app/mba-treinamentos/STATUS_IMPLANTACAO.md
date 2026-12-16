# MBA Agro Drones — Status da implantação

Objetivo: identidade visual e CRM comercial, conversão e captação pelo site, sem alterar outros módulos.

## 16/12/2026 — diagnóstico (10%)
- Checkout `feat/mba-treinamentos-operacao-1612`, limpo, commit `4f8f7b3`, igual ao remoto. PR #242 aberta em rascunho, não integrada.
- Produção `main` em `969b02f`, Vercel READY: https://vercel.com/emsgenericosto-3419s-projects/mbalabs/DsnaUqQ5GyudPRMHG8a3AVH6KV47.
- CRM, pagamentos, permissões e conversão transacional existentes na PR; testes prévios documentados nela. Migração anterior reportada aplicada; não reaplicar. Autenticação real na prévia ainda pendente.
- Arquivos: este checkpoint. Sem alteração de produção.
- Próxima ação: componentes visuais/nav, CRM; preservar SQL e ações existentes até identificar necessidades comprovadas.
- Pendentes: visual, menus, CRM, conversão, captação pública, validação final e publicação.

## Rodada visual e CRM — implementação em homologação
- Identidade compartilhada e navegação compacta: `admin.module.css`, `AdminNavigation.tsx`, `page.tsx`.
- CRM: `OperationsPanel.tsx`, `AdminModal.tsx`, `OperationFields.tsx`, `operations.ts`, `operation-actions.ts`: cards, indicadores reais, filtros, prioridade, cadastro/detalhes/conversão em diálogos, aproveitando RPC existente e histórico.
- Captação: `LeadForm.tsx`, `capture-lead.ts`, `docs/mba-treinamentos-site-capture.sql`: registro antes do WhatsApp, acesso exclusivo server-side, idempotência e limite de abuso; não sobrescrever negociação. Migration nova NÃO aplicada.
- Testes atualizados: `treinamentos-operacao.mjs`, `treinamentos-fluxo.mjs`, `treinamentos-visual.mjs`. SQL isolado aprovado (SQL_EXIT=0), tipagem/lint em andamento. Corrigido erro sintático identificado na primeira execução. Nenhum dado fictício em produção.
- Percentual estimado: 75%; pendências: completar revisão de campos/máscaras, validação visual, build, login real na prévia, configuração e SQL, publicação e verificação do domínio.
- Último commit de base: 4f8f7b3; working tree alterada, ainda não publicada. Próxima ação: consolidar testes e commit seguro.

## Validação local — 80%
- TypeScript aprovado, build de produção aprovado (BUILD_EXIT=0), 136 testes de cotações executados automaticamente pelo prebuild aprovados; 10 testes direcionados de treinamento/CRM/QR aprovados, SQL isolado aprovado incluindo captação, duplicidade e acesso anônimo bloqueado.
- Lint direcionado aprovado após corrigir Date.now em render (avisos de imagens preexistentes). Teste visual aprovado em 18 combinações de perfis e tamanhos 360/1366; PDFs de contrato e recibo aprovados no ambiente simulado.
- Supabase produção: RLS ativo nas quatro tabelas comerciais; anon/authenticated sem SELECT e sem EXECUTE da RPC existente. Vercel confirmou domínio verificado e variável de proprietário configurada para produção/prévia.
- Fluxo PostgreSQL + Chrome em andamento; dependência pg reaproveitada de prefixo temporário anterior, sem instalar no repositório.
- Pendências: fluxo isolado completo, edição complementar de contato/turma/responsável e máscaras não uniformizadas fora do CRM, validação autenticada da prévia e publicação. Não houve alteração na produção.

## Fluxo isolado concluído — 85%
- `treinamentos-fluxo.mjs`: cadastro, editar fase/retorno, conversão por modal, entrada de R$ 397, saldo R$ 2.300, quitação e captação real na base PostgreSQL temporária antes do WhatsApp: FLOW_EXIT=0. A falha da primeira rodada era seletor de teste que atingia filtro em vez de etapa do modal; corrigido e repetido apenas o fluxo.
- `git diff --cached --check` aprovado; somente 16 arquivos do módulo, testes e SQL. `next-env.d.ts` gerado pelo build restaurado, não incluído.
- Próxima ação: commit/push da branch existente e homologação de prévia; não publicar sem validação real. SQL de captação pendente na produção.
