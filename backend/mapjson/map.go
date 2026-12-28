// Package mapjson modela el formato JSON de mapas y tilesets de Tiled.
// La forma de estos structs (nombres de campo JSON incluidos) esta
// deliberadamente alineada con el paquete mapjson de rpg-go, para que los
// mapas que guarda Tilesmith sean el mismo archivo que ya sabe leer el juego.
package mapjson

// Layer es una capa: de tiles (Data lleno, Type "tilelayer") o de objetos
// (Objects lleno, Type "objectgroup"). Tiled modela ambas con la misma forma
// de JSON, discriminada por Type, asi que aca tambien.
type Layer struct {
	Data []int `json:"data,omitempty"`

	Width  int `json:"width"`
	Height int `json:"height"`

	Id      int     `json:"id"`
	Opacity float64 `json:"opacity"`

	X int `json:"x"`
	Y int `json:"y"`

	Name string `json:"name"`
	Type string `json:"type"`

	Visible bool `json:"visible"`
	Locked  bool `json:"locked,omitempty"`

	Objects    []Object   `json:"objects,omitempty"`
	Properties []Property `json:"properties,omitempty"`
}

// Object es un elemento de una capa de objetos: un rectangulo, un punto o
// una elipse, en coordenadas de pixeles (no encajadas a la grilla de tiles).
type Object struct {
	Id       int     `json:"id"`
	Name     string  `json:"name"`
	Type     string  `json:"type"`
	X        float64 `json:"x"`
	Y        float64 `json:"y"`
	Width    float64 `json:"width,omitempty"`
	Height   float64 `json:"height,omitempty"`
	Rotation float64 `json:"rotation"`
	Visible  bool    `json:"visible"`

	Point   bool `json:"point,omitempty"`
	Ellipse bool `json:"ellipse,omitempty"`

	// Gid, si no es 0, hace de este un "tile object": en vez de una forma
	// generica, se dibuja con la imagen del tile al que apunta el gid,
	// libremente (no atado a la grilla de ninguna capa de tiles). A
	// diferencia de una celda de capa de tiles (que ancla arriba-izquierda),
	// Tiled ancla un tile object abajo-izquierda: (X, Y) es su esquina
	// inferior izquierda, no la superior.
	Gid int `json:"gid,omitempty"`

	// Text, si no es nil, hace de este un objeto de texto: una etiqueta
	// dibujada con el string y estilo dados, en vez de una forma o un tile.
	Text *ObjectText `json:"text,omitempty"`

	// SourceLayerId, solo relevante cuando Type == "tileGroup" (ver
	// tile-groups.js en el frontend): el id de la capa de TILES que tiene las
	// celdas que este marcador representa, para poder moverlas junto con el
	// marcador si el usuario lo arrastra. 0 = no aplica (cualquier otro
	// objeto, puesto a mano por el usuario).
	SourceLayerId int `json:"sourceLayerId,omitempty"`

	// TileGroupId + TilesetSource, tambien solo para Type == "tileGroup":
	// referencia viva a LA PLANTILLA (tileset.tilegroups[], ver TileGroup mas
	// abajo) que le dio origen a este marcador, para poder resolver su
	// colision en el momento (resolveTileGroupForInstance del lado del
	// frontend) en vez de llevarse una copia fija al estamparse -- asi
	// editar la colision de la plantilla despues actualiza de una todas sus
	// copias ya puestas en el mapa.
	TileGroupId   int    `json:"tileGroupId,omitempty"`
	TilesetSource string `json:"tilesetSource,omitempty"`

	Properties []Property `json:"properties,omitempty"`
}

// ObjectText es el contenido y estilo de un objeto de texto. Tiled soporta
// bastantes campos mas (familia de fuente, negrita/italica, alineacion,
// ajuste de linea); aca solo los basicos.
type ObjectText struct {
	Text      string `json:"text"`
	Color     string `json:"color,omitempty"`
	PixelSize int    `json:"pixelsize,omitempty"`
}

// Property es una propiedad personalizada tipada. Tiled permite un par de
// tipos mas (object, class); aca no, son casos de uso bastante mas de nicho
// que los 6 que si se soportan.
type Property struct {
	Name  string      `json:"name"`
	Type  string      `json:"type"` // "string" | "int" | "float" | "bool" | "color" | "file"
	Value interface{} `json:"value"`
}

// TilesetRef es la referencia a un tileset dentro del mapa: desde que gid
// empieza (FirstGid) y en que archivo buscar su contenido (Source, relativo
// al archivo del mapa).
type TilesetRef struct {
	FirstGid int    `json:"firstgid"`
	Source   string `json:"source"`
}

