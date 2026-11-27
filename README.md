# HARI Performance

Aplicación de clases, aforo, reservas y lista de espera. Copia independiente del código de la versión publicada el 26 de noviembre de 2026. La publicación original de ChatGPT Sites no se modifica.

## Accesos

- `/`: abre el listado de clases cuando no hay identificador de reserva.
- `/alumnos.html`: clases disponibles y reservas guardadas en este dispositivo.
- `/admin.html`: panel protegido por la contraseña existente de la base de datos.
- `/?c=<id>`: reservar una clase.
- `/?r=<id>&t=<token>`: gestionar una reserva. Este enlace es privado; no debe publicarse.

## Despliegue en Cloudflare

Repositorio previsto: `boatusers/hari-performance`, rama `main`.

Conectar únicamente este repositorio desde Workers & Pages. El nombre de la aplicación es `hari-performance`. El comando de comprobación/build es `npm run build`; el despliegue de Workers usa `npx wrangler deploy` y lee `wrangler.jsonc`. No requiere secretos de Cloudflare en los archivos del repositorio. La integración de Cloudflare conserva la autorización y despliega los cambios de GitHub.

También puede publicarse como Cloudflare Pages, framework None, salida `public`, comando `npm run build`.

## Datos y continuidad

La copia preparada conserva inicialmente el backend Supabase que usa la aplicación original. Esto significa que las clases, reservas y contraseña de administración son compartidas hasta que se configure un backend independiente. El alojamiento y el repositorio nuevos no aíslan por sí solos la base de datos.

Las claves `sb_publishable_` del navegador son públicas y no otorgan administración de la base de datos. Las operaciones están controladas por las funciones y permisos existentes en Supabase. No subir contraseñas, claves secretas, volcados de reservas ni el antiguo archivo `schema.sql` al repositorio público.

Las reservas guardadas en el navegador y la instalación PWA pertenecen a cada dominio; no se trasladan automáticamente. Los enlaces antiguos continúan funcionando en la versión original. El nuevo dominio requiere instalar su propia PWA.

## Verificación

`npm run check` comprueba sintaxis JavaScript, recursos locales, manifiestos, zona horaria, entrada principal y mensajes de gestión de reservas. Antes de entregar, verificar en el dominio publicado: listado, acceso del entrenador, alta de una clase de prueba, reserva, lista de espera y gestión/cancelación.

## Cambios de la migración

- Conservación de identidad visual y funciones existentes.
- Nombre HARI Performance en títulos y manifiestos.
- Entrada principal hacia las clases disponibles.
- Corrección de mensajes de cambio/cancelación.
- Formato de fechas en Atlantic/Canary.
- Tolerancia a almacenamiento local no disponible o dañado al confirmar una reserva.
- Cabeceras para evitar el envío de enlaces privados como referente y el enmarcado por otras webs.

No se ha incluido el historial Git original ni sus archivos de configuración o credenciales.
