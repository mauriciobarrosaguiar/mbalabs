# Regressão final — 01/12/2026

Referência: PR #210, e5b2c6ff6c1b7429fe3e1d116d1110c52b32db45. Checkout inicial limpo, mesma infraestrutura/dependências. Um agente. Sem banco, migrations, credenciais, variáveis ou produção.

## Rodada consolidada

- TypeScript: aprovado (`npm run typecheck` em apps/mba-labs-core).
- Automação AgroVoo: todos os arquivos dronegestor-*.test.mjs, excluindo oauth e token-refresh. Primeira execução: 404 aprovados, um ignorado (modelo MAPA original ausente), um erro de executor. O teste operacional importa parameter properties TypeScript e não roda com strip-only. Reexecutado exclusivamente esse arquivo com --experimental-transform-types: 1/1 aprovado. Resultado funcional agregado: 405 aprovados, zero falhas pendentes, um ignorado. A rodada não foi repetida integralmente.
- Correção exclusiva: script test:agrodoc passa a usar --experimental-transform-types, compatível com o teste operacional já existente. Sem alteração de lógica de produto/dependências/lockfile. O CI existente consome esse script; nenhuma execução remota ampla foi disparada, pois repetiria OAuth aprovado.
- Build: aprovado (`npm run build`, Next.js 16.3.3; saída 0). Prebuild obrigatório executou Cotações: 136/136 aprovados, uma vez.
- Não executados: matriz de 80 testes visuais, 124 requisições HTTP, OAuth, concorrência ou novas operações no Preview.

## Preview autenticado

Vercel informa success no SHA e5b2c6f; GitHub Actions não possui run nesse SHA (commit anterior contém skip ci). Isso não equivale a aprovação remota das suítes.

Navegador disponível começou sem abas; abertura do Preview da branch em /apps/agrovoo redirecionou para /login?next=%2Fapps%2Fagrovoo. Nenhuma sessão administrador/piloto reutilizável estava disponível. Não foram extraídos tokens, cookies, perfis ou senhas e não houve novo login. Portanto cabeçalho, navegação e recuperação de sessão no Preview autenticado em 360/1366 px continuam NÃO VALIDADOS nesta rodada. A evidência local de responsividade anterior permanece válida dentro de seus limites; não foi repetida nem reclassificada como interface autenticada.

## Impedimentos comerciais consolidados

1. Validar Preview autenticado administrador/piloto em 360/1366 px, cabeçalho e navegação Next reais; recuperação e expiração reais de sessão, incluindo limites offline/PWA ainda não aprovados.
2. Completar ciclo contínuo no código corrigido até fechamento/relatório, com identificação/documentação legítimas em ambiente autorizado e isolado. O bloqueio a placeholders permanece; reprodução anterior ao ajuste não aprova o ciclo corrigido.
3. Exportar/conferir modelo MAPA original: teste ignorado por ausência de DRONE_QA_ORIGINAL_XLSX. Não substituir por documento fabricado.
4. Concluir integração real Drive/históricos/mapas e consumo operacional nos itens ainda pendentes do checkpoint; testes de metadados descartáveis não substituem o provedor real.
5. Executar a sequência compatível de implantação OAuth já documentada (RPC, código compatível, índice após verificações), sob escopo/autorização próprios. Função/índice permanecem propostas no registro mais recente; nenhuma leitura de produção nem revalidação OAuth foi feita nesta rodada. Não declarar implantação concluída.

Nenhum merge/promoção. Resultados prévios aprovados preservados. Checkpoint sanitizado, sem identificadores de contas, segredos ou dados operacionais reais.
