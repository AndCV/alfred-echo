import express from 'express';
import { ExpressAdapter } from 'ask-sdk-express-adapter';
import { crearSkill } from './skill.js';
import { preguntar, resumirEstilo } from './claude.js';
import { mac } from './mac.js';
import { crearMemoria } from './memoria.js';
import { rapido } from './rapido.js';

const { ALEXA_SKILL_ID, PUERTO = '3939', MODELO, VOZ } = process.env;
if (!ALEXA_SKILL_ID) {
  console.error('Falta ALEXA_SKILL_ID en .env');
  process.exit(1);
}

const skill = crearSkill({
  skillId: ALEXA_SKILL_ID,
  mac,
  voz: VOZ ?? 'Miguel',
  memoria: crearMemoria(undefined, { resumir: resumirEstilo }),
  atajoLocal: rapido,
  preguntar: (texto, historial, atajos, preferencias, perfil) =>
    preguntar(texto, historial, { atajos, preferencias, perfil, modelo: MODELO || undefined }),
});

const app = express();
// Los dos "true" exigen firma de Amazon y hora reciente en cada petición.
// Una línea por petición: estado y tiempo, sin lo que dijiste.
app.use((req, res, next) => {
  const inicio = Date.now();
  res.on('close', () => console.log(new Date().toISOString(), req.method, req.path, res.statusCode, `${Date.now() - inicio} ms`,
    res.writableFinished ? '' : '(cortada)'));
  next();
});
app.post('/alexa', new ExpressAdapter(skill, true, true).getRequestHandlers());
// Solo escucha en la propia Mac; desde fuera se llega únicamente por el túnel.
app.listen(Number(PUERTO), '127.0.0.1', () => console.log(`Alfred escuchando en 127.0.0.1:${PUERTO}`));
