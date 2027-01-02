# Bitácora de Odell

Una entrada por tarea cerrada, la más nueva arriba. Solo se agregan entradas;
las viejas no se editan. Cuando pase de ~40 entradas, las más viejas se
mueven a `BITACORA-ARCHIVO.md`.

Formato:

```text
## AAAA-MM-DD · título corto
Rama: … · Commits: … (o «sin commit»)
Hecho: …
Decisiones: … (de Isaías; las supuestas, marcadas así)
Pendiente: …
```

## 2027-01-02 · Publicada la v104: fotos de más de 5 MB se achican solas
Rama: `fix/fotos-pesadas` → `main` en `37c2b50` · Sin cambio de esquema
Hecho: con OK de Isaías, a GitHub y Heroku.
Probado: la app y la API responden. En producción, la función publicada con imágenes de prueba, sin subir nada: 23,6 MB → 3,95 MB (JPG) y 11,9 MB → 4,47 MB (PNG transparente).
Pendiente: una subida real; E154 (borrar de Tiendanube el color que sobra).

## 2027-01-01 · Fotos de más de 5 MB se achican solas (sin publicar)
Rama: `fix/fotos-pesadas` (sale de `main`, v103) · Sin cambio de esquema
Hecho: «File too large» frenaba toda la tanda de fotos. `MediaUploadService.uploadProductImage` achica la que pasa el límite (§32) y el servidor avisa en español.
Encontrado (E154): las remeras traídas de Tiendanube tienen blanco y negro; al sacar un color en Odell, «Actualizar» lo deja en stock 0 y no lo borra (§29.6).
Decisiones: de Isaías: achicarlas solas en vez de subir el límite.
Probado: 1022 tests de backend, 795 de frontend (en partes: juntos se colgó Chrome) y build del frontend. Falta probar una subida real.
Pendiente: publicar; decidir si el color que sobra se borra de la tienda.

## 2027-01-01 · Publicada la v103: borrador automático del producto
Rama: `feat/borrador-producto` → `main` en `bf229bf` · Solo frontend, sin cambio de esquema
Hecho: con OK de Isaías, a GitHub y Heroku.
Probado: en producción con sesión, sin guardar: se carga un nombre, se recarga, se ofrece y se recupera; «Cancelar» y descartar lo borra.
Pendiente: celular real.

## 2027-01-01 · Borrador automático del producto (sin publicar)
Rama: `feat/borrador-producto` (sale de `main`, v102) · Solo frontend, sin cambio de esquema
Hecho: recargar o cerrar ya no pierde un producto a medio cargar: al volver se ofrece recuperarlo (§33). `FormDraftService` (genérico, `localStorage`) guarda; `ProductEditorComponent` lo ofrece y arma el formulario de nuevo con los datos.
Decisiones: de Isaías: el plan con aviso para recuperar, sin fotos pendientes y sin publicar.
Probado: 791 tests de frontend y build. App local: recarga con precio fijo, dos ventanas, pestaña cerrada, producto con stock cambiado en otro lado (queda el stock nuevo), Cancelar y guardar borran el borrador, y 375 px.
Pendiente: publicar; celular real. Fotos sin subir, Pedidos y Presupuestos quedan para después.

## 2027-01-01 · Publicada la v102: sincronización que no se pierde y «todos los talles» en la ficha
Rama: `fix/sincronizacion-formulario` → `main` en `9ebac55`, unida a `fix/ficha-insumo-talles` · Sin cambio de esquema
Hecho: con OK de Isaías, a GitHub y Heroku. Dos sesiones publicaron a la vez: la v101 salió sin el arreglo de la ficha (v100), porque el push a GitHub fue rechazado y el comando siguió con Heroku. La v102 tiene los dos.
Probado: 777 tests de frontend y build con todo unido. En producción con sesión, sin guardar: «Actualizar datos» actualiza y conserva el nombre escrito, la conexión sigue viva 96 s sin reabrirse, y prod-145 dice «Remera spum · todos los talles».
Pendiente: celular real. Al publicar, frenar si falla el push a origin y no seguir con Heroku.

## 2027-01-01 · Sincronización que no se pierde y «Actualizar datos» (sin publicar)
Rama: `fix/sincronizacion-formulario` (sale de `main`, v99) · Backend y frontend, sin cambio de esquema
Hecho: Isaías cargó un insumo en una ventana, no apareció en el producto que armaba en otra y perdió lo cargado. La conexión en vivo podía morir sin que la app lo notara: ahora, sin señal por 60 s o al volver la red, se abre otra. Si el servidor se reinició y perdió avisos, lo informa y las pantallas recargan sin vaciarse. La carga de insumos reintenta dos veces. El formulario de producto recibe cambios de Ajustes, categorías y productos, recalcula si cambia un insumo y tiene el botón «Actualizar datos» (§25.5.6, §25.11).
Decisiones: de Isaías: conexión, recarga y botón, sin publicar.
Probado: 1021 tests de backend, 774 de frontend y builds. App local en memoria: el insumo creado desde afuera aparece solo; tras reiniciar el servidor con la conexión colgada, la ventana se puso al día sola; con la sincronización apagada, el botón lo trae. En los tres casos el nombre cargado quedó.
Pendiente: publicar; probar en producción y celular real. No se reprodujo el caso exacto de Isaías. Sin borrador automático: cerrar o recargar la ventana todavía pierde lo cargado. El botón está solo en Producto, no en Pedidos ni Presupuestos.

## 2027-01-01 · La ficha dice «todos los talles» (sin publicar)
Rama: `fix/ficha-insumo-talles` (sale de `main`) · Solo frontend, sin cambio de esquema
Hecho: la ficha del producto y la tabla de precios (ficha y formulario) decían «Remera spum · L» aunque el insumo fuera para todos los talles. Era solo el texto: nombraban el insumo guardado como referencia. Ahora usan el mismo nombre que el formulario (`supplyLineName`, §31); con «solo» uno siguen diciendo el talle.
Probado: 770 tests de frontend y build. Falta mirarlo en pantalla con sesión.
Pendiente: publicar.

## 2027-01-01 · Publicada la v99: listado de insumos con el menú de categorías
Rama: `feat/menu-insumos` → `main` en `9515094` · Solo frontend, sin cambio de esquema
Hecho: con OK de Isaías, a GitHub y Heroku, unida a la v98.
Probado: con todo junto, 1019 tests de backend, 767 de frontend y builds. En producción con sesión, sin guardar: en prod-145 se abre el menú, los talles salen al costado y se elige uno.
Pendiente: celular real.

## 2027-01-01 · Listado de insumos con el menú de categorías (sin publicar)
Rama: `feat/menu-insumos` (sale de `main`) · Solo frontend, sin cambio de esquema
Hecho: pedido por Isaías con captura. El selector de insumos y de packaging usa el mismo menú que las categorías: «Remera spum · todos los talles» abre al costado «Solo S», «Solo M»…, en el orden de Ajustes y con el stock a la derecha; en celular se despliegan debajo. `db-cascade-select` ahora también sirve como campo de formulario.
Probado: 766 tests de frontend y build. App local en escritorio y 375 px, sin guardar: abrir, submenú y elegir «solo XL».
Pendiente: publicar; celular real. Filamento, resina y los demás desplegables siguen como estaban.

## 2027-01-01 · Publicada la v98: remeras con talles en Tiendanube
Rama: `feat/tiendanube-publicar-talles` → `main` en `af63b60` · Sin cambio de esquema
Hecho: con OK de Isaías, a GitHub y Heroku. Suma la excepción de las ofertas: si el precio final coincide, se conserva el tachado (§29.6).
Probado: 1019 tests de backend, 764 de frontend y builds. En la tienda real, con el producto oculto 391481596: cambió solo el stock y la oferta quedó. En producción con sesión, sin confirmar: prod-139 no muestra cambios de precio; prod-145 sí, porque en Odell vale $15.000 y en la tienda $18.000 y $20.000. Ventana mirada en escritorio y 375 px.
Pendiente: Isaías revisa el precio y las fotos de prod-145 antes de actualizarla, y borra el producto de prueba en Tiendanube.

## 2027-01-01 · Crear y actualizar remeras con talles en Tiendanube (sin publicar)
Rama: `feat/tiendanube-publicar-talles` (sale de `main`) · Sin cambio de esquema
Hecho: «Publicar» crea en la tienda productos con talles y colores, y «Actualizar» manda precio, promoción y stock de cada combinación (§29.6). Agrega las que faltan, deja en stock 0 las que sobran y comprueba qué quedó. La ventana junta los talles que cambian igual.
Decisiones: Isaías aprobó el plan y probar en la tienda real con un producto oculto: lo que sobra no se borra, y solo viajan las terminadas.
Probado: 1018 tests de backend, 764 de frontend y builds. En la tienda real, producto oculto 391481596: alta, sin límite, precio, promoción, talle nuevo y talle quitado; los otros 57 no cambiaron. Vista previa de las 9 remeras con los datos locales, sin escribir: ninguna bloqueada. Ventana mirada en escritorio y 375 px con datos de ejemplo.
Pendiente: publicar. Isaías borra en Tiendanube el producto de prueba. Ofertas (decidido por Isaías el 2027-01-01): si la tienda está en oferta y el precio final coincide con el de Odell, el tachado se conserva.

## 2027-01-01 · Publicada la v97: aclaración del margen de error del insumo
Rama: `feat/aclarar-error-insumo` → `main` en `9ef758b` · Sin cambio de esquema
Hecho: con OK de Isaías, a GitHub y Heroku, unida a la v96 que ya había publicado otra sesión.
Probado: con todo junto, 763 tests de frontend y build; 1009 de backend. En producción con sesión, sin guardar: prod-145 muestra «Incluye $ 1.050 de margen de error» bajo «Remera spum · L».
Pendiente: nada de este cambio.

## 2027-01-01 · «Incluye $ X de margen de error» en la tabla de precios (sin publicar)
Rama: `feat/aclarar-error-insumo` (sale de `feat/insumo-todos-los-talles`) · Solo frontend
Hecho: Isaías no entendía por qué una remera de $3.500 figuraba a $4.550. El cálculo está bien (30 % de error, §16.3); faltaba decirlo. Cada insumo lo aclara debajo de su costo, en el formulario y en la ficha del producto. No cambia ningún número.
Decisiones: Isaías eligió aclararlo en vez de separar el error en una fila propia.
Probado: 751 tests de frontend y build. App local con una remera: formulario y ficha en escritorio, y ficha en 375 px.
Pendiente: publicar junto con `feat/insumo-todos-los-talles`. En Windows, `odell-dev-4300` no arranca por las comillas de `launch.json`: levantar backend y frontend por separado.

## 2027-01-01 · Publicada la v96: insumo para todos los talles o solo uno
Rama: `feat/insumo-todos-los-talles` → `main` en `3cbcebd` · Sin cambio de esquema
Hecho: con OK de Isaías, a GitHub y Heroku, unida a las fotos en grande que otra sesión publicó justo antes.
Probado: con todo junto, 1009 tests de backend, 762 de frontend y builds. En producción con sesión, sin guardar: «Remera Liviana Deadpool» (prod-145) muestra «Remera spum · todos los talles» elegido y «solo S» a «solo XXL».
Pendiente: cargar el stock de las Remera spum (todas en 0). prod-145 ofrece Negro y el insumo no lo tiene: la pantalla lo avisa. Mirar mostrador, ferias y celular.

## 2027-01-01 · Insumo para todos los talles o solo uno, con costo por talle (sin publicar)
Rama: `feat/insumo-todos-los-talles` (sale de `main`) · Commits: `2305e21` (backend) y el siguiente (pantallas) · Sin cambio de esquema
Hecho: reportado por Isaías con captura: al elegir el insumo solo se podía elegir un talle puntual. Ahora ofrece «todos los talles» o «solo XXL» (§31). Cada talle calcula su costo y su precio con su propio insumo en producto, pedido, presupuesto, mostrador, ferias y comparación con Tiendanube; el formulario y la ficha los muestran en una tabla cuando difieren.
Decisiones: Isaías eligió que cada talle calcule su propio costo. Supuesto: si falta el insumo de un talle, cuenta el costo del de la receta.
Probado: 1009 tests de backend, 750 de frontend y builds. App local con un XL $1.000 más caro: selector, tabla de precios, «solo XL» guardado y vuelto atrás, y línea de pedido en XL y M sin guardar. Salió y se corrigió ahí: la composición del pedido no se redibujaba al cambiar el talle.
Pendiente: publicar. Si cambia solo el precio del insumo de un talle, los presupuestos borrador no se actualizan solos. Sin probar en pantalla: mostrador, ferias y celular.

## 2027-01-01 · Publicada la v94: remeras de Tiendanube con talles y colores
Rama: `feat/tiendanube-talles` → `main` en `f75d40d` · Sin cambio de esquema
Hecho: con OK de Isaías, a GitHub y Heroku. La tabla de costos (`789b61b`) ya estaba en Heroku desde antes de este deploy.
Probado en producción con sesión, sin escribir: la vista previa muestra las 9 remeras con sus talles y colores, y que se va a crear «Talle» (S a XXL) en Ajustes, que allá no existe.
Pendiente: que Isaías toque «Actualizar» y complete el costo de cada remera; una venta con estas remeras y el celular.

## 2027-01-01 · Traer de Tiendanube las remeras con talles y colores (sin publicar)
Rama: `feat/tiendanube-talles` (sale de `main`) · Commits: `90b9520`, `306bba5` · Sin cambio de esquema
Hecho: «Actualizar» trae los productos con variantes como uno solo con características, precio por combinación y stock. Suma a Ajustes las opciones que falten y la vista previa las muestra. «Comparar precios» compara cada talle y color. De paso, «Otros precios» no nombraba el talle al abrir el formulario.
Decisiones: Isaías aprobó el plan. Supuestos en §29.6: no se trae si faltan combinaciones, un color no está cargado o una variante no tiene precio. Implementado por Claude: `cursor-agent` no está en la PC Windows.
Probado: 1005 tests de backend, 739 de frontend y builds. En local con la tienda real (solo lectura): entraron las 9 remeras, los precios coinciden en todas las combinaciones y repetir no duplica. Ficha, formulario y comparación mirados en escritorio.
Pendiente: publicar y tocar «Actualizar» en producción; elegir la remera lisa y completar el costo de cada una; escribir precio y stock por talle en la tienda. Sin probar: una venta con estas remeras y el celular.

## 2027-01-01 · Ver las fotos en grande (sin publicar)
Rama: `feat/editor-en-producto` · Commit: `854dfc1` · Solo frontend
Hecho: visor único (`components/photo-viewer`) al tocar una foto en la ficha, al crear o editar un producto y en la descripción del pedido, donde reemplaza al que había. Flechas, teclado, deslizar, aviso si no carga; «Atrás» lo cierra sin salir de la pantalla.
Decisiones: pedido de Isaías. Supuesto: en crear/editar, tocar la foto ya no abre el editor (queda «Editar»); el listado no cambia.
Probado: 752 tests de frontend y build; app local en computadora y 375 px.
Pendiente: publicar; celular real. Los adjuntos y las fotos de los chats siguen abriéndose en otra pestaña.

## 2027-01-01 · Tabla de costos comprobada en producción
Rama: `feat/editor-en-producto` · Solo docs
Hecho: Isaías miró la tabla de costos de la v93 en la app publicada y está bien.
Pendiente: nada de este arreglo.

## 2027-01-01 · Publicada la v93: tabla de costos en «Precio»
Rama: `feat/editor-en-producto` · Commit: `781dde1` · Sin cambio de esquema
Hecho: con OK de Isaías, a GitHub y Heroku.
Probado: la app responde y los estilos nuevos están en los archivos publicados. Sin mirar en pantalla en producción: la extensión de Chrome estaba desconectada.
Pendiente: mirarlo en producción con sesión y en un celular real.

## 2026-12-31 · Tabla de costos cortada en «Precio» (sin publicar)
Rama: `feat/editor-en-producto` · Commit: `789b61b` · Solo estilos
Hecho: reportado por Isaías con captura. La tabla se acomodaba según el ancho de la ventana y no el de su columna; ahora mira su propio ancho y, si no entra, apila cada ítem como en el celular. También se encimaban «$/kg» y «Con margen» en «Purga del AMS».
Probado: app local en 1366, 1100 y 375 px (editar producto con descuento, y ficha): sin barra. 740 tests de frontend y build.
Pendiente: publicar. Visto, sin tocar: en la tabla de filamentos la flecha del desplegable pisa el texto cuando la columna es angosta.

## 2026-12-31 · Publicada la v92: borrar lo quitado al guardar y .3mf sin laminar
Rama: `feat/editor-en-producto` · Commit: `cb57ae7` · Sin cambio de esquema
Hecho: con OK de Isaías, a GitHub y Heroku.
Probado en producción con sesión: en «Dragon sin alas» (prod-135), sin guardar, releer el .3mf conserva 96,1 g, 7 h 53 min y el precio, y avisa. Con un producto de prueba (prod-136, no publicado) y dos fotos: quitar una sin guardar no borra nada; al guardar desaparece del depósito solo esa; al eliminar el producto desaparece la otra.
Pendiente: reemplazar un .3mf con una subida real.

