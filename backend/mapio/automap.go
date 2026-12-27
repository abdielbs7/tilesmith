package mapio

import (
	"fmt"

	"tilesmith/backend/automap"
	"tilesmith/backend/mapjson"
)

// ApplyAutoMapParams son los datos para correr un mapa de reglas de
// auto-mapeo sobre el mapa que se esta editando.
type ApplyAutoMapParams struct {
	MapData     mapjson.Map       `json:"mapData"`
	Tilesets    []mapjson.Tileset `json:"tilesets"`
	RuleMapPath string            `json:"ruleMapPath"`
}

// AutoMapResult es el mapa resultante de aplicar un mapa de reglas, mas
// cuantas veces matcheo alguna regla (0 = no cambio nada).
type AutoMapResult struct {
	MapData      mapjson.Map `json:"mapData"`
	RulesApplied int         `json:"rulesApplied"`
}

// ApplyAutoMap lee un mapa de reglas de disco y lo aplica sobre el mapa que
// se esta editando. El mapa de reglas tiene que usar el mismo archivo de
// imagen y tamano de tile que ALGUNO de los tilesets del mapa actual (con
// varios tilesets por mapa, ya no alcanza con mirar siempre el primero): asi
// los gid de uno tienen sentido en el otro.
func ApplyAutoMap(params ApplyAutoMapParams) (*AutoMapResult, error) {
	if len(params.MapData.TileSets) == 0 {
		return nil, fmt.Errorf("map doesn't reference any tileset")
	}

	ruleMap, ruleTilesets, err := loadMapAndTilesets(params.RuleMapPath)
	if err != nil {
		return nil, fmt.Errorf("couldn't read rule map: %w", err)
	}
	ruleTileset := ruleTilesets[0]

	matchIndex := -1
	for i, ts := range params.Tilesets {
		if ts.Image == ruleTileset.Image && ts.TileWidth == ruleTileset.TileWidth && ts.TileHeight == ruleTileset.TileHeight {
			matchIndex = i
			break
		}
	}
	if matchIndex == -1 {
		return nil, fmt.Errorf("no tileset in the map matches the rule map's (it has to be the same image)")
	}

	target := params.MapData
	applied, err := automap.Apply(&target, target.TileSets[matchIndex].FirstGid, &ruleMap, ruleMap.TileSets[0].FirstGid)
	if err != nil {
		return nil, err
	}

	return &AutoMapResult{MapData: target, RulesApplied: applied}, nil
}
