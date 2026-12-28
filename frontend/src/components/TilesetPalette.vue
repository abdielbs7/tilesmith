<script setup>
import {computed, nextTick, onMounted, onUnmounted, ref, watch} from 'vue'
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import Tabs from 'primevue/tabs'
import TabList from 'primevue/tablist'
import Tab from 'primevue/tab'
import {useConfirm} from 'primevue/useconfirm'
import {DeleteTilesetFiles} from '../../wailsjs/go/backend/App'
import {
  editor,
  activeTileset,
  setActiveTilesetIndex,
  tabOrder,
  reorderTilesetTabs,
  tilesetAffectedCellCount,
  removeTilesetFromMap,
  findOtherOpenDocumentsUsingSameTilesetFile,
  togglePanelCollapsed,
  tileAnimation,
  addAnimationFrame,
  removeAnimationFrame,
  tileCollisionObjects,
  tileAboveCharSplit,
  paletteZoomIn,
  paletteZoomOut,
  activeWangSet,
  addWangSet,
  removeWangSet,
  addWangColor,
  removeWangColor,
  cycleTerrainCorner,
  wangCornersForLocalTile,
  WANG_TOP_LEFT,
  WANG_TOP_RIGHT,
  WANG_BOTTOM_LEFT,
  WANG_BOTTOM_RIGHT,
  activeTileGroups,
  addTileGroup,
  removeTileGroup,
  armTileGroup,
  disarmTileGroup,
} from '../store/editor'
import AddTilesetDialog from './AddTilesetDialog.vue'
import TileCollisionDialog from './TileCollisionDialog.vue'
import TileAboveCharSplitDialog from './TileAboveCharSplitDialog.vue'
import TileGroupCollisionDialog from './TileGroupCollisionDialog.vue'
import TileGroupAboveCharDialog from './TileGroupAboveCharDialog.vue'
import RenameTilesetDialog from './RenameTilesetDialog.vue'
import {strings} from '../strings'

const confirm = useConfirm()
const canvasRef = ref(null)
const overlayCanvasRef = ref(null)
const canvasViewportRef = ref(null)
const showAddTilesetDialog = ref(false)
const showCollisionDialog = ref(false)
const showAboveCharSplitDialog = ref(false)
const renamingIndex = ref(null)
const terrainCollapsed = ref(false)
const animCollapsed = ref(false)
const groupsCollapsed = ref(false)
const groupsSectionRef = ref(null)
const showTileGroupCollisionDialog = ref(false)
const showTileGroupAboveCharDialog = ref(false)
const editingTileGroup = ref(null)

const bundle = computed(() => activeTileset())
const tileset = computed(() => bundle.value?.tileset ?? null)

const columns = computed(() => tileset.value?.columns ?? 0)
const rows = computed(() => {
  if (!tileset.value || !columns.value) return 0
  return Math.ceil(tileset.value.tilecount / columns.value)
})
const firstGid = computed(() => editor.mapData?.tilesets?.[editor.activeTilesetIndex]?.firstgid ?? 1)
const selectedLocalId = computed(() => editor.selectedGid - firstGid.value)
const selectedFrames = computed(() => tileAnimation(selectedLocalId.value))
const selectedCollisionCount = computed(() => tileCollisionObjects(selectedLocalId.value).length)
const selectedAboveCharSplit = computed(() => tileAboveCharSplit(selectedLocalId.value))
const selectedAboveCharLabel = computed(() => {
  const split = selectedAboveCharSplit.value
  if (split <= 0) return strings.tilesetPalette.aboveCharNone
  if (split >= 1) return strings.tilesetPalette.aboveCharWholeTile
  return strings.tilesetPalette.aboveCharPartial(Math.round(split * 100))
})

// --- Terrain Sets (solo en modo imagen unica: el asset real que motivo esto
// es justamente un tileset de transicion de piso de una sola imagen; una
// coleccion de imagenes sueltas, pensada para objetos como edificios, no
// tiene el mismo sentido aca -- recorte explicito de alcance). -------------
const wangSet = computed(() => activeWangSet())
const wangSetOptions = computed(() => (tileset.value?.wangsets ?? []).map((w, i) => ({label: w.name, value: i})))
const selectedCorners = computed(() => {
  if (!wangSet.value) return {tl: 0, tr: 0, bl: 0, br: 0}
  return wangCornersForLocalTile(wangSet.value, selectedLocalId.value) ?? {tl: 0, tr: 0, bl: 0, br: 0}
})
// La celda ya esta pintada por el <canvas> de abajo con el mismo paletteZoom;
// este overlay solo tiene que calcar su posicion y tamano en px de pantalla.
const selectedCellStyle = computed(() => {
  if (!tileset.value || selectedLocalId.value < 0 || selectedLocalId.value >= tileset.value.tilecount) {
    return {display: 'none'}
  }
  const tw = tileset.value.tilewidth * editor.paletteZoom
  const th = tileset.value.tileheight * editor.paletteZoom
  const col = selectedLocalId.value % columns.value
  const row = Math.floor(selectedLocalId.value / columns.value)
  return {left: `${col * tw}px`, top: `${row * th}px`, width: `${tw}px`, height: `${th}px`}
})

function cornerBg(value) {
  if (!value) return 'rgba(255,255,255,0.12)'
  return wangSet.value?.colors[value - 1]?.color ?? 'rgba(255,255,255,0.12)'
}

const showAddColorForm = ref(false)
const newColorName = ref('')
const newColorHex = ref('#55aa55')

function confirmAddColor() {
  addWangColor(newColorName.value, newColorHex.value)
  newColorName.value = ''
  showAddColorForm.value = false
}

function onRemoveWangSet() {
  if (editor.activeWangSetIndex < 0 || !wangSet.value) return
  removeWangSet(editor.activeWangSetIndex)
}

