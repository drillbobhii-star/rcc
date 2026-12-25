# RCC Admin

Servicio independiente para administrar un servidor Discord desde el proyecto RCC. Está dentro de `discord-admin/` para no interferir con el catálogo RCC.

## Funciones de esta primera versión

- Comando slash `/rcc instruccion` para recibir instrucciones en español.
- Comando slash `/rcc anuncio`: lee los últimos cinco commits, genera un borrador con Gemini y muestra los botones **Publicar** y **Cancelar**. No publica nada sin tu aprobación.
- **RCC Meme Vault**: `/meme guardar` almacena imágenes y GIF subidos por los miembros; `/meme buscar` busca por palabra o etiqueta; `/meme random` comparte uno al azar. Los archivos se guardan como mensajes de Discord, sin una base de datos adicional.
- Google Gemini mediante el endpoint compatible con OpenAI.
- Crear categorías y canales de texto.
- Renombrar canales y consultar la estructura del servidor.
- `purge_messages`: borrar de 1 a 100 mensajes recientes con confirmación; omite mensajes de 14 días o más.
- `lock_channel` / `unlock_channel`: cambiar el permiso de enviar mensajes de @everyone conservando los demás permisos. Los administradores y otros permisos explícitos pueden seguir permitiendo escribir.
- `server_info`: consultar miembros aproximados, boosts y número de canales.
- `user_info`: consultar un miembro por su ID, con roles y fechas de creación e ingreso.
- Indicador «Escribiendo…» inmediato mientras se procesa la orden, además de la respuesta diferida del comando.
- Publicar anuncios solo después de aprobación manual.
- Borrar canales solo después de aprobación manual.
- Verificación de firmas Ed25519 de Discord y restricción a un servidor.
- Endpoint privado `POST /vip/grant` para asignar el rol RCC Supporter después de un pago verificado o una vinculación OAuth.
- No requiere Gateway ni Privileged Gateway Intents.

La gestión de roles está limitada al rol RCC Supporter mediante el endpoint privado `/vip/grant`. Todavía no hay gestión arbitraria de roles, expulsiones, baneos ni funciones de voz.

## Requisitos

- Node.js 20.11 o superior.
- Aplicación y bot de Discord.
- Clave de Gemini API de Google AI Studio.
- Servicio Node.js persistente con HTTPS, por ejemplo Railway.

## Variables privadas

Configura estas variables en Railway > servicio > Variables:

- `DISCORD_APPLICATION_ID`: Application ID de Discord.
- `DISCORD_PUBLIC_KEY`: Public Key de Discord, no es el token.
- `DISCORD_BOT_TOKEN`: token regenerado del bot.
- `GEMINI_API_KEY`: clave regenerada de Gemini.
- `GEMINI_MODEL`: por defecto `gemini-3.8-flash`.
- `DISCORD_GUILD_ID`: ID del servidor autorizado.
- `DISCORD_ANNOUNCEMENT_CHANNEL_ID`: ID del canal donde se publican los anuncios aprobados (opcional; si se omite, detecta un canal llamado `anuncios`, `anuncio`, `announcements` o `announcement`).
- `DISCORD_MEME_CHANNEL_ID`: ID del canal de texto dedicado a la biblioteca de memes (opcional; si se omite, usa el canal donde se ejecuta `/meme`).
- `DISCORD_VIP_ROLE_ID`: ID del rol de Discord que recibe un Supporter.
- `RCC_VIP_WEBHOOK_SECRET`: secreto largo compartido con Cloudflare Pages para autenticar llamadas a `POST /vip/grant`.
- `REGISTER_COMMANDS_ON_START`: `true`.
- `PORT`: Railway lo proporciona automáticamente; localmente se usa 3000.

No guardes secretos en GitHub, no los incluyas en commits y no los compartas por Discord o chat. Si se exponen, revócalos y genera otros nuevos.

## Cómo funciona Gemini

Se utiliza la librería cliente OpenAI solo como cliente HTTP compatible. El tráfico va al endpoint oficial de compatibilidad de Gemini:

`https://generativelanguage.googleapis.com/v1beta/openai/`

