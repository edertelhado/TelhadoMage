export const messages = {
  'pt-BR': {
    app: { title: 'TelhadoMage', subtitle: 'Botons e fotos em tamanho real, prontos para imprimir' },
    actions: {
      addImages: 'Adicionar imagens', print: 'Imprimir', edit: 'Editar', remove: 'Remover',
      resetAll: 'Resetar tudo',
      addFormat: 'Novo formato', save: 'Salvar', cancel: 'Cancelar', close: 'Fechar',
      undo: 'Desfazer', redo: 'Refazer', refresh: 'Atualizar', openFolder: 'Abrir pasta'
    },
    tools: {
      sheet: 'Folha', move: 'Encaixar / mover', rotate: 'Girar 90°', crop: 'Cortar / enquadrar',
      removeBg: 'Remover fundo', filters: 'Efeitos', stickers: 'Figurinhas'
    },
    dock: { formats: 'Formatos', images: 'Imagens', props: 'Propriedades', collapse: 'Recolher painel', expand: 'Expandir painel' },
    formats: {
      title: 'Moldes', custom: 'Meus moldes', preset: 'De fábrica',
      groupButtons: 'Botons', groupPhotos: 'Fotos', groupMine: 'Meus formatos', art: 'arte (c/ sangria)',
      name: 'Nome', type: 'Tipo', round: 'Redondo (boton)', rect: 'Retangular (foto)',
      diameter: 'Diâmetro (mm)', width: 'Largura (mm)', height: 'Altura (mm)',
      bleed: 'Sangria por lado (mm)', newFormat: 'Novo formato', editFormat: 'Editar formato',
      deleteConfirm: 'Excluir este formato personalizado?', visible: 'visível'
    },
    sheet: {
      title: 'Folha A4', mode: 'Como preencher', margin: 'Margem (mm)', gap: 'Espaço entre itens (mm)',
      cutOffset: 'Margem do pontilhado', cutSize: 'corte',
      cutOffsetHint: 'A foto vai até o pontilhado, sem borda branca: se a tesoura ou o cortador desviarem um pouco, come a margem da foto — não aparece branco.',
      guides: 'Linhas de referência', pages: 'página(s)', slotsPerPage: 'itens por folha',
      cutLine: 'tracejada = onde recortar', visibleLine: 'cheia = tamanho visível do boton',
      printVisible: 'Sair no papel a linha do tamanho visível',
      printVisibleHint: 'Desligado: imprime só a tracejada de corte (recomendado).',
      printTip: 'Na impressão, escolha "Tamanho real" (100%) — sem "ajustar à página".',
      resetConfirm: 'Isso remove TODAS as imagens e restaura formato, modo de preenchimento, margens e guias para o padrão. Seus formatos personalizados e idioma serão mantidos. Continuar?',
      empty: 'Arraste imagens para cá ou clique em "Adicionar imagens"'
    },
    modes: {
      manual: 'Manual / sem preencher', sequential: '1 em cada bloco (preencher folha)',
      fillSingle: 'Folha com 1 imagem repetida', pagePerImage: '1 folha para cada imagem',
      half: 'Meio a meio',
      manualHint: 'Só imprime a quantidade de cópias de cada imagem (1 por padrão; 0 = não imprimir). O resto da folha fica em branco.'
    },
    images: { title: 'Imagens', copies: 'Cópias', copiesHint: '0 = automático', copiesHintManual: '0 = não imprime', selectedForFill: 'usada na folha toda' },
    editor: {
      title: 'Editar', transform: 'Mover e girar', zoom: 'Zoom',
      rotateLeft: 'Girar -90°', rotateRight: 'Girar +90°', reset: 'Resetar foto',
      filters: 'Efeitos', filterNone: 'Original', filterBw: 'Preto e branco', filterSepia: 'Sépia',
      filterInvert: 'Inverter cores', brightness: 'Brilho', contrast: 'Contraste', restore: 'Restaurar original',
      bgTitle: 'Fundo', removeBg: 'Remover fundo', removeBgHint: 'Roda no seu computador, sem internet depois do 1º uso.',
      useOriginal: 'Usar foto original', useCutout: 'Usar recorte',
      upscaleTitle: 'Qualidade', upscale: 'Ampliar qualidade (IA)',
      upscaleHint: 'Amplia fotos pequenas/compactadas (ex.: do WhatsApp) para imprimir mais nítido. Modelo leve local (2,4 MB, BSD-3), roda na CPU; o runtime é baixado só no 1º uso. Imagens muito grandes são reduzidas antes.',
      useUpscaled: 'Usar ampliada', upscaleWorking: 'Ampliando… pode levar alguns segundos.',
      upscaleError: 'Não consegui ampliar a imagem agora. Tente outra imagem.',
      upscaleSharp: 'Esta imagem já está grande o bastante para imprimir — nada a ampliar.',
      straightenTitle: 'Endireitar', straighten: 'Endireitar foto torta',
      straightenHint: 'Arraste os 4 cantos para cima dos cantos da foto na imagem e endireite. Os cantos que faltam são completados automaticamente.',
      straightenPreview: 'Prévia:', straightenApply: 'Endireitar',
      fillBlur: 'Desfocado', fillReflect: 'Espelhado', fillWhite: 'Branco',
      useStraightened: 'Usar endireitada',
      straightenError: 'Não consegui endireitar com esses cantos. Ajuste os 4 pontos e tente de novo.',
      stickers: 'Figurinhas', stickersHint: 'Coloque PNG ou SVG na pasta e clique em Atualizar.',
      deleteSticker: 'Excluir figurinha', bgWorking: 'Removendo o fundo… pode levar alguns segundos.',
      bgError: 'Não consegui remover o fundo agora. Tente outra imagem.',
      bleedGuide: 'Tracejada: onde recortar (a arte vai até a linha)', visibleGuide: 'Linha cheia: tamanho visível'
    },
    toast: {
      imagesAdded: 'Imagem(ns) adicionada(s)!', imagesRejected: 'Alguns arquivos foram ignorados (use PNG, JPG ou WebP).',
      formatSaved: 'Formato salvo!', formatDeleted: 'Formato excluído.',
      bgDone: 'Fundo removido!', upscaleDone: 'Imagem ampliada!', straightenDone: 'Foto endireitada!', editSaved: 'Edição salva!', stickersReloaded: 'Figurinhas atualizadas.',
      resetDone: 'Tudo resetado!'
    },
    drop: 'Solte as imagens aqui',
    guides: {
      both: 'Corte + tamanho visível', cut: 'Só linha de corte',
      visible: 'Só tamanho visível', none: 'Sem linhas'
    }
  },
  en: {
    app: { title: 'TelhadoMage', subtitle: 'True-size buttons and photos, ready to print at home' },
    actions: {
      addImages: 'Add images', print: 'Print', edit: 'Edit', remove: 'Remove',
      resetAll: 'Reset all',
      addFormat: 'New format', save: 'Save', cancel: 'Cancel', close: 'Close',
      undo: 'Undo', redo: 'Redo', refresh: 'Refresh', openFolder: 'Open folder'
    },
    tools: {
      sheet: 'Sheet', move: 'Fit / move', rotate: 'Rotate 90°', crop: 'Crop / frame',
      removeBg: 'Remove background', filters: 'Effects', stickers: 'Stickers'
    },
    dock: { formats: 'Formats', images: 'Images', props: 'Properties', collapse: 'Collapse panel', expand: 'Expand panel' },
    formats: {
      title: 'Templates', custom: 'My templates', preset: 'Built-in',
      groupButtons: 'Buttons', groupPhotos: 'Photos', groupMine: 'My formats', art: 'art (with bleed)',
      name: 'Name', type: 'Type', round: 'Round (button)', rect: 'Rectangular (photo)',
      diameter: 'Diameter (mm)', width: 'Width (mm)', height: 'Height (mm)',
      bleed: 'Bleed per side (mm)', newFormat: 'New format', editFormat: 'Edit format',
      deleteConfirm: 'Delete this custom format?', visible: 'visible'
    },
    sheet: {
      title: 'A4 sheet', mode: 'Fill mode', margin: 'Margin (mm)', gap: 'Gap between items (mm)',
      cutOffset: 'Dotted margin', cutSize: 'cut',
      cutOffsetHint: 'The photo goes all the way to the dotted line, no white border: if scissors or the circle cutter drift a little, they eat into the photo margin — no white shows.',
      guides: 'Reference lines', pages: 'page(s)', slotsPerPage: 'items per sheet',
      cutLine: 'dashed = where to cut', visibleLine: 'solid = visible button size',
      printVisible: 'Print the visible-size line on paper',
      printVisibleHint: 'Off: prints only the dashed cut line (recommended).',
      printTip: 'When printing, choose "Actual size" (100%) — never "fit to page".',
      resetConfirm: 'This removes ALL images and restores the format, fill mode, margins and guides to the defaults. Your custom formats and language are kept. Continue?',
      empty: 'Drag images here or click "Add images"'
    },
    modes: {
      manual: 'Manual / no fill', sequential: 'One in each block (fill sheet)',
      fillSingle: 'Whole sheet, one image repeated', pagePerImage: 'One full sheet per image',
      half: 'Half and half',
      manualHint: 'Prints only each image\'s copy count (1 by default; 0 = do not print). The rest of the sheet stays blank.'
    },
    images: { title: 'Images', copies: 'Copies', copiesHint: '0 = automatic', copiesHintManual: '0 = do not print', selectedForFill: 'used on the whole sheet' },
    editor: {
      title: 'Edit', transform: 'Move & rotate', zoom: 'Zoom',
      rotateLeft: 'Rotate -90°', rotateRight: 'Rotate +90°', reset: 'Reset photo',
      filters: 'Effects', filterNone: 'Original', filterBw: 'Black & white', filterSepia: 'Sepia',
      filterInvert: 'Invert colors', brightness: 'Brightness', contrast: 'Contrast', restore: 'Restore original',
      bgTitle: 'Background', removeBg: 'Remove background', removeBgHint: 'Runs on your computer; after the first use it works offline.',
      useOriginal: 'Use original photo', useCutout: 'Use cutout',
      upscaleTitle: 'Quality', upscale: 'Enhance quality (AI)',
      upscaleHint: 'Upscales small/compressed photos (e.g. from WhatsApp) so they print sharper. Lightweight local model (2.4 MB, BSD-3) running on the CPU; the runtime downloads only on first use. Very large images are reduced first.',
      useUpscaled: 'Use upscaled', upscaleWorking: 'Upscaling… this may take a few seconds.',
      upscaleError: 'Could not upscale the image right now. Try another image.',
      upscaleSharp: 'This image is already large enough to print — nothing to upscale.',
      straightenTitle: 'Straighten', straighten: 'Straighten a crooked photo',
      straightenHint: 'Drag the 4 corners onto the corners of the photo inside the image, then straighten. Missing corners are filled in automatically.',
      straightenPreview: 'Preview:', straightenApply: 'Straighten',
      fillBlur: 'Blurred', fillReflect: 'Mirrored', fillWhite: 'White',
      useStraightened: 'Use straightened',
      straightenError: 'Could not straighten with those corners. Adjust the 4 points and try again.',
      stickers: 'Stickers', stickersHint: 'Drop PNG or SVG files into the folder, then click Refresh.',
      deleteSticker: 'Delete sticker', bgWorking: 'Removing background… this may take a few seconds.',
      bgError: 'Could not remove the background right now. Try another image.',
      bleedGuide: 'Dashed: where to cut (art goes to the line)', visibleGuide: 'Solid line: visible size'
    },
    toast: {
      imagesAdded: 'Image(s) added!', imagesRejected: 'Some files were skipped (use PNG, JPG or WebP).',
      formatSaved: 'Format saved!', formatDeleted: 'Format deleted.',
      bgDone: 'Background removed!', upscaleDone: 'Image upscaled!', straightenDone: 'Photo straightened!', editSaved: 'Edit saved!', stickersReloaded: 'Stickers refreshed.',
      resetDone: 'All reset!'
    },
    drop: 'Drop images here',
    guides: {
      both: 'Cut + visible size', cut: 'Cut line only',
      visible: 'Visible size only', none: 'No lines'
    }
  }
}
