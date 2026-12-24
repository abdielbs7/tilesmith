<script setup>
import {computed} from 'vue'
import Tabs from 'primevue/tabs'
import TabList from 'primevue/tablist'
import Tab from 'primevue/tab'
import {editor, listDocuments, switchToDocument} from '../store/editor'

const emit = defineEmits(['close'])

const tabs = computed(() => listDocuments())

// Nombre de pestaña: el archivo (sin ruta) o "Mapa sin título" si nunca se
// guardó; un "*" adelante si tiene cambios sin guardar -- mismo indicador
// (sin ícono aparte) que usa Tiled real.
function labelFor(doc) {
  const name = doc.path ? doc.path.split('/').pop() : 'Mapa sin título'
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
            <span class="doc-tab-label" :title="doc.path || 'Mapa sin título'">{{ labelFor(doc) }}</span>
            <i class="pi pi-times" title="Cerrar mapa" @click.stop="emit('close', doc.index)"></i>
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
</style>
