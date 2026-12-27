// core.js es la base de todo el store: el objeto reactivo `editor` en si, el
// manejo de "campos por documento" que permite el multidocumento (guardar y
// restaurar un grupo de campos al cambiar de pestaña), y los dos getters que
// usa practicamente cualquier otro modulo de este store (activeLayer,
// activeTileset). Ningun otro archivo de esta carpeta le importa nada a este
// -- es la hoja del arbol de dependencias, todos los demas cuelgan de aca.
import {reactive} from 'vue'

// --- Multidocumento ---------------------------------------------------------
// Todo el estado de "el mapa que se esta editando ahora" vive en los campos
// planos de `editor` de abajo (mapData, tilesets, history, zoom, etc.), asi
// ningun componente que ya los lee/escribe por nombre (MapCanvas.vue,
// TilesetPalette.vue, LayersPanel.vue, etc.) tiene que cambiar. Lo que permite
// el multidocumento es que esos campos se pueden GUARDAR a un costado (en
// editor.documents) y volver a traer: cambiar de pestaña es volcar los campos
// planos actuales a documents[activeDocumentIndex] y despues copiar
// documents[nuevoIndex] de vuelta a los campos planos -- la misma
// reasignacion en bloque que ya usaba applyState() para Nuevo/Abrir (ahora
// buildDocFromState en documents.js), que ya se sabe dispara bien la recarga
// de imagenes de MapCanvas.vue/TilesetPalette.vue (miran una reasignacion
// superficial de editor.mapData, no una mutacion profunda).
//
// tool/objectTool NO estan aca: confirmado contra la fuente real de Tiled
// (src/tiled/mapeditor.h, mSelectedTool es un campo del editor, no del
// documento) que la herramienta elegida se mantiene al cambiar de pestaña.
const DOC_FIELDS = [
  'mapData', 'tilesets', 'activeTilesetIndex', 'selectedGid', 'currentMapPath',
  'paintFlipH', 'paintFlipV', 'paintFlipD',
  'activeWangSetIndex', 'terrainEditMode', 'paintTerrainColorIndex',
  'activeTileGroupIndex', 'lastObjectLayerId',
  'activeLayerIndex', 'selectedObjectIndex', 'selection', 'clipboard',
  'layerOffsetMode', 'history', 'zoom', 'paletteZoom', 'viewport', 'centerRequest',
  'dirty', 'tilesetTabOrder',
  'currentProjectPath', 'currentProjectRootDir', 'currentProject',
]

