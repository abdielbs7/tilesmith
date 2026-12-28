<script setup>
import {reactive, ref, watch} from 'vue'
import Dialog from 'primevue/dialog'
import InputText from 'primevue/inputtext'
import Button from 'primevue/button'
import Message from 'primevue/message'
import {useConfirm} from 'primevue/useconfirm'
import {editor, renameTileset} from '../store/editor'
import {strings} from '../strings'

const visible = defineModel('visible', {default: false})
const props = defineProps({index: {type: Number, required: true}})

const confirm = useConfirm()
const form = reactive({name: '', imageSubdir: ''})
const saving = ref(false)
const error = ref('')

// Al abrir, siempre parte del nombre/subcarpeta ACTUALES de este tileset --
// tanto para renombrarlo recien agregado (antes de guardar nunca) como para
// uno ya guardado hace rato, es el mismo dialogo.
watch(visible, (v) => {
  if (!v) return
  const bundle = editor.tilesets[props.index]
  form.name = bundle?.tileset?.name ?? ''
  form.imageSubdir = bundle?.imageSubdir ?? ''
  error.value = ''
})

async function doRename() {
  error.value = ''
  saving.value = true
  try {
    await renameTileset(props.index, {name: form.name.trim(), imageSubdir: form.imageSubdir.trim()})
    visible.value = false
  } catch (e) {
    error.value = String(e)
  } finally {
    saving.value = false
  }
}

// Si el mapa ya se guardo alguna vez, puede haber de verdad un .json (y una
// imagen) en disco con el nombre/carpeta viejos -- avisar ANTES de tocar
// nada, porque esa parte (a diferencia del cambio en memoria) no tiene
// deshacer. Si nunca se guardo, no hay nada en disco todavia: ni se pregunta.
function onSave() {
  if (!form.name.trim()) return
  const everSaved = !!editor.currentMapPath
  if (!everSaved) {
    doRename()
    return
  }
  confirm.require({
    header: strings.renameTilesetDialog.confirmHeader,
    message: strings.renameTilesetDialog.confirmMessage(editor.tilesets[props.index]?.tileset?.name ?? ''),
    acceptLabel: strings.renameTilesetDialog.save,
    rejectLabel: strings.common.cancel,
    accept: doRename,
  })
}
</script>

<template>
  <Dialog v-model:visible="visible" :header="strings.renameTilesetDialog.header" modal :style="{width: '24rem'}">
    <div class="field">
      <label>{{ strings.renameTilesetDialog.nameLabel }}</label>
      <InputText v-model="form.name" fluid/>
    </div>
    <div class="field">
      <label>{{ strings.renameTilesetDialog.subdirLabel }}</label>
      <InputText v-model="form.imageSubdir" :placeholder="strings.renameTilesetDialog.subdirPlaceholder" fluid/>
      <p class="hint">{{ strings.renameTilesetDialog.subdirHint }}</p>
    </div>
    <Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
    <template #footer>
      <Button :label="strings.common.cancel" severity="secondary" text @click="visible = false"/>
      <Button :label="strings.renameTilesetDialog.save" icon="pi pi-pencil" :loading="saving" :disabled="!form.name.trim()" @click="onSave"/>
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

.hint {
  margin: 0.5rem 0 0;
  font-size: 0.78rem;
  opacity: 0.6;
}
</style>
