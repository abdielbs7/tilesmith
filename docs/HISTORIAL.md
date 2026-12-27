# Historial técnico de Tilesmith

Referencia precisa de qué se construyó, en qué rama, y qué errores se
encontraron y cómo se solucionaron. Alcance: solo el **editor**
(este repo). El juego que se usa para probar los mapas (rpg-go /
map-viewer) es otro proyecto y no se documenta acá.

Convención de trabajo del repo: cada funcionalidad se hace en una rama
(`git checkout -b <nombre>`), un commit (a veces varios) describe qué
cambia y por qué, y se mezcla a `development` con
`git merge --no-ff <rama> -m "Merge branch '<rama>' into development"`.
Algunas tandas chicas se hicieron como commits directos sobre
`development`, sin rama propia (están marcadas como tal abajo). El
build para Linux es `build/linux/build-deb.sh <version>`, que genera
`build/linux/tilesmith_<version>_amd64.deb`.

## Qué es

Editor de mapas tipo Tiled (Go/Wails + Vue3/PrimeVue), compatible con
el formato JSON de Tiled. Backend en Go (`backend/mapjson`,
`backend/automap`) lee/escribe ese JSON; el frontend en Vue3 (store
en `frontend/src/store/editor/`, partido por tema) es donde vive toda
la lógica de edición.

## Funcionalidades, en orden cronológico

**Commits directos en `development` (sin rama), 2026-12-23:**
- Commit inicial: pintura multi-capa/multi-tileset (imagen única y
  colección), deshacer/rehacer, bucket/rect-fill/selección/varita
  mágica, voltear/rotar al pintar, bloqueo de capas, animaciones de
  tile, colisión por tile (solo vía `TileCollisionDialog.vue`),
  Terrain Sets, objetos (rect/elipse/punto/texto/tile), propiedades,
  offset de capa, minimapa, subconjunto de auto-mapeo.
- Soporte de multidocumento: Nuevo/Abrir agregan pestañas en vez de
  reemplazar el mapa cargado; cada documento tiene su propio estado
  (capas, zoom, selección, historial); herramienta activa y
  portapapeles quedan compartidos. Ctrl+W, Ctrl+Tab/Ctrl+Shift+Tab,
  "Guardar todo".
- Textos de interfaz y errores pasados a inglés, centralizados en
  `frontend/src/strings.js` (después reemplazado por el sistema de
  i18n real, ver más abajo).

**Rama `save-as`:** botón "Guardar como" que siempre pregunta destino
(a diferencia de "Guardar", que pisa el archivo conocido en silencio).

**Rama `drag-reorder-layers`:** arrastrar una fila del panel de capas
para reordenarla, además de los botones subir/bajar ya existentes.

**Rama `collision-move-resize`:** con la herramienta de selección del
diálogo por-tile, arrastrar una forma de colisión ya puesta la mueve;
arrastrar una de sus 4 esquinas la redimensiona (antes solo se podía
borrar y rehacer).

**Rama `terrain-sets-polish`:** borrar un solo color de un Terrain Set
sin borrar el set entero (reindexa los wangtiles que lo usaban);
conciliación de esquinas también con los 4 vecinos en diagonal, no
solo ortogonales (si un vecino ortogonal y uno diagonal piden colores
distintos para la misma esquina, gana el ortogonal).

**Rama `property-types-color-file`:** tipos de propiedad personalizada
"color" y "file" (ruta absoluta tal cual la da el diálogo nativo, sin
relativizar). Sin cambios de lógica en el backend (`Property.Value` ya
era genérico).

**Rama `split-editor-store`:** `store/editor.js` (1326 líneas) partido
en `store/editor/` con 14 módulos por tema + `index.js` como barrel.
Reorganización pura, ningún comportamiento cambió, ningún import de
componente cambió.

**Rama `i18n-theme-settings`:**
- i18n propio (hand-rolled, `frontend/src/i18n/`) en vez de vue-i18n,
  para no reescribir los ~15 strings con función de interpolación que
  ya existían con el patrón `strings.seccion.clave`.
- Tema claro/oscuro + paleta de color de acento sobre el preset Aura.
- Todo (idioma, tema) persiste en `~/.config/tilesmith/settings.json`
  vía `backend/settings.go`, cargado antes de montar la app (sin
  flash de valores por defecto).
- Strings internos de PrimeVue (Tree vacío, confirm dialogs) también
  traducidos, vía su propio mecanismo de locale.
- Toolbar reorganizada: botones de archivo pasan a solo-ícono con
  tooltip para hacer lugar al botón de ajustes (engranaje).
