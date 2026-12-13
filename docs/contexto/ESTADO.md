# Estado de Odell — al 2026-12-13

Se reescribe cuando cambia algo (ver reglas en `CLAUDE.md`). Historia: `docs/contexto/BITACORA.md`.

## Producción
- 2026-12-13: GitHub `main` en `9a829a5` (error del proceso fuera del margen del área, §16.1.1), **sin publicar en Heroku**:
  falta `git push heroku main` desde la compu (sin db:push) y después «Actualizar precios». Ver `docs/contexto/TRASPASO-2026-12-13.md`.
- Antes: `f316ad1` (2026-12-07: baja de Netlify publicada, Heroku v67; «Precio fijo» solo si se marcó, v66; ajustes de costo/% por ítem, v65; 2026-12-06: costo, % y total por ítem §16.6, Heroku v64, con cambio de esquema; 2026-12-04: login con Google por el dominio de Heroku, probado con sesión el 2026-12-06; 2026-12-03: Insumos sin recarga en bucle; recarga si falta un chunk; arreglo del lector .3mf; placas del .3mf §30; Heroku sirve también el frontend;
  logo en el login mobile; regla de Meta §28.1). Heroku v67 (dyno Basic, cuenta odellprint3d@gmail.com); último
  cambio de esquema en v64 (`process_margin_percent`). App completa en https://odell-dashboard-api-bf200c02a0c9.herokuapp.com/
  (sin el cartel «Powered by Netlify»). **Se usa solo Heroku**: Netlify (`odell-dashboard-v2`) dado
  de baja el 2026-12-06; la APK 1.0.0 deja de abrir, usar la 1.0.1 (`~/Escritorio/Odell.apk`).
  Login con Google probado con sesión en Heroku el 2026-12-06 (14 pantallas OK). El cliente OAuth web
  de Google Cloud tiene el origen y `/__/auth/handler` de Heroku (cargados el 2026-12-06).
- En producción ningún producto tiene el precio fijo guardado (antes no se persistía):
  volver a marcarlos como «Fijo» y guardarlos antes de usar «Recalcular precios».
- Lockfile del backend: regenerarlo siempre con npm 10.9.9 (el de Heroku):
  `npx npm@10.9.9 install --package-lock-only --registry=https://registry.npmjs.org`.
  El npm local (11.x) y el registry configurado (almundo) rompen `npm ci` en Heroku.
- Orden de deploy: push a origin → push a heroku → recién después
  `npm run db:push:heroku` si hubo cambios de esquema. Nunca ACCEPT_DATA_LOSS.
- Una sola carpeta (`dashboard`) desde 2026-12-03; para publicar desde una rama:
  `git push origin HEAD:main` y `git push heroku HEAD:main`.

## Ramas y trabajo en curso
- 2026-12-11: `fix/error-fuera-del-margen` (`4a80715`) unida a GitHub `main` el 2026-12-13 (`9a829a5`); Heroku pendiente.
  Falta que Isaías defina qué % mostrar donde se calcula total/costo − 1 (hoy 154 % donde decía 200 %).
- 2026-12-13: `fix/mano-de-obra-ganancia` en curso (nube, sin push): la mano de obra sale del costo y queda como ganancia;
  el precio no cambia. Pedidos guardados sin migrar.
- 2026-12-11: auditoría completa, 114 hallazgos (3 críticos): https://claude.ai/artifact/1NmCYkMJWoL3g1brtCWBC6.
  Hasta corregir S2: en deploys con cambio de esquema correr `db:push:heroku` ANTES de publicar (una tabla puede vaciarse al arrancar).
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
  SantaSplit4.gcode.3mf (5 placas de un color), gramos y horas iguales a Bambu Studio. Falta probar
  un .3mf multicolor real (purga estimada) y la pantalla de productos con el archivo cargado.
- Sync instantánea publicada; falta: token vencido con stream abierto sigue hasta cortarse;
  con más de un dyno haría falta Redis.
- Pendiente de `feat/margen-total-listado`: «productos afectados» de un insumo sin packaging;
  `product-detail`, `product-pricing` y márgenes por canal del Dashboard con otras fórmulas.
- `feat/ferias` ya unida a `main` (publicada 2026-11-18). Falta probar
  Ferias en producción con sesión iniciada; sin UI para editar feria, fondo o gastos.
- Producción con sesión iniciada sin revisar (el agente solo vio el login).
- APK 1.0.1 (abre Heroku) en `~/Escritorio/Odell.apk`; falta probarla en un teléfono. Para regenerar:
  `android-twa/` + Bubblewrap; JDK, SDK y clave de firma en `~/.odell-android`
  (perder la clave = no se puede actualizar la app).
- Precios de catálogo guardados no se recalcularon con la regla de insumos × 2 +
  margen de error ni con la lista de combos: cada producto con insumos los toma
  al usar «Usar precio calculado» o «Actualizar precios».
- Errores reportados: corregidos hasta E135; E132 sin reproducir; E136–E146 pendientes (E139–E146 de la ronda 2026-11-21).
- 2026-12-07: borradas todas las ramas ya unidas (local y GitHub); quedan solo `main` y `feat/v6-mercadopago`.

## Pendientes
- Meta (2026-12-03): app «Odell» creada en ISA 3D; falta webhook, registrar el número, token
  permanente y variables META_* en Heroku (detalle en la bitácora).
- Reglas de Claude en `.claude/rules/` y skills `interrogar-plan` y `revisar-ui`
  en `.claude/skills/` (2026-11-17): probar en una sesión nueva (`/memory`, y
  que las skills aparezcan).
- Validar el lector .3mf con un archivo multicolor real (si `used_g` ya incluye la purga,
  función `mapUsedGrams`); el de un color por placa ya se validó (2026-12-03).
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
- ¿Un presupuesto borrador sin líneas puede pasar a Rechazado/Cancelado? Hoy sí.
- ¿Se puede vender por encima del stock? Hoy el stepper se limita al stock.
- ¿Aviso al salir de Ajustes con cambios sin guardar? (Integraciones ya avisa, también en escritorio.)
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
