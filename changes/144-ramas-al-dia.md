---
bump: patch
---

## Técnico

### Las ramas retomadas se ponen al día antes de entregar (#144)

Sin migración ni dependencias nuevas.

- **`CLAUDE.md`**: la rama se mergea con su base antes de empezar y antes de entregar. Los PR 29 y 30 salieron con conflictos porque sus ramas eran del 23 y 24 de diciembre: se retomaron el 28 sin traer `test`, así que todavía tenían la regla vieja de editar la versión y los changelogs.
- **`AGENTS.md`**: apunta a `CLAUDE.md`. Los agentes que solo cargan `AGENTS.md` no veían las reglas del proyecto, incluida la de `changes/`.
