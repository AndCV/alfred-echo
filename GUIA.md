# Alfred en tu Echo: puesta en marcha

Echo → Alexa → Tailscale Funnel → tu Mac → Claude (tu plan Pro) → respuesta

Ejecuta los comandos en la app **Terminal**, dentro de esta carpeta:

    cd alfred-echo   # la carpeta donde clonaste el proyecto

## 1. Permisos de calendario y recordatorios

    npm run build:mac
    open -W mac/Ray.app --args permisos

Acepta los avisos de macOS. Si no aparecen y dice "Sin permiso", revisa
Ajustes del Sistema > Privacidad y seguridad > Calendarios y Recordatorios.

La primera nota que dictes pedirá permiso para controlar la app Notas.

## 2. Crear la skill

1. Entra a https://developer.amazon.com/alexa/console/ask con la misma cuenta del Echo.
2. **Create Skill**: nombre `Ray`, idioma **Español (Estados Unidos), es-US**, también en tu Echo, *Other*, modelo **Custom**,
   alojamiento **Provision your own**, plantilla *Start from Scratch*.
3. **Build > Interaction Model > JSON Editor**: pega `modelo-interaccion-es.json`, *Save* y *Build skill*.
4. Copia el ID de la skill (empieza por `amzn1.ask.skill.`).

## 3. Configurar y arrancar el servidor

    cp .env.example .env
    open -e .env          # pega el ID en ALEXA_SKILL_ID y guarda
    npm start

Déjalo abierto. Para apagar Ray, pulsa Control+C.

## 4. Abrir el túnel

    brew install --cask tailscale-app

Abre Tailscale, crea tu cuenta (plan gratuito Personal) e inicia sesión. Luego, en otra ventana:

    /Applications/Tailscale.app/Contents/MacOS/Tailscale funnel --bg 3939

La primera vez te da un enlace para activar Funnel. Al terminar muestra una dirección
`https://....ts.net`. Esa dirección es pública; el servidor solo acepta peticiones
firmadas por Amazon y con el ID de tu skill.

Para cerrar el túnel:

    /Applications/Tailscale.app/Contents/MacOS/Tailscale funnel reset

## 5. Conectar Alexa con tu Mac

En la consola de Alexa, **Build > Endpoint**:

- Tipo **HTTPS**, *Default Region*: tu dirección de Tailscale terminada en `/alexa`
- Certificado: *My development endpoint has a certificate from a trusted certificate authority*
- *Save Endpoints*

En la pestaña **Test**, cambia *Off* a **Development**.

## Cómo se usa

"Alexa, abre Alfred", y después:

| Di | Ejemplo |
|---|---|
| dime, pregunta, explícame, busca | "dime por qué el cielo es azul" |
| qué tengo | "qué tengo mañana" |
| agenda | "agenda dentista el lunes a las tres de la tarde" (responde "sí" o "no") |
| recuérdame | "recuérdame llamar a mamá hoy a las ocho" (responde "sí" o "no") |
| anota | "anota comprar café" |
| abre, cierra | "abre Safari", "cierra Música" |
| cierra todas las aplicaciones | dice cuáles hay abiertas y las cierra si responde "sí" (menos Finder y Tailscale) |
| en la mac | "en la mac pon el volumen en treinta" |
| ejecuta el atajo | "ejecuta el atajo Buenos días" |
| música | "música reproducir", "música pausar", "música siguiente", "música anterior" |
| apaga | "apaga la pantalla" |
| pon en reposo | "pon en reposo la mac" (Alfred se desconecta solo y la Mac se duerme a los 5 segundos; no responde hasta que la despiertes) |
| delega | "delega a Codex preparar un informe sobre energía solar" |
| cómo va | "cómo va la tarea" |
| continuar | cuando diga que sigue trabajando |
| Alexa, para | salir |

## Memoria y órdenes rápidas

Di "aprende que me gustan las respuestas cortas" para guardar una preferencia.
Alfred recuerda las últimas conversaciones en `~/Ray/memoria.json`; borra ese archivo para que olvide.
Abrir y cerrar apps, música, volumen y apagar pantalla no pasan por Claude: son casi inmediatos.

## Aviso cuando una IA responde

