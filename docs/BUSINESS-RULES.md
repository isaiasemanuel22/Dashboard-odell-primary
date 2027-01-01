# Odell — Reglas de negocio

> **Fuente de verdad del dominio comercial de Odell.**
>
> Este documento contiene únicamente reglas de negocio confirmadas por el
> propietario del sistema durante el relevamiento.
>
> Si una funcionalidad necesita una regla que no esté definida aquí, la IA
> debe considerarla **POR DEFINIR** y solicitar aclaración antes de asumirla.

---

## 1. Concepto general

Odell es un negocio híbrido que comercializa productos propios, productos
personalizados y servicios.

Actualmente contempla, entre otras, las áreas de impresión 3D, estampado,
grabado, diseño gráfico, modelado 3D y ventas. Las áreas son configurables
por un administrador.

El dominio distingue:

- **Producto:** el bien que el cliente recibe.
- **Servicio:** un trabajo que debe realizar un área y que genera una tarea.
- **Ítem de pedido:** un producto o servicio incluido en una operación.
- **Tarea:** la ejecución concreta de un servicio o de una actividad interna.

Un producto puede estar vinculado con uno o varios servicios. Esos vínculos
representan opciones de trabajo posibles, pero no determinan automáticamente
qué servicios necesita cada pedido.

En productos personalizados, el vendedor determina si el trabajo solicitado
requiere agregar uno o más ítems de servicio independientes, por ejemplo
Diseño gráfico. Cada ítem de servicio confirmado genera su propia tarea.

La personalización que define al producto forma parte del producto elegido.
Por ejemplo, `Taza estampada` es el producto; si además se necesita crear el
diseño, `Diseño gráfico para taza estampada` es otro ítem del pedido.

---

## 2. Catálogo

Odell tiene un único catálogo unificado de productos.

Los productos del catálogo pueden estar publicados o no publicados.

### 2.1 Productos publicados

Un producto publicado:

- forma parte de la oferta directa de Odell;
- puede venderse directamente si existe stock;
- puede formar parte de un pedido si no existe stock suficiente.

Los productos publicados son productos que Odell vende de forma directa y
produce de forma continua.

### 2.2 Productos no publicados

Un producto no publicado puede ser:

- un producto personalizado creado para un cliente;
- una pieza o componente utilizado internamente para formar otros productos.

Las piezas internas no se venden directamente como productos individuales.

### 2.3 Publicado no significa disponible

Un producto puede estar publicado y no tener stock.

Por lo tanto:

- `publicado` indica que forma parte de la oferta directa;
- `stock` es la existencia: la cantidad que hay. Determina si puede
  realizarse una venta inmediata.

Cada producto mantiene su propia cantidad de stock terminado. Este stock es
distinto de lo que se usa para fabricarlo. Filamento y resina son materiales.
El insumo es lo que se agrega al armar el producto (§9.1).

No debe asumirse que:

```text
publicado = disponible
```

### 2.4 Eliminar un producto

Confirmado por Isaías el 2026-12-29:

- Al eliminar un producto se borran también sus fotos y archivos adjuntos (.3mf
  y demás), solo si nada más los usa: otro producto, un pedido, un presupuesto o
  un chat.
- Pedidos, presupuestos, ventas e insumos no se tocan.
- Primero se confirma que el producto quedó eliminado. Ante cualquier duda, el
  archivo se conserva.

Confirmado por Isaías el 2026-12-31:

- Al guardar un producto, las fotos y archivos que se quitaron o reemplazaron se
  borran también, con la misma condición: solo si nada más los usa. Hasta que no
  se guarda, no se borra nada.


---

## 3. Producto

Cada producto contiene información comercial suficiente para determinar:

- precio;
- costo;
- ganancia.

El costo y el precio forman parte del objeto de producto.

La ganancia deriva de esos valores.

Un producto de impresión 3D (filamento o resina) no se guarda solo con el
precio.

La cantidad y el tipo de material son obligatorios, y de ahí sale el costo:

- Filamento: gramos y tipo de filamento (PLA, PETG u otro del catálogo de
  Ajustes). Puede tener varias filas de filamento (multicolor / AMS).
- Resina: mililitros (ml) y tipo de resina (del mismo estilo de catálogo
  editable en Ajustes, no una lista fija). El costo pasa esos ml a litros
  (ml ÷ 1000) y usa el precio por litro del tipo.

**Purga AMS (FDM).** El producto puede guardar gramos de purga por unidad
(`purgeGrams`) y cambios de color (`colorChanges`, informativo). La purga
no suma a los gramos del producto (siguen siendo la suma de las filas), pero
sí tiene costo propio (`purgeCost` = gramos/1000 × precio/kg promedio
simple de las filas; sin filas, el del tipo del producto) y entra a la base
del margen de error junto con material, energía y máquina. Al terminar una
tarea, la purga se descuenta del stock repartida entre las filas en
proporción a sus gramos.

**Impresora preferida (FDM).** El producto puede indicar una impresora FDM
con cola (`preferredPrinterId`). Al crear la tarea de impresión se asigna
esa impresora si sigue habilitada; si no, se comporta como «Cualquiera»
(asignación automática / sin preferencia). La asignación manual posterior
sigue vigente. Si la impresora se borra o se deshabilita, al leer el
producto se trata como sin preferencia (no rompe). Con preferida válida, el
costo de impresión (luz + máquina) usa el perfil de esa impresora; con
«Cualquiera», el perfil `costBase` (o el primero) del tipo.

A ese material se suman energía, máquina, mano de obra y el margen de error
de Ajustes. Ese conjunto es el costo del proceso. Si con esos datos el costo
queda en 0, el guardado se rechaza.

La mano de obra **no es obligatoria** (Isaías, 2026-11-18): un producto se
puede guardar sin horas de mano de obra. Vacía cuenta como $0: no suma al
costo ni al precio, y el margen se mide sobre el costo completo. Vale para
FDM, resina y estampado.

El margen de error del proceso se aplica a material, purga, luz y máquina.
Los insumos del producto llevan su propio margen de error (§16.3,
confirmado el 2026-11-16). El alcohol de lavado de la resina queda afuera.

El precio del proceso es material, purga, luz y máquina con el margen del
área (Impresión 3D o Estampado), más el margen de error y la mano de obra tal
cual (desde el 2026-12-11, §16.1.1):
`precio = (material + purga + luz + máquina) × (1 + margen) + error + mano de obra`.
El margen que se muestra se mide sobre el costo sin mano de obra (que sí
incluye el error), así que un producto calculado muestra un margen menor que
el objetivo (ver §16.1.1). La mano de obra se muestra como
componente aparte. Si se carga un precio sugerido, ese valor reemplaza al
precio del proceso. Los insumos del producto no entran en ese margen (§9.1).
El detalle avisa cuando el precio de lista o el mayorista quedan por debajo
del costo; «Vender» sigue habilitado.

El producto incompleto que nace al aceptar un presupuesto (§5) sigue
pudiendo crearse con el nombre. Cuando después se edita y se guarda como
producto de impresión 3D, aplican la cantidad (gramos en FDM, ml en resina)
y el tipo de material.

Los productos también pueden contener la información necesaria para su
producción y composición.

Al armar un producto de Impresión 3D o de Estampado se pueden usar otros
productos e insumos. El material no se agrega como pieza: entra al proceso
que fabrica esos productos. Filamento y resina son ese material.

El insumo se elige del catálogo, con cantidad (confirmado el 2026-11-03).
Su valor es cantidad × precio unitario. Al costo se le suma ese valor más
el margen de error del insumo; al precio, el doble del valor más ese error
(§16.3). Decidido (área ejecutiva, 2026-12-13, por delegación de Isaías).

```text
costo del producto = costo del proceso + valor de los insumos + error de los insumos
precio del producto = precio del proceso + valor de los insumos × 2 + error de los insumos
ganancia = precio del producto − costo del producto
```

El precio del proceso es el costo del proceso con el margen del área, o el
precio sugerido si se cargó uno. En los dos casos los insumos se suman
encima, como en §16.3.

Ejemplo (sin margen de error): imprimir el mate cuesta $1.000 y el margen de
Impresión 3D es 50 %. El polímero vale $800. El costo del producto es
$1.800, el precio es $1.500 + $1.600 = $3.100 y la ganancia es $1.300.

El mate 3D se arma con el producto mate impreso y el insumo polímero mate
escalonado. El mate impreso se fabrica por impresión 3D, que consume
filamento o resina. Del mismo modo entran el aluminio de los chops, el metal
de un llavero y el imán de neodimio: son insumos del producto, no material
del proceso.

Un producto personalizado puede estar relacionado con servicios de distintas
áreas. Esas relaciones sirven como referencia para el vendedor, pero no
agregan trabajos automáticamente.

El vendedor determina qué servicios requiere el pedido del cliente y los
agrega como ítems independientes. Puede omitir un servicio, por ejemplo
Diseño gráfico cuando el cliente ya entrega el diseño.

---

## 4. Carrito

El carrito es el punto de partida de una operación comercial.

Un carrito puede contener:

- productos existentes del catálogo;
- productos nuevos que necesitan ser presupuestados;
- servicios independientes;
- servicios agregados manualmente como ítems relacionados con un producto.

Ejemplo:

```text
Carrito
├── Producto existente del catálogo
├── Producto existente del catálogo
├── Diseño personalizado
└── Producto nuevo a presupuestar
```

Un mismo carrito puede combinar productos de catálogo y productos
presupuestados.

---

## 5. Presupuestos

Cuando un carrito contiene un producto nuevo que no existe todavía en el
catálogo, ese producto debe ser presupuestado.

Se crea un presupuesto por cada producto que requiera presupuestación.

No se debe asumir que existe un único presupuesto para todo el carrito.

`Presupuesto` y `cotización` representan la misma entidad. En este documento
se utiliza únicamente el término `presupuesto`.

Un presupuesto tiene los siguientes estados:

```text
BORRADOR
ENVIADO
ACEPTADO
RECHAZADO
CANCELADO
```

Un presupuesto en **borrador** se puede guardar sin líneas: alcanza con tener
un cliente o una descripción (al menos uno). Si tiene líneas a medio completar
no se guarda hasta corregirlas (las líneas totalmente vacías se ignoran). Un
borrador sin líneas puede pasar a Rechazado o Cancelado, como hoy (área ejecutiva, 2026-12-13, por delegación de Isaías). Para
pasar a **enviado**, **aceptado** (y convertir a pedido) o exportar el PDF se
exigen cliente y al menos una línea válida; un presupuesto enviado no puede
quedar sin líneas al editarlo.

Cuando el cliente acepta el presupuesto de un producto nuevo:

- el producto se crea en el catálogo como no publicado;
- para crearlo alcanza el nombre. El resto de los datos se completa después,
  editando el producto;
- el producto se incorpora al pedido.

Si después cambia el precio de un producto que está en un presupuesto, cambia
el valor de ese presupuesto.

Una operación puede contener varios presupuestos. El cliente puede aceptar
unos y rechazar otros. Se crea un único pedido con los productos
presupuestados aceptados y los demás ítems válidos de la operación; los
presupuestos rechazados quedan excluidos.

Un presupuesto inicial rechazado no genera un ítem de pedido.

Si un cliente solicita cambios sobre un ítem ya cotizado, se considera una
actualización del mismo ítem y puede requerir una recotización. Cuando la
recotización cambia el valor, únicamente las tareas del ítem modificado y sus
dependencias quedan bloqueadas hasta que el cliente acepte el nuevo precio.
Si el cliente rechaza la recotización, se cancelan el ítem afectado y sus
tareas; los demás ítems del pedido continúan.

### 5.1 Cotización en el formulario de presupuesto

Reglas confirmadas para crear o editar un presupuesto (y la misma lógica de
línea cuando el pedido cotiza impresión 3D):

- **Filamento (FDM).** El costo de material se cotiza con el **promedio de
  los insumos de ese tipo cargados en Insumos** ($/kg: el `unitPrice` de cada
  rollo, normalizado de g a kg, solo con precio > 0). No se usa el precio por
  marca del producto ni de la línea de filamento. Si no hay ningún insumo con
  precio de ese tipo, se usa como **respaldo** el valor de Ajustes (promedio
  del tipo o de la lista de precios), y la interfaz lo dice («de Ajustes (no
  hay precio en Insumos)»). La resina sigue la misma regla en $/L (ml a L);
  con marca se promedian los insumos de esa marca si existen, y si no, los
  del tipo. Esta fuente rige para producto, presupuesto, pedido, purga AMS,
  fallas y recálculo masivo. Cambiar precios en Insumos solo cambia el costo:
  el precio de venta guardado cambia únicamente con «Actualizar precios», y
  el producto puede quedar marcado como «precio bajo el margen». Los combos
  también entran en el aviso «Bajo margen» (confirmado el 2026-11-15).
- **Resina.** Se cotiza con su propia composición de costo (resina, impresora
  de resina, lavado/curado/alcohol según Ajustes). No se costea como FDM. El
  alcohol sale del **insumo vinculado a la máquina de lavado** en Ajustes →
  valores generales. Si no hay ninguno vinculado, el bloque Alcohol queda
  bloqueado en $0 con el texto «vincular insumo» y enlace a Ajustes. Si el
  vínculo existe pero el insumo no está en Insumos o no tiene precio, queda
  en $0 y avisa para corregirlo en Insumos. En presupuesto **manual**
  (sin catálogo) se elige Filamento o Resina; en resina se pide tipo
  (del catálogo de Ajustes, con precio $/L o “falta precio”), mililitros,
  horas de impresión y **minutos de lavado/curado** (editables; arrancan
  en 0). Con producto de catálogo, esos minutos se copian del producto
  (bloqueados como el resto de la composición). En el formulario, lavado,
  curado y alcohol se muestran como renglones aparte del material de
  resina y de la impresión.
- **Tiempos exactos** (confirmado por Isaías el 2026-12-27). Las horas de
  impresión y de mano de obra no se redondean: Pedidos y Presupuestos calculan
  el mismo costo. Los tiempos que se cargan en horas (impresión, mano de obra,
  diseño y modelado, armado y tareas) se escriben en tres cajas, horas :
  minutos : segundos. Lavado, curado y prensa siguen en minutos.
- **Producto compuesto con piezas.** La mano de obra del presupuesto es solo
  el tiempo de **armado** del producto. No se suman las horas de mano de obra
  de las piezas. El precio de lista del catálogo se mantiene; las piezas ya
  están reflejadas en ese precio.
- **Precio unitario manual.** Si el usuario cambia el precio sugerido, esa
  línea queda marcada como precio manual. Al reabrir el presupuesto (o el
  pedido) ese estado se respeta: no se pisa el precio al recalcular por un
  cambio de gramos u otro campo, hasta que el usuario elija volver al
  sugerido.
- **Fecha del presupuesto.** Es informativa: se muestra como texto (fecha de
  emisión y validez a +15 días). No es un campo editable.
- **Descripción.** Opcional. Límite de 1.000 caracteres. En el pedido va arriba del listado de productos. El producto de catálogo también tiene una descripción opcional.
- **Concepto.** En líneas de impresión 3D y estampado, el campo Concepto
  muestra el nombre del producto de catálogo (o el texto manual). Al reabrir
  un presupuesto debe verse ese valor, no quedar vacío. En una línea manual
  (sin producto de catálogo) de Impresión 3D o de Estampado el concepto es
  obligatorio (confirmado el 2026-11-15).
- **Insumos dentro de la línea** (confirmado el 2026-11-03). Una línea de
  Impresión 3D o de Estampado puede incluir insumos del catálogo, con
  cantidad. Si la línea sale de un producto de catálogo, los insumos del
  producto se copian a la línea: ya están en el precio y en el costo de ese
  producto, y no se cobran de nuevo. Si la línea es a medida, se cargan en
  la composición y entran en el costo y en el precio de la línea con la
  misma fórmula del producto (§3): el margen del área se aplica al proceso
  (sin el margen de error, §16.1.1) y los insumos se suman a costo × 2 más su margen de error (§16.3).
