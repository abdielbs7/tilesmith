<script setup>
import {reactive, ref} from 'vue'
import Dialog from 'primevue/dialog'
import InputText from 'primevue/inputtext'
import InputNumber from 'primevue/inputnumber'
import Button from 'primevue/button'
import Message from 'primevue/message'
import {createNewProject} from '../store/editor'
import {strings} from '../strings'

const visible = defineModel('visible', {default: false})
const emit = defineEmits(['created'])

const form = reactive({
  name: '',
  tilesetsDir: 'tilesets',
  imagesDir: 'assets',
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
    const created = await createNewProject({...form})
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
  <Dialog v-model:visible="visible" :header="strings.newProjectDialog.header" modal :style="{width: '26rem'}">
    <div class="field">
      <label>{{ strings.newProjectDialog.nameLabel }}</label>
      <InputText v-model="form.name" :placeholder="strings.newProjectDialog.namePlaceholder" fluid/>
    </div>
    <div class="field">
      <label>{{ strings.newProjectDialog.tilesetsDirLabel }}</label>
      <InputText v-model="form.tilesetsDir" fluid/>
    </div>
    <div class="field">
      <label>{{ strings.newProjectDialog.imagesDirLabel }}</label>
      <InputText v-model="form.imagesDir" fluid/>
    </div>
    <div class="field">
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
    <p class="hint">{{ strings.newProjectDialog.hint }}</p>
    <Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
    <template #footer>
      <Button :label="strings.common.cancel" severity="secondary" text @click="visible = false"/>
      <Button :label="strings.newProjectDialog.create" icon="pi pi-folder-plus" :loading="creating" @click="onCreate"/>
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
