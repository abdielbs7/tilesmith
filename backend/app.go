// Package backend tiene toda la logica de Tilesmith que no es interfaz: el
// struct App que Wails expone al frontend, el modelo de datos (mapjson) y el
// motor de auto-mapeo (automap). Separado de main.go porque //go:embed no
// puede apuntar fuera de la carpeta de quien lo declara, asi que main.go
// (que embebe frontend/dist) tiene que quedarse en la raiz del proyecto,
// junto a la carpeta frontend.
//
// El paquete en si se mantiene chico a proposito: App es solo la fachada que
// Wails bindea al frontend (este archivo, mas dialogs.go y api.go). Toda la
// logica de verdad vive en subpaquetes sin nada de Wails adentro, que se
// pueden leer y testear por separado:
//
//   - mapjson: el formato JSON (compatible con Tiled) de mapas y tilesets.
//   - mapio: lee/escribe mapas y tilesets en disco, arma el EditorState.
//   - project: el archivo de proyecto liviano (tilesmith.json).
//   - settings: las preferencias del usuario (idioma, tema).
//   - imageio: tamano de imagen y conversion a/desde data URL.
//   - automap: el motor de reglas de auto-mapeo en si.
package backend

import "context"

// App es la fachada que Wails bindea al frontend: sus metodos exportados
// (aca, en dialogs.go y en api.go) son exactamente la API que ve el
// frontend (ver frontend/wailsjs/go/backend/App.js, generado por
// `wails generate module`).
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
