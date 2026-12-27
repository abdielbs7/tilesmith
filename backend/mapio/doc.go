// Package mapio lee y escribe en disco los mapas de Tilesmith y sus
// tilesets (archivos JSON compatibles con Tiled, mas las imagenes que
// referencian), y arma el EditorState que el frontend necesita para
// editarlos: construir un mapa/tileset nuevo (newmap.go), abrirlo
// (openmap.go), guardarlo (savemap.go), borrar o renombrar los archivos de
// un tileset (tileset_files.go), y aplicarle un mapa de reglas de
// auto-mapeo (automap.go). layout.go resuelve donde van esos archivos
// cuando el mapa pertenece a un proyecto.
package mapio
