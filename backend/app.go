// Package backend tiene toda la logica de Tilesmith que no es interfaz: el
// struct App que Wails expone al frontend, el modelo de datos (mapjson) y el
// motor de auto-mapeo (automap). Separado de main.go porque //go:embed no
// puede apuntar fuera de la carpeta de quien lo declara, asi que main.go
// (que embebe frontend/dist) tiene que quedarse en la raiz del proyecto,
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

// tiledVersionTarget es la version de Tiled cuyo formato de archivo imitamos.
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

// TilesetBundle es un tileset junto con la o las imagenes que necesita para
// pintarse, ya listas como data URL. Un tileset de imagen unica llena
// TilesetImageURL; uno de coleccion (una imagen por tile, como los edificios
// de rpg-go) llena TileImageURLs en cambio, con el id de cada tile (como
// texto, porque asi llegan las claves de un objeto en JSON) de clave.
type TilesetBundle struct {
	Tileset         mapjson.Tileset   `json:"tileset"`
	TilesetImageURL string            `json:"tilesetImageDataUrl,omitempty"`
	TileImageURLs   map[string]string `json:"tileImageUrls,omitempty"`
	// ImageSubdir es la subcarpeta (relativa a la carpeta de imagenes del
	// proyecto) donde vive la imagen de este tileset, ej. "piso" para que
	// termine en assets/piso/ en vez de suelta en la raiz de assets/. Nunca se
	// escribe dentro del .json del tileset (es bookkeeping de Tilesmith, no
	// del formato Tiled); al reabrir un mapa de proyecto, OpenMap la
	// reconstruye comparando la carpeta real de la imagen contra
	// layout.ImagesDir, asi que no hace falta guardarla en ningun lado aparte.
	ImageSubdir string `json:"imageSubdir,omitempty"`
}

// EditorState es todo lo que necesita el frontend para mostrar y seguir
// editando un mapa: los datos del mapa y, en el mismo orden que
// MapData.TileSets, cada uno de los tilesets que usa (un mapa puede
// referenciar mas de uno, ej. un tileset de piso y otro de edificios).
type EditorState struct {
	MapData  mapjson.Map     `json:"mapData"`
	Tilesets []TilesetBundle `json:"tilesets"`
}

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

// PickTilesetImage abre el dialogo nativo para elegir la imagen de un tileset.
func (a *App) PickTilesetImage() (string, error) {
	return runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Choose tileset image",
		Filters: []runtime.FileFilter{
			{DisplayName: "Images (*.png, *.jpg, *.jpeg)", Pattern: "*.png;*.jpg;*.jpeg"},
		},
	})
}

// PickTilesetImages abre el dialogo nativo para elegir varias imagenes de
// una, para armar un tileset de coleccion (una imagen por tile, cada una de
// su propio tamano) en vez de uno de imagen unica.
func (a *App) PickTilesetImages() ([]string, error) {
	return runtime.OpenMultipleFilesDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Choose tile images (one per tile)",
		Filters: []runtime.FileFilter{
			{DisplayName: "Images (*.png, *.jpg, *.jpeg)", Pattern: "*.png;*.jpg;*.jpeg"},
		},
	})
}

// PickMapFileToOpen abre el dialogo nativo para elegir un mapa existente.
// defaultDirectory, si no esta vacio, hace que el dialogo abra ahi directo
// (ej. la raiz de un proyecto, para elegir uno de sus mapas).
func (a *App) PickMapFileToOpen(defaultDirectory string) (string, error) {
	return runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title:            "Open map",
		DefaultDirectory: defaultDirectory,
		Filters: []runtime.FileFilter{
			{DisplayName: "Tilesmith/Tiled maps (*.json)", Pattern: "*.json"},
		},
	})
}

// PickMapSaveLocation abre el dialogo nativo para elegir donde guardar el
// mapa. defaultDirectory, si no esta vacio, hace que el dialogo abra ahi
// directo (ej. la raiz de un proyecto) en vez de donde haya quedado la ultima
// vez.
func (a *App) PickMapSaveLocation(defaultFileName, defaultDirectory string) (string, error) {
	return runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		Title:            "Save map",
		DefaultFilename:  defaultFileName,
		DefaultDirectory: defaultDirectory,
		Filters: []runtime.FileFilter{
			{DisplayName: "Map JSON (*.json)", Pattern: "*.json"},
		},
	})
}

