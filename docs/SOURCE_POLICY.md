# Política de fuentes y automatización

## Default
Toda fuente nueva comienza con `automation_mode: deny`. No se automatizan login,
navegación autenticada, extracción masiva ni envíos hasta revisar términos vigentes
y confirmar una vía permitida (API, integración oficial o permiso expreso).

## Estados
- `approved_api`: API oficial y uso autorizado.
- `approved_public`: extracción pública permitida, con límites aplicables.
- `approved_browser`: automatización de navegador expresamente permitida.
- `manual_handoff`: se puede descubrir/preparar, pero el candidato realiza el envío.
- `deny`: no automatizar.

## Bumeran Argentina
Clasificado como `manual_handoff`: sus términos prohíben usar mecanismos, software,
herramientas o agentes distintos de las herramientas de búsqueda provistas por el sitio
para navegar o buscar. No automatizar navegación ni postulaciones.

Términos: https://www.bumeran.com.ar/terminos-y-condiciones
Revisado: 2026-11-28. Volver a comprobar antes de cualquier cambio de estado.

## Otros portales
No asumir que una fuente permite automatización porque técnicamente sea posible.
Registrar URL de términos, fecha de revisión, conclusión y evidencia antes de habilitarla.
