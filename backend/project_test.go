package backend

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"tilesmith/backend/mapio"
	"tilesmith/backend/mapjson"
	"tilesmith/backend/project"
)

func TestNewProjectCustomFolders(t *testing.T) {
	root := t.TempDir()
	app := NewApp()

	state, err := app.NewProject(root, "Mi juego", "fichas", "recursos")
	if err != nil {
		t.Fatalf("NewProject: %v", err)
	}

	if state.Project.TilesetsDir != "fichas" || state.Project.ImagesDir != "recursos" {
		t.Fatalf("carpetas = %+v, queria fichas/recursos", state.Project)
	}
	if state.Path != filepath.Join(root, project.FileName) {
		t.Fatalf("Path = %q, queria %q", state.Path, filepath.Join(root, project.FileName))
	}
	for _, dir := range []string{"fichas", "recursos"} {
		if info, err := os.Stat(filepath.Join(root, dir)); err != nil || !info.IsDir() {
			t.Errorf("no se creo la carpeta %q", dir)
		}
	}
	if _, err := os.Stat(filepath.Join(root, "maps")); err == nil {
		t.Error("no deberia existir una carpeta maps/: los mapas van en la raiz")
	}

	data, err := os.ReadFile(filepath.Join(root, project.FileName))
	if err != nil {
		t.Fatalf("leyendo tilesmith.json: %v", err)
	}
	var onDisk project.Project
	if err := json.Unmarshal(data, &onDisk); err != nil {
		t.Fatalf("tilesmith.json invalido: %v", err)
	}
	if onDisk.Name != "Mi juego" || onDisk.TilesetsDir != "fichas" || onDisk.ImagesDir != "recursos" {
		t.Errorf("tilesmith.json en disco = %+v", onDisk)
	}

	reopened, err := app.OpenProject(root)
	if err != nil {
		t.Fatalf("OpenProject: %v", err)
	}
	if reopened.Project != state.Project {
		t.Errorf("OpenProject = %+v, queria %+v", reopened.Project, state.Project)
	}
}

func TestNewProjectDefaultFolders(t *testing.T) {
	root := t.TempDir()
	app := NewApp()

	state, err := app.NewProject(root, "Juego", "", "")
	if err != nil {
		t.Fatalf("NewProject: %v", err)
	}
	if state.Project.TilesetsDir != "tilesets" || state.Project.ImagesDir != "assets" {
		t.Fatalf("defaults = %+v, queria tilesets/assets", state.Project)
	}
}

func TestOpenProjectMissingFileFailsClearly(t *testing.T) {
	root := t.TempDir()
	app := NewApp()

	if _, err := app.OpenProject(root); err == nil {
		t.Fatal("OpenProject sobre una carpeta sin tilesmith.json deberia fallar")
	}
}

