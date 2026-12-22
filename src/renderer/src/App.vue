<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  Picture, Printer, Plus, Delete, EditPen, Upload,
  Star, DArrowLeft, DArrowRight, RefreshLeft
} from '@element-plus/icons-vue'
import { useAppStore } from './stores/app.js'
import { outerSizeMm, cutSizeMm, visibleSizeMm, formatLabel } from './lib/presets.js'
import { computeGrid, buildPages, PAPER, enterManualCopies, leaveManualCopies } from './lib/imposition.js'
import { renderPlacementDataUrl } from './lib/renderPlacement.js'
import SheetPage from './components/SheetPage.vue'
import EditorModal from './components/EditorModal.vue'

const { t, locale } = useI18n()
const store = useAppStore()

const fileInput = ref(null)
const stageWrap = ref(null)
const stageWidth = ref(800)
const dragging = ref(false)
const editorOpen = ref(false)
const editingImage = ref(null)
const rendered = ref({})
const dockCollapsed = ref(false)

const format = computed(() => store.activeFormat)
const outer = computed(() => outerSizeMm(format.value))
const foot = computed(() => cutSizeMm(format.value, store.cutOffsetMm))
const visible = computed(() => visibleSizeMm(format.value))
const grid = computed(() => computeGrid(foot.value, store.marginMm, store.gapMm))
const pages = computed(() => buildPages({
  images: store.images,
  mode: store.mode,
  perPage: grid.value.perPage,
  selectedId: store.selectedImageId
}))
const imagesById = computed(() => Object.fromEntries(store.images.map((i) => [i.id, i])))
const filledSlots = computed(() => pages.value.reduce((a, p) => a + p.filter(Boolean).length, 0))
const activeCustomFormat = computed(() =>
  format.value && !format.value.preset ? format.value : null)

// Tela: mostra o que o usuário escolheu para visualizar.
const screenCut = computed(() => store.guideMode === 'both' || store.guideMode === 'cut')
const screenVisible = computed(() => store.guideMode === 'both' || store.guideMode === 'visible')
// Papel: sai sempre a linha de corte; a linha do tamanho visível só se pedido.
const printCut = computed(() => store.guideMode !== 'none')
const printVisible = computed(() => store.guideMode !== 'none' && store.printVisibleGuide)

const A4_W_PX = (PAPER.wMm * 96) / 25.4
const A4_H_PX = (PAPER.hMm * 96) / 25.4
const scale = computed(() => Math.min(1, Math.max(0.2, (stageWidth.value - 48) / A4_W_PX)))
const stageHeight = computed(() => Math.max(pages.value.length, 1) * (A4_H_PX * scale.value + 24))

const modes = computed(() => [
  { value: 'manual', label: t('modes.manual') },
  { value: 'sequential', label: t('modes.sequential') },
  { value: 'fill-single', label: t('modes.fillSingle') },
  { value: 'half', label: t('modes.half') },
  { value: 'page-per-image', label: t('modes.pagePerImage') }
])

const formatGroups = computed(() => [
  {
    label: t('formats.groupButtons'),
    options: store.allFormats.filter((f) => f.preset && f.kind === 'round')
  },
  {
    label: t('formats.groupPhotos'),
    options: store.allFormats.filter((f) => f.preset && f.kind === 'rect')
  },
  {
    label: t('formats.groupMine'),
    options: store.customFormats
  }
])

const docTabs = computed(() => {
  const tabs = [{ id: 'sheet', label: t('sheet.title') }]
  if (editorOpen.value && editingImage.value) {
    tabs.push({ id: `edit:${editingImage.value.id}`, label: editingImage.value.name, editing: true })
  }
  return tabs
})

watch(() => store.locale, (v) => { locale.value = v }, { immediate: true })
function onLocaleChange(v) { store.setLocale(v) }

