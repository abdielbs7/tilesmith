<script setup>
import {computed, nextTick, onMounted, onUnmounted, ref, watch} from 'vue'
import ContextMenu from 'primevue/contextmenu'
import {
  editor,
  activeLayer,
  paintTile,
  beginStroke,
  endStroke,
  floodFill,
  addObject,
  selectObject,
  moveSelectedObjectTo,
  zoomIn,
  zoomOut,
  setSelectionRect,
  magicWandSelect,
  selectSameTile,
  pasteClipboardAt,
  pasteClipboardAtSelection,
  cutSelection,
  copySelection,
  clearSelection,
  undo,
  redo,
  canUndo,
  canRedo,
  updateViewport,
  tilesetIndexForGid,
  selectGidAndTileset,
  setLayerOffset,
  activeTileset,
  beginSnapshotEdit,
  endSnapshotEdit,
  stampGid,
  FLIP_H,
  FLIP_V,
  FLIP_D,
  resolveTerrainGid,
  stampGroupAt,
  syncTileGroupTilesAfterMove,
  TILE_GROUP_OBJECT_TYPE,
} from '../store/editor'
import {strings} from '../strings'
import MinimapOverlay from './MinimapOverlay.vue'

const canvasRef = ref(null)
const wrapRef = ref(null)
const cmRef = ref(null)

// Menu contextual (click derecho): Deshacer/Rehacer son globales, siempre
// visibles; Cortar/Copiar/Pegar/Deseleccionar se deshabilitan solos cuando no
// aplican (sin seleccion, portapapeles vacio), igual que los botones
// equivalentes de la toolbar. El click derecho SIGUE disparando tambien el
// gotero de onMouseDown de mas abajo (sin cambios ahi) -- avisado como
// trade-off aceptado, no separarlos no le quita nada, solo de paso elige un
// tile al abrir el menu.
const contextMenuItems = computed(() => [
  {label: strings.mapCanvas.contextUndo, icon: 'pi pi-undo', command: undo, disabled: !canUndo()},
  {label: strings.mapCanvas.contextRedo, icon: 'pi pi-replay', command: redo, disabled: !canRedo()},
  {separator: true},
  {label: strings.mapCanvas.contextCut, command: cutSelection, disabled: !editor.selection},
  {label: strings.mapCanvas.contextCopy, command: copySelection, disabled: !editor.selection},
  {label: strings.mapCanvas.contextPaste, command: pasteClipboardAtSelection, disabled: !editor.clipboard},
  {separator: true},
  {label: strings.mapCanvas.contextDeselect, command: clearSelection, disabled: !editor.selection},
])

function onContextMenu(ev) {
  ev.preventDefault()
  cmRef.value?.show(ev)
}
// Imagenes de cada tileset del mapa, indexadas igual que editor.tilesets:
// tilesetImages[i] = HTMLImageElement (modo imagen unica); collectionImages[i]
// = {[idLocalDeTile]: HTMLImageElement} (modo coleccion). Un mapa puede
// combinar tilesets de los dos modos (ej. piso de imagen unica + edificios
// de coleccion), por eso conviven las dos estructuras.
const tilesetImages = {}
const collectionImages = {}

const displayStyle = computed(() => {
  const map = editor.mapData
  if (!map) return {}
  return {
    width: `${map.width * map.tilewidth * editor.zoom}px`,
    height: `${map.height * map.tileheight * editor.zoom}px`,
  }
})

function onWheel(ev) {
  if (!ev.ctrlKey) return
  ev.preventDefault()
  if (ev.deltaY < 0) zoomIn()
  else zoomOut()
}

let painting = false
let drawingObject = null // {tool, startX, startY, curX, curY} mientras se arrastra un rect/elipse
let draggingObjectIndex = null
let dragOffset = {x: 0, y: 0}
// {col, row} en tiles de donde estaba el marcador de un grupo de tiles ANTES
// de empezar a arrastrarlo, o null si no se esta arrastrando uno (objeto
// comun, o ningun arrastre) -- al soltar, syncTileGroupTilesAfterMove lo usa
// para saber de donde mover las celdas reales hasta la posicion nueva.
let dragStartTile = null
let panning = false
let panStart = {x: 0, y: 0, scrollLeft: 0, scrollTop: 0}
let draggingCellRect = null // {tool: 'select'|'rectfill', startCol, startRow, curCol, curRow}
let offsettingLayer = false
let offsetStart = {x: 0, y: 0, layerX: 0, layerY: 0}

