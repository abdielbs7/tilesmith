<script setup>
import {computed, ref} from 'vue'
import InputText from 'primevue/inputtext'
import InputNumber from 'primevue/inputnumber'
import Select from 'primevue/select'
import Checkbox from 'primevue/checkbox'
import Button from 'primevue/button'
import Slider from 'primevue/slider'
import {
  editor,
  activeLayer,
  propertiesOwner,
  addProperty,
  removeProperty,
  pickPropertyFileValue,
  beginSnapshotEdit,
  endSnapshotEdit,
  togglePanelCollapsed,
  COLLISION_OBJECT_TYPE,
  objectCollisionShapes,
  ensureObjectCollisionProperty,
  TILE_GROUP_OBJECT_TYPE,
  resolveTileGroupForInstance,
} from '../store/editor'
import {strings} from '../strings'
import ObjectCollisionDialog from './ObjectCollisionDialog.vue'
import TileGroupCollisionDialog from './TileGroupCollisionDialog.vue'

// Deshacer de las ediciones de valor (nombre, tipo/clase, propiedades, texto,
// opacidad): un solo par de manejadores delegados en el contenedor en vez de
// @focus/@blur campo por campo (focusin/focusout, a diferencia de focus/blur,
// burbujean, asi que uno solo alcanza para todos los inputs de adentro). Se
// excluyen los botones porque agregar/sacar una propiedad ya tiene su propio
// withUndoSnapshot — si no, el foco+blur del boton al hacer click generaria
// una segunda entrada de historial duplicada para el mismo cambio.
function onFocusIn(ev) {
  if (ev.target.tagName === 'BUTTON') return
  beginSnapshotEdit()
}
function onFocusOut(ev) {
  if (ev.target.tagName === 'BUTTON') return
  endSnapshotEdit()
}

const typeOptions = ['string', 'int', 'float', 'bool', 'color', 'file']

const owner = computed(() => propertiesOwner())
const isObject = computed(() => activeLayer()?.type === 'objectgroup' && editor.selectedObjectIndex !== null)
// Las formas de la capa "Colisiones (mapa)" (collision-objects.js) son
// auto-generadas: no tiene sentido que carguen nombre/clase/propiedades
// propias, asi que el panel les muestra solo un aviso fijo en vez de los
// campos normales de un objeto (ver objectFieldsSimplified mas abajo).
const isMapCollisionShape = computed(() => owner.value?.type === COLLISION_OBJECT_TYPE)

const objectCollisionDialogVisible = ref(false)
const objectCollisionCount = computed(() => objectCollisionShapes(owner.value).length)

function openObjectCollisionDialog() {
  ensureObjectCollisionProperty(owner.value)
  objectCollisionDialogVisible.value = true
}

// Un objeto estampado de un grupo de tiles NO lleva su propia colision (a
// diferencia de un objeto suelto o con gid, ver object-collision.js): la
// colision vive en la PLANTILLA del grupo (tileset.tilegroups[i].collision,
// referencia viva, ver tile-groups.js) para que todas sus copias la
// compartan -- aca solo se resuelve cual es esa plantilla, para mostrar un
// aviso y un atajo que abra su dialogo sin tener que ir a buscarla a mano en
// la paleta del tileset.
const isTileGroupInstance = computed(() => owner.value?.type === TILE_GROUP_OBJECT_TYPE)
const resolvedTileGroup = computed(() => (isTileGroupInstance.value ? resolveTileGroupForInstance(owner.value) : null))
const tileGroupCollisionDialogVisible = ref(false)

const headerIcon = computed(() => {
  if (!isObject.value) return 'pi pi-th-large'
  if (owner.value?.text) return 'pi pi-align-left'
  if (owner.value?.gid) return 'pi pi-images'
  return 'pi pi-map-marker'
})
const headerLabel = computed(() => {
  if (!isObject.value) return strings.propertiesPanel.layer
  if (owner.value?.text) return strings.propertiesPanel.textObject
  if (owner.value?.gid) return strings.propertiesPanel.tileObject
  return strings.propertiesPanel.object
})

const opacityPercent = computed({
  get: () => Math.round((owner.value?.opacity ?? 1) * 100),
  set: (value) => {
    if (owner.value) owner.value.opacity = value / 100
  },
})

