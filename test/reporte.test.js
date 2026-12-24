import test from 'node:test';
import assert from 'node:assert/strict';
import { armarReporte, compararCombustible, describirCielo } from '../reporte/reporte.mjs';
import { rapido } from '../src/rapido.js';

test('una fuente caída no tumba el reporte', async () => {
  const texto = await armarReporte({ ciudades: [{ nombre: 'Heredia' }] }, {
    dolar: async () => { throw new Error('caído'); },
    combustible: async () => 'Combustible igual.',
    clima: async (c) => `${c.nombre}: 20 grados.`,
    noticias: async () => 'Noticia uno.',
  });
  assert.match(texto, /No pude consultar el dólar/);
  assert.match(texto, /Heredia: 20 grados/);
  assert.match(texto, /Noticia uno/);
  assert.equal(describirCielo(0), 'despejado');
});

test('chats y reporte no pasan por Claude', async () => {
  assert.deepEqual(await rapido('abre mis chats'), { accion: 'abrir_chats' });
  assert.deepEqual(await rapido('dame mi reporte'), { accion: 'reporte' });
});

test('dice si el combustible se mantiene o cambia', () => {
  const a = { 'súper': 777, regular: 704, 'diésel': 798 };
  const uno = compararCombustible(a, null, '2026-01-01');
  assert.match(uno.texto, /primera consulta/);
  assert.match(compararCombustible(a, uno.nuevo, '2026-01-02').texto, /Se mantiene/);
  const sube = compararCombustible({ ...a, regular: 720 }, uno.nuevo, '2026-01-03');
  assert.match(sube.texto, /regular subió desde 704/);
  assert.match(compararCombustible({ ...a, regular: 720 }, sube.nuevo, '2026-01-04').texto, /Se mantiene/);
});
