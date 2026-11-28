# Persistencia del CV y borrador de perfil

## Qué implementa esta etapa
- Recibe un candidato ya autenticado por el servidor; el ID no debe venir del formulario ni del JSON del usuario.
- Reutiliza validación PDF, extracción de texto, parser conservador y proyección al perfil.
- Guarda el PDF original en un bucket R2 privado, bajo una clave interna asociada al candidato.
- Guarda en D1 metadatos, hash SHA-256, campos extraídos, evidencia por página y borrador del perfil.
- Todo queda en estado `needs_candidate_review`; ningún dato se confirma automáticamente.
- Si falla la persistencia de D1, intenta borrar el objeto R2 y la fila previa para evitar archivos huérfanos.

## Qué todavía NO hace
- No expone un endpoint HTTP ni una pantalla de carga.
- No autentica al candidato ni verifica propiedad de sesión; el servicio exige que el llamador le entregue un ID ya autenticado.
- No confirma el perfil; eso requiere una acción explícita del candidato y validación del perfil completo.
- No ejecuta todavía búsquedas de vacantes ni genera avisos.
- No se ha conectado a un bucket D1/R2 real ni desplegado en Cloudflare.

## Seguridad
- El bucket debe ser privado, sin dominio público ni URLs públicas.
- La ruta R2 usa un ID validado y no el nombre original del archivo.
- El nombre original se sanea y solo se conserva como metadato.
- El CV y su texto se consideran datos no confiables.
- No se incluyen CV reales ni datos personales en pruebas.
