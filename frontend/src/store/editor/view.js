// view.js es el estado de "que esta mirando el usuario", no del contenido
// del mapa: nivel de zoom (del canvas y de la paleta de tilesets, por
// separado) y el seguimiento de scroll que coordina MapCanvas.vue con el
// minimapa.
import {editor} from './core.js'

// --- Zoom --------------------------------------------------------------
const ZOOM_STEPS = [0.25, 0.5, 1, 1.5, 2, 3, 4, 6, 8]

function stepZoom(current, direction) {
  const ordered = direction > 0 ? ZOOM_STEPS : [...ZOOM_STEPS].reverse()
  const next = ordered.find((z) => (direction > 0 ? z > current : z < current))
  return next ?? (direction > 0 ? ZOOM_STEPS[ZOOM_STEPS.length - 1] : ZOOM_STEPS[0])
}

export function zoomIn() {
  editor.zoom = stepZoom(editor.zoom, 1)
}

export function zoomOut() {
  editor.zoom = stepZoom(editor.zoom, -1)
}

export function resetZoom() {
  editor.zoom = 1
}

export function paletteZoomIn() {
  editor.paletteZoom = stepZoom(editor.paletteZoom, 1)
}

export function paletteZoomOut() {
  editor.paletteZoom = stepZoom(editor.paletteZoom, -1)
}

// --- Scroll compartido con el minimapa --------------------------------
// MapCanvas.vue y el minimapa son hermanos (no hay paso de props directo),
// asi que se coordinan a traves de este estado compartido: MapCanvas.vue
// publica su scroll aca, el minimapa lo lee para dibujar el rectangulo de
// "que se ve" y pide centrar en un punto nuevo con centerViewportOn.

export function updateViewport(partial) {
  Object.assign(editor.viewport, partial)
}

export function centerViewportOn(displayedX, displayedY) {
  editor.centerRequest = {x: displayedX, y: displayedY}
}
