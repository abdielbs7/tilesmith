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
import {migrateLegacyTileGroupInstances} from './tile-groups.js'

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
// con su path/dirty/proyecto "en vivo" sea cual sea el documento activo.
// projectRootDir viaja aparte de projectName porque un proyecto puede
// quedar sin nombre (el campo es opcional, ver NewMapDialog.vue) -- ahi
// DocumentTabs.vue cae a la carpeta raiz para que dos "mapa.json" de
// proyectos distintos se sigan pudiendo distinguir en la pestaña.
export function listDocuments() {
  return editor.documents.map((_, i) => {
    const isActive = i === editor.activeDocumentIndex
    const project = isActive ? editor.currentProject : editor.documents[i].currentProject
    const projectRootDir = isActive ? editor.currentProjectRootDir : editor.documents[i].currentProjectRootDir
    return {
      index: i,
      path: documentPath(i),
      dirty: isActive ? editor.dirty : editor.documents[i].dirty,
      projectName: project?.name ?? '',
      projectRootDir: projectRootDir || '',
    }
  })
}

// --- Proyecto liviano: detectar archivos de tileset compartidos -----------
// Resolucion de rutas a mano (no via Go) porque es solo para un aviso best-
// effort en el dialogo de borrar tileset (ver TilesetPalette.vue), no para
// decidir que se lee o se escribe de verdad -- eso siempre lo resuelve el
// backend (ver filepath.Join en loadMapAndTilesets/SaveMap).
function joinRelativePath(baseDir, relPath) {
  const parts = (baseDir.replace(/\\/g, '/') + '/' + relPath.replace(/\\/g, '/')).split('/')
  const out = []
  for (const part of parts) {
    if (part === '' || part === '.') continue
    if (part === '..') out.pop()
    else out.push(part)
  }
  return '/' + out.join('/')
}

export function dirOfPath(path) {
  const normalized = path.replace(/\\/g, '/')
  const idx = normalized.lastIndexOf('/')
  return idx === -1 ? '' : normalized.slice(0, idx)
}

function resolvedTilesetPath(mapPath, source) {
  if (!mapPath || !source) return ''
  return joinRelativePath(dirOfPath(mapPath), source)
}

// findOtherOpenDocumentsUsingSameTilesetFile da los nombres de archivo de
// otros documentos ABIERTOS (sin contar el actual) que referencian el mismo
// archivo de tileset ya resuelto -- para avisar, no para bloquear, antes de
// borrarlo del disco (ver TilesetPalette.vue). Solo detecta mapas que ya
// estan abiertos en esta sesion: no puede saber de otros que no lo estan.
export function findOtherOpenDocumentsUsingSameTilesetFile(mapPath, source) {
  const target = resolvedTilesetPath(mapPath, source)
  if (!target) return []
  const names = []
  for (let i = 0; i < editor.documents.length; i++) {
    if (i === editor.activeDocumentIndex) continue
    const doc = editor.documents[i]
    const docPath = documentPath(i)
    if (!docPath || !doc.mapData) continue
    const matches = (doc.mapData.tilesets || []).some((ref) => resolvedTilesetPath(docPath, ref.source) === target)
    if (matches) names.push(docPath.split('/').pop())
  }
  return names
}

// buildDocFromState arma un documento nuevo (ver freshDocDefaults en core.js)
// a partir de lo que devuelve NewMap/OpenMap. No activa nada por su cuenta --
// lo hace addDocument/switchToDocument, que ademas se encargan de guardar a
// un costado el documento activo anterior (si habia uno).
function buildDocFromState(state, path) {
  migrateLegacyTileGroupInstances(state.mapData, state.tilesets)
  return {
    ...freshDocDefaults(),
    mapData: state.mapData,
    // imageSubdir viene con omitempty del lado de Go: normalizarlo a '' en
    // vez de dejarlo undefined, para no tener que acordarse de eso en cada
    // lugar que lo lee despues (RenameTilesetDialog.vue, SaveMap, etc.).
    tilesets: (state.tilesets || []).map((bundle) => ({...bundle, imageSubdir: bundle.imageSubdir || ''})),
    selectedGid: state.mapData.tilesets[0]?.firstgid ?? 0,
    currentMapPath: path,
  }
}

