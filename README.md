# Alfred: tu Amazon Echo conectado a Claude y a tu Mac

Skill privada de Alexa, en español, que convierte el Echo en un asistente tipo mayordomo.
Usa tu sesión de Claude Code (plan Pro o Max) en lugar de una clave de API.

    Echo → Alexa → Tailscale Funnel → tu Mac → Claude → respuesta

## Qué hace

- Responde preguntas y busca en internet.
- Lee el calendario y crea eventos y recordatorios; guarda notas.
- Abre y cierra apps, cambia el volumen, controla Música y ejecuta Atajos.
- Describe lo que hay en la pantalla, escribe lo que le dictas y pulsa botones.
- Encarga tareas a Claude o Codex, limitados a la carpeta `~/Ray/tareas`.
- Reporte al abrir la Mac: dólar y combustible de Costa Rica, clima y noticias de IA.
- Recuerda preferencias y conversaciones recientes en `~/Ray/memoria.json`.

## Instalación

Necesitas macOS, Node 22 o superior, Claude Code con sesión iniciada, Tailscale y una cuenta
de desarrollador de Amazon. Los pasos están en [GUIA.md](GUIA.md).

## Antes de usarlo

- **Es una puerta a tu Mac por voz.** Cualquiera cerca del Echo puede oír tu agenda o tu
  pantalla, escribir donde esté el cursor o pedir acciones.
- El servidor solo acepta peticiones firmadas por Amazon y con el ID de tu skill.
- Controla cualquier app. Piden confirmación los eventos, recordatorios, Atajos, tareas delegadas, borrar o salir
  con el teclado, y los clics y teclas en Terminal, editores, ajustes y gestores de contraseñas; lo demás no.
- Es para uso personal: funciona con tu suscripción, así que no compartas tu skill.

## Estado

Proyecto experimental. Probado con `npm test` y en el simulador de Alexa; faltan más pruebas
en un Echo físico. Sin relación con Amazon, Anthropic ni OpenAI.

Algunos nombres internos (`Ray.app`, `~/Ray`) vienen de un nombre anterior del asistente.