// TestSaveMapWithImageSubdir confirma que un tileset con ImageSubdir termina
// con su imagen en esa subcarpeta de la carpeta de imagenes del proyecto, y
// que al reabrir el mapa ImageSubdir se reconstruye solo.
func TestSaveMapWithImageSubdir(t *testing.T) {
	projectDir := t.TempDir()
	srcDir := t.TempDir()
	tilesetImage := writeTestTileset(t, srcDir, 2, 2, 32)

	app := NewApp()
	projectState, err := app.NewProject(projectDir, "Proyecto", "tilesets", "assets")
	if err != nil {
		t.Fatalf("NewProject: %v", err)
	}

	state, err := app.NewMap(mapio.NewMapParams{TilesetImagePath: tilesetImage, TileWidth: 32, TileHeight: 32, MapWidth: 2, MapHeight: 2})
	if err != nil {
		t.Fatalf("NewMap: %v", err)
	}
	state.Tilesets[0].ImageSubdir = "piso"

	layout := mapio.Layout{ProjectRoot: projectState.RootDir, TilesetsDir: projectState.Project.TilesetsDir, ImagesDir: projectState.Project.ImagesDir}
	mapPath := filepath.Join(projectDir, "mapa.json")
	saved, err := app.SaveMap(mapPath, *state, layout)
	if err != nil {
		t.Fatalf("SaveMap: %v", err)
	}
	if saved.MapData.TileSets[0].Source != "tilesets/tileset.json" {
		t.Errorf("Source tras guardar = %q, queria tilesets/tileset.json", saved.MapData.TileSets[0].Source)
	}
	if saved.Tilesets[0].Tileset.Image != "../assets/piso/tileset.png" {
		t.Errorf("Image tras guardar = %q, queria ../assets/piso/tileset.png", saved.Tilesets[0].Tileset.Image)
	}

	wantImagePath := filepath.Join(projectDir, "assets", "piso", "tileset.png")
	if _, err := os.Stat(wantImagePath); err != nil {
		t.Fatalf("la imagen no quedo en assets/piso/: %v", err)
	}

	reopened, err := app.OpenMap(mapPath, layout)
	if err != nil {
		t.Fatalf("OpenMap: %v", err)
	}
	if reopened.Tilesets[0].ImageSubdir != "piso" {
		t.Errorf("ImageSubdir tras reabrir = %q, queria %q", reopened.Tilesets[0].ImageSubdir, "piso")
	}
	if reopened.Tilesets[0].Tileset.Image != "tileset.png" {
		t.Errorf("Tileset.Image tras reabrir = %q, queria el nombre de archivo suelto", reopened.Tilesets[0].Tileset.Image)
	}

	// Guardar de nuevo (sin cambiar nada) no debe duplicar la ruta relativa
	// ("assets/assets/piso/..." en vez de "assets/piso/...").
	if _, err := app.SaveMap(mapPath, *reopened, layout); err != nil {
		t.Fatalf("segundo SaveMap: %v", err)
	}
	if _, err := os.Stat(wantImagePath); err != nil {
		t.Fatalf("tras el segundo guardado la imagen ya no esta en assets/piso/: %v", err)
	}
	tilesetJSONPath := filepath.Join(projectDir, "tilesets", "tileset.json")
	raw, err := os.ReadFile(tilesetJSONPath)
	if err != nil {
		t.Fatalf("leyendo el tileset guardado: %v", err)
	}
	var onDisk struct {
		Image string `json:"image"`
	}
	if err := json.Unmarshal(raw, &onDisk); err != nil {
		t.Fatalf("tileset.json invalido: %v", err)
	}
	if onDisk.Image != "../assets/piso/tileset.png" {
		t.Errorf("image en el tileset guardado = %q, queria \"../assets/piso/tileset.png\"", onDisk.Image)
	}
}

// TestSaveMapUpdatesProjectMapPath confirma que guardar un mapa con proyecto
// asociado deja tilesmith.json apuntando a el (Project.MapPath), y que
// guardar un segundo mapa distinto en el mismo proyecto actualiza ese puntero
// al ultimo guardado -- es bookkeeping de "cual abrir por defecto", no un
// registro de todos los mapas del proyecto.
func TestSaveMapUpdatesProjectMapPath(t *testing.T) {
	projectDir := t.TempDir()
	app := NewApp()
	projectState, err := app.NewProject(projectDir, "Proyecto", "tilesets", "assets")
	if err != nil {
		t.Fatalf("NewProject: %v", err)
	}
	layout := mapio.Layout{ProjectRoot: projectState.RootDir, TilesetsDir: projectState.Project.TilesetsDir, ImagesDir: projectState.Project.ImagesDir}

	state, err := app.NewMap(mapio.NewMapParams{TileWidth: 32, TileHeight: 32, MapWidth: 2, MapHeight: 2})
	if err != nil {
		t.Fatalf("NewMap: %v", err)
	}
	mapPath := filepath.Join(projectDir, "mapa.json")
	if _, err := app.SaveMap(mapPath, *state, layout); err != nil {
		t.Fatalf("SaveMap: %v", err)
	}

	reopened, err := app.OpenProject(projectDir)
	if err != nil {
		t.Fatalf("OpenProject: %v", err)
	}
	if reopened.Project.MapPath != "mapa.json" {
		t.Errorf("MapPath tras guardar mapa.json = %q, queria \"mapa.json\"", reopened.Project.MapPath)
	}

	// Un segundo mapa guardado en el mismo proyecto pasa a ser el "ultimo".
	otroPath := filepath.Join(projectDir, "otro.json")
	if _, err := app.SaveMap(otroPath, *state, layout); err != nil {
		t.Fatalf("SaveMap (otro.json): %v", err)
	}
	reopened, err = app.OpenProject(projectDir)
	if err != nil {
		t.Fatalf("OpenProject: %v", err)
	}
	if reopened.Project.MapPath != "otro.json" {
		t.Errorf("MapPath tras guardar otro.json = %q, queria \"otro.json\"", reopened.Project.MapPath)
	}
}

