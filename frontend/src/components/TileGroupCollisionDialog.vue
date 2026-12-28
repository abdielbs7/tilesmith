<script setup>
import {computed, onMounted, onUnmounted, ref, toRaw, watch} from 'vue'
import Dialog from 'primevue/dialog'
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import {editor, tileGroupCollisionShapes, setTileGroupCollisionShapes} from '../store/editor'
import {handlePositions, hitTestHandle, applyResize, hitTestShapeList} from '../lib/collisionShapeGeometry.js'
import {strings} from '../strings'

// TileGroupCollisionDialog.vue edita la colision de la PLANTILLA de un grupo
// de tiles (tileset.tilegroups[i].collision), no la de un objeto ya
// estampado -- es una referencia viva (ver tile-groups.js): todo objeto
// estampado de este grupo la resuelve en el momento (resolveTileGroupForInstance),
// asi que guardar aca actualiza de una tanto los futuros estampados como los
// que ya estan puestos en el mapa. Calco estructural de TileCollisionDialog.vue
// (misma geometria/arrastre/zoom, de collisionShapeGeometry.js), cambiando
// solo de donde sale el fondo: aca es directo del patron fijo de tiles del
// grupo en la hoja del tileset, nunca de una celda ya pintada en el mapa.
const props = defineProps({
  tilesetIndex: {type: Number, required: true},
  group: {type: Object, default: null},
})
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

const bundle = computed(() => editor.tilesets[props.tilesetIndex] ?? null)
const tileset = computed(() => bundle.value?.tileset ?? null)

// Tamano del lienzo en pixeles de tile: el patron fijo del grupo
// (group.width x group.height CELDAS), no el tamano de un objeto ya
// estampado -- por eso no hace falta mirar ningun objeto del mapa aca.
const pixelSize = computed(() => ({
  w: (props.group?.width ?? 0) * (tileset.value?.tilewidth ?? 0),
  h: (props.group?.height ?? 0) * (tileset.value?.tileheight ?? 0),
}))

// Margen alrededor del grupo para dibujar/arrastrar una forma MAS GRANDE que
// el grupo mismo -- ver el mismo comentario en TileCollisionDialog.vue.
const MARGIN_RATIO = 0.5
const margin = computed(() => ({w: pixelSize.value.w * MARGIN_RATIO, h: pixelSize.value.h * MARGIN_RATIO}))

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
let bgImage = null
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
  shapes.value = structuredClone(toRaw(tileGroupCollisionShapes(props.group)))
  selectedIndex.value = null
  tool.value = shapes.value.length ? 'select' : 'rect'
  loadBackground()
})

watch(visible, () => render(), {flush: 'post'})

function loadBackground() {
  bgImage = null
  if (!tileset.value?.image) {
    render()
    return
  }
  const img = new Image()
  img.onload = () => {
    bgImage = img
    render()
  }
  img.src = bundle.value.tilesetImageDataUrl
}

function render() {
  const canvas = canvasRef.value
  const {w, h} = pixelSize.value
  if (!canvas || !w || !h) return
  // devicePixelRatio: el lienzo se dibuja en unidades "CSS" (cssWidth x
  // cssHeight, lo que ocupa en pantalla), pero su buffer real tiene que ser
  // cssWidth*dpr para que cada pixel de pantalla tenga su propio pixel de
  // buffer -- si no, con escalado fraccional de pantalla (muy comun en
  // Linux/GNOME) el compositor termina estirando un buffer mas chico que la
  // pantalla con interpolacion suave, sin importar imageSmoothingEnabled ni
  // image-rendering:pixelated (ninguno de los dos controla ESE paso). Bug
  // reportado: "al hacer zoom se despixela".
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

  if (bgImage && props.group) {
    const tw = tileset.value.tilewidth
    const th = tileset.value.tileheight
    const columns = tileset.value.columns
    const originCol = props.group.tile % columns
    const originRow = Math.floor(props.group.tile / columns)
    for (let r = 0; r < props.group.height; r++) {
      for (let c = 0; c < props.group.width; c++) {
        const localId = (originRow + r) * columns + (originCol + c)
        const sx = (localId % columns) * tw
        const sy = Math.floor(localId / columns) * th
        ctx.drawImage(bgImage, sx, sy, tw, th, mw + c * tw * zoom.value, mh + r * th * zoom.value, tw * zoom.value, th * zoom.value)
      }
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
  setTileGroupCollisionShapes(props.group, shapes.value)
  visible.value = false
}

// mousemove y mouseup en window, no en el canvas: si no, soltar el boton del
// medio (o cualquier arrastre) fuera del lienzo -- facil a zoom alto, o ahora
// dibujando mas alla del grupo -- lo dejaria "pegado" pensando que todavia se
// esta paneando/arrastrando.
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
  <Dialog v-model:visible="visible" :header="strings.tileGroupCollisionDialog.header" modal :style="{width: 'min(90vw, 44rem)'}">
    <template v-if="group">
      <p class="hint">
        {{ strings.tileGroupCollisionDialog.hint(group.name) }}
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
      <p v-if="!shapes.length" class="hint">{{ strings.tileGroupCollisionDialog.noShapes }}</p>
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
