# Preguntas frecuentes de Perze

Este es el contenido de **Más → Ayuda** dentro de la app. Es distinto de la documentación
de `docs/`: aquello es para quien programa Perze; esto es para quien la usa.

## Cómo escribir una entrada acá

Estas reglas son el contrato de este archivo — léelas antes de agregar una entrada, no las
inventes de memoria. Esta sección entera se descarta al renderizar (igual que su gemela de
`CHANGELOG-PUBLIC.md`).

- **Formato fijo**: `## {Categoría}` agrupa, `### {Pregunta}` abre una entrada, y el cuerpo
  son párrafos y listas con `-`. Una línea que empiece con `Buscar:` agrega palabras clave
  invisibles para el buscador (sinónimos, regionalismos) y no se muestra nunca.
- **Una pregunta resuelve UNA situación puntual.** Si la respuesta necesita más de ~6 líneas
  o un "depende", son dos preguntas. Esto no es un manual: nadie lo lee de corrido, se llega
  buscando.
- **La respuesta empieza por el camino, no por el concepto**: primero "tocá X → Y", después
  (si hace falta) una línea de por qué. Los nombres de pantallas y botones van exactamente
  como se ven en la app, en negrita.
- **Tono**: directo, en segunda persona ("tocá", "podés"), sin jerga técnica. Nunca nombres
  de archivos, tablas ni componentes.
- **Solo español, a propósito** — mismo criterio y misma justificación que
  `CHANGELOG-PUBLIC.md`: traducir el contenido completo a los tres idiomas en cada cambio es
  un costo recurrente que este proyecto no paga hoy. El chrome de la pantalla (título,
  buscador, estado vacío) sí está traducido.
- **Verdad ante todo**: cada respuesta describe lo que la app hace HOY. Si una funcionalidad
  cambia, su entrada se corrige en el mismo commit — una FAQ que miente es peor que ninguna.

## Primeros pasos

### ¿Cómo cargo un gasto?

Tocá el botón **+** del medio, escribí el monto y elegí una categoría. Listo — la fecha
(hoy) y tu cuenta más usada ya vienen elegidas, así que el caso típico son dos toques y el
monto. Todo lo demás (nota, comercio, otra fecha, tags) es opcional y vive en **Detalles**.

Buscar: agregar gasto, anotar, registrar, nuevo movimiento, cargar plata

### ¿Cómo cargo un ingreso o una transferencia entre cuentas?

En la misma pantalla del **+**, arriba, cambiá **Gasto** por **Ingreso** o
**Transferencia**. La transferencia pide cuenta de origen y de destino; si están en monedas
distintas, la app te propone la conversión y podés ajustarla tocándola.

Buscar: sueldo, cobro, plata entre cuentas, pasar dinero, depósito

### ¿Cómo cargo un gasto en otra moneda?

En la pantalla del **+**, tocá el código de moneda que está junto al nombre de la cuenta y
elegí la moneda del ticket. Escribís el monto tal como lo dice el ticket y la app calcula
cuánto sale de tu cuenta; tocando el monto convertido o la tasa podés corregirlos. Si no hay
cotización, el gasto se guarda igual y queda marcado para resolver después.

Buscar: euros, dólares, viaje, moneda extranjera, conversión, cambio

### ¿Puedo editar o borrar un movimiento?

Sí. En **Movimientos**, tocá el movimiento y elegí **Editar** — podés cambiar el monto, la
categoría, la fecha y también la cuenta (si la cuenta nueva está en otra moneda, el monto se
reconvierte). Al borrar tenés unos segundos para **Deshacer** desde el aviso.

Buscar: modificar, corregir, equivoqué, eliminar, deshacer

### ¿Qué pasa si no tengo internet?

Nada que te frene: todo se guarda en tu dispositivo al instante y se sincroniza solo cuando
vuelve la señal. Podés ver el estado en **Más → Estado de sincronización**.

Buscar: offline, sin señal, sin conexión, avión, sincronizar

## Cuentas

### ¿Cómo creo una cuenta nueva?

**Cuentas → +**. Elegís el tipo (efectivo, banco, billetera, tarjeta de crédito…), el
nombre, el país y la moneda, y opcionalmente un color. El saldo inicial arranca en cero y lo
podés corregir cuando quieras editando la cuenta.

Buscar: banco, billetera, agregar cuenta, alta

### ¿Qué cuentas me conviene crear?

Una por cada "lugar donde vive tu plata" que quieras mirar por separado: el efectivo del
bolsillo, cada cuenta bancaria, cada billetera virtual, cada tarjeta de crédito. Si una
cuenta real maneja dos monedas (caja de ahorro en pesos y en dólares), creá una cuenta en
Perze por cada moneda — los saldos son independientes de verdad.

Buscar: organizar, consejos, cuántas cuentas, multimoneda

### ¿Cómo corrijo el saldo de una cuenta que quedó mal?

Entrá a la cuenta y tocá **Editar**: el saldo inicial es editable y los movimientos
posteriores no se tocan — solo cambia el punto de partida. Si la diferencia viene de
movimientos que faltan, mejor cargalos: el saldo cierra solo.

Buscar: ajustar saldo, no coincide, conciliar, arreglar saldo

## Tarjetas de crédito

### Mi tarjeta compra en pesos y en dólares, ¿cómo la creo?