// Tileset de coleccion: una imagen por tile (ej. edificios), en vez de una
// grilla recortada de una sola imagen compartida. Se muestra como galeria.
const isCollection = computed(() => !tileset.value?.image)
const thumbSize = computed(() => 32 * editor.paletteZoom)

function selectTile(localId) {
  editor.selectedGid = firstGid.value + localId
}

// --- Grupos de tiles (tile-groups.js): seleccionar un rectangulo de celdas
// en la grilla de abajo para poder agruparlas y estamparlas de una sola vez.
// Un click SIN arrastre sigue siendo "elegir un tile suelto" (comportamiento
// de toda la vida, ver onGridMouseUp); arrastrar mas de una celda arma
// tileRectSelection en vez de tocar selectedGid. --------------------------

const tileRectSelection = ref(null) // {col0, row0, col1, row1} en celdas, o null
const newGroupName = ref('')
let draggingTileRect = false
let dragStartCell = null

const tileRectCellCount = computed(() => {
  const sel = tileRectSelection.value
  if (!sel) return 0
  return (sel.col1 - sel.col0 + 1) * (sel.row1 - sel.row0 + 1)
})

const armedTileGroup = computed(() => {
  if (editor.activeTileGroupIndex === null) return null
  return activeTileGroups()[editor.activeTileGroupIndex] ?? null
})

function cellAtEvent(ev) {
  const canvas = canvasRef.value
  const rect = canvas.getBoundingClientRect()
  const scaleX = canvas.width / rect.width
  const scaleY = canvas.height / rect.height
  const x = (ev.clientX - rect.left) * scaleX
  const y = (ev.clientY - rect.top) * scaleY
  const col = Math.min(Math.max(Math.floor(x / tileset.value.tilewidth), 0), columns.value - 1)
  const row = Math.min(Math.max(Math.floor(y / tileset.value.tileheight), 0), rows.value - 1)
  return {col, row}
}

function onGridMouseDown(ev) {
  if (ev.button !== 0) return
  dragStartCell = cellAtEvent(ev)
  draggingTileRect = true
  tileRectSelection.value = {col0: dragStartCell.col, row0: dragStartCell.row, col1: dragStartCell.col, row1: dragStartCell.row}
  window.addEventListener('mousemove', onGridMouseMove)
  window.addEventListener('mouseup', onGridMouseUp)
}

function onGridMouseMove(ev) {
  if (!draggingTileRect) return
  const {col, row} = cellAtEvent(ev)
  tileRectSelection.value = {
    col0: Math.min(dragStartCell.col, col), row0: Math.min(dragStartCell.row, row),
    col1: Math.max(dragStartCell.col, col), row1: Math.max(dragStartCell.row, row),
  }
  renderOverlay()
}

function onGridMouseUp() {
  if (!draggingTileRect) return
  draggingTileRect = false
  window.removeEventListener('mousemove', onGridMouseMove)
  window.removeEventListener('mouseup', onGridMouseUp)
  const sel = tileRectSelection.value
  if (sel && sel.col0 === sel.col1 && sel.row0 === sel.row1) {
    // Sin arrastre real: un click de toda la vida, elegir un tile suelto y
    // soltar cualquier grupo que estuviera armado (volver al pintado normal).
    selectTile(sel.row0 * columns.value + sel.col0)
    tileRectSelection.value = null
    disarmTileGroup()
  } else if (sel) {
    // Arrastre real (mas de una celda): el formulario "Crear grupo" queda en
    // la seccion "Grupos" mas abajo, que puede estar fuera de la vista (este
    // panel scrollea aparte del resto de la barra lateral) o colapsada --
    // sin este empujoncito, no hay forma de notar que algo paso tras soltar
    // el mouse.
    groupsCollapsed.value = false
    nextTick(() => groupsSectionRef.value?.scrollIntoView({block: 'nearest', behavior: 'smooth'}))
  }
  renderOverlay()
}

function selectGroupRow(index) {
  const group = activeTileGroups()[index]
  if (!group) return
  armTileGroup(index)
  const col0 = group.tile % columns.value
  const row0 = Math.floor(group.tile / columns.value)
  tileRectSelection.value = {col0, row0, col1: col0 + group.width - 1, row1: row0 + group.height - 1}
  renderOverlay()
}

function removeGroupRow(index) {
  removeTileGroup(index)
  tileRectSelection.value = null
  renderOverlay()
}

function openTileGroupCollisionDialog(group) {
  editingTileGroup.value = group
  showTileGroupCollisionDialog.value = true
}

function openTileGroupAboveCharDialog(group) {
  editingTileGroup.value = group
  showTileGroupAboveCharDialog.value = true
}

function confirmCreateGroup() {
  const sel = tileRectSelection.value
  if (!sel || tileRectCellCount.value <= 1) return
  const width = sel.col1 - sel.col0 + 1
  const height = sel.row1 - sel.row0 + 1
  const tile = sel.row0 * columns.value + sel.col0
  const name = newGroupName.value.trim() || strings.tilesetPalette.defaultTileGroupName(activeTileGroups().length + 1)
  addTileGroup(name, tile, width, height)
  newGroupName.value = ''
  armTileGroup(activeTileGroups().length - 1)
  renderOverlay()
}

// Doble click en un tile de la grilla = ir directo al editor de colision de
// ESE tile, sin tener que bajar a mano hasta la seccion de colision cada vez
// (tedio reportado -- clickear un tile y despues desplazarse para poder
// editar su colision). El primer click de los dos ya selecciono el tile via
// onGridMouseUp antes de que dblclick llegue a dispararse, asi que aca solo
// hace falta abrir el dialogo.
function onGridDoubleClick() {
  showCollisionDialog.value = true
}

function onTabChange(value) {
  setActiveTilesetIndex(Number(value))
}

