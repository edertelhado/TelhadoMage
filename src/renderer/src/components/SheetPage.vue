<script setup>
import { computed } from 'vue'
import { outerSizeMm, cutSizeMm } from '../lib/presets.js'

const props = defineProps({
  page: { type: Array, required: true },
  format: { type: Object, required: true },
  imagesById: { type: Object, required: true },
  rendered: { type: Object, default: () => ({}) },
  marginMm: { type: Number, default: 5 },
  gapMm: { type: Number, default: 3 },
  cutOffsetMm: { type: Number, default: 0.6 }, // respiro entre a arte e a linha de corte
  cutGuide: { type: Boolean, default: true },      // tracejada = onde recortar (fora da arte)
  visibleGuide: { type: Boolean, default: false }, // sólida = tamanho visível (só referência)
  printMode: { type: Boolean, default: false },    // halo das guias só na tela
  cols: { type: Number, default: 1 }
})

const outer = computed(() => outerSizeMm(props.format))
const foot = computed(() => cutSizeMm(props.format, props.cutOffsetMm))
const bleed = computed(() => Number(props.format.bleedMm) || 0)
const off = computed(() => Number(props.cutOffsetMm) || 0)
const round = computed(() => props.format.kind === 'round')

function imgOf(id) { return props.imagesById[id] || null }
function srcOf(image) {
  const key = `${image.id}:${image.version}:${props.format.id}`
  return props.rendered[key] || image.url
}
</script>

<template>
  <div
    class="sheet-page"
    :style="{
      width: '210mm', height: '297mm', padding: marginMm + 'mm',
      boxSizing: 'border-box', background: '#fff'
    }"
  >
    <div
      class="slots"
      :style="{
        display: 'grid',
        gridTemplateColumns: `repeat(${cols}, ${foot.w}mm)`,
        gap: gapMm + 'mm',
        justifyContent: 'start'
      }"
    >
      <div
        v-for="(imageId, idx) in page"
        :key="idx"
        class="slot"
        :class="{ round, empty: !imageId, printMode }"
        :style="{ width: foot.w + 'mm', height: foot.h + 'mm' }"
      >
        <template v-if="imageId && imgOf(imageId)">
          <div class="art-clip" :class="{ round }">
            <img :src="srcOf(imgOf(imageId))" :alt="imgOf(imageId).name" class="slot-art" />
          </div>
          <div v-if="cutGuide" class="guide-cut" />
          <div
            v-if="visibleGuide && bleed > 0"
            class="guide-visible"
            :style="{ inset: (off + bleed) + 'mm' }"
          />
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.slot {
  position: relative;
  flex: none;
  background: #fff;
}
.art-clip {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background: #fff;
}
.art-clip.round { border-radius: 50%; }
.guide-cut {
  position: absolute;
  inset: 0;
  border: 0.35mm dashed #8a93a6;
  pointer-events: none;
  filter: drop-shadow(0 0 1.2px rgba(255, 255, 255, 0.95))
          drop-shadow(0 0 1.2px rgba(30, 32, 45, 0.55));
}
.slot.printMode .guide-cut { filter: none; }
.slot.round .guide-cut { border-radius: 50%; }
.slot.empty:not(.printMode) { background: repeating-linear-gradient(45deg, #fff, #fff 2mm, #f3f4f8 2mm, #f3f4f8 4mm); }
.slot.empty.round { border-radius: 50%; overflow: hidden; }
.slot-art {
  position: absolute; inset: 0;
  width: 100%; height: 100%;
  object-fit: cover;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
.guide-visible {
  position: absolute;
  border: 0.3mm solid #5b6478;
  pointer-events: none;
  filter: drop-shadow(0 0 1.5px rgba(255, 255, 255, 0.95))
          drop-shadow(0 0 1.5px rgba(30, 32, 45, 0.65));
}
.slot.printMode .guide-visible { filter: none; }
.slot.round .guide-visible { border-radius: 50%; }
</style>