## 2026-12-31 · Borrar lo quitado al guardar, y .3mf sin laminar (sin publicar)
Rama: `feat/editor-en-producto` · Commits: `04399b1`, `351c3e3` · Sin cambio de esquema
Hecho: al guardar un producto se borran del depósito las fotos y archivos que se quitaron o reemplazaron, con el mismo control que al eliminarlo. Un .3mf sin gramos ya no pisa filamentos, purga ni cambios de color cargados; avisa y no pregunta si no hay nada para reemplazar.
Decisiones: confirmado por Isaías (§2.4 ampliada). Corrección a la entrada de la v91: se perdían los gramos, no las horas.
Probado: 988 tests de backend, 740 de frontend y builds. Sin mirar en pantalla; el borrado real solo corre en producción.
Pendiente: publicar y probar con un producto de prueba. Lo ya quitado antes de este cambio, y lo que se sube y se descarta sin guardar, sigue en el depósito. Si alguien guarda un formulario viejo, abierto antes de que otro quitara un archivo, ese enlace queda roto.

## 2026-12-31 · Publicada la v91: reemplazar, quitar y «Volver a leer» el .3mf
Rama: `feat/editor-en-producto` · Commit: `e95467e` · Sin cambio de esquema
Hecho: con OK de Isaías, a GitHub y Heroku. Antes: 734 tests de frontend, 980 de backend y builds.
Probado en producción con sesión, en «Dragon sin alas» (prod-135) y sin guardar: «Volver a leer» trae el archivo y no lo duplica; «Quitar» lo saca de la tarjeta y de la lista; al salir avisa. Recargado, el producto sigue igual.
Encontrado: ese .3mf no está laminado, y al releerlo se vacían los gramos y horas cargados. Sin corregir.
Pendiente: reemplazar con una subida real (el permiso para cargar un archivo en el navegador quedó sin responder) y decidir si se borran del depósito los archivos quitados.

## 2026-12-31 · Reemplazar y quitar el .3mf de un producto (sin publicar)
Rama: `feat/editor-en-producto` · Commits: `0017025`, `f721c1f` · Sin cambio de esquema
Hecho: «Cambiar archivo» reemplaza el .3mf de la tarjeta (antes lo sumaba y quedaban los dos); si la subida falla queda el viejo. La tarjeta tiene «Quitar» y muestra lo que de verdad está adjunto. La papelera anda durante una subida, y quitar un archivo cuenta como cambio sin guardar (antes se perdía al salir y el viejo «volvía»). «Guardar cambios» espera la subida en curso. Los errores del servidor al subir fotos o archivos ahora se ven: llegaban en una lista y la app fallaba callada.
Decisiones: pedido de Isaías. Supuesto: un .gcode elegido en la tarjeta no reemplaza al .3mf guardado (§30.2).
Probado: 734 tests de frontend, 980 de backend y builds. En la app local con datos de ejemplo y subida simulada: reemplazar, borrar otro viejo durante la subida, guardar, quitar y aviso al salir, también a 375 px. El mensaje de error corregido, solo con test.
Pendiente: publicar y probar con el depósito real. En pedidos y presupuestos, guardar mientras sube un adjunto todavía lo deja afuera.

## 2026-12-31 · «Volver a leer» un .3mf guardado (sin publicar)
Rama: `feat/editor-en-producto` · Commits: `39da927` · Sin cambio de esquema
Hecho: el .3mf guardado se lee por el backend (`GET /api/upload/model`, con sesión, solo .3mf del depósito propio). Si falla, avisa y el botón sigue (antes desaparecía sin decir nada). Releer ya no vuelve a adjuntar el mismo archivo, tampoco al elegir placa.
Decisiones: de Isaías, corregirlo.
Probado: 940 tests de backend, 688 de frontend y builds, corridos por el agente; lectura de dos .3mf reales del depósito (1 KB y 23 MB), solo lectura. El botón no se probó en la app.
Pendiente: publicar y probar el botón en producción.

## 2026-12-31 · Productos con purga de más, corregidos en producción
Rama: `feat/gcode-otras-marcas` · Solo datos, sin código
Hecho: desde el formulario, purga en 0 y precio calculado en 4 productos (precio anterior → nuevo): prod-89 Pesebre multicolor $ 126.717 → $ 54.005; prod-63 Pino caramelera $ 21.309 (era precio fijo) → $ 11.398; prod-91 Lavero Panderia Avalos $ 1.224 → $ 891; prod-87 Llavero patita $ 1.126 → $ 1.011. Releídos en el listado.
Decisiones: de Isaías, corregir costo y precio de los 4. Sin tocar: prod-19 (1,5 g) y prod-21 (0,7 g), que pueden tener la purga cargada a mano.
Pendiente: las líneas a medida cargadas con un .3mf multicolor de Bambu entre el 2026-12-27 y el 2026-12-31 tienen la purga mezclada en los gramos y no se pueden detectar.

## 2026-12-31 · Purga de Bambu corregida y lector .gcode publicado (v90)
Rama: `feat/gcode-otras-marcas` → main · Commits: `7e4f0bf`, `7b0f720` · Heroku v90, solo frontend, sin cambio de esquema
Hecho: los gramos del `.gcode.3mf` de Bambu ya incluyen la purga; Odell deja de sumar su estimación y no cuenta más los comandos M620.x como cambios de color. Con el archivo real de la A1: 470,2 g (antes 1.470 g con purga) y 1.053 cambios (antes 2.824). 713 tests de frontend y build OK. En producción se comprobó que se sirve el código nuevo.
Decisiones: de Isaías, corregir la purga y publicar todo junto. No se tocaron productos, pedidos ni presupuestos guardados.
Pendiente: revisar los productos multicolor ya cargados (tienen la purga estimada guardada); probar en producción con sesión; un `.gcode` real de Creality.

## 2026-12-31 · Leer el .gcode de Snapmaker, Creality y otras
Rama: `feat/gcode-otras-marcas` (carpeta `.claude/worktrees/gcode`). Sin publicar. Solo frontend, sin cambio de esquema.
Hecho: productos, pedidos y presupuestos leen el `.gcode` suelto (§30.3), antes solo `.3mf`. Probado con un archivo real de la Snapmaker U1 de 4 colores: 63,1 g y 4 h 37 min 45 s, igual que Snapmaker Orca; sumando los movimientos se comprobó que esos gramos ya incluyen la torre de purga. Tests de frontend y build OK.
Decisiones: de Isaías, leer los `.gcode` de sus otras máquinas. Supuestas: con un solo pico y varios colores se avisa que se revise la purga.
Pendiente: probar con un `.gcode` real de Creality; mirarlo en la app con sesión. Hallazgo sin corregir: en un `.gcode.3mf` real de Bambu (A1, 3 colores, 470,2 g) los gramos ya incluyen la purga y Odell estima y suma otros 1.000,2 g; además cuenta 2.824 cambios de color y son 1.052. Falta el OK de Isaías para corregirlo y revisar productos ya cargados.

## 2026-12-31 · Publicados los botones de Tiendanube (v89)
Rama: `feat/tiendanube-publicar` → main · Commit publicado: `5b83e04` · Heroku v89, con cambio de esquema (columna `images` en `tiendanube_product_links`)
Hecho: OK de Isaías. Antes se unió la v88 (editor de fotos), publicada por otra sesión; sin conflictos de código. 972 tests de backend, 704 de frontend y builds OK. `db push` sin pérdida de datos. En producción: rutas nuevas sin sesión 401; con sesión, 104 productos, 33 con etiqueta «Tiendanube» y la vista previa de «Actualizar» en Bottle Pairing, cancelada.
Decisiones: de Isaías, publicar.
Pendiente: borrar en Tiendanube el producto de prueba 391336417. Falta el primer uso real de los botones en producción y mirarlo en un celular real.

## 2026-12-31 · Publicar en Tiendanube probado en la tienda real
Rama: `feat/tiendanube-publicar` · Commits: `aecb85e`. Sin publicar.
Hecho: con OK de Isaías se creó en la tienda, desde la PC, un producto de prueba (391336417, «PRUEBA Odell - actualizado»; en la base local, prod-67), se actualizó y quedó oculto. El token puede escribir. Salieron y se corrigieron dos diferencias: la promoción se quita con texto vacío (null no hace nada) y «sin límite» va por `inventory_levels` (un `stock` vacío queda en 0). Nombre, descripción, fotos, precio, promoción y stock quedaron bien, y no se vuelven a subir las fotos. Los otros 54 productos de la tienda, idénticos antes y después. 948 tests de backend OK.
Decisiones: ninguna nueva.
Pendiente: que Isaías borre el producto de prueba en Tiendanube antes de usar «Actualizar» en Integraciones (si no, lo trae a Odell). No se probó en la tienda real: un alta con «sin límite», más de 9 fotos ni categorías.

## 2026-12-31 · Tiendanube: con stock 0 se elige 0 o sin límite
Rama: `feat/tiendanube-publicar` · Commits: `66589a8`. Sin publicar.
Hecho: al crear o actualizar en Tiendanube un producto con stock 0 en Odell, la confirmación pide elegir «Stock 0» o «Sin límite»; arranca en lo que ya tiene la tienda y el servidor no escribe sin elección. 948 tests de backend, 572 de frontend y builds OK; mirado en escritorio y celular con la tienda simulada.
Decisiones: de Isaías: preguntar cada vez.
Pendiente: probar con un producto real, también que la tienda acepte el stock vacío como «sin límite».

## 2026-12-31 · Publicar, despublicar y actualizar productos en Tiendanube
Rama: `feat/tiendanube-publicar` · Commits: `e97fefb` (servidor), `64e5707` (pantalla). Sin publicar. Cambia el esquema: columna `images` en `tiendanube_product_links`.
Hecho: etiqueta «Tiendanube» / «Tiendanube · oculto» en tarjeta y detalle, y las tres acciones, solo admin, con confirmación y vista previa de lo que cambia (§29.6). La columna nueva recuerda qué fotos ya subió Odell, porque la tienda les cambia la URL. 945 tests de backend, 569 de frontend y builds OK; recorrido en escritorio y celular contra una tienda simulada, con la base en memoria.
Decisiones: de Isaías: «Actualizar» manda todo el producto (nombre, descripción, fotos, precio y stock). Supuestas: descripción o fotos vacías en Odell no borran las de la tienda; «Actualizar» no toca categorías; una categoría sin vínculo no se crea.
Pendiente: probar con un producto real (permiso de escritura del token, quitar la promoción, fotos). Sin confirmar: stock 0 en Odell deja sin venta un producto que en la tienda no tiene límite.

## 2026-12-31 · Fotos guardadas en el editor, publicado (v88)
Rama: `feat/editor-en-producto` · Commits: `367022b`, `50ead2c`, `62e645d` · Sin cambio de esquema
Hecho: publicado el arreglo que lee las fotos guardadas por el backend y el de la lista de adjuntos.
Decisiones: de Isaías, publicarlo.
Probado: en producción, abrir la foto guardada de un producto real y aplicarle un fondo propio después de recargar, sin guardar el producto; el fondo de prueba se quitó. La lectura sin sesión responde 401.
Pendiente: «Volver a leer» un .3mf guardado; la lista de adjuntos no se volvió a mirar en producción (sí con test); celular real y Safari.

## 2026-12-31 · Publicación del editor en el producto (v87) y arreglo de fotos guardadas
Rama: `feat/editor-en-producto` · Publicado hasta `c6b7f69` (Heroku v87) · Sin publicar: `367022b`, `50ead2c`
Hecho: publicada toda la rama y creada la tabla `photo_backgrounds`. La prueba en producción mostró que el editor no abre fotos ya guardadas: Firebase Storage no responde con CORS. Ahora las lee el backend (`GET /api/upload/image`, con sesión, solo imágenes del depósito propio). También se actualiza la lista de adjuntos al terminar de subir (el archivo se guardaba, pero no aparecía).
Decisiones: de Isaías, publicar la rama. Supuesto: leer por el backend en vez de cambiar la configuración del depósito.
Probado: en producción, foto nueva con fondo borrado, piezas recuperadas tocando, sombra y guardado; fondo propio cargado y quitado; .cdr y .ctb de prueba guardados; al borrar producto y fondo se borraron sus archivos. Del arreglo: 933 tests de backend, 684 de frontend, builds, y lectura de dos fotos reales del depósito (solo lectura).
Pendiente: publicar el arreglo y abrir en producción una foto guardada y un fondo propio. «Volver a leer» un .3mf guardado también lee directo del depósito (sin comprobar). Celular real y Safari.

## 2026-12-30 · Editor de fotos: lo gratis de Photoroom (sin publicar)
Rama: `feat/editor-en-producto` · Commits: `65ffd6d`, `508c7b6`, `54e8772`, `dc7270b` · Solo frontend, sin cambio de esquema propio
Hecho: Sombra, Mejorar, Texto, Plantillas, Sumar otro producto (con buscador del catálogo y acomodo automático), Borrar un detalle y Agrandar (§32). Todo corre en el dispositivo, sin servicios ni modelos nuevos.
Decisiones: de Isaías, sumar todo lo que sea gratis. Supuesto: plantillas fijas; guardar plantillas propias queda para después. Lo que pide IA paga (escenas, luz realista, remera en modelo, borrar objetos grandes) no se hizo.
Probado: 680 tests y build; en local, en el producto: combo con otro producto y plantilla, borrar el logo de un fondo liso, agrandar con recorte; plantillas también a 375 px. No se guardó ni subió ninguna foto.
Pendiente: celular real, Safari, memoria con varias fotos grandes y guardado real. Borrar texto sobre un estampado queda mal. Combo pasado a Historia: «$ precio» parece tapar «Qué incluye». Posible mejora: completar «$ precio» con el del producto.

## 2026-12-30 · «Agregar fondo» con desplegable y galería (sin publicar)
Rama: `feat/editor-en-producto` · Commits: `a2b0b6e` (backend), `26adcb8` (frontend) · **Con cambio de esquema** (tabla nueva `photo_backgrounds`)
Hecho: desplegable con «Cargar una imagen» y galería: 11 fondos listos dibujados por código y los que carga el equipo, compartidos. Si no se puede guardar en la galería, el fondo queda aplicado y ofrece «Reintentar».
Decisiones: de Isaías, fondos listos + los del equipo. Supuesto: cualquier usuario activo puede cargar y quitar fondos, como hoy con productos.
Probado: 612 tests de frontend y build; en local, en el producto, con respuestas simuladas del servidor (cargar, falla y reintento, quitar, elegir), en escritorio; a 375 px, el desplegable. Backend: 920 tests, corridos por el agente.
Pendiente: `db push` local (con reinicio del backend y `prisma generate`) y `db:push:heroku` enseguida del push a Heroku; hasta entonces la galería no guarda y al eliminar un producto no se borran sus archivos. Falta la carga real contra Firebase y la base.

## 2026-12-30 · Corregir el borrado tocando la pieza (sin publicar)
Rama: `feat/editor-en-producto` · Commit: `1699f25` · Solo frontend, sin cambio de esquema
Hecho: a partir de una grabación de Isaías. Un toque recupera o quita la pieza entera (SlimSAM-77 q8, Apache-2.0, en el navegador; 13,8 MB que se bajan una vez por dispositivo). El borde se empareja con la foto original. El pincel queda plegado y ya no trae el fondo.
Decisiones: de Isaías, tocar la pieza y afinar el borde. Supuesta: tocar el fondo borrado no lo trae de vuelta.
Probado: 604 tests de frontend y build; en local, con la foto de la grabación y con Deadpool, en escritorio y a 375 px. Prepara cada foto en ~3,5 s en la PC.
Pendiente: celular real (tiempo y dos dedos). En productos con muchas partes (Dummy, dragón) un toque puede tomar solo una parte. En sombras, el pincel deja un reborde finito.

## 2026-12-30 · Crear y editar producto en pantalla propia, y el .gcode no se guarda (sin publicar)
Rama: `feat/editor-en-producto` · Commits: `896f72b`, `81198a6`, `ed9a671` · Sin cambio de esquema
Hecho: `productos/nuevo` y `productos/:id/editar` como el dibujo aprobado, con el editor de fotos debajo de las fotos (§32). La ventana queda solo para crear una pieza en medio de otro formulario. El `.gcode.3mf` se lee y no se guarda en productos, pedidos ni presupuestos; se aceptan Corel, diseño y archivos de resina (§30.2).
Decisiones: de Isaías, pantalla nueva y qué archivos se guardan. Supuestas: columna de precio de 360 px (con 320 se cortaba el total); quedan los campos que el dibujo no tenía (impresora, descripción, características).
Probado: 581 tests de frontend, build, 14 tests de subida del backend; en local, escritorio y 375 px, sin subir ni guardar nada (comparte el bucket con producción).
Pendiente: OK para publicar; «Guardar en el producto» con una foto real, subir un .cdr y uno de resina, correr los e2e, pincel en celular real. Confirmar la extensión que usa para resina. «Volver a leer» un .3mf común guardado podría adjuntarlo dos veces (visto en código, anterior, sin probar). `tsc` del backend marca `sales.service.spec.ts:365`, archivo que esta rama no toca.

## 2026-12-30 · Borrado real de fotos probado en producción
Rama: `feat/borrar-fotos-producto` · Sin cambio de código
Hecho: con OK de Isaías se creó `prod-133` «PRUEBA borrar fotos (Claude)», sin publicar en el catálogo, con una foto, y se eliminó desde la app. La foto respondía 200 antes y 403 después, con el mismo enlace; las 72 fotos de la pantalla Productos siguen cargando. No se probaron en producción un .3mf ni una foto compartida (sí en local).

