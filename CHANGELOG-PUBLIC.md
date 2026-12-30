# Novedades de Perze

Este es el changelog que se muestra **dentro de la app** (Más → Acerca de → Novedades). Es
distinto de `CHANGELOG.md`: ese es técnico, para quien programa Perze; este es para quien la usa.

Las entradas nuevas no se escriben acá: van en la sección "Público" de un archivo de `changes/` y
`pnpm release` las agrega.

## Cómo escribir una entrada acá

Estas reglas son el contrato de este archivo — léelas antes de agregar una entrada, no las
inventes de memoria.

- **Para quién es**: la persona que usa la app, no quien la programa. Nunca nombres un archivo,
  una tabla, un componente, una librería o un patrón de código. Si la explicación necesita esas
  palabras para tener sentido, no está lista para acá — reescribila desde lo que la persona *ve* o
  *puede hacer ahora*, no desde lo que cambió por dentro.
- **Tono**: directo, en segunda persona ("podés", "ahora se ve", "arreglamos"), sin exclamaciones
  de marketing ni humor forzado. Una entrada de changelog no es un anuncio de producto — es un
  aviso útil.
- **Largo**: una línea por entrada, dos como máximo si de verdad hace falta contexto para que se
  entienda por qué importa. Si una entrada necesita un párrafo, es candidata a dividirse en dos
  entradas más chicas o a no estar acá.
- **Agrupar por versión**, con la fecha en español ("6 de agosto de 2026", nunca ISO ni numérico).
  Formato exacto del encabezado: `## {version} — {fecha en español}`.
- **Tres categorías posibles dentro de cada versión**, en este orden cuando aplican más de una:
  `### Nuevo`, `### Mejorado`, `### Arreglado`. Sin subcategoría si la versión trae una sola cosa.
- **Qué entra y qué no**: solo cambios que la persona usuaria puede notar o que le resuelven algo
  — una pantalla nueva, un bug visible, un flujo que ahora es más corto. Lo que **no** entra:
  refactors, cambios de infraestructura, fixes de tests, correcciones de tipos, trabajo interno de
  sincronización que no cambia lo que se ve. Si una versión técnica (`CHANGELOG.md`) no tiene
  ningún cambio user-facing, esa versión simplemente no aparece acá — no hay que forzar una
  entrada por cada bump de `package.json`.
- **Un bug arreglado se describe por el síntoma, no por la causa**: "el total de la cartera de
  inversión ahora suma bien cuando tenés posiciones en distintas monedas", nunca "corregido el
  cálculo de conversión FX en `OverviewContent.tsx`".
- **Solo español, a propósito.** Traducir cada entrada a los tres idiomas de la app en cada
  versión es un costo de mantenimiento recurrente que no se paga solo para un proyecto personal —
  la alternativa (dejar de escribir el changelog público, o escribirlo cada tanto en un idioma
  fijo) es peor que aceptar esta limitación y decirla en voz alta. Si esto cambia algún día, es una
  decisión de producto nueva, no algo para "arreglar" en silencio agregando next-intl acá.
- **Nunca se edita una entrada ya publicada** salvo error de tipeo — es un registro histórico, no
  un documento vivo. Una corrección de producto entra como una entrada nueva en la versión
  siguiente.

## 0.67.1 — 29 de diciembre de 2026

### Mejorado

- La app abre más rápido, sobre todo con mala señal.
- El inicio responde mejor cuando tenés muchos movimientos cargados.

## 0.67.0 — 29 de diciembre de 2026

### Nuevo

- Si cargaste un gasto o un ingreso en otra moneda y no había cotización, ahora podés ponerle el tipo de cambio desde su detalle: se completa el monto y se ajusta el saldo de la cuenta. Si te equivocás, lo deshacés.

### Arreglado

- El resumen por mail ya no toma como cero los movimientos en otra moneda sin cotización: los deja afuera de los totales y te dice cuántos son.

## 0.66.2 — 28 de diciembre de 2026

### Arreglado

- Si usás teclado o lector de pantalla, al abrir un panel el foco entra al panel, y al cerrarlo vuelve al botón que lo abrió.
- En la computadora, el teclado numérico de los paneles ahora acepta los números de tu teclado.

## 0.66.1 — 28 de diciembre de 2026

- En iPhone, los avisos de arriba (como el de "Actualizar") ya no quedan tapados por la barra de estado y se pueden tocar.

## 0.66.0 — 28 de diciembre de 2026

### Nuevo

- En Movimientos podés ver tus gastos por categoría, según los filtros que tengas puestos, y tocar una para ver sus movimientos y subcategorías.

## 0.65.0 — 22 de diciembre de 2026

- Si cerrás "Nueva cuenta" con datos a medio cargar, ahora podés tocar "Deshacer" y seguir donde estabas.

## 0.64.0 — 22 de diciembre de 2026

### Mejorado

- En pantallas medianas ahora ves la lista y el detalle lado a lado, sin ventanas encima.
- El menú lateral se achica a íconos para dar más lugar, y lo podés expandir cuando quieras.

## 0.63.4 — 21 de diciembre de 2026

- Los gastos e ingresos recurrentes que se cargan solos ahora usan la cotización que elegiste para esa moneda (blue, oficial, tarjeta), si está disponible.

## 0.63.3 — 21 de diciembre de 2026

### Mejorado

- Si una cuenta no tiene saldo para una transferencia o para pagar la tarjeta, ahora podés cargar un ingreso, ajustar el saldo o usar otra cuenta desde el mismo aviso.
- Cuando falta el tipo de cambio, te avisamos y podés cargarlo ahí mismo; si la cuenta no tiene saldo, no se guarda.

### Arreglado

- Al pagar la tarjeta en otra moneda, el pago queda con el monto que escribiste como salida de tu cuenta.

## 0.63.2 — 22 de diciembre de 2026

### Mejorado

- En Cuentas, el nombre y el tipo de cada cuenta se leen mejor en el teléfono. Para cambiar el orden, mantené presionada una cuenta y arrastrala; si la soltás sin moverla, podés subirla o bajarla con botones.

## 0.63.1 — 21 de diciembre de 2026

### Arreglado

- Si cargás un gasto con fecha de hace unas semanas, ahora usa la cotización manual que regía ese día, aunque después la hayas cambiado o quitado.

## 0.63.0 — 19 de diciembre de 2026

- El token de Más → Atajo de Apple Pay ahora también sirve para que un script u otra herramienta te cargue gastos en "Por revisar", con un límite de 30 por minuto. Sigue siendo solo escritura de borradores: no ve tus datos y lo revocás cuando quieras.

## 0.62.0 — 18 de diciembre de 2026

- En iPhone, tus pagos con Apple Pay pueden entrar solos a "Por revisar": configurá el atajo desde Más → Atajo de Apple Pay, elegí qué cuenta usa cada tarjeta y te llega un aviso cuando entra un gasto.

## 0.60.0 — 11 de diciembre de 2026

- Podés dictar varios gastos en una frase ("café 3.500 y nafta 20 mil con la Visa"): los revisás en una lista, ajustás monto, categoría o cuenta, y los guardás todos juntos, con deshacer.

## 0.58.52 — 10 de diciembre de 2026

- Un gasto recurrente que eliminaste ya no se vuelve a cargar solo ni te avisa que se cargó, aunque otra persona del hogar abra la app con datos viejos.

## 0.58.49 — 9 de diciembre de 2026

- Al bajar en Facturas, el botón "Nueva factura" ya no queda flotando con la lista asomando por debajo: se apoya en el borde inferior.

## 0.58.48 — 9 de diciembre de 2026

### Mejorado

- En la computadora, cargar un gasto y crear una cuenta ahora se abren en una ventana centrada en vez de ocupar toda la pantalla. Si cerrás con Esc o con la X con un gasto a medias, te avisamos y podés deshacerlo; tocar afuera no cierra nada.
- En pantallas de computadora más angostas, el detalle de un movimiento, cuenta, factura o usuario también se abre en una ventana centrada.

## 0.58.47 — 9 de diciembre de 2026

### Nuevo

- Ahora podés usar el teclado de la computadora en el teclado numérico de la app: escribí los números, la coma o el punto para los decimales, borrá con Retroceso y confirmá con Enter. Funciona al cargar un gasto, ajustar un saldo, pagar una tarjeta y al ingresar el PIN.

## 0.58.46 — 9 de diciembre de 2026

### Mejorado

- En la computadora, las hojas de opciones (elegir cuenta, categoría, fecha, filtros y demás) ahora se abren como una ventana centrada y angosta, en vez de ocupar casi todo el ancho de la pantalla.

## 0.58.45 — 9 de diciembre de 2026

### Mejorado

- En los filtros de Movimientos, cada categoría principal y cada moneda de tus cuentas se despliega ahí mismo: tocás el nombre, ves sus subcategorías o cuentas con "Todas" arriba, y podés tener varios grupos abiertos a la vez.

## 0.58.43 — 9 de diciembre de 2026

### Arreglado

- Los montos abreviados ("9,8 K", "1,3 M") ahora se redondean en vez de cortarse: antes 9.768 se veía como "9,7 K". Si el redondeo llega al siguiente tramo, también sube: 999.950 se ve como "1,0 M".

## 0.58.42 — 9 de diciembre de 2026

### Mejorado

- En los filtros de Movimientos, Categorías y Cuentas ahora son una fila que muestra lo elegido ("Comida · todas", "2 cuentas") y abre una lista con un grupo por categoría principal o por moneda, donde podés marcar varias a la vez. "Todas" ahora incluye también la categoría principal, y esa categoría ya no se elige sola: se elige con "Todas" o por sus subcategorías.

## 0.58.41 — 9 de diciembre de 2026

### Nuevo

- En los filtros de Movimientos podés elegir "Este año" y "Año pasado", o armar tu propio rango con Desde y Hasta. El rango queda aplicado aunque recargues y lo ves como una etiqueta que se quita con un toque.

## 0.58.40 — 9 de diciembre de 2026

### Arreglado

- Un cobro de factura en Movimientos, el inicio y el buscador ahora muestra tu parte, que es la que suma al total del día, con el total cobrado debajo. Al abrirlo ves tu parte arriba y el desglose con el impuesto y el socio. En el historial de la cuenta seguís viendo el total que entró.

## 0.58.39 — 9 de diciembre de 2026

### Mejorado

- Si en tu hogar todo es compartido, ya no se muestra el selector Personal / Compartido / Todo del encabezado. Aparece solo cuando tenés alguna cuenta privada.

## 0.58.38 — 9 de diciembre de 2026

### Mejorado

- En el celular, la barra de arriba y la de abajo ahora se esconden con una animación más suave, y al esconderse el contenido ya no salta ni queda una franja abajo. Tampoco reaparecen solas al llegar al final de la pantalla.

## 0.58.37 — 9 de diciembre de 2026

### Mejorado

- En los filtros de Movimientos, las categorías ahora aparecen ordenadas bajo su categoría principal, con un botón "Todas" para elegir el grupo entero, y las cuentas se agrupan por moneda.

