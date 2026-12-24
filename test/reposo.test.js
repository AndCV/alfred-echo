import test from 'node:test';
import assert from 'node:assert/strict';
import { crearSkill } from '../src/skill.js';

function montar({ accion = 'reposo', espera = 0, ...opciones } = {}) {
  let reposos = 0;
  const mac = {
    listarAtajos: async () => [],
    apagarPantalla: async () => 'Listo.',
    reposar: () => { reposos++; },
  };
  const preguntar = () => new Promise((r) => setTimeout(() => r({ accion, respuesta: '' }), espera));
  const skill = crearSkill({ mac, preguntar, ...opciones });
  let attributes = {};
  const enviar = async (value, type = 'IntentRequest') => {
    const r = await skill.invoke({
      version: '1.0', session: { new: false, sessionId: 's', attributes, application: { applicationId: 'x' }, user: { userId: 'u' } },
      context: { System: { application: { applicationId: 'x' }, user: { userId: 'u' }, device: { supportedInterfaces: {} } } },
      request: { type, requestId: 'r', timestamp: new Date().toISOString(), locale: 'es-US',
        intent: { name: 'LibreIntent', slots: { frase: { name: 'frase', value } } } },
    });
    attributes = r.sessionAttributes ?? {};
    return r.response;
  };
  return { enviar, reposos: () => reposos };
}

test('al poner la Mac en reposo cierra la sesión sin repreguntar', async () => {
  const { enviar, reposos } = montar();
  const r = await enviar('pon en reposo la mac');
  assert.equal(r.shouldEndSession, true);
  assert.equal(r.reprompt, undefined);
  assert.equal(reposos(), 1);
});

test('también cierra si la respuesta se recoge con continuar', async () => {
  const { enviar, reposos } = montar({ espera: 60, limiteMs: 20 });
  assert.equal((await enviar('pon a descansar la mac')).shouldEndSession, false);
  assert.equal(reposos(), 0);
  await new Promise((r) => setTimeout(r, 80));
  assert.equal((await enviar('continuar')).shouldEndSession, true);
  assert.equal(reposos(), 1);
});

test('sigue escuchando y no se duerme si solo apaga la pantalla', async () => {
  const { enviar, reposos } = montar({ accion: 'apagar_pantalla' });
  assert.equal((await enviar('apaga la pantalla')).shouldEndSession, false);
  assert.equal(reposos(), 0);
});

test('se duerme aunque la sesión termine sin decir continuar', async () => {
  const { enviar, reposos } = montar({ espera: 60, limiteMs: 20 });
  await enviar('pon a descansar la mac');
  await enviar('', 'SessionEndedRequest');
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(reposos(), 1);
});
