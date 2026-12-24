// Lo que Alfred recuerda entre conversaciones. Es un archivo de texto en tu Mac: puedes leerlo o borrarlo.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export function crearMemoria(ruta = join(homedir(), 'Ray', 'memoria.json')) {
  let datos = { preferencias: [], turnos: [] };
  try { datos = { ...datos, ...JSON.parse(readFileSync(ruta, 'utf8')) }; } catch { /* todavía no existe */ }
  const guardar = () => {
    mkdirSync(dirname(ruta), { recursive: true });
    writeFileSync(ruta, JSON.stringify(datos, null, 2), { mode: 0o600 });
  };
  return {
    preferencias: () => datos.preferencias,
    recientes: () => datos.turnos.slice(-12),
    aprender(texto) {
      datos.preferencias = [...datos.preferencias, texto.slice(0, 300)].slice(-40);
      guardar();
    },
    anotar(persona, respuesta) {
      datos.turnos = [...datos.turnos,
        { quien: 'Persona', texto: persona.slice(0, 300) }, { quien: 'Alfred', texto: respuesta.slice(0, 300) }].slice(-30);
      guardar();
    },
  };
}
