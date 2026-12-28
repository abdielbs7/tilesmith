// tile-metadata.js es la animacion y la colision por tile: dos cosas
// distintas que comparten el mismo lugar donde viven (la entrada de un tile
// en tileset.tiles, que solo existe si tiene algo que contar) y por eso los
// mismos helpers para crearla/podarla.
//
// La animacion solo se edita desde TilesetPalette.vue, siempre sobre el
// tileset activo (la pestaña elegida ahi), asi que sus helpers de entrada
// (findTileEntry/findOrCreateTileEntry/pruneTileEntryIfEmpty) toman eso por
// default. La colision, en cambio, tambien se edita ahora desde el mapa
// (MapCanvas.vue, ver store/editor/collision-paint.js en construccion): un
// click ahi puede caer sobre un tile de CUALQUIER tileset que use el mapa,
// no necesariamente el de la pestaña activa -- por eso sus funciones reciben
// un tilesetIndex explicito en vez de asumir activeTileset(). Las versiones
// "de toda la vida" (sin tilesetIndex, las que ya usaba TileCollisionDialog.vue)
// quedan como wrappers finitos sobre editor.activeTilesetIndex.
import {toRaw} from 'vue'
import {editor, activeTileset} from './core.js'
import {withUndoSnapshot} from './history.js'

function tilesetAt(tilesetIndex) {
  return editor.tilesets[tilesetIndex]?.tileset
}

function findTileEntryIn(tilesetIndex, localId) {
  return tilesetAt(tilesetIndex)?.tiles?.find((t) => t.id === localId)
}

function findOrCreateTileEntryIn(tilesetIndex, localId) {
  const tileset = tilesetAt(tilesetIndex)
  if (!tileset.tiles) tileset.tiles = []
  let entry = findTileEntryIn(tilesetIndex, localId)
  if (!entry) {
    entry = {id: localId}
    tileset.tiles.push(entry)
  }
  return entry
}

// pruneTileEntryIfEmptyIn borra la entrada entera si le sacaron todo lo que
// tenia, para no dejar basura tipo {id: 5} sin nada adentro. toRaw() en
// tileset.tiles ANTES de .filter() es obligatorio, no cosmetico: .filter()
// sobre un arreglo reactivo devuelve una copia cuyos elementos siguen siendo
// proxies de Vue (no los objetos crudos) -- asignarla tal cual de vuelta
// metia esos proxies escondidos DENTRO del arbol crudo (mismo problema de
// fondo que structuredClone(toRaw(objects)) ya evita en
// setTileCollisionObjectsIn, ver su comentario). El bug real que esto
// causaba: al borrar la ULTIMA forma de colision de un tile (podando su
// entrada), el borrado parecia funcionar -- splice() ya habia sacado la
// forma y Vue repintaba bien -- pero la proxima vez que CUALQUIER
// withUndoSnapshot clonara editor.tilesets entero (snapshotState,
// history.js) tronaba con DataCloneError silencioso, DESPUES de mutar pero
// ANTES de hacer push al historial y de markDirty(): el Ctrl+Z de ese
// borrado se perdia y el documento no quedaba marcado como sucio, y de ahi
// en mas CUALQUIER otra operacion con undo volvia a romperse igual (arbol
// envenenado), hasta que Guardar reemplazaba editor.tilesets entero por una
// copia nueva del backend (ver saveMapToPath, documents.js) que de
// casualidad lo "curaba".
function pruneTileEntryIfEmptyIn(tilesetIndex, localId) {
  const entry = findTileEntryIn(tilesetIndex, localId)
  const tileset = tilesetAt(tilesetIndex)
  if (entry && !entry.animation?.length && !entry.objectgroup?.objects?.length && !entry.properties?.length) {
    tileset.tiles = toRaw(tileset.tiles).filter((t) => t.id !== localId)
  }
}

function findTileEntry(localId) {
  return activeTileset()?.tileset?.tiles?.find((t) => t.id === localId)
}

function findOrCreateTileEntry(localId) {
  return findOrCreateTileEntryIn(editor.activeTilesetIndex, localId)
}

function pruneTileEntryIfEmpty(localId) {
  pruneTileEntryIfEmptyIn(editor.activeTilesetIndex, localId)
}

// --- Animacion ---------------------------------------------------------

export function tileAnimation(localId) {
  return findTileEntry(localId)?.animation ?? []
}

export function addAnimationFrame(localId) {
  withUndoSnapshot(() => {
    const entry = findOrCreateTileEntry(localId)
    if (!entry.animation) entry.animation = []
    entry.animation.push({tileid: localId, duration: 200})
  })
}

export function removeAnimationFrame(localId, frameIndex) {
  const entry = findTileEntry(localId)
  if (!entry?.animation) return
  withUndoSnapshot(() => {
    entry.animation.splice(frameIndex, 1)
    pruneTileEntryIfEmpty(localId)
  })
}

