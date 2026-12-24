import {reactive, toRaw} from 'vue'
import {
  NewMap,
  OpenMap,
  SaveMap,
  AddTileset,
  PickTilesetImage,
  PickTilesetImages,
  PickMapFileToOpen,
  PickMapSaveLocation,
  PickAutoMapRuleFile,
  ApplyAutoMap,
} from '../../wailsjs/go/backend/App'

// --- Multidocumento ---------------------------------------------------------
// Todo el estado de "el mapa que se está editando ahora" sigue viviendo en
// los campos planos de abajo (mapData, tilesets, history, zoom, etc.),
// exactamente como antes de esta sección -- así ningún componente que ya los
// lee/escribe por nombre (MapCanvas.vue, TilesetPalette.vue, LayersPanel.vue,
// etc.) tiene que cambiar. Lo nuevo es que esos campos se pueden GUARDAR a un
// costado (en editor.documents) y volver a traer: cambiar de pestaña es
// volcar los campos planos actuales a documents[activeDocumentIndex] y
// después copiar documents[nuevoIndex] de vuelta a los campos planos -- la
// misma reasignación en bloque que ya usaba applyState() para Nuevo/Abrir
// (ahora buildDocFromState más abajo), que ya se sabe dispara bien la
// recarga de imágenes de MapCanvas.vue/TilesetPalette.vue (miran una
// reasignación superficial de editor.mapData, no una mutación profunda).
//
// tool/objectTool NO están acá: confirmado contra la fuente real de Tiled
// (src/tiled/mapeditor.h, mSelectedTool es un campo del editor, no del
// documento) que la herramienta elegida se mantiene al cambiar de pestaña.
const DOC_FIELDS = [
  'mapData', 'tilesets', 'activeTilesetIndex', 'selectedGid', 'currentMapPath',
  'paintFlipH', 'paintFlipV', 'paintFlipD',
  'activeWangSetIndex', 'terrainEditMode', 'paintTerrainColorIndex',
  'activeLayerIndex', 'selectedObjectIndex', 'selection', 'clipboard',
  'layerOffsetMode', 'history', 'zoom', 'paletteZoom', 'viewport', 'centerRequest',
  'dirty',
]

function freshDocDefaults() {
  return {
    mapData: null,
    // Un bundle por tileset que referencia el mapa (mapData.tilesets[i]), en
    // el mismo orden: {tileset, tilesetImageDataUrl, tileImageUrls}. Un mapa
    // puede tener más de uno (ej. un tileset de piso y otro de edificios).
    tilesets: [],
    // Cuál de editor.tilesets se está usando para pintar ahora mismo; lo
    // cambia la pestaña activa en TilesetPalette.vue.
    activeTilesetIndex: 0,
    selectedGid: 0,
    currentMapPath: '',
    // Orientación que se le estampa al tile elegido al pintar (pincel, balde,
    // relleno rectangular y objeto-tile) -- mismos 3 bits que usa Tiled real
    // (ver FLIP_H/V/D más abajo), independientes del tile en sí: se mantienen
    // al cambiar de tile para poder pintar varios seguidos con la misma vuelta.
    paintFlipH: false,
    paintFlipV: false,
    paintFlipD: false,
    // Terrain Sets: qué WangSet del tileset activo se está autorando/pintando,
    // modo autoría ("Definir terreno", overlay de esquinas en la paleta) y con
    // qué color de terreno pinta la herramienta 'terrain' (índice 1-based
    // dentro de wangset.colors, 0 = ninguno elegido todavía).
    activeWangSetIndex: 0,
    terrainEditMode: false,
    paintTerrainColorIndex: 0,
    activeLayerIndex: 0,
    selectedObjectIndex: null,
    // {cells: [index, ...]} en la capa de tiles activa, o null. No necesariamente
    // un rectángulo relleno: la varita mágica y "seleccionar igual" producen
    // formas sueltas, por eso se guarda como lista de índices y no como
    // esquinas de un rectángulo.
    selection: null,
    clipboard: null, // {width, height, data}-- data[i] es un gid, o null si esa celda no estaba seleccionada (no se toca al pegar)
    // Modo aparte, no un tool de tile/objeto más: aplica a la capa activa sea
    // cual sea su tipo (layer.x/y existe en capas de tiles y de objetos por
    // igual), así que conviene un interruptor propio en vez de duplicarlo en
    // las dos listas de herramientas.
    layerOffsetMode: false,
    history: {past: [], future: []},
    zoom: 2,
    paletteZoom: 2,
    // Estado del scroll del canvas, para que el minimapa pueda dibujar el
    // rectángulo de "qué parte se está viendo" sin acceso directo al DOM de
    // MapCanvas.vue (son componentes hermanos).
    viewport: {scrollLeft: 0, scrollTop: 0, clientWidth: 0, clientHeight: 0},
    // Pedido de "centrar la vista acá" desde el minimapa; MapCanvas.vue lo
    // escucha y mueve su propio scroll. Un objeto nuevo en cada pedido (en vez
    // de mutar uno existente) para que un watch sin deep lo detecte siempre,
    // incluso si se pide centrar dos veces seguidas en el mismo lugar.
    centerRequest: null,
    // true = el documento cambió desde el último guardado (o desde que se
    // creó/abrió, si nunca se guardó). Booleano simple, a diferencia del
    // sistema exacto de Tiled real (que detecta volver justo al punto
    // guardado deshaciendo y se marca limpio de nuevo) -- recorte explícito.
    dirty: false,
  }
}

export const editor = reactive({
  tool: 'stamp', // 'stamp' | 'eraser' | 'bucket' | 'rectfill' | 'select' | 'magicwand' | 'selectsame', para capas de tiles
  objectTool: 'select', // 'select' | 'rect' | 'point' | 'ellipse' | 'text' | 'tileobject', para capas de objetos
  // Documentos abiertos (uno por pestaña). El activo vive duplicado: su
  // estado "de verdad" son los campos planos de este mismo objeto (abajo),
  // documents[activeDocumentIndex] queda con una copia vieja hasta la
  // próxima vez que se cambie de pestaña o se cierre alguno -- ver
  // snapshotDocFields/restoreDocFields más abajo.
  documents: [],
  activeDocumentIndex: -1,
  ...freshDocDefaults(),
})

