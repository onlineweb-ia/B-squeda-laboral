# Exportación de datos personales del candidato

## Endpoints

- `GET /api/privacy/export`: requiere una sesión válida. Devuelve JSON con la cuenta, perfil, consentimientos, metadatos de CV, borradores y evidencias, postulaciones, evidencias de postulación y eventos de auditoría asociados al candidato.
- `GET /api/privacy/cv/:documentId`: requiere una sesión válida y verifica que el documento pertenezca al candidato autenticado. Entrega el PDF original desde el bucket privado como descarga.

Ambos endpoints responden con `Cache-Control: no-store`. El export JSON no incluye hashes de contraseña, sesiones, tokens ni claves internas de R2. Las claves R2 nunca se devuelven al cliente.

## Límites conocidos

- La exportación se entrega como JSON; los PDF originales se descargan individualmente usando los enlaces `downloadPath` incluidos.
- El endpoint exporta los eventos de auditoría vinculados por `candidate_id`; no exporta datos globales de vacantes ni información de otros candidatos.
- Si falta el binding R2 o el método de lectura del bucket, la descarga responde `503` sin revelar rutas internas.
- No hay todavía endpoint de eliminación de cuenta ni de datos. No se debe borrar directamente el registro de `candidates`: las relaciones actuales incluyen consentimientos, postulaciones, evidencias y CV en R2. El borrado requiere un flujo de eliminación recuperable que coordine R2 y D1 y defina qué registros de auditoría deben conservarse o anonimizarse.
- No habilitar registro público ni considerar esta función como cumplimiento legal completo. Falta aviso de privacidad final, responsable/contacto, política de retención y validación legal aplicable.

## Verificación

Los tests cubren sesión obligatoria, ausencia de claves R2/credenciales en el JSON, ownership de la descarga y respuestas no cacheables. CI debe pasar sobre el SHA final de esta rama antes de considerar integrado el cambio.
