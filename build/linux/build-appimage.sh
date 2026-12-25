#!/bin/bash
# Arma build/linux/Tilesmith.AppDir: el binario de Tilesmith mas una copia
# completa de todas las librerias GTK/WebKit/etc. que necesita, para que el
# AppImage final dependa lo menos posible de lo que ya este instalado en la
# maquina destino. El ultimo paso (empaquetar el AppDir en un .AppImage con
# appimagetool) NO lo hace este script -- ver build/linux/README.md.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
APPDIR="$ROOT/build/linux/Tilesmith.AppDir"
LIBDIR="$APPDIR/usr/lib"
ARCH_LIBDIR="/usr/lib/x86_64-linux-gnu"

echo "==> Compilando Tilesmith (wails build)"
(cd "$ROOT" && wails build -tags webkit2_41 -clean)

echo "==> Armando el AppDir en $APPDIR"
rm -rf "$APPDIR"
mkdir -p "$APPDIR/usr/bin" "$APPDIR/usr/share/applications" "$LIBDIR"

cp "$ROOT/build/bin/tilesmith" "$APPDIR/usr/bin/tilesmith"
cp "$ROOT/build/appicon.png" "$APPDIR/tilesmith.png"

# El tema hicolor del sistema SOLO busca icono en los tamanos que declara su
# propio index.theme (16 a 512, mas scalable) -- 1024x1024 no es uno de esos,
# asi que si esto se integra al menu (appimaged, --install) el icono quedaria
# invisible. Generamos los tamanos estandar a partir del PNG de 1024x1024.
for size in 16 24 32 48 64 128 256 512; do
  mkdir -p "$APPDIR/usr/share/icons/hicolor/${size}x${size}/apps"
  python3 -c "
from PIL import Image
im = Image.open('$ROOT/build/appicon.png').convert('RGBA')
im.resize(($size, $size), Image.LANCZOS).save('$APPDIR/usr/share/icons/hicolor/${size}x${size}/apps/tilesmith.png')
"
done

cat > "$APPDIR/usr/share/applications/tilesmith.desktop" <<'EOF'
[Desktop Entry]
Type=Application
Name=Tilesmith
Comment=Editor de mapas de tiles compatible con el formato de Tiled
Exec=tilesmith
Icon=tilesmith
Categories=Graphics;2DGraphics;Development;
Terminal=false
EOF
cp "$APPDIR/usr/share/applications/tilesmith.desktop" "$APPDIR/tilesmith.desktop"

echo "==> Calculando el cierre completo de librerias dinamicas"
# webkit2gtk arranca procesos aparte (Web/Network/GPU) que cargan sus propias
# librerias (no apareceria con un ldd solo del binario principal), y GTK/GIO
# cargan plugins (loaders de imagenes, modulos de gio, motores de tema) via
# dlopen en tiempo de ejecucion -- idem, ldd del binario no los ve. Juntamos
# el ldd de TODO eso para no dejar nada afuera.
BINARIES=(
  "$ROOT/build/bin/tilesmith"
  "$ARCH_LIBDIR/webkit2gtk-4.1/WebKitWebProcess"
  "$ARCH_LIBDIR/webkit2gtk-4.1/WebKitNetworkProcess"
  "$ARCH_LIBDIR/webkit2gtk-4.1/WebKitGPUProcess"
)
mapfile -t PLUGIN_LIBS < <(find \
  "$ARCH_LIBDIR/gdk-pixbuf-2.0" "$ARCH_LIBDIR/gio/modules" \
  "$ARCH_LIBDIR/gtk-3.0" \
  -name '*.so' 2>/dev/null)
BINARIES+=("${PLUGIN_LIBS[@]}")

LIBS_FILE="$(mktemp)"
for bin in "${BINARIES[@]}"; do
  [ -f "$bin" ] || continue
  ldd "$bin" 2>/dev/null | awk '{print $3}' | grep -E '^/' >> "$LIBS_FILE" || true
done
sort -u "$LIBS_FILE" -o "$LIBS_FILE"

echo "==> Copiando $(wc -l < "$LIBS_FILE") librerias a usr/lib"
while read -r lib; do
  cp -n "$lib" "$LIBDIR/" 2>/dev/null || true
done < "$LIBS_FILE"
rm -f "$LIBS_FILE"

echo "==> Copiando plugins de GDK-Pixbuf, GIO y GTK (loaders, modulos, backends de impresion/temas)"
mkdir -p "$LIBDIR/gdk-pixbuf-2.0" "$LIBDIR/gio/modules" "$LIBDIR/gtk-3.0"
cp -r "$ARCH_LIBDIR/gdk-pixbuf-2.0/." "$LIBDIR/gdk-pixbuf-2.0/"
cp -r "$ARCH_LIBDIR/gio/modules/." "$LIBDIR/gio/modules/"
cp -r "$ARCH_LIBDIR/gtk-3.0/." "$LIBDIR/gtk-3.0/"

echo "==> Copiando los procesos helper de WebKitGTK"
mkdir -p "$LIBDIR/webkit2gtk-4.1"
cp -r "$ARCH_LIBDIR/webkit2gtk-4.1/." "$LIBDIR/webkit2gtk-4.1/"

echo "==> Copiando schemas de GSettings que usan GTK/WebKit y recompilandolos"
mkdir -p "$APPDIR/usr/share/glib-2.0/schemas"
cp /usr/share/glib-2.0/schemas/org.gtk.*.gschema.xml "$APPDIR/usr/share/glib-2.0/schemas/" 2>/dev/null || true
glib-compile-schemas "$APPDIR/usr/share/glib-2.0/schemas/"

