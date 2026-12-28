package backend

import (
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"tilesmith/backend/mapio"
	"tilesmith/backend/mapjson"
)

// writeTestTileset crea una imagen PNG sintetica de cols*rows tiles de
// tileSize x tileSize, cada uno de un color distinto, para no depender de
// ningun asset real en el repo.
func writeTestTileset(t *testing.T, dir string, cols, rows, tileSize int) string {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, cols*tileSize, rows*tileSize))
	palette := []color.RGBA{
		{255, 0, 0, 255}, {0, 255, 0, 255}, {0, 0, 255, 255}, {255, 255, 0, 255},
	}
	for row := 0; row < rows; row++ {
		for col := 0; col < cols; col++ {
			c := palette[(row*cols+col)%len(palette)]
			for y := row * tileSize; y < (row+1)*tileSize; y++ {
				for x := col * tileSize; x < (col+1)*tileSize; x++ {
					img.Set(x, y, c)
				}
			}
		}
	}

	path := filepath.Join(dir, "tileset.png")
	f, err := os.Create(path)
	if err != nil {
		t.Fatalf("creando imagen de prueba: %v", err)
	}
	defer f.Close()
	if err := png.Encode(f, img); err != nil {
		t.Fatalf("codificando imagen de prueba: %v", err)
	}
	return path
}

func TestNewMapSaveOpenRoundTrip(t *testing.T) {
	dir := t.TempDir()
	tilesetImage := writeTestTileset(t, dir, 2, 2, 32)

	app := NewApp()

	state, err := app.NewMap(mapio.NewMapParams{
		TilesetImagePath: tilesetImage,
		TileWidth:        32,
		TileHeight:       32,
		MapWidth:         3,
		MapHeight:        2,
	})
	if err != nil {
		t.Fatalf("NewMap: %v", err)
	}

	if state.Tilesets[0].Tileset.Columns != 2 {
		t.Errorf("Columns = %d, queria 2", state.Tilesets[0].Tileset.Columns)
	}
	if state.Tilesets[0].Tileset.TileCount != 4 {
		t.Errorf("TileCount = %d, queria 4", state.Tilesets[0].Tileset.TileCount)
	}
	if state.MapData.Width != 3 || state.MapData.Height != 2 {
		t.Fatalf("tamano de mapa = %dx%d, queria 3x2", state.MapData.Width, state.MapData.Height)
	}
	if got := len(state.MapData.Layers[0].Data); got != 6 {
		t.Fatalf("len(Data) = %d, queria 6 (3x2)", got)
	}
	if state.MapData.TileSets[0].FirstGid != 1 {
		t.Fatalf("FirstGid = %d, queria 1", state.MapData.TileSets[0].FirstGid)
	}

	// Simula lo que haria el frontend al pintar: gid = firstgid + id local.
	state.MapData.Layers[0].Data[0] = 1 // tile local 0, esquina sup. izq.
	state.MapData.Layers[0].Data[5] = 4 // tile local 3, ultima celda

	mapPath := filepath.Join(dir, "mapa.json")
	if _, err := app.SaveMap(mapPath, *state, mapio.Layout{}); err != nil {
		t.Fatalf("SaveMap: %v", err)
	}

	// El tileset y la imagen deben haber quedado al lado del mapa.
	tilesetPath := filepath.Join(dir, state.MapData.TileSets[0].Source)
	if _, err := os.Stat(tilesetPath); err != nil {
		t.Fatalf("no se escribio el tileset junto al mapa: %v", err)
	}
	imagePath := filepath.Join(dir, state.Tilesets[0].Tileset.Image)
	if _, err := os.Stat(imagePath); err != nil {
		t.Fatalf("no se escribio la imagen del tileset junto al tileset: %v", err)
	}

	reopened, err := app.OpenMap(mapPath, mapio.Layout{})
	if err != nil {
		t.Fatalf("OpenMap: %v", err)
	}

	if reopened.MapData.Width != 3 || reopened.MapData.Height != 2 {
		t.Fatalf("tras reabrir, tamano = %dx%d, queria 3x2", reopened.MapData.Width, reopened.MapData.Height)
	}
	gotData := reopened.MapData.Layers[0].Data
	wantData := []int{1, 0, 0, 0, 0, 4}
	if len(gotData) != len(wantData) {
		t.Fatalf("len(Data) tras reabrir = %d, queria %d", len(gotData), len(wantData))
	}
	for i := range wantData {
		if gotData[i] != wantData[i] {
			t.Errorf("Data[%d] = %d, queria %d", i, gotData[i], wantData[i])
		}
	}

	if reopened.Tilesets[0].Tileset.Columns != 2 || reopened.Tilesets[0].Tileset.TileCount != 4 {
		t.Errorf("tileset reabierto no coincide: columns=%d tilecount=%d", reopened.Tilesets[0].Tileset.Columns, reopened.Tilesets[0].Tileset.TileCount)
	}
	if reopened.Tilesets[0].TilesetImageURL == "" {
		t.Error("tras reabrir, la imagen del tileset vino vacia")
	}
}

