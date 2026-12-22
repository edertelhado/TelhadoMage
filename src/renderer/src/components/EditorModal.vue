<script setup>
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import * as fabric from 'fabric'
import {
  RefreshLeft, RefreshRight, ZoomIn, ZoomOut, MagicStick, Star,
  Delete, FolderOpened, Refresh, Picture, Crop
} from '@element-plus/icons-vue'
import { useAppStore } from '../stores/app.js'
import { cutSizeMm, visibleSizeMm } from '../lib/presets.js'
import { cssFilterString } from '../lib/renderPlacement.js'
import { wrapControlsClamped } from '../lib/editorControls.js'
import { removeImageBackground, sourceBlobOf } from '../lib/removeBackground.js'
import { upscaleImageBlob } from '../lib/upscaleImage.js'
import { loadCanvasFromBlob, warpStraightenCanvas, straightenBlob } from '../lib/straightenImage.js'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  image: { type: Object, default: null },
  format: { type: Object, required: true },
  cutOffsetMm: { type: Number, default: 0.6 }
})
const emit = defineEmits(['update:modelValue', 'saved'])

const { t } = useI18n()
const store = useAppStore()

const canvasEl = ref(null)
const canvasBox = ref(null)
let canvas = null
let mainObj = null
let baseScale = 1
let rebuilding = false
const stickerMeta = new Map() // uid -> { src, name }

const edit = reactive({
  zoom: 1, offX: 0, offY: 0, rot: 0,
  filter: 'none', brightness: 0, contrast: 0,
  useBgRemoved: false, bgRemovedUrl: null,
  useUpscaled: false, upscaledUrl: null,
  useStraightened: false, straightenedUrl: null,
  stickers: []
})

const bgBusy = ref(false)
const bgProgress = ref(0)
const bgProgressLabel = ref('')
const upBusy = ref(false)
const upProgress = ref(0)

const straightenOpen = ref(false)
const stBusy = ref(false)
const fillMode = ref('blur')
const cornerCanvasEl = ref(null)
const previewCanvasEl = ref(null)
const corners = ref([{ x: 0.05, y: 0.05 }, { x: 0.95, y: 0.05 }, { x: 0.95, y: 0.95 }, { x: 0.05, y: 0.95 }])
let stSource = null
let stFit = null
let dragIdx = null
let previewRaf = null

const history = ref([])      // snapshots; topo = estado atual
const redoStack = ref([])
const canUndo = computed(() => history.value.length > 1)
const canRedo = computed(() => redoStack.value.length > 0)

const foot = computed(() => cutSizeMm(props.format, props.cutOffsetMm))
const visible = computed(() => visibleSizeMm(props.format))

function frameSize() {
  const maxW = 640
  const maxH = 560
  let W = maxW
  let H = (maxW * foot.value.h) / foot.value.w
  if (H > maxH) { H = maxH; W = (maxH * foot.value.w) / foot.value.h }
  return { W: Math.round(W), H: Math.round(H) }
}

// Área da arte dentro da moldura: a arte vai até a linha de corte
// (canvas = tamanho de corte, sem faixa branca entre a foto e o pontilhado).
function artRect(W, H) {
  const pxPerMm = W / foot.value.w
  const off = 0
  return {
    x: off, y: off, w: W - off * 2, h: H - off * 2,
    cx: W / 2, cy: H / 2, off, pxPerMm
  }
}

// Seleção visível e alças dentro do canvas: a foto transborda o editor no
// cover, então sem isto as alças de resize nascem fora da tela (ver lib/editorControls.js).
function prepareEditable(obj) {
  obj.set({
    cornerSize: 13,
    transparentCorners: false,
    cornerColor: '#ffffff',
    cornerStrokeColor: '#3b82f6',
    borderColor: '#3b82f6',
    borderScaleFactor: 2
  })
  return wrapControlsClamped(obj)
}

function clipShape(art) {
  if (props.format.kind === 'round') {
    return new fabric.Circle({
      originX: 'center', originY: 'center',
      left: art.cx, top: art.cy, radius: Math.min(art.w, art.h) / 2, absolutePositioned: true
    })
  }
  return new fabric.Rect({
    originX: 'center', originY: 'center',
    left: art.cx, top: art.cy, width: art.w, height: art.h, absolutePositioned: true
  })
}

