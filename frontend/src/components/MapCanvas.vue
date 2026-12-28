<script setup>
import {computed, nextTick, onMounted, onUnmounted, ref, watch} from 'vue'
import ContextMenu from 'primevue/contextmenu'
import {drawOriented} from '../lib/canvasOrient.js'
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
  tileCollisionObjectsIn,
  addCollisionShape,
  updateCollisionShape,
  removeCollisionShape,
  mapCollisionObjects,
  addMapCollisionObject,
  updateMapCollisionObject,
  COLLISION_OBJECT_TYPE,
  objectCollisionShapes,
  tileGroupCollisionShapes,
  resolveTileGroupForInstance,
} from '../store/editor'
import {handlePositions, hitTestHandle, applyResize, hitTestShapeList} from '../lib/collisionShapeGeometry.js'
import {strings} from '../strings'
import MinimapOverlay from './MinimapOverlay.vue'

const canvasRef = ref(null)
const overlayCanvasRef = ref(null)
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

// --- Edicion de colision directo en el mapa (editor.showCollisions) -------
// Mismo espiritu que offsettingLayer de arriba: mientras editor.showCollisions
// esta prendido, un bloque dedicado al principio de onMouseDown/Move/Up toma
// el lugar del flujo normal de pintado (ver ahi). Todo este bloque trabaja en
// el mismo espacio de pixeles "crudo" del mapa (col*tw, row*th) que ya usan
// cellIndexAt/paintAt mas abajo -- sin ajustar por editor.zoom (ya lo
// resuelve pixelCoordsAt) NI por un eventual layer.x/layer.y de la capa
// activa (editor.layerOffsetMode), igual que ya hacen esos dos.
let drawingCollisionShape = null // {tool, startX, startY, curX, curY} mientras se arrastra un rect/elipse nuevo
let collisionDragMode = null // null | 'move' | 'resize'
let collisionDragTarget = null // null | 'tile' | 'map' -- que funcion de store usar al soltar (ver onCollisionMouseMove)
let collisionDragHandle = null
let collisionDragOrigin = null
let collisionDragShapeStart = null
const COLLISION_HANDLE_HIT_RADIUS = 6 // px de mapa -- mismo radio que ya usa hitTestObject (abajo) para sus objetos-punto
const COLLISION_POINT_HIT_RADIUS = 6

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

