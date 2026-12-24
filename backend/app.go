// Package backend tiene toda la lógica de Tilesmith que no es interfaz: el
// struct App que Wails expone al frontend, el modelo de datos (mapjson) y el
// motor de auto-mapeo (automap). Separado de main.go porque //go:embed no
// puede apuntar fuera de la carpeta de quien lo declara, así que main.go
// (que embebe frontend/dist) tiene que quedarse en la raíz del proyecto,
// junto a la carpeta frontend.
package backend

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/wailsapp/wails/v2/pkg/runtime"

	"tilesmith/backend/automap"
	"tilesmith/backend/mapjson"
)

// tiledVersionTarget es la versión de Tiled cuyo formato de archivo imitamos.
const tiledVersionTarget = "1.12.2"

// App struct
type App struct {
	ctx context.Context
}

// NewApp creates a new App application struct
func NewApp() *App {
	return &App{}
}

// Startup is called when the app starts. The context is saved
// so we can call the runtime methods
func (a *App) Startup(ctx context.Context) {
	a.ctx = ctx
}

// TilesetBundle es un tileset junto con la o las imágenes que necesita para
// pintarse, ya listas como data URL. Un tileset de imagen única llena
// TilesetImageURL; uno de colección (una imagen por tile, como los edificios
// de rpg-go) llena TileImageURLs en cambio, con el id de cada tile (como
// texto, porque así llegan las claves de un objeto en JSON) de clave.
type TilesetBundle struct {
	Tileset         mapjson.Tileset   `json:"tileset"`
	TilesetImageURL string            `json:"tilesetImageDataUrl,omitempty"`
	TileImageURLs   map[string]string `json:"tileImageUrls,omitempty"`
}

// EditorState es todo lo que necesita el frontend para mostrar y seguir
// editando un mapa: los datos del mapa y, en el mismo orden que
// MapData.TileSets, cada uno de los tilesets que usa (un mapa puede
// referenciar más de uno, ej. un tileset de piso y otro de edificios).
type EditorState struct {
	MapData  mapjson.Map     `json:"mapData"`
	Tilesets []TilesetBundle `json:"tilesets"`
}

// NewMapParams son los datos que pide el diálogo de "Nuevo mapa". Si
// TilesetImagePaths tiene algo, se arma un tileset de colección de imágenes
// (TileWidth/TileHeight se ignoran, no aplican); si no, uno de imagen única
// a partir de TilesetImagePath como antes.
type NewMapParams struct {
	TilesetImagePath  string   `json:"tilesetImagePath"`
	TilesetImagePaths []string `json:"tilesetImagePaths"`
	TileWidth         int      `json:"tileWidth"`
	TileHeight        int      `json:"tileHeight"`
	MapWidth          int      `json:"mapWidth"`
	MapHeight         int      `json:"mapHeight"`
}

// PickTilesetImage abre el diálogo nativo para elegir la imagen de un tileset.
func (a *App) PickTilesetImage() (string, error) {
	return runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Elegir imagen de tileset",
		Filters: []runtime.FileFilter{
			{DisplayName: "Imágenes (*.png, *.jpg, *.jpeg)", Pattern: "*.png;*.jpg;*.jpeg"},
		},
	})
}

// PickTilesetImages abre el diálogo nativo para elegir varias imágenes de
// una, para armar un tileset de colección (una imagen por tile, cada una de
// su propio tamaño) en vez de uno de imagen única.
func (a *App) PickTilesetImages() ([]string, error) {
	return runtime.OpenMultipleFilesDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Elegir imágenes de los tiles (una por tile)",
		Filters: []runtime.FileFilter{
			{DisplayName: "Imágenes (*.png, *.jpg, *.jpeg)", Pattern: "*.png;*.jpg;*.jpeg"},
		},
	})
}

// PickMapFileToOpen abre el diálogo nativo para elegir un mapa existente.
func (a *App) PickMapFileToOpen() (string, error) {
	return runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Abrir mapa",
		Filters: []runtime.FileFilter{
			{DisplayName: "Mapas de Tilesmith/Tiled (*.json)", Pattern: "*.json"},
		},
	})
}

