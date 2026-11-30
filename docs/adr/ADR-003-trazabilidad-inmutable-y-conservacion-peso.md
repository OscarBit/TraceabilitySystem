# ADR-003: Trazabilidad Inmutable (*Append-Only*) y Conservación de Peso

- **Estado**: Aceptado
- **Fecha**: 2026-11-30

## Contexto

En el tallado de esmeraldas, cada transición física (`Ingreso` → `Desbaste` → `Tallado` → `Entregado`) implica pérdida de material (merma) y custodia por distintos actores/ubicaciones. Modificar registros históricos destruiría la auditoría, y permitir incrementos de peso o alteraciones post-entrega facilitaría fraude o errores de inventario.

## Decisión

1. **Modelo *Append-Only* en `HistorialEstadoPiedra`**: Cada llamada a `POST /piedras/{id}/estado` inserta un nuevo registro en `historial_estados_piedra` y actualiza `Piedra.estado_actual`. Nunca se sobrescriben transiciones previas.
2. **Conservación de peso (`RN-02`)**: Para cualquier estado distinto de `Ingreso`, si se informa `peso_ct`, este debe ser `<=` al `peso_ct` registrado en `Ingreso` (HTTP `400` en caso contrario).
3. **Límite de peso del `Lote` (`RN-01`)**: La suma del último `peso_ct` conocido de todas las piedras del lote más el nuevo peso no puede exceder `lote.peso_total_ct` (HTTP `400`).
4. **Bloqueo en `Entregado` (`RN-03`)**: Una piedra en estado `Entregado` no puede cambiar de estado ni alterar `peso_ct`, `longitud_mm`, `ancho_mm` o `profundo_mm` (HTTP `403`, solo permite notas), y tampoco puede modificar su `plan_corte` vía `PATCH /piedras/{id}/plan_corte` (HTTP `403`).
5. **Herencia de `plan_corte` (`RN-04`)**: Al pasar a `Desbaste` sin especificar `plan_corte`, se hereda automáticamente el de `Ingreso`.

## Consecuencias

- **Positivas**: Pista de auditoría completa, prevención matemática de sobrepeso en piedras y lotes, e inmutabilidad física tras la entrega.
- **Negativas / Trade-offs**: Cualquier error de digitación en una transición no se borra sino que requiere registrar una nueva entrada correctiva (o anular el lote antes de su cierre si aplica).

## Referencias

- [`backend/app/models.py`](../../backend/app/models.py)
- [`backend/app/routers/piedras.py`](../../backend/app/routers/piedras.py)
