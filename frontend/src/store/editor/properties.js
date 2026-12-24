// properties.js son las propiedades personalizadas de una capa u objeto (lo
// que edita PropertiesPanel.vue). Las propiedades del mapa en si son
// parecidas pero van en map-settings.js, que las usa MapPropertiesDialog.vue.
import {PickPropertyFile} from '../../../wailsjs/go/backend/App'
import {activeLayer, editor} from './core.js'
import {withUndoSnapshot} from './history.js'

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

// pickPropertyFileValue abre el dialogo nativo para elegir el archivo de una
// propiedad tipo "file" y, si se eligio algo, lo deja como el valor de esa
// propiedad. Es una edicion completa de un solo paso (como agregar/sacar una
// propiedad), asi que lleva su propio withUndoSnapshot en vez de depender
// del bracketeo por foco/blur que usan los campos de texto/numero.
export async function pickPropertyFileValue(prop) {
  const path = await PickPropertyFile()
  if (!path) return
  withUndoSnapshot(() => {
    prop.value = path
  })
}

export function removeProperty(index) {
  const owner = propertiesOwner()
  if (!owner?.properties) return
  withUndoSnapshot(() => {
    owner.properties.splice(index, 1)
  })
}