// Tile es cada entrada de "tiles" en un tileset. En uno de coleccion de
// imagenes (cada tile es su propio archivo, como buildings.json en rpg-go)
// Image/ImageWidth/ImageHeight van puestos. En uno de imagen unica es solo
// metadata extra para un tile que ya tiene imagen por estar recortado del
// tileset (por ahora, su animacion), asi que esos tres van vacios.
type Tile struct {
	Id          int    `json:"id"`
	Image       string `json:"image,omitempty"`
	ImageHeight int    `json:"imageheight,omitempty"`
	ImageWidth  int    `json:"imagewidth,omitempty"`

	Animation []Frame `json:"animation,omitempty"`

	// ObjectGroup, si no es nil, son las formas de colision de este tile:
	// Tiled las guarda como una capa de objetos normal (mismo Object que usa
	// una capa de objetos del mapa), solo que colgando del tile en vez del
	// mapa. Tilesmith no la dibuja en ningun lado por su cuenta — es carga de
	// datos para que el juego que consuma el mapa la use para su propia
	// colision.
	ObjectGroup *TileObjectGroup `json:"objectgroup,omitempty"`

	// Properties son propiedades personalizadas DE ESTE TILE (mismo Property
	// generico que ya usan Layer/Object) -- hoy solo "aboveChar" (bool), para
	// que el juego dibuje ESTA celda despues del personaje sin importar la
	// capa donde este pintada (ver Layer.AboveChar, que hace lo mismo pero
	// para la capa entera). Tilesmith no le da significado propio a ninguna:
	// es carga de datos para quien consuma el mapa.
	Properties []Property `json:"properties,omitempty"`
}

// TileObjectGroup es la capa de colision de un Tile. Type/DrawOrder son
// siempre los mismos valores fijos que escribe Tiled real para esto.
type TileObjectGroup struct {
	Type      string   `json:"type"`
	DrawOrder string   `json:"draworder"`
	Objects   []Object `json:"objects,omitempty"`
}

// Frame es un cuadro de la animacion de un tile: que tile local mostrar
// (TileId) y por cuantos milisegundos (Duration).
type Frame struct {
	TileId   int `json:"tileid"`
	Duration int `json:"duration"`
}

// Grid describe el tamano de celda de un tileset de coleccion de imagenes.
// Solo aplica a ese modo, por eso va detras de un puntero: asi se omite del
// JSON en un tileset de imagen unica.
type Grid struct {
	Height      int    `json:"height"`
	Orientation string `json:"orientation"`
	Width       int    `json:"width"`
}

// Tileset es el contenido de un archivo de tileset externo. Soporta los dos
// modos de Tiled:
//   - Imagen unica: Image/ImageWidth/ImageHeight puestos, Tiles vacio.
//   - Coleccion de imagenes: Tiles con una imagen por tile (como ya usa
//     rpg-go), Image vacio.
type Tileset struct {
	Columns      int    `json:"columns"`
	Grid         *Grid  `json:"grid,omitempty"`
	Margin       int    `json:"margin"`
	Name         string `json:"name"`
	Spacing      int    `json:"spacing"`
	TileCount    int    `json:"tilecount"`
	TiledVersion string `json:"tiledversion"`
	TileHeight   int    `json:"tileheight"`
	Tiles        []Tile `json:"tiles,omitempty"`
	TileWidth    int    `json:"tilewidth"`
	Type         string `json:"type"`
	Version      string `json:"version"`

	Image       string `json:"image,omitempty"`
	ImageWidth  int    `json:"imagewidth,omitempty"`
	ImageHeight int    `json:"imageheight,omitempty"`

	WangSets []WangSet `json:"wangsets,omitempty"`

	TileGroups []TileGroup `json:"tilegroups,omitempty"`

	// NextTileGroupId es el contador del que sale el ID de cada TileGroup
	// nuevo (ver su comentario) -- mismo patron que Map.NextObjectId/
	// NextLayerId: nunca se reusa ni se corre al borrar un grupo, para que un
	// Object.TileGroupId ya guardado en el mapa siga apuntando al grupo
	// correcto pase lo que pase con los demas.
	NextTileGroupId int `json:"nextTileGroupId,omitempty"`
}

