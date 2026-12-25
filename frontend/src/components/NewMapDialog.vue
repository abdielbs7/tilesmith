<script setup>
import {computed, reactive, ref} from 'vue'
import Dialog from 'primevue/dialog'
import InputNumber from 'primevue/inputnumber'
import SelectButton from 'primevue/selectbutton'
import Button from 'primevue/button'
import Message from 'primevue/message'
import {createNewMap} from '../store/editor'
import {strings} from '../strings'

const visible = defineModel('visible', {default: false})
const emit = defineEmits(['created'])

const modeOptions = [
  {value: 'single', label: strings.common.singleImage},
  {value: 'collection', label: strings.common.collection},
  {value: 'none', label: strings.common.noTilesetYet},
]
const mode = ref('single')
const isCollection = computed(() => mode.value === 'collection')
const isNoTileset = computed(() => mode.value === 'none')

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
    const created = await createNewMap({...form, collection: isCollection.value, noTileset: isNoTileset.value})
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
  <Dialog v-model:visible="visible" :header="strings.newMapDialog.header" modal :style="{width: '26rem'}">
    <div class="field">
      <label>{{ strings.common.tilesetTypeLabel }}</label>
      <SelectButton v-model="mode" :options="modeOptions" optionLabel="label" optionValue="value" :allowEmpty="false"/>
      <p v-if="isCollection" class="hint">
        {{ strings.newMapDialog.collectionHint }}
      </p>
    </div>
    <div v-if="!isCollection" class="field">
      <label>{{ strings.common.tileSizeLabel }}</label>
      <div class="row">
        <InputNumber v-model="form.tileWidth" :min="1" :placeholder="strings.common.width" fluid/>
        <InputNumber v-model="form.tileHeight" :min="1" :placeholder="strings.common.height" fluid/>
      </div>
    </div>
    <div class="field">
      <label>{{ strings.newMapDialog.mapSizeLabel }}</label>
      <div class="row">
        <InputNumber v-model="form.mapWidth" :min="1" :placeholder="strings.common.width" fluid/>
        <InputNumber v-model="form.mapHeight" :min="1" :placeholder="strings.common.height" fluid/>
      </div>
    </div>
    <Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
    <template #footer>
      <Button :label="strings.common.cancel" severity="secondary" text @click="visible = false"/>
      <Button
          :label="isNoTileset ? strings.newMapDialog.createLabel : (isCollection ? strings.newMapDialog.chooseImagesAndCreate : strings.newMapDialog.chooseImageAndCreate)"
          :icon="isNoTileset ? 'pi pi-check' : 'pi pi-image'"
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
