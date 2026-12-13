Hecho:
- **Levantado:** backend en el puerto 3000 y frontend en el 4300, con MariaDB local. Usé MariaDB y no Postgres porque el esquema de Prisma es MySQL. El backend cargó los datos demo y entré con el login local `testing@test.com` / `123456`, sin Firebase.
- **Recorrido:** 34 rutas en escritorio (1366×768) y en celular (390×844). Flujos probados:
  - producto con insumo;
  - presupuesto manual de Impresión 3D convertido en pedido, con seña, entrega y cobro del saldo;
  - cancelación de un pedido;
  - egreso en Billetera, feria nueva, evento en el calendario, Ajustes, alta de usuario y pedido nuevo desde el celular.
- **Cierre:** frené todos los procesos que arranqué (no queda ninguno corriendo). El documento agents/navegador quedó en «terminado», con 19 hallazgos.

Hallazgos (las capturas están en (archivo temporal de la sesión en la nube, no disponible)):
1. [media] [lógica] **Mano de obra negativa se guarda como 0 sin aviso** — /ajustes/valores-generales.
   - Pasos: poner -50 en «Mano de obra» y tocar «Guardar cambios».
   - Esperado: un error de validación.
   - Obtenido: el PATCH /api/settings/core-values guarda `laborCostPerHour: 0` y no muestra ningún mensaje, lo que cambia todos los precios. Lo volví a dejar en 800.
   - Evidencia: d-ajustes-negativo.png y la request.
2. [media] [uso] **Una feria abierta del mes pasado queda escondida** — /ferias.
   - fair-4 sigue abierta desde el 17/11 y la vista de diciembre no avisa.
   - «Abrir modo feria en el celular» lleva a /ferias/fair-4/vender y no a la feria planificada.
   - «Qué llevar a la próxima» mostraba «martes 17/11», que ya pasó.
   - Esperado: un aviso de feria sin cerrar, o ir a la próxima.
   - Evidencia: d-ferias.png y GET /api/fairs.
3. [media] [uso] **No se puede abrir la caja de una feria que no es de hoy** — /ferias/fair-5/vender.
   - Pasos: crear una feria para el 13/12 y entrar a vender.
   - Obtenido: la pantalla dice «Abrila desde Ferias», pero en Ferias no hay botón para hacerlo. El fondo inicial de $5.000 que cargué al crearla no aparece en el detalle.
   - Evidencia: d-feria-vender-1.png, d-feria-detalle.png.
4. [media] [ux/ui] **«Registrar pago» después de entregar deja el monto vacío** — /pedidos/ord-8.
   - Pasos: «Marcar todo entregado», después «¿El cliente pagó? → Registrar pago».
   - Esperado: el monto precargado con el saldo de $9.176.
   - Obtenido: el campo queda vacío y sin foco.
   - Evidencia: d-order-pago-final-1.png.
5. [media] [uso] **Se puede crear un presupuesto manual con 0 h de impresión** — Nuevo presupuesto, línea Impresión 3D.
   - El bloque «Impresión» viene cerrado y «Faltan» solo pide precio y gramos, así que es fácil cotizar por debajo del costo.
   - Evidencia: dbg2.png, d-quote-nuevo-2.png.
6. [baja] [ux/ui] En el detalle de presupuesto y de pedido, la columna «Costo» muestra el total de la línea ($13.108) al lado de «P. unit.» ($4.588). Evidencia: d-quote-detalle.png.
7. [baja] [rendimiento] En cada carga de pantalla:
   - se manda dos veces POST /api/print-jobs/reconcile-missing-supplies, que es una escritura;
   - se repiten dashboard/stats (2 veces) y orders?openOnly (2 veces);
   - en el detalle del presupuesto, meta/templates/preview se pide 3 veces.
   - Evidencia: probe.js.
8. [baja] [uso] En el pedido nuevo desde el celular no se elige solo el responsable, aunque haya uno solo. Evidencia: m-pedido-nuevo-3.png.
9. [baja] [ux/ui] En el Calendario, «Atrasados» dice «Era el MIÉ 8» sin el mes (es julio), y las fichas de feria se cortan («11:00–20:00 Feri»). Evidencia: d-calendario.png.
10. [baja] [lógica] La feria creada desde Ferias no aparece en el Calendario. Por definir.
11. [baja] [ux/ui] En Nuevo evento, el campo «Vincular a» ofrece pedidos cancelados y entregados.
12. [baja] [visual] En Ferias, los promedios usan punto decimal («7.33» en vez de «7,33») y la tabla se corta a la derecha a 1366 px. Evidencia: d-ferias.png.
13. [baja] [visual] Tres detalles de pantalla:
    - en Cola de trabajo se corta el subtítulo («5 bloquead…»);
    - en Chats de escritorio el panel no usa todo el ancho;
    - un contacto sin nombre muestra el avatar «..».
    - Evidencia: d-cola.png, d-chats.png.
