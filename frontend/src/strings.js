// Re-export de i18n/index.js: los componentes siguen importando "strings"
// desde aca sin cambiar nada; la implementacion real (ingles/espanol,
// cambio de idioma reactivo) vive en ./i18n.
export { strings, locale, setLocale, availableLocales } from './i18n'
