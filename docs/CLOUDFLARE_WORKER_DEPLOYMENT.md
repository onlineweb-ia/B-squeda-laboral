# Preparación de despliegue en Cloudflare Workers

Este repositorio se despliega como **Worker**, no como Pages. El nombre configurado es `b-squeda-laboral` y debe coincidir con el nombre del Worker en Cloudflare.

## Estado de esta configuración

- Entrada del Worker: `src/worker.ts`.
- Archivos estáticos: `public/`, enlazados como `ASSETS`.
- Base D1: binding `DB`.
- Migraciones: `db/migrations/` (0002 a 0005).
- No se configura R2 en el primer despliegue. El registro y el perfil manual funcionan con D1; la carga/descarga de PDF requiere configurar posteriormente un bucket R2 privado y el binding `CV_BUCKET`. La ruta de carga devuelve 503 mientras no exista ese binding.
- **No desplegar todavía:** el campo `database_id` de `wrangler.jsonc` es un marcador que debe reemplazarse por el ID real de la base D1 creada en la cuenta Cloudflare.

## Preparación requerida antes de desplegar

1. Crear una base D1 llamada `busqueda-laboral-db` desde Cloudflare Dashboard.
2. Copiar su ID y reemplazar `REPLACE_WITH_D1_DATABASE_ID` en `wrangler.jsonc`. El ID no es una contraseña, pero no publicar tokens ni claves.
3. Aplicar el esquema inicial `db/schema.sql` una sola vez a esa base.
4. Aplicar las migraciones 0002–0005 en orden desde `db/migrations/`.
5. Comprobar que `/ready` responde `{"status":"ready"}` después del despliegue.

## Configuración de Workers Builds

- Repositorio: `onlineweb-ia/B-squeda-laboral`.
- Rama de producción: `system/cloudflare-worker-config` solo para validar el primer despliegue; no apuntar a `main`.
- Directorio raíz: `/`.
- Comando de compilación: dejar vacío.
- Comando de despliegue: `npx wrangler deploy`.
- Vista previa: no es necesaria para la primera validación.

Wrangler compila y empaqueta `src/worker.ts`; no usar `npm run build` como comando de compilación de Workers Builds porque el script actual de TypeScript emite archivos a `dist/` y no es el bundle de despliegue.

## Validaciones antes de habilitar candidatos

- Revisar build y deploy logs en Cloudflare.
- Verificar `/health` y `/ready`.
- Probar registro, login, cierre de sesión y creación/edición/confirmación de perfil manual con datos sintéticos.
- Verificar que un usuario no pueda leer o modificar datos de otro.
- Verificar exportación y eliminación en una base de prueba.
- Medir el costo de CPU de PBKDF2 en el runtime real del Worker gratuito. La suite local/CI no valida el límite real de CPU de Cloudflare.
- No cargar CV reales ni habilitar usuarios hasta terminar estas pruebas.

## Importante

CI en GitHub y las pruebas SQLite no equivalen a una prueba real en Cloudflare D1/Workers. Este documento no afirma que el despliegue o la integración de producción ya hayan sido probados.
