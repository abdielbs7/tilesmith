// documents.js es todo el ciclo de vida de documentos/pestañas: crear,
// abrir, guardar, cerrar y cambiar entre mapas abiertos a la vez. Usa el
// mecanismo de "campos por documento" de core.js (snapshotDocFields/
// restoreDocFields) para guardar a un costado el documento que deja de estar
// activo y traer de vuelta el que pasa a estarlo.
import {
  NewMap,
  OpenMap,
  SaveMap,
  PickTilesetImage,
  PickTilesetImages,
  PickMapFileToOpen,
  PickMapSaveLocation,
} from '../../../wailsjs/go/backend/App'
import {editor, freshDocDefaults, snapshotDocFields, restoreDocFields} from './core.js'

// addDocument guarda a un costado el documento activo (si hay uno), agrega
// doc como documento nuevo y lo activa. Lo usan createNewMap/openMapFromDisk.
function addDocument(doc) {
  if (editor.activeDocumentIndex >= 0) {
    editor.documents[editor.activeDocumentIndex] = snapshotDocFields()
  }
  editor.documents.push(doc)
  restoreDocFields(doc)
  editor.activeDocumentIndex = editor.documents.length - 1
}

export function switchToDocument(index) {
  if (index === editor.activeDocumentIndex || index < 0 || index >= editor.documents.length) return
  editor.documents[editor.activeDocumentIndex] = snapshotDocFields()
  restoreDocFields(editor.documents[index])
  editor.activeDocumentIndex = index
}

// closeDocument no pregunta nada por cambios sin guardar: es responsabilidad
// de quien la llama (App.vue) confirmar antes, si hace falta.
export function closeDocument(index) {
  editor.documents.splice(index, 1)
  if (!editor.documents.length) {
    editor.activeDocumentIndex = -1
    restoreDocFields(freshDocDefaults())
    return
  }
  if (index === editor.activeDocumentIndex) {
    const nextIndex = Math.min(index, editor.documents.length - 1)
    restoreDocFields(editor.documents[nextIndex])
    editor.activeDocumentIndex = nextIndex
  } else if (index < editor.activeDocumentIndex) {
    editor.activeDocumentIndex -= 1
  }
}

// documentPath lee el path "en vivo" de cualquier documento por indice, sea
// el activo (todavia en los campos planos, no volcado a editor.documents
// hasta el proximo cambio de pestaña) o no.
function documentPath(index) {
  return index === editor.activeDocumentIndex ? editor.currentMapPath : (editor.documents[index]?.currentMapPath ?? '')
}

function findOpenDocumentIndex(path) {
  for (let i = 0; i < editor.documents.length; i++) {
    if (documentPath(i) === path) return i
  }
  return -1
}

// listDocuments es lo que consume DocumentTabs.vue: una entrada por pestaña,
// con su path/dirty "en vivo" sea cual sea el documento activo.
export function listDocuments() {
  return editor.documents.map((_, i) => ({
    index: i,
    path: documentPath(i),
    dirty: i === editor.activeDocumentIndex ? editor.dirty : editor.documents[i].dirty,
  }))
}

// buildDocFromState arma un documento nuevo (ver freshDocDefaults en core.js)
// a partir de lo que devuelve NewMap/OpenMap. No activa nada por su cuenta --
// lo hace addDocument/switchToDocument, que ademas se encargan de guardar a
// un costado el documento activo anterior (si habia uno).
function buildDocFromState(state, path) {
  return {
    ...freshDocDefaults(),
    mapData: state.mapData,
    tilesets: state.tilesets || [],
    selectedGid: state.mapData.tilesets[0]?.firstgid ?? 0,
    currentMapPath: path,
  }
}

// createNewMap pide, ademas de los datos del formulario, si el tileset es de
// imagen unica (un archivo, grilla fija) o de coleccion (varios archivos,
// un tile por imagen, como los edificios de rpg-go) — en ese caso el
// dialogo nativo deja elegir varios a la vez. Nuevo siempre agrega una
// pestaña, nunca reemplaza las que ya habia abiertas (igual que Tiled real).
export async function createNewMap(params) {
  if (params.collection) {
    const tilesetImagePaths = await PickTilesetImages()
    if (!tilesetImagePaths || !tilesetImagePaths.length) return false
    const state = await NewMap({...params, tilesetImagePaths})
    addDocument(buildDocFromState(state, ''))
    return true
  }
  const tilesetImagePath = await PickTilesetImage()
  if (!tilesetImagePath) return false
  const state = await NewMap({...params, tilesetImagePath})
  addDocument(buildDocFromState(state, ''))
  return true
}

// Si el archivo elegido ya esta abierto en otra pestaña, enfoca esa pestaña
// en vez de leerlo de nuevo y duplicarlo (igual que Tiled real).
export async function openMapFromDisk() {
  const path = await PickMapFileToOpen()
  if (!path) return false
  const existing = findOpenDocumentIndex(path)
  if (existing !== -1) {
    switchToDocument(existing)
    return true
  }
  const state = await OpenMap(path)
  addDocument(buildDocFromState(state, path))
  return true
}

async function saveMapToPath(path) {
  await SaveMap(path, {
    mapData: editor.mapData,
    tilesets: editor.tilesets,
  })
  editor.currentMapPath = path
  editor.dirty = false
}

// Si el mapa ya tiene un archivo conocido (se abrio de disco o ya se guardo
// una vez), "Guardar" pisa ese mismo archivo directo, sin dialogo — recien
// para un mapa nuevo que nunca se guardo hace falta preguntar donde.
export async function saveMapToDisk() {
  if (!editor.mapData) return false
  if (editor.currentMapPath) {
    await saveMapToPath(editor.currentMapPath)
    return true
  }
  const path = await PickMapSaveLocation('mapa.json')
  if (!path) return false
  await saveMapToPath(path)
  return true
}

// saveMapAs, a diferencia de saveMapToDisk, SIEMPRE pregunta donde guardar
// (nunca pisa el archivo actual en silencio) — sugiere el nombre actual si
// ya habia uno, para que elegir una carpeta/nombre distinto sea comodo. El
// mapa activo pasa a apuntar al archivo nuevo (igual que "Guardar como" en
// cualquier otro editor): guardados futuros van ahi, no al archivo viejo.
export async function saveMapAs() {
  if (!editor.mapData) return false
  const suggestedName = editor.currentMapPath ? editor.currentMapPath.split('/').pop() : 'mapa.json'
  const path = await PickMapSaveLocation(suggestedName)
  if (!path) return false
  await saveMapToPath(path)
  return true
}

// saveAllDocuments guarda todos los documentos abiertos que ya tengan
// archivo conocido -- los nunca guardados se saltean (pedir ubicacion de
// varios en cadena seria una seguidilla de dialogos confusa; esos se guardan
// a mano desde su propia pestaña). Devuelve cuantos guardo y cuantos salto,
// para el toast de App.vue.
export async function saveAllDocuments() {
  let saved = 0
  let skipped = 0
  for (let i = 0; i < editor.documents.length; i++) {
    const isActive = i === editor.activeDocumentIndex
    const doc = isActive ? editor : editor.documents[i]
    if (!doc.mapData) continue
    if (!doc.currentMapPath) {
      skipped++
      continue
    }
    await SaveMap(doc.currentMapPath, {mapData: doc.mapData, tilesets: doc.tilesets})
    doc.dirty = false
    saved++
  }
  return {saved, skipped}
}
