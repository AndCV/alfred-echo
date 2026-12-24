import test from 'node:test';
import assert from 'node:assert/strict';
import { buscarApp, mac } from '../src/mac.js';

test('solo encuentra aplicaciones instaladas', async () => {
  assert.equal((await buscarApp('safari')).nombre, 'Safari');
  assert.equal(await buscarApp('rm -rf /'), null);
  assert.equal(await buscarApp(''), null);
});

test('no cierra lo que mantiene a Ray y solo abre https', async () => {
  assert.match(await mac.cerrarApp('Terminal'), /No cierro/);
  assert.match(await mac.abrirWeb('file:///etc/passwd'), /no es válida/);
});
