import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crearAgentes } from '../src/agentes.js';

test('ejecuta una tarea por vez, guarda la salida y avisa por argumento', (t) => {
  const base = mkdtempSync(join(tmpdir(), 'ray-test-'));
  t.after(() => rmSync(base, { recursive: true }));
  const llamadas = [];
  function spawn(cmd, args, opciones) {
    const hijo = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough() });
    llamadas.push({ cmd, args, opciones, hijo });
    return hijo;
  }
  const { delegar, estadoTarea } = crearAgentes({ spawn, base });
  const tarea = 'investiga "$(prueba)"';
  assert.match(estadoTarea(), /no hay/);
  delegar(undefined, tarea);
  assert.match(delegar('codex', tarea), /en curso/);
  assert.equal(llamadas.length, 1);
  const a = llamadas[0];
  assert.equal(a.cmd, 'claude');
  assert.deepEqual(a.args, ['-p', '--safe-mode', '--permission-mode', 'acceptEdits', '--tools',
    'Read,Write,Edit,Glob,Grep,WebSearch', '--allowedTools', 'WebSearch', '--strict-mcp-config', '--no-session-persistence']);
  assert.equal(a.opciones.timeout, 900000);
  assert.equal('ANTHROPIC_API_KEY' in a.opciones.env, false);
  assert.equal(a.hijo.stdin.read().toString(), tarea);
  assert.match(estadoTarea(), /en curso/);
  a.hijo.stdout.write(tarea);
  a.hijo.emit('close', 0);
  assert.equal(readFileSync(join(a.opciones.cwd, 'resultado.md'), 'utf8'), tarea);
  assert.equal(llamadas[1].cmd, 'osascript');
  assert.equal(llamadas[1].args[1].includes(tarea), false);
  assert.equal(llamadas[1].args[2], estadoTarea());

  delegar('codex', tarea);
  const b = llamadas[2];
  const { cwd } = b.opciones;
  assert.notEqual(cwd, a.opciones.cwd);
  const ruta = join(cwd, 'resultado.md');
  assert.equal(b.cmd, 'codex');
  assert.deepEqual(b.args, ['exec', '--strict-config', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config',
    '-c', 'default_permissions="ray"',
    '-c', 'permissions.ray.filesystem={":minimal"="read", ":workspace_roots"={"."="write"}}', '-C', cwd, '-o', ruta, '-']);
  assert.equal(b.hijo.stdin.read().toString(), tarea);
  writeFileSync(ruta, 'Informe listo. '.repeat(100));
  b.hijo.emit('close', 0);
  assert.match(estadoTarea(), /terminó. Informe listo/);
  assert.ok(estadoTarea().length < 270);
  delegar('claude', tarea);
  llamadas[4].hijo.emit('close', null, 'SIGKILL');
  assert.match(estadoTarea(), /falló/);
});
