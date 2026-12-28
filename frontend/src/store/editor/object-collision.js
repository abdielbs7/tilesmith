// object-collision.js es la colision atada a un OBJETO del mapa (un grupo de
// tiles estampado, un objeto con gid, o una forma suelta) en vez de a un tile
// o a una celda -- pensada para un objeto que ya existe como tal y que abarca
// mas de un tile (ej. un marcador de grupo "cut-log" de 2x2): la forma se
// guarda relativa al x,y propio del objeto, asi que viaja sola con el dondequiera
// que se mueva o se duplique, sin tener que redibujarla a mano (a diferencia
// de dibujarla suelta en la capa de "Colisiones (mapa)", collision-objects.js,
// que es para paredes invisibles que no representan ningun objeto en si).
//
// Se guarda como una propiedad personalizada MAS del objeto (nombre fijo
// "collision", tipo "string", valor = JSON de la lista de formas) en vez de
// inventar un tipo de propiedad nuevo fuera del enum de Tiled (string/int/
// float/bool/color/file) -- mismo criterio ya usado para la propiedad
// booleana "collision" de la capa (ver collision-objects.js): la convencion
// vive en el NOMBRE, no en un tipo de dato que Tiled no entenderia.
import {toRaw} from 'vue'
import {withUndoSnapshot} from './history.js'

const COLLISION_PROPERTY_NAME = 'collision'

function findCollisionProperty(obj) {
  return obj?.properties?.find((p) => p.name === COLLISION_PROPERTY_NAME) ?? null
}

// objectCollisionShapes lee las formas ya guardadas de un objeto -- lista
// vacia si todavia no tiene la propiedad, o si su valor no es un JSON valido
// (un objeto cargado de afuera pudo haber tenido ya una propiedad "collision"
// con otro significado; mejor ignorarla que romper la carga del mapa).
export function objectCollisionShapes(obj) {
  const prop = findCollisionProperty(obj)
  if (!prop || typeof prop.value !== 'string') return []
  try {
    const parsed = JSON.parse(prop.value)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

// ensureObjectCollisionProperty agrega la propiedad "collision" vacia si el
// objeto todavia no la tiene -- la usa el boton nuevo de PropertiesPanel.vue
// antes de abrir ObjectCollisionDialog.vue, para que el dialogo siempre
// encuentre una propiedad ya creada donde guardar.
export function ensureObjectCollisionProperty(obj) {
  if (!obj || findCollisionProperty(obj)) return
  withUndoSnapshot(() => {
    if (!obj.properties) obj.properties = []
    obj.properties.push({name: COLLISION_PROPERTY_NAME, type: 'string', value: '[]'})
  })
}

// setObjectCollisionShapes guarda la lista completa de formas (lo que manda
// ObjectCollisionDialog.vue al Guardar, igual que setTileCollisionObjects
// hace para un tile) -- crea la propiedad si hiciera falta, por si se llama
// sin haber pasado antes por ensureObjectCollisionProperty.
export function setObjectCollisionShapes(obj, shapes) {
  if (!obj) return
  withUndoSnapshot(() => {
    let prop = findCollisionProperty(obj)
    if (!prop) {
      if (!obj.properties) obj.properties = []
      prop = {name: COLLISION_PROPERTY_NAME, type: 'string', value: ''}
      obj.properties.push(prop)
    }
    prop.type = 'string'
    prop.value = JSON.stringify(structuredClone(toRaw(shapes)))
  })
}