echo "==> Copiando el tema de iconos Adwaita (lo usan los dialogos nativos de GTK)"
mkdir -p "$APPDIR/usr/share/icons"
cp -r /usr/share/icons/Adwaita "$APPDIR/usr/share/icons/" 2>/dev/null || true
cp -r /usr/share/icons/hicolor/index.theme "$APPDIR/usr/share/icons/hicolor/" 2>/dev/null || true

echo "==> Regenerando el cache de modulos de GIO (usa nombres relativos, no hace falta tocarlo en cada arranque)"
GIO_QUERYMODULES="$(command -v gio-querymodules || echo /usr/bin/gio-querymodules)"
"$GIO_QUERYMODULES" "$LIBDIR/gio/modules" 2>/dev/null || echo "  (aviso: no se pudo regenerar giomodule.cache)"
# El cache de loaders de GDK-Pixbuf, en cambio, SI guarda la ruta absoluta de
# cada .so adentro del archivo -- no sirve generarlo aca, porque un AppImage
# se monta en una ruta temporal distinta cada vez que se ejecuta. Ese cache se
# genera de nuevo en cada arranque, dentro de AppRun (ver mas abajo).

cat > "$APPDIR/AppRun" <<'EOF'
#!/bin/sh
# Lanza Tilesmith usando SOLO las librerias embebidas en el AppImage (via
# LD_LIBRARY_PATH y las variables GDK_PIXBUF_*/GIO_*/GSETTINGS_*/XDG_DATA_DIRS,
# que son overrides oficiales de cada libreria, no un hack), para no depender
# de que la maquina destino tenga GTK/WebKit instalados.
#
# EXCEPCION conocida: libwebkit2gtk-4.1 arranca sus procesos ayudantes
# (WebKitWebProcess/WebKitNetworkProcess/WebKitGPUProcess) desde una ruta
# ABSOLUTA fija en tiempo de compilacion (/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1),
# no desde una ruta relativa al AppImage -- no hay variable de entorno que la
# cambie en esta build de Ubuntu. Si esa carpeta ya existe en el sistema (osea,
# ya esta instalado el paquete libwebkit2gtk-4.1-0), todo funciona directo. Si
# NO existe, probamos proyectar ahi la copia embebida con un namespace de
# montaje sin privilegios (unshare+mount --bind); si el kernel no lo permite
# (Ubuntu 26.04, probado, lo bloquea por default via AppArmor), seguimos
# igual: WebKit va a fallar al renderizar, pero el resto de la app arranca.
# Ver build/linux/README.md para el detalle de esta limitacion.
HERE="$(dirname "$(readlink -f "${0}")")"
WEBKIT_HELPERS="$HERE/usr/lib/webkit2gtk-4.1"
SYSTEM_WEBKIT_DIR="/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1"

export LD_LIBRARY_PATH="$HERE/usr/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"

# loaders.cache guarda la ruta absoluta de cada .so adentro del archivo, y un
# AppImage se monta en una ruta temporal distinta en cada arranque -- lo
# regeneramos siempre, en un cache aparte en $HOME, para que apunte a donde
# $HERE realmente quedo ESTA vez.
PIXBUF_LOADERS_DIR="$(find "$HERE/usr/lib/gdk-pixbuf-2.0" -maxdepth 1 -mindepth 1 -type d)/loaders"
PIXBUF_CACHE_DIR="${XDG_CACHE_HOME:-$HOME/.cache}/tilesmith"
mkdir -p "$PIXBUF_CACHE_DIR"
GDK_PIXBUF_MODULEDIR="$PIXBUF_LOADERS_DIR" "$HERE/usr/lib/gdk-pixbuf-2.0/gdk-pixbuf-query-loaders" \
  > "$PIXBUF_CACHE_DIR/loaders.cache" 2>/dev/null
export GDK_PIXBUF_MODULEDIR="$PIXBUF_LOADERS_DIR"
export GDK_PIXBUF_MODULE_FILE="$PIXBUF_CACHE_DIR/loaders.cache"
export GIO_MODULE_DIR="$HERE/usr/lib/gio/modules"
export GSETTINGS_SCHEMA_DIR="$HERE/usr/share/glib-2.0/schemas"
export XDG_DATA_DIRS="$HERE/usr/share${XDG_DATA_DIRS:+:$XDG_DATA_DIRS}"
export GTK_PATH="$HERE/usr/lib/gtk-3.0"
export GTK_EXE_PREFIX="$HERE/usr"

if [ -d "$SYSTEM_WEBKIT_DIR" ]; then
  exec "$HERE/usr/bin/tilesmith" "$@"
fi

if command -v unshare >/dev/null 2>&1 && \
   unshare --mount --map-root-user true 2>/dev/null; then
  exec unshare --mount --map-root-user sh -c '
    mkdir -p "'"$SYSTEM_WEBKIT_DIR"'" 2>/dev/null
    mount --bind "'"$WEBKIT_HELPERS"'" "'"$SYSTEM_WEBKIT_DIR"'" 2>/dev/null
    exec "'"$HERE"'/usr/bin/tilesmith" "$@"
  ' sh "$@"
fi

echo "Aviso: no se encontro $SYSTEM_WEBKIT_DIR en el sistema y no se pudo" >&2
echo "proyectar la copia embebida (namespaces de montaje sin privilegios" >&2
echo "deshabilitados). Instala libwebkit2gtk-4.1-0 para que la app funcione." >&2
exec "$HERE/usr/bin/tilesmith" "$@"
EOF
chmod +x "$APPDIR/AppRun" "$APPDIR/usr/bin/tilesmith"

APPDIR_SIZE="$(du -sh "$APPDIR" | cut -f1)"
echo
echo "==> Listo. AppDir armado en $APPDIR ($APPDIR_SIZE)"
echo "    Falta el paso final (empaquetarlo en un .AppImage) -- ver build/linux/README.md"
