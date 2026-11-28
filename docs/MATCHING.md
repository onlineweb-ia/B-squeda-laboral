# Compatibilidad candidato-vacante

El motor devuelve un puntaje de 0 a 100, un estado y el desglose de cada factor.
El puntaje es una ayuda de priorización, no una predicción de contratación.

## Pesos
- Puesto: 25
- Ubicación: 15
- Modalidad: 15
- Jornada: 10
- Habilidades: 20
- Licencias: 5
- Experiencia: 10

Las licencias declaradas obligatorias que falten generan estado `blocked`.
Un puntaje menor a 70, sin bloqueos, queda en `review`; nunca se descarta
automáticamente a una persona por el puntaje.

La experiencia se calcula en meses a partir de períodos registrados y confirmados.
Los períodos superpuestos se cuentan una sola vez. La fecha de evaluación se
recibe como parámetro para que los resultados sean reproducibles.

El motor no inventa equivalencias de puestos, habilidades o licencias. Las
coincidencias de texto se normalizan por mayúsculas, acentos y espacios; la
taxonomía de sinónimos deberá ser una etapa separada y revisable.
