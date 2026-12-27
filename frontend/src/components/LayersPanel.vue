<script setup>
import {computed, nextTick, ref, watch} from 'vue'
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
  moveObjectToLayer,
  beginSnapshotEdit,
  endSnapshotEdit,
  togglePanelCollapsed,
  COLLISION_OBJECT_TYPE,
} from '../store/editor'
import {strings} from '../strings'

// Renombrar: doble click en el nombre lo cambia por un <input> nativo (no
// InputText de PrimeVue, para poder enfocarlo con una ref de DOM directa en
// vez de pelear con la instancia del componente). El historial se bracketea
// igual que en PropertiesPanel/MapPropertiesDialog: begin al enfocar, end al
// perder el foco.
//
// El guard tiene que pedir puntualmente un <input> (no solo "que no sea un
// BUTTON"): cada <li> de fila del Tree de PrimeVue es foco-able (tabindex,
// role="treeitem", para navegacion con teclado), asi que un simple click para
// ACTIVAR una capa tambien lo enfoca -- sin este chequeo, ese click abria un
// begin/end de edicion de mentira que podia pisar (pendingSnapshotBefore es
// una sola variable global en history.js, compartida con MapCanvas.vue) el
// snapshot real de un gesto genuino en curso en otro lado, como arrastrar el
// marcador de un grupo de tiles.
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
  if (ev.target.tagName !== 'INPUT') return
  beginSnapshotEdit()
}
function onFocusOut(ev) {
  if (ev.target.tagName !== 'INPUT') return
  endSnapshotEdit()
}

// Icono y etiqueta de un objeto en el arbol: el id va siempre delante del
// nombre porque Tiled no obliga a que los nombres sean unicos dentro de una
// misma capa (confirmado por el propio usuario: dos marcadores "house_t3"
// distintos en su mapa), asi que el nombre solo no alcanza para diferenciar
// uno de otro en la lista.
function objectLabel(obj) {
  return `#${obj.id} ${obj.name || strings.propertiesPanel.nameUnset}`
}

function objectIcon(obj) {
  if (obj.text) return 'pi-align-left'
  if (obj.gid) return 'pi-images'
  return 'pi-map-marker'
}

// La capa en el indice 0 del mapa es el fondo (se dibuja primero). Aca se
// lista al reves (como Photoshop/Tiled): la que se dibuja mas arriba
// (indice mas alto) aparece primero en la lista, para que "Subir" mueva la
// capa hacia arriba tanto en el dibujo como en esta lista.
//
// Arbol de 2 niveles: cada capa de objetos se puede desplegar para ver sus
// objetos (en el orden real del array, SIN invertir -- a diferencia de la
// lista de capas, exponer el mismo orden que tiene el JSON es justo lo que
// se pidio, y ademas evita tener que recalcular indices al revés al mover un
// objeto por arrastre). El key de un objeto es "indiceDeCapa:indiceDeObjeto"
// (ver onNodeDrop/onNodeSelect/selectionKeys, que lo parsean para saber a que
// capa y que posicion dentro de ella se refiere).
const nodes = computed(() => {
  if (!editor.mapData) return []
  return editor.mapData.layers
      .map((layer, index) => ({
        key: String(index),
        label: layer.name,
        // droppable habilita la zona "soltar ENCIMA" (anidar como hijo) solo
        // en una capa de objetos, que es adonde tiene sentido que caiga un
        // objeto arrastrado desde otra capa; onNodeDrop igual rechaza a mano
        // el caso de arrastrar una CAPA (no un objeto) y soltarla ahi, porque
        // una capa nunca puede anidarse dentro de otra.
        droppable: layer.type === 'objectgroup',
        children: layer.type === 'objectgroup'
            ? (layer.objects || []).map((obj, objIndex) => ({
                key: `${index}:${objIndex}`,
                label: objectLabel(obj),
                icon: objectIcon(obj),
                droppable: false,
                // Las formas de la capa "Colisiones (mapa)" son auto-generadas
                // (ver collision-objects.js): no tiene sentido poder
                // arrastrarlas a otra capa o reordenarlas a mano en el
                // arbol, asi que quedan fijas aca (PrimeVue Tree respeta
                // draggable:false por nodo) -- se siguen pudiendo mover/
                // redimensionar en el canvas del mapa, sin cambios ahi.
                draggable: obj.type !== COLLISION_OBJECT_TYPE,
              }))
            : undefined,
      }))
      .reverse()
})

