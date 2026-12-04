# HARI Performance: cutover de agenda y estudio

La app pública conserva su URL de Cloudflare. No se toca la publicación original de ChatGPT Sites. El frontend heredado y el CRUD nuevo no comparten tablas ni identidad de sesiones. El portal `/studio.html` debe permanecer deshabilitado hasta que se acredite el proyecto dedicado, la autenticación, las políticas entre entrenadores y la migración que se acuerde. No usar la base compartida con el CRM para el portal comercial.

## Activación verificable

1. Confirmar organización, coste y región de un proyecto **dedicado** HARI sin cargo adicional, o acordar el presupuesto explícitamente. No usar un proyecto de producción ajeno al cliente.
2. Aplicar solo el esquema de `backend/` en el destino dedicado. Pruebas iniciales con dos estudios y usuarios de ejemplo. Validar que la RLS bloquea lecturas y escrituras cruzadas, lista de espera, cancelación, promoción, aviso al alumno, asistencia y descuento único.
3. Configurar Auth y supervisor de HARI, alta por invitación y URL de retorno exacta. La identidad y el medio de envío de invitaciones deben estar verificados antes de enviar nada. Usar sintéticos para ensayos; no copiar la contraseña antigua, tokens o historiales por defecto.
4. Si hay clases reales o enlaces de reserva en uso, acordar exportación, reconciliación y traslado o período de convivencia antes de retirar ningún flujo. El cambio de marca no cambia datos, propiedad o precios.
5. Con el respaldo y la prueba final hechos, preparar un commit de activación que solo exponga clave publicable, configure el destino correcto y enlace el nuevo portal desde la misma entrada pública. Verificar el paquete publicado y volver al anterior sin cambiar la base anterior si aparece una regresión.

## Datos y servicios

Implementaciones iniciales: cuenta individual, agenda y aforo, lista de espera y aviso interno, asistencia y bonos manuales, invitación, marca, plantillas de rutina, series y revisión semanal. Calendario en formato .ics; mensaje manual solo si lo decide quien opera la aplicación. Sin datos clínicos ni envío automático al cliente.

Los pagos online no forman parte del camino activo hasta confirmar la cuenta receptora, prueba en modo test y la regla de conciliación. No se solicitan tarjetas, no se hace ningún cargo y no se marca un bono como pagado por abrir un enlace. Las notificaciones automáticas fuera de la aplicación requieren un canal consentido y configuración del proveedor.