// --- Colision ------------------------------------------------------------
// Reusa el mismo Object que ya usan las capas de objetos (rect/elipse/punto);
// Tilesmith no la dibuja en el mapa por su cuenta salvo el overlay opcional
// de editor.showCollisions (MapCanvas.vue): es carga de datos para que el
// juego que consuma el mapa (ej. rpg-go) la use para su propia colision.

export function tileCollisionObjectsIn(tilesetIndex, localId) {
  return findTileEntryIn(tilesetIndex, localId)?.objectgroup?.objects ?? []
}

export function tileCollisionObjects(localId) {
  return tileCollisionObjectsIn(editor.activeTilesetIndex, localId)
}

// setTileCollisionObjectsIn REEMPLAZA entera la lista de un tile (lo que
// manda TileCollisionDialog.vue, que junta su propia copia en memoria y la
// manda completa al Guardar). addCollisionShape (mas abajo) AGREGA una forma
// sin tocar las demas -- lo que hace falta al dibujar sobre el mapa, donde no
// existe una copia de trabajo intermedia.
export function setTileCollisionObjectsIn(tilesetIndex, localId, objects) {
  // El dialogo manda su propio ref reactivo (shapes.value, de
  // TileCollisionDialog.vue): toRaw()+structuredClone ANTES de que entre al
  // arbol es obligatorio aca, no opcional. Sin esto, objectgroup.objects
  // queda apuntando a un proxy de Vue metido DENTRO del arbol crudo -- y
  // snapshotState() (history.js) truena con DataCloneError la proxima vez
  // que alguien llama a withUndoSnapshot en cualquier parte de la app (no
  // solo aca), porque su structuredClone(toRaw(editor.tilesets)) se topa con
  // ese proxy escondido sin que toRaw() del nivel de arriba lo pueda pelar.
  // Ese DataCloneError sin capturar fue, en los hechos, lo que dejaba el
  // dialogo sin cerrar al Guardar Y sin marcar el documento sucio (bug
  // reportado): revienta a mitad de withUndoSnapshot, antes de llegar a
  // markDirty(), y de ahi en mas cualquier otro guardado en la sesion
  // vuelve a romperse igual, porque el proxy envenenado ya quedo adentro.
  const rawObjects = structuredClone(toRaw(objects))
  if (!rawObjects.length && !tileCollisionObjectsIn(tilesetIndex, localId).length) return // nada que guardar ni que borrar
  withUndoSnapshot(() => {
    if (!rawObjects.length) {
      const entry = findTileEntryIn(tilesetIndex, localId)
      if (entry) delete entry.objectgroup
      pruneTileEntryIfEmptyIn(tilesetIndex, localId)
      return
    }
    const entry = findOrCreateTileEntryIn(tilesetIndex, localId)
    entry.objectgroup = {type: 'objectgroup', draworder: 'index', objects: rawObjects}
  })
}

export function setTileCollisionObjects(localId, objects) {
  setTileCollisionObjectsIn(editor.activeTilesetIndex, localId, objects)
}

// addCollisionShape agrega UNA forma a UN tile (herramientas point/ellipse/
// rect del mapa, cuando la forma dibujada cae entera adentro de un solo
// tile -- si cruza mas de uno, MapCanvas.vue la guarda como objeto de mapa
// en vez de acá, ver collision-objects.js) -- un solo paso de deshacer.
export function addCollisionShape(tilesetIndex, localId, shape) {
  withUndoSnapshot(() => {
    const entry = findOrCreateTileEntryIn(tilesetIndex, localId)
    if (!entry.objectgroup) entry.objectgroup = {type: 'objectgroup', draworder: 'index', objects: []}
    entry.objectgroup.objects.push(structuredClone(toRaw(shape)))
  })
}

// updateCollisionShape muta una forma ya puesta EN EL LUGAR, sin su propio
// undo: pensada para llamarse en cada mousemove de un arrastre de
// mover/redimensionar en el mapa, entre un beginSnapshotEdit()/endSnapshotEdit()
// del llamador (mismo patron que moveSelectedObjectTo usa para objetos
// sueltos) -- un solo paso de deshacer por gesto completo, no uno por frame.
export function updateCollisionShape(tilesetIndex, localId, shapeIndex, patch) {
  const shape = findTileEntryIn(tilesetIndex, localId)?.objectgroup?.objects?.[shapeIndex]
  if (!shape) return
  Object.assign(shape, patch)
}

// removeCollisionShape borra una sola forma de un tile (tecla Delete con una
// forma seleccionada en el mapa) -- a diferencia de setTileCollisionObjects
// (que reemplaza TODA la lista), esta solo saca una y poda la entrada si
// quedo vacia.
export function removeCollisionShape(tilesetIndex, localId, shapeIndex) {
  const entry = findTileEntryIn(tilesetIndex, localId)
  if (!entry?.objectgroup?.objects?.[shapeIndex]) return
  withUndoSnapshot(() => {
    entry.objectgroup.objects.splice(shapeIndex, 1)
    if (!entry.objectgroup.objects.length) delete entry.objectgroup
    pruneTileEntryIfEmptyIn(tilesetIndex, localId)
  })
}

