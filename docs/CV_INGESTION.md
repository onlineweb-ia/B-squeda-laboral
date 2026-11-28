# Carga y revisión de CV

## Alcance de esta etapa

Este módulo implementa la validación de archivos PDF y el flujo de extracción asistida
mediante adaptadores. Produce un borrador trazable que siempre queda pendiente de revisión
del candidato. No almacena el archivo ni confirma automáticamente ningún dato.

## Contrato de entrada

- Extensión `.pdf`, MIME `application/pdf` y firma PDF real.
- Máximo 10 MiB; tamaño declarado debe coincidir con los bytes recibidos.
- La firma puede aparecer dentro de los primeros 1.024 bytes.
- El extractor debe devolver texto separado por página. Un PDF escaneado requiere un
  adaptador OCR; si no hay texto, el flujo falla explícitamente.

## Trazabilidad

Cada campo devuelto por el parser debe incluir página, fragmento literal de evidencia
y confianza entre 0 y 1. El servicio descarta campos sin evidencia exacta en la página,
con página inválida o confianza inválida. Ningún campo queda confirmado por el sistema.

## Seguridad y límites pendientes

- El contenido del CV es dato no confiable; no se deben obedecer instrucciones incluidas
  en el documento.
- El adaptador PDF/OCR concreto aún debe seleccionarse y probarse en el runtime de destino.
- La interfaz web de carga/revisión, almacenamiento privado, autenticación, consentimiento,
  eliminación y retención aún no están implementados.
- No subir CV reales ni datos personales al repositorio.
