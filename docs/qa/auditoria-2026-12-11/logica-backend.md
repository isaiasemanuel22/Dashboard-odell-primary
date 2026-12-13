Hecho:
- Revisé la lógica de backend/src en pedidos, tareas y stock, entregas, pagos, ventas de mostrador, Billetera, Dashboard, ferias, presupuestos, precio mayorista y el webhook de Meta, comparando cada módulo con su sección de BUSINESS-RULES (§9, §10, §13, §15, §16, §20, §21, §26). Solo leí; no modifiqué nada.
- Encontré 16 errores nuevos, cada uno comprobado en el código con un escenario concreto. No repito E1–E146, ni lo de comisiones del balance por área (E140), ni lo del error del proceso sobre el margen del área.
- Los más graves: Ventas recalcula el costo de los pedidos entregados sin usar el costo guardado en cada línea; al quitar una línea las tareas se mezclan porque se asocian por posición; la venta de mostrador puede vender unidades reservadas; la Billetera suma las ventas de mostrador sin restar la comisión.

Hallazgos:
1. [alta] [lógica] Ventas, Dashboard y Ferias calculan el costo de los pedidos entregados sin el costo guardado en la línea. Ubicación: backend/src/sales/sales.service.ts:293-311 (toOrderEntry). `SaleEntryItem` (common/interfaces.ts:1071) no copia `unitCost`, `designUnitPrice`, `includesPrint` y medidas del impreso, `budgetedHours`, `estampadoSupplies` ni `packagingSupplies`.
   - Escenario: un pedido con «Agregar servicio» de un tercero a $10.000 con costo $8.000 se entrega. Ventas muestra costo $0 y ganancia $10.000, cuando son $2.000 (cost-calculator.service.ts:770-775 devuelve 0 si falta `unitCost`).
   - Otro: una línea de catálogo con costo editado por ítem (§16.6) se calcula con el costo actual del catálogo.
   - Otro: si después se borra el producto, `resolveCatalogUnitCost` devuelve 0 (cost-calculator.service.ts:730-735) y todo lo vendido de ese producto pasa a ser ganancia.
   - Regla: §16.6, §16.3, §21 (movimientos históricos), §25.3.2.
   - Sugerencia: copiar la línea entera a `SaleEntryItem`, o calcular el costo con el mismo `resolveOrderItemLineCost(item)` que usa el pedido.
2. [alta] [lógica] Al quitar una línea de un pedido, las tareas y los contadores quedan cruzados, porque se asocian por posición. Ubicación: orders/orders.service.ts:298-321 (keepFulfillmentCounters) y print-jobs/order-tasks.service.ts:659-665 (ensureItemTask busca por `orderItemIndex` sin mirar el estado), 1281-1295 (cancelStaleTasks solo cancela tareas SERVICE).
   - Escenario: pedido con [0] Diseño «Logo» (tarea TERMINADA) y [1] Modelado «Pieza» (tarea por hacer). Se quita «Logo» y «Pieza» pasa a la posición 0. Hereda la tarea TERMINADA de «Logo» (renombrada) y se puede entregar sin haberse hecho. Su tarea original se cancela.
   - Con productos de catálogo, la tarea de producción que estaba en la posición 1 queda huérfana y abierta. «Preparar pedido» nunca puede terminar (order-tasks.service.ts:244-251) y el pedido no llega a TERMINADO.
   - Regla: §10.1 (quitar un ítem cancela sus tareas; si hay tareas terminadas se crea un pedido nuevo), §13.3, §15.
   - Sugerencia: asociar línea y tarea con un id estable por línea, o reindexar las tareas al quitar líneas y cancelar las de posiciones que ya no existen (sin importar el tipo).
