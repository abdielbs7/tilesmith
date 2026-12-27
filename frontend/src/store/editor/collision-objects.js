// collision-objects.js es la colision que vive en una capa de objetos del
// mapa (posicion absoluta, independiente de que tile haya debajo) -- a
// diferencia de la colision por-tile (tile-metadata.js, compartida por TODAS
// las apariciones de ese tile en el mapa), esto es para un objeto puntual
// que ocupa mas de una celda (ej. un tronco cortado de 4x4 dibujado con la
// herramienta de elipse/rect del mapa): si se guardara como copias en cada
// tile que toca, cualquier otro lugar del mapa que reuse esos mismos tiles
// heredaria el pedazo de forma que no le corresponde (bug real, reportado
// con video: un ovalo dibujado sobre un tronco aparecia tambien, partido, en
// cada copa de arbol del mapa que compartia tile con el, ademas de ser una
// pesadilla de ajustar despues en 4 lugares distintos). Reusa el mismo
// mecanismo que tile-groups.js ya usa para sus marcadores: una capa de
// objetos auto-creada, reconocida por una propiedad fija (no por nombre: el
// usuario puede renombrarla sin querer romper nada), en vez de por eleccion
// manual.
import {editor} from './core.js'
import {withUndoSnapshot} from './history.js'
import {strings} from '../../strings.js'

const COLLISION_LAYER_NAME = () => strings.mapCanvas.collisionLayerName

// COLLISION_OBJECT_TYPE marca cada objeto de esta capa (Object.Type en el
// json) para que MapCanvas.vue los filtre del dibujo normal de "objeto
// suelto" (drawObjectShapesOverlay): estos ya tienen su propio dibujo rojo,
// a tono con el resto de la colision, y solo se ven con editor.showCollisions
// prendido -- no son arte del mapa.
export const COLLISION_OBJECT_TYPE = 'tilesmithCollision'

// findCollisionLayer encuentra (sin crear) la capa de objetos de colision
// del mapa -- null si todavia no se dibujo ninguna forma multi-tile. La
// distingue por su propiedad booleana "collision", no por nombre (igual de
// espiritu que Layer.AboveChar() del lado del juego, ver tilemap/map.go).
export function findCollisionLayer() {
  return editor.mapData.layers.find((l) =>
      l.type === 'objectgroup' && l.properties?.some((p) => p.name === 'collision' && p.type === 'bool' && p.value === true),
  ) ?? null
}

function findOrCreateCollisionLayer() {
  const existing = findCollisionLayer()
  if (existing) return existing
  const map = editor.mapData
  const id = map.nextlayerid
  map.nextlayerid += 1
  const layer = {
    width: map.width, height: map.height, id, opacity: 1, x: 0, y: 0,
    name: COLLISION_LAYER_NAME(), type: 'objectgroup', visible: true, objects: [],
    properties: [{name: 'collision', type: 'bool', value: true}],
  }
  map.layers.push(layer)
  return layer
}

// mapCollisionObjects (plural) para el overlay/seleccion/hit-test -- lista
// vacia si todavia no existe la capa.
export function mapCollisionObjects() {
  return findCollisionLayer()?.objects ?? []
}

// addMapCollisionObject agrega un objeto de colision ENTERO (sin partir por
// celda) en coordenadas absolutas del mapa -- para una forma que cruza mas
// de una celda. Un solo paso de deshacer.
export function addMapCollisionObject(shape) {
  withUndoSnapshot(() => {
    const layer = findOrCreateCollisionLayer()
    const map = editor.mapData
    const id = map.nextobjectid
    map.nextobjectid += 1
    layer.objects.push({id, name: '', type: COLLISION_OBJECT_TYPE, rotation: 0, visible: true, ...shape})
  })
}

// updateMapCollisionObject muta un objeto ya puesto EN EL LUGAR, sin su
// propio undo -- mismo patron que updateCollisionShape (tile-metadata.js):
// pensada para llamarse en cada mousemove de un arrastre de mover/
// redimensionar, entre un beginSnapshotEdit()/endSnapshotEdit() del llamador.
export function updateMapCollisionObject(objectIndex, patch) {
  const obj = findCollisionLayer()?.objects?.[objectIndex]
  if (!obj) return
  Object.assign(obj, patch)
}

// removeMapCollisionObject borra un solo objeto de colision del mapa (tecla
// Delete con uno seleccionado) -- deja la capa vacia en vez de borrarla: es
// barato y el usuario ya tiene el boton de borrar capa si no la quiere mas
// (mismo criterio que tile-groups.js con su propia capa auto-creada).
export function removeMapCollisionObject(objectIndex) {
  const layer = findCollisionLayer()
  if (!layer?.objects?.[objectIndex]) return
  withUndoSnapshot(() => {
    layer.objects.splice(objectIndex, 1)
  })
}
