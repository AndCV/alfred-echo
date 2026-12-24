import test from 'node:test';
import assert from 'node:assert/strict';
import { crearSkill, esDespedida } from '../src/skill.js';
import { buscarElemento } from '../src/mac.js';

test('reconoce las despedidas sin confundirlas con otras órdenes', () => {
  for (const t of ['apágate', 'salte de alfred', 'Desconéctate de Alfred', 'apaga alfred', 'cierra alfred', 'sal', 'salir', 'alfred salte', 'para', 'alfred apáguese', 'eso es todo']) assert.ok(esDespedida(t), t);
  for (const t of ['apaga la pantalla', 'cierra safari', 'apaga', 'cierra', 'sal de safari', 'para la música', 'para qué sirve esto', 'termina el correo']) assert.ok(!esDespedida(t), t);
});

test('elige el elemento más parecido', () => {
  assert.equal(buscarElemento('aceptar', ['Cancelar', 'Aceptar todo', 'Aceptar']), 'Aceptar');
  assert.equal(buscarElemento('envi', ['Enviar']), 'Enviar');
  assert.equal(buscarElemento('borrar', ['Aceptar']), null);
});

test('no pulsa nada sin un sí', async () => {
  const hechos = [];
  const mac = {
    listarAtajos: async () => [], elementos: async () => ({ app: 'Safari', delicada: true, nombres: ['Enviar'] }),
    pulsar: async (...a) => hechos.push(a),
  };
  const skill = crearSkill({ mac, preguntar: async () => ({ accion: 'pulsar', titulo: 'enviar', respuesta: '' }) });
  let attributes = {};
  const enviar = async (name, value) => {
    const r = await skill.invoke({
      version: '1.0', session: { new: false, sessionId: 's', attributes, application: { applicationId: 'x' }, user: { userId: 'u' } },
      context: { System: { application: { applicationId: 'x' }, user: { userId: 'u' }, device: { supportedInterfaces: {} } } },
      request: { type: 'IntentRequest', requestId: 'r', timestamp: new Date().toISOString(), locale: 'es-US',
        intent: { name, slots: value ? { frase: { name: 'frase', value } } : {} } },
    });
    attributes = r.sessionAttributes ?? {};
    return r.response;
  };
  assert.match((await enviar('LibreIntent', 'pulsa enviar')).outputSpeech.ssml, /¿Pulso Enviar en Safari\?/);
  assert.equal(hechos.length, 0);
  await enviar('AMAZON.YesIntent');
  assert.deepEqual(hechos, [['Safari', 'Enviar']]);
  assert.equal((await enviar('LibreIntent', 'apágate')).shouldEndSession, true);
});

test('escribe sin preguntar y entiende "sí hazlo" como confirmación', async () => {
  const hechos = [];
  const mac = {
    listarAtajos: async () => [], frente: async () => 'Notes', escribir: async (...a) => hechos.push(a),
    elementos: async () => ({ app: 'Notes', delicada: true, nombres: ['Enviar'] }), pulsar: async (...a) => hechos.push(a),
  };
  const skill = crearSkill({ mac, preguntar: async (t) => ({ accion: t.startsWith('Escribe') ? 'escribir' : 'pulsar', titulo: t.startsWith('Escribe') ? 'hola' : 'enviar', respuesta: '' }) });
  let attributes = {};
  const enviar = async (value) => {
    const r = await skill.invoke({
      version: '1.0', session: { new: false, sessionId: 's', attributes, application: { applicationId: 'x' }, user: { userId: 'u' } },
      context: { System: { application: { applicationId: 'x' }, user: { userId: 'u' }, device: { supportedInterfaces: {} } } },
      request: { type: 'IntentRequest', requestId: 'r', timestamp: new Date().toISOString(), locale: 'es-US',
        intent: { name: 'LibreIntent', slots: { frase: { name: 'frase', value } } } },
    });
    attributes = r.sessionAttributes ?? {};
    return r.response.outputSpeech.ssml;
  };
  assert.match(await enviar('Escribe hola'), />Listo[.,]/);
  await enviar('pulsa enviar');
  assert.match(await enviar('sí hazlo'), />Listo[.,]/);
  assert.deepEqual(hechos, [['Notes', 'hola'], ['Notes', 'Enviar']]);
});