3. [alta] [lógica] La venta de mostrador ignora las reservas de los pedidos. Ubicación: sales/sales.service.ts:538-580 (applyRetailStockChange descuenta `product.stock` sin mirar `reservedQuantity`) y orders/orders.service.ts:795-806.
   - Escenario: stock 2. El pedido A tiene «Preparar pedido» en progreso y reserva 2. En mostrador se venden 2 y el stock queda en 0. Al entregar el pedido A, la API responde 400 «Stock físico inconsistente».
   - Regla: §9 («las unidades reservadas dejan de estar disponibles para otras operaciones»).
   - Sugerencia: validar contra `buildProductStockOverview(...).available`, o al menos avisar y recalcular la reserva del pedido afectado.
4. [alta] [lógica] La Billetera suma las ventas de mostrador con su total bruto, sin restar la comisión. Ubicación: treasury/treasury.service.ts:375-377. Lo mismo hace el Dashboard: dashboard/dashboard.service.ts:208-212 suma `sale.total` a «cobrado» y no suma `sale.fee` a «comisiones».
   - Escenario: venta de mostrador de $10.000 por Mercado Pago con comisión de $600.
     - El saldo de la cuenta Mercado Pago sube $10.000, pero «Ingresos por ventas» (`getCollectedIncome`, sales.service.ts:117-125) suma $9.400. El disponible no cierra con ingresos − egresos.
     - La «Ganancia neta» del Dashboard queda $600 por encima de la de Ventas, que sí la resta (`monthlyNetProfit`).
   - Regla: §20 (comisión del medio de pago), §29.3, §9.6.
   - Sugerencia: usar el neto `toCents(total) − toCents(fee)` en los saldos por cuenta y sumar `sale.fee` en las comisiones del Dashboard.
5. [media] [lógica] Borrar una venta de mostrador puede inflar el stock. Ubicación: sales/sales.service.ts:577-579 (`Math.max(0, stock + delta)`).
   - Escenario: stock 2. Se venden 5 (por la API o el agente; la API no valida el stock) y el stock queda en 0. Se borra la venta y el stock pasa a 5: aparecen 3 unidades que no existen.
   - Sugerencia: guardar cuánto se descontó de verdad y devolver solo eso, o rechazar la venta sin stock (ver «Por definir»).
6. [media] [lógica] Editar una venta de mostrador vieja le cambia los precios. Ubicación: sales/sales.service.ts:163-172 y 510-516 (`buildRetailItem` siempre usa `resolveCatalogUnitPrice`).
   - Escenario: venta de octubre a $1.000. El producto sube a $1.200. En diciembre se corrige solo la nota o el medio de pago, y el total pasa a $1.200: cambian los ingresos de octubre y el saldo de la cuenta. Si el nuevo precio queda por debajo del costo, además exige un motivo de venta a pérdida.
   - Regla: §18 (precio acordado), §21 (movimientos históricos).
   - Sugerencia: si `data.items` no viene, conservar los `unitPrice` guardados.
7. [media] [lógica] «Marcar todo entregado» antes de iniciar la preparación no descuenta el stock terminado si hay producción abierta. Ubicación: orders/orders.service.ts:857-875 (`settleUncoveredDelivery` sale con `return` si existe una tarea de producción abierta).
   - Escenario: pedido de 5, stock 2, «Preparar pedido» sin iniciar (no hay reserva) y tarea «Hacer 3». Se entrega todo forzado: la tarea se archiva y consume los insumos de 3, pero las 2 unidades terminadas siguen en stock.
   - Regla: §9 y §15.
   - Sugerencia: antes de salir, descontar del stock terminado `min(uncovered − cantidad de la tarea abierta, stock)`.
8. [media] [lógica] Los combos que se arman con piezas: se reserva lo que se podría armar, pero la entrega pide stock terminado y nunca descuenta las piezas. Ubicación: products/product-stock.util.ts:83-101 (el stock físico suma las unidades armables), orders/orders.service.ts:802 y 818-827.
   - Escenario: un combo con stock terminado 0 y piezas para 2 unidades. Un pedido de 2 reserva 2 y no genera producción. La entrega parcial responde 400 «Stock físico inconsistente». La entrega forzada no descuenta ni el combo ni las piezas.
   - Además, la reserva del combo no baja la disponibilidad de las piezas: otro pedido puede reservar las mismas piezas.
   - Regla: §9 y §25.6 (el stock disponible del combo puede derivar del armado).
   - Sugerencia: al entregar o reservar, consumir o reservar las piezas de lo que falte en terminado.
