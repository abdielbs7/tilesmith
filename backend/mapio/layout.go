package mapio

import "path/filepath"

// Layout dice, al guardar, en que subcarpetas poner los tilesets y las
// imagenes nuevas en vez de dejarlos todos planos al lado del mapa.
// ProjectRoot vacio (mapa suelto, sin proyecto) reproduce el comportamiento
// de siempre: tilesets e imagenes van al lado del propio archivo de mapa.
type Layout struct {
	ProjectRoot string `json:"projectRoot"`
	TilesetsDir string `json:"tilesetsDir"`
	ImagesDir   string `json:"imagesDir"`
}

// resolveDirs calcula, a partir de este layout y la carpeta del archivo de
// mapa, la carpeta donde van los .json de tileset y la carpeta base donde
// van sus imagenes. Sin proyecto (ProjectRoot vacio), ambas son la carpeta
// del mapa, como siempre. La reusan SaveMap, RenameTileset y OpenMap (para
// derivar ImageSubdir al reabrir).
func (l Layout) resolveDirs(mapDir string) (tilesetsRoot, imagesRoot string) {
	if l.ProjectRoot == "" {
		return mapDir, mapDir
	}
	return filepath.Join(l.ProjectRoot, l.TilesetsDir), filepath.Join(l.ProjectRoot, l.ImagesDir)
}

// imageSubdirOf calcula, dada la ruta absoluta de una imagen y la carpeta de
// imagenes del proyecto, la subcarpeta relativa donde vive (o "" si
// imagesRoot esta vacio -- mapa sin proyecto -- o la imagen vive directo en
// su raiz).
func imageSubdirOf(imagePath, imagesRoot string) string {
	if imagesRoot == "" {
		return ""
	}
	rel, err := filepath.Rel(imagesRoot, filepath.Dir(imagePath))
	if err != nil || rel == "." {
		return ""
	}
	return filepath.ToSlash(rel)
}
