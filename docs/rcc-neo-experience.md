# RCC NEO — integración en la plataforma real

## Objetivo
Aplicar la nueva experiencia visual de RCC sin sustituir la aplicación real por la maqueta estática. El catálogo, autenticación, filtros, favoritos, scripts, perfiles, laboratorio, comparador, notificaciones, comunidad y flujos de backend existentes permanecen como fuente de verdad.

## Bienvenida
- Pantalla inicial «¡Hola, soy RCC!».
- «Siguiente» abre la explicación: RCC es una biblioteca y plataforma comunitaria, no una IA.
- X, Escape y «Cerrar y entrar a RCC» cierran la bienvenida.
- Tocar el logo animado entra a la pantalla principal.
- Se muestra una vez por navegador; «Tu guía RCC 2» permite volver a abrirla.

## Identidad
- RCC conserva el logotipo principal.
- Rocío ayuda conserva su identidad SVG independiente en el centro de información, soporte y reportes.
- La mascota RCC es un personaje de navegación; no se presenta como inteligencia artificial.

## Accesos y soporte
- Accesos rápidos conectan con los botones y herramientas existentes del catálogo: biblioteca, tendencias, juegos, Studio, ejecutores, favoritos, ajustes, perfil, laboratorio y comparador.
- Rocío ayuda enlaza al formulario existente y conserva el endpoint /api/send-error.
- La comunidad enlaza al Discord oficial existente.
- «Apoya RCC» enlaza a Ko-fi. El catálogo y los scripts siguen siendo gratuitos; no se añaden bloqueos de pago.

## Seguridad de integración
- No se reemplaza index.html con la maqueta ni se copian sus tarjetas de datos de demostración.
- No se cambia Supabase, RLS, auth, webhook, Discord routing ni endpoints.
- Los botones de acceso rápido llaman a controles reales del DOM; no se crean acciones de backend nuevas.
- Se respeta prefers-reduced-motion.
- La bienvenida guarda su estado en localStorage; si no está disponible, vuelve a mostrarse en la siguiente visita.

## Archivos
- assets/rcc-neo.css: capa visual adaptable sobre el DOM existente.
- assets/rcc-neo.js: bienvenida, accesos rápidos y navegación del logo/mascota.
- assets/rocio-ayuda.svg: identidad visual independiente de Rocío.
- docs/rocio-ayuda.md: especificación del módulo Rocío.