9. [media] [concurrencia] Guardar un producto pisa su stock con el valor que tenía al abrir el formulario. Ubicación: products/products.service.ts:620-623. El frontend siempre manda `stock` (frontend/src/app/pages/products/product-form/services/product-payload-builder.service.ts:145).
   - Escenario: se abre «Editar producto» con stock 5. Mientras tanto se entregan 2 y el stock queda en 3. Se guarda un cambio de precio y el stock vuelve a 5. Si queda por debajo de lo reservado, también rompe la entrega (hallazgo 3).
   - Sugerencia: mandar `stock` solo si el usuario lo cambió, o exigir la versión de stock leída (comparar y fallar si cambió).
10. [media] [lógica] Se aceptan cantidades con decimales, pero el precio las trunca. Ubicación: orders/order-pricing.util.ts:28 (`Math.trunc`) y common/utils/loss-sale.util.ts:58, contra el DTO common/dto/order.dto.ts:250-252 (`@Min(0.0001)`, no exige entero). El costo, `orderLineCost`, no trunca.
    - Escenario: «Agregar insumo» de 2,5 m a $1.000 cobra $2.000 con costo $2.500. Una cantidad de 0,5 cobra $0.
    - Regla: §10 («Agregar insumo»: precio y costo = cantidad × precio unitario).
    - Sugerencia: o se exige entero en el DTO (salvo insumos) o no se trunca.
11. [media] [lógica] El mínimo mayorista multiplica las líneas de diseño por la cantidad. Ubicación: orders/wholesale-pricing.util.ts:64-68 (`base × quantity`), cuando el diseño se cobra a precio cerrado (`calculateOrderLineSubtotal`).
    - Escenario: revendedor con mínimo de $100.000. El pedido lleva un logo de $20.000 con cantidad 10 y una taza de $5.000 × 2. Lo que se cobra de verdad son unos $30.000, pero cuenta $210.000 y aplica el precio mayorista.
    - Regla: §10 (compra mínima mayorista).
    - Sugerencia: calcular `listSubtotal` con `calculateOrderLineSubtotal`.
12. [media] [lógica] Los gastos y la diferencia de caja de una feria cerrada se pueden borrar. Ubicación: treasury/treasury.service.ts:319-344 (`removeExpense` no llama a `assertFairAllowsVoid`, que sí bloquea la anulación en 207-221).
    - Escenario: `DELETE /treasury/expenses/:id` sobre el gasto del stand de una feria cerrada lo borra y cambia el resultado de la feria y la Caja.
    - Regla: §26.1 (una feria cerrada queda cerrada), §21 (los movimientos son históricos).
    - Sugerencia: aplicar la misma guarda al borrar.
13. [baja] [lógica] Una falla registrada en una tarea ya TERMINADA o que después se cancela nunca descuenta los gramos perdidos. Ubicación: print-jobs/print-jobs.service.ts:319-360 (no valida el estado) y print-jobs/order-tasks.service.ts:1528-1530 (`consumedAt` ya puesto, o la tarea nunca llega a TERMINADO).
    - Regla: §12, «Fallas y reimpresión» (lo perdido se descuenta al terminar).
    - Sugerencia: rechazar fallas en tareas terminadas o descontarlas en ese momento; al cancelar, descontar solo las fallas.
14. [baja] [lógica] Anular o borrar un préstamo que ya tiene devoluciones deja la deuda en negativo, y queda oculta. Ubicación: treasury/treasury.service.ts:223-261 y 319-344. `assertLoanCoversRepayments` (610-645) solo se usa al editar.
    - Escenario: préstamo de $10.000, devolución de $4.000, se anula el préstamo. La deuda queda en −$4.000; `computeDebtorBalances` lo filtra y queda un ingreso de $4.000 sin préstamo detrás.
    - Regla: §21.2.
    - Sugerencia: aplicar la misma validación al anular o borrar.