// Carga la o las imagenes de TODOS los tilesets del mapa (no solo el activo
// para pintar: el canvas tiene que poder dibujar tiles de cualquiera de
// ellos). Se recargan todas de cero cada vez que cambia editor.mapData (mapa
// nuevo, abierto, o con un tileset recien agregado) — via el watch de mas
// abajo, no deep, asi que editar una celda o una animacion no dispara esto.
function loadTilesetImages() {
  for (const key of Object.keys(tilesetImages)) delete tilesetImages[key]
  for (const key of Object.keys(collectionImages)) delete collectionImages[key]

  let pending = 0
  let loaded = 0
  const onOneLoaded = () => {
    loaded++
    if (loaded === pending) draw()
  }

  editor.tilesets.forEach((bundle, index) => {
    if (bundle.tilesetImageDataUrl) {
      pending++
      const img = new Image()
      img.onload = () => {
        tilesetImages[index] = img
        onOneLoaded()
      }
      img.src = bundle.tilesetImageDataUrl
    } else if (bundle.tileImageUrls) {
      collectionImages[index] = {}
      const ids = Object.keys(bundle.tileImageUrls)
      pending += ids.length
      for (const idStr of ids) {
        const img = new Image()
        img.onload = () => {
          collectionImages[index][Number(idStr)] = img
          onOneLoaded()
        }
        img.src = bundle.tileImageUrls[idStr]
      }
    }
  })

  if (pending === 0) draw()
}

// --- Animacion de tiles ---------------------------------------------------
// Reloj propio (no el de Vue) para no meter el tiempo en el store: solo
// corre mientras algun tile de algun tileset tenga cuadros definidos, y se
// detiene solo apenas deja de hacer falta.

let animStartTime = null
let animFrameHandle = null

function hasAnyAnimation() {
  return editor.tilesets.some((b) => (b.tileset.tiles || []).some((t) => t.animation?.length))
}

function tickAnimation(timestamp) {
  if (animStartTime === null) animStartTime = timestamp
  draw(timestamp - animStartTime)
  animFrameHandle = hasAnyAnimation() ? requestAnimationFrame(tickAnimation) : null
}

function ensureAnimationLoop() {
  if (animFrameHandle === null && hasAnyAnimation()) {
    animFrameHandle = requestAnimationFrame(tickAnimation)
  }
}

// drawOriented dibuja una imagen (o una porcion de ella, segun que haga
// drawFn) centrada en (cx, cy) con tamano final (w, h), aplicando el volteo
// horizontal/vertical/diagonal de un gid -- misma formula que
// maprenderer.cpp del Tiled real. El orden de llamadas aca abajo (scale
// antes que rotate en el codigo) fue verificado a mano con un caso
// concreto (D=1,H=0,V=0 tiene que mandar la esquina superior-izquierda a la
// inferior-derecha): la transformacion llamada mas tarde es la que el canvas
// le aplica PRIMERO al punto dibujado, asi que para lograr "rotar primero,
// escalar despues" el scale() tiene que ir antes que el rotate() en el codigo.
function drawOriented(ctx, drawFn, cx, cy, w, h, flipH, flipV, flipD) {
  if (!flipH && !flipV && !flipD) {
    drawFn(cx - w / 2, cy - h / 2, w, h)
    return
  }
  ctx.save()
  ctx.translate(cx, cy)
  if (flipD) {
    ctx.scale(flipV ? -1 : 1, flipH ? 1 : -1)
    ctx.rotate(Math.PI / 2)
  } else {
    ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1)
  }
  drawFn(-w / 2, -h / 2, w, h)
  ctx.restore()
}

function animatedLocalId(tileset, localId, elapsedMs) {
  const frames = tileset.tiles?.find((t) => t.id === localId)?.animation
  if (!frames?.length) return localId
  const total = frames.reduce((sum, f) => sum + f.duration, 0)
  if (total <= 0) return localId
  let t = elapsedMs % total
  for (const frame of frames) {
    if (t < frame.duration) return frame.tileid
    t -= frame.duration
  }
  return frames[frames.length - 1].tileid
}