func TestNewMapRejectsTileLargerThanImage(t *testing.T) {
	dir := t.TempDir()
	tilesetImage := writeTestTileset(t, dir, 2, 2, 32)

	app := NewApp()
	_, err := app.NewMap(mapio.NewMapParams{
		TilesetImagePath: tilesetImage,
		TileWidth:        1000,
		TileHeight:       1000,
		MapWidth:         1,
		MapHeight:        1,
	})
	if err == nil {
		t.Fatal("se esperaba un error cuando el tile no entra en la imagen")
	}
}

// TestObjectLayerRoundTrip arma a mano un mapa con una capa de objetos (algo
// que NewMap todavia no genera) y confirma que SaveMap/OpenMap no le rompen
// nada: ni al objeto, ni a sus propiedades personalizadas.
func TestObjectLayerRoundTrip(t *testing.T) {
	dir := t.TempDir()
	tilesetImage := writeTestTileset(t, dir, 2, 2, 32)

	app := NewApp()
	state, err := app.NewMap(mapio.NewMapParams{
		TilesetImagePath: tilesetImage,
		TileWidth:        32,
		TileHeight:       32,
		MapWidth:         4,
		MapHeight:        4,
	})
	if err != nil {
		t.Fatalf("NewMap: %v", err)
	}

	objectLayer := mapjson.Layer{
		Width:   state.MapData.Width,
		Height:  state.MapData.Height,
		Id:      state.MapData.NextLayerId,
		Opacity: 1,
		Name:    "Colisiones",
		Type:    "objectgroup",
		Visible: true,
		Objects: []mapjson.Object{
			{
				Id:      state.MapData.NextObjectId,
				Name:    "spawn",
				Type:    "SpawnPoint",
				X:       48.5,
				Y:       96,
				Width:   16,
				Height:  16,
				Visible: true,
				Properties: []mapjson.Property{
					{Name: "equipo", Type: "string", Value: "jugador"},
					{Name: "activo", Type: "bool", Value: true},
					{Name: "prioridad", Type: "int", Value: float64(2)},
				},
			},
		},
	}
	state.MapData.NextLayerId++
	state.MapData.NextObjectId++
	state.MapData.Layers = append(state.MapData.Layers, objectLayer)

	mapPath := filepath.Join(dir, "mapa.json")
	if _, err := app.SaveMap(mapPath, *state, mapio.Layout{}); err != nil {
		t.Fatalf("SaveMap: %v", err)
	}

	reopened, err := app.OpenMap(mapPath, mapio.Layout{})
	if err != nil {
		t.Fatalf("OpenMap: %v", err)
	}

	if len(reopened.MapData.Layers) != 2 {
		t.Fatalf("len(Layers) tras reabrir = %d, queria 2", len(reopened.MapData.Layers))
	}
	got := reopened.MapData.Layers[1]
	if got.Type != "objectgroup" || len(got.Objects) != 1 {
		t.Fatalf("capa de objetos no sobrevivio: type=%q objects=%d", got.Type, len(got.Objects))
	}

	obj := got.Objects[0]
	if obj.Name != "spawn" || obj.Type != "SpawnPoint" || obj.X != 48.5 || obj.Y != 96 {
		t.Errorf("objeto no coincide tras reabrir: %+v", obj)
	}
	if len(obj.Properties) != 3 {
		t.Fatalf("len(Properties) tras reabrir = %d, queria 3", len(obj.Properties))
	}
	props := map[string]mapjson.Property{}
	for _, p := range obj.Properties {
		props[p.Name] = p
	}
	if props["equipo"].Value != "jugador" {
		t.Errorf("propiedad 'equipo' = %v, queria \"jugador\"", props["equipo"].Value)
	}
	if props["activo"].Value != true {
		t.Errorf("propiedad 'activo' = %v, queria true", props["activo"].Value)
	}
	if props["prioridad"].Value != float64(2) {
		t.Errorf("propiedad 'prioridad' = %v, queria 2", props["prioridad"].Value)
	}
}