// Modo manual: cópias automáticas (0) viram 1 por imagem ao entrar e voltam
// a 0 ao sair (senão o 1 vazava como limite e a folha não era mais preenchida).
watch(() => store.mode, (m, prev) => {
  if (m === 'manual') enterManualCopies(store.images)
  else if (prev === 'manual') leaveManualCopies(store.images)
})

onMounted(async () => {
  await store.init()
  locale.value = store.locale
  if (stageWrap.value) {
    const ro = new ResizeObserver(([e]) => { stageWidth.value = e.contentRect.width })
    ro.observe(stageWrap.value)
    stageWidth.value = stageWrap.value.clientWidth || 800
  }
})

// Renderização 300 DPI (cache por imagem+edição+molde) para tela e impressão.
let renderToken = 0
watch(
  [pages, format, () => store.images.map((i) => `${i.id}:${i.version}`).join(',')],
  async () => {
    const token = ++renderToken
    const ids = [...new Set(pages.value.flat().filter(Boolean))]
    if (!ids.length) { rendered.value = {}; return }
    const next = {}
    await Promise.all(ids.map(async (id) => {
      const img = imagesById.value[id]
      if (!img) return
      try {
        next[`${img.id}:${img.version}:${format.value.id}`] =
          await renderPlacementDataUrl({ format: format.value, image: img, cutOffsetMm: store.cutOffsetMm })
      } catch { /* usa a original */ }
    }))
    if (token === renderToken) rendered.value = next
  },
  { immediate: true }
)

function pickFiles() { fileInput.value?.click() }

async function handleFiles(fileList) {
  if (!fileList?.length) return
  const { created, rejectedCount } = await store.addImages(fileList)
  if (created.length) {
    ElMessage.success(t('toast.imagesAdded'))
    dockCollapsed.value = false
  }
  if (rejectedCount) ElMessage.warning(t('toast.imagesRejected'))
}

function onDrop(e) {
  dragging.value = false
  handleFiles(e.dataTransfer?.files)
}

function openEditor(image) {
  store.selectedImageId = image.id
  editingImage.value = image
  editorOpen.value = true
}

function printSheet() { window.print() }

async function askResetAll() {
  try {
    await ElMessageBox.confirm(t('sheet.resetConfirm'), t('actions.resetAll'), { type: 'warning' })
  } catch { return } // cancelou
  store.resetAll()
  editingImage.value = null
  editorOpen.value = false
  dockCollapsed.value = false
  ElMessage.success(t('toast.resetDone'))
}

// ---- Formatos personalizados (RF02) ----
const formatDialog = ref(false)
const editingFormatId = ref(null)
const fmtForm = reactive({ name: '', kind: 'rect', diameterMm: 50, widthMm: 50, heightMm: 50, bleedMm: 3 })

function onFormatChange(id) {
  store.activeFormatId = id
}
function openNewFormat() {
  editingFormatId.value = null
  Object.assign(fmtForm, { name: '', kind: 'rect', diameterMm: 50, widthMm: 50, heightMm: 50, bleedMm: 3 })
  formatDialog.value = true
}
function openEditFormat(f) {
  editingFormatId.value = f.id
  Object.assign(fmtForm, {
    name: f.name, kind: f.kind,
    diameterMm: f.diameterMm || 50,
    widthMm: f.widthMm || 50, heightMm: f.heightMm || 50,
    bleedMm: f.bleedMm || 0
  })
  formatDialog.value = true
}
function saveFormat() {
  const base = {
    id: editingFormatId.value || `custom-${Date.now()}`,
    name: fmtForm.name.trim() || fmtForm.nameEn || 'Molde',
    kind: fmtForm.kind,
    bleedMm: Number(fmtForm.bleedMm) || 0,
    preset: false
  }
  if (fmtForm.kind === 'round') base.diameterMm = Number(fmtForm.diameterMm)
  else { base.widthMm = Number(fmtForm.widthMm); base.heightMm = Number(fmtForm.heightMm) }
  store.saveCustomFormat(base)
  store.activeFormatId = base.id
  formatDialog.value = false
  ElMessage.success(t('toast.formatSaved'))
}
async function askDeleteFormat(f) {
  try {
    await ElMessageBox.confirm(t('formats.deleteConfirm'), f.name, { type: 'warning' })
    store.deleteCustomFormat(f.id)
    ElMessage.success(t('toast.formatDeleted'))
  } catch { /* cancelou */ }
}
</script>

