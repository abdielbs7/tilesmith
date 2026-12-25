// selection.js es la seleccion de celdas (rectangular, varita magica, o
// "igual en todo el mapa") y el portapapeles que depende de ella. Trabaja
// sobre capas de tiles nomas.
import {editor, activeLayer} from './core.js'
import {beginStroke, paintTile, endStroke} from './history.js'

// editor.selection.cells es siempre una lista plana de indices de celda; de
// donde salio (arrastrar un rectangulo, la varita magica, seleccionar todos
// los tiles iguales) no importa una vez armada, todo lo de aca para abajo
// trabaja igual sobre cualquier forma, rectangular o no.

function selectionBounds() {
  const cells = editor.selection?.cells
  const layer = activeLayer()
  if (!cells?.length || !layer) return null
  let col = Infinity
  let row = Infinity
  for (const index of cells) {
    col = Math.min(col, index % layer.width)
    row = Math.min(row, Math.floor(index / layer.width))
  }
  return {col, row}
}

export function setSelection(cells) {
  editor.selection = cells?.length ? {cells} : null
}

// setSelectionRect arma la seleccion como el rectangulo relleno entre dos
// esquinas de celda — lo que produce arrastrar con la herramienta "select".
export function setSelectionRect(startCol, startRow, endCol, endRow) {
  const layer = activeLayer()
  if (!layer) return
  const col0 = Math.min(startCol, endCol)
  const col1 = Math.max(startCol, endCol)
  const row0 = Math.min(startRow, endRow)
  const row1 = Math.max(startRow, endRow)
  const cells = []
  for (let row = row0; row <= row1; row++) {
    for (let col = col0; col <= col1; col++) {
      cells.push(row * layer.width + col)
    }
  }
  setSelection(cells)
}

export function clearSelection() {
  editor.selection = null
}

// magicWandSelect selecciona la region 4-conectada de celdas con el mismo
// gid que startIndex (como floodFill, pero junta indices en vez de pintar).
export function magicWandSelect(startIndex) {
  const layer = activeLayer()
  if (!layer || layer.type !== 'tilelayer') return
  const width = layer.width
  const height = layer.height
  const targetGid = layer.data[startIndex]

  const stack = [startIndex]
  const visited = new Set()
  const cells = []
  while (stack.length) {
    const index = stack.pop()
    if (visited.has(index)) continue
    visited.add(index)
    if (layer.data[index] !== targetGid) continue
    cells.push(index)

    const col = index % width
    const row = Math.floor(index / width)
    if (col > 0) stack.push(index - 1)
    if (col < width - 1) stack.push(index + 1)
    if (row > 0) stack.push(index - width)
    if (row < height - 1) stack.push(index + width)
  }
  setSelection(cells)
}

// selectSameTile selecciona TODAS las celdas de la capa activa con el mismo
// gid que startIndex, esten conectadas o no (a diferencia de la varita magica).
export function selectSameTile(startIndex) {
  const layer = activeLayer()
  if (!layer || layer.type !== 'tilelayer') return
  const targetGid = layer.data[startIndex]
  const cells = []
  for (let i = 0; i < layer.data.length; i++) {
    if (layer.data[i] === targetGid) cells.push(i)
  }
  setSelection(cells)
}

// cutSelection copia la seleccion tal cual (misma forma que copySelection) y
// despues vacia esas celdas en la capa activa, pasando por el mismo
// begin/paint/endStroke que una pincelada a mano -- asi el deshacer ya
// existente lo cubre sin historial nuevo. El flujo de "mover a otro lado" no
// necesita logica de pegado aparte: con algo en editor.clipboard, un click
// simple en el canvas (herramienta 'select') ya pega ahi (ver MapCanvas.vue).
export function cutSelection() {
  const layer = activeLayer()
  const cells = editor.selection?.cells
  if (!layer || layer.type !== 'tilelayer' || !cells?.length) return
  copySelection()
  beginStroke()
  for (const index of cells) paintTile(index, 0)
  endStroke()
}

export function copySelection() {
  const layer = activeLayer()
  const cells = editor.selection?.cells
  if (!layer || layer.type !== 'tilelayer' || !cells?.length) return

  let minCol = Infinity
  let minRow = Infinity
  let maxCol = -Infinity
  let maxRow = -Infinity
  for (const index of cells) {
    const col = index % layer.width
    const row = Math.floor(index / layer.width)
    minCol = Math.min(minCol, col)
    maxCol = Math.max(maxCol, col)
    minRow = Math.min(minRow, row)
    maxRow = Math.max(maxRow, row)
  }

  const width = maxCol - minCol + 1
  const height = maxRow - minRow + 1
  // null = esa celda del recorte no estaba seleccionada: al pegar no se toca
  // (deja pasar lo que ya hubiera ahi), a diferencia de un gid 0 (borrador),
  // que si pinta como vacio. Asi una seleccion no rectangular (varita magica,
  // "seleccionar igual") copia y pega solo su forma real, no su rectangulo
  // envolvente completo.
  const data = new Array(width * height).fill(null)
  for (const index of cells) {
    const col = index % layer.width
    const row = Math.floor(index / layer.width)
    data[(row - minRow) * width + (col - minCol)] = layer.data[index]
  }
  editor.clipboard = {width, height, data}
}

// pasteClipboardAt pega con la esquina superior izquierda del portapapeles
// en (col, row); las celdas que caigan fuera del mapa, o que el recorte haya
// dejado en null (fuera de la seleccion original), se descartan. Pasa por
// el mismo begin/paint/endStroke que pintar a mano, asi el deshacer ya
// existente lo cubre sin nada extra.
export function pasteClipboardAt(col, row) {
  const layer = activeLayer()
  const clip = editor.clipboard
  if (!layer || layer.type !== 'tilelayer' || !clip) return
  beginStroke()
  const pasted = []
  for (let r = 0; r < clip.height; r++) {
    for (let c = 0; c < clip.width; c++) {
      const value = clip.data[r * clip.width + c]
      if (value === null) continue
      const destCol = col + c
      const destRow = row + r
      if (destCol < 0 || destRow < 0 || destCol >= layer.width || destRow >= layer.height) continue
      const index = destRow * layer.width + destCol
      paintTile(index, value)
      pasted.push(index)
    }
  }
  endStroke()
  // La seleccion "sigue" al pegado: muestra justo las celdas que se acaban
  // de estampar, y de paso un Ctrl+C inmediato despues copiaria lo mismo.
  setSelection(pasted)
}

export function pasteClipboardAtSelection() {
  const bounds = selectionBounds()
  pasteClipboardAt(bounds ? bounds.col : 0, bounds ? bounds.row : 0)
}
