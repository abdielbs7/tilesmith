// tilesets.js maneja los tilesets que referencia el mapa abierto: cual esta
// activo para pintar, a cual pertenece un gid dado, y agregar uno nuevo al
// mapa. Un mapa puede referenciar mas de uno (ej. piso + edificios); cada uno
// ocupa un rango de gid propio, consecutivo al anterior (firstgid del
// siguiente = firstgid + tilecount del anterior), igual que arma Tiled real.
import {toRaw} from 'vue'
import {PickTilesetImage, PickTilesetImages, AddTileset, RenameTileset as RenameTilesetFiles} from '../../../wailsjs/go/backend/App'
import {editor, activeTileset} from './core.js'
import {withUndoSnapshot} from './history.js'
import {FLIP_H, FLIP_V, FLIP_D} from './paint-orientation.js'
import {layoutForDoc} from './documents.js'

export function setActiveTilesetIndex(index) {
  if (index < 0 || index >= editor.tilesets.length) return
  editor.activeTilesetIndex = index
  editor.activeWangSetIndex = 0 // cada tileset tiene su propia lista de wangsets
  editor.activeTileGroupIndex = null // idem: un grupo armado es por tileset
}

// tabOrder da el orden de VISUALIZACION de las pestañas de TilesetPalette.vue
// -- nunca toca mapData.tilesets ni ningun gid ya pintado (ver
// tilesetIndexForGid arriba: ese array tiene que seguir ordenado por firstgid
// ascendente, reordenarlo de verdad corromperia que tileset es dueño de que
// gid). Si no hay un orden propio guardado todavia (mapa recien creado o
// abierto, o se acaba de sumar/sacar un tileset) cae solo al orden real, sin
// necesitar sincronizarlo a mano en cada lugar que cambia editor.tilesets.
export function tabOrder() {
  const order = editor.tilesetTabOrder
  if (order?.length === editor.tilesets.length) return order
  return editor.tilesets.map((_, i) => i)
}

export function reorderTilesetTabs(newOrder) {
  editor.tilesetTabOrder = newOrder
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
// mapa abierto, sin tocar sus capas ni los tilesets que ya tenia -- tambien
// sirve para agregar el PRIMER tileset a un mapa creado sin ninguno (ver
// NewMapDialog.vue, modo "sin tileset"), ahi nextFirstGid arranca en 1 en vez
// de salir del ultimo tileset (no hay ninguno todavia). Deja la pestaña
// activa en el tileset recien agregado.
export async function addTilesetToMap({collection, tileWidth, tileHeight} = {}) {
  if (!editor.mapData) return false

  const lastIndex = editor.tilesets.length - 1
  const nextFirstGid = editor.tilesets.length
    ? editor.mapData.tilesets[lastIndex].firstgid + editor.tilesets[lastIndex].tileset.tilecount
    : 1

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
    editor.tilesets.push({...result.addedTileset, imageSubdir: result.addedTileset.imageSubdir || ''})
    editor.activeTilesetIndex = editor.tilesets.length - 1
    editor.selectedGid = editor.mapData.tilesets[editor.activeTilesetIndex].firstgid
  })
}

// tilesetAffectedCellCount cuenta, en TODAS las capas de tiles (no solo la
// activa), cuantas celdas pintadas pertenecen al tileset dado -- lo usa
// TilesetPalette.vue para avisar en el dialogo de confirmacion de borrado
// cuantas celdas se van a vaciar.
export function tilesetAffectedCellCount(index) {
  const lo = editor.mapData.tilesets[index].firstgid
  const next = editor.mapData.tilesets[index + 1]
  const hi = next ? next.firstgid : Infinity
  let count = 0
  for (const layer of editor.mapData.layers) {
    if (layer.type !== 'tilelayer') continue
    for (const rawGid of layer.data) {
      const gid = rawGid & 0x1fffffff
      if (gid >= lo && gid < hi) count++
    }
  }
  return count
}

