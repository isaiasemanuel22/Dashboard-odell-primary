## Hecho
Revisé el backend (persistencia, listados, dashboard, costos, servidor HTTP), el esquema Prisma y el frontend (rutas, bundle, detección de cambios, realtime, imágenes). No edité código ni hice commits.
Corrí el build de producción real del frontend con la salida a una carpeta temporal (scratchpad), así que no toqué `frontend/dist`. Tardó unos 20 s y terminó sin errores.
Hay una corrección al encargo: la base es **MySQL (JawsDB) con adapter mariadb**, no Postgres. Además, las lecturas se sirven desde memoria (`store/`), así que no hay N+1 clásico en las lecturas: el costo pesado está en las escrituras.

## Hallazgos
1. [crítica] [rendimiento] Cada guardado reescribe colecciones enteras, fila por fila, en una sola transacción. Archivos: `backend/src/store/store-document.sync.ts:32-57` (pedidos), `:59-84` (presupuestos), `:86-114` (ventas) y `:116-128` (genérico), más `store-persistence.service.ts:488`.
   - **Qué pasa:** por cada pedido hace upsert + borrar sus ítems + crear cada ítem, todo con `await` secuencial. En MySQL, Prisma resuelve el upsert como SELECT + INSERT/UPDATE.
   - **Impacto:** con 200 pedidos de 3 ítems son unas 1.200 consultas solo para `orders`. `$transaction` no fija `timeout`, así que vale el de Prisma: 5 s. Al crecer los datos, el guardado falla (P2028), reintenta 3 veces (`:268-276`) y deja de reintentar. Los datos quedan solo en memoria y se pierden en el reinicio diario del dyno o en un deploy.
   - **Sugerencia:** guardar solo las filas que cambiaron (marcar ids sucios, no colecciones), usar `createMany`/`deleteMany` por lote para los ítems, y si se mantiene la transacción, darle un `timeout` explícito.
2. [crítica] [rendimiento] Cualquier cambio en un pedido arrastra 5 tablas completas. Archivo: `backend/src/store/route-registry.ts:37-49`.
   - **Qué pasa:** `/orders` marca `orders, printJobs, products, supplies, supplyMovements`. `/supplies` (`:132-147`) marca 7 colecciones, entre ellas `supplyMovements`, que crece sin límite.
   - **Impacto:** cambiar el estado de un pedido reescribe todos los productos, todos los insumos y todo el historial de movimientos de stock.
   - **Sugerencia:** igual que el punto 1: persistir por entidad e id afectado.
3. [alta] [rendimiento] Los chats reescriben todos los mensajes por cada mensaje nuevo. Archivos: `backend/src/chats/chats.service.ts:646-651` y `store-persistence.service.ts` (bloque `chatMessages`, aprox. `:744`).
   - **Qué pasa:** cada mensaje entrante (webhook de Meta) o enviado hace upsert de toda la tabla `chatMessages`.
   - **Impacto:** el costo crece en forma lineal con el historial. Con unos miles de mensajes, el guardado de un solo mensaje se acerca solo al límite de 5 s.
   - **Sugerencia:** insertar solo el mensaje nuevo.
4. [alta] [rendimiento] Cada arranque reescribe la base completa. Archivo: `store-persistence.service.ts:166-169` (`onApplicationBootstrap` → `persistNow(ALL_STORE_COLLECTIONS)`).
   - **Impacto:** en cada reinicio o deploy se reescriben todas las tablas recién leídas. Alarga el boot (límite de 60 s de Heroku) y es el primer candidato a pasar el timeout de la transacción.
   - **Sugerencia:** no persistir al arrancar si no hubo migración en memoria (`adoptLegacy*`).