## 2026-12-30 · Publicado el borrado de fotos al eliminar un producto (v86)
Rama: `feat/borrar-fotos-producto` → `main` en `1139b5e` · Heroku v86, solo backend, sin cambio de esquema
Hecho: OK de Isaías. 909 tests de backend y build OK. En producción: `/api/health` ok, portada 200 y `/api/products` sin sesión 401.
Pendiente: probar el borrado real en Firebase con un producto de prueba.

## 2026-12-29 · Al eliminar un producto se borran sus fotos y archivos (sin publicar)
Rama: `feat/borrar-fotos-producto` (sale de `main` en la v85) · Solo backend, sin cambio de esquema
Hecho: `ProductFilesCleanupService` borra de Firebase las fotos y adjuntos del producto eliminado si nada más los usa (§2.4), después de confirmar el guardado. Solo con `NODE_ENV=production`: la base local y la de producción comparten el bucket; en local queda un log «se habría borrado».
Probado: 909 tests de backend; en local, dos productos con una foto en común: se conserva hasta eliminar el segundo.
Pendiente: OK de Isaías para publicar y probar el borrado real. No limpia fotos de productos ya eliminados ni las reemplazadas o quitadas al editar.

## 2026-12-29 · Publicadas la v84 y la v85
Rama: `feat/menu-categorias` · Commits: `adf20ea` (v84), `080f5da` (v85) · Sin cambio de esquema
Hecho: v84, editor de fotos y características heredadas; v85, menú de categorías con subcategorías al costado. OK de Isaías para cada una. La app responde y el menú está en los archivos publicados.
Pendiente: mirar las dos en producción con sesión y en un celular real.

## 2026-12-29 · Publicados el editor de fotos y las características heredadas (v84)
Rama: `feat/caracteristicas-heredadas` → `main` en `adf20ea` · Heroku v84, sin cambio de esquema; suma el modelo de 44 MB
Hecho: OK de Isaías. Antes se unió la v83. Tests: 527 de frontend y 893 de backend; build OK. En producción, con sesión: `/api/health` ok, modelo servido completo y «Borrar fondo» con el tateti en 4,6 s (quedan restos claros en las celdas de abajo, se sacan con «Corregir»).
Pendiente: «Guardar en un producto» con Firebase, pincel en un celular real y mirar las características heredadas en producción.

## 2026-12-29 · Menú de categorías con subcategorías al costado (sin publicar)
Rama: `feat/menu-categorias` (sale de `main` en la v84) · Solo frontend, sin cambio de esquema
Hecho: «Agregar categoría» del producto usa `db-cascade-select`: al señalar una principal con flechita abre el submenú al costado; en celular se despliega debajo. Mismas reglas (máximo 5, filtro por tipo). El submenú no se cierra al ir en diagonal («triángulo seguro» propio; el del CDK fallaba).
Probado: 552 tests de frontend y build; en local a 1366 y 375 px, y la diagonal a 4 velocidades en Chrome.
Pendiente: OK de Isaías para publicar; celular real. `categoryPicker` quedó sin uso en `product-form-state-manager.service.ts`.

## 2026-12-29 · El producto hereda las características del insumo (sin publicar)
Rama: `feat/caracteristicas-heredadas` (sale de `feat/editor-fotos`) · Sin cambio de esquema (`allOptions` dentro del Json de `characteristics`)
Hecho: herencia al elegir el insumo, «Traer del insumo» en productos viejos y «Terminadas» / «Para hacer» por opción (§31). Decisión de Isaías: los dos números, separados.
Probado: 531 tests de frontend, 893 de backend, builds; en local: alta, detalle a 1366 y 375 px, talle XL nuevo en el insumo, producto viejo y aviso al quitar un talle con stock.
Pendiente: si el producto está abierto mientras se suma un talle al insumo, al guardar se pisa. `tsc` marca un error de tipos viejo en `sales.service.spec.ts`. Quedaron en la base local prod-66 y sup-10 (QA).

## 2026-12-29 · Pincel «Seguir el borde» en el editor de fotos (sin publicar)
Rama: `feat/caracteristicas-heredadas`
Hecho: Isaías vio fea la cola del tiburón; el pincel ahora toma solo el color del producto (§32). Rehecha en el editor: sale limpia, con un retoque a mano donde el fondo era del mismo rojo.
Pendiente: celular real.

## 2026-12-29 · Editor de fotos con «Borrar fondo» y pincel (sin publicar)
Rama: `feat/editor-fotos` · Sin cambio de esquema · Suma 44 MB (modelo ISNet) al repo
Hecho: editor en Herramientas y en las fotos del producto (§32). «Borrar fondo» con ISNet en el navegador y pincel «Corregir» (Conservar / Borrar).
Decisión: comparado con BiRefNet en 9 fotos (mejora 2, empeora 1 y no entra en el navegador); Isaías eligió la herramienta gratis más el pincel.
Probado: 509 tests y build; en local a 1366 y 375 px con tiburón, tateti y Messi (mouse, zoom, dos dedos simulados, deshacer, Esc y descarga).
Pendiente: «Guardar en un producto» contra Firebase, reemplazar o copiar una foto ya subida, un celular real y fotos de 12 MP. Características heredadas del insumo (§31), sin programar.

## 2026-12-29 · Editor de fotos: dos propuestas dibujadas (sin programar)
Rama: solo dibujo · Lienzo, página «Editor de fotos»: `FoHerramientas` y `FoProducto`
Hecho: pedido de Isaías: editar fotos con un texto y con botones que se combinan (borrar fondo, agregar fondo, logo abajo a la derecha, marco, recortar para). Propuesta 1: ítem Herramientas. Propuesta 2: crear/editar producto como página, con el editor adentro. Se pueden tocar.
Supuestos: medidas de «Recortar para» (Tiendanube 1280 × 1280 y 1280 × 2250; Instagram 1080 × 1350 y 1080 × 1080; historia 1080 × 1920); la foto original no se pierde; editar con texto usa un servicio pago por foto.
Pendiente: que Isaías elija; medidas y logo reales; servicio y clave para editar con texto; probar la calidad de «Borrar fondo» con fotos suyas. Las 16 remeras lisas las pasa Isaías a mano.

## 2026-12-29 · Publicado el costo con margen en cada barra (v83)
Rama: `feat/margen-en-desglose` → `main` en `900c5d4` · Heroku v83, solo frontend, sin cambio de esquema
Hecho: OK de Isaías. Push a GitHub y Heroku. Comprobado sin sesión: `/api/health` ok y el código nuevo servido.
Pendiente: mirarlo en producción con sesión.

## 2026-12-29 · Costo y costo con margen en cada barra del desglose (sin publicar)
Rama: `feat/margen-en-desglose` (sale de `main`) · solo frontend, sin cambio de esquema
Hecho: sale «Total del desglose» (no era lo que Isaías quería). Cada barra de la composición del costo muestra «Costo» y «Con margen», en producto, pedido y presupuesto: proceso con el % del área o el guardado en el producto, insumos × 2 y packaging × 1,25. Mano de obra y margen de error no llevan margen y siguen con un solo importe.
Probado: 462 tests, build y pantalla local (producto de estampado y 3D, pedido, tamaño celular); en estampado las barras suman el precio calculado.
Supuestos: va en todas las barras, no solo en Impresos; con costo $ 0 no se muestra «Con margen».
Discrepancia sin tocar: en un pedido, el «Calculado» de una línea de catálogo usa siempre el % del área; las barras usan el % guardado en el producto si lo tiene (§16.6).
Pendiente: OK para publicar.

## 2026-12-29 · Publicadas las Características en Producto y al vender (v82)
Rama: `feat/caracteristicas-producto` → `main` en `f42d3ca` · Heroku v82, con cambio de esquema
Hecho: OK de Isaías. Push a GitHub y Heroku y `db:push:heroku` sin ACCEPT_DATA_LOSS (solo columnas nuevas). Tras el reinicio cargó los datos sin errores.
Decisiones: el cambio de talle con unidades ya hechas queda como hoy (Isaías, para esta versión).
Pendiente: mirarlo con sesión (Chrome no estaba conectado), incluidas las tareas «Hacer…» que pudieron aparecer; documento del presupuesto; contar las remeras lisas y pasar las 16 a talle y tela.

## 2026-12-29 · Características en Producto y al vender (sin publicar)
Rama: `feat/caracteristicas-producto` · con cambio de esquema (columnas nullable en `products`, `order_items`, `quote_items`, `retail_sale_items`)
Hecho: el producto marca las opciones que vende, con stock por talle y color, «Otros precios» e insumo según lo elegido; pedido, presupuesto, mostrador y ferias piden elegir (§31).
Corregido de paso: un estampado de catálogo descontaba dos veces sus insumos; dos líneas de un pedido contaban dos veces el mismo stock (también pasa en la v81, con cualquier producto).
Decisiones: ninguna nueva de Isaías; los supuestos están en §31. En FDM y Resina no se ofrece «Color» (no cambia el filamento).
Probado: por API y en pantalla en local (computadora y tamaño celular), con tests y builds. Sin ver: documento del presupuesto con talle y color, y un teléfono real.
Pendiente: publicar (al arrancar, los pedidos abiertos se recalculan y pueden aparecer tareas «Hacer…» que faltaban); qué hacer con lo ya hecho si cambia el talle de una línea; dos combos del mismo pedido que comparten piezas pueden contarlas doble; pasar las 16 remeras lisas.

## 2026-12-29 · Publicadas las Características de Ajustes e Insumos (v81)
Rama: `feat/caracteristicas` → `main` en `c8f1ee7` · Heroku v81, con cambio de esquema
Hecho: OK de Isaías. Push a GitHub y Heroku y `db:push:heroku` sin ACCEPT_DATA_LOSS (tabla `characteristics`, columna `supplies.characteristics`).
La app arrancó sin tablas faltantes. No se miró con sesión: Chrome no estaba conectado.
Pendiente: mirarlo con sesión; pasar las 16 remeras lisas a talle y tela, mostrando antes la lista. Sigue Producto en `feat/caracteristicas-producto`.

## 2026-12-29 · Características en Ajustes e Insumos
Rama: `feat/caracteristicas` · Commits: `dd55a77`, `90f3169`, `2535400` y el de las pantallas · Sin publicar, con cambio de esquema
Hecho: Isaías aprobó el diseño (§31). Ajustes › Características (alta, orden, uso, borrado protegido), sección Características en el formulario de insumo
sin tocar el resto, «Cargar varios» (`POST /supplies/batch`, todos o ninguno), listado agrupado con cuadro por talle y nombre completo del insumo en
selectores, avisos, tareas y compras. Tabla `characteristics` y columna `supplies.characteristics`, aplicadas en local.
Pruebas: backend 844, frontend 426, build OK; usado en local en escritorio y celular (crear, cargar 3 talles, editar, crear desde el insumo).
Supuestos: la pantalla de Ajustes no pide admin (como Proveedores e Impresos); desde Billetera, «Cargar varios» suma a la compra solo el primero creado.
Pendiente: OK para publicar. Entre el deploy y `db:push:heroku` + reinicio, los insumos se leen pero no se guardan. Sigue: producto y pedido, y el doble
conteo de insumos en estampados de catálogo. En la base local quedaron Talle, Tela y «Remera lisa» S/M/L de ejemplo.

## 2026-12-29 · Características: producto y pedido sobre los formularios reales
Rama: `feat/categorias` · Sin cambios de código
Hecho: `CaProducto` y `CaPedido` rehechos en el lienzo con los bloques de los formularios reales de Estampado. Producto: sección «Características» antes de la
composición del costo, stock terminado por talle y color, «Otros precios» para las excepciones y el insumo se descuenta por coincidencia. Pedido: sección
«Características» en cada línea, aviso de insumos lisos y «+ Otro talle o color», que suma una línea. Probados los toques en local.
Supuestos: un talle por línea de pedido; el stock terminado no distingue tela; el precio no depende de la tela.
Pendiente: OK de Isaías para programar; sin dibujar: mobile, presupuesto, mostrador y ferias.

## 2026-12-29 · Características sobre el formulario real de insumos
Rama: `feat/categorias` · Sin cambios de código
Hecho: Isaías marcó que el dibujo pisaba su formulario de insumos (estaba armado de cero). Rehecho en el lienzo: el formulario conserva todos sus campos y
orden, y suma la sección «Características» después de Color (`CaElegir`, `CaVarios`, `CaNueva`); el listado conserva pestañas, filtros y columnas (`CaInsumos`).
Se eligen con «+ Agregar característica»; se puede crear una nueva o sumar una opción ahí mismo; «Cargar varios» pide una cantidad por talle.
Supuesto: Color y Marca siguen siendo campos propios, no características del insumo.
Pendiente: `CaProducto` y `CaPedido` son dibujos simplificados, sin comparar con los formularios reales; OK de Isaías; mobile sin dibujar.

## 2026-12-28 · Diseño de «Características» en el lienzo
Rama: `feat/categorias` · Sin cambios de código
Hecho: página «Características» en el lienzo «Odell Dashboard – pantallas unificadas», con 4 pantallas de escritorio: Ajustes, Insumos, Producto y Pedido
(`CaAjustes`, `CaInsumos`, `CaProducto`, `CaPedido`). Stock de ejemplo. Las pantallas anteriores no se tocaron.
A saber: el lienzo es público (cualquiera con el link) y sus pantallas viejas muestran el mail de Isaías; las nuevas no.
Pendiente: OK de Isaías al diseño; versión mobile sin dibujar.

## 2026-12-28 · El plan de talles pasa a «Características» (propuesto, sin aprobar)
Rama: `feat/categorias` · Sin cambios de código
Hecho: Isaías pidió que las características (talle, tela, etc.) se carguen en el tablero, sirvan para productos distintos y se usen en productos o insumos.
Propuesta: sección «Características» en Ajustes, con opciones reutilizables; cada una se usa en productos, insumos o ambos, y «se elige al vender» o «solo
informa». El insumo a descontar se busca por coincidencia de características. Color usa la lista que ya existe. Se estrena con remeras; después tazas; 3D al final.
Pendiente: OK de Isaías para programar; qué pasa si la 20.1 y la 24.1 se venden a distinto precio.

## 2026-12-28 · Nomenclatura de talles en Insumos (dato para el plan de talles)
Rama: `feat/categorias` · Solo lectura en producción
Hecho: no hay campo de talle, pero Isaías ya lo escribe en el nombre de 16 insumos de remera lisa: hilado 24.1 («S / 1», «M-2», «L/3», «XL-4», «XXL - 5»),
hilado 20.1 («talle 1» a «talle 6») y niño (8 y 10). El plan pasa a vincular esos insumos en vez de crear otros. En blanco faltan casi todos los talles.
Pendiente: que Isaías confirme 1=S, 2=M, 3=L, 4=XL, 5=XXL, 6=XXXL y qué hilado usa cada remera de la tienda.

## 2026-12-28 · Plan de talles (propuesto, sin aprobar)
Rama: `feat/categorias` · Solo lectura, sin cambios de código
Hecho: relevado. Las 9 remeras de la tienda tienen talle (S a XXL) y color (blanco y negro), 10 combinaciones cada una, todas con stock sin límite; precios
disparejos en Cool Wolf, Mickey, Wolverine, Enduro y Deadpool. Propuesta técnica: `products.variants` (JSON: id, etiqueta, talle, color, precio, stock, prenda,
variante de la tienda) y `variant_id`/`variant_label` en las líneas de pedido, presupuesto y venta; funciones únicas de disponible, movimiento de stock y
precio; lectura alternativa si faltan las columnas al publicar.
Encontrado (ya pasaba): un estampado de catálogo a producir cuenta dos veces sus insumos (`order-tasks.service.ts`, `listedSupplyLines` suma los del producto y
los copiados a la línea); confirmado con una prueba temporal: 1 taza pide 2. Por lectura, sin probar: vender un combo armable no descuenta sus piezas
(`sales.service.ts`, `applyRetailStockChange`).
Pendiente: OK de Isaías al plan y al descuento de la prenda lisa por talle y color.

## 2026-12-28 · Categorías ordenadas en producción
Rama: `feat/categorias` · Solo datos de producción, desde la pantalla «Categorías» con la sesión de Isaías; sin cambios de código
Hecho: unidas Set Pateleria → Set Pasteleria y Fidget → Juguetes › Fidget antiestres. Pasadas a subcategoría: Articulados y Mini flexibles (Juguetes),
Chop (Para beber), Ceramica, Plastico y Asa Corazón (Tazas), Navidad Combo (Navidad), Soporte para celular (Accesorios). Quedan 22 principales y 11
subcategorías. Comprobado tras recargar: 101 publicados, mismos precios en los productos tocados. Tiendanube no se modificó.
Decisiones: Isaías aprobó la tabla completa («Ordená todo»).
Pendiente: completar el costo de los 38 productos nuevos; precio de «Auriculares» y «Flork porta maceta»; tipo de «Taza de plástico personalizada» y
«Set de Jardin Personalizado».

