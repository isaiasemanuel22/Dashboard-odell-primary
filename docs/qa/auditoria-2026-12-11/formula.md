Hecho: la regla nueva del 2026-12-11 quedó implementada en backend y frontend. El margen de error del proceso ya no lleva el margen del área:
precio = (material + purga + luz + máquina) × (1 + margen) + error + mano de obra.
El costo no cambió, y tampoco insumos (× 2 + error), packaging (× 1,25) ni mano de obra.
- `priceFromCostAndMargin(cost, margin, labor, errorCost = 0)` hace la misma cuenta en backend y en frontend. Con el ejemplo, 43.339 / 200 % / error 10.001, los dos dan $110.015.
- Ítem «Impresión / proceso» (§16.6): `processPriceItem` recibe el error, y hay 2 funciones nuevas en los dos gemelos de price-items: `processTotalFromPercent` y `processPercentFromTotal`. El % se aplica sin el error, también cuando el % está guardado. Al editar el total de la fila del proceso, el % se recalcula con la inversa que descuenta el error.
- El error del proceso llega a todos los cálculos de precio:
  - backend: `calculateProductPricing` y `resolveProductPrice`
  - frontend producto: servicio de vista previa, formulario, store/effects y detalle (tabla «Composición del costo»)
  - cotizaciones a medida: `order-fdm-quote`, `order-estampado-quote` y la pantalla de presupuesto manual (`order-form-line`, precio «Calculado»)
  En el formulario y en el effect, el error del proceso es el error del desglose menos el error de los insumos.
- Combos y diseño/modelado no cambian: no tienen error de proceso propio.
- Commit 4a80715 en la rama `fix/error-fuera-del-margen`, con push solo de la rama. No hubo push a main ni a heroku, ni deploy, ni db:push, ni cambios de esquema.

Archivos (21, en /home/user/odell-fix):
- backend/src/settings/cost-calculator.service.ts (+ .spec.ts)
- backend/src/products/price-items.util.ts (+ .spec.ts)
- frontend/src/app/shared/utils/pricing.util.ts, price-items.util.ts, product-price-rows.util.ts (+ sus 3 specs), order-fdm-quote.util.ts, order-estampado-quote.util.ts
- frontend/src/app/core/services/product-pricing.service.ts
- frontend/src/app/pages/products/product-form/product-form-pricing.service.ts
- frontend/src/app/pages/products/product-form/store/product-form-pricing/product-form-pricing-calculation.service.ts (+ spec), product-form-pricing.effects.ts
- frontend/src/app/pages/products/product-detail/product-detail.component.ts
- frontend/src/app/pages/orders/order-form/linea/order-form-line.component.ts
- docs/BUSINESS-RULES.md: §3 (precio del proceso), §16.1.1 (regla nueva, ejemplo 43.339 → 110.015, el error queda como costo al cerrar el pedido), nota en «Márgenes que se muestran», ejemplo de la taza (precio $8.923 → $8.864, proceso $873 → $814), §16.6, línea a medida y §25.6
- docs/PRECIOS-Y-COSTOS.md: corregidos los insumos (× 2 + error, ya no 50 %), el error en insumos, el packaging, la fórmula, y todos los ejemplos de las secciones 6 a 8 recalculados (FDM 6.014, resina 4.984, taza 4.133, combo 10.414, pedido de 4 casos).

Supuestos:
- Si no hay desglose (producto con costo guardado y sin datos para recalcular), el error se toma como $0 y el precio queda como antes.
- En el detalle del producto, el error se recalcula con los Ajustes de hoy y se limita al costo del proceso guardado.
- El precio «Calculado» de una línea de catálogo en el pedido usa el error del desglose de la línea si tiene especificaciones 3D o de estampado; si no, $0.
- Por lint, corrí `prettier --write` solo sobre `cost-calculator.service.spec.ts`; el resto quedó como estaba.

Pendiente / dudas (para Isaías):
1. Hay 4 lugares que calculan el % como total/costo − 1 y no les cambié la semántica. Con la regla nueva, un producto calculado se ve por debajo del objetivo (ejemplo: 154 % con objetivo 200 %):
   - «margen del proceso» de la caja de precio (`processMarginPercent`)
   - `marginPercent` que devuelve el backend
   - «% ganancia» de las líneas de pedido/presupuesto (`line-profit.util`, incluida la línea Impresión 3D del presupuesto manual)
   - el % resumen de la tabla
   Lo dejé como POR DEFINIR en §16.1.1. El % editable del ítem proceso sí sigue mostrando el margen del área (200 % se ve 200 %).
2. Los precios guardados no cambian hasta usar «Actualizar precios».
3. El ejemplo del mate en BUSINESS-RULES (~línea 181, insumo al costo) ya estaba viejo antes de este cambio y no lo toqué.

Tests (resultados reales):
- `npm test --prefix backend` → pasó: 112/112 suites, 735/735 tests (antes 732; 3 nuevos).
- `npm run build --prefix backend` → pasó.
- `npm run build --prefix frontend` → pasó (solo advertencias de CommonJS que ya estaban).
- `ng test --watch=false --browsers=ChromeHeadless` (frontend completo) → pasó: 299/299. Usé `CHROME_BIN` apuntando a un script en el scratchpad que llama a `/opt/pw-browsers/chromium-1243/chrome-linux64/chrome --no-sandbox`, porque como root Chromium no arranca sin `--no-sandbox`.
- `npx eslint` sobre los 4 archivos del backend que cambié → sin errores.

Para la bitácora:
- 2026-12-11 · fix(precios) [§16.1.1]: el margen de error del proceso sale del margen del área (precio = base × (1 + margen) + error + MO); costo, insumos, packaging y MO sin cambios. Backend y frontend dan lo mismo (43.339 → $110.015). Rama `fix/error-fuera-del-margen` (4a80715), sin deploy.
- Docs: BUSINESS-RULES §16.1.1/§16.3/§16.6/§25.6 y PRECIOS-Y-COSTOS al día. POR DEFINIR: qué % mostrar en «margen del proceso» y en el % de las líneas, que ahora se ven por debajo del objetivo.