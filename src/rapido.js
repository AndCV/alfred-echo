// Órdenes simples que se resuelven sin preguntar a Claude (respuesta casi inmediata).
import { buscarApp } from './mac.js';

const APPS = {
  'música': 'Music', calendario: 'Calendar', notas: 'Notes', recordatorios: 'Reminders', correo: 'Mail',
  navegador: 'Safari', ajustes: 'System Settings', calculadora: 'Calculator', 'fotos': 'Photos',
};

const LUGAR = /^(?:en|dentro de) (?:la |el |mi )?(?:terminal|consola|visual|vscode|code|editor|chat|navegador|notas|safari|chrome|buscador)|\ben (?:la |el |mi )?(?:terminal|consola|visual studio|vscode|editor)(?: de .*)?$/i;
const PRESENTE = /^(?:alfred|(?:sí )?(?:aquí|acá) (?:estoy|sigo))$/;
const PANTALLA = /^(?:me )?(?:puedes |podés |puede )?(?:mira|mirar|ve|ver|dime|decirme|léeme|leerme|describe|describir|qué)(?=\s).*\b(?:ves|hay|estamos viendo|estoy viendo|dice|aparece|sale)\b.*\bpantalla\b/;

const MAC = '(?:la |el |mi )?(?:mac|macbook|computadora|compu|laptop)';
const REPOSO = new RegExp(`^(?:en la mac:? )?(?:me )?(?:puedes |puede |podés )?(?:(?:pon|poner|ponga|poné) (?:${MAC} (?:en reposo|a dormir)|(?:en reposo|a dormir)(?: a)?(?: ${MAC})?)|(?:ponla|ponerla|póngala) (?:en reposo|a dormir)|(?:duerme|dormir|suspende|suspender) (?:a )?${MAC})(?: por favor)?$`);

export async function rapido(texto, buscar = buscarApp) {
  // Dictado: se respeta lo que se dijo, sin pasar por Claude.
  const dictado = texto.trim().match(/^(?:escribe|escribir|teclea|dicta)\s+(.+)$/i);
  // "escribe en la terminal ..." dice dónde, no qué: eso lo interpreta Claude.
  if (dictado && !LUGAR.test(dictado[1])) return { accion: 'escribir', titulo: dictado[1] };
  const t = texto.toLowerCase().replace(/[.,¿?¡!]/g, '').trim();
  if (PRESENTE.test(t)) return { accion: 'ninguna', respuesta: 'Dígame, lo escucho.' };
  // Mirar la pantalla ya tarda varios segundos: se ahorra la consulta previa para no pasar el límite de Alexa.
  if (PANTALLA.test(t)) return { accion: 'ver_pantalla' };
  let m;
  if (/^(abre|abrir|ábreme|abre todos) (mis |los )?chats$/.test(t)) return { accion: 'abrir_chats' };
  if (/^(?:dime |dame |léeme )?(?:mi |el )?reporte(?: del día| de hoy)?$/.test(t)) return { accion: 'reporte' };
  if (/^(?:me )?(?:puedes |puede |podés )?(?:cierra|cerrar|ciérrame) (?:todo|(?:todas )?(?:las |mis )?(?:aplicaciones|apps)(?: abiertas)?|todos (?:los |mis )?programas)$/.test(t)) return { accion: 'cerrar_todas' };
  if ((m = t.match(/^(?:me )?(?:puedes |puede |podés )?(abre|abrir|ábreme|cierra|cerrar|ciérrame) (?:la app |la aplicación |el |la |las |los )?(.+)$/))) {
    const nombre = APPS[m[2]] ?? m[2];
    if (!(await buscar(nombre))) return null; // puede ser una web u otra cosa: decide Claude
    return { accion: m[1].startsWith('c') || m[1] === 'ciérrame' ? 'cerrar_app' : 'abrir_app', titulo: nombre };
  }
  if ((m = t.match(/^(?:controla la música |música )?(reproducir|pausar|siguiente|anterior)(?: la música| canción)?$/))) {
    return { accion: 'musica', titulo: m[1] };
  }
  if (REPOSO.test(t)) return { accion: 'reposo' };
  if (/^apaga (la )?pantalla$/.test(t)) return { accion: 'apagar_pantalla' };
  if ((m = t.match(/^(?:en la mac )?(?:pon |sube |baja )?(?:el )?volumen (?:de la mac )?(?:en |al |a )?(\d{1,3})$/))) {
    return { accion: 'volumen', nivel: Number(m[1]) };
  }
  return null;
}
