package backend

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

// imageDimensions lee solo el encabezado de la imagen (sin decodificarla
// entera) para obtener su ancho y alto en píxeles.
func imageDimensions(path string) (width, height int, err error) {
	f, err := os.Open(path)
	if err != nil {
		return 0, 0, err
	}
	defer f.Close()

	cfg, _, err := image.DecodeConfig(f)
	if err != nil {
		return 0, 0, fmt.Errorf("no se pudo leer la imagen %q: %w", path, err)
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

// imageAsDataURL lee una imagen de disco y la devuelve como data URL
// (data:<mime>;base64,<...>), lista para usar como src en el frontend.
func imageAsDataURL(path string) (string, error) {
	bytes, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	encoded := base64.StdEncoding.EncodeToString(bytes)
	return fmt.Sprintf("data:%s;base64,%s", mimeTypeFor(path), encoded), nil
}

// writeDataURL hace lo inverso: decodifica un data URL y escribe su
// contenido en disco.
func writeDataURL(dataURL, destPath string) error {
	_, b64, found := strings.Cut(dataURL, ",")
	if !found {
		return fmt.Errorf("data URL con formato inesperado")
	}
	bytes, err := base64.StdEncoding.DecodeString(b64)
	if err != nil {
		return fmt.Errorf("no se pudo decodificar la imagen: %w", err)
	}
	return os.WriteFile(destPath, bytes, 0o644)
}
