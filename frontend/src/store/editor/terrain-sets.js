// terrain-sets.js es Terrain Sets (Wang, solo tipo "corner"): definir que
// color de terreno va en cada esquina de un tile, y pintar con la
// herramienta 'terrain' conciliando las esquinas compartidas con los vecinos.
//
// Mismo WangId de 8 posiciones que usa el formato real de Tiled (confirmado
// contra src/libtiled/wangset.h): [Top,TopRight,Right,BottomRight,Bottom,
// BottomLeft,Left,TopLeft], 0-indexado. Tilesmith arma y entiende nada mas
// sets de tipo "corner": solo llena los 4 indices impares (las esquinas) y
// deja los pares (bordes) siempre en 0. El valor de cada posicion es 1 + el
// indice del color en wangset.colors (0 = sin asignar), tal cual Tiled.
import {toRaw} from 'vue'
import {editor, activeTileset} from './core.js'
import {withUndoSnapshot} from './history.js'
import {tilesetIndexForGid} from './tilesets.js'
import {strings} from '../../strings.js'

export const WANG_TOP_RIGHT = 1
export const WANG_BOTTOM_RIGHT = 3
export const WANG_BOTTOM_LEFT = 5
export const WANG_TOP_LEFT = 7

export function activeWangSet() {
  return activeTileset()?.tileset?.wangsets?.[editor.activeWangSetIndex] ?? null
}

export function addWangSet(name) {
  const tileset = activeTileset()?.tileset
  if (!tileset) return
  withUndoSnapshot(() => {
    if (!tileset.wangsets) tileset.wangsets = []
    tileset.wangsets.push({name: name || strings.tilesetPalette.defaultTerrainSetName, type: 'corner', tile: -1, colors: [], wangtiles: []})
    editor.activeWangSetIndex = tileset.wangsets.length - 1
  })
}

// removeWangSet borra el WangSet entero (no hay borrado de un color suelto
// con esta funcion, ver removeWangColor mas abajo para eso).
export function removeWangSet(index) {
  const tileset = activeTileset()?.tileset
  if (!tileset?.wangsets?.[index]) return
  withUndoSnapshot(() => {
    tileset.wangsets.splice(index, 1)
    if (editor.activeWangSetIndex >= tileset.wangsets.length) {
      editor.activeWangSetIndex = Math.max(0, tileset.wangsets.length - 1)
    }
  })
}

export function addWangColor(name, color) {
  const set = activeWangSet()
  if (!set) return
  withUndoSnapshot(() => {
    set.colors.push({name: name || `Color ${set.colors.length + 1}`, color: color || '#ff0000', tile: -1, probability: 1})
  })
}

// removeWangColor si saca un color suelto del medio de la lista (a
// diferencia de removeWangSet, que borra todo el set): como los wangtiles
// ya puestos referencian un color por POSICION (1 + indice en set.colors,
// ver el comentario grande mas arriba), sacar uno implica reindexar todos
// los wangtiles -- el color borrado pasa a "sin asignar" (0) en cualquier
// esquina que lo tuviera, y los colores que estaban despues bajan un indice.
// Despues se podan los wangtiles que hayan quedado sin ninguna esquina
// asignada (mismo criterio que ya usa cycleTerrainCorner).
export function removeWangColor(colorIndex) {
  const set = activeWangSet()
  if (!set?.colors?.[colorIndex]) return
  const removedValue = colorIndex + 1
  withUndoSnapshot(() => {
    set.colors.splice(colorIndex, 1)
    set.wangtiles.forEach((wt) => {
      wt.wangid = wt.wangid.map((v) => {
        if (v === removedValue) return 0
        if (v > removedValue) return v - 1
        return v
      })
    })
    // toRaw() antes de .filter() es obligatorio: ver el comentario grande de
    // pruneTileEntryIfEmptyIn (tile-metadata.js) -- reasignar el resultado de
    // .filter() sobre un arreglo reactivo sin pelarlo antes mete proxies de
    // Vue escondidos en el arbol crudo, y la proxima vez que algo clone
    // editor.tilesets entero (snapshotState, al deshacer) truena con
    // DataCloneError silencioso, sin marcar el documento sucio.
    set.wangtiles = toRaw(set.wangtiles).filter((wt) => !wt.wangid.every((v) => v === 0))
    if (editor.paintTerrainColorIndex === removedValue) editor.paintTerrainColorIndex = 0
    else if (editor.paintTerrainColorIndex > removedValue) editor.paintTerrainColorIndex -= 1
  })
}