- **Línea de insumo.** Un insumo puede no formar parte de ninguna línea de
  Impresión 3D ni de Estampado. En ese caso es una línea propia. El precio
  y el costo son la cantidad por el precio unitario del insumo, y la
  ganancia de la línea es cero. El mayorista no la modifica, porque no
  pertenece a esas áreas.
- **Servicio de un tercero.** Es una línea propia. No sale del catálogo ni
  de un área de Odell. Se carga el nombre, un detalle opcional y el precio.
  Ese precio es lo que paga el cliente y se suma al total. El costo toma el
  precio al cargarlo y se puede editar aparte (§16.3); entra en el costo
  total. No lleva margen de área, el mayorista no la modifica y no genera
  tarea.
- **Botones.** Al lado de «Agregar producto» están «Agregar insumo» y
  «Agregar servicio». Valen en el presupuesto y en el pedido, en escritorio
  y en celular. «Agregar producto» sigue abriendo una línea de Impresión 3D,
  Estampado, Diseño gráfico o Modelado.

---

## 6. Comercialización

Odell tiene dos formas principales de comercializar productos:

1. Venta directa.
2. Pedido.

Son conceptos diferentes.

---

## 7. Venta directa

La venta es la acción de entregar productos a cambio de dinero (§9.5).

La venta directa ocurre cuando un cliente llega, solicita un producto del
catálogo que está disponible y se lo lleva en el momento.

Flujo:

```text
Cliente
  ↓
Producto publicado
  ↓
Hay stock
  ↓
Venta
  ↓
Descuento de stock
  ↓
Cobro
  ↓
Finaliza la operación
```

Una venta directa solamente puede realizarse sobre productos del catálogo.

Los productos no publicados no participan de la venta directa.

Una venta directa puede ser anónima; no requiere obligatoriamente un cliente
identificado.

En mostrador no se vende por encima del stock (área ejecutiva, 2026-12-13, por delegación de Isaías). El stock
disponible es el stock menos lo reservado por pedidos (§9), calculado en el
servidor. En un pedido sí se puede pedir más que el stock: lo que falta se
produce.

---

## 8. Producto publicado sin stock

Si un cliente solicita un producto publicado pero no hay stock suficiente,
no se realiza una venta directa.

La interfaz debe permitir crear un pedido utilizando el producto solicitado.

Ejemplo:

```text
Cliente solicita:
Taza Mickey Mouse

Stock:
0

Resultado:
Crear pedido
└── Taza Mickey Mouse
```

El producto sigue siendo el mismo producto del catálogo. No se convierte en
un producto personalizado solamente porque no haya stock.

---

## 9. Stock parcial

Si un pedido solicita una cantidad mayor que el stock disponible, se utiliza
todo el stock existente y solamente se produce la cantidad faltante.

Ejemplo:

```text
Solicitado: 5
Stock:      2

Desde stock:       2
A producir:       3
```

La producción nunca debe generarse innecesariamente para unidades que ya
están disponibles.

Las unidades fabricadas específicamente para un pedido quedan vinculadas
directamente a ese pedido y no ingresan al stock general.

El stock previsto para un pedido no se reserva al confirmar la operación. La
reserva ocurre cuando la tarea `Preparar pedido` pasa a `EN PROGRESO`:

- las unidades reservadas continúan formando parte del stock físico;
- dejan de estar disponibles para otras operaciones;
- el stock físico se descuenta cuando se registra la entrega.

Al confirmar el pedido, la parte que el stock disponible no cubre genera la
tarea de fabricación (publicado o no el producto, y también en pedidos que
salen de un presupuesto). Como el stock puede cambiar antes de comenzar la
preparación, al iniciarla se recalculan las cantidades provenientes de stock y
las que deben producirse: la tarea existente se actualiza (no se duplica) y,
si aparece un faltante nuevo, se crea una sola tarea:

```text
Hacer {cantidad faltante} {nombre del producto}
```

Esa tarea representa la fabricación completa del producto. El sistema no
genera automáticamente subtareas técnicas. Si fueran necesarias, los usuarios
las crean manualmente.

Los incrementos y ajustes del stock general se cargan manualmente. Odell
puede crear tareas internas sin pedido asociado para producir stock, pero
terminar una tarea interna no incrementa el stock automáticamente. El usuario
debe cargar manualmente las unidades producidas. La entrega de productos sí
descuenta automáticamente las unidades reservadas.

### 9.1 Materiales e insumos

Los dos se usan para crear productos. No son lo mismo.

Filamento y resina son materiales. El material es la materia prima que entra
a un proceso para fabricar otro producto.

El insumo es lo que se agrega al armar un producto. No es filamento ni
resina.

Un producto puede armarse con otro producto más uno o más insumos. Ejemplo:
un mate 3D se arma con el producto mate impreso y el insumo polímero mate
escalonado. El mate impreso se fabrica por impresión 3D, que consume
filamento o resina. También son insumos el aluminio de los chops, el metal
de un llavero y el imán de neodimio.

El insumo entra al costo por su valor más el margen de error y al precio por
el doble de su valor más ese error, en el producto y en la línea de
Impresión 3D o de Estampado del pedido y del presupuesto (§3, §5.1, §16.3).
El margen del área se calcula solo sobre el costo del proceso. Decidido
(área ejecutiva, 2026-12-13, por delegación de Isaías).

El alcohol de lavado no sigue esta regla: sigue siendo parte del proceso de
resina y sale del insumo vinculado a la máquina de lavado (§5.1).

Para determinar la disponibilidad de FDM o resina, se suma la cantidad del
material compatible que el producto requiere.

Cuando una reposición vuelve a cubrir lo que faltaba, el sistema notifica la
disponibilidad pero no desbloquea la tarea automáticamente. La mueve el
responsable de la tarea o un usuario con rol administrador (§12.2).

Si al moverla todavía faltan filamento o resina, la pantalla lista cada
material que no alcanza y pregunta si se quiere reemplazar. El reemplazo se
elige de los insumos con stock de la misma categoría (`fdm` o `resina`).
Cada faltante se marca con un reemplazo. Cuando todos tienen uno y ese
insumo cubre la cantidad, la tarea sigue al estado elegido. El reemplazo
vale solo para esa tarea: no cambia el producto del catálogo ni el precio
acordado del pedido, y no descuenta stock. Si falta algún reemplazo, o el
elegido no alcanza, la tarea sigue bloqueada.

Mientras el stock de un insumo esté en 0, las tareas que lo necesitan y
están en `POR HACER` o `EN PROGRESO` pasan a `BLOQUEADA` con el motivo
«Insumos insuficientes». Vale tanto si el stock acaba de llegar a 0 como
si la tarea ya estaba en una de esas dos columnas. Una tarea lo necesita
cuando el producto o la línea lo lista, cuando es el material de filamento
o resina que esa tarea usa y ya no queda otro con stock que cubra la
cantidad, o cuando es el reemplazo elegido para esa tarea y tampoco
alcanza. Las tareas en `EN REVISIÓN`, las terminadas y las canceladas no
se analizan: siguen en su columna aunque falte el insumo. Volver a cargar
stock no desbloquea: solo avisa, igual que cualquier otra reposición.

### 9.2 Marca

La marca es un registro propio: solo el nombre y los tipos de material que
ofrece. Por ahora no guarda otros datos.

En un material la marca es obligatoria. Las marcas se agrupan según los
tipos de material que ofrecen, y una misma marca puede ofrecer más de un
tipo. FilAr, PlastAr y Ecofila son de filamento. Anycubic, Creality y
Hellbot son de resina. Hellbot también vende filamento, así que figura en
los dos tipos.

El color de un insumo se elige con el mismo selector de colores del resto
del sistema: pastilla, nombre y catálogo. En la grilla de colores, al pasar
el mouse sobre uno se ve el nombre completo.

En un insumo la marca es opcional. El polímero puede llevar la marca
NostiAr. El aluminio de los chops y, por ahora, las remeras de estampado
pueden no tener marca.

### 9.3 Existencia

La existencia es el stock. El stock es la cantidad.

En un producto es la cantidad de stock terminado. En un material o en un
insumo es la cantidad que hay en el inventario.

### 9.4 Compra

La compra es la acción de adquirir más materiales o más insumos a cambio de
dinero.

Los precios de Ajustes son los de lista del proveedor. En la compra se puede
informar otro valor unitario, porque el local a veces aplica un descuento
según el medio de pago o la cantidad comprada. Ese valor queda en el material
o en el insumo, y deja de usar el precio de Ajustes.

### 9.5 Venta

La venta es la acción de entregar productos a cambio de dinero.

### 9.6 Billetera

Se permite que el disponible quede negativo. Un pago o una compra se
registran aunque no alcance el saldo.

Para salir de ese saldo negativo se carga un ingreso con el nombre
`capital`.

La Billetera advierte, sin impedirlo, cuando un egreso deja la Caja efectivo
en negativo (área ejecutiva, 2026-12-13, por delegación de Isaías).

Regla conceptual:

```text
cantidadDesdeStock = min(cantidadPendiente, stockDisponibleAlPreparar)

cantidadAProducir =
    max(cantidadPendiente - stockDisponibleAlPreparar, 0)
```

---

## 10. Pedido

El pedido se crea cuando un cliente identificado confirma una operación que
no se resuelve completamente mediante una venta directa inmediata.

Todo pedido requiere un cliente asociado. El cliente tiene un tipo:
`Particular`, `Empresa` o `Revendedor` (cambio confirmado el 2026-11-01, v1).

- Un cliente `Revendedor` recibe el **precio mayorista** en pedidos y
  presupuestos: el precio de lista menos el descuento por mayor configurado
  en Ajustes › Ganancias. El descuento se resta del precio de venta, no de la
  ganancia, y solo aplica a las áreas configuradas (por defecto Impresión 3D y
  Estampado; Diseño gráfico y Modelado se cobran con precio cerrado).
- El revendedor puede tener una **compra mínima mayorista**. Si el pedido a
  precio de lista no la alcanza, se cobra precio de lista.
- Quien vende puede elegir `Lista` o `Mayorista` en cada pedido o
  presupuesto; al elegir un revendedor se propone `Mayorista`.
- El cliente puede guardar CUIT (opcional) y cómo llegó (origen). El correo también es opcional; si se carga, tiene que ser un email válido.
- La descripción del pedido es opcional y va arriba del listado de productos.
- En Diseño gráfico y en Modelado, la cotización por precio fijo carga el costo del diseño. El precio de venta sale de ese costo más el margen del área, salvo que el precio unitario se haya editado a mano.

El pedido contiene ítems de
productos y servicios, sus cantidades y los ítems de servicio agregados
manualmente por el vendedor.

En el formulario, al lado de «Agregar producto», hay «Agregar insumo» y
«Agregar servicio» (confirmado el 2026-11-03). El presupuesto usa los mismos
botones y las mismas líneas (§5.1).

- **Agregar producto** abre una línea de Impresión 3D, Estampado, Diseño
  gráfico o Modelado. Dentro de Impresión 3D y de Estampado la línea lleva
  los insumos del producto, o los que se carguen si la línea es a medida.
- **Agregar insumo** abre una línea de un insumo del catálogo que no forma
  parte de una línea de Impresión 3D ni de Estampado. Precio y costo son la
  cantidad por el precio unitario. La ganancia es cero.
- **Agregar servicio** abre un servicio de un tercero: nombre, detalle
  opcional y precio. No sale del catálogo, no tiene costo interno y no
  genera tarea.

El pedido tiene fecha de entrega. Al crearlo viene a 7 días. Quien crea el
pedido tiene que revisarla antes de guardarlo. Puede dejar esos 7 días o
poner otra fecha. La fecha que guarda tiene que ser posterior al día de hoy.

A partir de sus ítems se determina:

- valor total;
- costo total;
- ganancia total;
- cantidades provenientes de stock;
- cantidades que deben producirse;
- cantidades entregadas y pendientes.

Los productos que pueden satisfacerse mediante stock reservan las unidades
correspondientes al iniciar la preparación y las descuentan al entregarlas.
Cada ítem de servicio genera automáticamente su tarea al confirmarse el
pedido.

### 10.1 Modificación

Un pedido puede modificarse mientras esté `PENDIENTE` o `EN PROGRESO`.

- Agregar un ítem crea las tareas correspondientes.
- Cambiar una cantidad actualiza las tareas correspondientes.
- Quitar un ítem cancela sus tareas no terminadas y conserva el historial.

Si cualquiera de las tareas asociadas al ítem ya está terminada, el pedido
original no se modifica: se crea un pedido nuevo con los cambios.

No se modifican ítems de pedidos `ENTREGADOS` o `CANCELADOS`, salvo que lo
haga un administrador. Los `TERMINADOS` y `PARCIALMENTE ENTREGADOS` se
editan sin bajar ninguna cantidad por debajo de lo ya entregado (área ejecutiva, 2026-12-13, por delegación de Isaías).

### 10.2 Clonación

Un pedido puede clonarse para crear otro pedido independiente. El clon:

- comienza en `PENDIENTE`;
- genera tareas nuevas;
- copia cliente, ítems, cantidades y valores configurables;
- no copia pagos, entregas ni historial.

---

## 11. Servicios, productos y tareas

Un servicio representa trabajo y genera una tarea. Cuando un producto
personalizado necesita un servicio adicional, el vendedor lo agrega como un
ítem independiente del pedido.

Ejemplo:

```text
Producto: Taza estampada
└── Ítem adicional: Diseño gráfico para taza estampada
                     → tarea del área Diseño
```

El vendedor evalúa el pedido del cliente y agrega manualmente los ítems de
servicio necesarios. El sistema no infiere ni agrega automáticamente esos
trabajos.

Al confirmar el pedido:

- cada ítem de servicio de un área genera una tarea;
- varias unidades iguales se agrupan en una sola tarea con la cantidad
  total;
- una tarea de servicio no mezcla productos o servicios distintos.

Cuando un producto debe fabricarse por falta de stock, el sistema genera al
confirmar el pedido una única tarea `Hacer {cantidad faltante} {producto}`;
la parte cubierta por stock sigue el flujo de reserva al preparar. Las subtareas que el usuario cree
manualmente se consideran dependencias de esa tarea principal: la tarea
principal no puede terminar hasta que todas sus subtareas hayan terminado.

Cuando se confirma un pedido que incluye uno o más productos, se crea una
única tarea general `Preparar pedido #ID`, perteneciente al área Ventas. Esta
tarea abarca el pedido completo, tanto para productos de catálogo como
personalizados, aunque provengan de distintas áreas.

Un pedido compuesto únicamente por servicios no genera `Preparar pedido`.
Sin embargo, terminar sus tareas no equivale a entregarlo: puede permanecer
`TERMINADO` hasta que Ventas registre la entrega.

Una línea de insumo y un servicio de un tercero no son trabajo de un área.
No generan tarea (§5.1, §10).

---

## 12. Tablero de tareas

Las tareas tienen un listado general fuera del tablero diario.

Una tarea puede permanecer fuera del tablero diario hasta que llegue el día
en que corresponde realizarla.

Cuando llega ese día, la tarea entra al tablero diario en:

```text
PENDIENTE
```

Luego puede avanzar por:

```text
PENDIENTE
    ↓
EN PROGRESO
    ↓
REVISION
    ↓
TERMINADO
```

`REVISION` es un estado de tarea.

`REVISION` no es un estado de pedido.

Las tareas también pueden estar `CANCELADAS`. Sacar una tarea de cancelado
exige confirmación.

Una tarea también puede estar `BLOQUEADA`. Una tarea bloqueada no puede pasar
a `EN PROGRESO` hasta que se resuelva la condición que produjo el bloqueo.

### 12.1 Dependencias

Una tarea puede depender de una o varias tareas. Las dependencias se asignan
manualmente; el sistema no las infiere.

Una tarea dependiente no puede pasar a `EN PROGRESO` hasta que todas sus
dependencias estén en estado `TERMINADO`.

### 12.2 Área, permisos y responsable

