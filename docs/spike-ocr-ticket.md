# Spike #090 — OCR de ticket: cliente vs. LLM con visión

Decide cómo convertir la foto de un ticket (o la captura de un resumen) en borradores con monto, comercio y fecha. Es un spike: compara las opciones y recomienda una, sin implementar. Origen: spike #084 (Kesef). Tarjeta: <https://trello.com/c/PKddcZpK/90-090-spike-perze-ocr-de-ticket-cliente-vs-llm>.

## Resumen

- **Recomendación: LLM con visión detrás de una ruta del servidor**, con la key de la instancia como variable de entorno opcional. Sin key, la función queda apagada, igual que Resend. El resultado entra como borrador (`status = 'draft'`, `source = 'ocr'`) a la bandeja "Por revisar" (#087), nunca como movimiento confirmado.
- **No conviene Tesseract.js en el cliente.**
  - Acertó **9 de 12** movimientos completos, con preprocesado y sobre tickets sintéticos que lo favorecen.
  - Las fallas son las que más importan: la foto gastada, la sombra sobre el total y el JPEG chico. En el ticket gastado no leyó **nada**.
  - Pesa **~3,5 MB comprimidos** la primera vez y suma un parser de tickets que hay que mantener.
- El LLM más barato que probamos (clase Haiku) acertó **12 de 12** sin ver la respuesta.
- **Lo que cuesta el LLM es privacidad, no plata.** La foto sale del dispositivo hacia el proveedor. Por eso hay que avisarlo antes del primer uso, y en self-host el dueño elige el proveedor.

## Cómo se probó

- **Muestras:** 10 imágenes sintéticas de comercios inventados, generadas por `docs/spike-ocr-ticket/generar-muestras.py` con semilla fija. Son 8 tickets y 2 capturas de app bancaria, y suman 12 movimientos, porque una captura trae 3. No se usó ningún ticket ni resumen real de Marco.
- **Variantes:** las muestras cubren escaneo limpio, foto girada con luz despareja, factura B argentina con CUIT, restaurante con propina y año de dos dígitos, térmico gastado, café en EUR con fecha ISO, foto chica muy comprimida (tipo WhatsApp), foto en perspectiva con sombra sobre el total, captura en modo oscuro y resumen de tarjeta con dos monedas.
- **Verdad:** `docs/spike-ocr-ticket/verdad.json`. El puntaje es por campo: monto exacto, moneda ISO, comercio igual al impreso (sin distinguir mayúsculas) y fecha `YYYY-MM-DD`. Lo calcula `puntuar.mjs`.
- **Cliente (Tesseract.js 6.0.1, idioma `spa`):** corre en `ocr-tesseract.mjs` y tiene dos variantes.
  - *Crudo:* la imagen tal cual.
  - *Preprocesado:* escala de grises, estirado de contraste y ancho mínimo de 1000 px. Es lo que haría un `<canvas>` antes del OCR.
  - El texto pasa por un parser heurístico que busca la línea `TOTAL`, la fecha en cuatro formatos, el comercio en la primera línea y la moneda por símbolo. Sin línea `TOTAL`, lee filas tipo captura.
  - Medido en Node 22 en la Mac (Apple Silicon).
- **LLM:** un subagente con **Claude Haiku 5.5** (`claude-haiku-5-5`, el modelo más barato disponible) leyó solo una copia de las imágenes. No tenía acceso a `verdad.json` ni a los resultados de Tesseract. Las instrucciones fueron:
  - un ticket es un gasto con el total final;
  - una captura puede traer varios movimientos;
  - `$` sin otra pista es UYU y `US$` es USD;
  - CUIT o CABA indican ARS.
  - La salida es JSON. Está en `resultados/llm-haiku.json`.

Para reproducir, desde una carpeta temporal:

```bash
cp -r docs/spike-ocr-ticket "$(mktemp -d)" && cd "$_/spike-ocr-ticket"
pnpm init && pnpm add tesseract.js@6.0.1 sharp@0.35
python3 generar-muestras.py          # regenera muestras/ y verdad.json (idénticos a los versionados)
node ocr-tesseract.mjs && node ocr-tesseract.mjs pre
node puntuar.mjs resultados/tesseract-crudo.json
node puntuar.mjs resultados/tesseract-preprocesado.json
node puntuar.mjs resultados/llm-haiku.json
```

`tesseract.js` y `sharp` se instalan **solo en la carpeta temporal**. El spike no agrega dependencias al repo.

## Tabla de precisión

Aciertos por campo sobre 12 movimientos. "Completo" quiere decir que los cuatro campos están bien.

| Opción | Monto | Moneda | Comercio | Fecha | Completo | Tiempo por imagen |
|---|---|---|---|---|---|---|
| Tesseract.js crudo | 9/12 | 11/12 | 9/12 | 10/12 | **8/12 (67 %)** | 83–444 ms (prom. 228) |
| Tesseract.js + preprocesado | 10/12 | 11/12 | 9/12 | 10/12 | **9/12 (75 %)** | 91–627 ms (prom. 337) |
| LLM visión (Claude Haiku 5.5) | 12/12 | 12/12 | 12/12 | 12/12 | **12/12 (100 %)** | no medido (red + modelo) |

Detalle por muestra. En la columna de Tesseract, "Completo" es la variante preprocesada y entre paréntesis va la cruda.

| Muestra | Caso | Tesseract (completo) | LLM (completo) | Qué falló en Tesseract |
|---|---|---|---|---|
| t01 | Súper UY, escaneo limpio | ✓ | ✓ | — |
| t02 | Farmacia, foto girada 4° | ✓ | ✓ | — |
| t03 | Kiosco AR, factura B | ✓ | ✓ | — |
| t04 | Restaurante, propina, año `26` | ✓ | ✓ | — |
| t05 | Térmico gastado (bajo contraste) | ✗ | ✓ | No reconoció ningún texto, ni crudo ni preprocesado |
| t06 | Café en Madrid, EUR, ISO | ✓ | ✓ | — |
| s07 | Captura modo oscuro | ✓ | ✓ | — |
| s08 | Resumen de tarjeta, 3 movimientos | 2 de 3 | 3 de 3 | Leyó `Uber "Trip` en vez de `Uber *Trip` |
| t09 | Foto chica, JPEG fuerte | ✓ (crudo ✗) | ✓ | Crudo: leyó `TOTAL 05,00` en vez de 485,00; el preprocesado lo arregló |
| t10 | Perspectiva + sombra sobre el total | ✗ | ✓ | Leyó hasta la mitad; la sombra se comió el total y la fecha quedó sin asociar |

**Cómo leer estos números:**

- Las muestras son sintéticas y están impresas con una fuente digital nítida (Menlo). Eso es mejor que cualquier térmico real, así que **Tesseract va a rendir peor con tickets reales, no mejor**.
- Para el LLM, 10 muestras no alcanzan para afirmar 100 % en producción. Lo que sí muestran es la diferencia en los casos difíciles: los tres tickets en los que falló Tesseract el LLM los resolvió todos.
- La moneda de Tesseract sale casi siempre del valor por defecto (UYU), no de una lectura. Ese 11/12 es engañoso.
- La "confianza" que reporta Tesseract no detecta los errores. Dio 73 en t09 con el total bien y 79 en t10 con el total perdido. No sirve como umbral para decidir cuándo confiar.

## Impacto en bundle y rendimiento

Para Tesseract.js en el cliente, medido sobre los paquetes instalados:

| Pieza | Crudo | gzip -9 | brotli |
|---|---|---|---|
| `tesseract.esm.min.js` (API) | 62 KB | 10 KB | 8 KB |
| `worker.min.js` | 109 KB | 33 KB | 27 KB |
| `tesseract-core-simd-lstm.wasm.js` (motor, WASM embebido) | 3,8 MB | 1,4 MB | 1,1 MB |
| `spa.traineddata` (modelo `4.0.0_best_int`) | 3,2 MB | 2,0 MB | — |
| **Total de la primera lectura** | **~7,2 MB** | **~3,5 MB** | — |

- No toca el bundle inicial si se carga con `import()` diferido, igual que los módulos opcionales. Lo que pesa es **la primera lectura: ~3,5 MB por la red**. En un plan de datos móvil de la región, eso se nota.
- Por defecto, tesseract.js baja el motor y el idioma desde jsDelivr.
  - Funciona hoy porque `next.config.ts` no define CSP.
  - El precache de Serwist (`scripts/build-sw.mjs`) no lo cubre, porque no está en `public/`. Sin conexión no funciona la primera vez.
  - Si se sirvieran desde `public/` para que funcione offline, `public/**/*` entra entero al precache. Serían **~3,5 MB más para cada usuario**, use o no el OCR. Habría que excluirlo del precache y cachearlo en el primer uso.
- **Tiempo:** 0,1–0,6 s por imagen en la Mac. No se midió en un celular de gama media, donde el WASM sin hilos corre varias veces más lento. Eso queda para la tarjeta de implementación si se elige el camino del cliente.
- **Parser:** Tesseract devuelve texto, no campos. El parser de este spike tiene ~60 líneas y ya falla con una sombra. `parseVoiceCapture`/`parseVoiceExpenses` (`src/features/capture/parse-voice.ts`) están pensados para frases dictadas: toman el primer número y no extraen fecha. No sirven para el texto de un ticket.

Para el LLM con visión:

- **Bundle: 0 KB.** El cliente sube la foto comprimida (~200 KB, ya previsto en `docs/00-producto.md`) a una ruta del servidor.
- **Costo por ticket**, estimado con la fórmula documentada por Anthropic: tokens de imagen ≈ ancho × alto / 750.
  - Una foto reducida a 1000 × 750 px son ~1.000 tokens de entrada, más ~300 de instrucciones y ~100 de salida.
  - El precio exacto se consulta al implementar. Clase Haiku es el escalón más barato y alcanzó en esta prueba.
  - El costo lo paga quien pone la key: la instancia, o el usuario si en el futuro se permite traer la suya.
- **Offline:** no funciona sin red. Encaja con el outbox: la foto se guarda y se procesa al volver la conexión. Mientras tanto, la carga manual sigue en 5 segundos, sin esperar al OCR.

## Impacto en privacidad

| | Tesseract.js en el cliente | LLM con visión |
|---|---|---|
| ¿La imagen sale del dispositivo? | No (solo se baja el modelo, desde jsDelivr o desde la instancia) | Sí: va a la instancia y de ahí al proveedor del modelo |
| Qué datos viajan | Ninguno | Lo que tenga el ticket: comercio, dirección, RUT/CUIT, últimos 4 de la tarjeta, a veces nombre del titular |
| Key | No hace falta | Secreta: **solo en el servidor**, nunca en el bundle (misma regla que la secret key de Supabase) |
| Self-host | Funciona igual | El dueño elige proveedor y pone su key; sin key, la función no aparece |
| Retención | — | Depende del proveedor. Hay que avisarlo en un aviso de una vez antes del primer uso |

- La llamada al LLM **nunca sale desde el cliente**. Va por una ruta propia, como `/api/fx` para cotizaciones: la key queda en el servidor y el cliente solo conoce su instancia.
- Que cada usuario traiga su propia key obliga a guardar un secreto por usuario: cifrado, esquema nuevo y RLS. Eso cae en "esquema y auth", así que requiere plan y OK de Marco. Queda afuera de la primera versión.
- Un modelo de visión self-hosted (un endpoint compatible con OpenAI, por ejemplo Ollama) daría privacidad total al que hostea. **No se probó en este spike.** Va como tarjeta aparte.

## Recomendación

1. **Camino principal:** ruta del servidor `POST /api/receipts/extract`, con LLM con visión y key de instancia opcional (`env.ts`, server).
   - Sin key responde 503 y la UI no muestra la opción, igual que `src/app/api/emails/invite/route.ts`.
   - La salida se valida con un esquema Zod estricto: `{ amount, currency, merchant, date }[]`.
   - Los montos pasan a `bigint` con `lib/money` y nunca se usa `parseFloat`.
   - Cada fila se crea como **borrador** en la bandeja "Por revisar": `status = 'draft'`, `source = 'ocr'`. Los dos valores ya existen en el esquema (`src/lib/db/schema.ts`) y los borradores no mueven saldo.
2. **Prompt:** las mismas reglas de esta prueba (total final, varias filas por captura, pistas de moneda), con la moneda base del household como valor por defecto en lugar de UYU fijo.
3. **Sin OCR en el cliente por ahora.** Sí se puede preprocesar en el cliente: reducir y comprimir la foto antes de subirla, lo que baja costo y tokens.
4. **Aviso de privacidad** de una sola vez, antes del primer envío, que nombre al proveedor que configuró la instancia.

## Hallazgo: la foto hoy no se adjunta

La tarjeta dice que "la foto del ticket se adjunta pero no se lee". En el código actual **no hay subida de adjuntos**:

- `transactions.attachments` existe (`jsonb`, `[{path, mime, size, thumb}]`), pero todo el código escribe `[]`.
- No hay bucket de Storage en `supabase/migrations/`.
- El `share_target` del manifest acepta texto y URL, no archivos.

El OCR necesita primero poder recibir la foto. Va como primera tarjeta.

## Propuesta de tarjetas siguientes

| # | Tipo | Título | Alcance | Necesita OK de Marco |
|---|---|---|---|---|
| 1 | FEAT | Adjuntar foto de ticket a un movimiento | Bucket de Storage con RLS, compresión en el cliente (~200 KB), escritura de `attachments`, miniatura en el detalle | Sí: esquema/Storage y RLS |
| 2 | FEAT | Leer ticket con LLM con visión → borradores | `POST /api/receipts/extract`, key de instancia opcional en `env.ts`, esquema Zod de salida, creación de borradores `source = 'ocr'` en la bandeja #087, tests del parseo y de la ruta sin key | Sí: dependencia del SDK del proveedor (o `fetch` directo) |
| 3 | FEAT | Entrada "Foto de ticket" en la captura y share target con imagen | Botón en la captura y `share_target` con `files` en el manifest; la foto queda en el outbox si no hay red | No |
| 4 | DOCS | Aviso de privacidad y self-host del OCR | Texto del aviso de una vez, sección en `docs/self-hosting.md` con la variable de entorno y el proveedor | No |
| 5 | SPIKE | Modelo de visión self-hosted y key por usuario | Probar un endpoint compatible con OpenAI (Ollama + modelo de visión) con estas mismas muestras; diseñar el guardado cifrado de una key por usuario | Sí, si avanza a implementación (secretos y esquema) |
| 6 | QA | Medir con tickets reales anonimizados | Repetir la tabla con 10–20 tickets reales que Marco elija y anonimice, para confirmar la precisión fuera de las muestras sintéticas | Sí: elegir las muestras |

## Archivos del spike

Todo está en `docs/spike-ocr-ticket/`:

- `muestras/`: las 10 imágenes.
- `verdad.json`: el valor esperado de cada campo.
- `generar-muestras.py`: genera las muestras.
- `ocr-tesseract.mjs`: Tesseract.js más el parser heurístico.
- `puntuar.mjs`: calcula el puntaje.
- `resultados/`: la salida de cada opción. Los tiempos de Tesseract varían entre corridas; los aciertos no.