## 0.58.36 — 9 de diciembre de 2026

### Mejorado

- En Movimientos → Historial, los montos del balance de cada período se ven con el color de su barra (aqua si es positivo, naranja si es negativo). Al pasar el mouse por una barra, o tocarla en el celular, ves el período y su monto.

## 0.58.35 — 9 de diciembre de 2026

### Arreglado

- En Movimientos, el resumen de Ingresos, Egresos y Balance y los filtros "Este mes" y "Mes pasado" ahora usan tu período (según tu día de cierre) en vez del mes calendario. Con día de cierre distinto de 1, los filtros muestran el rango, por ejemplo "25 nov – 24 dic", y el resumen coincide con el período en curso del Historial.

## 0.58.34 — 9 de diciembre de 2026

### Mejorado

- El Historial de Movimientos ahora respeta los filtros que tengas puestos (tipo, cuenta, categoría, etiqueta, comercio y más) y sus totales coinciden con la lista al tocar un período.
- Podés elegir cómo ver el Historial: Balance, Ingresos o Egresos, con un gráfico de los últimos 12 períodos y su tabla. Los períodos siguen tu día de cierre.

## 0.58.33 — 9 de diciembre de 2026

### Mejorado

- En el celular, la barra de arriba también se esconde cuando bajás y vuelve al subir, junto con la de abajo. La zona de la hora queda siempre limpia.

## 0.58.32 — 9 de diciembre de 2026

### Mejorado

- Al cargar una factura ahora elegís en qué moneda la hacés, y la cuenta de cobro solo muestra cuentas de esa moneda. Si no tenés una, te ofrecemos crearla.

## 0.58.31 — 9 de diciembre de 2026

### Mejorado

- Cuando cobrás una factura, ahora se ve como un solo movimiento por el total en tu cuenta, en Movimientos, en el inicio y en la búsqueda. Al abrirlo ves el desglose: tu parte, el impuesto y lo del socio.

## 0.58.30 — 9 de diciembre de 2026

### Mejorado

- En el celular, la barra de abajo se esconde cuando bajás por una lista y vuelve en cuanto subís un poco, para que veas más pantalla.

## 0.58.29 — 9 de diciembre de 2026

### Arreglado

- En el celular, en Facturación, el botón "Nueva factura" ya no deja un espacio vacío grande contra la barra de abajo y la lista aprovecha mejor la pantalla.

## 0.58.28 — 9 de diciembre de 2026

### Mejorado

- Al pagar lo que debés al socio o el impuesto, ahora una pista te avisa que podés tocar el monto para pagar solo una parte.

## 0.58.27 — 9 de diciembre de 2026

### Nuevo

- En Facturación podés buscar por cliente, número, importe o nota, y ordenar la lista por número, fecha de emisión, fecha de cobro, importe o cliente. La búsqueda y el orden quedan al abrir una factura o recargar.

### Mejorado

- Las facturas ahora se ordenan por número, con la más nueva arriba.

## 0.58.26 — 9 de diciembre de 2026

### Mejorado

- En Facturación, lo que tenés para pagar (impuesto y parte del socio) ahora se ve aparte de las facturas, en un bloque propio debajo del total pendiente.

## 0.58.25 — 9 de diciembre de 2026

### Nuevo

- Ahora podés eliminar una factura anulada desde su detalle. Si te arrepentís, el aviso trae "Deshacer".

## 0.58.24 — 9 de diciembre de 2026

### Arreglado

- En Facturación, en la computadora, la factura abierta se marca con un poco de aire a los lados y el texto ya no queda pegado al borde.

## 0.58.22 — 9 de diciembre de 2026

### Mejorado

- Al abrir la app, el puntito de sincronización ahora late mientras se descargan los datos más recientes, así sabés que se está actualizando.

## 0.58.20 — 9 de diciembre de 2026

### Mejorado

- Si hay cambios que no se pudieron subir, ahora te avisamos en Inicio y en Más → Estado de sincronización, en el celular y en la computadora.

### Arreglado

- Una cuenta que quedaba con datos viejos en un dispositivo porque un cambio se había trabado ahora se actualiza con lo último del servidor, y el cambio trabado queda en Sync para que decidas qué hacer.
- Los errores de sincronización ahora dicen qué pasó y se marcan enseguida, en vez de reintentarse varias veces con un mensaje confuso.

## 0.58.13 — 8 de diciembre de 2026

- Si confirmás el resumen de una tarjeta antes del día de cierre que tenías configurado, ahora se abre enseguida el ciclo siguiente y los consumos de esos días ya no quedan sin resumen.

## 0.58.11 — 8 de diciembre de 2026

### Nuevo

- En un recurrente con un período pendiente que ya pagaste por otro lado, ahora podés tocar "Saltear" para que deje de aparecer como próximo.

### Arreglado

- El gráfico de un recurrente ahora muestra bien los meses que se cobraron desde la cuenta de respaldo en otra moneda.
- Si salías del modo de ejemplo y sus datos ya no estaban, la app se quedaba en blanco: ahora te lleva a la pantalla de inicio.

## 0.58.10 — 3 de diciembre de 2026

### Arreglado

- "Nueva factura" y otras pantallas completas vuelven a scrollear cuando entrás desde la app, así llegás a cliente, fecha, cuenta y nota.

## 0.58.9 — 3 de diciembre de 2026

### Arreglado

- Al editar una factura ya cobrada ahora ves su cliente, fecha y cuenta, el resumen dice "Cobrada" en vez de "borrador", y tenés a mano "Deshacer cobro" para cambiar el resto.

## 0.58.5 — 3 de diciembre de 2026

### Mejorado

- En computadora, el selector de fecha de Facturación ya no se estira por toda la pantalla, y el porcentaje que tipeás se lee más claro.

### Arreglado

- Al pagar el IVA o a tu socio desde otra moneda, ya no aparece por un instante el aviso de que falta la cotización mientras todavía se está buscando.

## 0.58.3 — 3 de diciembre de 2026

- El botón "Deshacer" de los avisos es más fácil de tocar: responde aunque el dedo caiga un poco afuera.

## 0.58.2 — 3 de diciembre de 2026

- Al marcar una factura como cobrada, ahora ves antes cuánto suma tu cuenta, cuánto es tu ingreso, el IVA a pagar y la parte de tu socio, y podés elegir el día del cobro.
- Si los movimientos de un cobro cambiaron, "Rehacer cobro" te muestra qué monto debería tener cada uno y cuál tiene ahora.

## 0.58.1 — 3 de diciembre de 2026

- En Facturación ahora podés pagar de más el IVA o la parte de tu socio: lo que sobra queda "a favor" y se descuenta en tu próximo cobro.

## 0.58.0 — 3 de diciembre de 2026

- Nueva sección Facturación (se prende en Más → Módulos): cargá tus facturas con IVA y, si trabajás con alguien, la parte de tu socio, y mirá cuánto te falta cobrar.
- Al marcar una factura como cobrada, la plata entra a tu cuenta y solo tu parte cuenta como ingreso; el IVA y lo del socio quedan aparte como "A pagar".
- Podés pagar el IVA o a tu socio de una vez o en partes, y deshacer el cobro o el pago si te equivocaste.
- Si probás la app con datos de ejemplo, al prender Facturación vas a encontrar facturas de ejemplo para recorrerla.

## 0.51.1 — 3 de diciembre de 2026

- Si ajustás la cotización de un gasto con tarjeta, esa tasa queda para el resto del día en todos tus dispositivos y solo para tarjetas. Si preferís la cotización normal, tocá "Usar la habitual".

## 0.51.0 — 3 de diciembre de 2026

- El modo demo ahora funciona completamente en tu dispositivo: no se conecta a ningún servidor mientras probás la app.

## 0.50.13 — 3 de diciembre de 2026

- Podés pagar una deuda desde una cuenta: el pago baja lo que debés sin
  contarse como gasto, y si hay intereses los cargás aparte.
- Podés sumarle monto a una deuda que sigue creciendo, y elegir en qué cuenta
  entró la plata del préstamo.

## 0.50.12 — 2 de diciembre de 2026

- Si un gasto no te entra en la cuenta, el aviso ahora te dice cuánto falta y te deja cargar el ingreso, ajustar el saldo o usar otra cuenta, sin perder lo que estabas cargando.

## 0.50.11 — 2 de diciembre de 2026

- Una transferencia entre cuentas de distinta moneda sin cotización ya no acredita el mismo número en la otra moneda: queda pendiente hasta que resuelvas el tipo de cambio.

## 0.50.10 — 2 de diciembre de 2026

- Al cargar una transferencia, el origen y el destino ya vienen sugeridos según lo que más usás. Los podés cambiar antes de guardar.

## 0.50.9 — 2 de diciembre de 2026

- Los gastos sin cotización quedan fuera de los totales en todas las pantallas, y te avisamos cuántos son para que los resuelvas.

## 0.50.8 — 2 de diciembre de 2026

- Las cuotas de una tarjeta en otra moneda se suman en la moneda de la tarjeta, convertidas con la cotización del día.

## 0.50.7 — 2 de diciembre de 2026

- El separador decimal que elegiste en Ajustes ahora se respeta en todas las pantallas.

## 0.50.6 — 2 de diciembre de 2026

- Al entrar, el código que llega por mail se puede autocompletar, y los errores se explican en tu idioma. Si se corta la conexión, tu código sigue valiendo.

## 0.50.5 — 2 de diciembre de 2026

- Botones y links más fáciles de tocar al cargar un gasto, en el inicio y al registrarte.

## 0.50.4 — 2 de diciembre de 2026

- Un gasto en otra moneda sin cotización ya no aparece como $U 0: ves el monto original con la marca "Sin cotización".

## 0.50.3 — 2 de diciembre de 2026

- Archivar una meta, un presupuesto, un recurrente o un portafolio, o borrar una etiqueta, ahora se puede deshacer desde el aviso.

## 0.50.2 — 2 de diciembre de 2026

- Las metas vinculadas a una cuenta en otra moneda muestran el progreso real, convertido con la cotización del día.

## 0.50.1 — 2 de diciembre de 2026

- Si tus inversiones no cargan, el patrimonio ya no aparece en 0: se calcula con tus cuentas y te avisa.

## 0.49.4 — 2 de diciembre de 2026

- Cargar un gasto y la bienvenida abren más rápido: esas páginas pesan menos de la mitad.

## 0.49.2 — 2 de diciembre de 2026

- La app abre más rápido: cada pantalla descarga unos 90 KB menos.

## 0.49.1 — 2 de diciembre de 2026

- Instalar la app descarga 2,5 MB menos.

## 0.48.3 — 2 de diciembre de 2026

- Elegir una categoría desde "Otras" ahora guarda con un toque, igual que
  las categorías frecuentes.

## 0.48.2 — 2 de diciembre de 2026

- Si no instalaste la app, te la volvemos a ofrecer una sola vez, al décimo
  gasto, y nunca en medio de una carga.

## 0.48.1 — 2 de diciembre de 2026

- Podés cargar un movimiento en cualquier fecha: "Otra fecha" abre un
  calendario, y si elegís un día futuro (hasta un mes) te avisamos.

