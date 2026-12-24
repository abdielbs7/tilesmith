// projects.js: proyecto liviano de Tilesmith -- un archivo
// `*.tilesmith-project.json` que agrupa nombre + en que subcarpeta van
// mapas/tilesets/imagenes nuevos (ver backend/project.go), para no dejar todo
// tirado plano en una sola carpeta. Totalmente opcional: un mapa sin proyecto
// (currentProjectPath vacio en core.js) se sigue guardando exactamente como
// siempre -- ver layoutForDoc en documents.js.
import {PickProjectSaveLocation, PickProjectFileToOpen, NewProject, OpenProject} from '../../../wailsjs/go/backend/App'
import {editor} from './core.js'
import {createNewMap} from './documents.js'

function suggestedProjectFileName(name) {
  const slug = name.trim().replace(/\s+/g, '-') || 'proyecto'
  return `${slug}.tilesmith-project.json`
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

// createNewProject pide nombre + tamano inicial del mapa (mismos campos que
// NewMapDialog.vue), crea el proyecto (3 subcarpetas + su .json) y abre de
// una un mapa nuevo vacio -- sin tileset, lo mismo que si se hubiera elegido
// "sin tileset todavia" en Nuevo mapa -- ya asociado a ese proyecto.
export async function createNewProject({name, tileWidth, tileHeight, mapWidth, mapHeight}) {
  const path = await PickProjectSaveLocation(suggestedProjectFileName(name))
  if (!path) return false
  const projectState = await NewProject(path, name)
  const created = await createNewMap({tileWidth, tileHeight, mapWidth, mapHeight, noTileset: true})
  if (!created) return false
  applyProjectState(projectState)
  return true
}

// openExistingProject abre un proyecto existente y, igual que
// createNewProject, deja lista una pestaña nueva vacia (sin tileset) ya
// asociada a el -- no intenta adivinar ni auto-abrir ningun mapa del
// proyecto, para eso se sigue usando "Abrir mapa" como siempre (navegando a
// la carpeta de mapas del proyecto a mano).
export async function openExistingProject() {
  const path = await PickProjectFileToOpen()
  if (!path) return false
  const projectState = await OpenProject(path)
  const created = await createNewMap({tileWidth: 32, tileHeight: 32, mapWidth: 20, mapHeight: 15, noTileset: true})
  if (!created) return false
  applyProjectState(projectState)
  return true
}
