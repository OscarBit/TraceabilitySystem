# ADR-009: Aprovechamiento de Recortes (*Splitting*) y Entregas Extra en Lotes `Fina` y `Comercial`

- **Estado:** Aceptado
- **Fecha:** 2026-12-02
- **Contexto / CR:** `CR-2026-011`

## 1. Contexto y Problema

Durante el desbaste y tallado de esmeraldas, una gema bruta (en lotes `Fina` o `Comercial_*`) puede fracturarse o presentar inclusiones aprovechables, generando piezas adicionales (*recortes*) a partir del mismo material recibido:

1. **Lotes `Fina`:** La piedra madre debe conservar su código original (`TRZ-YYYY-NNN-XXX`) con un peso reducido post-corte, y cada recorte debe nacer como un nuevo registro `Piedra` enlazado a su madre con código secuencial sin guion antes de `R` (`...001R1`, `...001R2`, o recursivo `...001R1R1`) y su propio token QR HMAC-SHA256.
2. **Lotes `Comercial_*`:** A granel pueden entregarse más piedras que las recibidas inicialmente por aprovechamiento de recortes, habilitando el flag tanto en proceso (`EnProceso`/`Recibido`) como directamente dentro del formulario de entrega, compatible con múltiples entregas parciales sin auto-cierre prematuro.
3. **Control interno vs. Acta del cliente:** Toda operación de splitting o aprovechamiento exige nota justificativa obligatoria y permite evidencia fotográfica WebP opcional, pero dicha evidencia debe quedar estrictamente oculta del comprobante imprimible del cliente (*Acta Recibido a Satisfacción*).
4. **RBAC y Seguridad (`RN-10` / OWASP API5):** El rol `Tallador` participa en procesos de taller (`POST /piedras/{id}/split`, `POST /lotes/{id}/recortes`, notas y actualización de estado de proceso) sin acceso a PII ni campos financieros, mientras la recepción (`POST /lotes/`, `POST /ordenes/`) y las entregas/cierres (`POST /lotes/{id}/entregas`, `PUT /ordenes/{id}/cerrar`) quedan restringidos a `Administrador` y `Operador`.

## 2. Decisión Arquitectónica

1. **Modelo de Datos (`models.py`) y Migración No Destructiva (`migrations.py`):**
   - `Lote`: agrega `aprovechamiento_recortes` (`Boolean`, default `False`) y `piedras_recortes` (`Integer`, default `0`).
   - `Piedra`: agrega `piedra_padre_id` (`String(50)`, FK auto-referencial a `piedras.id`, nullable).
   - Nueva tabla `RegistroRecorteLote` (`registros_recorte_lote`): auditoría interna append-only con `lote_id`, `piedra_madre_id` (nullable), `entrega_id` (nullable), `autor_id`, `cantidad_recortes`, `peso_recortes_ct`, `nota` (obligatoria), `foto_url` (WebP relativa segura) y `fecha_registro`.
2. **Invariante `RN-14` y Endurecimiento de `RN-01`, `RN-02`, `RN-07`, `RN-10`, `RN-11`:**
   - **`POST /piedras/{id}/split`:** Exige `madre` en lote `Fina` activo con peso previo `> 0`, `madre.estado_actual != Entregado` (`403`), `qr_token` válido para `Operador` y `Tallador` (`403`), nota no vacía (`422`) y conservación estricta `peso_madre_post_corte_ct + sum(recortes) <= peso_pre_corte_ct` (`400`) además del tope del lote (`RN-01`).
   - **Monotonicidad en `POST /piedras/{id}/estado`:** Además de `<= peso_ingreso`, todo nuevo registro exige `peso_ct <= último peso registrado` y prohíbe retroceder a `Ingreso`.
   - **`POST /lotes/{id}/recortes` y `POST /lotes/{id}/entregas`:** En `Comercial_*` con `aprovechamiento_recortes`, permite superar `cantidad_piedras` manteniendo inviolable `quilates_entregados <= peso_total_ct` y desactivando el auto-cierre por conteo (requiere `cerrar_lote=True`). En `Fina`, `POST /lotes/{id}/entregas` auto-cierra únicamente al alcanzar `len(lote.piedras)` y valida `piedra_ids` sin duplicados ni piedras ya entregadas.
   - **`PUT /ordenes/{id}/cerrar`:** Validación por lote: únicamente los lotes con `modo_conteo == Estimado` o `aprovechamiento_recortes == True` pueden superar `cantidad_piedras` (y en `Fina`, hasta `len(lote.piedras)`), manteniendo siempre `quilates_entregados <= peso_total_ct` y `<= ot.quilates_recibidos`.
3. **Aislamiento de Evidencia Interna y Hardening de Upload:**
   - `RegistroRecorteLote` tiene permiso `none` para `Cliente` y `Portador` en `entity_field_access.yaml`, nunca escribe en `NotaLote` ni `EntregaLote.notas`, y se renderiza exclusivamente en secciones `print:hidden`.
   - `foto_url` valida patrón estricto `^/uploads/[a-zA-Z0-9_-]+\.webp$`; `POST /upload/image` limita carga a 10 MB (`HTTP 413`) y devuelve `HTTP 400` ante imágenes corruptas.

## 3. Consecuencias

- **Positivas:** Trazabilidad completa de linaje madre → recortes en `Fina`, flexibilidad operativa en `Comercial_*` con múltiples entregas parciales, control interno auditable con fotos WebP y cero exposición hacia el Acta impresa o roles sin privilegios.
- **Negativas / Trade-offs:** Nueva tabla `registros_recorte_lote` y 3 columnas adicionales migradas de forma idempotente en arranque sin pérdida de datos.
