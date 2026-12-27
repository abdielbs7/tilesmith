# Tilesmith

Cross-platform tile map editor, written in Go. Backend/shell with [Wails](https://wails.io/), interface in Vue 3 + PrimeVue.

![Tilesmith screenshot](docs/example-map.png)

## What this is

Tilesmith is a standalone tile map editor: paint layers, manage tilesets, delete and reorganize them with full undo, group maps and assets into projects, all from a native desktop app.

Its map/tileset JSON format is compatible with [Tiled](https://www.mapeditor.org/)'s (`tiledversion`, `firstgid`, `compressionlevel`, `nextlayerid`, `nextobjectid`, `renderorder`, etc.), so files are interchangeable with it and with other tools that read the same format — the sibling project [`rpg-go`](../rpg-go) already consumes it via its `mapjson` package. Past that interop boundary, Tilesmith's own feature set, editor behavior and UI are its own: an independent implementation in Go/Vue, not a port of anything.

## What you can do

**Layers and the objects inside them.** Tile and object layers reorder, lock and toggle visibility independently; each object layer expands in the Capas tree to show its own objects, selectable and draggable between layers.

![Layers panel with per-layer visibility toggles and a two-level tree of layers and objects](docs/layers.png)

![An object layer expanded, with its individual stamped objects outlined and selectable](docs/layer-show-object.png)

**Three ways to attach collision**, each covering a different case: per-tile (shared by every cell painted with that tile), a free-standing map layer for invisible walls that aren't any object, and per-object for anything that should carry its own hitbox wherever it moves. All three draw live on the map canvas with "Ver colisiones", no separate preview needed.

![Collision shapes drawn live over tiles and objects on the map](docs/show-layers-object-collision.png)

**Tile groups** stamp a whole multi-tile block (a house, a crate pile) in one click. Their collision shape is a live reference back to the group's template, not a copy: edit it once and every copy already stamped on the map updates together.

![Editing a tile group's collision shape, shared live by every stamped copy](docs/edit-collision-object.png)

## Stack

- **Backend / desktop shell**: Go + [Wails](https://wails.io/) (no Electron, no Dart/Flutter)
- **Frontend**: Vue 3 + Vite
- **UI**: [PrimeVue](https://primevue.org/) (own-theme mode, no Tailwind) + PrimeIcons

## License

[AGPL-3.0](LICENSE). Anyone can use, study and modify Tilesmith freely — including running a service built on it — but a distributed or publicly-served modified version must stay under the same license and keep its source available: it can't be forked into a closed, proprietary product.

Tilesmith is not affiliated with or endorsed by the Tiled project.