// removeTilesetFromMap saca un tileset del mapa: vacia las celdas que lo
// usaban, renumera (firstgid y los gids ya pintados) los tilesets que quedan
// despues de el para no dejar huecos ni romper tilesetIndexForGid, y acomoda
// activeTilesetIndex. SOLO memoria -- el archivo de tileset/imagen en disco
// (si existia) lo borra quien llama esto, por separado, ANTES de llamar aca
// (ver TilesetPalette.vue): una vez que el usuario ya confirmo el dialogo.
export function removeTilesetFromMap(index) {
  const removed = editor.mapData.tilesets[index]
  const removedCount = editor.tilesets[index].tileset.tilecount

  withUndoSnapshot(() => {
    for (const layer of editor.mapData.layers) {
      if (layer.type !== 'tilelayer') continue
      for (let i = 0; i < layer.data.length; i++) {
        const rawGid = layer.data[i]
        if (!rawGid) continue
        const flipBits = rawGid & (FLIP_H | FLIP_V | FLIP_D)
        const gid = rawGid & 0x1fffffff
        if (gid >= removed.firstgid && gid < removed.firstgid + removedCount) {
          layer.data[i] = 0
        } else if (gid >= removed.firstgid + removedCount) {
          layer.data[i] = (gid - removedCount) | flipBits
        }
      }
    }
    for (let i = index + 1; i < editor.mapData.tilesets.length; i++) {
      editor.mapData.tilesets[i].firstgid -= removedCount
    }
    editor.mapData.tilesets.splice(index, 1)
    editor.tilesets.splice(index, 1)
    editor.tilesetTabOrder = [] // mas simple que remapear el orden custom -- cae al orden real por defecto, ver tabOrder()
    if (editor.activeTilesetIndex >= editor.tilesets.length) {
      editor.activeTilesetIndex = Math.max(0, editor.tilesets.length - 1)
    }
    // MapCanvas.vue cachea las imagenes de cada tileset indexadas por POSICION
    // en editor.tilesets, y solo las recarga cuando cambia la referencia de
    // editor.mapData (no con un splice en el lugar) -- sin este reemplazo, el
    // tileset que quedo en el indice del borrado seguiria dibujandose con la
    // imagen vieja del que ya no esta. Mismo patron que applyAddedTileset, pero
    // clonando en vez de un spread superficial: un spread leeria los arrays
    // anidados (tilesets, layers) a traves del proxy reactivo de editor.mapData
    // y los dejaria adentro del objeto nuevo, y luego structuredClone(), que
    // snapshotState() usa para el historial de deshacer, no puede clonar un
    // Proxy -- eso rompia el push al historial en silencio (la UI se veia
    // bien, pero Ctrl+Z no tenia nada para deshacer).
    editor.mapData = structuredClone(toRaw(editor.mapData))
  })
}

// renameTileset le cambia el nombre (y, opcionalmente, la subcarpeta de
// imagenes) a un tileset ya cargado: ese nombre pasa a controlar tanto el
// .json del tileset como el archivo de su imagen (si es de imagen unica),
// para no tener que renombrar el archivo de origen antes de importarlo.
//
// Si el mapa ya se guardo alguna vez, quien llama esto (ver
// TilesetPalette.vue) ya tuvo que avisar y confirmar que esto renombra/mueve
// archivos DE VERDAD en el disco -- esta funcion no vuelve a preguntar, solo
// ejecuta: primero el cambio en disco (RenameTileset), despues el de memoria,
// todo en un solo paso de deshacer.
export async function renameTileset(index, {name, imageSubdir}) {
  const bundle = editor.tilesets[index]
  const ref = editor.mapData.tilesets[index]
  const everSaved = !!editor.currentMapPath

  let newSource = `${name}.json`
  let newImage = bundle.tileset.image ? name + bundle.tileset.image.slice(bundle.tileset.image.lastIndexOf('.')) : ''

  if (everSaved) {
    const result = await RenameTilesetFiles({
      mapPath: editor.currentMapPath,
      oldSource: ref.source,
      tileset: bundle.tileset,
      newName: name,
      newImageSubdir: imageSubdir,
      layout: layoutForDoc(editor),
    })
    newSource = result.newSource
    if (bundle.tileset.image) newImage = result.newImage.split('/').pop()
  }

  withUndoSnapshot(() => {
    ref.source = newSource
    bundle.tileset.name = name
    if (bundle.tileset.image) bundle.tileset.image = newImage
    bundle.imageSubdir = imageSubdir
  })
}
