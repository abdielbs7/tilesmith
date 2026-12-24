<script setup>
import {computed, nextTick, ref} from 'vue'
import Tree from 'primevue/tree'
import Button from 'primevue/button'
import {
  editor,
  addTileLayer,
  addObjectLayer,
  removeLayer,
  moveLayer,
  reorderLayers,
  toggleLayerVisibility,
  toggleLayerLocked,
  setActiveLayer,
  beginSnapshotEdit,
  endSnapshotEdit,
  togglePanelCollapsed,
} from '../store/editor'
import {strings} from '../strings'

// Renombrar: doble click en el nombre lo cambia por un <input> nativo (no
// InputText de PrimeVue, para poder enfocarlo con una ref de DOM directa en
// vez de pelear con la instancia del componente). El historial se bracketea
// igual que en PropertiesPanel/MapPropertiesDialog: begin al enfocar, end al
// perder el foco.
const editingIndex = ref(null)
const renameInputEl = ref(null)

function startRename(index) {
  editingIndex.value = index
  nextTick(() => {
    renameInputEl.value?.focus()
    renameInputEl.value?.select()
  })
}

function stopRename() {
  editingIndex.value = null
}

function onFocusIn(ev) {
  if (ev.target.tagName === 'BUTTON') return
  beginSnapshotEdit()
}
function onFocusOut(ev) {
  if (ev.target.tagName === 'BUTTON') return
  endSnapshotEdit()
}

// La capa en el indice 0 del mapa es el fondo (se dibuja primero). Aca se
// lista al reves (como Photoshop/Tiled): la que se dibuja mas arriba
// (indice mas alto) aparece primero en la lista, para que "Subir" mueva la
// capa hacia arriba tanto en el dibujo como en esta lista.
const nodes = computed(() => {
  if (!editor.mapData) return []
  return editor.mapData.layers
      // droppable: false desactiva solo la zona "soltar ENCIMA" (que en el
      // arbol de PrimeVue significa anidar como hijo) -- las zonas de soltar
      // arriba/abajo de una fila (reordenar como hermanos) siguen andando,
      // que es lo unico que tiene sentido para una lista plana de capas.
      .map((layer, index) => ({key: String(index), label: layer.name, droppable: false}))
      .reverse()
})

const selectionKeys = computed(() => ({[String(editor.activeLayerIndex)]: true}))

function onNodeSelect(node) {
  setActiveLayer(Number(node.key))
}

// El drop ya viene con el array de nodos reordenado (en el orden VISUAL,
// invertido); se da vuelta para volver al orden real de mapData.layers y se
// extraen los indices originales (el key de cada nodo) en ese orden nuevo.
function onNodeDrop(event) {
  const newIndices = [...event.value].reverse().map((node) => Number(node.key))
  reorderLayers(newIndices)
}

function layerAt(index) {
  return editor.mapData.layers[index]
}
</script>

<template>
  <div class="layers-panel" @focusin="onFocusIn" @focusout="onFocusOut">
    <div class="panel-collapse-header" @click="togglePanelCollapsed('layers')">
      <i class="pi" :class="editor.panelsCollapsed.layers ? 'pi-chevron-right' : 'pi-chevron-down'"></i>
      <span>{{ strings.app.panelLayers }}</span>
    </div>
    <template v-if="!editor.panelsCollapsed.layers">
      <div class="layers-toolbar">
        <Button icon="pi pi-th-large" text size="small" @click="addTileLayer" :title="strings.layersPanel.addTileLayer"/>
        <Button icon="pi pi-objects-column" text size="small" @click="addObjectLayer" :title="strings.layersPanel.addObjectLayer"/>
        <Button icon="pi pi-trash" text size="small" :disabled="editor.mapData?.layers.length <= 1"
                @click="removeLayer(editor.activeLayerIndex)" :title="strings.layersPanel.removeLayer"/>
        <Button icon="pi pi-arrow-up" text size="small" :disabled="editor.activeLayerIndex >= editor.mapData?.layers.length - 1"
                @click="moveLayer(editor.activeLayerIndex, 1)" :title="strings.layersPanel.moveUp"/>
        <Button icon="pi pi-arrow-down" text size="small" :disabled="editor.activeLayerIndex <= 0"
                @click="moveLayer(editor.activeLayerIndex, -1)" :title="strings.layersPanel.moveDown"/>
      </div>
      <Tree
          :value="nodes"
          selectionMode="single"
          :selectionKeys="selectionKeys"
          :draggableNodes="true"
          :droppableNodes="true"
          @node-select="onNodeSelect"
          @node-drop="onNodeDrop"
      >
        <template #default="{node}">
          <span class="layer-row">
            <i
                class="pi"
                :class="layerAt(Number(node.key)).visible ? 'pi-eye' : 'pi-eye-slash'"
                @click.stop="toggleLayerVisibility(Number(node.key))"
                :title="strings.layersPanel.toggleVisibility"
            ></i>
            <i
                class="pi"
                :class="layerAt(Number(node.key)).locked ? 'pi-lock' : 'pi-lock-open'"
                @click.stop="toggleLayerLocked(Number(node.key))"
                :title="strings.layersPanel.toggleLocked"
            ></i>
            <i
                class="pi type-icon"
                :class="layerAt(Number(node.key)).type === 'objectgroup' ? 'pi-objects-column' : 'pi-th-large'"
                :title="layerAt(Number(node.key)).type === 'objectgroup' ? strings.layersPanel.objectLayer : strings.layersPanel.tileLayer"
            ></i>
            <input
                v-if="editingIndex === Number(node.key)"
                ref="renameInputEl"
                v-model="layerAt(Number(node.key)).name"
                class="rename-input"
                @click.stop
                @keydown.enter="$event.target.blur()"
                @keydown.escape="stopRename"
                @blur="stopRename"
            />
            <span v-else @dblclick="startRename(Number(node.key))" :title="strings.layersPanel.renameHint">{{ node.label }}</span>
          </span>
        </template>
      </Tree>
    </template>
  </div>
</template>

<style scoped>
.layers-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
}

/* Encabezado clickeable para colapsar el panel entero y liberarle espacio a
   los otros 2 de la barra lateral (Tileset/Propiedades) -- mismo patron que
   ya se uso para las sub-secciones de TilesetPalette.vue (Terrain Sets,
   animacion). */
.panel-collapse-header {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.4rem 0.5rem;
  cursor: pointer;
  user-select: none;
  font-weight: 600;
  flex-shrink: 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
}

.panel-collapse-header:hover {
  opacity: 0.85;
}

.layers-toolbar {
  display: flex;
  gap: 0.1rem;
  padding: 0.25rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  flex-shrink: 0;
}

.layer-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.layer-row .pi {
  cursor: pointer;
  opacity: 0.8;
}

.layer-row .type-icon {
  cursor: default;
  opacity: 0.5;
  font-size: 0.85rem;
}

.rename-input {
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.3);
  border-radius: 3px;
  color: inherit;
  font: inherit;
  padding: 0 0.25rem;
  min-width: 0;
  flex: 1;
}

:deep(.p-tree) {
  height: 100%;
  border: none;
  border-radius: 0;
}
</style>