function snapshotDocFields() {
  const doc = {}
  for (const key of DOC_FIELDS) doc[key] = editor[key]
  return doc
}

function restoreDocFields(doc) {
  for (const key of DOC_FIELDS) editor[key] = doc[key]
}

// markDirty se llama en los puntos donde el código ya centraliza toda
// mutación real del documento activo (fin de un trazo, fin de un snapshot de
// undo, auto-mapeo) -- ver esos sitios más abajo, no hace falta llamarla a
// mano en cada función que edita algo.
function markDirty() {
  editor.dirty = true
}

// addDocument guarda a un costado el documento activo (si hay uno), agrega
// doc como documento nuevo y lo activa. Lo usan createNewMap/openMapFromDisk.
function addDocument(doc) {
  if (editor.activeDocumentIndex >= 0) {
    editor.documents[editor.activeDocumentIndex] = snapshotDocFields()
  }
  editor.documents.push(doc)
  restoreDocFields(doc)
  editor.activeDocumentIndex = editor.documents.length - 1
}

export function switchToDocument(index) {
  if (index === editor.activeDocumentIndex || index < 0 || index >= editor.documents.length) return
  editor.documents[editor.activeDocumentIndex] = snapshotDocFields()
  restoreDocFields(editor.documents[index])
  editor.activeDocumentIndex = index
}

// closeDocument no pregunta nada por cambios sin guardar: es responsabilidad
// de quien la llama (App.vue) confirmar antes, si hace falta.
export function closeDocument(index) {
  editor.documents.splice(index, 1)
  if (!editor.documents.length) {
    editor.activeDocumentIndex = -1
    restoreDocFields(freshDocDefaults())
    return
  }
  if (index === editor.activeDocumentIndex) {
    const nextIndex = Math.min(index, editor.documents.length - 1)
    restoreDocFields(editor.documents[nextIndex])
    editor.activeDocumentIndex = nextIndex
  } else if (index < editor.activeDocumentIndex) {
    editor.activeDocumentIndex -= 1
  }
}

// documentPath lee el path "en vivo" de cualquier documento por índice, sea
// el activo (todavía en los campos planos, no volcado a editor.documents
// hasta el próximo cambio de pestaña) o no.
function documentPath(index) {
  return index === editor.activeDocumentIndex ? editor.currentMapPath : (editor.documents[index]?.currentMapPath ?? '')
}

function findOpenDocumentIndex(path) {
  for (let i = 0; i < editor.documents.length; i++) {
    if (documentPath(i) === path) return i
  }
  return -1
}

// listDocuments es lo que consume DocumentTabs.vue: una entrada por pestaña,
// con su path/dirty "en vivo" sea cual sea el documento activo.
export function listDocuments() {
  return editor.documents.map((_, i) => ({
    index: i,
    path: documentPath(i),
    dirty: i === editor.activeDocumentIndex ? editor.dirty : editor.documents[i].dirty,
  }))
}

const ZOOM_STEPS = [0.25, 0.5, 1, 1.5, 2, 3, 4, 6, 8]

function stepZoom(current, direction) {
  const ordered = direction > 0 ? ZOOM_STEPS : [...ZOOM_STEPS].reverse()
  const next = ordered.find((z) => (direction > 0 ? z > current : z < current))
  return next ?? (direction > 0 ? ZOOM_STEPS[ZOOM_STEPS.length - 1] : ZOOM_STEPS[0])
}

export function zoomIn() {
  editor.zoom = stepZoom(editor.zoom, 1)
}

export function zoomOut() {
  editor.zoom = stepZoom(editor.zoom, -1)
}

export function resetZoom() {
  editor.zoom = 1
}

export function paletteZoomIn() {
  editor.paletteZoom = stepZoom(editor.paletteZoom, 1)
}

export function paletteZoomOut() {
  editor.paletteZoom = stepZoom(editor.paletteZoom, -1)
}

// --- Voltear/rotar al pintar -----------------------------------------------
// Bits altos de gid que usa el formato real de Tiled para la orientación de
// un tile (confirmado contra src/libtiled/maprenderer.cpp del propio Tiled,
// no adivinado). El id real del tile siempre fue `gid & 0x1FFFFFFF` en este
// archivo (se leía así desde antes de esta función existir); lo nuevo acá es
// que ahora también se ESCRIBEN estos bits al pintar, y MapCanvas.vue los usa
// para dibujar con la vuelta correspondiente.
export const FLIP_H = 0x80000000
export const FLIP_V = 0x40000000
export const FLIP_D = 0x20000000

// Las 8 combinaciones de H/V/D son, ni más ni menos, las 8 simetrías de un
// cuadrado (4 rotaciones + 4 reflejos): "rotar 90° más" es una permutación
// fija entre esas 8 combinaciones, no una operación aritmética directa sobre
// los bits. Las tablas salen de resolver esa permutación a mano a partir de
// la fórmula de maprenderer.cpp (ver notas de la Fase 3 del plan); índice =
// H + V*2 + D*4.
const ROTATE_CW = [5, 4, 7, 6, 2, 3, 0, 1]
const ROTATE_CCW = [6, 7, 4, 5, 1, 0, 3, 2]

function flipCode() {
  return (editor.paintFlipH ? 1 : 0) + (editor.paintFlipV ? 2 : 0) + (editor.paintFlipD ? 4 : 0)
}

function setFlipCode(code) {
  editor.paintFlipH = !!(code & 1)
  editor.paintFlipV = !!(code & 2)
  editor.paintFlipD = !!(code & 4)
}

export function toggleFlipH() {
  editor.paintFlipH = !editor.paintFlipH
}

export function toggleFlipV() {
  editor.paintFlipV = !editor.paintFlipV
}

export function rotatePaintCW() {
  setFlipCode(ROTATE_CW[flipCode()])
}

export function rotatePaintCCW() {
  setFlipCode(ROTATE_CCW[flipCode()])
}

