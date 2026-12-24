import test from 'node:test';
import assert from 'node:assert/strict';
import { crearSkill } from '../src/skill.js';

function montar(preguntar, opciones = {}) {
  const hechos = [];
  const mac = {
    listarAtajos: async () => ['Café de mañana'],
    atajo: async (nombre) => { hechos.push(['atajo', nombre]); return 'Hecho.'; },
    delegar: (agente, tarea) => { hechos.push([agente, tarea]); return 'Inicié la tarea.'; },
    estadoTarea: () => 'La tarea sigue en curso.',
    musica: (orden) => { hechos.push(['musica', orden]); return 'Hecho.'; },
    apagarPantalla: () => { hechos.push(['pantalla']); return 'Pantalla apagada.'; },
    agenda: async () => [{ titulo: 'Reunión', inicio: '2026-12-24T09:00:00', todoElDia: false }],
    evento: async (...a) => hechos.push(['evento', ...a]),
    recordatorio: async (...a) => hechos.push(['recordatorio', ...a]),
    nota: async (...a) => hechos.push(['nota', ...a]),
  };
  const skill = crearSkill({ preguntar, mac, ...opciones });
  let attributes = {};
  const enviar = async (nombre, texto) => {
    const r = await skill.invoke({
      version: '1.0',
      session: { new: false, sessionId: 's1', attributes, application: { applicationId: 'x' }, user: { userId: 'u' } },
      context: { System: { application: { applicationId: 'x' }, user: { userId: 'u' }, device: { supportedInterfaces: {} } } },
      request: {
        type: 'IntentRequest', requestId: 'r', timestamp: new Date().toISOString(), locale: 'es-US',
        intent: { name: nombre, slots: texto ? { texto: { name: 'texto', value: texto } } : {} },
      },
    });
    attributes = r.sessionAttributes ?? {};
    return r.response.outputSpeech.ssml;
  };
  return { enviar, hechos };
}
const evento = { accion: 'evento', respuesta: '', titulo: 'Dentista', inicio: '2026-12-28T15:00', minutos: 30 };

test('un evento no se crea hasta decir que sí', async () => {
  const { enviar, hechos } = montar(async () => evento);
  assert.match(await enviar('AgendarIntent', 'dentista el lunes a las tres'), /¿Agendo Dentista/);
  assert.equal(hechos.length, 0);
  assert.match(await enviar('AMAZON.YesIntent'), /Listo/);
  assert.deepEqual(hechos, [['evento', 'Dentista', '2026-12-28T15:00', 30]]);
});

test('con un no, no se crea nada', async () => {
  const { enviar, hechos } = montar(async () => evento);
  await enviar('AgendarIntent', 'dentista');
  await enviar('AMAZON.NoIntent');
  await enviar('AMAZON.YesIntent');
  assert.equal(hechos.length, 0);
});

test('devuelve a Claude el verbo que Alexa quita', async () => {
  let visto;
  const { enviar, hechos } = montar(async (t) => { visto = t; return { accion: 'nota', respuesta: '', titulo: 'comprar pan' }; });
  assert.match(await enviar('AnotarIntent', 'comprar pan'), /Anotado/);
  assert.equal(visto, 'Anota comprar pan');
  assert.deepEqual(hechos, [['nota', 'comprar pan']]);
});

test('lee la agenda', async () => {
  const { enviar } = montar(async () => ({ accion: 'agenda', respuesta: '', inicio: '2026-12-24T00:00', fin: '2026-12-24T23:59' }));
  assert.match(await enviar('AgendaIntent', 'mañana'), /Tienes Reunión/);
});

test('una respuesta lenta se recoge con continuar y conserva la confirmación', async () => {
  const { enviar, hechos } = montar(() => new Promise((r) => setTimeout(() => r(evento), 60)), { limiteMs: 20 });
  assert.match(await enviar('AgendarIntent', 'dentista'), /continuar/);
  await new Promise((r) => setTimeout(r, 80));
  assert.match(await enviar('ContinuarIntent'), /¿Agendo/);
  await enviar('AMAZON.YesIntent');
  assert.equal(hechos.length, 1);
});