// TestRenameTilesetMovesFilesOnDisk confirma que renombrar un tileset ya
// guardado (nombre y subcarpeta de imagen) mueve de verdad el .json y la
// imagen en disco, sin dejar archivos huerfanos.
func TestRenameTilesetMovesFilesOnDisk(t *testing.T) {
	projectDir := t.TempDir()
	srcDir := t.TempDir()
	tilesetImage := writeTestTileset(t, srcDir, 2, 2, 32)

	app := NewApp()
	projectState, err := app.NewProject(projectDir, "Proyecto", "tilesets", "assets")
	if err != nil {
		t.Fatalf("NewProject: %v", err)
	}
	layout := mapio.Layout{ProjectRoot: projectState.RootDir, TilesetsDir: projectState.Project.TilesetsDir, ImagesDir: projectState.Project.ImagesDir}

	state, err := app.NewMap(mapio.NewMapParams{TilesetImagePath: tilesetImage, TileWidth: 32, TileHeight: 32, MapWidth: 2, MapHeight: 2})
	if err != nil {
		t.Fatalf("NewMap: %v", err)
	}
	mapPath := filepath.Join(projectDir, "mapa.json")
	saved, err := app.SaveMap(mapPath, *state, layout)
	if err != nil {
		t.Fatalf("SaveMap: %v", err)
	}

	// Como en la app real: tras guardar, el frontend se queda con el Source/
	// Image que SaveMap devuelve (ya con la carpeta real), no con los que
	// tenia antes de guardar -- si no, renombrar/borrar en la MISMA sesion
	// (sin cerrar y reabrir el mapa) resolveria mal la ruta real del archivo.
	oldSource := saved.MapData.TileSets[0].Source
	oldTileset := saved.Tilesets[0].Tileset // Image = "../assets/tileset.png"

	result, err := app.RenameTileset(mapio.RenameTilesetParams{
		MapPath:        mapPath,
		OldSource:      oldSource,
		Tileset:        oldTileset,
		NewName:        "piso-pasto",
		NewImageSubdir: "piso",
		Layout:         layout,
	})
	if err != nil {
		t.Fatalf("RenameTileset: %v", err)
	}

	if result.NewSource != "tilesets/piso-pasto.json" {
		t.Errorf("NewSource = %q, queria tilesets/piso-pasto.json", result.NewSource)
	}
	if result.NewImage != "../assets/piso/piso-pasto.png" {
		t.Errorf("NewImage = %q, queria ../assets/piso/piso-pasto.png", result.NewImage)
	}

	if _, err := os.Stat(filepath.Join(projectDir, "tilesets", "tileset.json")); !os.IsNotExist(err) {
		t.Error("el .json viejo deberia haber desaparecido")
	}
	if _, err := os.Stat(filepath.Join(srcDir)); err != nil {
		t.Fatalf("srcDir no deberia haberse tocado: %v", err)
	}
	if _, err := os.Stat(filepath.Join(projectDir, "tilesets", "piso-pasto.json")); err != nil {
		t.Errorf("no se creo el .json nuevo: %v", err)
	}
	if _, err := os.Stat(filepath.Join(projectDir, "assets", "tileset.png")); !os.IsNotExist(err) {
		t.Error("la imagen vieja deberia haberse movido, no quedar duplicada")
	}
	if _, err := os.Stat(filepath.Join(projectDir, "assets", "piso", "piso-pasto.png")); err != nil {
		t.Errorf("no se encontro la imagen en su ubicacion nueva: %v", err)
	}
}

// TestRenameTilesetToleratesMissingFile confirma que renombrar un tileset
// que nunca se llego a guardar en disco (archivo viejo inexistente) no es un
// error.
func TestRenameTilesetToleratesMissingFile(t *testing.T) {
	projectDir := t.TempDir()
	app := NewApp()
	projectState, err := app.NewProject(projectDir, "Proyecto", "tilesets", "assets")
	if err != nil {
		t.Fatalf("NewProject: %v", err)
	}
	layout := mapio.Layout{ProjectRoot: projectState.RootDir, TilesetsDir: projectState.Project.TilesetsDir, ImagesDir: projectState.Project.ImagesDir}
	mapPath := filepath.Join(projectDir, "mapa.json")

	result, err := app.RenameTileset(mapio.RenameTilesetParams{
		MapPath:        mapPath,
		OldSource:      "tilesets/nunca-existio.json",
		Tileset:        mapjson.Tileset{},
		NewName:        "nuevo-nombre",
		NewImageSubdir: "",
		Layout:         layout,
	})
	if err != nil {
		t.Fatalf("RenameTileset no deberia fallar aunque el archivo viejo no exista: %v", err)
	}
	if result.NewSource != "tilesets/nuevo-nombre.json" {
		t.Errorf("NewSource = %q, queria tilesets/nuevo-nombre.json", result.NewSource)
	}
}
