package mapio

import (
	"os"
	"path/filepath"

	"tilesmith/backend/mapjson"
)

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
func DeleteTilesetFiles(params DeleteTilesetFilesParams) error {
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
	Layout         Layout          `json:"layout"`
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
func RenameTileset(params RenameTilesetParams) (*RenameTilesetResult, error) {
	mapDir := filepath.Dir(params.MapPath)
	oldTilesetPath := filepath.Join(mapDir, params.OldSource)
	oldTilesetDir := filepath.Dir(oldTilesetPath)

	tilesetsRoot, imagesRootBase := params.Layout.resolveDirs(mapDir)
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
