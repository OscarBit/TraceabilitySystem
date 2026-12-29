# Tracker System Memory

This file acts as the short-term and long-term memory for AI assistants working on the project. It tracks current architecture, recent changes, and immediate goals.

## 📍 Current State
The project is a fully functional MVP with containerized deployment, formal domain documentation, and automated invariant/RBAC enforcement.
- **Backend**: FastAPI REST API is stable. Implements strict lot/stone weight rules (`RN-01`–`RN-14`), stone splitting (`POST /piedras/{id}/split`), commercial cut-utilization (`POST /lotes/{id}/recortes`), partial lot deliveries (`EntregaLote`, `NotaLote`, `RegistroRecorteLote`), per-lot pricing, 2FA for administrators, HMAC `qr_token` for operators/talladores, and live YAML-driven field-level RBAC filtering (`backend/app/config/entity_field_access.yaml`).
- **Frontend**: React SPA is functional. Implements deep linking for stones (`/trazabilidad/:id`) and lots (`/lotes/:id`), plus `OrdenTrabajo`, `CalidadLote`, and DIAN pre-invoicing views.
- **Deployment**: `docker-compose.yml` is configured for production with Caddy (HTTPS) and Nginx (reverse proxy for `/api/`).
- **Documentation & Governance**: Canonical domain rules (`docs/BUSINESS_RULES.md`), field-level access matrix (`docs/ENTITY_FIELD_ACCESS.md`), ADRs (`docs/adr/README.md`), and agent rules (`.agent/rules/business-rules.md`) are established.
- **Testing**: A professional testing harness is in place.
  - Backend uses `pytest` (including `tests/test_business_invariants.py` for YAML drift checks, role field filtering, and business invariants) and runs via GitHub Actions and a dedicated `docker-compose.test.yml`.
  - Frontend uses `vitest` and `@testing-library/react`.

## 🕒 Recent Milestones (October – December 2026)
- **CR-2026-021 — Resolución Automática de IP LAN para Enlaces QR y Backup Semanal (Dec 2026)**:
  - Added authenticated `GET /system/lan-info` (`backend/app/routers/system.py`) with `LAN_HOST_IP` env override for Docker, enabled `server.host: true` + `__DEV_LAN_IP__` in `frontend/vite.config.js`, and extracted shared `frontend/src/utils/appUrl.js` (`useAppBaseUrl`) across `Recepcion.jsx`, `LoteViewer.jsx`, `OrdenTrabajoViewer.jsx`, and `StoneViewer.jsx` so QR links automatically use the host LAN IP instead of `localhost`.
  - Configured internal LAN HTTPS in `Caddyfile` (`tls internal` + `on_demand_tls`, `:80` -> `https://` redirect, security headers) and `docker-compose.yml` (`CADDY_DOMAIN=https://`), and documented the iOS/Android root certificate trust guide in `README.md`.
  - Created `scripts/backup_venv.ps1` for `.venv` hot SQLite backups and registered weekly Wednesday Windows Scheduled Task `Tracker_Weekly_Wednesday_Backup`.
- **CR-2026-020 — Formato Compacto de Impresión QR en Cuadrícula para Papel Adhesivo (Dec 2026)**:
  - Added `QrPrintGrid.jsx` (`print:grid-cols-5`, `gap-0`, shared `border-dashed` cut lines, horizontal `56px` QR + code + optional `peso_ct`) and `@page { margin: 5mm; }` in `frontend/src/index.css` for Letter/A4 adhesive sticker sheets (LaserJet Pro MFP M428fdw).
  - Integrated `QrPrintGrid` across `FormatoLoteFinaPrint.jsx` (adding **"Imprimir Solo QRs (Stickers)"**), `LoteViewer.jsx` (also fixing `piedrasQrList` modal placement outside `print:hidden`), `Recepcion.jsx`, `OrdenTrabajoViewer.jsx`, and `StoneViewer.jsx`.
- **CR-2026-019 — Soporte Nativo de Fotografías `.HEIC` / `.HEIF` vía `pillow-heif` (Dec 2026)**:
  - Enabled native `.HEIC`/`.HEIF` decoding in `backend/app/main.py` (`POST /upload/image`) via `pillow-heif` (`register_heif_opener()`), accepting `application/octet-stream` or empty MIME when the filename ends in `.heic`/`.heif` while enforcing binary validation in Pillow, upright EXIF/`irot` orientation, RGB conversion, and WebP output (`/uploads/{uuid}.webp`).
  - Updated `imageUpload.js`, `PhotoCaptureInput.jsx`, and `DossierViewer.jsx` (`accept="image/*,.heic,.heif"`, direct server WebP conversion for manual `.HEIC` slots in Dossier), removed unused legacy upload handlers in `LoteViewer.jsx` and `StoneViewer.jsx`, and patched transitive frontend `parse5` advisory (`npm audit` = 0 vulnerabilities).