Cada tarea pertenece a un área y solo puede ser vista o modificada por
usuarios cuyos roles otorguen la acción correspondiente para esa área.
La tarea interna puede crearse sin área (§12.3).

Mover una tarea —cambiarla de estado, esté bloqueada o no— lo pueden hacer
dos personas: un usuario con rol administrador, y el responsable actual de
esa tarea. El resto no la mueve.

El pedido tiene un responsable. En el formulario de pedido hay un campo
**Responsable** con todos los usuarios existentes. Al abrir el formulario
queda seleccionado el usuario que está cargando el pedido; se puede cambiar
antes de guardar. Ese responsable se copia a cada tarea del pedido al
crearla o al sincronizarla. Si el pedido cambia de responsable, las tareas
abiertas pasan a ese usuario, **salvo** las que tienen el responsable fijado
a mano en la tarea (`responsibleManual`): esas conservan el suyo. No se
guarda historial de responsables: solo el actual.

En local, si la app no exige autenticación, también se pueden elegir como
responsable usuarios activos sin Firebase (`local:<id>`).

El presupuesto no lleva este campo. Al convertir un presupuesto en pedido,
el responsable es quien carga el pedido. El responsable no es obligatorio al
crear un pedido, como hoy (área ejecutiva, 2026-12-13, por delegación de Isaías).

**Prioridad de la tarea.** La prioridad efectiva se calcula por fecha de
entrega (`calcTaskPriority`). Se puede forzar a **Alta** a mano
(`priorityOverride = 3`); **Normal** limpia el override y vuelve a la
calculada (que igual puede ser alta si la entrega está cerca).

**Notas y horas reales.** La tarea admite notas (hasta 2000) y horas reales
(`actualHours`). Al pasar a `TERMINADO`, si las horas reales están vacías y
hay `startedAt`, se calculan: con impresora de cola, horas de jornada entre
inicio y fin; si no, horas corridas. Redondeo a 1 decimal.

**Bloqueo manual.** Pasar a `BLOQUEADO` exige un motivo no vacío (máx 255).
El motivo canónico por insumos es «Insumos insuficientes». Al salir de
`BLOQUEADO`, solo se exigen insumos disponibles si el motivo era ese; un
bloqueo manual por otro motivo se puede desbloquear sin chequear stock.
La notificación al reponer stock solo aplica a tareas bloqueadas por
insumos.

**Fallas y reimpresión.** Se pueden registrar fallas
(`pieces`, `grams`, `hours`, motivo) con costo = material + luz + máquina
(sin mano de obra ni margen de error). No descuentan stock en el momento.
Si se pide reimpresión, se crea una tarea nueva (producción o interna) con
las piezas falladas, misma impresora/entrega/responsable, en la cola justo
después de la original. El sync del pedido no la trata como la tarea de la
línea, pero sí la cancela/archiva con el pedido y el pedido no termina
mientras la reimpresión esté abierta.

**Consumo al terminar.** Al pasar a `TERMINADO` se descuenta una sola vez
el material requerido más lo perdido en fallas (`consumedAt`). Si el stock
no alcanza, se deja en 0 y la respuesta incluye avisos. **No se repone**
al reabrir la tarea. Después del descuento se reevalúan bloqueos por stock
en 0.

**Estadística de fallas (30 días).** Piezas impresas terminadas (producción
3D) vs piezas falladas; porcentaje, gramos y costo perdidos; margen de
error configurado y sugerido (`Math.round` del porcentaje) solo si hay al
menos 20 piezas en la muestra.

### 12.3 Tareas internas

Odell puede crear tareas internas sin pedido asociado, por ejemplo producir
unidades para stock. En la página de tareas, «Nueva tarea» pide nombre,
fecha límite y responsable. El área es opcional: se puede crear la tarea
sin área designada. Queda en Por hacer. Sin área no se le asigna máquina
ni se muestra un badge de área. En el tablero, el filtro de todas las áreas
las incluye; un filtro de un área concreta no. Estas tareas utilizan el
mismo flujo de estados, pero no modifican el stock automáticamente.

Si faltan materiales o insumos necesarios para fabricar un producto, el
pedido puede confirmarse y debe mostrar una alerta. La tarea de producción
queda `BLOQUEADA` hasta que exista disponibilidad suficiente. Filamento y
resina son materiales. El insumo es lo que se agrega al armar el producto
(§9.1). Si después el stock de uno de esos insumos pasa a 0, se bloquean solo las
tareas en `POR HACER` o `EN PROGRESO` que lo necesitan. Las que están en
`EN REVISIÓN` o terminadas no se analizan. Reponer no las desbloquea solo.

### 12.4 Preparación del pedido

`Preparar pedido` pertenece exclusivamente al área Ventas. Producción se
encarga de fabricar; Ventas se encarga de preparar y entregar.

La tarea se crea automáticamente al confirmar el pedido y comienza
`BLOQUEADA`.

Las tareas `Hacer…` por faltante ya existen desde la confirmación. Ventas
puede pasar `Preparar pedido` a `EN PROGRESO` cuando haya algo disponible, ya
sea del stock que puede reservarse o de una tarea de producción terminada o
parcialmente completada. En ese momento se reserva el stock disponible y se
recalcula el faltante, actualizando la tarea existente sin duplicarla. Ventas no necesita esperar toda la producción y puede gestionar
entregas parciales.

La tarea permanece activa durante las entregas parciales y pasa a
`TERMINADO` únicamente cuando todos los ítems están completos y todo el
pedido está preparado para la entrega final.

---

## 13. Estados del pedido

Los pedidos tienen los siguientes estados:

```text
PENDIENTE
EN PROGRESO
TERMINADO
PARCIALMENTE ENTREGADO
ENTREGADO
CANCELADO
```

No debe agregarse `REVISION` como estado de pedido.

Los estados normales del pedido se calculan automáticamente a partir de sus
tareas y entregas. Los usuarios no los cambian manualmente. `CANCELADO` es la
excepción y se origina mediante una acción manual autorizada.

La etiqueta de estado del pedido es un atajo (Isaías, 2026-12-27): «Empezar» y
«Terminar» mueven las **tareas** del pedido, y «Entregar todo» registra la
entrega. El estado se sigue calculando solo y valen los mismos controles que
en la Cola de trabajo (§12.1, §12.2, insumos y avisos de stock).

Cuando coinciden condiciones de distintos estados, se aplica esta prioridad:

```text
CANCELADO
    ↓
ENTREGADO
    ↓
PARCIALMENTE ENTREGADO
    ↓
TERMINADO / EN PROGRESO / PENDIENTE según tareas
```

### 13.1 Pedido pendiente

Un pedido está `PENDIENTE` cuando ninguna tarea asociada está en progreso o
revisión y todavía existe al menos una tarea necesaria en estado `PENDIENTE`
o `BLOQUEADA`, incluidas las tareas de producción, servicio o preparación.

Las tareas también pueden encontrarse fuera del tablero diario.

### 13.2 Pedido en progreso

Un pedido pasa a `EN PROGRESO` cuando al menos una de sus tareas está en:

- `EN PROGRESO`; o
- `REVISION`.

Por lo tanto:

```text
alguna tarea EN PROGRESO
        O
alguna tarea REVISION
        ↓
PEDIDO EN PROGRESO
```

### 13.3 Pedido terminado

Un pedido pasa a `TERMINADO` cuando todas las tareas necesarias para
satisfacerlo están terminadas.

Un pedido de productos de catálogo cuenta con la tarea `Preparar pedido`, por
lo que no debe considerarse terminado únicamente por no requerir producción.

Un pedido compuesto únicamente por servicios también puede quedar
`TERMINADO` cuando finalizan todas sus tareas y permanecer así hasta que se
registre su entrega.

### 13.4 Pedido parcialmente entregado

Un pedido está `PARCIALMENTE ENTREGADO` cuando se registró al menos una
entrega, pero todavía quedan cantidades pendientes.

### 13.5 Pedido entregado

El pedido pasa a `ENTREGADO` únicamente cuando todas las cantidades pedidas
fueron entregadas.

```text
ENTREGADO
```

Al producirse la entrega:

- las tareas dejan de formar parte del tablero diario;
- las tareas se archivan;
- las tareas no se eliminan físicamente.

### 13.6 Pedido cancelado y reapertura

La cancelación es una acción manual. Un pedido `ENTREGADO` no se cancela (área ejecutiva, 2026-12-13, por delegación de Isaías). Al cancelar un pedido:

- el pedido pasa a `CANCELADO`;
- sus tareas pendientes, en progreso o revisión pasan automáticamente a
  `CANCELADAS`;
- sus tareas terminadas conservan su estado;
- no se elimina físicamente el pedido ni sus tareas;
- se conserva el historial.

Un pedido cancelado puede reabrirse. Al reabrirlo:

- las tareas canceladas vuelven a `PENDIENTE`;
- las tareas terminadas permanecen en `TERMINADO`;
- se registra la reapertura en el historial.

---

## 14. Relación entre pedido y tareas

El estado del pedido depende del estado de las tareas que necesita para
cumplirlo.

Conceptualmente:

```text
Pedido
│
├── Producto A → stock
│
├── Producto B → tarea
│
└── Producto C → tarea
```

Las tareas representan ítems de servicio, fabricación de productos,
preparación de pedidos o trabajo interno de Odell.

El pedido no tiene un estado `REVISION`, aunque una tarea sí puede estar en
`REVISION`.

Una tarea terminada de producción para un pedido asigna las unidades
directamente al pedido; no incrementa el stock general.

---

## 15. Entregas

Odell permite entregas parciales, incluso de una parte de la cantidad de un
mismo ítem.

Cada ítem registra:

```text
cantidad pedida
cantidad entregada
cantidad pendiente
```

Una entrega puede registrarse aunque el pedido tenga saldo pendiente. La
deuda resultante se rige por las reglas de las secciones 20 y 21.

El botón `Entrega parcial` permite seleccionar ítems y cantidades, registra
el evento en el historial y actualiza las cantidades pendientes. No se crean
tareas nuevas por cada entrega parcial.

El sistema debe impedir:

- entregar más unidades que las pedidas;
- entregar más unidades de catálogo que las disponibles/asignadas;
- entregar más unidades fabricadas que las correspondientes a tareas
  terminadas.

---

## 16. Precio, costo y ganancia

Cada producto contiene:

```text
precio
costo
ganancia
```

Cuando se crea un pedido, el pedido contiene sus productos y servicios y a
partir de ellos obtiene:

```text
precio total
costo total
ganancia total
```

### 16.1 Descuento

El descuento se usa en la venta, en el pedido y en el presupuesto. Se guarda
con esa operación. Puede ser un porcentaje o un monto fijo. No los dos a la
vez. El total que se guarda ya tiene el descuento restado.

Límites al cargar el descuento:

- porcentaje: entre **0 y 99** (no se admite 100 %, porque deja el total en $0);
- monto fijo: entre **0 y un peso menos que el subtotal**.

Si el valor ingresado o pegado queda fuera de rango, se ajusta al número
válido más cercano y el formulario muestra un aviso breve del ajuste. No se
permite guardar un descuento inválido.

Cuando un presupuesto aceptado genera un pedido, el pedido hereda ese
descuento.

No debe asumirse que el pedido necesita recalcular desde cero la estructura
de costos del producto para obtener estos valores: la información comercial
del producto ya contiene precio, costo y ganancia.

### 16.1.1 Precio calculado: mano de obra y margen de error sin margen

La mano de obra (horas de trabajo y armado de combos) **no lleva margen**.
Desde el 2026-12-11 (confirmado por Isaías) el **margen de error del
proceso tampoco**: el margen del área se aplica solo a material, purga, luz y
máquina, y el error y la mano de obra se suman tal cual:

```text
error del proceso = (material + purga + luz + máquina) × margen de error de Ajustes
precio del proceso = (material + purga + luz + máquina) × (1 + margen del área)
                     + error del proceso + mano de obra
costo del proceso  = material + purga + luz + máquina + error del proceso + mano de obra
```

Todo el gasto de filamento, incluida la purga, entra a la base del margen de
error (confirmado por Isaías el 2026-12-27). Vale también en la línea de
pedido o presupuesto de un producto del catálogo, que toma la purga y la
impresora preferida del producto.

El **costo no cambia**: sigue incluyendo el margen de error y la mano de obra
(para costo, ganancia y margen real). Al cerrar un pedido, el margen de error
queda como costo (como hasta ahora): no se devuelve como ganancia aunque no
haya habido fallas.

Ejemplo (2026-12-11): material + luz + máquina $33.338, margen de error 30 %
= $10.001, margen de Impresión 3D 200 %, sin mano de obra, insumos ni
packaging. Costo $43.339; precio $33.338 × 3 + $10.001 = $110.015 (con la
regla anterior, $43.339 × 3 = $130.017).

Lo que no cambia el 2026-12-11: los insumos siguen a valor × 2 + su propio
margen de error (§16.3; con % guardado por línea, §16.6); el packaging sigue
a costo × 1,25 sin margen de error (§27.2); la mano de obra sigue sin margen
ni error. El % de ganancia guardado del proceso (§16.6) también se aplica
sin el error. Vale para productos (FDM, resina y estampado) y para las
líneas a medida de Impresión 3D y Estampado de pedidos y presupuestos. Los
precios guardados no cambian hasta usar «Actualizar precios».
 Vale para FDM, resina y estampado. Los combos tienen su propia regla
(§16.1.3). Los insumos se suman con un recargo fijo (× 2)
encima de su costo (§16.3). Ejemplo: con margen 100 % y mano de obra $1.000, la mano de
obra suma $1.000 al precio, no $2.000. Las líneas de Diseño y Modelado tienen
tarifa y margen propios y no cambian. Los precios guardados no cambian hasta
usar «Actualizar precios».

**Precio fijo** (confirmado por Isaías el 2026-11-19): en todos los productos
(FDM, resina, estampado y combos), si el producto tiene precio fijo, **el fijo
es el precio de lista final**. No se le suma nada encima: ni insumos, ni
packaging (§27), ni mano de obra o armado. El costo sigue incluyendo todo,
así que la ganancia y el margen real lo reflejan.

Qué es precio fijo (confirmado por Isaías el 2026-12-07; reemplaza la regla
general de E134): un producto tiene precio fijo **solo si se guardó marcado
como «Precio fijo»**. Si su precio guardado difiere del calculado sin estar
marcado, no es fijo: es un precio desactualizado, el formulario abre en
«Calculado» con el aviso de precio desactualizado y entra en «Actualizar
precios». Listado, detalle y formulario usan el mismo criterio. Al duplicar
un producto con precio fijo, la copia lo conserva.

**Márgenes que se muestran** (confirmado por Isaías el 2026-11-19; solo para
mostrar, no cambia cómo se arma el precio):

```text
precio del proceso = precio de venta − (mano de obra + precio de insumos + precio de packaging)
costo del proceso  = material + purga + luz + máquina + margen de error
margen del proceso = (precio del proceso − costo del proceso) ÷ costo del proceso
margen total       = (precio de venta − costo total) ÷ costo total
```

Desde el 2026-12-11 el error no lleva margen, así que el margen del proceso
de un producto calculado queda por debajo del objetivo (en el ejemplo de
arriba, 154 % con objetivo 200 %). Qué % mostrar en ese caso está **POR
DEFINIR**; mientras tanto el % editable del ítem «Impresión / proceso»
(§16.6) sigue mostrando el margen del área.

- El **margen objetivo** del área se compara con el **margen del proceso**
  en la caja de precio.
- El aviso y el filtro del listado (y las alertas del Dashboard) marcan los
  productos **debajo del calculado**: precio de venta menor que su precio
  calculado, aunque tengan ganancia (Isaías, 2026-11-19).
- El **margen total** es otra cifra: lo que se gana sobre todo lo que se gasta
  (incluye insumos, packaging y mano de obra).
- El margen total se muestra en las tarjetas del listado de productos y se
  destaca en verde si hay ganancia y en rojo si es negativo (Isaías, 2026-11-19).
