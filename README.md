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
  funciona offline), **completar fundo** (quando a foto não cobre o pin/foto
  inteiro — ex.: afastar para caber a pessoa — as bordas são preenchidas com
  a própria foto desfocada/espelhada em vez de branco; sem baixar modelo),
  **ampliação de qualidade com IA** (4xNomosUni SPAN em ONNX/WASM na CPU,
  4× — modelo de 1,7 MB empacotado no app, runtime baixado só no 1º uso;
  ver abaixo) e figurinhas PNG/SVG com
  mover/redimensionar/girar.
  Desfazer/refazer: Ctrl+Z / Ctrl+Y.
- **Figurinhas:** pasta `stickers` dentro da pasta de dados do usuário
  (botão "Abrir pasta" no editor). Coloque PNG/SVG lá e clique em Atualizar.
- **Impressão:** `window.print()` com `@page size: A4; margin: 0`.
  Na caixa de impressão escolha **Tamanho real (100%)**. Cada item é
  renderizado a 300 DPI a partir do estado de edição.
- **Idiomas:** Português (BR) e English (US), trocáveis no topo (vue-i18n).

## Modelo de upscale (IA)

**Cadeia de providers (nesta ordem, com fallback automático):**
0. **PiSA-SR (qualidade máxima, opcional)** — difusão de 1 passo sobre
   SD 2.1, via `onnxruntime-node` num utilityProcess. Modelos **não** vêm
   no instalador (~1,9 GB): você converte localmente (seção abaixo) e o
   app lê de `models/pisa/` na pasta de dados. Sem os arquivos, este
   provider é pulado na hora. Piso de hardware: GPU Vulkan com **4 GB de
   VRAM** (classe RX 570) — pesos fp16 ~1,9 GB + tiles de 512².
1. **NCNN Vulkan nativo** (Linux x64, binário oficial em `build/native/`,
   spawnado pelo processo main): Real-ESRGAN **x4plus** (BSD-3) — medido
   ~3,5s para 500×375→2000×1500 numa RX 6650 XT. É o caminho "pesado":
   pior caso suportado em GPU é qualquer Vulkan 1.1+ com compute shaders
   (na prática AMD GCN3+/Polaris em diante; Vega+ recomendado).
2. **WebGPU** (renderer): Nomos, dezenas de ms/tile em GPU dedicada.
3. **WASM/CPU** (renderer): Nomos, ~1,9s/tile.

Fora do Linux x64 (ou sem Vulkan/binário), o nativo falha rápido e os
providers do renderer assumem — caminho aberto para binários de outros
SOs/GPUs no mesmo ponto (`src/main/ai/nativeUpscale.js`).

- **4xNomosUni SPAN multijpg**, arquitetura SPAN (~430k parâmetros, escala
  **4×**, entrada fixa 256×256), treinado com degradação JPEG e perdas
  perceptuais — preserva textura de cabelo/tecido em vez de alisar.
  Trocado após Real-ESRGAN general-x4v3 deixar a foto com aspecto de
  pintura a óleo (comparação visual lado a lado em teste local).
- **Licença CC BY 4.0** (uso comercial com crédito) — autor Philip Hofmann
  (Phips); texto em `src/renderer/src/lib/models/LICENSE-CC-BY-4.0.txt`.
  Arquivo: `4x-nomosuni-span-multijpg.onnx` (1.725.161 bytes, SHA-256
  `40d69000af0139f1b0fef058b187e11badcc8bf2dcb904fe0112fef289901778`),
  export ONNX do modelo publicado no OpenModelDB.
- Runtime: `onnxruntime-web` 1.21.0 (MIT, já usado pelo background-removal).
  **WebGPU primeiro** (GPU integrada basta — medido ~77ms/tile 256² numa
  AMD dedicada; no Linux o caminho primário é o NCNN nativo abaixo e o
  renderer cai para WASM) com **fallback
  automático para WASM/CPU** (~1,9s/tile, mesma medição). O `.wasm` do
  provider é baixado de CDN pinado na 1ª vez e fica em cache — o instalador
  cresce só os 1,7 MB do modelo. Teto de entrada de 800k px (≈30s no pior
  caso, fornecido pelo WASM).
- Consciente da impressão: o alvo é o lado do molde a 300 DPI — fonte que
  já resolve esse tamanho é recusada (ampliar degradaria a foto).

Descartados: Real-ESRGAN x4plus (visual melhor, mas no WASM não concluiu
tiles 256² em tempo útil — >240s em teste local — e no WebGPU o kernel do
último conv falha no JSEP do ort-web 1.21 neste ambiente), SwinIR-M
real-world (funciona no WebGPU, mas 2,2s/tile e 65 MB para ganho visual
marginal sobre o Nomos), Stable Diffusion x4 Upscaler (centenas de MB,
licença restritiva) e FSRCNN/ESPCN (qualidade inferior).

## Modo qualidade máxima (PiSA-SR) — conversão local dos modelos

Os arquivos do PiSA-SR são grandes demais para versionar/distribuir junto
(~1,9 GB), então você converte uma única vez na sua máquina:

```bash
# 1) ambiente (Python 3.10+)
pip install torch --index-url https://download.pytorch.org/whl/cpu
pip install diffusers transformers onnxscript safetensors

# 2) converter (baixa os pesos da HuggingFace: unet_full do repack
#    ndtran0101/pisa-sr-diffusers + VAE do SD 2.1 base)
python scripts/convert-pisa.py
```

Isso gera `pisa-vae-enc.onnx`, `pisa-unet.onnx` e `pisa-vae-dec.onnx` na
pasta de dados do app:

| SO | Pasta |
|---|---|
| Linux | `~/.config/telhado-mage/models/pisa/` |
| Windows | `%APPDATA%\TelhadoMage\models\pisa\` |
| macOS | `~/Library/Application Support/TelhadoMage/models/pisa/` |

Na primeira ampliação com os arquivos presentes, o app carrega as sessões
(WebGPU se disponível, senão CPU) e segue com o pipeline normal — o botão
"Ampliar qualidade" passa a entregar a restauração generativa; sem os
arquivos, tudo continua como antes (NCNN/WASM). Licenças dos pesos
originais: código PiSA-SR Apache-2.0; base SD 2.1 sob OpenRAIL-M — a
conversão é feita por você, localmente; o projeto não redistribui os pesos.

## Completar o fundo (bordas do pin/foto)

Sem modelo de IA, de propósito: quando o enquadramento não cobre o molde
inteiro (típico do pin redondo ao afastar o zoom para caber a pessoa), as
áreas descobertas são preenchidas com a própria foto em modo "cobrir":
**desfocada** (padrão de apps de foto), **espelhada** nas bordas ou
**branco**. Vale na prévia do editor e na impressão 300 DPI. Instantâneo,
offline, zero download.

Modelo de inpainting/outpainting avaliado para fase futura opcional:
**MI-GAN** (MIT código e pesos, ONNX de ~14 MB fp16 / ~28 MB fp32, ~1s por
crop 512² no WASM, treinado em Places2) inventaria textura nas bordas em
vez de espelho/blur. Adiando: download+cache de dezenas de MB e pode
inventar conteúdo errado encostando em rosto/objeto. **LaMa** (208 MB) é
pesado demais; modelos de difusão idem, com licença mais restritiva.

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
