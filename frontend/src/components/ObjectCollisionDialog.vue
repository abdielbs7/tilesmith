<script setup>
import {computed, onMounted, onUnmounted, ref, toRaw, watch} from 'vue'
import Dialog from 'primevue/dialog'
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import {
  editor,
  propertiesOwner,
  tilesetIndexForGid,
  objectCollisionShapes,
  setObjectCollisionShapes,
  TILE_GROUP_OBJECT_TYPE,
  FLIP_H,
  FLIP_V,
  FLIP_D,
} from '../store/editor'
import {handlePositions, hitTestHandle, applyResize, hitTestShapeList} from '../lib/collisionShapeGeometry.js'
import {drawOriented} from '../lib/canvasOrient.js'
import {strings} from '../strings'

// ObjectCollisionDialog.vue es el calco de TileCollisionDialog.vue para
// definir colision atada a un OBJETO del mapa (ver object-collision.js) en
// vez de a un tile: la diferencia esta solo en de donde sale/a donde va la
// lista de formas y en el fondo que se muestra (el tamano propio del objeto
// en vez del tamano de un tile, y su arte real si lo tiene). Toda la
// interaccion de dibujar/seleccionar/arrastrar/redimensionar es identica a
// proposito -- la geometria compartida vive en collisionShapeGeometry.js
// para que las dos no se desincronicen con el tiempo.
const visible = defineModel('visible', {default: false})

const ZOOM_STEPS = [8, 12, 16, 24, 32, 48, 64]
const zoom = ref(16)

function stepZoom(direction) {
  const ordered = direction > 0 ? ZOOM_STEPS : [...ZOOM_STEPS].reverse()
  const next = ordered.find((z) => (direction > 0 ? z > zoom.value : z < zoom.value))
  zoom.value = next ?? (direction > 0 ? ZOOM_STEPS[ZOOM_STEPS.length - 1] : ZOOM_STEPS[0])
  render()
}

function zoomIn() {
  stepZoom(1)
}

function zoomOut() {
  stepZoom(-1)
}

// El objeto activo: el mismo dato reactivo que ya usa PropertiesPanel.vue
// (propertiesOwner()), asi que no hace falta pasarlo por prop -- abrir este
// dialogo solo tiene sentido con un objeto ya seleccionado.
const obj = computed(() => propertiesOwner())

// Tamano del "tile" de este dialogo: el tamano propio del objeto, con un
// piso de 32px para que un objeto puntual (0x0, como un marcador sin
// tamano) igual deje un lienzo utilizable en vez de quedar vacio.
const size = computed(() => ({
  w: obj.value?.width || 32,
  h: obj.value?.height || 32,
}))

// Margen alrededor del objeto para dibujar/arrastrar una forma MAS GRANDE
// que el objeto mismo -- ver el mismo comentario en TileCollisionDialog.vue.
const MARGIN_RATIO = 0.5
const margin = computed(() => ({w: size.value.w * MARGIN_RATIO, h: size.value.h * MARGIN_RATIO}))

const toolOptions = computed(() => [
  {value: 'select', icon: 'pi pi-arrows-alt', title: strings.tileCollisionDialog.tools.select},
  {value: 'rect', icon: 'pi pi-stop', title: strings.tileCollisionDialog.tools.rect},
  {value: 'ellipse', icon: 'pi pi-circle', title: strings.tileCollisionDialog.tools.ellipse},
  {value: 'point', icon: 'pi pi-map-marker', title: strings.tileCollisionDialog.tools.point},
])
const tool = ref('rect')

const canvasRef = ref(null)
const wrapRef = ref(null)
const shapes = ref([])
const selectedIndex = ref(null)
// Fondo: una sola imagen de tile (obj.gid) O varias celdas de un grupo de
// tiles estampado (obj.type === TILE_GROUP_OBJECT_TYPE) -- nunca las dos a
// la vez, se resuelven en loadBackground() segun que tenga el objeto. Un
// objeto suelto sin gid ni grupo se queda sin fondo (el cuadriculado de
// .canvas-wrap ya alcanza para ese caso, igual que en TileCollisionDialog).
let bgImage = null
let tileGroupCells = null
let tileGroupImages = {}
let dragStart = null
let previewShape = null

