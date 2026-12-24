// history.js es el motor de deshacer/rehacer completo: dos formas de grabar
// una entrada (snapshot completo de antes/despues, o una pincelada celda por
// celda) que `undo`/`redo` despachan por igual segun entry.type. Se agrupan
// en un solo archivo porque, en el fondo, son un solo mecanismo.
import {toRaw} from 'vue'
import {editor, activeLayer, markDirty} from './core.js'

// --- Deshacer/rehacer por snapshot completo (todo lo que no es pintar) -----
// El pintado (mas abajo) agrupa cambios celda por celda, mucho mas barato
// para algo que pasa en cada mousemove de un trazo. Para todo lo demas
// (estructura de capas, objetos, propiedades, redimensionar, agregar un
// tileset) alcanza con un snapshot completo de antes/despues: son
// operaciones raras, no por-frame, asi que clonar mapData entero cada vez
// no pesa. Las dos formas de entrada conviven en el mismo editor.history,
// distinguidas por entry.type, para que deshacer/rehacer salten entre
// pinceladas y cambios estructurales en el orden real en que pasaron.

// toRaw es necesario: editor.mapData/editor.tilesets devueltos por una
// lectura normal son proxies reactivos de Vue, y structuredClone() rechaza
// un proxy de lleno con "DataCloneError" aunque su contenido sea JSON
// perfectamente plano (confirmado a mano: Vue nunca GUARDA un proxy dentro
// del arbol de datos crudo, solo los crea al leer, asi que un toRaw() en
// cada raiz alcanza, no hace falta uno por cada nivel anidado).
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
// mousemove/tecla. Si el gesto no cambio nada (ej. foco y blur sin tocar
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

// --- Pintado + undo/redo por pincelada (capas de tiles) --------------------
//
// Un "stroke" agrupa todas las celdas tocadas entre mousedown y mouseup (o
// un balde entero) en una sola entrada de historial, para que deshacer un
// trazo largo sea un solo Ctrl+Z, no uno por celda. Las capas de objetos no
// pasan por aca (usan el snapshot completo de arriba).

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

// --- undo/redo: despachan entre las dos formas de entrada de arriba --------

export function undo() {
  const entry = editor.history.past.pop()
  if (!entry) return
  if (entry.type === 'snapshot') {
    // Clonado de nuevo al restaurar (no asignar entry.before directo): si no,
    // pintar algo despues de este undo mutaria en el lugar el mismo objeto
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