test('un fallo de Claude se dice sin romper la sesión', async () => {
  const { enviar } = montar(async () => { throw new Error('sin red (esperado en esta prueba)'); });
  assert.match(await enviar('PreguntaIntent', 'hola'), /No pude/);
});

test('confirma el nombre instalado del atajo antes de ejecutarlo', async () => {
  const { enviar, hechos } = montar(async (texto, historial, atajos) => {
    assert.deepEqual(atajos, ['Café de mañana']);
    return { accion: 'atajo', titulo: 'CAFE DE MANANA' };
  });
  assert.match(await enviar('AtajoIntent', 'cafe de mañana'), /¿Ejecuto el atajo Café de mañana/);
  assert.deepEqual(hechos, []);
  await enviar('AMAZON.YesIntent');
  assert.deepEqual(hechos, [['atajo', 'Café de mañana']]);
});

test('un atajo inexistente no se puede confirmar', async () => {
  const { enviar, hechos } = montar(async () => ({ accion: 'atajo', titulo: 'Café de mañana!' }));
  assert.match(await enviar('AtajoIntent', 'otro'), /No encontré/);
  await enviar('AMAZON.YesIntent');
  assert.deepEqual(hechos, []);
});

for (const agente of [undefined, 'codex']) {
  test('confirma agente y tarea para ' + (agente ?? 'claude'), async () => {
    const titulo = 'comparar precios';
    const { enviar, hechos } = montar(async () => ({ accion: 'delegar', agente, titulo }));
    assert.match(await enviar('DelegarIntent', titulo), agente ? /Codex.*comparar precios/ : /Claude.*comparar precios/);
    assert.deepEqual(hechos, []);
    await enviar('AMAZON.YesIntent');
    await enviar('AMAZON.YesIntent');
    assert.deepEqual(hechos, [[agente ?? 'claude', titulo]]);
  });
}

test('consulta el estado sin volver a delegar', async () => {
  const { enviar } = montar(async () => ({ accion: 'estado_tarea' }));
  assert.match(await enviar('EstadoTareaIntent', 'la tarea'), /en curso/);
});

test('controla Música y apaga la pantalla sin confirmación', async () => {
  const { enviar, hechos } = montar(async (texto) => texto === 'Apaga la pantalla'
    ? { accion: 'apagar_pantalla' }
    : { accion: 'musica', titulo: 'pausar' });
  await enviar('MusicaIntent', 'pausar');
  await enviar('ApagarIntent', 'la pantalla');
  assert.deepEqual(hechos, [['musica', 'pausar'], ['pantalla']]);
});

for (const delicada of [false, true]) {
  test(`un atajo de teclado ${delicada ? 'pide sí en una app delicada' : 'se pulsa directo en una app normal'}`, async () => {
    const hechos = [];
    const mac = {
      listarAtajos: async () => [],
      activa: async () => ({ app: 'Code', delicada }),
      tecla: async (...a) => hechos.push(a),
    };
    const skill = crearSkill({ mac, preguntar: async () => ({ accion: 'tecla', titulo: 'comando+s' }) });
    const r = await skill.invoke({
      version: '1.0',
      session: { new: false, sessionId: 's', attributes: {}, application: { applicationId: 'x' }, user: { userId: 'u' } },
      context: { System: { application: { applicationId: 'x' }, user: { userId: 'u' }, device: { supportedInterfaces: {} } } },
      request: { type: 'IntentRequest', requestId: 'r', timestamp: new Date().toISOString(), locale: 'es-US',
        intent: { name: 'PreguntaIntent', slots: { texto: { name: 'texto', value: 'guarda' } } } },
    });
    assert.equal(hechos.length, delicada ? 0 : 1);
    assert.match(r.response.outputSpeech.ssml, delicada ? /¿Presiono comando\+s en Code\?/ : /Listo/);
  });
}

test('la repregunta espera sin pasar de los 10 s de silencio que admite Alexa', async () => {
  const skill = crearSkill({ mac: {}, preguntar: async () => ({}) });
  const r = await skill.invoke({
    version: '1.0',
    session: { new: true, sessionId: 's', attributes: {}, application: { applicationId: 'x' }, user: { userId: 'u' } },
    context: { System: { application: { applicationId: 'x' }, user: { userId: 'u' }, device: { supportedInterfaces: {} } } },
    request: { type: 'LaunchRequest', requestId: 'r', timestamp: new Date().toISOString(), locale: 'es-US' },
  });
  assert.equal(r.response.reprompt.outputSpeech.ssml.match(/<break time="10s"\/>/g).length, 1);
  assert.equal(r.response.shouldEndSession, false);
});