`sh scripts/instalar-avisos.sh` hace que la Mac lo diga en voz alta y muestre una notificación cada vez que
Claude Code o Codex terminan de responder. Para quitarlo: `sh scripts/instalar-avisos.sh quitar`.
No cubre los chats web. El Echo no puede avisar por su cuenta; solo suena si es la salida de audio de la Mac.

## Pantalla

- "qué ves en mi pantalla": toma una captura, la envía a Claude y la borra. Puede pedir "continuar".
- "escribe hola": escribe directamente. "pulsa Aceptar", "baja la página": directo, salvo en las apps delicadas.
- Escribe en cualquier app, pero nunca pulsa intro por sí mismo al escribir.
- En Terminal, editores (VS Code incluido), Claude, ajustes y gestores de contraseñas pide "sí" antes de un clic o una tecla.
- Atajos de teclado: "dime guarda el archivo", "dime abre la paleta de comandos". Actúan sobre la app que está al frente.
- En espera: tras responder, Alfred mantiene la sesión abierta unos segundos más (una pausa de 10 s, el
  máximo que admite Alexa, y "¿Sigue ahí?").
- Estilo: cada 12 frases Claude resume cómo habla usted y lo guarda en `~/Ray/memoria.json` (campo `perfil`).
  El dictado no se usa. Alfred solo recibe texto: no oye el tono de voz.
- Para salir: "apágate", "salte de alfred" o "desconéctate de alfred".

Permisos (Ajustes del Sistema > Privacidad y seguridad): activa **Ray** en *Grabación de pantalla*
y en *Accesibilidad*. Cualquiera cerca del Echo puede preguntar qué hay en tu pantalla.

## Reporte al abrir la Mac

    ./scripts/instalar-reporte.sh          # activar
    ./scripts/instalar-reporte.sh quitar   # desactivar

Incluye el dólar (Hacienda), el combustible (RECOPE, Costa Rica), el clima y noticias de IA.
Sale al iniciar sesión y al despertar la Mac, como máximo cada 30 minutos: se abre en TextEdit,
sin voz. Para oírlo, abra Alfred y diga "mi reporte". Con `"hablar":true` la Mac lo lee sola. Las ciudades y opciones van en `~/Ray/reporte.json`:

    {"ciudades":[{"nombre":"San José","lat":9.933,"lon":-84.083}],"hablar":false,"minutosEntreReportes":30}

Dentro de Alfred, "mi reporte" lo lee y "abre mis chats" abre las apps de mensajería.

## Arranque automático

    ./scripts/instalar-servidor.sh          # activar, o actualizar tras cambiar el código
    ./scripts/instalar-servidor.sh quitar   # desactivar

Copia Alfred a `~/Ray/app`; el registro queda en `~/Ray/alfred.log`. Con esto no hace falta `npm start`.
Activa también en Tailscale la opción de abrirse al iniciar sesión.

## Ten en cuenta

- Con la Mac en reposo, Alexa funciona normal y solo "ray" da error.
- Cualquiera cerca del Echo puede oír tu agenda o pedirle cosas.
- Cada petición gasta parte del límite de tu plan Pro.
- Ray envía a Claude los nombres de tus atajos para elegir entre los instalados.
  Antes de responder «sí», comprueba el nombre. Un atajo puede enviar mensajes.
  Música puede pedir permiso de automatización la primera vez.
- Para delegar, instala e inicia sesión en Claude Code o Codex según corresponda.
  Si omites el agente, Ray elige Claude. Escucha el agente y la tarea antes de
  confirmar. Los agentes pueden crear y editar archivos. Claude puede buscar
  en internet y Codex puede ejecutar comandos dentro de su entorno restringido.
- Ray acepta una tarea a la vez, con un máximo de 15 minutos. Al terminar,
  muestra una notificación y deja el resultado en `~/Ray/tareas/<fecha-hora>/resultado.md`.
  «Cómo va la tarea» lee el estado y, si terminó bien, el inicio del resultado.
  El estado se pierde al reiniciar el servidor. Los archivos se conservan.
- Uso solo personal: no compartas la skill, porque funciona con tu suscripción.

## Desarrollo

    npm test              # pruebas de la skill
    npm run build:mac     # recompila el ayudante de calendario