function guideShadow() {
  // Halo claro: a linha escura continua visível sobre fundo escuro (e vice-versa).
  return new fabric.Shadow({
    color: 'rgba(255,255,255,0.9)', blur: 5, offsetX: 0, offsetY: 0
  })
}

function addGuides(W, H) {
  const mk = (inset) => {
    const w = W - inset * 2
    const h = H - inset * 2
    if (props.format.kind === 'round') {
      return new fabric.Circle({
        originX: 'center', originY: 'center', left: W / 2, top: H / 2,
        radius: Math.min(w, h) / 2, fill: '', stroke: '#5b6478', strokeWidth: 1.4,
        selectable: false, evented: false, hoverCursor: 'default'
      })
    }
    return new fabric.Rect({
      originX: 'center', originY: 'center', left: W / 2, top: H / 2,
      width: w, height: h, fill: '', stroke: '#5b6478', strokeWidth: 1.4,
      selectable: false, evented: false, hoverCursor: 'default'
    })
  }
  // Só a tracejada na borda da moldura = onde recortar (fora da arte).
  // A borda da própria arte já marca o limite da imagem.
  const outerGuide = mk(0)
  outerGuide.set({ stroke: '#8a93a6', strokeDashArray: [7, 5], shadow: guideShadow() })
  canvas.add(outerGuide)
}

function fabricFilters() {
  const arr = []
  if (edit.filter === 'bw') arr.push(new fabric.filters.Grayscale())
  if (edit.filter === 'sepia') arr.push(new fabric.filters.Sepia())
  if (edit.filter === 'invert') arr.push(new fabric.filters.Invert())
  if (edit.brightness) arr.push(new fabric.filters.Brightness({ brightness: Number(edit.brightness) / 100 }))
  if (edit.contrast) arr.push(new fabric.filters.Contrast({ contrast: Number(edit.contrast) / 100 }))
  return arr
}

function applyFilters() {
  if (!mainObj) return
  mainObj.filters = fabricFilters()
  mainObj.applyFilters()
  canvas?.requestRenderAll()
}

function baseSrc() {
  return edit.useStraightened && edit.straightenedUrl ? edit.straightenedUrl : props.image.url
}

function currentSrc() {
  if (edit.useBgRemoved && edit.bgRemovedUrl) return edit.bgRemovedUrl
  if (edit.useUpscaled && edit.upscaledUrl) return edit.upscaledUrl
  return baseSrc()
}

async function buildFromEdit() {
  if (!canvas || !props.image) return
  rebuilding = true
  const W = canvas.getWidth()
  const H = canvas.getHeight()
  const art = artRect(W, H)
  canvas.clear()
  canvas.clipPath = null
  canvas.backgroundColor = ''

  const img = await fabric.FabricImage.fromURL(currentSrc())
  const iw = img.width || img.naturalWidth || 1
  const ih = img.height || img.naturalHeight || 1
  baseScale = Math.max(art.w / iw, art.h / ih)
  img.clipPath = clipShape(art)
  img.set({
    originX: 'center', originY: 'center',
    left: art.cx + (edit.offX || 0) * art.w,
    top: art.cy + (edit.offY || 0) * art.h,
    scaleX: baseScale * (edit.zoom || 1),
    scaleY: baseScale * (edit.zoom || 1),
    angle: edit.rot || 0
  })
  img.filters = fabricFilters()
  prepareEditable(img)
  mainObj = img
  canvas.add(img)

  stickerMeta.clear()
  for (const st of edit.stickers || []) {
    stickerMeta.set(st.uid, { src: st.src, name: st.name })
    try {
      const sObj = await fabric.FabricImage.fromURL(st.src)
      const sw = sObj.width || sObj.naturalWidth || 1
      const targetW = (st.wFrac || 0.3) * art.w
      sObj.clipPath = clipShape(art)
      sObj.set({
        originX: 'center', originY: 'center',
        left: art.x + st.x * art.w, top: art.y + st.y * art.h,
        scaleX: targetW / sw, scaleY: targetW / sw,
        angle: st.rot || 0
      })
      sObj.set('stickerUid', st.uid)
      prepareEditable(sObj)
      canvas.add(sObj)
    } catch { /* figurinha sumiu: ignora */ }
  }

  addGuides(W, H)
  // A foto já abre selecionada, com a borda e as alças visíveis.
  canvas.setActiveObject(mainObj)
  canvas.requestRenderAll()
  rebuilding = false
}

