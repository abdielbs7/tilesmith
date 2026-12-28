// Package project maneja el archivo de proyecto liviano de Tilesmith
// (tilesmith.json): nombre y en que subcarpeta, relativa a la raiz del
// proyecto, va cada tipo de archivo. Es bookkeeping del frontend unicamente;
// nunca se referencia desde el JSON del mapa/tileset, que se mantiene
// formato Tiled puro.
package project

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
)

// FileName es el nombre fijo del archivo de proyecto, siempre en la raiz de
// la carpeta del proyecto (los mapas tambien viven ahi, al lado).
const FileName = "tilesmith.json"

// Project es la configuracion de un proyecto: nombre y en que subcarpeta
// (relativa a la raiz del proyecto) va cada tipo de archivo. Los mapas no
// tienen carpeta propia: viven directo en la raiz, junto al propio
// tilesmith.json. Sin un proyecto abierto, Tilesmith sigue guardando todo
// plano al lado del mapa, como siempre.
type Project struct {
	Name        string `json:"name"`
	TilesetsDir string `json:"tilesetsDir"`
	ImagesDir   string `json:"imagesDir"`
	// MapPath es la ruta (relativa a la raiz del proyecto) del ultimo mapa
	// guardado -- ver UpdateMapPath, que la actualiza sola desde
	// mapio.SaveMap. Puramente bookkeeping del editor (como TilesetsDir/
	// ImagesDir): deja que abrir el proyecto despues salte directo a ese
	// mapa sin preguntar cual, aunque el proyecto tenga mas de uno guardado
	// en su raiz. Vacio en un proyecto que todavia no guardo ningun mapa.
	MapPath string `json:"mapPath,omitempty"`
}

func defaultProject(name string) Project {
	return Project{Name: name, TilesetsDir: "tilesets", ImagesDir: "assets"}
}

// State es lo que ve el frontend: el proyecto en si, la ruta de su propio
// archivo .json, y su carpeta raiz ya resuelta (RootDir) para que el
// frontend nunca tenga que hacer matematica de rutas por su cuenta (igual
// que ya pasa con currentMapPath -- todo path siempre lo arma/resuelve Go).
type State struct {
	Project Project `json:"project"`
	Path    string  `json:"path"`
	RootDir string  `json:"rootDir"`
}

// New crea las subcarpetas de tilesets/imagenes y escribe tilesmith.json en
// la raiz de rootDir.
func New(rootDir, name, tilesetsDir, imagesDir string) (*State, error) {
	proj := defaultProject(name)
	if tilesetsDir != "" {
		proj.TilesetsDir = tilesetsDir
	}
	if imagesDir != "" {
		proj.ImagesDir = imagesDir
	}

	for _, dir := range []string{proj.TilesetsDir, proj.ImagesDir} {
		if err := os.MkdirAll(filepath.Join(rootDir, dir), 0o755); err != nil {
			return nil, err
		}
	}

	data, err := json.MarshalIndent(proj, "", "  ")
	if err != nil {
		return nil, err
	}
	path := filepath.Join(rootDir, FileName)
	if err := os.WriteFile(path, data, 0o644); err != nil {
		return nil, err
	}
	return &State{Project: proj, Path: path, RootDir: rootDir}, nil
}

// Open lee el tilesmith.json de rootDir.
func Open(rootDir string) (*State, error) {
	path := filepath.Join(rootDir, FileName)
	data, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, fmt.Errorf("this folder doesn't have a %s", FileName)
		}
		return nil, err
	}
	var proj Project
	if err := json.Unmarshal(data, &proj); err != nil {
		return nil, fmt.Errorf("project file doesn't have the expected format: %w", err)
	}
	return &State{Project: proj, Path: path, RootDir: rootDir}, nil
}

// UpdateMapPath actualiza el campo MapPath de tilesmith.json para que apunte
// al mapa que se acaba de guardar. La llama mapio.SaveMap despues de cada
// guardado exitoso de un mapa con proyecto asociado -- asi openExistingProject
// (frontend) puede reabrir ese mapa directo cuando se elige tilesmith.json,
// sin un segundo dialogo preguntando cual.
func UpdateMapPath(projectRoot, mapPath string) error {
	path := filepath.Join(projectRoot, FileName)
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	var proj Project
	if err := json.Unmarshal(data, &proj); err != nil {
		return err
	}
	rel, err := filepath.Rel(projectRoot, mapPath)
	if err != nil {
		return err
	}
	proj.MapPath = filepath.ToSlash(rel)
	out, err := json.MarshalIndent(proj, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(path, out, 0o644)
}
