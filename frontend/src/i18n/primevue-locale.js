// Textos propios de PrimeVue (ej. "No available options" cuando el Tree de
// LayersPanel esta vacio) que no pasan por strings.js porque la forma de
// este objeto la fija PrimeVue, no esta app -- ver PrimeVueLocaleOptions en
// @primevue/core/config. Solo se traducen las claves que algun componente
// que de verdad usamos puede llegar a mostrar (Tree, Select, ConfirmDialog);
// el resto de esa interfaz (fechas, password, file upload) no aplica aca
// porque no usamos esos componentes.
export const primeLocales = {
  en: {
    emptyMessage: 'No available options',
    emptyFilterMessage: 'No results found',
    accept: 'Yes',
    reject: 'No',
    cancel: 'Cancel',
    clear: 'Clear',
  },
  es: {
    emptyMessage: 'Sin opciones disponibles',
    emptyFilterMessage: 'No se encontraron resultados',
    accept: 'Sí',
    reject: 'No',
    cancel: 'Cancelar',
    clear: 'Limpiar',
  },
}
