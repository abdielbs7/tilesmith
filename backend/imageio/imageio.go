// Package imageio lee/escribe imagenes de tileset como el resto del backend
// las necesita: solo el tamano (sin decodificar el archivo entero) y como
// data URL de ida y vuelta, para pasarlas al frontend o volver a guardarlas
// en disco.
package imageio

import (
	"encoding/base64"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"os"
	"path/filepath"
	"strings"
)

// Dimensions lee solo el encabezado de la imagen (sin decodificarla entera)
// para obtener su ancho y alto en pixeles.
func Dimensions(path string) (width, height int, err error) {
	f, err := os.Open(path)
	if err != nil {
		return 0, 0, err
	}
	defer f.Close()

	cfg, _, err := image.DecodeConfig(f)
	if err != nil {
		return 0, 0, fmt.Errorf("couldn't read image %q: %w", path, err)
	}
	return cfg.Width, cfg.Height, nil
}

func mimeTypeFor(path string) string {
	switch strings.ToLower(filepath.Ext(path)) {
	case ".jpg", ".jpeg":
		return "image/jpeg"
	case ".gif":
		return "image/gif"
	default:
		return "image/png"
	}
}

// AsDataURL lee una imagen de disco y la devuelve como data URL
// (data:<mime>;base64,<...>), lista para usar como src en el frontend.
func AsDataURL(path string) (string, error) {
	bytes, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	encoded := base64.StdEncoding.EncodeToString(bytes)
	return fmt.Sprintf("data:%s;base64,%s", mimeTypeFor(path), encoded), nil
}

// WriteDataURL hace lo inverso: decodifica un data URL y escribe su
// contenido en disco.
func WriteDataURL(dataURL, destPath string) error {
	_, b64, found := strings.Cut(dataURL, ",")
	if !found {
		return fmt.Errorf("unexpected data URL format")
	}
	bytes, err := base64.StdEncoding.DecodeString(b64)
	if err != nil {
		return fmt.Errorf("couldn't decode image: %w", err)
	}
	return os.WriteFile(destPath, bytes, 0o644)
}