export function freshDocDefaults() {
  return {
    mapData: null,
    // Un bundle por tileset que referencia el mapa (mapData.tilesets[i]), en
    // el mismo orden: {tileset, tilesetImageDataUrl, tileImageUrls}. Un mapa
    // puede tener mas de uno (ej. un tileset de piso y otro de edificios).
    tilesets: [],
    // Cual de editor.tilesets se esta usando para pintar ahora mismo; lo
    // cambia la pestaña activa en TilesetPalette.vue.
    activeTilesetIndex: 0,
    selectedGid: 0,
    currentMapPath: '',
    // Orientacion que se le estampa al tile elegido al pintar (pincel, balde,
    // relleno rectangular y objeto-tile) -- mismos 3 bits que usa Tiled real
    // (ver FLIP_H/V/D en paint-orientation.js), independientes del tile en si:
    // se mantienen al cambiar de tile para poder pintar varios seguidos con
    // la misma vuelta.
    paintFlipH: false,
    paintFlipV: false,
    paintFlipD: false,
    // Terrain Sets: que WangSet del tileset activo se esta autorando/pintando,
    // modo autoria ("Definir terreno", overlay de esquinas en la paleta) y con
    // que color de terreno pinta la herramienta 'terrain' (indice 1-based
    // dentro de wangset.colors, 0 = ninguno elegido todavia).
    activeWangSetIndex: 0,
    terrainEditMode: false,
    paintTerrainColorIndex: 0,
    // Grupos de tiles (tile-groups.js): que grupo del tileset activo esta
    // "armado" para estampar con la herramienta 'stamp' (indice en
    // tileset.tilegroups), o null si se esta pintando un tile suelto como
    // siempre.
    activeTileGroupIndex: null,
    // Id (estable, no indice) de la ultima capa de OBJETOS que el usuario
    // selecciono a mano en LayersPanel.vue -- ver findOrCreateTileGroupLayer()
    // en tile-groups.js: ahi es donde se usa, para que estampar un grupo
    // mande su marcador a esa capa en vez de siempre a una sola fija, y asi
    // el usuario pueda organizar los marcadores en varias capas propias
    // (ej. "Casas" aparte de "Decoracion") con solo clickear la capa destino
    // antes de volver a la capa de tiles para estampar. null = todavia nunca
    // se eligio ninguna, cae al nombre fijo de siempre.
    lastObjectLayerId: null,
    activeLayerIndex: 0,
    selectedObjectIndex: null,
    // {cells: [index, ...]} en la capa de tiles activa, o null. No necesariamente
    // un rectangulo relleno: la varita magica y "seleccionar igual" producen
    // formas sueltas, por eso se guarda como lista de indices y no como
    // esquinas de un rectangulo.
    selection: null,
    clipboard: null, // {width, height, data}-- data[i] es un gid, o null si esa celda no estaba seleccionada (no se toca al pegar)
    // Modo aparte, no un tool de tile/objeto mas: aplica a la capa activa sea
    // cual sea su tipo (layer.x/y existe en capas de tiles y de objetos por
    // igual), asi que conviene un interruptor propio en vez de duplicarlo en
    // las dos listas de herramientas.
    layerOffsetMode: false,
    history: {past: [], future: []},
    zoom: 2,
    paletteZoom: 2,
    // Estado del scroll del canvas, para que el minimapa pueda dibujar el
    // rectangulo de "que parte se esta viendo" sin acceso directo al DOM de
    // MapCanvas.vue (son componentes hermanos).
    viewport: {scrollLeft: 0, scrollTop: 0, clientWidth: 0, clientHeight: 0},
    // Pedido de "centrar la vista aca" desde el minimapa; MapCanvas.vue lo
    // escucha y mueve su propio scroll. Un objeto nuevo en cada pedido (en vez
    // de mutar uno existente) para que un watch sin deep lo detecte siempre,
    // incluso si se pide centrar dos veces seguidas en el mismo lugar.
    centerRequest: null,
    // true = el documento cambio desde el ultimo guardado (o desde que se
    // creo/abrio, si nunca se guardo). Booleano simple, a diferencia del
    // sistema exacto de Tiled real (que detecta volver justo al punto
    // guardado deshaciendo y se marca limpio de nuevo) -- recorte explicito.
    dirty: false,
    // Orden de VISUALIZACION de las pestañas de tileset -- ver tabOrder() en
    // tilesets.js. [] = sin orden propio todavia, cae al orden real por
    // defecto. Por-documento porque es una preferencia de ESTE mapa, no de la
    // sesion entera.
    tilesetTabOrder: [],
    // Proyecto (liviano) dueño de ESTE documento, si lo tiene -- ver
    // store/editor/projects.js. currentProjectPath vacio = mapa suelto, sin
    // proyecto (el comportamiento de toda la vida: todo se guarda plano al
    // lado del mapa). Por-documento, no de la sesion: cada pestaña puede
    // pertenecer a un proyecto distinto (o a ninguno).
    currentProjectPath: '',
    currentProjectRootDir: '',
    currentProject: null, // {name, tilesetsDir, imagesDir}
  }
}