- Debajo de 1200px, el grupo de herramientas de pintura pasa a su
  propia fila (orden/flex-basis explícitos en vez de flex-wrap
  implícito, para que el corte sea determinista).

**Rama `editor-ux-and-project-support`:**
- Paneles de paleta/capas/propiedades colapsables.
- Rueda del mouse cambia de pestaña de tileset; arrastrar reordena
  pestañas (drag a mano con pointer events: el drag-and-drop nativo
  HTML5 de WebKitGTK no completa bajo X11 para drags en la misma
  página).
- Deseleccionar explícito (Escape + menú), Cortar (Ctrl+X), Ctrl+Y
  como redo alternativo, menú contextual del canvas (click derecho).
- Borrar un tileset del mapa, con diálogo de confirmación que avisa
  cuántas celdas pintadas se van a limpiar y si también se borran su
  JSON e imagen en disco (si el mapa ya se guardó alguna vez).
- Crear un mapa sin tileset y agregar el primero después.
- Proyectos livianos: `.tilesmith-project.json` (nombre + carpetas de
  mapas/tilesets/imágenes) vía "Nuevo/Abrir proyecto"; `SaveMap`
  organiza todo en esas carpetas con rutas relativas correctas; un
  mapa suelto sin proyecto sigue guardando plano. El archivo de
  proyecto es bookkeeping del frontend, nunca se referencia desde el
  JSON del mapa/tileset (que se mantiene formato Tiled puro).
- Empaquetado Linux: `.deb` (declara `libwebkit2gtk-4.1-0`/
  `libgtk-3-0t64` como dependencias, no empaqueta nada) y, por un
  tiempo, AppImage (eventualmente eliminado, ver sección de errores).
- README con screenshot del editor en uso.

**Rama `license-and-readme`:** licencia AGPL-3.0 completa (texto
oficial de la FSF: uso/estudio/modificación libres, pero una versión
distribuida o servida públicamente debe mantenerse bajo la misma
licencia con su fuente disponible, no se puede cerrar/forkear a
propietario). README deja de enmarcarse alrededor de Tiled; menciona
Tiled solo por la compatibilidad de formato JSON.

**Commits directos en `development`, 2026-12-25 (rework de proyectos):**
- Proyecto siempre se llama `tilesmith.json`, vive en una carpeta raíz
  elegida con diálogo de carpeta (no de guardado); mapas se guardan
  directo en esa raíz. Carpetas de tilesets/imágenes configurables al
  crear el proyecto, no fijas.
- Imágenes de tileset organizables en subcarpetas dentro de la carpeta
  de imágenes; tilesets renombrables (nombre + subcarpeta de imagen)
  desde `TilesetPalette` en cualquier momento. Renombrar un tileset ya
  guardado avisa antes de mover su `.json`/imagen en disco.
- "Nuevo" (+) es un solo botón: `NewMapDialog` pregunta proyecto nuevo
  (default) vs mapa suelto, sin necesitar el dropdown para elegir.
  Crear un proyecto nuevo guarda su primer mapa de inmediato como
  `mapa.json` en la raíz (ya no deja el primer "Guardar" abriendo un
  diálogo de ubicación).
- "Abrir" usa un solo diálogo de archivo: elegir un mapa existente del
  proyecto lo abre directo; elegir `tilesmith.json` deja elegir qué
  mapa (o crea uno en blanco). "Abrir mapa suelto" explícito para no
  asociar ningún proyecto. Atajo Ctrl+S para Guardar.
- `Project.MapPath` recuerda la ruta relativa del último mapa guardado
  de ese proyecto, para que abrir `tilesmith.json` salte directo a ese
  mapa en vez de siempre preguntar (con fallback a preguntar si el
  campo está vacío o el archivo ya no existe).
- Las pestañas de documento muestran `<proyecto>/mapa.json` en vez de
  solo `mapa.json` (todo proyecto nombra igual a su mapa principal,
  así que con 2+ proyectos abiertos las pestañas eran indistinguibles).

**Commits directos en `development`, 2026-12-25/26 (tile groups):**
- Grupos de tiles estampables: seleccionar un rectángulo de celdas en
  la paleta de un tileset de imagen única (ej. una casa de 2x2) y
  estampar el bloque entero de un click con la herramienta Stamp.
  Además del pintado, se agrega un objeto rectángulo (tipo
  `"tileGroup"`) en una capa de objetos auto-creada, para que un juego
  que lea el mapa pueda identificar qué celdas pertenecen a un mismo
  objeto lógico (Z-order, opacidad de grupo contra un personaje que se
  mueve). `Tileset.TileGroups` sigue el mismo patrón genérico que ya
  usan los `WangSets` (round-trip por `SaveMap`/`OpenMap` sin manejo
  especial del backend).
