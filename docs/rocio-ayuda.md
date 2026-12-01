# Rocío ayuda

## Identidad
**Rocío ayuda** es el centro de información, orientación, soporte y reportes integrado en RCC. Su identidad visual (logo Rocío) es independiente del logotipo principal de RCC, pero ambos pertenecen a la misma plataforma.

## Qué es y qué no es
- Rocío ayuda reúne guías, preguntas frecuentes, orientación de uso y formularios para comunicar incidencias.
- No es una IA conversacional ni sustituye la revisión del equipo.
- RCC sigue siendo la biblioteca y plataforma comunitaria; Rocío ayuda es su módulo de acompañamiento e información.

## Funciones disponibles
- Consultar respuestas frecuentes sobre catálogo, lenguajes, requisitos, compatibilidad y uso responsable.
- Enviar una consulta de soporte o reportar un error.
- Adjuntar una captura PNG, JPG o WebP de hasta 3 MB.
- Incluir opcionalmente correo de contacto, referencia de ficha, juego y dispositivo.
- Compartir la solicitud con el equipo mediante el flujo existente hacia Discord.

## Privacidad y seguridad
- El correo de contacto es opcional y no se publica en Discord.
- La consulta y la captura se comparten con Discord para gestionar la solicitud.
- No se deben enviar contraseñas, tokens, claves privadas ni datos personales de terceros.
- La clasificación automática del texto es orientativa y no constituye una verificación técnica.

## Integración en la web
- La página principal enlaza al módulo desde sus accesos de ayuda, el widget independiente de Rocío y las acciones de reporte de fichas.
- La experiencia RCC NEO añade una bienvenida de dos pasos y una mascota de navegación; ambas distinguen claramente RCC (biblioteca) de Rocío ayuda (soporte y reportes).
- soporte.html conserva el formulario y la lógica de envío existentes; su identidad visible pasa a ser Rocío ayuda.
- soporte-enviado.html confirma el envío bajo la misma identidad.
- rocio-informacion.html conserva la guía extensa de la biblioteca y enlaza a Rocío ayuda.
- assets/rocio-ayuda.svg contiene el logo independiente de Rocío.
- No se modifican las rutas del backend ni el contrato del endpoint /api/send-error.

## Criterios de interfaz
- Mostrar siempre el nombre **Rocío ayuda** en el centro de soporte.
- Mantener visible que el servicio pertenece a RCC.
- Usar el logo de Rocío junto al nombre del módulo; no sustituir el logo principal de RCC.
- Mantener navegación accesible, etiquetas de formulario, estados de envío y opción de movimiento reducido.
