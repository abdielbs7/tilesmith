// projects.js: proyecto liviano de Tilesmith -- un `tilesmith.json` fijo en
// la raiz de una carpeta que agrupa nombre + en que subcarpeta van tilesets/
// imagenes nuevos (ver backend/project.go); los mapas viven directo en esa
// raiz, al lado del propio tilesmith.json. Totalmente opcional: un mapa sin
// proyecto (currentProjectPath vacio en core.js) se sigue guardando
// exactamente como siempre -- ver layoutForDoc en documents.js.
import {PickNewProjectFolder, PickExistingProjectFolder, PickMapFileToOpen, NewProject, OpenProject} from '../../../wailsjs/go/backend/App'
import {editor} from './core.js'
import {createNewMap, openProjectMap} from './documents.js'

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
// Nuevo mapa -- ya asociado a ese proyecto.
export async function createNewProject({name, tilesetsDir, imagesDir, tileWidth, tileHeight, mapWidth, mapHeight}) {
  const rootDir = await PickNewProjectFolder()
  if (!rootDir) return false
  const projectState = await NewProject(rootDir, name, tilesetsDir, imagesDir)
  const created = await createNewMap({tileWidth, tileHeight, mapWidth, mapHeight, noTileset: true})
  if (!created) return false
  applyProjectState(projectState)
  return true
}

// openExistingProject abre un proyecto existente (su tilesmith.json) y
// despues ofrece elegir uno de sus mapas para abrir, ya asociado al proyecto
// (ver openProjectMap en documents.js, necesario para que las subcarpetas de
// imagenes de cada tileset se recuperen bien). Si el usuario cancela ese
// segundo dialogo, cae a una pestaña nueva vacia, como antes -- no intenta
// adivinar cual mapa abrir por su cuenta.
export async function openExistingProject() {
  const rootDir = await PickExistingProjectFolder()
  if (!rootDir) return false
  const projectState = await OpenProject(rootDir)

  const mapPath = await PickMapFileToOpen(projectState.rootDir)
  if (mapPath) {
    return openProjectMap(mapPath, projectState)
  }

  const created = await createNewMap({tileWidth: 32, tileHeight: 32, mapWidth: 20, mapHeight: 15, noTileset: true})
  if (!created) return false
  applyProjectState(projectState)
  return true
}