// PickPropertyFile abre el dialogo nativo para elegir el archivo de una
// propiedad personalizada de tipo "file": a diferencia de los dialogos de
// arriba, no filtra por extension porque esta propiedad puede apuntar a
// cualquier cosa (un sonido, un script, lo que sea que use el juego que lea
// este mapa) -- Tilesmith solo guarda la ruta, nunca abre el archivo. Se
// guarda la ruta ABSOLUTA tal cual la devuelve el dialogo (a diferencia de
// la imagen de un tileset, que se guarda relativa como solo el nombre de
// archivo -- ver filepath.Base en NewMap/AddTileset): un archivo de
// propiedad puede estar en cualquier carpeta, no se puede asumir que esta al
// lado del mapa, y relativizarlo bien (con el mapa todavia sin guardar,
// moviendolo despues, etc.) es un problema aparte que queda afuera de esta
// vuelta -- recorte explicito de alcance, no bug.
func (a *App) PickPropertyFile() (string, error) {
	return runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Choose file",
	})
}

// buildSingleImageTilesetBundle arma un tileset de imagen unica (una grilla
// recortada de un solo archivo) a partir de la imagen y el tamano de tile
// elegidos. Lo usan tanto NewMap como AddTileset.
func buildSingleImageTilesetBundle(imagePath string, tileWidth, tileHeight int) (TilesetBundle, error) {
	imgWidth, imgHeight, err := imageDimensions(imagePath)
	if err != nil {
		return TilesetBundle{}, err
	}

	columns := imgWidth / tileWidth
	rows := imgHeight / tileHeight
	if columns < 1 || rows < 1 {
		return TilesetBundle{}, fmt.Errorf("tile (%dx%d) doesn't fit in the image (%dx%d)", tileWidth, tileHeight, imgWidth, imgHeight)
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

// buildCollectionTilesetBundle arma un tileset de coleccion de imagenes:
// cada imagen elegida es un tile propio, con su propio tamano (no hace falta
// que entren en una grilla ni que midan lo mismo entre si, a diferencia del
// modo de imagen unica) — asi son tilesets como buildings.json en rpg-go, un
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
		// tilewidth/tileheight son nominales en un tileset de coleccion (cada
		// tile se dibuja con su propio tamano): se usa el maximo entre todas
		// las imagenes elegidas como referencia (Tiled real usa 1x1 ahi, pero
		// no cambia el resultado: ningun lado del codigo mira este campo para
		// dibujar un tile de coleccion, solo el de cada tile).
		TileWidth:  maxWidth,
		TileHeight: maxHeight,
		Tiles:      tiles,
		Type:       "tileset",
		Version:    "1.10",
	}

	return TilesetBundle{Tileset: tileset, TileImageURLs: tileImageURLs}, nil
}

