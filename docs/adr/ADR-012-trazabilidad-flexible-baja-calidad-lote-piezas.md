# ADR-012: Trazabilidad Flexible por Pieza en Lotes Comerciales, Etapa Tratamiento, Carga en Lote y Desglose por Figuras (`CR-2026-017`)

- **Estado:** Aceptado
- **Fecha:** 2026-12-28
- **Reglas afectadas / creadas:** Refina `RN-01`, `RN-02`, `RN-03`, `RN-04`, `RN-05`, `RN-07`, `RN-11`, `RN-14`
- **Alcance:** Backend (`models.py`, `migrations.py`, `schemas/base.py`, `routers/lotes.py`, `routers/piedras.py`, `routers/ordenes.py`, `routers/config.py`, `entity_field_access.yaml`), Frontend (`LoteDetail`, grilla batch, `DossierViewer.jsx`, `dossierTemplate.js`, cierre de OT) y Documentación.

---

## 1. Contexto y Traducción de la Solicitud (`CR-2026-017`)

- **Problema de negocio:** Se requiere soportar órdenes con lotes de esmeralda de baja calidad (ej. 100 piezas) con trazabilidad individual por pieza, QR individual y un flujo simplificado (`Ingreso`, `Tratamiento`, `Talla`, `Entregado`), además de flexibilizar el orden de etapas también en esmeralda `Fina` (permitiendo pasar más de una vez por etapas intermedias y cambiar la figura/plan de corte). Adicionalmente, los formatos y el Dossier tenían quemado el nombre `"MZ"` de otra compañía, la carga 1 a 1 es inviable para 100 piezas, y el cierre de OT requería desglose flexible por figuras.
- **Alcance (In / Out):**
  - **In:**
    - Indicador `trazabilidad_por_pieza` (booleano) en `Lote` para permitir recepción a granel o por pieza en lotes `Comercial_A/B/C` (`Fina` siempre es `True`).
    - Nueva etapa `EstadoPiedra.Tratamiento` y transiciones flexibles entre etapas intermedias (`Ingreso`, `Tratamiento`, `Desbaste`, `Tallado`), permitiendo repetir etapas y cambiar `plan_corte`/figura antes de `Entregado`.
    - Peso individual opcional en `Ingreso` (cuando se pesa todo el lote) y tolerancia de `+10%` a nivel de `Lote` cuando existe tratamiento con resinas (`RN-01`, `RN-07`, `RN-11`).
    - Catálogo reutilizable de tratamientos (`Tratamiento`) para crear o seleccionar tratamientos existentes.
    - Endpoint y UI tipo grilla/tabla para acciones y carga masiva de fotos en lotes grandes (nomenclatura secuencial `001`, `002`, ... con instructivo en pantalla).
    - Desglose flexible por figuras (`desglose_figuras`) al cerrar `OrdenTrabajo`, conservando los campos históricos de tratamiento como opcionales.
    - Eliminación total de `"MZ"` en formatos/Dossier; uso de `"DABOGems"` por defecto editable al exportar/imprimir, y Dossier simplificado (1 foto por etapa en lotes `Comercial_*` trazables vs. 3 en `Fina`).
  - **Out:** Facturación electrónica DIAN y alertas automáticas de merma mínima.

---

## 2. Decisiones Técnicas

1. **Indicador `trazabilidad_por_pieza` en `Lote` (`RN-05`):**
   - `Lote.trazabilidad_por_pieza = Column(Boolean, default=False, nullable=False)` (en migración, los lotes existentes con `calidad == Fina` se marcan `1`).
   - En `POST /lotes/`, si `calidad == Fina`, se fuerza `trazabilidad_por_pieza = True`. Si `calidad` es `Comercial_*`, se respeta el valor enviado (`False` granel, `True` por pieza). Cuando es `True`, se generan `cantidad_piedras` registros en `Piedra` con `qr_token` HMAC-SHA256.
   - Se prohíbe cambiar `trazabilidad_por_pieza` tras la creación del lote (`PUT /lotes/{id}`).

2. **Etapas flexibles y `EstadoPiedra.Tratamiento` (`RN-02`, `RN-03`, `RN-04`):**
   - `EstadoPiedra` incluye `Ingreso`, `Tratamiento`, `Desbaste`, `Tallado`, `Entregado`.
   - Cualquier piedra que no esté en `Entregado` puede transicionar a `Tratamiento`, `Desbaste`, `Tallado` o `Entregado`, y puede repetir una etapa intermedia si el proceso lo requiere (por ejemplo, `Desbaste` -> `Tratamiento` -> `Tallado` -> `Tratamiento`).
   - En `POST /piedras/{id}/estado`, si no se envía `plan_corte`, se hereda del último historial (si existe) y puede actualizarse en cualquier etapa intermedia.
   - En `RN-02`: cuando `requiere_tratamiento` es `True` o la etapa destino es `Tratamiento`, se activa la tolerancia de `+10%` respecto al peso anterior válido y al lote.