- **CR-2026-018 — Eliminación de Herencia y Redundancia de Fotos entre Etapas (Dec 2026)**:
  - Stopped `StoneViewer.jsx` from inheriting `fotos_urls`/`foto_url` from the previous stage when advancing to a new stage, and added chronological cross-stage deduplication in `buildStonePhotoGroups` (`DossierViewer.jsx`) and `buildInitialPhotos` (`dossierTemplate.js`) so existing stones never show redundant earlier-stage photos in `Desbaste`, `Tallado`, or `Entregado` while keeping backend `/dossier` backward-compatible.
- **CR-2026-017 — Página de Entrega y Cierre con 3 Fotos en Dossier (Dec 2026)**:
  - Added a dedicated final **ENTREGA Y CIERRE** page (always present: 4 pages without treatment, 5 pages with treatment) featuring 3 photo slots laid out like Page 1 (1 large frontal primary + 2 smaller stacked lateral/cone and rear) plus `Especificaciones de Cierre`, standardized Page 2 (`Recorte y Desbaste`) to the same 3-photo layout (`fig2_1` + `fig2_2`/`fig2_3`), keeping Page 3 (`Talla Terminada`) uncluttered and Page 4 (`Talla con Tratamiento`) as the sole optional page.
- **CR-2026-016-B / ADR-011 — Tratamiento en Piedras (+10% `RN-02`), Selector de Fotos y Dossier Dinámico (Dec 2026)**:
  - Added `requiere_tratamiento`, `tipos_tratamiento`, `peso_post_tratamiento_ct`, `notas_tratamiento`, and `fotos_tratamiento_urls` to `HistorialEstadoPiedra` (with idempotent SQLite migration, `entity_field_access.yaml` sync, stage inheritance, and `RN-02` +10% positive weight tolerance when treatment is active).
  - Fixed `buildInitialPhotos` in `dossierTemplate.js` to map strictly per stage without cross-stage fallbacks, added an in-dossier **"Elegir de la piedra"** photo picker grouped by stage in `DossierViewer.jsx`, made Page 4 (`Talla con Tratamiento`) conditional (3 pages with closing specs on Page 3 vs. 4 pages when treated), and added treatment capture UI in `StoneViewer.jsx`.
- **CR-2026-016 — Dossier de Trazabilidad Interactivo para Piedras Finas (Dec 2026)**:
  - Added Admin-only `GET /piedras/{id}/dossier` (`backend/app/routers/piedras.py`, `PiedraDossierResponse` in `schemas/base.py`) restricted to `Fina` stones in `Tallado` or `Entregado` state, computing root crystal weight, stage weights, `rendimiento_talla_pct`, `perdida_talla_pct`, `participacion_cristal_pct`, dimensions, and stage photos.
  - Added `DossierViewer.jsx` (`/trazabilidad/:id/dossier`), `dossierTemplate.js`, and Admin-only entry button in `StoneViewer.jsx`, providing an interactive 4-page A4 editor (`contentEditable` text/numbers, photo upload/zoom/pan/fit, PDF print, and standalone `.htm` download).
- **CR-2026-014 — Corrección de Carga de Imágenes, EXIF y Captura Directa con Cámara (Dec 2026)**:
  - Fixed Nginx `413` upload connection failures (`client_max_body_size 15M;`) and added `/uploads/` proxy in `frontend/nginx.conf` + `frontend/vite.config.js`.
  - Applied `ImageOps.exif_transpose(img)` in `backend/app/main.py` (`POST /upload/image`) so mobile portrait photos retain upright orientation.
  - Added `imageUpload.js` (client-side Canvas compression + actionable HTTP error messages) and reusable `PhotoCaptureInput.jsx` (`getUserMedia` live camera modal with permission prompt + automatic `<input capture="environment">` fallback on LAN HTTP) across all 7 upload points in `Recepcion.jsx`, `LoteViewer.jsx`, and `StoneViewer.jsx`.
  - Fixed `scripts/backup.ps1` PowerShell 5.1 encoding and hot-backup snapshot copy path.