// TestTileAnimationRoundTrip confirma que la animacion de un tile (una lista
// de cuadros tileid+duration en tileset.tiles, como arma el frontend) tambien
// sobrevive Save/Open sin tocarse.
func TestTileAnimationRoundTrip(t *testing.T) {
	dir := t.TempDir()
	tilesetImage := writeTestTileset(t, dir, 2, 2, 32)

	app := NewApp()
	state, err := app.NewMap(mapio.NewMapParams{
		TilesetImagePath: tilesetImage,
		TileWidth:        32,
		TileHeight:       32,
		MapWidth:         2,
		MapHeight:        2,
	})
	if err != nil {
		t.Fatalf("NewMap: %v", err)
	}

	state.Tilesets[0].Tileset.Tiles = []mapjson.Tile{
		{
			Id: 0,
			Animation: []mapjson.Frame{
				{TileId: 0, Duration: 200},
				{TileId: 1, Duration: 300},
				{TileId: 2, Duration: 400},
			},
		},
	}

	mapPath := filepath.Join(dir, "mapa.json")
	if _, err := app.SaveMap(mapPath, *state, mapio.Layout{}); err != nil {
		t.Fatalf("SaveMap: %v", err)
	}

	reopened, err := app.OpenMap(mapPath, mapio.Layout{})
	if err != nil {
		t.Fatalf("OpenMap: %v", err)
	}

	if len(reopened.Tilesets[0].Tileset.Tiles) != 1 {
		t.Fatalf("len(Tiles) tras reabrir = %d, queria 1", len(reopened.Tilesets[0].Tileset.Tiles))
	}
	frames := reopened.Tilesets[0].Tileset.Tiles[0].Animation
	wantFrames := []mapjson.Frame{{TileId: 0, Duration: 200}, {TileId: 1, Duration: 300}, {TileId: 2, Duration: 400}}
	if len(frames) != len(wantFrames) {
		t.Fatalf("len(Animation) tras reabrir = %d, queria %d", len(frames), len(wantFrames))
	}
	for i := range wantFrames {
		if frames[i] != wantFrames[i] {
			t.Errorf("Animation[%d] = %+v, queria %+v", i, frames[i], wantFrames[i])
		}
	}

	// Un tile-tile sin animacion (modo imagen unica) no debe arrastrar
	// "image"/"imagewidth"/"imageheight" vacios al JSON.
	tilesetBytes, err := os.ReadFile(filepath.Join(dir, state.MapData.TileSets[0].Source))
	if err != nil {
		t.Fatalf("leyendo tileset guardado: %v", err)
	}
	if strings.Contains(string(tilesetBytes), `"image":""`) {
		t.Errorf("el tileset guardado tiene un \"image\" vacio en una entrada de tiles: %s", tilesetBytes)
	}
}

// TestApplyAutoMapEndToEnd prueba el metodo bindeado a Wails de punta a
// punta (no solo el paquete automap): un mapa de reglas guardado en disco,
// leido por ApplyAutoMap, aplicado sobre un mapa recien creado con NewMap.
func TestApplyAutoMapEndToEnd(t *testing.T) {
	dir := t.TempDir()
	tilesetImage := writeTestTileset(t, dir, 2, 2, 32)
	app := NewApp()

	// Mapa de reglas: donde este el tile local 0, reemplazarlo por el 1.
	ruleState, err := app.NewMap(mapio.NewMapParams{TilesetImagePath: tilesetImage, TileWidth: 32, TileHeight: 32, MapWidth: 1, MapHeight: 1})
	if err != nil {
		t.Fatalf("NewMap (regla): %v", err)
	}
	ruleFirstGid := ruleState.MapData.TileSets[0].FirstGid
	ruleState.MapData.Layers[0].Name = "input_Ground"
	ruleState.MapData.Layers[0].Data[0] = ruleFirstGid + 0
	ruleState.MapData.Layers = append(ruleState.MapData.Layers, mapjson.Layer{
		Data: []int{ruleFirstGid + 1}, Width: 1, Height: 1, Id: 2, Opacity: 1,
		Name: "output_Ground", Type: "tilelayer", Visible: true,
	})
	ruleMapPath := filepath.Join(dir, "regla.json")
	if _, err := app.SaveMap(ruleMapPath, *ruleState, mapio.Layout{}); err != nil {
		t.Fatalf("SaveMap (regla): %v", err)
	}

	// Mapa destino: una fila de 4 celdas, todas con el tile local 0.
	target, err := app.NewMap(mapio.NewMapParams{TilesetImagePath: tilesetImage, TileWidth: 32, TileHeight: 32, MapWidth: 4, MapHeight: 1})
	if err != nil {
		t.Fatalf("NewMap (destino): %v", err)
	}
	targetFirstGid := target.MapData.TileSets[0].FirstGid
	target.MapData.Layers[0].Name = "Ground"
	for i := range target.MapData.Layers[0].Data {
		target.MapData.Layers[0].Data[i] = targetFirstGid + 0
	}

	result, err := app.ApplyAutoMap(mapio.ApplyAutoMapParams{
		MapData:     target.MapData,
		Tilesets:    []mapjson.Tileset{target.Tilesets[0].Tileset},
		RuleMapPath: ruleMapPath,
	})
	if err != nil {
		t.Fatalf("ApplyAutoMap: %v", err)
	}
	if result.RulesApplied != 4 {
		t.Fatalf("RulesApplied = %d, queria 4 (una por celda de la fila)", result.RulesApplied)
	}
	want := targetFirstGid + 1
	for i, got := range result.MapData.Layers[0].Data {
		if got != want {
			t.Errorf("Data[%d] = %d, queria %d (tile local 1)", i, got, want)
		}
	}
}