let dragMode = null
let dragHandle = null
let dragOrigin = null
let dragShapeStart = null
const HANDLE_HIT_RADIUS = computed(() => 6 / zoom.value)

// Paneo con el boton del medio, igual que en MapCanvas.vue: a zoom alto el
// lienzo se sale facil del area visible (overflow:auto en .canvas-wrap), y
// antes de esto la unica forma de llegar a esas partes era la scrollbar
// nativa -- bug reportado: "si lo agarro suficiente y se sale de los bordes
// no puedo moverme".
let panning = false
let panStart = {x: 0, y: 0, scrollLeft: 0, scrollTop: 0}

watch(visible, (open) => {
  if (!open) return
  shapes.value = structuredClone(toRaw(objectCollisionShapes(obj.value)))
  selectedIndex.value = null
  tool.value = shapes.value.length ? 'select' : 'rect'
  loadBackground()
})

watch(visible, () => render(), {flush: 'post'})

function loadBackground() {
  bgImage = null
  tileGroupCells = null
  const o = obj.value
  if (!o) {
    render()
    return
  }
  if (o.gid) {
    loadGidBackground(o.gid)
    return
  }
  if (o.type === TILE_GROUP_OBJECT_TYPE && o.sourceLayerId != null) {
    loadTileGroupBackground(o)
    return
  }
  render()
}

function loadGidBackground(rawGid) {
  const gid = rawGid & 0x1fffffff
  const tilesetIndex = tilesetIndexForGid(gid)
  if (tilesetIndex === -1) {
    render()
    return
  }
  const bundle = editor.tilesets[tilesetIndex]
  const firstGid = editor.mapData.tilesets[tilesetIndex].firstgid
  const localId = gid - firstGid
  const img = new Image()
  img.onload = () => {
    bgImage = {img, tilesetIndex, localId}
    render()
  }
  img.src = bundle.tileset.image ? bundle.tilesetImageDataUrl : bundle.tileImageUrls?.[String(localId)]
}

// loadTileGroupBackground recompone el arte real de un grupo de tiles
// estampado: lee los gids ACTUALES de su capa de origen (obj.sourceLayerId,
// ver syncTileGroupTilesAfterMove en tile-groups.js) en el rango de celdas
// que el marcador cubre, y precarga la imagen de cada tileset distinto que
// haga falta (en la practica casi siempre uno solo, el del tileset de donde
// se armo el grupo) antes de poder dibujar nada. Los grupos de tiles solo
// existen para tilesets de IMAGEN UNICA (ver tile-groups.js), asi que no
// hace falta contemplar el modo coleccion aca.
function loadTileGroupBackground(o) {
  const map = editor.mapData
  const layer = map.layers.find((l) => l.id === o.sourceLayerId && l.type === 'tilelayer')
  if (!layer) {
    render()
    return
  }
  const col0 = Math.floor(o.x / map.tilewidth)
  const row0 = Math.floor(o.y / map.tileheight)
  const cols = Math.max(1, Math.round(o.width / map.tilewidth))
  const rows = Math.max(1, Math.round(o.height / map.tileheight))

  const cells = []
  const neededTilesets = new Set()
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const col = col0 + c
      const row = row0 + r
      if (col < 0 || row < 0 || col >= layer.width || row >= layer.height) continue
      const rawGid = layer.data[row * layer.width + col]
      if (!rawGid) continue
      const flipH = (rawGid & FLIP_H) !== 0
      const flipV = (rawGid & FLIP_V) !== 0
      const flipD = (rawGid & FLIP_D) !== 0
      const gid = rawGid & 0x1fffffff
      const tilesetIndex = tilesetIndexForGid(gid)
      if (tilesetIndex === -1) continue
      const firstGid = map.tilesets[tilesetIndex].firstgid
      cells.push({c, r, tilesetIndex, localId: gid - firstGid, flipH, flipV, flipD})
      neededTilesets.add(tilesetIndex)
    }
  }
  if (!cells.length) {
    render()
    return
  }

  tileGroupImages = {}
  let pending = neededTilesets.size
  for (const tilesetIndex of neededTilesets) {
    const bundle = editor.tilesets[tilesetIndex]
    const img = new Image()
    img.onload = () => {
      tileGroupImages[tilesetIndex] = img
      pending -= 1
      if (pending === 0) {
        tileGroupCells = cells
        render()
      }
    }
    img.src = bundle.tilesetImageDataUrl
  }
}