- En combos, el proceso son las piezas: costo del proceso = costo de las
  piezas; precio del proceso = precio de venta − armado − insumos y packaging
  propios.

### 16.1.2 Descuento del producto

Confirmado el 2026-11-15. Un producto o combo del catálogo puede tener un
descuento propio: un porcentaje (0 a 99) o un monto fijo (menor que el precio
de lista), nunca los dos.

```text
precio de venta = precio de lista − descuento del producto
```

El precio guardado sigue siendo el de lista. Pedidos, presupuestos y ventas de
mostrador toman el precio de venta. El descuento del producto se acumula con el
mayorista (que se calcula sobre el precio de venta y respeta el mínimo de
§16.4) y con el descuento general de §16.1. Si el resultado queda a pérdida,
aplica §16.5.

### 16.1.3 Precio del combo

Confirmado el 2026-11-15. El precio de lista calculado de un combo es la suma
de los precios de lista de sus piezas por su cantidad, más el armado (sin
margen) y los insumos propios del combo (§16.3). Su descuento (§16.1.2) se
resta de esa lista. Si el combo tiene precio fijo, el fijo es la lista. El
costo del combo es la suma de los costos de sus piezas más el armado y el
valor de sus insumos propios.

Insumos propios del combo (confirmado el 2026-11-15): el formulario del combo
permite cargar insumos (cajas, bolsas, moños, decoración, etc.) además de las
piezas y el armado, para que el costo del combo sea real. Entran al costo por
su valor y al precio por su valor × 2, más su margen de error en los dos
(§16.3).

### 16.2 Precio de servicios

Cada servicio configura una tarifa interna por hora. Diseño gráfico y
modelado 3D utilizan inicialmente tres horas presupuestadas, que luego puede
ajustar el diseñador o modelador.

```text
importe del área = tarifa interna × horas presupuestadas
precio al cliente = importe del área × (1 + margen)
ganancia de Odell = precio al cliente - importe del área
```

El margen predeterminado es `0%` y solo un administrador puede modificarlo.
El vendedor utiliza el margen configurado. El backend lo hace cumplir (§22).

Cuando el cliente acepta el presupuesto, las horas, tarifas y precio del
servicio quedan fijos. Solo se recotizan si el cliente cambia el alcance. Por
ahora Odell no registra el tiempo real trabajado, únicamente el
presupuestado.

### 16.3 Insumo y servicio de un tercero

Desde el 2026-11-15, el insumo que forma parte de un producto o de una línea
a medida de Impresión 3D o de Estampado se cobra a **su costo × 2**
(confirmado el 2026-11-16; del 2026-11-15 al 2026-11-16 fue × 1,5): al costo
se suma su valor y al precio, el doble de su valor (§3). No lleva el margen
del área. Reemplaza la regla del 2026-11-03 (insumo sin ganancia).

Margen de error del insumo (confirmado el 2026-11-16): el insumo de un
producto, de un combo o de una línea a medida también lleva el margen de
error de Ajustes. Se calcula sobre su valor y se suma al costo y al precio
tal cual, sin el recargo:

```text
valor del insumo = cantidad × precio unitario
error del insumo = valor × margen de error
costo  += valor + error del insumo
precio += valor × 2 + error del insumo
```

Ejemplo: remera de $3.000 con margen de error 10 %: costo $3.300, precio
$6.000 + $300 = $6.300.

Ejemplo completo (2026-11-16): taza sublimada, impreso de 25 × 15 cm con
papel a $2.258/m², 2 minutos de prensa, media hora de mano de obra a $1.000,
taza de $3.500, margen de error 30 % y margen de Estampado 200 %. Proceso sin
mano de obra $124 (papel $85, prensa $11, error $29); precio del proceso
($124 − $29) × 3 + $29 + $500 = $814 (desde el 2026-12-11 el error no lleva
margen, §16.1.1; antes era $124 × 3 + $500 = $873); taza: costo $4.550,
precio $7.000 + $1.050 = $8.050. Total: costo $5.174, precio $8.864 (antes
$8.923). La mano de obra no lleva margen de error. Vale para Estampado, Impresión 3D, los insumos
propios del combo y las líneas a medida de pedidos y presupuestos. El
alcohol de lavado de la resina no lo lleva (sigue en el proceso).

En una línea propia de insumo (insumo suelto) no cambia: el precio y el costo
son la cantidad por el precio unitario y la ganancia de esa línea es cero.
Desde el 2026-12-06 su % y total se pueden cambiar (§16.6).

Servicio de un tercero (confirmado el 2026-11-15, reemplaza la regla
anterior de «solo precio»): la línea tiene precio y costo. Al cargar el
precio, el costo toma el mismo valor; después cada uno se puede editar por
separado, y si el precio se cambia (incluso a 0) el costo no se toca. El
precio al cliente puede ser menor, igual o mayor que el costo: Odell puede
ganar, cobrarlo al costo o no cobrarlo y absorber el gasto. El costo entra
en el costo total del pedido o presupuesto y el precio, en el total. No
lleva margen de área y el mayorista no lo modifica.

El alcohol de lavado de la resina sigue como parte del proceso (material,
con el margen del área), no como insumo × 2 (confirmado el 2026-11-15).

### 16.4 Mínimo del precio mayorista

Confirmado el 2026-11-15. El precio mayorista de una línea nunca baja de
**costo unitario + 10 %**, ni supera el precio de lista:

```text
mayorista = mín(lista, máx(lista × (1 − % mayorista), costo × 1,10))
```

Cuando se usa el mínimo, la línea y el detalle muestran «Mayorista ajustado
al mínimo (costo + 10 %)». Una línea con precio cargado a mano se respeta tal
cual: no recibe el descuento mayorista ni el mínimo.

### 16.5 Venta a pérdida

Confirmado el 2026-11-15. Se puede vender a pérdida, pero hay que confirmarlo
y dar un motivo. Hay pérdida si una línea queda con precio menor que su costo
o si la ganancia total del documento queda negativa (por ejemplo, por el
descuento). Vale para pedidos, presupuestos y ventas de mostrador.

Al guardar, la app muestra un aviso con las líneas en pérdida y pide elegir un
motivo: liquidación de stock, producto con falla, compensación por un error o
reclamo, muestra para un cliente nuevo, promoción, fidelización, pedido grande
que trae más trabajo, canje o colaboración, igualar a la competencia, costo
mal cargado u otro (con texto obligatorio). El motivo queda en el documento,
se ve en su detalle y en el historial del pedido, y pasa del presupuesto al
pedido. Sin motivo, el servidor no guarda.

### 16.6 Costo, % de ganancia y total por ítem

Confirmado por Isaías el 2026-12-06. En la caja de precio del producto, del
presupuesto y del pedido (formulario y detalle, escritorio y celular) cada
ítem muestra su **costo**, su **% de ganancia** y su **total**:

```text
total = costo × (1 + % ÷ 100)
```

El % y el total se pueden cambiar: cambiar uno recalcula el otro y los
totales de abajo. En reposo se ven como texto; al tocarlos aparece el campo.

**Producto.** Los ítems son cada insumo, cada packaging, cada pieza del
combo, «Impresión / proceso» (material, purga, luz, máquina y margen de
error) y la mano de obra. El precio de venta es la suma de los totales. Por
defecto cada ítem sigue su regla: insumo §16.3 (costo = valor + error, total
= valor × 2 + error), packaging §27.2 (25 %), proceso el margen del área en
Ajustes (desde el 2026-12-11 el % se aplica sin el margen de error, que se
suma tal cual: total = (costo − error) × (1 + % ÷ 100) + error, §16.1.1), pieza su precio de lista sin packaging (§16.1.3). La mano de obra va
siempre al 0 % y no se edita (§16.1.1).

Si se cambia el % o el total de un ítem, el producto **sigue en precio
Calculado**: se guarda el % de ese ítem y su total se recalcula con ese %
sobre el costo vigente (si sube el costo del insumo, sube el precio
calculado). Ese ítem puede volver al % por defecto. Con precio fijo los %
guardados no se usan. Por ahora cualquier usuario puede cambiarlos (los
permisos se definen aparte, ver §16.2 y §22).

**Presupuesto y pedido.** Cada línea muestra costo (costo unitario ×
cantidad), % y total, en todos los tipos de línea: Impresión 3D, Estampado,
Diseño gráfico, Modelado, insumo suelto y servicio de un tercero. Cambiar el
% o el total fija el precio unitario de la línea como precio manual (no
recibe mayorista, §16.4). La línea de insumo suelto también se puede editar:
reemplaza la ganancia cero de §16.3. El % de cada línea es su ganancia antes
del descuento general; el descuento va en una fila aparte y abajo se ven
Subtotal, Descuento, Ganancia final y Total a cobrar. Si una línea o el total
quedan a pérdida, aplica §16.5.

El % que se muestra es el **margen** del área (por ejemplo 200 % en
Estampado) y se rotula «margen», no «ganancia». La ganancia real del ítem se
muestra aparte, en pesos, en el desglose. Decidido (área ejecutiva, 2026-12-13, por delegación de Isaías).

**Diseño y modelado con cantidad mayor a 1.** El costo del diseño se cuenta
una sola vez por línea, igual que su precio; si la línea lleva impresión, la
impresión se cuenta por unidad.

**Detalle.** En el detalle del pedido el % y el total se editan mientras el
pedido no esté Entregado ni Cancelado; si lo está, solo se muestran. En el
detalle del presupuesto se editan mientras sea borrador o enviado (§25.4).

---

## 17. Costos dinámicos

Los costos de los productos pueden cambiar como consecuencia de cambios en
los costos de los insumos que utilizan y de los materiales que consume su
proceso de fabricación (§9.1).

Cuando cambia el costo de un insumo:

```text
Insumo
  ↓
Productos que utilizan ese insumo
  ↓
Cambio de costo y de precio del producto
  ↓
Pedidos relacionados
  ↓
Cambio de valores calculados
```

Los productos del catálogo deben verse afectados por los cambios de costo
de los insumos que utilizan y de los materiales que consume su proceso.

Si cambia el precio unitario de un insumo que forma parte del producto, el
costo se mueve por el valor más su error y el precio de catálogo por el
doble del valor más ese error (§3, §16.3). La ganancia del proceso no
cambia.

En pedidos confirmados:

- el precio acordado con el cliente no cambia automáticamente;
- el costo interno se actualiza con los valores actuales;
- la ganancia interna se recalcula como precio acordado menos costo actual;
- el cambio del precio vigente del producto se registra en el historial del
  pedido;
- se avisa que el producto cambió de precio y que el valor del pedido sigue
  igual;
- actualizar ese valor es manual. En el pedido se elige actualizarlo o
  dejarlo como estaba. No se actualiza solo.

---

## 18. Precio acordado y valores dinámicos del pedido

Odell distingue entre el valor comercial acordado y los valores internos
dinámicos:

- el precio del pedido aceptado por el cliente no cambia solo;
- actualizar el valor del pedido es manual. El pedido conserva el precio
  acordado hasta que en el pedido se elija actualizarlo;
- el costo de los productos se obtiene de sus valores actuales;
- la ganancia interna se recalcula cuando cambia el costo;
- el precio vigente del producto puede diferir del precio acordado y esa
  diferencia se registra en el historial.

Los servicios aceptados conservan las horas, tarifas y precio acordados,
salvo una recotización por cambio de alcance.

---

## 19. Historial de cambios del pedido

Aunque el precio comercial acordado no cambia automáticamente, el pedido
mantiene un historial de las variaciones posteriores de los productos e
insumos relacionados.

Cuando el precio vigente de un producto difiere del utilizado al aceptar el
pedido, se genera un registro histórico. El total que debe pagar el cliente
sigue igual hasta que, en el pedido, se elija actualizarlo. Los cambios de
costo también actualizan el costo y la ganancia internos.

El historial debe indicar:

- fecha del cambio;
- valores involucrados;
- diferencia producida.

El cambio debe permitir determinar si el valor:

- aumentó;
- disminuyó.

### Presentación visual

En la interfaz:

- aumento → verde;
- disminución → rojo.

El color es una decisión de presentación y no debe considerarse una regla
de negocio almacenada como tal.

---

## 20. Pagos

Odell debe representar:

- importe total del pedido;
- importe pagado;
- saldo pendiente;
- pagos parciales;
- pedido totalmente pagado.

El estado de pago se determina a partir del total y los pagos registrados:

```text
NO PAGADO
PARCIALMENTE PAGADO
PAGADO
```

Una seña es un pago parcial identificado como tal y no tiene efectos
adicionales. En el diseño de merch (v3) la seña es sugerida: ni es
obligatoria ni frena la producción (área ejecutiva, 2026-12-13, por delegación de Isaías).

Cada pago registra su **medio de pago** (efectivo, transferencia, Mercado
Pago) y la **cuenta** donde entra el dinero (Caja efectivo, Mercado Pago,
Banco), más la comisión que cobra el medio, si la hay. La Billetera muestra
el saldo por cuenta (cambio confirmado el 2026-11-01, v1; antes Odell no
registraba el medio de pago).

La comisión del medio de pago no puede ser negativa ni mayor que el total de
la venta o del pago; es válida una comisión igual al total, tanto en ventas
como al pagar un pedido (área ejecutiva, 2026-12-13, por delegación de Isaías).

Los pagos parciales o totales no liberan por sí mismos los importes de las
áreas. La liberación ocurre al registrar la entrega.

Se permite entregar un pedido con saldo pendiente. En ese caso:

- se registra una deuda a nombre del cliente;
- la deuda se vincula con el ID del pedido;
- el importe de la deuda es únicamente el saldo impago;
- si existieron pagos parciales previos, se descuentan antes de calcularla.

Si se cancela un pedido con pagos registrados, un usuario autorizado decide
caso por caso cuánto se devuelve y cuánto queda como crédito. No existe una
regla automática de devolución.

---

## 21. Ventas y balances

Odell mantiene un libro de movimientos por área, separado al menos entre 3D,
Estampados, Diseño gráfico y Modelado 3D. Las áreas adicionales configuradas
por el administrador pueden tener su propio balance.

Al terminar una tarea de servicio se genera un importe `DEVENGADO` para el
área correspondiente. El importe pasa a `DISPONIBLE` únicamente cuando se
registra la entrega correspondiente, aunque el pedido ya estuviera pagado o
permanezca con deuda.

Cuando se entrega con saldo pendiente:

- Odell acredita a las áreas los importes disponibles;
- registra el mismo monto impago como saldo deudor central en el balance
  `Deudas y préstamos`;
- la deuda pertenece al cliente y conserva su vínculo con el pedido;
- cuando se cobra posteriormente, el importe queda en Odell y disminuye ese
  saldo deudor central.

Cada movimiento se vincula con su pedido, tarea, área, importe y fecha. Los
movimientos son históricos y no deben reemplazarse por un total editable.

### 21.1 Retiros

Un usuario puede solicitar un retiro para un área. La solicitud registra
área, persona, importe y motivo. Un administrador debe aprobarla o
rechazarla. Solo la aprobación genera el movimiento contable.

### 21.2 Préstamos

Un usuario puede solicitar un préstamo. La deuda pertenece a la persona, no
al área, aunque la solicitud registre el área desde la que se originó.

- No existe un límite automático para el importe solicitado o aprobado.
- Puede superar el saldo del área, la ganancia general o el balance total de
  Odell.
- El sistema debe advertir al administrador, pero no bloquear la aprobación.
- La devolución se registra manualmente.
- Se permiten devoluciones parciales hasta marcar el préstamo como pagado.
- Los préstamos no se compensan automáticamente con saldos futuros.

Los balances deben mostrar por separado saldo disponible, total retirado,
deuda pendiente por persona y un neto informativo.

Las deudas de clientes por pedidos entregados y los préstamos solicitados por
personas comparten el balance general `Deudas y préstamos`, pero mantienen
origen, responsable y movimientos diferenciados.

---

## 22. Usuarios, roles, permisos y áreas

Odell contempla múltiples usuarios. Un administrador puede crear y modificar
roles, permisos y áreas.

