// tile-groups.js es "Grupos de tiles": marcar un rectangulo de celdas
// contiguas de un tileset de imagen unica (ej. una casa de 3x4) para poder
// estamparlas de una sola vez con la herramienta 'stamp', en vez de tile por
// tile -- pensado para objetos visuales de varios tiles que siguen viviendo
// en la hoja compartida del tileset, sin volverse una imagen aparte (eso es
// justo lo que se quiere evitar: mas archivos, mas lugares donde organizar
// cosas).
//
// Ademas de pintar los tiles, estampar un grupo deja un objeto RECTANGULO
// (sin imagen, invisible) en una capa de objetos dedicada: ese marcador es
// pura metadata para el juego que lea el mapa (no para Tilesmith, que no lo
// dibuja aparte) -- con su posicion/tamaño en pixeles, el juego puede saber
// que celdas de la capa pertenecen a un mismo objeto logico, y asi ordenarlas
// en Z y aplicarles opacidad como una sola unidad contra un personaje que se
// mueve, en vez de N celdas sueltas sin ninguna relacion entre si.
import {editor, activeTileset, activeLayer} from './core.js'
import {withUndoSnapshot} from './history.js'
import {stampGid} from './paint-orientation.js'
import {strings} from '../../strings.js'

export function activeTileGroups() {
  return activeTileset()?.tileset?.tilegroups ?? []
}

export function addTileGroup(name, tile, width, height) {
  const tileset = activeTileset()?.tileset
  if (!tileset) return
  withUndoSnapshot(() => {
    if (!tileset.tilegroups) tileset.tilegroups = []
    tileset.tilegroups.push({name, tile, width, height})
  })
}

export function removeTileGroup(index) {
  const tileset = activeTileset()?.tileset
  if (!tileset?.tilegroups?.[index]) return
  withUndoSnapshot(() => {
    tileset.tilegroups.splice(index, 1)
    if (editor.activeTileGroupIndex === index) editor.activeTileGroupIndex = null
    else if (editor.activeTileGroupIndex > index) editor.activeTileGroupIndex -= 1
  })
}

export function armTileGroup(index) {
  editor.activeTileGroupIndex = index
}

export function disarmTileGroup() {
  editor.activeTileGroupIndex = null
}

// Nombre fijo de la capa de objetos auto-creada para los marcadores de grupo
// (ver findOrCreateTileGroupLayer): una vez creada es una capa de objetos
// normal, el usuario la puede mover/ocultar/renombrar/borrar como cualquier
// otra en LayersPanel.vue -- lo unico "especial" es que stampGroupAt la busca
// por este nombre antes de crear una nueva.
const TILE_GROUP_LAYER_NAME = () => strings.mapCanvas.tileGroupLayerName

function findOrCreateTileGroupLayer() {
  const map = editor.mapData
  const name = TILE_GROUP_LAYER_NAME()
  let layer = map.layers.find((l) => l.type === 'objectgroup' && l.name === name)
  if (layer) return layer
  const id = map.nextlayerid
  map.nextlayerid += 1
  layer = {width: map.width, height: map.height, id, opacity: 1, x: 0, y: 0, name, type: 'objectgroup', visible: true, objects: []}
  map.layers.push(layer)
  return layer
}

// Tipo fijo (Object.Type en el json) del marcador de un grupo estampado, para
// que el juego pueda filtrar estos objetos de cualquier otro que el usuario
// haya puesto a mano en sus propias capas de objetos.
const TILE_GROUP_OBJECT_TYPE = 'tileGroup'

// stampGroupAt pinta el grupo armado (editor.activeTileGroupIndex) con su
// esquina superior-izquierda en (col, row) de la capa de tiles ACTIVA, y deja
// el objeto marcador correspondiente -- todo en un solo paso de deshacer
// porque toca dos capas distintas (begin/endStroke de history.js solo cubre
// una sola capa de tiles a la vez, por eso withUndoSnapshot aca en vez de
// eso, mismo mecanismo que addObject/addTileLayer usan para sus propios
// cambios "estructurales").
export function stampGroupAt(col, row) {
  const tileset = activeTileset()?.tileset
  const group = tileset?.tilegroups?.[editor.activeTileGroupIndex]
  if (!tileset || !group) return
  const layer = activeLayer()
  if (!layer || layer.type !== 'tilelayer') return
  const firstGid = editor.mapData.tilesets[editor.activeTilesetIndex]?.firstgid
  if (firstGid === undefined) return

  const originCol = group.tile % tileset.columns
  const originRow = Math.floor(group.tile / tileset.columns)

  withUndoSnapshot(() => {
    for (let r = 0; r < group.height; r++) {
      for (let c = 0; c < group.width; c++) {
        const destCol = col + c
        const destRow = row + r
        if (destCol < 0 || destRow < 0 || destCol >= layer.width || destRow >= layer.height) continue
        const localId = (originRow + r) * tileset.columns + (originCol + c)
        layer.data[destRow * layer.width + destCol] = stampGid(firstGid + localId)
      }
    }

    const objLayer = findOrCreateTileGroupLayer()
    const map = editor.mapData
    const id = map.nextobjectid
    map.nextobjectid += 1
    objLayer.objects.push({
      id,
      name: group.name,
      type: TILE_GROUP_OBJECT_TYPE,
      x: col * map.tilewidth,
      y: row * map.tileheight,
      width: group.width * map.tilewidth,
      height: group.height * map.tileheight,
      rotation: 0,
      visible: true,
    })
  })
}