test('si Alexa adivina "salir" se pregunta, y solo se va con un sí', async () => {
  const { enviar } = montar(async () => ({ accion: 'ninguna', respuesta: 'Aquí sigo.' }));
  assert.match(await enviar('SalirIntent'), /¿Quiere que me vaya\?/);
  assert.match(await enviar('PreguntaIntent', 'alfred cuéntame un chiste'), /Aquí sigo/);
  await enviar('SalirIntent');
  assert.match(await enviar('AMAZON.YesIntent'), /Hasta luego/);
});

test('quita el nombre del principio antes de interpretar el pedido', async () => {
  let visto;
  const { enviar } = montar(async (t) => { visto = t; return { accion: 'ninguna', respuesta: 'Sí.' }; });
  await enviar('PreguntaIntent', 'alfred qué hora es');
  assert.equal(visto, 'qué hora es');
});

test('un "sí" sin nada por confirmar sigue la conversación', async () => {
  const vistos = [];
  const { enviar } = montar(async (t) => { vistos.push(t); return { accion: 'ninguna', respuesta: '¿Quiere otro?' }; });
  assert.match(await enviar('AMAZON.YesIntent'), /lo escucho/);
  await enviar('PreguntaIntent', 'un chiste');
  assert.match(await enviar('AMAZON.YesIntent'), /¿Quiere otro\?/);
  assert.deepEqual(vistos, ['un chiste', 'Sí']);
});

test('una respuesta lenta también se recoge diciendo "continuar" como frase o "sí"', async () => {
  for (const [intento, frase] of [['PreguntaIntent', 'continuar'], ['AMAZON.YesIntent']]) {
    let veces = 0;
    const { enviar } = montar(() => { veces += 1; return new Promise((r) => setTimeout(() => r({ accion: 'ninguna', respuesta: 'Ya está.' }), 60)); }, { limiteMs: 20 });
    assert.match(await enviar('PreguntaIntent', 'algo largo'), /diga continuar/);
    await new Promise((r) => setTimeout(r, 80));
    assert.match(await enviar(intento, frase), /Ya está\./);
    assert.equal(veces, 1);
  }
});

test('"cancela" con algo pendiente cancela eso sin salir', async () => {
  const { enviar, hechos } = montar(async () => evento);
  await enviar('AgendarIntent', 'dentista');
  assert.match(await enviar('AMAZON.CancelIntent'), /Cancelado/);
  assert.match(await enviar('AMAZON.CancelIntent'), /Hasta luego/);
  assert.equal(hechos.length, 0);
});

test('no repite el verbo si la frase ya lo trae', async () => {
  let visto;
  const { enviar } = montar(async (t) => { visto = t; return { accion: 'ninguna', respuesta: 'Sí.' }; });
  await enviar('AbrirIntent', 'puedes abrir google chrome');
  assert.equal(visto, 'puedes abrir google chrome');
  await enviar('AbrirIntent', 'google chrome');
  assert.equal(visto, 'Abre google chrome');
});

test('cierra todas las aplicaciones solo después de un sí', async () => {
  const cerradas = [];
  const { enviar } = montar(async () => ({ accion: 'cerrar_todas', respuesta: '' }), { mac: {
    listarAtajos: async () => [],
    abiertas: async () => [{ nombre: 'Calendario', archivo: 'Calendar.app' }, { nombre: 'Safari', archivo: 'Safari.app' }],
    cerrarApps: async (a) => { cerradas.push(...a); return 'Listo.'; },
  } });
  assert.match(await enviar('CerrarIntent', 'todas las aplicaciones'), /Calendario, Safari/);
  assert.deepEqual(cerradas, []);
  await enviar('AMAZON.NoIntent');
  assert.deepEqual(cerradas, []);
  await enviar('CerrarIntent', 'todas las aplicaciones');
  assert.match(await enviar('AMAZON.YesIntent'), /Listo/);
  assert.deepEqual(cerradas, ['Calendar.app', 'Safari.app']);
});