// NewMap arma un mapa nuevo, vacio, de una sola capa. Si params trae una
// imagen (o varias, para uno de coleccion) arranca con un tileset ya armado,
// igual que antes; si no trae ninguna, arranca sin tilesets (TileSets queda
// en []), para poder crear un mapa/proyecto sin verse obligado a elegir una
// imagen en ese mismo momento -- se le pueden ir sumando despues con
// AddTileset. En ese caso el tamano de tile del mapa sale directo de
// params.TileWidth/TileHeight (no hay tileset del que sacarlo todavia).
func (a *App) NewMap(params NewMapParams) (*EditorState, error) {
	noTileset := params.TilesetImagePath == "" && len(params.TilesetImagePaths) == 0

	var bundles []TilesetBundle
	var tileSets []mapjson.TilesetRef
	tileWidth, tileHeight := params.TileWidth, params.TileHeight

	if !noTileset {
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
		// El tamano de tile del mapa en si lo marca su primer tileset; si es
		// de coleccion, no hay un tamano "real" uniforme, asi que se usa el
		// nominal (el maximo de sus imagenes) que ya calculo
		// buildCollectionTilesetBundle.
		tileWidth, tileHeight = bundle.Tileset.TileWidth, bundle.Tileset.TileHeight
		bundles = []TilesetBundle{bundle}
		tileSets = []mapjson.TilesetRef{{FirstGid: 1, Source: bundle.Tileset.Name + ".json"}}
	} else {
		bundles = []TilesetBundle{}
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
	MapData      mapjson.Map   `json:"mapData"`
	AddedTileset TilesetBundle `json:"addedTileset"`
}

// AddTileset suma un tileset (de imagen unica o de coleccion) a un mapa que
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
		return mapjson.Map{}, nil, fmt.Errorf("map doesn't have the expected format: %w", err)
	}

	tilesets := make([]mapjson.Tileset, len(mapData.TileSets))
	for i, ref := range mapData.TileSets {
		tilesetPath := filepath.Join(filepath.Dir(mapPath), ref.Source)
		tilesetBytes, err := os.ReadFile(tilesetPath)
		if err != nil {
			return mapjson.Map{}, nil, fmt.Errorf("couldn't read tileset %q: %w", tilesetPath, err)
		}
		var tileset mapjson.Tileset
		if err := json.Unmarshal(tilesetBytes, &tileset); err != nil {
			return mapjson.Map{}, nil, fmt.Errorf("tileset doesn't have the expected format: %w", err)
		}
		tilesets[i] = tileset
	}
	return mapData, tilesets, nil
}

// OpenMap lee un mapa existente, todos sus tilesets externos, y la o las
// imagenes de cada uno, todo a partir de la ruta del archivo de mapa. Cada
// tileset puede ser de imagen unica o de coleccion por separado (ej. un
// mapa con un tileset de piso y otro de edificios); ver TilesetBundle.
// layout, si no esta vacio (mapa asociado a un proyecto), se usa solo para
// reconstruir el ImageSubdir de cada tileset (en que subcarpeta de
// layout.ImagesDir vive su imagen) -- la lectura en si no lo necesita,
// filepath.Join ya resuelve cualquier ruta relativa, con subcarpetas o sin
// ellas, igual que antes.
func (a *App) OpenMap(mapPath string, layout ProjectLayout) (*EditorState, error) {
	mapData, tilesets, err := loadMapAndTilesets(mapPath)
	if err != nil {
		return nil, err
	}

	var imagesRoot string
	if layout.ProjectRoot != "" {
		_, imagesRoot = resolveProjectDirs(layout, filepath.Dir(mapPath))
	}

	bundles := make([]TilesetBundle, len(tilesets))
	for i, tileset := range tilesets {
		// Las imagenes del tileset son relativas a la carpeta del archivo de tileset.
		tilesetPath := filepath.Join(filepath.Dir(mapPath), mapData.TileSets[i].Source)
		tilesetDir := filepath.Dir(tilesetPath)

		if tileset.Image != "" {
			imagePath := filepath.Join(tilesetDir, tileset.Image)
			imageURL, err := imageAsDataURL(imagePath)
			if err != nil {
				return nil, fmt.Errorf("couldn't read image %q: %w", imagePath, err)
			}
			subdir := imageSubdirOf(imagePath, imagesRoot)
			if imagesRoot != "" {
				// Normalizar a nombre de archivo suelto: SaveMap siempre
				// recalcula el path relativo real a partir de Image (ya bare)
				// + ImageSubdir, nunca al reves. Si se dejara tal cual vino de
				// disco (con ".."/subcarpeta adentro), un segundo guardado
				// volveria a unirlo con imagesRoot y duplicaria la ruta.
				tileset.Image = filepath.Base(tileset.Image)
			}
			bundles[i] = TilesetBundle{Tileset: tileset, TilesetImageURL: imageURL, ImageSubdir: subdir}
			continue
		}

		tileImageURLs := make(map[string]string, len(tileset.Tiles))
		var subdir string
		for ti := range tileset.Tiles {
			imagePath := filepath.Join(tilesetDir, tileset.Tiles[ti].Image)
			url, err := imageAsDataURL(imagePath)
			if err != nil {
				return nil, fmt.Errorf("couldn't read image %q: %w", imagePath, err)
			}
			tileImageURLs[strconv.Itoa(tileset.Tiles[ti].Id)] = url
			if subdir == "" {
				subdir = imageSubdirOf(imagePath, imagesRoot)
			}
			if imagesRoot != "" {
				tileset.Tiles[ti].Image = filepath.Base(tileset.Tiles[ti].Image)
			}
		}
		bundles[i] = TilesetBundle{Tileset: tileset, TileImageURLs: tileImageURLs, ImageSubdir: subdir}
	}

	return &EditorState{MapData: mapData, Tilesets: bundles}, nil
}

