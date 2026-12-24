<script setup>
import {computed, reactive, watch} from 'vue'
import Dialog from 'primevue/dialog'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import Checkbox from 'primevue/checkbox'
import Button from 'primevue/button'
import {
  editor,
  resizeMap,
  addMapProperty,
  removeMapProperty,
  withUndoSnapshot,
  beginSnapshotEdit,
  endSnapshotEdit,
} from '../store/editor'
import {strings} from '../strings'

// Mismo patron delegado que PropertiesPanel.vue: un foco/blur que entra o
// sale de cualquier input de aca adentro abre/cierra una entrada de
// historial, salvo que sea un boton (esos ya tienen su propio
// withUndoSnapshot explicito, duplicarlo generaria una entrada de mas).
function onFocusIn(ev) {
  if (ev.target.tagName === 'BUTTON') return
  beginSnapshotEdit()
}
function onFocusOut(ev) {
  if (ev.target.tagName === 'BUTTON') return
  endSnapshotEdit()
}

const visible = defineModel('visible', {default: false})
const typeOptions = ['string', 'int', 'float', 'bool']

const resizeForm = reactive({width: 1, height: 1})
watch(visible, (open) => {
  if (open && editor.mapData) {
    resizeForm.width = editor.mapData.width
    resizeForm.height = editor.mapData.height
  }
})

function onResize() {
  resizeMap(resizeForm.width, resizeForm.height)
}

// El selector de color nativo solo entiende #RRGGBB; Tiled a veces guarda
// #AARRGGBB (alfa primero). Se lee recortando el alfa, se escribe siempre
// en 6 digitos (se pierde el alfa de origen si lo habia, caso raro).
const backgroundColor = computed({
  get: () => {
    const c = editor.mapData?.backgroundcolor
    if (!c) return '#000000'
    return c.length === 9 ? '#' + c.slice(3) : c
  },
  set: (value) => {
    if (editor.mapData) editor.mapData.backgroundcolor = value
  },
})

function clearBackgroundColor() {
  if (!editor.mapData) return
  withUndoSnapshot(() => {
    editor.mapData.backgroundcolor = ''
  })
}

function onPropertyTypeChange(prop) {
  if (prop.type === 'bool') prop.value = false
  else if (prop.type === 'int' || prop.type === 'float') prop.value = 0
  else prop.value = ''
}
</script>

<template>
  <Dialog v-model:visible="visible" :header="strings.mapPropertiesDialog.header" modal :style="{width: '28rem'}">
    <div v-if="editor.mapData" @focusin="onFocusIn" @focusout="onFocusOut">
      <div class="field">
        <label>{{ strings.mapPropertiesDialog.orientationLabel }}</label>
        <p class="readonly">
          {{ editor.mapData.orientation }} · {{ editor.mapData.tilewidth }}×{{ editor.mapData.tileheight }} px
          <span class="hint">{{ strings.mapPropertiesDialog.orientationHint }}</span>
        </p>
      </div>

      <div class="field">
        <label>{{ strings.mapPropertiesDialog.mapSizeLabel }}</label>
        <div class="row">
          <InputNumber v-model="resizeForm.width" :min="1" :placeholder="strings.common.width" fluid/>
          <InputNumber v-model="resizeForm.height" :min="1" :placeholder="strings.common.height" fluid/>
          <Button :label="strings.mapPropertiesDialog.resize" size="small" @click="onResize"/>
        </div>
        <p class="hint">{{ strings.mapPropertiesDialog.resizeHint }}</p>
      </div>

      <div class="field">
        <label>{{ strings.mapPropertiesDialog.backgroundColor }}</label>
        <div class="row">
          <input type="color" v-model="backgroundColor"/>
          <Button :label="strings.mapPropertiesDialog.noColor" text size="small" @click="clearBackgroundColor"/>
        </div>
      </div>

      <div class="field">
        <div class="props-header">
          <label>{{ strings.mapPropertiesDialog.customProperties }}</label>
          <Button icon="pi pi-plus" text size="small" :title="strings.common.addProperty" @click="addMapProperty"/>
        </div>
        <div v-for="(prop, index) in (editor.mapData.properties || [])" :key="index" class="prop-row">
          <InputText v-model="prop.name" size="small" :placeholder="strings.common.namePlaceholder" class="prop-name"/>
          <Select v-model="prop.type" :options="typeOptions" size="small" class="prop-type" @change="onPropertyTypeChange(prop)"/>
          <InputText v-if="prop.type === 'string'" v-model="prop.value" size="small" class="prop-value"/>
          <InputNumber v-else-if="prop.type === 'int'" v-model="prop.value" size="small" class="prop-value" :use-grouping="false" fluid/>
          <InputNumber v-else-if="prop.type === 'float'" v-model="prop.value" size="small" class="prop-value"
                       :min-fraction-digits="0" :max-fraction-digits="4" :use-grouping="false" fluid/>
          <Checkbox v-else-if="prop.type === 'bool'" v-model="prop.value" binary class="prop-value"/>
          <Button icon="pi pi-trash" text size="small" @click="removeMapProperty(index)"/>
        </div>
        <p v-if="!(editor.mapData.properties || []).length" class="hint">{{ strings.common.noProperties }}</p>
      </div>
    </div>
    <template #footer>
      <Button :label="strings.mapPropertiesDialog.close" @click="visible = false"/>
    </template>
  </Dialog>
</template>

<style scoped>
.field {
  margin-bottom: 1.1rem;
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
  align-items: center;
}

.row :deep(.p-inputnumber) {
  flex: 1;
  min-width: 0;
}

.readonly {
  margin: 0;
}

.hint {
  margin: 0.35rem 0 0;
  font-size: 0.78rem;
  opacity: 0.6;
}

.props-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.props-header label {
  margin-bottom: 0;
}

.prop-row {
  display: flex;
  gap: 0.25rem;
  align-items: center;
  margin-top: 0.4rem;
}

.prop-name {
  width: 35%;
}

.prop-type {
  width: 30%;
}

.prop-value {
  flex: 1;
  min-width: 0;
}
</style>
