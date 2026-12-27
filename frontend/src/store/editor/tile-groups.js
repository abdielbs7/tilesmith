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
import {toRaw} from 'vue'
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
    const id = tileset.nextTileGroupId || 1
    tileset.nextTileGroupId = id + 1
    tileset.tilegroups.push({id, name, tile, width, height})
  })
}

// ensureTileGroupId le asigna un id estable a un grupo que todavia no tiene
// uno -- el caso de cualquier mapa/tileset guardado ANTES de que tilegroups
// empezara a llevar id (ver addTileGroup): sin esto, estampar una copia
// nueva de un grupo asi guardaria tileGroupId undefined y nunca podria
// resolver su colision via resolveTileGroupForInstance. Muta el grupo in
// place (se llama siempre dentro de un withUndoSnapshot de quien estampa).
function ensureTileGroupId(tileset, group) {
  if (group.id != null) return group.id
  const id = tileset.nextTileGroupId || 1
  tileset.nextTileGroupId = id + 1
  group.id = id
  return id
}

// tileGroupCollisionShapes/setTileGroupCollisionShapes son la colision de la
// PLANTILLA de un grupo (no la de un objeto ya estampado, ver
// object-collision.js para eso): vive directo en el propio grupo
// (tileset.tilegroups[i].collision, un array de formas), no como propiedad
// Tiled de ningun objeto, porque tilegroups ya es de por si una extension
// propia de Tilesmith fuera del esquema de Tiled -- no hace falta la vuelta
// de "propiedad tipo string con JSON adentro" que si hace falta para un
// objeto real. Es a proposito una REFERENCIA VIVA: todo objeto estampado de
// este grupo (tenga el id que tenga) apunta a este array por tileGroupId en
// vez de llevarse una copia al estamparse, asi que editarla aca actualiza de
// una todas las copias ya puestas en el mapa, no solo las nuevas (ver
// stampGroupAt y resolveTileGroupForInstance).
export function tileGroupCollisionShapes(group) {
  return group?.collision ?? []
}

export function setTileGroupCollisionShapes(group, shapes) {
  if (!group) return
  withUndoSnapshot(() => {
    group.collision = structuredClone(toRaw(shapes))
  })
}

// resolveTileGroupForInstance encuentra, para un objeto ya estampado (su
// tileGroupId + tilesetSource, ver stampGroupAt), el grupo de la PLANTILLA
// que le dio origen -- nil si ese tileset ya no esta en el mapa o si el
// grupo se borro de ahi. Mismo criterio de busqueda que el motor Go
// replicara del lado del juego (tilesetSource en vez de un indice: un indice
// de tileset puede cambiar si se reordenan/agregan tilesets, el source no).
export function resolveTileGroupForInstance(obj) {
  if (!obj?.tilesetSource || obj.tileGroupId == null) return null
  const tilesetIndex = editor.mapData?.tilesets?.findIndex((ref) => ref.source === obj.tilesetSource)
  if (tilesetIndex === undefined || tilesetIndex === -1) return null
  const tileset = editor.tilesets[tilesetIndex]?.tileset
  const group = tileset?.tilegroups?.find((g) => g.id === obj.tileGroupId)
  return group ? {tileset, tilesetIndex, group} : null
}

