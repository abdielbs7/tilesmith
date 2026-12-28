// objects.js es los objetos sueltos dentro de una capa tipo "objectgroup":
// agregar, seleccionar, sacar y mover.
import {editor, activeLayer} from './core.js'
import {withUndoSnapshot} from './history.js'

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

// moveObjectToLayer reubica un objeto arrastrandolo en el arbol de
// LayersPanel.vue: a otra capa de objetos (al final, si no se da
// toObjectIndex), o a otra posicion dentro de la lista de su misma capa
// (reordenar). toObjectIndex es el indice DESTINO ya pensado en terminos del
// array actual (antes de sacar el objeto de su lugar viejo); si origen y
// destino son la misma capa y el objeto se mueve hacia adelante, hay que
// correrlo un lugar para atras una vez que se cierra el hueco que deja al
// sacarlo.
export function moveObjectToLayer(fromLayerIndex, fromObjectIndex, toLayerIndex, toObjectIndex = null) {
  const map = editor.mapData
  const fromLayer = map.layers[fromLayerIndex]
  const toLayer = map.layers[toLayerIndex]
  if (!fromLayer?.objects?.[fromObjectIndex] || toLayer?.type !== 'objectgroup') return

  withUndoSnapshot(() => {
    const [obj] = fromLayer.objects.splice(fromObjectIndex, 1)
    if (!toLayer.objects) toLayer.objects = []
    let insertAt = toObjectIndex === null ? toLayer.objects.length : toObjectIndex
    if (fromLayer === toLayer && fromObjectIndex < insertAt) insertAt -= 1
    toLayer.objects.splice(insertAt, 0, obj)
    editor.activeLayerIndex = toLayerIndex
    editor.selectedObjectIndex = insertAt
  })
}
