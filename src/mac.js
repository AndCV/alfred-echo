import { crearAgentes } from './agentes.js';
import { mirar } from './claude.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { basename, join } from 'node:path';

const correr = promisify(execFile);
const APP = fileURLToPath(new URL('../mac/Ray.app', import.meta.url));

// Se abre como app para que macOS le dé sus propios permisos. "open" no devuelve
// el código de salida, así que cualquier texto en el archivo de errores es un fallo.
async function rayMac(...args) {
  const dir = await mkdtemp(join(tmpdir(), 'ray-'));
  const salida = join(dir, 'salida');
  const error = join(dir, 'error');
  try {
    await correr('open', ['-n', '-W', '-g', '--stdout', salida, '--stderr', error, APP, '--args', ...args], { timeout: 90_000 })
      .catch((e) => {
        // Si la app termina antes de que "open" empiece a esperarla, "open" falla aunque todo salió bien.
        // No se reintenta: se repetiría el clic o el texto.
        if (!/kevent\(\) failed: No such process/.test(e.message)) throw e;
      });
    const fallo = await readFile(error, 'utf8');
    if (fallo.trim()) throw new Error(fallo.trim());
    return await readFile(salida, 'utf8');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// El texto de la nota entra como argumento, no se mezcla con el código AppleScript.
const NOTA = `on run argv
  tell application "Notes" to make new note with properties {body:item 1 of argv}
end run`;
const html = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const CARPETAS = ['/Applications', '/Applications/Utilities', '/System/Applications', '/System/Applications/Utilities', join(homedir(), 'Applications')];
// macOS lo guarda aparte de las demás apps.
const FINDER = { nombre: 'Finder', ruta: '/System/Library/CoreServices/Finder.app' };
// Tailscale es el túnel de Alfred y el Finder es parte de macOS. El servidor corre aparte, en launchd.
const NO_CERRAR = ['tailscale', 'finder', 'ray'];
const normal = (t) => t.normalize('NFD').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();

const APODOS = { vscode: 'visualstudiocode', vsc: 'visualstudiocode', visualstudio: 'visualstudiocode', code: 'visualstudiocode' };

// Solo se aceptan aplicaciones instaladas; lo dictado nunca llega a una terminal.
export async function buscarApp(nombre, carpetas = CARPETAS) {
  const apps = [FINDER];
  for (const carpeta of carpetas) {
    const archivos = await readdir(carpeta).catch(() => []);
    for (const a of archivos) if (a.endsWith('.app')) apps.push({ nombre: a.slice(0, -4), ruta: join(carpeta, a) });
  }
  const buscado = APODOS[normal(nombre)] ?? normal(nombre);
  if (!buscado) return null;
  return apps.find((a) => normal(a.nombre) === buscado)
    ?? apps.find((a) => normal(a.nombre).endsWith(buscado)) // "Chrome" -> "Google Chrome"
    ?? null;
}

// Con AppKit y no con "tell application ... to quit", que se queda esperando si la app no contesta.
// Sin argumentos lista las apps con ventana; con nombres de archivo ("Safari.app") las cierra sin forzar
// y devuelve las que siguen abiertas a los 3 s, normalmente porque preguntan si guardar.
const APPS_ABIERTAS = `ObjC.import('AppKit');
function run(archivos) {
  const lista = $.NSWorkspace.sharedWorkspace.runningApplications;
  let apps = [];
  for (let i = 0; i < lista.count; i++) {
    const app = lista.objectAtIndex(i);
    if (app.bundleURL.isNil()) continue;
    const archivo = ObjC.unwrap(app.bundleURL.lastPathComponent);
    const elegida = archivos.length ? archivos.includes(archivo) : Number(app.activationPolicy) === 0;
    if (elegida) apps.push({ app, nombre: ObjC.unwrap(app.localizedName), archivo });
  }
  if (archivos.length) {
    apps.forEach((a) => a.app.terminate);
    for (let i = 0; i < 30 && apps.length; i++) {
      $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.1));
      apps = apps.filter((a) => !a.app.terminated);
    }
  }
  return JSON.stringify(apps.map(({ nombre, archivo }) => ({ nombre, archivo })));
}`;
async function appsAbiertas(...archivos) {
  const { stdout } = await correr('osascript', ['-l', 'JavaScript', '-e', APPS_ABIERTAS, ...archivos], { timeout: 6000 });
  return JSON.parse(stdout);
}
export const sePuedeCerrar = (archivo) => !NO_CERRAR.includes(normal(basename(archivo, '.app')));

const clave = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export function buscarAtajo(nombre, lista) {
  const candidatos = lista.filter((a) => clave(a) === clave(nombre));
  return candidatos.includes(nombre) ? nombre : candidatos.length === 1 ? candidatos[0] : null;
}

const MUSICA = new Map([
  ['reproducir', 'tell application "Music" to play'],
  ['pausar', 'tell application "Music" to pause'],
  ['siguiente', 'tell application "Music" to next track'],
  ['anterior', 'tell application "Music" to previous track'],
]);

const limpio = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
// Prefiere el nombre exacto, luego el que empieza así y por último el que lo contiene.
export function buscarElemento(pedido, nombres) {
  const p = limpio(pedido);
  if (!p) return null;
  return nombres.find((n) => limpio(n) === p) ?? nombres.find((n) => limpio(n).startsWith(p))
    ?? nombres.find((n) => limpio(n).includes(p)) ?? null;
}

async function listarAtajos() {
  const { stdout } = await correr('shortcuts', ['list'], { timeout: 3000 });
  return stdout.split(/\r?\n/).filter(Boolean);
}

export const mac = {
  ...crearAgentes(),
  frente: async () => (await rayMac('frente')).trim(),
  elementos: async () => JSON.parse(await rayMac('elementos')),
  activa: async () => JSON.parse(await rayMac('activa')),
  pulsar: (app, nombre) => rayMac('pulsar', app, nombre),
  escribir: (app, texto) => rayMac('escribir', app, texto),
  tecla: (app, tecla) => rayMac('tecla', app, tecla),
  verPantalla: async (pregunta) => {
    const dir = await mkdtemp(join(tmpdir(), 'alfred-'));
    try {
      const foto = join(dir, 'captura.jpg');
      await rayMac('captura', foto);
      await correr('sips', ['-Z', '1600', foto]);
      return await mirar(dir, pregunta);
    } finally {
      await rm(dir, { recursive: true, force: true }); // la captura no se conserva
    }
  },
  listarAtajos,
  atajo: async (nombre) => {
    const original = buscarAtajo(nombre, await listarAtajos());
    if (!original || original.startsWith('-')) return 'No encontré ese atajo.';
    await correr('shortcuts', ['run', original]);
    return 'Listo.';
  },
  musica: async (orden) => {
    const script = MUSICA.get(orden);
    if (!script) return 'No reconocí esa orden de música.';
    await correr('osascript', ['-e', script]);
    return 'Listo.';
  },
  apagarPantalla: async () => {
    await correr('pmset', ['displaysleepnow']);
    return 'Listo.';
  },
  // Reposo completo. Espera a que la respuesta llegue al Echo: al dormirse se corta el túnel.
  reposar: (esperaMs = 5000) => {
    setTimeout(() => {
      correr('pmset', ['sleepnow']).catch((e) => console.error(`No se pudo poner en reposo: ${e.message}`));
    }, esperaMs);
  },
  abrirChats: async () => {
    const abiertas = [];
    for (const nombre of ['WhatsApp', 'Telegram', 'Messages', 'Microsoft Teams', 'Slack', 'Discord']) {
      const app = await buscarApp(nombre);
      if (!app) continue;
      await correr('open', [app.ruta]);
      abiertas.push(app.nombre);
    }
    return abiertas.length ? 'Listo.' : 'No encontré aplicaciones de chat.';
  },
  reporte: async () => {
    try {
      return (await readFile(join(homedir(), 'Ray', 'reporte.txt'), 'utf8')).slice(0, 2500);
    } catch {
      return 'Todavía no hay ningún reporte.';
    }
  },
  abrirApp: async (nombre) => {
    const app = await buscarApp(nombre);
    if (!app) return `No encontré la aplicación ${nombre}.`;
    await correr('open', [app.ruta]);
    return 'Listo.';
  },
  cerrarApp: async (nombre) => {
    const app = await buscarApp(nombre);
    if (!app) return `No encontré la aplicación ${nombre}.`;
    return mac.cerrarApps([basename(app.ruta)]);
  },
  abiertas: async () => (await appsAbiertas()).filter((a) => sePuedeCerrar(a.archivo)),
  cerrarApps: async (archivos) => {
    const permitidas = archivos.filter(sePuedeCerrar);
    if (!permitidas.length) return `No cierro ${archivos.map((a) => basename(a, '.app')).join(', ')}.`;
    const quedan = await appsAbiertas(...permitidas);
    if (!quedan.length) return 'Listo.';
    return `Sin cerrar todavía: ${quedan.map((a) => a.nombre).join(', ')}. Quizá pregunte si quiere guardar algo.`;
  },
  abrirWeb: async (direccion) => {
    const url = URL.parse(direccion);
    if (url?.protocol !== 'https:') return 'Esa dirección no es válida.';
    await correr('open', [url.href]);
    return 'Listo.';
  },
  volumen: async (nivel) => {
    const n = Math.min(100, Math.max(0, Math.round(Number(nivel))));
    await correr('osascript', ['-e', 'on run argv\nset volume output volume (item 1 of argv as integer)\nend run', String(n)]);
    return 'Listo.';
  },
  agenda: async (inicio, fin) => JSON.parse(await rayMac('agenda', inicio, fin)),
  evento: (titulo, inicio, minutos) => rayMac('evento', titulo, inicio, String(minutos)),
  recordatorio: (titulo, inicio) => rayMac('recordatorio', titulo, ...(inicio ? [inicio] : [])),
  nota: (texto) => correr('osascript', ['-e', NOTA, html(texto)], { timeout: 30_000 }),
};
