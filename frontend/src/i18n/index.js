// i18n casero: no usamos vue-i18n porque varias claves de strings.js son
// funciones de interpolacion (ej. opacity(percent), tileTitle(id)) llamadas
// directo como funcion de JS en los componentes; reescribir esos call-sites a
// t('key', {n}) para adoptar una libreria no aporta nada aca. En cambio,
// "strings" es un objeto reactivo que los componentes siguen leyendo como
// strings.seccion.clave de siempre, y setLocale() muta sus propiedades in situ
// (no lo reemplaza) para que Vue dispare la reactividad en todo lado sin que
// ningun componente tenga que cambiar.
import { reactive, ref } from 'vue'
import { en } from './en'
import { es } from './es'

const locales = { en, es }

export const locale = ref('en')

export const strings = reactive(toPlain(en))

function toPlain(obj) {
  // Copia de un nivel: alcanza para separar esta copia reactiva de "en" (que
  // setLocale va a mutar) del objeto original, sin pisar sus propiedades.
  // No se usa structuredClone porque no puede clonar funciones, y varias
  // entradas son funciones de interpolacion (ej. opacity: (percent) => ...).
  const out = {}
  for (const [section, entries] of Object.entries(obj)) {
    out[section] = { ...entries }
  }
  return out
}

export function setLocale(code) {
  const data = locales[code] || locales.en
  for (const section of Object.keys(strings)) {
    Object.assign(strings[section], data[section])
  }
  locale.value = locales[code] ? code : 'en'
}

export const availableLocales = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español' },
]