Una tarjeta física con dos monedas son **dos cuentas unidas en un grupo**:

- Creá la primera cuenta tipo **Tarjeta de crédito** en una de las monedas, con su día de
  cierre y vencimiento.
- Creá la segunda en la otra moneda y, en el mismo formulario, elegí **unirla al grupo** de
  la primera.

El límite y el ciclo (cierre/vencimiento) pasan a ser del grupo — compartidos, como en la
tarjeta real. Cada consumo lo cargás en la cuenta de la moneda en que fue.

Buscar: tarjeta dólares, tarjeta multimoneda, visa, mastercard, grupo

### ¿Cómo pago la tarjeta?

Entrá a la cuenta de la tarjeta y tocá **Pagar tarjeta**. Elegís desde qué cuenta sale la
plata y el monto (viene precargado con lo adeudado del ciclo). Si la cuenta de origen está
en otra moneda, la app propone la conversión y podés ajustar la tasa o el monto exacto que
te debitó el banco.

Buscar: pagar resumen, vencimiento, saldar tarjeta

### ¿Cómo funcionan el cierre y el vencimiento?

Los configurás al crear la tarjeta (o en el grupo, si es multimoneda): día de cierre y día
de vencimiento. Con eso la app arma el resumen de cada ciclo, te dice cuánto vas a tener que
pagar y te lo recuerda.

Buscar: resumen, ciclo, cierre tarjeta, estado de cuenta

## Monedas y tipos de cambio

### ¿Qué es la moneda base y cómo la cambio?

Es la moneda en la que se consolidan tus totales (patrimonio, análisis) aunque tengas
cuentas en varias. Se cambia en **Más → Ajustes**; al cambiarla, la app te muestra el
impacto antes de aplicar nada.

Buscar: moneda principal, consolidar, cambiar moneda

### ¿De dónde salen las cotizaciones? ¿Puedo poner la mía?

La app las actualiza sola todos los días. En **Más → Tipos de cambio** podés ver cada par,
elegir la variante que te sirva donde hay varias (oficial, blue, MEP…) o fijar tu propio
valor a mano — tu valor manda hasta que lo borres.

Buscar: dólar blue, cotización manual, tasa, override

### ¿Qué significa "cruzado vía USD" en un tipo de cambio?

Que ese par no tiene cotización directa y la app la calculó combinando dos que sí existen
(por ejemplo, euro→dólar por dólar→peso). Es una cotización real y trazable, no un valor
inventado — y si preferís otro número, podés fijarlo a mano y le gana.

Buscar: cotización cruzada, sin cambio directo, conversión indirecta

### ¿Por qué un total dice que hay movimientos "sin cotización"?

Porque algún movimiento en otra moneda no tenía tipo de cambio al guardarse. Nunca se
inventa un valor: ese movimiento queda fuera del total y el aviso te dice cuántos son.
Tocá el aviso para cargarles la cotización y el total se completa.

Buscar: pendiente, needs fx, excluido, falta cotización

## Organización

### ¿Cómo creo categorías y subcategorías?

**Más → Categorías**. Ahí creás, renombrás, cambiás ícono y color, y agregás subcategorías
dentro de cada categoría. En la carga rápida, mantené presionada una categoría para ver sus
subcategorías.

Buscar: rubros, subcategoría, personalizar, íconos

### ¿Para qué sirven los tags y los comercios?

Son dos ejes aparte de la categoría: el **comercio** dice dónde fue el gasto (y permite el
análisis de "a quién le compro más") y los **tags** cruzan cualquier cosa ("vacaciones
2026", "deducible"). Se agregan desde **Detalles** al cargar, y se administran en **Más →
Tags y comercios**.

Buscar: etiquetas, comercios, proveedor, agrupar gastos

### ¿Cómo activo presupuestos, metas, recurrentes o inversiones?

**Más → Activar más funciones**. Los módulos arrancan apagados para no abrumar; encendés
solo lo que uses. Apagar un módulo nunca borra datos — solo lo oculta.

Buscar: módulos, presupuesto, metas, recurrentes, inversiones, activar

## Privacidad y datos

### ¿Puedo bloquear la app con un PIN?

Sí: **Más → Seguridad**. Con el PIN activo, ver saldos y movimientos pide desbloquear, pero
cargar un gasto sigue siendo directo a propósito — escribir no revela nada de tu plata, y la
carga rápida es sagrada.

Buscar: bloqueo, código, privacidad, ocultar saldos

### ¿Puedo compartir la app con mi familia?

Sí: activá **Grupo familiar** en **Más → Activar más funciones** y desde **Más → Grupo
familiar** invitás por email. Cada cosa (cuenta, movimiento) puede ser compartida o privada,
y lo privado no lo ve nadie más.

Buscar: pareja, compartir, invitar, hogar, familia

### ¿Puedo exportar mis datos?

Sí, por dos caminos: **Análisis → Exportar** para reportes del período, y **Más → Datos y
backup** para tus datos completos. Tus datos son tuyos.

Buscar: backup, descargar, csv, respaldo, exportación

### ¿Cómo instalo la app en el teléfono?

**Más → Instalar app** (o aceptá el aviso que aparece después de tu primer gasto). Queda
como una app más, con ícono propio, y funciona sin conexión.

Buscar: instalar, pwa, pantalla de inicio, icono
