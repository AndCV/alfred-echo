import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buscarApp, mac, sePuedeCerrar } from '../src/mac.js';

test('solo encuentra aplicaciones instaladas', async () => {
  assert.equal((await buscarApp('safari')).nombre, 'Safari');
  assert.equal(await buscarApp('rm -rf /'), null);
  assert.equal(await buscarApp(''), null);
});

test('no cierra lo que mantiene a Alfred y solo abre https', async () => {
  assert.match(await mac.cerrarApp('Finder'), /No cierro/);
  assert.ok(!sePuedeCerrar('Tailscale.app'));
  assert.ok(sePuedeCerrar('Terminal.app'));
  assert.match(await mac.abrirWeb('file:///etc/passwd'), /no es válida/);
});

test('entiende los apodos de Visual Studio Code', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'apps-'));
  await mkdir(join(dir, 'Visual Studio Code.app'));
  for (const apodo of ['VS Code', 'vsc', 'visual studio', 'code']) {
    assert.equal((await buscarApp(apodo, [dir]))?.nombre, 'Visual Studio Code', apodo);
  }
  await rm(dir, { recursive: true });
});
