# Carga y revisión de CV

## Alcance implementado

- Validación de PDF por extensión, MIME, firma y tamaño (10 MiB).
- Extracción real de texto seleccionable por página mediante `unpdf` (PDF.js serverless).
- Límite de 100 páginas y límite de imagen declarada de 16 megapíxeles durante el parseo.
- Adaptador diseñado para runtimes serverless/edge, incluido Cloudflare Workers.
- Borrador trazable: cada campo conserva página, evidencia y confianza; siempre requiere confirmación del candidato.
- El contenido del CV se trata como dato no confiable, nunca como instrucciones.

## Límites

- La extracción cubre la capa de texto del PDF. No convierte imágenes escaneadas mediante OCR; esas páginas quedan vacías y no deben presentarse como procesadas.
- No se ha integrado todavía una pantalla web, almacenamiento privado, autenticación, consentimiento, eliminación ni retención.
- El adaptador debe probarse también en el runtime Cloudflare real antes de desplegarlo.
- El parser limita páginas e imágenes, pero el tiempo de CPU disponible depende del plan/configuración de Cloudflare. No procesar lotes grandes dentro de una sola petición.
- No subir CV reales ni datos personales al repositorio.

## Dependencia

Se fija `unpdf@2.2.1`, con licencia MIT. La biblioteca distribuye PDF.js en un build serverless y documenta compatibilidad con Cloudflare Workers. Referencia: https://github.com/unjs/unpdf

## Verificación

La suite contiene una prueba de integración con un PDF sintético válido que incluye una capa de texto seleccionable, además de un caso de PDF malformado. La ejecución efectiva de CI debe comprobarse en GitHub Actions; que los tests estén escritos no significa que hayan pasado.