## 2026-12-28 · Primer «Actualizar» en producción, revisado con sesión
Rama: `feat/categorias` · Solo lectura, sin cambios de código ni de datos
Hecho: Isaías tocó «Actualizar» y terminó sin errores. En producción hay 38 productos nuevos marcados «Falta completar costo» (27 publicados y 11 no
publicados), todos con categoría; 9 remeras esperan talles y la tarjeta dice que el resto ya está. El catálogo quedó en 101 publicados y 27 no publicados.
Encontrado para ordenar: «Set Pasteleria»/«Set Pateleria» y «Fidget»/«Fidget antiestres» casi repetidas; varias sueltas que podrían ser subcategorías; 10 productos
viejos no publicados sin categoría; «Taza de plástico personalizada» y «Set de Jardin Personalizado» entraron como FDM y están en Estampados;
«Auriculares» y «Flork porta maceta» entraron en $ 0 (sin precio en la tienda).
Pendiente: que Isaías apruebe cómo ordenar las categorías; completar costos.

## 2026-12-28 · Publicada la v80 (categorías unificadas)
Rama: `feat/categorias` → main · Commit publicado: a3976d8 · Heroku v80, con cambio de esquema (`categories.parent_id` y tabla `tiendanube_category_links`)
Hecho: publicado y aplicado el esquema sin pérdida de datos. Comprobado sin sesión: `/api/health` ok, datos cargados desde MySQL sin avisos, la pantalla
carga y las rutas nuevas piden sesión (401).
Decisiones: Isaías dio el OK («Publicalo»).
Pendiente: que Isaías toque «Actualizar» en producción y mirar el resultado con sesión; segunda parte (Odell escribe en la tienda).

## 2026-12-28 · Categorías unificadas con Tiendanube (primera parte)
Rama: `feat/categorias` (sale de `feat/tiendanube-importar`) · Sin publicar. Cambia el esquema: columna `categories.parent_id` y tabla
`tiendanube_category_links`.
Hecho: subcategorías (un nivel), administrador «Categorías» en Productos (crear, editar, mover, unir, borrar), filtros y precios masivos que
incluyen subcategorías, y «Actualizar» copia una vez las categorías de la tienda con la limpieza aprobada y completa los productos sin categoría.
Corregido además el panel «Filtros», que abría corrido con el título tapado (ya pasaba). Probado: Jest 816, `ng test` 405; con la tienda real, en
memoria desde cero (44 productos, 13 categorías) y en la base local; repetir no duplica; con la base sin actualizar la app anda y avisa.
Decisiones: en categorías manda Odell; limpieza aprobada por Isaías. Supuestas: una categoría creada desde la tienda admite FDM y Resina, o
Estampado, según sus productos; una nueva que aparezca después en la tienda se copia al próximo «Actualizar»; lo borrado no vuelve.
Pendiente: OK para publicar; segunda parte (Odell escribe en la tienda, pide permiso y token nuevos).

## 2026-12-28 · Publicada la v79 (traer productos de Tiendanube)
Rama: `feat/tiendanube-importar` → main · Commit publicado: ce4493b · Heroku v79, con cambio de esquema (tabla `tiendanube_product_links`)
Hecho: publicado el botón «Actualizar» y aplicada la tabla sin pérdida de datos. Comprobado sin sesión: `/api/health` ok, la pantalla carga y las rutas
nuevas piden sesión (401). El primer `db:push:heroku` falló en Windows por el espacio en «Program Files» (sin cambios en la base); anduvo llamando a
Heroku por `client/bin/node.exe client/bin/run`.
Decisiones: Isaías dio el OK («Publicalo»).
Pendiente: que Isaías toque «Actualizar» en producción y mirar el resultado con sesión.

## 2026-12-28 · Botón «Actualizar»: traer productos de Tiendanube
Rama: `feat/tiendanube-importar` (sale de `feat/tiendanube`) · Commits: `1019801` (servidor) y los siguientes de la rama. Sin publicar.
Hecho: la tarjeta de Integraciones avisa cuántos productos de la tienda faltan y «Actualizar» (solo administrador) los crea con nombre, descripción,
fotos, precio y stock, vincula los que ya están y los 3 pares de §29.6, y explica los no traídos. Marca «Falta completar costo» en productos, pedidos y
presupuestos en vez de una ganancia falsa. Vínculos en la tabla nueva `tiendanube_product_links`; a la tienda solo se la lee. Corregido además el
carrito de mostrador de escritorio, que quedaba en «quedan 0» hasta escribir en el buscador (ya pasaba antes).
Probado en local con la tienda real: 54 leídos, 45 creados o vinculados, 9 remeras esperan talles; repetir no duplica; un borrado no vuelve; sin la
tabla nueva la app arranca y guarda, y el botón avisa que falta actualizar la base.
Decisiones: Isaías eligió empezar por el botón y dejar los talles para después. Supuestas: el precio (promocional si hay) y el stock se toman una sola
vez y el precio queda fijo; ocultos y sin precio entran sin publicar; stock sin límite entra en 0; salvo remeras y cuadros, todo entra como
impresión 3D; lo borrado en Odell no se vuelve a crear.
Pendiente: publicar (cambia el esquema: `db:push:heroku` y reiniciar). Un producto traído no deja guardar ni el stock hasta completarlo. El detalle de
un pedido con líneas sin costo corta 16 px del Total a 1366 px. Una línea cuyo producto se borró sigue mostrando ganancia con costo 0; Ventas y
Dashboard con productos sin costo, sin revisar. Etapa 2: talles.

## 2026-12-28 · Primera comparación real con Tiendanube
Rama: `feat/tiendanube` · Sin cambios de código.
Hecho: Isaías cargó las variables en Heroku; mirado en producción con sesión (solo lectura): «Conectada». Coinciden Cuatro en linea y Helicoptero;
distinto Arbol de equilibrio (Odell $ 26.000, tienda $ 21.000); 71 solo en Odell, 51 solo en la tienda (remeras y cuadros, sobre todo).
Decisiones: ninguna nueva.
Pendiente: definir el vínculo de productos y qué se hace con los que están en un solo lado.

## 2026-12-28 · Publicada la v76 (Tiendanube en solo lectura)
Rama: `feat/tiendanube` → main · Commit publicado: e256ea4 · Heroku v76, sin cambio de esquema
Hecho: publicadas la conexión y la comparación de precios. Comprobado sin sesión: `/api/health` ok, la pantalla carga y
`/api/tiendanube/status` pide sesión (401).
Decisiones: Isaías dio el OK («Publicalo»).
Pendiente: que Isaías cargue las dos variables en Heroku y mirar la comparación con precios reales.

## 2026-12-28 · Tiendanube conectada en local
Rama: `feat/tiendanube` · Sin cambios de código. Sin publicar.
Hecho: Isaías creó la aplicación a medida «Odell Dashboard» y cargó el token en `backend/.env` (el número de tienda sale de la página pública, en
`LS.store.id`). Conexión real probada: tienda «Odell», ARS, 54 productos leídos (3 sin precio, 11 ocultos). Tarjeta revisada con datos simulados en
mobile y escritorio angosto: sin fallos. En la PC Windows la base local estaba sin tablas: se crearon con `prisma db push` y se cargó el ejemplo.
Decisiones: ninguna nueva.
Pendiente: la comparación con precios reales necesita publicar la rama y cargar las dos variables en Heroku (OK de Isaías). Mejoras de la tarjeta:
aviso «Falta cargar…» muy técnico, aclarar la diferencia en productos con variantes y mostrar el error dentro de la tarjeta.

## 2026-12-28 · Tiendanube: conexión y comparación de precios, solo lectura
Rama: `feat/tiendanube` (sale de `f376650`, v75) · Commits: `30c478b` (backend y reglas), `6e99448` (pantalla). Sin publicar.
Hecho: `GET /api/tiendanube/status` y `/price-comparison` (el cliente solo hace GET) y la tarjeta de Ajustes → Integraciones con el
estado real y «Comparar precios». Empareja por nombre exacto; no guarda vínculos. Variables nuevas del servidor: `TIENDANUBE_ACCESS_TOKEN`
y `TIENDANUBE_STORE_ID`. En la PC Windows se reinstaló `backend/node_modules` (estaba incompleto). Sin cambio de esquema.
Decisiones: de Isaías: en precios manda Odell; la tienda muestra el stock de Odell menos lo reservado; cada venta se confirma antes de
entrar como pedido; se empieza sin modificar la tienda; el código lo hacen los agentes y la conversación principal orquesta (§29.6).
Pendiente: crear la aplicación a medida, cargar token y número de tienda, y probar contra la tienda real.

## 2026-12-27 · Horas exactas y tiempo en h : min : s
Rama: `feat/tiempo-exacto` · Commits: ef6e47d, f20e291 · Sin publicar, sin cambio de esquema
Hecho: las horas de producción ya no se redondean a un decimal (E152) ni pierden segundos al leer un .3mf. Campo nuevo `db-duration` (horas : minutos :
segundos) en impresión, mano de obra, diseño y modelado, armado, tiempo real y perdido de tareas y tarea nueva; las pantallas muestran «2 h 30 min».
En el celular el desglose ya no se pliega mientras se carga. Verificado: Karma 364/364, Jest 767/767, build y app local (escritorio y celular).
Decisiones: Isaías pidió horas exactas en los dos y las tres cajas. Supuesto: lavado, curado y prensa siguen en minutos.
Pendiente: OK para publicar. Los tiempos reales que calcula la app al terminar una tarea siguen a 1 decimal (§12) y la duración de las tareas de
impresión se redondea a horas enteras (§25). Productos guardados antes con horas redondeadas quedan así hasta corregirlos.

## 2026-12-27 · Publicada la v74 (cambio de estado y total del desglose)
Rama: `feat/estado-facil` → main · Commit publicado: c1b27f1 · Heroku v74, sin cambio de esquema
Hecho: publicados el menú, los botones y los íconos de estado, el arreglo de la reapertura de pedidos y el total del desglose. Comprobado sin
sesión: `/api/health` ok, dyno arriba y sin errores en los registros recientes.
Decisiones: Isaías dio el OK («Publicar todo»).
Pendiente: mirarlo en producción con sesión. E152 y si «Abiertos» debe incluir los terminados sin entregar siguen sin decidir.

## 2026-12-27 · Íconos en los pasos de estado
Rama: `feat/estado-facil` · Commit: 0fa29e7 · Sin publicar
Hecho: cada paso de estado lleva un ícono junto al texto, en los botones del panel y en el menú de la etiqueta (`components/status-icon`). Un test
avisa si se suma un paso sin ícono. Verificado: Karma 355/355, build y app local (escritorio y celular).
Decisiones: Isaías pidió los íconos.
Pendiente: OK para publicar.

## 2026-12-27 · Estado con botones en el panel desplegado
Rama: `feat/estado-facil` · Commit: 1c1cd75 · Sin publicar
Hecho: el panel que se abre en cada fila de Pedidos, Presupuestos y «pedidos recientes» del Dashboard muestra los pasos de estado como botones, con
el motivo a la vista si alguno está bloqueado. La lista de Pedidos se actualiza sin cerrar los paneles. Se angostó la columna «Pedido» para que entre
el botón «···» en ventanas de unos 1150 px.
Verificado: Karma 354/354, build y app local.
Decisiones: Isaías pidió las acciones ahí; el menú de la etiqueta se mantiene.
Pendiente: OK para publicar. Al terminar un pedido, sale de la lista porque el filtro «Abiertos» no incluye los terminados (ya era así).

## 2026-12-27 · Cambiar el estado desde la etiqueta
Rama: `feat/estado-facil` (sale de `feat/total-desglose`) · Commits: d4b89da, 544cb83 · Sin publicar, sin cambio de esquema
Hecho: tocar la etiqueta de estado abre un menú con los pasos posibles, en lista y detalle de Presupuestos y Pedidos, escritorio y celular. El más
común va destacado y lo que no se puede dice por qué. En pedidos, Empezar y Terminar mueven las tareas por la misma API que la Cola de trabajo
(permisos, insumos, reemplazos y avisos de stock). Salen los botones de estado del detalle de presupuesto.
Corregido de paso (backend): al reabrir un pedido cancelado, «Preparar pedido» quedaba cancelada; ahora vuelve a quedar en espera.
Verificado: Karma 354/354, Jest 766/766, build y recorrido en la app local (empezar, terminar, entregar, cancelar, reabrir, enviar, rechazar, aceptar).
Decisiones: Isaías eligió que en pedidos el menú mueva las tareas y respete §13. Supuesto: «Enviado» también ofrece «Volver a borrador» (ya existía en celular).
Pendiente: OK para publicar.

## 2026-12-27 · Total del desglose y revisión de la v73 en producción
Rama: `feat/total-desglose` · Commit: 37316f6 · Sin publicar
Hecho: arriba de cada composición del costo (3D y estampado; pedidos, presupuestos y formulario de producto) va «Total del desglose», la suma de sus
filas. En un producto armado con piezas aclara «sin las piezas». Diseño y Modelado no lo llevan: tienen una sola fila, que ya muestra el costo.
Verificado: Karma 340/340, build y 40 comparaciones total = filas en la app local (escritorio y celular).
Producción (v73, con sesión, sin guardar): la fila de purga sale en los 6 productos que tienen purga y las filas suman el costo. Salió E152.
Decisiones: Isaías pidió el total del desglose, no el de la línea.
Pendiente: OK para publicar; E152: ¿las horas se redondean a un decimal o no?

## 2026-12-27 · Publicada la v73 (costos por línea)
Rama: `fix/costo-unico` → main · Commit publicado: ccd463d · Heroku v73, solo frontend, sin cambio de esquema
Hecho: publicado el cálculo único de costo por línea, la impresora preferida y la purga en el margen de error, y la fila de purga. Comprobado sin
sesión: `/api/health` ok, dyno arriba, sin errores en los registros recientes y el código nuevo servido.
Pendiente: mirar un pedido y un presupuesto en producción con sesión iniciada.

## 2026-12-27 · Fila «Purga del AMS» en el desglose de la línea
Rama: `fix/costo-unico` · Sin publicar
Hecho: en pedidos y presupuestos, una línea de catálogo con purga muestra su fila (gramos y costo, solo lectura) entre Filamentos e Impresión; con ella
las filas suman el costo del producto. El formulario de producto sigue con la suya. Verificado: 2 tests (Karma 334/334), build y la app local en
escritorio y celular (Nuevo presupuesto, producto con 20 g de purga: 810 + 360 + 561 + 400 + 87 = 2.218, el costo del producto).
Pendiente: OK para publicar la rama.

## 2026-12-27 · La purga del producto entra al margen de error de la línea
Rama: `fix/costo-unico` · Sin publicar
Hecho: en pedidos y presupuestos, la purga guardada en el producto (FDM, sin piezas) suma a la base del margen de error y al «Calculado»; la leyenda la
nombra. Verificado: 3 tests (Karma 332/332), build y 600 líneas al azar: solo cambian las que tienen purga, y en ninguna el costo ni el precio guardado.
Decisiones: Isaías (2026-12-27): todo el gasto de filamento, incluida la purga, va al margen de error (§16.1.1).
Pendiente: el desglose de la línea no muestra una fila con el costo de la purga; el costo total sí la incluye.

## 2026-12-27 · La impresora preferida cuenta en todo el costo de la línea
Rama: `fix/costo-unico` · Sin publicar
Hecho: en pedidos y presupuestos, el margen de error y el «Calculado» usan la luz y la máquina de la impresora preferida del producto, igual que la fila
«Impresión». También la fila de error del formulario de producto, con la impresora elegida. Sin preferida, o si ya no existe, todo sigue igual.
Verificado: 3 tests (Karma 329/329), build y 600 líneas al azar: solo cambian las que tienen preferida, y en ninguna el costo ni el precio guardado.
Decisiones: Isaías pidió aplicar la regla en la línea (2026-12-27).
Pendiente: la purga guardada en el producto no llega a la línea de catálogo, así que su error y su «Calculado» no la incluyen (la regla sí la suma).

## 2026-12-27 · Un solo cálculo de costo por línea de pedido y presupuesto
Rama: `fix/costo-unico` · Sin publicar
Hecho: el costo de la línea se armaba por separado en la línea, el formulario, los desgloses de 3D y estampado, y las filas de filamento, impresión y
resina. Ahora sale todo de `components/order-line-cost.util.ts`, que usa las mismas funciones que el precio (`fdmProcessBreakdown` y
`estampadoProcessBreakdown`). Primero 6 tests nuevos (`order-quote-cost.spec.ts`), que pasan igual con el código viejo. Verificado: Karma 326/326,
build, 600 líneas al azar con los mismos costos y precios, y 58 recorridos de formularios contra la v72 con los mismos textos y montos.
Discrepancia sin tocar: con impresora preferida en el producto, la fila «Impresión» usa esa impresora, pero el margen de error y el «Calculado» de
la línea usan la impresora por defecto (la regla dice la preferida). El precio de catálogo no cambia; sí puede cambiar el % editado por ítem (§16.6).
Pendiente: `product-detail`, `product-pricing` y márgenes por canal del Dashboard siguen con fórmulas propias. `fix/mano-de-obra-ganancia`
toca los mismos archivos: al unirla, sacar la mano de obra en `orderLineUnitCost` (un solo lugar).

