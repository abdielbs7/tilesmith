// paint-orientation.js es el volteo/rotacion que se le estampa a un tile al
// pintar (pincel, balde, relleno rectangular y objeto-tile): los bits de gid
// que lo codifican, las tablas de rotacion, y stampGid que los aplica.
import {editor} from './core.js'

// Bits altos de gid que usa el formato real de Tiled para la orientacion de
// un tile (confirmado contra src/libtiled/maprenderer.cpp del propio Tiled,
// no adivinado). El id real del tile siempre fue `gid & 0x1FFFFFFF` (se lee
// asi en tilesets.js/terrain-sets.js); lo de aca es que ademas se ESCRIBEN
// estos bits al pintar, y MapCanvas.vue los usa para dibujar con la vuelta
// correspondiente.
export const FLIP_H = 0x80000000
export const FLIP_V = 0x40000000
export const FLIP_D = 0x20000000

// Las 8 combinaciones de H/V/D son, ni mas ni menos, las 8 simetrias de un
// cuadrado (4 rotaciones + 4 reflejos): "rotar 90° mas" es una permutacion
// fija entre esas 8 combinaciones, no una operacion aritmetica directa sobre
// los bits. Las tablas salen de resolver esa permutacion a mano a partir de
// la formula de maprenderer.cpp (ver notas de la Fase 3 del plan); indice =
// H + V*2 + D*4.
const ROTATE_CW = [5, 4, 7, 6, 2, 3, 0, 1]
const ROTATE_CCW = [6, 7, 4, 5, 1, 0, 3, 2]

function flipCode() {
  return (editor.paintFlipH ? 1 : 0) + (editor.paintFlipV ? 2 : 0) + (editor.paintFlipD ? 4 : 0)
}

function setFlipCode(code) {
  editor.paintFlipH = !!(code & 1)
  editor.paintFlipV = !!(code & 2)
  editor.paintFlipD = !!(code & 4)
}

export function toggleFlipH() {
  editor.paintFlipH = !editor.paintFlipH
}

export function toggleFlipV() {
  editor.paintFlipV = !editor.paintFlipV
}

export function rotatePaintCW() {
  setFlipCode(ROTATE_CW[flipCode()])
}

export function rotatePaintCCW() {
  setFlipCode(ROTATE_CCW[flipCode()])
}

// stampGid aplica la orientacion actual a un gid base antes de pintarlo. Los
// operadores bit a bit de JS trabajan en enteros de 32 bits CON signo, asi
// que `gid | FLIP_H` a secas puede devolver un numero negativo (el bit 31
// prendido se interpreta como signo, no como magnitud) en vez del entero sin
// signo grande que espera el formato de Tiled; el final `>>> 0` reinterpreta
// ese mismo patron de bits como sin signo, que es la forma correcta.
export function stampGid(baseGid) {
  if (!baseGid) return baseGid // el borrador (0) nunca lleva orientacion
  let gid = baseGid
  if (editor.paintFlipH) gid |= FLIP_H
  if (editor.paintFlipV) gid |= FLIP_V
  if (editor.paintFlipD) gid |= FLIP_D
  return gid >>> 0
}
