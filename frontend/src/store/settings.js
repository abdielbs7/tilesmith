// Preferencias de la app (idioma, tema): a diferencia de store/editor/, que
// es el estado de un mapa abierto, esto no tiene mapa de por medio y vive
// mientras la app este abierta, persistido por el backend de Go entre
// reinicios (ver backend/settings.go).
import {reactive} from 'vue'
import {LoadSettings, SaveSettings} from '../../wailsjs/go/backend/App'
import {setLocale} from '../i18n'
import {applyTheme} from '../theme'

export const settings = reactive({language: 'en', dark: false, accent: 'emerald'})

function applyCurrent() {
  setLocale(settings.language)
  applyTheme({dark: settings.dark, accent: settings.accent})
}

// Se llama una vez al arrancar, antes de montar la app (ver main.js), para
// que no haya flash del idioma/tema por defecto antes de que cargue lo
// guardado.
export async function loadSettings() {
  const loaded = await LoadSettings()
  Object.assign(settings, loaded)
  applyCurrent()
}

// Usado por SettingsDialog.vue en cada cambio: aplica al instante y persiste,
// no hay boton "Guardar" aparte.
export async function updateSettings(partial) {
  Object.assign(settings, partial)
  applyCurrent()
  await SaveSettings({...settings})
}