## 2026-12-27 · Limpieza, segunda tanda, y publicada la v72
Rama: `fix/codigo-sin-uso` → main · Commit publicado: 61d07b3 · Heroku v72, sin cambio de esquema
Hecho: fuera ~900 líneas de funciones y campos sin uso de pantallas activas y ~1.500 de estilos. Verificado: Karma 320/320, Jest 765/765, builds,
CSS compilado antes/después (254 selectores quitados, ninguno en uso) y capturas contra la v71 (96 pantallas y 68 recorridos de formularios) sin
diferencias por la limpieza. En producción: Dashboard, Pedidos, Ventas y Ajustes › Impresos abren bien (solo lectura).
Se dejó: llamadas de `settings.service`, billetera y ferias que tienen servidor pero no pantalla; Chats.
Visto al publicar: el proceso viejo tarda más de 30 s en cerrar por la conexión de sincronización abierta (R12/H18); la app siguió bien.

## 2026-12-27 · Limpieza de código sin uso, primera tanda
Rama: `fix/codigo-sin-uso` · Sin publicar
Hecho: fuera componentes viejos de Ventas, la pantalla vieja de Impresos, tarjeta de cliente, servicios y funciones sin uso (pantallas y servidor),
la semilla aleatoria, `tesseract.js`, `uuid`, `ts-loader`, `source-map-support`, `@eslint/eslintrc`, tres archivos basura de `backend/` y la
configuración de Firebase Hosting. Verificado: Karma 320/320, Jest 765/765, lint, los dos builds, `npm ci` con 10.9.9 y arranque en memoria.
Se dejó a propósito: ferias, Chats/Meta, `resin-line-list`, funciones con tests propios, `mysql2` y las migraciones de una sola vez.
Dudas para Isaías: ¿se sigue usando Cursor?, ¿alguien usa el manual PDF?, ¿se borran las maquetas ya hechas?, ¿la lista de resina es para algo?

## 2026-12-27 · Publicada la v71 (E147–E149 y .3mf en pedidos)
Rama: `feat/3mf-en-pedidos` → main · Commit publicado: 3d3def2 · Heroku v71, sin cambio de esquema
Hecho: push a GitHub y a Heroku. Comprobado con sesión, sin guardar nada: Ajustes abre desde el menú, Atrasados muestra 6 (con ord-7 y ord-17)
y Nuevo pedido tiene la caja .3mf. La comisión de E149 quedó cubierta por tests; no se probó en producción.
Entorno: en esta PC se instaló la CLI de Heroku (`C:\Program Files\heroku\bin`), con sesión de odellprint3d@gmail.com.
Pendiente: un .3mf multicolor real y la subida real del archivo a Adjuntos.

## 2026-12-27 · Cargar un .3mf en pedidos y presupuestos
Rama: `feat/3mf-en-pedidos` (sale de `fix/prueba-v70`) · Sin publicar
Hecho: caja .3mf en cada línea 3D a medida: completa filamentos, colores, gramos y horas; una placa o todas sumadas; el archivo queda en Adjuntos (§30.1).
Solo frontend, sin cambio de esquema. Karma 320/320 y build de producción OK. Probado en local (backend en memoria, almacenamiento simulado): pedido en
escritorio sin guardar, presupuesto en celular guardado con gramos, horas, precio y adjunto.
Decisiones: de Isaías: elegir una placa o sumarlas todas. De Claude: la purga se suma a los gramos de cada filamento, porque la línea no tiene dónde guardarla.
Pendiente: probar con un .3mf multicolor real y la subida real a Firebase.

## 2026-12-27 · Corregidos E147, E148 y E149
Rama: `fix/prueba-v70` · Commits: 8916301, e4601e8, af4ee6f · Sin publicar
Hecho: Ajustes abre desde el menú; «Atrasados» incluye los terminados sin entregar; la venta avisa si la comisión supera el total. Un test por falla,
que falla con el código viejo. Los implementó Claude: `cursor-agent` no está instalado en esta PC.
Corrección: en E149 el servidor no rechazaba nada; el formulario recortaba la comisión al total sin avisar.
Entorno: el proyecto está en `D:`, muy lenta; `frontend/node_modules` estaba incompleto. Tests y builds se corrieron en una copia temporal en `C:`.
Pendiente: E150 (ferias) y E151 (borrador de presupuesto).

## 2026-12-27 · Prueba de la v70 en producción con sesión
Rama: `fix/prueba-v70` · Commits: sin commit (solo docs)
Hecho: recorrido de solo lectura con la sesión de Isaías, en escritorio (1366 px) y en parte de las pantallas en celular (375 px); no se guardó nada.
Bien: login con Google, balance por área con bruto/comisiones/neto, ferias en el Calendario, margen del área en el producto, stock en
mostrador, seña mayor al total, avisos de cambios sin guardar (pedido, venta, Ajustes), «Volver a borrador» en un Rechazado, gzip.
Fallas: E147 (Ajustes en blanco al entrar por el menú, regresión de `7e7418b`), E148 (atrasados: 6 contra 4), E149 (comisión sin aviso).
Decisiones: ninguna.
Pendiente: corregir E147–E149. Sin probar: lo que exige guardar (cierre de feria, caja negativa, seña rechazada), un usuario
que no sea admin, y «Atrás» en un Android real.

## 2026-12-13 · Arreglos de la auditoría y decisiones del área ejecutiva (Heroku v70)
Rama: `release/2026-12-13` (une `fix/persistencia-carga-fallida`, `fix/compresion-gzip`, `fix/tareas-por-linea`,
`fix/costo-ventas-y-comision`, `feat/mostrador-comision-billetera`, `feat/ferias-y-calendario`, `feat/permisos-admin`,
`fix/atras-android-y-sena`, `feat/ui-decisiones-ejecutivas` y las reglas). Sin cambio de esquema; dependencia nueva `compression`.
Hecho: fase 1 sin decisiones (S2, gzip, Atrás de Android, seña, costo/comisión en ventas, tareas cruzadas). Fase 2: Isaías,
de vacaciones, delegó en un área ejecutiva de 5 agentes (`.claude/agents/ejecutivo-*.md`) que votó 22 propuestas: 19 aprobadas,
la 2 sin mayoría (queda para Isaías), la 6 rechazada (cantidades sin cambios). Detalle en `docs/DECISIONES-EJECUTIVAS-2026-12-13.md`.
Tests: backend 765/765, frontend 305/305, builds y lint OK; API local OK. El panel del navegador no abrió localhost: sin prueba visual.
Decisiones: del área ejecutiva por delegación de Isaías; Isaías puede revertir cualquiera.
Pendiente: probar en producción con sesión; «Actualizar precios»; lista de pendientes en ESTADO.

## 2026-12-13 · Deploy del error fuera del margen (Heroku v69)
Rama: `main` (`9a829a5`) · Commits: este (estado/bitácora).
Hecho: traído `origin/main` (fix §16.1.1 + docs) y publicado en Heroku v69; sin cambios de esquema ni lockfile. La app responde 200.
Pendiente: probar la fórmula nueva en producción con sesión.

## 2026-12-13 · Fix de la fórmula en GitHub main; traspaso de la sesión en la nube
Rama: `docs/traspaso-2026-12-13` · Commits: este. `main` en GitHub = `9a829a5`.
Hecho: con OK de Isaías se subió `fix/error-fuera-del-margen` a GitHub `main` (`9a829a5`). Heroku sigue en v67: desde la nube no hay
CLI, remoto ni credenciales, y no hay deploy automático; falta `git push heroku main` desde la compu (sin db:push) y después
«Actualizar precios». Se creó el entorno de nube `dashboard-odell-primary` (GitHub + Heroku), sin clave cargada. Traspaso completo
en `docs/contexto/TRASPASO-2026-12-13.md` y reportes de la auditoría en `docs/qa/auditoria-2026-12-11/`.
Decisiones: Isaías, 2026-12-13: la mano de obra no es costo, cuenta como ganancia (costo sin MO, precio igual; interpretación a
confirmar). En curso en `fix/mano-de-obra-ganancia`, sin push.
Pendiente: publicar en Heroku; qué % mostrar (200 % o 154 %); revisar el fix de mano de obra; las 13 decisiones del traspaso.

## 2026-12-11 · Error del proceso fuera del margen del área + auditoría completa
Rama: `fix/error-fuera-del-margen` · Commits: `4a80715` (fórmula) y este (bitácora/estado). Sin deploy.
Hecho: precio del proceso = (material + purga + luz + máquina) × (1 + margen del área) + error + mano de obra; costo, insumos
(× 2 + error), packaging y MO sin cambios. Backend y frontend dan lo mismo (ejemplo 43.339 / 200 % / error 10.001: $130.017 → $110.015).
BUSINESS-RULES §16.1.1/§16.3/§16.6/§25.6 y PRECIOS-Y-COSTOS al día. Tests backend 735/735, frontend 299/299, builds OK.
Auditoría con 8 agentes (arquitectura, rendimiento, lógica back/front, UX/UI, diseño, app levantada en local con MariaDB): 114 hallazgos
(3 críticos, 20 altos). Reporte: https://claude.ai/artifact/1NmCYkMJWoL3g1brtCWBC6. Lo más grave: una tabla secundaria puede borrarse
al arrancar si su carga falla (deploy con cambio de esquema antes de `db:push:heroku`); cada guardado reescribe tablas enteras en una
transacción de 5 s; ~21 de 140 endpoints de escritura controlan permisos.
Decisiones: Isaías, 2026-12-11: el error del proceso no pasa por el margen del área; el error queda como costo al cerrar el pedido.
Pendiente: qué % mostrar (200 % o 154 %) donde se calcula total/costo − 1; usar «Actualizar precios» después de publicar; decisiones
listadas en el reporte. La base es MySQL (JawsDB, adapter mariadb), no Postgres.

## 2026-12-07 · Publicada la baja de Netlify (Heroku v67)
Rama: `chore/publicar-baja-netlify` (merge de `chore/baja-netlify` sobre main) · Commits: `f316ad1` en main y Heroku v67
Hecho: con OK de Isaías se publicó la baja de Netlify (sin `netlify.toml`, scripts ni docs de Netlify; sin cambios de esquema). Conflictos
solo en ESTADO y BITÁCORA (se dejó la versión de main, que ya tenía el texto). Builds OK; `/api/health` y la app 200.
Después (con OK de Isaías): borradas las ramas ya unidas, local y GitHub; quedan `main` y `feat/v6-mercadopago`.

## 2026-12-07 · Criterio único de «Precio fijo»
Rama: `fix/costo-ganancia-ajustes` · Commits: este (publicado con OK de Isaías, sin cambios de esquema)
Hecho: fijo = solo si se guardó marcado (`suggestedPrice > 0`), con `isFixedPriceProduct` en listado, tarjetas, filtro, detalle y
formulario. Un precio guardado distinto del calculado sin la marca es «desactualizado»: el formulario abre en «Calculado» con «Usar
precio calculado», el detalle muestra «Precio calculado» y «Precio guardado (desactualizado)», y sigue en «Actualizar precios». Se quitó
el pase automático a Fijo (E134) y su guard. Arreglo: las filas extra del detalle no se proyectaban (`ng-content select="tr"` con `@if`).
Probado en local con prod-6 (calculado $8.684 = backend, guardado $3.934). Tests frontend 295, backend 732.
Decisiones: Isaías, 2026-12-07: precio fijo solo si se marcó (reemplaza la regla general de E134).
Pendiente: los productos de producción que son fijos de verdad hay que volver a marcarlos «Precio fijo» y guardarlos (ya estaba pendiente).

## 2026-12-07 · Ajustes de costo, % y total por ítem tras probar en producción
Rama: `fix/costo-ganancia-ajustes` · Commits: este (publicado con OK de Isaías, sin cambios de esquema)
Hecho: un agente probó §16.6 en producción con Chrome (sin guardar nada): las cuentas cierran en producto, presupuesto y pedidos.
Se corrigió: Esc en un campo de %/total ya no abre «Descartar cambios»; el resumen del presupuesto/pedido (aside 390 px) y la tabla de
precio en mobile (filas apiladas ≤480 px) ya no se cortan; el detalle de producto muestra «Precio calculado» y el guardado cuando
difieren; abrir y cancelar un producto ya no pregunta por cambios (re-baseline tras el pase automático a «Precio fijo», E134); el
diálogo de producto no cambia de layout con cambios pendientes (causa probable de la vuelta a «Precio fijo»). Probado en local
(1366 y 375 px). Tests frontend 296, build OK.
Pendiente: decidir con Isaías si unificar el criterio de «Precio fijo» entre listado (`suggestedPrice`) y formulario (E134); la vuelta
a «Precio fijo» es hipótesis (no se reprodujo). Raros de antes: «Saldo antes del despacho» ignora la seña; «A precio de lista ganarías»
igual a la ganancia final; valores en $0 un instante al abrir Editar producto.

## 2026-12-06 · Deploy de costo, % y total por ítem (Heroku v64)
Rama: `feat/costo-ganancia-por-item` · Commits: `5497bcc` en `main` y Heroku v64
Hecho: con OK de Isaías, push a origin y a Heroku, y `db:push:heroku` sin pérdida de datos (agregó `process_margin_percent`).
Verificado: `/api/health` y la app 200, `/api/products` pide sesión (401) y sin errores en los logs.
Pendiente: probar en producción con sesión iniciada. `chore/baja-netlify` sigue sin publicar (sus docs ya están en `main`).

## 2026-12-06 · Costo, % de ganancia y total por ítem (§16.6)
Rama: `feat/costo-ganancia-por-item` (desde `main` 847be6e) · Commits: `814251d` (backend), `943f9a6` (frontend), este (docs). Sin publicar; **hay cambio de esquema** (`products.process_margin_percent`, nullable).
Hecho: en la caja de precio de producto, presupuesto y pedido (formulario y detalle, escritorio y mobile) cada ítem muestra
costo, % y total; el % y el total se editan con `db-inline-number` (parece texto hasta que se toca). Producto: tabla
Ítem | Costo | % | Total (insumos, packaging, piezas, «Impresión / proceso» con desglose, mano de obra); el % se guarda en
`marginPercent` de cada línea/pieza (JSON) y `processMarginPercent`; sin ajuste los precios no cambian (specs de paridad).
Presupuesto/pedido: caja de línea y resumen sincronizados, descuento en fila aparte; detalles editables y guardan por PATCH.
Diseño/modelado: costo una vez por línea e impresión por unidad (frontend y backend). Maqueta `docs/maquetas/costo-ganancia-por-item.html`;
diseño en el lienzo, página «Costo y ganancia por ítem» (12 artboards). Probado en local: producto (guardar, reabrir, «Por defecto»),
pedido ord-14 (editar y volver a $260), presupuesto nuevo, mobile del detalle de pedido. Tests: backend 732, frontend 294; builds OK.
Decisiones (Isaías, 2026-12-06): sigue Calculado con % guardado por ítem; mano de obra 0 % fija; descuento en fila aparte; detalle de
pedido editable salvo Entregado/Cancelado; diseño una vez por línea; insumo suelto editable; por ahora cualquier usuario cambia el %.
Supuestos: detalle de presupuesto editable en borrador/enviado; total de línea redondea el precio unitario a pesos (puede dar 50,2 %).
Pendiente: publicar con OK (push origin → heroku → `db:push:heroku`; entre el push y el db push los productos no cargan, conviene
correrlo enseguida). e2e de productos actualizado pero sin correr. cursor-agent con sesión vencida (`agent login`). Getters sin uso en
`order-form-line` y `quote-detail` (`lineSubtotal`); scss de `order-detail` pasa el presupuesto de 12 kB (warning).

## 2026-12-06 · Baja de Netlify y login con Google en Heroku
Rama: `chore/baja-netlify` · Commits: este (sin publicar, sin cambios de esquema)
Hecho: el login con Google fallaba en Netlify (authDomain de Firebase, Chrome bloquea) y en Heroku daba
`redirect_uri_mismatch`: la URI del 2026-12-04 nunca se había guardado en el cliente OAuth. Se agregaron
el origen y `/__/auth/handler` de Heroku; Isaías entró bien y se recorrieron 14 pantallas con sesión, sin
errores. Borrado el sitio `odell-dashboard-v2` de Netlify. Quitados `netlify.toml`, `frontend/.netlify/`,
scripts `deploy` y docs de Netlify (DEPLOY-FRONTEND.md reescrito para Heroku).
Decisiones: Isaías pidió usar solo Heroku y dar de baja Netlify (2026-12-06).
Con OK de Isaías, Netlify salió de `CORS_ORIGINS` en Heroku (v62; app y `/api/health` responden 200).
Pendiente: publicar la rama cuando haya otro deploy.

## 2026-12-04 · Deploy del login con Google (Heroku v61)
Rama: `fix/login-google-dominio` · Commits: `847be6e` (main y Heroku v61, sin cambios de esquema)
Hecho: Isaías cargó la URI `/__/auth/handler` de Heroku en el cliente OAuth y dio el OK. Push a origin y heroku;
en producción `/__/auth/iframe` y `/__/auth/handler` responden 200 con las páginas de Firebase.
Pendiente: que Isaías pruebe «Continuar con Google» en compu y en la APK.

