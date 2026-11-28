# Arquitectura propuesta

## Componentes
- Web app: registro, perfil, preferencias, revisión de CV y tablero.
- Worker API: autenticación, validación y endpoints.
- D1: perfiles, fuentes, empleos, postulaciones, consentimiento y auditoría.
- Queues: descubrimiento, normalización, scoring, preparación y verificación.
- Source adapters: un adaptador aislado por fuente y modo de permiso.
- Browser automation: solo adaptadores `approved_browser`; nunca navegador genérico
  con acceso libre a cualquier portal.
- GitHub Actions: typecheck, tests, lint, secret scan y pruebas de política.

## Principio
La IA no decide permisos ni escribe directamente estados críticos. Una capa determinística
valida permisos, deduplicación, consentimiento, campos y transiciones. La IA propone
clasificaciones, resúmenes y redacción; el código aplica las reglas.

## Estados
`discovered -> qualified -> prepared -> submitting -> sent`
Ramas: `rejected`, `blocked`, `failed`, `unknown`.
Solo el verificador puede convertir `submitting` en `sent`, y requiere evidencia.