## 0.48.0 — 2 de diciembre de 2026

- Al guardar, el aviso te dice qué se guardó —monto y categoría, o la cuenta
  destino en una transferencia—, así un toque equivocado se nota en el acto.

## 0.47.4 — 2 de diciembre de 2026

- Descartar un movimiento que no se pudo sincronizar, o resolver un conflicto,
  ya no deja el saldo de la cuenta con un número equivocado.

## 0.47.1 — 2 de diciembre de 2026

- Si elegís qué cotización usar (oficial, blue, etc.) sin conexión, la
  elección ya no se pierde cuando vuelve la señal.

## 0.46.4 — 2 de diciembre de 2026

- Tocar dos veces rápido una categoría en la carga rápida ya no guarda el
  gasto duplicado, y si no se pudo guardar te avisamos sin perder lo cargado.

## 0.46.3 — 2 de diciembre de 2026

- Con el bloqueo por PIN activo, los detalles de la carga rápida ya no
  muestran los saldos de tus cuentas, ni ofrecen cuentas archivadas.

## 0.46.2 — 2 de diciembre de 2026

- Descartar un cambio pendiente de sincronizar ya no lo sube igual por
  detrás.

## 0.46.1 — 2 de diciembre de 2026

- Si quitás una cotización manual en un dispositivo, los demás dejan de
  usarla (antes la seguían aplicando a los gastos nuevos).

## 0.46.0 — 2 de diciembre de 2026

- "Hacer recurrente" desde un movimiento ya precarga el monto correcto (antes
  aparecía multiplicado por 100).

## 0.45.7 — 2 de diciembre de 2026

- Si cargaste como gasto algo que en realidad era una conciliación, ahora lo
  podés convertir en ajuste de saldo desde el detalle: deja de contar como
  gasto y el saldo queda igual.
- Si era el pago de una tarjeta o un préstamo, "Era un pago" lo pasa a
  transferencia.

## 0.45.6 — 2 de diciembre de 2026

- Las deudas guardan su moneda: una compra en dólares pasada a cuotas queda
  en dólares.
- Una deuda sin cuotas ya no muestra "Pendiente 0", y la lista y el detalle
  muestran el mismo número.
- Ahora podés eliminar una deuda (con Deshacer) y corregir el capital si
  todavía no pagaste ninguna cuota.

## 0.45.5 — 2 de diciembre de 2026

- Al cargar un gasto, la moneda ahora es la que usás habitualmente en esa
  cuenta, y cambia sola cuando elegís otra cuenta (salvo que la hayas cambiado
  vos).

## 0.45.4 — 2 de diciembre de 2026

- Pagar el resumen de una tarjeta ya no falla al marcarlo como pagado. Si
  estás sin señal, el pago queda guardado y el resumen se actualiza solo al
  volver la conexión.
- Pasar una compra recién cargada a cuotas ya no falla en silencio.

## 0.45.2 — 2 de diciembre de 2026

- Conciliar una tarjeta de crédito o un préstamo ahora pregunta cuánto debés,
  como lo dice el banco, y ajusta la deuda sin darla vuelta.

## 0.45.1 — 2 de diciembre de 2026

- Arreglamos el botón de guardar que, después de varias cargas seguidas,
  podía quedar trabado con el tilde y obligaba a cerrar la app.

## 0.44.0 — 22 de agosto de 2026

### Nuevo

- Sección de **Ayuda** en Más: preguntas frecuentes con buscador, para
  resolver dudas puntuales — cómo cargar un gasto en otra moneda, cómo
  crear una tarjeta que compra en pesos y en dólares, cómo pagarla, qué
  significa "sin cotización", y más.

### Mejorado

- El mail con el código de acceso ahora muestra el código en un recuadro
  fácil de copiar con mantener presionado, y te recuerda que en la app el
  botón "Pegar código" lo completa solo.

## 0.43.0 — 22 de agosto de 2026

### Nuevo

- Ya podés elegir cualquier país del mundo al crear tu cuenta o en tu
  perfil — antes la lista tenía solo seis países. Lo mismo con las
  monedas: el catálogo ahora cubre prácticamente todas, con buscador.
- Si cargás un gasto en una moneda sin cambio directo contra la de tu
  cuenta (por ejemplo euros pagados desde una cuenta en pesos argentinos),
  la app ahora calcula la conversión sola pasando por el dólar o por tu
  moneda principal — antes quedaba "sin cotización" hasta que la cargaras
  a mano. Igual podés ajustar la tasa vos, como siempre.

### Arreglado

- Crear una subcategoría nueva a veces la hacía desaparecer de la lista a
  los pocos segundos (no había ningún límite de cantidad — era un error de
  sincronización). Ahora queda guardada bien.
- Cambiar la cuenta de un gasto ya guardado ahora funciona bien, incluso
  si la cuenta nueva está en otra moneda: el monto se reconvierte con la
  tasa correcta. Antes podía quedar mal convertido o directamente no
  guardarse el cambio.
- Un cambio hecho desde otro dispositivo (por ejemplo una categoría nueva)
  ahora aparece en pantalla apenas se sincroniza, sin tener que salir y
  volver a entrar.

## 0.42.1 — 18 de agosto de 2026

### Arreglado

- El tipo de cambio que se mostraba al elegir una moneda en la carga de un
  gasto (y en Tipos de cambio) a veces quedaba con un montón de decimales
  y del lado incómodo de leer — "1 peso argentino = 0,0006 dólares" en vez
  de "1 dólar = 1555 pesos". Ahora siempre se muestra del lado que se
  entiende de un vistazo.
- Elegir una subcategoría (dentro de "Otras") a veces pedía tocarla dos
  veces para que quedara marcada. Ahora queda seleccionada con un solo
  toque.

## 0.42.0 — 18 de agosto de 2026

### Nuevo

- Ahora podés cargar un gasto en cualquier moneda, aunque ninguna de tus
  cuentas esté en esa moneda — útil para un viaje, donde todo lo pagás en
  euros desde una cuenta en dólares. Si todavía no hay cotización para esa
  moneda, podés cargarla vos mismo al toque, sin salir de la carga.

### Mejorado

- El selector de cuenta ahora te muestra primero las que más usás, y
  agrupa el resto por moneda — antes era una lista sin ningún orden.
- Si elegís una categoría que no está entre tus 5 más usadas, ahora la ves
  marcada en su lugar al volver a la pantalla de carga.

### Arreglado

- Elegir una categoría desde "Otras" ya no guarda el gasto de inmediato —
  ahora confirma la elección y te deja seguir completando el resto antes
  de guardar.
- Volver a entrar a la pantalla de carga después de elegir una categoría
  desde "Otras" ya no te deja atascado en esa grilla.
- Mantener presionada una categoría con subcategorías ya no seleccionaba
  por accidente una subcategoría al azar, ni marcaba el texto como si
  fuera para copiar.
- Se corrigió un recorte visual en el borde de la categoría seleccionada.
- La última cuenta y la última moneda usadas ahora aparecen siempre bien
  precargadas al abrir la pantalla de carga.

## 0.41.2 — 18 de agosto de 2026

### Nuevo

- Cuatro íconos nuevos para tus categorías: ferry, parque, peaje y
  museo.

## 0.41.0 — 16 de agosto de 2026

### Nuevo

- Nueva pantalla en Análisis: proyección de saldo a 30, 60 y 90 días,
  sumando solo lo que ya sabés que va a pasar (cuotas pendientes,
  recurrentes, renta fija) — nunca una estimación de gasto nuevo.
- En Familia, si te deben o le debés a alguien, ahora te llega un
  recordatorio una vez por período (activable/desactivable en
  Ajustes → Notificaciones) en vez de depender de que te acuerdes de
  entrar a mirar.

## 0.40.0 — 16 de agosto de 2026

### Nuevo

- Nueva pantalla de rebalanceo de inversiones: definí un objetivo por
  porcentaje (por clase de activo, moneda o riesgo) y mirá cuánto te
  desviaste, con el monto sugerido para volver al objetivo. Solo sugiere —
  no ejecuta ninguna operación.

## 0.39.0 — 16 de agosto de 2026

### Nuevo

- Al cargar una deuda o un plan de cuotas ahora podés indicar si tiene
  interés: elegís la tasa anual y cómo se reparte (cuota fija o capital
  fijo), y las cuotas se calculan con eso en vez de repartir el capital
  parejo sin más. Si no tocás nada, sigue funcionando exactamente igual
  que antes.
- Las deudas ahora se pueden editar (nombre, cuenta, tasa, cantidad de
  cuotas) sin tener que borrarlas y volver a cargarlas. Las cuotas ya
  pagadas quedan como estaban; solo se recalculan las que faltan.
- En el detalle de una deuda podés marcar (o desmarcar) una cuota como
  pagada a mano, con la opción de deshacerlo.

## 0.38.0 — 16 de agosto de 2026

### Nuevo

- Perze ahora te avisa cuando un gasto se sale bastante de lo habitual en
  su categoría (por ejemplo, un gasto mucho más alto que lo normal en
  Restaurantes). Se necesitan al menos 20 movimientos en la categoría para
  que empiece a detectarlos. Podés ver todos en Análisis → Anomalías, y
  descartar los que no te interesen.

## 0.37.0 — 16 de agosto de 2026

### Nuevo

- Los presupuestos ahora pueden arrastrar el sobrante o el exceso al próximo
  período — dos opciones independientes, apagadas por default, en la
  pantalla de crear/editar un presupuesto.
- Cuando cierra un período, un aviso te cuenta si terminaste bajo el límite
  o si te pasaste — en el inicio y en el detalle del presupuesto.

## 0.36.6 — 16 de agosto de 2026

### Arreglado

- Cargar una compra, venta u otra operación de inversión ahora funciona igual
  que cargar un gasto: si te quedás sin conexión, la operación no se pierde y
  se sincroniza sola apenas vuelva la señal.

## 0.36.5 — 16 de agosto de 2026

### Mejorado

- Al cargar ahora una recurrente de monto variable (agua, luz, gas), te
  sugerimos el promedio de tus últimos 3 pagos como atajo, en vez de
  obligarte a escribir el monto desde cero.

### Arreglado

- Se sacó el botón de foto de ticket en la carga de gastos: todavía no hace
  nada (no leemos la foto), así que no tiene sentido dejarlo ahí para que
  toques y no pase nada.

## 0.36.4 — 16 de agosto de 2026

### Mejorado

- El gráfico de evolución de una cuenta ahora muestra los últimos 30 días en
  vez de 90 — más fácil de leer y más relevante para ver cómo viene el mes.

## 0.36.3 — 16 de agosto de 2026

### Arreglado

- En mobile, tocar el tab "Más" estando ya adentro ahora te devuelve a la
  pantalla en la que estabas antes, en vez de no hacer nada.

## 0.36.2 — 16 de agosto de 2026

### Arreglado

- El cuadro para crear o editar un tag o un comercio ya no queda chico con un
  scroll de más — se ajusta al contenido.
