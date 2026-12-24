<script setup>
import {computed, reactive, ref} from 'vue'
import Dialog from 'primevue/dialog'
import InputNumber from 'primevue/inputnumber'
import SelectButton from 'primevue/selectbutton'
import Button from 'primevue/button'
import Message from 'primevue/message'
import {createNewMap} from '../store/editor'

const visible = defineModel('visible', {default: false})
const emit = defineEmits(['created'])

const modeOptions = [
  {value: 'single', label: 'Imagen única'},
  {value: 'collection', label: 'Colección de imágenes'},
]
const mode = ref('single')
const isCollection = computed(() => mode.value === 'collection')

const form = reactive({
  tileWidth: 32,
  tileHeight: 32,
  mapWidth: 20,
  mapHeight: 15,
})

const creating = ref(false)
const error = ref('')

async function onCreate() {
  error.value = ''
  creating.value = true
  try {
    const created = await createNewMap({...form, collection: isCollection.value})
    if (created) {
      visible.value = false
      emit('created')
    }
  } catch (e) {
    error.value = String(e)
  } finally {
    creating.value = false
  }
}
</script>

<template>
  <Dialog v-model:visible="visible" header="Nuevo mapa" modal :style="{width: '26rem'}">
    <div class="field">
      <label>Tipo de tileset</label>
      <SelectButton v-model="mode" :options="modeOptions" optionLabel="label" optionValue="value" :allowEmpty="false"/>
      <p v-if="isCollection" class="hint">
        Una imagen por tile (ej. un edificio por archivo), cada una de su propio tamaño — se elige al crear.
      </p>
    </div>
    <div v-if="!isCollection" class="field">
      <label>Tamaño de tile (px)</label>
      <div class="row">
        <InputNumber v-model="form.tileWidth" :min="1" placeholder="Ancho" fluid/>
        <InputNumber v-model="form.tileHeight" :min="1" placeholder="Alto" fluid/>
      </div>
    </div>
    <div class="field">
      <label>Tamaño del mapa (tiles)</label>
      <div class="row">
        <InputNumber v-model="form.mapWidth" :min="1" placeholder="Ancho" fluid/>
        <InputNumber v-model="form.mapHeight" :min="1" placeholder="Alto" fluid/>
      </div>
    </div>
    <Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
    <template #footer>
      <Button label="Cancelar" severity="secondary" text @click="visible = false"/>
      <Button :label="isCollection ? 'Elegir imágenes y crear' : 'Elegir imagen y crear'" icon="pi pi-image"
              :loading="creating" @click="onCreate"/>
    </template>
  </Dialog>
</template>

<style scoped>
.field {
  margin-bottom: 1rem;
}

.field label {
  display: block;
  margin-bottom: 0.4rem;
  font-size: 0.9rem;
  opacity: 0.8;
}

.row {
  display: flex;
  gap: 0.5rem;
}

.row :deep(.p-inputnumber) {
  flex: 1;
  min-width: 0;
}

.hint {
  margin: 0.5rem 0 0;
  font-size: 0.78rem;
  opacity: 0.6;
}
</style>