function extractState() {
  const W = canvas.getWidth()
  const H = canvas.getHeight()
  const art = artRect(W, H)
  const stickers = []
  if (mainObj && canvas) {
    for (const obj of canvas.getObjects()) {
      const uid = obj.get?.('stickerUid')
      if (!uid) continue
      const meta = stickerMeta.get(uid) || {}
      stickers.push({
        uid, src: meta.src, name: meta.name || '',
        x: (obj.left - art.x) / art.w, y: (obj.top - art.y) / art.h,
        wFrac: obj.getScaledWidth() / art.w, rot: obj.angle || 0
      })
    }
  }
  return {
    zoom: mainObj ? mainObj.scaleX / baseScale : edit.zoom || 1,
    offX: mainObj ? (mainObj.left - art.cx) / art.w : edit.offX || 0,
    offY: mainObj ? (mainObj.top - art.cy) / art.h : edit.offY || 0,
    rot: mainObj ? (mainObj.angle || 0) : edit.rot || 0,
    filter: edit.filter, brightness: edit.brightness, contrast: edit.contrast,
    useBgRemoved: edit.useBgRemoved, bgRemovedUrl: edit.bgRemovedUrl,
    useUpscaled: edit.useUpscaled, upscaledUrl: edit.upscaledUrl,
    useStraightened: edit.useStraightened, straightenedUrl: edit.straightenedUrl,
    stickers
  }
}

function syncEditFrom(state) {
  Object.assign(edit, JSON.parse(JSON.stringify(state)))
}

function pushHistory() {
  if (rebuildingsafe()) return
  history.value.push(JSON.parse(JSON.stringify(extractState())))
  if (history.value.length > 40) history.value.shift()
  redoStack.value = []
}
function rebuildingsafe() { return rebuilding }

async function undo() {
  if (history.value.length <= 1) return
  redoStack.value.push(history.value.pop())
  syncEditFrom(history.value[history.value.length - 1])
  await buildFromEdit()
}
async function redo() {
  if (!redoStack.value.length) return
  const next = redoStack.value.pop()
  history.value.push(next)
  syncEditFrom(next)
  await buildFromEdit()
}

function onKeydown(e) {
  if (!props.modelValue) return
  const mod = e.ctrlKey || e.metaKey
  if (!mod) return
  if (e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo() }
  if (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey)) { e.preventDefault(); redo() }
}

async function initEditor() {
  await nextTick()
  const { W, H } = frameSize()
  if (canvas) { canvas.dispose(); canvas = null }
  canvas = new fabric.Canvas(canvasEl.value, {
    width: W, height: H, preserveObjectStacking: true, stopContextMenu: true
  })
  canvas.on('object:modified', () => { if (!rebuilding) pushHistory() })
  syncEditFrom(props.image.edit)
  await buildFromEdit()
  history.value = [JSON.parse(JSON.stringify(extractState()))]
  redoStack.value = []
}

watch(() => props.modelValue, async (open) => {
  if (open && props.image) {
    await store.reloadStickers()
    await initEditor()
  } else if (!open && canvas) {
    canvas.dispose(); canvas = null; mainObj = null
    straightenOpen.value = false
  }
})

