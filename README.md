# Buscador y Postulador Laboral — MVP

Sistema multi-candidato para Argentina. Busca oportunidades, evalúa compatibilidad,
prepara candidaturas y automatiza envíos únicamente en fuentes cuya política lo permita.

## Estado
Fundación técnica y controles iniciales. Todavía no es un bot operativo: no incluye
conectores de portales, autenticación de candidatos ni envíos reales.

## Principios
- No inventar datos, experiencia, estudios, habilidades ni respuestas.
- No automatizar sitios que prohíban esa actividad.
- No eludir CAPTCHA, MFA, límites ni controles anti-bot.
- No declarar una postulación enviada sin evidencia verificable.
- Proteger CV, datos personales y credenciales.
- Distinguir `sent`, `prepared`, `blocked`, `failed` y `unknown`.

## Stack propuesto
- Cloudflare Workers: API y coordinación.
- Cloudflare D1: perfiles, empleos, postulaciones y auditoría.
- Cloudflare Queues: trabajos asíncronos.
- Browser automation: solo en fuentes expresamente autorizadas.
- GitHub Actions: pruebas y controles obligatorios.

## Primeros pasos
1. Leer `AGENTS.md` y `CORRECT.md`.
2. Revisar `docs/MVP.md` y `docs/SOURCE_POLICY.md`.
3. Implementar primero perfil, validadores y modelo de datos.
4. No conectar portales hasta verificar sus condiciones vigentes.

## Comandos
```bash
npm install
npm test
npm run typecheck
```