- Auto-scroll a la sección "Grupos" tras un drag-select multi-tile en
  la paleta (el panel de Tileset scrollea aparte del resto del
  sidebar, así que el formulario "Crear grupo" podía quedar fuera de
  vista sin ningún indicio).
- Sección de Tile groups con caja propia (borde, tinte, ícono de
  acento) en vez de compartir el header genérico de Terrain
  Sets/Animación; renombrada a "Tile groups" para leerse como feature
  propia del tileset.

**Rama `layers-object-tree`:**
- Snap-to-grid para posicionar objetos a mano.
- Se recuerda la última capa de objetos elegida a mano, para que el
  marcador de un grupo de tiles estampado vaya ahí en vez de crear
  siempre una capa nueva.
- Mover el marcador de un grupo de tiles ahora mueve también las
  celdas que representa (`sourceLayerId` en `Object`, backend
  `map.go`).
- Árbol "Capas" pasa a 2 niveles: cada capa de tipo objeto se expande
  y muestra sus propios objetos (etiquetados "#id nombre"); selección
  y expansión sincronizadas con la selección del canvas; objetos
  arrastrables entre capas de objetos o reordenables dentro de una,
  sin cambiar la lista plana/ordenada de capas de Tiled por debajo.
- Paneles Capas/Propiedades scrolleables.

**Rama `map-collision-editing` (2026-12-26):** ver sección siguiente —
incluye tanto la funcionalidad nueva como las correcciones hechas
sobre ella en la misma tanda.

**Rama `object-tilegroup-collision` (2026-12-27, creada y subida a
`origin`; pendiente de mezclar a `development`):** tercera y cuarta
forma de guardar colisión, además de por-tile y por-capa-de-mapa (ver
`map-collision-editing`):
- Colisión de mapa suelto (capa "Colisiones (mapa)"): fix a que una
  forma de colisión que cruza más de un tile se duplicaba en cada tile
  que tocaba, filtrando colisión a cualquier otro lugar del mapa que
  reusara esos tiles. Ahora, si la forma cae en un solo tile se sigue
  guardando ahí (compartida, correcto para eso); si cruza más de uno,
  se guarda como un objeto suelto, en posición absoluta, en una capa
  auto-gestionada "Colisiones (mapa)" (`collision-objects.js`,
  identificada por una propiedad `collision=true` en la capa, no por
  nombre). Sus objetos no son arrastrables en el árbol de Capas
  (`LayersPanel.vue`, `draggable: false`) y el panel de Propiedades les
  muestra solo un aviso fijo en vez de Nombre/Clase/lista de
  propiedades, que no tiene sentido para algo auto-generado.
- Colisión por objeto: cualquier objeto del mapa (con gid, grupo de
  tiles estampado, o forma suelta) puede llevar su propia colisión como
  propiedad personalizada `collision` (JSON de formas relativas a su
  x/y propios), vía un botón-escudo en Propiedades que abre
  `ObjectCollisionDialog.vue` — calco estructural de
  `TileCollisionDialog.vue` (misma geometría de arrastre/selección/
  zoom, de `collisionShapeGeometry.js`), mostrando de fondo el arte
  real del objeto si lo tiene (tile con gid, o las celdas pintadas de
  un grupo de tiles) en vez de un recuadro vacío.
- Colisión de grupo de tiles por **referencia viva**: en vez de copiar
  la colisión a cada copia estampada, `tileset.tilegroups[].collision`
  es la única fuente de verdad; cada objeto estampado guarda
  `tileGroupId`+`tilesetSource` (campos nuevos en `Object`, backend
  `map.go`) y la resuelve en el momento (`resolveTileGroupForInstance`
  en `tile-groups.js`) en vez de llevarse una copia fija al estamparse.
  Editar la plantilla una vez (`TileGroupCollisionDialog.vue`, abierto
  desde la sección "Grupos de tiles" de la paleta o con un atajo en
  Propiedades de cualquier copia ya estampada) actualiza de una todas
  las copias ya puestas en el mapa, sin re-estampar nada.
- Migración automática de marcadores de grupo guardados ANTES de que
  existiera la referencia viva: al abrir un mapa,
  `migrateLegacyTileGroupInstances` busca, para cada marcador sin
  `tileGroupId`/`tilesetSource`, un grupo con el mismo nombre y el
  mismo tamaño en píxeles en los tilesets del mapa, y solo completa los
  campos cuando hay una única coincidencia sin ambigüedad.
