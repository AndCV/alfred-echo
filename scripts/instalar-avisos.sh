#!/bin/sh
# Activa (o quita con "quitar") el aviso cuando Claude Code o Codex terminan de responder.
# Antes de cambiar un archivo de configuración deja una copia con la terminación .antes-de-avisos.
set -eu
REPO=$(cd "$(dirname "$0")/.." && pwd)
mkdir -p "$HOME/Ray"
cp "$REPO/scripts/avisar.sh" "$HOME/Ray/avisar.sh"
chmod 755 "$HOME/Ray/avisar.sh"

QUITAR="${1:-}" node <<'JS'
const fs = require('node:fs');
const { homedir } = require('node:os');
const { join } = require('node:path');
const quitar = process.env.QUITAR === 'quitar';
const guion = join(homedir(), 'Ray', 'avisar.sh');
const guardar = (ruta, antes, despues) => {
  if (antes === despues) return;
  fs.writeFileSync(`${ruta}.antes-de-avisos`, antes);
  fs.writeFileSync(ruta, despues);
  console.log(`Actualizado ${ruta}`);
};

// Claude Code: un hook "Stop" más; los que ya había no se tocan.
const claude = join(homedir(), '.claude', 'settings.json');
if (fs.existsSync(claude)) {
  const antes = fs.readFileSync(claude, 'utf8');
  const ajustes = JSON.parse(antes);
  ajustes.hooks ??= {};
  const stop = (ajustes.hooks.Stop ?? []).filter((g) => !JSON.stringify(g).includes('avisar.sh'));
  if (!quitar) stop.push({ hooks: [{ type: 'command', command: `"${guion}" Claude`, timeout: 15 }] });
  ajustes.hooks.Stop = stop;
  if (JSON.stringify(JSON.parse(antes)) !== JSON.stringify(ajustes)) guardar(claude, antes, `${JSON.stringify(ajustes, null, 2)}\n`);
}

// Codex: se antepone a la orden "notify" que ya exista.
const codex = join(homedir(), '.codex', 'config.toml');
if (fs.existsSync(codex)) {
  const antes = fs.readFileSync(codex, 'utf8');
  const prefijo = `${JSON.stringify('/bin/sh')}, ${JSON.stringify(guion)}, "Codex", `;
  let despues = antes.replace(prefijo, '');
  if (!quitar) {
    despues = /^notify\s*=\s*\[/m.test(despues)
      ? despues.replace(/^notify\s*=\s*\[/m, (inicio) => inicio + prefijo)
      : `notify = [${prefijo}]\n${despues}`;
  }
  guardar(codex, antes, despues);
}
JS