3. **Peso por lote vs. por pieza y tolerancia `+10%` en `Lote` (`RN-01`):**
   - `Piedra` puede permanecer sin `peso_ct` en `Ingreso` cuando se pesa el lote completo inicialmente.
   - `_validate_lote_weight_limit` y las validaciones de entrega (`POST /lotes/{id}/entregas`, `PUT /ordenes/{id}/cerrar`) permiten hasta `round(lote.peso_total_ct * 1.10, 4)` cuando el lote tiene al menos una piedra con tratamiento (`requiere_tratamiento=True` o historial en `Tratamiento`) o `lote.tiene_tratamiento` activo.

4. **Catálogo de Tratamientos:**
   - Nueva tabla `tratamientos` (`id`, `nombre` único, `descripcion`) y endpoints `GET/POST /tratamientos/` (en `config.py`) para crear o reutilizar tratamientos existentes.

5. **Grilla / Acciones en Lote (`POST /lotes/{id}/piedras/batch-estado`):**
   - Permite actualizar en una sola petición múltiples piezas del lote (etapa destino, `peso_ct`, `ubicacion_id`, `tallador_id`, `plan_corte`, `requiere_tratamiento`, `tipos_tratamiento`, `notas_tratamiento`, medidas en `Tallado`, `foto_url`/`fotos_urls`, `notas`), validando `RN-01`, `RN-02`, `RN-03` y QR cuando aplique.
   - En Frontend, vista tipo grilla/tabla con selección múltiple, acciones en lote e instructivo visible de nomenclatura secuencial (`001`, `002`, ...) para auto-emparejar fotos.

6. **Desglose por figuras en `OrdenTrabajo` (`RN-07`):**
   - `OrdenTrabajo.desglose_figuras = Column(JSON, nullable=True)` almacena lista de `{figura, cantidad_piedras, quilates}`.
   - `OrdenTrabajoCerrar` acepta `desglose_figuras` validando consistencia (`cantidad_piedras >= 0`, `quilates >= 0`, suma de cantidades <= `piedras_entregadas` y suma de quilates <= `quilates_entregados`), manteniendo opcionales los campos heredados de tratamiento.

7. **Dossier sin `MZ`, marca `"DABOGems"` editable y Dossier simplificado:**
   - Se elimina toda ocurrencia de `"MZ"` en `DossierViewer.jsx` y `dossierTemplate.js`.
   - Nombre de compañía por defecto `"DABOGems"`, editable antes de imprimir/exportar.
   - Si el lote de la piedra es `Comercial_*` con `trazabilidad_por_pieza=True`, el Dossier usa formato simplificado (1 foto por etapa).

---

## 3. Impacto en `entity_field_access.yaml`

- `Lote`: `trazabilidad_por_pieza` (`Administrador: rw`, `Operador: r`, `Tallador: r`, `Cliente: r`, `Portador: r`).
- `OrdenTrabajo`: `desglose_figuras` (`Administrador: rw`, `Operador: rw`, `Tallador: none`, `Cliente: r`, `Portador: none`).
- `PiedraDossierResponse`: `lote_calidad`, `trazabilidad_por_pieza` (metadatos para renderizado de Dossier simplificado).

---

## 4. Criterios de Aceptación (TDD)

1. Un lote `Comercial_B` con `trazabilidad_por_pieza=True` y `cantidad_piedras=100` genera 100 `Piedra` con `qr_token` HMAC; con `False` mantiene gestión a granel.
2. Una piedra puede avanzar de `Ingreso` -> `Tratamiento` -> `Tallado` -> `Tratamiento` -> `Entregado`, actualizando `plan_corte` en etapas intermedias y bloqueando cambios tras `Entregado`.
3. Se permite `peso_ct=None` en `Ingreso` y tolerancia de hasta `+10%` en `Lote` cuando hay tratamiento con resinas; `> 10%` falla con HTTP `400`.
4. `POST /lotes/{id}/piedras/batch-estado` actualiza múltiples piezas atómicamente respetando `RN-01`, `RN-02` y `RN-03`.
5. `PUT /ordenes/{id}/cerrar` acepta `desglose_figuras` validado contra totales entregados.
6. Ningún formato ni Dossier contiene `"MZ"`; `"DABOGems"` es el valor por defecto editable.
7. `pytest tests/test_business_invariants.py`, `pytest tests/ -v`, `npm run test -- --run`, `pip-audit` y `npm audit --audit-level=high` pasan sin errores.
