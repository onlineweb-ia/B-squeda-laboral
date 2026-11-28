# Parser conservador de campos del CV

Este módulo implementa un parser determinista sin IA externa. Solo extrae hechos con etiquetas explícitas (nombre, teléfono, localidad, provincia, experiencia declarada, formación, habilidades y licencias) y direcciones de email que coincidan con un patrón completo.

Cada dato conserva página, evidencia literal y confianza heurística. El servicio de ingestión vuelve a validar evidencia y valor antes de producir un borrador. Todos los campos permanecen sin confirmar hasta que el candidato los revise.

No infiere experiencia, fechas, cargos, duración, educación formal, disponibilidad, modalidad, remuneración ni preferencias laborales. Tampoco construye por sí solo un CandidateProfile completo: los campos obligatorios ausentes deben ser completados o confirmados por el candidato mediante la futura interfaz.

El parser es una primera etapa determinista y auditable. No reemplaza revisión humana ni un extractor semántico supervisado.
