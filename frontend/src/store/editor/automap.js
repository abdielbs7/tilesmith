// automap.js conecta el auto-mapeo del backend (ver backend/automap para el
// algoritmo en si) con el mapa que se esta editando.
import {PickAutoMapRuleFile, ApplyAutoMap} from '../../../wailsjs/go/backend/App'
import {editor, markDirty} from './core.js'

// applyAutoMap pide un mapa de reglas y lo corre sobre el mapa actual. Es una
// operacion grande y de una sola vez, asi que --- a diferencia de pintar ---
// no pasa por el historial de deshacer: lo limpia en vez de sumarse a el,
// para no dejarlo en un estado a medias si alguien deshiciera justo un
// cambio que el auto-mapeo tambien toco. Devuelve null si se cancelo el
// dialogo, si no cuantas reglas matchearon.
export async function applyAutoMap() {
  if (!editor.mapData) return null
  const ruleMapPath = await PickAutoMapRuleFile()
  if (!ruleMapPath) return null
  const result = await ApplyAutoMap({
    mapData: editor.mapData,
    tilesets: editor.tilesets.map((bundle) => bundle.tileset),
    ruleMapPath,
  })
  editor.mapData = result.mapData
  editor.history.past = []
  editor.history.future = []
  markDirty()
  return result.rulesApplied
}
