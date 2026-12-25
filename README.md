# Tilesmith

Cross-platform tile map editor, written in Go. Backend/shell with [Wails](https://wails.io/), interface in Vue 3 + PrimeVue.

![Tilesmith screenshot](docs/screenshot.png)

## What this is

Tilesmith is an independent, from-scratch reimplementation of a [Tiled](https://www.mapeditor.org/)-style tile map editor. It is not a line-by-line port of Tiled's source code (which is C++/Qt, with a UI architecture very different from Wails+Vue) — that wouldn't be a viable or reasonable starting point.

What we do take from Tiled as a reference:

- **The file format** (maps and tilesets in JSON: `tiledversion`, `firstgid`, `compressionlevel`, `nextlayerid`, `nextobjectid`, `renderorder`, etc.) as a compatibility target, so maps can be opened/saved interchangeably with Tiled.
- **The feature set** of the current stable release, **Tiled 1.12.2** (May 27, 2026, 1.12 branch started in March 2026 with "Oblique" map orientation support), as a scope reference — not as code to translate.

This is already partially proven out: the sibling project [`rpg-go`](../rpg-go) consumes this same Tiled JSON format in its `mapjson` package, so the compatibility target doesn't start from zero.

## Stack

- **Backend / desktop shell**: Go + [Wails](https://wails.io/) (no Electron, no Dart/Flutter)
- **Frontend**: Vue 3 + Vite
- **UI**: [PrimeVue](https://primevue.org/) (own-theme mode, no Tailwind) + PrimeIcons

## Credits

This project is inspired by [Tiled](https://www.mapeditor.org/) ([repository](https://github.com/mapeditor/tiled)), created by Thorbjørn Lindeijer and contributors.

- The Tiled application is distributed under **GPLv2**.
- The `libtiled` library is distributed under **BSD**.

Tilesmith does not copy Tiled's source code: it's its own implementation in Go/Vue aiming for format and feature compatibility. **Tilesmith is not an official Tiled project and is not affiliated with or endorsed by its team.**
