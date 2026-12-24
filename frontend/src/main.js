import {createApp} from 'vue'
import App from './App.vue'
import PrimeVue from 'primevue/config'
import Aura from '@primeuix/themes/aura'
import ToastService from 'primevue/toastservice'
import ConfirmationService from 'primevue/confirmationservice'
import 'primeicons/primeicons.css'
import './style.css';

// Textos por defecto de PrimeVue (en inglés) que, sin esto, se cuelan en una
// interfaz que por lo demás está toda en español — "No available options" en
// el panel de capas vacío fue justo uno de estos, detectado dos veces porque
// el prop emptyMessage de un componente puntual no alcanza: hace falta este
// locale global para que ningún componente (actual o futuro) quede en inglés.
const esLocale = {
  startsWith: 'Empieza con', contains: 'Contiene', notContains: 'No contiene',
  endsWith: 'Termina con', equals: 'Igual a', notEquals: 'Distinto de',
  noFilter: 'Sin filtro', lt: 'Menor que', lte: 'Menor o igual que',
  gt: 'Mayor que', gte: 'Mayor o igual que', dateIs: 'Fecha es', dateIsNot: 'Fecha no es',
  dateBefore: 'Fecha antes de', dateAfter: 'Fecha después de',
  clear: 'Limpiar', apply: 'Aplicar', matchAll: 'Coincidir todos', matchAny: 'Coincidir alguno',
  addRule: 'Agregar regla', removeRule: 'Quitar regla', accept: 'Sí', reject: 'No',
  choose: 'Elegir', upload: 'Subir', cancel: 'Cancelar', completed: 'Completado', pending: 'Pendiente',
  fileSizeTypes: ['B', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'],
  dayNames: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'],
  dayNamesShort: ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'],
  dayNamesMin: ['D', 'L', 'M', 'X', 'J', 'V', 'S'],
  monthNames: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
  monthNamesShort: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'],
  chooseYear: 'Elegir año', chooseMonth: 'Elegir mes', chooseDate: 'Elegir fecha',
  prevDecade: 'Década anterior', nextDecade: 'Década siguiente',
  prevYear: 'Año anterior', nextYear: 'Año siguiente',
  prevMonth: 'Mes anterior', nextMonth: 'Mes siguiente',
  prevHour: 'Hora anterior', nextHour: 'Hora siguiente',
  prevMinute: 'Minuto anterior', nextMinute: 'Minuto siguiente',
  prevSecond: 'Segundo anterior', nextSecond: 'Segundo siguiente',
  am: 'a. m.', pm: 'p. m.', today: 'Hoy', weekHeader: 'Sem', firstDayOfWeek: 1,
  dateFormat: 'dd/mm/yy', weak: 'Débil', medium: 'Media', strong: 'Fuerte',
  passwordPrompt: 'Ingresá una contraseña', emptyFilterMessage: 'Sin resultados',
  searchMessage: '{0} resultados disponibles', selectionMessage: '{0} elementos seleccionados',
  emptySelectionMessage: 'Sin elementos seleccionados', emptySearchMessage: 'No se encontraron resultados',
  emptyMessage: 'Sin opciones disponibles', fileChosenMessage: '{0} archivo(s)', noFileChosenMessage: 'Sin archivos elegidos',
  aria: {
    trueLabel: 'Verdadero', falseLabel: 'Falso', nullLabel: 'Sin selección',
    star: '1 estrella', stars: '{star} estrellas', selectAll: 'Todos seleccionados', unselectAll: 'Todos deseleccionados',
    close: 'Cerrar', previous: 'Anterior', next: 'Siguiente', navigation: 'Navegación', scrollTop: 'Ir arriba',
    moveUp: 'Mover arriba', moveTop: 'Mover al principio', moveDown: 'Mover abajo', moveBottom: 'Mover al final',
    moveToTarget: 'Mover al destino', moveToSource: 'Mover al origen',
    moveAllToTarget: 'Mover todos al destino', moveAllToSource: 'Mover todos al origen',
    pageLabel: 'Página {page}', firstPageLabel: 'Primera página', lastPageLabel: 'Última página',
    nextPageLabel: 'Página siguiente', prevPageLabel: 'Página anterior', rowsPerPageLabel: 'Filas por página',
    jumpToPageDropdownLabel: 'Ir a la página', jumpToPageInputLabel: 'Ir a la página',
    selectRow: 'Fila seleccionada', unselectRow: 'Fila deseleccionada', expandRow: 'Fila expandida', collapseRow: 'Fila colapsada',
    showFilterMenu: 'Mostrar menú de filtro', hideFilterMenu: 'Ocultar menú de filtro',
    filterOperator: 'Operador de filtro', filterConstraint: 'Condición de filtro',
    editRow: 'Editar fila', saveEdit: 'Guardar edición', cancelEdit: 'Cancelar edición',
    listView: 'Vista de lista', gridView: 'Vista de grilla', slide: 'Diapositiva', slideNumber: '{slideNumber}',
    zoomImage: 'Ampliar imagen', zoomIn: 'Acercar', zoomOut: 'Alejar',
    rotateRight: 'Rotar a la derecha', rotateLeft: 'Rotar a la izquierda', listLabel: 'Opciones',
  },
}

const app = createApp(App)
app.use(PrimeVue, {
  locale: esLocale,
  theme: {
    preset: Aura
  }
})
app.use(ToastService)
app.use(ConfirmationService)
app.mount('#app')
