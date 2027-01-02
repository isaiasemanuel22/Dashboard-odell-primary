# Estado de Odell — al 2027-01-01

Se reescribe cuando cambia algo (ver reglas en `CLAUDE.md`). Historia: `docs/contexto/BITACORA.md`.

## Producción
- GitHub `main` en `37c2b50` (2027-01-02: las fotos de más de 5 MB se achican solas §32, Heroku v104; 2027-01-01: borrador automático del producto §33, Heroku v103; 2027-01-01: conexión en vivo que se recupera sola y «Actualizar datos» en Producto §25.5.6 §25.11, y «todos los talles» en la ficha §31, Heroku v102; 2027-01-01: elegir insumos y packaging con el menú de categorías §31, Heroku v99; 2027-01-01: crear y actualizar en Tiendanube productos con talles y colores §29.6, Heroku v98; 2027-01-01: aclaración del margen de error en cada insumo §16.3, Heroku v97; 2027-01-01: insumo «todos los talles» o «solo» uno y costo por talle §31, Heroku v96; 2027-01-01: traer de Tiendanube productos con talles y colores §29.6, Heroku v94; la tabla de costos entra en la columna «Precio» §16.6, Heroku v93; 2026-12-31: borrar lo quitado al guardar un producto §2.4 y .3mf sin laminar §30, Heroku v92; 2026-12-31: reemplazar y quitar el .3mf de un producto, y «Volver a leer» §30, Heroku v91; 2026-12-31: lector de `.gcode` y purga de Bambu §30.3, Heroku v90; 2026-12-31: publicar, despublicar y actualizar productos en Tiendanube §29.6, Heroku v89; el editor abre fotos ya guardadas, Heroku v88; editor de fotos dentro del producto, galería de fondos y archivos §32 y §30.2, Heroku v87; 2026-12-30: al eliminar un producto se borran sus fotos y archivos §2.4, Heroku v86; 2026-12-29: menú de categorías con subcategorías al costado, Heroku v85; editor de fotos §32 y características heredadas §31, Heroku v84; 2026-12-29: costo con margen en cada barra del desglose, Heroku v83; Características en Producto y al vender §31, Heroku v82; Características en Ajustes e Insumos §31, Heroku v81; 2026-12-28: categorías unificadas con Tiendanube §29.6, Heroku v80; botón «Actualizar» de Tiendanube §29.6, Heroku v79; conexión con Tiendanube en solo lectura §29.6, Heroku v76; horas exactas y tiempo en h : min : s, v75; 2026-12-27: estado de pedidos y presupuestos desde la etiqueta o el panel, total del desglose, reapertura de pedidos, Heroku v74; un solo cálculo de costo por línea, con impresora preferida y purga del producto en el margen de error, Heroku v73; limpieza de código sin uso, Heroku v72; E147–E149 y .3mf en pedidos y presupuestos §30.1, Heroku v71; 2026-12-13: arreglos de la auditoría y decisiones del área ejecutiva, Heroku v70; error del proceso fuera del margen §16.1.1, Heroku v69; 2026-12-07: baja de Netlify publicada, Heroku v67; «Precio fijo» solo si se marcó, v66; ajustes de costo/% por ítem, v65; 2026-12-06: costo, % y total por ítem §16.6, Heroku v64, con cambio de esquema; 2026-12-04: login con Google por el dominio de Heroku, probado con sesión el 2026-12-06; 2026-12-03: Insumos sin recarga en bucle; recarga si falta un chunk; arreglo del lector .3mf; placas del .3mf §30; Heroku sirve también el frontend;
  logo en el login mobile; regla de Meta §28.1). Heroku v104 (dyno Basic, cuenta odellprint3d@gmail.com); último
  cambio de esquema en v89 (columna `images` en `tiendanube_product_links`; antes, v87: tabla `photo_backgrounds`; v82: `characteristics` en productos y en líneas de pedido, presupuesto y venta). App completa en https://odell-dashboard-api-bf200c02a0c9.herokuapp.com/
  (sin el cartel «Powered by Netlify»). **Se usa solo Heroku**: Netlify (`odell-dashboard-v2`) dado
  de baja el 2026-12-06; la APK 1.0.0 deja de abrir, usar la 1.0.1 (`~/Escritorio/Odell.apk`).
  Login con Google probado con sesión en Heroku el 2026-12-06 (14 pantallas OK). El cliente OAuth web
  de Google Cloud tiene el origen y `/__/auth/handler` de Heroku (cargados el 2026-12-06).
