# Captura do portfólio Cypher Sistemas

A configuração [blackline.json](blackline.json) descreve os enquadramentos e o roteiro da Blackline. A automação usa o site carregado no Chromium, salva os PNGs originais e avança o relógio da página quadro a quadro. O FFmpeg monta as sequências em MP4. As molduras são renderizadas a partir de [devices.html](devices.html), com os PNGs originais dentro das telas.

## Executar

Instale Node.js 22.12 ou superior, Chrome ou Chromium e FFmpeg com libx264. O FFprobe é usado para verificar os arquivos. Mantenha a página disponível na URL configurada durante toda a captura. O mapa original da Blackline requer acesso ao Google Maps.

Na raiz do projeto, instale as dependências isoladas e inicie a captura.

```powershell
npm.cmd --prefix portfolio-assets/scripts install
node portfolio-assets/scripts/run.mjs --url http://127.0.0.1:5173/
node portfolio-assets/scripts/run.mjs --mode verify
```

Use `--chrome`, `--ffmpeg` e `--ffprobe` para indicar executáveis em caminhos locais. `--playwright` permite reutilizar uma instalação de Playwright Core. Os quadros e relatórios de processamento ficam em `.work`, ou na pasta indicada por `--work`. Reserve alguns gigabytes para os quadros intermediários.

## Usar em outro projeto

Copie o JSON e passe o novo caminho com `--config`. Ajuste a URL, o nome, a lista ordenada de seções, os viewports, as densidades de captura, a velocidade de rolagem, as pausas e o FPS. `scrollSpeed` é medido em pixels CSS por segundo. Cada seção pode ajustar o enquadramento por dispositivo com `offset` para PNG e `videoOffset` para vídeo. Defina o primeiro item com `position: "start"` e o último com `position: "end"`. Atualize o seletor do cabeçalho fixo e os seletores de cada interação opcional. `--url`, `--project` e `--output` também podem sobrescrever a configuração.

- `--mode inspect` mede os enquadramentos.
- `--mode screenshots` exporta os PNGs de tela.
- `--mode navigation` captura os quadros e codifica os vídeos de navegação.
- `--mode frames` captura os quadros. `--mode encode` monta os vídeos a partir de uma captura completa no mesmo `--work`.
- `--mode showcase` exporta as composições e a apresentação animada a partir dos PNGs de tela.
- `--mode verify` valida os PNGs, decodifica os MP4s e confere a cadência de todos os quadros.

`--device desktop` e `--device mobile` limitam as etapas de captura e montagem de navegação. O MP4 animado termina com o fade de volta à Hero. Use a propriedade `loop` do player para repetir a reprodução continuamente.
