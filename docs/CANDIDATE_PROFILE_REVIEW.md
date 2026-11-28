# Revisión y confirmación del perfil

El candidato autenticado puede editar el borrador mediante `PUT /api/cv/draft`. El servidor aplica una lista permitida de campos y conserva el borrador como `needs_candidate_review`; los cambios guardados quedan marcados como revisados por el candidato, pero eso no confirma el perfil completo.

La confirmación requiere `POST /api/profile/confirm` con `{"confirm":true}`, misma sesión y mismo origen. El servidor valida el modelo `CandidateProfile` con el validador del dominio. Si faltan campos o hay errores, responde 422 y no cambia el estado a confirmado.

Al confirmar, se persiste el perfil normalizado en `candidates.profile_json`, se actualiza el nombre/localidad/provincia de la cuenta y se marca el borrador como `confirmed` con fecha. La evidencia de los campos pasa a `confirmedByCandidate: true` únicamente después de la acción explícita de confirmación.

La interfaz permite completar contacto, puestos, localidades, modalidad, jornada, disponibilidad, experiencia, estudios, habilidades, licencias, idiomas y expectativa salarial. Las estructuras de experiencia, estudios e idiomas se editan como JSON. No se infieren preferencias desde el CV. Los campos de moneda y período se fijan en ARS mensual por el modelo del producto.

## Límites
- No incluye edición posterior de un perfil ya confirmado.
- No incluye recuperación de contraseña, verificación de email, exportación ni eliminación.
- No existe todavía flujo de búsqueda de vacantes.
- No desplegar hasta completar revisión de privacidad, medir CPU en Workers Free y probar en runtime real.

## Controles reforzados
- Guardar cambios no marca los datos como confirmados: la evidencia registra revisión del candidato y mantiene `confirmedByCandidate: false`.
- Solo la acción explícita de confirmación cambia esa marca a `true`.
- La escritura del perfil principal y el cambio de estado del borrador se ejecutan en un único lote transaccional D1.
- Las rutas de edición y confirmación requieren sesión válida y validación estricta del origen.
