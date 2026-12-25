# Empaquetar Tilesmith para Linux

Dos formas, segun lo que necesites:

- **`.deb`** (`build-deb.sh`): mas simple y liviano (~3.5 MB), declara
  `libwebkit2gtk-4.1-0`/`libgtk-3-0t64` como dependencias y deja que `apt` las
  instale solo. Totalmente automatico, sin pasos manuales. Recomendado si vas
  a distribuir para Ubuntu/Debian (o derivados) via `apt install ./archivo.deb`.
- **AppImage** (`build-appimage.sh`): un unico archivo que no necesita
  instalacion, pero requiere un paso manual tuyo al final (ver mas abajo) y
  sigue necesitando `libwebkit2gtk-4.1-0` instalado igual (ver la seccion
  "Que tan autocontenido queda").

## Opcion A: .deb

```bash
./build/linux/build-deb.sh            # version 0.1.0 por defecto
./build/linux/build-deb.sh 0.2.0      # o indicando la version
```

Genera `build/linux/tilesmith_<version>_amd64.deb`. Se instala con:

```bash
sudo apt install ./build/linux/tilesmith_0.1.0_amd64.deb
```

## Opcion B: AppImage

### Paso 1 (automatico): armar el AppDir

```bash
./build/linux/build-appimage.sh
```

Esto compila Tilesmith (`wails build`) y arma `build/linux/Tilesmith.AppDir/`
con el binario **mas una copia completa de todas las librerias que usa**
(GTK, WebKit, Pango, Cairo, ICU, GStreamer, etc. -- unas 160 en total, calculadas
recursivamente a partir del binario, los 3 procesos ayudantes de WebKit, y los
plugins que GTK/GDK-Pixbuf/GIO cargan en tiempo de ejecucion), sus loaders de
imagenes, modulos de GIO, schemas de GSettings compilados, y el tema de iconos
Adwaita. `AppRun` apunta todo eso a esas copias embebidas en vez de a lo que
haya instalado en la maquina destino.

Se puede volver a correr las veces que haga falta (recompila y rearma todo de
cero cada vez).

### Paso 2 (manual): empaquetar el AppDir en un .AppImage

Este paso lo tenes que correr vos: necesita `appimagetool`, una herramienta
de terceros que hay que bajar de internet, y Claude no baja ni ejecuta
binarios de terceros por su cuenta.

```bash
cd /home/abs/Documentos/desarrollo/estudy/go/tilesmith
curl -L -o appimagetool.AppImage https://github.com/AppImage/AppImageKit/releases/download/continuous/appimagetool-x86_64.AppImage
chmod +x appimagetool.AppImage
./appimagetool.AppImage build/linux/Tilesmith.AppDir build/linux/Tilesmith-x86_64.AppImage
```

Si tu sistema no tiene FUSE habilitado y el ultimo comando se queja, agregale
`--appimage-extract-and-run` antes de los argumentos.

El resultado es `build/linux/Tilesmith-x86_64.AppImage`: un unico archivo
ejecutable (`chmod +x` + doble click, o `./Tilesmith-x86_64.AppImage` desde
una terminal).

### Que tan "autocontenido" queda

Verificado corriendo el AppDir bajo Xvfb y mirando `/proc/<pid>/maps`: el
proceso principal y los procesos ayudantes de WebKit (`WebKitWebProcess`,
`WebKitNetworkProcess`) cargan sus librerias (GTK, WebKit, Pango, Cairo, ICU,
etc.) **desde las copias embebidas**, no desde las del sistema. La interfaz
renderiza igual que el binario suelto.

**Una sola dependencia real queda afuera**: `libwebkit2gtk-4.1-0` tiene que
estar instalado en la maquina que corre el AppImage (`sudo apt install
libwebkit2gtk-4.1-0` o equivalente). La razon, confirmada leyendo el binario
con `strings`: esta libreria, tal como la compila Ubuntu, busca sus procesos
ayudantes en una ruta ABSOLUTA fija en `/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1`
-- no hay variable de entorno que la cambie en esta build, asi que no importa
cuantas copias embebidas traiga el AppImage: si esa carpeta no existe en el
sistema, WebKit no puede arrancar sus procesos ayudantes.

`AppRun` intenta de todos modos un truco (namespace de montaje sin privilegios,
via `unshare` + `mount --bind`) para proyectar ahi la copia embebida cuando esa
carpeta no existe en el sistema -- probado en esta maquina (Ubuntu 26.04) y
**no funciona**: el kernel bloquea los namespaces de usuario sin privilegios
por defecto (endurecimiento de seguridad que Ubuntu viene aplicando desde
hace un par de versiones). Es probable que la mayoria de instalaciones de
Ubuntu/Debian recientes tengan la misma restriccion. Cuando falla, `AppRun`
no se rompe: sigue adelante y la app arranca igual, solo que sin poder
renderizar contenido web si `libwebkit2gtk-4.1-0` no esta instalado.

En resumen: el AppImage no necesita ningun otro paquete del sistema salvo
`libwebkit2gtk-4.1-0` (que a su vez ya trae declaradas sus propias
dependencias via apt). Lograr que ni siquiera eso haga falta exigiria
recompilar WebKitGTK desde cero con un prefijo relativo -- una tarea de horas
de compilacion, fuera de alcance razonable para esto.