// createNewMap pide, ademas de los datos del formulario, si el tileset es de
// imagen unica (un archivo, grilla fija), de coleccion (varios archivos, un
// tile por imagen, como los edificios de rpg-go -- el dialogo nativo deja
// elegir varios a la vez), o ninguno todavia (params.noTileset: el mapa
// arranca sin tilesets, para sumarlos despues con addTilesetToMap/
// AddTilesetDialog.vue). Nuevo siempre agrega una pestaña, nunca reemplaza
// las que ya habia abiertas (igual que Tiled real).
export async function createNewMap(params) {
  if (params.noTileset) {
    const state = await NewMap({...params})
    addDocument(buildDocFromState(state, ''))
    return true
  }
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
// en vez de leerlo de nuevo y duplicarlo (igual que Tiled real). "Abrir mapa"
// nunca asocia un proyecto (por diseño: eso es cosa de "Nuevo/Abrir
// proyecto"), asi que se abre siempre con layout vacio.
export async function openMapFromDisk() {
  const path = await PickMapFileToOpen('')
  if (!path) return false
  const existing = findOpenDocumentIndex(path)
  if (existing !== -1) {
    switchToDocument(existing)
    return true
  }
  const state = await OpenMap(path, EMPTY_LAYOUT)
  addDocument(buildDocFromState(state, path))
  return true
}

// openProjectMap, a diferencia de openMapFromDisk, abre un mapa YA EXISTENTE
// de un proyecto manteniendolo asociado a el (layout incluido), para que la
// subcarpeta de imagenes de cada tileset se recupere bien (ver
// backend OpenMap) y los guardados futuros sigan yendo organizados. Lo usa
// openExistingProject (projects.js) cuando el usuario elige un mapa en vez de
// arrancar uno vacio.
export async function openProjectMap(path, projectState) {
  const existing = findOpenDocumentIndex(path)
  if (existing !== -1) {
    switchToDocument(existing)
    return true
  }
  const layout = layoutForProjectState(projectState)
  const state = await OpenMap(path, layout)
  addDocument(buildDocFromState(state, path))
  editor.currentProjectPath = projectState.path
  editor.currentProjectRootDir = projectState.rootDir
  editor.currentProject = projectState.project
  return true
}

const EMPTY_LAYOUT = {projectRoot: '', tilesetsDir: '', imagesDir: ''}

function layoutForProjectState(projectState) {
  return {projectRoot: projectState.rootDir, tilesetsDir: projectState.project.tilesetsDir, imagesDir: projectState.project.imagesDir}
}

// layoutForDoc arma el 3er argumento de SaveMap: sin proyecto (lo de
// siempre) todo queda plano al lado del mapa; con uno, tilesets e imagenes
// van a sus subcarpetas (ver backend ProjectLayout/SaveMap). Tambien la usa
// tilesets.js (renameTileset) para armar el Layout de RenameTileset.
export function layoutForDoc(doc) {
  if (!doc.currentProjectPath) return EMPTY_LAYOUT
  return {
    projectRoot: doc.currentProjectRootDir,
    tilesetsDir: doc.currentProject.tilesetsDir,
    imagesDir: doc.currentProject.imagesDir,
  }
}

// applySavedState vuelca lo que devuelve SaveMap (source/image ya con la
// carpeta real, no los nombres planos de antes de guardar) de vuelta a doc --
// sin esto, borrar o renombrar un tileset en la MISMA sesion en la que recien
// se guardo (sin cerrar y reabrir el mapa) resolveria mal la ruta real del
// archivo en disco.
function applySavedState(doc, saved) {
  doc.mapData = saved.mapData
  doc.tilesets = (saved.tilesets || []).map((bundle) => ({...bundle, imageSubdir: bundle.imageSubdir || ''}))
}

// Exportada para que projects.js guarde de una el mapa recien creado de un
// proyecto nuevo, sin pasar por el dialogo de "elegir ubicacion" (ver
// createNewProject): el proyecto ya fija su carpeta raiz, asi que no hay nada
// que preguntar.
export async function saveMapToPath(path) {
  const saved = await SaveMap(path, {mapData: editor.mapData, tilesets: editor.tilesets}, layoutForDoc(editor))
  applySavedState(editor, saved)
  editor.currentMapPath = path
  editor.dirty = false
}

// Si el mapa ya tiene un archivo conocido (se abrio de disco o ya se guardo
// una vez), "Guardar" pisa ese mismo archivo directo, sin dialogo — recien
// para un mapa nuevo que nunca se guardo hace falta preguntar donde. Si el
// documento ya tiene proyecto asociado, el dialogo abre directo en la raiz
// del proyecto (donde ahora viven los mapas) en vez de donde haya quedado la
// ultima vez.
export async function saveMapToDisk() {
  if (!editor.mapData) return false
  if (editor.currentMapPath) {
    await saveMapToPath(editor.currentMapPath)
    return true
  }
  const path = await PickMapSaveLocation('mapa.json', editor.currentProjectRootDir || '')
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
  const path = await PickMapSaveLocation(suggestedName, editor.currentProjectRootDir || '')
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
    const savedState = await SaveMap(doc.currentMapPath, {mapData: doc.mapData, tilesets: doc.tilesets}, layoutForDoc(doc))
    applySavedState(doc, savedState)
    doc.dirty = false
    saved++
  }
  return {saved, skipped}
}