// --- Dibujar arriba del personaje ------------------------------------------
// Propiedad personalizada de TILE (no de capa) "aboveCharSplit", tipo float
// 0..1: que fraccion del tile, CONTADA DESDE ARRIBA, se dibuja por encima
// del personaje (0 = nada, 1 = el tile entero, un valor intermedio = un
// corte horizontal). Reemplaza al booleano "aboveChar" de antes (tile
// entero o nada): un tile puede mezclar, por ejemplo, la cornisa de un
// techo (debe tapar al personaje) con la parte de pared justo debajo (no
// debe, o el personaje queda escondido donde no corresponde -- bug
// reportado con capturas de un tile asi). findAboveCharSplitProperty cae al
// "aboveChar" booleano viejo si no encuentra el nuevo, para no romper un
// tileset ya guardado con la version anterior; setTileAboveCharSplitIn
// siempre escribe en el formato nuevo y borra el viejo si estaba, para no
// dejar los dos a la vez (ambiguo: Tile.AboveCharSplit() del motor, en
// map.go, le da prioridad al nuevo). Resuelta celda por celda en el motor
// junto con la de la capa entera (Layer.AboveChar): esa fuerza split=1 sin
// importar lo que diga el tile.
//
// tileAboveCharIn/setTileAboveCharIn (booleanas, "de toda la vida") quedan
// como wrappers fijos en split=0/1: las sigue usando TileGroupAboveCharDialog.vue
// para el toggle grupal (entero si/no, sin corte fino por celda -- el corte
// fino es una operacion por tile, se edita en TilesetPalette.vue).

function findAboveCharSplitProperty(entry) {
  return entry?.properties?.find((p) => p.name === 'aboveCharSplit' && p.type === 'float')
}

function findLegacyAboveCharProperty(entry) {
  return entry?.properties?.find((p) => p.name === 'aboveChar' && p.type === 'bool')
}

function clampSplit(value) {
  return Math.min(1, Math.max(0, value))
}

export function tileAboveCharSplitIn(tilesetIndex, localId) {
  const entry = findTileEntryIn(tilesetIndex, localId)
  const splitProp = findAboveCharSplitProperty(entry)
  if (splitProp) return clampSplit(splitProp.value)
  return findLegacyAboveCharProperty(entry)?.value === true ? 1 : 0
}

export function tileAboveCharSplit(localId) {
  return tileAboveCharSplitIn(editor.activeTilesetIndex, localId)
}

// setTileAboveCharSplitIn fija el corte (0..1) para un tile, en el formato
// nuevo (aboveCharSplit, float), sacando antes el booleano viejo si estaba
// (para no dejar ambas propiedades a la vez). Igual que el resto de
// tile-metadata.js, poda la entrada entera si queda vacia.
export function setTileAboveCharSplitIn(tilesetIndex, localId, value) {
  const clamped = clampSplit(value)
  withUndoSnapshot(() => {
    const entry = findTileEntryIn(tilesetIndex, localId)
    const legacyProp = findLegacyAboveCharProperty(entry)
    if (legacyProp) {
      entry.properties.splice(entry.properties.indexOf(legacyProp), 1)
    }

    if (clamped <= 0) {
      const splitProp = findAboveCharSplitProperty(entry)
      if (splitProp) {
        entry.properties.splice(entry.properties.indexOf(splitProp), 1)
      }
      if (entry?.properties && !entry.properties.length) delete entry.properties
      pruneTileEntryIfEmptyIn(tilesetIndex, localId)
      return
    }

    const target = findOrCreateTileEntryIn(tilesetIndex, localId)
    const splitProp = findAboveCharSplitProperty(target)
    if (splitProp) {
      splitProp.value = clamped
    } else {
      if (!target.properties) target.properties = []
      target.properties.push({name: 'aboveCharSplit', type: 'float', value: clamped})
    }
  })
}

export function setTileAboveCharSplit(localId, value) {
  setTileAboveCharSplitIn(editor.activeTilesetIndex, localId, value)
}

export function tileAboveCharIn(tilesetIndex, localId) {
  return tileAboveCharSplitIn(tilesetIndex, localId) >= 1
}

export function tileAboveChar(localId) {
  return tileAboveCharIn(editor.activeTilesetIndex, localId)
}

export function setTileAboveCharIn(tilesetIndex, localId, value) {
  setTileAboveCharSplitIn(tilesetIndex, localId, value ? 1 : 0)
}

export function setTileAboveChar(localId, value) {
  setTileAboveCharIn(editor.activeTilesetIndex, localId, value)
}