- Precios: en producción el catálogo figura actualizado el 2026-12-21 y hay productos guardados como «Precio fijo»
  (visto el 2026-12-27); quedan 7 debajo del calculado, los 7 con precio fijo.
- Lockfile del backend: regenerarlo siempre con npm 10.9.9 (el de Heroku):
  `npx npm@10.9.9 install --package-lock-only --registry=https://registry.npmjs.org`.
  El npm local (11.x) y el registry configurado (almundo) rompen `npm ci` en Heroku.
- Orden de deploy: push a origin → push a heroku → recién después
  `npm run db:push:heroku` si hubo cambios de esquema. Nunca ACCEPT_DATA_LOSS.
- Una sola carpeta (`dashboard`) desde 2026-12-03; para publicar desde una rama:
  `git push origin HEAD:main` y `git push heroku HEAD:main`.

## Ramas y trabajo en curso
- 2027-01-02: publicado en la v104 `fix/fotos-pesadas` (sin cambio de esquema): las fotos de más de 5 MB se achican al subir y el aviso sale en español (§32). Achicado probado en producción sin subir nada; falta una subida real.
- 2027-01-01: publicado en la v103 `feat/borrador-producto` (solo frontend): borrador automático del producto, con aviso para recuperar (§33). Mirado en producción sin guardar. Falta celular real; fotos sin subir, Pedidos y Presupuestos quedan para después.
- 2027-01-01: publicado en la v102 `fix/sincronizacion-formulario` (backend y frontend, sin cambio de esquema): la conexión en vivo se recupera sola y el formulario de producto tiene «Actualizar datos» (§25.5.6, §25.11). Mirado en producción sin guardar. Falta celular real y el botón en Pedidos y Presupuestos.
- 2027-01-01: publicado en la v102 `fix/ficha-insumo-talles` (solo frontend): la ficha y la tabla de precios dicen «todos los talles» cuando el insumo es para todos (§31).
- 2027-01-01: publicado en la v99 `feat/menu-insumos` (solo frontend): el selector de insumos y packaging usa el menú de categorías, con los talles al costado (§31). Falta celular real.
- 2027-01-01: publicado en la v98 `feat/tiendanube-publicar-talles` (sin cambio de esquema): crear y actualizar en Tiendanube productos con talles y colores (§29.6). Falta que Isaías borre en la tienda el producto de prueba oculto 391481596. Si la tienda está en oferta y el precio final coincide, el tachado se conserva.
- 2027-01-01: publicado en la v97 `feat/aclarar-error-insumo` (solo frontend): la tabla de precios del producto aclara «Incluye $ X de margen de error» en cada insumo (§16.3).
- 2027-01-01: publicado en la v96 `feat/insumo-todos-los-talles` (sin cambio de esquema): insumo «todos los talles» o «solo XXL» y costo por talle (§31). Selector mirado en producción sin guardar. Falta mirar mostrador, ferias y celular.
- 2027-01-01: publicado en la v94 `feat/tiendanube-talles` (sin cambio de esquema): «Actualizar» trae las 9 remeras con talles y colores (§29.6). Vista previa mirada en producción; falta que Isaías toque «Actualizar» y complete sus costos. Después: escribir precio y stock por talle en la tienda.
- 2026-12-31: publicado en la v90 `feat/gcode-otras-marcas` (solo frontend): lee el `.gcode` suelto de Snapmaker, Creality y otras, y la purga de Bambu ya no se suma dos veces (§30.3). Falta: un `.gcode` real de Creality y cargar un archivo en producción con sesión. Los 4 productos con purga de más se corrigieron el 2026-12-31.
- 2026-12-31: publicado en la v89 `feat/tiendanube-publicar` (con cambio de esquema, ya aplicado: columna `images` en `tiendanube_product_links`): etiqueta y botones
  Publicar / Despublicar / Actualizar en Tiendanube (§29.6). Probada en la tienda real el 2026-12-31 con un producto de prueba (391336417, oculto): falta que Isaías lo borre en Tiendanube.
  En producción se miró con sesión la etiqueta (33 productos) y la vista previa, sin escribir. A la base local de la PC Windows le falta la tabla `photo_backgrounds` (`npm run db:push`).
