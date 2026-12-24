// tile-metadata.js es la animacion y la colision por tile: dos cosas
// distintas que comparten el mismo lugar donde viven (la entrada de un tile
// en tileset.tiles, que solo existe si tiene algo que contar) y por eso los
// mismos helpers para crearla/podarla. Siempre sobre el tileset activo (la
// pestaña elegida en TilesetPalette.vue).
import {activeTileset} from './core.js'
import {withUndoSnapshot} from './history.js'

function findTileEntry(localId) {
  return activeTileset()?.tileset?.tiles?.find((t) => t.id === localId)
}

function findOrCreateTileEntry(localId) {
  const tileset = activeTileset().tileset
  if (!tileset.tiles) tileset.tiles = []
  let entry = findTileEntry(localId)
  if (!entry) {
    entry = {id: localId}
    tileset.tiles.push(entry)
  }
  return entry
}

// pruneTileEntryIfEmpty borra la entrada entera si le sacaron todo lo que
// tenia, para no dejar basura tipo {id: 5} sin nada adentro.
function pruneTileEntryIfEmpty(localId) {
  const entry = findTileEntry(localId)
  const tileset = activeTileset().tileset
  if (entry && !entry.animation?.length && !entry.objectgroup?.objects?.length) {
    tileset.tiles = tileset.tiles.filter((t) => t !== entry)
  }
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
// Tilesmith no la dibuja en ningun lado por su cuenta, es carga de datos para
// que el juego que consuma el mapa (ej. rpg-go) la use para su propia
// colision. Se edita entera de una (TileCollisionDialog.vue junta su propia
// lista en memoria y la manda completa aca), asi que no hace falta un
// add/remove de a uno como con los cuadros de animacion.

export function tileCollisionObjects(localId) {
  return findTileEntry(localId)?.objectgroup?.objects ?? []
}

export function setTileCollisionObjects(localId, objects) {
  if (!objects.length && !tileCollisionObjects(localId).length) return // nada que guardar ni que borrar
  withUndoSnapshot(() => {
    if (!objects.length) {
      const entry = findTileEntry(localId)
      if (entry) delete entry.objectgroup
      pruneTileEntryIfEmpty(localId)
      return
    }
    const entry = findOrCreateTileEntry(localId)
    entry.objectgroup = {type: 'objectgroup', draworder: 'index', objects}
  })
}