// stampGid aplica la orientación actual a un gid base antes de pintarlo. Los
// operadores bit a bit de JS trabajan en enteros de 32 bits CON signo, así
// que `gid | FLIP_H` a secas puede devolver un número negativo (el bit 31
// prendido se interpreta como signo, no como magnitud) en vez del entero sin
// signo grande que espera el formato de Tiled; el final `>>> 0` reinterpreta
// ese mismo patrón de bits como sin signo, que es la forma correcta.
export function stampGid(baseGid) {
  if (!baseGid) return baseGid // el borrador (0) nunca lleva orientación
  let gid = baseGid
  if (editor.paintFlipH) gid |= FLIP_H
  if (editor.paintFlipV) gid |= FLIP_V
  if (editor.paintFlipD) gid |= FLIP_D
  return gid >>> 0
}

// buildDocFromState arma un documento nuevo (ver freshDocDefaults) a partir
// de lo que devuelve NewMap/OpenMap. No activa nada por su cuenta -- lo hace
// addDocument/switchToDocument, que además se encargan de guardar a un
// costado el documento activo anterior (si había uno).
function buildDocFromState(state, path) {
  return {
    ...freshDocDefaults(),
    mapData: state.mapData,
    tilesets: state.tilesets || [],
    selectedGid: state.mapData.tilesets[0]?.firstgid ?? 0,
    currentMapPath: path,
  }
}

// createNewMap pide, además de los datos del formulario, si el tileset es de
// imagen única (un archivo, grilla fija) o de colección (varios archivos,
// un tile por imagen, como los edificios de rpg-go) — en ese caso el
// diálogo nativo deja elegir varios a la vez. Nuevo siempre agrega una
// pestaña, nunca reemplaza las que ya había abiertas (igual que Tiled real).
export async function createNewMap(params) {
  if (params.collection) {
    const tilesetImagePaths = await PickTilesetImages()
    if (!tilesetImagePaths || !tilesetImagePaths.length) return false
    const state = await NewMap({...params, tilesetImagePaths})
    addDocument(buildDocFromState(state, ''))
    return true
  }
  const tilesetImagePath = await PickTilesetImage()
  if (!tilesetImagePath) return false
  const state = await NewMap({...params, tilesetImagePath})
  addDocument(buildDocFromState(state, ''))
  return true
}

// Si el archivo elegido ya está abierto en otra pestaña, enfoca esa pestaña
// en vez de leerlo de nuevo y duplicarlo (igual que Tiled real).
export async function openMapFromDisk() {
  const path = await PickMapFileToOpen()
  if (!path) return false
  const existing = findOpenDocumentIndex(path)
  if (existing !== -1) {
    switchToDocument(existing)
    return true
  }
  const state = await OpenMap(path)
  addDocument(buildDocFromState(state, path))
  return true
}

// Si el mapa ya tiene un archivo conocido (se abrió de disco o ya se guardó
// una vez), "Guardar" pisa ese mismo archivo directo, sin diálogo — recién
// para un mapa nuevo que nunca se guardó hace falta preguntar dónde.
export async function saveMapToDisk() {
  if (!editor.mapData) return false
  if (editor.currentMapPath) {
    await SaveMap(editor.currentMapPath, {
      mapData: editor.mapData,
      tilesets: editor.tilesets,
    })
    editor.dirty = false
    return true
  }
  const path = await PickMapSaveLocation('mapa.json')
  if (!path) return false
  await SaveMap(path, {
    mapData: editor.mapData,
    tilesets: editor.tilesets,
  })
  editor.currentMapPath = path
  editor.dirty = false
  return true
}

// saveAllDocuments guarda todos los documentos abiertos que ya tengan
// archivo conocido -- los nunca guardados se saltean (pedir ubicación de
// varios en cadena sería una seguidilla de diálogos confusa; esos se guardan
// a mano desde su propia pestaña). Devuelve cuántos guardó y cuántos saltó,
// para el toast de App.vue.
export async function saveAllDocuments() {
  let saved = 0
  let skipped = 0
  for (let i = 0; i < editor.documents.length; i++) {
    const isActive = i === editor.activeDocumentIndex
    const doc = isActive ? editor : editor.documents[i]
    if (!doc.mapData) continue
    if (!doc.currentMapPath) {
      skipped++
      continue
    }
    await SaveMap(doc.currentMapPath, {mapData: doc.mapData, tilesets: doc.tilesets})
    doc.dirty = false
    saved++
  }
  return {saved, skipped}
}

// --- Tilesets --------------------------------------------------------------
// Un mapa puede referenciar más de un tileset (ej. piso + edificios); cada
// uno ocupa un rango de gid propio, consecutivo al anterior (firstgid del
// siguiente = firstgid + tilecount del anterior), igual que arma Tiled real.

export function activeTileset() {
  return editor.tilesets[editor.activeTilesetIndex] ?? null
}

export function setActiveTilesetIndex(index) {
  if (index < 0 || index >= editor.tilesets.length) return
  editor.activeTilesetIndex = index
  editor.activeWangSetIndex = 0 // cada tileset tiene su propia lista de wangsets
}

// tilesetIndexForGid ubica, para un gid ya sin los bits de flip/rotación, a
// cuál tileset (índice en editor.tilesets/mapData.tilesets) pertenece.
// mapData.tilesets viene ordenado por firstgid ascendente, como lo arma
// siempre este editor (y como lo espera el formato de Tiled).
export function tilesetIndexForGid(gid) {
  const refs = editor.mapData?.tilesets
  if (!refs || !refs.length) return -1
  for (let i = refs.length - 1; i >= 0; i--) {
    if (gid >= refs[i].firstgid) return i
  }
  return -1
}

// selectGidAndTileset es lo que usa el gotero: además de elegir el tile,
// cambia la pestaña activa de la paleta para que quede mostrando el tileset
// al que pertenece el tile recién elegido (si ya no era el activo).
export function selectGidAndTileset(gid) {
  const index = tilesetIndexForGid(gid)
  if (index === -1) return
  editor.selectedGid = gid
  editor.activeTilesetIndex = index
}

