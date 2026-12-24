<script setup>
import {computed, reactive, ref, watch} from 'vue'
import Dialog from 'primevue/dialog'
import InputNumber from 'primevue/inputnumber'
import SelectButton from 'primevue/selectbutton'
import Button from 'primevue/button'
import Message from 'primevue/message'
import {editor, addTilesetToMap} from '../store/editor'

const visible = defineModel('visible', {default: false})

const modeOptions = [
  {value: 'single', label: 'Imagen única'},
  {value: 'collection', label: 'Colección de imágenes'},
]
const mode = ref('single')
const isCollection = computed(() => mode.value === 'collection')

const form = reactive({tileWidth: 32, tileHeight: 32})

// Al abrir, parte del tamaño de tile del mapa como sugerencia (lo más común
// es que un tileset nuevo comparta grilla con el resto), pero se puede
// cambiar: un mapa puede tener tilesets de distinto tamaño de tile, como en
// Tiled real.
watch(visible, (v) => {
  if (!v || !editor.mapData) return
  mode.value = 'single'
  form.tileWidth = editor.mapData.tilewidth
  form.tileHeight = editor.mapData.tileheight
})

const adding = ref(false)
const error = ref('')

async function onAdd() {
  error.value = ''
  adding.value = true
  try {
    const added = await addTilesetToMap({collection: isCollection.value, tileWidth: form.tileWidth, tileHeight: form.tileHeight})
    if (added) visible.value = false
  } catch (e) {
    error.value = String(e)
  } finally {
    adding.value = false
  }
}
</script>

<template>
  <Dialog v-model:visible="visible" header="Agregar tileset" modal :style="{width: '24rem'}">
    <div class="field">
      <label>Tipo de tileset</label>
      <SelectButton v-model="mode" :options="modeOptions" optionLabel="label" optionValue="value" :allowEmpty="false"/>
      <p v-if="isCollection" class="hint">
        Una imagen por tile (ej. un edificio por archivo), cada una de su propio tamaño — se elige a continuación.
      </p>
    </div>
    <div v-if="!isCollection" class="field">
      <label>Tamaño de tile (px)</label>
      <div class="row">
        <InputNumber v-model="form.tileWidth" :min="1" placeholder="Ancho" fluid/>
        <InputNumber v-model="form.tileHeight" :min="1" placeholder="Alto" fluid/>
      </div>
    </div>
    <Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
    <template #footer>
      <Button label="Cancelar" severity="secondary" text @click="visible = false"/>
      <Button :label="isCollection ? 'Elegir imágenes y agregar' : 'Elegir imagen y agregar'" icon="pi pi-image"
              :loading="adding" @click="onAdd"/>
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