function setZoom(v) {
  edit.zoom = v
  if (mainObj) {
    mainObj.set({ scaleX: baseScale * v, scaleY: baseScale * v })
    canvas.requestRenderAll()
  }
}
function rotateBy(deg) {
  if (!mainObj) return
  mainObj.set('angle', (((mainObj.angle || 0) + deg) % 360 + 360) % 360)
  canvas.requestRenderAll()
  pushHistory()
}
async function resetPhoto() {
  edit.zoom = 1; edit.offX = 0; edit.offY = 0; edit.rot = 0
  edit.filter = 'none'; edit.brightness = 0; edit.contrast = 0
  edit.useBgRemoved = false
  edit.useUpscaled = false
  edit.useStraightened = false
  await buildFromEdit()
  pushHistory()
}

function setFilter(f) {
  edit.filter = f
  applyFilters()
  pushHistory()
}
function onBrightnessContrastInput() { applyFiltersThrottled() }
let filterTimer = null
function applyFiltersThrottled() {
  applyFilters()
  clearTimeout(filterTimer)
  filterTimer = setTimeout(() => pushHistory(), 250)
}
function restoreFilters() {
  edit.filter = 'none'; edit.brightness = 0; edit.contrast = 0
  applyFilters()
  pushHistory()
}

async function addSticker(sticker) {
  if (!canvas) return
  const uid = Math.random().toString(36).slice(2) + Date.now().toString(36)
  const W = canvas.getWidth()
  try {
    const obj = await fabric.FabricImage.fromURL(sticker.dataUrl || sticker.src)
    const iw = obj.width || obj.naturalWidth || 1
    const art = artRect(W, canvas.getHeight())
    const targetW = 0.34 * art.w
    obj.clipPath = clipShape(art)
    obj.set({
      originX: 'center', originY: 'center',
      left: art.cx, top: art.cy,
      scaleX: targetW / iw, scaleY: targetW / iw, angle: 0
    })
    obj.set('stickerUid', uid)
    prepareEditable(obj)
    stickerMeta.set(uid, { src: sticker.dataUrl || sticker.src, name: sticker.name })
    canvas.add(obj)
    canvas.setActiveObject(obj)
    canvas.requestRenderAll()
    pushHistory()
  } catch { ElMessage.error(t('editor.bgError')) }
}

function deleteActiveSticker() {
  const active = canvas?.getActiveObject()
  if (!active || !active.get?.('stickerUid')) return
  canvas.remove(active)
  canvas.requestRenderAll()
  pushHistory()
}

async function removeBackground() {
  if (!props.image || bgBusy.value) return
  bgBusy.value = true
  bgProgress.value = 0
  bgProgressLabel.value = t('editor.bgWorking')
  try {
    // Fundo sai da foto efetiva: se a ampliada estiver ativa, o recorte já nasce maior.
    const effectiveUrl = currentSrc()
    const source = effectiveUrl === props.image.url
      ? await sourceBlobOf({ file: store.getFile(props.image.id), url: effectiveUrl })
      : await sourceBlobOf({ url: effectiveUrl })
    edit.bgRemovedUrl = await removeImageBackground(source, (key, pct) => {
      bgProgressLabel.value = key
      bgProgress.value = pct
    })
    edit.useBgRemoved = true
    await buildFromEdit()
    pushHistory()
    ElMessage.success(t('toast.bgDone'))
  } catch (e) {
    console.error(e)
    ElMessage.error(t('editor.bgError'))
  } finally {
    bgBusy.value = false
  }
}

async function toggleCutout(useCutout) {
  if (useCutout && !edit.bgRemovedUrl) return
  edit.useBgRemoved = useCutout
  await buildFromEdit()
  pushHistory()
}

async function upscalePhoto() {
  if (!props.image || upBusy.value) return
  upBusy.value = true
  upProgress.value = 0
  try {
    // Amplia a base efetiva (endireitada, se ativa; nunca a recortada, cuja
    // transparência o modelo não entende).
    const bs = baseSrc()
    const source = bs === props.image.url
      ? await sourceBlobOf({ file: store.getFile(props.image.id), url: bs })
      : await sourceBlobOf({ url: bs })
    edit.upscaledUrl = await upscaleImageBlob(source, (pct) => { upProgress.value = pct })
    edit.useUpscaled = true
    await buildFromEdit()
    pushHistory()
    ElMessage.success(t('toast.upscaleDone'))
  } catch (e) {
    console.error(e)
    if (e?.code === 'ALREADY_SHARP') ElMessage.info(t('editor.upscaleSharp'))
    else ElMessage.error(t('editor.upscaleError'))
  } finally {
    upBusy.value = false
  }
}

