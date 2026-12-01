# ADR-008: Ingreso de Lotes a Granel por Conteo Estimado

- **Estado:** Aceptado
- **Fecha:** 2026-12-01
- **Contexto / CR:** `CR-2026-008`

## 1. Contexto y Problema

En la recepción de lotes comerciales a granel (`Comercial_A`, `Comercial_B`, `Comercial_C`) de gran volumen (ej. `1500 ct`), contar piedra por piedra en recepción es inviable. En la práctica operativa, el cliente pesa una sola piedra representativa en bruto (`peso_piedra_muestra_ct`) y divide el peso total del lote (`peso_total_ct`) entre ese peso muestra para estimar el número aproximado de piedras.

Dado que este número inicial es una aproximación estadística y no un conteo exacto:
1. Al entregar el lote transformado pueden salir **más o menos** piedras que la estimación inicial.
2. No debe exigirse `motivo_discrepancia` obligatorio al cerrar el lote con menos (o más) piedras que la estimación.
3. No debe bloquearse la entrega ni el cierre de la `OrdenTrabajo` por superar el número estimado de piedras, aunque **sí** debe mantenerse inviolable el límite de peso (`quilates_entregados <= peso_total_ct`).

## 2. Decisión Arquitectónica

1. **Nuevo enum `ModoConteoLote` (`Especifico` | `Estimado`) en `Lote`**:
   - Se agregan `modo_conteo` (default `Especifico`, inmutable tras creación) y `peso_piedra_muestra_ct` (`Float`, nullable) en `backend/app/models.py` y en la migración no destructiva `backend/app/migrations.py`.
2. **Restricción por calidad e invariante DbC en `LoteCreate` (`RN-13`)**:
   - Solo los lotes a granel (`Comercial_A`, `Comercial_B`, `Comercial_C`) pueden usar `modo_conteo == Estimado`; en `Fina` se rechaza con `HTTP 422`.
   - En `Estimado`, se exige `0 < peso_piedra_muestra_ct <= peso_total_ct` y el backend calcula autoritativamente `cantidad_piedras = max(1, math.floor(peso_total_ct / peso_piedra_muestra_ct))`.
   - En `Especifico`, se exige `cantidad_piedras >= 1` y se fuerza `peso_piedra_muestra_ct = None`.
3. **Cierre manual explícito y exención de discrepancia (`RN-11` y `RN-07`)**:
   - En `POST /lotes/{id}/entregas` para lotes `Estimado`:
     - Se omite el tope `acumulado_piedras <= cantidad_piedras`.
     - Se desactiva el auto-cierre al igualar `cantidad_piedras` (el lote pasa a `Entregado` únicamente con `cerrar_lote == True`).
     - Se exime `motivo_discrepancia` obligatorio al cerrar.
     - Se mantiene intacta la invariante de peso `acumulado_quilates <= peso_total_ct` (`HTTP 400`).
   - En `PUT /ordenes/{id}/cerrar`: si la OT contiene al menos un lote activo `Estimado`, se omite el bloqueo `derived_piedras > ot.piedras_recibidas` (cada lote `Especifico` sigue acotado individualmente en sus entregas), manteniendo `derived_quilates <= ot.quilates_recibidos`.
4. **Matriz RBAC (`entity_field_access.yaml`)**:
   - `modo_conteo`: `rw` para `Administrador`, `r` para `Operador`, `Tallador`, `Cliente`, `Portador`.
   - `peso_piedra_muestra_ct`: `rw` para `Administrador`, `r` para `Operador`, `Tallador`, `Cliente`, `none` para `Portador`.

## 3. Consecuencias

- **Positivas:** Flujo fiel a la operación real con lotes a granel de alto volumen, sin fricción de notas ficticias ni bloqueos al superar la estimación, conservando intacto el control de peso y de lotes `Especifico` / `Fina`.
- **Negativas / Trade-offs:** Dos columnas adicionales en `lotes` (migradas de forma segura e idempotente en arranque sin pérdida de datos).