// cycleTerrainCorner avanza la asignacion de una esquina de un tile al
// siguiente color definido (y de ahi a "sin asignar", dando la vuelta): es
// la interaccion del overlay 2x2 en modo "Definir terreno" de
// TilesetPalette.vue. corner es uno de WANG_TOP_LEFT/TOP_RIGHT/BOTTOM_LEFT/
// BOTTOM_RIGHT.
export function cycleTerrainCorner(localId, corner) {
  const set = activeWangSet()
  if (!set || !set.colors.length) return
  withUndoSnapshot(() => {
    let wt = set.wangtiles.find((w) => w.tileid === localId)
    if (!wt) {
      wt = {tileid: localId, wangid: [0, 0, 0, 0, 0, 0, 0, 0]}
      set.wangtiles.push(wt)
    }
    wt.wangid[corner] = (wt.wangid[corner] + 1) % (set.colors.length + 1)
    if (wt.wangid.every((v) => v === 0)) {
      // toRaw(), igual que arriba en removeWangColor -- y por eso se filtra
      // por tileid en vez de identidad (w !== wt): una vez partiendo del
      // arreglo crudo, wt (que puede venir de .find() sobre el arreglo
      // reactivo) ya no es el mismo objeto en memoria que su version cruda.
      set.wangtiles = toRaw(set.wangtiles).filter((w) => w.tileid !== localId)
    }
  })
}

export function wangCornersForLocalTile(set, localId) {
  const wt = set?.wangtiles?.find((w) => w.tileid === localId)
  if (!wt) return null
  return {tl: wt.wangid[WANG_TOP_LEFT], tr: wt.wangid[WANG_TOP_RIGHT], br: wt.wangid[WANG_BOTTOM_RIGHT], bl: wt.wangid[WANG_BOTTOM_LEFT]}
}

// resolveTerrainGid calcula que gid pintar en una celda con la herramienta
// 'terrain': las 4 esquinas de la celda arrancan en el color elegido para
// pintar, pero donde ya hay un vecino (ortogonal O diagonal) con un wangtile
// ya resuelto en este mismo WangSet, la esquina compartida tiene que
// coincidir con la de ese vecino en vez de usar el color elegido. Un vecino
// ortogonal comparte 2 esquinas (todo un lado), uno diagonal comparte una
// sola (un unico punto) -- por eso los diagonales se aplican primero y los
// ortogonales despues, asi un ortogonal siempre pisa a un diagonal si los
// dos quieren poner algo distinto en la misma esquina (mas peso al vecino
// que comparte mas borde; igual de todos modos la mayoria de las veces van
// a coincidir, salvo justo en el limite entre dos terrenos distintos). Con
// el patron de 4 esquinas ya armado, busca entre los wangtiles definidos uno
// que calce exacto; con empate elige uno al azar (variedad visual, en vez
// del sistema de probabilidad real de Tiled); si ninguno calza, no pinta
// nada en esa celda (recorte explicito, no bug).
export function resolveTerrainGid(layer, index) {
  const set = activeWangSet()
  if (!set || !set.colors.length || !editor.paintTerrainColorIndex) return null
  const width = layer.width
  const row = Math.floor(index / width)
  const col = index % width
  const tilesetIndex = editor.activeTilesetIndex
  const firstGid = editor.mapData.tilesets[tilesetIndex]?.firstgid ?? 1

  function neighborCorners(nRow, nCol) {
    if (nRow < 0 || nCol < 0 || nRow >= layer.height || nCol >= width) return null
    const rawGid = layer.data[nRow * width + nCol]
    if (!rawGid) return null
    const gid = rawGid & 0x1fffffff
    if (tilesetIndexForGid(gid) !== tilesetIndex) return null
    return wangCornersForLocalTile(set, gid - firstGid)
  }

  const color = editor.paintTerrainColorIndex
  const want = {tl: color, tr: color, bl: color, br: color}

  const topLeft = neighborCorners(row - 1, col - 1)
  if (topLeft) want.tl = topLeft.br
  const topRight = neighborCorners(row - 1, col + 1)
  if (topRight) want.tr = topRight.bl
  const bottomLeft = neighborCorners(row + 1, col - 1)
  if (bottomLeft) want.bl = bottomLeft.tr
  const bottomRight = neighborCorners(row + 1, col + 1)
  if (bottomRight) want.br = bottomRight.tl

  const left = neighborCorners(row, col - 1)
  if (left) {
    want.tl = left.tr
    want.bl = left.br
  }
  const right = neighborCorners(row, col + 1)
  if (right) {
    want.tr = right.tl
    want.br = right.bl
  }
  const top = neighborCorners(row - 1, col)
  if (top) {
    want.tl = top.bl
    want.tr = top.br
  }
  const bottom = neighborCorners(row + 1, col)
  if (bottom) {
    want.bl = bottom.tl
    want.br = bottom.tr
  }

  const wantId = [0, 0, 0, 0, 0, 0, 0, 0]
  wantId[WANG_TOP_LEFT] = want.tl
  wantId[WANG_TOP_RIGHT] = want.tr
  wantId[WANG_BOTTOM_RIGHT] = want.br
  wantId[WANG_BOTTOM_LEFT] = want.bl

  const matches = set.wangtiles.filter((wt) => wt.wangid.every((v, i) => v === wantId[i]))
  if (!matches.length) return null
  const chosen = matches[Math.floor(Math.random() * matches.length)]
  return firstGid + chosen.tileid
}