// drawPassiveCollisionShapeAt dibuja UNA forma de colision (punto/elipse/
// rectangulo) en su estilo pasivo (rojo, sin manijas) en (x,y) absoluto de
// mapa mas el offset propio de la forma -- compartido entre el recorrido por
// tile de drawCollisionOverlay (drawOriented le pasa el origen ya rotado/
// espejado de cada celda) y los objetos de colision de mapa (mismo
// drawCollisionOverlay, mas abajo: sin rotacion/espejo, origen fijo en 0,0
// porque esos objetos ya guardan posicion absoluta -- ver collision-objects.js).
function drawPassiveCollisionShapeAt(ctx, shape, x, y, haloWidth, lineWidth) {
  if (shape.point) {
    // Punto = un circulo relleno con un anillo negro alrededor (no solo un
    // trazo fino): se nota igual sobre fondos claros u oscuros, y no
    // desaparece al achicarse con el zoom.
    ctx.beginPath()
    ctx.arc(x + shape.x, y + shape.y, 5 / editor.zoom, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(0,0,0,0.85)'
    ctx.fill()
    ctx.beginPath()
    ctx.arc(x + shape.x, y + shape.y, 2.5 / editor.zoom, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(255,70,70,1)'
    ctx.fill()
  } else if (shape.ellipse) {
    ctx.beginPath()
    ctx.ellipse(x + shape.x + shape.width / 2, y + shape.y + shape.height / 2,
        Math.abs(shape.width) / 2, Math.abs(shape.height) / 2, 0, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(255,70,70,0.4)'
    ctx.fill()
    ctx.lineWidth = haloWidth
    ctx.strokeStyle = 'rgba(0,0,0,0.85)'
    ctx.stroke()
    ctx.lineWidth = lineWidth
    ctx.strokeStyle = 'rgba(255,70,70,1)'
    ctx.stroke()
  } else {
    ctx.fillStyle = 'rgba(255,70,70,0.4)'
    ctx.fillRect(x + shape.x, y + shape.y, shape.width, shape.height)
    ctx.lineWidth = haloWidth
    ctx.strokeStyle = 'rgba(0,0,0,0.85)'
    ctx.strokeRect(x + shape.x, y + shape.y, shape.width, shape.height)
    ctx.lineWidth = lineWidth
    ctx.strokeStyle = 'rgba(255,70,70,1)'
    ctx.strokeRect(x + shape.x, y + shape.y, shape.width, shape.height)
  }
}

// drawCollisionOverlay dibuja, solo si editor.showCollisions esta activo, un
// rectangulo/elipse/punto semitransparente sobre cada celda cuyo tile tiene
// forma(s) de colision guardada(s) (ver TileCollisionDialog.vue) -- pedido
// explicito del usuario para poder confirmar la colision SIN abrir el
// dialogo tile por tile. Pasada aparte DESPUES de dibujar todas las capas
// (no intercalada en drawTileLayer), para que quede siempre visible por
// encima aunque una capa de decoracion se pinte despues que la de piso.
// Reusa drawOriented con el MISMO calculo de ancla/centro que drawTileLayer
// (ver ahi) para que el rectangulo coincida pixel a pixel con la imagen del
// tile, tanto en modo imagen unica como en modo coleccion (ancla
// abajo-izquierda, tamano propio de cada tile en vez de tw/th del mapa).
function drawCollisionOverlay(ctx, tw, th, map) {
  // Ancho/radio en unidades de canvas RAW; el canvas se escala por CSS en
  // editor.zoom (ver displayStyle), asi que dividir por el zoom mantiene un
  // grosor constante en pantalla sin importar cuanto se acerque el mapa.
  const haloWidth = 3 / editor.zoom
  const lineWidth = 1.5 / editor.zoom
  ctx.fillStyle = 'rgba(255,70,70,0.4)'
  map.layers.forEach((layer) => {
    if (!layer.visible || layer.type !== 'tilelayer') return
    ctx.save()
    ctx.translate(layer.x || 0, layer.y || 0)
    for (let row = 0; row < layer.height; row++) {
      for (let col = 0; col < layer.width; col++) {
        const rawGid = layer.data[row * layer.width + col]
        if (rawGid === 0) continue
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
        const tile = bundle.tileset.tiles?.find((t) => t.id === localId)
        const shapes = tile?.objectgroup?.objects
        if (!shapes?.length) continue

        let cx, cy, boxW, boxH
        if (!bundle.tileset.image) {
          if (!tile) continue
          boxW = tile.imagewidth
          boxH = tile.imageheight
          const dx = col * tw
          const dy = (row + 1) * th - boxH
          cx = dx + boxW / 2
          cy = dy + boxH / 2
        } else {
          boxW = tw
          boxH = th
          cx = col * tw + tw / 2
          cy = row * th + th / 2
        }

        for (const shape of shapes) {
          drawOriented(
              ctx,
              (x, y) => drawPassiveCollisionShapeAt(ctx, shape, x, y, haloWidth, lineWidth),
              cx, cy, boxW, boxH, flipH, flipV, flipD,
          )
        }
      }
    }
    ctx.restore()
  })
  // Objetos de colision de MAPA (collision-objects.js): posicion absoluta,
  // no atada a ninguna celda/tile -- ver comentario grande de
  // commitCollisionRect/commitCollisionEllipse mas abajo sobre por que
  // existen.
  for (const obj of mapCollisionObjects()) {
    drawPassiveCollisionShapeAt(ctx, obj, 0, 0, haloWidth, lineWidth)
  }
  // Colision atada a un OBJETO cualquiera (object-collision.js): una
  // propiedad "collision" en el objeto mismo, con formas relativas a su
  // propio x/y -- a diferencia de lo de arriba, esto se edita solo por
  // dialogo (ObjectCollisionDialog.vue, boton en PropertiesPanel.vue), nunca
  // arrastrando aca: por eso solo se dibuja (pasivo), sin pasar por
  // hitTestCollisionShape/onCollisionMouseDown. Un objeto de un grupo de
  // tiles estampado (TILE_GROUP_OBJECT_TYPE) NO usa esto: su colision sale
  // de la PLANTILLA del grupo (tileset.tilegroups[].collision, referencia
  // viva -- ver tile-groups.js), no de su propia propiedad "collision".
  map.layers.forEach((layer) => {
    if (!layer.visible || layer.type !== 'objectgroup') return
    for (const obj of (layer.objects || [])) {
      const objShapes = obj.type === TILE_GROUP_OBJECT_TYPE
          ? tileGroupCollisionShapes(resolveTileGroupForInstance(obj)?.group)
          : objectCollisionShapes(obj)
      if (!objShapes.length) continue
      for (const shape of objShapes) {
        drawPassiveCollisionShapeAt(ctx, shape, obj.x + (layer.x || 0), obj.y + (layer.y || 0), haloWidth, lineWidth)
      }
    }
  })
}

// visibleTileLayers devuelve todas las capas de tiles VISIBLES del mapa, en
// el mismo orden en que draw() las dibuja (ver mas abajo, map.layers.forEach)
// -- la colision es una propiedad del TILE (vive en el tileset), no de la
// capa, y el overlay pasivo (drawCollisionOverlay, arriba) ya la muestra en
// cualquier capa de tiles visible, prendida o no como capa "activa" para
// pintar. Las herramientas de editar colision en el mapa usan esta misma
// lista -- antes miraban solo activeLayer(), lo que dejaba formas visibles
// por el overlay pero imposibles de clickear/editar si la capa activa al
// momento de tocar el mapa no era justo la que tiene ese tile (ej. el
// usuario dejo "houses" o un grupo de objetos como capa activa despues de
// estampar una casa, y ya no podia tocar ninguna colision de piso/pared).
function visibleTileLayers() {
  return editor.mapData.layers.filter((l) => l.type === 'tilelayer' && l.visible !== false)
}

// tileAtCellInLayer resuelve que tileset/tile local hay en una celda de UNA
// capa de tiles puntual -- null si esta vacia, afuera del mapa, o el
// tileset dueño es de coleccion (las herramientas de editar colision en el
// mapa solo valen para tilesets de imagen unica, mismo recorte que Terrain
// Sets/Grupos de tiles: en modo coleccion cada tile tiene su propio tamaño
// de imagen y no hay una "celda" de tamaño fijo bien definida para partir
// un rectangulo ahi). cellX/cellY son el origen en pixeles de esa celda, el
// (0,0) del espacio donde vive cada forma de colision de ese tile.
function tileAtCellInLayer(layer, col, row) {
  const map = editor.mapData
  if (col < 0 || row < 0 || col >= layer.width || row >= layer.height) return null
  const rawGid = layer.data[row * layer.width + col]
  const gid = rawGid & 0x1fffffff
  if (gid === 0) return null
  const tilesetIndex = tilesetIndexForGid(gid)
  if (tilesetIndex === -1) return null
  const bundle = editor.tilesets[tilesetIndex]
  if (!bundle.tileset.image) return null // modo coleccion: fuera de alcance
  const firstGid = map.tilesets[tilesetIndex].firstgid
  const localId = gid - firstGid
  if (localId < 0) return null
  return {tilesetIndex, localId, cellX: col * map.tilewidth, cellY: row * map.tileheight}
}

// tileAtCell resuelve que tileset/tile local se ve bajo una celda del mapa,
// mirando TODAS las capas de tiles visibles de arriba hacia abajo (la ultima
// en map.layers es la que se dibuja encima) -- coincide con el tile que el
// usuario realmente ve en pantalla en esa celda, sea cual sea la capa activa.
function tileAtCell(col, row) {
  const layers = visibleTileLayers()
  for (let i = layers.length - 1; i >= 0; i--) {
    const hit = tileAtCellInLayer(layers[i], col, row)
    if (hit) return hit
  }
  return null
}

function cellAtPoint(x, y) {
  const map = editor.mapData
  return {col: Math.floor(x / map.tilewidth), row: Math.floor(y / map.tileheight)}
}

// cellsForTile recorre todas las capas de tiles visibles buscando cada celda
// que use este mismo (tilesetIndex, localId) -- un tile puede estar repetido
// muchas veces en el mapa (incluso en mas de una capa), y la forma de
// colision es una sola (vive en la definicion del tile, no en la celda):
// hace falta saber TODAS las celdas donde mostrar su seleccion/manijas, y
// cualquiera de ellas sirve para agarrar una manija.
function cellsForTile(tilesetIndex, localId) {
  const cells = []
  for (const layer of visibleTileLayers()) {
    for (let row = 0; row < layer.height; row++) {
      for (let col = 0; col < layer.width; col++) {
        const hit = tileAtCellInLayer(layer, col, row)
        if (hit && hit.tilesetIndex === tilesetIndex && hit.localId === localId) {
          cells.push({cellX: hit.cellX, cellY: hit.cellY})
        }
      }
    }
  }
  return cells
}

// hitTestCollisionShape busca, entre TODAS las celdas de TODAS las capas de
// tiles visibles (de arriba hacia abajo, para que gane la que se ve encima
// si dos coincidieran en el mismo punto), la forma de colision que cae bajo
// (x, y) en pixeles de mapa -- no hace falta nada mas inteligente (ej. un
// indice espacial): corre una vez por click, no en cada mousemove, y un mapa
// de juego entero tiene a lo sumo unos miles de celdas por capa.
function hitTestCollisionShape(x, y) {
  const layers = visibleTileLayers()
  for (let i = layers.length - 1; i >= 0; i--) {
    const layer = layers[i]
    for (let row = 0; row < layer.height; row++) {
      for (let col = 0; col < layer.width; col++) {
        const hit = tileAtCellInLayer(layer, col, row)
        if (!hit) continue
        const shapes = tileCollisionObjectsIn(hit.tilesetIndex, hit.localId)
        if (!shapes.length) continue
        const idx = hitTestShapeList(shapes, x - hit.cellX, y - hit.cellY, COLLISION_POINT_HIT_RADIUS)
        if (idx !== -1) return {tilesetIndex: hit.tilesetIndex, localId: hit.localId, shapeIndex: idx}
      }
    }
  }
  return null
}

// findCollisionHandleHit busca, en CUALQUIER ocurrencia en el mapa del tile
// ya seleccionado, si (x, y) cae sobre una de las manijas de su forma -- el
// delta del arrastre se calcula igual sin importar cual ocurrencia se agarro
// (ver comentario de drawingCollisionShape/collisionDragMode mas arriba).
function findCollisionHandleHit(selected, shape, x, y) {
  for (const cell of cellsForTile(selected.tilesetIndex, selected.localId)) {
    const name = hitTestHandle(shape, x - cell.cellX, y - cell.cellY, COLLISION_HANDLE_HIT_RADIUS)
    if (name) return name
  }
  return null
}

function drawCollisionShapeAt(ctx, shape, cellX, cellY, selected, preview) {
  const x = cellX + shape.x
  const y = cellY + shape.y
  // Mismo criterio que drawCollisionOverlay: grosores/radios/manijas en
  // unidades de canvas RAW divididas por editor.zoom, para que se vean igual
  // de finas/chicas en pantalla sin importar el nivel de zoom del mapa. El
  // halo negro detras de la linea de color (igual que drawCollisionOverlay)
  // le da contraste contra cualquier tile de fondo.
  const haloWidth = (selected ? 4 : 3.5) / editor.zoom
  const lineWidth = (selected ? 2.5 : 2) / editor.zoom
  const color = selected ? '#ffcc00' : '#5B8DEF'
  ctx.fillStyle = preview ? 'rgba(91,141,239,0.3)' : 'rgba(255,204,0,0.25)'
  if (shape.point) {
    const outerR = (selected ? 7 : 6) / editor.zoom
    ctx.beginPath()
    ctx.arc(x, y, outerR, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(0,0,0,0.85)'
    ctx.fill()
    ctx.beginPath()
    ctx.arc(x, y, outerR * 0.55, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
    return
  }
  const w = shape.width
  const h = shape.height
  if (shape.ellipse) {
    ctx.beginPath()
    ctx.ellipse(x + w / 2, y + h / 2, Math.abs(w) / 2, Math.abs(h) / 2, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.lineWidth = haloWidth
    ctx.strokeStyle = 'rgba(0,0,0,0.85)'
    ctx.stroke()
    ctx.lineWidth = lineWidth
    ctx.strokeStyle = color
    ctx.stroke()
  } else {
    ctx.fillRect(x, y, w, h)
    ctx.lineWidth = haloWidth
    ctx.strokeStyle = 'rgba(0,0,0,0.85)'
    ctx.strokeRect(x, y, w, h)
    ctx.lineWidth = lineWidth
    ctx.strokeStyle = color
    ctx.strokeRect(x, y, w, h)
  }
  if (selected && !shape.point) {
    const handleSize = 12 / editor.zoom
    const handleHalf = handleSize / 2
    ctx.lineWidth = 1.5 / editor.zoom
    for (const pos of Object.values(handlePositions(shape))) {
      const hx = cellX + pos.x - handleHalf
      const hy = cellY + pos.y - handleHalf
      ctx.fillStyle = '#ffcc00'
      ctx.fillRect(hx, hy, handleSize, handleSize)
      ctx.strokeStyle = 'rgba(0,0,0,0.9)'
      ctx.strokeRect(hx, hy, handleSize, handleSize)
    }
  }
}

// drawCollisionSelectionAndPreview dibuja, encima del overlay pasivo de
// drawCollisionOverlay, la forma elegida con la herramienta 'select' (resaltada
// en amarillo, con sus manijas si no es un punto, en TODAS las celdas donde
// aparece ese tile) y la previsualizacion en vivo mientras se arrastra una
// forma nueva con rect/ellipse.
function drawCollisionSelectionAndPreview(ctx) {
  const selected = editor.selectedCollisionShape
  if (selected) {
    const shape = tileCollisionObjectsIn(selected.tilesetIndex, selected.localId)[selected.shapeIndex]
    if (shape) {
      for (const cell of cellsForTile(selected.tilesetIndex, selected.localId)) {
        drawCollisionShapeAt(ctx, shape, cell.cellX, cell.cellY, true, false)
      }
    }
  }
  if (editor.selectedMapCollisionIndex !== null) {
    const shape = mapCollisionObjects()[editor.selectedMapCollisionIndex]
    if (shape) drawCollisionShapeAt(ctx, shape, 0, 0, true, false)
  }
  if (drawingCollisionShape) {
    const {tool, startX, startY, curX, curY} = drawingCollisionShape
    const preview = {
      x: Math.min(startX, curX),
      y: Math.min(startY, curY),
      width: Math.abs(curX - startX),
      height: Math.abs(curY - startY),
      ellipse: tool === 'ellipse',
    }
    drawCollisionShapeAt(ctx, preview, 0, 0, false, true)
  }
}

// touchedTiles recorre las celdas no vacias de la capa activa que el
// rectangulo (rectX,rectY,rectW,rectH) toca, en coordenadas de mapa, y
// devuelve una entrada por cada tile DISTINTO (tilesetIndex+localId) que
// aparece ahi -- lo comparten commitCollisionRect y commitCollisionEllipse.
function touchedTiles(rectX, rectY, rectW, rectH) {
  const map = editor.mapData
  const col0 = Math.max(0, Math.floor(rectX / map.tilewidth))
  const col1 = Math.min(map.width - 1, Math.floor((rectX + rectW - 0.001) / map.tilewidth))
  const row0 = Math.max(0, Math.floor(rectY / map.tileheight))
  const row1 = Math.min(map.height - 1, Math.floor((rectY + rectH - 0.001) / map.tileheight))
  const seen = new Set()
  const tiles = []
  for (let row = row0; row <= row1; row++) {
    for (let col = col0; col <= col1; col++) {
      const tile = tileAtCell(col, row)
      if (!tile) continue
      const key = `${tile.tilesetIndex}:${tile.localId}`
      if (seen.has(key)) continue
      seen.add(key)
      tiles.push(tile)
    }
  }
  return tiles
}

// commitCollisionRect/commitCollisionEllipse: si el rectangulo/ovalo
// dibujado cae ENTERO adentro de un solo tile, se guarda como una forma mas
// de ESE tile (como siempre, compartida por todas sus apariciones en el
// mapa -- tiene sentido ahi porque la forma es parte del dibujo propio de
// ese tile puntual). Si cruza mas de un tile, en cambio, es un objeto
// fisico del mapa (un tronco cortado de 4x4, una pared larga, etc.), no una
// propiedad de ningun tile en particular: se guarda UNA sola vez como
// objeto de mapa (collision-objects.js, posicion absoluta), no repetido por
// tile. Guardarlo partido/repetido en cada tile que toca (lo que se probo
// primero) resulto ser un bug real, no solo una incomodidad: cualquier OTRO
// lugar del mapa que reuse esos mismos tiles -- algo normal, es la gracia de
// un tileset -- termina heredando un pedazo de una forma que no le
// corresponde (reportado con video: un ovalo dibujado sobre un tronco
// aparecia tambien, partido, en cada copa de arbol del mapa que compartia
// tile con el, ademas de ser una pesadilla de ajustar despues en varios
// tiles sueltos).
function commitCollisionRect(rectX, rectY, rectW, rectH) {
  const tiles = touchedTiles(rectX, rectY, rectW, rectH)
  if (!tiles.length) return
  if (tiles.length === 1) {
    const map = editor.mapData
    const tile = tiles[0]
    const cellX1 = tile.cellX + map.tilewidth
    const cellY1 = tile.cellY + map.tileheight
    const ix0 = Math.max(rectX, tile.cellX)
    const iy0 = Math.max(rectY, tile.cellY)
    const ix1 = Math.min(rectX + rectW, cellX1)
    const iy1 = Math.min(rectY + rectH, cellY1)
    if (ix1 <= ix0 || iy1 <= iy0) return
    addCollisionShape(tile.tilesetIndex, tile.localId, {x: ix0 - tile.cellX, y: iy0 - tile.cellY, width: ix1 - ix0, height: iy1 - iy0})
    return
  }
  addMapCollisionObject({x: rectX, y: rectY, width: rectW, height: rectH})
}

function commitCollisionEllipse(rectX, rectY, rectW, rectH) {
  const tiles = touchedTiles(rectX, rectY, rectW, rectH)
  if (!tiles.length) return
  if (tiles.length === 1) {
    const tile = tiles[0]
    addCollisionShape(tile.tilesetIndex, tile.localId, {x: rectX - tile.cellX, y: rectY - tile.cellY, width: rectW, height: rectH, ellipse: true})
    return
  }
  addMapCollisionObject({x: rectX, y: rectY, width: rectW, height: rectH, ellipse: true})
}

// onCollisionMouseDown no depende de la capa activa -- tileAtCell/
// hitTestCollisionShape ya miran todas las capas de tiles visibles (ver
// comentario de visibleTileLayers), asi que esto funciona sin importar que
// capa este seleccionada en el panel de Capas en ese momento.
function onCollisionMouseDown(ev) {
  const {x, y} = pixelCoordsAt(ev)

  if (editor.collisionTool === 'select') {
    // Manija de redimensionar de lo que ya este seleccionado (si lo hay),
    // antes que nada: un objeto de mapa y una forma de tile nunca estan
    // seleccionados a la vez (ver selectedMapCollisionIndex/
    // selectedCollisionShape en core.js).
    if (editor.selectedMapCollisionIndex !== null) {
      const shape = mapCollisionObjects()[editor.selectedMapCollisionIndex]
      if (shape && !shape.point) {
        const handle = hitTestHandle(shape, x, y, COLLISION_HANDLE_HIT_RADIUS)
        if (handle) {
          collisionDragMode = 'resize'
          collisionDragTarget = 'map'
          collisionDragHandle = handle
          collisionDragOrigin = {x, y}
          collisionDragShapeStart = {...shape}
          beginSnapshotEdit()
          return
        }
      }
    } else if (editor.selectedCollisionShape) {
      const selected = editor.selectedCollisionShape
      const shape = tileCollisionObjectsIn(selected.tilesetIndex, selected.localId)[selected.shapeIndex]
      if (shape && !shape.point) {
        const handle = findCollisionHandleHit(selected, shape, x, y)
        if (handle) {
          collisionDragMode = 'resize'
          collisionDragTarget = 'tile'
          collisionDragHandle = handle
          collisionDragOrigin = {x, y}
          collisionDragShapeStart = {...shape}
          beginSnapshotEdit()
          return
        }
      }
    }

    // Nada que redimensionar: elegir que hay bajo el click. Los objetos de
    // colision de MAPA se revisan primero -- se dibujan encima de los de
    // tile en el overlay pasivo (ver drawCollisionOverlay), asi que ganan si
    // se superponen.
    const mapIdx = hitTestShapeList(mapCollisionObjects(), x, y, COLLISION_POINT_HIT_RADIUS)
    if (mapIdx !== -1) {
      editor.selectedMapCollisionIndex = mapIdx
      editor.selectedCollisionShape = null
      collisionDragMode = 'move'
      collisionDragTarget = 'map'
      collisionDragOrigin = {x, y}
      collisionDragShapeStart = {...mapCollisionObjects()[mapIdx]}
      beginSnapshotEdit()
      draw()
      return
    }

    const hit = hitTestCollisionShape(x, y)
    editor.selectedCollisionShape = hit
    editor.selectedMapCollisionIndex = null
    if (hit) {
      const shape = tileCollisionObjectsIn(hit.tilesetIndex, hit.localId)[hit.shapeIndex]
      collisionDragMode = 'move'
      collisionDragTarget = 'tile'
      collisionDragOrigin = {x, y}
      collisionDragShapeStart = {...shape}
      beginSnapshotEdit()
    }
    draw()
    return
  }

  if (editor.collisionTool === 'point') {
    const {col, row} = cellAtPoint(x, y)
    const tile = tileAtCell(col, row)
    if (!tile) return
    addCollisionShape(tile.tilesetIndex, tile.localId, {x: x - tile.cellX, y: y - tile.cellY, point: true})
    draw()
    return
  }

  // rect / ellipse: arranca un arrastre, se confirma en onCollisionMouseUp.
  drawingCollisionShape = {tool: editor.collisionTool, startX: x, startY: y, curX: x, curY: y}
}

function onCollisionMouseMove(ev) {
  if (collisionDragMode) {
    const {x, y} = pixelCoordsAt(ev)
    const dx = x - collisionDragOrigin.x
    const dy = y - collisionDragOrigin.y
    if (collisionDragTarget === 'map') {
      if (collisionDragMode === 'move') {
        updateMapCollisionObject(editor.selectedMapCollisionIndex, {
          x: collisionDragShapeStart.x + dx,
          y: collisionDragShapeStart.y + dy,
        })
      } else {
        const patch = {x: 0, y: 0, width: 0, height: 0}
        applyResize(patch, collisionDragShapeStart, collisionDragHandle, dx, dy)
        updateMapCollisionObject(editor.selectedMapCollisionIndex, patch)
      }
    } else {
      const {tilesetIndex, localId, shapeIndex} = editor.selectedCollisionShape
      if (collisionDragMode === 'move') {
        updateCollisionShape(tilesetIndex, localId, shapeIndex, {
          x: collisionDragShapeStart.x + dx,
          y: collisionDragShapeStart.y + dy,
        })
      } else {
        const patch = {x: 0, y: 0, width: 0, height: 0}
        applyResize(patch, collisionDragShapeStart, collisionDragHandle, dx, dy)
        updateCollisionShape(tilesetIndex, localId, shapeIndex, patch)
      }
    }
    draw()
    return
  }
  if (drawingCollisionShape) {
    const {x, y} = pixelCoordsAt(ev)
    drawingCollisionShape.curX = x
    drawingCollisionShape.curY = y
    draw()
  }
}

function onCollisionMouseUp() {
  if (collisionDragMode) {
    collisionDragMode = null
    collisionDragTarget = null
    collisionDragHandle = null
    collisionDragOrigin = null
    collisionDragShapeStart = null
    endSnapshotEdit()
    return
  }
  if (!drawingCollisionShape) return
  const {tool, startX, startY, curX, curY} = drawingCollisionShape
  drawingCollisionShape = null
  const rectX = Math.min(startX, curX)
  const rectY = Math.min(startY, curY)
  const rectW = Math.abs(curX - startX)
  const rectH = Math.abs(curY - startY)
  if (rectW >= 1 && rectH >= 1) {
    if (tool === 'rect') commitCollisionRect(rectX, rectY, rectW, rectH)
    else if (tool === 'ellipse') commitCollisionEllipse(rectX, rectY, rectW, rectH)
  }
  draw()
}

// drawObjectShapeAt dibuja un objeto suelto sin gid ni texto (rect/elipse/
// punto) en el canvas de OVERLAY, con el mismo truco de halo negro + linea
// de color a grosor constante en pantalla que ya usa drawCollisionShapeAt --
// mismo motivo (ver el comentario grande de drawOverlayCanvas): un trazo
// fino de estos en el canvas de pixel art, escalado con
// image-rendering:pixelated, se ve despixelado/lavado en vez de nitido.
// Color aparte (azul/ambar) en vez del rojo/amarillo de colision, para no
// confundir los dos tipos de forma cuando se ven a la vez.
function drawObjectShapeAt(ctx, obj, selected) {
  const haloWidth = (selected ? 4 : 3.5) / editor.zoom
  const lineWidth = (selected ? 2.5 : 2) / editor.zoom
  const color = selected ? '#FFD166' : '#5B8DEF'
  const fill = selected ? 'rgba(255,209,102,0.25)' : 'rgba(91,141,239,0.2)'
  if (!obj.width && !obj.height) {
    const outerR = (selected ? 7 : 6) / editor.zoom
    ctx.beginPath()
    ctx.arc(obj.x, obj.y, outerR, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(0,0,0,0.85)'
    ctx.fill()
    ctx.beginPath()
    ctx.arc(obj.x, obj.y, outerR * 0.55, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
    return
  }
  if (obj.ellipse) {
    ctx.beginPath()
    ctx.ellipse(obj.x + obj.width / 2, obj.y + obj.height / 2, Math.abs(obj.width) / 2, Math.abs(obj.height) / 2, 0, 0, Math.PI * 2)
    ctx.fillStyle = fill
    ctx.fill()
    ctx.lineWidth = haloWidth
    ctx.strokeStyle = 'rgba(0,0,0,0.85)'
    ctx.stroke()
    ctx.lineWidth = lineWidth
    ctx.strokeStyle = color
    ctx.stroke()
    return
  }
  ctx.fillStyle = fill
  ctx.fillRect(obj.x, obj.y, obj.width, obj.height)
  ctx.lineWidth = haloWidth
  ctx.strokeStyle = 'rgba(0,0,0,0.85)'
  ctx.strokeRect(obj.x, obj.y, obj.width, obj.height)
  ctx.lineWidth = lineWidth
  ctx.strokeStyle = color
  ctx.strokeRect(obj.x, obj.y, obj.width, obj.height)
}

// drawObjectShapesOverlay dibuja, en el canvas de overlay, todos los objetos
// sueltos sin gid ni texto de las capas de objetos visibles (resaltando el
// seleccionado) y la previsualizacion en vivo mientras se arrastra uno nuevo
// (drawingObject) -- ver drawObjectShapeAt arriba para el motivo. A
// diferencia del overlay de colision, esto se dibuja SIEMPRE (no solo con
// editor.showCollisions prendido): los objetos sueltos son parte normal del
// mapa, no una ayuda opcional.
function drawObjectShapesOverlay(octx, map) {
  map.layers.forEach((layer, layerIndex) => {
    if (!layer.visible || layer.type !== 'objectgroup') return
    const isActive = layerIndex === editor.activeLayerIndex
    octx.save()
    octx.translate(layer.x || 0, layer.y || 0)
    for (const [objIndex, obj] of (layer.objects || []).entries()) {
      if (obj.gid || obj.text || obj.type === COLLISION_OBJECT_TYPE) continue
      drawObjectShapeAt(octx, obj, isActive && objIndex === editor.selectedObjectIndex)
    }
    octx.restore()
  })
  if (drawingObject) {
    const {tool, startX, startY, curX, curY} = drawingObject
    drawObjectShapeAt(octx, {
      x: Math.min(startX, curX),
      y: Math.min(startY, curY),
      width: Math.abs(curX - startX),
      height: Math.abs(curY - startY),
      ellipse: tool === 'ellipse',
    }, false)
  }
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

// drawObjectLayer dibuja, en el canvas de pixel art, solo los objetos con
// imagen propia (gid) o texto -- los que de verdad necesitan
// image-rendering:pixelated o texto con antialiasing normal. Los objetos
// sueltos sin gid ni texto (rect/elipse/punto) se dibujan aparte, en el
// canvas de overlay (ver drawObjectShapesOverlay), para que salgan nitidos
// en vez de despixelados.
function drawObjectLayer(ctx, layer) {
  for (const obj of (layer.objects || [])) {
    if (obj.gid) drawTileObject(ctx, obj)
    else if (obj.text) drawTextObject(ctx, obj)
  }
}

// drawOverlayCanvas dibuja, en un <canvas> APARTE superpuesto al del pixel
// art (ver overlay-canvas en el template), dos cosas: los objetos sueltos
// (siempre) y el overlay/seleccion/preview de colision (solo con
// editor.showCollisions prendido) -- ver drawObjectShapesOverlay y
// drawCollisionOverlay. En vez de en el mismo canvas que las celdas, porque
// ese canvas
// se dibuja a resolucion "cruda" (1 pixel de mapa = 1 pixel de canvas) y
// despues se agranda por CSS con image-rendering:pixelated para que el pixel
// art se vea nitido a cualquier zoom -- pero un trazo fino (menos de 1 pixel
// crudo de ancho, que es lo que hace falta para que el borde de colision no
// crezca con el zoom) se antialiasea a un gris/color diluido ANTES de ese
// agrandado, y el agrandado "pixelated" lo deja como un bloque de color lavado
// en vez de una linea nitida -- el "despixelado" que se seguia viendo. El
// canvas de overlay, en cambio, se dibuja a su propia resolucion = su tamaño
// en pantalla (ver overlayCanvas.width/height abajo), con antialiasing normal
// del navegador (sin image-rendering:pixelated): un trazo de "2 pixeles de
// pantalla" ahi SI se ve como 2 pixeles nitidos, a cualquier zoom. El
// ctx.scale(editor.zoom, editor.zoom) hace que drawCollisionOverlay/
// drawCollisionSelectionAndPreview sigan trabajando en pixeles de MAPA sin
// cambios, igual que si dibujaran en el canvas de pixel art.
// drawGridOverlay dibuja las lineas que separan cada celda del mapa en el
// canvas de overlay, no en el de pixel art -- mismo motivo que los objetos
// sueltos y la colision (ver el comentario grande de arriba): un trazo fino
// se antialiasea a un gris diluido antes del agrandado "pixelated", que lo
// deja como una franja despixelada/lavada en vez de una linea nitida a
// cualquier zoom (bug reportado: "las lineas divisorias de los tiles en el
// mapa como que se despixelan un poquito"). lineWidth se divide por el zoom
// por la misma razon que en drawCollisionOverlay: para que se vea igual de
// fina en pantalla sin importar cuanto se acerque.
function drawGridOverlay(ctx, tw, th, map) {
  ctx.strokeStyle = 'rgba(255,255,255,0.2)'
  ctx.lineWidth = 1 / editor.zoom
  const w = map.width * tw
  const h = map.height * th
  for (let c = 0; c <= map.width; c++) {
    ctx.beginPath()
    ctx.moveTo(c * tw, 0)
    ctx.lineTo(c * tw, h)
    ctx.stroke()
  }
  for (let r = 0; r <= map.height; r++) {
    ctx.beginPath()
    ctx.moveTo(0, r * th)
    ctx.lineTo(w, r * th)
    ctx.stroke()
  }
}

function drawOverlayCanvas(map, tw, th) {
  const overlayCanvas = overlayCanvasRef.value
  if (!overlayCanvas) return
  const zoom = editor.zoom
  const ow = Math.max(1, Math.round(map.width * tw * zoom))
  const oh = Math.max(1, Math.round(map.height * th * zoom))
  if (overlayCanvas.width !== ow) overlayCanvas.width = ow
  if (overlayCanvas.height !== oh) overlayCanvas.height = oh
  const octx = overlayCanvas.getContext('2d')
  octx.setTransform(1, 0, 0, 1, 0, 0)
  octx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height)
  octx.scale(zoom, zoom)
  drawGridOverlay(octx, tw, th, map)
  drawObjectShapesOverlay(octx, map)
  if (!editor.showCollisions) return
  drawCollisionOverlay(octx, tw, th, map)
  drawCollisionSelectionAndPreview(octx)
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
    if (layer.type === 'objectgroup') drawObjectLayer(ctx, layer)
    else drawTileLayer(ctx, layer, tw, th, elapsedMs)
    ctx.restore()
  })

  drawOverlayCanvas(map, tw, th)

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

  // La edicion de colision en el mapa no depende de la capa activa (ver
  // comentario de onCollisionMouseDown/visibleTileLayers): se resuelve antes
  // de exigir una capa activa de tiles sin bloquear, a diferencia de pintar.
  if (editor.showCollisions) {
    onCollisionMouseDown(ev)
    return
  }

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
  if (editor.showCollisions) {
    onCollisionMouseMove(ev)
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

  if (editor.showCollisions) {
    onCollisionMouseUp()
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
// El zoom no redibuja el pixel art (es puro CSS, ver displayStyle), pero el
// canvas de overlay de colision SI depende de el (su propia resolucion es
// mapa x zoom, ver drawOverlayCanvas) y sin ningun tile animado en el mapa
// nada mas dispara un redibujado (ensureAnimationLoop solo corre con
// animaciones) -- sin este draw() de aca, cambiar el zoom en un mapa sin
// animaciones dejaria el overlay con el tamano de buffer viejo, estirado por
// el CSS en vez de nitido. Ademas el minimapa necesita una resincronizacion
// despues de que el navegador aplique el nuevo tamano del canvas.
watch(() => editor.zoom, () => {
  draw()
  nextTick(syncViewport)
})
watch(() => editor.showCollisions, draw)
// Cambiar de herramienta de colision (select -> rect, etc.) limpia la
// seleccion en curso: evita que Delete borre, sin que el usuario lo note, una
// forma que selecciono antes de pasar a dibujar otra cosa.
watch(() => editor.collisionTool, () => {
  editor.selectedCollisionShape = null
  draw()
})
</script>

<template>
  <div class="canvas-viewport">
    <div class="canvas-wrap" ref="wrapRef" @wheel="onWheel" @scroll="syncViewport">
      <p v-if="!editor.mapData" class="empty">{{ strings.mapCanvas.empty }}</p>
      <div v-else class="canvas-stack" :style="displayStyle">
        <canvas
            ref="canvasRef"
            class="base-canvas"
            :class="{'offset-mode': editor.layerOffsetMode}"
            @mousedown="onMouseDown"
            @mousemove="onMouseMove"
            @contextmenu="onContextMenu"
        ></canvas>
        <!-- overlay-canvas: UI de colision, aparte del pixel art -- ver el
             comentario grande de drawOverlayCanvas() en el script. -->
        <canvas ref="overlayCanvasRef" class="overlay-canvas"></canvas>
      </div>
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

.canvas-stack {
  position: relative;
  /* flex-shrink:0 es necesario: a diferencia del <canvas> unico de antes (un
     elemento reemplazado, que un flex item no encoge por debajo de su propio
     tamaño), este div no tiene contenido en flujo normal (sus dos canvas son
     position:absolute, no cuentan para su tamaño minimo) -- sin esto,
     flexbox lo encogia para que SIEMPRE entre en canvas-wrap sin desbordar,
     en vez de respetar el tamaño real de displayStyle. Eso rompia dos cosas
     a la vez con el zoom alto: la imagen se veia estirada/aplastada (el
     canvas se dibuja a su resolucion real pero se mostraba mas chico), y
     canvas-wrap dejaba de desbordar, asi que nunca habia nada que scrollear
     -- ni con la rueda ni arrastrando con el boton del medio.
  */
  flex-shrink: 0;
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.15);
}

.canvas-stack canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.base-canvas {
  image-rendering: pixelated;
  cursor: cell;
}

.base-canvas.offset-mode {
  cursor: move;
}

/* overlay-canvas: se dibuja a su propia resolucion (ver drawOverlayCanvas),
   asi que NO lleva image-rendering:pixelated -- necesita el antialiasing
   normal del navegador para que las lineas de colision salgan nitidas, y
   pointer-events:none para que los clicks sigan llegando al base-canvas de
   abajo (los handlers de mouse siguen solo ahi, sin cambios). */
.overlay-canvas {
  pointer-events: none;
}

.empty {
  margin: auto;
  opacity: 0.6;
}
</style>
