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
  funciona offline) e figurinhas PNG/SVG com mover/redimensionar/girar.
  Desfazer/refazer: Ctrl+Z / Ctrl+Y.
- **Figurinhas:** pasta `stickers` dentro da pasta de dados do usuário
  (botão "Abrir pasta" no editor). Coloque PNG/SVG lá e clique em Atualizar.
- **Impressão:** `window.print()` com `@page size: A4; margin: 0`.
  Na caixa de impressão escolha **Tamanho real (100%)**. Cada item é
  renderizado a 300 DPI a partir do estado de edição.
- **Idiomas:** Português (BR) e English (US), trocáveis no topo (vue-i18n).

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
