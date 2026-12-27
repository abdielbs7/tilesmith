// index.js es el punto de entrada del store, que antes era un solo archivo
// gigante (editor.js) y ahora es esta carpeta partida por tema -- ver cada
// archivo para su propia explicacion. Este barrel reexporta todo para que
// ningun componente tenga que cambiar su import (`from '../store/editor'`
// resuelve a esta carpeta exactamente igual que antes resolvia al archivo
// unico), asi que es pura reorganizacion interna, no un cambio de API.
export * from './core.js'
export * from './history.js'
export * from './documents.js'
export * from './projects.js'
export * from './view.js'
export * from './paint-orientation.js'
export * from './tilesets.js'
export * from './automap.js'
export * from './selection.js'
export * from './layers.js'
export * from './objects.js'
export * from './properties.js'
export * from './map-settings.js'
export * from './tile-metadata.js'
export * from './terrain-sets.js'
export * from './tile-groups.js'
export * from './collision-objects.js'
export * from './object-collision.js'
