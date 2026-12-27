// collisionShapeGeometry.js es la geometria pura (sin Vue, sin store) de
// seleccionar/mover/redimensionar una forma de colision -- extraida de
// TileCollisionDialog.vue porque MapCanvas.vue necesita exactamente lo mismo
// para poder editar colisiones directo sobre el mapa (no solo en el
// dialogo). Vive aca, sin estado propio, para que las dos UIs la llamen
// igual y no se desincronicen con el tiempo. Todas las funciones trabajan en
// el mismo espacio de coordenadas que ya use el llamador (pixeles del tile
// para el dialogo, pixeles del mapa para MapCanvas.vue) -- no conocen zoom.

export function handlePositions(shape) {
  return {
    tl: {x: shape.x, y: shape.y},
    tr: {x: shape.x + shape.width, y: shape.y},
    bl: {x: shape.x, y: shape.y + shape.height},
    br: {x: shape.x + shape.width, y: shape.y + shape.height},
  }
}

export function hitTestHandle(shape, x, y, hitRadius) {
  for (const [name, pos] of Object.entries(handlePositions(shape))) {
    if (Math.hypot(pos.x - x, pos.y - y) <= hitRadius) return name
  }
  return null
}

// Redimensiona desde una esquina: el lado opuesto al que se arrastra queda
// fijo, el ancho/alto nuevo sale de la distancia a ese punto fijo. Si se
// arrastra mas alla del punto opuesto, el rectangulo se da vuelta (cambia
// cual esquina es el nuevo top-left) en vez de guardar ancho/alto negativo.
export function applyResize(shape, start, handle, dx, dy) {
  let left = start.x
  let top = start.y
  let right = start.x + start.width
  let bottom = start.y + start.height
  if (handle === 'tl') { left += dx; top += dy }
  else if (handle === 'tr') { right += dx; top += dy }
  else if (handle === 'bl') { left += dx; bottom += dy }
  else if (handle === 'br') { right += dx; bottom += dy }
  shape.x = Math.min(left, right)
  shape.y = Math.min(top, bottom)
  shape.width = Math.abs(right - left)
  shape.height = Math.abs(bottom - top)
}

// hitTestShapeList recorre de atras para adelante (la forma dibujada
// encima gana si se superponen), como ya hacia el hitTest local del dialogo.
export function hitTestShapeList(shapes, x, y, pointRadius) {
  for (let i = shapes.length - 1; i >= 0; i--) {
    const shape = shapes[i]
    if (shape.point) {
      if (Math.hypot(shape.x - x, shape.y - y) <= pointRadius) return i
      continue
    }
    if (shape.ellipse) {
      const cx = shape.x + shape.width / 2
      const cy = shape.y + shape.height / 2
      const rx = Math.abs(shape.width) / 2 || 0.0001
      const ry = Math.abs(shape.height) / 2 || 0.0001
      if (((x - cx) ** 2) / (rx * rx) + ((y - cy) ** 2) / (ry * ry) <= 1) return i
      continue
    }
    const x0 = Math.min(shape.x, shape.x + shape.width)
    const x1 = Math.max(shape.x, shape.x + shape.width)
    const y0 = Math.min(shape.y, shape.y + shape.height)
    const y1 = Math.max(shape.y, shape.y + shape.height)
    if (x >= x0 && x <= x1 && y >= y0 && y <= y1) return i
  }
  return -1
}
