package backend

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// Project es la configuracion de un proyecto de Tilesmith: nombre y en que
// subcarpeta (relativa a la carpeta del propio archivo de proyecto) va cada
// tipo de archivo. Sin esto, Tilesmith guarda todo plano al lado del mapa
// (como ya hacia); con un proyecto abierto, mapas/tilesets/imagenes nuevos se
// organizan en sus carpetas propias en vez de mezclarse todos juntos.
type Project struct {
	Name        string `json:"name"`
	MapsDir     string `json:"mapsDir"`
	TilesetsDir string `json:"tilesetsDir"`
	ImagesDir   string `json:"imagesDir"`
}

func defaultProject(name string) Project {
	return Project{Name: name, MapsDir: "maps", TilesetsDir: "tilesets", ImagesDir: "images"}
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

// PickProjectSaveLocation abre el dialogo nativo para elegir donde crear un
// proyecto nuevo.
func (a *App) PickProjectSaveLocation(defaultFileName string) (string, error) {
	return runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		Title:           "Save project",
		DefaultFilename: defaultFileName,
		Filters: []runtime.FileFilter{
			{DisplayName: "Tilesmith project (*.tilesmith-project.json)", Pattern: "*.tilesmith-project.json"},
		},
	})
}

// PickProjectFileToOpen abre el dialogo nativo para elegir un proyecto existente.
func (a *App) PickProjectFileToOpen() (string, error) {
	return runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Open project",
		Filters: []runtime.FileFilter{
			{DisplayName: "Tilesmith project (*.tilesmith-project.json)", Pattern: "*.tilesmith-project.json"},
		},
	})
}

// NewProject crea las 3 subcarpetas (mapas/tilesets/imagenes) y escribe el
// archivo de proyecto en path.
func (a *App) NewProject(path, name string) (*ProjectState, error) {
	project := defaultProject(name)
	root := filepath.Dir(path)
	for _, dir := range []string{project.MapsDir, project.TilesetsDir, project.ImagesDir} {
		if err := os.MkdirAll(filepath.Join(root, dir), 0o755); err != nil {
			return nil, err
		}
	}

	data, err := json.MarshalIndent(project, "", "  ")
	if err != nil {
		return nil, err
	}
	if err := os.WriteFile(path, data, 0o644); err != nil {
		return nil, err
	}
	return &ProjectState{Project: project, Path: path, RootDir: root}, nil
}

// OpenProject lee un archivo de proyecto existente.
func (a *App) OpenProject(path string) (*ProjectState, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var project Project
	if err := json.Unmarshal(data, &project); err != nil {
		return nil, fmt.Errorf("project file doesn't have the expected format: %w", err)
	}
	return &ProjectState{Project: project, Path: path, RootDir: filepath.Dir(path)}, nil
}