## 2026-12-04 · Login con Google no pasaba en Heroku
Rama: `fix/login-google-dominio` · Commits: este (sin publicar, sin cambios de esquema)
Hecho: en Heroku el popup de Google fallaba con `auth/network-request-failed` (iframe.js); los avisos COOP
de `window.closed` son ruido. Causa: `authDomain` en `dashboard-odell-2.firebaseapp.com` y Chrome bloquea el
almacenamiento entre dominios. El backend ahora reenvía `/__/auth/*` y `/__/firebase/*` a Firebase
(`backend/src/common/firebase-auth-proxy.ts`) y en `*.herokuapp.com` el front usa su propio host como `authDomain`.
Probado con curl en local (`/__/auth/iframe` 200); build, lint y 712 tests OK.
Decisiones: Isaías pidió el arreglo de fondo (2026-12-04).
Pendiente: Isaías agrega `https://odell-dashboard-api-bf200c02a0c9.herokuapp.com/__/auth/handler` como URI de
redirección del cliente OAuth web en Google Cloud; publicar (con OK) y probar el login.

## 2026-12-03 · Insumos titilaba en bucle (Heroku v60)
Rama: `fix/bucle-insumos` · Commits: `25e6ca7` (main y Heroku v60, sin cambios de esquema)
Hecho: Isaías vio Insumos titilar al guardar un insumo. Bucle confirmado en producción (cientos de pedidos):
al cargar insumos el front hace POST `/print-jobs/reconcile-missing-supplies`; el interceptor de realtime
avisaba siempre un cambio en `print-jobs` (y guardaba colecciones), Insumos escucha ese scope y recargaba.
Ahora esa ruta no se rastrea (`route-registry.ts`); el servicio ya avisa solo si bloqueó algo. Jest OK.
Verificado en producción: al abrir Insumos cada pedido sale una sola vez (antes, cientos).
Pendiente: nada de esta tarea.

## 2026-12-03 · Pantalla en blanco tras un deploy: recarga automática (Heroku v59)
Rama: `fix/recarga-version-nueva` · Commits: `4280fa7` (publicado en main, Netlify y Heroku v59)
Hecho: Isaías reportó Netlify en blanco. El sitio y la API andaban; la causa probable es una pestaña
abierta desde antes del deploy: pide chunks que ya no existen, Netlify devuelve index.html (rewrite
`/*`) y el import falla. Ahora `core/routing/chunk-error.handler.ts` (enganchado con
`withNavigationErrorHandler`) recarga la página en la URL destino, como máximo una vez cada 10 s
(marca en sessionStorage). Build y 5 tests OK.
Después del deploy, Netlify responde intermitente «Site not found» (404) para el sitio y sus archivos;
statuspage de Netlify sin incidentes. Panel revisado: deploy `4280fa7` publicado, sitio activo, plan
gratis con 134/300 créditos (cada deploy de producción cuesta 15; van 11 en diciembre). Otro sitio de
la cuenta (entretiempoapp) responde siempre 200: la falla es de Netlify con este sitio, en sus dos
servidores. Heroku v59 anda bien y sirve la app completa.
Decisiones: de Isaías: usar solo Heroku. Netlify queda publicando hasta regenerar la APK (abre su URL).
Heroku sirve assetlinks, manifest y rutas; Google acepta su dominio (se llegó a la pantalla de Google).
APK 1.0.1 (versionCode 2) regenerada hacia Heroku con la misma clave (huella 90:A4…D7:83, igual a la de
`assetlinks.json` de Heroku; la API de Digital Asset Links de Google lo confirma). En `~/Escritorio/Odell.apk`.
Pendiente: instalarla en el teléfono (actualiza la vieja) y después dar de baja Netlify (con OK); probar la recarga
con una pestaña vieja tras un deploy. No cubre chunks del preloading fuera de una navegación.

## 2026-12-03 · Meta: datos del negocio y app «Odell» (en curso)
Rama: — · Commits: sin commit (solo configuración en Meta)
Hecho: en el portfolio ISA 3D se cargó «Información del negocio» con los datos de la constancia de
ARCA de la titular del monotributo, el teléfono de Odell y la tienda de Tiendanube como sitio web.
Isaías se registró como desarrollador; se creó la app «Odell» (Meta for Developers, portfolio ISA 3D)
con casos de uso Messenger, Instagram y WhatsApp.
Decisiones: nombre legal = titular del monotributo (no «Odell»); verificación del negocio para después
(Meta dice que hoy no es obligatoria).
Pendiente: Paso 2 de WhatsApp en la app: webhook (URL de Heroku `/api/meta/webhook` + `META_VERIFY_TOKEN`,
que antes hay que cargar en Heroku), registrar el número de Odell (deja de andar en la app del celular),
usuario del sistema con token permanente y variables META_* en Heroku. Marcar la página de Odell como
principal del portfolio. El CUIT en Meta lo carga Isaías.

---

## 2026-12-03 · Lector .3mf probado con un archivo real y corregido (Heroku v58)
Rama: fix/3mf-lector → main · Commits: 4da625e
Hecho: SantaSplit4.gcode.3mf de Isaías (5 placas, un color cada una): gramos (6,35 · 13,98 · 1,79 · 2,13 · 5,21) y horas iguales a `slice_info.config`. Dos fallas corregidas en `bambu-3mf.parser.ts`: entidades XML sin decodificar en los nombres de placa («&amp;») y `T1000`/`T255`/`M620 S255` contados como cambios de color (ahora se ignoran herramientas ≥ 255, también en `listToolTransitions` de la purga). Karma 235/235, build prod OK. Heroku v58.
Decisiones: ninguna nueva.
Pendiente: probar un .3mf multicolor real (purga estimada) y la pantalla de productos con el archivo cargado.

## 2026-12-03 · Placas del .3mf publicadas (Heroku v57)
Rama: feat/3mf-placas → main · Commits: 7baf2cb, 2f7dad0 (merge de main)
Hecho: elegir placa del .3mf y «Generar todas las placas» como combo (§30), solo frontend, sin cambios de esquema. Build prod OK y Karma 233/233. Heroku v57; Netlify se publica con el push a `main`.
Decisiones: de Isaías: publicarla igual, aunque todavía no se había probado con un .gcode.3mf real (avisado antes).
Pendiente: probar con un .gcode.3mf real de Bambu Studio en producción; si falla, corregir en rama nueva.

## 2026-12-03 · Limpieza de carpetas y ramas; logo en el login mobile
Rama: feat/front-en-heroku → main · Commits: e54ad0c, 1582493 · Heroku v56
Hecho: login mobile con el lobo (`logo.png` sobre cuadro blanco) en vez de la «O»; probado en local. Quitados los worktrees dashboard-sync, dashboard-rediseno, dashboard-v6, dashboard-3mf y los de `.claude/worktrees/`. Unida la regla de Meta de `claude/happy-volhard` (titular Lorena, §28.1; conflicto resuelto dejando las dos reglas). Borradas 24 ramas ya unidas (13 también en GitHub). `feat/v6-mercadopago` y `feat/3mf-placas` no estaban en GitHub: subidas.
Decisiones: de Isaías: una sola carpeta; Mercado Pago y placas .3mf siguen en sus ramas porque todavía no funcionan.
Pendiente: terminar Mercado Pago y placas. Publicado con OK de Isaías: Heroku v56, lobo visible en el login mobile de producción.

## 2026-12-03 · El frontend también se sirve desde Heroku (sin cartel de Netlify)
Rama: feat/front-en-heroku → main · Commits: e7027f2
Hecho: Netlify empezó a mostrar «Powered by Netlify» (plan gratis, no se puede apagar). La app de Heroku ahora construye el frontend en `heroku-postbuild` y lo sirve (`backend/src/common/static-frontend.ts`): fallback a index.html, cache como `netlify.toml`, `.well-known/assetlinks.json`; helmet con COOP desactivado para el popup de Google. Dominio de Heroku agregado a los dominios autorizados de Firebase Auth. Heroku v55 (dyno Basic, slug 191,7 MB): `/`, `/dashboard`, assetlinks, manifest y `/api` responden bien; sin cartel. Cuenta de Heroku: odellprint3d@gmail.com (credenciales del CLI renovadas con `heroku login`).
Decisiones: de Isaías: mudar el frontend a Heroku; no borrar Netlify por ahora.
Pendiente: que Isaías pruebe el login (Google y email) en la URL de Heroku; regenerar la APK apuntando a Heroku; después decidir si se da de baja Netlify.

## 2026-11-22 · Sincronización instantánea entre pantallas (SSE) publicada
Rama: feat/sync-instantanea → main · Commits: 131594c
Hecho: `GET /api/events/stream` (SSE, ping cada 25 s); el frontend lo lee con fetch + token, no pollea mientras está abierto, se reconecta solo (1, 2, 5, 15 s) y recupera lo perdido con `/events/poll`. Activada por defecto; el interruptor de Más la apaga por dispositivo. El log HTTP no registra cada mensaje del stream. Probado en local con la base de Odell: un cliente creado desde afuera aparece en 0,3 s; reconecta tras reiniciar el backend. Jest 709, Angular 224. Heroku v54 sin cambios de esquema; Netlify con el bundle nuevo; en producción el stream responde 401 sin token.
Decisiones: de Isaías: Odell abierto en 3 lugares, los cambios se tienen que ver al instante; SSE (no WebSocket ni servicios externos); activada por defecto (§25.11).
Pendiente: si el token vence con el stream abierto, sigue hasta que se corte; con más de un dyno los eventos no cruzan entre dynos (haría falta Redis). Base local `odell_dashboard` actualizada a mano con lo del v6, Meta y `payment_links` (backup previo en el scratchpad de la sesión); la app de `../dashboard-v6` ahora usa esa base. Rama `feat/3mf-placas` (7baf2cb, elegir placa y «Generar todas las placas», §30) sin publicar: falta un .gcode.3mf real. Fase 2 MP (`feat/v6-mercadopago`, 4727d47) espera credenciales de prueba de Isaías.

## 2026-11-21 · Diseño v6 fase 1 publicado (Integraciones, factura C, Ventas) + unión con Meta
Rama: feat/v6-integraciones → main · Commits: ed04afb, bb2d4eb (merge de main con Chats/Meta), c333d5d
Hecho: Ajustes → Integraciones única (Meta: webhook, canales y plantillas; Mercado Pago con comisión %; ARCA con punto de venta y tope; Tiendanube «Próximamente»). Comisión por defecto MP en pagos, seña, mostrador y feria (`retail_sales.fee`). «Avisar por WhatsApp» en pedido y presupuesto: envía plantilla por Meta desde el número de Odell, «Copiar mensaje» siempre; queda en el historial del pedido (`activity_history`). Factura C manual en pedidos y ventas (número único). Ventas: canal, costo, ganancia neta, factura, chips por canal y «Sin facturar», KPIs Facturado y últimos 12 meses contra el tope, export .xlsx (`write-excel-file`); mobile con canal, neto y factura por fila. `whatsAppDigitsAr` normaliza a 549 sin 15. Jest 706, Angular 216. Heroku v53 + `db:push:heroku` sin pérdida de datos. Ronda completa escritorio/mobile en local: todo opera igual; fallos E139–E146.
Decisiones: de Isaías: fases (1 sin servicios externos; después MP links, Tiendanube, ARCA); factura manual solo C; comisión MP como valor por defecto; ferias una fila por venta; facturado últimos 12 meses por fecha de factura; export Excel; mobile adaptado sin artboards; aviso por Meta en vez de wa.me. Reglas en §29 (la §28 es Meta).
Pendiente: cliente con teléfono pero sin chat no se puede avisar por Meta (solo copiar); quote-detail conserva el botón wa.me viejo; paridad mobile (Productos sin Carrito/Actualizar precios/+Categoría; escritorio sin chips «Con saldo» ni saldo por cliente); fases 2–4; probar en producción con sesión.

## 2026-11-19 · Deploy de márgenes unificados
Rama: feat/margen-total-listado → main · Commits: a779cde
Hecho: tests y builds OK (Jest 565, Angular 190). Push a origin main y Heroku v51, sin cambios de esquema. `/api/health` 200; Netlify con bundle nuevo.
Decisiones: Isaías pidió publicar al terminar.
Pendiente: probar en producción con sesión iniciada.

## 2026-11-19 · Márgenes unificados: margen total y «Debajo del calculado»
Rama: feat/margen-total-listado · Commits: ver `git log` (feat(productos))
Hecho: el aviso «Se vende a pérdida» usa el margen total (taza $4.000 → −19 %). El aviso, el filtro y las alertas del Dashboard marcan productos con precio de venta < calculado (diferencia ≥ $1, orden por mayor diferencia en $); chip y textos «Debajo del calculado»; un solo aviso con total = chip y detalle «N se pueden recalcular · N tienen precio fijo». Dashboard: margen total en color, «$X debajo del calculado», barra precio ÷ calculado; ranking en color. QA OK escritorio y mobile; la taza quedó en Calculado $7.822. Jest 565, Angular 190.
Decisiones: de Isaías: unificar con el margen total; el filtro marca los productos debajo del calculado aunque ganen.
Pendiente: `product-detail`, `product-pricing` y márgenes por canal del Dashboard con otras fórmulas; el chip «Precio fijo» del filtro mostró 0 con un fijo (sin confirmar).

## 2026-11-19 · Margen total en el listado y en colores
Rama: feat/margen-total-listado · Commits: ver `git log` (feat(productos))
Hecho: las tarjetas del listado (escritorio «Margen total», mobile «M. total») muestran el margen total; verde si hay ganancia, rojo si es negativo, neutro en 0, igual en caja de precio, detalle de producto, barra fija mobile y detalle de pedido (amarillo → rojo). QA: taza 59 % verde, Remera DTF −65 % rojo, Taza Frozen −25 % rojo, fijo $4.000 −19 % rojo. Angular 184.
Decisiones: de Isaías: margen total en la barra de cada producto, verde con ganancia y rojo negativo.
Pendiente: el aviso «Se vende a pérdida» del formulario usa la fórmula vieja (−21 % contra −19 %); «Alertas de margen» del dashboard muestra el margen del proceso (−853 %) y el ranking otro número (44 %); el filtro «Bajo margen» incluye productos con ganancia que no llegan al objetivo.

## 2026-11-19 · Deploy de packaging, precio fijo y márgenes
Rama: feat/packaging → main · Commits: 57e6510
Hecho: tests y builds completos OK (Jest 565, Angular 179). Push a origin main y Heroku v50; `db:push:heroku` sin ACCEPT_DATA_LOSS («in sync»). `/api/health` 200; Netlify sirve el bundle con packaging.
Decisiones: Isaías pidió publicar.
Pendiente: marcar de nuevo como «Fijo» los productos con precio fijo en producción antes de usar «Recalcular precios»; probar packaging en producción con sesión iniciada.

## 2026-11-19 · Packaging en mostrador y devoluciones
Rama: feat/packaging · Commits: ver `git log` (docs)
Hecho: regla anotada en §27.5; no requiere código (la venta de mostrador ya no descontaba packaging).
Decisiones: de Isaías: la venta de mostrador no descuenta packaging; al devolver una venta el packaging se ajusta a mano.
Pendiente: —

## 2026-11-19 · Tabla de líneas del pedido completa a 1280 px
Rama: feat/packaging · Commits: ver `git log` (fix(pedidos))
Hecho: columna lateral del detalle de pedido de 260–320 a 220–250 px; a 1280 px la tabla de líneas (639 px) entra en su caja (641 px) sin scroll. «P. unit.» alineado a la derecha. El formulario de Pagos pasó a una columna y los medios de pago hacen wrap («Mercado Pago» se cortaba). QA OK a 1280, 950, 800 y 375 px.
Decisiones: de Isaías: ensanchar la caja de líneas.
Pendiente: a 950 y 800 px la tabla sigue con scroll interno (layout de una columna angosta a 950 px).

## 2026-11-19 · Columna «Margen total» en el detalle de pedido
Rama: feat/packaging · Commits: ver `git log` (feat(pedidos))
Hecho: la tabla de líneas de escritorio tiene «Margen total» antes de «Subtotal», con el mismo valor y colores que el pill mobile y «—» sin costo. QA: ord-66 59 % verde; ord-34 100 % y 67 %; ord-10 y ord-11 «—»; sin scroll de página a 800 y 375 px. Angular 179.
Decisiones: de Isaías: agregar la columna en escritorio.
Pendiente: —

## 2026-11-19 · Cancelar de precios en bloque y tabla del pedido
Rama: feat/packaging · Commits: ver `git log` (fix)
Hecho: «Cancelar» de «Actualizar precios en bloque» no avisaba al padre; ahora cierra (escritorio y mobile). El parpadeo era el reseteo + nueva vista previa de cada clic. Detalle de pedido: la grilla usa `minmax(0, 1fr)` bajo 900 px y la tabla de líneas scrollea dentro de su caja; líneas mobile con wrap. QA OK a 800 px y 375 px. Angular 175.
Decisiones: Isaías pidió arreglarlos.
Pendiente: historial de precios de pedido entregado muestra cambio sin cambio de total.

