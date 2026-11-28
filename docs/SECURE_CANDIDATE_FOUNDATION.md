# Base segura de candidatos

## Objetivo

Preparar autenticación y persistencia privada sin contratar APIs externas. El código de
autenticación usa Web Crypto, disponible en Cloudflare Workers y Node moderno. La migración
agrega tablas D1 para credenciales, sesiones, metadatos de CV y límites de intentos.

## Decisiones

- No hay proveedor de login, correo, IA ni extracción de pago.
- La contraseña nunca se guarda: se deriva un hash PBKDF2-SHA-256 con salt aleatorio
  individual (310.000 iteraciones).
- La política inicial exige 12–128 bytes UTF-8.
- Las sesiones usan tokens aleatorios opacos de 256 bits; D1 guarda solo SHA-256 del token.
- La duración inicial de sesión es 7 días. La cookie de producción deberá ser
  HttpOnly, Secure, SameSite=Lax y Path=/; el token no debe aparecer en logs ni URLs.
- Los intentos se deben limitar en el backend; la tabla guarda un digest de identidad,
  nunca IP ni contraseña en claro.
- Los CV se almacenarán en un bucket R2 privado. D1 guarda únicamente metadatos y una
  clave interna; no se deben generar URLs públicas ni permitir acceso directo al bucket.
- Cada lectura, cambio o borrado de CV debe comprobar que el documento pertenece al
  candidato autenticado.

## Límites explícitos

Esta etapa no implementa todavía registro/login HTTP, cookies, rate limiting ejecutable,
bindings Cloudflare, bucket R2 ni despliegue. Tampoco habilita subida pública de archivos.
No se debe conectar una interfaz de carga hasta completar esos controles.

El restablecimiento de contraseña no está incluido: sin un proveedor de correo no podemos
enviar enlaces de recuperación. No se debe fingir que existe recuperación automática.
Para el MVP se debe definir un procedimiento de recuperación seguro antes de producción.

## Aplicación

1. Aplicar la migración 0002 a D1.
2. Configurar Worker, binding D1 y bucket R2 privado en un entorno de prueba.
3. Implementar registro/login/logout, cookie segura, expiración, revocación y rate limiting.
4. Implementar endpoints de CV con validación PDF, límite de tamaño, hash SHA-256,
   propiedad del candidato y borrado coordinado D1/R2.
5. Probar autorización cruzada, expiración, revocación, abuso de login y fallos parciales.
6. Recién entonces conectar la pantalla de carga/revisión del CV.

## Privacidad

El repositorio es público. No subir CV reales, nombres, correos, teléfonos, tokens,
contraseñas, claves, identificadores de cuentas ni archivos de candidatos.
