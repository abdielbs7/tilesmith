<script setup>
import Dialog from 'primevue/dialog'
import SelectButton from 'primevue/selectbutton'
import ToggleSwitch from 'primevue/toggleswitch'
import Button from 'primevue/button'
import {strings, availableLocales} from '../strings'
import {settings, updateSettings} from '../store/settings'
import {ACCENT_CODES, accentSwatch} from '../theme'

const visible = defineModel('visible', {default: false})

function onLanguageChange(code) {
  if (code) updateSettings({language: code})
}
function onDarkChange(value) {
  updateSettings({dark: value})
}
function onAccentChange(code) {
  updateSettings({accent: code})
}
</script>

<template>
  <Dialog v-model:visible="visible" :header="strings.settingsDialog.header" modal :style="{width: '22rem'}">
    <div class="field">
      <label>{{ strings.settingsDialog.language }}</label>
      <SelectButton
          :modelValue="settings.language"
          :options="availableLocales"
          optionLabel="label"
          optionValue="code"
          :allowEmpty="false"
          @update:modelValue="onLanguageChange"
      />
    </div>

    <div class="field">
      <label>{{ strings.settingsDialog.theme }}</label>
      <div class="row">
        <span>{{ strings.settingsDialog.light }}</span>
        <ToggleSwitch :modelValue="settings.dark" @update:modelValue="onDarkChange"/>
        <span>{{ strings.settingsDialog.dark }}</span>
      </div>
    </div>

    <div class="field">
      <label>{{ strings.settingsDialog.accentColor }}</label>
      <div class="swatches">
        <button
            v-for="code in ACCENT_CODES"
            :key="code"
            type="button"
            class="swatch"
            :class="{active: settings.accent === code}"
            :style="{backgroundColor: accentSwatch(code)}"
            :title="strings.settingsDialog.accentNames[code]"
            @click="onAccentChange(code)"
        ></button>
      </div>
    </div>

    <template #footer>
      <Button :label="strings.settingsDialog.close" @click="visible = false"/>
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
  gap: 0.6rem;
  align-items: center;
}

.swatches {
  display: flex;
  gap: 0.5rem;
}

.swatch {
  width: 1.75rem;
  height: 1.75rem;
  border-radius: 50%;
  border: 2px solid transparent;
  cursor: pointer;
  padding: 0;
}

.swatch.active {
  border-color: var(--p-text-color, #333);
}
</style>
