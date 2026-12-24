package automap

import (
	"testing"

	"tilesmith/backend/mapjson"
)

// tileLayer arma una capa de tiles minima, del tamano exacto de data.
func tileLayer(name string, width, height int, data []int) mapjson.Layer {
	return mapjson.Layer{
		Data: data, Width: width, Height: height,
		Opacity: 1, Name: name, Type: "tilelayer", Visible: true,
	}
}

func miniMap(width, height, firstGid int, layers ...mapjson.Layer) mapjson.Map {
	return mapjson.Map{
		Width: width, Height: height,
		NextLayerId: len(layers) + 1,
		Layers:      layers,
		TileSets:    []mapjson.TilesetRef{{FirstGid: firstGid}},
	}
}

func layerByName(m *mapjson.Map, name string) *mapjson.Layer {
	for i := range m.Layers {
		if m.Layers[i].Name == name {
			return &m.Layers[i]
		}
	}
	return nil
}

func TestApplyStampsWildcardRule(t *testing.T) {
	// Regla de 3 celdas: A _ A -> _ B _ (B solo en el medio, A es "lo que
	// sea que ya este ahi" no importa, 0 = comodin).
	const A, B = 1, 2
	ruleMap := miniMap(3, 1, 1,
		tileLayer("input_Ground", 3, 1, []int{A, 0, A}),
		tileLayer("output_Ground", 3, 1, []int{0, B, 0}),
	)
	target := miniMap(5, 1, 1, tileLayer("Ground", 5, 1, []int{A, A, A, A, A}))

	applied, err := Apply(&target, 1, &ruleMap, 1)
	if err != nil {
		t.Fatalf("Apply: %v", err)
	}
	if applied != 3 {
		t.Fatalf("applied = %d, queria 3 (col 0, 1 y 2 matchean)", applied)
	}

	got := layerByName(&target, "Ground").Data
	want := []int{A, B, B, B, A}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("Ground[%d] = %d, queria %d (resultado = %v)", i, got[i], want[i], got)
		}
	}
}

func TestApplyInputNotBlocksMatch(t *testing.T) {
	const A, C = 1, 2
	ruleMap := miniMap(2, 1, 1,
		tileLayer("input_Ground", 2, 1, []int{A, 0}),
		tileLayer("inputnot_Ground", 2, 1, []int{0, C}),
		tileLayer("output_Ground", 2, 1, []int{0, 9}),
	)

	// Con C en la posicion que prohibe inputnot, no deberia matchear en
	// ningun lado (col 0 lo bloquea inputnot, col 1 ya falla el input).
	blocked := miniMap(3, 1, 1, tileLayer("Ground", 3, 1, []int{A, C, A}))
	if applied, err := Apply(&blocked, 1, &ruleMap, 1); err != nil {
		t.Fatalf("Apply (blocked): %v", err)
	} else if applied != 0 {
		t.Errorf("applied = %d, queria 0: inputnot deberia haber bloqueado el unico lugar donde el input matchea", applied)
	}

	// La misma regla, sin C en esa posicion, si deberia matchear en col 0.
	const D = 3
	allowed := miniMap(3, 1, 1, tileLayer("Ground", 3, 1, []int{A, D, A}))
	applied, err := Apply(&allowed, 1, &ruleMap, 1)
	if err != nil {
		t.Fatalf("Apply (allowed): %v", err)
	}
	if applied != 1 {
		t.Fatalf("applied = %d, queria 1", applied)
	}
}