5. [alta] [velocidad] Sin compresión HTTP: ni la API ni el frontend salen gzip/brotli. Archivos: `backend/src/main.ts:16-62` (no hay `compression`) y `backend/src/common/static-frontend.ts:34-56`.
   - **Qué pasa:** desde la baja de Netlify (2026-12-06) Heroku sirve todo, y el router de Heroku no comprime.
   - **Impacto:** la carga inicial baja unos 714 kB en lugar de unos 188 kB (3,8 veces más). Los JSON de `/api/orders` y `/api/products` (listas completas) también viajan sin comprimir; es notorio en mobile y en la APK.
   - **Sugerencia:** agregar el middleware `compression` (o servir precomprimidos).
6. [alta] [velocidad] Pedidos sin paginar y con HTML enriquecido completo. Archivos: `backend/src/orders/orders.service.ts:102-108`, `frontend/src/app/pages/orders/orders.component.ts:417-431` y `backend/src/orders/rich-text.util.ts:95`.
   - **Qué pasa:** `GET /orders` devuelve todos los pedidos con ítems, pagos, historiales y descripción. La descripción admite `data:image` en base64 (E1 confirmó que se guardan); el límite cuenta solo texto plano.
   - **Impacto:** cada imagen pegada en un pedido viaja en cada carga del listado y en cada recarga por realtime.
   - **Sugerencia:** un DTO de listado liviano (sin descripción ni historiales), paginado o al menos filtrado a pedidos abiertos por defecto, y subir las imágenes del editor a Storage.
7. [media] [rendimiento] El listado de productos recorre todos los pedidos y el catálogo por cada producto. Archivos: `backend/src/products/products.service.ts:128-150`, `product-stock.util.ts:9-33` y `:88-95`, `product-production.util.ts:198-201`.
   - **Qué pasa:** por producto, `getTotalReservedForProduct` recorre todos los pedidos y sus ítems, y se arma dos veces `store.products.map(...)` como catálogo. Encima recalcula el precio (`withCurrentCost`).
   - **Impacto:** O(P² + P·O·I); con 300 productos y 500 pedidos son unas 600 mil iteraciones más 300 cálculos de precio por request, y se repite en cada evento realtime.
   - **Sugerencia:** precalcular un `Map<productId, reservado>` y el catálogo una sola vez por request.
8. [media] [rendimiento] El costo se recalcula de cero en cada ítem, sin memo. Archivos: `backend/src/settings/cost-calculator.service.ts:730-736` y `:237-281`, `dashboard/dashboard.service.ts:265-298` y `:445-449`.
   - **Qué pasa:** el ranking del dashboard llama `resolveOrderItemUnitCost` por cada línea vendida, y esto recorre la receta y los componentes del producto en forma recursiva.
   - **Impacto:** un producto vendido 200 veces se recostea 200 veces en cada `GET /dashboard/stats`. Ese GET se dispara en todos los clientes abiertos con casi cualquier cambio.
   - **Sugerencia:** un memo por request (`Map<productId, costo>`).
9. [media] [velocidad] El realtime dispara recargas completas en todos los clientes, incluido el que hizo el cambio. Archivos: `frontend/src/app/core/services/realtime.service.ts:141-154`, `pages/dashboard/dashboard.component.ts:195-199` y `layout/layout.component.ts:116`.
   - **Qué pasa:** el dashboard escucha 6 scopes, y el layout recarga insumos en cada evento `supplies`, que también emiten todos los cambios de pedidos.
   - **Impacto:** guardar un pedido provoca en cada pestaña abierta un GET de stats, de pedidos y de insumos.
   - **Sugerencia:** omitir el eco del propio cliente (por request id) y aplicar parches por id cuando el evento trae `entity/id`.
10. [media] [velocidad] Imágenes de producto sin miniaturas. Archivos: `backend/src/upload/upload.controller.ts:47` (hasta 5 MB) y `frontend/src/app/components/product-mobile-card/product-mobile-card.component.html:3-8`.
    - **Qué pasa:** la tarjeta mobile pide la imagen original para mostrarla a 72×72.
    - **Impacto:** una lista de 50 productos con fotos de celular baja decenas de MB.
    - **Sugerencia:** generar una miniatura al subir (sharp o resize en el cliente) y usar `loading="lazy"`, o `NgOptimizedImage` (ngSrc: 0 usos; solo 7 de 20 `<img>` son lazy).