// PickMapSaveLocation abre el diálogo nativo para elegir dónde guardar el mapa.
func (a *App) PickMapSaveLocation(defaultFileName string) (string, error) {
	return runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		Title:           "Guardar mapa",
		DefaultFilename: defaultFileName,
		Filters: []runtime.FileFilter{
			{DisplayName: "Mapa JSON (*.json)", Pattern: "*.json"},
		},
	})
}

// buildSingleImageTilesetBundle arma un tileset de imagen única (una grilla
// recortada de un solo archivo) a partir de la imagen y el tamaño de tile
// elegidos. Lo usan tanto NewMap como AddTileset.
func buildSingleImageTilesetBundle(imagePath string, tileWidth, tileHeight int) (TilesetBundle, error) {
	imgWidth, imgHeight, err := imageDimensions(imagePath)
	if err != nil {
		return TilesetBundle{}, err
	}

	columns := imgWidth / tileWidth
	rows := imgHeight / tileHeight
	if columns < 1 || rows < 1 {
		return TilesetBundle{}, fmt.Errorf("el tile (%dx%d) no entra en la imagen (%dx%d)", tileWidth, tileHeight, imgWidth, imgHeight)
	}

	tilesetName := strings.TrimSuffix(filepath.Base(imagePath), filepath.Ext(imagePath))
	tileset := mapjson.Tileset{
		Columns:      columns,
		Margin:       0,
		Name:         tilesetName,
		Spacing:      0,
		TileCount:    columns * rows,
		TiledVersion: tiledVersionTarget,
		TileHeight:   tileHeight,
		TileWidth:    tileWidth,
		Type:         "tileset",
		Version:      "1.10",
		Image:        filepath.Base(imagePath),
		ImageWidth:   imgWidth,
		ImageHeight:  imgHeight,
	}

	imageURL, err := imageAsDataURL(imagePath)
	if err != nil {
		return TilesetBundle{}, err
	}
	return TilesetBundle{Tileset: tileset, TilesetImageURL: imageURL}, nil
}

// buildCollectionTilesetBundle arma un tileset de colección de imágenes:
// cada imagen elegida es un tile propio, con su propio tamaño (no hace falta
// que entren en una grilla ni que midan lo mismo entre sí, a diferencia del
// modo de imagen única) — así son tilesets como buildings.json en rpg-go, un
// edificio por imagen. Lo usan tanto NewMap como AddTileset.
func buildCollectionTilesetBundle(imagePaths []string) (TilesetBundle, error) {
	tiles := make([]mapjson.Tile, len(imagePaths))
	tileImageURLs := make(map[string]string, len(imagePaths))
	maxWidth, maxHeight := 0, 0

	for i, path := range imagePaths {
		w, h, err := imageDimensions(path)
		if err != nil {
			return TilesetBundle{}, err
		}
		tiles[i] = mapjson.Tile{Id: i, Image: filepath.Base(path), ImageWidth: w, ImageHeight: h}
		if w > maxWidth {
			maxWidth = w
		}
		if h > maxHeight {
			maxHeight = h
		}
		url, err := imageAsDataURL(path)
		if err != nil {
			return TilesetBundle{}, err
		}
		tileImageURLs[strconv.Itoa(i)] = url
	}

	tilesetName := strings.TrimSuffix(filepath.Base(imagePaths[0]), filepath.Ext(imagePaths[0])) + "-coleccion"
	tileset := mapjson.Tileset{
		Name:         tilesetName,
		TileCount:    len(tiles),
		TiledVersion: tiledVersionTarget,
		// tilewidth/tileheight son nominales en un tileset de colección (cada
		// tile se dibuja con su propio tamaño): se usa el máximo entre todas
		// las imágenes elegidas como referencia (Tiled real usa 1x1 ahí, pero
		// no cambia el resultado: ningún lado del código mira este campo para
		// dibujar un tile de colección, solo el de cada tile).
		TileWidth:  maxWidth,
		TileHeight: maxHeight,
		Tiles:      tiles,
		Type:       "tileset",
		Version:    "1.10",
	}

	return TilesetBundle{Tileset: tileset, TileImageURLs: tileImageURLs}, nil
}

