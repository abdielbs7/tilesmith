package backend

import (
	"encoding/json"
	"os"
	"path/filepath"
)

// Settings son las preferencias del usuario para Tilesmith (idioma, tema):
// no tienen nada que ver con un mapa en particular, por eso se guardan
// aparte (en la carpeta de configuracion del sistema operativo) y no junto a
// los archivos de un mapa.
type Settings struct {
	Language string `json:"language"`
	Dark     bool   `json:"dark"`
	Accent   string `json:"accent"`
}

// defaultSettings son los valores con los que arranca Tilesmith la primera
// vez, antes de que el usuario haya guardado nada.
func defaultSettings() Settings {
	return Settings{Language: "en", Dark: false, Accent: "emerald"}
}

// settingsPath arma la ruta del archivo de preferencias dentro de la carpeta
// de configuracion del sistema operativo (~/.config en Linux, %AppData% en
// Windows, ~/Library/Application Support en macOS), separado de los mapas
// del usuario.
func settingsPath() (string, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "tilesmith", "settings.json"), nil
}

// LoadSettings devuelve las preferencias guardadas, o los defaults si
// todavia no se guardo nada: no es un error, es el estado normal la primera
// vez que corre la app.
func (a *App) LoadSettings() (Settings, error) {
	path, err := settingsPath()
	if err != nil {
		return defaultSettings(), err
	}

	data, err := os.ReadFile(path)
	if os.IsNotExist(err) {
		return defaultSettings(), nil
	}
	if err != nil {
		return defaultSettings(), err
	}

	var s Settings
	if err := json.Unmarshal(data, &s); err != nil {
		return defaultSettings(), err
	}
	return s, nil
}

// SaveSettings persiste las preferencias del usuario, creando la carpeta de
// configuracion si todavia no existe.
func (a *App) SaveSettings(s Settings) error {
	path, err := settingsPath()
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}

	data, err := json.MarshalIndent(s, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(path, data, 0o644)
}
