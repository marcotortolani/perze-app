# Idea a futuro: acompañamiento guiado — la app crece con el usuario

Estado: **idea, sin diseño ni plan**. Registrada el 22 de agosto de 2026 a pedido de Marco,
al construir la pantalla de Ayuda (`/more/faq`). No confundir con las FAQs: las FAQs
resuelven una pregunta puntual cuando el usuario ya sabe que tiene una pregunta; esto es lo
otro — la app anticipándose, en el momento y lugar exactos donde la duda va a nacer.

## La tesis

Un manual de usuario es aburrido, difícil de entender y, cuando el producto es complejo,
abrumador. La alternativa no es "mejor manual": es que **la complejidad aparezca de a una,
en contexto, cuando el usuario la necesita** — la app acompaña el crecimiento, el
aprendizaje y la necesidad del usuario, en vez de mostrarle todo el mapa el primer día.

Perze ya tiene la mitad estructural de esta tesis resuelta: la progresividad por flags
(monedas en uso, miembros, módulos — `CLAUDE.md`) hace que lo que no se usa no exista en
pantalla. Lo que falta es la otra mitad: **cuando el usuario cruza un umbral nuevo, nadie lo
recibe del otro lado**. Activa su segunda moneda y nada le dice que ahora existe un tipo de
cambio que puede configurar; crea su primera tarjeta y nadie le pregunta lo único que
importa para modelarla bien.

## Los momentos guiables detectados

Cada uno es un punto donde hoy el usuario decide a ciegas y el costo del error se paga
después (deshacer una cuenta mal modelada es más caro que crearla bien):

- **Crear una cuenta**: qué es esta cuenta, qué moneda usa, y la pregunta que hoy nadie
  hace — *"¿vas a hacer consumos en otras monedas con esta cuenta?"* → si sí, ofrecer ahí
  mismo dejar configurado el tipo de cambio que va a necesitar, en vez de que el primer
  gasto en moneda extranjera caiga en "sin cotización".
- **Crear una tarjeta de crédito**: *"¿tu tarjeta maneja una sola moneda o varias?"* → una
  sola: camino actual, listo. Varias: guiar la secuencia completa (esta cuenta para la
  primera moneda → crearla agrupable → crear la segunda cuenta y unirla al grupo), que hoy
  existe pero hay que saber que existe. Es el caso más claro de conocimiento que la app
  tiene y el usuario no.
- **Primer gasto en una moneda nueva**: explicar una sola vez qué pasó (se convirtió con
  tal tasa / quedó pendiente) y dónde se controla.
- **Primer cierre de tarjeta / primer "pagar tarjeta"**: qué es el resumen, por qué el
  monto es ese.
- **Activar un módulo**: presupuestos/metas/recurrentes podrían arrancar con su propio
  micro-momento guiado ("creá tu primer presupuesto con lo que ya gastás") en vez de una
  pantalla vacía genérica.

## Principios (heredados de las decisiones ya cerradas)

- **Nunca un tour.** Los tours de bienvenida se saltean y se olvidan. La guía correcta
  aparece en el momento del umbral, una sola vez, y es descartable.
- **Preguntas, no explicaciones.** "¿Tu tarjeta maneja varias monedas?" enseña más que un
  párrafo sobre grupos de cuentas — la respuesta del usuario ELIGE el camino y la app hace
  el resto.
- **El presupuesto de ruido manda igual.** Una guía contextual compite por los mismos
  elementos de pantalla que todo lo demás; si no entra, no entra.
- **Cada guía tiene salida hacia la Ayuda.** El momento guiado resuelve el 90%; el "quiero
  entender más" linkea a la entrada correspondiente de `/more/faq` (los slugs de
  `parse-faq.ts` ya existen como ancla estable para deep-links).

## Piezas que ya existen para construir esto

- `ContextualTooltip` (L5, `src/design-system/systems/`) — el mecanismo diseñado para
  "explicar una feature nueva la primera vez". Hoy subutilizado.
- Los flags de progresividad y `enabled_modules` — definen los umbrales sin código nuevo.
- El formulario de cuenta ya distingue tipo tarjeta y ya sabe crear/unir grupos — solo le
  falta la pregunta que elige el camino.
- Las FAQs (`FAQ.md` + `/more/faq`) como capa de profundidad debajo de cada guía.
- `NeedsFxBanner` y la cadena de resolución FX — el "no te olvides del tipo de cambio" ya
  tiene dónde apoyarse.

## Qué NO es

- No es un manual progresivo ni una sección "Aprendé Perze".
- No es gamificación (badges, progreso, rachas).
- No es un chatbot.
- No reemplaza a las FAQs — las complementa desde el otro extremo.

## Próximo paso cuando se retome

Elegir UN momento (la candidata obvia es la tarjeta multimoneda, que es la pregunta real
que originó esta idea), diseñar ese único flujo guiado de punta a punta, medir si cambia el
resultado (cuentas de tarjeta bien agrupadas vs. sueltas), y recién después generalizar el
patrón a los demás momentos.
