<script setup>
import {computed, ref, watch} from 'vue'
import Dialog from 'primevue/dialog'
import Button from 'primevue/button'
import {editor, tileAboveCharIn, setTileAboveCharIn} from '../store/editor'
import {strings} from '../strings'

// TileGroupAboveCharDialog.vue NO guarda nada propio del grupo (a diferencia
// de TileGroupCollisionDialog.vue, que si tiene una colision con referencia
// viva): "aboveChar" ya es una propiedad POR TILE (ver tile-metadata.js), asi
// que esto es solo una forma comoda de prender/apagar esa misma propiedad en
// varios tiles del grupo de una sola vez, clickeando sobre su dibujo tal como
// se ve en la hoja del tileset -- cada clic se aplica al toque (como el
// casillero individual de TilesetPalette.vue), por eso no hay boton "Guardar".
const props = defineProps({
  tilesetIndex: {type: Number, required: true},
  group: {type: Object, default: null},
})
const visible = defineModel('visible', {default: false})

// Mismos pasos de zoom que TileGroupCollisionDialog.vue (y mismo motivo:
// grupos de distinto tamano de tile necesitan distinto zoom para entrar
// comodos en el dialogo sin forzar scroll).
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

const pixelSize = computed(() => ({
  w: (props.group?.width ?? 0) * (tileset.value?.tilewidth ?? 0),
  h: (props.group?.height ?? 0) * (tileset.value?.tileheight ?? 0),
}))

function localIdAt(col, row) {
  const columns = tileset.value.columns
  const originCol = props.group.tile % columns
  const originRow = Math.floor(props.group.tile / columns)
  return (originRow + row) * columns + (originCol + col)
}

const canvasRef = ref(null)
let bgImage = null

watch(visible, (open) => {
  if (!open) return
  loadBackground()
})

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
  if (!canvas || !w || !h || !props.group) return
  // Mismo ajuste de devicePixelRatio que TileGroupCollisionDialog.vue (ver su
  // comentario): sin esto, con escalado fraccional de pantalla el dibujo sale
  // borroso sin importar image-rendering:pixelated.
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

  const tw = tileset.value.tilewidth
  const th = tileset.value.tileheight
  const columns = tileset.value.columns

  for (let r = 0; r < props.group.height; r++) {
    for (let c = 0; c < props.group.width; c++) {
      const localId = localIdAt(c, r)
      const x = c * tw * zoom.value
      const y = r * th * zoom.value
      const cw = tw * zoom.value
      const ch = th * zoom.value
      if (bgImage) {
        const sx = (localId % columns) * tw
        const sy = Math.floor(localId / columns) * th
        ctx.drawImage(bgImage, sx, sy, tw, th, x, y, cw, ch)
      }
      if (tileAboveCharIn(props.tilesetIndex, localId)) {
        ctx.fillStyle = 'rgba(255, 204, 0, 0.35)'
        ctx.fillRect(x, y, cw, ch)
        ctx.strokeStyle = '#ffcc00'
        ctx.lineWidth = 2
        ctx.strokeRect(x + 1, y + 1, cw - 2, ch - 2)
      }
    }
  }

  ctx.strokeStyle = 'rgba(255,255,255,0.15)'
  ctx.lineWidth = 1
  for (let c = 1; c < props.group.width; c++) {
    ctx.beginPath()
    ctx.moveTo(c * tw * zoom.value, 0)
    ctx.lineTo(c * tw * zoom.value, cssHeight)
    ctx.stroke()
  }
  for (let r = 1; r < props.group.height; r++) {
    ctx.beginPath()
    ctx.moveTo(0, r * th * zoom.value)
    ctx.lineTo(cssWidth, r * th * zoom.value)
    ctx.stroke()
  }
}

watch(visible, () => render(), {flush: 'post'})

function onCellClick(ev) {
  const canvas = canvasRef.value
  const rect = canvas.getBoundingClientRect()
  const cssWidth = parseFloat(canvas.style.width) || rect.width
  const cssHeight = parseFloat(canvas.style.height) || rect.height
  const scaleX = cssWidth / rect.width
  const scaleY = cssHeight / rect.height
  const x = (ev.clientX - rect.left) * scaleX
  const y = (ev.clientY - rect.top) * scaleY
  const tw = tileset.value.tilewidth * zoom.value
  const th = tileset.value.tileheight * zoom.value
  const col = Math.floor(x / tw)
  const row = Math.floor(y / th)
  if (col < 0 || col >= props.group.width || row < 0 || row >= props.group.height) return
  const localId = localIdAt(col, row)
  setTileAboveCharIn(props.tilesetIndex, localId, !tileAboveCharIn(props.tilesetIndex, localId))
  render()
}
</script>

<template>
  <Dialog v-model:visible="visible" :header="strings.tileGroupAboveCharDialog.header" modal :style="{width: 'min(90vw, 36rem)'}">
    <template v-if="group">
      <p class="hint">{{ strings.tileGroupAboveCharDialog.hint(group.name) }}</p>
      <div class="toolbar">
        <span class="zoom-group">
          <Button icon="pi pi-search-minus" text size="small" :disabled="zoom === ZOOM_STEPS[0]"
                  :title="strings.tileCollisionDialog.zoomOut" @click="zoomOut"/>
          <span class="zoom-value">{{ zoom }}x</span>
          <Button icon="pi pi-search-plus" text size="small" :disabled="zoom === ZOOM_STEPS[ZOOM_STEPS.length - 1]"
                  :title="strings.tileCollisionDialog.zoomIn" @click="zoomIn"/>
        </span>
      </div>
      <div class="canvas-wrap">
        <canvas ref="canvasRef" @click="onCellClick"></canvas>
      </div>
    </template>
    <template #footer>
      <Button :label="strings.tileGroupAboveCharDialog.close" @click="visible = false"/>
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
  background: repeating-conic-gradient(rgba(255, 255, 255, 0.06) 0% 25%, transparent 0% 50%) 50% / 16px 16px;
  padding: 0.5rem;
  border-radius: 4px;
  max-height: 65vh;
  overflow: auto;
}

canvas {
  image-rendering: pixelated;
  cursor: pointer;
}
</style>