## 2026-11-19 · Precio fijo persistido y márgenes viejos restantes
Rama: feat/packaging · Commits: ver `git log` (fix(productos))
Hecho: el precio fijo (`suggestedPrice`) no se guardaba en MySQL (sin columna ni mapper): se perdía al reiniciar y «Actualizar precios en bloque» no listaba fijos. Columna nueva `products.suggested_price` (local con ALTER aditivo). `priceForTarget` = precio calculado por la calculadora; la confirmación de «Recalcular precios» lista producto, actual → nuevo; el detalle de pedido muestra «Margen total» por línea; la tarjeta usa la respuesta de guardar. QA: fijo $9.000 persiste tras recargar y entra al bloque; tarjeta 832 % / 100 % sin recargar; ord-66 línea 59 %.
Decisiones: de Isaías: seguir con los márgenes viejos. Supuesta: en el pedido, la pastilla del margen total es verde si ≥ 0 y amarilla si es pérdida.
Pendiente: `db:push:heroku` (`suggested_price`); en producción ningún producto tiene el fijo guardado: hay que marcarlos de nuevo, y hasta entonces «Recalcular precios» los pisa; «Cancelar» de «Actualizar precios en bloque» no cierra y el listado parpadea; historial de precios de un pedido entregado muestra cambio aunque el total no cambió.

## 2026-11-19 · Margen del proceso y margen total
Rama: feat/packaging · Commits: ver `git log` (feat(productos))
Hecho: se reemplazó «Margen real (sin mano de obra)» por dos cifras (§16.1.1 «Márgenes que se muestran»): margen del proceso (precio − MO − insumos − packaging, sobre material+purga+luz+máquina+error; en combo, sobre las piezas), comparado con el objetivo y usado por el aviso de «precio bajo el margen», y margen total (ganancia ÷ costo total). Backend manda `processCost` y `nonProcessPrice`; helpers en `product-margin.util.ts` (front y back). Caja de precio, detalle, tarjetas y barra mobile. QA: taza 100 %/59 %, fija $9.000 832 %/83 %, Remera DTF 189 %/106 %, Árbol 182 %/151 %; el aviso ya no incluye la taza. Jest 562, Angular 174.
Decisiones: de Isaías: el objetivo se compara con el margen del proceso; el margen total es otra cifra. Supuesta: el margen total incluye la mano de obra en el costo.
Pendiente: `priceForTarget` de las alertas sigue con el cálculo viejo; `order-detail` muestra el margen por línea con la fórmula vieja; un producto recién guardado usa el margen viejo hasta recargar la lista; «Actualizar precios en bloque» dice que no hay productos con precio fijo (sin revisar); prod-hx570-11 y prod-hx570-13 tienen precios guardados lejos del calculado.

## 2026-11-19 · Precio calculado sin campo para escribir
Rama: feat/packaging · Commits: ver `git log` (feat(productos))
Hecho: en la caja de precio del producto (y combo), en modo Calculado el precio unitario se muestra como texto, sin input; el campo solo aparece en Fijo (con «Volver al sugerido»). QA OK a 800 px y 375 px en prod-45 y prod-54. Angular 167.
Decisiones: de Isaías: «en precio calculado, sacá el input para poner un precio».
Pendiente: tras Fijo → escribir → «Volver al sugerido», Cancelar pide «Descartar cambios» aunque el valor quedó igual.

## 2026-11-19 · «Calculado» con precio fijo muestra el calculado real
Rama: feat/packaging · Commits: ver `git log` (fix(productos))
Hecho: el preview del formulario de producto usaba el fijo y «Calculado $X» mostraba el fijo; ahora el preview ignora el fijo (`ignoreFixedPrice` en `product-form-pricing.service.ts`). QA: prod-45 fijo $9.000 → «Calculado $ 7.822», combo prod-54 → $ 9.072, reabrir no cambia de modo, Remera estampada DTF abre en Fijo $25.000. Angular 165.
Decisiones: Isaías pidió corregirlo.
Pendiente: parpadeo en $0 al abrir la edición; la lista de productos no siempre deja ver si es Fijo o Calculado.

## 2026-11-19 · Precio fijo = precio final en todos los productos
Rama: feat/packaging · Commits: ver `git log` (feat(precios))
Hecho: con precio fijo, el fijo es la lista final en FDM, resina, estampado y combos: no suma insumos × 2, packaging × 1,25 ni armado; el costo sigue completo. Backend (`cost-calculator.service.ts`) y frontend (`priceWithSupplies`, formulario, líneas de pedido: quitar packaging de una línea con fijo solo baja el costo). En modo Fijo la caja de precio no muestra «Cómo se arma el precio calculado» ni notas de insumos. QA: prod-45 fijo $9.000 exacto (costo $4.911), pedido sin cambio de precio al quitar la caja, combo fijo $10.000 exacto; prod-45 quedó de nuevo en calculado. Jest 559, Angular 163.
Decisiones: de Isaías (§16.1.1): la regla del combo («el fijo es la lista») vale para todos los productos con precio fijo.
Pendiente: los productos con fijo guardados antes siguen con su lista vieja (fijo + insumos) hasta recalcular; el texto «Calculado $…» bajo el precio unitario muestra el fijo en vez del calculado; en el combo, «Suma de piezas» de la tarjeta y del editor no coinciden.

## 2026-11-19 · Packaging (§27)
Rama: feat/packaging · Commits: ver `git log` (feat(packaging))
Hecho: categoría de insumo «Packaging»; campo `packagingSupplies` en producto, ítem de pedido y de presupuesto, y `sumPiecesPackaging` en producto (columnas JSON/bool nuevas, en local agregadas a mano). Sección «Packaging» debajo de «Insumos» en producto, líneas de pedido y presupuesto (selectores separados). Costo = valor; precio = valor × 1,25 sin margen de error, mismo cálculo en backend y frontend (paridad). Combo: packaging propio + tilde «Sumar el packaging de las piezas» (apagado); las piezas entran sin su packaging. Stock al entregar (`packaging-delivery.util.ts`) y refresco de Insumos tras entregar. Detalle de producto con línea «Packaging». QA en local: prod-45 +$1.000 costo / +$1.250 precio, combo prod-54 con y sin tilde, entregas ord-66/ord-67 descuentan cajas, presupuesto qpe-37. Jest 556, Angular 159, builds OK.
Decisiones: de Isaías (§27): × 1,25 sin error, por producto y por línea editable, opcional, stock al entregar, tilde de piezas apagado. Supuestas: combo con precio fijo no suma packaging (como los insumos), en los demás tipos va encima del fijo; combo anidado cuenta solo el packaging propio de cada pieza; sin reversión de stock al cancelar.
Pendiente: venta de mostrador no descuenta packaging (por definir reversión); aviso de margen con packaging (por definir); «productos afectados» de un insumo no cuenta packaging; «Cancelar» en la edición de combo quizá no cierra el modal (sin confirmar); `db:push:heroku` al publicar.

## 2026-11-19 · Chats: contador de no leídos
Rama: feat/chats · Commits: ver `git log` (fix(chats))
Hecho: QA en celular del globito de «Más», el mosaico y la barra lateral: andaban. Fallo corregido: al leer un chat, el encabezado «N sin leer» y el filtro «Sin leer» no bajaban hasta recargar; ahora se recarga la lista y `ChatsUnreadService`. El encabezado muestra el total aunque haya búsqueda. Repetición de QA: OK en mobile y escritorio.
Decisiones: los números de los filtros siguen la búsqueda (ya decidido).
Pendiente: para repetir la prueba hay que dejar `last_read_at` en NULL en chat-1 y chat-2 de la base local.

## 2026-11-18 · Sección Chats (v7) en la app
Rama: feat/chats · Commits: d29f77f
Hecho: módulo `chats` en el backend (tablas `chat_conversations` y `chat_messages`; gateway local que no sale a la red) y sección Chats en el frontend (bandeja, hilo y panel del cliente, escritorio y mobile, ítem propio en la barra lateral y en «Más»). Para la sesión de Meta: `sendOutbound`, `agentPaused` (columna `agent_paused`, franja «Agente en pausa» con «Reactivar agente») y `linkCustomer`. Hora 24 h y fechas dd/mm; a 1280×768 los mensajes tienen 292 px. Esquema aplicado en la base local. Tester: 7/7 puntos OK; QA visual: cercano al diseño.
Decisiones: Isaías (vía sesión Meta, §28 en su rama): el agente responde solo en los 3 canales a toda hora; si Isaías escribe, el agente se pausa en ese chat hasta reactivarlo; al cotizar o vender crea el cliente. Supuestas: `sendOutbound` no rechaza chats en pausa (lo chequea el agente); `setHandedOff(false)` no reactiva.
Pendiente: `db:push:heroku` al publicar; badges de no leídos sin probar (no hay datos sin leer); íconos en los chips de canal mobile (el toolbar compartido no los admite); botón «Respuestas rápidas» del encabezado y seña/entrega en la sugerencia, sin definir; textos de respuestas rápidas con `[completar]`; confirmar que Firebase `dashboard-odell-2` no es producción.

## 2026-11-18 · Diseño v7: sección «Chats» (WhatsApp, Instagram, Messenger)
Rama: — · Commits: sin commit (solo lienzo de diseño, versión 152)
Hecho: 3 artboards nuevos en la página v7: V7Chats (desktop: bandeja multicanal, chat con caja de respuesta, sugerencia del agente, aviso de ventana de 24 h de Meta, ficha del cliente con Crear presupuesto/pedido), MobV7Chats (lista) y MobV7Chat (conversación). Estilo de la app actual, como v3.
Decisiones: Isaías 2026-11-18: todos los canales que permite Meta, sección «Chats» propia en la barra lateral, desktop y mobile. Supuestas: en mobile «Chats» entra por «Más»; el agente sugiere solo en WhatsApp.
Pendiente: definir plantillas de WhatsApp (selector al cerrarse la ventana), si un chat sin vincular crea cliente con origen = canal, y cómo se cuentan los no leídos. Falta dibujar el ítem «Chats» dentro de MobMas.

## 2026-11-18 · Deploy de mano de obra opcional
Rama: fix/mano-de-obra-opcional → main · Commits: 03e7e64
Hecho: push a origin main y Heroku v49 (sin cambios de esquema, sin `db:push:heroku`). `/api/health` 200; Netlify sirve los chunks del formulario de producto sin la exigencia de mano de obra.
Decisiones: Isaías pidió publicar.
Pendiente: probar en producción con sesión iniciada guardar un producto 3D sin mano de obra.

## 2026-11-18 · Mano de obra opcional en el producto
Rama: fix/mano-de-obra-opcional · Commits: ver git log (fix(productos)…)
Hecho: el formulario de producto de Impresión 3D (FDM/resina) exigía horas de mano de obra para guardar (`missingFields` en `product-form.component.ts`); se sacó de los obligatorios. El backend ya la aceptaba opcional (`@IsOptional`, `Number(…) || 0`) y Estampado nunca la exigió. Probado en local: «QA sin mano de obra» (prod-53) se guardó con costo $793 y precio $1.586, mano de obra $0. Jest 546, Angular 145, tsc OK.
Decisiones: de Isaías: «La mano de obra no es obligatoria cargarla» (BUSINESS-RULES §3). Supuesta: vacía cuenta como $0.
Pendiente: deploy con OK de Isaías.

## 2026-11-18 · Deploy del módulo Ferias
Rama: feat/ferias → main · Commits: f6dd554
Hecho: push a origin main y Heroku v48; después `db:push:heroku` sin ACCEPT_DATA_LOSS (tabla `fairs`, columna `retail_sales.fair_id`). En producción: `/api/health` OK, `/api/fairs` mapeado y pide login; Netlify sirve el bundle con `/ferias`.
Decisiones: Isaías pidió publicar.
Pendiente: probar Ferias en producción con sesión iniciada (crear, abrir, vender, cerrar).

## 2026-11-17 · Módulo Ferias (v4): página, venta rápida y cierre de caja
Rama: feat/ferias · Commits: ver git log (feat(ferias)…)
Hecho: implementado el diseño v4 del lienzo. Backend: modelo `Fair` (planned/open/closed) y `RetailSale.fairId`, módulo `backend/src/fairs/` (resultados y KPIs del mes, detalle por medio de pago y mejor horario, gastos como egresos categoría `fair`, cierre que solo registra la diferencia de caja, «qué llevar»), `CalendarLinkType.FERIA`, bloqueo de ventas/gastos/anulaciones en feria cerrada. Frontend: `/ferias` (KPIs, tabla, detalle, qué llevar → cola), `/ferias/:id/vender` y `/ferias/:id/cierre` para celular, menú y «Más». Esquema aplicado solo en local. Tester: 6 flujos OK; QA visual «cercano» y sus ajustes aplicados. Jest 546, Angular 145, builds OK.
Decisiones: de Isaías (BUSINESS-RULES §26): las tres pantallas; venta de feria = venta normal canal Feria que entra a Billetera al cobrar; el cierre solo registra gastos y diferencia (el fondo no se mueve); Transf. → Banco; gastos en cualquier momento, Caja por defecto con opción de otra cuenta; feria cerrada no se reabre; llevar = máx(⌈prom×1,2⌉, ⌈prom⌉+1) sobre las últimas 3 del mismo nombre. Supuestas: la diferencia de caja usa la categoría `fair` sin contar como gasto; KPIs excluyen ferias planificadas; «Agregado a la cola» solo se recuerda en memoria.
Pendiente: deploy con `db:push:heroku` (tabla `fairs` y columna `retail_sales.fair_id`); sin UI para editar una feria ni el fondo/gastos; tests de `recordDetail` en Billetera; no se probó diferencia positiva ni vínculo con calendario.

## 2026-11-17 · Skills de proyecto: interrogar-plan y revisar-ui
Rama: fix/barrido-errores · Commits: ver git log (docs(claude): skills…)
Hecho: a partir del artículo de Firecrawl sobre skills, se crearon dos en `.claude/skills/`. `interrogar-plan` (versión propia de «Grill Me»): pregunta de a una antes de implementar y anota lo confirmado en BUSINESS-RULES. `revisar-ui`: auditoría de interfaz con las Web Interface Guidelines de Vercel, adaptadas a Angular y al español. Se instaló sin `npx skills`: copia fija del commit 434b7f9 de vercel-labs/web-interface-guidelines (MIT, revisada) en vez de bajarla en cada uso.
Decisiones: de Isaías, sumar esas dos; el resto del artículo ya lo cubren agentes o skills existentes, o no aplica a Angular.
Pendiente: probar las dos en una sesión nueva.

## 2026-11-17 · Memoria de Claude: reglas por carpeta
Rama: fix/barrido-errores · Commits: ec83afe
Hecho: siguiendo el artículo de Web Reactiva sobre la memoria de Claude Code, se crearon reglas en `.claude/rules/`: `git-y-deploy.md` se carga siempre (git, qué no commitear, deploy, lockfile con npm 10.9.9, comandos), y `frontend.md` / `backend.md` se cargan solo al tocar esas carpetas (`paths`). `docs/CLAUDE.md` quedó solo con la fuente de verdad y el flujo con Cursor; ODELL.md y el CLAUDE.md de la raíz remiten a las reglas. Fuera del repo: `~/.claude/CLAUDE.md` con las preferencias generales de Isaías (español rioplatense, sin reportes parciales), y la memoria automática limpia (sin estado viejo y con lo de Cursor en español).
Decisiones: de Isaías, aplicar las cinco propuestas; no usar `CLAUDE.local.md`.
Pendiente: comprobar en una sesión nueva que las reglas se cargan (con `/memory`); commitear `.claude/rules/` junto con los otros cambios de `.claude/`.

## 2026-11-17 · Deploy del barrido de errores
Rama: fix/barrido-errores → main · Commits: be10655
Hecho: push a origin main y Heroku v47; sin cambios de esquema, sin db:push. Los dos primeros intentos de Heroku fallaron en `npm ci` porque el lockfile lo había regenerado npm 11 local; se rehízo sobre el de 02dbe97 con npm 10.9.9. En producción: `/api/health` solo da status/uptime, headers de helmet presentes, la API pide login; Netlify sirve el bundle nuevo.
Pendiente: revisar las pantallas de producción con sesión iniciada.

## 2026-11-16 · Barrido de errores en toda la app
Rama: fix/barrido-errores · Commits: 23d5fe9, c62f727, 3ebbc49, f21b91b
Hecho: auditoría con agentes (backend, frontend, UI con la skill modern-web-guidance, tester en escritorio y celular) y ~70 correcciones. Backend: tesorería (doble reversión de stock, transferencias, préstamos), entregas validadas antes de mutar y con decimales, presupuesto aceptado sin pedido, fechas y meses en hora de Argentina (`common/utils/ar-date.util.ts`), insumos/impresos/tipos en uso no se borran ni renombran, DTO de PATCH de Ajustes validados, MaxLength según schema, último admin protegido, uploads con lista blanca, `/health` mínimo, helmet, `PATCH /categories/:id`, alertas de margen con el criterio de Productos, fila «Sin área» en el balance. Frontend: E133–E135, 401 cierra sesión, diálogos que confirman antes de descartar, form-modal con rol, foco, Esc y scroll lock, inputs accesibles (aria-invalid/describedby, inputmode, 16 px en celular), pedido cancelado con pagos claro en celular. Tests: jest 529, Angular 130, builds OK; tester re-probó en la app y dio OK.
Decisiones (supuestas, sin preguntar): no se bloqueó editar pedidos entregados/cancelados; Esc en form-modal cierra sin confirmar; tope del calendario 1500 días.
Pendiente: E132 sin reproducir; E136–E138 nuevos; preguntas para Isaías en ESTADO; sin deploy (helmet es dependencia nueva del backend).

