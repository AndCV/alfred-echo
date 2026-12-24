#!/bin/sh
# Instala (o quita con "quitar") el reporte que aparece al abrir la Mac.
set -eu
ID=local.alfred.reporte
PLIST="$HOME/Library/LaunchAgents/$ID.plist"
launchctl bootout "gui/$(id -u)/$ID" 2>/dev/null || true
if [ "${1:-}" = quitar ]; then
  rm -f "$PLIST"
  echo "Reporte desactivado."
  exit 0
fi
# Se copia fuera de Documentos: macOS no deja que un proceso de fondo lea esa carpeta.
mkdir -p "$HOME/Ray" "$HOME/Library/LaunchAgents"
cp "$(dirname "$0")/../reporte/reporte.mjs" "$HOME/Ray/reporte.mjs"
NODE=$(command -v node)
CLAUDE_DIR=$(dirname "$(command -v claude)")
cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$ID</string>
  <key>ProgramArguments</key><array><string>$NODE</string><string>$HOME/Ray/reporte.mjs</string><string>vigilar</string></array>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>$CLAUDE_DIR:/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ProcessType</key><string>Background</string>
  <key>StandardErrorPath</key><string>$HOME/Ray/reporte.log</string>
</dict></plist>
PLIST
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Reporte activado."
