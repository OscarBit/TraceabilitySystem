# Reglas Obligatorias de Dominio y Seguridad — Tracker System

Todo agente AI que modifique código en este repositorio **DEBE** respetar estas invariantes inviolables. Para el detalle completo y diagramas, consultar `docs/BUSINESS_RULES.md` y `docs/adr/`.

## 1. Invariantes del Dominio (No Negociables)

1. **Límites de peso en `Lote` (`RN-01`)**: `peso_total_ct > 0` y `cantidad_piedras >= 1`. La suma del último `peso_ct` conocido de todas las `Piedra`s de un `Lote` **NUNCA** puede superar `lote.peso_total_ct`.
2. **Conservación de peso en `Piedra` (`RN-02`)**: En cualquier estado posterior a `Ingreso`, `peso_ct` debe ser `<=` al `peso_ct` registrado en `Ingreso`.
3. **Inmutabilidad de `HistorialEstadoPiedra` y bloqueo en `Entregado` (`RN-03`)**: El historial es *append-only* (nunca sobrescribir ni borrar registros pasados). Una piedra en estado `Entregado` no puede cambiar de estado, ni modificar `peso_ct`, `longitud_mm`, `ancho_mm`, `profundo_mm` ni `plan_corte` (solo permite agregar `notas`).
4. **Herencia de `plan_corte` (`RN-04`)**: Al transicionar a `Desbaste` sin especificar `plan_corte`, debe heredarse el `plan_corte` del registro `Ingreso`.
5. **Calidades `Fina` vs `Comercial_A/B/C` (`RN-05`)**: Solo los lotes `Fina` generan registros individuales en `Piedra` con `qr_token`. Está prohibido convertir un lote entre `Fina` y `Comercial_*` después de su creación.
6. **`Portador` con cédula única (`RN-06`)**: Todo actor con `rol == Portador` exige `cedula` no vacía, `tipo_documento = "CC"` y unicidad de `(rol=Portador, cedula)`.
7. **Cierre de `OrdenTrabajo` (`RN-07`)**: Solo se cierran OTs en estado `Abierta`. Exigir `identidad_verificada == True`, `quilates_entregados <= quilates_recibidos`, `piedras_entregadas <= piedras_recibidas`, consistencia en el desglose de tratamientos y verificación de `Portador` autorizado (salvo `Administrador`).
8. **Anulación con motivo y recálculo (`RN-09`)**: Anular un `Lote` o una `OrdenTrabajo` requiere rol `Administrador` y `nota` no vacía. Al anular un lote (`is_active = 0`), ejecutar siempre `recalculate_orden_totals(ot, db)` excluyendo lotes inactivos. No permitir editar ni cerrar OTs o lotes anulados.

## 2. Control de Campos por Rol y Prohibición de Exposición No Autorizada

1. **Campos sensibles solo para `Administrador` (`RN-08`)**:
   - **Prohibido** permitir a roles no administradores (`Operador`, etc.) asignar, editar o sobrescribir `valor_por_quilate`, `total_facturar` o `fecha_facturacion` (en cierre de OT, `PUT /ordenes/{id}` o `PATCH /ordenes/{id}/facturacion`).
   - El frontend **no** debe exponer controles de edición contable/administrativa a usuarios sin rol `Administrador`, y el backend **siempre** debe validar el rol con HTTP `403` (los guardias de frontend son solo UX).
2. **Operaciones exclusivas de `Administrador`**:
   - Registro de usuarios (`POST /auth/register`), estadísticas (`GET /dashboard/stats`), edición de actores (`PUT /personas/{id}`), edición/anulación de lotes (`PUT /lotes/{id}`, `POST /lotes/{id}/anular`) y edición/anulación de OTs (`PUT /ordenes/{id}`, `POST /ordenes/{id}/anular`).
3. **Secretos y credenciales prohibidos en respuestas/frontend**:
   - **NUNCA** exponer `password_hash`, `totp_secret` ni `two_factor_code` de `Persona` en schemas de respuesta (`PersonaResponse`, `OrdenTrabajoResponse`, etc.).
   - **NUNCA** omitir la verificación 2FA TOTP para `Administrador` en `POST /auth/token`.
   - **NUNCA** omitir la validación de `qr_token` HMAC-SHA256 (`hmac.compare_digest`) para `Operador` en `POST /piedras/{id}/estado` y `GET /piedras/{id}/historial`.
4. **Volúmenes críticos**: Nunca proponer ni ejecutar eliminación o recreación destructiva de `app_tracker-data` ni `app_tracker-uploads`.

## 3. Gate de Cambio vs. Consulta y Traductor de Solicitudes

1. **Cuándo NO se activa**: Si el usuario hace una **consulta, pregunta o solicitud de explicación** sobre la app, responde directamente sin activar este flujo ni exigir actualización documental.
2. **Cuándo SÍ se activa**: Ante cualquier solicitud de **añadir, corregir o modificar funcionalidades** (código, modelos, esquemas, endpoints o UI):
   - **No asumir ni tomar decisiones no informadas**:
     - **Cambios menores/cosméticos** (ej. cambiar etiqueta visual, formato de presentación o renombrar sin pérdida de datos ni ruptura de contrato): pueden proponerse y ejecutarse tras traducir el cambio.
     - **Cambios destructivos o estructurales** (ej. **eliminar un campo, columna, entidad o endpoint**, cambiar tipos incompatibles, o alterar/eliminar una regla `RN-01`..`RN-10`): **PROHIBIDO ejecutar o asumir**. Se **DEBE disparar un `/grill-me` (entrevista de arquitectura)** con el usuario para resolver toda duda de diseño, migración y compatibilidad antes de modificar código.
   - **Traducir antes de codificar**: Convierte la instrucción del usuario en una **Solicitud de Alto Nivel tipo ADR** siguiendo `docs/CHANGE_REQUEST_TEMPLATE.md` (Contexto/Objetivo, Impacto en `RN-01`..`RN-10`, Impacto en `entity_field_access.yaml`, Qué cambios se harán, y Criterios de Aceptación TDD).
   - **Análisis de Impacto**: Verifica explícitamente si altera una regla existente (confirmar con el usuario antes de proceder), agrega una nueva regla (documentar en `docs/BUSINESS_RULES.md` + `docs/adr/` si es estructural) o no altera ni agrega reglas (indicar *"sin impacto en RN ni en matriz de campos"*).
   - **Cierre obligatorio (Docs + Tests + Commits)**: Ejecutar `pytest tests/test_business_invariants.py` (y la suite completa), actualizar la documentación/ADRs/MEMORY afectados y generar los **commits convencionales** correspondientes referenciando el ADR o CR.