- **CR-2026-013 — `RucomInput` con prefijo fijo y `CurrencyInput` con preformateo en vivo (Dec 2026)**:
  - Added `RucomInput.jsx` across `Recepcion.jsx`, `OrdenTrabajoViewer.jsx`, and `AdminPanel.jsx` with a non-editable `RUCOM-` prefix before the numeric input, accepting only digits and emitting `RUCOM-<digits>` (or empty when cleared).
  - Updated `currency.js` (`formatCOPLive`) and `CurrencyInput.jsx` to format numbers live while typing (`$10,000`, preserving explicit decimals and caret position) and append `.00 COP` automatically on blur when decimals are omitted.
- **CR-2026-012 — Totales Entregados Parciales y Valor por Quilate Consolidado en OT (`RN-07`, `RN-08`, Dec 2026)**:
  - `recalculate_orden_totals` and `_serialize_orden` in `backend/app/routers/ordenes.py` now compute live `quilates_entregados` and `piedras_entregadas` from active lots while an OT is still `Abierta` (partial deliveries / open multi-lot OTs).
  - `OrdenTrabajoViewer.jsx` (`computeOrdenSummary`) displays live delivered totals in `Resumen de Material` and calculates order-wide `Valor por quilate` (`total_facturar / quilates_entregados`) in `Liquidación Contable` and CSV export, flagging `(aprox.)` with an explicit note whenever the result is not exact or delivered lots lack a rate.
- **CR-2026-011 / ADR-009 — Aprovechamiento de Recortes (Splitting en Fina) y Entregas Extra en Lotes Fina y Comercial (`RN-14`, Dec 2026)**:
  - Added `Piedra.piedra_padre_id`, `Lote.aprovechamiento_recortes`, `Lote.piedras_recortes`, and `RegistroRecorteLote` (with idempotent SQLite migrations in `migrations.py` and RBAC entries in `entity_field_access.yaml` hiding internal recorte evidence from `Cliente`/`Portador`).
  - `POST /piedras/{id}/split` preserves mother stone ID with reduced post-cut weight and spawns newborn `Piedra` recortes (`{madre}R1`, `R2`, or recursive `...R1R1` without hyphen before `R`) with own HMAC-SHA256 `qr_token`, enforcing strict weight conservation (`post_corte + recortes <= pre_corte`) and mandatory internal note + optional WebP photo.
  - Commercial cut-utilization supported both in-process (`POST /lotes/{id}/recortes`) and directly inside `POST /lotes/{id}/entregas`, avoiding premature auto-close on partial deliveries and enforcing per-lot extra-count rules in `PUT /ordenes/{id}/cerrar` while keeping `quilates_entregados <= peso_total_ct` inviolable.
  - Enforced strict RBAC: desk reception/delivery/OT-close restricted to `Administrador` and `Operador` (with UI gating), `Tallador` enabled for workshop/splitting/notes with `RN-10` QR token verification and zero PII/financial exposure, and `Cliente`/`Portador` blocked (`403`) on all write endpoints.
  - Internal recorte notes/photos are isolated in `RegistroRecorteLote` (`print:hidden` in `LoteViewer.jsx`) and excluded from printable `Acta "Recibido a Satisfacción"`.
- **CR-2026-009 — Rediseño del Documento Contable de OT (`RN-08`, Dec 2026)**:
  - Redesigned `Detalles Facturación` in `OrdenTrabajoViewer.jsx` for accounting readability: shows `Valor por quilate` in the summary/CSV only for single-lot OTs, omits it on multi-lot OTs with the itemized lot table at the bottom, and isolates lot QR codes from accounting printouts (`printMode`).
- **CR-2026-008 / ADR-008 — Ingreso a Granel por Conteo Estimado (`RN-13`, Dec 2026)**:
  - Added `ModoConteoLote` (`Especifico` | `Estimado`) and `peso_piedra_muestra_ct` to `Lote` (with non-destructive migration in `migrations.py` and RBAC entries in `entity_field_access.yaml`).
  - Bulk lots (`Comercial_A/B/C`) can now be registered by estimated stone count (`max(1, floor(peso_total_ct / peso_piedra_muestra_ct))`), delivered with more or fewer stones than estimated, and closed manually (`cerrar_lote`) without mandatory `motivo_discrepancia`, while strictly preserving `quilates_entregados <= peso_total_ct`.
- **CR-2026-001 / ADR-007 — Entregas Parciales por Lote, Acta Recibido a Satisfacción y Facturación por Ítem (Nov 2026)**:
  - Decoupled `OrdenTrabajo` closing from individual lot deliveries: `EntregaLote` and `NotaLote` enable partial deliveries across `Comercial_*` and `Fina` lots (`RN-11`), editable process notes in `EnProceso` + optional WebP lot photos (`RN-12`), early close with mandatory `motivo_discrepancia`, printable "Recibido a Satisfacción" receipt (without financial values or on-screen signature), per-lot `valor_por_quilate` itemized invoicing (`RN-08`), and mandatory `responsable_id` + `portador_id` at lot creation (`RN-05`).
