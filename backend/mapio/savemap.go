package mapio

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strconv"

	"tilesmith/backend/imageio"
	"tilesmith/backend/project"
)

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
// project.UpdateMapPath) -- asi reabrir el proyecto despues no necesita
// preguntar cual mapa abrir.
func SaveMap(mapPath string, state EditorState, layout Layout) (*EditorState, error) {
	if len(state.Tilesets) != len(state.MapData.TileSets) {
		return nil, fmt.Errorf("map references %d tileset(s) but %d arrived", len(state.MapData.TileSets), len(state.Tilesets))
	}

	mapDir := filepath.Dir(mapPath)
	tilesetsRoot, imagesRootBase := layout.resolveDirs(mapDir)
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
				if err := imageio.WriteDataURL(bundle.TilesetImageURL, imageAbsPath); err != nil {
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
				if err := imageio.WriteDataURL(url, imageAbsPath); err != nil {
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
		if err := project.UpdateMapPath(layout.ProjectRoot, mapPath); err != nil {
			return nil, err
		}
	}
	return &state, nil
}
