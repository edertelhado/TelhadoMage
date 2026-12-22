# TelhadoMage

Desktop app (Electron + Vue 3) para criar botons e fotos em **tamanho real**,
organizados numa folha A4 com linhas de corte, prontos para imprimir em casa.

## Rodar em desenvolvimento

```bash
npm install
npm run dev
```

## Testes

```bash
npm test   # lógica de imposição (grade A4, modos de preenchimento, cópias)
```

## Builds

```bash
npm run build:linux   # AppImage (.AppImage em release/)
npm run build:win     # instalador NSIS (.exe) — requer Wine no Linux, ou rode no Windows
```

## Como funciona

- **Moldes de fábrica:** botons 32/44/58mm (com 3mm de sangria por lado) e fotos
  3×4, 10×15, 13×18, 15×21, 20×25, 20×30. Moldes personalizados podem ser
  criados/editados/excluídos e ficam **salvos** em
  `%APPDATA%/TelhadoMage/telhado-mage.json` (Linux: `~/.config/TelhadoMage/`).
- **Imposição** na folha A4 (210×297mm): modo *Manual/sem preencher* (só a
  quantidade de cópias de cada imagem — padrão 1, 0 não imprime — e o resto da
  folha fica em branco), *1 em cada bloco*, *folha com 1 imagem repetida*,
  *1 folha para cada imagem* e *meio a meio*, com margem e espaçamento
  configuráveis. Interface em tema escuro estilo estúdio (top bar, tool strip,
  dock recolhível com Formatos/Imagens/Propriedades).
- **Editor** (Fabric.js) por imagem: mover, zoom, girar, filtros (P&B, sépia,
  inverter, brilho/contraste), remoção de fundo local
  (`@imgly/background-removal`, WASM na CPU — baixa o modelo na 1ª vez e depois
  funciona offline), **endireitar foto torta** (arrastar os 4 cantos sobre os
  cantos da foto na imagem; perspectiva corrigida por homografia e fundo dos
  cantos completado — desfocado, espelhado ou branco — sem baixar modelo),
  **ampliação de qualidade com IA** (Real-ESRGAN
  general-x4v3 em ONNX/WASM na CPU, 4× — modelo de 2,4 MB empacotado no app,
  runtime baixado só no 1º uso; ver abaixo) e figurinhas PNG/SVG com
  mover/redimensionar/girar.
  Desfazer/refazer: Ctrl+Z / Ctrl+Y.
- **Figurinhas:** pasta `stickers` dentro da pasta de dados do usuário
  (botão "Abrir pasta" no editor). Coloque PNG/SVG lá e clique em Atualizar.
- **Impressão:** `window.print()` com `@page size: A4; margin: 0`.
  Na caixa de impressão escolha **Tamanho real (100%)**. Cada item é
  renderizado a 300 DPI a partir do estado de edição.
- **Idiomas:** Português (BR) e English (US), trocáveis no topo (vue-i18n).

## Modelo de upscale (IA)

- **Real-ESRGAN general-x4v3 (denoise 0.5)**, arquitetura SRVGGNetCompact
  (~1,2M parâmetros, só convoluções — roda bem no WASM), escala **4×**,
  treinado para fotos reais com ruído/compressão JPEG.
- **Licença BSD-3-Clause** (permissiva, uso comercial OK) — texto em
  `src/renderer/src/lib/models/LICENSE-BSD-3-Clause-Real-ESRGAN.txt`.
  Arquivo: `realesr-general-x4v3-dn50-fp16w.onnx` (2.444.503 bytes,
  SHA-256 `4b567d033d36027b82542ff8d519fcf842ed05c89c1d1252a9b17aadc62b9c71`),
  conversão ONNX dos pesos oficiais de `xinntao/Real-ESRGAN` v0.2.5.0.
- Runtime: `onnxruntime-web` 1.21.0 (MIT, já usado pelo background-removal),
  WASM na CPU com no máximo 4 threads; o `.wasm` é baixado de CDN pinado na
  1ª vez e fica em cache — o instalador cresce só os 2,4 MB do modelo.
- Tetos por hardware modesto: entrada limitada a 1024px no maior lado
  (saída 4096px, acima do necessário a 300 DPI), tiles de 256px com margem
  de 16px, e imagens com lado > 2600px são recusadas (já estão nítidas).

Descartados: Real-ESRGAN x4plus (67 MB, RRDBNet pesado para CPU), SwinIR
(transformer, lento no WASM e treinado só para degradação bicúbica),
Stable Diffusion x4 Upscaler (~centenas de MB, licença restritiva) e
FSRCNN/ESPCN (KBs, mas qualidade visivelmente inferior em fotos).

## Endireitar e completar o fundo

Sem modelo de IA, de propósito: foto fora de esquadro é um problema de
**geometria**, não de geração. O usuário arrasta os 4 cantos (TL/TR/BR/BL)
sobre os cantos do objeto/foto dentro da imagem; `perspective.js` resolve a
homografia e faz o warp inverso com amostragem bilinear. Os triângulos que
sobram são completados sobre a imagem já endireitada: fundo **desfocado**
da própria foto (padrão de apps de foto), **espelhado** a partir das bordas
do conteúdo ou **branco**. Instantâneo, offline, zero download.

Modelo de inpainting avaliado para uma fase futura opcional: **MI-GAN**
(MIT código e pesos, ONNX de ~14 MB fp16 / ~28 MB fp32, ~1s por crop 512²
no WASM, treinado em Places2) preencheria a máscara transparente que o warp
já produz, com textura inventada em vez de espelho/blur. Descartado por ora:
exige download+cache de dezenas de MB e pode inventar conteúdo errado em
cantos com rosto/objeto encostando. **LaMa** (208 MB) é pesado demais.
Modelos de difusão (Stable Diffusion inpainting/outpainting) são centenas
de MB+ e têm licença mais restritiva — fora do perfil "leve" do app.

## Estrutura

```
src/main/        processo principal Electron (persistência, pasta de figurinhas)
src/preload/     ponte segura (contextBridge)
src/renderer/    Vue 3 + Pinia + Element Plus
  src/lib/       presets de molde, imposição (testável), renderização 300 DPI
  src/components/ SheetPage (folha em mm), EditorModal (Fabric)
tests/           testes da imposição
```

## Decisões da v1 (defaults adotados)

- Sangria padrão de **3mm por lado** nos botons; fotos sem sangria.
- A arte vai **até a linha de corte tracejada, sem borda branca** (margem do
  pontilhado padrão 0,6mm, configurável 0–6mm): se a tesoura ou o cortador
  circular desviarem um pouco, comem a margem da foto em vez de deixar branco.
  A linha do tamanho visível fica **desligada por padrão** (só aparece se você
  escolher em "Linhas de referência").
- Edição é **por imagem** (todas as cópias herdam); mudar de molde reaplica o
  enquadramento proporcionalmente.
- **Não** salva projeto (folha montada) — apenas moldes, idioma e figurinhas.
- Margem padrão 5mm (limite virtual de impressoras domésticas).