// addTilesetToMap suma un tileset más (de imagen única o de colección) al
// mapa abierto, sin tocar sus capas ni los tilesets que ya tenía. Deja la
// pestaña activa en el tileset recién agregado.
export async function addTilesetToMap({collection, tileWidth, tileHeight} = {}) {
  if (!editor.mapData || !editor.tilesets.length) return false

  const lastIndex = editor.tilesets.length - 1
  const nextFirstGid = editor.mapData.tilesets[lastIndex].firstgid + editor.tilesets[lastIndex].tileset.tilecount

  if (collection) {
    const tilesetImagePaths = await PickTilesetImages()
    if (!tilesetImagePaths || !tilesetImagePaths.length) return false
    const result = await AddTileset({mapData: editor.mapData, nextFirstGid, tilesetImagePaths})
    applyAddedTileset(result)
    return true
  }

  const tilesetImagePath = await PickTilesetImage()
  if (!tilesetImagePath) return false
  const result = await AddTileset({mapData: editor.mapData, nextFirstGid, tilesetImagePath, tileWidth, tileHeight})
  applyAddedTileset(result)
  return true
}

function applyAddedTileset(result) {
  withUndoSnapshot(() => {
    editor.mapData = result.mapData
    editor.tilesets.push(result.addedTileset)
    editor.activeTilesetIndex = editor.tilesets.length - 1
    editor.selectedGid = editor.mapData.tilesets[editor.activeTilesetIndex].firstgid
  })
}

// applyAutoMap pide un mapa de reglas y lo corre sobre el mapa actual (ver
// backend/automap para el algoritmo). Es una operación grande y de una sola
// vez, así que --- a diferencia de pintar --- no pasa por el historial de
// deshacer: lo limpia en vez de sumarse a él, para no dejarlo en un estado
// a medias si alguien deshiciera justo un cambio que el auto-mapeo también
// tocó. Devuelve null si se canceló el diálogo, si no cuántas reglas matchearon.
export async function applyAutoMap() {
  if (!editor.mapData) return null
  const ruleMapPath = await PickAutoMapRuleFile()
  if (!ruleMapPath) return null
  const result = await ApplyAutoMap({
    mapData: editor.mapData,
    tilesets: editor.tilesets.map((bundle) => bundle.tileset),
    ruleMapPath,
  })
  editor.mapData = result.mapData
  editor.history.past = []
  editor.history.future = []
  markDirty()
  return result.rulesApplied
}

export function activeLayer() {
  return editor.mapData?.layers[editor.activeLayerIndex] ?? null
}

// --- Deshacer/rehacer genérico (todo lo que no es pintar) ------------------
// El pintado (más abajo) agrupa cambios celda por celda, mucho más barato
// para algo que pasa en cada mousemove de un trazo. Para todo lo demás
// (estructura de capas, objetos, propiedades, redimensionar, agregar un
// tileset) alcanza con un snapshot completo de antes/después: son
// operaciones raras, no por-frame, así que clonar mapData entero cada vez
// no pesa. Las dos formas de entrada conviven en el mismo editor.history,
// distinguidas por entry.type, para que deshacer/rehacer salten entre
// pinceladas y cambios estructurales en el orden real en que pasaron.

// toRaw es necesario: editor.mapData/editor.tilesets devueltos por una
// lectura normal son proxies reactivos de Vue, y structuredClone() rechaza
// un proxy de lleno con "DataCloneError" aunque su contenido sea JSON
// perfectamente plano (confirmado a mano: Vue nunca GUARDA un proxy dentro
// del árbol de datos crudo, solo los crea al leer, así que un toRaw() en
// cada raíz alcanza, no hace falta uno por cada nivel anidado).
export function snapshotState() {
  return structuredClone({mapData: toRaw(editor.mapData), tilesets: toRaw(editor.tilesets)})
}

export function withUndoSnapshot(mutateFn) {
  const before = snapshotState()
  mutateFn()
  editor.history.past.push({type: 'snapshot', before, after: snapshotState()})
  editor.history.future = []
  markDirty()
}

// beginSnapshotEdit/endSnapshotEdit son para gestos continuos (arrastrar un
// objeto, arrastrar el offset de una capa, escribir en un input de
// propiedad): begin al empezar el gesto, end al soltarlo/perder el foco, una
// sola entrada de historial por gesto entero en vez de una por cada
// mousemove/tecla. Si el gesto no cambió nada (ej. foco y blur sin tocar
// nada) no se ensucia el historial.
let pendingSnapshotBefore = null

export function beginSnapshotEdit() {
  pendingSnapshotBefore = snapshotState()
}

export function endSnapshotEdit() {
  if (!pendingSnapshotBefore) return
  const before = pendingSnapshotBefore
  pendingSnapshotBefore = null
  const after = snapshotState()
  if (JSON.stringify(before) === JSON.stringify(after)) return
  editor.history.past.push({type: 'snapshot', before, after})
  editor.history.future = []
  markDirty()
}

// --- Vista: scroll + minimapa ---------------------------------------------
// MapCanvas.vue y el minimapa son hermanos (no hay paso de props directo),
// así que se coordinan a través de este estado compartido: MapCanvas.vue
// publica su scroll acá, el minimapa lo lee para dibujar el rectángulo de
// "qué se ve" y pide centrar en un punto nuevo con centerViewportOn.

export function updateViewport(partial) {
  Object.assign(editor.viewport, partial)
}

export function centerViewportOn(displayedX, displayedY) {
  editor.centerRequest = {x: displayedX, y: displayedY}
}

// --- Selección (rectangular, varita mágica, o "igual en todo el mapa") +
// copiar/pegar (capas de tiles) --------------------------------------------
// editor.selection.cells es siempre una lista plana de índices de celda; de
// dónde salió (arrastrar un rectángulo, la varita mágica, seleccionar todos
// los tiles iguales) no importa una vez armada, todo lo de acá para abajo
// trabaja igual sobre cualquier forma, rectangular o no.

function selectionBounds() {
  const cells = editor.selection?.cells
  const layer = activeLayer()
  if (!cells?.length || !layer) return null
  let col = Infinity
  let row = Infinity
  for (const index of cells) {
    col = Math.min(col, index % layer.width)
    row = Math.min(row, Math.floor(index / layer.width))
  }
  return {col, row}
}

export function setSelection(cells) {
  editor.selection = cells?.length ? {cells} : null
}

