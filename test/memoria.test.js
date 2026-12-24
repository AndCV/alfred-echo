import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crearMemoria } from '../src/memoria.js';

const carpeta = mkdtempSync(join(tmpdir(), 'alfred-'));
test.after(() => rmSync(carpeta, { recursive: true, force: true }));
const tick = () => new Promise((r) => setImmediate(r));

test('aprende el estilo cada varias frases, sin contar el dictado, y lo recuerda', async () => {
  const ruta = join(carpeta, 'a.json');
  const vistas = [];
  const resumir = async (anterior, frases) => { vistas.push(frases); return 'Habla de usted.'; };
  const memoria = crearMemoria(ruta, { resumir, cada: 2 });
  memoria.anotar('escribe mi clave secreta', 'Listo.');
  memoria.anotar('diay, abra eso', 'Listo.');
  await tick();
  assert.deepEqual(vistas, []);
  memoria.anotar('pura vida', 'Igualmente.');
  await tick();
  assert.deepEqual(vistas, [['diay, abra eso', 'pura vida']]);
  assert.equal(crearMemoria(ruta).perfil(), 'Habla de usted.');
});

test('aprovecha la conversación guardada de antes', async () => {
  const ruta = join(carpeta, 'b.json');
  writeFileSync(ruta, JSON.stringify({ preferencias: [], turnos: [
    { quien: 'Persona', texto: 'diay' }, { quien: 'Alfred', texto: 'Dígame.' }] }));
  const memoria = crearMemoria(ruta, { resumir: async (_, f) => f.join(), cada: 1 });
  await tick();
  assert.equal(memoria.perfil(), 'diay');
});