// TestApplyAutoMapRejectsMismatchedTileset confirma que ApplyAutoMap no deja
// pasar un mapa de reglas que usa una imagen de tileset distinta: los gid no
// significarian lo mismo en los dos mapas.
func TestApplyAutoMapRejectsMismatchedTileset(t *testing.T) {
	targetDir, ruleDir := t.TempDir(), t.TempDir()
	targetImage := writeTestTileset(t, targetDir, 2, 2, 32)
	ruleImage := writeTestTileset(t, ruleDir, 2, 2, 16) // mismo layout, tile de otro tamano

	app := NewApp()
	target, err := app.NewMap(mapio.NewMapParams{TilesetImagePath: targetImage, TileWidth: 32, TileHeight: 32, MapWidth: 2, MapHeight: 2})
	if err != nil {
		t.Fatalf("NewMap (destino): %v", err)
	}
	ruleState, err := app.NewMap(mapio.NewMapParams{TilesetImagePath: ruleImage, TileWidth: 16, TileHeight: 16, MapWidth: 1, MapHeight: 1})
	if err != nil {
		t.Fatalf("NewMap (regla): %v", err)
	}
	ruleMapPath := filepath.Join(ruleDir, "regla.json")
	if _, err := app.SaveMap(ruleMapPath, *ruleState, mapio.Layout{}); err != nil {
		t.Fatalf("SaveMap (regla): %v", err)
	}

	_, err = app.ApplyAutoMap(mapio.ApplyAutoMapParams{MapData: target.MapData, Tilesets: []mapjson.Tileset{target.Tilesets[0].Tileset}, RuleMapPath: ruleMapPath})
	if err == nil {
		t.Fatal("se esperaba un error: el mapa de reglas usa un tileset con otro tamano de tile")
	}
}

// TestMapLevelPropertiesRoundTrip confirma que el color de fondo y las
// propiedades personalizadas del mapa (no de una capa ni de un objeto)
// sobreviven Save/Open.
func TestMapLevelPropertiesRoundTrip(t *testing.T) {
	dir := t.TempDir()
	tilesetImage := writeTestTileset(t, dir, 2, 2, 32)

	app := NewApp()
	state, err := app.NewMap(mapio.NewMapParams{TilesetImagePath: tilesetImage, TileWidth: 32, TileHeight: 32, MapWidth: 2, MapHeight: 2})
	if err != nil {
		t.Fatalf("NewMap: %v", err)
	}
	state.MapData.BackgroundColor = "#204060"
	state.MapData.Properties = []mapjson.Property{
		{Name: "bioma", Type: "string", Value: "bosque"},
	}

	mapPath := filepath.Join(dir, "mapa.json")
	if _, err := app.SaveMap(mapPath, *state, mapio.Layout{}); err != nil {
		t.Fatalf("SaveMap: %v", err)
	}
	reopened, err := app.OpenMap(mapPath, mapio.Layout{})
	if err != nil {
		t.Fatalf("OpenMap: %v", err)
	}

	if reopened.MapData.BackgroundColor != "#204060" {
		t.Errorf("BackgroundColor = %q, queria \"#204060\"", reopened.MapData.BackgroundColor)
	}
	if len(reopened.MapData.Properties) != 1 || reopened.MapData.Properties[0].Value != "bosque" {
		t.Errorf("Properties = %+v, queria [{bioma string bosque}]", reopened.MapData.Properties)
	}
}

// writeTestImage crea una imagen PNG sintetica de un color solido, de un
// tamano cualquiera (para simular imagenes de distinto tamano, como
// edificios reales de distintas plantas).
func writeTestImage(t *testing.T, dir, name string, width, height int, c color.RGBA) string {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, width, height))
	for y := 0; y < height; y++ {
		for x := 0; x < width; x++ {
			img.Set(x, y, c)
		}
	}
	path := filepath.Join(dir, name)
	f, err := os.Create(path)
	if err != nil {
		t.Fatalf("creando imagen de prueba: %v", err)
	}
	defer f.Close()
	if err := png.Encode(f, img); err != nil {
		t.Fatalf("codificando imagen de prueba: %v", err)
	}
	return path
}