function render() {
  const canvas = canvasRef.value
  const {w, h} = size.value
  if (!canvas || !w || !h) return
  // devicePixelRatio: ver el mismo comentario en TileGroupCollisionDialog.vue
  // -- bug reportado: "al hacer zoom se despixela".
  const dpr = window.devicePixelRatio || 1
  const mw = margin.value.w * zoom.value
  const mh = margin.value.h * zoom.value
  const cssWidth = w * zoom.value + mw * 2
  const cssHeight = h * zoom.value + mh * 2
  canvas.width = Math.round(cssWidth * dpr)
  canvas.height = Math.round(cssHeight * dpr)
  canvas.style.width = `${cssWidth}px`
  canvas.style.height = `${cssHeight}px`
  const ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.imageSmoothingEnabled = false
  ctx.clearRect(0, 0, cssWidth, cssHeight)

  if (bgImage) {
    const bundle = editor.tilesets[bgImage.tilesetIndex]
    if (bundle.tileset.image) {
      const tw = bundle.tileset.tilewidth
      const th = bundle.tileset.tileheight
      const columns = bundle.tileset.columns
      const col = bgImage.localId % columns
      const row = Math.floor(bgImage.localId / columns)
      ctx.drawImage(bgImage.img, col * tw, row * th, tw, th, mw, mh, w * zoom.value, h * zoom.value)
    } else {
      ctx.drawImage(bgImage.img, mw, mh, w * zoom.value, h * zoom.value)
    }
  } else if (tileGroupCells) {
    const map = editor.mapData
    const tw = map.tilewidth
    const th = map.tileheight
    for (const cell of tileGroupCells) {
      const img = tileGroupImages[cell.tilesetIndex]
      if (!img) continue
      const bundle = editor.tilesets[cell.tilesetIndex]
      const columns = bundle.tileset.columns
      const sx = (cell.localId % columns) * tw
      const sy = Math.floor(cell.localId / columns) * th
      const cx = mw + (cell.c * tw + tw / 2) * zoom.value
      const cy = mh + (cell.r * th + th / 2) * zoom.value
      drawOriented(
          ctx,
          (x, y, dw, dh) => ctx.drawImage(img, sx, sy, tw, th, x, y, dw, dh),
          cx, cy, tw * zoom.value, th * zoom.value, cell.flipH, cell.flipV, cell.flipD,
      )
    }
  }

  shapes.value.forEach((shape, index) => {
    const selected = index === selectedIndex.value
    drawShape(ctx, shape, selected, false)
    if (selected && !shape.point) drawHandles(ctx, shape)
  })
  if (previewShape) drawShape(ctx, previewShape, false, true)
}

function drawHandles(ctx, shape) {
  const mw = margin.value.w * zoom.value
  const mh = margin.value.h * zoom.value
  ctx.fillStyle = '#ffcc00'
  for (const pos of Object.values(handlePositions(shape))) {
    ctx.fillRect(mw + pos.x * zoom.value - 4, mh + pos.y * zoom.value - 4, 8, 8)
  }
}