func TestApplyMultipleRulesAndCreatesOutputLayer(t *testing.T) {
	const A, A2, B, C = 1, 2, 3, 4
	// Dos reglas separadas (sin tocarse) en el mismo mapa de reglas.
	ruleMap := miniMap(5, 1, 1,
		tileLayer("input_Ground", 5, 1, []int{A, 0, 0, 0, A2}),
		tileLayer("output_Nuevo", 5, 1, []int{B, 0, 0, 0, C}),
	)
	// El mapa destino no tiene ninguna capa "Nuevo" todavia.
	target := miniMap(3, 1, 1, tileLayer("Ground", 3, 1, []int{A, A2, A}))

	applied, err := Apply(&target, 1, &ruleMap, 1)
	if err != nil {
		t.Fatalf("Apply: %v", err)
	}
	if applied != 3 {
		t.Fatalf("applied = %d, queria 3 (regla A en col 0 y 2, regla A2 en col 1)", applied)
	}

	nuevo := layerByName(&target, "Nuevo")
	if nuevo == nil {
		t.Fatal("la capa de salida 'Nuevo' no se creo")
	}
	want := []int{B, C, B}
	for i := range want {
		if nuevo.Data[i] != want[i] {
			t.Errorf("Nuevo[%d] = %d, queria %d (resultado = %v)", i, nuevo.Data[i], want[i], nuevo.Data)
		}
	}
	if len(target.Layers) != 2 {
		t.Errorf("len(Layers) = %d, queria 2 (Ground + Nuevo)", len(target.Layers))
	}
}

func TestApplyTranslatesGidsAcrossDifferentFirstGid(t *testing.T) {
	// El mapa de reglas y el destino usan el mismo tileset (misma imagen),
	// pero firstgid distinto: tile local 2 es gid 3 en uno y gid 12 en el
	// otro. Tienen que seguir matcheando igual.
	const localId = 2
	const ruleFirstGid, targetFirstGid = 1, 10
	ruleGid := ruleFirstGid + localId
	targetGid := targetFirstGid + localId

	ruleMap := miniMap(1, 1, ruleFirstGid,
		tileLayer("input_Ground", 1, 1, []int{ruleGid}),
		tileLayer("output_Ground", 1, 1, []int{ruleGid}),
	)
	target := miniMap(1, 1, targetFirstGid, tileLayer("Ground", 1, 1, []int{targetGid}))

	applied, err := Apply(&target, targetFirstGid, &ruleMap, ruleFirstGid)
	if err != nil {
		t.Fatalf("Apply: %v", err)
	}
	if applied != 1 {
		t.Fatalf("applied = %d, queria 1: el mismo tile local con firstgid distinto deberia matchear", applied)
	}
	if got := layerByName(&target, "Ground").Data[0]; got != targetGid {
		t.Errorf("Ground[0] = %d, queria %d (el gid escrito tiene que estar en el espacio de gids del destino)", got, targetGid)
	}
}

func TestApplyNoMatchLeavesTargetUnchanged(t *testing.T) {
	const A, Z, B = 1, 2, 3
	ruleMap := miniMap(1, 1, 1,
		tileLayer("input_Ground", 1, 1, []int{A}),
		tileLayer("output_Ground", 1, 1, []int{B}),
	)
	target := miniMap(2, 1, 1, tileLayer("Ground", 2, 1, []int{Z, Z}))

	applied, err := Apply(&target, 1, &ruleMap, 1)
	if err != nil {
		t.Fatalf("Apply: %v", err)
	}
	if applied != 0 {
		t.Fatalf("applied = %d, queria 0", applied)
	}
	want := []int{Z, Z}
	got := layerByName(&target, "Ground").Data
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("Ground[%d] cambio a %d sin que matcheara ninguna regla", i, got[i])
		}
	}
}

func TestApplyRejectsRuleMapWithoutInputOrOutput(t *testing.T) {
	target := miniMap(2, 1, 1, tileLayer("Ground", 2, 1, []int{1, 1}))

	noInput := miniMap(1, 1, 1, tileLayer("output_Ground", 1, 1, []int{1}))
	if _, err := Apply(&target, 1, &noInput, 1); err == nil {
		t.Error("se esperaba un error con un mapa de reglas sin ninguna capa input/inputnot")
	}

	noOutput := miniMap(1, 1, 1, tileLayer("input_Ground", 1, 1, []int{1}))
	if _, err := Apply(&target, 1, &noOutput, 1); err == nil {
		t.Error("se esperaba un error con un mapa de reglas sin ninguna capa output")
	}
}