// imageSubdirOf calcula, dada la ruta absoluta de una imagen y la carpeta de
// imagenes del proyecto, la subcarpeta relativa donde vive (o "" si imagesRoot
// esta vacio -- mapa sin proyecto -- o la imagen vive directo en su raiz).
func imageSubdirOf(imagePath, imagesRoot string) string {
	if imagesRoot == "" {
		return ""
	}
	rel, err := filepath.Rel(imagesRoot, filepath.Dir(imagePath))
	if err != nil || rel == "." {
		return ""
	}
	return filepath.ToSlash(rel)
}

// ProjectLayout dice, al guardar, en que subcarpetas poner los tilesets y las
// imagenes nuevas en vez de dejarlos todos planos al lado del mapa.
// ProjectRoot vacio (mapa suelto, sin proyecto) reproduce el comportamiento
// de siempre: tilesets e imagenes van al lado del propio archivo de mapa.
type ProjectLayout struct {
	ProjectRoot string `json:"projectRoot"`
	TilesetsDir string `json:"tilesetsDir"`
	ImagesDir   string `json:"imagesDir"`
}

// resolveProjectDirs calcula, a partir de un layout de proyecto y la carpeta
// del archivo de mapa, la carpeta donde van los .json de tileset y la carpeta
// base donde van sus imagenes. Sin proyecto (layout.ProjectRoot vacio), ambas
// son la carpeta del mapa, como siempre. La reusan SaveMap, RenameTileset y
// OpenMap (para derivar ImageSubdir al reabrir).
func resolveProjectDirs(layout ProjectLayout, mapDir string) (tilesetsRoot, imagesRoot string) {
	if layout.ProjectRoot == "" {
		return mapDir, mapDir
	}
	return filepath.Join(layout.ProjectRoot, layout.TilesetsDir), filepath.Join(layout.ProjectRoot, layout.ImagesDir)
}

