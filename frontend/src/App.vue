<script setup>
import {computed, onMounted, onUnmounted, ref, watch} from 'vue'
import {usePrimeVue} from 'primevue/config'
import Toolbar from 'primevue/toolbar'
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import SplitButton from 'primevue/splitbutton'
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
import SettingsDialog from './components/SettingsDialog.vue'
import DocumentTabs from './components/DocumentTabs.vue'
import {strings, locale} from './strings'
import {primeLocales} from './i18n/primevue-locale'
import {
  editor,
  activeLayer,
  activeTileset,
  openMapFromDisk,
  openExistingProject,
  saveMapToDisk,
  saveMapAs,
  saveAllDocuments,
  switchToDocument,
  closeDocument,
  listDocuments,
  undo,
  redo,
  canUndo,
  canRedo,
  removeSelectedObject,
  removeCollisionShape,
  removeMapCollisionObject,
  zoomIn,
  zoomOut,
  resetZoom,
  applyAutoMap,
  copySelection,
  cutSelection,
  clearSelection,
  pasteClipboardAtSelection,
  toggleLayerOffsetMode,
  toggleSnapToGrid,
  toggleShowCollisions,
  toggleFlipH,
  toggleFlipV,
  rotatePaintCW,
  rotatePaintCCW,
} from './store/editor'

const toast = useToast()
const confirm = useConfirm()
const primevue = usePrimeVue()
// El idioma de los textos propios de PrimeVue (ej. el "No available options"
// del Tree de LayersPanel cuando no hay mapa) se sincroniza con el de la app;
// immediate para que tambien aplique el idioma ya cargado al montar (ver
// store/settings.js).
watch(locale, (code) => {
  primevue.config.locale = primeLocales[code] || primeLocales.en
}, {immediate: true})
const showNewMapDialog = ref(false)
const showMapPropertiesDialog = ref(false)
const showSettingsDialog = ref(false)

// Tamaños del sidebar vertical (Tileset/Capas/Propiedades) segun cuales estan
// colapsados. El Splitter de PrimeVue solo lee su prop :size AL MONTARSE (el
// tamaño en vivo vive en un estado interno propio que el arrastre del usuario
// actualiza, no el prop) -- por eso el panel colapsado no alcanza con
// achicarse el solo, hace falta recrear el Splitter con tamaños nuevos para
// que los otros 2 realmente CREZCAN y ocupen el espacio liberado. sidebarKey
// cambia con cada combinacion distinta de colapsados, forzando ese remount
// (se pierde el ajuste manual de arrastre que hubiera hecho el usuario en ese
// momento -- aceptable, colapsar/expandir ya es un cambio grande de layout).
const SIDEBAR_COLLAPSED_SIZE = 6 // % -- apenas lo que ocupa la franja de encabezado
const SIDEBAR_WEIGHTS = {palette: 35, layers: 30, properties: 35} // los tamaños de siempre, expandido
const SIDEBAR_PANELS = ['palette', 'layers', 'properties']
const sidebarSizes = computed(() => {
  const collapsed = SIDEBAR_PANELS.filter((n) => editor.panelsCollapsed[n])
  const expanded = SIDEBAR_PANELS.filter((n) => !editor.panelsCollapsed[n])
  if (!expanded.length) return SIDEBAR_PANELS.map(() => 100 / 3) // caso raro: los 3 colapsados
  const remaining = 100 - collapsed.length * SIDEBAR_COLLAPSED_SIZE
  const weightSum = expanded.reduce((sum, n) => sum + SIDEBAR_WEIGHTS[n], 0)
  return SIDEBAR_PANELS.map((n) => (editor.panelsCollapsed[n] ? SIDEBAR_COLLAPSED_SIZE : (SIDEBAR_WEIGHTS[n] / weightSum) * remaining))
})
const sidebarKey = computed(() => JSON.stringify(editor.panelsCollapsed))

