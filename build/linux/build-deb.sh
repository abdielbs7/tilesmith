#!/bin/bash
# Arma build/linux/tilesmith_<version>_amd64.deb. A diferencia del AppImage
# (build-appimage.sh), este paquete NO embebe ninguna libreria: declara
# libwebkit2gtk-4.1-0/libgtk-3-0t64 como dependencias y deja que apt las
# resuelva, que es lo normal para un paquete .deb. Solo usa herramientas que
# ya vienen instaladas (dpkg-deb), nada se baja de internet.
set -euo pipefail

VERSION="${1:-0.1.0}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DEB="$ROOT/build/linux/deb"
OUT="$ROOT/build/linux/tilesmith_${VERSION}_amd64.deb"

echo "==> Compilando Tilesmith (wails build)"
(cd "$ROOT" && wails build -tags webkit2_41 -clean)

echo "==> Armando el arbol del paquete en $DEB"
rm -rf "$DEB"
mkdir -p "$DEB/DEBIAN" "$DEB/usr/bin" "$DEB/usr/share/applications"

cp "$ROOT/build/bin/tilesmith" "$DEB/usr/bin/tilesmith"

# El tema hicolor del sistema SOLO busca icono en los tamaños que declara su
# propio index.theme (16 a 512, mas scalable) -- 1024x1024 no es uno de esos,
# asi que un icono guardado ahi queda invisible para GNOME/GTK (cae al icono
# generico). Generamos los tamanos estandar a partir del PNG de 1024x1024.
for size in 16 24 32 48 64 128 256 512; do
  mkdir -p "$DEB/usr/share/icons/hicolor/${size}x${size}/apps"
  python3 -c "
from PIL import Image
im = Image.open('$ROOT/build/appicon.png').convert('RGBA')
im.resize(($size, $size), Image.LANCZOS).save('$DEB/usr/share/icons/hicolor/${size}x${size}/apps/tilesmith.png')
"
done

cat > "$DEB/usr/share/applications/tilesmith.desktop" <<'EOF'
[Desktop Entry]
Type=Application
Name=Tilesmith
Comment=Editor de mapas de tiles compatible con el formato de Tiled
Exec=tilesmith
Icon=tilesmith
Categories=Graphics;2DGraphics;Development;
Terminal=false
EOF

cat > "$DEB/DEBIAN/control" <<EOF
Package: tilesmith
Version: $VERSION
Section: graphics
Priority: optional
Architecture: amd64
Depends: libwebkit2gtk-4.1-0, libgtk-3-0t64
Maintainer: Abdiel Blanco <abdielblancoserrano@gmail.com>
Description: Editor de mapas de tiles compatible con el formato de Tiled
 Tilesmith es un editor de mapas de tiles reimplementado desde cero en
 Go/Wails/Vue, apuntando a compatibilidad de formato y funcionalidad con
 Tiled (tiled.org). No es un proyecto oficial de Tiled ni esta afiliado
 a su equipo.
EOF

chmod -R 755 "$DEB/usr"
find "$DEB/usr/share" -type f -exec chmod 644 {} +
chmod 755 "$DEB/usr/bin/tilesmith"

dpkg-deb --build --root-owner-group "$DEB" "$OUT"
echo
echo "==> Listo: $OUT"
echo "    Instalar con: sudo apt install ./$(basename "$OUT")"