- La evolución de una cuenta (gráfico y tabla) ahora mide día por día en vez de
  cada una semana, para que se note un movimiento puntual en vez de perderse
  entre mediciones muy separadas.

## 0.36.1 — 16 de agosto de 2026

### Arreglado

- En Recurrentes, ahora los que están dentro de cada sección (Automáticos y
  Manuales) se ordenan por cercanía a su fecha — primero los más próximos, al
  final los que recién entran el mes que viene.

## 0.36.0 — 16 de agosto de 2026

### Nuevo

- En Recurrentes, ahora te avisamos cuando detectamos un pago que se repite todos
  los meses con el mismo monto (por ejemplo una suscripción), para que puedas
  crear la regla con un toque en vez de armarla a mano. Si no te interesa, podés
  descartar el aviso y no vuelve a aparecer.

### Mejorado

- En Categorías, Comercios, Tendencias, Inflación, Insights, Calendario y el
  resumen anual (Wrapped), ahora te avisamos cuando hay movimientos sin
  cotización que quedaron afuera del total, con acceso directo a resolverlos.

## 0.35.8 — 16 de agosto de 2026

### Mejorado

- Los avisos del inicio (sin conexión, conflictos, recurrentes pendientes) ahora
  desaparecen con una transición suave en vez de saltar de golpe.
- Mejoramos la legibilidad de los avisos amarillos de advertencia en modo claro.
- Si una pantalla de presupuestos, recurrentes, inversiones, familia, deudas, metas
  o análisis no puede cargar por un problema de red, ahora te avisa y te deja
  reintentar en vez de quedarse cargando para siempre.

### Arreglado

- Al editar una operación de inversión ya cargada (cambiar la cuenta, corregir un
  dato), la cotización usada para convertir a tu moneda base ya no se recalculaba
  por accidente contra el día de hoy.

## 0.35.7 — 16 de agosto de 2026

### Arreglado

- El botón "+" para cargar un movimiento a veces se quedaba trabado y no abría bien después de cerrarlo y volver a tocarlo.

## 0.35.6 — 16 de agosto de 2026

### Nuevo

- En Movimientos, el filtro de período ahora tiene la opción "Hoy".

### Mejorado

- Tocar el logo de PERZE ahora te lleva al inicio.
- Suavizamos varias transiciones que aparecían de golpe: el buscador, el modal de cargar un
  movimiento o cuenta nueva, y la pantalla de Más.
- En el filtro de cuentas de Movimientos, ahora se ve la moneda de cada cuenta.

### Arreglado

- En Movimientos, los totales de ingresos/egresos/balance ahora reflejan los filtros que
  tengas activos (categoría, etiqueta, cuenta, etc.) en vez de mostrar siempre el total del
  período completo.
- El gráfico de una tarjeta de crédito ahora se lee bien: el gasto sube, no baja.
- En tarjetas de crédito agrupadas (mismo plástico en más de una moneda), ahora se ven bien
  el día de cierre y el de vencimiento en el detalle.

## 0.35.5 — 16 de agosto de 2026

### Nuevo

- Cuando tenés un recurrente manual (de esos que cargás vos, no los automáticos) vencido o que
  vence hoy, ahora te avisamos en el inicio y con una notificación, para que no se te pase.

### Mejorado

- Al cargar un movimiento, ahora se recuerda también la última moneda que usaste, no solo la
  última cuenta.

### Arreglado

- La fecha que se preseleccionaba al cargar un gasto ya no salta al día siguiente cuando cargás
  entrada la noche.
- Algunos errores que quedaban trabados para siempre en Ajustes → Estado de sincronización ahora
  se resuelven solos o, si no se pueden resolver, muestran el motivo real.

## 0.35.2 — 13 de agosto de 2026

### Arreglado

- El dictado por voz reconoce "pesos" dicho sin aclarar de qué país (antes ese caso quedaba
  sin resolver y el monto podía entrar en dólares por error). También mejoramos cómo se
  apaga el micrófono en iPhone después de tocar "Usar esto" — en algunos casos puntuales de
  iOS puede seguir tardando un poco en apagarse, es una limitación del sistema operativo, no
  algo que dependa solo de la app.

## 0.35.1 — 13 de agosto de 2026

### Arreglado

- El dictado por voz ahora funciona bien al cerrarlo y volver a abrirlo (antes, la segunda
  vez el micrófono podía quedarse sin escuchar), y el micrófono se apaga siempre al cerrar la
  pantalla, aunque no hayas guardado el gasto. La ventana de dictado ya no abre con un scroll
  de más y el botón del micrófono se ve completo, sin recortar.

## 0.35.0 — 13 de agosto de 2026

### Mejorado

- Si administrás una instancia de Perze, la pantalla de usuarios ahora tiene buscador, filtros
  por estado y país, y se puede ordenar por fecha o por última vez que entraron — antes era una
  lista larga sin forma de encontrar a alguien puntual. Aprobar, rechazar, habilitar o
  deshabilitar un acceso ahora se puede deshacer desde el mismo aviso de confirmación.

## 0.34.1 — 13 de agosto de 2026

### Arreglado

- Al cargar un gasto por voz, ahora empieza a escuchar apenas tocás el botón (antes había que
  tocarlo dos veces) y ves lo que vas diciendo mientras hablás, con un anillo que responde a
  tu voz. Además, el micrófono ya no puede quedar encendido por error al cerrar la pantalla.

## 0.34.0 — 12 de agosto de 2026

### Nuevo

- En la pantalla de un portfolio (compu), arriba de la tabla ahora ves cuánto ganaste o
  perdiste hoy y en total, y podés cambiar a un segundo tab, "Actividad", que lista todas las
  operaciones del portfolio juntas en orden cronológico, con editar y borrar directo desde ahí.

## 0.33.1 — 12 de agosto de 2026

### Nuevo

- Al cargar o editar una compra o venta de inversión, ahora podés poner la fecha real en la
  que pasó (antes quedaba fija en el día en que la cargabas).
- Borrar una compra puntual desde la tabla de posiciones ahora te pide confirmación antes.

### Arreglado

- En la tabla de posiciones (compu), las columnas de cada compra individual ahora quedan
  alineadas con las columnas del instrumento — antes se veían corridas.

## 0.33.0 — 12 de agosto de 2026

### Nuevo

- Un recurrente ahora puede estar pactado en una moneda distinta a la de la cuenta que lo
  paga — por ejemplo, un alquiler fijado en pesos que pagás desde una cuenta en dólares. Al
  crear o editar el recurrente elegís la moneda del monto, y al cargarlo confirmás la
  cotización del día (y el monto real, si varía como en un servicio de consumo).

## 0.32.2 — 12 de agosto de 2026

### Arreglado

- El campo Comercio (al cargar o editar un gasto, en "más detalles") ahora te sugiere los
  comercios que ya usaste antes, y lo que escribís ahí queda guardado de verdad — antes se
  perdía al confirmar.

## 0.32.0 — 12 de agosto de 2026

### Nuevo

- En la compu, la pantalla de un portfolio de inversión ahora usa todo el ancho disponible.
  Cada posición muestra precio, cantidad, variación del día, ganancia total y valor en una
  tabla — tocarla despliega cada compra por separado, con su propia evolución, y podés
  editarla, borrarla o vender de esa compra puntual sin salir de ahí.

## 0.31.4 — 12 de agosto de 2026

### Nuevo

- Al vender un instrumento de inversión con más de una compra cargada, ahora podés elegir de
  cuál sale la venta (por defecto sale de la más vieja).

## 0.31.3 — 12 de agosto de 2026

### Nuevo

- En el detalle de un instrumento de inversión, cada compra ahora muestra su propia
  evolución (cuánto ganó o perdió desde ese momento hasta hoy) — tocarla te muestra cuánto te
  queda de esa compra. Un chip arriba del historial te deja expandir o colapsar todas de una.
  Al vender, ahora ves de qué compra salió.
- Al elegir el instrumento para registrar una operación, ahora podés buscarlo por símbolo o
  nombre en vez de scrollear la lista completa.

## 0.31.2 — 12 de agosto de 2026

### Arreglado

- En Inversiones, el precio promedio de compra y el rendimiento de un instrumento con al
  menos una venta se calculaban mal — quedaban más altos de lo real. Ya calcula bien.

## 0.31.0 — 12 de agosto de 2026

### Nuevo

- En la compu, ahora podés personalizar el orden del inicio. Tocá "Personalizar" arriba a la
  derecha del Dashboard para arrastrar los bloques (patrimonio neto, cuentas, movimientos
  recientes, etc.), pasarlos de columna u ocultar los que no te interesan. El orden que elijas
  se guarda y se ve igual en el celular.

## 0.30.32 — 12 de agosto de 2026

### Arreglado

- Cargar una compra, venta o posición inicial de un instrumento con cotización de cambio
  resuelta (no solo el caso de la misma moneda que la moneda base, arreglado en la versión
  anterior) seguía fallando al guardar en algunos casos. Ya guarda bien.

## 0.30.31 — 12 de agosto de 2026

### Arreglado

- En Cuentas y en Movimientos (vista de escritorio, con el detalle al lado de la lista), el
  panel de la derecha podía quedar mostrando un registro viejo —o el registro viejo
  mezclado con el mensaje de "elegí algo de la lista"— después de navegar a otra pantalla y
  volver. Ya elige siempre lo que corresponde.

## 0.30.29 — 12 de agosto de 2026

### Arreglado

- Cargar una operación de inversión (compra, venta o posición inicial) en un instrumento que
  cotiza en la misma moneda que tu moneda base ya no fallaba al guardar.

## 0.30.28 — 12 de agosto de 2026

### Arreglado

- En un grupo familiar, editar algo que creó otra persona del hogar (una cuenta, una
  categoría, un movimiento) ya no se revertía solo sin avisar nada — antes el cambio se veía
  un instante y volvía atrás en cuanto la app sincronizaba en segundo plano.

## 0.30.27 — 12 de agosto de 2026

### Arreglado

- Al editar el saldo inicial o el límite de una tarjeta, ahora ves el número real completo
  (antes aparecía la moneda repetida y redondeado, como "12,1 K") y podés corregirlo tocando
  directo sobre esos dígitos, en vez de que se borren enteros al primer toque.

## 0.30.26 — 12 de agosto de 2026

### Arreglado

- Ahora podés corregir el saldo inicial de una cuenta después de haberla creado, desde
  Editar cuenta — sin que eso genere un ajuste de conciliación ni toque tus movimientos ya
  cargados.

## 0.30.25 — 12 de agosto de 2026

### Arreglado

- "Borrar todos mis datos" ahora avisa a todos tus dispositivos cuando el borrado termina de
  verdad. Antes, si ese último aviso fallaba por una desconexión, tu dispositivo (o cualquier
  otro donde tengas la cuenta abierta) podía seguir mostrando movimientos viejos que ya
  estaban borrados del todo, sin ninguna forma de darte cuenta ni de que se arreglara solo.
  Ahora se reintenta solo hasta confirmarse.

## 0.30.24 — 12 de agosto de 2026

### Arreglado