// Rueda sobre la fila de pestañas = cambiar de tileset activo, para
// desplazarse entre varios sin tener que apuntarle a cada pestaña con el
// click. Se detiene en las puntas (no da la vuelta), mismo criterio que el
// paso de zoom.
function onTabsWheel(ev) {
  if (!editor.tilesets.length) return
  ev.preventDefault()
  const dir = ev.deltaY > 0 ? 1 : -1
  const next = Math.min(editor.tilesets.length - 1, Math.max(0, editor.activeTilesetIndex + dir))
  if (next !== editor.activeTilesetIndex) setActiveTilesetIndex(next)
}

// Arrastrar y soltar una pestaña para reordenarlas -- ver tabOrder() en
// tilesets.js: esto solo cambia el ORDEN DE VISUALIZACION (un array aparte),
// nunca mapData.tilesets ni ningun gid ya pintado.
//
// Implementado a mano con mousedown/mousemove/mouseup (en vez de drag-and-drop
// nativo de HTML5 -- draggable/dragstart/dragover/drop) porque, probado de
// verdad con Xvfb+xdotool, dragstart disparaba pero drop nunca llegaba a
// correr: WebKitGTK apoya el drag-and-drop nativo en el protocolo XDND de
// X11 (hasta para un arrastre DENTRO de la misma pagina), y los eventos de
// mouse sinteticos de xdotool no completan ese protocolo. Con mousedown/
// mousemove/mouseup de toda la vida (mismo patron que el paneo con click del
// medio de mas arriba) el arrastre se prueba de punta a punta sin depender
// de eso.
const tabElsByIndex = new Map()

function setTabRef(realIndex, el) {
  if (el) tabElsByIndex.set(realIndex, el.$el ?? el)
  else tabElsByIndex.delete(realIndex)
}

const draggedRealIndex = ref(null)
const hoveredRealIndex = ref(null)
let dragCandidateIndex = null
let dragStartX = 0
let dragStartY = 0
const DRAG_THRESHOLD_PX = 6

function onTabPointerDown(realIndex, ev) {
  if (ev.button !== 0) return
  dragCandidateIndex = realIndex
  dragStartX = ev.clientX
  dragStartY = ev.clientY
  window.addEventListener('mousemove', onTabPointerMove)
  window.addEventListener('mouseup', onTabPointerUp)
}

function onTabPointerMove(ev) {
  if (dragCandidateIndex === null) return
  if (draggedRealIndex.value === null) {
    const dx = ev.clientX - dragStartX
    const dy = ev.clientY - dragStartY
    if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return
    draggedRealIndex.value = dragCandidateIndex
  }
  hoveredRealIndex.value = null
  for (const [realIndex, el] of tabElsByIndex) {
    const rect = el.getBoundingClientRect()
    if (ev.clientX >= rect.left && ev.clientX <= rect.right && ev.clientY >= rect.top && ev.clientY <= rect.bottom) {
      hoveredRealIndex.value = realIndex
      break
    }
  }
}

function onTabPointerUp() {
  window.removeEventListener('mousemove', onTabPointerMove)
  window.removeEventListener('mouseup', onTabPointerUp)
  if (draggedRealIndex.value !== null && hoveredRealIndex.value !== null && hoveredRealIndex.value !== draggedRealIndex.value) {
    const order = tabOrder().slice()
    const fromPos = order.indexOf(draggedRealIndex.value)
    const toPos = order.indexOf(hoveredRealIndex.value)
    order.splice(fromPos, 1)
    order.splice(toPos, 0, draggedRealIndex.value)
    reorderTilesetTabs(order)
  }
  dragCandidateIndex = null
  draggedRealIndex.value = null
  hoveredRealIndex.value = null
}

// Eliminar un tileset del mapa: SIEMPRE con dialogo de confirmacion primero,
// porque ademas de vaciar las celdas que lo usaban (parte que si tiene
// deshacer, ver removeTilesetFromMap) puede implicar borrar su .json y su
// imagen DEL DISCO (esa parte no tiene deshacer). Si el mapa nunca se guardo
// todavia no puede haber archivo de verdad, asi que ni se intenta borrar
// nada de disco en ese caso.
function requestRemoveTileset(index) {
  const bundle = editor.tilesets[index]
  const name = bundle.tileset.name || strings.tilesetPalette.tabFallback(index + 1)
  const affected = tilesetAffectedCellCount(index)
  const everSaved = !!editor.currentMapPath
  const sharedWith = everSaved
    ? findOtherOpenDocumentsUsingSameTilesetFile(editor.currentMapPath, editor.mapData.tilesets[index].source)
    : []

  confirm.require({
    header: strings.tilesetPalette.deleteTilesetHeader,
    message: strings.tilesetPalette.deleteTilesetMessage(name, affected, everSaved, sharedWith),
    acceptLabel: strings.common.delete,
    rejectLabel: strings.common.cancel,
    acceptProps: {severity: 'danger'},
    accept: async () => {
      if (everSaved) {
        await DeleteTilesetFiles({mapPath: editor.currentMapPath, source: editor.mapData.tilesets[index].source, tileset: bundle.tileset})
      }
      removeTilesetFromMap(index)
    },
  })
}

// Como con el canvas del mapa: el buffer de pixeles del canvas queda en su
// tamano nativo (para que drawImage sea nitido) y solo se escala su tamano
// en CSS, asi el pixel-art se ve en bloques claros al acercar, no borroso
// como una foto ampliada.
const displayStyle = computed(() => {
  if (!tileset.value) return {}
  return {
    width: `${tileset.value.imagewidth * editor.paletteZoom}px`,
    height: `${tileset.value.imageheight * editor.paletteZoom}px`,
  }
})

function onWheel(ev) {
  if (!ev.ctrlKey) return
  ev.preventDefault()
  if (ev.deltaY < 0) paletteZoomIn()
  else paletteZoomOut()
}

