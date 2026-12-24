// map-settings.js son los ajustes a nivel del mapa en si (no de una capa u
// objeto): sus propiedades personalizadas y su tamaño. Lo que usa
// MapPropertiesDialog.vue.
import {editor} from './core.js'
import {withUndoSnapshot} from './history.js'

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
// en la esquina superior izquierda: agrandar agrega celdas vacias abajo
// y/o a la derecha, achicar recorta lo que quede afuera. Los objetos no se
// tocan (quedan en sus coordenadas de pixeles, como en Tiled real): si el
// mapa se achica pueden terminar fuera del area visible.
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