- El gráfico de "Gastos por categoría" de Movimientos ya no dedica un sector entero a "Sin
  categoría" cuando aparece un dato con una categoría rota — ahora se suma a "Otros" en vez
  de ocupar un lugar del top 5.

## 0.30.23 — 12 de agosto de 2026

### Arreglado

- Al agrupar dos tarjetas de la misma tarjeta física en distintas monedas, el selector
  "agrupar con otra tarjeta" ya no muestra dos opciones idénticas e imposibles de distinguir
  — ahora ves la moneda de cada una, y la tarjeta que estás editando ya no aparece como
  opción para agruparse a sí misma. Si un intento de agrupar queda a medias, la app ya no
  deja un grupo fantasma dando vueltas.

## 0.30.22 — 12 de agosto de 2026

### Arreglado

- El gráfico de "Gastos por categoría" de Movimientos ya no muestra un código sin sentido en
  vez del nombre cuando la categoría de un gasto estaba archivada o borrada — ahora sigue
  mostrando su nombre real.

## 0.30.21 — 12 de agosto de 2026

### Nuevo

- Las tarjetas de crédito ahora pueden tener más de una moneda (por ejemplo pesos y
  dólares), cada una con su propio resumen y su propio pago — el límite y la fecha de
  cierre son compartidos entre las dos.
- El ciclo de la tarjeta ya no se cierra solo con una fecha que la app calculaba de memoria.
  Cuando te llegue el resumen real, confirmalo desde la tarjeta con "Llegó el resumen":
  tres datos precargados que corregís si hace falta.

## 0.30.20 — 11 de agosto de 2026

### Nuevo

- Al cargar una operación de inversión, ahora podés elegir "Posición inicial" para registrar
  algo que ya tenías antes de usar la app — no te pide de qué cuenta salió la plata ni la
  cuenta un gasto del mes, porque no la mueve.

### Arreglado

- Cargar una operación con un instrumento que no tiene precio de mercado (como una empresa
  privada) ya no deja el botón de guardar sin explicación — ahora te avisa y te deja poner el
  precio a mano.
- Si un instrumento existía en dos monedas distintas (por ejemplo el mismo papel como CEDEAR
  en pesos y como acción en dólares), agregarlo ya no fallaba en silencio.

## 0.30.19 — 11 de agosto de 2026

### Arreglado

- En el celular, el carrusel de cuentas del inicio ahora respeta el orden que elegiste en
  "Cuentas".
- Los montos grandes en el detalle de un movimiento ya no se cortan en pantallas chicas.
- El aviso de "sin conexión"/sincronización pendiente ya no se ve torcido ni se rompe en el
  celular.

## 0.30.18 — 11 de agosto de 2026

### Arreglado

- El saldo inicial de una cuenta nueva ya no aparece en cero: se ve desde el momento en que
  creás la cuenta, sin necesidad de cargar ningún movimiento.
- Si conciliaste una cuenta poco después de crearla y el saldo te quedó duplicado, hablanos
  para corregirlo — ya no vuelve a pasar en cuentas nuevas.
- Cargar un movimiento después de otro ya no arrastra los datos del anterior.
- Al editar un movimiento, ahora podés guardar los cambios más de una vez seguida sin que el
  botón se quede trabado.

## 0.30.17 — 11 de agosto de 2026

### Mejorado

- El historial de movimientos ya no te saca de la pantalla: ahora se abre al lado de la lista
  (o arriba, en el celular), igual que el calendario. Elegí un mes y se aplica directo a lo que
  estás viendo, con un chip para sacarlo cuando quieras.
- Abrir el calendario ahora siempre arranca en el mes de hoy, sin quedar atado a un período que
  hayas elegido antes desde el historial.

### Arreglado

- El calendario de movimientos podía mostrar actividad en días que ya no tenían nada —pasaba
  después de borrar todos tus datos desde Ajustes. Ahora el color de cada día coincide siempre
  con lo que ves al tocarlo.
- Un día o un mes sin movimientos ya no te ofrecía "cargar tu primer gasto" como si nunca
  hubieras cargado nada — ahora te avisa que ese día en particular está vacío.

## 0.30.16 — 10 de agosto de 2026

### Arreglado

- El botón de los mails (resumen, invitación, ingreso y recuperación de cuenta) tenía el texto
  corrido hacia arriba en vez de centrado — ya se ve bien.

## 0.30.15 — 10 de agosto de 2026

### Arreglado

- Al invitar a alguien al hogar, ya no aparece la opción de mandar la invitación por mail —no
  estaba entregando nada—. Compartí el código o el link como hasta ahora.

## 0.30.14 — 10 de agosto de 2026

### Arreglado

- Un usuario nuevo, apenas lo aprobábamos, entraba directo a cargar un ingreso sin haber elegido
  antes su nombre, moneda, idioma ni su primera cuenta. Ahora esos pasos se completan siempre,
  antes de que la cuenta quede lista para usar.

## 0.30.13 — 10 de agosto de 2026

### Nuevo

- Una vez por año te llega un resumen del año entero: cómo te fue en total y cuál fue tu mes más
  caro. Sale una semana después del resumen de diciembre, para que no lleguen los dos juntos. Se
  apaga con el mismo interruptor que el mensual.

## 0.30.12 — 10 de agosto de 2026

### Nuevo

- Cuando cierra tu mes te llega un resumen por mail: cómo empezaron y cómo terminaron tus cuentas,
  cuánto entró y cuánto salió, en qué se fue la plata y si gastaste más o menos que el mes pasado.
  Si compartís el hogar con alguien, cada uno recibe el suyo con lo que puede ver.
- Podés apagarlo desde Más → Notificaciones, en la sección "Por mail".

## 0.30.11 — 10 de agosto de 2026

### Arreglado

- Ahora se puede aprobar a alguien que habías rechazado por error: en el panel de usuarios, la
  lista de todos los usuarios tiene un botón "Aprobar" para las solicitudes rechazadas.

## 0.30.10 — 10 de agosto de 2026

### Nuevo

- El primer ingreso a la app ahora te pregunta tu nombre, tu edad (o solo tu edad, si preferís no
  dar la fecha exacta), tu moneda, tu idioma y cómo querés ver los números — con lo que detectamos
  ya puesto, pero editable ahí mismo. Antes esas cosas las decidía la app por vos y las tenías que
  ir a cambiar después en Ajustes.
- El orden para empezar a usar la app cambió: primero cargás un ingreso (para que tu cuenta no
  arranque en cero) y recién después te invitamos a cargar tu primer gasto.

## 0.30.8 — 10 de agosto de 2026

### Nuevo

- Ahora podés cargar un gasto en la moneda del ticket y pagarlo con una cuenta en otra moneda: por
  ejemplo 4.200 pesos uruguayos con la tarjeta en dólares. Tipeás lo que gastaste y la app hace la
  conversión, mostrándote cuánto sale de esa cuenta y a qué tasa antes de guardar.
- Podés ajustar esa tasa, o directamente escribir cuánto se te cobró en la cuenta, y la app acomoda
  la otra parte. El monto original queda siempre como lo cargaste.

### Arreglado

- Elegir una cuenta en otra moneda ya no avisa "saldo insuficiente" cuando la cuenta tiene de sobra.
- Editar un movimiento cargado en otra moneda ya no pierde el monto original.
- Al editar el monto de un movimiento, los totales del día, del período y el patrimonio ya se
  actualizan: antes la fila mostraba el valor nuevo y los totales seguían sumando el viejo.
- Un gasto en la misma moneda que la cuenta ya no muestra un "tipo de cambio usado" que nunca se
  aplicó. Ese dato aparece solo cuando de verdad hubo un cambio de monedas.
- En el detalle, el monto original de un gasto ya no se ve en verde como si fuera un ingreso.

## 0.30.7 — 9 de agosto de 2026

### Nuevo

- Ahora podés cambiarle el nombre y el ícono a tu hogar: tocá "Household name" dentro de Grupo
  familiar.

### Mejorado

- Movimos "Tipos de cambio" de Ajustes al grupo de Dinero, junto al resto de las pantallas de
  cuentas y presupuestos, para que sea más fácil de encontrar.

## 0.30.6 — 8 de agosto de 2026

### Mejorado

- Cuando hay una versión nueva, el aviso para actualizar ahora aparece al volver a la app, sin que
  tengas que cerrarla del todo y abrirla de nuevo.

### Arreglado

- Si la app tenía un problema para cargar una parte de sí misma justo cuando estabas sin conexión,
  antes se limpiaba sola y te dejaba sin poder cargar movimientos hasta volver a tener internet.
  Ahora sin conexión no toca nada y podés seguir cargando gastos.

## 0.30.5 — 8 de agosto de 2026

### Nuevo

- Si ya usabas Perze por tu cuenta y te sumaste a un grupo familiar, ahora podés sumar tus
  cuentas al hogar familiar sin perder el historial — cada movimiento se va con la cuenta. Lo
  que no sumes se queda intacto en tu hogar personal.

## 0.30.4 — 8 de agosto de 2026

### Arreglado

- Cambiar la moneda base en Ajustes ahora te avisa antes cuántos movimientos se resuelven solos y
  cuántos van a quedar pendientes de cotización, en vez de mezclar en silencio números de las dos
  monedas en tu patrimonio y tus análisis.

## 0.30.3 — 8 de agosto de 2026

### Nuevo

- Si formás parte de más de un hogar (por ejemplo, tu cuenta personal y un grupo familiar al
  que te sumaste), ahora podés cambiar entre ellos desde Más o desde Grupo familiar.

## 0.30.0 — 8 de agosto de 2026

### Nuevo

- En Movimientos ahora podés filtrar para ver solo tus operaciones de inversión.

### Mejorado

- Comprar o vender un instrumento ahora cuenta en los ingresos y egresos del período — antes esos
  movimientos quedaban afuera de la tira de resumen aunque aparecieran listados.

### Arreglado

- Una tarjeta de crédito ya no se puede elegir como cuenta para liquidar una compra o venta de
  instrumentos.

## 0.29.93 — 8 de agosto de 2026

### Arreglado

- El soporte offline no estaba funcionando en la app publicada: aunque la app quedaba instalada, no
  guardaba nada para usar sin conexión. Ahora sí. Si venías teniendo problemas para cargar gastos
  sin internet, esta es la versión que lo resuelve de punta a punta.

## 0.29.92 — 8 de agosto de 2026

### Arreglado

- Ahora podés cargar un gasto, un ingreso o una transferencia sin internet, aunque hayas cerrado la
  app del todo y la vuelvas a abrir desde el ícono, desde el atajo o compartiendo algo a Perze.
  Queda guardado en el teléfono y se sincroniza solo cuando vuelve la conexión.
- La pantalla de "sin conexión" dejó de ser un callejón sin salida: desde ahí podés cargar un
  movimiento directamente, o reintentar por si era un corte momentáneo.

### Mejorado

- En los datos de ejemplo, el efectivo y Mercado Pago ya no arrancan en negativo, así que se puede
  probar a cargar un gasto sin que la app avise que no te alcanza el saldo.

