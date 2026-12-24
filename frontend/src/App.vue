<script setup>
import {computed, onMounted, onUnmounted, ref} from 'vue'
import Toolbar from 'primevue/toolbar'
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import Splitter from 'primevue/splitter'
import SplitterPanel from 'primevue/splitterpanel'
import Toast from 'primevue/toast'
import {useToast} from 'primevue/usetoast'
import ConfirmDialog from 'primevue/confirmdialog'
import {useConfirm} from 'primevue/useconfirm'
import TilesetPalette from './components/TilesetPalette.vue'
import MapCanvas from './components/MapCanvas.vue'
import LayersPanel from './components/LayersPanel.vue'
import PropertiesPanel from './components/PropertiesPanel.vue'
import NewMapDialog from './components/NewMapDialog.vue'
import MapPropertiesDialog from './components/MapPropertiesDialog.vue'
import DocumentTabs from './components/DocumentTabs.vue'
import {
  editor,
  activeLayer,
  activeTileset,
  openMapFromDisk,
  saveMapToDisk,
  saveAllDocuments,
  switchToDocument,
  closeDocument,
  listDocuments,
  undo,
  redo,
  canUndo,
  canRedo,
  removeSelectedObject,
  zoomIn,
  zoomOut,
  resetZoom,
  applyAutoMap,
  copySelection,
  pasteClipboardAtSelection,
  toggleLayerOffsetMode,
  toggleFlipH,
  toggleFlipV,
  rotatePaintCW,
  rotatePaintCCW,
} from './store/editor'

const toast = useToast()
const confirm = useConfirm()
const showNewMapDialog = ref(false)
const showMapPropertiesDialog = ref(false)

const tileToolOptions = [
  {value: 'stamp', icon: 'pi pi-pencil', title: 'Pincel'},
  {value: 'eraser', icon: 'pi pi-eraser', title: 'Borrador'},
  {value: 'bucket', icon: 'pi pi-palette', title: 'Balde de relleno'},
  {value: 'rectfill', icon: 'pi pi-stop', title: 'Relleno rectangular (arrastrar)'},
  {value: 'select', icon: 'pi pi-expand', title: 'Seleccionar (arrastrar) / click para pegar (Ctrl+C, Ctrl+V)'},
  {value: 'magicwand', icon: 'pi pi-bullseye', title: 'Varita mágica: selecciona los tiles iguales conectados'},
  {value: 'selectsame', icon: 'pi pi-filter', title: 'Seleccionar todos los tiles iguales del mapa'},
  {value: 'terrain', icon: 'pi pi-th-large', title: 'Pintar terreno (Terrain Set del tileset activo)'},
]
const objectToolOptions = [
  {value: 'select', icon: 'pi pi-arrows-alt', title: 'Seleccionar / mover'},
  {value: 'rect', icon: 'pi pi-stop', title: 'Rectángulo'},
  {value: 'ellipse', icon: 'pi pi-circle', title: 'Elipse'},
  {value: 'point', icon: 'pi pi-map-marker', title: 'Punto'},
  {value: 'text', icon: 'pi pi-align-left', title: 'Texto'},
  {value: 'tileobject', icon: 'pi pi-images', title: 'Objeto-tile: pone el tile elegido en la paleta como un objeto libre'},
]

const isObjectLayerActive = computed(() => activeLayer()?.type === 'objectgroup')
// La herramienta de terreno solo aparece si el tileset activo ya tiene algún
// Terrain Set definido -- mostrarla sin ninguno sería una herramienta que
// nunca puede hacer nada todavía.
const toolOptions = computed(() => {
  if (isObjectLayerActive.value) return objectToolOptions
  const hasWangSets = activeTileset()?.tileset?.wangsets?.length > 0
  return hasWangSets ? tileToolOptions : tileToolOptions.filter((o) => o.value !== 'terrain')
})
// La orientación (voltear/rotar) solo tiene sentido con una herramienta que
// de verdad estampe el tile elegido en la paleta: pincel/balde/relleno en
// capas de tiles, u "objeto-tile" en capas de objetos -- el resto (borrador,
// selección, varita, mover/dibujar formas) la ignora por completo.
const showOrientationTools = computed(() => {
  if (!editor.mapData) return false
  if (isObjectLayerActive.value) return editor.objectTool === 'tileobject'
  return ['stamp', 'bucket', 'rectfill'].includes(editor.tool)
})
const activeTool = computed({
  get: () => (isObjectLayerActive.value ? editor.objectTool : editor.tool),
  set: (value) => {
    if (isObjectLayerActive.value) editor.objectTool = value
    else editor.tool = value
  },
})

function notifyError(e) {
  toast.add({severity: 'error', summary: 'Error', detail: String(e), life: 6000})
}

async function onOpen() {
  try {
    const opened = await openMapFromDisk()
    if (opened) toast.add({severity: 'success', summary: 'Mapa abierto', life: 2000})
  } catch (e) {
    notifyError(e)
  }
}

async function onSave() {
  try {
    const saved = await saveMapToDisk()
    if (saved) toast.add({severity: 'success', summary: 'Mapa guardado', life: 2000})
    return saved
  } catch (e) {
    notifyError(e)
    return false
  }
}

