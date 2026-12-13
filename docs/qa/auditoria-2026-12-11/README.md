# Auditoría completa de Odell — 2026-12-11

Ocho agentes revisaron la app en solo lectura. Uno además la levantó en local
y la usó en escritorio y celular. Otro implementó el cambio de fórmula.

**Reporte navegable completo:**
https://claude.ai/artifact/1NmCYkMJWoL3g1brtCWBC6 (privado de Isaías)

## Resumen

Los agentes reportaron 116 hallazgos. Sin duplicados quedan **114**:
3 críticos, 20 altos, 51 medios y 40 bajos.

| Categoría | Total | Crítica | Alta | Media | Baja |
|---|---|---|---|---|---|
| Errores lógicos (L) | 27 | 0 | 6 | 12 | 9 |
| Errores de servicio (S) | 7 | 2 | 1 | 2 | 2 |
| Rendimiento y velocidad (R) | 16 | 1 | 4 | 5 | 6 |
| Arquitectura (A) | 10 | 0 | 1 | 7 | 2 |
| UX y uso (U) | 18 | 0 | 3 | 11 | 4 |
| UI y accesibilidad (I) | 12 | 0 | 0 | 4 | 8 |
| Diseño visual (D) | 24 | 0 | 5 | 10 | 9 |

Lo marcado «deducido» sale de leer el código, no se probó. Los umbrales de
volumen están estimados: no se pudo medir producción.

## Atender ya

1. **Tabla borrada al arrancar.** Si al arrancar falla la carga de una tabla secundaria (egresos, calendario,
   ferias, proveedores, bobinas, movimientos de stock, chats), se toma como vacía y se persiste vacía: se
   borran todas sus filas en MySQL. Pasa en un deploy con columna nueva antes de `db:push:heroku`.
   `backend/src/store/store-persistence.service.ts:302-380`, `store/store-document.sync.ts:124-125`.
   **Mientras tanto: en deploys con cambio de esquema, correr `db:push:heroku` ANTES de publicar.** (arquitectura; deducido)
2. **Persistencia de tablas enteras.** Cada guardado reescribe colecciones enteras, fila por fila, en una
   transacción con timeout de 5 s. Cuando crezcan los datos falla, reintenta 3 veces y se rinde. Lo cargado
   se pierde en el próximo reinicio y la UI no avisa. `store-document.sync.ts:32-128`,
   `store-persistence.service.ts:488`, `route-registry.ts:37-49`. (arquitectura + rendimiento)
3. **Permisos.** Solo unos 21 de 140 endpoints que modifican datos controlan algo. (arquitectura)
4. **«Atrás» de Android.** Cierra los formularios de pedido, presupuesto, cliente, venta e insumo y se pierde
   lo cargado. `frontend/src/app/modals/form-dialog.service.ts:729`. (UX/UI + lógica frontend; deducido)
5. **Seña rechazada.** Si el backend rechaza la seña, se descarta en silencio y el pedido se crea igual.
   `frontend/src/app/modals/order-form-dialog.component.ts:193-197`. (lógica frontend)
6. **Costo en Ventas.** Ventas, Dashboard y Ferias calculan el costo de lo entregado sin el `unitCost` de la
   línea. `backend/src/sales/sales.service.ts:293-311`. (lógica backend)
7. **Comisión en mostrador.** Billetera y Dashboard suman las ventas de mostrador sin restar la comisión.
   `backend/src/treasury/treasury.service.ts:375-377`, `dashboard/dashboard.service.ts:208-212`. (lógica backend)
8. **Tareas cruzadas.** Al quitar una línea de un pedido, las tareas se cruzan porque se asocian por posición.
   `orders/orders.service.ts:298-321`, `print-jobs/order-tasks.service.ts:659-665`. (lógica backend)
9. **Mostrador y reservas.** La venta de mostrador ignora las reservas de los pedidos.
   `sales/sales.service.ts:538-580`. (lógica backend)
10. **Sin compresión.** Heroku sirve la API y el frontend sin gzip: la carga inicial pesa ~714 kB en vez de
    ~188 kB. `backend/src/main.ts`. (rendimiento)

## Archivos

| Archivo | Agente |
|---|---|
| [arquitectura.md](arquitectura.md) | Arquitectura (16 hallazgos) |
| [rendimiento.md](rendimiento.md) | Rendimiento y velocidad (16), con mediciones del build |
| [logica-backend.md](logica-backend.md) | Lógica del backend contra BUSINESS-RULES (16) |
| [logica-frontend.md](logica-frontend.md) | Lógica del frontend (8) |
| [uxui.md](uxui.md) | UX, uso y accesibilidad (20) |
| [diseno.md](diseno.md) | Diseño visual (21) |
| [navegador.md](navegador.md) | App levantada en local y usada como cliente (19) |
| [formula.md](formula.md) | Implementación del error del proceso fuera del margen |

Las capturas del navegador quedaron en la sesión en la nube y no están en el repo.
