<script setup>
import {computed, ref, toRaw, watch} from 'vue'
import Dialog from 'primevue/dialog'
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import {editor, activeTileset, tileCollisionObjects, setTileCollisionObjects} from '../store/editor'
import {strings} from '../strings'

const visible = defineModel('visible', {default: false})

// Tamano fijo de ampliacion: a la escala nativa del tile (16/32/64px, lo
// normal) seria imposible dibujar una forma de colision con precision.
const ZOOM = 8

const bundle = computed(() => activeTileset())
const tileset = computed(() => bundle.value?.tileset ?? null)
const firstGid = computed(() => editor.mapData?.tilesets?.[editor.activeTilesetIndex]?.firstgid ?? 1)
const localId = computed(() => editor.selectedGid - firstGid.value)
const isCollection = computed(() => !tileset.value?.image)

// En modo coleccion cada tile tiene su propio ancho/alto de imagen (ej. un
// edificio mas grande que la grilla); en modo imagen unica todos comparten
// el tamano de celda del tileset.
const tileSize = computed(() => {
  if (!tileset.value) return {w: 0, h: 0}
  if (isCollection.value) {
    const tile = tileset.value.tiles?.find((t) => t.id === localId.value)
    return {w: tile?.imagewidth ?? 0, h: tile?.imageheight ?? 0}
  }
  return {w: tileset.value.tilewidth, h: tileset.value.tileheight}
})

const toolOptions = computed(() => [
  {value: 'select', icon: 'pi pi-arrows-alt', title: strings.tileCollisionDialog.tools.select},
  {value: 'rect', icon: 'pi pi-stop', title: strings.tileCollisionDialog.tools.rect},
  {value: 'ellipse', icon: 'pi pi-circle', title: strings.tileCollisionDialog.tools.ellipse},
  {value: 'point', icon: 'pi pi-map-marker', title: strings.tileCollisionDialog.tools.point},
])
const tool = ref('rect')

const canvasRef = ref(null)
// Copia de trabajo en pixeles del tile (sin el factor ZOOM); no toca
// editor.mapData hasta "Save", asi que cancelar de verdad descarta todo.
const shapes = ref([])
const selectedIndex = ref(null)
let bgImage = null
let dragStart = null
let previewShape = null

// Mover/redimensionar una forma ya puesta, con la herramienta 'select':
// dragMode null mientras no se esta arrastrando nada; 'move' arrastra toda
// la forma; 'resize' arrastra una esquina puntual (dragHandle). dragOrigin y
// dragShapeStart son el punto del mouse y la geometria de la forma al
// EMPEZAR el arrastre -- todo delta se calcula contra ese snapshot fijo, no
// acumulando frame a frame, para que no se vaya acumulando error de redondeo.
let dragMode = null
let dragHandle = null
let dragOrigin = null
let dragShapeStart = null
const HANDLE_HIT_RADIUS = 6 / ZOOM

function handlePositions(obj) {
  return {
    tl: {x: obj.x, y: obj.y},
    tr: {x: obj.x + obj.width, y: obj.y},
    bl: {x: obj.x, y: obj.y + obj.height},
    br: {x: obj.x + obj.width, y: obj.y + obj.height},
  }
}

function hitTestHandle(obj, x, y) {
  for (const [name, pos] of Object.entries(handlePositions(obj))) {
    if (Math.hypot(pos.x - x, pos.y - y) <= HANDLE_HIT_RADIUS) return name
  }
  return null
}

// Redimensiona desde una esquina: el lado opuesto al que se arrastra queda
// fijo, el ancho/alto nuevo sale de la distancia a ese punto fijo. Si se
// arrastra mas alla del punto opuesto, el rectangulo se da vuelta (cambia
// cual esquina es el nuevo top-left) en vez de guardar ancho/alto negativo
// -- mismo criterio que ya usa el dibujo de una forma nueva mas abajo.
function applyResize(shape, start, handle, dx, dy) {
  let left = start.x
  let top = start.y
  let right = start.x + start.width
  let bottom = start.y + start.height
  if (handle === 'tl') { left += dx; top += dy }
  else if (handle === 'tr') { right += dx; top += dy }
  else if (handle === 'bl') { left += dx; bottom += dy }
  else if (handle === 'br') { right += dx; bottom += dy }
  shape.x = Math.min(left, right)
  shape.y = Math.min(top, bottom)
  shape.width = Math.abs(right - left)
  shape.height = Math.abs(bottom - top)
}

watch(visible, (open) => {
  if (!open) return
  shapes.value = structuredClone(toRaw(tileCollisionObjects(localId.value)))
  selectedIndex.value = null
  tool.value = 'rect'
  loadBackground()
})

// flush:'post' por la misma razon que en TilesetPalette.vue: el <canvas> de
// este dialogo recien existe en el DOM una vez que Vue procesa el v-if de
// PrimeVue Dialog para mostrar su contenido, no antes.
watch(visible, () => render(), {flush: 'post'})

