# Tilesmith

Cross-platform tile map editor, written in Go. Backend/shell with [Wails](https://wails.io/), interface in Vue 3 + PrimeVue.

![Tilesmith screenshot](docs/screenshot.png)

## What this is

Tilesmith is a standalone tile map editor: paint layers, manage tilesets, delete and reorganize them with full undo, group maps and assets into projects, all from a native desktop app.

Its map/tileset JSON format is compatible with [Tiled](https://www.mapeditor.org/)'s (`tiledversion`, `firstgid`, `compressionlevel`, `nextlayerid`, `nextobjectid`, `renderorder`, etc.), so files are interchangeable with it and with other tools that read the same format — the sibling project [`rpg-go`](../rpg-go) already consumes it via its `mapjson` package. Past that interop boundary, Tilesmith's own feature set, editor behavior and UI are its own: an independent implementation in Go/Vue, not a port of anything.

## Stack

- **Backend / desktop shell**: Go + [Wails](https://wails.io/) (no Electron, no Dart/Flutter)
- **Frontend**: Vue 3 + Vite
- **UI**: [PrimeVue](https://primevue.org/) (own-theme mode, no Tailwind) + PrimeIcons

## License

[AGPL-3.0](LICENSE). Anyone can use, study and modify Tilesmith freely — including running a service built on it — but a distributed or publicly-served modified version must stay under the same license and keep its source available: it can't be forked into a closed, proprietary product.

Tilesmith is not affiliated with or endorsed by the Tiled project.