// Paneo con el boton del medio, mismo patron que MapCanvas.vue (ahi es
// donde ya se uso por primera vez): asi se siente igual en toda la app, no
// solo en el mapa. Vars sueltas, no reactivas -- cambian en cada pixel de
// drag, no hace falta que Vue las rastree.
let panning = false
let panStart = {x: 0, y: 0, scrollLeft: 0, scrollTop: 0}

function onMouseDown(ev) {
  if (ev.button !== 1) return
  ev.preventDefault()
  panning = true
  const vp = canvasViewportRef.value
  panStart = {x: ev.clientX, y: ev.clientY, scrollLeft: vp.scrollLeft, scrollTop: vp.scrollTop}
  vp.style.cursor = 'grabbing'
}

// En window, no solo en el viewport que disparo el mousedown: este panel es
// angosto (es la barra lateral, no el canvas central como en MapCanvas.vue),
// asi que es mucho mas facil que un arrastre rapido saque el cursor de sus
// limites -- si el movimiento solo se escuchara ahi, el paneo se quedaria
// congelado apenas el mouse cruza el borde del panel, en vez de seguir
// funcionando hasta soltar el boton.
function onMouseMove(ev) {
  if (!panning) return
  const vp = canvasViewportRef.value
  vp.scrollLeft = panStart.scrollLeft - (ev.clientX - panStart.x)
  vp.scrollTop = panStart.scrollTop - (ev.clientY - panStart.y)
}

// Mismo motivo que el mousemove de arriba: si el boton se suelta afuera
// (facil al panear rapido en un panel angosto), igual hay que cortar el
// paneo.
function onWindowMouseUp() {
  if (!panning) return
  panning = false
  if (canvasViewportRef.value) canvasViewportRef.value.style.cursor = ''
}

function draw() {
  const canvas = canvasRef.value
  if (!canvas || !tileset.value || !bundle.value?.tilesetImageDataUrl) return
  const img = new Image()
  img.onload = () => {
    canvas.width = tileset.value.imagewidth
    canvas.height = tileset.value.imageheight
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0)
    renderOverlay()
  }
  img.src = bundle.value.tilesetImageDataUrl
}

// renderOverlay dibuja la grilla, el aviso de colision faltante y el
// recuadro de seleccion en un canvas APARTE superpuesto a la imagen del
// tileset (ver overlay-canvas en el template), no en el mismo canvas que la
// imagen -- mismo motivo que en MapCanvas.vue (ver drawOverlayCanvas/
// drawGridOverlay ahi): ese canvas se dibuja a la resolucion nativa de la
// imagen y se agranda por CSS con image-rendering:pixelated, asi que un
// trazo fino se ve despixelado/lavado en vez de nitido a cualquier zoom --
// bug reportado: "las lineas divisorias... se despixelan un poquito",
// tambien en el tileset. Este canvas en cambio se dibuja a su propia
// resolucion = su tamano en pantalla (imagen x paletteZoom), con
// antialiasing normal del navegador, asi que se ve nitido siempre; por eso
// hay que redibujarlo cada vez que cambia paletteZoom (a diferencia de la
// imagen de abajo, que es zoom-independiente y no necesita tocarse).
function renderOverlay() {
  const overlay = overlayCanvasRef.value
  if (!overlay || !tileset.value) return
  const zoom = editor.paletteZoom
  const ow = Math.max(1, Math.round(tileset.value.imagewidth * zoom))
  const oh = Math.max(1, Math.round(tileset.value.imageheight * zoom))
  if (overlay.width !== ow) overlay.width = ow
  if (overlay.height !== oh) overlay.height = oh
  const ctx = overlay.getContext('2d')
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, overlay.width, overlay.height)
  ctx.scale(zoom, zoom)
  drawGridAndSelection(ctx)
}

function drawGridAndSelection(ctx) {
  const tw = tileset.value.tilewidth
  const th = tileset.value.tileheight
  const zoom = editor.paletteZoom
  ctx.strokeStyle = 'rgba(255,255,255,0.2)'
  ctx.lineWidth = 1 / zoom
  for (let c = 0; c <= columns.value; c++) {
    ctx.beginPath()
    ctx.moveTo(c * tw, 0)
    ctx.lineTo(c * tw, tileset.value.imageheight)
    ctx.stroke()
  }
  for (let r = 0; r <= rows.value; r++) {
    ctx.beginPath()
    ctx.moveTo(0, r * th)
    ctx.lineTo(tileset.value.imagewidth, r * th)
    ctx.stroke()
  }

  // Triangulito en la esquina de cada tile que ya tiene al menos una forma
  // de colision -- sin esto no hay forma de notar de un vistazo cuales le
  // faltan todavia (bug reportado: "se te pueden pasar colisiones que no
  // pusiste"). Detras de editor.showCollisions (apagado por defecto): dibujar
  // esto siempre tapaba pixeles reales del arte del tile justo cuando mas
  // hace falta verlos bien (otro bug reportado, al reves del anterior) --
  // tileset.tiles es la lista rala de solo los tiles con algo que contar (ver
  // tile-metadata.js), mucho mas barato que recorrer los tilecount ids uno
  // por uno.
  if (editor.showCollisions) {
    ctx.fillStyle = '#ffcc00'
    for (const t of tileset.value.tiles ?? []) {
      if (!t.objectgroup?.objects?.length) continue
      const col = t.id % columns.value
      const row = Math.floor(t.id / columns.value)
      const x = col * tw
      const y = row * th
      ctx.beginPath()
      ctx.moveTo(x + tw - 6, y)
      ctx.lineTo(x + tw, y)
      ctx.lineTo(x + tw, y + 6)
      ctx.closePath()
      ctx.fill()
    }
  }

  // Rectangulo de grupo (en arrastre o ya armado) tiene prioridad sobre el
  // recuadro de un solo tile -- son mutuamente excluyentes en la practica: un
  // click sin arrastre limpia tileRectSelection y vuelve a elegir un tile
  // suelto (ver onGridMouseUp).
  if (tileRectSelection.value) {
    const {col0, row0, col1, row1} = tileRectSelection.value
    ctx.strokeStyle = '#5B8DEF'
    // Lo mismo que el grid de arriba: dividir por zoom para que el grosor se
    // vea igual en pantalla a cualquier acercamiento, en vez de crecer con el
    // zoom hasta volverse "muy grueso" (bug reportado).
    ctx.lineWidth = 2 / zoom
    ctx.strokeRect(col0 * tw + 1, row0 * th + 1, (col1 - col0 + 1) * tw - 2, (row1 - row0 + 1) * th - 2)
    return
  }

  const localId = editor.selectedGid - firstGid.value
  if (localId >= 0 && localId < tileset.value.tilecount) {
    const col = localId % columns.value
    const row = Math.floor(localId / columns.value)
    ctx.strokeStyle = '#5B8DEF'
    ctx.lineWidth = 2 / zoom
    ctx.strokeRect(col * tw + 1, row * th + 1, tw - 2, th - 2)
  }
}