// SaveMap escribe el mapa y todos sus tilesets (con sus imagenes). Sin
// proyecto (layout.ProjectRoot vacio), todo va a la carpeta del archivo de
// mapa, como siempre; con un proyecto, los tilesets van a
// layout.ProjectRoot/layout.TilesetsDir y las imagenes a
// layout.ProjectRoot/layout.ImagesDir, y Source/Image en el json quedan como
// rutas relativas (con ".." si hace falta) -- la lectura (loadMapAndTilesets/
// OpenMap) no necesita saber nada de esto, filepath.Join ya resuelve bien
// cualquier ".." que haga falta.
//
// Devuelve el EditorState final, con mapData.tilesets[i].source y
// tileset.image/tile.image ya actualizados a lo que de verdad se escribio en
// disco: sin esto, el frontend se quedaria con los nombres viejos (planos,
// sin carpeta) hasta que cerrara y reabriera el mapa, y cualquier accion
// posterior en la misma sesion (borrar, renombrar) resolveria mal la ruta del
// archivo real.
//
// Con proyecto, tambien deja a tilesmith.json apuntando a este mapa (ver
// updateProjectMapPath) -- asi reabrir el proyecto despues no necesita
// preguntar cual mapa abrir.
func (a *App) SaveMap(mapPath string, state EditorState, layout ProjectLayout) (*EditorState, error) {
	if len(state.Tilesets) != len(state.MapData.TileSets) {
		return nil, fmt.Errorf("map references %d tileset(s) but %d arrived", len(state.MapData.TileSets), len(state.Tilesets))
	}

	mapDir := filepath.Dir(mapPath)
	tilesetsRoot, imagesRootBase := resolveProjectDirs(layout, mapDir)
	if err := os.MkdirAll(tilesetsRoot, 0o755); err != nil {
		return nil, err
	}
	if err := os.MkdirAll(imagesRootBase, 0o755); err != nil {
		return nil, err
	}

	for i, bundle := range state.Tilesets {
		tilesetAbsPath := filepath.Join(tilesetsRoot, bundle.Tileset.Name+".json")
		relSource, err := filepath.Rel(mapDir, tilesetAbsPath)
		if err != nil {
			return nil, err
		}
		state.MapData.TileSets[i].Source = filepath.ToSlash(relSource)

		imagesRoot := filepath.Join(imagesRootBase, bundle.ImageSubdir)
		if err := os.MkdirAll(imagesRoot, 0o755); err != nil {
			return nil, err
		}

		// Source/Image relativo hay que calcularlo ANTES de serializar el
		// tileset mas abajo, si no se guardaria el nombre viejo (plano).
		if bundle.Tileset.Image != "" {
			relImage, err := filepath.Rel(tilesetsRoot, filepath.Join(imagesRoot, bundle.Tileset.Image))
			if err != nil {
				return nil, err
			}
			bundle.Tileset.Image = filepath.ToSlash(relImage)
		}
		for ti := range bundle.Tileset.Tiles {
			// Un tile de un tileset de imagen unica puede no tener imagen
			// propia (solo metadata de animacion) -- no inventarle una.
			if bundle.Tileset.Tiles[ti].Image == "" {
				continue
			}
			relImage, err := filepath.Rel(tilesetsRoot, filepath.Join(imagesRoot, bundle.Tileset.Tiles[ti].Image))
			if err != nil {
				return nil, err
			}
			bundle.Tileset.Tiles[ti].Image = filepath.ToSlash(relImage)
		}

		tilesetBytes, err := json.MarshalIndent(bundle.Tileset, "", "  ")
		if err != nil {
			return nil, err
		}
		if err := os.WriteFile(tilesetAbsPath, tilesetBytes, 0o644); err != nil {
			return nil, err
		}

		if bundle.Tileset.Image != "" {
			if bundle.TilesetImageURL != "" {
				imageAbsPath := filepath.Join(tilesetsRoot, bundle.Tileset.Image)
				if err := writeDataURL(bundle.TilesetImageURL, imageAbsPath); err != nil {
					return nil, fmt.Errorf("couldn't save tileset image %q: %w", bundle.Tileset.Name, err)
				}
			}
		} else {
			for _, tile := range bundle.Tileset.Tiles {
				url := bundle.TileImageURLs[strconv.Itoa(tile.Id)]
				if url == "" {
					continue
				}
				imageAbsPath := filepath.Join(tilesetsRoot, tile.Image)
				if err := writeDataURL(url, imageAbsPath); err != nil {
					return nil, fmt.Errorf("couldn't save tile image %q: %w", tile.Image, err)
				}
			}
		}

		// bundle es una copia local (range sobre un slice de structs): sin
		// esto, Source/Image recalculados arriba se perderian al volver.
		state.Tilesets[i] = bundle
	}

	mapBytes, err := json.MarshalIndent(state.MapData, "", "  ")
	if err != nil {
		return nil, err
	}
	if err := os.WriteFile(mapPath, mapBytes, 0o644); err != nil {
		return nil, err
	}

	if layout.ProjectRoot != "" {
		if err := updateProjectMapPath(layout.ProjectRoot, mapPath); err != nil {
			return nil, err
		}
	}
	return &state, nil
}

