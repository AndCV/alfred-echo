import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rapido } from '../src/rapido.js';
import { crearMemoria } from '../src/memoria.js';

const hay = async (n) => ['Safari', 'Music'].includes(n);

test('las órdenes simples no pasan por Claude', async () => {
  assert.deepEqual(await rapido('Abre el navegador', hay), { accion: 'abrir_app', titulo: 'Safari' });
  assert.deepEqual(await rapido('cierra música', hay), { accion: 'cerrar_app', titulo: 'Music' });
  assert.deepEqual(await rapido('Controla la música pausar', hay), { accion: 'musica', titulo: 'pausar' });
  assert.deepEqual(await rapido('en la mac pon el volumen en 30', hay), { accion: 'volumen', nivel: 30 });
  assert.equal(await rapido('abre la página de youtube', hay), null);
  assert.equal(await rapido('explícame cómo apagar la pantalla', hay), null);
});

test('la memoria se conserva entre reinicios', () => {
  const ruta = join(mkdtempSync(join(tmpdir(), 'mem-')), 'memoria.json');
  const a = crearMemoria(ruta);
  a.aprender('respuestas cortas');
  a.anotar('hola', 'buenas');
  const b = crearMemoria(ruta);
  assert.deepEqual(b.preferencias(), ['respuestas cortas']);
  assert.equal(b.recientes().length, 2);
});

test('el dictado conserva el texto tal cual', async () => {
  assert.deepEqual(await rapido('Escribe Hola Ana, llego a las 5', hay), { accion: 'escribir', titulo: 'Hola Ana, llego a las 5' });
});

test('distingue dónde escribir de qué escribir, y reconoce la pantalla', async () => {
  assert.equal(await rapido('escribe en la terminal de visual estudio', hay), null);
  assert.equal(await rapido('escribe hola en la terminal', hay), null);
  assert.deepEqual(await rapido('escribe hola a todos', hay), { accion: 'escribir', titulo: 'hola a todos' });
  for (const t of ['puedes decirme qué estamos viendo en la pantalla', 'mira lo que hay en la pantalla de la macbook', 'qué ves en mi pantalla']) {
    assert.deepEqual(await rapido(t, hay), { accion: 'ver_pantalla' }, t);
  }
  assert.deepEqual(await rapido('apaga la pantalla', hay), { accion: 'apagar_pantalla' });
});

test('encuentra el Finder y entiende "puedes abrir"', async () => {
  assert.deepEqual(await rapido('puedes abrir el finder'), { accion: 'abrir_app', titulo: 'finder' });
  assert.deepEqual(await rapido('puedes cerrar el navegador', hay), { accion: 'cerrar_app', titulo: 'Safari' });
});

test('distingue cerrar todo de cerrar una app', async () => {
  for (const t of ['cierra todas las aplicaciones', 'Cierra todo', 'puedes cerrar todas las apps', 'cierra todos los programas', 'cierra las aplicaciones abiertas']) {
    assert.deepEqual(await rapido(t, hay), { accion: 'cerrar_todas' }, t);
  }
  assert.equal(await rapido('cierra todas las aplicaciones menos safari', hay), null);
});

test('reconoce el reposo sin confundirlo con otras frases', async () => {
  const nada = async () => null;
  for (const t of ['pon en reposo la mac', 'Pon la Mac en reposo', 'puedes poner la macbook en reposo', 'ponla en reposo', 'En la Mac: pon en reposo', 'duerme la mac']) {
    assert.deepEqual(await rapido(t, nada), { accion: 'reposo' }, t);
  }
  for (const t of ['no pongas la mac en reposo', 'pon la mac en reposo en diez minutos', 'cómo pongo la mac en reposo']) {
    assert.equal(await rapido(t, nada), null, t);
  }
});