// setSelectionRect arma la selección como el rectángulo relleno entre dos
// esquinas de celda — lo que produce arrastrar con la herramienta "select".
export function setSelectionRect(startCol, startRow, endCol, endRow) {
  const layer = activeLayer()
  if (!layer) return
  const col0 = Math.min(startCol, endCol)
  const col1 = Math.max(startCol, endCol)
  const row0 = Math.min(startRow, endRow)
  const row1 = Math.max(startRow, endRow)
  const cells = []
  for (let row = row0; row <= row1; row++) {
    for (let col = col0; col <= col1; col++) {
      cells.push(row * layer.width + col)
    }
  }
  setSelection(cells)
}

export function clearSelection() {
  editor.selection = null
}

// magicWandSelect selecciona la región 4-conectada de celdas con el mismo
// gid que startIndex (como floodFill, pero junta índices en vez de pintar).
export function magicWandSelect(startIndex) {
  const layer = activeLayer()
  if (!layer || layer.type !== 'tilelayer') return
  const width = layer.width
  const height = layer.height
  const targetGid = layer.data[startIndex]

  const stack = [startIndex]
  const visited = new Set()
  const cells = []
  while (stack.length) {
    const index = stack.pop()
    if (visited.has(index)) continue
    visited.add(index)
    if (layer.data[index] !== targetGid) continue
    cells.push(index)

    const col = index % width
    const row = Math.floor(index / width)
    if (col > 0) stack.push(index - 1)
    if (col < width - 1) stack.push(index + 1)
    if (row > 0) stack.push(index - width)
    if (row < height - 1) stack.push(index + width)
  }
  setSelection(cells)
}

// selectSameTile selecciona TODAS las celdas de la capa activa con el mismo
// gid que startIndex, estén conectadas o no (a diferencia de la varita mágica).
export function selectSameTile(startIndex) {
  const layer = activeLayer()
  if (!layer || layer.type !== 'tilelayer') return
  const targetGid = layer.data[startIndex]
  const cells = []
  for (let i = 0; i < layer.data.length; i++) {
    if (layer.data[i] === targetGid) cells.push(i)
  }
  setSelection(cells)
}

export function copySelection() {
  const layer = activeLayer()
  const cells = editor.selection?.cells
  if (!layer || layer.type !== 'tilelayer' || !cells?.length) return

  let minCol = Infinity
  let minRow = Infinity
  let maxCol = -Infinity
  let maxRow = -Infinity
  for (const index of cells) {
    const col = index % layer.width
    const row = Math.floor(index / layer.width)
    minCol = Math.min(minCol, col)
    maxCol = Math.max(maxCol, col)
    minRow = Math.min(minRow, row)
    maxRow = Math.max(maxRow, row)
  }

  const width = maxCol - minCol + 1
  const height = maxRow - minRow + 1
  // null = esa celda del recorte no estaba seleccionada: al pegar no se toca
  // (deja pasar lo que ya hubiera ahí), a diferencia de un gid 0 (borrador),
  // que si pinta como vacío. Así una selección no rectangular (varita mágica,
  // "seleccionar igual") copia y pega solo su forma real, no su rectángulo
  // envolvente completo.
  const data = new Array(width * height).fill(null)
  for (const index of cells) {
    const col = index % layer.width
    const row = Math.floor(index / layer.width)
    data[(row - minRow) * width + (col - minCol)] = layer.data[index]
  }
  editor.clipboard = {width, height, data}
}

// pasteClipboardAt pega con la esquina superior izquierda del portapapeles
// en (col, row); las celdas que caigan fuera del mapa, o que el recorte haya
// dejado en null (fuera de la selección original), se descartan. Pasa por
// el mismo begin/paint/endStroke que pintar a mano, así el deshacer ya
// existente lo cubre sin nada extra.
export function pasteClipboardAt(col, row) {
  const layer = activeLayer()
  const clip = editor.clipboard
  if (!layer || layer.type !== 'tilelayer' || !clip) return
  beginStroke()
  const pasted = []
  for (let r = 0; r < clip.height; r++) {
    for (let c = 0; c < clip.width; c++) {
      const value = clip.data[r * clip.width + c]
      if (value === null) continue
      const destCol = col + c
      const destRow = row + r
      if (destCol < 0 || destRow < 0 || destCol >= layer.width || destRow >= layer.height) continue
      const index = destRow * layer.width + destCol
      paintTile(index, value)
      pasted.push(index)
    }
  }
  endStroke()
  // La selección "sigue" al pegado: muestra justo las celdas que se acaban
  // de estampar, y de paso un Ctrl+C inmediato después copiaría lo mismo.
  setSelection(pasted)
}

export function pasteClipboardAtSelection() {
  const bounds = selectionBounds()
  pasteClipboardAt(bounds ? bounds.col : 0, bounds ? bounds.row : 0)
}

// --- Desplazar una capa (offset x/y) ---------------------------------------
// Aparte de los tools de pintar/seleccionar: aplica a la capa activa sea de
// tiles o de objetos por igual, así que es un modo propio (ver layerOffsetMode
// más arriba) en vez de un valor más de editor.tool/objectTool.

export function toggleLayerOffsetMode() {
  editor.layerOffsetMode = !editor.layerOffsetMode
}

export function setLayerOffset(layer, x, y) {
  layer.x = Math.round(x)
  layer.y = Math.round(y)
}

// --- Propiedades del mapa -------------------------------------------------
// Distintas de las de una capa u objeto (propertiesOwner): estas son del
// mapa en sí, el mismo nivel que su tamaño o color de fondo.

export function addMapProperty() {
  if (!editor.mapData) return
  withUndoSnapshot(() => {
    if (!editor.mapData.properties) editor.mapData.properties = []
    editor.mapData.properties.push({name: '', type: 'string', value: ''})
  })
}

export function removeMapProperty(index) {
  if (!editor.mapData?.properties) return
  withUndoSnapshot(() => {
    editor.mapData.properties.splice(index, 1)
  })
}