- 2026-12-31: publicado en la v87 `feat/editor-en-producto` (con cambio de esquema, ya aplicado): crear/editar producto en pantalla propia con el editor de fotos adentro, galería compartida de fondos y herramientas nuevas (§32); el `.gcode` se lee y no se guarda, se aceptan Corel y resina (§30.2). Probado en producción con un producto de prueba, ya borrado.
- 2026-12-31: publicado en la v88 (misma rama, sin cambio de esquema): el editor abre fotos ya guardadas y fondos propios, leídos por el backend. Probado en producción con sesión. Falta el celular real.
- 2026-12-31: publicado en la v91 (misma rama, sin cambio de esquema): «Volver a leer» un .3mf guardado, «Cambiar archivo» lo reemplaza, «Quitar» en la tarjeta, papelera durante una subida y errores de subida visibles. «Volver a leer», «Quitar» y el aviso al salir, probados en producción sin guardar; falta reemplazar con una subida real.
- 2026-12-31: publicado en la v92 (misma rama, sin cambio de esquema): al guardar un producto se borran del depósito las fotos y archivos quitados, si nada más los usa (§2.4); un .3mf sin laminar conserva gramos y horas. Los dos probados en producción (el borrado, con fotos de un producto de prueba ya eliminado).
- 2027-01-01: **sin publicar** en la misma rama (`854dfc1`, solo frontend): tocar una foto la muestra en grande (ficha, crear/editar producto y descripción del pedido, §32); el editor se abre solo con «Editar». Espera el OK de Isaías. Falta celular real.
- 2027-01-01: publicado en la v93 (misma rama, `789b61b`, solo estilos): la tabla de costos entra en la columna «Precio» sin barra (se apila según su ancho) y la fila «Purga del AMS» no se encima. Mirado en producción por Isaías el 2027-01-01: bien.
- 2026-12-29: publicado en la v83 `feat/margen-en-desglose` (solo frontend): sale «Total del desglose»; cada barra muestra «Costo» y «Con margen».
- 2026-12-28: publicado en la v80 `feat/categorias` (con cambio de esquema): subcategorías, administrador de categorías y copia de las de Tiendanube
  en «Actualizar» (§29.6). «Actualizar» usado en producción el 2026-12-28: 38 productos nuevos, falta su costo; categorías ordenadas ese día (22 principales, 11 subcategorías). Segunda parte: Odell actualiza la tienda.
- 2026-12-28: publicado en la v79 `feat/tiendanube-importar` (con cambio de esquema: tabla `tiendanube_product_links`):
  botón «Actualizar» que trae a Odell los productos de la tienda que faltan (§29.6). Usado en producción el 2026-12-28.
- 2026-12-28: publicado en la v76 `feat/tiendanube`: conexión con Tiendanube y comparación de precios, solo lectura (§29.6).
  Conectada en producción (2026-12-28): solo 3 productos se emparejan por nombre (1 distinto), 71 solo en Odell y 51 solo en la tienda.
  Quiere gestionar productos, pedidos, clientes, campañas y facturación.
- 2026-12-13: publicado `release/2026-12-13` (Heroku v70, sin cambio de esquema): S2 (una tabla que no carga nunca se
  guarda vacía; guardado con timeout de 30 s), gzip, «Atrás» de Android, aviso de seña rechazada, costo guardado en Ventas,
  comisión de mostrador, tareas por contenido de línea, y las decisiones del área ejecutiva
  (`docs/DECISIONES-EJECUTIVAS-2026-12-13.md`, en BUSINESS-RULES): permisos de admin (hoy los 5 usuarios son admin), margen del
  área como %, mostrador respeta reservas, ferias en Calendario, etc. Probado: tests y builds, API local. Probado en producción con sesión
  el 2026-12-27 (solo lectura). Salieron E147–E149, corregidos en la v71.