async function onSaveAll() {
  try {
    const {saved, skipped} = await saveAllDocuments()
    const parts = []
    if (saved) parts.push(`${saved} guardado(s)`)
    if (skipped) parts.push(`${skipped} nunca guardado(s) (guardalos a mano una vez)`)
    if (parts.length) {
      toast.add({severity: saved ? 'success' : 'warn', summary: 'Guardar todo', detail: parts.join(', '), life: 4000})
    }
  } catch (e) {
    notifyError(e)
  }
}

// requestCloseDocument es lo único que de verdad cierra una pestaña: lo usan
// tanto el botón "×" de DocumentTabs.vue como Ctrl+W. Si el documento no
// tiene cambios sin guardar, cierra directo; si tiene, pide confirmación de
// 3 vías -- Guardar/Descartar en los botones del diálogo, Cancelar es
// cerrar el diálogo sin elegir (la X de la esquina o Escape), que no dispara
// ni accept ni reject, así que no hace falta manejarlo a mano.
function requestCloseDocument(index) {
  const doc = listDocuments().find((d) => d.index === index)
  if (!doc) return
  if (!doc.dirty) {
    closeDocument(index)
    return
  }
  const name = doc.path ? doc.path.split('/').pop() : 'Mapa sin título'
  confirm.require({
    header: 'Cambios sin guardar',
    message: `"${name}" tiene cambios sin guardar. ¿Qué querés hacer?`,
    acceptLabel: 'Guardar',
    rejectLabel: 'Descartar',
    accept: async () => {
      switchToDocument(index)
      const saved = await onSave()
      if (saved) closeDocument(index)
    },
    reject: () => closeDocument(index),
  })
}

async function onAutoMap() {
  try {
    const rulesApplied = await applyAutoMap()
    if (rulesApplied === null) return
    if (rulesApplied === 0) {
      toast.add({severity: 'warn', summary: 'Auto-mapeo', detail: 'Ninguna regla matcheó en el mapa', life: 4000})
    } else {
      toast.add({severity: 'success', summary: 'Auto-mapeo', detail: `${rulesApplied} regla(s) aplicadas`, life: 3000})
    }
  } catch (e) {
    notifyError(e)
  }
}

function isEditingText(ev) {
  const tag = ev.target?.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA'
}

function onKeydown(ev) {
  const ctrlOrCmd = ev.ctrlKey || ev.metaKey
  if (ctrlOrCmd && ev.key.toLowerCase() === 'z') {
    ev.preventDefault()
    if (ev.shiftKey) redo()
    else undo()
    return
  }
  if (ctrlOrCmd && ev.key.toLowerCase() === 'w') {
    ev.preventDefault()
    if (editor.activeDocumentIndex >= 0) requestCloseDocument(editor.activeDocumentIndex)
    return
  }
  if (ctrlOrCmd && ev.key === 'Tab') {
    ev.preventDefault()
    const count = editor.documents.length
    if (count < 2) return
    const direction = ev.shiftKey ? -1 : 1
    switchToDocument((editor.activeDocumentIndex + direction + count) % count)
    return
  }
  if (ev.key === 'Delete' && !isEditingText(ev) && editor.selectedObjectIndex !== null && !activeLayer()?.locked) {
    ev.preventDefault()
    removeSelectedObject()
    return
  }
  if (ctrlOrCmd && !isEditingText(ev) && ev.key.toLowerCase() === 'c') {
    ev.preventDefault()
    copySelection()
    return
  }
  if (ctrlOrCmd && !isEditingText(ev) && ev.key.toLowerCase() === 'v' && !activeLayer()?.locked) {
    ev.preventDefault()
    pasteClipboardAtSelection()
    return
  }
  if (ctrlOrCmd && (ev.key === '=' || ev.key === '+')) {
    ev.preventDefault()
    zoomIn()
  } else if (ctrlOrCmd && ev.key === '-') {
    ev.preventDefault()
    zoomOut()
  } else if (ctrlOrCmd && ev.key === '0') {
    ev.preventDefault()
    resetZoom()
  }
}

// Frena el zoom nativo de la ventana (Ctrl+rueda) en toda la app, no solo
// donde ya hay zoom propio: ese zoom de página escala la imagen ya
// renderizada (se ve borroso, como ampliar una foto) en vez de redibujar el
// pixel art más grande, que es justo lo que se quiere evitar.
function preventNativeZoom(ev) {
  if (ev.ctrlKey) ev.preventDefault()
}

// El menú contextual del navegador (Recargar/Inspeccionar) no sirve de nada
// acá; el click derecho se usa en el canvas como gotero (ver MapCanvas.vue).
function preventNativeContextMenu(ev) {
  ev.preventDefault()
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('wheel', preventNativeZoom, {passive: false})
  window.addEventListener('contextmenu', preventNativeContextMenu)
})
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('wheel', preventNativeZoom)
  window.removeEventListener('contextmenu', preventNativeContextMenu)
})
</script>