El servidor usa Chat Completions y llamadas a herramientas (function calling). Mantiene `gemini-3.8-flash` como modelo predeterminado, limita la respuesta a 1024 tokens y cada consulta a 25 segundos, sin reintentos automáticos. Una variable `GEMINI_MODEL` ya configurada prevalece sobre el valor predeterminado. La clave es `GEMINI_API_KEY`, no se requiere una clave de OpenAI.

## Despliegue en Railway

No hace falta Dockerfile ni Procfile para este servicio. Railway detecta Node.js mediante `package.json` y ejecuta el script `start`.

1. Crea un proyecto o servicio en Railway y conecta el repositorio GitHub.
2. Selecciona la rama `feat/rcc-discord-admin` mientras el PR siga sin fusionar.
3. En Settings, establece Root Directory en `/discord-admin`.
4. Build Command: déjalo automático o usa `npm install`.
5. Start Command: `npm start`.
6. En Variables, añade todas las variables indicadas arriba. No añadas comillas a los valores.
7. Despliega el servicio. Revisa Deployments > Logs.
8. En Settings > Networking, genera un dominio público HTTPS.
9. Abre `https://TU-DOMINIO/healthz`; debe responder JSON con `"ok":true`.
10. En Discord Developer Portal > General Information, configura Interactions Endpoint URL como `https://TU-DOMINIO/interactions`. Discord validará el endpoint mediante un PING.
11. Con `REGISTER_COMMANDS_ON_START=true` y el ID del servidor definido, el proceso registra `/rcc` en ese servidor al arrancar.

Railway mantiene el servicio como un despliegue persistente, sujeto al estado y límites del plan de Railway. No uses un Cron Job para el bot.

## RCC Meme Vault

1. Crea un canal de texto, por ejemplo `#memes`, y copia su ID con el Modo desarrollador de Discord.
2. Configura `DISCORD_MEME_CHANNEL_ID` en Railway con ese ID. Si no se configura, el bot usa el canal donde se ejecuta cada comando.
3. Asegura que el bot tenga **Ver canal**, **Leer historial de mensajes**, **Enviar mensajes**, **Adjuntar archivos** e **Insertar enlaces** en ese canal.
4. Usa `/meme guardar`, adjunta PNG, JPG, WebP o GIF (máximo 8 MB) y añade etiquetas opcionales separadas por comas.
5. Usa `/meme buscar termino:gato` o `/meme random`. La búsqueda revisa los últimos 100 mensajes del canal y solo reconoce elementos guardados por Meme Vault.

Los archivos los aportan los miembros; el MVP no copia contenido automáticamente de otros servidores o sitios. El guardado tiene un límite de un envío por persona cada 30 segundos.

## Prueba segura

1. Ejecuta `/rcc instruccion solicitud: muéstrame los canales`.
2. Ejecuta `/rcc anuncio`, revisa el borrador y prueba **Cancelar** y luego **Publicar**.
3. Prueba crear una categoría o canal de prueba.
4. Prueba borrar solo un canal de prueba y confirma el diálogo antes de ejecutar.

## Límites y seguridad

- Solo miembros con permiso Gestionar servidor o Administrador pueden usar el comando.
- El servidor se limita mediante `DISCORD_GUILD_ID`.
- El anuncio y el borrado requieren confirmación de la misma persona que solicitó la acción.
- Las menciones masivas están desactivadas en los mensajes enviados.
- La IA solo puede llamar herramientas permitidas por el código; no ejecuta código arbitrario.
- Discord aplica igualmente los permisos efectivos y la jerarquía del rol del bot.
- El endpoint VIP exige `RCC_VIP_WEBHOOK_SECRET`, valida el ID de usuario y solo asigna `DISCORD_VIP_ROLE_ID` dentro de `DISCORD_GUILD_ID`.
- Para las herramientas de administración necesita Ver canal, Leer historial de mensajes, Gestionar mensajes y Gestionar roles (para modificar sobrescrituras de permisos). Para Meme Vault necesita Ver canal, Leer historial de mensajes, Enviar mensajes, Adjuntar archivos e Insertar enlaces.
- El bot necesita permiso Gestionar roles y su rol más alto debe estar por encima del rol VIP.
- El mapa de confirmaciones está en memoria; mantén una sola réplica mientras se usa esta versión inicial.
