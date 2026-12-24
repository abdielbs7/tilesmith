<script setup>
import {computed, onMounted, ref, watch} from 'vue'
import {editor, centerViewportOn, tilesetIndexForGid} from '../store/editor'

const MAX_SIZE = 180

// Un color fijo por índice de tileset (no por "es colección o no"), para que
// el minimapa se lea de un vistazo cuando el mapa combina más de uno (ej.
// piso vs. edificios), cíclico si hubiera más tilesets que colores.
const TILESET_COLORS = [
  'rgba(130, 170, 110, 0.85)',
  'rgba(200, 170, 110, 0.85)',
  'rgba(140, 140, 220, 0.85)',
  'rgba(220, 140, 140, 0.85)',
  'rgba(140, 200, 200, 0.85)',
  'rgba(200, 140, 200, 0.85)',
]

function colorForTilesetIndex(index) {
  return TILESET_COLORS[index % TILESET_COLORS.length]
}

const canvasRef = ref(null)
const tilesetImg = ref(null)

const box = computed(() => {
  const map = editor.mapData
  if (!map) return {width: 1, height: 1, scale: 1}
  const mapW = map.width * map.tilewidth
  const mapH = map.height * map.tileheight
  const scale = Math.min(MAX_SIZE / mapW, MAX_SIZE / mapH, 1)
  return {width: Math.max(1, Math.round(mapW * scale)), height: Math.max(1, Math.round(mapH * scale)), scale}
})

// Solo vale la pena precargar la imagen real acá cuando hay un único tileset
// y es de imagen única: es el caso común (mapa solo de piso) y el resultado
// se ve mucho mejor que un bloque de color. Con más de un tileset, o uno de
// colección, se simplifica a bloques de color (ver draw): cargar acá también
// cada imagen suelta sería triplicar trabajo que MapCanvas.vue ya hace, y es
// donde de verdad importa verlo nítido.
function loadImage() {
  const onlyBundle = editor.tilesets.length === 1 ? editor.tilesets[0] : null
  if (!onlyBundle?.tilesetImageDataUrl) {
    tilesetImg.value = null
    requestDraw()
    return
  }
  const img = new Image()
  img.onload = () => {
    tilesetImg.value = img
    draw()
  }
  img.src = onlyBundle.tilesetImageDataUrl
}

let rafPending = false
function requestDraw() {
  if (rafPending) return
  rafPending = true
  requestAnimationFrame(() => {
    rafPending = false
    draw()
  })
}

function draw() {
  const canvas = canvasRef.value
  const map = editor.mapData
  if (!canvas || !map) return
  const {width, height, scale} = box.value
  canvas.width = width
  canvas.height = height

  const ctx = canvas.getContext('2d')
  ctx.fillStyle = map.backgroundcolor || '#11141c'
  ctx.fillRect(0, 0, width, height)

  const tw = map.tilewidth * scale
  const th = map.tileheight * scale
  const onlyTileset = editor.tilesets.length === 1 ? editor.tilesets[0].tileset : null
  const useRealPixels = !!onlyTileset?.image && !!tilesetImg.value
  const columns = onlyTileset?.columns ?? 0
  const onlyFirstGid = map.tilesets?.[0]?.firstgid ?? 1

  for (const layer of map.layers) {
    if (!layer.visible || layer.type !== 'tilelayer') continue
    for (let row = 0; row < layer.height; row++) {
      for (let col = 0; col < layer.width; col++) {
        const gid = layer.data[row * layer.width + col] & 0x1fffffff
        if (gid === 0) continue

        if (useRealPixels) {
          const localId = gid - onlyFirstGid
          if (localId < 0 || !columns) continue
          const sx = (localId % columns) * map.tilewidth
          const sy = Math.floor(localId / columns) * map.tileheight
          ctx.drawImage(tilesetImg.value, sx, sy, map.tilewidth, map.tileheight, col * tw, row * th, tw, th)
          continue
        }

        const tilesetIndex = tilesetIndexForGid(gid)
        if (tilesetIndex === -1) continue
        ctx.fillStyle = colorForTilesetIndex(tilesetIndex)
        ctx.fillRect(col * tw, row * th, Math.max(tw, 1), Math.max(th, 1))
      }
    }
  }

  drawViewportRect(ctx, width, height)
}

function drawViewportRect(ctx, width, height) {
  const map = editor.mapData
  const vp = editor.viewport
  const contentW = map.width * map.tilewidth * editor.zoom
  const contentH = map.height * map.tileheight * editor.zoom
  if (contentW <= 0 || contentH <= 0 || !vp.clientWidth || !vp.clientHeight) return

  const rx = (vp.scrollLeft / contentW) * width
  const ry = (vp.scrollTop / contentH) * height
  const rw = (vp.clientWidth / contentW) * width
  const rh = (vp.clientHeight / contentH) * height
  ctx.strokeStyle = '#5B8DEF'
  ctx.lineWidth = 2
  ctx.strokeRect(rx + 1, ry + 1, Math.max(rw - 2, 1), Math.max(rh - 2, 1))
}

function onClick(ev) {
  const canvas = canvasRef.value
  const map = editor.mapData
  if (!canvas || !map) return
  const rect = canvas.getBoundingClientRect()
  const scaleX = canvas.width / rect.width
  const scaleY = canvas.height / rect.height
  const x = (ev.clientX - rect.left) * scaleX
  const y = (ev.clientY - rect.top) * scaleY
  const {scale} = box.value
  centerViewportOn((x / scale) * editor.zoom, (y / scale) * editor.zoom)
}

onMounted(loadImage)
// mapData se reasigna entero (no en el lugar) en cada mapa nuevo/abierto o
// tileset agregado — justo cuando hay que decidir de nuevo si se puede usar
// la imagen real o conviene pasar a bloques de color.
watch(() => editor.mapData, loadImage)
watch(() => editor.mapData, requestDraw, {deep: true})
watch(() => editor.viewport, requestDraw, {deep: true})
watch(() => editor.zoom, requestDraw)
</script>

<template>
  <canvas
      ref="canvasRef"
      class="minimap"
      :width="box.width"
      :height="box.height"
      @click="onClick"
      title="Click para saltar a esa parte del mapa"
  ></canvas>
</template>

<style scoped>
.minimap {
  position: absolute;
  bottom: 0.75rem;
  right: 0.75rem;
  image-rendering: pixelated;
  cursor: pointer;
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.3), 0 2px 8px rgba(0, 0, 0, 0.5);
}
</style>