// DeleteTilesetFilesParams son los datos para borrar del disco el archivo de
// un tileset y su o sus imagenes -- se llama SOLO despues de que el usuario
// confirma en el dialogo del frontend, nunca antes. Si MapPath esta vacio (el
// mapa todavia no se guardo nunca) el frontend ni siquiera llama a esto.
type DeleteTilesetFilesParams struct {
	MapPath string          `json:"mapPath"`
	Source  string          `json:"source"` // mapData.tilesets[i].source tal cual estaba
	Tileset mapjson.Tileset `json:"tileset"`
}

// DeleteTilesetFiles borra el archivo de tileset y su o sus imagenes,
// resolviendo las rutas exactamente igual que loadMapAndTilesets/OpenMap
// (para borrar justo el archivo que si no se borrara se volveria a leer
// despues). Que un archivo ya no exista no es error: el tileset puede haberse
// agregado despues del ultimo guardado y nunca haber llegado a existir.
func (a *App) DeleteTilesetFiles(params DeleteTilesetFilesParams) error {
	tilesetPath := filepath.Join(filepath.Dir(params.MapPath), params.Source)
	tilesetDir := filepath.Dir(tilesetPath)

	removeIfExists := func(p string) error {
		if err := os.Remove(p); err != nil && !os.IsNotExist(err) {
			return err
		}
		return nil
	}

	if err := removeIfExists(tilesetPath); err != nil {
		return err
	}
	if params.Tileset.Image != "" {
		return removeIfExists(filepath.Join(tilesetDir, params.Tileset.Image))
	}
	for _, tile := range params.Tileset.Tiles {
		if tile.Image == "" {
			continue
		}
		if err := removeIfExists(filepath.Join(tilesetDir, tile.Image)); err != nil {
			return err
		}
	}
	return nil
}

// RenameTilesetParams son los datos para renombrarle el nombre y/o la
// subcarpeta de imagenes a un tileset que ya existe en disco. El frontend
// solo llama a esto cuando el tileset YA se guardo alguna vez (si no, el
// cambio se aplica directo en memoria, sin archivos que mover) -- igual que
// DeleteTilesetFilesParams, MapPath/OldSource/Tileset vienen tal cual estan
// antes del cambio.
type RenameTilesetParams struct {
	MapPath        string          `json:"mapPath"`
	OldSource      string          `json:"oldSource"` // mapData.tilesets[i].source tal cual estaba
	Tileset        mapjson.Tileset `json:"tileset"`    // tal cual esta ahora, con su Image viejo (bare)
	NewName        string          `json:"newName"`
	NewImageSubdir string          `json:"newImageSubdir"`
	Layout         ProjectLayout   `json:"layout"`
}

// RenameTilesetResult es el Source/Image nuevo ya calculado, para que el
// frontend actualice mapData.tilesets[i].source y tileset.image al toque, sin
// esperar al proximo guardado.
type RenameTilesetResult struct {
	NewSource string `json:"newSource"`
	NewImage  string `json:"newImage"`
}

