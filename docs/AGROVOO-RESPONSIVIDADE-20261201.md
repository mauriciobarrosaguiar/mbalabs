# Responsividade e estabilidade — 01/12/2026

Continuação da PR #210, referência 347d5ee. Checkout inicial limpo; nenhuma mudança prévia local descartada. Banco, migrations, OAuth, credenciais e produção não foram acessados/alterados. Não foram executados fluxo operacional, treinamento do piloto, financeiro ou suítes de segurança/OAuth aprovadas.

## Superfície e limites

O executor visual existente usa @playwright/test e exige AGRODOC_BASE_URL/AGRODOC_STORAGE_STATE. Nenhuma sessão autenticada nem esses parâmetros estavam disponíveis no ambiente desta rodada. A extensão local de navegador não estava exposta. Não foram solicitadas senhas, extraídos perfis ou tentadas novas conexões OAuth.

Foi reutilizado @playwright/test com os componentes reais de produção: AgroVooAdminShell, AgroVooRegistryClient (Clientes), AgroVooPilotShell e AgroVooPilotHome, CSS globals.css/Tailwind/agrodoc.css reais e Chromium headless local. Um fixture estático serve os bundles; apenas os adaptadores next/link/next/navigation e respostas HTTP são controlados. Isso não desativa autenticação em uma aplicação publicada: não há servidor Next/Supabase ou conexão com dados reais nesse fixture.

O Chromium do sistema estava incompleto; o download padrão Playwright retornou 403. A execução foi feita com dependência Chromium portátil instalada pelo npm, sem uso do navegador remoto gerenciado. Não foram alteradas políticas ou configurações de navegador existente. Versão executada: Chromium 158.0.8127.0. A restrição DevTools anteriormente registrada no Preview não foi modificada ou contornada.

## Execução única da matriz final

`tests/visual/responsive/run.mjs`: dois contextos locais isolados e reutilizados (administrador/piloto), seis larguras em sequência: 360, 390, 768, 1024, 1366 e 1920 px. Alturas 844 px nos celulares e 900 px nas demais larguras. É teste de viewport CSS, não certificação de aparelhos reais.

Resultado final: **80 verificações, zero erros, zero requisições de escrita**. Erros de página JavaScript também são coletados. Não foram enviados formulários ou confirmações de inativação. O único texto digitado foi um rascunho descartado; os diálogos foram fechados com Escape/Cancelar. Dados são explícitos HOMOLOGACAO, sem documentos oficiais ou identificadores reais.

| Verificação | 360 | 390 | 768 | 1024 | 1366 | 1920 |
| --- | --- | --- | --- | --- | --- | --- |
| Administração: largura, conteúdo, formulário e botões alcançáveis por rolagem | Passou | Passou | Passou | Passou | Passou | Passou |
| Modal de inativação: encaixe, Cancelar, Escape, sem confirmar | Passou | Passou | Passou | Passou | Passou | Passou |
| Menu móvel: abre, rola quando necessário, fecha com Escape | Passou | Passou | Passou | Sidebar desktop | Sidebar desktop | Sidebar desktop |
| Tabela: rolagem confinada e página sem overflow horizontal | Cards móveis | Cards móveis | Passou | Passou | Passou | Passou |
| Piloto: seletor de OS, abas, histórico e cabeçalho sem sobreposição | Passou após correção | Passou | Passou | Passou | Passou | Passou |
| Rede offline/online e recarregamento (fixture) | Passou | Passou | Passou | Passou | Passou | Passou |

Perda de rede usa context.setOffline nas duas interfaces: mantém a vista administrativa já carregada e muda piloto para Offline, com Atualizar desabilitado. Ao voltar online e recarregar, dados de leitura reaparecem; o marcador de rascunho em localStorage permanece. Esse marcador não é uma operação e não testa novamente sincronização operacional. O formulário administrativo não é enviado e não se promete recuperar edição não salva.

Expiração: depois da matriz de cada perfil, respostas HTTP 401 simuladas exibem Sessão expirada; cadastro fica sem permissão de escrita e piloto fica sem OS selecionável. Ao restaurar respostas autorizadas e recarregar, a leitura retoma. Não é expiração real de token Supabase nem nova homologação de segurança. Recarregar enquanto completamente offline/PWA/service worker, sessão real/entre abas e retomada de operação real permanecem fora dessa fixture.

## Falha comprovada e correção exclusiva

A primeira matriz completou os testes de largura, mas a revisão da captura do piloto em 360 px mostrou sobreposição. Uma verificação adicional mediu fim do rótulo Piloto em x=198,859375 e início do status em x=190,015625, deixando cerca de 11 px de violação do espaçamento mínimo de 2 px. Só a largura 360 falhou nessa verificação.

Corrigido exclusivamente AgroVooPilotShell.tsx: o nome visual da conta fica oculto abaixo de 390 px, liberando espaço para marca/perfil e Online/Offline; permanece visível a partir de 390 px. O nome completo continua no aria-label do menu. Após correção, fim de Piloto em x=198,859375 e início de Online em x=258,015625, sem colisão. A matriz completa foi reexecutada como regressão necessária desse ajuste; nenhum teste operacional/financeiro/OAuth anterior foi repetido.

A falha inicial de seletor do formulário era do novo teste (rótulo obrigatório com asterisco), não da aplicação; seletor corrigido para expressão do nome, sem mudança de produto.

## Evidências e reprodução

- docs/evidencias/agrovoo-responsive-before-fix-20261201/results.json e pilot-360-failure.png: sobreposição medida antes do ajuste.
- docs/evidencias/agrovoo-responsive-20261201/results.json: 80 verificações com medidas por perfil/largura/cena.
- Capturas representativas finais: admin-360-modal.png, admin-1920.png, pilot-360.png e pilot-1920.png. A execução captura as 12 combinações e seis modais; apenas essas quatro capturas finais foram versionadas para reduzir o checkpoint.

Requer npm ci do projeto e esbuild (somente ferramenta de build do fixture). No ambiente usado, esbuild e @sparticuz/chromium foram instalados em diretório temporário, sem alterar package.json/lockfile do projeto. Para reproduzir com Chromium Playwright já instalado, omitir AGROVOO_CHROMIUM_MODULE; também é possível informar PLAYWRIGHT_CHROMIUM_EXECUTABLE. Exemplo a partir de apps/mba-labs-core:

```sh
AGROVOO_ESBUILD_MODULE=/caminho/temporario/node_modules/esbuild/lib/main.js \
AGROVOO_CHROMIUM_MODULE=/caminho/temporario/node_modules/@sparticuz/chromium/build/index.js \
DRONE_QA_OUTPUT=/caminho/para/evidencias \
node tests/visual/responsive/run.mjs
```

Não se declara homologação integral do aplicativo publicado: faltam sessão real no Preview, limites do layout de servidor/roteamento Next, demais telas administrativas/piloto, todos os tipos de formulário, teclado físico/aparelhos reais e cache offline/PWA. Nenhuma falha desses itens foi afirmada. O código corrigido foi registrado somente na PR, sem merge ou promoção produtiva. Commit com skip ci evita repetição da suíte ampla; resultado desta missão é o teste visual direcionado local.