- Paneo con el botón del medio del mouse (igual que en `MapCanvas.vue`)
  en los tres diálogos de colisión (tile/objeto/grupo de tiles), que
  antes no tenían forma de llegar a una parte del lienzo que se saliera
  del área visible a zoom alto salvo la scrollbar nativa.
- Canvas de los tres diálogos de colisión dimensionado con
  `devicePixelRatio` para que el pixel art no se vea despixelado en
  pantallas con escalado fraccional (ver error #18).
- Las líneas divisorias de celda del mapa y del tileset se mueven al
  canvas de overlay (mismo mecanismo que ya usa la colisión/los
  objetos sueltos desde `map-collision-editing`) para que no se vean
  despixeladas a ningún zoom; el recuadro de selección de un tile deja
  de crecer de grosor junto con el zoom.

### Edición de colisión directo en el mapa (plan original:
`/home/abs/.claude/plans/harmonic-inventing-tarjan.md`)

Antes, las formas de colisión de un tile (viven en
`tileset.tiles[].objectgroup.objects`, **por tile, no por celda** —
editar una afecta todas las celdas del mapa que usan ese tile) solo se
podían dibujar/editar en `TileCollisionDialog.vue`, de a un tile
pelado por vez. Se agregó edición directa sobre `MapCanvas.vue`,
reusando el zoom y el contexto del mapa:

- Herramientas `select/rect/ellipse/point` en el canvas del mapa,
  mismo comportamiento que el diálogo (`rect` reparte el gesto entre
  todas las celdas no vacías que toca, una forma por tile distinto
  tocado; `ellipse`/`point` van enteros al tile bajo el mousedown).
- Geometría de selección/resize (`handlePositions`, `hitTestHandle`,
  `applyResize`, hit-test de lista de formas) extraída a
  `frontend/src/lib/collisionShapeGeometry.js`, sin estado ni
  dependencia de Vue, usada tanto por el diálogo como por el mapa (ya
  no hay dos copias que se puedan desincronizar).
- `tile-metadata.js` generalizado para recibir `tilesetIndex`
  explícito (antes siempre asumía el tileset de la pestaña activa de
  la paleta), con `addCollisionShape`/`addCollisionShapesBatch`/
  `updateCollisionShape`/`removeCollisionShape` nuevas.
- Zoom ajustable (8x–64x) agregado también dentro del propio
  `TileCollisionDialog.vue` en esta misma tanda, antes de decidir
  construir la edición sobre el mapa.

## Errores encontrados y solución exacta

Orden cronológico. Cada uno: causa precisa → fix aplicado.

1. **Deshacer no restauraba nada tras borrar un tileset**
   (`editor-ux-and-project-support`). Causa: el snapshot de deshacer
   clonaba con un spread superficial (`{...editor.mapData}`), que deja
   proxies reactivos de Vue adentro del objeto nuevo; `structuredClone()`
   no puede clonar un Proxy y tiraba en silencio antes de empujar al
   historial. Fix: clonar con `structuredClone(toRaw(...))`, igual que
   ya hacían `undo()`/`redo()`.

2. **Canvas no se limpiaba en un mapa sin tileset**
   (`editor-ux-and-project-support`). Causa: `draw()` cortaba temprano
   si `editor.tilesets` estaba vacío; un mapa nuevo o creado desde un
   proyecto (sin tileset aún) mostraba celdas pintadas de otra pestaña
   abierta "sangrando" hasta agregar un tileset. Fix: `draw()` ya no
   corta por falta de tilesets antes de limpiar el canvas.

3. **Ícono de la app invisible tras instalar el `.deb`**
   (`editor-ux-and-project-support`). Causa: el tema hicolor de
   iconos solo escanea los tamaños que declara su propio
   `index.theme` (16 a 512 + scalable); el ícono se instalaba a
   1024x1024, un tamaño que el tema nunca mira, así que GTK/GNOME caía
   al ícono genérico. Fix: generar el ícono en cada tamaño estándar de
   hicolor (16/24/32/48/64/128/256/512) con Pillow a partir del PNG
   fuente de 1024x1024, en `build-deb.sh`.

4. **`build/appicon.png` seguía siendo el ícono por defecto de Wails**
   (`editor-ux-and-project-support`). Causa: nunca se había
   reemplazado desde `wails init` (el "W" negro genérico); el fix
   anterior de tamaños funcionaba, pero empaquetaba la imagen
   equivocada. Encontrado tras instalar el `.deb` reconstruido y ver
   el ícono de Wails en el launcher. Fix: regenerado desde el logo
   real (`frontend/src/assets/icon.svg`) a 1024x1024 con Pillow.