function onTypeChange(prop) {
  if (prop.type === 'bool') prop.value = false
  else if (prop.type === 'int' || prop.type === 'float') prop.value = 0
  else if (prop.type === 'color') prop.value = '#ff0000'
  else prop.value = ''
}
</script>

<template>
  <div class="properties-panel" @focusin="onFocusIn" @focusout="onFocusOut">
    <div class="panel-collapse-header" @click="togglePanelCollapsed('properties')">
      <i class="pi" :class="editor.panelsCollapsed.properties ? 'pi-chevron-right' : 'pi-chevron-down'"></i>
      <span>{{ strings.app.panelProperties }}</span>
    </div>
    <template v-if="!editor.panelsCollapsed.properties">
    <p v-if="!owner" class="empty">{{ strings.propertiesPanel.noSelection }}</p>
    <template v-else>
      <div class="header">
        <i :class="headerIcon"></i>
        <span>{{ headerLabel }}</span>
      </div>

      <p v-if="isTileGroupInstance" class="map-collision-notice">
        <i class="pi pi-shield"></i>
        <span>{{ resolvedTileGroup ? strings.propertiesPanel.tileGroupCollisionNotice(resolvedTileGroup.group.name) : strings.propertiesPanel.tileGroupCollisionUnresolved }}</span>
        <Button v-if="resolvedTileGroup" :label="strings.propertiesPanel.editTileGroupCollisionFromInstance"
                icon="pi pi-shield" text size="small" @click="tileGroupCollisionDialogVisible = true"/>
      </p>

      <p v-if="isMapCollisionShape" class="map-collision-notice">
        <i class="pi pi-shield"></i>
        {{ strings.propertiesPanel.collisionShapeNotice }}
      </p>
      <template v-else>
      <div v-if="isObject" class="object-fields">
        <label>{{ strings.propertiesPanel.name }}</label>
        <InputText v-model="owner.name" size="small" :placeholder="strings.propertiesPanel.nameUnset"/>
        <label>{{ strings.propertiesPanel.typeClass }}</label>
        <InputText v-model="owner.type" size="small" :placeholder="strings.propertiesPanel.typeClassPlaceholder"/>
        <template v-if="owner.text">
          <label>{{ strings.propertiesPanel.text }}</label>
          <InputText v-model="owner.text.text" size="small" :placeholder="strings.propertiesPanel.textPlaceholder"/>
          <label>{{ strings.propertiesPanel.color }}</label>
          <input v-model="owner.text.color" type="color" class="color-input"/>
          <label>{{ strings.propertiesPanel.sizePx }}</label>
          <InputNumber v-model="owner.text.pixelsize" size="small" :min="1" fluid/>
        </template>
      </div>
      <div v-else class="opacity-field">
        <label>{{ strings.propertiesPanel.opacity }}</label>
        <div class="opacity-row">
          <InputNumber v-model="opacityPercent" size="small" :min="0" :max="100" suffix="%" class="percent-input"/>
          <Slider v-model="opacityPercent" :min="0" :max="100" class="opacity-slider"/>
        </div>
      </div>

      <div class="props-toolbar">
        <span>{{ strings.propertiesPanel.properties }}</span>
        <Button v-if="isObject && !isTileGroupInstance" icon="pi pi-shield" text size="small"
                :title="strings.propertiesPanel.addCollision" @click="openObjectCollisionDialog"/>
        <Button icon="pi pi-plus" text size="small" :title="strings.common.addProperty" @click="addProperty"/>
      </div>

      <div class="props-list">
        <div v-for="(prop, index) in (owner.properties || [])" :key="index" class="prop-row">
          <template v-if="isObject && prop.name === 'collision'">
            <span class="prop-name locked">{{ prop.name }}</span>
            <Button class="prop-value" :label="strings.propertiesPanel.editCollision(objectCollisionCount)"
                    icon="pi pi-shield" text size="small" @click="openObjectCollisionDialog"/>
          </template>
          <template v-else>
          <InputText v-model="prop.name" size="small" :placeholder="strings.common.namePlaceholder" class="prop-name"/>
          <Select v-model="prop.type" :options="typeOptions" size="small" class="prop-type" @change="onTypeChange(prop)"/>
          <InputText v-if="prop.type === 'string'" v-model="prop.value" size="small" class="prop-value"/>
          <InputNumber v-else-if="prop.type === 'int'" v-model="prop.value" size="small" class="prop-value" :use-grouping="false" fluid/>
          <InputNumber v-else-if="prop.type === 'float'" v-model="prop.value" size="small" class="prop-value"
                       :min-fraction-digits="0" :max-fraction-digits="4" :use-grouping="false" fluid/>
          <Checkbox v-else-if="prop.type === 'bool'" v-model="prop.value" binary class="prop-value"/>
          <input v-else-if="prop.type === 'color'" v-model="prop.value" type="color" class="color-input prop-value"/>
          <div v-else-if="prop.type === 'file'" class="prop-value file-value">
            <InputText v-model="prop.value" size="small" :placeholder="strings.propertiesPanel.filePathPlaceholder"/>
            <Button icon="pi pi-folder-open" text size="small" :title="strings.propertiesPanel.browseFile" @click="pickPropertyFileValue(prop)"/>
          </div>
          </template>
          <Button icon="pi pi-trash" text size="small" @click="removeProperty(index)"/>
        </div>
        <p v-if="!(owner.properties || []).length" class="empty small">{{ strings.common.noProperties }}</p>
      </div>
      </template>
    </template>
    </template>
    <ObjectCollisionDialog v-model:visible="objectCollisionDialogVisible"/>
    <TileGroupCollisionDialog v-model:visible="tileGroupCollisionDialogVisible"
        :tileset-index="resolvedTileGroup?.tilesetIndex" :group="resolvedTileGroup?.group"/>
  </div>
