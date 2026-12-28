// Modo claro/oscuro y color de acento sobre el preset Aura de PrimeVue, para
// no desparramar los detalles de su API (clase de oscuro, updatePrimaryPalette)
// por main.js y el dialogo de configuracion.
import { updatePrimaryPalette } from '@primeuix/themes'

// Paletas reales de PrimeVue (copiadas de @primeuix/themes/aura/base, no
// inventadas) para que cada acento combine con el resto de cada componente,
// que ya esta afinado contra estos mismos tonos.
const ACCENT_PALETTES = {
  emerald: { 50: '#ecfdf5', 100: '#d1fae5', 200: '#a7f3d0', 300: '#6ee7b7', 400: '#34d399', 500: '#10b981', 600: '#059669', 700: '#047857', 800: '#065f46', 900: '#064e3b', 950: '#022c22' },
  blue: { 50: '#eff6ff', 100: '#dbeafe', 200: '#bfdbfe', 300: '#93c5fd', 400: '#60a5fa', 500: '#3b82f6', 600: '#2563eb', 700: '#1d4ed8', 800: '#1e40af', 900: '#1e3a8a', 950: '#172554' },
  violet: { 50: '#f5f3ff', 100: '#ede9fe', 200: '#ddd6fe', 300: '#c4b5fd', 400: '#a78bfa', 500: '#8b5cf6', 600: '#7c3aed', 700: '#6d28d9', 800: '#5b21b6', 900: '#4c1d95', 950: '#2e1065' },
  orange: { 50: '#fff7ed', 100: '#ffedd5', 200: '#fed7aa', 300: '#fdba74', 400: '#fb923c', 500: '#f97316', 600: '#ea580c', 700: '#c2410c', 800: '#9a3412', 900: '#7c2d12', 950: '#431407' },
  rose: { 50: '#fff1f2', 100: '#ffe4e6', 200: '#fecdd3', 300: '#fda4af', 400: '#fb7185', 500: '#f43f5e', 600: '#e11d48', 700: '#be123c', 800: '#9f1239', 900: '#881337', 950: '#4c0519' },
  cyan: { 50: '#ecfeff', 100: '#cffafe', 200: '#a5f3fc', 300: '#67e8f9', 400: '#22d3ee', 500: '#06b6d4', 600: '#0891b2', 700: '#0e7490', 800: '#155e75', 900: '#164e63', 950: '#083344' },
}

// El orden en que se muestran los swatches en el dialogo de configuracion.
export const ACCENT_CODES = ['emerald', 'blue', 'violet', 'orange', 'rose', 'cyan']

export function accentSwatch(code) {
  return (ACCENT_PALETTES[code] || ACCENT_PALETTES.emerald)[500]
}

const DARK_CLASS = 'app-dark'

export function applyTheme({ dark, accent }) {
  document.documentElement.classList.toggle(DARK_CLASS, !!dark)
  updatePrimaryPalette(ACCENT_PALETTES[accent] || ACCENT_PALETTES.emerald)
}