// resizeMap cambia el ancho/alto del mapa, ancladando el contenido actual
// en la esquina superior izquierda: agrandar agrega celdas vacías abajo
// y/o a la derecha, achicar recorta lo que quede afuera. Los objetos no se
// tocan (quedan en sus coordenadas de píxeles, como en Tiled real): si el
// mapa se achica pueden terminar fuera del área visible.
export function resizeMap(newWidth, newHeight) {
  const map = editor.mapData
  if (!map || newWidth < 1 || newHeight < 1) return
  withUndoSnapshot(() => {
    const oldWidth = map.width

    for (const layer of map.layers) {
      if (layer.type === 'tilelayer') {
        const oldData = layer.data
        const newData = new Array(newWidth * newHeight).fill(0)
        const copyRows = Math.min(layer.height, newHeight)
        const copyCols = Math.min(oldWidth, newWidth)
        for (let row = 0; row < copyRows; row++) {
          for (let col = 0; col < copyCols; col++) {
            newData[row * newWidth + col] = oldData[row * oldWidth + col]
          }
        }
        layer.data = newData
      }
      // Las capas de objetos no tienen grilla propia que recortar/extender,
      // pero Tiled igual les guarda width/height iguales a las del mapa.
      layer.width = newWidth
      layer.height = newHeight
    }

    map.width = newWidth
    map.height = newHeight
  })
}

// --- Pintado + undo/redo (capas de tiles) --------------------------------
//
// Un "stroke" agrupa todas las celdas tocadas entre mousedown y mouseup (o
// un balde entero) en una sola entrada de historial, para que deshacer un
// trazo largo sea un solo Ctrl+Z, no uno por celda. Las capas de objetos no
// pasan por acá todavía (ver nota más abajo, junto a las capas).

let strokeChanges = null

export function beginStroke() {
  strokeChanges = new Map()
}

export function paintTile(index, gid) {
  const layer = activeLayer()
  if (strokeChanges && !strokeChanges.has(index)) {
    strokeChanges.set(index, layer.data[index])
  }
  layer.data[index] = gid
}

export function endStroke() {
  if (!strokeChanges || strokeChanges.size === 0) {
    strokeChanges = null
    return
  }
  const layer = activeLayer()
  const changes = Array.from(strokeChanges, ([index, before]) => ({
    index,
    before,
    after: layer.data[index],
  }))
  editor.history.past.push({type: 'stroke', layerIndex: editor.activeLayerIndex, changes})
  editor.history.future = []
  strokeChanges = null
  markDirty()
}

export function floodFill(startIndex, fillGid) {
  const layer = activeLayer()
  const width = layer.width
  const height = layer.height
  const targetGid = layer.data[startIndex]
  if (targetGid === fillGid) return

  beginStroke()
  const stack = [startIndex]
  const visited = new Set()
  while (stack.length) {
    const index = stack.pop()
    if (visited.has(index)) continue
    visited.add(index)
    if (layer.data[index] !== targetGid) continue
    paintTile(index, fillGid)

    const col = index % width
    const row = Math.floor(index / width)
    if (col > 0) stack.push(index - 1)
    if (col < width - 1) stack.push(index + 1)
    if (row > 0) stack.push(index - width)
    if (row < height - 1) stack.push(index + width)
  }
  endStroke()
}

export function undo() {
  const entry = editor.history.past.pop()
  if (!entry) return
  if (entry.type === 'snapshot') {
    // Clonado de nuevo al restaurar (no asignar entry.before directo): si no,
    // pintar algo después de este undo mutaría en el lugar el mismo objeto
    // guardado en el historial, arruinando un redo/undo posterior sobre esta
    // misma entrada.
    editor.mapData = structuredClone(toRaw(entry.before.mapData))
    editor.tilesets = structuredClone(toRaw(entry.before.tilesets))
  } else {
    const layer = editor.mapData.layers[entry.layerIndex]
    for (const {index, before} of entry.changes) layer.data[index] = before
  }
  editor.history.future.push(entry)
}

export function redo() {
  const entry = editor.history.future.pop()
  if (!entry) return
  if (entry.type === 'snapshot') {
    editor.mapData = structuredClone(toRaw(entry.after.mapData))
    editor.tilesets = structuredClone(toRaw(entry.after.tilesets))
  } else {
    const layer = editor.mapData.layers[entry.layerIndex]
    for (const {index, after} of entry.changes) layer.data[index] = after
  }
  editor.history.past.push(entry)
}

export function canUndo() {
  return editor.history.past.length > 0
}

export function canRedo() {
  return editor.history.future.length > 0
}

// --- Capas --------------------------------------------------------------
// El undo/redo de arriba cubre pintar/borrar/balde. Agregar, sacar, mover,
// esconder una capa, y todo lo de objetos más abajo, NO pasa por el
// historial todavía (son operaciones mucho menos frecuentes que pintar; si
// hace falta deshacerlas también, se suma después).

function makeLayerBase(type) {
  const map = editor.mapData
  const id = map.nextlayerid
  map.nextlayerid += 1
  return {
    width: map.width,
    height: map.height,
    id,
    opacity: 1,
    x: 0,
    y: 0,
    name: '',
    type,
    visible: true,
  }
}

export function addTileLayer() {
  withUndoSnapshot(() => {
    const map = editor.mapData
    const layer = makeLayerBase('tilelayer')
    layer.name = `Tile Layer ${layer.id}`
    layer.data = new Array(map.width * map.height).fill(0)
    map.layers.push(layer)
    editor.activeLayerIndex = map.layers.length - 1
    editor.selectedObjectIndex = null
  })
}

export function addObjectLayer() {
  withUndoSnapshot(() => {
    const map = editor.mapData
    const layer = makeLayerBase('objectgroup')
    layer.name = `Object Layer ${layer.id}`
    layer.objects = []
    map.layers.push(layer)
    editor.activeLayerIndex = map.layers.length - 1
    editor.selectedObjectIndex = null
  })
}

export function removeLayer(index) {
  if (editor.mapData.layers.length <= 1) return
  withUndoSnapshot(() => {
    editor.mapData.layers.splice(index, 1)
    if (editor.activeLayerIndex >= editor.mapData.layers.length) {
      editor.activeLayerIndex = editor.mapData.layers.length - 1
    }
    editor.selectedObjectIndex = null
    editor.selection = null
  })
}