const selectionKeys = computed(() => {
  const key = editor.selectedObjectIndex !== null
      ? `${editor.activeLayerIndex}:${editor.selectedObjectIndex}`
      : String(editor.activeLayerIndex)
  return {[key]: true}
})

// Desplegar sola la capa del objeto activo cuando ese objeto se selecciona
// desde OTRO lado (el canvas) y no desde este arbol -- si no, el usuario
// nunca veria reflejada ahi la seleccion a menos que ya la hubiera
// desplegado el mismo a mano.
const expandedKeys = ref({})
watch(() => [editor.activeLayerIndex, editor.selectedObjectIndex], ([layerIndex, objectIndex]) => {
  if (objectIndex !== null) expandedKeys.value = {...expandedKeys.value, [String(layerIndex)]: true}
})

function onNodeSelect(node) {
  if (node.key.includes(':')) {
    const [layerIndex, objectIndex] = node.key.split(':').map(Number)
    setActiveLayer(layerIndex)
    editor.selectedObjectIndex = objectIndex
  } else {
    setActiveLayer(Number(node.key))
  }
}

// El drop ya viene con el array de nodos reordenado (en el orden VISUAL,
// invertido); se da vuelta para volver al orden real de mapData.layers y se
// extraen los indices originales (el key de cada nodo) en ese orden nuevo.
// Si lo que se arrastro fue un OBJETO (su key tiene ":") en vez de una capa,
// el reordenamiento de capas no aplica: se interpreta como "mandar este
// objeto a otra capa (o a otra posicion dentro de la misma)" en cambio.
function onNodeDrop(event) {
  const dragKey = event.dragNode.key

  if (dragKey.includes(':')) {
    if (!event.dropNode) return // soltado fuera de cualquier fila: no hay destino claro, se ignora
    const [fromLayer, fromObject] = dragKey.split(':').map(Number)
    if (!event.dropNode.key.includes(':')) {
      // Soltado sobre una CAPA: solo vale si es justo encima de ella
      // (dropPosition 0), no antes/despues (eso ordenaria CAPAS, y lo que se
      // esta arrastrando es un objeto).
      if (event.dropPosition !== 0) return
      moveObjectToLayer(fromLayer, fromObject, Number(event.dropNode.key))
    } else {
      // Soltado junto a otro objeto: mismo mecanismo, pero ademas se ordena
      // respecto a ese hermano (antes o despues, segun dropPosition).
      const [toLayer, toObject] = event.dropNode.key.split(':').map(Number)
      const insertAt = event.dropPosition < 0 ? toObject : toObject + 1
      moveObjectToLayer(fromLayer, fromObject, toLayer, insertAt)
    }
    return
  }

  // Arrastrando una CAPA: una capa de objetos ahora es droppable (para poder
  // recibir objetos, arriba), lo que de paso habilita dropPosition 0 sobre
  // ella -- pero anidar una capa dentro de otra no tiene sentido, se ignora.
  if (event.dropPosition === 0) return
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
          v-model:expandedKeys="expandedKeys"
          :draggableNodes="true"
          :droppableNodes="true"
          scrollHeight="flex"
          @node-select="onNodeSelect"
          @node-drop="onNodeDrop"
      >
        <template #default="{node}">
          <span v-if="!node.key.includes(':')" class="layer-row">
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
          <span v-else class="object-row">
            <i class="pi" :class="node.icon"></i>
            <span>{{ node.label }}</span>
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
  overflow: hidden;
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

.object-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.object-row .pi {
  opacity: 0.6;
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
  flex: 1;
  min-height: 0;
  border: none;
  border-radius: 0;
}
</style>