function loadBackground() {
  if (!tileset.value) return
  const img = new Image()
  img.onload = () => {
    bgImage = img
    render()
  }
  img.src = isCollection.value ? bundle.value.tileImageUrls?.[String(localId.value)] : bundle.value.tilesetImageDataUrl
}

function render() {
  const canvas = canvasRef.value
  if (!canvas || !tileset.value) return
  const {w, h} = tileSize.value
  if (!w || !h) return
  canvas.width = w * ZOOM
  canvas.height = h * ZOOM
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = false
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  if (bgImage) {
    if (isCollection.value) {
      ctx.drawImage(bgImage, 0, 0, w * ZOOM, h * ZOOM)
    } else {
      const columns = tileset.value.columns
      const col = localId.value % columns
      const row = Math.floor(localId.value / columns)
      ctx.drawImage(bgImage, col * w, row * h, w, h, 0, 0, w * ZOOM, h * ZOOM)
    }
  }
  shapes.value.forEach((obj, index) => {
    const selected = index === selectedIndex.value
    drawShape(ctx, obj, selected, false)
    if (selected && !obj.point) drawHandles(ctx, obj)
  })
  if (previewShape) drawShape(ctx, previewShape, false, true)
}

function drawHandles(ctx, obj) {
  ctx.fillStyle = '#ffcc00'
  for (const pos of Object.values(handlePositions(obj))) {
    ctx.fillRect(pos.x * ZOOM - 4, pos.y * ZOOM - 4, 8, 8)
  }
}

function drawShape(ctx, obj, selected, preview) {
  ctx.lineWidth = selected ? 3 : 2
  ctx.strokeStyle = selected ? '#ffcc00' : '#5B8DEF'
  ctx.fillStyle = preview ? 'rgba(91,141,239,0.3)' : 'rgba(91,141,239,0.18)'
  if (obj.point) {
    ctx.beginPath()
    ctx.arc(obj.x * ZOOM, obj.y * ZOOM, 4, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    return
  }
  const x = obj.x * ZOOM
  const y = obj.y * ZOOM
  const w = obj.width * ZOOM
  const h = obj.height * ZOOM
  if (obj.ellipse) {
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
  const scaleX = canvas.width / rect.width
  const scaleY = canvas.height / rect.height
  return {
    x: ((ev.clientX - rect.left) * scaleX) / ZOOM,
    y: ((ev.clientY - rect.top) * scaleY) / ZOOM,
  }
}

function hitTest(x, y) {
  for (let i = shapes.value.length - 1; i >= 0; i--) {
    const obj = shapes.value[i]
    if (obj.point) {
      if (Math.hypot(obj.x - x, obj.y - y) <= 4 / ZOOM) return i
      continue
    }
    if (obj.ellipse) {
      const cx = obj.x + obj.width / 2
      const cy = obj.y + obj.height / 2
      const rx = Math.abs(obj.width) / 2 || 0.0001
      const ry = Math.abs(obj.height) / 2 || 0.0001
      if (((x - cx) ** 2) / (rx * rx) + ((y - cy) ** 2) / (ry * ry) <= 1) return i
      continue
    }
    const x0 = Math.min(obj.x, obj.x + obj.width)
    const x1 = Math.max(obj.x, obj.x + obj.width)
    const y0 = Math.min(obj.y, obj.y + obj.height)
    const y1 = Math.max(obj.y, obj.y + obj.height)
    if (x >= x0 && x <= x1 && y >= y0 && y <= y1) return i
  }
  return -1
}

function onMouseDown(ev) {
  const {x, y} = toTilePoint(ev)
  if (tool.value === 'select') {
    const selected = selectedIndex.value !== null ? shapes.value[selectedIndex.value] : null
    const handle = selected && !selected.point ? hitTestHandle(selected, x, y) : null
    if (handle) {
      dragMode = 'resize'
      dragHandle = handle
      dragOrigin = {x, y}
      dragShapeStart = {...selected}
      return
    }
    const hit = hitTest(x, y)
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
  setTileCollisionObjects(localId.value, shapes.value)
  visible.value = false
}
</script>

<template>
  <Dialog v-model:visible="visible" :header="strings.tileCollisionDialog.header" modal :style="{width: '32rem'}">
    <template v-if="tileset">
      <p class="hint">
        {{ strings.tileCollisionDialog.hint(localId) }}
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
      </div>
      <div class="canvas-wrap">
        <canvas
            ref="canvasRef"
            @mousedown="onMouseDown"
            @mousemove="onMouseMove"
            @mouseup="onMouseUp"
            @mouseleave="onMouseUp"
        ></canvas>
      </div>
      <p v-if="!shapes.length" class="hint">{{ strings.tileCollisionDialog.noShapes }}</p>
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

.canvas-wrap {
  display: flex;
  justify-content: center;
  background: repeating-conic-gradient(rgba(255, 255, 255, 0.06) 0% 25%, transparent 0% 50%) 50% / 16px 16px;
  padding: 0.5rem;
  border-radius: 4px;
}

canvas {
  image-rendering: pixelated;
  cursor: crosshair;
}
</style>
