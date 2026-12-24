import { buscarAtajo, buscarElemento } from './mac.js';
import Alexa from 'ask-sdk-core';

// Alexa corta a los ~8 s. Pasado este tiempo se pide "continuar".
const LIMITE_MS = 6500;
// Verbo que Alexa quita de la frase y que Claude necesita para entenderla.
const VERBOS = {
  PreguntaIntent: '',
  RecordarIntent: 'Recuérdame ',
  AnotarIntent: 'Anota ',
  AgendarIntent: 'Agenda ',
  AgendaIntent: '¿Qué tengo en el calendario ',
  AbrirIntent: 'Abre ',
  CerrarIntent: 'Cierra ',
  AtajoIntent: 'Ejecuta el atajo ',
  MusicaIntent: 'Controla la música ',
  ApagarIntent: 'Apaga ',
  DelegarIntent: 'Delega ',
  EstadoTareaIntent: 'Cómo va ',
  MacIntent: 'En la Mac: ',
  LibreIntent: '',
  EscribirIntent: 'Escribe ',
};
const NO_ENTENDI = 'No le entendí bien. ¿Me lo repite?';
// Con una respuesta en camino, cualquiera de estas frases la recoge.
const CONTINUA = /^(?:continuar|contin[uú]a|sigue|ya(?: está)?|listo|dime|dígame|qué pasó|y entonces|sí)$/i;
const MAX_TURNOS = 6;
// Alarga la espera antes de cerrar. Alexa no admite más de 10 s de silencio, ni sumando pausas seguidas:
// si se pasa, rechaza toda la respuesta.
const SILENCIO = '<break time="10s"/>';
// Las confirmaciones cortas, con algo de sarcasmo.
const LISTOS = ['Listo. De nada.', 'Listo. Qué difícil, casi sudo.', 'Listo, su majestad.',
  'Listo. Otra hazaña para mi currículum.', 'Listo. Sus dedos pueden seguir descansando.'];
const SALUDOS = ['A la orden. ¿Qué se le ofrece ahora?', 'Aquí estoy, como si tuviera otra opción. Dígame.',
  'Alfred al servicio. Sorpréndame.'];
const alAzar = (lista) => lista[Math.floor(Math.random() * lista.length)];

// "apágate", "salte de alfred", "cierra alfred"... terminan la conversación.
const SALIR = /^(?:para|párate|detente|basta|termina|vete|váyase|chao|apáguese|sálgase|desconéctese|ciérrese|eso es todo|apágate|apaga|salte|sal|salir|desconéctate|desconecta|desconectar|cierra|ciérrate|adiós|hasta luego)(?: (?:de |a )?alfred)?$/;
const ESPERA_OBJETO = ['apaga', 'cierra']; // a secas les falta decir qué
// Dentro de la sesión sobra llamarlo por su nombre.
const sinNombre = (t) => String(t).replace(/^\s*(?:oye )?alfred[,\s]+/i, '');

export function esDespedida(dicho) {
  const t = sinNombre(String(dicho ?? '').toLowerCase().replace(/[.,!¡]/g, '')).trim();
  return SALIR.test(t) && !ESPERA_OBJETO.includes(t);
}

