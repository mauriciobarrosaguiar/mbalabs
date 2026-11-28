# MBA GeoMap Local — homologação

Python 3.12+ (biblioteca padrão), Docker e WebODM existentes. Não instala outro motor.
Execute `Iniciar-GeoMap-Local.cmd` no notebook e abra http://127.0.0.1:8765/geomap-local/.
Faça login com a conta existente do WebODM. Senhas não são armazenadas pelo conector.
A porta 8765 escuta exclusivamente em 127.0.0.1. Não configurar firewall, túnel ou encaminhamento de portas.

## Fluxo

1. Crie um projeto no GeoMap e confira EXIF/GPS no assistente existente.
2. Exporte o plano JSON. Abra Servidores → MBA GeoMap Local no mesmo notebook.
3. Entre no WebODM local e crie/escolha o projeto local (IDs são distintos dos projetos Supabase).
4. Selecione os JPEGs originais e opcionalmente leia o plano exportado.
5. Execute o perfil leve: ortomosaico rápido + relatório, 5 cm/pixel solicitado, concorrência interna 1.
6. Consulte progresso, erros e logs reais. Baixe os produtos retornados pela API.
7. Importe o GeoTIFF no GeoStudio experimental ou abra no QGIS para conferência.

O plano importado serve de conferência; não habilita silenciosamente produtos pesados, não aplica um SRC diferente e não sincroniza o ID da tarefa com o Supabase. MDS/MDT, 3D e produtos derivados do plano ainda exigem configurar o WebODM completo e validar os recursos disponíveis. Não confundir pixel solicitado com precisão.

## Segurança e limites

- Destino fixo: WebODM em 127.0.0.1:8000. NodeODX permanece na rede interna Docker, sem porta publicada.
- Autenticação e permissões são as sessões do WebODM, verificadas pela API. Sem token de API na interface ou credenciais no repositório.
- Sem CORS. Host fixo contra DNS rebinding; origem, Referer e Fetch Metadata conferidos.
- Somente a página pública inicial admite navegação por link do GeoMap hospedado; APIs e mutações não admitem chamadas externas.
- Origin/Referer são traduzidos para o upstream **após** validar a origem local exata, como proxy de mesma origem. CSRF do WebODM continua ativo.
- POST restrito a projetos e login/logout. DELETE/PATCH e endpoints administrativos de escrita bloqueados pelo conector.
- Upload/download em blocos de 64 KiB, máximo 512 MiB por requisição; interface: 5–60 JPEGs e até 500 MiB.
- Admissão de tarefas serializada, bloqueio quando há tarefa ativa/fila ou paginação incompleta; reserva mínima de 8 GiB livres.
- O limite de 60 fotos é preventivo, não garantia de sucesso neste equipamento. Começar com 15–30 fotos bem sobrepostas; o conjunto existente tem só 7 exposições JPEG.
- Uma tarefa de processamento por motor; Docker runtime: 2 CPUs, 3 GiB RAM, 4 GiB RAM+swap. O iniciador reaplica limites quando inicia o agente; recriar o contêiner fora desse iniciador exige reaplicá-los.
- Sem exclusão automática de arquivos, contratação, fotos em R2, alterações de senha ou reinicialização.
- O diagnóstico exportado é uma fotografia no tempo, não um heartbeat nem prova de disponibilidade atual.

Os testes HTTP de aceitação usam uma sessão Django de teste com expiração curta, apenas dentro do notebook, removida ao final; não alteram a senha nem a sessão pessoal. O único projeto apagado foi o projeto vazio criado pelo próprio teste. O levantamento e a nova tarefa de homologação foram preservados.

## GeoStudio experimental

OpenLayers 10.11, proj4 e bibliotecas já presentes: GeoTIFF por Blob, GeoJSON WGS84, KML/KMZ sem estilos ou imagens remotas, desenhos, distâncias/áreas elipsoidais WGS84, perímetro, visibilidade/opacidade, escala, norte fixo, PNG/PDF e exportação dos desenhos GeoJSON. Sem serviços de mapa externos. Vetores: 20 MiB, 50 mil feições; GeoTIFF: 250 MiB; KMZ: 256 entradas e KML descompactado até 20 MiB. A evolução adiciona salvamento explícito de camadas/rasters em IndexedDB e recuperação na mesma origem do navegador; veja EVOLUTION-2026-11-28.md. Exportações e renderização WebGL precisam de homologação visual no navegador do usuário; testes de cálculo e compilação não substituem essa verificação.

## Testes reproduzíveis

```sh
python -m unittest discover -s infra/geomap/local -p 'test_*.py'
node --experimental-strip-types --test apps/mba-labs-core/tests/geomap-*.test.mjs
npm run typecheck --workspace=mba-labs-core
npm run build --workspace=mba-labs-core
```

O build também executa a suíte prebuild existente da plataforma. Não executa uploads nem processamentos reais nos testes unitários.

## Agente 0.2.0

Instalar `operational.py` ao lado de `agent.py`. Identidade persistente e diagnóstico operacional autenticado são locais; não há heartbeat externo ou pareamento Supabase. Veja [acompanhamento de evolução](EVOLUTION-2026-11-28.md).
