<script setup>
import {computed} from 'vue'
import Tabs from 'primevue/tabs'
import TabList from 'primevue/tablist'
import Tab from 'primevue/tab'
import {editor, listDocuments, switchToDocument} from '../store/editor'
import {strings} from '../strings'

const emit = defineEmits(['close'])

const tabs = computed(() => listDocuments())

// Nombre de pestaña: el archivo (sin ruta) o "Untitled map" si nunca se
// guardo; un "*" adelante si tiene cambios sin guardar -- mismo indicador
// (sin icono aparte) que usa Tiled real.
function labelFor(doc) {
  const name = doc.path ? doc.path.split('/').pop() : strings.documentTabs.untitledMap
  return doc.dirty ? `* ${name}` : name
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
            <i v-if="doc.projectName" class="pi pi-folder doc-tab-project" :title="strings.documentTabs.projectTooltip(doc.projectName)"></i>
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
