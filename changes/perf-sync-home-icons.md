---
bump: patch
---

## Técnico

### Sincronización, home e íconos más livianos

- **`pull.ts` / `invalidate-after-pull.ts`**: el solape de 5 s del watermark volvía a bajar el
  último movimiento en cada ciclo de 30 s y lo contaba como novedad, así que se invalidaba casi
  todo el caché aunque nadie hubiera cambiado nada. Ahora cada fila se compara por contenido, y cada pestaña
  recuerda lo último que vio (Dexie es compartida entre pestañas; el caché de queries, no). Eso
  también detecta cambios que antes solo se veían de rebote: saldos, tags, comercios, miembros y
  operaciones de inversión. Sin novedades se siguen refrescando las lecturas directas al servidor y
  las cotizaciones; si el pull falla a mitad de camino, se refresca lo local.
- **`home-data.tsx`**: la tendencia de 14 días formateaba dos fechas por movimiento y por día; ahora
  las calcula una vez por día.
- **`phosphor-weights-loader.mjs`**: cada ícono viajaba en seis pesos y la app usa tres. El loader
  saca los otros en el build: unos 67 KB gz menos de JavaScript en todas las rutas. Falla el build
  si el paquete cambia de formato.

## Público

### Mejorado

- La app abre más rápido, sobre todo con mala señal.
- El inicio responde mejor cuando tenés muchos movimientos cargados.