// flush: 'post' es necesario (no el default 'pre'): el <canvas> recien
// existe en el DOM cuando se carga el primer tileset del mapa o se cambia
// a/desde una pestaña de coleccion (antes de eso ni aparece, por el v-if de
// arriba). Con el timing por defecto este callback corre ANTES de que Vue
// cree ese elemento, canvasRef.value todavia es null, y draw() no dibuja
// nada hasta el proximo click (que si llama a draw() con el canvas ya
// montado) — exactamente el bug reportado.
onMounted(draw)
onMounted(() => {
  window.addEventListener('mousemove', onMouseMove)
  window.addEventListener('mouseup', onWindowMouseUp)
})
onUnmounted(() => {
  window.removeEventListener('mousemove', onMouseMove)
  window.removeEventListener('mouseup', onWindowMouseUp)
  window.removeEventListener('mousemove', onTabPointerMove)
  window.removeEventListener('mouseup', onTabPointerUp)
  window.removeEventListener('mousemove', onGridMouseMove)
  window.removeEventListener('mouseup', onGridMouseUp)
})
watch(() => bundle.value?.tilesetImageDataUrl, draw, {flush: 'post'})
// Redibuja al volver del dialogo de colision, para que el triangulito de
// aviso (ver drawGridAndSelection) aparezca de una sin tener que cambiar de
// tile o de tileset primero.
watch(selectedCollisionCount, renderOverlay)
watch(() => editor.showCollisions, renderOverlay)
watch(() => editor.paletteZoom, renderOverlay)
watch(() => editor.selectedGid, renderOverlay)
watch(
    () => editor.activeTilesetIndex,
    () => {
      tileRectSelection.value = null
      newGroupName.value = ''
      draw()
    },
    {flush: 'post'},
)
</script>

