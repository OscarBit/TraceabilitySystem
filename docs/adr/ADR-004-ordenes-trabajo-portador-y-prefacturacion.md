# ADR-004: Órdenes de Trabajo, Rol Portador y Pre-facturación

- **Estado**: Aceptado
- **Fecha**: 2026-11-30

## Contexto

Un cliente puede entregar múltiples lotes en una misma recepción (ej. un lote `Fina` y lotes `Comercial_A/B/C`), y la persona que entrega o retira físicamente las gemas (mensajero/portador) no siempre es el dueño. Además, la regulación y la contabilidad requieren registrar el `rucom` por operación, verificar identidad al retiro y desglosar tratamientos sin bloquear la operación del taller.

## Decisión

1. **Entidad `OrdenTrabajo` (`OT-YYYY-NNN`)**: Agrupa uno o más `Lote`s activos, consolidando `quilates_recibidos` y `piedras_recibidas` mediante `recalculate_orden_totals`. Al crear un `Lote` sin `orden_trabajo_id`, se crea automáticamente una `OrdenTrabajo` en estado `Abierta`.
2. **Diferenciación `Fina` vs `Comercial_A/B/C` (`RN-05`)**: Solo los lotes `Fina` generan registros individuales en `Piedra` con QR. Los lotes `Comercial_*` se controlan a granel (`estado_granel`). Se prohíbe convertir un lote entre `Fina` y `Comercial_*` tras su creación.
3. **Rol `Portador` con cédula obligatoria única (`RN-06`)**: En `PersonaCreate` y `POST /personas/`, el rol `Portador` exige `cedula` no vacía, fuerza `tipo_documento = "CC"` y valida unicidad por `(rol=Portador, cedula)`.
4. **Cierre de OT y verificación de identidad (`RN-07`)**: `PUT /ordenes/{id}/cerrar` exige `identidad_verificada == True`, valida `quilates_entregados <= quilates_recibidos` y `piedras_entregadas <= piedras_recibidas`, restringe el retiro a los portadores autorizados (salvo `Administrador`) y valida la consistencia del desglose opcional por tratamientos (`OrdenTrabajoCerrar.validate_breakdown`).
5. **Pre-facturación y `rucom` por OT (`RN-08`)**: `rucom` es opcional y propio de cada OT. `total_facturar` se calcula como `round(quilates_entregados * valor_por_quilate, 2)` en COP.

## Consecuencias

- **Positivas**: Trazabilidad clara de quién entrega y retira la mercancía, soporte unificado para piedra fina y granel comercial bajo una misma OT, y cálculo contable reproducible.
- **Negativas / Trade-offs**: El desglose de tratamientos se registra agregado por OT y no por piedra individual (ver sección de evolución futura en `BUSINESS_RULES.md`).

## Referencias

- [`backend/app/models.py`](../../backend/app/models.py)
- [`backend/app/schemas/base.py`](../../backend/app/schemas/base.py)
- [`backend/app/routers/ordenes.py`](../../backend/app/routers/ordenes.py)
- [`backend/app/routers/lotes.py`](../../backend/app/routers/lotes.py)
- [`backend/app/routers/personas.py`](../../backend/app/routers/personas.py)
