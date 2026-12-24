#!/bin/sh
# Avisa en la Mac, con voz y notificación, que una IA ya respondió.
# Uso: avisar.sh Claude   |   avisar.sh Codex [programa de aviso anterior y sus argumentos]
IA=${1:-Claude}
[ $# -gt 0 ] && shift

# Claude también corre por dentro (plugins, SDK): solo se avisa de las sesiones que usa la persona.
if [ "$IA" = Claude ]; then
  case "${CLAUDE_CODE_ENTRYPOINT:-cli}" in
    cli | claude-vscode | claude-desktop) ;;
    *) exit 0 ;;
  esac
fi

MENSAJE="$IA ya respondió"
# El nombre de la carpeta va como argumento, nunca dentro del código de AppleScript.
osascript -e 'on run argv
  display notification (item 1 of argv) with title "Alfred" subtitle (item 2 of argv)
end run' "$MENSAJE" "$(basename "$PWD")" >/dev/null 2>&1
say -v Paulina "$MENSAJE" >/dev/null 2>&1 &

# Codex ya tenía su propio aviso: se sigue llamando.
[ $# -gt 0 ] && [ -x "$1" ] && exec "$@"
exit 0
