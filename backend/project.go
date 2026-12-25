package backend

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// ProjectFileName es el nombre fijo del archivo de proyecto, siempre en la
// raiz de la carpeta del proyecto (los mapas tambien viven ahi, al lado).
const ProjectFileName = "tilesmith.json"

// Project es la configuracion de un proyecto de Tilesmith: nombre y en que
// subcarpeta (relativa a la raiz del proyecto) va cada tipo de archivo. Los
// mapas no tienen carpeta propia: viven directo en la raiz, junto al propio
// tilesmith.json. Sin un proyecto abierto, Tilesmith sigue guardando todo
// plano al lado del mapa, como siempre.
type Project struct {
	Name        string `json:"name"`
	TilesetsDir string `json:"tilesetsDir"`
	ImagesDir   string `json:"imagesDir"`
}

func defaultProject(name string) Project {
	return Project{Name: name, TilesetsDir: "tilesets", ImagesDir: "assets"}
}

// ProjectState es lo que ve el frontend: el proyecto en si, la ruta de su
// propio archivo .json, y su carpeta raiz ya resuelta (RootDir) para que el
// frontend nunca tenga que hacer matematica de rutas por su cuenta (igual que
// ya pasa con currentMapPath -- todo path siempre lo arma/resuelve Go).
type ProjectState struct {
	Project Project `json:"project"`
	Path    string  `json:"path"`
	RootDir string  `json:"rootDir"`
}

// PickNewProjectFolder abre el dialogo nativo para elegir (o crear) la
// carpeta donde va a vivir un proyecto nuevo.
func (a *App) PickNewProjectFolder() (string, error) {
	return runtime.OpenDirectoryDialog(a.ctx, runtime.OpenDialogOptions{
		Title:                "Choose a folder for the new project",
		CanCreateDirectories: true,
	})
}

// PickExistingProjectFolder abre el dialogo nativo para elegir la carpeta
// raiz de un proyecto ya existente (la que contiene su tilesmith.json).
func (a *App) PickExistingProjectFolder() (string, error) {
	return runtime.OpenDirectoryDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Open project folder",
	})
}

// NewProject crea las subcarpetas de tilesets/imagenes y escribe
// tilesmith.json en la raiz de rootDir.
func (a *App) NewProject(rootDir, name, tilesetsDir, imagesDir string) (*ProjectState, error) {
	project := defaultProject(name)
	if tilesetsDir != "" {
		project.TilesetsDir = tilesetsDir
	}
	if imagesDir != "" {
		project.ImagesDir = imagesDir
	}

	for _, dir := range []string{project.TilesetsDir, project.ImagesDir} {
		if err := os.MkdirAll(filepath.Join(rootDir, dir), 0o755); err != nil {
			return nil, err
		}
	}

	data, err := json.MarshalIndent(project, "", "  ")
	if err != nil {
		return nil, err
	}
	path := filepath.Join(rootDir, ProjectFileName)
	if err := os.WriteFile(path, data, 0o644); err != nil {
		return nil, err
	}
	return &ProjectState{Project: project, Path: path, RootDir: rootDir}, nil
}

// OpenProject lee el tilesmith.json de rootDir.
func (a *App) OpenProject(rootDir string) (*ProjectState, error) {
	path := filepath.Join(rootDir, ProjectFileName)
	data, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, fmt.Errorf("this folder doesn't have a %s", ProjectFileName)
		}
		return nil, err
	}
	var project Project
	if err := json.Unmarshal(data, &project); err != nil {
		return nil, fmt.Errorf("project file doesn't have the expected format: %w", err)
	}
	return &ProjectState{Project: project, Path: path, RootDir: rootDir}, nil
}
