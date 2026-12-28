# Cambios pendientes de publicar

Cada PR agrega **un archivo propio** en esta carpeta. Ningún PR edita la versión de
`package.json`, `CHANGELOG.md` ni `CHANGELOG-PUBLIC.md`: si lo hicieran, dos PR abiertos a la vez
chocarían siempre en las mismas líneas.

## Formato

Nombre: el número de tarjeta y un resumen, por ejemplo `133-por-categoria.md`.

```markdown
---
bump: minor
---

## Técnico

### Vista "Por categoría" en Movimientos (#133)

- **`category-breakdown.ts`**: qué cambió y por qué.

## Público

### Nuevo

- En Movimientos podés ver tus gastos por categoría.
```

- **`bump`**: `patch` para arreglos y cambios internos, `minor` para algo nuevo, `major` para un
  cambio incompatible.
- **`## Técnico`** (obligatorio): va a `CHANGELOG.md`, con el detalle de un PR.
- **`## Público`** (solo si se nota al usar la app): va a `CHANGELOG-PUBLIC.md`. Cada línea va
  debajo de `### Nuevo`, `### Mejorado` o `### Arreglado`. Las reglas de tono están en ese archivo.

`pnpm test` valida los archivos pendientes.

## Publicar

En `test`, antes de pasar a `main`:

1. `pnpm release` junta los cambios en una sola versión (el `bump` más alto), escribe los
   changelogs (el público, solo si algún cambio trae `## Público`) y borra los archivos usados.
2. Revisá el diff y commiteá.
