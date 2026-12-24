<script setup>
import {computed, onMounted, ref, watch} from 'vue'
import Button from 'primevue/button'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import Tabs from 'primevue/tabs'
import TabList from 'primevue/tablist'
import Tab from 'primevue/tab'
import {
  editor,
  activeTileset,
  setActiveTilesetIndex,
  tileAnimation,
  addAnimationFrame,
  removeAnimationFrame,
  tileCollisionObjects,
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
} from '../store/editor'
import AddTilesetDialog from './AddTilesetDialog.vue'
import TileCollisionDialog from './TileCollisionDialog.vue'
import {strings} from '../strings'

const canvasRef = ref(null)
const showAddTilesetDialog = ref(false)
const showCollisionDialog = ref(false)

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

function onTabChange(value) {
  setActiveTilesetIndex(Number(value))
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
    drawGridAndSelection(ctx)
  }
  img.src = bundle.value.tilesetImageDataUrl
}

function drawGridAndSelection(ctx) {
  const tw = tileset.value.tilewidth
  const th = tileset.value.tileheight
  ctx.strokeStyle = 'rgba(255,255,255,0.25)'
  ctx.lineWidth = 1
  for (let c = 0; c <= columns.value; c++) {
    ctx.beginPath()
    ctx.moveTo(c * tw + 0.5, 0)
    ctx.lineTo(c * tw + 0.5, ctx.canvas.height)
    ctx.stroke()
  }
  for (let r = 0; r <= rows.value; r++) {
    ctx.beginPath()
    ctx.moveTo(0, r * th + 0.5)
    ctx.lineTo(ctx.canvas.width, r * th + 0.5)
    ctx.stroke()
  }

  const localId = editor.selectedGid - firstGid.value
  if (localId >= 0 && localId < tileset.value.tilecount) {
    const col = localId % columns.value
    const row = Math.floor(localId / columns.value)
    ctx.strokeStyle = '#5B8DEF'
    ctx.lineWidth = 2
    ctx.strokeRect(col * tw + 1, row * th + 1, tw - 2, th - 2)
  }
}

function onClick(ev) {
  const canvas = canvasRef.value
  const rect = canvas.getBoundingClientRect()
  const scaleX = canvas.width / rect.width
  const scaleY = canvas.height / rect.height
  const x = (ev.clientX - rect.left) * scaleX
  const y = (ev.clientY - rect.top) * scaleY
  const tw = tileset.value.tilewidth
  const th = tileset.value.tileheight
  const col = Math.floor(x / tw)
  const row = Math.floor(y / th)
  const localId = row * columns.value + col
  if (localId < 0 || localId >= tileset.value.tilecount) return
  editor.selectedGid = firstGid.value + localId
  draw()
}

// flush: 'post' es necesario (no el default 'pre'): el <canvas> recien
// existe en el DOM cuando se carga el primer tileset del mapa o se cambia
// a/desde una pestaña de coleccion (antes de eso ni aparece, por el v-if de
// arriba). Con el timing por defecto este callback corre ANTES de que Vue
// cree ese elemento, canvasRef.value todavia es null, y draw() no dibuja
// nada hasta el proximo click (que si llama a draw() con el canvas ya
// montado) — exactamente el bug reportado.
onMounted(draw)
watch(() => bundle.value?.tilesetImageDataUrl, draw, {flush: 'post'})
watch(() => editor.activeTilesetIndex, draw, {flush: 'post'})
</script>

<template>
  <div class="palette" @wheel="onWheel">
    <p v-if="!editor.tilesets.length" class="empty">{{ strings.tilesetPalette.empty }}</p>
    <template v-else>
      <div class="tabs-row">
        <Tabs :value="editor.activeTilesetIndex" @update:value="onTabChange" scrollable class="tileset-tabs">
          <TabList>
            <Tab v-for="(b, index) in editor.tilesets" :key="index" :value="index">
              {{ b.tileset.name || strings.tilesetPalette.tabFallback(index + 1) }}
            </Tab>
          </TabList>
        </Tabs>
        <Button icon="pi pi-plus" :label="strings.tilesetPalette.addTileset" text size="small" :title="strings.tilesetPalette.addTilesetTitle" @click="showAddTilesetDialog = true"/>
      </div>

      <div class="palette-body">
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
        <div v-else class="canvas-stack">
          <canvas ref="canvasRef" :style="displayStyle" @click="onClick"></canvas>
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

        <div v-if="!isCollection" class="terrain-editor">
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
        </div>

        <div class="anim-editor">
          <div class="anim-header">
            <span>{{ strings.tilesetPalette.animationHeader(selectedLocalId) }}</span>
            <Button icon="pi pi-plus" text size="small" :title="strings.tilesetPalette.addFrame" @click="addAnimationFrame(selectedLocalId)"/>
          </div>
          <div v-for="(frame, index) in selectedFrames" :key="index" class="anim-row">
            <span class="anim-label">#{{ index + 1 }}</span>
            <InputNumber v-model="frame.tileid" size="small" :min="0" :max="tileset.tilecount - 1"
                         :title="strings.tilesetPalette.frameTileTitle" showButtons fluid/>
            <InputNumber v-model="frame.duration" size="small" :min="10" suffix=" ms" :title="strings.tilesetPalette.frameDurationTitle" fluid/>
            <Button icon="pi pi-trash" text size="small" @click="removeAnimationFrame(selectedLocalId, index)"/>
          </div>
          <p v-if="!selectedFrames.length" class="empty small">{{ strings.tilesetPalette.noAnimation }}</p>
        </div>

        <div class="collision-editor">
          <span>{{ selectedCollisionCount ? strings.tilesetPalette.collisionCount(selectedCollisionCount) : strings.tilesetPalette.noCollision }}</span>
          <Button :label="strings.tilesetPalette.editCollision" icon="pi pi-stop" text size="small" @click="showCollisionDialog = true"/>
        </div>
      </div>
    </template>
    <AddTilesetDialog v-model:visible="showAddTilesetDialog"/>
    <TileCollisionDialog v-model:visible="showCollisionDialog"/>
  </div>
</template>

<style scoped>
.palette {
  overflow: auto;
  height: 100%;
}

/* El padding va aca, no en .palette: asi .tabs-row puede quedar pegada
   arriba del todo (ver mas abajo) sin dejar hueco y sin necesitar margenes
   negativos para cancelarlo (esa combinacion con position:sticky resulto
   poco confiable). */
.palette-body {
  padding: 0 0.5rem 0.5rem;
}

.palette canvas {
  image-rendering: pixelated;
  cursor: crosshair;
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

.canvas-stack {
  position: relative;
  display: inline-block;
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
</style>