func TestCollectionTilesetRoundTrip(t *testing.T) {
	dir := t.TempDir()
	house := writeTestImage(t, dir, "house.png", 32, 48, color.RGBA{200, 120, 60, 255})
	barn := writeTestImage(t, dir, "barn.png", 64, 32, color.RGBA{150, 30, 30, 255})

	app := NewApp()
	state, err := app.NewMap(mapio.NewMapParams{
		TilesetImagePaths: []string{house, barn},
		MapWidth:          5,
		MapHeight:         5,
	})
	if err != nil {
		t.Fatalf("NewMap (coleccion): %v", err)
	}

	if state.Tilesets[0].Tileset.Image != "" {
		t.Fatalf("Tileset.Image = %q, queria vacio (modo coleccion)", state.Tilesets[0].Tileset.Image)
	}
	if len(state.Tilesets[0].Tileset.Tiles) != 2 {
		t.Fatalf("len(Tiles) = %d, queria 2", len(state.Tilesets[0].Tileset.Tiles))
	}
	if state.Tilesets[0].Tileset.TileWidth != 64 || state.Tilesets[0].Tileset.TileHeight != 48 {
		t.Errorf("tamano nominal del tileset = %dx%d, queria 64x48 (el maximo de cada imagen)",
			state.Tilesets[0].Tileset.TileWidth, state.Tilesets[0].Tileset.TileHeight)
	}
	if len(state.Tilesets[0].TileImageURLs) != 2 || state.Tilesets[0].TileImageURLs["0"] == "" || state.Tilesets[0].TileImageURLs["1"] == "" {
		t.Fatalf("TileImageURLs incompleto: %+v", state.Tilesets[0].TileImageURLs)
	}

	// Pinta el tile 1 (el granero) en una celda, como si se estuviera editando.
	firstGid := state.MapData.TileSets[0].FirstGid
	state.MapData.Layers[0].Data[0] = firstGid + 1

	mapPath := filepath.Join(dir, "salida", "pueblo.json")
	if err := os.MkdirAll(filepath.Dir(mapPath), 0o755); err != nil {
		t.Fatalf("creando carpeta de salida: %v", err)
	}
	if _, err := app.SaveMap(mapPath, *state, mapio.Layout{}); err != nil {
		t.Fatalf("SaveMap: %v", err)
	}

	reopened, err := app.OpenMap(mapPath, mapio.Layout{})
	if err != nil {
		t.Fatalf("OpenMap: %v", err)
	}
	if len(reopened.Tilesets[0].Tileset.Tiles) != 2 {
		t.Fatalf("al reabrir, len(Tiles) = %d, queria 2", len(reopened.Tilesets[0].Tileset.Tiles))
	}
	if len(reopened.Tilesets[0].TileImageURLs) != 2 || reopened.Tilesets[0].TileImageURLs["0"] == "" || reopened.Tilesets[0].TileImageURLs["1"] == "" {
		t.Fatalf("al reabrir, TileImageURLs incompleto: %+v", reopened.Tilesets[0].TileImageURLs)
	}
	if got := reopened.MapData.Layers[0].Data[0]; got != firstGid+1 {
		t.Errorf("tile pintado = %d, queria %d", got, firstGid+1)
	}
}

// TestAddTilesetToExistingMap confirma el caso central de "varios tilesets
// por mapa": un mapa que ya tiene un tileset de piso (imagen unica) recibe
// un segundo tileset de coleccion (edificios), sin perder lo que ya tenia,
// y los gid de cada uno caen en su propio rango tras guardar y reabrir.
func TestAddTilesetToExistingMap(t *testing.T) {
	dir := t.TempDir()
	floorImage := writeTestTileset(t, dir, 2, 2, 32) // 4 tiles, firstgid 1..4
	house := writeTestImage(t, dir, "house.png", 32, 48, color.RGBA{200, 120, 60, 255})
	barn := writeTestImage(t, dir, "barn.png", 64, 32, color.RGBA{150, 30, 30, 255})

	app := NewApp()
	state, err := app.NewMap(mapio.NewMapParams{
		TilesetImagePath: floorImage, TileWidth: 32, TileHeight: 32, MapWidth: 4, MapHeight: 4,
	})
	if err != nil {
		t.Fatalf("NewMap: %v", err)
	}
	if len(state.Tilesets) != 1 {
		t.Fatalf("len(Tilesets) = %d, queria 1 recien creado", len(state.Tilesets))
	}

	// El frontend calcula el proximo firstgid a partir de lo que ya tiene cargado.
	nextFirstGid := state.MapData.TileSets[0].FirstGid + state.Tilesets[0].Tileset.TileCount
	added, err := app.AddTileset(mapio.AddTilesetParams{
		MapData:           state.MapData,
		NextFirstGid:      nextFirstGid,
		TilesetImagePaths: []string{house, barn},
	})
	if err != nil {
		t.Fatalf("AddTileset: %v", err)
	}
	if len(added.MapData.TileSets) != 2 {
		t.Fatalf("len(TileSets) = %d, queria 2 tras AddTileset", len(added.MapData.TileSets))
	}
	if added.MapData.TileSets[0].FirstGid != 1 {
		t.Errorf("el primer tileset no deberia cambiar: FirstGid = %d, queria 1", added.MapData.TileSets[0].FirstGid)
	}
	if added.MapData.TileSets[1].FirstGid != nextFirstGid {
		t.Errorf("FirstGid del tileset agregado = %d, queria %d", added.MapData.TileSets[1].FirstGid, nextFirstGid)
	}
	if added.AddedTileset.Tileset.Image != "" || len(added.AddedTileset.Tileset.Tiles) != 2 {
		t.Fatalf("el tileset agregado no es la coleccion esperada: %+v", added.AddedTileset.Tileset)
	}

	// Como haria el frontend: arma el mapio.EditorState completo (piso + edificios)
	// y pinta una celda con un edificio, para confirmar que el gid de un
	// tileset que no es el primero tambien sobrevive un save/open.
	state.MapData = added.MapData
	state.Tilesets = append(state.Tilesets, added.AddedTileset)
	state.MapData.Layers[0].Data[0] = nextFirstGid + 1 // el granero (tile local 1)

	mapPath := filepath.Join(dir, "pueblo.json")
	if _, err := app.SaveMap(mapPath, *state, mapio.Layout{}); err != nil {
		t.Fatalf("SaveMap: %v", err)
	}

	reopened, err := app.OpenMap(mapPath, mapio.Layout{})
	if err != nil {
		t.Fatalf("OpenMap: %v", err)
	}
	if len(reopened.Tilesets) != 2 {
		t.Fatalf("al reabrir, len(Tilesets) = %d, queria 2", len(reopened.Tilesets))
	}
	if reopened.Tilesets[0].Tileset.Image == "" {
		t.Error("al reabrir, el primer tileset (piso) deberia seguir siendo de imagen unica")
	}
	if reopened.Tilesets[1].Tileset.Image != "" || len(reopened.Tilesets[1].Tileset.Tiles) != 2 {
		t.Errorf("al reabrir, el segundo tileset (edificios) no coincide: %+v", reopened.Tilesets[1].Tileset)
	}
	if got := reopened.MapData.Layers[0].Data[0]; got != nextFirstGid+1 {
		t.Errorf("tile pintado = %d, queria %d", got, nextFirstGid+1)
	}
}