export function moveLayer(index, direction) {
  const layers = editor.mapData.layers
  const target = index + direction
  if (target < 0 || target >= layers.length) return
  withUndoSnapshot(() => {
    ;[layers[index], layers[target]] = [layers[target], layers[index]]
    if (editor.activeLayerIndex === index) editor.activeLayerIndex = target
    else if (editor.activeLayerIndex === target) editor.activeLayerIndex = index
  })
}

export function toggleLayerVisibility(index) {
  withUndoSnapshot(() => {
    editor.mapData.layers[index].visible = !editor.mapData.layers[index].visible
  })
}

export function toggleLayerLocked(index) {
  withUndoSnapshot(() => {
    editor.mapData.layers[index].locked = !editor.mapData.layers[index].locked
  })
}

export function setActiveLayer(index) {
  editor.activeLayerIndex = index
  editor.selectedObjectIndex = null
  editor.selection = null
}

// --- Objetos (capas tipo "objectgroup") ----------------------------------

export function addObject(partial) {
  const layer = activeLayer()
  if (!layer || layer.type !== 'objectgroup') return
  withUndoSnapshot(() => {
    const id = editor.mapData.nextobjectid
    editor.mapData.nextobjectid += 1
    if (!layer.objects) layer.objects = []
    layer.objects.push({
      id,
      name: '',
      type: '',
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      rotation: 0,
      visible: true,
      ...partial,
    })
    editor.selectedObjectIndex = layer.objects.length - 1
  })
}

export function selectObject(index) {
  editor.selectedObjectIndex = index
}

export function removeSelectedObject() {
  const layer = activeLayer()
  if (!layer?.objects || editor.selectedObjectIndex === null) return
  withUndoSnapshot(() => {
    layer.objects.splice(editor.selectedObjectIndex, 1)
    editor.selectedObjectIndex = null
  })
}

export function moveSelectedObjectTo(x, y) {
  const layer = activeLayer()
  if (!layer?.objects || editor.selectedObjectIndex === null) return
  const obj = layer.objects[editor.selectedObjectIndex]
  obj.x = x
  obj.y = y
}

// --- Propiedades personalizadas ------------------------------------------
// Dueño de las propiedades: el objeto seleccionado si hay una capa de
// objetos activa con algo elegido, si no la capa activa misma.

export function propertiesOwner() {
  const layer = activeLayer()
  if (!layer) return null
  if (layer.type === 'objectgroup' && editor.selectedObjectIndex !== null) {
    return layer.objects[editor.selectedObjectIndex]
  }
  return layer
}

export function addProperty() {
  const owner = propertiesOwner()
  if (!owner) return
  withUndoSnapshot(() => {
    if (!owner.properties) owner.properties = []
    owner.properties.push({name: '', type: 'string', value: ''})
  })
}

export function removeProperty(index) {
  const owner = propertiesOwner()
  if (!owner?.properties) return
  withUndoSnapshot(() => {
    owner.properties.splice(index, 1)
  })
}

// --- Animación y colisión de tiles -----------------------------------------
// La entrada de un tile en tileset.tiles solo existe si tiene algo que
// contar (animación y/o colisión); si le sacan todo lo que tenía, se borra
// la entrada entera para no dejar basura tipo {id: 5} sin nada adentro.
// Siempre sobre el tileset activo (la pestaña elegida en TilesetPalette.vue).

function findTileEntry(localId) {
  return activeTileset()?.tileset?.tiles?.find((t) => t.id === localId)
}

function findOrCreateTileEntry(localId) {
  const tileset = activeTileset().tileset
  if (!tileset.tiles) tileset.tiles = []
  let entry = findTileEntry(localId)
  if (!entry) {
    entry = {id: localId}
    tileset.tiles.push(entry)
  }
  return entry
}

function pruneTileEntryIfEmpty(localId) {
  const entry = findTileEntry(localId)
  const tileset = activeTileset().tileset
  if (entry && !entry.animation?.length && !entry.objectgroup?.objects?.length) {
    tileset.tiles = tileset.tiles.filter((t) => t !== entry)
  }
}

export function tileAnimation(localId) {
  return findTileEntry(localId)?.animation ?? []
}

export function addAnimationFrame(localId) {
  withUndoSnapshot(() => {
    const entry = findOrCreateTileEntry(localId)
    if (!entry.animation) entry.animation = []
    entry.animation.push({tileid: localId, duration: 200})
  })
}

export function removeAnimationFrame(localId, frameIndex) {
  const entry = findTileEntry(localId)
  if (!entry?.animation) return
  withUndoSnapshot(() => {
    entry.animation.splice(frameIndex, 1)
    pruneTileEntryIfEmpty(localId)
  })
}

// --- Colisión de tiles ------------------------------------------------------
// Reusa el mismo Object que ya usan las capas de objetos (rect/elipse/punto);
// Tilesmith no la dibuja en ningún lado por su cuenta, es carga de datos para
// que el juego que consuma el mapa (ej. rpg-go) la use para su propia
// colisión. Se edita entera de una (TileCollisionDialog.vue junta su propia
// lista en memoria y la manda completa acá), así que no hace falta un
// add/remove de a uno como con los cuadros de animación.
export function tileCollisionObjects(localId) {
  return findTileEntry(localId)?.objectgroup?.objects ?? []
}

export function setTileCollisionObjects(localId, objects) {
  if (!objects.length && !tileCollisionObjects(localId).length) return // nada que guardar ni que borrar
  withUndoSnapshot(() => {
    if (!objects.length) {
      const entry = findTileEntry(localId)
      if (entry) delete entry.objectgroup
      pruneTileEntryIfEmpty(localId)
      return
    }
    const entry = findOrCreateTileEntry(localId)
    entry.objectgroup = {type: 'objectgroup', draworder: 'index', objects}
  })
}

// --- Terrain Sets (Wang, solo tipo "corner") --------------------------------
// Mismo WangId de 8 posiciones que usa el formato real de Tiled (confirmado
// contra src/libtiled/wangset.h): [Top,TopRight,Right,BottomRight,Bottom,
// BottomLeft,Left,TopLeft], 0-indexado. Tilesmith arma y entiende nada más
// sets de tipo "corner": solo llena los 4 índices impares (las esquinas) y
// deja los pares (bordes) siempre en 0. El valor de cada posición es 1 + el
// índice del color en wangset.colors (0 = sin asignar), tal cual Tiled.
export const WANG_TOP_RIGHT = 1
export const WANG_BOTTOM_RIGHT = 3
export const WANG_BOTTOM_LEFT = 5
export const WANG_TOP_LEFT = 7

