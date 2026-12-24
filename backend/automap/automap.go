// Package automap implementa un subconjunto del auto-mapeo de Tiled: buscar
// un patrón en un mapa y estampar otro patrón donde matchea.
//
// Un "mapa de reglas" es un mapa común (el mismo mapjson.Map que cualquier
// mapa de Tilesmith/Tiled), con capas de tiles nombradas según la
// convención de Tiled:
//
//   - "input_<capa>":    lo que tiene que HABER en la capa <capa> del mapa
//     destino. Una celda vacía (gid 0) no restringe nada ahí.
//   - "inputnot_<capa>": lo que NO puede haber en la capa <capa> del mapa
//     destino. Una celda vacía tampoco restringe nada.
//   - "output_<capa>":   lo que se estampa en la capa <capa> del mapa
//     destino cuando la regla matchea. Una celda vacía deja esa posición
//     del destino sin tocar (no borra nada).
//
// Cada grupo de celdas no vacías conectadas (8 direcciones) entre todas las
// capas input/inputnot/output de un mapa de reglas es una regla distinta,
// así que un solo mapa de reglas puede traer varias reglas separadas por
// espacio vacío entre ellas.
//
// Esto es un subconjunto deliberado del auto-mapeo real de Tiled. No
// soporta (todavía): grupos de entrada alternativos (input1_X/input2_X),
// salidas aleatorias/con peso (output1_X/output2_X + Probability), los
// tiles especiales de matching (Empty/Ignore/NonEmpty/Other/Negate),
// StrictEmpty, coincidencia con flips/rotaciones, capas de objetos como
// salida, rules.txt encadenando varios mapas de reglas, ni las opciones de
// rule_options (ModX/ModY/Probability/Disabled/IgnoreLock). Lo que sí hace
// (un único input/inputnot/output por capa destino, con 0 = comodín, en
// capas de tiles) cubre el caso de uso más común: "donde el mapa se vea
// así, reemplazalo por esto otro".
package automap

import (
	"fmt"
	"sort"
	"strings"

	"tilesmith/backend/mapjson"
)

const (
	prefixInput    = "input_"
	prefixInputNot = "inputnot_"
	prefixOutput   = "output_"
)

// rule es una regla ya recortada de su mapa de reglas: un rectángulo de
// ancho x alto, con para cada capa destino que toca (por nombre) una
// grilla de valores normalizados (ver normalize): 0 = sin restricción /
// sin tocar, cualquier otro valor = ese tile local + 1.
type rule struct {
	width, height int
	input         map[string][]int
	inputNot      map[string][]int
	output        map[string][]int
}

// match es una regla que matcheó en una posición concreta del mapa destino
// (esquina superior izquierda del rectángulo de la regla).
type match struct {
	rule     *rule
	row, col int
}