## 2026-11-16 · Ideas: exhibidor de tazas 140 × 50 × 50 cm
Rama: sin commit (investigación, agente `ideas`)
Hecho: opciones para una impresora de 25 × 25 × 25 cm. Recomendado: conectores impresos en PETG + estantes de madera o MDF.
Pendiente: falta la API key de Gemini para Nano Banana: sin ella no andan `editor-imagenes` ni las imágenes de `ideas`.

## 2026-11-16 · Cinco agentes de apoyo al negocio
Rama: sin commit (archivos en `~/.claude/agents/`, fuera del repo)
Hecho: agentes `editor-imagenes`, `ideas`, `precios`, `seguimiento` y `tester-online` (sonnet). `tester-online` mira Odell en producción sin crear ni cambiar datos.
Decisiones: Isaías eligió cinco agentes separados; el seguimiento (insumos, competencia, tendencias) va a Google Sheets.
Pendiente: crear la planilla «Odell — Seguimiento» (el conector de Drive no dejó crearla) y poner su ID en `seguimiento.md`.

## 2026-11-16 · Deploy de insumos × 2 + margen de error
Rama: feat/insumo-margen-error → main · Commits: 02dbe97
Hecho: push a origin main y a Heroku (v46); sin cambios de esquema, sin db:push. Netlify sirve el chunk nuevo.
Decisiones: Isaías pidió publicar.
Pendiente: en producción, «Actualizar precios» o «Usar precio calculado» en los productos con insumos para tomar la regla nueva; E135.

## 2026-11-16 · Rediseño de la página v3 (Estampado y merch) del lienzo
Rama: — · Commits: sin commit (solo lienzo de diseño)
Hecho: odell-disenador rehízo los 3 artboards de v3 (V3ModalPedido, V3PedidoDetalle, V3Prendas) con el patrón de la app actual: sidebar, paneles, tablas, badges, chips y segmentado de RdPedidoDetalle. El pedido de merch pasó de modal a página, como el form real (Resumen + Seña). Se mantuvieron las funciones de v3.
Decisiones: supuesta: el código manda sobre el artboard viejo (por eso el pedido ya no es un modal).
Pendiente: confirmar con Isaías la «seña obligatoria 50% desde 20 prendas» de v3, que choca con BUSINESS-RULES §Pagos (la seña no tiene efectos). Matriz de talles, stock de prendas lisas y link de aprobación no existen en el código.

## 2026-11-16 · Prueba en la app de insumos × 2 + margen de error
Rama: feat/insumo-margen-error · Commits: 8276ef1
Hecho: odell-tester probó producto Estampado, precio fijo, presupuesto (línea a medida + insumo suelto), combo y detalle; cuentas iguales a mano (±$1 de redondeo). Corregidos: leyenda «Calculado» del presupuesto con el error del insumo duplicado, renglón «Margen de error» en el combo, textos de error y de «Costo unitario».
Decisiones: el «Precio fijo» del producto sigue siendo el total (ya incluye insumos), como antes.
Pendiente: E135 (ganancia estimada sin concepto). Dato de QA: producto «QA taza ×2» (prod-45) en la base local.

## 2026-11-16 · Insumos a costo × 2 con margen de error
Rama: feat/insumo-margen-error · Commits: e4b836c
Hecho: insumos de producto (Estampado/FDM/Resina), combo y línea a medida: costo = valor + valor × error; precio = valor × 2 + valor × error. Utils espejo front/back, desglose suma el error al renglón «Margen de error», textos «× 2 + margen de error» y hint de Ajustes. Jest 492, Karma 117, builds OK. No se probó en la app.
Decisiones: Isaías 2026-11-16: recargo × 2 (antes × 1,5), error del insumo aparte sin recargo, sin error sobre mano de obra ni alcohol de lavado; aplica a todos los productos con insumos. Ejemplo de la taza sublimada en §16.3 ($8.923).
Pendiente: probar en la app, deploy y recalcular precios guardados.

## 2026-11-15 · Duplicar, insumos del combo, servicio de tercero y avisos de faltantes
Rama: feat/apk-twa → main · Commits: bb92539
Hecho: todo lo de «Duplicar al instante» y «No publicados» más: combo con insumos propios (costo + valor, lista + valor ×1,5; duplicar los copia); servicio de tercero con costo (toma el precio al cargarlo, se edita aparte, puede ir a $0; cuenta en costo total y pérdida, panel/diálogo/backend iguales); resumen rojo «Falta: …» tocable en producto, pedido, presupuesto y venta (E127); concepto obligatorio en líneas manuales; correcciones E128–E131, «0» que quedaba «05», bucle infinito al abrir «Nuevo producto» (getter con arreglo nuevo por ciclo en `[ngModel]`); E124. 4 rondas del tester; Karma 114, jest 491.
Decisiones: Isaías: alcohol de resina sigue como material; combos con insumos propios; servicio de tercero precio libre vs costo; categoría obligatoria con botón deshabilitado y aviso visible; combos sí cuentan en «Bajo margen»; concepto obligatorio en línea manual. Supuesta: copia sin publicar y stock 0.
Pendiente: E132 (estampado sin costo una vez, sin reproducir); Modelado con costo fijo sin probar en esta tanda; el buscador de piezas no se limpia al agregar una.

## 2026-11-15 · Duplicar al instante y filtro «No publicados»
Rama: feat/apk-twa · Commits: sin commit
Hecho: «Duplicar» ya no abre el formulario: crea la copia en el momento (`ProductsService.duplicateProduct`, payload armado desde el producto guardado con los campos del DTO), muestra «Copia creada: …» y lleva al detalle de la copia; guard contra doble clic. Nombre «(copia)», «(copia 2)»… sin repetir; stock 0, sin publicar. Se quitó el modo duplicar del diálogo. En Productos el chip «Internos» pasa a «No publicados» y, con texto en la búsqueda, «Todos» también muestra los no publicados. Probado por el tester en escritorio y mobile: combo, FDM con 1 y 2 filamentos, Estampado con precio fijo, (copia 2), editar la copia; mismo costo y precio que el original.
Decisiones: Isaías pidió que la copia se cree al instante y poder encontrar los no publicados con filtro o búsqueda.
Pendiente: commit y deploy (solo frontend). Sin probar con imagen real ni insumos adicionales. Detalles menores: el contador del chip «Precio fijo» incluye no publicados; en el menú de la tarjeta el primer clic a veces parece no hacer nada.

## 2026-11-15 · Duplicar producto
Rama: feat/apk-twa · Commits: sin commit
Hecho: botón «Duplicar» en la tarjeta del listado, en el detalle (escritorio y «Más acciones» en mobile). Abre el diálogo «Duplicar producto» precargado con todo el original (piezas, insumos, filamentos, estampado, precio fijo, descuento, imágenes y .3mf por la misma URL) y se crea recién con «Crear copia». La copia queda con nombre «X (copia)» / «(copia 2)»…, stock 0 y sin publicar. Solo frontend, usa el POST de creación; helper `buildProductDuplicate` con spec. El payload ya no fuerza `published = true` en combos (editar un combo conserva su valor). Probado por el tester: combo, FDM, Estampado con precio fijo, cancelar, clics repetidos y mobile.
Decisiones: supuestas (Claude): copia sin publicar, stock 0, imágenes compartidas por URL (borrar un producto no borra archivos de Storage).
Pendiente: commit y deploy (solo frontend). Sin probar con un producto con imagen ni con insumos adicionales.

## 2026-11-15 · Panel de precio: cómo se arma el calculado (E124)
Rama: feat/apk-twa · Commits: sin commit
Hecho: en Editar producto (modo Calculado, con insumos, no combos) el panel muestra costo sin insumos ni mano de obra + margen del área, insumos + 50 % y mano de obra sin margen, hasta el precio calculado; «Margen real» con aviso si queda bajo el objetivo por los insumos. Texto del margen de error de Estampado en pedidos: «sobre impresos y plancha (sin insumos)». 88 tests ok.
Decisiones: Isaías eligió aclarar la pantalla; la regla §16.3 (insumos ×1,5) no cambia.
Pendiente: commit y deploy (solo frontend).

## 2026-11-15 · Todos los campos numéricos editables igual (E125)
Rama: feat/apk-twa → main · Commits: 5d96eda
Hecho: directiva `dbKeepTyping` para `<input>` nativos con `[ngModel]` (muestra lo tipeado con foco, el valor final al salir) aplicada en seña, costo/precio de línea, márgenes, Ajustes, carrito y piezas. Precio unitario del producto: se puede vaciar; vacío al salir = precio calculado. Probado en Ganancias y producto; 88 tests ok.
Decisiones: Isaías pidió que todos los inputs funcionen igual, salvo casos particulares (descuento avisa si supera el máximo).
Pendiente: nada de esta tarea; publicado en Netlify (solo frontend, Heroku sin cambios).

## 2026-11-15 · Deploy de E125 y E126
Rama: feat/apk-twa → main · Commits: ce64767
Hecho: push a GitHub main y a Heroku (sin cambios de esquema, sin db:push). Health ok y persistencia sana; Netlify sirve el db-input nuevo.
Decisiones: Isaías pidió deployar.
Pendiente: E124; inputs numéricos nativos; regrabar productos de Estampado con precio fijo.

## 2026-11-15 · Campos numéricos, margen y precio fijo de Estampado (E124–E126)
Rama: feat/apk-twa · Commits: sin commit
Hecho: db-input (type number) ya no corrige el valor mientras se escribe: deja vaciar y pasar por 0, el modelo recibe el valor dentro de mín/máx y al salir del campo se muestra el valor del modelo. Probado en editar producto (medida 0,5 y cantidad vacía); 88 tests ok. E124 anotado: el precio $6.610 cumple §16.1.1 y §16.3 (insumos ×1,5 sin margen del área); el texto «30 % sobre impresos, insumos y plancha» está mal (no incluye insumos).
Decisiones: ninguna; E124 espera que Isaías elija entre aclarar la pantalla o aplicar el margen del área a los insumos.
Pendiente: inputs numéricos nativos fuera de db-input; corregir el texto del margen de error; commit y deploy.
Agregado (grabaciones de Isaías): db-input guarda lo emitido para formularios reactivos (E125). E126: el precio fijo de Estampado perdía los insumos al editar (backend `products.service.ts`); probado en local, 488 tests backend y 88 frontend ok. Requiere deploy de backend.

## 2026-11-15 · Publicación de la APK (TWA)
Rama: feat/apk-twa → main · Commits: d44835e
Hecho: push a main; Netlify sirve assetlinks.json (application/json), manifest e íconos. La API de Digital Asset Links de Google confirma el vínculo com.odell.dashboard + huella de la firma. Heroku sin cambios.
Decisiones: Isaías pidió publicar antes de probar en el teléfono.
Pendiente: probar la APK en un Android real.

## 2026-11-15 · APK de Android (TWA)
Rama: feat/apk-twa · Commits: sin commit
Hecho: APK firmada `com.odell.dashboard` 1.0.0 (versionCode 1) con Bubblewrap; abre https://odell-dashboard-v2.netlify.app a pantalla completa. Frontend: manifest.webmanifest (theme #00aae4, fondo #edf5f9), íconos 192/512/maskable, `.well-known/assetlinks.json` y headers en netlify.toml. Proyecto Android en `android-twa/`. JDK 17, SDK y clave de firma en `~/.odell-android` (fuera del repo).
Decisiones: Isaías eligió TWA en vez de Capacitor. minSdk 24 (lo exige androidbrowserhelper 2.7.4).
Pendiente: publicar en main (sin eso la app muestra barra de navegador); probar en un teléfono; logo de 512 px o más (los íconos se agrandaron desde 480).

## 2026-11-14 · Deploy de main a Heroku
Rama: main · Commits: 623efaf (sin commits nuevos)
Hecho: Heroku pasó de 22bf9bc a 623efaf (v41); solo había cambios de frontend, que Netlify ya publicó. Health ok, persistencia sana.
Decisiones: Isaías pidió deployar solo main; el trabajo sin commitear de insumos y pérdida queda afuera.
Pendiente: cerrar, commitear y deployar insumos mayorista + venta a pérdida (con db:push).

## 2026-11-15 · Menú «···» de la lista de pedidos (E123)
Rama: fix/lista-pedidos-menu · Commits: 86545ad, 65ddaf0
Hecho: el menú «···» de la fila de pedidos (escritorio) es un desplegable en caja con ítems y se abre hacia arriba si no entra abajo; las acciones de la fila expandida dejaron de estar en posición absoluta y ya no pisan la nota. Solo frontend (order-card).
Decisiones: ninguna.
Pendiente: no se probó con una nota larga real (no hay en la base local).

## 2026-11-15 · Descuento propio de producto y combo
Rama: feat/descuento-producto · Commits: ver git log (deploy 2026-11-15)
Hecho: productos y combos pueden tener descuento propio (% 0–99 o monto fijo, nunca los dos; discountPercent/discountAmount en Product). price sigue siendo la lista; venta = lista − descuento vía productSalePrice (front y back), usado en pedidos, presupuestos, mostrador y avisos de precio. Lista del combo = suma de listas de piezas + armado sin margen + insumos ×1,5. Mayorista sobre el precio de venta con mínimo costo + 10 %. UI: lista tachada y etiqueta en tarjeta/detalle, formulario con precio de venta y aviso bajo costo. Fix: «Editar producto» mostraba nada al cargar y apilaba diálogos; ahora dice «Abriendo…» e ignora clics repetidos.
Decisiones: de Isaías: descuento en el producto, combo sobre suma de precios, se acumula con mayorista y descuento general con el mínimo. Supuesta: todos los combos (con o sin descuento) calculan su lista desde la suma de precios de piezas.
Pendiente: db:push:heroku al deployar (campos nuevos). Combos existentes mantienen su precio guardado hasta «Usar precio calculado». getProduct tarda ~1 s al abrir la edición.

## 2026-11-15 · Insumos +50 %, mínimo mayorista y venta a pérdida
Rama: feat/insumos-mayorista-perdida · Commits: ver git log (deploy 2026-11-15)
Hecho: insumos de producto y línea a medida se cobran costo × 1,5 (constante SUPPLY_PRICE_MULTIPLIER por lado). Mayorista con mínimo costo + 10 % sin pasar la lista (WHOLESALE_MIN_MARKUP); precio manual se respeta tal cual. Venta a pérdida (línea bajo costo o ganancia total negativa) pide motivo en pedido, presupuesto y venta de mostrador (loss-sale-dialog, 11 códigos); lossReason/lossReasonNote en Order, Quote y RetailSale; trigger loss_sale en historial. Líneas manuales ya no disparan el aviso de cambio de precio de catálogo.
Decisiones: de Isaías: +50 % fijo en insumos, mínimo mayorista, vender a pérdida con motivo y 10 motivos. Supuestas: mínimo = costo + 10 %; borradores de presupuesto también piden motivo; si el set de líneas en pérdida no cambia, se reusa el motivo sin preguntar.
Pendiente: db:push:heroku en el deploy (campos nuevos). Precios guardados de catálogo no se recalculan solos. 6 errores 500 en consola sin URL, probablemente reinicios de nest --watch (no reproducidos con curl).

## 2026-11-14 · Documento de costos y precios
Rama: fix/errores-tanda-2 · Commits: sin commit
Hecho: docs/PRECIOS-Y-COSTOS.md con el desglose de costo y precio por tipo de producto (FDM, resina, estampado, combo) y de línea (diseño, modelado, insumo, tercero), con mayorista y descuento, relevado del código.
Decisiones: ninguna nueva.
Pendiente: decidir los 8 puntos de «A decidir» del documento (insumos sin margen, mano de obra de piezas en combo, costo congelado vs §17, diseño con cantidad > 1, docs §16.2 y §25.6).

## 2026-11-14 · Regla de contexto compartido
Rama: fix/errores-tanda-2 · Commits: sin commit
Hecho: se crearon `CLAUDE.md` (raíz) con las reglas de lectura, escritura y
traspaso, y `docs/contexto/` con ODELL.md, ESTADO.md y esta bitácora. El
estado que vivía en la memoria privada de Claude pasó a ESTADO.md. También se
instaló el agente global `qa-expert` (VoltAgent), que ya estaba.
Decisiones: solo la conversación principal escribe ESTADO y BITÁCORA; los
agentes devuelven «Para la bitácora».
Pendiente: commitear estos archivos (con OK de Isaías).

## 2026-11-10 → 2026-11-13 · Tandas de errores, costos, persistencia y e2e (resumen)
Rama: fix/errores-tanda-2 → main (233d041)
Hecho: errores E2–E90 corregidos (registro en docs/qa/errores-pendientes.md);
costos con material desde el promedio de Insumos y mano de obra sin margen
(5efc56f); guardados a MySQL en serie con reintento (de3987b); suite e2e de
regresión con Playwright (024e627, 233d041).
Decisiones: «Entregado» entrega todo aunque haya tareas sin terminar; insumo
suelto descuenta stock solo si existe en inventario; adjuntos en pedidos y
presupuestos (máx. 10, se copian al pasar a pedido, no van al PDF).
Pendiente: ver ESTADO.md.

## 2026-11-07 → 2026-11-10 · Rediseños y Producción v2 (resumen)
Hecho: rediseño mobile completo (v26), rediseño de pantallas que faltaban
(9595a54), Producción v2 en 4 fases: cola por impresora, detalle de tarea con
horas y fallas, bobinas y reposición, lector .3mf con purga AMS (54c67cc).
Decisiones: ver ODELL.md «Decisiones confirmadas».