function drawShape(ctx, shape, selected, preview) {
  const mw = margin.value.w * zoom.value
  const mh = margin.value.h * zoom.value
  ctx.lineWidth = selected ? 3 : 2
  ctx.strokeStyle = selected ? '#ffcc00' : '#5B8DEF'
  ctx.fillStyle = preview ? 'rgba(91,141,239,0.3)' : 'rgba(91,141,239,0.18)'
  if (shape.point) {
    ctx.beginPath()
    ctx.arc(mw + shape.x * zoom.value, mh + shape.y * zoom.value, 4, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    return
  }
  const x = mw + shape.x * zoom.value
  const y = mh + shape.y * zoom.value
  const w = shape.width * zoom.value
  const h = shape.height * zoom.value
  if (shape.ellipse) {
    ctx.beginPath()
    ctx.ellipse(x + w / 2, y + h / 2, Math.abs(w) / 2, Math.abs(h) / 2, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    return
  }
  ctx.fillRect(x, y, w, h)
  ctx.strokeRect(x, y, w, h)
}

function toTilePoint(ev) {
  const canvas = canvasRef.value
  const rect = canvas.getBoundingClientRect()
  const cssWidth = parseFloat(canvas.style.width) || rect.width
  const cssHeight = parseFloat(canvas.style.height) || rect.height
  const scaleX = cssWidth / rect.width
  const scaleY = cssHeight / rect.height
  return {
    x: ((ev.clientX - rect.left) * scaleX) / zoom.value - margin.value.w,
    y: ((ev.clientY - rect.top) * scaleY) / zoom.value - margin.value.h,
  }
}

// Rueda con Ctrl para zoom del lienzo, igual que TilesetPalette.vue -- sin
// esto el gesto cae en el zoom nativo del WebView y termina agrandando el
// dialogo entero en vez de solo el dibujo (bug reportado).
function onWheel(ev) {
  if (!ev.ctrlKey) return
  ev.preventDefault()
  if (ev.deltaY < 0) zoomIn()
  else zoomOut()
}

function onMouseDown(ev) {
  if (ev.button === 1) {
    ev.preventDefault()
    panning = true
    const wrap = wrapRef.value
    panStart = {x: ev.clientX, y: ev.clientY, scrollLeft: wrap.scrollLeft, scrollTop: wrap.scrollTop}
    wrap.style.cursor = 'grabbing'
    return
  }
  const {x, y} = toTilePoint(ev)
  if (tool.value === 'select') {
    const selected = selectedIndex.value !== null ? shapes.value[selectedIndex.value] : null
    const handle = selected && !selected.point ? hitTestHandle(selected, x, y, HANDLE_HIT_RADIUS.value) : null
    if (handle) {
      dragMode = 'resize'
      dragHandle = handle
      dragOrigin = {x, y}
      dragShapeStart = {...selected}
      return
    }
    const hit = hitTestShapeList(shapes.value, x, y, 4 / zoom.value)
    selectedIndex.value = hit
    if (hit !== -1) {
      dragMode = 'move'
      dragOrigin = {x, y}
      dragShapeStart = {...shapes.value[hit]}
    }
    render()
    return
  }
  if (tool.value === 'point') {
    shapes.value.push({x, y, point: true})
    render()
    return
  }
  dragStart = {x, y}
}

function onMouseMove(ev) {
  if (!canvasRef.value) return
  if (panning) {
    const wrap = wrapRef.value
    wrap.scrollLeft = panStart.scrollLeft - (ev.clientX - panStart.x)
    wrap.scrollTop = panStart.scrollTop - (ev.clientY - panStart.y)
    return
  }
  if (dragMode) {
    const {x, y} = toTilePoint(ev)
    const dx = x - dragOrigin.x
    const dy = y - dragOrigin.y
    const shape = shapes.value[selectedIndex.value]
    if (dragMode === 'move') {
      shape.x = dragShapeStart.x + dx
      shape.y = dragShapeStart.y + dy
    } else {
      applyResize(shape, dragShapeStart, dragHandle, dx, dy)
    }
    render()
    return
  }
  if (!dragStart) return
  const {x, y} = toTilePoint(ev)
  previewShape = {
    x: Math.min(dragStart.x, x),
    y: Math.min(dragStart.y, y),
    width: Math.abs(x - dragStart.x),
    height: Math.abs(y - dragStart.y),
    ellipse: tool.value === 'ellipse',
  }
  render()
}

function onMouseUp() {
  if (panning) {
    panning = false
    if (wrapRef.value) wrapRef.value.style.cursor = ''
    return
  }
  if (dragMode) {
    dragMode = null
    dragHandle = null
    dragOrigin = null
    dragShapeStart = null
    return
  }
  if (!dragStart) return
  if (previewShape && previewShape.width >= 1 && previewShape.height >= 1) {
    shapes.value.push(previewShape)
  }
  dragStart = null
  previewShape = null
  render()
}

function deleteSelected() {
  if (selectedIndex.value === null) return
  shapes.value.splice(selectedIndex.value, 1)
  selectedIndex.value = null
  render()
}

function clearAll() {
  shapes.value = []
  selectedIndex.value = null
  render()
}

function onSave() {
  setObjectCollisionShapes(obj.value, shapes.value)
  visible.value = false
}

// mousemove y mouseup en window, no en el canvas: ver el mismo comentario en
// TileCollisionDialog.vue.
onMounted(() => {
  window.addEventListener('mousemove', onMouseMove)
  window.addEventListener('mouseup', onMouseUp)
})
onUnmounted(() => {
  window.removeEventListener('mousemove', onMouseMove)
  window.removeEventListener('mouseup', onMouseUp)
})
</script>

<template>
  <Dialog v-model:visible="visible" :header="strings.objectCollisionDialog.header" modal :style="{width: 'min(90vw, 44rem)'}">
    <template v-if="obj">
      <p class="hint">
        {{ strings.objectCollisionDialog.hint(obj.name) }}
      </p>
      <div class="toolbar">
        <SelectButton v-model="tool" :options="toolOptions" optionValue="value" :allowEmpty="false">
          <template #option="{option}">
            <i :class="option.icon" :title="option.title"></i>
          </template>
        </SelectButton>
        <Button icon="pi pi-trash" text size="small" :disabled="selectedIndex === null"
                :title="strings.tileCollisionDialog.deleteSelected" @click="deleteSelected"/>
        <Button :label="strings.tileCollisionDialog.clearAll" text size="small" :disabled="!shapes.length" @click="clearAll"/>
        <span class="zoom-group">
          <Button icon="pi pi-search-minus" text size="small" :disabled="zoom === ZOOM_STEPS[0]"
                  :title="strings.tileCollisionDialog.zoomOut" @click="zoomOut"/>
          <span class="zoom-value">{{ zoom }}x</span>
          <Button icon="pi pi-search-plus" text size="small" :disabled="zoom === ZOOM_STEPS[ZOOM_STEPS.length - 1]"
                  :title="strings.tileCollisionDialog.zoomIn" @click="zoomIn"/>
        </span>
      </div>
      <div class="canvas-wrap" ref="wrapRef" @wheel="onWheel">
        <canvas
            ref="canvasRef"
            @mousedown="onMouseDown"
        ></canvas>
      </div>
      <p v-if="!shapes.length" class="hint">{{ strings.objectCollisionDialog.noShapes }}</p>
    </template>
    <template #footer>
      <Button :label="strings.common.cancel" text @click="visible = false"/>
      <Button :label="strings.tileCollisionDialog.save" @click="onSave"/>
    </template>
  </Dialog>
</template>

<style scoped>
.hint {
  margin: 0 0 0.75rem;
  font-size: 0.82rem;
  opacity: 0.7;
}

.toolbar {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.6rem;
}

.zoom-group {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin-left: auto;
}

.zoom-value {
  font-size: 0.8rem;
  opacity: 0.75;
  min-width: 2.5rem;
  text-align: center;
}

.canvas-wrap {
  display: flex;
  justify-content: center;
  align-items: center;
  background: repeating-conic-gradient(rgba(255, 255, 255, 0.06) 0% 25%, transparent 0% 50%) 50% / 16px 16px;
  padding: 0.5rem;
  border-radius: 4px;
  height: 65vh;
  overflow: auto;
}

canvas {
  image-rendering: pixelated;
  cursor: crosshair;
}
</style>