// drawTileLayer ya no asume un unico tileset: cada celda resuelve el suyo
// por gid (tilesetIndexForGid), porque un mapa puede combinar mas de uno
// (ej. piso de imagen unica + edificios de coleccion) en la misma capa.
function drawTileLayer(ctx, layer, tw, th, elapsedMs) {
  for (let row = 0; row < layer.height; row++) {
    for (let col = 0; col < layer.width; col++) {
      const rawGid = layer.data[row * layer.width + col]
      if (rawGid === 0) continue
      // Los 3 bits altos son la orientacion (volteo H/V/diagonal); se leen
      // del gid crudo ANTES de enmascarar, porque enmascarar es justamente lo
      // que los descarta.
      const flipH = (rawGid & FLIP_H) !== 0
      const flipV = (rawGid & FLIP_V) !== 0
      const flipD = (rawGid & FLIP_D) !== 0
      const gid = rawGid & 0x1fffffff

      const tilesetIndex = tilesetIndexForGid(gid)
      if (tilesetIndex === -1) continue
      const bundle = editor.tilesets[tilesetIndex]
      const firstGid = editor.mapData.tilesets[tilesetIndex].firstgid
      const localId = gid - firstGid
      if (localId < 0) continue

      if (!bundle.tileset.image) {
        const img = collectionImages[tilesetIndex]?.[localId]
        const tile = bundle.tileset.tiles?.find((t) => t.id === localId)
        if (!img || !tile) continue
        // Ancla abajo-a-la-izquierda de la celda, como Tiled real: asi un
        // edificio mas alto que una celda se para bien plantado en el suelo
        // en vez de recortarse o estirarse para entrar en una sola celda.
        const dx = col * tw
        const dy = (row + 1) * th - tile.imageheight
        const cx = dx + tile.imagewidth / 2
        const cy = dy + tile.imageheight / 2
        drawOriented(
            ctx,
            (x, y, w, h) => ctx.drawImage(img, x, y, w, h),
            cx, cy, tile.imagewidth, tile.imageheight, flipH, flipV, flipD,
        )
      } else {
        const img = tilesetImages[tilesetIndex]
        if (!img) continue
        const columns = bundle.tileset.columns
        const animatedId = animatedLocalId(bundle.tileset, localId, elapsedMs)
        const sx = (animatedId % columns) * tw
        const sy = Math.floor(animatedId / columns) * th
        const cx = col * tw + tw / 2
        const cy = row * th + th / 2
        drawOriented(
            ctx,
            (x, y, w, h) => ctx.drawImage(img, sx, sy, tw, th, x, y, w, h),
            cx, cy, tw, th, flipH, flipV, flipD,
        )
      }
    }
  }
}

