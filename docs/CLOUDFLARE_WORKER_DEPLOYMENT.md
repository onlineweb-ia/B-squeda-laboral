# Preparación de despliegue en Cloudflare Workers

Este repositorio se despliega como **Worker**, no como Pages. El nombre configurado es `b-squeda-laboral`.

## Estado de la configuración

- Entrada: `src/worker.ts`.
- Archivos estáticos: `public/`, binding `ASSETS`.
- Base D1: binding `DB`, nombre `busqueda-laboral-db`.
- Migraciones D1: `db/migrations/0001_initial_schema.sql` a `0005_candidate_data_deletion.sql`.
- R2 no se configura en el primer despliegue. El perfil manual funciona con D1; la carga/descarga de PDF seguirá deshabilitada (responderá 503) hasta configurar un bucket privado y el binding `CV_BUCKET`.
- `database_id` en `wrangler.jsonc` es un marcador. No desplegar mientras no se reemplace por el ID real de D1.

## Orden obligatorio antes del primer despliegue

1. Crear en Cloudflare una D1 llamada `busqueda-laboral-db`.
2. Copiar su ID y reemplazar `REPLACE_WITH_D1_DATABASE_ID` en `wrangler.jsonc`.
3. Verificar que la rama de producción de Workers Builds sea `system/cloudflare-worker-config`, no `main`. Cloudflare usa por defecto la rama principal del repositorio; la rama se cambia en el Worker, en **Settings > Build > Branch control**. No activar el despliegue mientras siga apuntando a `main`.
4. El comando de despliegue `npm run deploy` aplica automáticamente las migraciones remotas pendientes en orden y solo después ejecuta `wrangler deploy`. No ejecutar `db/schema.sql` además de la migración 0001: duplicaría las tablas.
5. Si una migración falla, el comando se detiene y no despliega el Worker. Revisar el error antes de reintentar.

## Workers Builds

- Repositorio: `onlineweb-ia/B-squeda-laboral`.
- Rama de producción: `system/cloudflare-worker-config`.
- Directorio raíz: `/`.
- Comando de compilación: vacío.
- Comando de despliegue: `npm run deploy`. Este script aplica primero las migraciones D1 pendientes en orden (`wrangler d1 migrations apply busqueda-laboral-db --remote`) y solo si terminan correctamente ejecuta `wrangler deploy`.
- La vista previa no es necesaria para la primera validación.
- La conexión inicial de Workers Builds se completó; este commit activa la primera compilación de producción.

Wrangler empaqueta `src/worker.ts`. No configurar `npm run build` como comando de compilación de Workers Builds: el script TypeScript actual emite archivos a `dist/`, no el bundle que despliega Wrangler.

## Validación antes de habilitar candidatos

- Revisar los logs de build y deploy.
- Verificar `/health` y `/ready`.
- Probar registro, login, logout y creación/edición/confirmación de perfil manual con datos sintéticos.
- Verificar aislamiento entre dos cuentas sintéticas.
- Probar exportación y eliminación con datos sintéticos en D1/R2 de prueba.
- Medir el costo de CPU de PBKDF2 en el Worker real del plan gratuito.
- No cargar CV reales ni habilitar usuarios hasta completar estas pruebas.

## Límites de verificación

CI/SQLite no equivale a probar Cloudflare Workers y D1 reales. El despliegue, las migraciones remotas y el costo de CPU aún no están verificados en la cuenta Cloudflare del usuario. La revisión legal, el aviso de privacidad y la política de retención también siguen pendientes.