export const paraVoz = (t) =>
  String(t).replace(/[*_#`|<>]/g, '').replace(/&/g, ' y ').replace(/\s+/g, ' ').trim();

const hora = (iso) => new Date(iso).toLocaleTimeString('es', { hour: 'numeric', minute: '2-digit' });
const dia = (iso) => new Date(iso).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' });
const conHora = (iso) => `el ${dia(iso)} a las ${hora(iso)}`;
const valida = (f) => /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(f ?? '');

function leerAgenda(eventos) {
  if (!eventos.length) return 'No tienes nada en el calendario para ese periodo.';
  const lista = eventos.slice(0, 5).map((e) =>
    e.todoElDia ? `${e.titulo}, todo el día ${dia(e.inicio)}` : `${e.titulo}, ${conHora(e.inicio)}`);
  const resto = eventos.length > 5 ? ` Y ${eventos.length - 5} más.` : '';
  return `Tienes ${lista.join('; ')}.${resto}`;
}

const SIN_MEMORIA = { preferencias: () => [], recientes: () => [], perfil: () => '', aprender() {}, anotar() {} };

export function crearSkill({ preguntar, mac, skillId, voz = 'Miguel', limiteMs = LIMITE_MS, memoria = SIN_MEMORIA, atajoLocal = async () => null }) {
  const lentas = new Map(); // sessionId -> respuesta de Claude todavía en camino

  // Voces de Amazon Polly en español: Miguel, Lupe, Penelope, Mia, Enrique, Lucia, Conchita.
  const conVoz = (t) => (voz ? `<voice name="${voz}">${t}</voice>` : t);
  const decir = (h, texto, repregunta = '¿Sigue ahí?') =>
    h.responseBuilder.speak(conVoz(paraVoz(texto === 'Listo.' ? alAzar(LISTOS) : texto)))
      .reprompt(conVoz(`${SILENCIO}${repregunta}`)).getResponse();
  const despedir = (h, texto) =>
    h.responseBuilder.speak(conVoz(paraVoz(texto))).withShouldEndSession(true).getResponse();
  const tipo = (h) => Alexa.getRequestType(h.requestEnvelope);
  const esIntent = (h, ...nombres) =>
    tipo(h) === 'IntentRequest' && nombres.includes(Alexa.getIntentName(h.requestEnvelope));
  const sesion = (h) => h.requestEnvelope.session.sessionId;
  const manejador = (canHandle, handle) => ({ canHandle, handle });

  // Espera la tarea; si tarda demasiado la guarda para "continuar".
  async function conLimite(h, tarea) {
    let reloj;
    const tarde = new Promise((r) => { reloj = setTimeout(() => r(null), limiteMs); });
    const resultado = await Promise.race([tarea.then((r) => ({ r }), (e) => ({ e })), tarde]);
    clearTimeout(reloj);
    if (!resultado) {
      lentas.set(sesion(h), tarea);
      return decir(h, 'Estoy en eso. En unos segundos diga continuar.', 'Ya casi. Diga continuar y se lo cuento.');
    }
    lentas.delete(sesion(h));
    if (resultado.e) {
      console.error(resultado.e.message);
      return decir(h, 'No pude completar eso. Revisa el registro en la Mac.');
    }
    if ((await tarea.datos).fin) {
      mac.reposar(); // se duerme unos segundos después, cuando la respuesta ya salió
      return despedir(h, resultado.r);
    }
    return decir(h, resultado.r);
  }

  // Clics, teclas y texto en la app activa. En las apps delicadas, clics y teclas piden "sí".
  async function prepararPantalla(attrs, d) {
    if (d.accion === 'escribir') {
      const app = await mac.frente();
      try {
        await mac.escribir(app, d.titulo);
      } catch (e) {
        if (e.message.includes('demasiado corto')) return 'Ahí no escribo textos tan cortos.';
        throw e;
      }
      return 'Listo.';
    }
    let titulo = d.titulo;
    const { app, delicada, nombres } = d.accion === 'pulsar' ? await mac.elementos() : await mac.activa();
    if (d.accion === 'pulsar') {
      titulo = buscarElemento(d.titulo, nombres);
      if (!titulo) return `No veo ${d.titulo} en ${app}.`;
    }
    // Borrar o cerrar de golpe no se deshace fácil: también se confirma.
    const destructiva = d.accion === 'tecla' && /borrar|comando\+(?:.*\+)?q$/.test(titulo);
    if (!delicada && !destructiva) {
      await mac[d.accion](app, titulo);
      return 'Listo.';
    }
    attrs.pendiente = { accion: d.accion, titulo, app };
    return `¿${d.accion === 'pulsar' ? 'Pulso' : 'Presiono'} ${titulo} en ${app}?`;
  }

  // Convierte lo que decidió Claude en una frase, ejecutando lo que no necesita confirmación.
  async function actuar(attrs, d, atajos, texto) {
    if (d.accion === 'abrir_chats') return mac.abrirChats();
    if (d.accion === 'reporte') return mac.reporte();
    if (d.accion === 'ver_pantalla') return mac.verPantalla(texto);
    if (['pulsar', 'escribir', 'tecla'].includes(d.accion) && d.titulo) return prepararPantalla(attrs, d);
    if (d.accion === 'aprender' && d.titulo) {
      memoria.aprender(d.titulo);
      return 'Entendido, lo tendré en cuenta.';
    }
    if (d.accion === 'atajo') {
      const titulo = buscarAtajo(d.titulo ?? '', atajos);
      if (!titulo || titulo.startsWith('-')) return 'No encontré ese atajo.';
      attrs.pendiente = { accion: 'atajo', titulo };
      return `¿Ejecuto el atajo ${titulo}?`;
    }
    if (d.accion === 'delegar') {
      const agente = d.agente ?? 'claude';
      if (!['claude', 'codex'].includes(agente) || !paraVoz(d.titulo ?? '')) return 'No entendí la tarea.';
      attrs.pendiente = { accion: 'delegar', agente, titulo: d.titulo };
      return `¿Le encargo a ${agente === 'claude' ? 'Claude' : 'Codex'} la tarea de ${d.titulo}?`;
    }
    if (d.accion === 'musica') return mac.musica(d.titulo);
    if (d.accion === 'apagar_pantalla') return mac.apagarPantalla();
    if (d.accion === 'reposo') return 'Listo. Hasta luego.'; // el reposo empieza al entregar la respuesta
    if (d.accion === 'estado_tarea') return mac.estadoTarea();
    if (d.accion === 'agenda' && valida(d.inicio) && valida(d.fin)) {
      return leerAgenda(await mac.agenda(d.inicio, d.fin));
    }
    if (d.accion === 'nota' && d.titulo) {
      await mac.nota(d.titulo);
      return `Anotado: ${d.titulo}.`;
    }
    if (d.accion === 'evento' && d.titulo && valida(d.inicio)) {
      attrs.pendiente = d;
      return `¿Agendo ${d.titulo} ${conHora(d.inicio)}?`;
    }
    if (d.accion === 'recordatorio' && d.titulo) {
      attrs.pendiente = d;
      return `¿Te recuerdo ${d.titulo}${valida(d.inicio) ? ` ${conHora(d.inicio)}` : ''}?`;
    }
    if (d.accion === 'abrir_app' && d.titulo) return mac.abrirApp(d.titulo);
    if (d.accion === 'cerrar_app' && d.titulo) return mac.cerrarApp(d.titulo);
    if (d.accion === 'cerrar_todas') {
      const apps = await mac.abiertas();
      if (!apps.length) return 'No hay aplicaciones abiertas.';
      attrs.pendiente = { accion: 'cerrar_todas', archivos: apps.map((a) => a.archivo) };
      return `¿Cierro todo? Tiene abierto: ${apps.map((a) => a.nombre).join(', ')}.`;
    }
    if (d.accion === 'abrir_web' && d.titulo) return mac.abrirWeb(d.titulo);
    if (d.accion === 'volumen' && Number.isInteger(d.nivel)) return mac.volumen(d.nivel);
    return d.respuesta;
  }

  const dichoEn = (h) => Alexa.getSlotValue(h.requestEnvelope, 'texto') ?? Alexa.getSlotValue(h.requestEnvelope, 'frase');
  // Un "sí" o "no" sin nada por confirmar contesta a lo último que preguntó Alfred: también va a Claude.
  const SUELTAS = { 'AMAZON.YesIntent': 'Sí', 'AMAZON.NoIntent': 'No' };
  const consulta = manejador(
    (h) => esIntent(h, ...Object.keys(VERBOS), ...Object.keys(SUELTAS)),
    (h) => {
      const nombre = Alexa.getIntentName(h.requestEnvelope);
      const dicho = SUELTAS[nombre] ?? dichoEn(h);
      if (!dicho) return decir(h, NO_ENTENDI);
      if (SUELTAS[nombre] && !h.attributesManager.getSessionAttributes().historial) return decir(h, 'Dígame, lo escucho.');
      const frase = sinNombre(dicho);
      // "puedes abrir..." ya trae su verbo: no se antepone otro.
      const texto = /^(?:me )?(?:puedes|puede|podés) /i.test(frase) ? frase : (VERBOS[nombre] ?? '') + frase;
      const attrs = h.attributesManager.getSessionAttributes();
      delete attrs.pendiente; // una petición nueva cancela lo que esperaba confirmación
      const historial = attrs.historial ?? memoria.recientes();
      const tarea = atajoLocal(texto).then(async (directa) => {
        const atajos = directa ? [] : await mac.listarAtajos().catch(() => []);
        const decision = directa ?? await preguntar(texto, historial, atajos, memoria.preferencias(), memoria.perfil());
        const frase = await actuar(attrs, decision, atajos, texto);
        memoria.anotar(texto, frase);
        attrs.historial = [...historial, { quien: 'Persona', texto }, { quien: 'Alfred', texto: frase }]
          .slice(-MAX_TURNOS * 2);
        // Con la Mac en reposo no queda nada que conversar: se cierra la sesión.
        return { frase, attrs, fin: decision.accion === 'reposo' };
      });
      return conLimite(h, guardar(h, tarea));
    },
  );

  // Al terminar la tarea copia sus datos a la sesión y deja solo la frase.
  function guardar(h, tarea) {
    let actual = h;
    const envuelta = tarea.then(({ frase, attrs }) => {
      actual.attributesManager.setSessionAttributes(attrs);
      return frase;
    });
    envuelta.usar = (nuevo) => { actual = nuevo; };
    envuelta.datos = tarea;
    return envuelta;
  }

  const continuar = manejador(
    (h) => esIntent(h, 'ContinuarIntent') || (lentas.has(sesion(h)) && !h.attributesManager.getSessionAttributes().pendiente
      && (esIntent(h, 'AMAZON.YesIntent') || (esIntent(h, ...Object.keys(VERBOS)) && CONTINUA.test(sinNombre(dichoEn(h) ?? '').trim())))),
    async (h) => {
      const tarea = lentas.get(sesion(h));
      // Sin nada pendiente, casi siempre es que Alexa entendió otra cosa.
      if (!tarea) return decir(h, NO_ENTENDI);
      tarea.usar(h);
      const respuesta = await conLimite(h, tarea);
      // Si ya había terminado, hay que copiar los datos a esta petición.
      if (!lentas.has(sesion(h))) {
        const datos = await tarea.datos.catch(() => null);
        if (datos) h.attributesManager.setSessionAttributes(datos.attrs);
      }
      return respuesta;
    },
  );

  // Con algo por confirmar, "sí escríbelo" o "dale" llegan como frase libre.
  const responde = (h, patron) => tipo(h) === 'IntentRequest'
    && Boolean(h.attributesManager.getSessionAttributes().pendiente)
    && patron.test(String({ 'AMAZON.YesIntent': 'sí', 'AMAZON.NoIntent': 'no', 'AMAZON.CancelIntent': 'cancela' }[
      Alexa.getIntentName(h.requestEnvelope)] ?? dichoEn(h) ?? '').trim());
  const AFIRMA = /^(s[ií]|dale|claro|hazlo|adelante|confirmo|correcto|ok|okay)(?![a-záéíóúñ])/i;
  const NIEGA = /^(no|cancela|d[eé]jalo)(?![a-záéíóúñ])/i;

  const confirmar = manejador(
    (h) => responde(h, AFIRMA),
    async (h) => {
      const attrs = h.attributesManager.getSessionAttributes();
      const p = attrs.pendiente;
      delete attrs.pendiente;
      if (p.accion === 'salir') return adios(h);
      try {
        if (p.accion === 'atajo') {
          const tarea = mac.atajo(p.titulo).then((frase) => ({ frase, attrs }));
          return conLimite(h, guardar(h, tarea));
        }
        if (['pulsar', 'escribir', 'tecla'].includes(p.accion)) {
          await mac[p.accion](p.app, p.titulo);
          return decir(h, 'Listo.');
        }
        if (p.accion === 'cerrar_todas') return decir(h, await mac.cerrarApps(p.archivos));
        if (p.accion === 'delegar') return decir(h, await mac.delegar(p.agente, p.titulo));
        if (p.accion === 'evento') await mac.evento(p.titulo, p.inicio, p.minutos || 60);
        else await mac.recordatorio(p.titulo, valida(p.inicio) ? p.inicio : undefined);
        return decir(h, 'Listo.');
      } catch (e) {
        console.error(e.message);
        return decir(h, 'No pude hacerlo. Revisa los permisos en la Mac.');
      }
    },
  );

  const negar = manejador(
    (h) => responde(h, NIEGA),
    (h) => {
      delete h.attributesManager.getSessionAttributes().pendiente;
      return decir(h, 'Cancelado.');
    },
  );

  const abrir = manejador(
    (h) => tipo(h) === 'LaunchRequest',
    (h) => decir(h, alAzar(SALUDOS)),
  );
  function pideSalir(h) {
    if (!esIntent(h, ...Object.keys(VERBOS))) return false;
    const nombre = Alexa.getIntentName(h.requestEnvelope);
    const dicho = Alexa.getSlotValue(h.requestEnvelope, 'texto') ?? Alexa.getSlotValue(h.requestEnvelope, 'frase');
    return dicho !== undefined && dicho !== null && esDespedida(VERBOS[nombre] + sinNombre(dicho));
  }
  const adios = (h) => despedir(h, 'Hasta luego.');
  const salir = manejador(
    (h) => esIntent(h, 'AMAZON.StopIntent', 'AMAZON.CancelIntent') || pideSalir(h),
    adios,
  );
  // "SalirIntent" no trae las palabras: Alexa a veces lo adivina ante un pedido cualquiera. Se pregunta.
  const dudaSalir = manejador(
    (h) => esIntent(h, 'SalirIntent'),
    (h) => {
      const attrs = h.attributesManager.getSessionAttributes();
      if (attrs.pendiente?.accion === 'salir') return adios(h);
      attrs.pendiente = { accion: 'salir' };
      return decir(h, '¿Quiere que me vaya? Si no, repita lo que pidió.');
    },
  );
  const noEntendi = manejador((h) => esIntent(h, 'AMAZON.FallbackIntent'), (h) => decir(h, NO_ENTENDI));
  const otra = manejador(
    (h) => tipo(h) === 'IntentRequest',
    (h) => decir(h, 'Empieza con: dime, abre, cierra, en la mac, recuérdame, anota, agenda, ejecuta el atajo, música, apaga, delega o cómo va.'),
  );
  const fin = manejador(
    (h) => tipo(h) === 'SessionEndedRequest',
    (h) => {
      // Si Alexa rechazó una respuesta, aquí llega el motivo.
      const { error } = h.requestEnvelope.request;
      if (error) console.error(`Alexa cerró la sesión: ${error.type}: ${error.message}`);
      // Pidió reposo, Claude tardó y no llegó a decir "continuar": se cumple igual.
      lentas.get(sesion(h))?.datos.then(({ fin: reposo }) => { if (reposo) mac.reposar(); }, () => {});
      lentas.delete(sesion(h));
      return h.responseBuilder.getResponse();
    },
  );

  // Una línea por petición con su tipo, sin lo que se dijo: sirve para saber qué mandó Alexa.
  const registrar = {
    process(h) {
      const { type, intent, reason } = h.requestEnvelope.request;
      console.log(new Date().toISOString(), 'alexa', type, intent?.name ?? reason ?? '');
    },
  };
  const constructor = Alexa.SkillBuilders.custom()
    .addRequestInterceptors(registrar)
    .addRequestHandlers(abrir, negar, salir, dudaSalir, confirmar, continuar, consulta, noEntendi, otra, fin)
    .addErrorHandlers({
      canHandle: () => true,
      handle: (h, e) => { console.error(e); return decir(h, 'Hubo un problema.'); },
    });
  if (skillId) constructor.withSkillId(skillId);
  return constructor.create();
}