const tileToolOptions = [
  {value: 'stamp', icon: 'pi pi-pencil', title: strings.app.tools.stamp},
  {value: 'eraser', icon: 'pi pi-eraser', title: strings.app.tools.eraser},
  {value: 'bucket', icon: 'pi pi-palette', title: strings.app.tools.bucket},
  {value: 'rectfill', icon: 'pi pi-stop', title: strings.app.tools.rectfill},
  {value: 'select', icon: 'pi pi-expand', title: strings.app.tools.select},
  {value: 'magicwand', icon: 'pi pi-bullseye', title: strings.app.tools.magicwand},
  {value: 'selectsame', icon: 'pi pi-filter', title: strings.app.tools.selectsame},
  {value: 'terrain', icon: 'pi pi-th-large', title: strings.app.tools.terrain},
]
const objectToolOptions = [
  {value: 'select', icon: 'pi pi-arrows-alt', title: strings.app.objectTools.select},
  {value: 'rect', icon: 'pi pi-stop', title: strings.app.objectTools.rect},
  {value: 'ellipse', icon: 'pi pi-circle', title: strings.app.objectTools.ellipse},
  {value: 'point', icon: 'pi pi-map-marker', title: strings.app.objectTools.point},
  {value: 'text', icon: 'pi pi-align-left', title: strings.app.objectTools.text},
  {value: 'tileobject', icon: 'pi pi-images', title: strings.app.objectTools.tileobject},
]
// Mismos iconos que objectToolOptions (select/rect/ellipse/point): es la
// misma idea de dibujar formas, solo que estas se guardan en el tile del
// tileset (ver tile-metadata.js) en vez de sueltas en la capa. Reusa los
// textos ya escritos para el dialogo de colision por tile -- misma
// herramienta conceptual, ahora tambien disponible directo en el mapa.
const collisionToolOptions = [
  {value: 'select', icon: 'pi pi-arrows-alt', title: strings.tileCollisionDialog.tools.select},
  {value: 'rect', icon: 'pi pi-stop', title: strings.tileCollisionDialog.tools.rect},
  {value: 'ellipse', icon: 'pi pi-circle', title: strings.tileCollisionDialog.tools.ellipse},
  {value: 'point', icon: 'pi pi-map-marker', title: strings.tileCollisionDialog.tools.point},
]

const isObjectLayerActive = computed(() => activeLayer()?.type === 'objectgroup')
// La herramienta de terreno solo aparece si el tileset activo ya tiene algun
// Terrain Set definido -- mostrarla sin ninguno seria una herramienta que
// nunca puede hacer nada todavia.
const toolOptions = computed(() => {
  // Prioridad maxima: con el escudo de colisiones prendido (editor.showCollisions,
  // ver MapCanvas.vue), el selector de herramientas pasa a ser el de colision
  // sin importar que tipo de capa este activa -- apagarlo vuelve todo a la
  // normalidad sin tocar nada mas.
  if (editor.showCollisions) return collisionToolOptions
  if (isObjectLayerActive.value) return objectToolOptions
  const hasWangSets = activeTileset()?.tileset?.wangsets?.length > 0
  return hasWangSets ? tileToolOptions : tileToolOptions.filter((o) => o.value !== 'terrain')
})
// La orientacion (voltear/rotar) solo tiene sentido con una herramienta que
// de verdad estampe el tile elegido en la paleta: pincel/balde/relleno en
// capas de tiles, u "objeto-tile" en capas de objetos -- el resto (borrador,
// seleccion, varita, mover/dibujar formas, y las de colision) la ignora por
// completo.
const showOrientationTools = computed(() => {
  if (!editor.mapData || editor.showCollisions) return false
  if (isObjectLayerActive.value) return editor.objectTool === 'tileobject'
  return ['stamp', 'bucket', 'rectfill'].includes(editor.tool)
})
const activeTool = computed({
  get: () => {
    if (editor.showCollisions) return editor.collisionTool
    return isObjectLayerActive.value ? editor.objectTool : editor.tool
  },
  set: (value) => {
    if (editor.showCollisions) editor.collisionTool = value
    else if (isObjectLayerActive.value) editor.objectTool = value
    else editor.tool = value
  },
})

function notifyError(e) {
  toast.add({severity: 'error', summary: strings.app.error, detail: String(e), life: 6000})
}

async function onOpen() {
  try {
    const opened = await openMapFromDisk()
    if (opened) toast.add({severity: 'success', summary: strings.app.mapOpened, life: 2000})
  } catch (e) {
    notifyError(e)
  }
}

async function onOpenProject() {
  try {
    await openExistingProject()
  } catch (e) {
    notifyError(e)
  }
}

