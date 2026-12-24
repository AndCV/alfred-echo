import test from 'node:test';
import assert from 'node:assert/strict';
import { crearSkill } from '../src/skill.js';

function montar({ accion = 'reposo', espera = 0, falla = false, ...opciones } = {}) {
  let apagadas = 0;
  const mac = {
    listarAtajos: async () => [],
    apagarPantalla: async () => { if (falla) throw new Error('fallo (esperado en esta prueba)'); apagadas++; return 'Listo.'; },
  };
  const preguntar = () => new Promise((r) => setTimeout(() => r({ accion, respuesta: '' }), espera));
  const skill = crearSkill({ mac, preguntar, ...opciones });
  let attributes = {};
  const enviar = async (value) => {
    const r = await skill.invoke({
      version: '1.0', session: { new: false, sessionId: 's', attributes, application: { applicationId: 'x' }, user: { userId: 'u' } },
      context: { System: { application: { applicationId: 'x' }, user: { userId: 'u' }, device: { supportedInterfaces: {} } } },
      request: { type: 'IntentRequest', requestId: 'r', timestamp: new Date().toISOString(), locale: 'es-US',
        intent: { name: 'LibreIntent', slots: { frase: { name: 'frase', value } } } },
    });
    attributes = r.sessionAttributes ?? {};
    return r.response;
  };
  return { enviar, apagadas: () => apagadas };
}

test('al poner la Mac en reposo cierra la sesión sin repreguntar', async () => {
  const { enviar, apagadas } = montar();
  const r = await enviar('pon en reposo la mac');
  assert.equal(r.shouldEndSession, true);
  assert.equal(r.reprompt, undefined);
  assert.equal(apagadas(), 1);
});

test('también cierra si la respuesta se recoge con continuar', async () => {
  const { enviar, apagadas } = montar({ espera: 60, limiteMs: 20 });
  assert.equal((await enviar('pon a descansar la mac')).shouldEndSession, false);
  await new Promise((r) => setTimeout(r, 80));
  assert.equal((await enviar('continuar')).shouldEndSession, true);
  assert.equal(apagadas(), 1);
});

test('sigue escuchando si solo apaga la pantalla o si el reposo falla', async () => {
  assert.equal((await montar({ accion: 'apagar_pantalla' }).enviar('apaga la pantalla')).shouldEndSession, false);
  assert.equal((await montar({ falla: true }).enviar('pon en reposo la mac')).shouldEndSession, false);
});
