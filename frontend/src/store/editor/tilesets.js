// tilesets.js maneja los tilesets que referencia el mapa abierto: cual esta
// activo para pintar, a cual pertenece un gid dado, y agregar uno nuevo al
// mapa. Un mapa puede referenciar mas de uno (ej. piso + edificios); cada uno
// ocupa un rango de gid propio, consecutivo al anterior (firstgid del
// siguiente = firstgid + tilecount del anterior), igual que arma Tiled real.
import {PickTilesetImage, PickTilesetImages, AddTileset} from '../../../wailsjs/go/backend/App'
import {editor, activeTileset} from './core.js'
import {withUndoSnapshot} from './history.js'

export function setActiveTilesetIndex(index) {
  if (index < 0 || index >= editor.tilesets.length) return
  editor.activeTilesetIndex = index
  editor.activeWangSetIndex = 0 // cada tileset tiene su propia lista de wangsets
}

// tilesetIndexForGid ubica, para un gid ya sin los bits de flip/rotacion, a
// cual tileset (indice en editor.tilesets/mapData.tilesets) pertenece.
// mapData.tilesets viene ordenado por firstgid ascendente, como lo arma
// siempre este editor (y como lo espera el formato de Tiled).
export function tilesetIndexForGid(gid) {
  const refs = editor.mapData?.tilesets
  if (!refs || !refs.length) return -1
  for (let i = refs.length - 1; i >= 0; i--) {
    if (gid >= refs[i].firstgid) return i
  }
  return -1
}

// selectGidAndTileset es lo que usa el gotero: ademas de elegir el tile,
// cambia la pestaña activa de la paleta para que quede mostrando el tileset
// al que pertenece el tile recien elegido (si ya no era el activo).
export function selectGidAndTileset(gid) {
  const index = tilesetIndexForGid(gid)
  if (index === -1) return
  editor.selectedGid = gid
  editor.activeTilesetIndex = index
}

// addTilesetToMap suma un tileset mas (de imagen unica o de coleccion) al
// mapa abierto, sin tocar sus capas ni los tilesets que ya tenia. Deja la
// pestaña activa en el tileset recien agregado.
export async function addTilesetToMap({collection, tileWidth, tileHeight} = {}) {
  if (!editor.mapData || !editor.tilesets.length) return false

  const lastIndex = editor.tilesets.length - 1
  const nextFirstGid = editor.mapData.tilesets[lastIndex].firstgid + editor.tilesets[lastIndex].tileset.tilecount

  if (collection) {
    const tilesetImagePaths = await PickTilesetImages()
    if (!tilesetImagePaths || !tilesetImagePaths.length) return false
    const result = await AddTileset({mapData: editor.mapData, nextFirstGid, tilesetImagePaths})
    applyAddedTileset(result)
    return true
  }

  const tilesetImagePath = await PickTilesetImage()
  if (!tilesetImagePath) return false
  const result = await AddTileset({mapData: editor.mapData, nextFirstGid, tilesetImagePath, tileWidth, tileHeight})
  applyAddedTileset(result)
  return true
}

function applyAddedTileset(result) {
  withUndoSnapshot(() => {
    editor.mapData = result.mapData
    editor.tilesets.push(result.addedTileset)
    editor.activeTilesetIndex = editor.tilesets.length - 1
    editor.selectedGid = editor.mapData.tilesets[editor.activeTilesetIndex].firstgid
  })
}