// TestTextAndTileObjectRoundTrip confirma que un objeto de texto y uno de
// tile (gid) sobreviven Save/Open sin perder sus campos propios, ademas de
// los comunes a todo objeto.
func TestTextAndTileObjectRoundTrip(t *testing.T) {
	dir := t.TempDir()
	tilesetImage := writeTestTileset(t, dir, 2, 2, 32)

	app := NewApp()
	state, err := app.NewMap(mapio.NewMapParams{
		TilesetImagePath: tilesetImage, TileWidth: 32, TileHeight: 32, MapWidth: 4, MapHeight: 4,
	})
	if err != nil {
		t.Fatalf("NewMap: %v", err)
	}
	firstGid := state.MapData.TileSets[0].FirstGid

	objectLayer := mapjson.Layer{
		Width: state.MapData.Width, Height: state.MapData.Height, Id: state.MapData.NextLayerId,
		Opacity: 1, Name: "Decoración", Type: "objectgroup", Visible: true,
		Objects: []mapjson.Object{
			{
				Id: state.MapData.NextObjectId, Name: "letrero", X: 10, Y: 20, Visible: true,
				Text: &mapjson.ObjectText{Text: "Bienvenido", Color: "#ffcc00", PixelSize: 20},
			},
			{
				Id: state.MapData.NextObjectId + 1, Name: "casa", X: 40, Y: 96, Width: 32, Height: 48,
				Visible: true, Gid: firstGid + 2,
			},
		},
	}
	state.MapData.Layers = append(state.MapData.Layers, objectLayer)

	mapPath := filepath.Join(dir, "mapa.json")
	if _, err := app.SaveMap(mapPath, *state, mapio.Layout{}); err != nil {
		t.Fatalf("SaveMap: %v", err)
	}

	reopened, err := app.OpenMap(mapPath, mapio.Layout{})
	if err != nil {
		t.Fatalf("OpenMap: %v", err)
	}
	objs := reopened.MapData.Layers[1].Objects
	if len(objs) != 2 {
		t.Fatalf("len(Objects) tras reabrir = %d, queria 2", len(objs))
	}
	if objs[0].Text == nil || objs[0].Text.Text != "Bienvenido" || objs[0].Text.Color != "#ffcc00" || objs[0].Text.PixelSize != 20 {
		t.Errorf("objeto de texto no coincide tras reabrir: %+v", objs[0].Text)
	}
	if objs[1].Gid != firstGid+2 || objs[1].Width != 32 || objs[1].Height != 48 {
		t.Errorf("objeto-tile no coincide tras reabrir: gid=%d width=%v height=%v", objs[1].Gid, objs[1].Width, objs[1].Height)
	}
}