11. [media] [rendimiento] Insumos usa detección de cambios Default y getters que rehacen arrays. Archivo: `frontend/src/app/pages/supplies/supplies.component.ts:327-360` y `:513-519`, con uso en `supplies.component.html:47,67,153,199,269`.
    - **Qué pasa:** es la pantalla más grande (2.045 líneas) y está en Default. Los getters `spoolRows` (crea 3 Maps más filter/map), `mobileFilteredSupplies` (copia y ordena) y `spoolShortAlerts` se recalculan en cada ciclo, y hay funciones en el template (`coversLabel`, `formatSupplierLead`…).
    - **Impacto:** se recalcula todo en cada tecla o clic.
    - **Sugerencia:** pasar a OnPush con `computed()`.
    - Hay 54 de 247 componentes sin OnPush; los más grandes son `sale-form`, `product-form`, `general-values`, `sales`, `profit-settings` y `layout`.
12. [baja] [velocidad] El budget del build no protege. Archivo: `frontend/angular.json` (production.budgets, initial con aviso en 2,2 MB y error en 2,5 MB).
    - **Impacto:** el inicial real es de 714 kB, así que el budget es 3 veces más laxo de lo necesario y no detecta regresiones.
    - **Sugerencia:** aviso en unos 800 kB y error en 1 MB.
    - Además, `order-detail.component.scss` ya supera el budget de estilos: 12,62 kB contra 12 kB.
13. [baja] [velocidad] Firebase entra en la carga inicial: chunk-S7ZQUTLX de 124 kB, 32 kB comprimido. Lo trae `AuthService`/interceptor.
    - **Sugerencia:** importar `firebase/auth` de forma dinámica solo en login y al renovar el token, si el flujo lo permite.
14. [baja] [velocidad] Dependencia de raíz sin uso. Archivo: `package.json` (raíz) → `"tesseract.js": "^5.1.1"`.
    - **Qué pasa:** no hay ningún import en `backend/src`, `frontend/src` ni `scripts`, pero Heroku la instala con `tesseract.js-core` (wasm pesado).
    - **Impacto:** build más lento y slug más grande.
    - **Sugerencia:** quitarla si de verdad no se usa.
15. [baja] [rendimiento] El ETag serializa dos veces. Archivo: `backend/src/common/interceptors/etag.interceptor.ts:46-49`.
    - **Qué pasa:** hace `JSON.stringify` + md5 de la respuesta completa y después Express la vuelve a serializar. Con 304 igual se calcula todo (precios y stock).
    - **Impacto:** CPU duplicada en los listados grandes.
    - **Sugerencia:** con compresión y DTOs livianos alcanza; si no, cachear el ETag por versión del store.
16. [baja] [rendimiento] Todo el estado vive en memoria y se carga completo al arrancar. Archivo: `store-persistence.service.ts:381-421`.
    - **Qué pasa:** `chatMessages`, `supplyMovements` y pedidos con historial crecen sin límite.
    - **Impacto:** en un dyno Basic (512 MB) hay riesgo de R14 (memoria) a mediano plazo, y el arranque se alarga.
    - **Sugerencia:** archivar o paginar mensajes y movimientos viejos.

Lo que está bien:
- Las 38 rutas son lazy y hay precarga selectiva (dashboard y ventas).
- No queda ningún `*ngFor`; los 258 `@for` tienen `track`.
- Las suscripciones a realtime usan `takeUntilDestroyed`.
- El catálogo NgRx se cachea con `loaded`.
- El esquema tiene índices en todas las FK que usa el sync.
- El SSE manda un heartbeat cada 25 s, por debajo del límite de 55 s de Heroku.

