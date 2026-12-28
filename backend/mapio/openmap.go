package mapio

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strconv"

	"tilesmith/backend/imageio"
	"tilesmith/backend/mapjson"
)

// EditorState es todo lo que necesita el frontend para mostrar y seguir
// editando un mapa: los datos del mapa y, en el mismo orden que
// MapData.TileSets, cada uno de los tilesets que usa (un mapa puede
// referenciar mas de uno, ej. un tileset de piso y otro de edificios).
type EditorState struct {
	MapData  mapjson.Map `json:"mapData"`
	Tilesets []Bundle    `json:"tilesets"`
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
// mapa con un tileset de piso y otro de edificios); ver Bundle.
// layout, si no esta vacio (mapa asociado a un proyecto), se usa solo para
// reconstruir el ImageSubdir de cada tileset (en que subcarpeta de
// layout.ImagesDir vive su imagen) -- la lectura en si no lo necesita,
// filepath.Join ya resuelve cualquier ruta relativa, con subcarpetas o sin
// ellas, igual que antes.
func OpenMap(mapPath string, layout Layout) (*EditorState, error) {
	mapData, tilesets, err := loadMapAndTilesets(mapPath)
	if err != nil {
		return nil, err
	}

	var imagesRoot string
	if layout.ProjectRoot != "" {
		_, imagesRoot = layout.resolveDirs(filepath.Dir(mapPath))
	}

	bundles := make([]Bundle, len(tilesets))
	for i, tileset := range tilesets {
		// Las imagenes del tileset son relativas a la carpeta del archivo de tileset.
		tilesetPath := filepath.Join(filepath.Dir(mapPath), mapData.TileSets[i].Source)
		tilesetDir := filepath.Dir(tilesetPath)

		if tileset.Image != "" {
			imagePath := filepath.Join(tilesetDir, tileset.Image)
			imageURL, err := imageio.AsDataURL(imagePath)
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
			bundles[i] = Bundle{Tileset: tileset, TilesetImageURL: imageURL, ImageSubdir: subdir}
			continue
		}

		tileImageURLs := make(map[string]string, len(tileset.Tiles))
		var subdir string
		for ti := range tileset.Tiles {
			imagePath := filepath.Join(tilesetDir, tileset.Tiles[ti].Image)
			url, err := imageio.AsDataURL(imagePath)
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
		bundles[i] = Bundle{Tileset: tileset, TileImageURLs: tileImageURLs, ImageSubdir: subdir}
	}

	return &EditorState{MapData: mapData, Tilesets: bundles}, nil
}