// Apply busca en target todas las posiciones donde matchea alguna regla del
// mapa de reglas ruleMap, y estampa sus salidas. target se modifica in
// place. Devuelve cuántas veces matcheó alguna regla (0 = no se tocó nada).
// targetFirstGid y ruleFirstGid son el firstgid del (único) tileset de cada
// mapa; hace falta para traducir gids entre los dos, que pueden no
// coincidir aunque usen la misma imagen de tileset.
func Apply(target *mapjson.Map, targetFirstGid int, ruleMap *mapjson.Map, ruleFirstGid int) (int, error) {
	inputLayers := roleLayers(ruleMap, prefixInput)
	inputNotLayers := roleLayers(ruleMap, prefixInputNot)
	outputLayers := roleLayers(ruleMap, prefixOutput)

	if len(inputLayers) == 0 && len(inputNotLayers) == 0 {
		return 0, fmt.Errorf(`el mapa de reglas no tiene ninguna capa de tiles "input_<capa>" o "inputnot_<capa>"`)
	}
	if len(outputLayers) == 0 {
		return 0, fmt.Errorf(`el mapa de reglas no tiene ninguna capa de tiles "output_<capa>"`)
	}

	mask := make([]bool, ruleMap.Width*ruleMap.Height)
	mark := func(layers map[string][]int) {
		for _, data := range layers {
			for i, gid := range data {
				if gid&0x1fffffff != 0 {
					mask[i] = true
				}
			}
		}
	}
	mark(inputLayers)
	mark(inputNotLayers)
	mark(outputLayers)

	regions := connectedRegions(ruleMap.Width, ruleMap.Height, mask)
	if len(regions) == 0 {
		return 0, fmt.Errorf("el mapa de reglas no tiene ninguna celda con contenido en sus capas input/inputnot/output")
	}

	rules := make([]rule, len(regions))
	for i, region := range regions {
		rules[i] = buildRule(ruleMap, ruleFirstGid, region, inputLayers, inputNotLayers, outputLayers)
	}

	var matches []match
	for i := range rules {
		r := &rules[i]
		if r.width > target.Width || r.height > target.Height {
			continue
		}
		for row := 0; row <= target.Height-r.height; row++ {
			for col := 0; col <= target.Width-r.width; col++ {
				if matchesAt(r, target, targetFirstGid, col, row) {
					matches = append(matches, match{rule: r, row: row, col: col})
				}
			}
		}
	}

	// Orden de aplicación de Tiled por defecto: de arriba hacia abajo, y
	// de izquierda a derecha dentro de cada fila.
	sort.Slice(matches, func(i, j int) bool {
		if matches[i].row != matches[j].row {
			return matches[i].row < matches[j].row
		}
		return matches[i].col < matches[j].col
	})

	for _, m := range matches {
		applyMatch(target, targetFirstGid, m)
	}

	return len(matches), nil
}

// roleLayers junta las capas de tiles de m cuyo nombre empieza con prefix,
// indexadas por el nombre de la capa destino (lo que sigue al prefijo). Si
// hay más de una con el mismo nombre, gana la de más abajo (el índice más
// bajo en Layers), como en Tiled.
func roleLayers(m *mapjson.Map, prefix string) map[string][]int {
	layers := map[string][]int{}
	for i := range m.Layers {
		l := &m.Layers[i]
		if l.Type != "tilelayer" || !strings.HasPrefix(l.Name, prefix) {
			continue
		}
		name := strings.TrimPrefix(l.Name, prefix)
		if name == "" {
			continue
		}
		if _, exists := layers[name]; !exists {
			layers[name] = l.Data
		}
	}
	return layers
}

// connectedRegions encuentra los grupos de celdas en mask conectadas en 8
// direcciones, y devuelve el rectángulo [minX, minY, maxX, maxY] de cada
// grupo.
func connectedRegions(width, height int, mask []bool) [][4]int {
	visited := make([]bool, len(mask))
	var regions [][4]int
	deltas := [8][2]int{{-1, -1}, {0, -1}, {1, -1}, {-1, 0}, {1, 0}, {-1, 1}, {0, 1}, {1, 1}}

	for start := 0; start < len(mask); start++ {
		if !mask[start] || visited[start] {
			continue
		}
		minX, minY, maxX, maxY := width, height, -1, -1
		stack := []int{start}
		visited[start] = true
		for len(stack) > 0 {
			idx := stack[len(stack)-1]
			stack = stack[:len(stack)-1]
			x, y := idx%width, idx/width
			if x < minX {
				minX = x
			}
			if x > maxX {
				maxX = x
			}
			if y < minY {
				minY = y
			}
			if y > maxY {
				maxY = y
			}
			for _, d := range deltas {
				nx, ny := x+d[0], y+d[1]
				if nx < 0 || ny < 0 || nx >= width || ny >= height {
					continue
				}
				nIdx := ny*width + nx
				if mask[nIdx] && !visited[nIdx] {
					visited[nIdx] = true
					stack = append(stack, nIdx)
				}
			}
		}
		regions = append(regions, [4]int{minX, minY, maxX, maxY})
	}
	return regions
}