## Mediciones
**Medido** (build de producción real, Angular 19, configuración production):
- **Inicial:** 713,80 kB sin comprimir, unos 187,66 kB comprimido según la estimación de ng. El inicial no tiene ningún chunk que pase de 171 kB: el mayor es de 170,8 kB, seguido por el de Firebase con 124 kB y el del Router con 104 kB.
- **Lazy:** 123 chunks. Los mayores:
  - un chunk compartido de formularios y diálogos de producto y presupuesto (499 kB)
  - jspdf (405 kB)
  - chart.js junto con los componentes mobile (304 kB)
  - Firebase y Material (232 kB)
  - quill (205 kB y 159 kB)
  - html2canvas (203 kB)
  - chart (205 kB)
  - wallet (157 kB)
  - print-jobs (138 kB)
  - order-detail (127 kB)
- **Total de JS en el build:** 5,2 MB.
- **Avisos:** budget excedido en `order-detail.component.scss` y avisos CommonJS de canvg/core-js.

**Estimado (no medido):**
- La cantidad de consultas por guardado y el riesgo de pasar el timeout de 5 s, calculados con volúmenes supuestos (200 pedidos, 300 productos, miles de mensajes). No pude medir latencia ni compresión en producción porque el proxy de esta sesión bloquea el host de Heroku (403).
- La complejidad de los listados de productos y del dashboard.
- El peso de las imágenes.

## Archivos
- backend/src/store/store-document.sync.ts
- backend/src/store/store-persistence.service.ts
- backend/src/store/route-registry.ts
- backend/src/chats/chats.service.ts
- backend/src/main.ts
- backend/src/common/static-frontend.ts
- backend/src/common/interceptors/etag.interceptor.ts
- backend/src/orders/orders.service.ts
- backend/src/orders/rich-text.util.ts
- backend/src/products/products.service.ts
- backend/src/products/product-stock.util.ts
- backend/src/products/product-production.util.ts
- backend/src/settings/cost-calculator.service.ts
- backend/src/dashboard/dashboard.service.ts
- backend/src/upload/upload.controller.ts
- frontend/angular.json
- frontend/src/app/core/services/realtime.service.ts
- frontend/src/app/pages/supplies/supplies.component.ts
- frontend/src/app/pages/orders/orders.component.ts
- frontend/src/app/components/product-mobile-card/product-mobile-card.component.html
- package.json
- Log del build: (archivo temporal de la sesión en la nube, no disponible)

## Supuestos
- Producción usa la versión de Prisma del lock (7.x), con el timeout por defecto de 5 s en `$transaction` interactivo y upsert no nativo en MySQL.
- El plan de JawsDB es el que está por defecto en `scripts/heroku-setup.sh` (`kitefin`); no verifiqué el plan real.
- Supuse volúmenes de datos de un negocio chico en crecimiento; no tuve acceso a la base real.

## Pendiente / dudas
- Conviene medir en producción `/api/health` (el campo `persistence.healthy/lastError`) para ver si ya hubo guardados fallidos por timeout.
- También conviene medir el tamaño real de la respuesta de `GET /api/orders` y `GET /api/products`, y confirmar con `curl -H "Accept-Encoding: gzip" -I` que no sale comprimido.
- Falta confirmar el plan de JawsDB: kitefin tiene un límite de almacenamiento muy chico.
- No revisé el endpoint `reconcile-missing-supplies` que se dispara al entrar a /productos (E23) más allá de ver que no persiste por la vía HTTP.

## Para la bitácora
Rendimiento: el cuello principal es la persistencia. Cada cambio reescribe tablas enteras fila por fila en una transacción con timeout de 5 s, con riesgo de perder datos al crecer; además, Heroku sirve API y frontend sin compresión (inicial de 714 kB contra unos 188 kB comprimido). El build mide 714 kB de inicial y 123 chunks lazy, y las rutas ya son lazy.