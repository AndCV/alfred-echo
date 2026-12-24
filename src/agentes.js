import { spawn as lanzar } from 'node:child_process';
import { mkdirSync, mkdtempSync, openSync, closeSync, readSync, constants, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const AVISO = `on run argv
  display notification (item 1 of argv) with title "Alfred"
  say "Ya tiene la respuesta de su tarea" using "Paulina"
end run`;

function resumen(ruta) {
  const fd = openSync(ruta, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const datos = Buffer.alloc(1024);
    return datos.toString('utf8', 0, readSync(fd, datos)).replace(/\s+/g, ' ').trim().slice(0, 240);
  } finally {
    closeSync(fd);
  }
}

export function crearAgentes({ spawn = lanzar, base = join(homedir(), 'Ray', 'tareas') } = {}) {
  let ocupado = false;
  let estado = 'Todavía no hay tareas.';

  function delegar(agente = 'claude', tarea) {
    if (ocupado) return 'Ya hay una tarea en curso.';
    if (!['claude', 'codex'].includes(agente) || !tarea?.trim()) return 'La tarea no es válida.';
    mkdirSync(base, { recursive: true });
    const cwd = mkdtempSync(join(base, new Date().toISOString().replaceAll(':', '-') + '-'));
    const ruta = join(cwd, 'resultado.md');
    const claude = agente === 'claude';
    const args = claude
      ? ['-p', '--safe-mode', '--permission-mode', 'acceptEdits', '--tools', 'Read,Write,Edit,Glob,Grep,WebSearch',
        '--allowedTools', 'WebSearch', '--strict-mcp-config', '--no-session-persistence']
      : ['exec', '--strict-config', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config',
        // Solo lee y escribe en la carpeta de la tarea. "--sandbox workspace-write" deja leer todo el disco.
        '-c', 'default_permissions="ray"',
        '-c', 'permissions.ray.filesystem={":minimal"="read", ":workspace_roots"={"."="write"}}',
        '-C', cwd, '-o', ruta, '-'];
    const env = { ...process.env };
    if (claude) delete env.ANTHROPIC_API_KEY;
    ocupado = true;
    estado = 'La tarea sigue en curso.';
    let salida = '';
    let fallo = false;
    function terminar(codigo) {
      ocupado = false;
      estado = 'La tarea falló.';
      try {
        if (!fallo && codigo === 0) {
          if (claude) writeFileSync(ruta, salida, { flag: 'wx' });
          const texto = resumen(ruta);
          if (texto) estado = 'La tarea terminó. ' + texto;
        }
      } catch (e) { console.error(e.message); }
      try {
        spawn('osascript', ['-e', AVISO, estado], { stdio: 'ignore' }).on('error', console.error);
      } catch (e) { console.error(e.message); }
    }
    try {
      const hijo = spawn(agente, args, { cwd, env, timeout: 900_000, killSignal: 'SIGKILL',
        stdio: ['pipe', claude ? 'pipe' : 'ignore', 'ignore'] });
      hijo.on('error', () => { fallo = true; });
      hijo.once('close', terminar);
      if (claude) hijo.stdout.setEncoding('utf8').on('data', (d) => { salida += d; });
      hijo.stdin.on('error', () => { fallo = true; });
      hijo.stdin.end(tarea);
      return 'Inicié la tarea con ' + (claude ? 'Claude.' : 'Codex.');
    } catch {
      terminar(1);
      return estado;
    }
  }
  return { delegar, estadoTarea: () => estado };
}