async function toggleUpscaled(use) {
  if (use && !edit.upscaledUrl) return
  edit.useUpscaled = use
  await buildFromEdit()
  pushHistory()
}

// --- Endireitar perspectiva + completar fundo ---

async function openStraighten() {
  straightenOpen.value = true
  await nextTick()
  try {
    const blob = await sourceBlobOf({ file: store.getFile(props.image.id), url: props.image.url })
    stSource = await loadCanvasFromBlob(blob, 720)
  } catch {
    ElMessage.error(t('editor.straightenError'))
    straightenOpen.value = false
    return
  }
  corners.value = [{ x: 0.05, y: 0.05 }, { x: 0.95, y: 0.05 }, { x: 0.95, y: 0.95 }, { x: 0.05, y: 0.95 }]
  drawCorners()
  drawPreview()
}

function fitRect() {
  const cw = 560
  const ch = 400
  const s = Math.min(cw / stSource.width, ch / stSource.height)
  const w = stSource.width * s
  const h = stSource.height * s
  return { x: (cw - w) / 2, y: (ch - h) / 2, w, h }
}

function drawCorners() {
  const cv = cornerCanvasEl.value
  if (!cv || !stSource) return
  const ctx = cv.getContext('2d')
  stFit = fitRect()
  ctx.clearRect(0, 0, cv.width, cv.height)
  ctx.drawImage(stSource, stFit.x, stFit.y, stFit.w, stFit.h)
  const pt = (c) => [stFit.x + c.x * stFit.w, stFit.y + c.y * stFit.h]
  ctx.beginPath()
  corners.value.forEach((c, i) => {
    const [x, y] = pt(c)
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y)
  })
  ctx.closePath()
  ctx.strokeStyle = '#3b82f6'
  ctx.lineWidth = 3
  ctx.setLineDash([8, 6])
  ctx.stroke()
  ctx.setLineDash([])
  for (const c of corners.value) {
    const [x, y] = pt(c)
    ctx.beginPath()
    ctx.arc(x, y, 10, 0, Math.PI * 2)
    ctx.fillStyle = '#ffffff'
    ctx.fill()
    ctx.strokeStyle = '#3b82f6'
    ctx.lineWidth = 3
    ctx.stroke()
  }
}

function canvasPos(e) {
  const cv = cornerCanvasEl.value
  const r = cv.getBoundingClientRect()
  return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height }
}

function onCornerDown(e) {
  if (!stSource || !stFit) return
  const p = canvasPos(e)
  let best = -1
  let bd = 36
  corners.value.forEach((c, i) => {
    const d = Math.hypot(p.x - (stFit.x + c.x * stFit.w), p.y - (stFit.y + c.y * stFit.h))
    if (d < bd) { bd = d; best = i }
  })
  if (best < 0) return
  dragIdx = best
  cornerCanvasEl.value.setPointerCapture?.(e.pointerId)
}

function onCornerMove(e) {
  if (dragIdx === null || !stFit) return
  const p = canvasPos(e)
  corners.value[dragIdx] = {
    x: Math.min(1, Math.max(0, (p.x - stFit.x) / stFit.w)),
    y: Math.min(1, Math.max(0, (p.y - stFit.y) / stFit.h))
  }
  drawCorners()
  schedulePreview()
}

function onCornerUp() { dragIdx = null }

function schedulePreview() {
  if (previewRaf !== null) return
  previewRaf = requestAnimationFrame(() => { previewRaf = null; drawPreview() })
}

function drawPreview() {
  const cv = previewCanvasEl.value
  if (!cv || !stSource) return
  try {
    const warped = warpStraightenCanvas(stSource, corners.value, fillMode.value)
    cv.width = warped.width
    cv.height = warped.height
    cv.getContext('2d').drawImage(warped, 0, 0)
  } catch { /* cantos degenerados no meio do arraste: mantém o preview anterior */ }
}

