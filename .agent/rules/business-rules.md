# Reglas Obligatorias de Dominio y Seguridad — Tracker System

Todo agente AI que modifique código en este repositorio **DEBE** respetar estas invariantes inviolables. Para el detalle completo y diagramas, consultar `docs/BUSINESS_RULES.md` y `docs/adr/`.

## 1. Invariantes del Dominio (No Negociables)

1. **Límites de peso en `Lote` (`RN-01`)**: `peso_total_ct > 0` y `cantidad_piedras >= 1`. La suma del último `peso_ct` conocido de todas las `Piedra`s de un `Lote` **NUNCA** puede superar `lote.peso_total_ct`.
2. **Conservación de peso en `Piedra` (`RN-02`)**: En cualquier estado posterior a `Ingreso`, no puede retrocederse a `Ingreso` ni aumentar `peso_ct` respecto a `Ingreso` ni respecto al último peso registrado (monotonicidad decreciente).
3. **Inmutabilidad de `HistorialEstadoPiedra` y bloqueo en `Entregado` (`RN-03`)**: El historial es *append-only* (nunca sobrescribir ni borrar registros pasados). Una piedra en estado `Entregado` no puede cambiar de estado, ni modificar `peso_ct`, `longitud_mm`, `ancho_mm`, `profundo_mm` ni `plan_corte` (solo permite agregar `notas`).
4. **Herencia de `plan_corte` (`RN-04`)**: Al transicionar a `Desbaste` sin especificar `plan_corte`, debe heredarse el `plan_corte` del registro `Ingreso`.
5. **Calidades `Fina` vs `Comercial_A/B/C` (`RN-05`)**: Solo los lotes `Fina` generan registros individuales en `Piedra` con `qr_token`. Está prohibido convertir un lote entre `Fina` y `Comercial_*` después de su creación. En `LoteCreate`, `responsable_id` y `portador_id` (`RolPersona.Portador` con cédula) son obligatorios.
6. **`Portador` con cédula única (`RN-06`)**: Todo actor con `rol == Portador` exige `cedula` no vacía, `tipo_documento = "CC"` y unicidad de `(rol=Portador, cedula)`.
7. **Cierre desacoplado de `OrdenTrabajo` (`RN-07`)**: Solo `Administrador` u `Operador` pueden cerrar OTs (`HTTP 403` otros roles), en estado `Abierta` y cuando **todos los lotes activos** están en estado `Entregado` (HTTP `400` en caso contrario). `quilates_entregados` y `piedras_entregadas` se derivan por lote (`quilates <= recibidos`; conteo extra permitido únicamente en lotes `Estimado` o con `aprovechamiento_recortes`, y en `Fina` hasta `len(lote.piedras)`). Exigir `identidad_verificada == True`, consistencia en el desglose de tratamientos y verificación de `Portador` autorizado (salvo `Administrador`).
8. **Anulación con motivo y recálculo (`RN-09`)**: Anular un `Lote` o una `OrdenTrabajo` requiere rol `Administrador` y `nota` no vacía. Al anular un lote (`is_active = 0`), ejecutar siempre `recalculate_orden_totals(ot, db)` excluyendo lotes inactivos. No permitir editar ni cerrar OTs o lotes anulados.
9. **Entregas parciales por lote y Acta Recibido a Satisfacción (`RN-11`)**: `POST /lotes/{id}/entregas` (solo `Administrador` u `Operador`) soporta entregas parciales en `Comercial_*` y `Fina` (`piedra_ids` sin duplicados ni piedras ya entregadas). Exige `identidad_verificada == True`, `portador_id` autorizado (salvo `Administrador`) y acumulado de quilates `<= peso_total_ct`. En `Estimado` o `Comercial_*` con `aprovechamiento_recortes` no auto-cierra por conteo (requiere `cerrar_lote == True`). El Acta imprimible **no** debe mostrar valores financieros ni evidencia interna de recortes (`RegistroRecorteLote`).
10. **Notas editables en `EnProceso` y foto WebP en lote (`RN-12`)**: Un `Lote` acepta `foto_url` WebP (`/uploads/*.webp`) opcional en cualquier estado no anulado. Las notas de proceso (`NotaLote` con `entrega_id is None`) solo son editables en `Recibido` o `EnProceso`; las notas asociadas a una `EntregaLote` son inmutables. `ultima_nota` prioriza la nota de la última entrega si existen entregas.
11. **Aprovechamiento de Recortes y *Splitting* (`RN-14`)**: En `Fina` (`POST /piedras/{id}/split`), la madre conserva su código con peso reducido post-corte y los recortes nacen con código `{madre_id}R1`.. (sin guion antes de `R`), `piedra_padre_id` y `qr_token` HMAC propio, cumpliendo `peso_post_corte + sum(recortes) <= peso_pre_corte`. En `Comercial_*`, se habilita en proceso (`POST /lotes/{id}/recortes`) o en entrega (`POST /lotes/{id}/entregas`). La nota obligatoria y la foto WebP opcional se guardan en `RegistroRecorteLote` (`none` para `Cliente`/`Portador`) y **nunca** se imprimen en el Acta.

