---
bump: patch
---

## Técnico

### Un archivo de cambios por PR

Sin migración ni dependencias nuevas.

- **`changes/`**: cada PR deja su entrada en un archivo propio. Ya no edita la versión ni los changelogs, que eran la causa de 10 de los últimos 11 merges con conflictos.
- **`pnpm release`** (`scripts/release.mjs`): junta los archivos pendientes en una versión, escribe los dos changelogs y los borra. No commitea.