</template>

<style scoped>
.properties-panel {
  height: 100%;
  overflow: hidden;
  padding: 0.5rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  box-sizing: border-box;
}

/* Lista de propiedades: la unica parte que puede volverse larga (nombre,
   tipo, opacidad y el boton de "Agregar" arriba se quedan siempre visibles;
   solo las filas de abajo scrollean), mismo criterio que el scrollHeight=flex
   de LayersPanel.vue para el arbol de capas. */
.props-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

/* Encabezado clickeable para colapsar el panel entero y liberarle espacio a
   los otros 2 de la barra lateral (Tileset/Capas) -- mismo patron que ya se
   uso para las sub-secciones de TilesetPalette.vue (Terrain Sets, animacion)
   y para LayersPanel.vue. */
.panel-collapse-header {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  cursor: pointer;
  user-select: none;
  font-weight: 600;
  flex-shrink: 0;
}

.panel-collapse-header:hover {
  opacity: 0.85;
}

.header {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-weight: 600;
  opacity: 0.85;
}

.object-fields {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 0.4rem;
  align-items: center;
  font-size: 0.85rem;
}

.object-fields label {
  opacity: 0.7;
}

.color-input {
  width: 3rem;
  height: 1.75rem;
  padding: 0;
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 4px;
  background: none;
}

.opacity-field {
  font-size: 0.85rem;
}

.opacity-row {
  display: grid;
  grid-template-columns: 5.5rem 1fr;
  align-items: center;
  gap: 0.6rem;
}

.opacity-row .percent-input {
  width: 100%;
  min-width: 0;
}

.opacity-row .percent-input :deep(input) {
  min-width: 0;
}

.opacity-row .opacity-slider {
  width: 100%;
}

.opacity-field label {
  display: block;
  opacity: 0.7;
  margin-bottom: 0.5rem;
}

.props-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.85rem;
  opacity: 0.8;
  margin-top: 0.25rem;
}

.prop-row {
  display: flex;
  gap: 0.25rem;
  align-items: center;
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

.file-value {
  display: flex;
  align-items: center;
  gap: 0.15rem;
}

.file-value :deep(.p-inputtext) {
  flex: 1;
  min-width: 0;
}

.empty {
  opacity: 0.6;
  padding: 1rem;
  text-align: center;
}

.empty.small {
  padding: 0.5rem;
  font-size: 0.85rem;
}

.map-collision-notice {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  opacity: 0.7;
  font-size: 0.85rem;
  padding: 0.5rem 0;
}

.prop-name.locked {
  width: 35%;
  opacity: 0.7;
  font-size: 0.85rem;
  padding-left: 0.5rem;
}
</style>