function drawShape(ctx, obj, strokeStyle, fillStyle) {
  ctx.lineWidth = 2
  ctx.strokeStyle = strokeStyle
  ctx.fillStyle = fillStyle
  if (!obj.width && !obj.height) {
    ctx.beginPath()
    ctx.arc(obj.x, obj.y, 5, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    return
  }
  if (obj.ellipse) {
    ctx.beginPath()
    ctx.ellipse(obj.x + obj.width / 2, obj.y + obj.height / 2, Math.abs(obj.width) / 2, Math.abs(obj.height) / 2, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    return
  }
  ctx.fillRect(obj.x, obj.y, obj.width, obj.height)
  ctx.strokeRect(obj.x, obj.y, obj.width, obj.height)
}

// drawTileObject dibuja un objeto con gid (una imagen de tile puesta libre,
// no atada a ninguna grilla de capa). A diferencia de una celda de capa de
// tiles (que ancla arriba-izquierda), Tiled ancla un tile object
// abajo-izquierda: (obj.x, obj.y) es su esquina inferior izquierda.
function drawTileObject(ctx, obj) {
  const flipH = (obj.gid & FLIP_H) !== 0
  const flipV = (obj.gid & FLIP_V) !== 0
  const flipD = (obj.gid & FLIP_D) !== 0
  const gid = obj.gid & 0x1fffffff
  const tilesetIndex = tilesetIndexForGid(gid)
  if (tilesetIndex === -1) return
  const bundle = editor.tilesets[tilesetIndex]
  const firstGid = editor.mapData.tilesets[tilesetIndex].firstgid
  const localId = gid - firstGid
  if (localId < 0) return

  const dx = obj.x
  const dy = obj.y - obj.height
  const cx = dx + obj.width / 2
  const cy = dy + obj.height / 2
  if (!bundle.tileset.image) {
    const img = collectionImages[tilesetIndex]?.[localId]
    if (!img) return
    drawOriented(ctx, (x, y, w, h) => ctx.drawImage(img, x, y, w, h), cx, cy, obj.width, obj.height, flipH, flipV, flipD)
  } else {
    const img = tilesetImages[tilesetIndex]
    if (!img) return
    const columns = bundle.tileset.columns
    const tw = bundle.tileset.tilewidth
    const th = bundle.tileset.tileheight
    const sx = (localId % columns) * tw
    const sy = Math.floor(localId / columns) * th
    drawOriented(
        ctx,
        (x, y, w, h) => ctx.drawImage(img, sx, sy, tw, th, x, y, w, h),
        cx, cy, obj.width, obj.height, flipH, flipV, flipD,
    )
  }
}

function drawTextObject(ctx, obj) {
  const text = obj.text
  ctx.fillStyle = text.color || '#ffffff'
  ctx.font = `${text.pixelsize || 16}px sans-serif`
  ctx.textBaseline = 'top'
  ctx.fillText(text.text || '', obj.x, obj.y)
}

function drawObjectLayer(ctx, layer, layerIndex) {
  const isActive = layerIndex === editor.activeLayerIndex
  for (const [objIndex, obj] of (layer.objects || []).entries()) {
    if (obj.gid) {
      drawTileObject(ctx, obj)
      continue
    }
    if (obj.text) {
      drawTextObject(ctx, obj)
      continue
    }
    const selected = isActive && objIndex === editor.selectedObjectIndex
    const stroke = selected ? '#FFD166' : 'rgba(255,107,107,0.9)'
    const fill = selected ? 'rgba(255,209,102,0.25)' : 'rgba(255,107,107,0.2)'
    drawShape(ctx, obj, stroke, fill)
  }
}

function draw(elapsedMs = 0) {
  const canvas = canvasRef.value
  const map = editor.mapData
  if (!canvas || !map) return

  const tw = map.tilewidth
  const th = map.tileheight
  canvas.width = map.width * tw
  canvas.height = map.height * th

  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = false
  ctx.fillStyle = map.backgroundcolor || '#11141c'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  map.layers.forEach((layer, layerIndex) => {
    if (!layer.visible) return
    ctx.save()
    ctx.translate(layer.x || 0, layer.y || 0)
    if (layer.type === 'objectgroup') drawObjectLayer(ctx, layer, layerIndex)
    else drawTileLayer(ctx, layer, tw, th, elapsedMs)
    ctx.restore()
  })

  ctx.strokeStyle = 'rgba(255,255,255,0.08)'
  ctx.lineWidth = 1
  for (let c = 0; c <= map.width; c++) {
    ctx.beginPath()
    ctx.moveTo(c * tw + 0.5, 0)
    ctx.lineTo(c * tw + 0.5, canvas.height)
    ctx.stroke()
  }
  for (let r = 0; r <= map.height; r++) {
    ctx.beginPath()
    ctx.moveTo(0, r * th + 0.5)
    ctx.lineTo(canvas.width, r * th + 0.5)
    ctx.stroke()
  }

  if (drawingObject) {
    const {tool, startX, startY, curX, curY} = drawingObject
    drawShape(ctx, {
      x: Math.min(startX, curX),
      y: Math.min(startY, curY),
      width: Math.abs(curX - startX),
      height: Math.abs(curY - startY),
      ellipse: tool === 'ellipse',
    }, 'rgba(91,141,239,0.9)', 'rgba(91,141,239,0.25)')
  }

  if (draggingCellRect) {
    const {startCol, startRow, curCol, curRow} = draggingCellRect
    drawCellRectOutline(ctx, startCol, startRow, curCol, curRow, tw, th)
  } else if (editor.selection?.cells?.length) {
    drawSelectionHighlight(ctx, editor.selection.cells, map.width, tw, th)
  }

  ensureAnimationLoop()
}

function drawCellRectOutline(ctx, startCol, startRow, endCol, endRow, tw, th) {
  const col0 = Math.min(startCol, endCol)
  const row0 = Math.min(startRow, endRow)
  const w = Math.abs(endCol - startCol) + 1
  const h = Math.abs(endRow - startRow) + 1
  ctx.save()
  ctx.setLineDash([4, 3])
  ctx.strokeStyle = '#5B8DEF'
  ctx.lineWidth = 2
  ctx.strokeRect(col0 * tw + 1, row0 * th + 1, w * tw - 2, h * th - 2)
  ctx.restore()
}

// drawSelectionHighlight resalta cada celda seleccionada por separado (en
// vez de un unico rectangulo envolvente): la varita magica y "seleccionar
// igual" arman selecciones que pueden tener huecos, y un solo rectangulo
// alrededor se veria como si todo lo de adentro estuviera seleccionado.
function drawSelectionHighlight(ctx, cells, mapWidth, tw, th) {
  ctx.save()
  ctx.fillStyle = 'rgba(91,141,239,0.25)'
  ctx.strokeStyle = '#5B8DEF'
  ctx.lineWidth = 1
  ctx.setLineDash([3, 2])
  for (const index of cells) {
    const col = index % mapWidth
    const row = Math.floor(index / mapWidth)
    ctx.fillRect(col * tw, row * th, tw, th)
    ctx.strokeRect(col * tw + 0.5, row * th + 0.5, tw - 1, th - 1)
  }
  ctx.restore()
}

function pixelCoordsAt(ev) {
  const canvas = canvasRef.value
  const rect = canvas.getBoundingClientRect()
  const scaleX = canvas.width / rect.width
  const scaleY = canvas.height / rect.height
  return {x: (ev.clientX - rect.left) * scaleX, y: (ev.clientY - rect.top) * scaleY}
}

function cellIndexAt(ev) {
  const map = editor.mapData
  const {x, y} = pixelCoordsAt(ev)
  const col = Math.floor(x / map.tilewidth)
  const row = Math.floor(y / map.tileheight)
  if (col < 0 || row < 0 || col >= map.width || row >= map.height) return null
  return row * map.width + col
}

// Como cellIndexAt, pero en vez de rechazar una posicion fuera del mapa la
// encaja al borde mas cercano: para arrastrar un rectangulo (seleccion o
// relleno) que empieza o termina afuera sin que el gesto se corte.
function clampedCellAt(ev) {
  const map = editor.mapData
  const {x, y} = pixelCoordsAt(ev)
  const col = Math.min(Math.max(Math.floor(x / map.tilewidth), 0), map.width - 1)
  const row = Math.min(Math.max(Math.floor(y / map.tileheight), 0), map.height - 1)
  return {col, row}
}

function paintAt(ev) {
  const index = cellIndexAt(ev)
  if (index === null) return
  if (editor.tool === 'terrain') {
    const gid = resolveTerrainGid(activeLayer(), index)
    if (gid !== null) paintTile(index, gid) // sin match: no se toca esa celda
    draw()
    return
  }
  const gid = editor.tool === 'eraser' ? 0 : stampGid(editor.selectedGid)
  paintTile(index, gid)
  draw()
}

function hitTestObject(layer, px, py) {
  const objects = layer.objects || []
  for (let i = objects.length - 1; i >= 0; i--) {
    const obj = objects[i]
    if (!obj.width && !obj.height) {
      const dx = px - obj.x
      const dy = py - obj.y
      if (dx * dx + dy * dy <= 36) return i // radio ~6px para objetos-punto
    } else if (px >= obj.x && px <= obj.x + obj.width && py >= obj.y && py <= obj.y + obj.height) {
      return i
    }
  }
  return null
}

function onMouseDown(ev) {
  if (ev.button === 1) {
    // Paneo con el boton del medio, como en Tiled: no deberia ni pintar ni
    // seleccionar nada, por eso se resuelve antes de mirar la herramienta.
    ev.preventDefault()
    panning = true
    const wrap = wrapRef.value
    panStart = {x: ev.clientX, y: ev.clientY, scrollLeft: wrap.scrollLeft, scrollTop: wrap.scrollTop}
    wrap.style.cursor = 'grabbing'
    return
  }
  if (ev.button === 2) {
    // Gotero: toma el tile de abajo del cursor sin importar la herramienta
    // activa, y cambia la pestaña de la paleta al tileset dueño de ese tile
    // si no era el activo. El menu contextual nativo ya esta suprimido a
    // nivel app.
    const layer = activeLayer()
    if (layer?.type === 'tilelayer') {
      const index = cellIndexAt(ev)
      if (index !== null) {
        const gid = layer.data[index] & 0x1fffffff
        if (gid !== 0) selectGidAndTileset(gid)
      }
    }
    return
  }
  if (ev.button !== 0) return

  const layer = activeLayer()
  if (!layer) return
  // Capa bloqueada: se puede seguir viendo/paseando/usando el gotero (ya
  // resueltos arriba, ninguno muta nada), pero ninguna herramienta que
  // modifique su contenido o su posicion deberia hacer nada.
  if (layer.locked) return

  if (editor.layerOffsetMode) {
    offsettingLayer = true
    beginSnapshotEdit()
    offsetStart = {x: ev.clientX, y: ev.clientY, layerX: layer.x || 0, layerY: layer.y || 0}
    return
  }

  if (layer.type === 'objectgroup') {
    const {x, y} = pixelCoordsAt(ev)
    if (editor.objectTool === 'select') {
      const hit = hitTestObject(layer, x, y)
      selectObject(hit)
      if (hit !== null) {
        draggingObjectIndex = hit
        beginSnapshotEdit()
        const hitObj = layer.objects[hit]
        dragOffset = {x: x - hitObj.x, y: y - hitObj.y}
        const map = editor.mapData
        dragStartTile = hitObj.type === TILE_GROUP_OBJECT_TYPE
            ? {col: Math.round(hitObj.x / map.tilewidth), row: Math.round(hitObj.y / map.tileheight)}
            : null
      }
    } else if (editor.objectTool === 'point') {
      addObject({x, y, point: true})
    } else if (editor.objectTool === 'text') {
      addObject({x, y, text: {text: strings.mapCanvas.defaultTextObject, color: '#ffffff', pixelsize: 16}})
    } else if (editor.objectTool === 'tileobject') {
      addTileObjectAt(x, y)
    } else {
      drawingObject = {tool: editor.objectTool, startX: x, startY: y, curX: x, curY: y}
    }
    draw()
    return
  }

  // Grupo de tiles armado (ver tile-groups.js): un solo clic estampa todo el
  // bloque de una vez. Antes del fallback de pintado continuo de mas abajo
  // (painting = true) a proposito -- arrastrar con un grupo armado estamparia
  // la casa varias veces seguidas sin querer, peor que el problema que esto
  // resuelve.
  if (editor.tool === 'stamp' && editor.activeTileGroupIndex !== null) {
    const index = cellIndexAt(ev)
    if (index === null) return
    stampGroupAt(index % layer.width, Math.floor(index / layer.width))
    draw()
    return
  }

  if (editor.tool === 'bucket') {
    const index = cellIndexAt(ev)
    if (index === null) return
    floodFill(index, stampGid(editor.selectedGid))
    draw()
    return
  }

  if (editor.tool === 'magicwand' || editor.tool === 'selectsame') {
    const index = cellIndexAt(ev)
    if (index === null) return
    if (editor.tool === 'magicwand') magicWandSelect(index)
    else selectSameTile(index)
    draw()
    return
  }

  if (editor.tool === 'select' || editor.tool === 'rectfill') {
    const {col, row} = clampedCellAt(ev)
    draggingCellRect = {tool: editor.tool, startCol: col, startRow: row, curCol: col, curRow: row}
    draw()
    return
  }

  painting = true
  beginStroke()
  paintAt(ev)
}

// addTileObjectAt crea un objeto-tile (una imagen de tile puesta libre, no
// atada a ninguna grilla) con el tile actualmente elegido en la paleta,
// a su tamano natural: el de la grilla si es de imagen unica, o el propio de
// la imagen si es de coleccion (ej. un edificio). (x, y) llega en coordenadas
// de pixel del mapa; Tiled ancla un tile object abajo-izquierda, asi que aca
// se interpreta el click como esa esquina.
function addTileObjectAt(x, y) {
  const tileset = activeTileset()?.tileset
  if (!tileset) return
  const firstGid = editor.mapData.tilesets[editor.activeTilesetIndex]?.firstgid ?? 1
  const localId = editor.selectedGid - firstGid
  let width = tileset.tilewidth
  let height = tileset.tileheight
  if (!tileset.image) {
    const tile = tileset.tiles?.find((t) => t.id === localId)
    if (!tile) return
    width = tile.imagewidth
    height = tile.imageheight
  }
  addObject({x, y, width, height, gid: stampGid(editor.selectedGid)})
}

function onMouseMove(ev) {
  if (panning) {
    const wrap = wrapRef.value
    wrap.scrollLeft = panStart.scrollLeft - (ev.clientX - panStart.x)
    wrap.scrollTop = panStart.scrollTop - (ev.clientY - panStart.y)
    return
  }
  if (offsettingLayer) {
    const layer = activeLayer()
    const dx = (ev.clientX - offsetStart.x) / editor.zoom
    const dy = (ev.clientY - offsetStart.y) / editor.zoom
    setLayerOffset(layer, offsetStart.layerX + dx, offsetStart.layerY + dy)
    draw()
    return
  }
  if (draggingCellRect) {
    const {col, row} = clampedCellAt(ev)
    draggingCellRect.curCol = col
    draggingCellRect.curRow = row
    draw()
    return
  }
  if (painting) {
    paintAt(ev)
    return
  }
  if (drawingObject) {
    const {x, y} = pixelCoordsAt(ev)
    drawingObject.curX = x
    drawingObject.curY = y
    draw()
    return
  }
  if (draggingObjectIndex !== null) {
    const {x, y} = pixelCoordsAt(ev)
    let nx = x - dragOffset.x
    let ny = y - dragOffset.y
    // Imanta a la esquina de tile mas cercana: siempre para un marcador de
    // grupo de tiles (dragStartTile != null, su posicion tiene que quedar
    // alineada a la grilla para poder mover sus celdas al soltar), si no solo
    // cuando editor.snapToGrid esta prendido.
    if (dragStartTile || editor.snapToGrid) {
      const map = editor.mapData
      nx = Math.round(nx / map.tilewidth) * map.tilewidth
      ny = Math.round(ny / map.tileheight) * map.tileheight
    }
    moveSelectedObjectTo(nx, ny)
    draw()
  }
}

function onMouseUp() {
  if (panning) {
    panning = false
    if (wrapRef.value) wrapRef.value.style.cursor = ''
    return
  }

  if (offsettingLayer) {
    offsettingLayer = false
    endSnapshotEdit()
    return
  }

  if (draggingCellRect) {
    const {tool, startCol, startRow, curCol, curRow} = draggingCellRect
    const moved = startCol !== curCol || startRow !== curRow
    draggingCellRect = null

    if (tool === 'select') {
      if (!moved && editor.clipboard) {
        pasteClipboardAt(startCol, startRow)
      } else {
        setSelectionRect(startCol, startRow, curCol, curRow)
      }
    } else if (tool === 'rectfill') {
      const layer = activeLayer()
      const col0 = Math.min(startCol, curCol)
      const col1 = Math.max(startCol, curCol)
      const row0 = Math.min(startRow, curRow)
      const row1 = Math.max(startRow, curRow)
      beginStroke()
      for (let row = row0; row <= row1; row++) {
        for (let col = col0; col <= col1; col++) {
          paintTile(row * layer.width + col, stampGid(editor.selectedGid))
        }
      }
      endStroke()
    }
    draw()
    return
  }

  if (painting) endStroke()
  painting = false

  if (drawingObject) {
    const {tool, startX, startY, curX, curY} = drawingObject
    const x = Math.min(startX, curX)
    const y = Math.min(startY, curY)
    const width = Math.abs(curX - startX)
    const height = Math.abs(curY - startY)
    drawingObject = null
    if (width > 1 || height > 1) {
      addObject({x, y, width, height, ellipse: tool === 'ellipse'})
    }
    draw()
  }

  if (draggingObjectIndex !== null) {
    if (dragStartTile) {
      const layer = activeLayer()
      const obj = layer?.objects?.[draggingObjectIndex]
      if (obj) syncTileGroupTilesAfterMove(obj, dragStartTile.col, dragStartTile.row)
      draw()
    }
    endSnapshotEdit()
  }
  draggingObjectIndex = null
  dragStartTile = null
}

// --- Vista: scroll compartido con el minimapa ------------------------------

function syncViewport() {
  const wrap = wrapRef.value
  if (!wrap) return
  updateViewport({scrollLeft: wrap.scrollLeft, scrollTop: wrap.scrollTop, clientWidth: wrap.clientWidth, clientHeight: wrap.clientHeight})
}

let resizeObserver = null

watch(() => editor.centerRequest, (req) => {
  const wrap = wrapRef.value
  if (!req || !wrap) return
  wrap.scrollLeft = req.x - wrap.clientWidth / 2
  wrap.scrollTop = req.y - wrap.clientHeight / 2
  syncViewport()
})

onMounted(() => {
  loadTilesetImages()
  window.addEventListener('mouseup', onMouseUp)
  syncViewport()
  if (wrapRef.value) {
    resizeObserver = new ResizeObserver(syncViewport)
    resizeObserver.observe(wrapRef.value)
  }
})
onUnmounted(() => {
  window.removeEventListener('mouseup', onMouseUp)
  if (animFrameHandle !== null) cancelAnimationFrame(animFrameHandle)
  resizeObserver?.disconnect()
})
// mapData se reasigna por completo (no en el lugar) cada vez que se crea un
// mapa, se abre uno, o se le agrega un tileset — nunca al pintar una celda
// (eso muta layer.data en el mismo objeto) — asi que, sin deep, esto recarga
// imagenes justo cuando hace falta y no en cada trazo de pincel.
// flush: 'post' es necesario en los tres: la primera vez que se crea o abre
// un mapa, el <canvas> recien se crea en ese instante (hasta entonces solo
// existe el mensaje "Create or open a map to get started", por el v-if de la
// plantilla). Con el timing por defecto ('pre') este callback correria ANTES
// de que Vue monte ese elemento, canvasRef.value seria todavia null, y draw()
// no dibujaria nada hasta la proxima interaccion — mismo bug que en
// TilesetPalette.vue, aca mas facil de ocultar porque un mapa recien creado
// ya se ve "vacio" de por si.
watch(() => editor.mapData, loadTilesetImages, {flush: 'post'})
watch(() => editor.tilesets, draw, {deep: true, flush: 'post'})
watch(() => editor.mapData, draw, {deep: true, flush: 'post'})
watch(() => editor.activeLayerIndex, draw)
watch(() => editor.selectedObjectIndex, draw)
// Hace falta un watch aparte para la seleccion de celdas (no alcanza con el
// de mapData de arriba): mientras se arrastra el rectangulo con el mouse el
// propio gesto ya redibuja de paso, pero un cambio SIN mouse de por medio
// (Escape, "Deseleccionar" del menu contextual, Cortar) se quedaba pintado
// en pantalla con el rectangulo punteado viejo hasta el proximo redibujo por
// otra razon -- bug real, encontrado al probar Escape con Xvfb.
watch(() => editor.selection, draw)
// El zoom no redibuja los pixeles (es puro CSS), pero si cambia el tamano
// scrolleable, asi que el minimapa necesita una resincronizacion despues de
// que el navegador aplique el nuevo tamano.
watch(() => editor.zoom, () => nextTick(syncViewport))
</script>

<template>
  <div class="canvas-viewport">
    <div class="canvas-wrap" ref="wrapRef" @wheel="onWheel" @scroll="syncViewport">
      <p v-if="!editor.mapData" class="empty">{{ strings.mapCanvas.empty }}</p>
      <canvas
          v-else
          ref="canvasRef"
          :class="{'offset-mode': editor.layerOffsetMode}"
          :style="displayStyle"
          @mousedown="onMouseDown"
          @mousemove="onMouseMove"
          @contextmenu="onContextMenu"
      ></canvas>
    </div>
    <MinimapOverlay v-if="editor.mapData"/>
    <ContextMenu ref="cmRef" :model="contextMenuItems"/>
  </div>
</template>

<style scoped>
.canvas-viewport {
  position: relative;
  height: 100%;
}

.canvas-wrap {
  position: absolute;
  inset: 0;
  overflow: auto;
  display: flex;
  align-items: flex-start;
  justify-content: flex-start;
  padding: 1rem;
}

.canvas-wrap canvas {
  image-rendering: pixelated;
  cursor: cell;
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.15);
}

.canvas-wrap canvas.offset-mode {
  cursor: move;
}

.empty {
  margin: auto;
  opacity: 0.6;
}
</style>
