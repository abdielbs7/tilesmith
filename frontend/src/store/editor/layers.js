// layers.js es la estructura de capas del mapa: agregar, sacar, mover,
// reordenar, esconder/bloquear, y el modo de desplazamiento (offset x/y) que
// aplica a la capa activa sea de tiles o de objetos por igual. El pintado en
// si (celda por celda) vive en history.js, no aca.
import {editor} from './core.js'
import {withUndoSnapshot} from './history.js'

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
    // Igual que setActiveLayer(): una capa de objetos recien creada pasa a
    // ser el destino de los proximos marcadores de grupos de tiles -- es el
    // caso comun (crearla justo para juntar ahi un conjunto en particular).
    editor.lastObjectLayerId = layer.id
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

// reorderLayers reacomoda las capas segun un array de indices ORIGINALES, en
// el orden real nuevo en que deben quedar (orden de mapData.layers, no el
// orden visual invertido de la lista de LayersPanel.vue -- esa ya se encarga
// de invertirlo antes de llamar aca). La usa el drag-and-drop del panel.
export function reorderLayers(newIndices) {
  const layers = editor.mapData.layers
  const activeLayer = layers[editor.activeLayerIndex] ?? null
  withUndoSnapshot(() => {
    editor.mapData.layers = newIndices.map((i) => layers[i])
    editor.activeLayerIndex = editor.mapData.layers.indexOf(activeLayer)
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
  // Recordar la capa de objetos elegida a mano (por su id, no por indice: asi
  // no se desalinea si despues se reordenan/mueven capas) -- es lo que deja
  // elegir a que capa van los marcadores del proximo grupo de tiles que se
  // estampe, ver findOrCreateTileGroupLayer() en tile-groups.js.
  const layer = editor.mapData.layers[index]
  if (layer?.type === 'objectgroup') editor.lastObjectLayerId = layer.id
}

// --- Desplazar una capa (offset x/y) ---------------------------------------
// Aparte de los tools de pintar/seleccionar: aplica a la capa activa sea de
// tiles o de objetos por igual, asi que es un modo propio (editor.layerOffsetMode)
// en vez de un valor mas de editor.tool/objectTool.

export function toggleLayerOffsetMode() {
  editor.layerOffsetMode = !editor.layerOffsetMode
}

export function setLayerOffset(layer, x, y) {
  layer.x = Math.round(x)
  layer.y = Math.round(y)
}
