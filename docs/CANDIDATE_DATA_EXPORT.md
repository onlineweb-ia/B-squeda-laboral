# Derechos de datos personales del candidato

## Exportación

- `GET /api/privacy/export`: requiere una sesión válida. Devuelve JSON con cuenta, perfil, consentimientos, metadatos CV, borradores/evidencia, postulaciones, evidencias de postulación y eventos de auditoría asociados.
- `GET /api/privacy/cv/:documentId`: requiere sesión válida y comprueba que el documento pertenezca al candidato autenticado. Entrega el PDF original desde el bucket privado.
- Las respuestas incluyen `Cache-Control: no-store`. La exportación no incluye hashes de contraseña, sesiones, tokens ni claves internas de R2.
- El JSON contiene rutas de descarga para los CV que siguen almacenados; los PDF se descargan individualmente.

## Eliminación

- `POST /api/privacy/delete`: requiere sesión válida, mismo origen y cuerpo JSON `{ "confirm": true }`.
- `GET /api/privacy/deletion-status`: permite recuperar el estado de una solicitud pendiente tras recargar la página; mantiene el acceso únicamente al flujo de reintento.
- La cuenta cambia primero a `deletion_status = 'pending'`. Desde ese momento el login y las operaciones normales quedan bloqueados; solo se permite reintentar la eliminación con la sesión existente.
- Los CV de R2 se eliminan en lotes de hasta 20 objetos por petición. Después de borrar cada lote, sus metadatos quedan marcados como eliminados en D1. El portal repite automáticamente los lotes restantes.
- Si R2 falla o no está disponible, la cuenta permanece pendiente y bloqueada. El endpoint devuelve un error reintentable; no elimina los registros D1 mientras queden CV pendientes.
- Una vez que no quedan objetos R2 pendientes, un único batch D1 elimina evidencias de postulaciones, eventos de auditoría asociados, postulaciones, borradores, documentos CV, consentimientos, sesiones, credenciales y límites de login ligados al correo. Después elimina la cuenta.
- Se conserva solo un registro técnico de finalización sin identificador del candidato (`candidate_id = NULL`), para que la operación sea auditable sin mantener el vínculo con la cuenta.
- La eliminación local no retira postulaciones ya enviadas a empleadores externos ni borra información que esos empleadores ya hayan recibido.

## Garantías y límites

- R2 no participa de una transacción distribuida con D1. Por eso se usa un estado pendiente, borrado idempotente de objetos, lotes acotados y reintentos antes de eliminar la cuenta.
- Si un objeto R2 se borra y la escritura de su estado en D1 falla, el reintento vuelve a borrar la misma clave; el borrado de objetos es idempotente.
- El batch final D1 elimina los datos relacionados en orden de dependencias. Los empleos y las políticas de fuentes son datos compartidos del catálogo y no se borran al eliminar una cuenta.
- La operación debe verificarse en la cuenta Cloudflare real con D1 y R2 de prueba antes de habilitar usuarios.
- Esto no demuestra cumplimiento legal completo. Antes del lanzamiento siguen pendientes el aviso de privacidad definitivo, responsable y contacto, política de retención, procedimientos de acceso/corrección y revisión legal aplicable.

## Verificación automatizada

CI aplica schema base y migraciones 0002–0005 en orden, crea datos sintéticos relacionados (incluyendo CV manual y CV adjunto, consentimiento, postulación, evidencia y auditoría), simula la limpieza y verifica que no queden filas personales ni errores de claves foráneas. Los tests Worker cubren confirmación explícita, mismo origen, sesión, bloqueo durante estado pendiente, fallo R2 y reintento.