- 2026-12-27: publicado en la v71: `fix/prueba-v70` corrige E147–E149 y `feat/3mf-en-pedidos` (sale de esa rama) suma la carga de .3mf en pedidos y presupuestos
  (§30.1). Solo frontend, sin cambio de esquema. Ajustes, Atrasados (6) y la caja .3mf
  comprobados en producción; falta un .3mf multicolor real y la subida real del archivo.
- 2026-12-27: publicado en la v72 `fix/codigo-sin-uso`: salen ~5.400 líneas sin uso (componentes, funciones, estilos), 5 dependencias y restos;
  sin cambio de comportamiento ni de esquema. Propuesto, sin decidir: ordenar los componentes comunes en `shared/ui` dentro del mismo
  proyecto; tests y builds automáticos en cada push.
- 2026-12-27: publicado en la v73 `fix/costo-unico`: un solo cálculo de costo por línea (`components/order-line-cost.util.ts`), mismos valores.
  La impresora preferida y la purga del producto ya cuentan en el error y el «Calculado». El desglose muestra la fila de purga. Mirado en producción con sesión el 2026-12-27: bien; salió E152.
- 2026-12-27: publicado en la v75 `feat/tiempo-exacto`: horas exactas en Pedidos y Presupuestos (E152) y tiempo en tres cajas h : min : s
  (`db-duration`). Sin cambio de esquema.
- 2026-12-27: publicado en la v74 `feat/estado-facil` (incluye `feat/total-desglose`): el estado de pedidos y presupuestos se cambia tocando su
  etiqueta o con los botones del panel desplegado, con íconos; en pedidos mueve sus tareas (§13). «Total del desglose» arriba de la composición del
  costo. Al reabrir un pedido vuelve su preparación. Sin cambio de esquema. Falta mirarlo en producción con sesión.
- Pendientes de esa tanda: completar una sola fecha de un recordatorio repetido (pide esquema); margen en detalle de pedido o
  presupuesto ya guardado; Filamento/Colores/Resina sin aviso de cambios; «Aplicar precio de catálogo» cambia el total de un
  ENTREGADO; combos en mostrador (hallazgo 8); id estable de línea; `/health` sin `lastError` (público). Decisión 2
  (color primario y estados) sigue para Isaías.
- 2026-12-13: `fix/mano-de-obra-ganancia` en curso (nube, sin push): la mano de obra sale del costo y queda como ganancia;
  el precio no cambia. Pedidos guardados sin migrar.
- 2026-12-11: auditoría completa, 114 hallazgos (3 críticos): https://claude.ai/artifact/1NmCYkMJWoL3g1brtCWBC6.
  S2 corregido en v70; igual conviene `db:push:heroku` antes de publicar cuando hay cambio de esquema.
- 2026-12-06: publicado `5497bcc` (Heroku v64, `feat/costo-ganancia-por-item`): costo, % y total editables por ítem
  (§16.6), con `db:push:heroku` (columna `process_margin_percent`). Probado en producción el 2026-12-07; ajustes en v65
  (`fix/costo-ganancia-ajustes`) y criterio único de «Precio fijo» en v66 (solo si se guardó marcado).
- 2026-12-04: publicado `847be6e` (Heroku v61, `fix/login-google-dominio`): login con Google por el mismo
  dominio de Heroku (proxy `/__/auth/*`). Funciona desde el 2026-12-06.
- 2026-12-03: publicado `4280fa7` (Heroku v59, `fix/recarga-version-nueva`): la app recarga sola si
  una pantalla no carga tras un deploy.