// RenameTileset renombra (y mueve de subcarpeta si hace falta) el .json de un
// tileset en disco y, para uno de imagen unica, tambien su imagen -- un solo
// nombre controla ambos, asi no hace falta renombrar el archivo de origen
// antes de importarlo. Un tileset de coleccion solo mueve la carpeta de sus
// imagenes: cada tile mantiene su propio nombre de archivo, no tiene sentido
// forzarle a todas un nombre unico.
//
// Tolerante igual que DeleteTilesetFiles: si el archivo viejo no existe
// todavia, no es error, simplemente no hay nada que mover -- el proximo
// guardado ya lo va a crear bien, con el nombre/subcarpeta nuevos.
func (a *App) RenameTileset(params RenameTilesetParams) (*RenameTilesetResult, error) {
	mapDir := filepath.Dir(params.MapPath)
	oldTilesetPath := filepath.Join(mapDir, params.OldSource)
	oldTilesetDir := filepath.Dir(oldTilesetPath)

	tilesetsRoot, imagesRootBase := resolveProjectDirs(params.Layout, mapDir)
	newTilesetPath := filepath.Join(tilesetsRoot, params.NewName+".json")
	newImagesRoot := filepath.Join(imagesRootBase, params.NewImageSubdir)

	moveIfExists := func(oldPath, newPath string) error {
		if oldPath == newPath {
			return nil
		}
		if err := os.MkdirAll(filepath.Dir(newPath), 0o755); err != nil {
			return err
		}
		if err := os.Rename(oldPath, newPath); err != nil && !os.IsNotExist(err) {
			return err
		}
		return nil
	}

	if err := moveIfExists(oldTilesetPath, newTilesetPath); err != nil {
		return nil, err
	}
	relSource, err := filepath.Rel(mapDir, newTilesetPath)
	if err != nil {
		return nil, err
	}
	result := &RenameTilesetResult{NewSource: filepath.ToSlash(relSource)}

	if params.Tileset.Image != "" {
		oldImagePath := filepath.Join(oldTilesetDir, params.Tileset.Image)
		newImagePath := filepath.Join(newImagesRoot, params.NewName+filepath.Ext(params.Tileset.Image))
		if err := moveIfExists(oldImagePath, newImagePath); err != nil {
			return nil, err
		}
		relImage, err := filepath.Rel(tilesetsRoot, newImagePath)
		if err != nil {
			return nil, err
		}
		result.NewImage = filepath.ToSlash(relImage)
	} else {
		for _, tile := range params.Tileset.Tiles {
			if tile.Image == "" {
				continue
			}
			oldImagePath := filepath.Join(oldTilesetDir, tile.Image)
			newImagePath := filepath.Join(newImagesRoot, filepath.Base(tile.Image))
			if err := moveIfExists(oldImagePath, newImagePath); err != nil {
				return nil, err
			}
		}
	}

	return result, nil
}

// PickAutoMapRuleFile abre el dialogo nativo para elegir un mapa de reglas
// de auto-mapeo. Un mapa de reglas es un mapa de Tilesmith/Tiled comun, con
// capas de tiles nombradas "input_<capa>"/"inputnot_<capa>"/"output_<capa>";
// ver automap/automap.go para el detalle del formato y sus limites.
func (a *App) PickAutoMapRuleFile() (string, error) {
	return runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Choose automapping rule map",
		Filters: []runtime.FileFilter{
			{DisplayName: "Tilesmith/Tiled maps (*.json)", Pattern: "*.json"},
		},
	})
}

// ApplyAutoMapParams son los datos para correr un mapa de reglas de
// auto-mapeo sobre el mapa que se esta editando.
type ApplyAutoMapParams struct {
	MapData     mapjson.Map       `json:"mapData"`
	Tilesets    []mapjson.Tileset `json:"tilesets"`
	RuleMapPath string            `json:"ruleMapPath"`
}

// AutoMapResult es el mapa resultante de aplicar un mapa de reglas, mas
// cuantas veces matcheo alguna regla (0 = no cambio nada).
type AutoMapResult struct {
	MapData      mapjson.Map `json:"mapData"`
	RulesApplied int         `json:"rulesApplied"`
}

// ApplyAutoMap lee un mapa de reglas de disco y lo aplica sobre el mapa que
// se esta editando. El mapa de reglas tiene que usar el mismo archivo de
// imagen y tamano de tile que ALGUNO de los tilesets del mapa actual (con
// varios tilesets por mapa, ya no alcanza con mirar siempre el primero): asi
// los gid de uno tienen sentido en el otro.
func (a *App) ApplyAutoMap(params ApplyAutoMapParams) (*AutoMapResult, error) {
	if len(params.MapData.TileSets) == 0 {
		return nil, fmt.Errorf("map doesn't reference any tileset")
	}

	ruleMap, ruleTilesets, err := loadMapAndTilesets(params.RuleMapPath)
	if err != nil {
		return nil, fmt.Errorf("couldn't read rule map: %w", err)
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
		return nil, fmt.Errorf("no tileset in the map matches the rule map's (it has to be the same image)")
	}

	target := params.MapData
	applied, err := automap.Apply(&target, target.TileSets[matchIndex].FirstGid, &ruleMap, ruleMap.TileSets[0].FirstGid)
	if err != nil {
		return nil, err
	}

	return &AutoMapResult{MapData: target, RulesApplied: applied}, nil
}