## 0.29.91 — 8 de agosto de 2026

### Arreglado

- Al cerrar sesión, las últimas cotizaciones de inversión que habías visto ya no quedan guardadas
  en el dispositivo — si otra persona inicia sesión ahí después, no ve tus precios.

## 0.29.89 — 8 de agosto de 2026

### Nuevo

- En Más → Estado de sincronización ahora podés descartar una entrada atascada que no vale la
  pena reintentar — con unos segundos para deshacer si te arrepentís.

### Mejorado

- Las cotizaciones que elegís o cargás a mano ahora se actualizan solas entre tus dispositivos,
  sin tener que entrar a la pantalla de monedas en cada uno.

### Arreglado

- Los saldos de las cuentas ya no quedan distintos entre dispositivos cuando una sincronización
  se atasca — al resolver o descartar el problema, el saldo vuelve solo al valor real.
- Un movimiento que el servidor rechazó ahora queda marcado en la lista, en vez de verse como
  uno más.
- Una cotización cargada a mano sin conexión ya no se pierde al volver la señal.

## 0.29.88 — 8 de agosto de 2026

### Arreglado

- En las pantallas de bienvenida y "Sobre Perze", el botón de abajo ya no queda pegado al borde
  de la pantalla.

## 0.29.87 — 8 de agosto de 2026

### Nuevo

- Las tres pantallas de bienvenida ahora muestran una animación de lo que describen (cargar un
  gasto, tus cuentas en varias monedas, prender módulos) en vez de un espacio vacío.

### Mejorado

- La pantalla "Sobre Perze" tiene el mismo diseño que la de bienvenida ahora.

### Arreglado

- La pantalla de bienvenida pública a veces scrolleaba mal en el celular. Ya no.

## 0.29.86 — 8 de agosto de 2026

### Arreglado

- El indicador de filtros en Movimientos ya no se prendía solo por tener "Este mes" seleccionado
  (que es el filtro por defecto). Ahora solo se prende cuando elegís otro rango de fechas.

## 0.29.85 — 8 de agosto de 2026

### Mejorado

- Rediseñamos la página de bienvenida que ves antes de entrar a Perze — más clara y directa.

## 0.29.84 — 8 de agosto de 2026

### Nuevo

- Debajo de lo gastado e ingresado en el período, ahora ves de un vistazo si vas positivo o
  negativo: una flecha con el monto de la diferencia, sin tener que restar a ojo.

## 0.29.83 — 8 de agosto de 2026

### Nuevo

- El home ahora tiene una sección de Inversiones (si tenés el módulo activado y al menos una
  posición cargada): cuánto vale tu cartera hoy, cuánto cambió en la última semana y un gráfico
  de su evolución.

### Arreglado

- El gráfico de tendencia del patrimonio neto en el home ya no contaba las compras/ventas de
  inversión ni las conciliaciones de saldo como si fueran gastos.

## 0.29.82 — 8 de agosto de 2026

### Arreglado

- El menú lateral en escritorio ya no muestra una barra de scroll de mentira cuando todas las
  opciones entran cómodas en pantalla.

## 0.29.81 — 8 de agosto de 2026

### Arreglado

- Comprar o vender una inversión ahora sí descuenta o acredita la cuenta que usaste para
  pagar/cobrar, y el patrimonio neto suma el valor de tus posiciones — antes la plata quedaba sin
  reflejarse en ningún lado.
- Vender más cantidad de la que tenés de un instrumento ya no hace que la posición desaparezca:
  el teclado te avisa si te pasás.

## 0.29.80 — 8 de agosto de 2026

### Nuevo

- Movimientos ahora abre directo en el mes en curso, para que cargue más rápido a medida que se
  acumula historial. Para ver meses o años anteriores, hay un botón nuevo "Historial" que deja
  elegir año y mes.

## 0.29.79 — 8 de agosto de 2026

### Nuevo

- Un movimiento generado por un recurrente ahora muestra a qué recurrente pertenece, tanto en el
  detalle como en la lista (sin repetir la categoría dos veces), y podés filtrar y buscar
  movimientos por recurrente.

## 0.29.78 — 7 de agosto de 2026

### Nuevo

- Cuando "Cargar ahora" en un recurrente manual va a caer en la cuenta de respaldo en otra
  moneda, ahora se muestra antes una pantalla para revisar y corregir la cotización o el monto
  final — por si lo que descontó el banco fue distinto a lo que el sistema calculó.

## 0.29.77 — 7 de agosto de 2026

### Arreglado

- "Cargar ahora" en un recurrente manual ya no se puede disparar por error para meses que todavía
  no llegaron: ahora solo carga lo vencido o lo que vence hoy, para que tocar el botón varias veces
  no termine registrando pagos futuros sin querer.

## 0.29.76 — 7 de agosto de 2026

### Arreglado

- Al tocar "Cargar ahora" en un recurrente manual, la pantalla ahora refleja al instante que ese
  período ya quedó pagado — antes seguía apareciendo como pendiente hasta salir y volver a entrar,
  y hasta el resumen de arriba de la lista de recurrentes seguía anunciándolo como "próximo".

## 0.29.75 — 7 de agosto de 2026

### Nuevo

- Los recurrentes manuales (con auto-registro apagado) ahora pueden tener una cuenta de respaldo:
  si al tocar "Cargar ahora" la cuenta principal no tiene fondos suficientes, el gasto se registra
  en la de respaldo en vez de dejarla en negativo, convertido a su moneda si hace falta.

## 0.29.74 — 7 de agosto de 2026

### Arreglado

- Al resolver tipos de cambio pendientes en cuentas, ahora se ve la fuente real de la cotización
  en vez de un texto fijo, y podés escribir la tasa en cualquiera de las dos direcciones (por
  ejemplo "1 dólar = X pesos" o "1 peso = X dólares"), igual que en Monedas.

## 0.29.73 — 7 de agosto de 2026

### Arreglado

- "Nuevo recurrente" recupera la barra de navegación de abajo: la pantalla scrollea entera y al
  final queda espacio libre para que el botón "+" no tape el de guardar.

## 0.29.72 — 7 de agosto de 2026

### Arreglado

- "Nuevo recurrente" había quedado sin poder deslizarse hacia abajo en el celular después del
  cambio anterior — ya se puede scrollear normal.

## 0.29.71 — 7 de agosto de 2026

### Arreglado

- "Nuevo recurrente": encontramos la causa real de que el botón de guardar quedara tapado — la
  pantalla no debía tener la barra de navegación de abajo, y por eso se sacó del todo. Ahora es
  una pantalla de carga simple, sin nada que se le pueda superponer.

## 0.29.70 — 7 de agosto de 2026

### Arreglado

- "Nuevo recurrente" en el celular: más aire todavía al final de la pantalla para que el
  botón de guardar no se tape con el "+".

## 0.29.69 — 7 de agosto de 2026

### Nuevo

- Los recurrentes que cargás a mano (auto-registro apagado) ahora te avisan: un día antes, el
  día que vencen, y al día siguiente si todavía no lo cargaste.

## 0.29.68 — 7 de agosto de 2026

### Arreglado

- "Nuevo recurrente" en el celular: ahora la pantalla entera se desliza de forma normal, en
  vez de tener una zona chica separada que scrolleaba distinto al resto de la app.

## 0.29.67 — 7 de agosto de 2026

### Arreglado

- "Nuevo recurrente" en el celular: el botón de guardar de verdad ya no queda tapado — el
  arreglo anterior no era suficiente, ahora el formulario está reorganizado para que el monto,
  el teclado y "Guardar" siempre estén a la vista.

## 0.29.66 — 7 de agosto de 2026

### Arreglado

- El aire de despeje abajo de varias pantallas (Inicio, Ajustes, Más, Movimientos, Cuentas, y
  ahora también "Nuevo recurrente") no se estaba aplicando por un detalle técnico — ya se ve
  bien en todas.
- "Cargar ahora" en un recurrente manual ahora aparece siempre, no solo cuando ya venció —
  vos decidís cuándo pagarlo.
- Los recurrentes ahora se ven en dos grupos separados, automáticos y manuales, para
  distinguirlos de un vistazo.

## 0.29.65 — 7 de agosto de 2026

### Arreglado

- Un recurrente nuevo podía desaparecer solo, sin dejar rastro, poco después de crearlo.
- Al tocar "Cargar ahora" en un recurrente vencido a veces se disparaba un error que no paraba
  de repetirse.
- Los recurrentes pendientes de carga manual ahora se pueden tocar para ver el detalle y
  editarlos, en vez de solo tener el botón de cargar.
- Si cargás a mano un recurrente vencido varios días después de su fecha, ahora se registra con
  la fecha y la cotización del día en que realmente lo cargaste, no con las del día original.
- Más aire abajo en la pantalla de "Nuevo recurrente" en el celular, para que el botón de
  guardar no quede tapado.

## 0.29.64 — 7 de agosto de 2026

### Arreglado

- Ahora hace falta el PIN para desactivar el bloqueo por PIN — antes cualquiera con tu
  teléfono desbloqueado podía apagar la protección sin conocerlo.

## 0.29.62 — 7 de agosto de 2026

### Arreglado

- El selector Personal/Compartido/Todo ya no queda pegado al borde superior de la pantalla en
  el celular.

## 0.29.61 — 7 de agosto de 2026

### Mejorado

- Ajustes se reorganiza en dos secciones: Datos (moneda, cotizaciones, formatos, cierre de
  período) y Visual (idioma, tema, apariencia).

## 0.29.60 — 7 de agosto de 2026

### Nuevo

- Ajustes → Formato ahora tiene "Inicio de semana" (lunes o domingo), que se aplica a todos los
  calendarios de la app — antes el de Movimientos y el de Recurrentes ni siquiera arrancaban el
  mismo día entre sí.

## 0.29.59 — 7 de agosto de 2026

### Mejorado

- "Activar más funciones" e "Instalar app" se mudan de Ajustes al menú principal de Más, un
  paso más cerca.

## 0.29.58 — 7 de agosto de 2026

### Mejorado

- Más opciones de ícono en Perfil (alien, robot, fantasma, conejo, corona y otros) — se sacaron
  algunos que no decían mucho de vos (una taza de café, un moño de regalo) para sumar variedad
  que sí funciona como avatar.

## 0.29.55 — 7 de agosto de 2026

### Arreglado

- Cargar un gasto sin conexión ya no falla si cerraste la app del todo antes de reabrirla —
  antes solo funcionaba offline si la app había quedado abierta en segundo plano.

## 0.29.53 — 7 de agosto de 2026

### Nuevo

- Ahora podés elegir un ícono que te represente en tu Perfil, y ese ícono aparece junto a tu
  nombre en Grupo familiar — antes todos los miembros compartían el mismo ícono genérico.
- En el detalle de un movimiento (con más de una persona en tu grupo familiar) ahora se ve
  quién lo cargó.

## 0.29.52 — 6 de agosto de 2026

### Arreglado

- En el menú "Más" de mobile, cambiar qué función ocupa la cuarta posición de la barra de
  navegación (en Ajustes) ya no hace que esa función desaparezca del menú ni que la anterior
  quede duplicada.