<template>
  <div class="app-shell">
    <input
      ref="fileInput" type="file" multiple accept="image/png,image/jpeg,image/webp"
      class="hidden-input" @change="handleFiles($event.target.files); $event.target.value = ''"
    />

    <!-- Top bar fina -->
    <header class="topbar">
      <div class="brand">
        <span class="logo"><el-icon :size="15"><Star /></el-icon></span>
        <span class="brand-name">{{ t('app.title') }}</span>
      </div>
      <div class="topbar-actions">
        <el-select
          :model-value="store.locale" size="small" class="locale-select"
          @change="onLocaleChange"
        >
          <el-option label="Português (BR)" value="pt-BR" />
          <el-option label="English (US)" value="en" />
        </el-select>
        <el-button type="primary" size="small" :icon="Printer" :disabled="!filledSlots" @click="printSheet">
          {{ t('actions.print') }}
        </el-button>
      </div>
    </header>

    <div
      class="workbench layout"
      @dragover.prevent="dragging = true"
      @dragleave="dragging = false"
      @drop.prevent="onDrop"
    >
      <div v-if="dragging" class="drop-overlay"><el-icon :size="32"><Upload /></el-icon><span>{{ t('drop') }}</span></div>

      <!-- Painel esquerdo: formatos + folha (controles sempre visíveis) -->
      <aside class="left-panel">
        <section class="lp-section">
          <h3 class="lp-title">{{ t('formats.title') }}</h3>
          <div class="format-row">
            <el-select
              :model-value="store.activeFormatId" size="small" class="format-select"
              @change="onFormatChange"
            >
              <el-option-group
                v-for="group in formatGroups"
                :key="group.label"
                :label="group.label"
              >
                <el-option
                  v-for="f in group.options"
                  :key="f.id"
                  :label="formatLabel(f, store.locale)"
                  :value="f.id"
                />
              </el-option-group>
            </el-select>
            <el-button size="small" :icon="Plus" @click="openNewFormat">{{ t('actions.addFormat') }}</el-button>
          </div>
          <div v-if="activeCustomFormat" class="format-custom-actions">
            <el-button text size="small" :icon="EditPen" @click="openEditFormat(activeCustomFormat)">
              {{ t('formats.editFormat') }}
            </el-button>
            <el-button text type="danger" size="small" :icon="Delete" @click="askDeleteFormat(activeCustomFormat)">
              {{ t('actions.remove') }}
            </el-button>
          </div>
          <dl class="format-info tnum">
            <div><dt>{{ t('formats.visible') }}</dt><dd>{{ visible.w }}×{{ visible.h }}mm</dd></div>
            <div><dt>{{ t('formats.art') }}</dt><dd>{{ outer.w }}×{{ outer.h }}mm</dd></div>
            <div><dt>{{ t('sheet.cutSize') }}</dt><dd>{{ foot.w }}×{{ foot.h }}mm</dd></div>
          </dl>
        </section>

        <section class="lp-section">
          <h3 class="lp-title">{{ t('sheet.title') }}</h3>
          <label class="field-label">{{ t('sheet.mode') }}</label>
          <el-select v-model="store.mode" size="small" class="wide-select mode-select">
            <el-option v-for="m in modes" :key="m.value" :label="m.label" :value="m.value" />
          </el-select>
          <p v-if="store.mode === 'manual'" class="hint">{{ t('modes.manualHint') }}</p>

          <label class="field-label">{{ t('sheet.margin') }}: <span class="tnum">{{ store.marginMm }}mm</span></label>
          <el-slider v-model="store.marginMm" :min="0" :max="15" :step="0.5" />
          <label class="field-label">{{ t('sheet.gap') }}: <span class="tnum">{{ store.gapMm }}mm</span></label>
          <el-slider v-model="store.gapMm" :min="0" :max="12" :step="0.5" />
          <label class="field-label">{{ t('sheet.cutOffset') }}: <span class="tnum">{{ store.cutOffsetMm }}mm</span></label>
          <el-slider v-model="store.cutOffsetMm" :min="0" :max="6" :step="0.1" />
          <p class="hint">{{ t('sheet.cutOffsetHint') }}</p>

          <label class="field-label">{{ t('sheet.guides') }}</label>
          <el-select v-model="store.guideMode" size="small" class="wide-select">
            <el-option :label="t('guides.both')" value="both" />
            <el-option :label="t('guides.cut')" value="cut" />
            <el-option :label="t('guides.visible')" value="visible" />
            <el-option :label="t('guides.none')" value="none" />
          </el-select>
          <p class="hint">
            <span class="legend-dashed">{{ t('sheet.cutLine') }}</span>
            <span class="legend-solid">{{ t('sheet.visibleLine') }}</span>
          </p>
          <div class="switch-row">
            <span>{{ t('sheet.printVisible') }}</span>
            <el-switch v-model="store.printVisibleGuide" size="small" />
          </div>
          <p class="hint">{{ t('sheet.printVisibleHint') }}</p>
          <p class="stats tnum">
            {{ visible.w }}×{{ visible.h }}mm {{ t('formats.visible') }} ·
            {{ grid.perPage }} {{ t('sheet.slotsPerPage') }} ·
            {{ Math.max(pages.length, 1) }} {{ t('sheet.pages') }}
          </p>
          <p class="hint">{{ t('sheet.printTip') }}</p>

          <el-button
            type="danger" plain class="wide reset-btn" :icon="RefreshLeft"
            :disabled="!store.canReset" @click="askResetAll"
          >
            {{ t('actions.resetAll') }}
          </el-button>
        </section>
      </aside>

      <!-- Centro -->
      <div class="center-col">
        <!-- Abas de documento -->
        <div class="doctabs">
          <button
            v-for="tab in docTabs"
            :key="tab.id"
            class="doctab"
            :class="{ active: tab.id === 'sheet' && !editorOpen, editing: tab.editing }"
            :title="tab.label"
          >
            <span v-if="tab.editing" class="tab-dot" />
            {{ tab.label }}
          </button>
          <span class="doctab-stats tnum">
            {{ visible.w }}×{{ visible.h }}mm {{ t('formats.visible') }} ·
            {{ grid.perPage }} {{ t('sheet.slotsPerPage') }} ·
            {{ Math.max(pages.length, 1) }} {{ t('sheet.pages') }}
          </span>
        </div>

        <!-- Mesa / folha -->
        <main class="stage" ref="stageWrap">
          <div v-if="!store.images.length" class="empty-stage">
            <el-icon :size="40"><Picture /></el-icon>
            <p>{{ t('sheet.empty') }}</p>
            <el-button type="primary" :icon="Upload" @click="pickFiles">{{ t('actions.addImages') }}</el-button>
          </div>
          <div v-else class="stage-scroll" :style="{ height: stageHeight + 'px' }">
            <div
              v-for="(page, pi) in pages"
              :key="pi"
              class="sheet-scale-wrap"
              :style="{ width: A4_W_PX * scale + 'px', height: A4_H_PX * scale + 'px', marginBottom: '20px' }"
            >
              <div class="sheet-scale" :style="{ transform: `scale(${scale})` }">
                <SheetPage
                  :page="page" :format="format" :images-by-id="imagesById" :rendered="rendered"
                  :margin-mm="store.marginMm" :gap-mm="store.gapMm" :cut-offset-mm="store.cutOffsetMm"
                  :cut-guide="screenCut" :visible-guide="screenVisible"
                  :cols="grid.cols"
                />
              </div>
            </div>
          </div>
        </main>
      </div>

      <!-- Dock direita -->
      <aside v-if="!dockCollapsed" class="dock">
        <div class="dock-head">
          <span class="dock-title">{{ t('images.title') }} <span class="tnum">({{ store.images.length }})</span></span>
          <el-button text size="small" class="dock-collapse" :title="t('dock.collapse')" @click="dockCollapsed = true">
            <el-icon><DArrowRight /></el-icon>
          </el-button>
        </div>
        <div class="dock-body">
          <section class="dock-pane">
            <el-button type="primary" size="small" class="wide" :icon="Upload" @click="pickFiles">
              {{ t('actions.addImages') }}
            </el-button>
            <div class="image-list">
              <article
                v-for="img in store.images" :key="img.id"
                class="image-card"
                :class="{ selected: store.selectedImageId === img.id }"
                @click="store.selectedImageId = img.id"
                @dblclick="openEditor(img)"
              >
                <img :src="img.url" :alt="img.name" class="thumb" />
                <span class="image-main">
                  <span class="image-top">
                    <span class="image-info">
                      <strong :title="img.name">{{ img.name }}</strong>
                      <small v-if="store.mode === 'fill-single' && store.selectedImageId === img.id" class="sel-tag">
                        {{ t('images.selectedForFill') }}
                      </small>
                    </span>
                    <span class="image-actions">
                      <el-button text type="primary" size="small" :icon="EditPen" :title="t('actions.edit')" @click.stop="openEditor(img)" />
                      <el-button text type="danger" size="small" :icon="Delete" :title="t('actions.remove')" @click.stop="store.removeImage(img.id)" />
                    </span>
                  </span>
                  <label class="copies-label" @click.stop>
                    <span>{{ t('images.copies') }}</span>
                    <el-input-number
                      v-model="img.copies" :min="0" :max="999" size="small"
                      controls-position="right" class="copies-input"
                      @change="img.copiesAuto = false"
                    />
                  </label>
                </span>
              </article>
              <p v-if="!store.images.length" class="hint">{{ t('sheet.empty') }}</p>
            </div>
            <p class="hint copies-hint">
              {{ store.mode === 'manual' ? t('images.copiesHintManual') : t('images.copiesHint') }}
            </p>
          </section>
        </div>
      </aside>

      <aside v-else class="dock-rail">
        <el-tooltip :content="t('dock.expand')" placement="left">
          <el-button text size="small" @click="dockCollapsed = false">
            <el-icon><DArrowLeft /></el-icon>
          </el-button>
        </el-tooltip>
      </aside>
    </div>

    <EditorModal v-model="editorOpen" :image="editingImage" :format="format" :cut-offset-mm="store.cutOffsetMm" />
  </div>

  <!-- Folha de impressão: tamanho real em mm (RF10/RNF05) -->
  <div id="print-root">
    <SheetPage
      v-for="(page, pi) in pages"
      :key="pi"
      :page="page" :format="format" :images-by-id="imagesById" :rendered="rendered"
      :margin-mm="store.marginMm" :gap-mm="store.gapMm" :cut-offset-mm="store.cutOffsetMm"
      :cut-guide="printCut" :visible-guide="printVisible" print-mode
      :cols="grid.cols"
    />
  </div>

  <el-dialog v-model="formatDialog" :title="editingFormatId ? t('formats.editFormat') : t('formats.newFormat')" width="440px">
    <el-form label-position="top">
      <el-form-item :label="t('formats.name')">
        <el-input v-model="fmtForm.name" />
      </el-form-item>
      <el-form-item :label="t('formats.type')">
        <el-radio-group v-model="fmtForm.kind">
          <el-radio-button value="round">{{ t('formats.round') }}</el-radio-button>
          <el-radio-button value="rect">{{ t('formats.rect') }}</el-radio-button>
        </el-radio-group>
      </el-form-item>
      <el-form-item v-if="fmtForm.kind === 'round'" :label="t('formats.diameter')">
        <el-input-number v-model="fmtForm.diameterMm" :min="10" :max="300" />
      </el-form-item>
      <template v-else>
        <el-form-item :label="t('formats.width')"><el-input-number v-model="fmtForm.widthMm" :min="10" :max="300" /></el-form-item>
        <el-form-item :label="t('formats.height')"><el-input-number v-model="fmtForm.heightMm" :min="10" :max="300" /></el-form-item>
      </template>
      <el-form-item :label="t('formats.bleed')">
        <el-input-number v-model="fmtForm.bleedMm" :min="0" :max="15" :step="0.5" />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="formatDialog = false">{{ t('actions.cancel') }}</el-button>
      <el-button type="primary" @click="saveFormat">{{ t('actions.save') }}</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.app-shell { height: 100%; display: flex; flex-direction: column; background: var(--app-bg); color: var(--text); }