<template>
  <div class="palette">
    <div class="panel-collapse-header" @click="togglePanelCollapsed('palette')">
      <i class="pi" :class="editor.panelsCollapsed.palette ? 'pi-chevron-right' : 'pi-chevron-down'"></i>
      <span>{{ strings.app.panelTileset }}</span>
    </div>
    <template v-if="!editor.panelsCollapsed.palette">
    <div v-if="!editor.tilesets.length" class="empty-state">
      <p class="empty">{{ strings.tilesetPalette.empty }}</p>
      <Button icon="pi pi-plus" :label="strings.tilesetPalette.addTileset" size="small" @click="showAddTilesetDialog = true"/>
    </div>
    <template v-else>
      <div class="tabs-row" @wheel="onTabsWheel">
        <Tabs :value="editor.activeTilesetIndex" @update:value="onTabChange" scrollable class="tileset-tabs">
          <TabList>
            <Tab
                v-for="realIndex in tabOrder()"
                :key="realIndex"
                :value="realIndex"
                :ref="(el) => setTabRef(realIndex, el)"
                :class="{'tab-drag-source': draggedRealIndex === realIndex, 'tab-drag-over': hoveredRealIndex === realIndex && draggedRealIndex !== null && draggedRealIndex !== realIndex}"
                @mousedown="onTabPointerDown(realIndex, $event)"
            >
              {{ editor.tilesets[realIndex].tileset.name || strings.tilesetPalette.tabFallback(realIndex + 1) }}
              <i class="pi pi-pencil tab-rename-icon" :title="strings.tilesetPalette.renameTileset"
                 @mousedown.stop @click.stop="renamingIndex = realIndex"></i>
              <i class="pi pi-trash tab-delete-icon" :title="strings.tilesetPalette.deleteTileset"
                 @mousedown.stop @click.stop="requestRemoveTileset(realIndex)"></i>
            </Tab>
          </TabList>
        </Tabs>
        <Button icon="pi pi-plus" :label="strings.tilesetPalette.addTileset" text size="small" :title="strings.tilesetPalette.addTilesetTitle" @click="showAddTilesetDialog = true"/>
      </div>

      <div class="palette-body">
        <div class="canvas-viewport" ref="canvasViewportRef" @wheel="onWheel" @mousedown="onMouseDown">
          <div v-if="isCollection" class="gallery">
            <div
                v-for="tile in tileset.tiles"
                :key="tile.id"
                class="gallery-item"
                :class="{selected: tile.id === selectedLocalId}"
                :style="{width: thumbSize + 'px', height: thumbSize + 'px'}"
                :title="strings.tilesetPalette.tileTitle(tile.id)"
                @click="selectTile(tile.id)"
            >
              <img :src="bundle.tileImageUrls?.[String(tile.id)]" :alt="strings.tilesetPalette.tileAlt(tile.id)"/>
            </div>
          </div>
          <div v-else class="canvas-stack" :style="displayStyle">
            <canvas ref="canvasRef" class="base-canvas" :title="strings.tilesetPalette.gridTitle"
                    @mousedown="onGridMouseDown" @dblclick="onGridDoubleClick"></canvas>
            <canvas ref="overlayCanvasRef" class="overlay-canvas"></canvas>
            <div v-if="editor.terrainEditMode && wangSet" class="terrain-overlay" :style="selectedCellStyle">
              <div class="tq" :style="{background: cornerBg(selectedCorners.tl)}" :title="strings.tilesetPalette.cornerTopLeft"
                   @click.stop="cycleTerrainCorner(selectedLocalId, WANG_TOP_LEFT)"></div>
              <div class="tq" :style="{background: cornerBg(selectedCorners.tr)}" :title="strings.tilesetPalette.cornerTopRight"
                   @click.stop="cycleTerrainCorner(selectedLocalId, WANG_TOP_RIGHT)"></div>
              <div class="tq" :style="{background: cornerBg(selectedCorners.bl)}" :title="strings.tilesetPalette.cornerBottomLeft"
                   @click.stop="cycleTerrainCorner(selectedLocalId, WANG_BOTTOM_LEFT)"></div>
              <div class="tq" :style="{background: cornerBg(selectedCorners.br)}" :title="strings.tilesetPalette.cornerBottomRight"
                   @click.stop="cycleTerrainCorner(selectedLocalId, WANG_BOTTOM_RIGHT)"></div>
            </div>
          </div>
        </div>

        <div v-if="!isCollection" ref="groupsSectionRef" class="tile-groups-editor">
          <div class="section-header" @click="groupsCollapsed = !groupsCollapsed">
            <i class="pi pi-th-large"></i>
            <span>{{ strings.tilesetPalette.tileGroupsHeader }}</span>
            <i class="pi" :class="groupsCollapsed ? 'pi-chevron-right' : 'pi-chevron-down'" style="margin-left: auto"></i>
          </div>
          <template v-if="!groupsCollapsed">
          <div v-if="tileRectSelection && tileRectCellCount > 1" class="add-group-row">
            <InputText v-model="newGroupName" size="small" :placeholder="strings.tilesetPalette.tileGroupNamePlaceholder" style="flex: 1; min-width: 0"/>
            <Button icon="pi pi-plus" size="small" :label="strings.tilesetPalette.createTileGroup" @click="confirmCreateGroup"/>
          </div>
          <div
              v-for="(group, i) in activeTileGroups()" :key="i" class="tile-group-row"
              :class="{active: editor.activeTileGroupIndex === i}" @click="selectGroupRow(i)"
          >
            <span class="tile-group-name">{{ group.name }}</span>
            <span class="tile-group-size">{{ group.width }}×{{ group.height }}</span>
            <i class="pi pi-shield" :title="strings.tilesetPalette.editTileGroupCollision" @click.stop="openTileGroupCollisionDialog(group)"></i>
            <i class="pi pi-arrow-up" :title="strings.tilesetPalette.editTileGroupAboveChar" @click.stop="openTileGroupAboveCharDialog(group)"></i>
            <i class="pi pi-trash" :title="strings.tilesetPalette.removeTileGroup" @click.stop="removeGroupRow(i)"></i>
          </div>
          <p v-if="!activeTileGroups().length" class="hint">{{ strings.tilesetPalette.tileGroupsHint }}</p>
          <p v-else-if="armedTileGroup" class="hint">{{ strings.tilesetPalette.tileGroupArmedHint(armedTileGroup.name) }}</p>
          </template>
        </div>

        <div v-if="!isCollection" class="terrain-editor">
          <div class="section-header" @click="terrainCollapsed = !terrainCollapsed">
            <i class="pi" :class="terrainCollapsed ? 'pi-chevron-right' : 'pi-chevron-down'"></i>
            <span>{{ strings.tilesetPalette.terrainSetsHeader }}</span>
          </div>
          <template v-if="!terrainCollapsed">
          <div class="terrain-bar">
            <Select
                v-model="editor.activeWangSetIndex" :options="wangSetOptions" optionLabel="label" optionValue="value"
                :placeholder="strings.tilesetPalette.noTerrainSet" size="small" style="flex: 1; min-width: 0"
            />
            <Button icon="pi pi-plus" text size="small" :title="strings.tilesetPalette.newTerrainSet" @click="addWangSet()"/>
            <Button icon="pi pi-trash" text size="small" :disabled="!wangSet" :title="strings.tilesetPalette.removeTerrainSet" @click="onRemoveWangSet"/>
            <Button :text="!editor.terrainEditMode" size="small" icon="pi pi-th-large" :disabled="!wangSet"
                    :title="strings.tilesetPalette.defineTerrainTitle"
                    @click="editor.terrainEditMode = !editor.terrainEditMode"/>
          </div>
          <div v-if="wangSet" class="colors-row">
            <button
                v-for="(c, i) in wangSet.colors" :key="i" type="button" class="color-chip"
                :class="{active: editor.paintTerrainColorIndex === i + 1}"
                :style="{borderColor: c.color}" :title="c.name"
                @click="editor.paintTerrainColorIndex = i + 1"
            >
              <span class="swatch" :style="{background: c.color}"></span>{{ c.name }}
              <i class="pi pi-times remove-color" :title="strings.tilesetPalette.removeTerrainColor" @click.stop="removeWangColor(i)"></i>
            </button>
            <Button icon="pi pi-plus" text size="small" :title="strings.tilesetPalette.addTerrainColor" @click="showAddColorForm = !showAddColorForm"/>
          </div>
          <div v-if="wangSet && showAddColorForm" class="add-color-row">
            <InputText v-model="newColorName" size="small" :placeholder="strings.tilesetPalette.colorNamePlaceholder" style="flex: 1; min-width: 0"/>
            <input type="color" v-model="newColorHex"/>
            <Button icon="pi pi-check" text size="small" :title="strings.tilesetPalette.addColor" @click="confirmAddColor"/>
          </div>
          <p v-if="editor.terrainEditMode && wangSet" class="hint">
            {{ strings.tilesetPalette.terrainHint }}
          </p>
          </template>
        </div>

        <div class="anim-editor">
          <div class="anim-header">
            <span class="section-header" @click="animCollapsed = !animCollapsed">
              <i class="pi" :class="animCollapsed ? 'pi-chevron-right' : 'pi-chevron-down'"></i>
              {{ strings.tilesetPalette.animationHeader(selectedLocalId) }}
            </span>
            <Button icon="pi pi-plus" text size="small" :title="strings.tilesetPalette.addFrame" @click="addAnimationFrame(selectedLocalId)"/>
          </div>
          <template v-if="!animCollapsed">
          <div v-for="(frame, index) in selectedFrames" :key="index" class="anim-row">
            <span class="anim-label">#{{ index + 1 }}</span>
            <InputNumber v-model="frame.tileid" size="small" :min="0" :max="tileset.tilecount - 1"
                         :title="strings.tilesetPalette.frameTileTitle" showButtons fluid/>
            <InputNumber v-model="frame.duration" size="small" :min="10" suffix=" ms" :title="strings.tilesetPalette.frameDurationTitle" fluid/>
            <Button icon="pi pi-trash" text size="small" @click="removeAnimationFrame(selectedLocalId, index)"/>
          </div>
          <p v-if="!selectedFrames.length" class="empty small">{{ strings.tilesetPalette.noAnimation }}</p>
          </template>
        </div>

        <div class="collision-editor">
          <span>{{ selectedCollisionCount ? strings.tilesetPalette.collisionCount(selectedCollisionCount) : strings.tilesetPalette.noCollision }}</span>
          <Button :label="strings.tilesetPalette.editCollision" icon="pi pi-stop" text size="small" @click="showCollisionDialog = true"/>
        </div>

        <div class="above-char-editor">
          <span>{{ selectedAboveCharLabel }}</span>
          <Button :label="strings.tilesetPalette.editAboveChar" icon="pi pi-arrow-up" text size="small" @click="showAboveCharSplitDialog = true"/>
        </div>
      </div>
    </template>
    </template>
    <AddTilesetDialog v-model:visible="showAddTilesetDialog"/>
    <TileCollisionDialog v-model:visible="showCollisionDialog"/>
    <TileAboveCharSplitDialog v-model:visible="showAboveCharSplitDialog"/>
    <TileGroupCollisionDialog v-model:visible="showTileGroupCollisionDialog" :tileset-index="editor.activeTilesetIndex" :group="editingTileGroup"/>
    <TileGroupAboveCharDialog v-model:visible="showTileGroupAboveCharDialog" :tileset-index="editor.activeTilesetIndex" :group="editingTileGroup"/>
    <RenameTilesetDialog
        :visible="renamingIndex !== null"
        @update:visible="(v) => { if (!v) renamingIndex = null }"
        :index="renamingIndex ?? 0"
    />
  </div>