- v6 fase 2 Mercado Pago: `feat/v6-mercadopago` en `4727d47` (en GitHub; carpeta propia
  quitada el 2026-12-03, usa la base local `odell_dashboard`), sin publicar; todavía no funciona. Espera que Isaías cargue
  `MP_ACCESS_TOKEN` (cuenta vendedor de prueba) en `backend/.env`; después túnel cloudflared,
  URL del webhook → `MP_WEBHOOK_SECRET`, probar link/seña/QR. Al publicar: aplicar
  `payment_links` (`db:push:heroku`) y plantilla Meta `link_de_pago`. Siguen fase 3 Tiendanube y
  fase 4 ARCA. Falta: avisar por Meta a un cliente sin chat, botón wa.me viejo en presupuesto,
  paridad mobile (Productos sin Carrito/Actualizar precios/+Categoría; escritorio sin «Con saldo»).
- Placas del .3mf publicadas (v57) y lector corregido (v58, `fix/3mf-lector`): probado con
  SantaSplit4.gcode.3mf (5 placas de un color), gramos y horas iguales a Bambu Studio. Multicolor
  real validado el 2026-12-31 (§30.3). Falta la pantalla de productos con el archivo cargado.
- Sync instantánea publicada; falta: token vencido con stream abierto sigue hasta cortarse;
  con más de un dyno haría falta Redis.
- Pendiente de `feat/margen-total-listado`: «productos afectados» de un insumo sin packaging;
  `product-detail`, `product-pricing` y márgenes por canal del Dashboard con otras fórmulas.
- `feat/ferias` ya unida a `main` (publicada 2026-11-18). Falta probar
  Ferias en producción con sesión iniciada; sin UI para editar feria, fondo o gastos.
- APK 1.0.1 (abre Heroku) en `~/Escritorio/Odell.apk`; falta probarla en un teléfono. Para regenerar:
  `android-twa/` + Bubblewrap; JDK, SDK y clave de firma en `~/.odell-android`
  (perder la clave = no se puede actualizar la app).
- Precios de catálogo guardados no se recalcularon con la regla de insumos × 2 +
  margen de error ni con la lista de combos: cada producto con insumos los toma
  al usar «Usar precio calculado» o «Actualizar precios».
- Errores reportados: corregidos hasta E135; E132 sin reproducir; E136–E146 pendientes (E139–E146 de la ronda 2026-11-21); E147–E149 publicados en la v71; E150, E151 y E153 pendientes; E152 publicado en la v75.
- 2026-12-07: borradas todas las ramas ya unidas (local y GitHub); quedan solo `main` y `feat/v6-mercadopago`.

## Pendientes
- 2026-12-29: menú de categorías publicado en la v85 (`feat/menu-categorias`, solo frontend). Falta mirarlo en producción con sesión y en un celular real. «Actualizar precios» y los filtros siguen con el desplegable viejo.
- 2026-12-29: Características publicado completo (v81 Ajustes e Insumos, v82 producto, pedido, presupuesto, mostrador y ferias, §31), con el arreglo del doble conteo de insumos y de stock entre líneas del mismo pedido. Falta: mirarlo en producción con sesión, el documento del presupuesto con talle y color, contar las remeras lisas y pasar las 16 a talle y tela (lo hace Isaías a mano).
- 2026-12-29: al eliminar un producto se borran sus fotos y archivos si nada más los usa (§2.4), publicado en la v86 el 2026-12-30, solo backend. Borrado real probado en producción el 2026-12-30 con un producto de prueba.
- 2026-12-29: editor de fotos (§32) publicado en la v84. «Borrar fondo» y guardar la foto en el producto, probados en producción. Falta el pincel en un celular real.
- 2026-12-29: características heredadas del insumo y stock «Terminadas» / «Para hacer» (§31) publicadas en la v84, sin cambio de esquema. Falta mirarlas en producción con sesión.
- Meta (2026-12-03): app «Odell» creada en ISA 3D; falta webhook, registrar el número, token
  permanente y variables META_* en Heroku (detalle en la bitácora).
- Reglas de Claude en `.claude/rules/` y skills `interrogar-plan` y `revisar-ui`
  en `.claude/skills/` (2026-11-17): probar en una sesión nueva (`/memory`, y
  que las skills aparezcan).
- Hallazgos de severidad baja del reporte de verificación y dependencias con
  vulnerabilidades: https://claude.ai/artifact/QfUJqDSWi6QttTkSU4512S