.hidden-input { display: none; }

/* Top bar fina */
.topbar {
  height: 34px; flex: none;
  display: flex; justify-content: space-between; align-items: center;
  padding: 0 10px; background: var(--toolbar-bg);
  border-bottom: 1px solid var(--border-ext);
}
.brand { display: flex; gap: 8px; align-items: center; }
.logo {
  width: 24px; height: 24px; border-radius: 3px;
  background: var(--accent); color: #fff;
  display: flex; align-items: center; justify-content: center;
}
.brand-name { font-size: 14px; font-weight: 600; letter-spacing: .2px; }
.topbar-actions { display: flex; gap: 8px; align-items: center; }
.locale-select { width: 126px; }

/* Bancada: painel esquerdo + centro + dock */
.workbench {
  flex: 1; display: flex; min-height: 0; position: relative;
  background: var(--app-bg);
}
.drop-overlay {
  position: absolute; inset: 6px; z-index: 20;
  border: 2px dashed var(--accent); border-radius: 4px;
  background: rgba(59, 130, 246, .12);
  display: flex; flex-direction: column; gap: 6px;
  align-items: center; justify-content: center;
  font-size: 18px; font-weight: 600; color: #cfe4ff;
  pointer-events: none;
}

/* Painel esquerdo */
.left-panel {
  width: 274px; flex: none;
  background: var(--panel-bg);
  border-right: 1px solid var(--border-ext);
  overflow-y: auto; padding: 12px;
}
.lp-section { padding: 2px 0 14px; border-bottom: 1px solid var(--border-int); margin-bottom: 12px; }
.lp-section:last-child { border-bottom: none; margin-bottom: 0; padding-bottom: 2px; }
.lp-title {
  font-size: 11px; letter-spacing: .8px; text-transform: uppercase;
  color: var(--text-faint); margin: 2px 0 10px; font-weight: 700;
}
.field-label { display: block; font-size: 12px; font-weight: 600; margin: 12px 0 5px; color: var(--text-dim); }
.lp-section .field-label:first-of-type { margin-top: 0; }
.hint { font-size: 12px; color: var(--text-faint); margin: 6px 0; }
.reset-btn { margin-top: 14px; }
.wide { width: 100%; }
.wide-select { width: 100%; }
.switch-row { display: flex; justify-content: space-between; align-items: center; margin: 12px 0 4px; font-size: 13px; }
.stats { font-size: 12px; color: var(--text-dim); background: var(--toolbar-bg); border: 1px solid var(--border-int); border-radius: 3px; padding: 7px 9px; margin: 12px 0 6px; }
.legend-dashed { display: block; width: fit-content; border-bottom: 2px dashed #8a93a6; padding-bottom: 1px; margin: 2px 0; }
.legend-solid { display: block; width: fit-content; border-bottom: 2px solid #5b6478; padding-bottom: 1px; margin: 2px 0; }

/* Formatos */
.format-row { display: flex; gap: 6px; }
.format-select { flex: 1; min-width: 0; }
.format-custom-actions { display: flex; gap: 4px; margin-top: 4px; }
.format-info { margin: 12px 0 0; font-size: 12.5px; }
.format-info > div { display: flex; justify-content: space-between; padding: 5px 0; border-bottom: 1px solid var(--border-int); }
.format-info dt { color: var(--text-dim); }
.format-info dd { margin: 0; color: var(--text); }

/* Centro */
.center-col { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.doctabs {
  height: 30px; flex: none;
  display: flex; align-items: flex-end; gap: 2px;
  padding: 0 8px; background: var(--toolbar-bg);
  border-bottom: 1px solid var(--border-ext);
  overflow: hidden;
}
.doctab {
  height: 26px; padding: 0 12px; margin-bottom: 3px;
  background: transparent; border: 1px solid transparent; border-bottom: none;
  border-radius: 3px 3px 0 0; color: var(--text-dim);
  font: inherit; font-size: 12.5px; cursor: default;
  display: flex; align-items: center; gap: 6px;
  max-width: 220px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
}
.doctab.active, .doctab.editing {
  background: var(--workspace-bg); color: var(--text);
  border-color: var(--border-ext);
  box-shadow: inset 0 2px 0 var(--accent);
}
.tab-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--accent); flex: none; }
.doctab-stats { margin-left: auto; font-size: 11.5px; color: var(--text-faint); padding-bottom: 7px; white-space: nowrap; }

.stage {
  flex: 1; min-height: 0; overflow: auto; min-width: 0;
  background: var(--workspace-bg);
  padding: 20px;
}
.empty-stage {
  height: 100%; min-height: 360px;
  border: 1px dashed var(--border-int); border-radius: 4px;
  display: flex; flex-direction: column; gap: 10px;
  align-items: center; justify-content: center; color: var(--text-dim); text-align: center;
}
.stage-scroll { position: relative; }
.sheet-scale-wrap { margin: 0 auto; box-shadow: 0 2px 12px rgba(0, 0, 0, .5); background: #fff; }
.sheet-scale { transform-origin: top left; width: 210mm; height: 297mm; }

/* Dock direita (imagens) */
.dock {
  width: 290px; flex: none;
  background: var(--panel-bg);
  border-left: 1px solid var(--border-ext);
  display: flex; flex-direction: column; min-height: 0;
}
.dock-rail {
  width: 28px; flex: none;
  background: var(--panel-bg);
  border-left: 1px solid var(--border-ext);
  display: flex; justify-content: center; padding-top: 6px;
}
.dock-head {
  height: 32px; flex: none; display: flex; align-items: center;
  padding: 0 6px 0 12px; background: var(--toolbar-bg);
  border-bottom: 1px solid var(--border-ext);
}
.dock-title { font-size: 12.5px; font-weight: 600; color: var(--text); }
.dock-collapse { margin-left: auto; color: var(--text-dim); }
.dock-body { flex: 1; overflow-y: auto; min-height: 0; }
.dock-pane { padding: 12px; }

/* Imagens (linhas compactas, sem cartões) */
.image-list { display: flex; flex-direction: column; margin-top: 8px; }
.image-card {
  display: flex; align-items: center; gap: 8px;
  padding: 6px 8px; cursor: pointer;
  border-left: 2px solid transparent;
  border-bottom: 1px solid var(--border-int);
}
.image-card:hover { background: #2a2e35; }
.image-card.selected { border-left-color: var(--accent); background: var(--toolbar-bg); }
.thumb { width: 40px; height: 40px; object-fit: cover; border-radius: 2px; flex: none; background: #191b1e; }
.image-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.image-top { display: flex; align-items: center; gap: 6px; min-width: 0; }
.image-info { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.image-info strong { font-size: 12.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sel-tag { color: var(--accent); font-size: 11px; font-weight: 700; }
.copies-label { display: flex; align-items: center; gap: 5px; font-size: 12px; color: var(--text-dim); }
.copies-input { width: 86px; }
.image-actions { display: flex; flex: none; }
.image-actions .el-button { width: 24px; height: 24px; min-height: 24px; padding: 0; }
.copies-hint { margin-top: 10px; }
</style>
