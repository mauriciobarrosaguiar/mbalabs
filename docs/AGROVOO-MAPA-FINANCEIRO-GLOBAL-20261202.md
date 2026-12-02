# AgroVoo — MAPA original, financeiro P64 e administração global — 02/12/2026

Base: PR #210, 4b9ee18. Um agente, sem merge, promoção, alterações de estrutura de banco, OAuth, credenciais ou contratos reais. Dados de homologação identificados explicitamente. Roteiros e evidências locais mantidos em AgroVoo-QA.

## 1. MAPA — exportador com modelo original (APROVADO no escopo)

Fonte: https://www.gov.br/agricultura/pt-br/assuntos/insumos-agropecuarios/aviacao-agricola/relatorios-mensais/relatorios-mensais — página atualizada 27/02/2026 e aviso de 26/12/2025 indica versão 01-01-2026. A pasta pública indicada pelo Ministério permitiu baixar diretamente o arquivo **3. PLANILHA RELATÓRIO MENSAL v. 01-01-2026.xlsx** pelo menu de download do próprio SharePoint.

- Original: 3.972.218 bytes, SHA-256 49fee7528a15a0aa50ef9a8591beaca174327136989f2424944ea6b03c131b23. Original de download atual preservado. Não é a mesma sequência de bytes do fixture usado em novembro.
- Teste existente `dronegestor-mapa-original.test.mjs` com `DRONE_QA_ORIGINAL_XLSX` e `DRONE_QA_OUTPUT`, rotas reais em ambiente local com sessão/dados injetados e sem acesso ao Supabase: 1/1 aprovado, sem skip.
- 16 abas, 311.620 fórmulas, 108 validações preservadas. Todas as partes originais presentes; alterações nas abas 1 e 14 e workbook.xml; partes restantes idênticas por bytes conforme teste. Nenhuma escrita de cadastro.
- Primeira cópia local do roteiro pelo pipeline PowerShell corrompeu acentos nos valores de entrada. Roteiro restaurado byte a byte via git archive; reteste 1/1 aprovado e 12 campos conferidos, incluindo texto acentuado, identificação explicitamente fictícia, TO/Palmas, milho, 1,5 ha, 24 minutos, 10 L/ha, 100 mL/ha. Exportação final 3.942.846 bytes, SHA-256 4426dfa36f6f5f21ab69b40dbd41b40647f5c48f90e548bbb7681303a8d89d77. Nenhum defeito do exportador encontrado nesse cenário.
- Original e saída fictícia separados em MAPA-oficial-2026/resultado-utf8. Não anexados à empresa, não enviados ao SEI/MAPA e sem validade oficial. Não equivale a aprovação de relatório real, recálculo visual integral no Excel, aceitação ministerial ou operação legítima.

## 2. Financeiro P64 — Preview autenticado (APROVADO no escopo)

Identidade P64 confirmada no painel; navegador dedicado, sem logout. Usado dia 29/11/2026, sem outras liquidações naquela data, para exportar exclusivamente dados QA. Três lançamentos identificados por prefixo de homologação; receita R$ 1,23 e despesa R$ 1,23 liquidadas, terceira despesa editada e cancelada. Três POST 201 e quatro PATCH 200. GET após reload confirmou duas liquidações em 29/11 e um cancelado; saldo de QA zero. Sem transação bancária.
- CSV: duas linhas exclusivamente QA, valores, tipos e datas conferidos, cancelado excluído; 461 bytes.
- XLSX: 8.395 bytes, estrutura ZIP válida, duas descrições QA presentes e descrição cancelada ausente.
- PDF: 1.704 bytes, geração e assinatura PDF conferidas; conteúdo/renderização integral não avaliados.
- Não duplicar esses registros. Relatórios locais em financeiro-P64-20261202-110342; sem exportar dados alheios ao teste.

## 3. Administrador global — validação isolada (3/3 aprovados)

Testes novos de handlers reais com fixture em memória, sem rede, sem Supabase, sem chamadas de criação/exclusão Auth. Não constituem homologação de RLS/PostgREST ou contrato real na UI.

- Empresa fictícia criada e editada; CNPJ inválido recusado; perfis não globais e global inativo negados (403), sessão ausente negada (401), sem mutação.
- Liberação, teste, bloqueio, cancelamento; datas inválidas e vencimento anterior ao início recusados; empresa bloqueada impedida de liberar; alteração de app_id proibida; plano e outro aplicativo preservados; falha simulada de espelhamento da assinatura restaura o vínculo anterior.
- Contrato expirado e bloqueado impedem vincular administrador; conta fictícia preexistente vinculada exclusivamente ao app AgroVoo, sem tornar administrador global e sem criar conta; duplicação negada.
- Execução local Node 24 com `node --experimental-transform-types --test tests/dronegestor-global-isolated.test.mjs`: 3/3 aprovados, zero falhas. Falha inicial de fixture (sessão null em vez de objeto sem usuário/perfil) corrigida; nenhum defeito do aplicativo encontrado.
- Teste UI de alteração real de contratos permanece não realizado por compartilhar ambiente de dados com outras aplicações. Não alterar P63/P64 ou criar contas/empresas reais para demonstrar aprovação. As verificações UI de consulta global da rodada anterior continuam válidas.

## Continuidade

Resultado: exportador MAPA original aprovado em cenário isolado, financeiro P64 aprovado no Preview, controles administrativos aprovados no escopo isolado. Falta validação legítima de início/retomada operacional contínuos, UI real de alterações administrativas em ambiente separado, implantação OAuth autorizada, limpeza de identidade legada, regressão final e publicação comercial. Nenhuma conclusão de operação real, documento oficial fictício ou promoção produtiva.