14. [baja] [visual] En celular, «Responsable: sin asignar» aparece desalineado en el pedido (m-pedidos_ord-7.png), y el dashboard escribe «Ord-1, ord-2» con mayúsculas desparejas.
15. [baja] [lógica] Datos incoherentes en Billetera:
    - figura una seña de ord-7 por $20.000, pero el pedido dice «Sin pagos»;
    - la venta sale-1 aparece cobrada dos veces;
    - se puede cargar un ingreso que menciona un pedido sin quedar vinculado a él.
16. [baja] [ux/ui] Insumos repite el aviso de stock bajo en dos carteles, y uno dice «Comprá desde Billetera» cuando en la misma pantalla está «Registrar compra». Evidencia: d-insumos.png.
17. [baja] [lógica] Billetera deja guardar egresos que llevan Caja efectivo a negativo (-$5.764) sin advertir al guardar. Por definir.
18. [baja] [documentación] BUSINESS-RULES se contradice: las líneas ~169 y ~493 dicen que no hay ganancia por el insumo, pero §16.3 dice costo × 2. La app sigue §16.3.
19. [baja] [accesibilidad] En la línea de un presupuesto, el campo de horas de impresión no tiene etiqueta.

Errores conocidos que siguen pasando:
- **E139:** sin usuarios dados de alta no se puede crear un pedido. Lo destrabé dando de alta un usuario.
- **E141:** se ofrece «Seña» en un pedido ya entregado.
- **E142:** con seña, «Saldo antes del despacho» muestra el total.
- **E143:** el historial dice «COLA DE TRABAJO», y en los pedidos entregados se muestra la fecha prevista.
- **E146:** «Mercado Pago · Mercado Pago».

Mediciones (local, base chica, servidor de desarrollo):
- **Carga hasta que terminan las llamadas al API:**

| Pantalla | ms |
|---|---|
| Dashboard | 498 |
| Pedidos | 490 |
| Pedido | 535 |
| Presupuesto | 543 |
| Cola | 567 |
| Billetera | 528 |
| Insumos | 467 |
| Ajustes y Clientes | 150–260 |

- **DOMContentLoaded:** entre 48 y 107 ms.
- **Llamadas al API por pantalla:** entre 8 y 20.
- **Descargas por carga completa:** unas 250–270, infladas porque el servidor de desarrollo no empaqueta; no representa producción.
- **Sin problemas:** ninguna request tardó más de 1 s, no hubo errores de consola ni respuestas 4xx/5xx, y no encontré overflow horizontal en celular.

Archivos:
- **Capturas:** las 133 están en (archivo temporal de la sesión en la nube, no disponible)
- **Scripts:** lib.js, sweep.js, keeper.js, step.js, probe.js y la carpeta f/, todos en (archivo temporal de la sesión en la nube, no disponible)
- **Resultados:** (archivo temporal de la sesión en la nube, no disponible) y (archivo temporal de la sesión en la nube, no disponible)
- **Configuración local:** backend/.env, que no se commitea.

Supuestos:
- Usé MariaDB en vez de Postgres por el esquema.
- Algunos hallazgos (el 15 y parte del 2) pueden venir de los datos demo y no del código.
- La base local quedó con los datos de QA que fui creando.

Pendiente / dudas / bloqueos:
- **No probado:** el login real con Google/Firebase, la subida de imágenes, WhatsApp/Meta, el agente de Chats, el reseteo de base, la APK y los navegadores que no sean Chromium.
- **Por definir:** los puntos 10 y 17, y la regla de los puntos 2 y 3.

Para la bitácora:
2026-12-11 · Navegador: app levantada en local (MariaDB + seed) y recorrida en escritorio y celular con flujos completos. 19 hallazgos nuevos; los de prioridad media: mano de obra negativa guardada como 0, feria de noviembre abierta y sin forma de abrir la caja, «Registrar pago» sin saldo precargado y presupuesto con 0 h. Siguen E139, E141, E142, E143 y E146.