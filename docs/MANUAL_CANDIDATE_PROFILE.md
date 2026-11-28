# Perfil laboral sin CV

El candidato autenticado puede iniciar un borrador vacío con `POST /api/profile/draft`. No se crea un PDF ficticio ni se escribe contenido en el bucket R2.

La migración 0004 permite que `candidate_profile_drafts.cv_document_id` sea NULL. Los borradores originados en un CV siguen vinculados al documento; los creados manualmente no lo están. Ambos usan el mismo flujo de edición, validación y confirmación.

Si ya existe un borrador pendiente para el candidato, el endpoint devuelve ese borrador en lugar de crear otro. La ruta requiere sesión válida y mismo origen.

La pantalla ofrece la opción de crear el perfil manualmente y utiliza los mismos campos y validadores que la revisión de un CV. Los campos obligatorios se completan de forma explícita; no se rellenan preferencias por inferencia.
