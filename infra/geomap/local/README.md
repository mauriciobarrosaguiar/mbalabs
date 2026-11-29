# MBA GeoMap Local — homologação

Python 3.12+ (biblioteca padrão), Docker e WebODM existentes. Não instala outro motor.
Execute `Iniciar-GeoMap-Local.cmd` no notebook e abra http://127.0.0.1:8765/geomap-local/.
Faça login com a conta existente do WebODM. Senhas não são armazenadas pelo conector.
A porta 8765 escuta exclusivamente em 127.0.0.1. Não configurar firewall, túnel ou encaminhamento de portas.

## Fluxo

1. Abra o MBA GeoMap e clique em **Enviar fotos e acompanhar resultados** no notebook.
2. Entre com sua conta local, quando solicitado.
3. Informe um nome opcional, selecione 5–30 fotografias JPEG/MPO originais com GPS e clique em **Iniciar processamento automático**.
4. Aguarde: o agente valida, configura a reconstrução completa, acompanha o WebODM e gera os derivados e quatro relatórios próprios em português.
5. Consulte o histórico e baixe arquivos individuais ou o ZIP, após a verificação de integridade. Produtos ausentes têm justificativa; conclusão parcial não é sucesso integral.

O notebook, Docker e conector precisam continuar ligados; a aba pode ser fechada. Após reiniciar o conector ou renovar o login, use **Retomar acompanhamento (sem reenviar fotos)** quando necessário. A tarefa existente é localizada por projeto e identificador único. Resposta ambígua nunca provoca novo envio automático.

O perfil completo conserva `fast-orthophoto=false`, `skip-3dmodel=false`, MDT e MDS habilitados, uma execução interna por vez, nuvem de qualidade baixa e malha de 50 mil faces. Resoluções solicitadas: ortofoto 10 cm/pixel e DEM 15 cm/pixel. São parâmetros de computação, não acurácia certificada. O agente 0.5.2 converte booleanos para o formato textual exigido pelo WebODM 4.1.

A central e os arquivos são locais, autenticados e separados por permissões de projeto do WebODM. Os IDs locais são distintos dos projetos Supabase. Não há upload de fotografias, resultados ou credenciais para Vercel/R2. A Beta hospedada abre esta central no mesmo notebook; o fluxo não funciona remotamente no celular.

As ferramentas anteriores permanecem disponíveis em **Ferramentas complementares e diagnóstico**, incluindo o perfil leve explicitamente identificado. Não são necessárias ao fluxo automático.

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
