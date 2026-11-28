# API de cuenta del candidato y carga de CV

## Rutas
- `POST /api/auth/register`: crea cuenta, registra consentimiento de tratamiento de datos de cuenta y establece cookie de sesión.
- `POST /api/auth/login`: valida credenciales, aplica límite de 10 intentos por ventana de 15 minutos y establece sesión.
- `POST /api/auth/logout`: revoca la sesión actual y elimina la cookie.
- `POST /api/cv/upload`: requiere sesión, multipart field `cv`, PDF de hasta 10 MiB y `consent=true`. Guarda el PDF en R2 privado y el borrador no confirmado en D1.
- `GET /api/cv/draft`: devuelve únicamente el borrador perteneciente al candidato autenticado.

## Contratos
Registro JSON:
```json
{"email":"persona@example.com","fullName":"Nombre Apellido","password":"una-frase-larga-y-unica","acceptDataPolicy":true}
```
Login JSON:
```json
{"email":"persona@example.com","password":"una-frase-larga-y-unica"}
```
Carga: `multipart/form-data`, campo `cv` (PDF) y campo `consent=true`.

Las mutaciones exigen un encabezado `Origin` igual al origen del Worker. No se habilita CORS. La cookie es `Secure; HttpOnly; SameSite=Lax; Path=/` y usa prefijo `__Host-`.

## Portal web
- Archivo: `public/candidate-portal.html`.
- Ruta esperada: `/candidato` (y `/`) mediante el binding de assets `ASSETS`.
- Configurar el binding de assets con directorio `./public`; las rutas `/api/*`, `/health` y `/ready` deben ejecutarse primero en el Worker.
- El portal usa rutas relativas y cookies same-origin; no habilitar CORS abierto.

## Bindings necesarios
- `ASSETS`: static assets del directorio `public`.
- `DB`: Cloudflare D1 con `db/schema.sql` y migraciones 0002 y 0003 aplicadas.
- `CV_BUCKET`: bucket R2 privado, sin dominio público.
No se necesita API paga ni proveedor externo.

## Puerta de seguridad antes de publicar
La autenticación actual usa PBKDF2-SHA256 con 310.000 iteraciones en el Worker. El parseo PDF también ocurre en el Worker. Ambos consumos deben medirse en Cloudflare Workers Free (10 ms CPU por invocación en la cuota gratuita documentada). No desplegar ni abrir registro público hasta medirlos y confirmar que no superan el límite. No reducir iteraciones para hacer que pase. Si el PDF supera el presupuesto, mover extracción al navegador con PDF.js y volver a validar todo el texto en servidor.

No hay recuperación de contraseña, verificación de email, interfaz web, confirmación/edición final del perfil ni eliminación de cuenta en esta etapa. No usar datos reales hasta completar esas funciones y la política de privacidad/retención.

## Antes de abrir el registro al público
Completar y publicar un aviso de privacidad real con la identidad y contacto del responsable del tratamiento, finalidades, plazos de conservación, derechos y canal de ejercicio. El texto de consentimiento actual es un control técnico mínimo, no reemplaza el aviso legal. También implementar edición/confirmación del perfil, eliminación de cuenta/CV, recuperación de cuenta y verificación de correo. Mantener el registro cerrado hasta esa revisión.
