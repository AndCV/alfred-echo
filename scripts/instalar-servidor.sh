#!/bin/sh
# Hace que Alfred arranque al iniciar sesión (o lo quita con "quitar").
# Vuelve a ejecutarlo después de cambiar el código o .env para actualizar la copia.
set -eu
ID=local.alfred.servidor
PLIST="$HOME/Library/LaunchAgents/$ID.plist"
DESTINO="$HOME/Ray/app"
REPO=$(cd "$(dirname "$0")/.." && pwd)
launchctl bootout "gui/$(id -u)/$ID" 2>/dev/null || true
if [ "${1:-}" = quitar ]; then
  rm -f "$PLIST"
  echo "Arranque automático desactivado."
  exit 0
fi
[ -f "$REPO/.env" ] || { echo "Falta .env"; exit 1; }
# Se copia fuera de Documentos: macOS no deja que un proceso de fondo lea esa carpeta.
mkdir -p "$DESTINO" "$HOME/Library/LaunchAgents"
rsync -a --delete "$REPO/src" "$REPO/node_modules" "$REPO/package.json" "$REPO/.env" "$DESTINO/"
mkdir -p "$DESTINO/mac"
rsync -a --delete "$REPO/mac/Ray.app" "$DESTINO/mac/"
chmod 600 "$DESTINO/.env"
NODE=$(command -v node)
RUTAS="$(dirname "$(command -v claude)")"
command -v codex >/dev/null && RUTAS="$RUTAS:$(dirname "$(command -v codex)")"
cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$ID</string>
  <key>ProgramArguments</key><array><string>$NODE</string><string>--env-file=.env</string><string>src/server.js</string></array>
  <key>WorkingDirectory</key><string>$DESTINO</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>$RUTAS:/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$HOME/Ray/alfred.log</string>
  <key>StandardErrorPath</key><string>$HOME/Ray/alfred.log</string>
</dict></plist>
PLIST
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Alfred arrancará al iniciar sesión (ya está encendido)."