func TestLayerLockedRoundTrip(t *testing.T) {
	dir := t.TempDir()
	tilesetImage := writeTestTileset(t, dir, 2, 2, 32)

	app := NewApp()
	state, err := app.NewMap(mapio.NewMapParams{
		TilesetImagePath: tilesetImage, TileWidth: 32, TileHeight: 32, MapWidth: 2, MapHeight: 2,
	})
	if err != nil {
		t.Fatalf("NewMap: %v", err)
	}
	state.MapData.Layers[0].Locked = true

	mapPath := filepath.Join(dir, "mapa.json")
	if _, err := app.SaveMap(mapPath, *state, mapio.Layout{}); err != nil {
		t.Fatalf("SaveMap: %v", err)
	}

	reopened, err := app.OpenMap(mapPath, mapio.Layout{})
	if err != nil {
		t.Fatalf("OpenMap: %v", err)
	}
	if !reopened.MapData.Layers[0].Locked {
		t.Errorf("Locked tras reabrir = false, queria true")
	}

	// Una capa sin bloquear (el caso normal, la inmensa mayoria) no deberia
	// arrastrar un "locked":false explicito en el JSON guardado -- la unica
	// capa de este mapa SI esta bloqueada, asi que lo unico que no deberia
	// aparecer nunca es la forma "false" de la clave.
	mapBytes, err := os.ReadFile(mapPath)
	if err != nil {
		t.Fatalf("leyendo mapa guardado: %v", err)
	}
	if strings.Contains(string(mapBytes), `"locked":false`) {
		t.Errorf("el mapa guardado tiene un locked:false explicito, deberia omitirse: %s", mapBytes)
	}
}

func TestFlippedGidRoundTrip(t *testing.T) {
	dir := t.TempDir()
	tilesetImage := writeTestTileset(t, dir, 2, 2, 32)

	app := NewApp()
	state, err := app.NewMap(mapio.NewMapParams{
		TilesetImagePath: tilesetImage, TileWidth: 32, TileHeight: 32, MapWidth: 2, MapHeight: 2,
	})
	if err != nil {
		t.Fatalf("NewMap: %v", err)
	}

	// Los 3 bits altos de flip horizontal+vertical+diagonal de Tiled, sobre
	// un gid real cualquiera -- Tilesmith no los interpreta del lado de Go
	// (eso es trabajo del canvas en el frontend), asi que lo unico que hace
	// falta confirmar aca es que Save/Open no los toquen ni los trunquen.
	const flipMask = 0x80000000 | 0x40000000 | 0x20000000
	firstGid := state.MapData.TileSets[0].FirstGid
	flippedGid := firstGid | flipMask
	state.MapData.Layers[0].Data[0] = flippedGid

	mapPath := filepath.Join(dir, "mapa.json")
	if _, err := app.SaveMap(mapPath, *state, mapio.Layout{}); err != nil {
		t.Fatalf("SaveMap: %v", err)
	}

	reopened, err := app.OpenMap(mapPath, mapio.Layout{})
	if err != nil {
		t.Fatalf("OpenMap: %v", err)
	}
	if got := reopened.MapData.Layers[0].Data[0]; got != flippedGid {
		t.Errorf("gid con bits de flip tras reabrir = %#x, queria %#x", got, flippedGid)
	}
}

func TestTileCollisionRoundTrip(t *testing.T) {
	dir := t.TempDir()
	tilesetImage := writeTestTileset(t, dir, 2, 2, 32)

	app := NewApp()
	state, err := app.NewMap(mapio.NewMapParams{
		TilesetImagePath: tilesetImage, TileWidth: 32, TileHeight: 32, MapWidth: 2, MapHeight: 2,
	})
	if err != nil {
		t.Fatalf("NewMap: %v", err)
	}

	state.Tilesets[0].Tileset.Tiles = []mapjson.Tile{
		{
			Id: 0,
			ObjectGroup: &mapjson.TileObjectGroup{
				Type:      "objectgroup",
				DrawOrder: "index",
				Objects: []mapjson.Object{
					{Id: 1, X: 4, Y: 4, Width: 24, Height: 24, Visible: true},
					{Id: 2, X: 8, Y: 8, Width: 10, Height: 10, Visible: true, Ellipse: true},
				},
			},
		},
	}

	mapPath := filepath.Join(dir, "mapa.json")
	if _, err := app.SaveMap(mapPath, *state, mapio.Layout{}); err != nil {
		t.Fatalf("SaveMap: %v", err)
	}

	reopened, err := app.OpenMap(mapPath, mapio.Layout{})
	if err != nil {
		t.Fatalf("OpenMap: %v", err)
	}
	tiles := reopened.Tilesets[0].Tileset.Tiles
	if len(tiles) != 1 || tiles[0].ObjectGroup == nil {
		t.Fatalf("ObjectGroup tras reabrir = %+v, queria 1 tile con colision", tiles)
	}
	shapes := tiles[0].ObjectGroup.Objects
	if len(shapes) != 2 {
		t.Fatalf("len(Objects) de la colision tras reabrir = %d, queria 2", len(shapes))
	}
	if shapes[0].Width != 24 || shapes[0].Height != 24 || shapes[0].Ellipse {
		t.Errorf("rectangulo de colision no coincide tras reabrir: %+v", shapes[0])
	}
	if !shapes[1].Ellipse || shapes[1].Width != 10 {
		t.Errorf("elipse de colision no coincide tras reabrir: %+v", shapes[1])
	}
}

