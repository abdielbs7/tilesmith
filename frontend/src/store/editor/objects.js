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
