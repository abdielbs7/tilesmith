package backend

import "github.com/wailsapp/wails/v2/pkg/runtime"

// Los dialogos nativos de archivo/carpeta que pide el frontend, todos juntos
// aca porque ninguno tiene logica propia: solo arman las opciones del
// dialogo (titulo, filtros) y devuelven lo que haya elegido el usuario. Cada
// uno necesita a.ctx, asi que tienen que quedarse en este paquete (los
// subpaquetes como mapio/project no saben nada de Wails).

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
// archivo -- ver filepath.Base en mapio.NewMap/AddTileset): un archivo de
// propiedad puede estar en cualquier carpeta, no se puede asumir que esta al
// lado del mapa, y relativizarlo bien (con el mapa todavia sin guardar,
// moviendolo despues, etc.) es un problema aparte que queda afuera de esta
// vuelta -- recorte explicito de alcance, no bug.
func (a *App) PickPropertyFile() (string, error) {
	return runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Choose file",
	})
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

// PickNewProjectFolder abre el dialogo nativo para elegir (o crear) la
// carpeta donde va a vivir un proyecto nuevo.
func (a *App) PickNewProjectFolder() (string, error) {
	return runtime.OpenDirectoryDialog(a.ctx, runtime.OpenDialogOptions{
		Title:                "Choose a folder for the new project",
		CanCreateDirectories: true,
	})
}