// NewMap arma un mapa nuevo, vacío, de una sola capa, con un único tileset a
// partir de una imagen ya elegida por el usuario (o de varias, para uno de
// colección). Para sumarle más tilesets después a este mismo mapa, ver
// AddTileset.
func (a *App) NewMap(params NewMapParams) (*EditorState, error) {
	var bundle TilesetBundle
	var err error
	if len(params.TilesetImagePaths) > 0 {
		bundle, err = buildCollectionTilesetBundle(params.TilesetImagePaths)
	} else {
		bundle, err = buildSingleImageTilesetBundle(params.TilesetImagePath, params.TileWidth, params.TileHeight)
	}
	if err != nil {
		return nil, err
	}

	// El tamaño de tile del mapa en sí lo marca su primer tileset; si es de
	// colección, no hay un tamaño "real" uniforme, así que se usa el nominal
	// (el máximo de sus imágenes) que ya calculó buildCollectionTilesetBundle.
	tileWidth, tileHeight := bundle.Tileset.TileWidth, bundle.Tileset.TileHeight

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
		TileSets: []mapjson.TilesetRef{
			{FirstGid: 1, Source: bundle.Tileset.Name + ".json"},
		},
	}

	return &EditorState{MapData: mapData, Tilesets: []TilesetBundle{bundle}}, nil
}

// AddTilesetParams son los datos para sumarle un tileset más a un mapa que
// ya existe (ej. agregar el tileset de edificios a un mapa que ya tiene uno
// de piso). NextFirstGid lo calcula el frontend, que ya tiene el tilecount
// de todos los tilesets cargados — acá solo hace falta usarlo.
type AddTilesetParams struct {
	MapData           mapjson.Map `json:"mapData"`
	NextFirstGid      int         `json:"nextFirstGid"`
	TilesetImagePath  string      `json:"tilesetImagePath"`
	TilesetImagePaths []string    `json:"tilesetImagePaths"`
	TileWidth         int         `json:"tileWidth"`
	TileHeight        int         `json:"tileHeight"`
}

// AddTilesetResult es el mapa con la referencia al tileset nuevo ya sumada,
// más el tileset en sí (no hace falta reenviar los que ya estaban: el
// frontend ya los tiene).
type AddTilesetResult struct {
	MapData      mapjson.Map   `json:"mapData"`
	AddedTileset TilesetBundle `json:"addedTileset"`
}

