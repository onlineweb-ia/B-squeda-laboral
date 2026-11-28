# Correct — aprendizaje correctivo del repositorio

Objetivo: convertir errores recurrentes en controles que impidan su repetición.

## Protocolo
1. Revisar commits, reversiones, revisiones, fallos de CI y eventos de auditoría.
2. Agrupar errores por clase. Una clase es recurrente cuando aparece al menos dos veces.
3. Corregir en el nivel más fuerte viable, en este orden:
   - Arquitectura: eliminar caminos inseguros o ambiguos.
   - Tipos/validación: hacer imposible representar estados inválidos.
   - Lint/CI: bloquear patrones peligrosos con mensajes accionables.
   - Tests: reproducir el fallo real y demostrar que el control lo detecta.
   - Documentación: reservarla para decisiones que requieren criterio.
4. Probar cada control contra un caso histórico o fixture que reproduzca el error.
5. Ejecutar las mismas verificaciones localmente y en CI.
6. Actualizar la tabla de reglas y controles.

## Tabla inicial

| Error | Control | Evidencia exigida |
|---|---|---|
| Fuente no permite automatización | Política por fuente; default DENY | Test: fuente desconocida queda bloqueada |
| Postulación duplicada | Clave idempotente por candidato/fuente/aviso | Test: segundo envío no se crea |
| CV inventa experiencia | Solo hechos confirmados y trazables | Test: afirmación sin fuente se rechaza |
| Envío afirmado sin confirmación | Estados separados y evidencia obligatoria | Test: sin recibo no puede ser `sent` |
| Datos personales expuestos | Secretos fuera de logs y repositorio | Escaneo de secretos + revisión |
| Aviso vencido | Verificación temporal y TTL | Test: aviso vencido no pasa a envío |

## Informe de cada ciclo Correct
Informar clase de error y evidencia, causa raíz, control elegido, por qué uno más débil no
bastaba, prueba antes/después, archivos modificados y riesgos pendientes.

No declarar que un error es imposible si solo existe una instrucción textual.