// "Nuevo" quedo como un solo boton: el propio NewMapDialog pregunta si lo
// que se quiere es un proyecto (por defecto) o un mapa suelto, asi que ya no
// hace falta un SplitButton con esa eleccion aparte en la toolbar.
//
// "Abrir" si sigue siendo un SplitButton: la accion principal ahora es
// abrir-como-proyecto (onOpenProject, ver openExistingProject en
// projects.js) -- un solo dialogo de archivo que acepta tanto tilesmith.json
// como cualquiera de los mapas del proyecto. El desplegable deja la opcion
// explicita de abrir un mapa SUELTO, ignorando cualquier proyecto del que
// pueda formar parte (ver openMapFromDisk).
// computed (no un array plano) para que el texto siga al idioma elegido en
// Configuracion incluso despues de montar la toolbar una sola vez al
// arrancar la app.
const openMenuItems = computed(() => [{label: strings.app.openLooseMap, icon: 'pi pi-file', command: onOpen}])

async function onSave() {
  try {
    const saved = await saveMapToDisk()
    if (saved) toast.add({severity: 'success', summary: strings.app.mapSaved, life: 2000})
    return saved
  } catch (e) {
    notifyError(e)
    return false
  }
}

async function onSaveAs() {
  try {
    const saved = await saveMapAs()
    if (saved) toast.add({severity: 'success', summary: strings.app.mapSaved, life: 2000})
  } catch (e) {
    notifyError(e)
  }
}

async function onSaveAll() {
  try {
    const {saved, skipped} = await saveAllDocuments()
    const parts = []
    if (saved) parts.push(strings.app.saveAllSummary(saved))
    if (skipped) parts.push(strings.app.saveAllSkipped(skipped))
    if (parts.length) {
      toast.add({severity: saved ? 'success' : 'warn', summary: strings.app.saveAll, detail: parts.join(', '), life: 4000})
    }
  } catch (e) {
    notifyError(e)
  }
}

// requestCloseDocument es lo unico que de verdad cierra una pestaña: lo usan
// tanto el boton "×" de DocumentTabs.vue como Ctrl+W. Si el documento no
// tiene cambios sin guardar, cierra directo; si tiene, pide confirmacion de
// 3 vias -- Guardar/Descartar en los botones del dialogo, Cancelar es
// cerrar el dialogo sin elegir (la X de la esquina o Escape), que no dispara
// ni accept ni reject, asi que no hace falta manejarlo a mano.
function requestCloseDocument(index) {
  const doc = listDocuments().find((d) => d.index === index)
  if (!doc) return
  if (!doc.dirty) {
    closeDocument(index)
    return
  }
  const name = doc.path ? doc.path.split('/').pop() : strings.app.untitledMap
  confirm.require({
    header: strings.app.unsavedChangesHeader,
    message: strings.app.unsavedChangesMessage(name),
    acceptLabel: strings.app.saveLabel,
    rejectLabel: strings.app.discardLabel,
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
      toast.add({severity: 'warn', summary: strings.app.autoMapHeader, detail: strings.app.autoMapNoRules, life: 4000})
    } else {
      toast.add({severity: 'success', summary: strings.app.autoMapHeader, detail: strings.app.autoMapApplied(rulesApplied), life: 3000})
    }
  } catch (e) {
    notifyError(e)
  }
}

function isEditingText(ev) {
  const tag = ev.target?.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA'
}

// Borra la forma de colision seleccionada en el mapa (tecla Delete o el
// boton de basura de la toolbar, ver mas abajo). A diferencia de borrar un
// objeto suelto, esto NO depende de activeLayer().locked: la colision vive
// en el tile (ver comentario grande de visibleTileLayers en MapCanvas.vue),
// no en la capa activa, asi que bloquearlo por el lock de una capa que ni
// siquiera es la dueña del tile seria el mismo bug que ya se arreglo para
// seleccionar/arrastrar formas en el mapa.
function deleteSelectedCollisionShape() {
  if (editor.selectedMapCollisionIndex !== null) {
    removeMapCollisionObject(editor.selectedMapCollisionIndex)
    editor.selectedMapCollisionIndex = null
    return
  }
  if (!editor.selectedCollisionShape) return
  const {tilesetIndex, localId, shapeIndex} = editor.selectedCollisionShape
  removeCollisionShape(tilesetIndex, localId, shapeIndex)
  editor.selectedCollisionShape = null
}