export function activeWangSet() {
  return activeTileset()?.tileset?.wangsets?.[editor.activeWangSetIndex] ?? null
}

export function addWangSet(name) {
  const tileset = activeTileset()?.tileset
  if (!tileset) return
  withUndoSnapshot(() => {
    if (!tileset.wangsets) tileset.wangsets = []
    tileset.wangsets.push({name: name || 'Terreno', type: 'corner', tile: -1, colors: [], wangtiles: []})
    editor.activeWangSetIndex = tileset.wangsets.length - 1
  })
}

// removeWangSet borra el WangSet entero (no hay borrado de un color suelto:
// como los colores se referencian por posición en wangset.colors, sacar uno
// del medio correría los índices de todos los wangtiles que ya los usan y
// los dejaría mal armados -- recorte explícito, igual que el resto de esta
// feature; para empezar de nuevo se borra el set entero).
export function removeWangSet(index) {
  const tileset = activeTileset()?.tileset
  if (!tileset?.wangsets?.[index]) return
  withUndoSnapshot(() => {
    tileset.wangsets.splice(index, 1)
    if (editor.activeWangSetIndex >= tileset.wangsets.length) {
      editor.activeWangSetIndex = Math.max(0, tileset.wangsets.length - 1)
    }
  })
}

export function addWangColor(name, color) {
  const set = activeWangSet()
  if (!set) return
  withUndoSnapshot(() => {
    set.colors.push({name: name || `Color ${set.colors.length + 1}`, color: color || '#ff0000', tile: -1, probability: 1})
  })
}

// cycleTerrainCorner avanza la asignación de una esquina de un tile al
// siguiente color definido (y de ahí a "sin asignar", dando la vuelta): es
// la interacción del overlay 2x2 en modo "Definir terreno" de
// TilesetPalette.vue. corner es uno de WANG_TOP_LEFT/TOP_RIGHT/BOTTOM_LEFT/
// BOTTOM_RIGHT.
export function cycleTerrainCorner(localId, corner) {
  const set = activeWangSet()
  if (!set || !set.colors.length) return
  withUndoSnapshot(() => {
    let wt = set.wangtiles.find((w) => w.tileid === localId)
    if (!wt) {
      wt = {tileid: localId, wangid: [0, 0, 0, 0, 0, 0, 0, 0]}
      set.wangtiles.push(wt)
    }
    wt.wangid[corner] = (wt.wangid[corner] + 1) % (set.colors.length + 1)
    if (wt.wangid.every((v) => v === 0)) {
      set.wangtiles = set.wangtiles.filter((w) => w !== wt)
    }
  })
}

export function wangCornersForLocalTile(set, localId) {
  const wt = set?.wangtiles?.find((w) => w.tileid === localId)
  if (!wt) return null
  return {tl: wt.wangid[WANG_TOP_LEFT], tr: wt.wangid[WANG_TOP_RIGHT], br: wt.wangid[WANG_BOTTOM_RIGHT], bl: wt.wangid[WANG_BOTTOM_LEFT]}
}

// resolveTerrainGid calcula qué gid pintar en una celda con la herramienta
// 'terrain': las 4 esquinas de la celda arrancan en el color elegido para
// pintar, pero donde ya hay un vecino ORTOGONAL (no diagonal -- recorte
// explícito de alcance, no se concilian las 4 esquinas compartidas con
// vecinos en diagonal) con un wangtile ya resuelto en este mismo WangSet, la
// esquina compartida tiene que coincidir con la de ese vecino en vez de usar
// el color elegido. Con el patrón de 4 esquinas ya armado, busca entre los
// wangtiles definidos uno que calce exacto; con empate elige uno al azar
// (variedad visual, en vez del sistema de probabilidad real de Tiled); si
// ninguno calza, no pinta nada en esa celda (recorte explícito, no bug).
export function resolveTerrainGid(layer, index) {
  const set = activeWangSet()
  if (!set || !set.colors.length || !editor.paintTerrainColorIndex) return null
  const width = layer.width
  const row = Math.floor(index / width)
  const col = index % width
  const tilesetIndex = editor.activeTilesetIndex
  const firstGid = editor.mapData.tilesets[tilesetIndex]?.firstgid ?? 1

  function neighborCorners(nRow, nCol) {
    if (nRow < 0 || nCol < 0 || nRow >= layer.height || nCol >= width) return null
    const rawGid = layer.data[nRow * width + nCol]
    if (!rawGid) return null
    const gid = rawGid & 0x1fffffff
    if (tilesetIndexForGid(gid) !== tilesetIndex) return null
    return wangCornersForLocalTile(set, gid - firstGid)
  }

  const color = editor.paintTerrainColorIndex
  const want = {tl: color, tr: color, bl: color, br: color}
  const left = neighborCorners(row, col - 1)
  if (left) {
    want.tl = left.tr
    want.bl = left.br
  }
  const right = neighborCorners(row, col + 1)
  if (right) {
    want.tr = right.tl
    want.br = right.bl
  }
  const top = neighborCorners(row - 1, col)
  if (top) {
    want.tl = top.bl
    want.tr = top.br
  }
  const bottom = neighborCorners(row + 1, col)
  if (bottom) {
    want.bl = bottom.tl
    want.br = bottom.tr
  }

  const wantId = [0, 0, 0, 0, 0, 0, 0, 0]
  wantId[WANG_TOP_LEFT] = want.tl
  wantId[WANG_TOP_RIGHT] = want.tr
  wantId[WANG_BOTTOM_RIGHT] = want.br
  wantId[WANG_BOTTOM_LEFT] = want.bl

  const matches = set.wangtiles.filter((wt) => wt.wangid.every((v, i) => v === wantId[i]))
  if (!matches.length) return null
  const chosen = matches[Math.floor(Math.random() * matches.length)]
  return firstGid + chosen.tileid
}