- Después: quitar enums `FilamentType`, `ResinType`, `PaperType` y
  `DEFAULT_PROFIT_MARGINS` (rama propia) y separar la app en módulo base +
  módulos opcionales (ver ODELL.md «Rumbo»).
- Decidir si `odell-qa-visual` pasa a sonnet (hoy hereda Opus).
- Planilla «Odell — Seguimiento» para el agente `seguimiento`: crearla en Drive
  (hojas Insumos, Competencia, Tendencias) y cargar su ID en
  `~/.claude/agents/seguimiento.md`.
- Nano Banana sin API key de Gemini (`~/.config/nano-banana/api-key` o
  `GEMINI_API_KEY`): la carga Isaías; sin eso no se generan imágenes.

## Por definir (preguntar a Isaías antes de tocar)
- Si en Odell se saca un color o talle, ¿«Actualizar» lo borra de Tiendanube? Hoy queda en stock 0 (§29.6, E154).
- Si cambia el talle de una línea con unidades ya hechas, ¿pasan a stock terminado y se produce el nuevo? Hoy las hechas cuentan para el talle nuevo (§31).
- ¿Un presupuesto borrador sin líneas puede pasar a Rechazado/Cancelado? Hoy sí.
- ¿Se puede vender por encima del stock? Hoy el stepper se limita al stock.
- ¿Aviso al salir de Ajustes con cambios sin guardar? (Integraciones ya avisa, también en escritorio.)
- ¿Se puede cambiar el stock de un producto traído de Tiendanube sin completar su costo? Hoy no.
- ¿Responsable obligatorio al crear un pedido? (desde presupuesto se crea sin, E139.)
- ¿El balance por área descuenta comisiones? (E140)
- ¿Se puede editar un pedido ENTREGADO o CANCELADO (ítems, total)? Hoy sí; solo se
  impide bajar una cantidad por debajo de lo entregado.
- ¿Se puede cancelar un pedido ENTREGADO, y qué pasa con el stock ya descontado?
- Permisos en el backend: hoy cualquier usuario activo puede cambiar márgenes,
  Ajustes, borrar productos o cargar egresos (§16.2 y §22 dicen otra cosa). ¿Alcance?
- Calendario: repetición mensual un día 29–31 (hoy no aparece en meses cortos) y
  completar un recordatorio repetido (hoy se completa en todas las fechas).
- Esc en un formulario con datos (Billetera) cierra sin confirmar; tocar afuera en
  Proveedor sí confirma. ¿Unificar?
- Diseño v3 (merch): ¿la seña es obligatoria (50% desde 20 prendas) y frena
  la producción? Choca con §Pagos de BUSINESS-RULES, donde la seña no tiene efectos.
- Chats: plantillas de WhatsApp fuera de la ventana de 24 h, cómo se cuentan los no
  leídos, botón «Respuestas rápidas» del encabezado y sus textos (hoy `[completar]`),
  seña/entrega en la sugerencia del agente.


## Entorno local
- PC Windows: la base local se creó de cero el 2026-12-28 con datos de ejemplo; los datos de QA de abajo son de la otra PC.
- Dev server: launch `odell-dev-4300` (el 4200 lo usa otro proyecto).
- Base local `odell_dashboard` (compartida por todas las ramas; si se vuelve a usar un worktree
  con backend propio, ojo que comparten datos).
- Datos de QA en la base local: ferias fair-1 a fair-4 «Feria Plaza España» (cerradas)
  y fair-5 «Mercado de Diseño Güemes» (abierta, 2026-11-17); cust-2 «QA Revendedor», pedidos ord-13 a
  ord-29, presupuesto quo-18, productos prod-45 «QA taza ×2» (con packaging) y prod-53 «QA sin mano de obra»;
  packaging: insumo sup-5 «QA Caja kraft», combo prod-54, pedidos ord-66/ord-67, presupuesto qpe-37.
- La base local está al día con el esquema de `feat/v6-mercadopago` (v6, Chats/Meta, packaging,
  `payment_links`), aplicado con SQL aditivo el 2026-11-21. Clientes QA «QA Sync SSE» y
  «QA Sync reconexion».