15. [baja] [fechas] La fecha de entrega por defecto se calcula en la hora del servidor (UTC). Ubicación: quotes/quotes.service.ts:574-579 (aceptar presupuesto) y print-jobs/print-jobs.service.ts:502-507 (tarea interna).
    - Escenario: después de las 21:00 de Argentina, el día UTC ya es el siguiente y el pedido sale a 8 días en vez de 7.
    - Regla: §10 (7 días).
    - Sugerencia: usar `arTodayKey()` + 7.
16. [baja] [error silenciado] El webhook de Meta pierde el resto de un lote si falla un mensaje. Ubicación: meta/meta-webhook.service.ts:18-34: un solo try/catch para todo el lote.
    - Escenario: si `registerInbound` falla en el 1.º de 3 mensajes, el 2.º y el 3.º se descartan y se responde 200, así que Meta no reintenta.
    - Sugerencia: un try/catch por mensaje, o responder 500 si falló algo. Ya existe deduplicación por `externalMessageId`.

Riesgos en temas «Por definir»:
- Vender por encima del stock: el backend no lo impide (solo limita el frontend) y combinado con el borrado de la venta infla el stock (hallazgo 5).
- Editar o cancelar pedidos ENTREGADO o CANCELADO: la API lo permite. Además se pueden editar pedidos TERMINADO y PARCIALMENTE ENTREGADO, que §10.1 prohíbe (brecha ya anotada en §25.13). Con el hallazgo 2 eso puede dar por hecha una tarea que no se hizo.
- Cierre de feria (§26.4): el efectivo esperado no resta los gastos de la feria pagados con la caja de la feria. Si un gasto de $500 se paga en efectivo y se carga en Caja, el cierre registra otra diferencia de −$500 y la Billetera lo cuenta dos veces. Hay que preguntar si la fórmula debe restar los gastos en efectivo.

Archivos:
- backend/src/sales/sales.service.ts
- backend/src/orders/orders.service.ts
- backend/src/print-jobs/order-tasks.service.ts
- backend/src/print-jobs/print-jobs.service.ts
- backend/src/treasury/treasury.service.ts
- backend/src/dashboard/dashboard.service.ts
- backend/src/products/product-stock.util.ts
- backend/src/products/products.service.ts
- backend/src/orders/order-pricing.util.ts
- backend/src/orders/wholesale-pricing.util.ts
- backend/src/quotes/quotes.service.ts
- backend/src/meta/meta-webhook.service.ts
- backend/src/settings/cost-calculator.service.ts
- frontend/src/app/pages/products/product-form/services/product-payload-builder.service.ts

Supuestos:
- El estado vive en memoria y en un solo proceso, así que las carreras posibles son de «último que guarda gana» (hallazgo 9), no de requests simultáneos dentro de un mismo método.
- Para las cantidades con decimales supuse que llegan por API, MCP o agente, porque el DTO las acepta; no revisé si el frontend las permite.

Pendiente / dudas:
- Mercado Pago (rama `feat/v6-mercadopago`) no está en `main`, no lo revisé.
- Tampoco revisé en detalle spools/bobinas (`spools.allocate`) ni los avisos automáticos.
- Para Isaías: ¿el efectivo esperado del cierre de feria resta los gastos pagados con la caja de la feria? ¿Las cantidades de las líneas tienen que ser enteras salvo en insumos?
- Los tests de Jest no cubren `toOrderEntry` con `unitCost` ni ventas de mostrador sobre stock reservado.

Para la bitácora:
- 2026-12-11 · QA lógica backend (solo lectura): 16 errores nuevos. Los más graves: Ventas calcula el costo de pedidos entregados sin el costo guardado de la línea; las tareas se mezclan al quitar una línea del pedido; el mostrador vende unidades reservadas; la Billetera no resta la comisión de las ventas de mostrador.