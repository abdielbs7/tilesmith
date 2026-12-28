// projects.js: proyecto liviano de Tilesmith -- un `tilesmith.json` fijo en
// la raiz de una carpeta que agrupa nombre + en que subcarpeta van tilesets/
// imagenes nuevos (ver backend/project.go); los mapas viven directo en esa
// raiz, al lado del propio tilesmith.json. Totalmente opcional: un mapa sin
// proyecto (currentProjectPath vacio en core.js) se sigue guardando
// exactamente como siempre -- ver layoutForDoc en documents.js.
import {PickNewProjectFolder, PickMapFileToOpen, NewProject, OpenProject} from '../../../wailsjs/go/backend/App'
import {editor} from './core.js'
import {createNewMap, openProjectMap, saveMapToPath, dirOfPath} from './documents.js'

// Nombre fijo del mapa que se crea junto con un proyecto nuevo -- asi como
// tilesmith.json es fijo (ver backend/project.go), este primer mapa tambien
// lo es: no tiene sentido preguntar donde guardarlo si la carpeta raiz ya la
// elegimos un paso antes. Mapas adicionales del proyecto (creados o abiertos
// despues) si usan nombre propio, elegido a mano.
const DEFAULT_PROJECT_MAP_NAME = 'mapa.json'

// Mismo nombre fijo que backend/project.go (ProjectFileName) -- repetido aca
// porque no hay forma de importar una constante de Go al lado JS, solo sus
// funciones via los bindings generados.
const PROJECT_FILE_NAME = 'tilesmith.json'

function baseNameOfPath(path) {
  return path.replace(/\\/g, '/').split('/').pop()
}

// applyProjectState deja el documento activo (recien creado por
// createNewMap, siempre sin tileset todavia) asociado al proyecto: mismo
// mecanismo de "campos por documento" que usa cualquier otro dato del mapa
// (currentMapPath, etc.) -- ver core.js.
function applyProjectState(projectState) {
  editor.currentProjectPath = projectState.path
  editor.currentProjectRootDir = projectState.rootDir
  editor.currentProject = projectState.project
}

// createNewProject pide nombre + carpetas + tamano inicial del mapa (mismos
// campos de tamano que NewMapDialog.vue), crea el proyecto (tilesmith.json +
// sus 2 subcarpetas) en la carpeta elegida y abre de una un mapa nuevo vacio
// -- sin tileset, lo mismo que si se hubiera elegido "sin tileset todavia" en
// Nuevo mapa -- ya asociado a ese proyecto. A diferencia de un mapa suelto, lo
// guarda de una en la raiz del proyecto (DEFAULT_PROJECT_MAP_NAME): la carpeta
// ya se eligio un paso antes, asi que no tiene sentido volver a preguntar
// donde al primer "Guardar" -- eso ademas deja a "Guardar"/Ctrl+S pisando ese
// mismo archivo sin dialogo desde el primer momento.
export async function createNewProject({name, tilesetsDir, imagesDir, tileWidth, tileHeight, mapWidth, mapHeight}) {
  const rootDir = await PickNewProjectFolder()
  if (!rootDir) return false
  const projectState = await NewProject(rootDir, name, tilesetsDir, imagesDir)
  const created = await createNewMap({tileWidth, tileHeight, mapWidth, mapHeight, noTileset: true})
  if (!created) return false
  applyProjectState(projectState)
  await saveMapToPath(`${rootDir}/${DEFAULT_PROJECT_MAP_NAME}`)
  return true
}

// openExistingProject abre un proyecto a partir de un SOLO dialogo de
// archivo (no de carpeta): se puede elegir tanto tilesmith.json como
// cualquiera de los mapas que ya viven en la raiz del proyecto, para no
// forzar un selector de carpetas que no es la forma habitual de "abrir algo"
// en ningun otro editor. Si se elige un mapa puntual, se abre ESE directo ya
// asociado al proyecto (ver openProjectMap, para que las subcarpetas de
// imagenes de cada tileset se recuperen bien) -- un solo paso, sin preguntar
// de nuevo que mapa. Si se elige tilesmith.json mismo, el propio proyecto ya
// sabe cual fue el ultimo mapa guardado (project.mapPath, ver
// updateProjectMapPath en el backend) y se abre directo, sin dialogo; solo si
// ese campo esta vacio (proyecto sin ningun mapa guardado todavia) o el
// archivo que apuntaba ya no esta (se borro/movio a mano) se cae al dialogo
// de "que mapa" de toda la vida -- y si tampoco ahi se elige nada, a una
// pestaña nueva vacia, guardada de una como DEFAULT_PROJECT_MAP_NAME, igual
// que createNewProject. Si la carpeta del archivo elegido no tiene
// tilesmith.json, OpenProject tira error solo -- es intencional: esta accion
// es explicitamente "abrir proyecto", para un mapa de verdad suelto esta la
// opcion aparte del desplegable (ver openMapFromDisk).
export async function openExistingProject() {
  const path = await PickMapFileToOpen('')
  if (!path) return false
  const rootDir = dirOfPath(path)
  const projectState = await OpenProject(rootDir)

  if (baseNameOfPath(path) === PROJECT_FILE_NAME) {
    if (projectState.project.mapPath) {
      try {
        return await openProjectMap(`${rootDir}/${projectState.project.mapPath}`, projectState)
      } catch {
        // El mapa que el proyecto recordaba ya no esta -- seguir abajo con
        // el dialogo de siempre en vez de dejar sin abrir nada.
      }
    }
    const mapPath = await PickMapFileToOpen(rootDir)
    if (mapPath) {
      return openProjectMap(mapPath, projectState)
    }
    const created = await createNewMap({tileWidth: 32, tileHeight: 32, mapWidth: 20, mapHeight: 15, noTileset: true})
    if (!created) return false
    applyProjectState(projectState)
    await saveMapToPath(`${rootDir}/${DEFAULT_PROJECT_MAP_NAME}`)
    return true
  }

  return openProjectMap(path, projectState)
}