// buildRule recorta de cada capa de ruleMap el rectángulo de region,
// normalizando sus gids (ver normalize).
func buildRule(ruleMap *mapjson.Map, firstGid int, region [4]int, inputLayers, inputNotLayers, outputLayers map[string][]int) rule {
	minX, minY, maxX, maxY := region[0], region[1], region[2], region[3]
	width, height := maxX-minX+1, maxY-minY+1

	r := rule{width: width, height: height, input: map[string][]int{}, inputNot: map[string][]int{}, output: map[string][]int{}}
	extract := func(src map[string][]int, dst map[string][]int) {
		for name, data := range src {
			grid := make([]int, width*height)
			for y := 0; y < height; y++ {
				for x := 0; x < width; x++ {
					grid[y*width+x] = normalize(data[(minY+y)*ruleMap.Width+(minX+x)], firstGid)
				}
			}
			dst[name] = grid
		}
	}
	extract(inputLayers, r.input)
	extract(inputNotLayers, r.inputNot)
	extract(outputLayers, r.output)
	return r
}

// matchesAt confirma si r matchea en target con su esquina superior
// izquierda en (col, row).
func matchesAt(r *rule, target *mapjson.Map, targetFirstGid, col, row int) bool {
	satisfies := func(grids map[string][]int, forbid bool) bool {
		for name, grid := range grids {
			layer := findTileLayer(target, name)
			for dy := 0; dy < r.height; dy++ {
				for dx := 0; dx < r.width; dx++ {
					want := grid[dy*r.width+dx]
					if want == 0 {
						continue
					}
					got := 0
					if layer != nil {
						got = normalize(layer.Data[(row+dy)*target.Width+(col+dx)], targetFirstGid)
					}
					if forbid == (got == want) {
						return false
					}
				}
			}
		}
		return true
	}
	return satisfies(r.input, false) && satisfies(r.inputNot, true)
}

// applyMatch estampa las capas de salida de m.rule sobre target, creando
// cualquier capa destino que todavía no exista (como hace Tiled).
func applyMatch(target *mapjson.Map, targetFirstGid int, m match) {
	for name, grid := range m.rule.output {
		layer := findTileLayer(target, name)
		if layer == nil {
			target.Layers = append(target.Layers, mapjson.Layer{
				Data:    make([]int, target.Width*target.Height),
				Width:   target.Width,
				Height:  target.Height,
				Id:      target.NextLayerId,
				Opacity: 1,
				Name:    name,
				Type:    "tilelayer",
				Visible: true,
			})
			target.NextLayerId++
			layer = &target.Layers[len(target.Layers)-1]
		}
		for dy := 0; dy < m.rule.height; dy++ {
			for dx := 0; dx < m.rule.width; dx++ {
				norm := grid[dy*m.rule.width+dx]
				if norm == 0 {
					continue
				}
				layer.Data[(m.row+dy)*target.Width+(m.col+dx)] = denormalize(norm, targetFirstGid)
			}
		}
	}
}

func findTileLayer(m *mapjson.Map, name string) *mapjson.Layer {
	for i := range m.Layers {
		if m.Layers[i].Type == "tilelayer" && m.Layers[i].Name == name {
			return &m.Layers[i]
		}
	}
	return nil
}

// normalize pasa un gid (posiblemente con bits de flip, que se ignoran) al
// espacio de "tile local más 1" de su tileset: 0 sigue siendo "vacío", y el
// tile local N (el que tiene gid firstGid+N) pasa a valer N+1. Así un mapa
// de reglas y el mapa destino pueden tener firstgid distintos (cada uno usa
// el suyo) y los valores siguen siendo comparables entre sí, siempre que
// ambos usen la misma imagen de tileset.
func normalize(gid, firstGid int) int {
	g := gid & 0x1fffffff
	if g == 0 {
		return 0
	}
	return g - firstGid + 1
}

// denormalize es la inversa de normalize, para escribir en el mapa destino.
func denormalize(norm, firstGid int) int {
	if norm == 0 {
		return 0
	}
	return norm - 1 + firstGid
}