func TestWangSetRoundTrip(t *testing.T) {
	dir := t.TempDir()
	tilesetImage := writeTestTileset(t, dir, 2, 2, 32)

	app := NewApp()
	state, err := app.NewMap(mapio.NewMapParams{
		TilesetImagePath: tilesetImage, TileWidth: 32, TileHeight: 32, MapWidth: 2, MapHeight: 2,
	})
	if err != nil {
		t.Fatalf("NewMap: %v", err)
	}

	// Orden real de WangId (confirmado contra libtiled): Top,TopRight,Right,
	// BottomRight,Bottom,BottomLeft,Left,TopLeft. Tilesmith (tipo "corner")
	// solo llena las 4 esquinas (indices impares) y deja los bordes en 0.
	state.Tilesets[0].Tileset.WangSets = []mapjson.WangSet{
		{
			Name: "Terreno", Type: "corner", Tile: -1,
			Colors: []mapjson.WangColor{
				{Name: "Pasto", Color: "#00ff00", Tile: 0, Probability: 1},
				{Name: "Tierra", Color: "#885522", Tile: 1, Probability: 1},
			},
			WangTiles: []mapjson.WangTile{
				{TileId: 0, WangId: [8]int{0, 1, 0, 1, 0, 1, 0, 1}},
				{TileId: 1, WangId: [8]int{0, 2, 0, 1, 0, 1, 0, 2}},
				{TileId: 2, WangId: [8]int{0, 2, 0, 2, 0, 2, 0, 2}},
			},
		},
	}

	mapPath := filepath.Join(dir, "mapa.json")
	if _, err := app.SaveMap(mapPath, *state, mapio.Layout{}); err != nil {
		t.Fatalf("SaveMap: %v", err)
	}

	reopened, err := app.OpenMap(mapPath, mapio.Layout{})
	if err != nil {
		t.Fatalf("OpenMap: %v", err)
	}
	sets := reopened.Tilesets[0].Tileset.WangSets
	if len(sets) != 1 || sets[0].Type != "corner" || len(sets[0].Colors) != 2 {
		t.Fatalf("WangSets tras reabrir = %+v, queria 1 set tipo corner con 2 colores", sets)
	}
	if len(sets[0].WangTiles) != 3 {
		t.Fatalf("len(WangTiles) tras reabrir = %d, queria 3", len(sets[0].WangTiles))
	}
	wantMiddle := [8]int{0, 2, 0, 1, 0, 1, 0, 2}
	if sets[0].WangTiles[1].WangId != wantMiddle {
		t.Errorf("WangTiles[1].WangId tras reabrir = %v, queria %v", sets[0].WangTiles[1].WangId, wantMiddle)
	}
}

// TestTileGroupRoundTrip confirma que TileGroups (el rectangulo de celdas
// contiguas que se puede estampar de una, ver tile-groups.js) sobrevive
// guardar y reabrir el mapa igual que cualquier otro campo del tileset.
func TestTileGroupRoundTrip(t *testing.T) {
	dir := t.TempDir()
	tilesetImage := writeTestTileset(t, dir, 4, 4, 32)

	app := NewApp()
	state, err := app.NewMap(mapio.NewMapParams{
		TilesetImagePath: tilesetImage, TileWidth: 32, TileHeight: 32, MapWidth: 4, MapHeight: 4,
	})
	if err != nil {
		t.Fatalf("NewMap: %v", err)
	}

	state.Tilesets[0].Tileset.TileGroups = []mapjson.TileGroup{
		{Id: 1, Name: "Casa", Tile: 1, Width: 2, Height: 2, Collision: []mapjson.Shape{
			{X: 1, Y: 2, Width: 3, Height: 4},
		}},
	}
	state.Tilesets[0].Tileset.NextTileGroupId = 2

	mapPath := filepath.Join(dir, "mapa.json")
	if _, err := app.SaveMap(mapPath, *state, mapio.Layout{}); err != nil {
		t.Fatalf("SaveMap: %v", err)
	}

	reopened, err := app.OpenMap(mapPath, mapio.Layout{})
	if err != nil {
		t.Fatalf("OpenMap: %v", err)
	}
	groups := reopened.Tilesets[0].Tileset.TileGroups
	want := []mapjson.TileGroup{
		{Id: 1, Name: "Casa", Tile: 1, Width: 2, Height: 2, Collision: []mapjson.Shape{
			{X: 1, Y: 2, Width: 3, Height: 4},
		}},
	}
	if len(groups) != 1 || !reflect.DeepEqual(groups[0], want[0]) {
		t.Fatalf("TileGroups tras reabrir = %+v, queria %+v", groups, want)
	}
	if got := reopened.Tilesets[0].Tileset.NextTileGroupId; got != 2 {
		t.Fatalf("NextTileGroupId tras reabrir = %d, queria 2", got)
	}
}
