# Tilesmith

Editor de mapas de tiles multiplataforma, escrito en Go. Backend/shell con [Wails](https://wails.io/), interfaz en Vue 3 + PrimeVue.

## Qué es esto

Tilesmith es una reimplementación independiente, desde cero, de un editor de mapas de tiles al estilo [Tiled](https://www.mapeditor.org/). No es un port línea por línea del código fuente de Tiled (que es C++/Qt, con una arquitectura de UI muy distinta a Wails+Vue) — eso no sería ni viable ni razonable como punto de partida.

Lo que sí tomamos de Tiled como referencia:

- **El formato de archivo** (mapas y tilesets en JSON: `tiledversion`, `firstgid`, `compressionlevel`, `nextlayerid`, `nextobjectid`, `renderorder`, etc.) como objetivo de compatibilidad, para poder abrir/guardar mapas intercambiables con Tiled.
- **El set de funcionalidades** de la versión estable actual, **Tiled 1.12.2** (27 de mayo de 2026, rama 1.12 iniciada en marzo de 2026 con soporte de orientación de mapa "Oblique"), como referencia de alcance — no como código a traducir.

Esto ya está parcialmente probado: el proyecto hermano [`rpg-go`](../rpg-go) consume este mismo formato JSON de Tiled en su paquete `mapjson`, así que el objetivo de compatibilidad no parte de cero.

## Stack

- **Backend / shell de escritorio**: Go + [Wails](https://wails.io/) (sin Electron, sin Dart/Flutter)
- **Frontend**: Vue 3 + Vite
- **UI**: [PrimeVue](https://primevue.org/) (modo con tema propio, sin Tailwind) + PrimeIcons

## Créditos

Este proyecto está inspirado en [Tiled](https://www.mapeditor.org/) ([repositorio](https://github.com/mapeditor/tiled)), creado por Thorbjørn Lindeijer y colaboradores.

- La aplicación Tiled se distribuye bajo **GPLv2**.
- La librería `libtiled` se distribuye bajo **BSD**.

Tilesmith no copia el código fuente de Tiled: es una implementación propia en Go/Vue que apunta a compatibilidad de formato y funcionalidad. **Tilesmith no es un proyecto oficial de Tiled ni está afiliado o respaldado por su equipo.**
