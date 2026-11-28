# Proyección de CV a perfil laboral

Convierte el borrador de extracción en una sugerencia parcial compatible con `CandidateProfile`.

- Solo mapea campos con semántica compatible: contacto, localidad, resúmenes declarados, habilidades y licencias.
- Conserva evidencia, página y confianza para cada sugerencia.
- Todos los campos quedan sin confirmar.
- Devuelve una lista explícita de campos obligatorios faltantes.
- No inventa preferencias, disponibilidad, puestos buscados, modalidades, salario, fechas ni experiencias estructuradas.

No devuelve un perfil válido ni permite postular. La próxima interfaz debe pedir al candidato completar y confirmar los campos faltantes antes de validar el perfil.
