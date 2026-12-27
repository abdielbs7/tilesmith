package mapio

import (
	"fmt"
	"path/filepath"
	"strconv"
	"strings"

	"tilesmith/backend/imageio"
	"tilesmith/backend/mapjson"
)

// tiledVersionTarget es la version de Tiled cuyo formato de archivo imitamos.
const tiledVersionTarget = "1.12.2"

// Bundle es un tileset junto con la o las imagenes que necesita para
// pintarse, ya listas como data URL. Un tileset de imagen unica llena
// TilesetImageURL; uno de coleccion (una imagen por tile, como los edificios
// de rpg-go) llena TileImageURLs en cambio, con el id de cada tile (como
// texto, porque asi llegan las claves de un objeto en JSON) de clave.
type Bundle struct {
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

// buildSingleImageBundle arma un tileset de imagen unica (una grilla
// recortada de un solo archivo) a partir de la imagen y el tamano de tile
// elegidos. Lo usan tanto NewMap como AddTileset.
func buildSingleImageBundle(imagePath string, tileWidth, tileHeight int) (Bundle, error) {
	imgWidth, imgHeight, err := imageio.Dimensions(imagePath)
	if err != nil {
		return Bundle{}, err
	}

	columns := imgWidth / tileWidth
	rows := imgHeight / tileHeight
	if columns < 1 || rows < 1 {
		return Bundle{}, fmt.Errorf("tile (%dx%d) doesn't fit in the image (%dx%d)", tileWidth, tileHeight, imgWidth, imgHeight)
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

	imageURL, err := imageio.AsDataURL(imagePath)
	if err != nil {
		return Bundle{}, err
	}
	return Bundle{Tileset: tileset, TilesetImageURL: imageURL}, nil
}

// buildCollectionBundle arma un tileset de coleccion de imagenes: cada
// imagen elegida es un tile propio, con su propio tamano (no hace falta que
// entren en una grilla ni que midan lo mismo entre si, a diferencia del modo
// de imagen unica) — asi son tilesets como buildings.json en rpg-go, un
// edificio por imagen. Lo usan tanto NewMap como AddTileset.
func buildCollectionBundle(imagePaths []string) (Bundle, error) {
	tiles := make([]mapjson.Tile, len(imagePaths))
	tileImageURLs := make(map[string]string, len(imagePaths))
	maxWidth, maxHeight := 0, 0

	for i, path := range imagePaths {
		w, h, err := imageio.Dimensions(path)
		if err != nil {
			return Bundle{}, err
		}
		tiles[i] = mapjson.Tile{Id: i, Image: filepath.Base(path), ImageWidth: w, ImageHeight: h}
		if w > maxWidth {
			maxWidth = w
		}
		if h > maxHeight {
			maxHeight = h
		}
		url, err := imageio.AsDataURL(path)
		if err != nil {
			return Bundle{}, err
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

	return Bundle{Tileset: tileset, TileImageURLs: tileImageURLs}, nil
}