- **Domain Documentation, ADRs & Invariant Shielding (Nov 2026)**:
  - **Canonical Domain & ADRs**: Documented full ERD, `RN-01`–`RN-12` invariants, emerald business assumptions vs. future evolution, and Mermaid flows in `docs/BUSINESS_RULES.md`, alongside ADRs (`ADR-001`–`ADR-007`) in `docs/adr/README.md` and mandatory rules in `.agent/rules/business-rules.md`.
  - **Live YAML Field-Level RBAC**: Centralized per-role field visibility and `never_expose` secrets in `backend/app/config/entity_field_access.yaml` (mirrored in `docs/ENTITY_FIELD_ACCESS.md`), enforced across `ordenes`, `personas`, `lotes`, and `piedras` routers.
  - **Invariant & Drift-Check Test Suite**: Added `backend/tests/test_business_invariants.py` to verify 100% model/schema coverage against the YAML config, enforce role-based field filtering, and guard `RN-01`–`RN-10`.
- **Órdenes de Trabajo, Granel Comercial (A/B/C) & Pre-Facturación (Nov 2026)**: Implemented `OrdenTrabajo` (`OT-YYYY-NNN`), `CalidadLote` (`Fina` vs `Comercial_A/B/C` with lot-only QR), optional per-OT `rucom`, non-destructive SQLite migrations, treatment breakdown invariants, and printable/CSV accounting report ("Detalles Facturación") ready for DIAN pre-invoicing (without Siigo integration).
- **Methodology & Security Upgrade (Nov 2026)**: Adopted XP (TDD), Spec-Driven Development, Design by Contract, Context Engineering, and Pre-Task Security Gates (`pip-audit` + `pytest`, `npm audit` + `vitest`, Docker/OWASP/CIS hardening).
- **Codebase Optimization & Cleanup (Phases 1-4, Oct 2026)**:
  - **Asset & Boilerplate Cleanup**: Purged Tailwind v3 legacy config, boilerplate READMEs, unused assets, and orphaned local SQLite files.
  - **Frontend DRY & Centralized State**: Built Zustand `useAuthStore.js` and refactored `api.js` for auto-resolving relative routes, centralizing Bearer tokens, and unifying 401 logout handling.
  - **Dead Code Removal**: Removed unused `verify_device_code` and `X-Device-Code` legacy headers.
  - **Anti-Enumeration QR Capability Tokens**: Validated physical QR scan URLs via cryptographic HMAC `qr_token` for operator access, preventing brute-force sequential stone ID access.
  - **Custody Areas (`Ubicaciones`)**: Implemented `/ubicaciones/` router with auto-seeding of custody states and dynamic selector in `StoneViewer.jsx`.
  - **Automated Backup & Restore Harness**: Created `scripts/backup.ps1`, `scripts/backup.sh`, `scripts/restore.ps1`, and `scripts/restore.sh` with hot SQLite backups, WebP image volume archival, SHA-256 manifests, and automated retention rotation.
  - **Destructive Operation Protection**: Hardened `reset_db.py` with 3-tier protection (production environment lock, interactive `DESTRUIR_DATOS` confirmation or `--force` flag, and automated pre-reset emergency snapshot).
  - **Self-Service Password Management**: Added `POST /auth/change-password` endpoint and `/change-password` React view (`ChangePassword.jsx`) accessible from the navbar.
  - **Documentation & Testing**: Full API documentation, ACID transaction details, and 19 passing backend pytest tests + frontend Vitest tests.

## 🎯 Active Goals & Next Steps
- **Órdenes de Trabajo, Granel Comercial (A/B/C) & Pre-Facturación (Nov 2026)**: Implemented `OrdenTrabajo` (`OT-YYYY-NNN`), `CalidadLote` (`Fina` vs `Comercial_A/B/C` with lot-only QR), optional per-OT `rucom`, non-destructive SQLite migrations, treatment breakdown invariants, and printable/CSV accounting report ("Detalles Facturación") ready for DIAN pre-invoicing (without Siigo integration).
- **Methodology & Security Upgrade (Nov 2026)**: Adopted XP (TDD), Spec-Driven Development, Design by Contract, Context Engineering, and Pre-Task Security Gates (`pip-audit` + `pytest`, `npm audit` + `vitest`, Docker/OWASP/CIS hardening).
- Add processes for spherical roughing (esferas), polishing, and drilling for jewelry fabrication.
- Continuously protect persistent volumes (`tracker-data` and `tracker-uploads`).