export const editor = reactive({
  tool: 'stamp', // 'stamp' | 'eraser' | 'bucket' | 'rectfill' | 'select' | 'magicwand' | 'selectsame', para capas de tiles
  objectTool: 'select', // 'select' | 'rect' | 'point' | 'ellipse' | 'text' | 'tileobject', para capas de objetos
  // Imanta al arrastrar un objeto suelto a la esquina de tile mas cercana --
  // preferencia de la sesion (como tool/objectTool), no de un documento en
  // particular. Los marcadores de grupos de tiles (ver tile-groups.js) SIEMPRE
  // se imantan sin importar esto: su posicion tiene que quedar alineada a la
  // grilla si o si para poder mover las celdas que representan.
  snapToGrid: true,
  // Mostrar/ocultar las formas de colision guardadas -- apagado por defecto:
  // son datos para el juego, no arte, y dibujarlas siempre tapaba pixeles del
  // tile justo cuando mas hace falta verlos bien (bug reportado: el
  // triangulito de aviso de TilesetPalette.vue tapaba detalle del dibujo).
  // Preferencia de la sesion (como snapToGrid), no de un documento en
  // particular: ver uso en TilesetPalette.vue (triangulo por tile) y
  // MapCanvas.vue (rectangulos semitransparentes sobre el mapa).
  showCollisions: false,
  // Que herramienta de colision esta activa cuando editor.showCollisions
  // esta prendido -- mismo rol que tool/objectTool, pero para dibujar/editar
  // formas de colision directo en el mapa (ver collision-paint.js). 'select'
  // por default: entrar al modo colision no deberia poder dibujar nada por
  // accidente antes de elegir a proposito rect/ellipse/point.
  collisionTool: 'select', // 'select' | 'rect' | 'ellipse' | 'point'
  // Forma de colision elegida en el mapa (para moverla/redimensionarla o
  // borrarla con Delete) -- null si no hay ninguna. No es un indice en
  // ningun arreglo de ESTE objeto: localiza la forma real adentro de
  // editor.tilesets[tilesetIndex].tileset.tiles[].objectgroup.objects.
  selectedCollisionShape: null, // {tilesetIndex, localId, shapeIndex} | null
  // Objeto de colision de MAPA elegido (ver collision-objects.js) -- una
  // forma que cruza mas de una celda vive como UN objeto en una capa propia,
  // no repetida por tile, asi que alcanza con su indice en esa lista. Mutuamente
  // excluyente con selectedCollisionShape (clickear uno limpia el otro, ver
  // onCollisionMouseDown en MapCanvas.vue).
  selectedMapCollisionIndex: null, // number | null
  // Colapso de los 3 paneles principales de la barra lateral -- preferencia
  // de la sesion (como tool/objectTool), no de un documento en particular.
  panelsCollapsed: {palette: false, layers: false, properties: false},
  // Documentos abiertos (uno por pestaña). El activo vive duplicado: su
  // estado "de verdad" son los campos planos de este mismo objeto (abajo),
  // documents[activeDocumentIndex] queda con una copia vieja hasta la
  // proxima vez que se cambie de pestaña o se cierre alguno -- ver
  // snapshotDocFields/restoreDocFields mas abajo.
  documents: [],
  activeDocumentIndex: -1,
  ...freshDocDefaults(),
})

export function snapshotDocFields() {
  const doc = {}
  for (const key of DOC_FIELDS) doc[key] = editor[key]
  return doc
}

export function restoreDocFields(doc) {
  for (const key of DOC_FIELDS) editor[key] = doc[key]
}

// markDirty se llama en los puntos donde el codigo ya centraliza toda
// mutacion real del documento activo (fin de un trazo, fin de un snapshot de
// undo, auto-mapeo) -- ver esos sitios en history.js/automap.js, no hace
// falta llamarla a mano en cada funcion que edita algo.
export function markDirty() {
  editor.dirty = true
}

export function togglePanelCollapsed(name) {
  editor.panelsCollapsed[name] = !editor.panelsCollapsed[name]
}

export function toggleSnapToGrid() {
  editor.snapToGrid = !editor.snapToGrid
}

export function toggleShowCollisions() {
  editor.showCollisions = !editor.showCollisions
  // Sin esto, una forma elegida en una sesion de edicion queda "seleccionada"
  // de forma invisible (el overlay que la resalta no se dibuja con el modo
  // apagado) y aparece resaltada de nuevo, quiza ya vieja/movida de lugar,
  // la proxima vez que se prenda el modo sin que el usuario haya tocado nada.
  editor.selectedCollisionShape = null
  editor.selectedMapCollisionIndex = null
}

export function activeLayer() {
  return editor.mapData?.layers[editor.activeLayerIndex] ?? null
}

export function activeTileset() {
  return editor.tilesets[editor.activeTilesetIndex] ?? null
}