// AddTileset suma un tileset (de imagen única o de colección) a un mapa que
// ya existe, sin tocar sus capas ni el resto de sus tilesets.
func (a *App) AddTileset(params AddTilesetParams) (*AddTilesetResult, error) {
	var bundle TilesetBundle
	var err error
	if len(params.TilesetImagePaths) > 0 {
		bundle, err = buildCollectionTilesetBundle(params.TilesetImagePaths)
	} else {
		bundle, err = buildSingleImageTilesetBundle(params.TilesetImagePath, params.TileWidth, params.TileHeight)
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

// loadMapAndTilesets lee un mapa y todos sus tilesets externos (relativos a
// la carpeta del mapa, como guarda Tiled). Lo usan tanto OpenMap como
// ApplyAutoMap (el mapa de reglas no deja de ser, para Tilesmith, un mapa
// cualquiera).
func loadMapAndTilesets(mapPath string) (mapjson.Map, []mapjson.Tileset, error) {
	mapBytes, err := os.ReadFile(mapPath)
	if err != nil {
		return mapjson.Map{}, nil, err
	}
	var mapData mapjson.Map
	if err := json.Unmarshal(mapBytes, &mapData); err != nil {
		return mapjson.Map{}, nil, fmt.Errorf("el mapa no tiene el formato esperado: %w", err)
	}
	if len(mapData.TileSets) == 0 {
		return mapjson.Map{}, nil, fmt.Errorf("el mapa no referencia ningún tileset")
	}

	tilesets := make([]mapjson.Tileset, len(mapData.TileSets))
	for i, ref := range mapData.TileSets {
		tilesetPath := filepath.Join(filepath.Dir(mapPath), ref.Source)
		tilesetBytes, err := os.ReadFile(tilesetPath)
		if err != nil {
			return mapjson.Map{}, nil, fmt.Errorf("no se pudo leer el tileset %q: %w", tilesetPath, err)
		}
		var tileset mapjson.Tileset
		if err := json.Unmarshal(tilesetBytes, &tileset); err != nil {
			return mapjson.Map{}, nil, fmt.Errorf("el tileset no tiene el formato esperado: %w", err)
		}
		tilesets[i] = tileset
	}
	return mapData, tilesets, nil
}

// OpenMap lee un mapa existente, todos sus tilesets externos, y la o las
// imágenes de cada uno, todo a partir de la ruta del archivo de mapa. Cada
// tileset puede ser de imagen única o de colección por separado (ej. un
// mapa con un tileset de piso y otro de edificios); ver TilesetBundle.
func (a *App) OpenMap(mapPath string) (*EditorState, error) {
	mapData, tilesets, err := loadMapAndTilesets(mapPath)
	if err != nil {
		return nil, err
	}

	bundles := make([]TilesetBundle, len(tilesets))
	for i, tileset := range tilesets {
		// Las imágenes del tileset son relativas a la carpeta del archivo de tileset.
		tilesetPath := filepath.Join(filepath.Dir(mapPath), mapData.TileSets[i].Source)
		tilesetDir := filepath.Dir(tilesetPath)

		if tileset.Image != "" {
			imagePath := filepath.Join(tilesetDir, tileset.Image)
			imageURL, err := imageAsDataURL(imagePath)
			if err != nil {
				return nil, fmt.Errorf("no se pudo leer la imagen %q: %w", imagePath, err)
			}
			bundles[i] = TilesetBundle{Tileset: tileset, TilesetImageURL: imageURL}
			continue
		}

		tileImageURLs := make(map[string]string, len(tileset.Tiles))
		for _, tile := range tileset.Tiles {
			imagePath := filepath.Join(tilesetDir, tile.Image)
			url, err := imageAsDataURL(imagePath)
			if err != nil {
				return nil, fmt.Errorf("no se pudo leer la imagen %q: %w", imagePath, err)
			}
			tileImageURLs[strconv.Itoa(tile.Id)] = url
		}
		bundles[i] = TilesetBundle{Tileset: tileset, TileImageURLs: tileImageURLs}
	}

	return &EditorState{MapData: mapData, Tilesets: bundles}, nil
}

// SaveMap escribe el mapa y todos sus tilesets (con sus imágenes), en la
// carpeta del archivo de mapa elegido.
func (a *App) SaveMap(mapPath string, state EditorState) error {
	if len(state.MapData.TileSets) == 0 {
		return fmt.Errorf("el mapa no referencia ningún tileset")
	}
	if len(state.Tilesets) != len(state.MapData.TileSets) {
		return fmt.Errorf("el mapa referencia %d tileset(s) pero llegaron %d", len(state.MapData.TileSets), len(state.Tilesets))
	}

	mapBytes, err := json.MarshalIndent(state.MapData, "", "  ")
	if err != nil {
		return err
	}
	if err := os.WriteFile(mapPath, mapBytes, 0o644); err != nil {
		return err
	}

	mapDir := filepath.Dir(mapPath)
	for i, bundle := range state.Tilesets {
		tilesetPath := filepath.Join(mapDir, state.MapData.TileSets[i].Source)
		tilesetBytes, err := json.MarshalIndent(bundle.Tileset, "", "  ")
		if err != nil {
			return err
		}
		if err := os.WriteFile(tilesetPath, tilesetBytes, 0o644); err != nil {
			return err
		}

		tilesetDir := filepath.Dir(tilesetPath)
		if bundle.Tileset.Image != "" {
			if bundle.TilesetImageURL != "" {
				imagePath := filepath.Join(tilesetDir, bundle.Tileset.Image)
				if err := writeDataURL(bundle.TilesetImageURL, imagePath); err != nil {
					return fmt.Errorf("no se pudo guardar la imagen del tileset %q: %w", bundle.Tileset.Name, err)
				}
			}
			continue
		}

		for _, tile := range bundle.Tileset.Tiles {
			url := bundle.TileImageURLs[strconv.Itoa(tile.Id)]
			if url == "" {
				continue
			}
			imagePath := filepath.Join(tilesetDir, tile.Image)
			if err := writeDataURL(url, imagePath); err != nil {
				return fmt.Errorf("no se pudo guardar la imagen del tile %q: %w", tile.Image, err)
			}
		}
	}
	return nil
}

// PickAutoMapRuleFile abre el diálogo nativo para elegir un mapa de reglas
// de auto-mapeo. Un mapa de reglas es un mapa de Tilesmith/Tiled común, con
// capas de tiles nombradas "input_<capa>"/"inputnot_<capa>"/"output_<capa>";
// ver automap/automap.go para el detalle del formato y sus límites.
func (a *App) PickAutoMapRuleFile() (string, error) {
	return runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Elegir mapa de reglas de auto-mapeo",
		Filters: []runtime.FileFilter{
			{DisplayName: "Mapas de Tilesmith/Tiled (*.json)", Pattern: "*.json"},
		},
	})
}