5. **`build/windows/icon.ico` con el mismo ícono placeholder**
   (`editor-ux-and-project-support`). Causa: mismo origen que el
   anterior — Wails solo autogenera el ícono de macOS desde
   `appicon.png`; el de Windows (`.ico`) se suministra a mano y nunca
   se había actualizado. Fix: regenerado con Pillow en los 7 tamaños
   típicos de `.ico` (16/24/32/48/64/128/256). (macOS no necesitó
   fix: no hay `.icns` committeado, Wails lo genera fresco en cada
   build desde `appicon.png`, ya corregido.)

6. **AppImage seguía necesitando `libwebkit2gtk-4.1-0` instalado en el
   host** (`editor-ux-and-project-support`). Causa: esta build de
   Ubuntu de `libwebkit2gtk-4.1` busca sus procesos auxiliares en una
   ruta absoluta fija compilada en el binario; el intento de
   workaround con mount namespace en `AppRun` no corre porque Ubuntu
   bloquea user namespaces sin privilegios por defecto. No es un bug
   con fix: se abandonó el AppImage y se dejó solo el `.deb` (que
   declara esa misma dependencia y deja que `apt` la resuelva, sin
   empaquetar nada).

7. **Íconos pi-undo y pi-replay son el mismo glifo**
   (`editor-ux-and-project-support`). Causa: primeicons 7.0.0 no
   tiene un ícono distinto para redo. Fix: se usaron glifos distintos
   a propósito para deshacer/rehacer en vez de confiar en el par
   semánticamente "correcto" de la librería.

8. **Ruta de imagen de tileset quedaba desactualizada tras guardar en
   la misma sesión** (commits directos, rework de proyectos). Causa:
   la normalización de ruta que hace `SaveMap` para la imagen de un
   tileset se aplicaba solo a una copia local dentro del loop y nunca
   se escribía de vuelta al `EditorState` devuelto; un guardado
   seguido de un borrado o renombrado sin reabrir el mapa podía operar
   sobre una ruta vieja. Fix: `SaveMap` devuelve el `EditorState`
   corregido y el frontend lo vuelve a aplicar después de guardar.

9. **Seleccionar una capa en el árbol "Capas" corrompía el historial
   de deshacer** (`layers-object-tree`). Causa: un click en la fila
   también la enfoca (PrimeVue Tree la hace focusable), y ese foco
   podía fusionarse en un snapshot de deshacer que estaba pensado solo
   para el input de renombrar. Fix: el guard de foco en
   `LayersPanel.vue` exige específicamente el `<input>` nativo de
   renombrado, no cualquier elemento no-botón.

10. **Overlay y controles de colisión excesivamente grandes y
    despixelados a zoom alto** (`map-collision-editing`). Causa:
    anchos de línea y tamaños de los controles de arrastre estaban
    fijos en píxeles crudos del canvas; como el canvas base se dibuja
    sin factor de zoom y se escala por CSS, esos trazos crecían
    visualmente junto con `editor.zoom`. Fix (parcial, primer intento):
    dividir anchos de línea y tamaños de control por `editor.zoom`
    para que midan lo mismo en pantalla sin importar el zoom.

11. **Formas de colisión creadas desde el diálogo por-tile no se
    podían seleccionar ni editar en el mapa** (`map-collision-editing`).
    Causa: el hit-testing de colisión (`tileAtCell`, `cellsForTile`,
    `hitTestCollisionShape`) estaba acotado a `activeLayer()`
    solamente, mientras que el overlay pasivo ya recorría todas las
    capas de tile visibles; tener como capa activa algo que no era de
    tiles (ej. un objectgroup "houses"/"tree", usado por los
    marcadores de grupos de tiles) rompía en silencio toda la edición
    de colisión basada en mapa. Fix: nueva `visibleTileLayers()`; toda
    herramienta de colisión recorre todas las capas de tile visibles
    sin importar cuál es la activa; el despacho de
    `onCollisionMouseDown` en `onMouseDown` se adelantó, antes del
    gate de capa activa/bloqueada.

