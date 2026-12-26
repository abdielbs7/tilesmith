<script setup>
import {computed} from 'vue'
import Tabs from 'primevue/tabs'
import TabList from 'primevue/tablist'
import Tab from 'primevue/tab'
import {editor, listDocuments, switchToDocument} from '../store/editor'
import {strings} from '../strings'

const emit = defineEmits(['close'])

const tabs = computed(() => listDocuments())

// El nombre del proyecto puede quedar vacio (campo opcional al crearlo, ver
// NewMapDialog.vue) -- ahi se usa el nombre de la carpeta raiz como
// respaldo, para que dos proyectos sin nombre abiertos a la vez igual se
// puedan distinguir por su carpeta.
function projectDisplayName(doc) {
  if (doc.projectName) return doc.projectName
  if (doc.projectRootDir) return doc.projectRootDir.replace(/\\/g, '/').split('/').pop()
  return ''
}

// Nombre de pestaña: el archivo (sin ruta) o "Untitled map" si nunca se
// guardo, con el nombre del proyecto adelante (si lo tiene) -- el mapa
// principal de todo proyecto se llama siempre "mapa.json" (ver
// DEFAULT_PROJECT_MAP_NAME en projects.js), asi que sin esto dos proyectos
// abiertos a la vez son indistinguibles en la pestaña. Un "*" adelante de
// todo si tiene cambios sin guardar -- mismo indicador (sin icono aparte)
// que usa Tiled real.
function labelFor(doc) {
  const name = doc.path ? doc.path.split('/').pop() : strings.documentTabs.untitledMap
  const project = projectDisplayName(doc)
  const full = project ? `${project}/${name}` : name
  return doc.dirty ? `* ${full}` : full
}

function onTabChange(value) {
  switchToDocument(Number(value))
}
</script>

<template>
  <div v-if="tabs.length" class="document-tabs">
    <Tabs :value="editor.activeDocumentIndex" @update:value="onTabChange" scrollable>
      <TabList>
        <Tab v-for="doc in tabs" :key="doc.index" :value="doc.index">
          <span class="doc-tab">
            <i v-if="projectDisplayName(doc)" class="pi pi-folder doc-tab-project" :title="strings.documentTabs.projectTooltip(projectDisplayName(doc))"></i>
            <span class="doc-tab-label" :title="doc.path || strings.documentTabs.untitledMap">{{ labelFor(doc) }}</span>
            <i class="pi pi-times" :title="strings.documentTabs.closeTab" @click.stop="emit('close', doc.index)"></i>
          </span>
        </Tab>
      </TabList>
    </Tabs>
  </div>
</template>

<style scoped>
.document-tabs {
  flex-shrink: 0;
  background: var(--p-content-background, #1e2530);
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
}

.doc-tab {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.doc-tab-label {
  max-width: 16rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.doc-tab .pi-times {
  opacity: 0.55;
  font-size: 0.75rem;
}

.doc-tab .pi-times:hover {
  opacity: 1;
}

.doc-tab-project {
  opacity: 0.55;
  font-size: 0.75rem;
}
</style>