Un usuario puede tener varios roles y acumula los permisos de todos ellos.
Además, pueden configurarse excepciones de permisos para un usuario concreto.
Los permisos se definen por:

- acción, por ejemplo ver, crear, modificar, cancelar o aprobar;
- área o tipo de trabajo, por ejemplo Sublimación, 3D, Grabado, Diseño,
  Modelado o Ventas.

Los permisos se aplican incluso a la visualización. Por ejemplo, un usuario
con acceso únicamente a Sublimación no puede ver tareas de 3D.

Las áreas son configurables: un administrador puede crearlas, renombrarlas,
activarlas y desactivarlas.

No se puede desactivar un área mientras tenga tareas pendientes, bloqueadas,
en progreso o revisión. Antes deben terminarse o reasignarse todas sus tareas
activas.

Permisos que hace cumplir el backend (área ejecutiva, 2026-12-13, por delegación de Isaías): solo un
administrador cambia márgenes, cambia Ajustes, borra productos y carga
egresos. Nadie debe quedar bloqueado: si no existe ningún administrador, no
se restringe nada y se registra un aviso en el log.

---

## 23. Reglas que no deben inferirse

La IA no debe inventar reglas no definidas sobre:

- fechas de vencimiento que no sean la fecha de entrega del pedido (§10);
- impuestos;
- devoluciones no cubiertas por una decisión manual autorizada al cancelar;
- costos financieros;
- reglas contables no definidas expresamente en este documento;
- cualquier otra regla de negocio no definida en este documento.

Cuando una implementación dependa de una de estas decisiones, la IA debe
detenerse y solicitar aclaración.

---

## 24. Principio general para la IA

Cuando exista una diferencia entre:

1. lo que parece indicar una convención de programación;
2. lo que actualmente hace el código;
3. lo que está definido como regla de negocio en este documento;

la IA debe distinguir claramente los tres conceptos.

El código describe el comportamiento técnico actual.

Este documento describe el comportamiento objetivo y es la fuente de verdad
de las reglas de negocio. Cuando lo contradiga, el código actual debe
adaptarse de forma explícita y validada.

Si el código contradice una regla de negocio documentada, no debe cambiarse
silenciosamente: debe señalarse la discrepancia y proponer una solución.

Si este documento no define una regla necesaria para implementar una
funcionalidad, la IA debe pedir aclaración en lugar de inventarla.

---

## 25. Anexo — Comportamiento implementado en la aplicación (estado actual)

> **Alcance de este anexo**
>
> Las secciones 1 a 23 describen reglas de negocio confirmadas por el
> propietario (comportamiento objetivo). La sección 24 define cómo debe
> interpretarlas la IA.
>
> **Este anexo no modifica ni reemplaza lo anterior.** Documenta únicamente
> funcionalidades y reglas que **existen hoy en el código** y que **no
> estaban contempladas** en las secciones previas.
>
> Cuando algo de este anexo difiera de las secciones 1–23, prevalece lo
> definido en este documento como regla objetivo; el anexo sirve para
> identificar brechas entre objetivo e implementación.

### 25.1 Billetera (tesorería operativa)

Odell incluye una pantalla **Billetera** (`/billetera`) y un saldo
**Disponible en cuenta** visible también en el Dashboard.

El saldo disponible se calcula así:

```text
Disponible =
    ingresos cobrados
  + ingresos manuales (billetera)
  − egresos (billetera)
```

Donde:

- **Ingresos cobrados:** total de las ventas de mostrador más los pagos y
  señas registrados en pedidos. Un pedido entregado con saldo impago no
  suma ese saldo a la caja; queda como deuda del cliente (ver §25.2).
- **Ingresos manuales:** registros de billetera con dirección `Ingreso`.
- **Egresos:** registros de billetera con dirección `Egreso`, incluidas
  las compras de insumos.

La billetera permite **crear registros** (no editar ni eliminar registros
existentes en la implementación actual).

#### 25.1.1 Movimiento simple

Registro con nombre libre, monto, fecha y tipo:

- **Ingreso** — suma al saldo disponible.
- **Egreso** — resta del saldo disponible.

La fecha:

- es obligatoria;
- no puede ser posterior al día actual;
- se ingresa como fecha calendario (sin hora).

El formulario sugiere nombres usados previamente en movimientos simples
(categoría «otro»).

#### 25.1.2 Compra de insumos

Modo alternativo del formulario de billetera. Por cada insumo comprado se
registra:

- insumo (del catálogo de insumos);
- cantidad (en la unidad configurada del insumo);
- gasto real en la compra;
- valor unitario de lista del proveedor.

Si el insumo **no existe** en el catálogo, el usuario puede **crearlo desde
el mismo formulario de compra** (botón «Crear insumo»). Al guardarlo:

- se agrega al catálogo de insumos;
- se incorpora automáticamente como línea de la compra en curso, con
  cantidad 1 y precio unitario según lo definido en el alta;
- el usuario puede ajustar cantidad, gasto y valor unitario antes de
  confirmar la compra.

Reglas:

- Se crea **un egreso por cada insumo** de la compra.
- El monto total de la compra debe coincidir con la suma de los gastos por
  insumo.
- Al guardar, el **stock del insumo aumenta** en la cantidad comprada.
- Si el valor unitario informado difiere del registrado en el insumo, se
  **actualiza el precio unitario** del insumo y deja de tomarse desde
  Ajustes (`priceFromSettings = false`).
- Las compras de insumos **no se registran automáticamente** al editar stock
  manualmente en la pantalla de Insumos; el único flujo automático de
  stock + egreso es la compra desde Billetera.

En el formulario, por cada línea se muestra en vivo la diferencia:

```text
diferencia = gasto − cantidad × valor unitario
```

- Negativa → ahorro respecto al precio de lista.
- Positiva → sobrepago respecto al precio de lista.
- Cero → precio de lista (o precio editado que coincide con lo pagado).

Los registros de compra quedan vinculados al insumo (`referenceId`).

#### 25.1.2.1 Atomicidad de compras múltiples

Una compra puede incluir **varios insumos en una sola operación**. En ese
caso:

1. El sistema **valida todas las líneas** antes de aplicar cambios (insumos
   existentes, cantidades, montos, coherencia con el total).
2. Si alguna línea falla la validación, **no se registra ningún egreso ni
   se modifica ningún stock**.
3. Si la validación es correcta, se aplican **en un único paso** todos los
   egresos y todos los incrementos de stock.
4. Tras persistir, se emite **una sola notificación** de disponibilidad de
   insumos (para tareas bloqueadas), no una por línea.

Regla operativa:

```text
compra con N insumos = todo o nada
```

Si falla la línea 2 de 3, la línea 1 **no** debe quedar registrada ni con
stock actualizado.

#### 25.1.3 Categorías de movimiento (modelo de datos)

El sistema modela categorías adicionales (`supply_purchase`, `withdrawal`,
`salary`, `transport`, `payment`, `loan`, `other`). En la implementación
actual de la UI se utilizan explícitamente:

- `supply_purchase` — compra de insumos;
- `other` — movimientos simples (ingreso/egreso);
- `payment` — pago entregado a una persona (botón **Pagar**);
- `loan` — préstamo entregado a una persona (botón **Prestar**).

#### 25.1.4 Pago y préstamo a persona

Desde la pantalla Billetera, los botones **Pagar** y **Prestar** abren
formularios dedicados con:

- fecha (misma regla que §25.1.1);
- persona destinataria (autocompletado con nombres usados antes en pagos o
  préstamos);
- monto.

Ambos registran un **egreso** que descuenta del saldo disponible:

- **Pagar** → categoría `payment`, descripción «Pago a {persona}».
- **Prestar** → categoría `loan`, descripción «Préstamo a {persona}».

En la tabla de registros, la columna **Nombre** muestra la persona y
**Movimiento** indica «Pago» o «Préstamo».

Debajo de los registros, la tabla **Deudores** lista cada persona con saldo
pendiente de préstamo (`préstamos − devoluciones`). Solo aparecen quienes
deben un monto mayor a cero. Cada fila incluye el botón **Devolver**, que
abre un formulario con fecha y monto (parcial o total). La devolución:

- se registra como ingreso en billetera (`loan_repayment`);
- reduce la deuda de esa persona;
- aparece en la tabla de registros como movimiento «Devolución».

---

### 25.2 Dashboard

Además de las métricas de pedidos y producción, el Dashboard muestra:

- **Disponible en cuenta** — saldo de billetera (§25.1).
- **Ingresos del mes** — ventas del mes calendario actual (§25.3).
- **Tendencia mensual** — últimos 6 meses: cantidad de pedidos creados e
  ingresos por ventas en cada mes.
- **Pedidos recientes** — hasta 5 pedidos activos (excluye entregados,
  terminados y cancelados).
- **Insumos con stock bajo** — cantidad de insumos cuya cantidad es menor o
  igual al stock mínimo.
- **Deuda de clientes** — saldo impago (`total − pagos`) de los pedidos
  entregados, agrupado por cliente.
- **Pedidos vencidos** — pedidos no entregados ni cancelados cuya fecha de
  entrega ya pasó.

El acceso a Billetera está disponible desde el menú lateral y desde la
tarjeta de saldo en el Dashboard.

---

### 25.3 Ventas — implementación actual

Pantalla **Ventas** (`/ventas`) con:

- listado de operaciones del **mes calendario actual**;
- alta y edición de **ventas de mostrador**;
- exportación de **reporte mensual en PDF**.

#### 25.3.1 Fuentes de ingreso

```text
Ingreso total (billetera y acumulado histórico de ventas) =
    ventas de mostrador
  + pedidos en estado ENTREGADO
```

- **Mostrador:** ventas registradas en la pantalla Ventas → Nueva venta.
  Cliente mostrado como «Mostrador». Son editables y eliminables.
- **Pedidos:** solo los pedidos **entregados** cuentan como venta. La fecha
  de venta es la de la **última entrega** registrada (no la fecha pactada
  del pedido).

Los pedidos en cualquier otro estado **no** suman ingresos ni aparecen en
el listado mensual de ventas.

#### 25.3.2 Economía por operación

Por cada venta (mostrador o pedido entregado) se calculan:

```text
costo  = Σ (costo unitario del ítem × cantidad)
ganancia = total cobrado − costo
```

El costo unitario se resuelve con la calculadora de costos vigente al
momento de la consulta (insumos, ajustes, tipo de producto/servicio).

#### 25.3.3 Balance por área (vista de ventas)

La pantalla de Ventas muestra desglose por **área de ganancia**:

- Impresión 3D
- Estampado
- Diseño gráfico
- Modelado 3D

Para cada área: ingresos, costos y ganancia del mes, separados entre
**mostrador** y **pedidos**.

Reglas de asignación implementadas:

- Productos tipo **estampado** → área Estampado.
- Resto de productos con `productId` → área Impresión 3D.
- Ítems de servicio → área según `serviceType` del ítem.
- Servicios de diseño (diseño gráfico / modelado) computan costo con
  multiplicador de cantidad = 1 (no por unidades del ítem).

El balance por área descuenta las comisiones de los medios de pago y
muestra bruto, comisión y neto (área ejecutiva, 2026-12-13, por delegación de Isaías).

> **Nota:** Este desglose es **informativo para ventas del mes**. No
> implementa el libro de movimientos `DEVENGADO` / `DISPONIBLE`, retiros,
> préstamos ni balance «Deudas y préstamos» descritos en §21.

#### 25.3.4 Reporte mensual PDF

El botón de exportación genera un PDF con:

1. Balance del mes (ingresos, costos, ganancia).
2. Balance por área.
3. Detalle por área y producto/servicio (cantidad, costo, ganancia, total).

Solo incluye operaciones del mes calendario en curso.

#### 25.3.5 Descuentos

Ventas de mostrador, pedidos y presupuestos admiten **un solo tipo** de
descuento por operación:

- porcentaje (0–99 %), **o**
- monto fijo en pesos, menor al subtotal.

No se permiten ambos simultáneamente. El total se calcula sobre el subtotal
de ítems. El formulario clampea al rango válido (§16.1).

#### 25.3.6 Venta de mostrador y stock

Al crear, editar o eliminar una venta de mostrador, el stock del producto
publicado se descuenta o revierte automáticamente según los ítems del
carrito. La venta no puede superar el disponible (stock − reservado), que
calcula el servidor, no la pantalla (área ejecutiva, 2026-12-13, por delegación de Isaías).

---

### 25.4 Presupuestos — implementación actual

Pantalla **Presupuestos** (`/presupuestos`) con listado y detalle.

Estados implementados (alineados con §5):

```text
borrador → enviado → aceptado | rechazado | cancelado
```

Reglas codificadas:

- Un presupuesto **cerrado** (aceptado, rechazado o cancelado) no se puede
  editar ni cambiar de estado, con una excepción: uno **rechazado** puede
  volver a borrador; uno **cancelado**, no (área ejecutiva, 2026-12-13, por delegación de Isaías).
- El estado se cambia tocando su etiqueta, en el listado y en el detalle
  (Isaías, 2026-12-27). Aceptar y cancelar piden confirmación.
- Un presupuesto **aceptado** no se puede eliminar.
- Desde un presupuesto **aceptado** se puede generar **un pedido** (si aún
  no tiene uno vinculado).
- El pedido generado hereda ítems, descuento y cliente del presupuesto.
- La fecha de entrega pactada del pedido generado se fija a **7 días** desde
  la conversión.
- El presupuesto puede crearse sin cliente (nombre «Sin cliente»); **Crear /
  Enviar** exige cliente (el borrador no).
- Cotización de líneas FDM/resina, precio manual, armado y fecha: ver §5.1.
- El formulario solo tiene «Agregar producto». No hay «Agregar insumo» ni
  «Agregar servicio», ni insumos dentro de la línea de Impresión 3D (§5.1).
- Presupuesto manual 3D: selector Filamento / Resina (`printProcess` +
  `resinType` persistidos).
- Cada línea puede persistir `unitPriceManual` y un snapshot de `unitCost`
  (costo al cotizar). Al reabrir se respetan para margen y precio manual; el
  costo solo se recalcula si el usuario cambia inputs de cotización (gramos,
  etc.), y en ese caso el precio manual se mantiene.
- Descripción del presupuesto: máximo 1.000 caracteres.

La conversión presupuesto → pedido **copia los ítems**; la creación
automática de productos de catálogo no publicados al aceptar queda sujeta
a lo definido en §5 (comportamiento de producto al aceptar).

---

### 25.5 Insumos — implementación ampliada

Pantalla **Insumos** (`/insumos`).

#### 25.5.1 Categorías

**Categorías del insumo:** FDM, Resina, Estampado, General.

La categoría es la **única clasificación** del insumo. No existe un campo
«tipo» separado en el modelo ni en el formulario.

| Categoría  | Campos relevantes |
|------------|-------------------|
| FDM        | tipo de filamento, marca, color |
| Resina     | tipo de resina, marca, color (alcohol: categoría Resina sin tipo de resina) |
| Estampado  | precio manual; puede requerir color |
| General    | precio manual |

Filamento y resina requieren marca desde Ajustes; FDM, Resina y Estampado
pueden requerir color del catálogo.

#### 25.5.2 Unidad de medida

Cada insumo tiene una **unidad de medida** configurable: unidad, kg, g, L,
ml, m, cm, hoja, rollo.

Al cambiar la categoría se sugiere una unidad por defecto (ej. FDM → kg,
Resina → L). El usuario puede elegir otra.

Stock, stock mínimo y precio unitario se expresan en esa unidad.

#### 25.5.3 Precio desde Ajustes

Filamentos y resinas pueden tomar el **precio unitario desde las listas de
Ajustes** (por tipo de material y marca). En ese caso:

- el precio en el formulario de insumo es de solo lectura;
- la unidad se alinea a kg (filamento) o L (resina);
- si el precio se modifica manualmente o por una compra en Billetera, pasa a
  precio manual.

#### 25.5.4 Stock bajo