12. **Bordes y puntos de arrastre de colisión seguían viéndose
    despixelados/mezclados pese al halo de contraste**
    (`map-collision-editing`). Causa real (confirmada con recorte de
    píxeles): los anchos de trazo necesarios para verse constantes en
    pantalla a zoom alto eran menores a 1 px crudo del canvas; ese
    trazo se antialiaseaba a un valor de alfa bajo en el buffer chico,
    y el escalado CSS posterior `image-rendering:pixelated` (vecino
    más cercano) ampliaba ese pixel tenue en un bloque grande,
    mezclado/borroso, en vez de una línea nítida — un color
    (ej. negro+amarillo en una esquina) terminaba viéndose como un
    solo color mezclado (marrón/ámbar). Fix real: un `<canvas>` de
    overlay aparte, superpuesto (`position:absolute`,
    `pointer-events:none` para que los clicks sigan llegando al canvas
    base), dimensionado a su propia resolución nativa exacta
    (1 px de canvas = 1 px de pantalla: `Math.round(ancho*zoom)`), sin
    `image-rendering:pixelated`; se dibuja con
    `octx.scale(zoom, zoom)` para reusar el mismo código de dibujo en
    espacio de píxeles de mapa sin cambios, pero el antialiasing del
    navegador ahora ocurre directamente a la resolución final.

13. **No había botón visible para borrar una forma de colisión
    seleccionada** (`map-collision-editing`). Causa: solo existía el
    atajo de teclado Supr (igual que para objetos sueltos, pero sin
    ninguna pista visual de que existiera). Fix: botón de papelera en
    la toolbar, habilitado solo con una forma seleccionada.