## 0.29.51 — 6 de agosto de 2026

### Arreglado

- En el detalle de un gasto, el tipo de cambio usado ahora se muestra igual de claro que en
  Monedas y tipos de cambio (por ejemplo "1 USD = 1.976 ARS"), en vez de una tasa invertida
  con montones de decimales.

## 0.29.50 — 6 de agosto de 2026

### Mejorado

- En Asignación de Inversiones, cada bloque ahora se pinta más o menos intenso según su peso
  en la cartera — el mismo tipo de escala de color que ya usa el calendario de Movimientos.
- En el historial de operaciones de una posición, la fecha ahora aparece una sola vez por
  día en vez de repetirse en cada operación, para que la cantidad y el precio entren en una
  sola línea.

## 0.29.48 — 6 de agosto de 2026

### Mejorado

- La pantalla de asignación de Inversiones ahora llena la pantalla sin necesidad de hacer
  scroll, y el tamaño de cada bloque refleja de verdad el porcentaje que representa dentro
  de tu cartera.

## 0.29.47 — 6 de agosto de 2026

### Arreglado

- Un presupuesto en una categoría con subcategorías (por ejemplo "Supermercado") ahora suma
  también lo gastado en esas subcategorías, y podés elegirlas directamente al crear o editar
  un presupuesto.
- En Inversiones, al ver el detalle de una posición al lado de la lista, cada columna ahora
  scrollea por su cuenta.
- Eliminar una posición de inversión ya no da error ni deja el panel de detalle mostrando la
  posición vacía.

## 0.29.46 — 6 de agosto de 2026

### Arreglado

- En una cuenta que arrancó con un saldo inicial (no cero), el gráfico de evolución ya no
  muestra ese saldo como si hubiera existido siempre — ahora arranca desde el día real en
  que creaste la cuenta.
- En las tarjetas de crédito, el gráfico de evolución ahora sube cuando gastás más y baja
  cuando pagás, en vez de mostrarse al revés.

## 0.29.45 — 6 de agosto de 2026

### Nuevo

- Ahora podés buscar y seguir acciones y ETFs de Estados Unidos (NYSE/NASDAQ) en
  Inversiones, además de lo que ya cubría el mercado argentino.

## 0.29.44 — 6 de agosto de 2026

### Arreglado

- En Inversiones, al abrir el detalle de una posición al lado de la lista (en pantallas
  grandes), el título de arriba podía volver solo al nombre del portfolio aunque
  siguieras viendo la posición. También, si tenés más de un portfolio, algunas pantallas
  (asignación, rendimiento, ingresos futuros, instrumentos) podían mostrar datos del
  portfolio equivocado.

## 0.29.43 — 6 de agosto de 2026

### Mejorado

- La pantalla de asignación de Inversiones ahora se ve como un bento grid: cada posición
  es su propio bloque, y el tamaño refleja cuánto pesa dentro de tu cartera. De paso, se
  corrigió un cálculo que podía mezclar posiciones en distintas monedas sin convertir.

## 0.29.42 — 6 de agosto de 2026

### Nuevo

- En Inversiones, ya podés editar o eliminar una operación de compra/venta desde el
  detalle de un instrumento (deslizá la fila hacia la derecha para editar, hacia la
  izquierda para borrar). También podés eliminar una posición completa, con una
  advertencia previa porque borra todas sus operaciones y no se puede deshacer.

## 0.29.41 — 6 de agosto de 2026

### Nuevo

- Ahora podés editar un presupuesto después de creado, por si el estimado que pusiste
  cambió con el tiempo.

## 0.29.40 — 6 de agosto de 2026

### Nuevo

- El buscador ahora también encuentra tus movimientos recurrentes, no solo los cargos
  que ya se registraron.

## 0.29.39 — 6 de agosto de 2026

### Mejorado

- En Recurrentes, ahora los ingresos y los gastos se distinguen a simple vista: los
  ingresos van en aqua con "+" y los gastos con "−", igual que en Movimientos.
- El botón para crear un recurrente nuevo ahora tiene un poco más de aire respecto al
  botón "+" de abajo en el celular, y dice "Nuevo recurrente".

## 0.29.38 — 6 de agosto de 2026

### Arreglado

- En el inicio, en el celular, la primera cuenta del carrusel se veía con el texto más
  grande y marcado que las demás sin motivo. Ahora todas las cuentas se ven igual en
  mobile.

## 0.29.37 — 6 de agosto de 2026

### Arreglado

- El gráfico de evolución de saldo (90 días) del detalle de una cuenta podía mostrar
  valores inventados para fechas anteriores a tu primer movimiento real, y el saldo de
  "hoy" podía cambiar entre una recarga y otra. Ahora se calcula siempre desde tus
  movimientos reales y es consistente.

## 0.29.36 — 6 de agosto de 2026

### Arreglado

- Algunos porcentajes (tasa de ahorro, inflación, variación de inversiones) no respetaban
  el separador decimal elegido en Ajustes → Formato. Ya son consistentes con el resto de
  la app.

## 0.29.35 — 6 de agosto de 2026

### Arreglado

- El total de tu portfolio podía verse más bajo de lo real: una posición sin cotización
  todavía sumaba como si valiera $0. Ahora se excluye y te avisa cuántas quedaron afuera.

## 0.29.34 — 6 de agosto de 2026

### Arreglado

- El precio de cada operación en el historial de un instrumento ya no se redondea a "K"/"M"
  — se ve completo, con todos sus dígitos.

## 0.29.33 — 6 de agosto de 2026

### Arreglado

- Al buscar un instrumento para agregar, algunos resultados que en realidad cotizan en
  dólares se mostraban etiquetados como pesos argentinos. Ahora cada uno muestra su moneda
  real.

## 0.29.32 — 6 de agosto de 2026

### Nuevo

- El detalle de un instrumento ahora muestra cuándo se actualizó su precio por última vez,
  con un botón para forzar la actualización cuando quieras.

## 0.29.31 — 6 de agosto de 2026

### Mejorado

- Los precios de tu portfolio ahora se actualizan solos cada pocos minutos mientras estás
  viéndolo, y de a ratos aunque estés usando otra parte de la app.

## 0.29.30 — 6 de agosto de 2026

### Arreglado

- Una posición sin ninguna cotización todavía se mostraba como "$0,00" en vez de avisar
  que el dato no está disponible.

## 0.29.28 — 6 de agosto de 2026

### Arreglado

- Con ciertas combinaciones de idioma y formato de número (Ajustes → Formato), un monto
  podía mostrarse con el separador de miles y el decimal iguales, algo así como
  "1,500,00". Ya se ven siempre distintos y correctos.

## 0.29.27 — 6 de agosto de 2026

### Quitado

- El gráfico de fluctuación histórica en el detalle de un instrumento se sacó por ahora.

## 0.29.26 — 6 de agosto de 2026

### Arreglado

- "Registrar operación" a veces mostraba el ticket y precio del instrumento anterior en
  vez del que acababas de abrir. Ya arranca siempre limpio.

## 0.29.25 — 6 de agosto de 2026

### Mejorado

- El toggle de moneda en inversiones ahora dice "Original"/"USD" en vez de "Moneda
  original"/"En USD" — más corto y directo.

## 0.29.24 — 6 de agosto de 2026

### Arreglado

- Los precios de instrumentos de inversión se mostraban 100 veces más chicos que el valor
  real de mercado. Ya se ven correctos.

## 0.29.23 — 6 de agosto de 2026

### Nuevo

- Ya podés renombrar o eliminar un portfolio de inversiones desde su pantalla (ícono de
  lápiz arriba). Un portfolio con operaciones cargadas no se puede eliminar.

## 0.29.22 — 6 de agosto de 2026

### Mejorado

- "Instrumentos" ahora se ve como una lista simple de cotizaciones: símbolo, nombre y
  precio de mercado, sin etiquetas de estado. Cargar un precio a mano o sacar un
  instrumento de seguimiento se hace desde su detalle.

## 0.29.21 — 6 de agosto de 2026

### Arreglado

- El bloqueo por PIN o huella ahora se activa también al minimizar la app o pasar a otra y
  volver — antes solo se activaba si cerrabas la app por completo.

## 0.29.20 — 6 de agosto de 2026

### Arreglado

- Al activar el PIN, si te equivocabas al confirmarlo, el aviso de "no coinciden" se quedaba
  en pantalla mientras lo volvías a escribir. Ya se limpia apenas empezás de nuevo.

## 0.29.19 — 6 de agosto de 2026

### Arreglado

- Algunas entradas de estas novedades se veían cortadas a mitad de frase — ya se muestran
  completas.

## 0.29.18 — 6 de agosto de 2026

### Nuevo

- En el detalle de un instrumento que cotiza en otra moneda (por ejemplo, un CEDEAR en pesos)
  ahora podés alternar entre ver los montos en esa moneda o convertidos a tu moneda base.

## 0.29.17 — 6 de agosto de 2026

### Nuevo

- "Estado de los precios" pasa a llamarse "Instrumentos" y ahora separa lo que tenés comprado de
  lo que solo seguís sin haber invertido todavía. "Agregar instrumento" se movió para adentro de
  esta pantalla.
- El detalle de un instrumento ahora muestra cómo se movió su precio en el tiempo, con selector
  de semana, mes, 6 meses o año.
- Podés sacar un instrumento de tu lista de seguimiento directamente desde su detalle, con el
  ícono de marcador.

## 0.29.16 — 6 de agosto de 2026

### Nuevo

- En el detalle de una posición de tu portfolio ahora hay un botón para registrar una compra o
  venta de ese mismo instrumento, ya con el ticket y el precio de mercado cargados.

## 0.29.15 — 6 de agosto de 2026

### Arreglado

- Al entrar a "mi portfolio" ya no ves nunca "$ 0,00" en una posición mientras se actualiza el
  precio — se muestra el último valor conocido hasta que llega el nuevo.

## 0.29.14 — 6 de agosto de 2026

### Nuevo

- Notificaciones push nuevas: te avisamos cuando te invitan a un hogar, cuando alguien se une al
  tuyo, y cuando hay una versión nueva de PERZE — cada una con su propio interruptor en Más →
  Notificaciones.

## 0.29.13 — 6 de agosto de 2026

### Nuevo

- "Estado de precios" ahora deja agregar o sacar instrumentos para seguirles la cotización, aunque
  todavía no hayas comprado nada — con un botón "Actualizar" para traer los precios reales de
  mercado cuando quieras.

### Cambiado

- Las posiciones de tu cartera y el detalle de cada instrumento dejan de mostrar un cartel de
  "Actualizado"/"Manual" por fila — ahora, al entrar a un portfolio, se traen los precios reales de
  una sola vez, con un único aviso de "última actualización" para toda la pantalla.

## 0.29.12 — 6 de agosto de 2026

### Nuevo

- El historial completo de Novedades, desde la primera versión de Perze hasta hoy.

## 0.29.11 — 6 de agosto de 2026

### Nuevo