// migrateLegacyTileGroupInstances rellena tileGroupId/tilesetSource en
// marcadores de grupo guardados ANTES de que existiera esa referencia viva
// (ver ensureTileGroupId mas arriba): sin esto, un mapa de una version
// anterior de Tilesmith se abre con sus grupos ya estampados sin poder
// resolver nunca su colision (resolveTileGroupForInstance siempre null),
// aunque la plantilla ya tenga colision definida -- bug reportado: "la
// colision no se dibuja en el mapa al activar ver las colisiones". Busca,
// para cada marcador sin referencia, un grupo con el mismo nombre y el mismo
// tamano en pixeles en CUALQUIER tileset del mapa; si hay mas de una
// coincidencia no hay forma de saber cual es la correcta, se deja sin
// resolver antes que adivinar mal (el usuario puede re-estampar esa copia
// puntual si hace falta). Se llama una sola vez al abrir el mapa (ver
// buildDocFromState en documents.js); el resultado queda guardado la
// proxima vez que se guarde, asi que para un archivo ya migrado esto no
// vuelve a tocar nada.
export function migrateLegacyTileGroupInstances(mapData, tilesets) {
  if (!mapData?.layers || !mapData?.tilesets) return
  for (const layer of mapData.layers) {
    if (layer.type !== 'objectgroup') continue
    for (const obj of layer.objects || []) {
      if (obj.type !== TILE_GROUP_OBJECT_TYPE) continue
      if (obj.tilesetSource && obj.tileGroupId != null) continue
      const candidates = []
      for (let i = 0; i < mapData.tilesets.length; i++) {
        const tileset = tilesets[i]?.tileset
        if (!tileset?.tilegroups?.length) continue
        for (const group of tileset.tilegroups) {
          if (group.name === obj.name
              && group.width * tileset.tilewidth === obj.width
              && group.height * tileset.tileheight === obj.height) {
            candidates.push({tileset, source: mapData.tilesets[i].source, group})
          }
        }
      }
      if (candidates.length !== 1) continue
      const {tileset, source, group} = candidates[0]
      obj.tileGroupId = ensureTileGroupId(tileset, group)
      obj.tilesetSource = source
    }
  }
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
// (ver findOrCreateTileGroupLayer) cuando el usuario todavia no eligio una
// capa de objetos propia a mano.
const TILE_GROUP_LAYER_NAME = () => strings.mapCanvas.tileGroupLayerName

// A que capa de objetos va el marcador del proximo grupo que se estampe: la
// ultima que el usuario selecciono a mano (editor.lastObjectLayerId, ver
// setActiveLayer()/addObjectLayer() en layers.js) si todavia existe, o si no
// la de nombre fijo de siempre (buscandola o creandola). Esto es lo que deja
// organizar los marcadores en varias capas propias (ej. "Casas" aparte de
// "Decoracion"): basta con clickear la capa de objetos destino en
// LayersPanel.vue antes de volver a la capa de tiles para estampar.
function findOrCreateTileGroupLayer() {
  const map = editor.mapData
  const remembered = map.layers.find((l) => l.id === editor.lastObjectLayerId && l.type === 'objectgroup')
  if (remembered) return remembered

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
// haya puesto a mano en sus propias capas de objetos, y para que MapCanvas.vue
// sepa cuando arrastrar el marcador tiene que mover tambien las celdas que
// representa (ver syncTileGroupTilesAfterMove mas abajo).
export const TILE_GROUP_OBJECT_TYPE = 'tileGroup'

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
    const tilesetRef = map.tilesets[editor.activeTilesetIndex]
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
      // Que capa de TILES tiene las celdas que este marcador representa (id
      // estable, no indice): lo usa syncTileGroupTilesAfterMove para saber de
      // donde mover las celdas cuando se arrastra el marcador.
      sourceLayerId: layer.id,
      // tileGroupId + tilesetSource: referencia viva a LA PLANTILLA (ver
      // resolveTileGroupForInstance) para que su colision (tileset.tilegroups[
      // ].collision) se pueda resolver en cualquier momento, incluso si se
      // define o se edita DESPUES de haber estampado esta copia -- a
      // proposito no se copia la forma aca, para que todas las copias de un
      // mismo grupo se actualicen juntas en vez de quedar cada una con su
      // propia version congelada.
      tileGroupId: ensureTileGroupId(tileset, group),
      tilesetSource: tilesetRef?.source,
    })
  })
}

// syncTileGroupTilesAfterMove mueve las celdas reales de un grupo estampado
// despues de arrastrar su marcador en el mapa: lee los gids que esten AHORA
// en el rectangulo viejo (fromCol/fromRow, el mismo tamaño en tiles que el
// marcador), los borra de ahi, y los vuelve a escribir en el rectangulo nuevo
// (la posicion ya imantada a la grilla que quedo en obj.x/obj.y -- MapCanvas.vue
// siempre imanta el arrastre de un marcador de grupo, sea cual sea
// editor.snapToGrid). Se leen los gids REALES de la capa en vez de
// re-derivarlos de tileset.tilegroups a proposito: asi tambien se respetan
// ediciones manuales que el usuario haya hecho sobre esas celdas despues de
// estampar, y sigue funcionando aunque el grupo original se haya borrado o
// renombrado despues.
export function syncTileGroupTilesAfterMove(obj, fromCol, fromRow) {
  const map = editor.mapData
  const layer = map.layers.find((l) => l.id === obj.sourceLayerId && l.type === 'tilelayer')
  if (!layer) return

  const toCol = Math.round(obj.x / map.tilewidth)
  const toRow = Math.round(obj.y / map.tileheight)
  if (toCol === fromCol && toRow === fromRow) return

  const w = Math.round(obj.width / map.tilewidth)
  const h = Math.round(obj.height / map.tileheight)

  // Leer y borrar el rectangulo viejo ANTES de escribir nada del nuevo: si
  // ambos rectangulos se superponen (arrastre corto), cada celda se lee y se
  // limpia en el mismo paso, asi que ninguna escritura posterior pisa un
  // valor que todavia hacia falta leer.
  const cells = new Array(w * h).fill(0)
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const col = fromCol + c
      const row = fromRow + r
      if (col < 0 || row < 0 || col >= layer.width || row >= layer.height) continue
      const idx = row * layer.width + col
      cells[r * w + c] = layer.data[idx]
      layer.data[idx] = 0
    }
  }
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const gid = cells[r * w + c]
      if (!gid) continue
      const col = toCol + c
      const row = toRow + r
      if (col < 0 || row < 0 || col >= layer.width || row >= layer.height) continue
      layer.data[row * layer.width + col] = gid
    }
  }
}
