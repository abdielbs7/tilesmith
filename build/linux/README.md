# Empaquetar Tilesmith para Linux (.deb)

```bash
./build/linux/build-deb.sh            # version 0.1.0 por defecto
./build/linux/build-deb.sh 0.2.0      # o indicando la version
```

Compila Tilesmith (`wails build`) y genera
`build/linux/tilesmith_<version>_amd64.deb`. Declara
`libwebkit2gtk-4.1-0`/`libgtk-3-0t64` como dependencias y deja que `apt` las
resuelva -- no embebe ninguna libreria, solo usa herramientas que ya vienen
instaladas (`dpkg-deb`, `Pillow` para generar los tamanos de icono), nada se
baja de internet.

Se instala con:

```bash
sudo apt install ./build/linux/tilesmith_0.1.0_amd64.deb
```

Si reinstalas una version con el mismo numero, usa `--reinstall`:

```bash
sudo apt install --reinstall ./build/linux/tilesmith_0.1.0_amd64.deb
```

## Icono

El tema `hicolor` del sistema solo busca iconos en los tamanos que declara su
propio `index.theme` (16 hasta 512, mas `scalable`) -- un PNG grande puesto en
una carpeta que no sea una de esas queda invisible para GNOME/GTK y cae al
icono generico (nos paso: el primer intento guardaba un unico PNG de 1024x1024
en `hicolor/1024x1024/apps/`, un tamano que el tema ni siquiera escanea). El
script genera el icono en cada tamano estandar
(16/24/32/48/64/128/256/512) a partir del PNG de 1024x1024 original.