- Esta pantalla — Más → Acerca de → Novedades, para ver qué cambió en cada versión.

## 0.29.10 — 6 de agosto de 2026

### Arreglado

- La captura por voz ahora entiende "ingresaron 2500 dólares de sueldo" — antes solo reconocía
  frases en primera persona ("ingresé", "gasté") y se perdía las más comunes.
- Los controles de dos opciones (como Gasto/Ingreso al cargar un movimiento) ya no se ven con un
  espacio vacío al costado.

## 0.29.9 — 6 de agosto de 2026

### Arreglado

- Agregar una moneda nueva en Monedas y tipos de cambio, sin tocar el valor sugerido, ya no la
  marca como "personalizada" por error.
- Una moneda sin cuenta propia (agregada solo para seguirle la cotización) ya no desaparece de la
  lista al volver a "Estándar".

### Nuevo

- Podés eliminar una moneda de la lista de tipos de cambio si ya no la necesitás.

## 0.29.7 — 6 de agosto de 2026

### Arreglado

- El total de una cartera de inversión con posiciones en distintas monedas ahora convierte cada
  una antes de sumar — antes, en ese caso, el número podía no tener sentido.

### Nuevo

- Al cargar una operación de inversión, la cantidad se edita con botones +/− o por teclado, y el
  precio muestra la moneda del instrumento.
- Podés ver el valor de tu cartera en su moneda original o convertido a tu moneda base, con un
  toggle.

## 0.29.4 — 6 de agosto de 2026

### Nuevo

- Crear un instrumento de inversión ahora empieza con un buscador (acciones, CEDEARs, bonos,
  cripto) en vez de pedirte que inventes el símbolo de memoria — cargar a mano sigue disponible
  para lo que el buscador no cubre.

## 0.29.0–0.29.3 — 6 de agosto de 2026

### Nuevo

- Podés tener más de un portfolio de inversión, y ver el detalle de cada instrumento con su
  historial completo de operaciones.
- Las cotizaciones de acciones, CEDEARs, bonos y cripto se actualizan contra el mercado real,
  no a mano.

### Arreglado

- Elegir una cotización distinta (blue, CCL, mayorista) para una moneda ahora funciona incluso
  si ya habías cargado un valor a mano antes.

## 0.28.0–0.28.8 — 6 de agosto de 2026

### Nuevo

- Landing pública para quien recibe un link de invitación: ahora ve primero de qué se trata
  Perze, en vez de caer directo en el formulario de registro.
- Aviso por mail cuando alguien pide acceso a tu instancia o acepta tu invitación al hogar, con
  un contador visible en la app para las solicitudes pendientes.
- El inicio sugiere, de a una cosa por vez, ajustes que capaz no conocías (formato de fecha,
  tema, instalar la app).

### Arreglado

- Sacar a alguien del grupo familiar ahora le corta el acceso real a los datos, no solo a la
  lista visible.
- Quien acepta una invitación ahora ve de verdad las cuentas y movimientos del hogar al que se
  unió.
- Agregar una moneda nueva, y el filtro Personal/Compartido/Todo, ya no fallaban en silencio.

## 0.27.0–0.27.2 — 6 de agosto de 2026

### Nuevo

- Podés entrar con tu cuenta de Google.
- Invitar a alguien al grupo familiar ahora manda un mail de verdad, en vez de tener que
  compartirle el código a mano.

### Arreglado

- El link del mail de invitación no dejaba entrar a quien todavía no había sido aprobado por el
  administrador de la instancia.

## 0.24.0–0.26.0 — 5 de agosto de 2026

### Nuevo

- Podés canjear una invitación al grupo familiar desde un link o escribiendo el código a mano.

### Arreglado

- Iniciar sesión con contraseña, o reabrir la app ya instalada, a veces te devolvía a la
  pantalla de login sin motivo.
- El mapa de calor del calendario ahora distingue un día de gasto chico de un día sin gastos, y
  respeta los filtros de categoría o cuenta que tengas activos.

## 0.21.0–0.23.0 — 5 de agosto de 2026

### Nuevo

- El calendario de gastos pasa a ser una vista dentro de Movimientos — se abre al toque y
  comparte los mismos filtros y el buscador de la lista, en vez de ser una pantalla aparte.

### Arreglado

- Cargar un gasto quedaba trabado para siempre en el modo "Probar con datos de ejemplo".

## 0.16.0–0.20.0 — 5 de agosto de 2026

### Nuevo

- Podés crear, editar y borrar tus propias categorías y subcategorías, con más de 100 íconos
  para elegir — antes solo se podía elegir entre plantillas fijas.
- Una sección "Archivadas" recupera cualquier categoría que hayas borrado por error.
- Las reglas de auto-categorización se pueden editar y borrar, no solo apagar.

### Mejorado

- Elegir otra cuenta o movimiento de la lista ya no recarga la pantalla — el cambio es
  instantáneo, con una transición suave.
- El calendario de gastos arranca mostrando el mes completo, en vez de una pantalla vacía hasta
  elegir un día.

### Arreglado

- Categorías duplicadas ("Supermercado" x2, "Transporte" x2) se unifican solas.

## 0.15.0 — 4 de agosto de 2026

### Nuevo

- Los movimientos recurrentes (alquiler, suscripciones) se registran solos en la fecha que
  corresponde, sin que tengas que cargarlos a mano cada vez.
- Podés elegir frecuencia semanal, quincenal, mensual o anual, no solo mensual.
- Un aumento de precio importante en una recurrente se te avisa, con el impacto anual
  calculado.

## 0.13.0–0.14.0 — 4 de agosto de 2026

### Nuevo

- Pagar una tarjeta de crédito queda vinculado a su resumen del mes, en vez de verse como una
  transferencia genérica.
- Si el monto que cargás supera el saldo disponible de la cuenta, la app avisa antes de
  guardar — no aplica a tarjetas de crédito ni préstamos, que pueden ir en negativo por diseño.
- Todo gráfico tiene una alternativa en tabla, para quien prefiere ver los números en vez de un
  dibujo.

### Mejorado

- Borrar un movimiento deslizando ahora pide una confirmación rápida en la misma fila, en vez
  de borrar directo con un solo gesto.

## 0.12.0 — 4 de agosto de 2026

### Nuevo

- Podés borrar todos los datos del hogar desde Datos y backup, con un resumen de lo que se va a
  perder antes de confirmar. Solo disponible para quien creó el hogar.

## 0.10.0–0.11.3 — 4 de agosto de 2026

### Nuevo

- Tarjetas de crédito: pagar el resumen desde una transferencia, aviso antes del vencimiento, y
  tu cumpleaños con un saludo en el inicio.
- Fondo de puntos sutil, opcional, para el área de contenido.

### Mejorado

- El resumen de cuentas del inicio pasa a un panel visual que se adapta a cuántas cuentas
  tenés, en vez de un carrusel de una sola fila.
- El modo privacidad (para difuminar montos en público) ahora cubre todos los números de la
  pantalla, no solo algunos.

## 0.9.28–0.9.31 — 3 de agosto de 2026

### Nuevo

- Podés ponerle una o más etiquetas a un movimiento, además de la categoría.
- El selector de categorías muestra las subcategorías (Salud → Farmacia, Transporte → Nafta) y
  te deja elegir la más específica; también podés editar nombre e ícono de tus categorías
  propias.

## 0.9.10–0.9.20 — 2 de agosto de 2026

### Nuevo

- Elegís tema claro, oscuro o según el sistema desde Ajustes.
- El separador decimal y el formato de fecha se configuran desde Ajustes y se aplican en toda
  la app.
- Cada cuenta puede tener su propio color, visible en su ícono en toda la app.
- Instalar la app pasa a un botón único que detecta tu dispositivo.

## 0.9.0–0.9.9 — 2 de agosto de 2026

### Nuevo

- Los cambios que hacés en un dispositivo (el celular, la tablet) ahora aparecen en los demás
  sin tener que restaurar manualmente — antes solo se traían los datos una vez, al principio.
- Decir "gasté 2500 en transporte" por voz ya carga el tipo de movimiento y la categoría, no
  solo el monto.

### Arreglado

- La app instalada en un iPhone con isla dinámica tapaba parte de la barra inferior y del
  encabezado.

## 0.8.0–0.8.5 — 2 de agosto de 2026

### Nuevo

- Entrar con tu cuenta en un dispositivo nuevo, o reinstalar la app, recupera tus cuentas,
  movimientos y configuración — antes había que empezar de cero.

### Arreglado

- La sincronización con el servidor no estaba funcionando nunca, para nadie, por un error de
  permisos; ahora sí.

## 0.6.0–0.7.1 — 2 de agosto de 2026

### Nuevo

- Las cuentas nuevas quedan pendientes de aprobación del administrador de la instancia antes de
  poder entrar — pensado para instalaciones propias, no abiertas a cualquiera con un mail
  válido.
- Podés desbloquear la app con tu huella o reconocimiento facial, además del PIN.
- Contraseña disponible como alternativa al código por mail para iniciar sesión.

## 0.5.0 — 1 de agosto de 2026

### Arreglado

- El mail para entrar a la app llegaba con un link roto en vez del código de 6 dígitos para
  escribir a mano.
- Pegar el código completo desde el mail ahora funciona con un botón "Pegar código".
- Varios colores de la app no tenían suficiente contraste para leerse bien; corregidos.

## 0.4.0–0.4.1 — 1 de agosto de 2026

### Nuevo

- Perze se conecta a un backend real: tus datos dejan de vivir solo en el teléfono y empiezan a
  sincronizar. La mayoría de las pantallas del diseño quedan funcionando de punta a punta —
  presupuestos, metas, recurrentes, deudas, inversiones, grupo familiar, buscador, y una
  versión para tablet y escritorio con navegación lateral.
- Podés dividir un gasto entre miembros del hogar, y ver cómo queda saldada cada deuda cruzada.

## 0.2.0 — 28 de julio de 2026

### Nuevo

- Perze se reconstruye de cero sobre un sistema de diseño propio: cargar un gasto en 2 toques,
  un inicio con tu patrimonio neto y una tira de cuentas, movimientos, cuentas y monedas, y una
  versión que sigue funcionando sin conexión.

## El principio

Perze nació de una necesidad simple: cargar un gasto en menos de 5 segundos, sin que la app te
haga pensar. Quien la hace vive entre dos países y varias monedas, así que desde el primer día
tenía que sentirse natural para eso — no como un caso raro, sino como el uso normal. La primera
versión fue un prototipo rápido para probar la idea, hecho en un fin de semana. Después se paró
la escritura de código por completo y se diseñó la app entera, pantalla por pantalla, antes de
programar una sola línea de la versión de verdad. Todo lo que vino después se construyó sobre
ese diseño ya cerrado, no al revés.

## 0.1.0–0.1.1 — 30 de mayo de 2026

### Nuevo

- Primera versión funcional: inicio, movimientos multi-moneda y multi-país, inversiones, un
  asistente de análisis financiero con inteligencia artificial, y escaneo de tickets con la
  cámara para cargar un gasto automáticamente.
