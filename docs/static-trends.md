# Tendencias desde Cloudflare Pages + Supabase

La interfaz sigue siendo HTML, CSS y JavaScript estáticos. El navegador consulta la ruta same-origin `/api/trends` en Cloudflare Pages; no necesita conocer la URL de Supabase ni ninguna clave.

La sustitución del backend Netlify se está preparando en una rama de migración. La nueva función de Cloudflare escribe y consulta `public.catalog_actions` en Supabase mediante `SUPABASE_SERVICE_ROLE_KEY`, que permanece como secreto de Pages. La tabla tiene RLS habilitado y los permisos de tabla y RPC se reservan a `service_role`; no se concede acceso directo a `anon` ni `authenticated`.

## Compatibilidad y corte

La nueva ruta conserva el contrato de la interfaz: GET devuelve `items`, `period` y `updatedAt`; POST registra `copy` o `download` por navegador, script, acción y día UTC. Conserva la validación de identificadores publicados, la deduplicación diaria, los orígenes de Pages y la respuesta CORS de preconsulta.

La función antigua de Netlify se conserva temporalmente como respaldo. No se debe borrar ni desactivar hasta exportar y reconciliar los datos antiguos de Netlify Database, desplegar y probar las funciones de Cloudflare, y confirmar que la producción usa el endpoint nuevo.

## Comportamiento

Tendencias se consulta al abrir la sección, cada minuto mientras está visible, al volver a la pestaña, al recuperar conexión y mediante el botón de actualización. Una copia se registra después de que el portapapeles confirma el éxito; una descarga se registra al iniciarla. Copiar un enlace o abrir una ficha no aumenta los contadores.

El ranking suma copias y descargas de los últimos 30 días UTC y devuelve los primeros 200 scripts, con desempate por identificador. El cliente cruza los identificadores con el catálogo publicado y después aplica los filtros visibles. No inventa popularidad para llenar una sección sin actividad.

Una solicitud fallida no impide copiar ni descargar. La interfaz informa del fallo de registro. Si falla la lectura, conserva el último ranking válido de esa visita, lo identifica como desactualizado y permite reintentar.

## Otras rutas heredadas

`/api/journey`, `/api/workbench` y `/api/visitors` también tienen reemplazos preparados en Cloudflare Pages. Sus tablas y RPC se protegen para uso exclusivo del servidor. El navegador solo conserva identificadores aleatorios en cookies HttpOnly; nunca recibe la clave de servicio.

La migración SQL crea las tablas de destino, pero no copia automáticamente registros de Netlify Database. Antes del corte hay que exportar la base antigua y trasladar/reconciliar `catalog_actions`, `browser_journeys`, `workbench_preferences` y `visitors` cuando existan datos. No asumir que los datos antiguos están vacíos.

## Comprobaciones

`node tools/check-cloudflare-migration.mjs` prueba las rutas nuevas con Supabase simulado: sanitización de visitas, preferencias y favoritos, validación de IDs y orígenes, contador, cookies y métodos HTTP.

`node --experimental-strip-types tools/check-release17.mjs` valida el contrato anterior del catálogo y de la API de tendencias Netlify; se conserva hasta que el cambio se haya probado en Pages y el corte se autorice.
