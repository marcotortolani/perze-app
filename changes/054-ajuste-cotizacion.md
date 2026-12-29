---
bump: patch
---

## Técnico

### Spike: ajuste de la cotización según las tasas reales (#054)

Solo documentación: sin cambios en la app, migración ni dependencias.

- **`docs/spike-ajuste-cotizacion.md`**: propone un factor por par y tipo de cuenta (mediana de los últimos 5 días con tasa real, desde 3 que coincidan), dónde se guarda, cómo se muestra y se apaga. Marco elige el modelo antes de implementar.
- **`docs/spike-ajuste-cotizacion/simular.mjs`**: simulación con datos sintéticos y semilla fija que respalda el mínimo de datos y la mediana.