Un insumo está en stock bajo cuando `cantidad ≤ stock mínimo`. El Dashboard
cuenta cuántos insumos cumplen esa condición.

#### 25.5.4b Proveedores, bobinas, movimientos y reposición

**Proveedores** (`/api/suppliers`): lista con `name` (único, case-insensitive),
`leadTimeBusinessDays` (0..60, default 3), `contact` y `notes` opcionales.
Cada insumo puede vincularse con `supplierId`; el texto libre `supplier` se
mantiene sincronizado con el nombre del proveedor por compatibilidad. Al
cargar el store, textos distintos de `Supply.supplier` sin `supplierId` se
migran a proveedores (demora 3) de forma idempotente. No se borra un
proveedor si hay insumos que lo usan.

**Bobinas abiertas** (`/api/spools`): solo se registran bobinas abiertas; el
resto del stock del insumo es «cerrado». Cada bobina tiene código correlativo
global (`B-01`, `B-02`…, nunca se reutiliza), `supplyId`, gramos iniciales/
remanentes y ubicación `{ kind: 'printer', printerId, slot 1..4 }` o
`{ kind: 'shelf', text }`. Abrir valida que haya stock cerrado suficiente.
Una ranura de impresora solo puede tener una bobina abierta. Ajustar
(pesada real) registra movimiento `adjust` y mueve el stock del supply.
Terminar (`POST /spools/:id/finish`) cierra la bobina; si quedaba remanente,
se descuenta del supply como descarte (`adjust` negativo). No se puede bajar
el stock del supply por debajo de lo que hay en bobinas abiertas.

**AMS:** el color de cada ranura de impresora sale de la bobina abierta
ubicada ahí (`supply.colorId`). Sin bobina, la ranura está vacía. El campo
`amsSlots` del perfil queda sin uso operativo; la cola deriva las ranuras
de las bobinas.

**Movimientos de stock** (`supplyMovements`): todo cambio de
`Supply.quantity` pasa por `applyStockChange` con reason
`task` | `failure` | `purchase` | `purchase_revert` | `adjust` |
`spool_finish`. Al terminar una tarea, el descuento de filamento reparte
gramos por bobina (impresora primero, luego menor remanente); lo que no
cubran bobinas sale del stock cerrado. Las fallas se registran aparte
(`failure`). La tarea guarda `consumedSpools`.

**Reposición sugerida** (`GET /supplies/reorder`): por insumo con consumo o
stock bajo. `weeklyConsumption` = consumo `task`+`failure` de 28 días ×7/28.
`coversDays` = stock / consumo diario. `orderBy` = hoy + coversDays − demora
en días hábiles (lun–vie, TZ AR). Status: `urgent` (orderBy ≤ hoy+7),
`soon` (≤ 30 días), `ok` («sin apuro»). `suggestedQuantity` = consumo diario
× (demora hábil en corridos + 14 días de colchón) − stock, redondeado hacia
arriba a múltiplos de `spoolGrams` si es filamento. `insufficientData` si no
hay movimientos de consumo en 28 días o el primer consumo del insumo tiene
menos de 7 días. `GET /suppliers/:id/order-draft` arma el texto copiable
para pedir al proveedor. Alertas: `GET /spools/alerts` (bobina corta ante
la próxima tarea + filas urgent de reposición).

#### 25.5.5 Catálogo único

La regla de negocio está en §9.1 y §9.2: filamento y resina son materiales.
El insumo es lo que se agrega al armar un producto y no es filamento ni
resina. En el material la marca es obligatoria; en el insumo es opcional.

El código todavía no separa las dos cosas de esa forma. No hay pantalla ni
tabla de materiales. La pantalla operativa usa el catálogo de insumos
(`/api/supplies`), filamento y resina incluidos. La marca es una tabla
(`brands`): nombre y tipos de material que ofrece. Filamento y resina
exigen una marca de ese tipo. En estampado y general la marca es opcional.

#### 25.5.6 Sincronización de stock en la interfaz

El catálogo de insumos se mantiene en un **store centralizado** (NgRx) en
el frontend. Todas las pantallas que consumen insumos se suscriben a ese
store (`watchSupplies`), no a lecturas aisladas que quedan obsoletas.

Comportamiento implementado:

- **Carga inicial:** al abrir una pantalla que necesita insumos, el store
  carga el listado completo desde la API si aún no estaba cargado.
- **Refresh global:** el layout principal escucha eventos de sincronización
  en tiempo real del scope `supplies` y dispara un refresh del store. Todas
  las pantallas abiertas reciben el stock actualizado sin recargar la página.
- **Compra desde Billetera:** tras guardar una compra, la pantalla de
  Billetera fuerza además un refresh explícito del store de insumos.
- **Alta, edición o eliminación en Insumos:** el store se actualiza con la
  respuesta del API (`upsert` / `remove`); no requiere refetch completo.
- **Formularios de producto y Ajustes:** filamentos, resinas, insumos de
  estampado, componentes y selectores de insumo en Valores generales usan
  la misma suscripción persistente; ven cambios de stock y precio cuando el
  store se refresca.

- **«Actualizar datos»** (pedido por Isaías, 2027-01-01): el formulario de
  producto tiene un botón que vuelve a traer insumos, colores, talles,
  categorías y productos sin tocar lo ya cargado. Si falla, avisa y conserva
  todo.
- **Reintento:** si la carga de insumos falla por red o servidor, se reintenta
  dos veces antes de avisar.

El refresh siempre trae el **listado completo** de insumos (sin filtros en
API) para no vaciar el store con subconjuntos parciales.

---

### 25.6 Productos — tipos implementados

Los productos del catálogo se clasifican en:

```text
fdm | resina | estampado | combo
```

- **FDM / Resina:** impresión 3D. El costo sale de la cantidad y del tipo de
  material, más máquina, mano de obra y margen de error (§3). FDM usa
  gramos; la resina usa mililitros y convierte a litros (ml ÷ 1000). El
  precio de venta es ese costo con el margen de Impresión 3D, salvo un
  precio sugerido; ni la mano de obra ni el margen de error llevan margen
  (§16.1.1). Sin cantidad, sin tipo o con costo 0 el API rechaza el
  alta o la edición.
- **Estampado:** insumos de estampado, ciclos de prensa, impresiones. El
  costo de los impresos (papel) entra al material. Los insumos se suman
  aparte a costo × 2 más su margen de error (§16.3).
- **Combo:** producto compuesto por otros productos (piezas); el stock
  disponible puede derivar del ensamblaje de piezas.

Campo **publicado** (`published`): controla visibilidad en venta directa
y listados públicos. El API puede incluir no publicados con parámetro
`all=true`.

Productos pueden tener **componentes** (otros productos del catálogo) para
ensamblaje y recálculo de costo/precio de combos.

---

### 25.7 Cola de tareas (print jobs)

La pantalla **Cola** (`/cola`) gestiona las tareas de producción y servicio
vinculadas a pedidos.

Estados de tarea en código:

```text
por_hacer → en_proceso → en_revision → terminado
           ↘ bloqueado ↗
           → cancelado
```

Tipos de tarea:

```text
PREPARE_ORDER | PRODUCTION | SERVICE | INTERNAL
```

Comportamiento implementado relevante:

- Las tareas se **sincronizan automáticamente** al crear o modificar
  pedidos.
- Pedido **entregado** → tareas archivadas (salen del tablero activo).
- Pedido **cancelado** → tareas abiertas pasan a canceladas; terminadas se
  conservan.
- Tarea **bloqueada** por falta de insumos: notificación al reponer stock,
  pero **no se desbloquea sola**. La mueven el responsable o un
  administrador (§12.2). Si sigue faltando material, se puede reemplazar
  cada faltante por un insumo con stock de la misma categoría; el cambio
  vale solo para esa tarea (§9.1). Bloqueo manual exige motivo; al salir,
  el chequeo de insumos solo aplica si el motivo era «Insumos insuficientes».
- Si un insumo **está en stock 0**, se bloquean las tareas en **Por hacer**
  o **En progreso** que lo necesitan, con el motivo «Insumos insuficientes».
  Pasa al cargar la app (cuando el store trae los insumos) y al guardar un
  stock en 0. Las que están en revisión o terminadas no se analizan.
- El formulario de pedido elige **Responsable** entre los usuarios
  existentes. Por defecto es quien está cargando el pedido, y ese usuario
  queda en las tareas. Si se fija el responsable en la tarea, el sync del
  pedido ya no lo pisa.
- Prioridad manual Alta / Normal; notas; horas reales (auto al terminar);
  registro de fallas + reimpresión; descuento de insumos al terminar
  (requerido + fallas, una sola vez, sin reposición al reabrir).
- El estado del pedido se **recalcula** a partir de tareas y entregas
  (prioridad de entregado / parcial / progreso según tareas). Incluye
  reimpresiones abiertas: el pedido no pasa a terminado hasta cerrarlas.

La reserva de stock al preparar pedido, entregas parciales y cantidades
(`reservedQuantity`, `deliveredQuantity`, etc.) están implementadas en
pedidos y tareas conforme a §9–§15.

#### Cola por impresora

