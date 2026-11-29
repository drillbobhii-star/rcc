# Tendencias desde Cloudflare Pages + Supabase

La interfaz consulta la ruta same-origin `/api/trends` en Cloudflare Pages. El navegador no conoce la URL de Supabase ni recibe claves del servidor.

## Backend activo

La ruta `/api/trends` guarda y consulta `public.catalog_actions` en Supabase mediante `SUPABASE_SERVICE_ROLE_KEY`, almacenada como secreto de Cloudflare Pages. La tabla mantiene RLS habilitado y reserva los permisos de tabla y RPC a `service_role`; no se concede acceso directo a `anon` ni `authenticated`.

Las rutas `/api/journey`, `/api/workbench`, `/api/visitors` y `/api/script-video` también se sirven desde Cloudflare Pages.

## Comportamiento

Tendencias se consulta al abrir la sección, cada minuto mientras está visible, al volver a la pestaña, al recuperar conexión y mediante el botón de actualización. Una copia se registra después de que el portapapeles confirma el éxito; una descarga se registra al iniciarla. Copiar un enlace o abrir una ficha no aumenta los contadores.

El ranking suma copias y descargas de los últimos 30 días UTC y devuelve los primeros 200 scripts, con desempate por identificador. El cliente cruza los identificadores con el catálogo publicado y aplica los filtros visibles.

Una solicitud fallida no impide copiar ni descargar. La interfaz informa del fallo de registro. Si falla la lectura, conserva el último ranking válido de esa visita, lo identifica como desactualizado y permite reintentar.

## Archivo histórico de Netlify

Se conserva íntegra la carpeta `netlify/database/migrations` como registro histórico del esquema antiguo. Las funciones y dependencias del runtime Netlify se retiran del código activo, pero esto **no** exporta ni migra los datos que todavía pudieran existir en Netlify Database.

Antes de declarar cerrada la migración, hay que exportar y reconciliar los datos históricos que correspondan, incluidos `catalog_actions`, `browser_journeys`, `workbench_preferences`, `visitors` y cualquier dato de comunidad que no esté ya en Supabase. No se debe asumir que las tablas antiguas están vacías.

## Comprobaciones

- `node tools/check-cloudflare-migration.mjs`: rutas de visitas, preferencias y tendencias con Supabase simulado, sanitización, cookies, permisos y métodos HTTP.
- `node tools/check-cloudflare-script-video.mjs`: validación del endpoint de referencias de vídeo.
- `npm test`: suite completa de regresión del catálogo y de las funciones.