14. **Borrar una forma de colisión con Supr se bloqueaba si la capa
    ACTIVA estaba bloqueada**, aunque el tile dueño de esa forma
    viviera en otra capa sin bloquear (`map-collision-editing`).
    Causa: el chequeo `!activeLayer()?.locked` en esa rama de
    `onKeydown`, inconsistente con que la edición de colisión ya es
    independiente de cuál es la capa activa (fix #11). Encontrado al
    agregar el botón de papelera (#13). Fix: se quitó ese chequeo.

15. **El zoom "hacía cosas raras" y se perdió el paneo con click del
    botón del medio**, tras el fix del canvas de overlay (#12)
    (`map-collision-editing`). Causa: el nuevo `<div class="canvas-stack">`
    que envuelve los dos `<canvas>` (base + overlay) no tiene contenido
    en flujo normal — sus dos hijos son `position:absolute`, así que no
    cuentan para el tamaño mínimo intrínseco del div. Como flex item
    dentro de `.canvas-wrap` (`display:flex`), su `min-width`/`min-height:
    auto` resolvía a 0, y con `flex-shrink:1` (default), el navegador lo
    encogía para que SIEMPRE entrara en el viewport sin desbordar, sin
    importar su ancho/alto explícito (`:style="displayStyle"`, que
    refleja `mapa * tileSize * zoom`). Esto rompía dos cosas a la vez: la
    imagen se veía estirada/aplastada a zoom alto (se dibuja a su
    resolución real pero se mostraba encogida), y `canvas-wrap` dejaba de
    desbordar nunca, así que no había nada que recorrer — ni con la
    rueda ni arrastrando con el botón del medio. Antes del refactor el
    flex item era el `<canvas>` directamente, un elemento reemplazado (como
    `<img>`), que sí respeta su tamaño explícito como mínimo aunque no
    tenga contenido en flujo; el bug es específico de haber envuelto en
    un `<div>`. Fix: `flex-shrink: 0` en `.canvas-stack`. Confirmado con
    Xvfb a 800% de zoom: aparece la barra de scroll, la imagen deja de
    verse deformada, y arrastrar con el botón del medio mueve la vista
    (el indicador del minimapa se desplaza).

16. **El backend pisaba en silencio `tileGroupId`/`tilesetSource`/
    `collision`/`id` al guardar o reabrir un mapa**
    (`object-tilegroup-collision`). Causa: `backend/mapjson/map.go`'s
    structs `Object`/`TileGroup`/`Tileset` no declaraban esos campos
    nuevos del frontend — cualquier campo no declarado en un struct Go
    decodificado por tags JSON se pierde en el round-trip
    (`SaveMap`/`OpenMap`), aunque el frontend lo mande bien. Encontrado
    probando en vivo: estampar un grupo, guardar, reabrir, y ver que la
    referencia viva desaparecía. Fix: agregar `TileGroupId`/
    `TilesetSource` a `Object`, `Id`/`Collision` a `TileGroup`,
    `NextTileGroupId` a `Tileset`, un struct `Shape` nuevo para
    `TileGroup.Collision`; `TestTileGroupRoundTrip` extendido (con
    `reflect.DeepEqual`, porque `TileGroup` con un slice adentro ya no
    es comparable con `!=`) para que esto no se repita en silencio.

17. **Borrar la última forma de colisión de un tile, o el último color
    de un Terrain Set, dejaba el historial de deshacer envenenado**
    (`object-tilegroup-collision`, encontrado de paso). Mismo patrón de
    fondo que el error #1 (`structuredClone` no puede clonar un Proxy
    de Vue) pero más sutil: `pruneTileEntryIfEmptyIn` (`tile-metadata.js`)
    y `removeWangColor`/`cycleTerrainCorner` (`terrain-sets.js`)
    reasignaban `arr = arr.filter(...)` sin `toRaw()` antes —
    `.filter()` sobre un arreglo reactivo de Vue devuelve un arreglo
    nuevo, pero sus ELEMENTOS siguen siendo proxies, que quedan
    escondidos dentro del árbol "crudo" (`editor.tilesets`). El borrado
    en sí se veía bien en pantalla; recién el PRÓXIMO
    `withUndoSnapshot` de cualquier cosa (no solo de colisión/terreno)
    tronaba con `DataCloneError` silencioso al clonar el snapshot,
    después de mutar pero antes de empujar al historial y de
    `markDirty()` — ese Ctrl+Z se perdía, el documento no quedaba
    marcado sucio, y el árbol seguía envenenado para cualquier
    operación posterior hasta que un Guardar reemplazara
    `editor.tilesets` entero por una copia nueva del backend. Fix:
    `toRaw(arr).filter(...)` antes de reasignar, en los tres sitios.

18. **Al hacer zoom, el pixel art y el trazo del dibujo se veían
    despixelados en los diálogos de colisión (tile/grupo/objeto)**
    (`object-tilegroup-collision`) — reportado por el usuario con
    capturas de su máquina real, **no reproducible** en el entorno de
    prueba propio (Xvfb a `devicePixelRatio=1`). Causa probable: cada
    canvas fijaba `canvas.width`/`height` en unidades CSS sin
    multiplicar por `devicePixelRatio`; con escalado de pantalla
    fraccional (común en Linux/GNOME) el buffer real queda más chico
    que los píxeles físicos de pantalla, y el navegador lo estira con
    interpolación al componer — un paso que `imageSmoothingEnabled =
    false` e `image-rendering:pixelated` NO controlan (esos solo
    afectan el escalado DENTRO del canvas, no el blit final a pantalla).
    Fix: `canvas.width/height = cssSize * devicePixelRatio`,
    `canvas.style.width/height` fijado explícito en unidades CSS,
    `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)` antes de dibujar;
    `toTilePoint()` recalculado contra `canvas.style.width` (no
    `canvas.width`, ya inflado por dpr) para que el mapeo de mouse a
    coordenada de tile no se rompiera. Aplicado a los tres diálogos de
    colisión. Sin confirmación final del usuario en su máquina real al
    momento de escribir esto.

19. **No se podía panear con el botón del medio del mouse en los
    diálogos de colisión cuando el zoom hacía que el lienzo se saliera
    del área visible** (`object-tilegroup-collision`). Causa: a
    diferencia de `MapCanvas.vue` (paneo con el botón del medio desde
    `map-collision-editing`), los tres diálogos de colisión nunca lo
    implementaron — cualquier botón del mouse caía directo en la
    lógica de dibujo/selección de la herramienta activa. Fix: mismo
    patrón de `MapCanvas.vue` portado a los tres (`ev.button === 1`
    revisado ANTES que la herramienta activa, scroll del wrapper del
    canvas), con `mouseup` escuchado en `window` (no solo en el
    canvas) para que soltar el botón fuera del lienzo no deje el
    paneo "pegado".

20. **La colisión de un grupo de tiles no se dibujaba en el mapa al
    activar "Ver colisiones", para marcadores estampados ANTES de que
    existiera la referencia viva** (`object-tilegroup-collision`).
    Causa: `resolveTileGroupForInstance` exige `tilesetSource`+
    `tileGroupId` en el objeto, campos que solo `stampGroupAt` llena en
    marcadores NUEVOS — cualquier marcador ya estampado en una sesión
    anterior se queda sin ellos para siempre, sin forma de que el
    usuario los agregue a mano. Fix: `migrateLegacyTileGroupInstances`,
    corrida una vez al abrir cualquier mapa (desde `buildDocFromState`
    en `documents.js`, el único punto por el que pasan
    `createNewMap`/`openMapFromDisk`/`openProjectMap`), busca por
    nombre+tamaño en píxeles un único grupo sin ambigüedad entre todos
    los tilesets del mapa y completa los campos retroactivamente; con
    más de una coincidencia se deja sin resolver (mejor no mostrar
    colisión que adivinar mal a cuál grupo pertenece).

21. **Las líneas divisorias de celda del mapa y del tileset se veían
    despixeladas/lavadas al acercar el zoom, y el recuadro de
    selección de un tile se veía "muy grueso" a zoom alto**
    (`object-tilegroup-collision`). Causa: mismo motivo exacto que el
    error #12 pero sin corregir todavía para la GRILLA: se dibujaba en
    el mismo canvas que el pixel art, a resolución nativa, agrandada
    por CSS con `image-rendering:pixelated` — un trazo de 1px se
    antialiasea a un gris diluido antes de ese agrandado "vecino más
    cercano", que lo deja como una franja lavada en vez de una línea
    nítida. El recuadro de selección del tileset, con `lineWidth` fijo
    en píxeles crudos del canvas, crecía de grosor junto con el zoom en
    vez de mantenerse constante en pantalla. Fix: grilla movida al
    canvas de overlay ya existente en `MapCanvas.vue`
    (`drawGridOverlay`), y uno nuevo agregado a `TilesetPalette.vue`
    (`overlayCanvasRef`/`renderOverlay`, que no existía ahí todavía —
    esa paleta solo tenía un canvas); `lineWidth` de grilla y de
    selección divididos por el zoom correspondiente (`editor.zoom`/
    `editor.paletteZoom`) para que midan lo mismo en pantalla sin
    importar cuánto se acerque.

## Notas para una sesión futura (de Claude a Claude)

- **La colisión es por tile, no por celda.** `tileset.tiles[].objectgroup.objects`.
  Cualquier herramienta de colisión (diálogo o mapa) debe recorrer
  **todas las capas de tile visibles** (`visibleTileLayers()` en
  `MapCanvas.vue`), nunca solo `activeLayer()` — ver error #11. Esto
  también aplica a cualquier futuro chequeo de `activeLayer()?.locked`
  cerca de colisión: la capa activa no es necesariamente la dueña del
  tile (ver error #14).
- **El canvas del mapa son DOS `<canvas>` apilados** desde
  `map-collision-editing`: `canvasRef` (pixel art, resolución cruda
  del mapa, `image-rendering:pixelated`, ahí van todos los
  mousedown/mousemove/contextmenu) y `overlayCanvasRef` (overlay de
  colisión, resolución nativa = tamaño en pantalla,
  `pointer-events:none`). Están envueltos en `.canvas-stack`, que
  **debe** tener `flex-shrink:0` (ver error #15) — cualquier cambio
  futuro a esa estructura de divs/flex debe revisar que esa propiedad
  siga ahí.
- **Antes de dibujar cualquier trazo nuevo con ancho pensado para
  verse constante en pantalla** (`X / editor.zoom`), recordar el
  problema de error #12: un ancho menor a 1px crudo en un canvas
  escalado con `pixelated` se ve mezclado/borroso, no nítido. Dibujar
  ese tipo de overlay en `overlayCanvasRef` (resolución nativa), no en
  el canvas base.
- **Geometría de formas de colisión compartida**:
  `frontend/src/lib/collisionShapeGeometry.js` es la única fuente de
  verdad para hit-test/resize de formas, usada por
  `TileCollisionDialog.vue` y `MapCanvas.vue`. No duplicar esta lógica
  de nuevo en un componente.
- **Proyectos**: `tilesmith.json` en la raíz es bookkeeping del
  frontend únicamente (nombre, carpetas de tilesets/imágenes,
  `MapPath` del último mapa guardado); nunca se referencia desde el
  JSON del mapa/tileset, que se mantiene formato Tiled puro.
- **Deshacer/rehacer**: cualquier snapshot nuevo para el historial debe
  clonar con `structuredClone(toRaw(...))`, nunca con spread superficial
  (ver error #1) — un spread deja proxies de Vue adentro y
  `structuredClone` tira en silencio.
- **Pipeline de verificación manual** usado en toda la sesión de
  `map-collision-editing`: Xvfb (`Xvfb :99 -screen 0 1700x1050x24`) +
  la app lanzada con `DISPLAY=:99 GDK_BACKEND=x11
  LIBGL_ALWAYS_SOFTWARE=1 ./build/bin/tilesmith` + capturas con
  `ffmpeg -f x11grab` + clicks/drags con `xdotool`. Para reabrir un
  archivo sin retipear rutas (bug conocido de corrupción al escribir
  en la barra de ubicación de GTK), usar el sidebar "Recientes" del
  selector de archivos. Probar siempre sobre una copia descartable del
  proyecto, nunca el proyecto real del usuario.
- **Nombrado de ramas**: una rama por feature, nombre descriptivo en
  kebab-case (ver lista completa arriba), mezclada con
  `--no-ff` a `development` para dejar rastro del feature en el log
  (`git log --graph` muestra claramente cada "Merge branch 'x' into
  development").