<template>
  <div class="shell">
    <Toolbar class="toolbar">
      <template #start>
        <img class="logo" src="./assets/icon.svg" alt="Tilesmith"/>
        <span class="title">Tilesmith</span>
      </template>
      <template #center>
        <SelectButton
            v-model="activeTool"
            :options="toolOptions"
            optionValue="value"
            :allowEmpty="false"
            :disabled="!editor.mapData"
        >
          <template #option="{option}">
            <i :class="option.icon" :title="option.title"></i>
          </template>
        </SelectButton>
        <span v-if="showOrientationTools" class="flip-group">
          <Button text size="small" :class="{active: editor.paintFlipH}" title="Voltear horizontal" @click="toggleFlipH">↔</Button>
          <Button text size="small" :class="{active: editor.paintFlipV}" title="Voltear vertical" @click="toggleFlipV">↕</Button>
          <Button text size="small" title="Rotar 90° antihorario" @click="rotatePaintCCW">↺</Button>
          <Button text size="small" title="Rotar 90° horario" @click="rotatePaintCW">↻</Button>
        </span>
        <Button icon="pi pi-undo" text :disabled="!canUndo()" title="Deshacer (Ctrl+Z)" @click="undo"/>
        <Button icon="pi pi-replay" text :disabled="!canRedo()" title="Rehacer (Ctrl+Shift+Z)" @click="redo"/>
        <Button icon="pi pi-directions" :text="!editor.layerOffsetMode" :disabled="!editor.mapData"
                title="Desplazar la capa activa (arrastrar en el mapa)" @click="toggleLayerOffsetMode"/>
        <span class="zoom-group">
          <Button icon="pi pi-search-minus" text :disabled="!editor.mapData" title="Alejar (Ctrl+-)" @click="zoomOut"/>
          <Button text size="small" :disabled="!editor.mapData" title="Restablecer zoom (Ctrl+0)" @click="resetZoom">
            {{ Math.round(editor.zoom * 100) }}%
          </Button>
          <Button icon="pi pi-search-plus" text :disabled="!editor.mapData" title="Acercar (Ctrl++, o Ctrl+rueda)" @click="zoomIn"/>
        </span>
      </template>
      <template #end>
        <Button label="Auto-mapear" icon="pi pi-sparkles" text :disabled="!editor.mapData"
                title="Aplicar un mapa de reglas de auto-mapeo sobre este mapa" @click="onAutoMap"/>
        <Button icon="pi pi-map" text :disabled="!editor.mapData" title="Propiedades del mapa"
                @click="showMapPropertiesDialog = true"/>
        <Button label="Nuevo mapa" icon="pi pi-plus" text @click="showNewMapDialog = true"/>
        <Button label="Abrir" icon="pi pi-folder-open" text @click="onOpen"/>
        <Button label="Guardar" icon="pi pi-save" text :disabled="!editor.mapData" @click="onSave"/>
        <Button label="Guardar todo" icon="pi pi-save" text :disabled="editor.documents.length < 2" @click="onSaveAll"/>
      </template>
    </Toolbar>

    <DocumentTabs @close="requestCloseDocument"/>

    <Splitter class="body">
      <SplitterPanel :size="65" :minSize="35">
        <MapCanvas/>
      </SplitterPanel>
      <SplitterPanel :size="35" :minSize="20">
        <Splitter layout="vertical" class="sidebar">
          <SplitterPanel :size="35" :minSize="15">
            <TilesetPalette/>
          </SplitterPanel>
          <SplitterPanel :size="30" :minSize="15">
            <LayersPanel/>
          </SplitterPanel>
          <SplitterPanel :size="35" :minSize="15">
            <PropertiesPanel/>
          </SplitterPanel>
        </Splitter>
      </SplitterPanel>
    </Splitter>

    <NewMapDialog v-model:visible="showNewMapDialog"/>
    <MapPropertiesDialog v-model:visible="showMapPropertiesDialog"/>
    <Toast position="bottom-right"/>
    <ConfirmDialog/>
  </div>
</template>

<style scoped>
.shell {
  display: flex;
  flex-direction: column;
  height: 100vh;
}

.toolbar {
  border-radius: 0;
  flex-shrink: 0;
}

.logo {
  width: 28px;
  height: 28px;
  vertical-align: middle;
  margin-right: 0.5rem;
}

.title {
  font-weight: 700;
  font-size: 1.1rem;
  vertical-align: middle;
}

.zoom-group {
  display: inline-flex;
  align-items: center;
  gap: 0.1rem;
  margin-left: 0.25rem;
}

.zoom-group .p-button {
  min-width: 2.5rem;
}

.flip-group {
  display: inline-flex;
  align-items: center;
  gap: 0.1rem;
  margin-right: 0.25rem;
}

.flip-group .p-button {
  min-width: 2.25rem;
  font-size: 1.05rem;
}

.flip-group .p-button.active {
  background: var(--p-primary-color, #6366f1);
  color: var(--p-primary-contrast-color, #fff);
}

.body {
  flex: 1;
  min-height: 0;
  border: none;
}

.sidebar {
  height: 100%;
  border: none;
}
</style>