async function applyStraighten() {
  if (!props.image || stBusy.value) return
  stBusy.value = true
  try {
    const blob = await sourceBlobOf({ file: store.getFile(props.image.id), url: props.image.url })
    edit.straightenedUrl = await straightenBlob(blob, JSON.parse(JSON.stringify(corners.value)), fillMode.value)
    edit.useStraightened = true
    // Geometria nova: derivados da foto anterior (ampliada/recorte) ficam velhos.
    edit.useUpscaled = false
    edit.upscaledUrl = null
    edit.useBgRemoved = false
    edit.bgRemovedUrl = null
    straightenOpen.value = false
    await buildFromEdit()
    pushHistory()
    ElMessage.success(t('toast.straightenDone'))
  } catch (e) {
    console.error(e)
    ElMessage.error(t('editor.straightenError'))
  } finally {
    stBusy.value = false
  }
}

async function toggleStraightened(use) {
  if (use && !edit.straightenedUrl) return
  edit.useStraightened = use
  await buildFromEdit()
  pushHistory()
}

function close() {
  emit('update:modelValue', false)
}

function save() {
  const state = extractState()
  store.saveEdit(props.image.id, state)
  ElMessage.success(t('toast.editSaved'))
  emit('saved')
  close()
}

window.addEventListener('keydown', onKeydown)
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  canvas?.dispose()
})
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    :title="`${t('editor.title')} — ${image?.name || ''}`"
    width="1060px"
    top="4vh"
    destroy-on-close
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="editor-layout">
      <div class="editor-stage">
        <div ref="canvasBox" class="canvas-box">
          <canvas ref="canvasEl" />
        </div>
        <div class="guides-legend">
          <span class="legend-dashed">{{ t('editor.bleedGuide') }}</span>
          <span class="legend-size">{{ visible.w }}×{{ visible.h }}mm</span>
        </div>
        <div class="editor-history">
          <el-button :disabled="!canUndo" :icon="RefreshLeft" @click="undo">{{ t('actions.undo') }}</el-button>
          <el-button :disabled="!canRedo" :icon="RefreshRight" @click="redo">{{ t('actions.redo') }}</el-button>
          <span class="history-hint">Ctrl+Z / Ctrl+Y</span>
        </div>
      </div>

      <div class="editor-tools">
        <section>
          <h3>{{ t('editor.transform') }} <el-icon><Picture /></el-icon></h3>
          <div class="row">
            <el-button :icon="RefreshLeft" @click="rotateBy(-90)">{{ t('editor.rotateLeft') }}</el-button>
            <el-button :icon="RefreshRight" @click="rotateBy(90)">{{ t('editor.rotateRight') }}</el-button>
          </div>
          <div class="row slider-row">
            <el-icon><ZoomOut /></el-icon>
            <el-slider
              :model-value="edit.zoom"
              :min="0.2" :max="4" :step="0.01"
              @update:model-value="setZoom"
              @change="pushHistory"
            />
            <el-icon><ZoomIn /></el-icon>
          </div>
          <p class="hint">{{ t('editor.zoom') }}: {{ edit.zoom.toFixed(2) }}×</p>
          <el-button @click="resetPhoto">{{ t('editor.reset') }}</el-button>
        </section>

        <section>
          <h3>{{ t('editor.filters') }} <el-icon><MagicStick /></el-icon></h3>
          <div class="filter-grid">
            <el-button :type="edit.filter === 'none' ? 'primary' : ''" @click="setFilter('none')">{{ t('editor.filterNone') }}</el-button>
            <el-button :type="edit.filter === 'bw' ? 'primary' : ''" @click="setFilter('bw')">{{ t('editor.filterBw') }}</el-button>
            <el-button :type="edit.filter === 'sepia' ? 'primary' : ''" @click="setFilter('sepia')">{{ t('editor.filterSepia') }}</el-button>
            <el-button :type="edit.filter === 'invert' ? 'primary' : ''" @click="setFilter('invert')">{{ t('editor.filterInvert') }}</el-button>
          </div>
          <label class="slider-label">{{ t('editor.brightness') }} {{ edit.brightness }}</label>
          <el-slider v-model="edit.brightness" :min="-100" :max="100" @input="onBrightnessContrastInput" />
          <label class="slider-label">{{ t('editor.contrast') }} {{ edit.contrast }}</label>
          <el-slider v-model="edit.contrast" :min="-100" :max="100" @input="onBrightnessContrastInput" />
          <el-button @click="restoreFilters">{{ t('editor.restore') }}</el-button>
        </section>

        <section>
          <h3>{{ t('editor.straightenTitle') }} <el-icon><Crop /></el-icon></h3>
          <p class="hint">{{ t('editor.straightenHint') }}</p>
          <el-button v-if="!straightenOpen" :icon="Crop" @click="openStraighten">{{ t('editor.straighten') }}</el-button>
          <div v-if="straightenOpen" class="straighten-panel">
            <canvas
              ref="cornerCanvasEl" class="corner-canvas" width="560" height="400"
              @pointerdown="onCornerDown" @pointermove="onCornerMove"
              @pointerup="onCornerUp" @pointercancel="onCornerUp"
            />
            <p class="hint">{{ t('editor.straightenPreview') }}</p>
            <canvas ref="previewCanvasEl" class="corner-canvas" />
            <el-radio-group v-model="fillMode" size="small" class="fill-modes" @change="schedulePreview">
              <el-radio-button value="blur">{{ t('editor.fillBlur') }}</el-radio-button>
              <el-radio-button value="reflect">{{ t('editor.fillReflect') }}</el-radio-button>
              <el-radio-button value="white">{{ t('editor.fillWhite') }}</el-radio-button>
            </el-radio-group>
            <div class="row">
              <el-button type="primary" :loading="stBusy" @click="applyStraighten">{{ t('editor.straightenApply') }}</el-button>
              <el-button @click="straightenOpen = false">{{ t('actions.cancel') }}</el-button>
            </div>
          </div>
          <div v-if="edit.straightenedUrl" class="row">
            <el-button :type="!edit.useStraightened ? 'primary' : ''" @click="toggleStraightened(false)">{{ t('editor.useOriginal') }}</el-button>
            <el-button :type="edit.useStraightened ? 'primary' : ''" @click="toggleStraightened(true)">{{ t('editor.useStraightened') }}</el-button>
          </div>
        </section>

        <section>
          <h3>{{ t('editor.upscaleTitle') }} <el-icon><MagicStick /></el-icon></h3>
          <p class="hint">{{ t('editor.upscaleHint') }}</p>
          <el-button
            type="warning" :loading="upBusy" :icon="MagicStick"
            @click="upscalePhoto"
          >{{ t('editor.upscale') }}</el-button>
          <div v-if="upBusy" class="bg-progress">
            <el-progress :percentage="upProgress" />
            <p class="hint">{{ t('editor.upscaleWorking') }}</p>
          </div>
          <div v-if="edit.upscaledUrl" class="row">
            <el-button :type="!edit.useUpscaled ? 'primary' : ''" @click="toggleUpscaled(false)">{{ t('editor.useOriginal') }}</el-button>
            <el-button :type="edit.useUpscaled ? 'primary' : ''" @click="toggleUpscaled(true)">{{ t('editor.useUpscaled') }}</el-button>
          </div>
        </section>

        <section>
          <h3>{{ t('editor.bgTitle') }}</h3>
          <p class="hint">{{ t('editor.removeBgHint') }}</p>
          <el-button
            type="warning" :loading="bgBusy" :icon="MagicStick"
            @click="removeBackground"
          >{{ t('editor.removeBg') }}</el-button>
          <div v-if="bgBusy" class="bg-progress">
            <el-progress :percentage="bgProgress" />
            <p class="hint">{{ bgProgressLabel }}</p>
          </div>
          <div v-if="edit.bgRemovedUrl" class="row">
            <el-button :type="!edit.useBgRemoved ? 'primary' : ''" @click="toggleCutout(false)">{{ t('editor.useOriginal') }}</el-button>
            <el-button :type="edit.useBgRemoved ? 'primary' : ''" @click="toggleCutout(true)">{{ t('editor.useCutout') }}</el-button>
          </div>
        </section>

        <section>
          <h3>{{ t('editor.stickers') }} <el-icon><Star /></el-icon></h3>
          <p class="hint">{{ t('editor.stickersHint') }}</p>
          <div class="row">
            <el-button size="small" :icon="Refresh" @click="store.reloadStickers().then(() => ElMessage.success(t('toast.stickersReloaded')))">
              {{ t('actions.refresh') }}
            </el-button>
            <el-button size="small" :icon="FolderOpened" @click="store.openStickersFolder()">{{ t('actions.openFolder') }}</el-button>
            <el-button size="small" :icon="Delete" @click="deleteActiveSticker">{{ t('editor.deleteSticker') }}</el-button>
          </div>
          <div class="sticker-grid">
            <button
              v-for="st in store.stickers"
              :key="st.name"
              class="sticker-btn"
              :title="st.name"
              @click="addSticker(st)"
            >
              <img :src="st.dataUrl" :alt="st.name" />
            </button>
            <p v-if="!store.stickers.length" class="hint">—</p>
          </div>
        </section>
      </div>
    </div>

    <template #footer>
      <span class="footer-hint">{{ cssFilterString(edit) }}</span>
      <el-button @click="close">{{ t('actions.close') }}</el-button>
      <el-button type="primary" @click="save">{{ t('actions.save') }}</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.editor-layout { display: flex; gap: 16px; align-items: flex-start; }
