<script setup>
import {computed, onMounted, onUnmounted, ref, toRaw, watch} from 'vue'
import Dialog from 'primevue/dialog'
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import {editor, activeTileset, tileCollisionObjects, setTileCollisionObjects} from '../store/editor'
import {handlePositions, hitTestHandle, applyResize, hitTestShapeList} from '../lib/collisionShapeGeometry.js'
import {strings} from '../strings'

const visible = defineModel('visible', {default: false})

// Zoom ajustable (y no un numero fijo): a la escala nativa del tile
// (16/32/64px, lo normal) seria imposible dibujar una forma de colision con
// precision, pero un solo valor fijo de todas formas fuerza la vista para
// tiles chicos (bug reportado: "me canso la vista" editando colision) --
// pasos bastante mas grandes que los del zoom del mapa/paleta (ver
// view.js/ZOOM_STEPS) porque aca se mira UN tile solo, hay mucho mas lugar
// en pantalla para agrandarlo. No se reinicia entre tiles ni al reabrir el
// dialogo (fuera del watch(visible) de abajo), para no tener que reajustarlo
// cada vez.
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

// Margen alrededor del tile para poder dibujar/arrastrar una forma MAS
// GRANDE que el tile mismo (bug reportado: "el final esta muy pegado al
// tile, preferiria moverme libre") -- el area de margen queda transparente
// (el fondo a cuadros de .canvas-wrap se ve a traves), asi que no hace falta
// dibujar nada ahi aparte del contenido ya existente corrido.
const MARGIN_RATIO = 0.5
const margin = computed(() => ({w: tileSize.value.w * MARGIN_RATIO, h: tileSize.value.h * MARGIN_RATIO}))

const toolOptions = computed(() => [
  {value: 'select', icon: 'pi pi-arrows-alt', title: strings.tileCollisionDialog.tools.select},
  {value: 'rect', icon: 'pi pi-stop', title: strings.tileCollisionDialog.tools.rect},
  {value: 'ellipse', icon: 'pi pi-circle', title: strings.tileCollisionDialog.tools.ellipse},
  {value: 'point', icon: 'pi pi-map-marker', title: strings.tileCollisionDialog.tools.point},
])
const tool = ref('rect')

const canvasRef = ref(null)
const wrapRef = ref(null)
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
  shapes.value = structuredClone(toRaw(tileCollisionObjects(localId.value)))
  selectedIndex.value = null
  // 'select' si ya hay algo que mover/ajustar (lo mas comun al reabrir un
  // tile ya trabajado: querer corregir la forma existente, no agregar otra
  // encima sin querer); 'rect' solo cuando el tile arranca vacio, para poder
  // dibujar la primera forma de una.
  tool.value = shapes.value.length ? 'select' : 'rect'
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
    if (isCollection.value) {
      ctx.drawImage(bgImage, mw, mh, w * zoom.value, h * zoom.value)
    } else {
      const columns = tileset.value.columns
      const col = localId.value % columns
      const row = Math.floor(localId.value / columns)
      ctx.drawImage(bgImage, col * w, row * h, w, h, mw, mh, w * zoom.value, h * zoom.value)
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
  const mw = margin.value.w * zoom.value
  const mh = margin.value.h * zoom.value
  ctx.fillStyle = '#ffcc00'
  for (const pos of Object.values(handlePositions(obj))) {
    ctx.fillRect(mw + pos.x * zoom.value - 4, mh + pos.y * zoom.value - 4, 8, 8)
  }
}

function drawShape(ctx, obj, selected, preview) {
  const mw = margin.value.w * zoom.value
  const mh = margin.value.h * zoom.value
  ctx.lineWidth = selected ? 3 : 2
  ctx.strokeStyle = selected ? '#ffcc00' : '#5B8DEF'
  ctx.fillStyle = preview ? 'rgba(91,141,239,0.3)' : 'rgba(91,141,239,0.18)'
  if (obj.point) {
    ctx.beginPath()
    ctx.arc(mw + obj.x * zoom.value, mh + obj.y * zoom.value, 4, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    return
  }
  const x = mw + obj.x * zoom.value
  const y = mh + obj.y * zoom.value
  const w = obj.width * zoom.value
  const h = obj.height * zoom.value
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
  setTileCollisionObjects(localId.value, shapes.value)
  visible.value = false
}

// mousemove y mouseup en window, no solo en el canvas: si no, arrastrar
// rapido y salir del lienzo (facil ahora que se puede dibujar mas alla del
// tile) dejaba la forma "pegada" sin seguir al mouse hasta volver a entrar --
// bug reportado ("se me queda el click pegado y sigue arrastrado aunque sali
// de ella"). Ver el mismo comentario en TileGroupCollisionDialog.vue.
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
  <Dialog v-model:visible="visible" :header="strings.tileCollisionDialog.header" modal :style="{width: 'min(90vw, 44rem)'}">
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