Vista de producción que ordena las tareas FDM de impresión 3D por
**perfil de máquina** (`MachineProfile` con `role=print`,
`queueEnabled=true`, productType FDM). Cada impresora (ej. «A1 #1») es un
perfil con jornada propia.

**AMS / ranuras:** la respuesta de `GET /print-jobs/printer-queue` incluye
por impresora las ranuras derivadas de bobinas abiertas
(`{ slot, spoolId, code, color {id,name,hex}, remainingGrams }` ×4). El
campo histórico `amsSlots` del perfil **no** es la fuente operativa.

**Qué entra**

- `type === impresion_3d`, producto FDM (por `productId` → `Product.type`).
- `taskType` PRODUCTION o INTERNAL (esta última solo con producto).
- Las tareas internas no entran a la cola de impresoras (aunque su área sea Impresión 3D): se muestran en Otras áreas como Interna. Solo entran tareas de producción de pedidos con producto o línea FDM.
- Excluye impresión de diseño en papel (`isDesignPrintConfigured`).
- No archivadas, activas en el tablero (`active`), visibles en cola.
- Estados: `por_hacer`, `en_proceso`, `bloqueado`.
- `en_revision`, `terminado` y `cancelado` **no** están en la cola
  (liberan la impresora). Resina y demás áreas van a «Otras áreas».

**Asignación y orden**

- `printerId` apunta a un perfil con `queueEnabled`. Si es null, o el
  perfil ya no existe / no tiene cola → «sin asignar».
- Orden **manual** (`queuePosition`). Dentro de cada impresora: primero
  la `en_proceso` (si hay más de una, por `startedAt`); luego
  `queuePosition` asc; desempate `dueDate` asc y `priority`.
- Al asignar sin posición, la tarea va al final (`max+1`). Reordenar =
  mover a una posición y renumerar `0..n-1`.
- `printerId: 'auto'` elige la impresora con menor `busyUntil` (libre
  gana; desempate por nombre).
- Permisos: admin o responsable de la tarea (`assertActorCanMove`), igual
  que al mover estado. No se reescribe el campo `machine` del PrintJob
  (sigue sincronizándose desde el pedido).

**Agenda / jornada**

- Zona horaria America/Argentina/Buenos_Aires (UTC−3 fijo; sin DST).
- Jornada: en `workWeekdays` (default lun–sáb), desde `workStartHour`
  (default 08:00) durante `workHoursPerDay` (default 16; puede cruzar
  medianoche). Fuera de esa ventana la impresora no consume horas.
- Si una tarea no termina en lo que queda del día, **se parte**: usa el
  resto de la jornada y sigue el próximo día laborable desde
  `workStartHour`.
- Duración = `estimatedHours` (horas enteras).
- `en_proceso` con `startedAt`: horas trabajadas = horas de jornada entre
  `startedAt` y ahora; `progress` y restante; el start mostrado es
  `startedAt`.
- Tareas **bloqueadas**: ocupan lugar en la cola con `blocked=true` pero
  **no consumen** horas (sin start/end).
- Feriados: se ignoran en esta fase.
- Costeo de productos con varios perfiles print FDM: si el producto tiene
  impresora preferida válida, usa ese perfil; si no, el marcado
  `costBase`; si ninguno, el primero. Al guardar, solo uno queda con
  `costBase=true` por productType.

Endpoints: `GET /print-jobs/printer-queue`, `GET /print-jobs/delivery-estimate`,
`GET /print-jobs/capacity`, `PATCH /print-jobs/:id/assignment`,
`GET /print-jobs/failure-stats`, `GET /print-jobs/:id/consumption`,
`POST /print-jobs/:id/failures`.

Una reimpresión por falla se inserta en la cola de la misma impresora
**justo después** de la tarea original (misma entrega y responsable).

---

### 25.8 Retención de pedidos

Los pedidos entregados o cancelados **no se eliminan**. Junto con sus tareas
forman parte del historial operativo (§13.5, §13.6). La purga automática a
un mes que existía antes fue retirada del código.

---

### 25.9 Sincronización de precios de productos

Servicio de **pricing sync** recalcula precios y costos de productos cuando:

- cambian ajustes generales o precios de insumos;
- se guarda un producto cuyo precio cambió;
- se actualizan componentes de combos.

En pedidos **no entregados ni cancelados**, si cambia el precio vigente de
un producto del catálogo, se registra entrada en el **historial de precios
del pedido** (`priceHistory`) sin alterar el total acordado con el cliente,
en línea con §17–§19.

Triggers registrados: `settings`, `supply_price`, `product_update`.

---

### 25.10 Ajustes generales (configuración)

Sección **Ajustes** con subpáginas:

| Ruta | Contenido |
|------|-----------|
| Valores generales | Mano de obra, márgenes de error, electricidad, etc. |
| Filamento | Catálogo de tipos + precios por kg según tipo y marca |
| Resina | Catálogo de tipos + precios por litro según tipo y marca |
| Colores | Catálogo de colores (hex, nombre) |
| Impresos | Papeles / impresos para estampado (tipo, costo) |
| Ganancias | Márgenes de ganancia por servicio |

Márgenes predeterminados implementados (%):

```text
Impresión 3D:  40 %
Diseño gráfico: 50 %
Modelado 3D:   50 %
Estampado:     35 %
```

Los márgenes se usan al calcular precio de venta a partir del costo /
importe del área. Rango permitido al guardar: 0–999 %.

Al salir de Ajustes con cambios sin guardar se avisa, igual que en
Integraciones (área ejecutiva, 2026-12-13, por delegación de Isaías).

Perfiles de **máquina** (impresión, lavado, curado, prensa) intervienen en
el cálculo de overhead energético y de máquina por tipo de producto.

---

### 25.11 Autenticación y sincronización

- Acceso protegido por **login**; rutas internas requieren sesión activa.
- **Sincronización en tiempo real** (confirmado por Isaías el 2026-11-21):
  Odell suele estar abierto en varios lugares a la vez, y un cambio hecho en
  uno tiene que verse **al instante** en los demás, sin recargar.
  - Viene **activada por defecto** en todos los dispositivos. El interruptor
    «Sincronizar en tiempo real» (Más) la apaga solo en ese dispositivo.
  - El servidor avisa cada cambio por una conexión abierta (SSE,
    `GET /api/events/stream`) y las pantallas recargan solo lo afectado
    (dashboard, insumos, pedidos, etc.).
  - Si la conexión se corta, la app se reconecta sola y recupera lo que se
    perdió con la consulta `GET /api/events/poll`, que queda de respaldo.
  - Si pasan 60 s sin señal del servidor, la conexión se da por muerta y se
    abre otra. Si el servidor se reinició y perdió avisos, las pantallas
    abiertas recargan sus datos.
  - El formulario de producto también recibe los cambios de Ajustes, categorías
    y productos hechos en otra ventana, sin perder lo cargado.

Al registrar una **compra de insumos** desde Billetera, el backend emite
eventos de realtime con scopes `dashboard`, `supplies` y `print-jobs`, de
modo que el saldo disponible, el stock de insumos y las tareas bloqueadas
por falta de material puedan actualizarse en las pantallas abiertas (ver
§25.1.2.1 y §25.5.6).

---

### 25.12 Persistencia

Con **MySQL** configurado (`DATABASE_URL`), el estado se persiste en base
de datos (productos, pedidos, insumos, ventas, egresos de billetera,
presupuestos, ajustes, etc.).

Sin base de datos, el backend opera en **memoria** con datos de seed (no
persisten entre reinicios).

El timeout de las llamadas a la base es más alto y, cuando un guardado
falla, la pantalla avisa (área ejecutiva, 2026-12-13, por delegación de Isaías).

---

### 25.13 Brecha respecto a reglas objetivo ya documentadas

La sección **20 (Pagos)** está implementada en parte: los pedidos registran
pagos y señas (sin superar el saldo pendiente y nunca en un pedido
cancelado), y el Dashboard lista la deuda de clientes por pedidos entregados
con saldo impago. La sección **21 (Ventas y balances)** —libro `DEVENGADO` /
`DISPONIBLE` por área, retiros y saldo deudor central— **no está
implementada**; lo que existe hoy es la billetera operativa (§25.1) y el
reporte de ventas por área (§25.3.3).

Insumos en el precio (§3, §5.1, §9.1, §10, §16.3), confirmados el
2026-11-03, no están implementados. El estampado guarda insumos en el
producto y en la línea, pero el margen del área se les aplica. Impresión 3D
no tiene esa lista. No existen la línea propia de insumo, el servicio de un
tercero ni los botones «Agregar insumo» y «Agregar servicio».

Otras reglas objetivo (§10 modificación/clonación de pedidos, §22 roles
dinámicos, recotización bloqueante, etc.) pueden estar **parcialmente**
implementadas o pendientes; este anexo no las modifica — solo registra lo
que el código expone hoy y que no figuraba antes en el documento.


### 25.14 Calendario y formularios

Decidido (área ejecutiva, 2026-12-13, por delegación de Isaías).

- Repetición mensual de un día 29–31: en los meses más cortos cae el último
  día del mes.
- Completar un recordatorio repetido completa solo esa fecha.
- Esc o tocar afuera de un formulario piden confirmación solo si tiene
  cambios sin guardar; el criterio es el mismo en todos los formularios.

---

## 26. Ferias

Confirmado por Isaías el 2026-11-17 (diseño v4). Una feria es un día de venta
en un puesto, con su caja y sus gastos.

### 26.1 Ciclo de vida

- Estados: `planned` (planificada) → `open` (abierta) → `closed` (cerrada).
  Una feria se crea planificada con nombre y fecha, y puede vincularse a un
  evento del calendario (tipo de vínculo `feria`) y marcarse como recurrente.
- Se abre una sola vez, indicando el **fondo inicial** (efectivo con el que
  arranca la caja). El fondo inicial no genera movimientos en la Billetera.
- Una feria **cerrada queda cerrada**: no se reabre, no se le crean ventas, no
  se editan ni borran sus ventas y no se cargan gastos.
- Se puede borrar solo si no tiene ventas ni gastos (ni movimientos de cierre).
- Abrir una feria de otro mes, o abrir la caja de una feria que no es de hoy,
  se permite con confirmación (área ejecutiva, 2026-12-13, por delegación de Isaías).
- Las ferias aparecen en el Calendario, solo lectura (área ejecutiva, 2026-12-13, por delegación de Isaías).

### 26.2 Ventas de feria

- Una venta de feria es una venta de mostrador normal (§7, §25.3) con la feria
  asociada. Aparece en Ventas con origen «Feria <nombre>» en lugar de
  «Mostrador», descuenta stock como cualquier venta de mostrador y entra a la
  Billetera al cobrarse, en la cuenta de su medio de pago (§20, §25.1):
  efectivo → Caja, Mercado Pago → Mercado Pago, transferencia → Banco.
- Solo se pueden cargar ventas en una feria **abierta**.
- Vender por encima del stock sigue la regla de ventas de mostrador (sin
  cambios).

### 26.3 Gastos de feria

- Stand, transporte, etc. Se cargan mientras la feria no esté cerrada (planificada
  o abierta) como egresos de la Billetera, con la categoría «Stand / feria».
  Cuenta Caja por defecto, con opción de elegir otra.
- Los gastos de la feria son sus egresos no anulados.

### 26.4 Cierre de caja

- Efectivo esperado = fondo inicial + ventas en efectivo de la feria − gastos
  pagados con la caja de la feria; el cierre muestra esos gastos (área ejecutiva, 2026-12-13, por delegación de Isaías).
- Se carga el efectivo contado; diferencia = contado − esperado.
- El cierre **no mueve el dinero de las ventas** (ya entró al cobrarse). Solo
  registra la diferencia como movimiento en Caja efectivo (ingreso si sobra,
  egreso si falta) y marca la feria cerrada.
- Si hay diferencia, el motivo es obligatorio. Sin diferencia no se crea
  ningún movimiento.

### 26.5 Resultado

- Resultado = vendido − costo de los productos vendidos − gastos. El costo se
  calcula igual que en Ventas (por línea, costo unitario × cantidad).
- La diferencia de caja **no cuenta como gasto**, pero se informa junto al
  cierre.

### 26.6 Qué llevar

- Para una feria con un nombre dado se toman las **últimas 3 ferias cerradas
  con el mismo nombre** (sin distinguir mayúsculas; si hay menos, las que haya).
- Promedio por producto = unidades vendidas ÷ cantidad de ferias consideradas
  (una feria donde no se vendió cuenta como 0).
- Llevar = máximo entre `ceil(promedio × 1,2)` y `ceil(promedio) + 1`, para
  promedio > 0.
- A imprimir = máximo entre 0 y (llevar − stock actual).

## 27. Packaging

Decidido por Isaías el 2026-11-19.

### 27.1 Qué es

- El packaging (cajas, bolsas, papel, stickers, etc.) es un **insumo de
  categoría «Packaging»**, con stock, unidad y precio manual como General.
- Se carga **por producto**, en una sección «Packaging» debajo de «Insumos»
  en el formulario de producto, y **por línea** en pedidos y presupuestos,
  con la misma forma que los insumos. Es **opcional** en todos los casos.
- Los selectores no se mezclan: en «Insumos» no aparecen los de Packaging y
  en «Packaging» solo aparecen esos.

### 27.2 Costo y precio

- Costo: el valor del packaging (cantidad × precio unitario) entra al costo
  del producto.
- Precio: suma **costo del packaging × 1,25**. No lleva margen de error ni el
  × 2 de los insumos (§16). Con precio fijo no se suma (§16.1.1).

### 27.3 Pedidos y presupuestos

- La línea de catálogo trae el packaging del producto y se puede quitar,
  cambiar o agregar en la línea, igual que los insumos.

### 27.4 Combos

- El combo lleva su propio packaging, con la regla de §27.2.
- Tilde «Sumar el packaging de las piezas», **apagado por defecto**: si está
  prendido, suma además el packaging de cada pieza × su cantidad.

### 27.5 Stock

- El packaging descuenta stock **al entregar** el pedido (no al terminar la
  tarea de producción).
- La **venta de mostrador no descuenta** packaging (Isaías, 2026-11-19).
- Si se devuelve una venta, el packaging **no vuelve solo** al stock: se
  ajusta a mano en Insumos.

---

## 28. Automatización: Meta y agentes

Confirmado por Isaías el 2026-11-18 (diseño v7: V7Agentes, V7AgenteWhatsApp,
V6Integraciones). Los chats en sí (conversaciones, mensajes, pantalla Chats)
son la sección Chats (v7). Tokens y llaves nunca en el repo: van en variables de entorno.

### 28.1 Conexión con Meta

- Canales: WhatsApp Business (Cloud API), Instagram Direct y Messenger. Los
  mensajes entrantes llegan por webhook y se guardan como mensajes de Chats
  (sección Chats); los salientes se mandan desde Chats.
- La cuenta de Meta Business (portfolio, app, número verificado, Instagram
  profesional vinculado a la página) la crea y la conecta Isaías. Mientras
  tanto se desarrolla contra el número de prueba de Meta.
- (2026-11-18) La verificación del negocio ante Meta se hace a nombre de
  Lorena, titular del monotributo.
- (2026-11-19) El número de WhatsApp de Odell (+54 223 677-3255) pasa de la
  app WhatsApp Business del celular a Cloud API: se atiende solo desde Odell.
  Portfolio de Meta: ISA 3D. Los avisos a Isaías llegan a su celular personal
  (`ALERTS_WHATSAPP_TO`, solo en Heroku).
- Ventana de 24 h: fuera de las 24 h desde el último mensaje del cliente,
  por WhatsApp solo se pueden mandar plantillas aprobadas por Meta.

### 28.2 Plantillas de WhatsApp

- Se arranca con 4: «Presupuesto enviado», «Diseño para aprobar», «Tu pedido
  está listo» y «Recordatorio de saldo».
- Ninguna sale sola: Isaías elige cuándo mandarla, con un botón en el chat o
  en el pedido.

### 28.3 Agente de atención

- Corre en el backend de Odell con la API de Claude, modelo Sonnet. Tope de
  gasto de USD 20 por mes: al llegar al tope el agente se pausa solo y avisa
  a Isaías; los chats siguen llegando para responder a mano.
- Responde en los 3 canales, a toda hora. Si Isaías escribe en un chat, el
  agente deja de responder en ese chat hasta que Isaías lo reactive.
- **Resuelve solo** todo lo que pueda calcular con productos del catálogo:
  precio, stock, fecha de entrega, presupuesto y pedido.
  - Precio: solo las reglas de Odell (lista; mayorista si el cliente ya es
    revendedor y llega a la compra mínima, §10, §16.4). Nunca ofrece ni acepta
    descuentos aparte.
  - Fecha de entrega: si hay stock, la de entrega normal; si hay que
    producir, la fecha que calcula la cola más un margen de días configurable
    en Ajustes.
  - Cuando el cliente confirma, crea el pedido marcado «creado por el agente».
    **No registra pagos ni señas**: los carga Isaías.
- **Deriva a Isaías**: pedidos personalizados (fuera del catálogo), reclamos,
  pedidos de descuento o regateo, y todo lo que no pueda calcular (también si
  la fecha no llega a la que pide el cliente). Al derivar: le dice al cliente
  que lo consulta y le responde, marca el chat «Te derivó», deja un borrador
  de respuesta y le manda un WhatsApp a Isaías al instante. Después no
  responde más en ese chat hasta que Isaías lo reactive.
- Cliente nuevo: mientras solo consulta, el chat queda sin vincular. Al crear
  un presupuesto o pedido se crea el cliente como Particular con origen = el
  canal (WhatsApp, Instagram o Messenger). Antes busca uno existente por
  teléfono o por usuario del canal.
- (2026-11-19) Fecha de entrega con stock: hoy + N días, configurable en
  Ajustes del agente (arranca en 1). Sin stock: fecha de la cola + margen de
  días **hábiles** (arranca en 2).
- (2026-11-19) El presupuesto que arma el agente queda Enviado al mandarlo;
  cuando el cliente confirma, pasa a Aceptado y el pedido se crea desde él.
- (2026-11-19) En Instagram y Messenger el agente pide nombre y teléfono antes
  de crear presupuesto o pedido. «Messenger» se suma como origen de cliente y
  canal de venta.
- (2026-11-19) Si el cliente dice que pagó o manda un comprobante, el agente
  deriva a Isaías.
- (2026-11-19) El agente arranca apagado: Isaías lo prende en Ajustes.

### 28.4 Llaves de acceso y servidor MCP

- Cada agente o integración usa su propia llave, con permisos limitados;
  se puede revocar en cualquier momento. La API no responde sin login o llave.
- Servidor MCP de Odell con `consultar_stock`, `cotizar_producto` y
  `ver_cola` (solo lectura) y `crear_presupuesto` y `registrar_pago`, que
  piden la aprobación de Isaías antes de tener efecto (el presupuesto queda en
  borrador; el pago no se registra hasta aprobarlo). Cada herramienta se
  puede apagar.
- (2026-11-18) Aprobar un presupuesto de un agente lo deja como borrador
  normal en Presupuestos; Isaías decide cuándo enviarlo. Rechazarlo lo borra.
  Aprobar un pago lo registra; rechazarlo no toca nada.
- (2026-11-18) Cada aprobación pendiente le avisa a Isaías por WhatsApp al
  instante.
- (2026-11-18) Las llaves externas solo leen pedidos: no los crean (crear
  pedidos queda para el agente de atención, §28.3).
- (2026-11-18) Las herramientas arrancan prendidas, salvo `registrar_pago`,
  que arranca apagada.

### 28.5 Avisos automáticos

- Pedidos atrasados o que vencen mañana: todos los días a las 9:00, por
  WhatsApp a Isaías.
- Stock bajo y «pedir antes del»: se revisa cada 15 minutos de 8 a 21 h y
  avisa por WhatsApp a Isaías una sola vez por insumo hasta que se repone;
  «pedir antes del» avisa el día que vence (2026-11-18).
- Resumen de saldos por cobrar: los lunes a las 9:00, por email (Resend).
  Incluye lo mismo que el indicador del Dashboard: pedidos entregados con
  saldo (sin préstamos).
- Los avisos arrancan prendidos (2026-11-18).
- Copia de seguridad en Google Drive y «Presupuesto por vencer» al cliente:
  quedan para después.

---

## 29. Integraciones, facturación y Ventas (v6)

Decidido por Isaías el 2026-11-20. Se implementa por fases: fase 1 sin
servicios externos; después links de pago de Mercado Pago, Tiendanube y
emisión por ARCA, una rama cada una.

### 29.1 Ajustes → Integraciones
- Una sola pantalla Ajustes → Integraciones (una ruta, un ítem de menú en
  escritorio y mobile). Reúne la conexión con Meta (§28.1: webhook, canales
  WhatsApp, Instagram y Messenger con su estado, y plantillas) y las tarjetas
  de Mercado Pago, ARCA y Tiendanube.
- Tiendanube mientras no esté conectada muestra «Sin conectar»; conectada,
  la primera etapa es de solo lectura (§29.6).
- Mercado Pago guarda la **comisión que descuenta (%)**: es el valor por
  defecto que se completa al registrar un cobro con Mercado Pago (pago de
  pedido, seña, venta de mostrador y de feria). En cada cobro se puede cambiar.
- ARCA guarda el **punto de venta** y el **tope anual de la categoría** del
  monotributo.
- Los cambios de MP y ARCA se guardan con un botón; al salir con cambios sin
  guardar se pregunta.
- El número de WhatsApp y las plantillas son los de Meta (§28.1 y §28.2); no
  hay plantillas de texto propias editables.

### 29.2 Avisar por WhatsApp
- En el pedido y en el presupuesto se elige una de las plantillas de Meta
  (§28.2), se ve el mensaje armado con los datos del pedido o presupuesto y se
  **envía por Meta** (Cloud API, desde el número de Odell); el mensaje queda
  en Chats. También se puede copiar el mensaje. Cada envío o copia queda en el
  historial del pedido.
- Si el canal de WhatsApp no está conectado o el cliente no tiene teléfono, el
  botón de enviar queda deshabilitado con un aviso.
- Los demás links de contacto por wa.me (ficha del cliente) normalizan los
  teléfonos argentinos: 549 + código de área sin 0 + número sin 15.

### 29.3 Comisiones y ganancia neta
- La venta de mostrador y la de feria también registran la comisión del
  medio de pago.
- La **ganancia neta** de cada venta en Ventas = ganancia − comisiones de sus
  cobros vigentes.

### 29.4 Factura (manual hasta ARCA)
- Solo **factura C** (monotributo). Se marca a mano con su número
  (`0003-00000041`) en cualquier pedido no cancelado y en cada venta de
  mostrador o de feria (una factura por venta; las ferias no se agrupan).
- La marca se puede quitar. Un número repetido se rechaza.
- Marcar o quitar la factura queda en el historial del pedido.

### 29.5 Ventas
- Cada fila muestra canal, costo, ganancia neta, total y factura. Filtros por
  canal y «Sin facturar».
- KPIs: Vendido, Facturado (con cuántas ventas y cuánto falta facturar) y
  **facturado en los últimos 12 meses** (por fecha de factura) contra el tope
  anual cargado en Integraciones.
- «Exportar para el contador»: Excel (.xlsx) del mes elegido con fecha,
  venta, cliente, canal, total, medio de pago, comisión y factura.

### 29.6 Tiendanube
Decidido por Isaías el 2026-12-28.
- En precios manda Odell: la tienda se actualiza desde Odell.
- La tienda muestra el stock de Odell descontando lo reservado.
- Cada venta de la tienda se confirma a mano antes de entrar como pedido.
- Primera etapa: solo lectura (conectar y comparar precios, sin modificar nada
  en la tienda).
- Integraciones avisa cuántos productos de la tienda no están en Odell; el botón
  «Actualizar» los crea a todos en Odell. No modifica la tienda.
- Los traídos sin costo, gramos o material se crean igual, marcados «Falta
  completar costo» (excepción a §3).
- Los cuadros y las remeras son del área Estampado.
- Un producto puede tener **talles**, cada uno con su precio y su stock.
- **Traer talles y colores** (aprobado por Isaías el 2027-01-01): un producto de la
  tienda con variantes entra como un solo producto con características (§31). Usa
  el Talle y los colores de Ajustes y suma las opciones que falten. El precio
  general es el que más se repite; los demás van en «Otros precios». El stock entra
  por combinación; «sin límite» entra en 0. La remera lisa que usa se elige al
  completar el costo.
  - **Supuestos de implementación, a confirmar por Isaías:** no se trae, y se avisa
    por qué, si en la tienda falta alguna combinación de talle y color, si el color
    no está en Ajustes ni en la lista inicial, o si una variante no tiene precio.
- Son el mismo producto y se vinculan, no se duplican (Odell = tienda): Dragon
  articulado = Articulado Dragon; Tetriz Balancin Eco = Balance Tetris; Cubo
  Infinito = Fidget Infinito.
- En categorías manda Odell: las de la tienda se copian una sola vez y después los
  cambios van de Odell a la tienda.
- Las categorías tienen un solo nivel de subcategorías. Filtrar por una principal
  incluye sus subcategorías.
- Al copiar: un producto que ya tiene categoría en Odell no se toca. «Deco» y
  «Decoracion» quedan en «Decoración»; «Herramientas» y «Producto Prueba
  cybermonday» no se traen; los productos sin categoría en la tienda van a
  Juguetes, Juegos de mesa o Accesorios (lista en `category-cleanup.ts`).
- **Publicar desde Odell** (decidido por Isaías el 2026-12-31; termina la etapa de
  solo lectura para productos). Es producto por producto, lo hace un admin y
  siempre pide confirmación:
  - La tarjeta y el detalle muestran «Tiendanube» si el producto se ve en la
    tienda y «Tiendanube · oculto» si está pero no se ve. Sin etiqueta: no está.
  - «Publicar» muestra el que está oculto; si no está en la tienda, lo crea.
    «Despublicar» lo oculta, nunca lo borra. Ninguno cambia el «Publicado» de
    Odell (§2).
  - «Actualizar» manda **todo el producto**: nombre, descripción, fotos, precio y
    stock pisan los de la tienda. Antes muestra qué cambia.
  - El descuento del producto (§16.1.2) va como precio promocional; sin descuento
    se quita la promoción de la tienda. **Excepción** (Isaías, 2027-01-01): si la
    tienda está en oferta y el precio final ya es el de Odell, el precio tachado
    se conserva.
  - Si en Odell tiene stock 0, al crearlo o actualizarlo se pregunta cada vez si
    en la tienda queda en 0 (no se puede comprar) o sin límite (venta a pedido).
  - No se publica ni se actualiza un producto con precio $0.
  - **Talles y colores** (Isaías, 2027-01-01): se crean y se actualizan con un
    precio, una promoción y un stock por combinación.
    - El stock que se manda es el de las terminadas disponibles, nunca «para
      hacer». Si alguna está en 0 se pregunta una vez, para todas las que estén en
      0, si van en 0 o sin límite.
    - «Actualizar» agrega las combinaciones que faltan en la tienda. Las que ya no
      se venden en Odell quedan en stock 0 y se avisa: nunca se borran.
    - Una característica con una sola opción no se manda al crear. Tiendanube
      admite hasta 3 para elegir.
    - No se actualiza, y se explica por qué, si la tienda lo tiene sin talles, o
      si se elige algo en un lado que en el otro no está.
    - Si en Odell el stock no está separado por esa característica, cada opción
      lleva el total y se avisa.
    - Queda afuera: la foto de cada color.
  - **Supuestos de implementación, a confirmar por Isaías:** si en Odell faltan
    la descripción o las fotos, no se borran las de la tienda; «Actualizar» no
    cambia las categorías; al crear, una categoría que no está en la tienda no se
    crea.
- **POR DEFINIR** (no confirmado): cómo se vinculan otros productos con nombre
  distinto, y el alcance de campañas, clientes y facturación.

---

## 30. Archivo .3mf con varias placas

Decidido por Isaías el 2026-11-21.

- Al cargar un `.gcode.3mf` con más de una placa en el formulario de producto,
  se elige qué placa usar para el producto (gramos por filamento, horas, purga).
- Botón **«Generar todas las placas»**: crea un producto por placa
  («<Nombre> · placa N», FDM, **sin publicar**: no aparece en el catálogo ni
  en la venta de mostrador; solo existe como pieza) y abre el formulario de un
  **producto con piezas** (combo) con una unidad de cada placa, para revisar
  nombre, categoría, armado y precio antes de guardar. El producto final es la
  unión de todas las placas.

### 30.1. El .3mf en pedidos y presupuestos

Pedido por Isaías el 2026-12-27.

- Cada línea de Impresión 3D **a medida** (sin producto del catálogo) y con
  proceso Filamento permite cargar un `.3mf` laminado: completa filamentos,
  colores, gramos y horas por unidad. Todo se puede corregir a mano y el precio
  sigue las reglas de siempre (un precio puesto a mano no se pisa).
- Si el archivo trae varias placas, se elige **una** o **todas sumadas** en la
  misma línea.
- Si la línea ya tenía gramos u horas, pide confirmación antes de reemplazarlos.
- Si es un `.3mf` común, queda en «Adjuntos» del pedido o presupuesto (dentro
  del máximo de 10). El `.gcode.3mf` no se guarda (§30.2).
- La línea no guarda la purga aparte: los gramos del archivo ya la incluyen
  (§30.3), así entra al costo y al descuento de stock.
- Un `.3mf` sin laminar no trae gramos ni horas: avisa y no cambia la línea.

### 30.2. Qué archivos se guardan

Decidido por Isaías el 2026-12-30. Reemplaza lo que decía §30.1 sobre guardar
el archivo laminado.

- El `.gcode` (Bambu Studio lo exporta como `.gcode.3mf`) **solo se lee** para
  completar los datos y se descarta: no se guarda en productos, pedidos ni
  presupuestos.
- En impresión 3D se guardan los `.3mf`, los `.stl` y los archivos de resina.
- En estampado se guarda el PNG o el archivo de Corel. Por ahora queda general:
  no se limita a esos tipos.
- Los `.gcode.3mf` guardados antes de esta regla no se borran.

### 30.3. El .gcode de otras marcas

Pedido por Isaías el 2026-12-31.

- Productos, pedidos y presupuestos leen también el `.gcode` suelto (Snapmaker,
  Creality y otras): gramos por filamento, horas, material y color. Se descarta
  después de leerlo (§30.2).
- Los gramos son los que informa el laminador y ya incluyen la purga, tanto en la
  Snapmaker U1 como en Bambu (corregido el 2026-12-31: antes se sumaba otra
  estimación). La purga cargada a mano en un producto se sigue sumando.
- Si el archivo trae metros en vez de gramos, se calculan con la densidad del
  material y se avisa. Si falta el tiempo o la purga es dudosa, también se avisa.
- Sin datos de filamento no se cambia nada: se completa a mano.

---

## 31. Características de productos e insumos

Aprobado por Isaías el 2026-12-29 sobre el dibujo «Características».

- Una característica (Talle, Tela, Asa…) se carga una sola vez en Ajustes, con
  sus opciones en orden, y se usa en insumos, en productos o en ambos.
- Cada una indica si **se elige al vender** o **solo informa**.
- No se puede borrar una característica ni una opción en uso. Sí se les puede
  cambiar el nombre y el orden.
- **Color** y **Marca** siguen siendo campos propios (listas de Ajustes): no se
  cargan como característica.
- En el insumo las características son opcionales: sin ellas queda como siempre.
  Cada insumo tiene una sola opción por característica. Desde el formulario se
  puede crear una característica nueva o sumar una opción.
- **«Cargar varios»** crea un insumo por opción elegida (por ejemplo, uno por
  talle), cada uno con su cantidad y el resto de los datos iguales.
- El listado de insumos junta los que comparten nombre, categoría, marca y
  unidad. El stock de cada uno sigue siendo propio.
- Producto: se marcan las opciones que se venden, con stock terminado propio y
  precio general más excepciones; al producir se descuenta el insumo que coincide
  con lo elegido. Si no hay insumo suficiente, el pedido se toma igual y avisa.
- Detalle de producto y venta (del dibujo aprobado):
  - El stock total es la suma de los stocks por opción. En las remeras se separa
    por talle y color; la tela no separa stock ni cambia el precio.
  - Pedido, presupuesto, mostrador y ferias piden elegir una opción por cada
    característica que «se elige al vender». Un producto sin características queda
    como siempre.
  - **Supuestos de implementación, a confirmar por Isaías:** cada característica
    del producto indica si separa stock (de entrada, el color y la primera); el
    insumo se busca entre los del mismo nombre, categoría, marca y unidad, y lo
    que el producto no define queda como en el insumo de la receta; un producto con características no puede ser combo ni
    pieza; las líneas viejas sin elección se conservan.
- Se estrena con remeras; después tazas y al final impresión 3D.
- **Herencia del insumo (Isaías, 2026-12-29):** el producto hereda las
  características del insumo que usa. Puede usar una sola opción (solo talle XL) o
  todas (S a XXL). El stock depende de la opción: puede haber 3 en XL y ninguno en
  S.
  - Al elegir el insumo se marcan todas sus opciones y se desmarcan las que no se
    venden. Solo se ofrecen las que tiene el insumo; el producto puede sumar
    características propias.
  - Por opción se muestran dos números, nunca sumados: **Terminadas** y **Para
    hacer** (las que alcanzan con el insumo, que se comparten entre productos).
  - Si el insumo suma una opción, la suman los productos que usan todas. Los que
    usan algunas, y los anteriores a esta regla, no cambian solos: tienen «Traer
    del insumo» si les falta una característica.
- **Insumo general o de un solo talle (Isaías, 2027-01-01):** al elegir el insumo
  de un producto hay dos opciones.
  - **«Todos los talles»** (va primero, con el stock sumado): se descuenta el del
    talle vendido. Si ese talle no está cargado, avisa y no usa otra tela.
  - **«Solo XXL»**: se descuenta siempre ese y el producto se ofrece solo en XXL.
    Si al achicar las opciones se pierde stock cargado, pide confirmación.
  - Los productos anteriores quedan como «todos los talles».
  - **Cada talle calcula su propio costo** con el precio de su insumo, y de ahí su
    precio. «Otros precios» manda sobre ese cálculo. Con «Precio fijo» el precio
    no cambia, pero el costo de cada talle sí.
  - Supuesto de implementación: si falta el insumo de un talle, su costo es el del
    insumo de la receta.

## 32. Editor de fotos

Aprobado por Isaías el 2026-12-29 sobre el dibujo «Editor de fotos».

- Está en los dos lados: en Herramientas y al cargar las fotos de un producto.
  Los botones se combinan entre sí: Borrar fondo, Agregar fondo, Agregar logo
  (de entrada, abajo a la derecha), Agregar marco y Recortar para.
- «Agregar fondo» abre un desplegable y no pone ninguno solo (pedido de Isaías el
  2026-12-30): se carga una imagen o se elige de la galería, que tiene fondos
  listos y los que cargó el equipo. La imagen cargada se aplica y queda guardada
  para todos. Quitarla de la galería pide confirmación y no cambia las fotos ya
  guardadas. Elegir un fondo prende «Borrar fondo».
- «Recortar para» ofrece las medidas de cada uso y deja acomodar la foto adentro.
- «Borrar fondo» se hace gratis en el mismo dispositivo: la foto no sale a otro
  servicio.
- Lo borrado se corrige **tocando la pieza** (pedido de Isaías el 2026-12-30): un
  toque recupera entera la que falta o quita la que sobra; tocarla de nuevo
  vuelve atrás. Tocar el fondo borrado no lo trae. Con el mouse se marca antes
  qué se va a tocar. También corre en el dispositivo: la foto no sale.
- El pincel queda en «Retocar con pincel», para detalles: «Recuperar» repone la
  foto original y «Borrar» quita. «Seguir el borde» viene prendido y al recuperar
  no trae el fondo; apagado es un pincel común. Las correcciones son de cada
  foto: no se copian con «Aplicar lo mismo».
- Herramientas gratis sumadas a pedido de Isaías el 2026-12-30, todas en el mismo
  dispositivo:
  - «Sombra»: producto apoyado o flotando, en tres intensidades.
  - «Mejorar»: automático y suave, o brillo, contraste y color a mano. Vale para
    los productos, no para el fondo, el logo ni el marco.
  - «Texto»: hasta 6 por foto. «Plantillas»: seis fijas; nunca inventan precios ni
    datos, dejan un marcador y avisan si quedó sin cambiar, sin bloquear.
  - «Sumar otro producto»: hasta 4 más, del dispositivo, del mismo producto o del
    catálogo. Se acomodan solos. «Aplicar lo mismo» no los copia.
  - «Borrar un detalle»: manchas o cosas chicas; no sirve para texto sobre un
    estampado. «Agrandar»: más grande y apenas más nítida; no recupera detalle.
- Crear y editar un producto es una pantalla propia, no una ventana (pedido de
  Isaías el 2026-12-30); el editor se abre ahí mismo, debajo de las fotos.
- Tocar una foto la muestra en grande (pedido de Isaías el 2027-01-01), en la ficha
  del producto, al crearlo o editarlo y en la descripción del pedido. El editor se
  abre solo con «Editar». En el listado, tocar la foto sigue entrando al producto.
- Una foto de más de 5 MB se achica sola al subirla (Isaías, 2027-01-01), hasta
  2560 px de lado mayor, en productos y en la descripción del pedido. Conserva la
  transparencia; sin ella pasa a JPG. Un GIF no se achica: perdería la animación.
- Editar una foto escribiendo un pedido queda para una segunda etapa.

---

## 33. Borrador automático de un producto

Confirmado por Isaías el 2027-01-01:

- El formulario de producto guarda solo, cada segundo, lo que se va cargando. Si
  se recarga, se cierra la ventana o se corta la luz, al volver ofrece
  **Recuperar** o **Descartar**; nunca lo carga sin preguntar.
- Queda **solo en ese dispositivo** y solo para quien lo cargó. Se borra a los 7
  días, al guardar el producto o al confirmar «Descartar cambios».
- Cada producto que se edita tiene su borrador. Con varias ventanas de «Nuevo
  producto» hay uno por ventana, y no se ofrece el que otra tiene abierto.
- Se guarda **solo lo que se cambió**: al recuperar, el resto sale del producto de
  hoy (por ejemplo, el stock que se vendió mientras tanto). Si el producto cambió
  después del borrador, se avisa.
- El precio fijo, los talles, las piezas y los insumos vuelven como estaban; el
  costo se recalcula con los insumos de hoy. Un insumo que ya no existe queda
  vacío y se avisa cuál era.
- Las **fotos sin subir no entran** en el borrador; si había, se avisa.
- Por ahora, solo en Producto.