.editor-stage { flex: 1; min-width: 0; }
.canvas-box {
  display: flex; justify-content: center;
  background: repeating-conic-gradient(#3a3f47 0% 25%, #2d3138 0% 50%) 0 0 / 22px 22px;
  border: 1px solid var(--border-ext); border-radius: 3px; padding: 12px;
}
.guides-legend { display: flex; gap: 16px; flex-wrap: wrap; margin-top: 10px; font-size: 12.5px; color: var(--text-dim); }
.legend-dashed { border-bottom: 2px dashed #8a93a6; padding-bottom: 2px; }
.legend-size { font-weight: 700; color: var(--text); }
.editor-history { display: flex; gap: 8px; align-items: center; margin-top: 12px; }
.history-hint { font-size: 12px; color: var(--text-faint); }
.editor-tools { width: 320px; flex: none; display: flex; flex-direction: column; gap: 10px; max-height: 72vh; overflow: auto; padding-right: 4px; }
.editor-tools section { border: 1px solid var(--border-int); border-radius: 3px; padding: 10px 12px; background: var(--toolbar-bg); }
.editor-tools h3 { margin: 0 0 10px; font-size: 13px; font-weight: 600; display: flex; align-items: center; gap: 6px; color: var(--text); }
.row { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; align-items: center; }
.slider-row { flex-wrap: nowrap; }
.slider-row .el-slider { flex: 1; }
.hint { font-size: 12px; color: var(--text-faint); margin: 6px 0 10px; }
.filter-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 10px; }
.filter-grid .el-button { width: 100%; margin: 0; }
.slider-label { font-size: 12.5px; font-weight: 600; color: var(--text-dim); }
.bg-progress { margin-top: 10px; }
.sticker-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; margin-top: 10px; }
.sticker-btn {
  border: 1px solid var(--border-int); border-radius: 3px;
  background: repeating-conic-gradient(#3a3f47 0% 25%, #e8e8e8 0% 50%) 0 0 / 14px 14px;
  padding: 4px; cursor: pointer; min-height: 48px;
  display: flex; align-items: center; justify-content: center;
}
.sticker-btn:hover { border-color: var(--accent); }
.sticker-btn img { max-width: 100%; max-height: 40px; object-fit: contain; }
.footer-hint { float: left; font-size: 12px; color: var(--text-faint); }
.straighten-panel { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; }
.corner-canvas { width: 100%; height: auto; border: 1px solid var(--border-ext); border-radius: 3px; background: #23262c; touch-action: none; cursor: grab; }
.corner-canvas:active { cursor: grabbing; }
.fill-modes { margin-top: 2px; }
</style>