// ApplyAutoMapParams son los datos para correr un mapa de reglas de
// auto-mapeo sobre el mapa que se está editando.
type ApplyAutoMapParams struct {
	MapData     mapjson.Map       `json:"mapData"`
	Tilesets    []mapjson.Tileset `json:"tilesets"`
	RuleMapPath string            `json:"ruleMapPath"`
}

// AutoMapResult es el mapa resultante de aplicar un mapa de reglas, más
// cuántas veces matcheó alguna regla (0 = no cambió nada).
type AutoMapResult struct {
	MapData      mapjson.Map `json:"mapData"`
	RulesApplied int         `json:"rulesApplied"`
}

// ApplyAutoMap lee un mapa de reglas de disco y lo aplica sobre el mapa que
// se está editando. El mapa de reglas tiene que usar el mismo archivo de
// imagen y tamaño de tile que ALGUNO de los tilesets del mapa actual (con
// varios tilesets por mapa, ya no alcanza con mirar siempre el primero): así
// los gid de uno tienen sentido en el otro.
func (a *App) ApplyAutoMap(params ApplyAutoMapParams) (*AutoMapResult, error) {
	if len(params.MapData.TileSets) == 0 {
		return nil, fmt.Errorf("el mapa no referencia ningún tileset")
	}

	ruleMap, ruleTilesets, err := loadMapAndTilesets(params.RuleMapPath)
	if err != nil {
		return nil, fmt.Errorf("no se pudo leer el mapa de reglas: %w", err)
	}
	ruleTileset := ruleTilesets[0]

	matchIndex := -1
	for i, ts := range params.Tilesets {
		if ts.Image == ruleTileset.Image && ts.TileWidth == ruleTileset.TileWidth && ts.TileHeight == ruleTileset.TileHeight {
			matchIndex = i
			break
		}
	}
	if matchIndex == -1 {
		return nil, fmt.Errorf("ningún tileset del mapa coincide con el del mapa de reglas (tiene que ser la misma imagen)")
	}

	target := params.MapData
	applied, err := automap.Apply(&target, target.TileSets[matchIndex].FirstGid, &ruleMap, ruleMap.TileSets[0].FirstGid)
	if err != nil {
		return nil, err
	}

	return &AutoMapResult{MapData: target, RulesApplied: applied}, nil
}
