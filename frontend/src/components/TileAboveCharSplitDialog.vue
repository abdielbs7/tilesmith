<script setup>
import {computed, onMounted, onUnmounted, ref, watch} from 'vue'
import Dialog from 'primevue/dialog'
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import {editor, activeTileset, tileAboveCharSplit, setTileAboveCharSplit} from '../store/editor'
import {strings} from '../strings'

// Sin props: resuelve el tile igual que TileCollisionDialog.vue (editor.
// selectedGid + editor.activeTilesetIndex), para abrirse desde el mismo
// lugar de TilesetPalette.vue sin tener que pasarle nada.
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

const bundle = computed(() => activeTileset())
const tileset = computed(() => bundle.value?.tileset ?? null)
const firstGid = computed(() => editor.mapData?.tilesets?.[editor.activeTilesetIndex]?.firstgid ?? 1)
const localId = computed(() => editor.selectedGid - firstGid.value)
const isCollection = computed(() => !tileset.value?.image)

// En modo coleccion cada tile trae su propio ancho/alto (ver TileCollisionDialog.vue).
const tileSize = computed(() => {
  if (!tileset.value) return {w: 0, h: 0}
  if (isCollection.value) {
    const tile = tileset.value.tiles?.find((t) => t.id === localId.value)
    return {w: tile?.imagewidth ?? 0, h: tile?.imageheight ?? 0}
  }
  return {w: tileset.value.tilewidth, h: tileset.value.tileheight}
})

// previewSplit es una copia de trabajo (0..1): se actualiza en vivo mientras
// se arrastra la linea, pero recien se aplica (setTileAboveCharSplit, un
// solo snapshot de undo) al soltar el mouse -- ir aplicando cada pixel de
// movimiento ensuciaria el historial de deshacer con un paso por frame.
const previewSplit = ref(0)
const canvasRef = ref(null)
let bgImage = null
let dragging = false

// Input numerico como alternativa a arrastrar la linea -- bug reportado:
// "es tedioso manejar la bolita/arrastre, a veces se me queda el click
// pegado". Aplica de una (igual que setWholeTile/setNone), no hay paso de
// guardar en este dialogo.
const previewPercent = computed({
  get: () => Math.round(previewSplit.value * 100),
  set: (value) => {
    previewSplit.value = Math.min(100, Math.max(0, value ?? 0)) / 100
    setTileAboveCharSplit(localId.value, previewSplit.value)
    render()
  },
})

watch(visible, (open) => {
  if (!open) return
  previewSplit.value = tileAboveCharSplit(localId.value)
  loadBackground()
})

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
  const dpr = window.devicePixelRatio || 1
  const cssWidth = w * zoom.value
  const cssHeight = h * zoom.value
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
      ctx.drawImage(bgImage, 0, 0, cssWidth, cssHeight)
    } else {
      const columns = tileset.value.columns
      const col = localId.value % columns
      const row = Math.floor(localId.value / columns)
      ctx.drawImage(bgImage, col * w, row * h, w, h, 0, 0, cssWidth, cssHeight)
    }
  }

  const splitY = previewSplit.value * cssHeight
  if (previewSplit.value > 0) {
    ctx.fillStyle = 'rgba(255, 204, 0, 0.3)'
    ctx.fillRect(0, 0, cssWidth, splitY)
  }
  ctx.strokeStyle = '#ffcc00'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(0, splitY)
  ctx.lineTo(cssWidth, splitY)
  ctx.stroke()
}

function splitFromEvent(ev) {
  const canvas = canvasRef.value
  const rect = canvas.getBoundingClientRect()
  const cssHeight = parseFloat(canvas.style.height) || rect.height
  const scaleY = cssHeight / rect.height
  const y = (ev.clientY - rect.top) * scaleY
  return Math.min(1, Math.max(0, y / cssHeight))
}

function onMouseDown(ev) {
  dragging = true
  previewSplit.value = splitFromEvent(ev)
  render()
}

function onMouseMove(ev) {
  if (!dragging || !canvasRef.value) return
  previewSplit.value = splitFromEvent(ev)
  render()
}

function onMouseUp() {
  if (!dragging) return
  dragging = false
  setTileAboveCharSplit(localId.value, previewSplit.value)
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

function setWholeTile() {
  previewSplit.value = 1
  setTileAboveCharSplit(localId.value, 1)
  render()
}

function setNone() {
  previewSplit.value = 0
  setTileAboveCharSplit(localId.value, 0)
  render()
}

// mousemove tambien en window, no solo en el canvas: si no, arrastrar
// rapido y salir del lienzo antes de soltar el click dejaba la linea
// "pegada" sin seguir al mouse hasta volver a entrar -- bug reportado
// ("se me queda el click pegado y sigue arrastrado aunque sali de ella").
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
  <Dialog v-model:visible="visible" :header="strings.tileAboveCharSplitDialog.header" modal :style="{width: 'min(90vw, 36rem)'}">
    <template v-if="tileset">
      <p class="hint">{{ strings.tileAboveCharSplitDialog.hint(localId) }}</p>
      <div class="toolbar">
        <Button :label="strings.tileAboveCharSplitDialog.none" text size="small" :disabled="previewSplit <= 0" @click="setNone"/>
        <InputNumber v-model="previewPercent" size="small" :min="0" :max="100" suffix="%" class="percent-input"/>
        <Button :label="strings.tileAboveCharSplitDialog.wholeTile" text size="small" :disabled="previewSplit >= 1" @click="setWholeTile"/>
        <span class="zoom-group">
          <Button icon="pi pi-search-minus" text size="small" :disabled="zoom === ZOOM_STEPS[0]"
                  :title="strings.tileCollisionDialog.zoomOut" @click="zoomOut"/>
          <span class="zoom-value">{{ zoom }}x</span>
          <Button icon="pi pi-search-plus" text size="small" :disabled="zoom === ZOOM_STEPS[ZOOM_STEPS.length - 1]"
                  :title="strings.tileCollisionDialog.zoomIn" @click="zoomIn"/>
        </span>
      </div>
      <div class="canvas-wrap" @wheel="onWheel">
        <canvas ref="canvasRef" @mousedown="onMouseDown"></canvas>
      </div>
      <p class="hint">{{ strings.tileAboveCharSplitDialog.percent(Math.round(previewSplit * 100)) }}</p>
    </template>
    <template #footer>
      <Button :label="strings.tileAboveCharSplitDialog.close" @click="visible = false"/>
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

.percent-input {
  width: 6rem;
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
  cursor: ns-resize;
}
</style>