## 2. Control de Campos por Rol y Prohibición de Exposición No Autorizada

1. **Campos sensibles solo para `Administrador` (`RN-08`)**:
   - **Prohibido** permitir a roles no administradores (`Operador`, etc.) asignar, editar o sobrescribir `valor_por_quilate`, `total_facturar` o `fecha_facturacion` (en `POST /lotes/`, `PATCH /lotes/{id}/estado`, cierre de OT, `PUT /ordenes/{id}` o `PATCH /ordenes/{id}/facturacion`). `valor_por_quilate` se asigna por lote y `ot.total_facturar` se calcula como la suma de `lote.total_facturar` de los lotes activos.
   - El frontend **no** debe exponer controles de edición contable/administrativa a usuarios sin rol `Administrador`, y el backend **siempre** debe validar el rol con HTTP `403` (los guardias de frontend son solo UX).
2. **Operaciones exclusivas de `Administrador`**:
   - Registro de usuarios (`POST /auth/register`), estadísticas (`GET /dashboard/stats`), edición de actores (`PUT /personas/{id}`), edición/anulación de lotes (`PUT /lotes/{id}`, `POST /lotes/{id}/anular`) y edición/anulación de OTs (`PUT /ordenes/{id}`, `POST /ordenes/{id}/anular`).
3. **Secretos y credenciales prohibidos en respuestas/frontend**:
   - **NUNCA** exponer `password_hash`, `totp_secret` ni `two_factor_code` de `Persona` en schemas de respuesta (`PersonaResponse`, `OrdenTrabajoResponse`, etc.).
   - **NUNCA** omitir la verificación 2FA TOTP para `Administrador` en `POST /auth/token`.
   - **NUNCA** omitir la validación de `qr_token` HMAC-SHA256 (`hmac.compare_digest`) para `Operador` y `Tallador` en `POST /piedras/{id}/estado`, `POST /piedras/{id}/split`, `GET /piedras/{id}/historial` y `GET /piedras/{id}/detalle`.
   - **NUNCA** permitir a `Tallador`, `Cliente` o `Portador` ejecutar recepción/entregas/cierre (`POST /lotes/`, `POST /lotes/{id}/entregas`, `POST /ordenes/`, `PUT /ordenes/{id}/cerrar`), ni permitir a `Cliente`/`Portador` ejecutar endpoints de escritura.
4. **Volúmenes críticos**: Nunca proponer ni ejecutar eliminación o recreación destructiva de `app_tracker-data` ni `app_tracker-uploads`.

## 3. Gate de Cambio vs. Consulta y Traductor de Solicitudes

1. **Cuándo NO se activa**: Si el usuario hace una **consulta, pregunta o solicitud de explicación** sobre la app, responde directamente sin activar este flujo ni exigir actualización documental.
2. **Cuándo SÍ se activa**: Ante cualquier solicitud de **añadir, corregir o modificar funcionalidades** (código, modelos, esquemas, endpoints o UI):
   - **No asumir ni tomar decisiones no informadas**:
     - **Cambios menores/cosméticos** (ej. cambiar etiqueta visual, formato de presentación o renombrar sin pérdida de datos ni ruptura de contrato): pueden proponerse y ejecutarse tras traducir el cambio.
     - **Cambios destructivos o estructurales** (ej. **eliminar un campo, columna, entidad o endpoint**, cambiar tipos incompatibles, o alterar/eliminar una regla `RN-01`..`RN-12`): **PROHIBIDO ejecutar o asumir**. Se **DEBE disparar un `/grill-me` (entrevista de arquitectura)** con el usuario para resolver toda duda de diseño, migración y compatibilidad antes de modificar código.
   - **Traducir antes de codificar**: Convierte la instrucción del usuario en una **Solicitud de Alto Nivel tipo ADR** siguiendo `docs/CHANGE_REQUEST_TEMPLATE.md` (Contexto/Objetivo, Impacto en `RN-01`..`RN-12`, Impacto en `entity_field_access.yaml`, Qué cambios se harán, y Criterios de Aceptación TDD).
   - **Análisis de Impacto**: Verifica explícitamente si altera una regla existente (confirmar con el usuario antes de proceder), agrega una nueva regla (documentar en `docs/BUSINESS_RULES.md` + `docs/adr/` si es estructural) o no altera ni agrega reglas (indicar *"sin impacto en RN ni en matriz de campos"*).
   - **Cierre obligatorio (Docs + Tests + Commits)**: Ejecutar `pytest tests/test_business_invariants.py` (y la suite completa), actualizar la documentación/ADRs/MEMORY afectados y generar los **commits convencionales** correspondientes referenciando el ADR o CR.
