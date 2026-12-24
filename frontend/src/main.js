import {createApp} from 'vue'
import App from './App.vue'
import PrimeVue from 'primevue/config'
import Aura from '@primeuix/themes/aura'
import ToastService from 'primevue/toastservice'
import ConfirmationService from 'primevue/confirmationservice'
import 'primeicons/primeicons.css'
import './style.css';
import {loadSettings} from './store/settings'

const app = createApp(App)
app.use(PrimeVue, {
  theme: {
    preset: Aura,
    // Selector propio en vez del default "system": el modo oscuro lo elige
    // el usuario a mano (ver SettingsDialog.vue), no el sistema operativo.
    options: {darkModeSelector: '.app-dark'}
  }
})
app.use(ToastService)
app.use(ConfirmationService)

// Carga el idioma/tema guardado antes de montar, para que no haya flash del
// default (ingles, claro) antes de que se aplique lo guardado.
loadSettings().finally(() => app.mount('#app'))
