package backend

import (
	"tilesmith/backend/mapio"
	"tilesmith/backend/project"
	"tilesmith/backend/settings"
)

// El resto de la API que Wails bindea al frontend: cada metodo es un
// delegado directo a su subpaquete (ninguno necesita a.ctx), asi que la
// logica de verdad se puede leer y testear ahi sin nada de Wails de por
// medio. Agrupados en el mismo orden que usa el frontend: mapa/tileset,
// proyecto, preferencias.

// NewMap arma un mapa nuevo. Ver mapio.NewMap.
func (a *App) NewMap(params mapio.NewMapParams) (*mapio.EditorState, error) {
	return mapio.NewMap(params)
}

// AddTileset suma un tileset a un mapa que ya existe. Ver mapio.AddTileset.
func (a *App) AddTileset(params mapio.AddTilesetParams) (*mapio.AddTilesetResult, error) {
	return mapio.AddTileset(params)
}

// OpenMap lee un mapa existente de disco. Ver mapio.OpenMap.
func (a *App) OpenMap(mapPath string, layout mapio.Layout) (*mapio.EditorState, error) {
	return mapio.OpenMap(mapPath, layout)
}

// SaveMap escribe el mapa y sus tilesets en disco. Ver mapio.SaveMap.
func (a *App) SaveMap(mapPath string, state mapio.EditorState, layout mapio.Layout) (*mapio.EditorState, error) {
	return mapio.SaveMap(mapPath, state, layout)
}

// DeleteTilesetFiles borra del disco el archivo de un tileset y sus
// imagenes. Ver mapio.DeleteTilesetFiles.
func (a *App) DeleteTilesetFiles(params mapio.DeleteTilesetFilesParams) error {
	return mapio.DeleteTilesetFiles(params)
}

// RenameTileset renombra (y mueve de subcarpeta si hace falta) un tileset ya
// guardado. Ver mapio.RenameTileset.
func (a *App) RenameTileset(params mapio.RenameTilesetParams) (*mapio.RenameTilesetResult, error) {
	return mapio.RenameTileset(params)
}

// ApplyAutoMap aplica un mapa de reglas de auto-mapeo sobre el mapa actual.
// Ver mapio.ApplyAutoMap.
func (a *App) ApplyAutoMap(params mapio.ApplyAutoMapParams) (*mapio.AutoMapResult, error) {
	return mapio.ApplyAutoMap(params)
}

// NewProject crea un proyecto nuevo. Ver project.New.
func (a *App) NewProject(rootDir, name, tilesetsDir, imagesDir string) (*project.State, error) {
	return project.New(rootDir, name, tilesetsDir, imagesDir)
}

// OpenProject lee un proyecto existente. Ver project.Open.
func (a *App) OpenProject(rootDir string) (*project.State, error) {
	return project.Open(rootDir)
}

// LoadSettings devuelve las preferencias guardadas del usuario. Ver
// settings.Load.
func (a *App) LoadSettings() (settings.Settings, error) {
	return settings.Load()
}

// SaveSettings persiste las preferencias del usuario. Ver settings.Save.
func (a *App) SaveSettings(s settings.Settings) error {
	return settings.Save(s)
}
