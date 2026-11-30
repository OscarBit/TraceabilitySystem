# ADR-007: Entregas Parciales por Lote, Acta Recibido a Satisfacción y Facturación por Ítem

- **Estado:** Aceptado
- **Fecha:** 2026-11-30
- **Change Request:** `CR-2026-001`
- **Relacionado con:** [ADR-004](./ADR-004-ordenes-trabajo-portador-y-prefacturacion.md), [`docs/BUSINESS_RULES.md`](../BUSINESS_RULES.md), [`docs/ENTITY_FIELD_ACCESS.md`](../ENTITY_FIELD_ACCESS.md)

## Contexto

En la operación real del taller esmeraldero, una `OrdenTrabajo` agrupa múltiples lotes con calidades y tarifas distintas (`Fina` y `Comercial_A/B/C`), y los clientes frecuentemente retiran piedras de un mismo lote en **múltiples entregas parciales** antes de completar la orden. El diseño anterior (`ADR-004`) acoplaba el cierre, la entrega física y la tarifa única (`valor_por_quilate`) directamente a la `OrdenTrabajo`, impidiendo:
1. Registrar retiros parciales por lote con trazabilidad de quién retira, cuánto se entrega y qué notas quedan asociadas.
2. Asignar tarifas diferenciadas por lote dentro de una misma OT (facturación desglosada por ítem).
3. Emitir un comprobante físico de entrega ("Recibido a Satisfacción") independiente de los valores financieros.

Tras una entrevista de arquitectura (`/grill-me`) con el propietario del negocio, se acordaron las decisiones estructurales de `CR-2026-001`.

## Decisiones (Resultado de `/grill-me`)

1. **Entregas parciales transversales en `Comercial_*` y `Fina` (`RN-11`)**:
   - Se introducen las entidades `EntregaLote` (`entregas_lote`) y `NotaLote` (`notas_lote`), además de campos acumulativos en `Lote` (`quilates_entregados`, `piedras_entregadas`, `motivo_discrepancia`, `fecha_entrega`, `foto_url`).
   - `POST /lotes/{id}/entregas` soporta retiros parciales tanto en lotes a granel (`Comercial_*`) como en lotes `Fina` (permitiendo pasar `piedra_ids` para transicionar esas piedras a `Entregado` en `HistorialEstadoPiedra`).
   - Si el acumulado de piedras iguala `cantidad_piedras`, el lote pasa automáticamente a `Entregado`. Si es menor y el usuario activa `cerrar_lote = True` (cierre anticipado por merma, devolución o pérdida), se exige `motivo_discrepancia` no vacío (`HTTP 422`). En caso contrario, el lote permanece en `EnProceso`.

2. **Tarifa `valor_por_quilate` por lote y facturación desglosada por ítem (`RN-08`)**:
   - Cada `Lote` tiene su propio `valor_por_quilate` (asignable solo por `Administrador`, `HTTP 403` para otros roles) y calcula `lote.total_facturar = round(lote.quilates_entregados * lote.valor_por_quilate, 2)`.
   - El total de la `OrdenTrabajo` (`ot.total_facturar`) se calcula como la suma de `total_facturar` de todos sus lotes activos (`is_active == 1`). En la vista "Detalles Facturación", la OT se presenta como factura desglosada por ítem (`Lote 1`, `Lote 2`, ...).

3. **Cierre desacoplado de `OrdenTrabajo` (`RN-07`)**:
   - `PUT /ordenes/{id}/cerrar` ya no solicita digitar manualmente los totales entregados, sino que los deriva de la suma de sus lotes activos.
   - Se bloquea el cierre de la OT (`HTTP 400`) mientras exista al menos un lote activo que no esté en estado `Entregado`.

4. **Acta imprimible "Recibido a Satisfacción" sin firma digital en pantalla (`RN-11`)**:
   - Cada registro en `EntregaLote` genera una vista imprimible limpia (`window.print()`) con cláusula de deslinde de responsabilidad, código QR del lote, datos de cliente/portador con cédula verificada, cantidades/quilates entregados y última nota.
   - Se decidió **no** implementar captura de firma manuscrita/digital en pantalla para priorizar agilidad operativa; la firma se estampa físicamente sobre el documento impreso y el acta omite intencionalmente cualquier valor financiero (`valor_por_quilate` / `total_facturar`).

5. **Separación de actores en Recepción (`RN-05`)**:
   - En la creación de `OrdenTrabajo` (`POST /ordenes/`) solo es obligatorio `cliente_id` (y `responsable_recepcion_id` se infiere del usuario autenticado si se omite).
   - En la creación de `Lote` (`POST /lotes/`) son obligatorios tanto `responsable_id` (quien recibe por parte del equipo) como `portador_id` (`RolPersona.Portador` con cédula obligatoria), ya que distintos portadores pueden entregar lotes diferentes dentro de una misma OT.

6. **Notas editables en `EnProceso`, fotografía WebP opcional y última nota (`RN-12`)**:
   - Los lotes permiten adjuntar `foto_url` (WebP vía `/upload/`) en recepción o en cualquier estado no anulado.
   - Las notas de proceso (`NotaLote` con `entrega_id = NULL`) son editables mientras el lote esté en `Recibido` o `EnProceso`; las notas vinculadas a una entrega son inmutables. Tanto `LoteDetailResponse` como `OrdenLoteSummary` exponen `ultima_nota` para visibilidad inmediata en la OT.

## Consecuencias

- **Positivas**: Flexibilidad total para entregas parciales y tarifas heterogéneas por lote dentro de una misma OT; auditoría completa de cada retiro físico mediante `EntregaLote`; actas físicas de descargo sin exponer precios al portador o taller.
- **Negativas / Trade-offs**: Mayor complejidad en las migraciones SQLite (`migrations.py`) y en los tests existentes que creaban lotes sin `portador_id`, los cuales debieron actualizarse para cumplir el nuevo contrato.

## Referencias

- [`backend/app/models.py`](../../backend/app/models.py)
- [`backend/app/migrations.py`](../../backend/app/migrations.py)
- [`backend/app/schemas/base.py`](../../backend/app/schemas/base.py)
- [`backend/app/routers/lotes.py`](../../backend/app/routers/lotes.py)
- [`backend/app/routers/ordenes.py`](../../backend/app/routers/ordenes.py)
- [`frontend/src/components/LoteViewer.jsx`](../../frontend/src/components/LoteViewer.jsx)
- [`frontend/src/components/OrdenTrabajoViewer.jsx`](../../frontend/src/components/OrdenTrabajoViewer.jsx)
