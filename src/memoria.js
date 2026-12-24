// Lo que Alfred recuerda entre conversaciones. Es un archivo de texto en tu Mac: puedes leerlo o borrarlo.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

// El dictado ("escribe ...") es texto para otros: no sirve para aprender cómo se habla y puede ser privado.
const DICTADO = /^(escribe|escribir|teclea|dicta)\s/i;
const comoHabla = (turnos) => turnos.filter((t) => t.quien === 'Persona' && !DICTADO.test(t.texto)).map((t) => t.texto);

// Cada "cada" frases nuevas, "resumir" actualiza en segundo plano el perfil de cómo habla la persona.
export function crearMemoria(ruta = join(homedir(), 'Ray', 'memoria.json'), { resumir, cada = 12 } = {}) {
  let datos = { preferencias: [], turnos: [], perfil: '' };
  try { datos = { ...datos, ...JSON.parse(readFileSync(ruta, 'utf8')) }; } catch { /* todavía no existe */ }
  const guardar = () => {
    mkdirSync(dirname(ruta), { recursive: true });
    writeFileSync(ruta, JSON.stringify(datos, null, 2), { mode: 0o600 });
  };
  // La primera vez se aprovecha lo que ya se había hablado.
  if (!datos.frases) {
    datos.frases = comoHabla(datos.turnos);
    datos.nuevas = datos.frases.length;
  }
  let resumiendo = false;
  async function actualizarPerfil() {
    if (!resumir || resumiendo || datos.nuevas < cada) return;
    resumiendo = true;
    const vistas = datos.nuevas;
    try {
      datos.perfil = (await resumir(datos.perfil, datos.frases)).slice(0, 1500);
      datos.nuevas -= vistas;
      guardar();
    } catch (e) {
      console.error(`no pude actualizar el perfil: ${e.message}`);
    } finally {
      resumiendo = false;
    }
  }
  actualizarPerfil();
  return {
    preferencias: () => datos.preferencias,
    perfil: () => datos.perfil,
    recientes: () => datos.turnos.slice(-12),
    aprender(texto) {
      datos.preferencias = [...datos.preferencias, texto.slice(0, 300)].slice(-40);
      guardar();
    },
    anotar(persona, respuesta) {
      datos.turnos = [...datos.turnos,
        { quien: 'Persona', texto: persona.slice(0, 300) }, { quien: 'Alfred', texto: respuesta.slice(0, 300) }].slice(-30);
      const [frase] = comoHabla([{ quien: 'Persona', texto: persona.slice(0, 300) }]);
      if (frase) {
        datos.frases = [...datos.frases, frase].slice(-60);
        datos.nuevas += 1;
      }
      guardar();
      actualizarPerfil();
    },
  };
}
