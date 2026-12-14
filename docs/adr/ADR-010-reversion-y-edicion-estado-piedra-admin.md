# ADR-010: Reversión a Estado Anterior y Edición Directa de Piedra por Administrador (`CR-2026-015`)

- **Estado:** Aceptado
- **Fecha:** 2026-12-14
- **Reglas afectadas / creadas:** Refina `RN-02`, `RN-03`; agrega `RN-15`
- **Entrevista de arquitectura (`/grill-me`):** Completada con el usuario antes de codificar.

---

## 1. Contexto y Traducción de la Solicitud (`CR-2026-001`)

- **Solicitud original:** Con rol `Administrador`, poder cambiar el estado de una piedra a uno anterior y habilitar la edición para corregir valores erróneos (medidas, fotografía, peso, agregar o editar nota).
- **Problema de negocio:** En operación normal (`RN-02` y `RN-03`), `Operador` y `Tallador` solo avanzan estados en modo *append-only* y no pueden retroceder ni aumentar peso tras un error de digitación o carga de foto. Si se registra un dato incorrecto en `Ingreso` o `Desbaste`, la piedra queda bloqueada con el error.
- **Alcance (In / Out):**
  - **In:** Reversión de estado hacia atrás (`Desbaste`/`Tallado` -> `Ingreso`/`Desbaste`) y edición directa del registro histórico del estado vigente exclusivamente para `Administrador`, con bloqueo estricto si la piedra está `Entregada` o si el `Lote`/`OrdenTrabajo` están cerrados o anulados.
  - **Out:** Reversión de piedras en estado `Entregado`, reapertura de lotes/OTs cerrados, y permisos de reversión/sobrescritura para `Operador`, `Tallador`, `Cliente` o `Portador`.

---

## 2. Decisión Técnica

1. **Reversión (`POST /piedras/{id}/revertir`):**
   - Restringido a `RolPersona.Administrador` (`HTTP 403` para cualquier otro rol).
   - Rechaza si `piedra.estado_actual == Entregado` (`403`), si `lote.is_active == 0` o `lote.estado_granel == "Entregado"` (`400`), o si la `OrdenTrabajo` asociada tiene `estado != Abierta` (`400`).
   - Exige `estado_destino` estrictamente anterior a `piedra.estado_actual` (`Ingreso < Desbaste < Tallado < Entregado`; `400` en caso contrario).
   - Elimina de `HistorialEstadoPiedra` los registros correspondientes a estados posteriores a `estado_destino` y actualiza `piedra.estado_actual = estado_destino`.
2. **Edición directa del estado vigente (`PUT /piedras/{id}/estado`):**
   - Restringido a `RolPersona.Administrador` (`HTTP 403` otros roles) y sujeto a las mismas precondiciones de piedra/lote/OT abiertos.
   - Exige `data.estado == piedra.estado_actual` (`400` si no coincide).
   - Sobrescribe directamente el registro más reciente de `HistorialEstadoPiedra` para `piedra.estado_actual` (o lo crea si la piedra aún no tenía historial en `Ingreso`), permitiendo corregir `peso_ct`, `longitud_mm`, `ancho_mm`, `profundo_mm`, `foto_url`, `notas`, `plan_corte`, `proceso_id`, `ubicacion_id` y `tallador_id`.
   - **Validación de peso:** Mantiene siempre `RN-01` (`suma_otros + peso_ct <= lote.peso_total_ct`). En `Ingreso`, permite recalibrar el peso inicial (incluso incrementarlo respecto al valor errado). En `Desbaste`/`Tallado`, permite corregir el peso respecto al valor errado de esa misma fase manteniendo `peso_ct <= peso_fase_anterior`.
3. **Interfaz de Usuario (`StoneViewer.jsx`):**
   - Para `Administrador` en piedras en proceso (no `Entregado`, lote activo no entregado):
     - En pestañas de estados anteriores al actual, muestra el botón **"Volver a {estado} y habilitar edición"** (`POST /piedras/{id}/revertir`), que devuelve el estado y activa el modo edición.
     - En la pestaña del estado actual ya guardado, ofrece **"Habilitar edición (Admin)"** y **"Guardar Corrección: {estado}"** (`PUT /piedras/{id}/estado`).

---

## 3. Impacto en `entity_field_access.yaml`

- **Sin cambios de esquema:** No se agregan ni eliminan columnas en `models.py` ni campos en `HistorialEstadoResponse` o `PiedraDetailResponse`.

---

## 4. Criterios de Aceptación (TDD)

1. `Operador` y `Tallador` reciben `HTTP 403` en `POST /piedras/{id}/revertir` y `PUT /piedras/{id}/estado`.
2. `Administrador` no puede revertir ni editar piedras en estado `Entregado` (`403`) ni en lotes/OTs cerrados o anulados (`400`).
3. `Administrador` puede revertir de `Tallado` -> `Desbaste` o `Ingreso`, eliminando los historiales posteriores y actualizando `estado_actual`.
4. `Administrador` puede editar directamente `peso_ct`, medidas, `foto_url` y `notas` en el estado vigente (incluso aumentando `peso_ct` si corrige un error de digitación), respetando `RN-01`.
5. `pytest tests/test_business_invariants.py`, `pytest tests/ -v` y `npm run test -- --run` pasan al 100%.
