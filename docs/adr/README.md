# Architecture Decision Records (ADRs) — Tracker System

Índice de decisiones arquitectónicas y de dominio registradas en el proyecto **Tracker System**.

| ID | Título | Estado | Fecha |
| :--- | :--- | :--- | :--- |
| [ADR-001](./ADR-001-stack-y-persistencia.md) | Stack Tecnológico, Persistencia SQLite y Procesamiento de Imágenes WebP | Aceptado | 2026-11-30 |
| [ADR-002](./ADR-002-autenticacion-2fa-y-qr-hmac.md) | Autenticación JWT, 2FA TOTP para Administrador y Tokens QR HMAC-SHA256 | Aceptado | 2026-11-30 |
| [ADR-003](./ADR-003-trazabilidad-inmutable-y-conservacion-peso.md) | Trazabilidad Inmutable (*Append-Only*) y Conservación de Peso | Aceptado | 2026-11-30 |
| [ADR-004](./ADR-004-ordenes-trabajo-portador-y-prefacturacion.md) | Órdenes de Trabajo, Rol Portador y Pre-facturación | Aceptado | 2026-11-30 |
| [ADR-005](./ADR-005-control-campos-por-rol-y-blindaje-invariantes.md) | Control de Campos por Rol y Blindaje de Invariantes en Backend | Aceptado | 2026-11-30 |
| [ADR-006](./ADR-006-endurecimiento-contratos-rbac-y-auditoria-ci.md) | Endurecimiento de Contratos RBAC, Drift Check Dinámico y Auditorías de Seguridad en CI | Aceptado | 2026-11-30 |
| [ADR-007](./ADR-007-entregas-parciales-lote-y-facturacion-por-lote.md) | Entregas Parciales por Lote, Acta Recibido a Satisfacción y Facturación por Ítem | Aceptado | 2026-11-30 |
| [ADR-008](./ADR-008-ingreso-granel-conteo-estimado.md) | Ingreso de Lotes a Granel por Conteo Estimado | Aceptado | 2026-12-01 |
| [ADR-009](./ADR-009-aprovechamiento-recortes-y-splitting.md) | Aprovechamiento de Recortes (*Splitting*) y Entregas Extra en Lotes `Fina` y `Comercial` | Aceptado | 2026-12-02 |
| [ADR-010](./ADR-010-reversion-y-edicion-estado-piedra-admin.md) | Reversión a Estado Anterior y Edición Directa de Piedra por Administrador (`CR-2026-015`) | Aceptado | 2026-12-14 |
| [ADR-011](./ADR-011-tratamiento-piedras-y-dossier-dinamico.md) | Tratamiento de Piedras, Tolerancia +10% (`RN-02`) y Dossier Dinámico (`CR-2026-016`) | Aceptado | 2026-12-21 |
| [ADR-012](./ADR-012-trazabilidad-flexible-baja-calidad-lote-piezas.md) | Trazabilidad Flexible por Pieza en Lotes Comerciales, Etapa Tratamiento, Carga en Lote y Desglose por Figuras (`CR-2026-017`) | Aceptado | 2026-12-28 |

> Para el catálogo completo de reglas de negocio e invariantes (`RN-01` a `RN-15`), consultar [`docs/BUSINESS_RULES.md`](../BUSINESS_RULES.md).