// TileGroup define un rectangulo de celdas contiguas de este tileset que se
// puede estampar de una sola vez (ver stampGroupAt en tile-groups.js):
// pensado para objetos visuales de varios tiles (ej. una casa) que siguen
// viviendo en la hoja compartida del tileset, sin volverse una imagen
// aparte. No es un campo estandar de Tiled (como WangSets, tampoco lo es
// realmente un invento ajeno al formato: cualquier otro lector simplemente
// lo ignora) -- Tile es el id local de la celda superior-izquierda del
// grupo; Width/Height, su tamaño en tiles.
type TileGroup struct {
	// Id identifica el grupo de forma estable (nunca se reusa ni cambia al
	// reordenar/renombrar/borrar otro grupo): es lo que cada objeto ya
	// estampado guarda en Object.TileGroupId para seguir encontrando a SU
	// grupo. omitempty porque un grupo creado antes de que existiera este
	// campo puede no tenerlo todavia (el frontend se lo asigna recien al
	// estampar la primera copia nueva, ver ensureTileGroupId).
	Id     int    `json:"id,omitempty"`
	Name   string `json:"name"`
	Tile   int    `json:"tile"`
	Width  int    `json:"width"`
	Height int    `json:"height"`

	// Collision es la forma de colision de la PLANTILLA: TODO objeto ya
	// estampado de este grupo (por Object.TileGroupId) la comparte por
	// referencia en vez de llevarse una copia -- editarla aca actualiza de
	// una todas las copias ya puestas en el mapa (ver
	// object-collision.js/tile-groups.js del frontend para el mecanismo
	// completo). nil/vacio si el grupo todavia no tiene colision propia.
	Collision []Shape `json:"collision,omitempty"`
}

// Shape es una forma de colision suelta, en coordenadas relativas a quien
// sea que la contenga (hoy, TileGroup.Collision) -- mismos campos que
// Object pero sin nada de lo que una forma no necesita (id, nombre, texto,
// propiedades): una forma no es a su vez un objeto.
type Shape struct {
	X       float64 `json:"x"`
	Y       float64 `json:"y"`
	Width   float64 `json:"width"`
	Height  float64 `json:"height"`
	Ellipse bool    `json:"ellipse,omitempty"`
	Point   bool    `json:"point,omitempty"`
}

// WangColor es un color/terreno definido dentro de un WangSet (ej. "pasto",
// "agua"). Tile es el id local de un tile del tileset usado como icono para
// representar este color en la interfaz (-1 si no hay ninguno elegido).
type WangColor struct {
	Name        string  `json:"name"`
	Color       string  `json:"color"`
	Tile        int     `json:"tile"`
	Probability float64 `json:"probability"`
}

// WangTile asocia un tile (por su id local) a un WangId: que color de
// terreno le corresponde a cada una de sus 8 posiciones (ver WangSet.WangId).
type WangTile struct {
	TileId int    `json:"tileid"`
	WangId [8]int `json:"wangid"`
}

// WangSet es lo que la interfaz de Tiled moderno llama "Terrain Set". El
// formato real de Tiled admite tres tipos (Corner/Edge/Mixed) con hasta 8
// posiciones por WangId -- Top,TopRight,Right,BottomRight,Bottom,BottomLeft,
// Left,TopLeft, en ese orden fijo (confirmado contra
// src/libtiled/wangset.h y maptovariantconverter.cpp del propio Tiled). Aca
// se soporta nada mas el tipo "corner" (que es el que de verdad arma tilesets
// de transicion de borde estilo blob/autotile, el caso real de este
// proyecto); Tilesmith solo llena los 4 indices impares (las esquinas) de
// cada WangId y deja los pares (los bordes) en 0 — un archivo que si usa
// bordes o tipo mixto, abierto aca, conserva esos valores intactos (no se
// tocan al leer/escribir), pero Tilesmith no los edita ni los entiende.
type WangSet struct {
	Name      string      `json:"name"`
	Type      string      `json:"type"` // Tilesmith siempre escribe "corner"
	Tile      int         `json:"tile"` // id local usado como icono del set, -1 si ninguno
	Colors    []WangColor `json:"colors"`
	WangTiles []WangTile  `json:"wangtiles"`
}

// Map es el archivo completo que exporta Tiled para un mapa: sus capas
// (Layers) y los tilesets que usa (TileSets).
type Map struct {
	CompressionLevel int  `json:"compressionlevel"`
	Height           int  `json:"height"`
	Width            int  `json:"width"`
	TileWidth        int  `json:"tilewidth"`
	NextLayerId      int  `json:"nextlayerid"`
	NextObjectId     int  `json:"nextobjectid"`
	TileHeight       int  `json:"tileheight"`
	Infinite         bool `json:"infinite"`

	Orientation  string `json:"orientation"`
	RenderOrder  string `json:"renderorder"`
	TiledVersion string `json:"tiledversion"`

	Type    string `json:"type"`
	Version string `json:"version"`

	BackgroundColor string `json:"backgroundcolor,omitempty"`

	Layers     []Layer      `json:"layers"`
	TileSets   []TilesetRef `json:"tilesets"`
	Properties []Property   `json:"properties,omitempty"`
}
