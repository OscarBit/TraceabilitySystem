# ADR-011: Tratamiento de Piedras, Tolerancia +10% (`RN-02`) y Dossier Dinámico (`CR-2026-016`)

- **Estado:** Aceptado
- **Fecha:** 2026-12-21
- **Reglas afectadas / creadas:** Refina `RN-02`
- **Alcance:** Backend (`models.py`, `migrations.py`, `schemas/base.py`, `routers/piedras.py`, `entity_field_access.yaml`), Frontend (`DossierViewer.jsx`, `StoneViewer.jsx`, `dossierTemplate.js`) y Documentación.

---

## 1. Contexto y Traducción de la Solicitud (`CR-2026-016`)

- **Problema de negocio:** Durante la talla de piedras finas (`Desbaste`, `Tallado` y `Entregado`), algunas gemas reciben tratamientos (como aceite o resina, endurecida o no endurecida) que pueden incrementar ligeramente el peso medido por absorción del material, además de requerir registro específico de tipo(s) de tratamiento, peso post-tratamiento, notas y evidencia fotográfica. Adicionalmente, el dossier impreso mostraba siempre 4 páginas (incluyendo una página de tratamiento aunque la piedra no hubiera sido tratada) y cruzaba fotos entre etapas.
- **Alcance (In / Out):**
  - **In:**
    - Extensión de `HistorialEstadoPiedra` con 5 campos de tratamiento: `requiere_tratamiento`, `tipos_tratamiento`, `peso_post_tratamiento_ct`, `notas_tratamiento` y `fotos_tratamiento_urls`.
    - Migración idempotente en `backend/app/migrations.py` y actualización de `entity_field_access.yaml` / `docs/ENTITY_FIELD_ACCESS.md`.
    - Herencia automática de `requiere_tratamiento` y `tipos_tratamiento` al avanzar de etapa si no se especifican explícitamente.
    - Refinamiento de `RN-02`: tolerancia positiva de hasta `+10%` (`peso <= round(peso_anterior * 1.10, 4)`) cuando `requiere_tratamiento = True`, aplicada tanto a `peso_ct` como a `peso_post_tratamiento_ct`.
    - Consolidación del estado de tratamiento en `GET /piedras/{id}/dossier` y renderizado condicional de 3 o 4 páginas en el Dossier.
  - **Out:** Modificación del desglose agregado de tratamientos en `OrdenTrabajo` al cierre (`RN-07`).

---

## 2. Decisión Técnica

1. **Modelo y Migración (`HistorialEstadoPiedra`):**
   - `requiere_tratamiento = Column(Boolean, default=False, nullable=False)`
   - `tipos_tratamiento = Column(JSON, nullable=True)`
   - `peso_post_tratamiento_ct = Column(Float, nullable=True)`
   - `notas_tratamiento = Column(Text, nullable=True)`
   - `fotos_tratamiento_urls = Column(JSON, nullable=True)`
   - `migrations.py` agrega las 5 columnas de forma idempotente (`BOOLEAN NOT NULL DEFAULT 0` para `requiere_tratamiento`).

2. **Validación `RN-02` y Herencia en `POST /piedras/{id}/estado` y `PUT /piedras/{id}/estado`:**
   - Si `requiere_tratamiento` se omite (`None`) al avanzar de etapa en `POST`, se hereda del último historial si ya estaba activo (junto con `tipos_tratamiento`).
   - `tipos_tratamiento` y `fotos_tratamiento_urls` se normalizan sin duplicados (y las URLs pasan por `validate_safe_foto_url`).
   - Para estados distintos a `Ingreso`:
     - Sin tratamiento (`False`): `peso <= peso_anterior` (y `<= ingreso_hist.peso_ct`).
     - Con tratamiento (`True`): `peso <= round(peso_anterior * 1.10, 4)` (y `<= round(ingreso_hist.peso_ct * 1.10, 4)`), validado tanto para `peso_ct` como para `peso_post_tratamiento_ct`.
   - `RN-01` (límite de peso total del lote) se mantiene sin cambios.

3. **Consolidación en `GET /piedras/{id}/dossier`:**
   - `PiedraDossierResponse` expone `requiere_tratamiento`, `tipos_tratamiento`, `peso_post_tratamiento_ct`, `notas_tratamiento` y `fotos_tratamiento_urls`.
   - Se consolida priorizando los registros del historial con `requiere_tratamiento=True` (tomando el último valor disponible para campos escalares y consolidando las fotos de tratamiento sin duplicados).

---

## 3. Impacto en `entity_field_access.yaml`

- Se agregan los 5 campos en `HistorialEstadoPiedra` con permisos:
  - `Administrador: rw`, `Operador: rw`, `Tallador: rw`, `Cliente: r`, `Portador: none`.

---

## 4. Criterios de Aceptación (TDD)

1. Sin tratamiento, cualquier aumento de peso `> 0%` es rechazado con HTTP `400`.
2. Con tratamiento (`requiere_tratamiento=True`), se acepta hasta `+10%` (`round(peso_anterior * 1.10, 4)`) en `peso_ct` y `peso_post_tratamiento_ct`, y se rechaza `> 10%` con HTTP `400`.
3. Al avanzar de etapa sin enviar `requiere_tratamiento`, se hereda del último historial activo junto con `tipos_tratamiento`.
4. `GET /piedras/{id}/dossier` consolida correctamente los datos de tratamiento cuando existen y devuelve valores por defecto (`False`, `[]`, `None`) cuando no hay tratamiento.
5. `pytest tests/test_business_invariants.py` (incluyendo drift check), `pytest tests/ -v` y `pip-audit` pasan sin errores.