function onKeydown(ev) {
  const ctrlOrCmd = ev.ctrlKey || ev.metaKey
  if (ctrlOrCmd && ev.key.toLowerCase() === 'z') {
    ev.preventDefault()
    if (ev.shiftKey) redo()
    else undo()
    return
  }
  if (ctrlOrCmd && ev.key.toLowerCase() === 'y') {
    ev.preventDefault()
    redo()
    return
  }
  if (ev.key === 'Escape' && !isEditingText(ev) && editor.selection) {
    ev.preventDefault()
    clearSelection()
    return
  }
  if (ctrlOrCmd && ev.key.toLowerCase() === 'w') {
    ev.preventDefault()
    if (editor.activeDocumentIndex >= 0) requestCloseDocument(editor.activeDocumentIndex)
    return
  }
  if (ctrlOrCmd && ev.key.toLowerCase() === 's') {
    ev.preventDefault()
    if (editor.mapData) onSave()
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
  if (ev.key === 'Delete' && !isEditingText(ev) && editor.showCollisions &&
      (editor.selectedCollisionShape || editor.selectedMapCollisionIndex !== null)) {
    ev.preventDefault()
    deleteSelectedCollisionShape()
    return
  }
  if (ctrlOrCmd && !isEditingText(ev) && ev.key.toLowerCase() === 'c') {
    ev.preventDefault()
    copySelection()
    return
  }
  if (ctrlOrCmd && !isEditingText(ev) && ev.key.toLowerCase() === 'x' && !activeLayer()?.locked) {
    ev.preventDefault()
    cutSelection()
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
// donde ya hay zoom propio: ese zoom de pagina escala la imagen ya
// renderizada (se ve borroso, como ampliar una foto) en vez de redibujar el
// pixel art mas grande, que es justo lo que se quiere evitar.
function preventNativeZoom(ev) {
  if (ev.ctrlKey) ev.preventDefault()
}

// El menu contextual del navegador (Recargar/Inspeccionar) no sirve de nada
// aca; el click derecho se usa en el canvas como gotero (ver MapCanvas.vue).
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
        <Button v-if="editor.showCollisions" icon="pi pi-trash" text size="small"
                :disabled="!editor.selectedCollisionShape && editor.selectedMapCollisionIndex === null"
                :title="strings.app.deleteCollisionShape" @click="deleteSelectedCollisionShape"/>
        <span v-if="showOrientationTools" class="flip-group">
          <Button text size="small" :class="{active: editor.paintFlipH}" :title="strings.app.flipH" @click="toggleFlipH">↔</Button>
          <Button text size="small" :class="{active: editor.paintFlipV}" :title="strings.app.flipV" @click="toggleFlipV">↕</Button>
          <Button text size="small" :title="strings.app.rotateCCW" @click="rotatePaintCCW">↺</Button>
          <Button text size="small" :title="strings.app.rotateCW" @click="rotatePaintCW">↻</Button>
        </span>
        <Button text size="small" class="undo-redo-btn" :disabled="!canUndo()" :title="strings.app.undo" @click="undo">↶</Button>
        <Button text size="small" class="undo-redo-btn" :disabled="!canRedo()" :title="strings.app.redo" @click="redo">↷</Button>
        <Button icon="pi pi-directions" :text="!editor.layerOffsetMode" :disabled="!editor.mapData"
                :title="strings.app.layerOffset" @click="toggleLayerOffsetMode"/>
        <Button icon="pi pi-table" :text="!editor.snapToGrid" :disabled="!editor.mapData"
                :title="strings.app.snapToGrid" @click="toggleSnapToGrid"/>
        <Button icon="pi pi-shield" :text="!editor.showCollisions" :disabled="!editor.mapData"
                :title="strings.app.showCollisions" @click="toggleShowCollisions"/>
        <span class="zoom-group">
          <Button icon="pi pi-search-minus" text :disabled="!editor.mapData" :title="strings.app.zoomOut" @click="zoomOut"/>
          <Button text size="small" :disabled="!editor.mapData" :title="strings.app.zoomReset" @click="resetZoom">
            {{ Math.round(editor.zoom * 100) }}%
          </Button>
          <Button icon="pi pi-search-plus" text :disabled="!editor.mapData" :title="strings.app.zoomIn" @click="zoomIn"/>
        </span>
      </template>
      <template #end>
        <Button icon="pi pi-sparkles" text :disabled="!editor.mapData" :title="strings.app.autoMapTitle" @click="onAutoMap"/>
        <Button icon="pi pi-map" text :disabled="!editor.mapData" :title="strings.app.mapProperties"
                @click="showMapPropertiesDialog = true"/>
        <Button icon="pi pi-plus" text :title="strings.app.new" @click="showNewMapDialog = true"/>
        <SplitButton icon="pi pi-folder-open" text :model="openMenuItems" :title="strings.app.openProject" @click="onOpenProject"/>
        <Button icon="pi pi-save" text :disabled="!editor.mapData" :title="strings.app.save" @click="onSave"/>
        <Button icon="pi pi-copy" text :disabled="!editor.mapData" :title="strings.app.saveAs" @click="onSaveAs"/>
        <Button icon="pi pi-clone" text :disabled="editor.documents.length < 2" :title="strings.app.saveAll" @click="onSaveAll"/>
        <Button icon="pi pi-cog" text :title="strings.app.settings" @click="showSettingsDialog = true"/>
      </template>
    </Toolbar>

    <DocumentTabs @close="requestCloseDocument"/>

    <Splitter class="body">
      <SplitterPanel :size="72" :minSize="40">
        <MapCanvas/>
      </SplitterPanel>
      <SplitterPanel :size="28" :minSize="18">
        <Splitter :key="sidebarKey" layout="vertical" class="sidebar">
          <SplitterPanel :size="sidebarSizes[0]" :minSize="editor.panelsCollapsed.palette ? 4 : 15">
            <TilesetPalette/>
          </SplitterPanel>
          <SplitterPanel :size="sidebarSizes[1]" :minSize="editor.panelsCollapsed.layers ? 4 : 15">
            <LayersPanel/>
          </SplitterPanel>
          <SplitterPanel :size="sidebarSizes[2]" :minSize="editor.panelsCollapsed.properties ? 4 : 15">
            <PropertiesPanel/>
          </SplitterPanel>
        </Splitter>
      </SplitterPanel>
    </Splitter>

    <NewMapDialog v-model:visible="showNewMapDialog"/>
    <MapPropertiesDialog v-model:visible="showMapPropertiesDialog"/>
    <SettingsDialog v-model:visible="showSettingsDialog"/>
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

/* Dejar que flex-wrap decida solo donde cortar la barra (lo que habia antes)
   es impredecible: con 3 items de ancho distinto, el corte puede caer entre
   cualquier par y dejar huecos raros. Con order+flex-basis forzamos un corte
   fijo: titulo y botones de archivo (1 y 2) siempre comparten la primera
   fila -- quedan uno a cada punta, "normal" -- y las herramientas de pintar
   (3, flex-basis:100%) nunca entran ahi, van solas a una segunda fila,
   alineadas a la izquierda (justify-content:flex-start) como una barra
   comun. flex-shrink:0 en start/end evita que el titulo se corte si alguna
   vez quedan apretados en esa primera fila. */
.toolbar :deep(.p-toolbar-start) {
  order: 1;
  flex-shrink: 0;
}
.toolbar :deep(.p-toolbar-end) {
  order: 2;
  flex-shrink: 0;
}
.toolbar :deep(.p-toolbar-center) {
  order: 3;
  flex-basis: 100%;
  justify-content: flex-start;
}

/* El ancho real donde entra todo en una sola fila varia un poco segun como
   renderice las fuentes/iconos cada maquina (medido ~1000px en un entorno,
   pero se vio un caso real donde a ~1040px todavia no entraba comodo). Sin
   flex-wrap:nowrap, cuando el contenido no entra por poco, el navegador
   envuelve el ULTIMO elemento (archivo, order 3) solo a su propia fila --
   se ve invertido/raro (herramientas arriba con el titulo, archivo solo
   abajo) en vez del corte a 2 filas de mas arriba. Con nowrap forzado,
   mientras no se cumpla esta media query todo se mantiene en una sola
   fila sin importar si entra exacto o un poco justo -- nunca un corte a
   medias. El ancho del corte ademas se subio con mas margen de seguridad
   para no depender de un numero tan ajustado. A partir de aca se vuelve al
   orden natural (titulo / herramientas / archivo): el propio space-between
   del Toolbar deja las herramientas flotando en el medio, entre el titulo y
   los botones de archivo, sin necesidad de forzar un centrado propio. */
@media (min-width: 1200px) {
  .toolbar {
    flex-wrap: nowrap;
  }
  .toolbar :deep(.p-toolbar-center) {
    order: 2;
    flex-basis: auto;
  }
  .toolbar :deep(.p-toolbar-end) {
    order: 3;
  }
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

/* Mismo criterio que el flip-group de arriba: texto plano en vez de icono,
   porque pi-undo/pi-replay (primeicons 7.0.0) resultaron ser EL MISMO glifo
   -- confirmado mirando una captura de cerca, no solo un gusto de el -- asi
   que un boton de solo-icono los volvia indistinguibles. ↶/↷ son un par
   espejado real, distinto a proposito de ↺/↻ (ya usados mas a la izquierda
   para rotar) para no crear una confusion nueva entre 4 botones seguidos. */
.undo-redo-btn {
  font-size: 1.05rem;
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