</template>

<style scoped>
.palette {
  overflow: auto;
  height: 100%;
}

/* Encabezado clickeable para colapsar el panel entero (Tileset) y liberarle
   espacio a los otros 2 de la barra lateral (Capas/Propiedades) -- mismo
   patron que LayersPanel.vue/PropertiesPanel.vue y que .section-header mas
   abajo (las sub-secciones de este mismo panel). */
.panel-collapse-header {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.4rem 0.5rem;
  cursor: pointer;
  user-select: none;
  font-weight: 600;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
}

.panel-collapse-header:hover {
  opacity: 0.85;
}

/* El padding va aca, no en .palette: asi .tabs-row puede quedar pegada
   arriba del todo (ver mas abajo) sin dejar hueco y sin necesitar margenes
   negativos para cancelarlo (esa combinacion con position:sticky resulto
   poco confiable). */
.palette-body {
  padding: 0 0.5rem 0.5rem;
}

.palette .base-canvas {
  image-rendering: pixelated;
  cursor: crosshair;
}

/* overlay-canvas: se dibuja a su propia resolucion (ver renderOverlay), asi
   que NO lleva image-rendering:pixelated -- necesita el antialiasing normal
   del navegador para que la grilla/seleccion salgan nitidas, y
   pointer-events:none para que los clicks sigan llegando al base-canvas de
   abajo (los handlers de mouse siguen solo ahi, sin cambios). */
.overlay-canvas {
  pointer-events: none;
}

/* Fija (sticky) en vez de scrollear junto con la galeria/grilla de abajo:
   son las pestañas del panel, tienen que quedar siempre a la vista mientras
   se recorre el contenido, no desaparecer arrastradas por el scroll. Como
   .palette (su contenedor con scroll) no tiene padding propio, esto queda
   pegado justo arriba del todo sin ningun hueco. El fondo es necesario
   porque sticky no deja de estar "dentro" del documento: sin uno opaco, el
   contenido que pasa por debajo se veria a traves. Hace falta "top" Y "left":
   .palette scrollea en las dos direcciones (el tileset de abajo suele ser
   mas ancho que el panel), y sticky solo fija el eje que se le indica —
   con solo "top" quedaba fija verticalmente pero se arrastraba de lado al
   hacer scroll horizontal (bug reportado). */
