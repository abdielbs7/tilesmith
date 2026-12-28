package mapio

import "tilesmith/backend/mapjson"

// NewMapParams son los datos que pide el dialogo de "Nuevo mapa". Si
// TilesetImagePaths tiene algo, se arma un tileset de coleccion de imagenes
// (TileWidth/TileHeight se ignoran, no aplican); si no, uno de imagen unica
// a partir de TilesetImagePath como antes.
type NewMapParams struct {
	TilesetImagePath  string   `json:"tilesetImagePath"`
	TilesetImagePaths []string `json:"tilesetImagePaths"`
	TileWidth         int      `json:"tileWidth"`
	TileHeight        int      `json:"tileHeight"`
	MapWidth          int      `json:"mapWidth"`
	MapHeight         int      `json:"mapHeight"`
}

// NewMap arma un mapa nuevo, vacio, de una sola capa. Si params trae una
// imagen (o varias, para uno de coleccion) arranca con un tileset ya armado,
// igual que antes; si no trae ninguna, arranca sin tilesets (TileSets queda
// en []), para poder crear un mapa/proyecto sin verse obligado a elegir una
// imagen en ese mismo momento -- se le pueden ir sumando despues con
// AddTileset. En ese caso el tamano de tile del mapa sale directo de
// params.TileWidth/TileHeight (no hay tileset del que sacarlo todavia).
func NewMap(params NewMapParams) (*EditorState, error) {
	noTileset := params.TilesetImagePath == "" && len(params.TilesetImagePaths) == 0

	var bundles []Bundle
	var tileSets []mapjson.TilesetRef
	tileWidth, tileHeight := params.TileWidth, params.TileHeight

	if !noTileset {
		var bundle Bundle
		var err error
		if len(params.TilesetImagePaths) > 0 {
			bundle, err = buildCollectionBundle(params.TilesetImagePaths)
		} else {
			bundle, err = buildSingleImageBundle(params.TilesetImagePath, params.TileWidth, params.TileHeight)
		}
		if err != nil {
			return nil, err
		}
		// El tamano de tile del mapa en si lo marca su primer tileset; si es
		// de coleccion, no hay un tamano "real" uniforme, asi que se usa el
		// nominal (el maximo de sus imagenes) que ya calculo
		// buildCollectionBundle.
		tileWidth, tileHeight = bundle.Tileset.TileWidth, bundle.Tileset.TileHeight
		bundles = []Bundle{bundle}
		tileSets = []mapjson.TilesetRef{{FirstGid: 1, Source: bundle.Tileset.Name + ".json"}}
	} else {
		bundles = []Bundle{}
		tileSets = []mapjson.TilesetRef{}
	}

	emptyData := make([]int, params.MapWidth*params.MapHeight)
	mapData := mapjson.Map{
		CompressionLevel: -1,
		Height:           params.MapHeight,
		Width:            params.MapWidth,
		TileWidth:        tileWidth,
		TileHeight:       tileHeight,
		NextLayerId:      2,
		NextObjectId:     1,
		Infinite:         false,
		Orientation:      "orthogonal",
		RenderOrder:      "right-down",
		TiledVersion:     tiledVersionTarget,
		Type:             "map",
		Version:          "1.10",
		Layers: []mapjson.Layer{
			{
				Data:    emptyData,
				Width:   params.MapWidth,
				Height:  params.MapHeight,
				Id:      1,
				Opacity: 1,
				Name:    "Tile Layer 1",
				Type:    "tilelayer",
				Visible: true,
			},
		},
		TileSets: tileSets,
	}

	return &EditorState{MapData: mapData, Tilesets: bundles}, nil
}

// AddTilesetParams son los datos para sumarle un tileset mas a un mapa que
// ya existe (ej. agregar el tileset de edificios a un mapa que ya tiene uno
// de piso). NextFirstGid lo calcula el frontend, que ya tiene el tilecount
// de todos los tilesets cargados — aca solo hace falta usarlo.
type AddTilesetParams struct {
	MapData           mapjson.Map `json:"mapData"`
	NextFirstGid      int         `json:"nextFirstGid"`
	TilesetImagePath  string      `json:"tilesetImagePath"`
	TilesetImagePaths []string    `json:"tilesetImagePaths"`
	TileWidth         int         `json:"tileWidth"`
	TileHeight        int         `json:"tileHeight"`
}

// AddTilesetResult es el mapa con la referencia al tileset nuevo ya sumada,
// mas el tileset en si (no hace falta reenviar los que ya estaban: el
// frontend ya los tiene).
type AddTilesetResult struct {
	MapData      mapjson.Map `json:"mapData"`
	AddedTileset Bundle      `json:"addedTileset"`
}

// AddTileset suma un tileset (de imagen unica o de coleccion) a un mapa que
// ya existe, sin tocar sus capas ni el resto de sus tilesets.
func AddTileset(params AddTilesetParams) (*AddTilesetResult, error) {
	var bundle Bundle
	var err error
	if len(params.TilesetImagePaths) > 0 {
		bundle, err = buildCollectionBundle(params.TilesetImagePaths)
	} else {
		bundle, err = buildSingleImageBundle(params.TilesetImagePath, params.TileWidth, params.TileHeight)
	}
	if err != nil {
		return nil, err
	}

	mapData := params.MapData
	mapData.TileSets = append(mapData.TileSets, mapjson.TilesetRef{
		FirstGid: params.NextFirstGid,
		Source:   bundle.Tileset.Name + ".json",
	})

	return &AddTilesetResult{MapData: mapData, AddedTileset: bundle}, nil
}