.tabs-row {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.5rem 0.5rem 0.4rem;
  position: sticky;
  top: 0;
  left: 0;
  z-index: 2;
  background: var(--p-content-background, #1e2530);
}

.tileset-tabs {
  flex: 1;
  min-width: 0;
}

/* Feedback visual del arrastre de pestañas (ver onTabPointerDown/Move/Up):
   la que se esta moviendo se atenua, y la que esta debajo del cursor en ese
   momento (el destino si se suelta ahi) se marca con un borde. */
.tab-drag-source {
  opacity: 0.5;
}

.tab-drag-over {
  outline: 2px dashed currentColor;
  outline-offset: -2px;
}

/* Icono de borrar, al lado del nombre de cada pestaña -- chico y apagado
   para no competir visualmente con el nombre, mismo criterio que .pi-times
   de DocumentTabs.vue. */
.tab-rename-icon,
.tab-delete-icon {
  margin-left: 0.4rem;
  opacity: 0.45;
  font-size: 0.8rem;
}

.tab-rename-icon:hover,
.tab-delete-icon:hover {
  opacity: 1;
}

/* Viewport propio con su scroll (horizontal Y vertical), separado del
   scroll de .palette: asi acercar el zoom y arrastrar el tileset de un
   lado a otro no mueve de lugar el terrain/animacion/colision de mas abajo
   (bug reportado -- antes compartian el mismo scroll que todo el panel).
   max-height lo acota para que no empuje esas secciones fuera de vista al
   acercar mucho el zoom; Ctrl+rueda (zoom) y el paneo con el boton del
   medio del mouse quedan atados aca, no a .palette entero. */
.canvas-viewport {
  overflow: auto;
  max-height: 50vh;
}

/* Encabezado clickeable para colapsar una seccion (terreno/animacion) y
   liberar espacio para las que si se estan usando. */
.section-header {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  cursor: pointer;
  user-select: none;
}

.section-header:hover {
  opacity: 0.85;
}

.gallery {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.gallery-item {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 2px solid transparent;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.05);
  cursor: pointer;
  box-sizing: border-box;
}

.gallery-item.selected {
  border-color: #5B8DEF;
}

.gallery-item img {
  max-width: 100%;
  max-height: 100%;
  image-rendering: pixelated;
}

.empty {
  opacity: 0.6;
  padding: 1rem;
  text-align: center;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.empty.small {
  padding: 0.5rem 0;
  font-size: 0.85rem;
  text-align: left;
}

.anim-editor {
  margin-top: 0.75rem;
  padding-top: 0.5rem;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
}

.anim-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.85rem;
  opacity: 0.8;
  margin-bottom: 0.25rem;
}

.anim-row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin-bottom: 0.25rem;
}

.anim-label {
  width: 1.75rem;
  flex-shrink: 0;
  opacity: 0.7;
  font-size: 0.8rem;
}

.anim-row :deep(.p-inputnumber) {
  flex: 1;
  min-width: 0;
}

.collision-editor {
  margin-top: 0.5rem;
  padding-top: 0.5rem;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.85rem;
  opacity: 0.8;
}

.above-char-editor {
  margin-top: 0.5rem;
  padding-top: 0.5rem;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.85rem;
  opacity: 0.8;
}

.canvas-stack {
  position: relative;
  display: inline-block;
}

.canvas-stack canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.terrain-overlay {
  position: absolute;
  display: grid;
  grid-template-columns: 1fr 1fr;
  grid-template-rows: 1fr 1fr;
  outline: 2px dashed #ffcc00;
}

.terrain-overlay .tq {
  cursor: pointer;
  box-sizing: border-box;
  border: 1px solid rgba(0, 0, 0, 0.35);
  opacity: 0.6;
}

.terrain-overlay .tq:hover {
  opacity: 0.85;
}

.terrain-editor {
  margin-top: 0.75rem;
  padding-top: 0.5rem;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
}

.terrain-bar {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.colors-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
  margin-top: 0.5rem;
}

.color-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid transparent;
  border-radius: 999px;
  padding: 0.15rem 0.6rem 0.15rem 0.3rem;
  font-size: 0.78rem;
  color: inherit;
  cursor: pointer;
}

.color-chip.active {
  background: rgba(255, 255, 255, 0.15);
}

.color-chip .remove-color {
  font-size: 0.65rem;
  opacity: 0.5;
}

.color-chip .remove-color:hover {
  opacity: 1;
}

.color-chip .swatch {
  width: 0.9rem;
  height: 0.9rem;
  border-radius: 50%;
  display: inline-block;
}

.add-color-row {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin-top: 0.4rem;
}

/* A proposito con mas peso visual que .terrain-editor/.anim-editor (borde de
   acento + fondo propio, en vez del header liviano que comparten esas dos):
   viven dentro del mismo panel "Tileset" pero, a diferencia de Terrain Sets
   o Animacion, esto es lo primero que hay que notar de un tileset nuevo --
   y antes de este cambio quedaba mezclado mas abajo, facil de pasar por
   alto (ver tambien groupsSectionRef/scrollIntoView en el script). */
.tile-groups-editor {
  margin-top: 0.75rem;
  padding: 0.5rem 0.6rem;
  border: 1px solid rgba(91, 141, 239, 0.35);
  border-left: 3px solid #5B8DEF;
  border-radius: 6px;
  background: rgba(91, 141, 239, 0.08);
}

.tile-groups-editor .section-header {
  font-weight: 600;
}

.tile-groups-editor .pi-th-large {
  color: #5B8DEF;
}

.add-group-row {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin: 0.5rem 0;
}

.tile-group-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.3rem 0.5rem;
  border-radius: 4px;
  cursor: pointer;
}

.tile-group-row:hover {
  background: rgba(255, 255, 255, 0.05);
}

.tile-group-row.active {
  background: rgba(91, 141, 239, 0.2);
}

.tile-group-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tile-group-size {
  opacity: 0.6;
  font-size: 0.78rem;
}

.hint {
  margin: 0.5rem 0 0;
  font-size: 0.78rem;
  opacity: 0.7;
}
</style>
