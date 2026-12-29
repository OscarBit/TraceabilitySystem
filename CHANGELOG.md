# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

### Added / Fixed (CR-2026-021 — Resolución Automática de IP LAN para Enlaces QR en Red Local y Backup Semanal)
- **Backend (`backend/app/routers/system.py`, `backend/app/main.py`, `backend/tests/test_system_lan.py`)**:
  - Agregado endpoint autenticado `GET /system/lan-info` (`Depends(get_current_user)`) que detecta la IPv4 privada principal del host (o usa `LAN_HOST_IP` si se define en entorno Docker/`.env`), evitando exponer información de red a clientes no autenticados.
- **Frontend (`frontend/vite.config.js`, `frontend/src/utils/appUrl.js`, `frontend/src/utils/appUrl.test.js`, `Recepcion.jsx`, `LoteViewer.jsx`, `OrdenTrabajoViewer.jsx`, `StoneViewer.jsx`)**:
  - Habilitado `server.host: true` e inyección `__DEV_LAN_IP__` en `vite.config.js` para desarrollo en red local.
  - Extraído el helper compartido `appUrl.js` (`resolveAppBaseUrl`, `useAppBaseUrl`) que reemplaza automáticamente `localhost`/`127.0.0.1` por la IP LAN detectada al generar enlaces QR, manteniendo `VITE_APP_URL` explícito o `window.location.origin` cuando ya se accede por IP/dominio.
- **Infraestructura y Respaldos (`Caddyfile`, `docker-compose.yml`, `.env.example`, `scripts/backup_venv.ps1`)**:
  - Configurado HTTPS interno en `Caddyfile` (`tls internal` con `on_demand_tls`, redirección `:80` → `https://` y cabeceras de seguridad) para red local sin dominio.
  - Agregada variable opcional `LAN_HOST_IP` en `docker-compose.yml` y `.env.example`.
  - Agregado script `scripts/backup_venv.ps1` para ejecutar `backend/backup.py` desde `.venv` y programada la tarea semanal en Windows (`Tracker_Weekly_Wednesday_Backup`, cada miércoles a las 03:00).

### Added / Changed (CR-2026-020 — Formato Compacto de Impresión QR en Cuadrícula para Papel Adhesivo)
- **Frontend (`frontend/src/components/QrPrintGrid.jsx`, `frontend/src/components/QrPrintGrid.test.jsx`, `frontend/src/index.css`)**:
  - Creado el componente reutilizable `QrPrintGrid` con cuadrícula compacta de 5 columnas en impresión (`print:grid-cols-5`), `gap-0` y bordes discontinuos compartidos (`border-dashed`) para cortar etiquetas en hoja Carta/A4 sin desperdiciar márgenes.
  - Diseño horizontal compacto por etiqueta: QR de `56px` (`marginSize={0}`) a la izquierda + código (`TRZ-...` / ID) y peso (`ct`, omitido limpiamente cuando no está disponible) a la derecha.
  - Configurada regla global `@media print { @page { margin: 5mm; } }` en `frontend/src/index.css` (manteniendo intacto el `@page` propio de `DossierViewer`).
- **Integración (`FormatoLoteFinaPrint.jsx`, `LoteViewer.jsx`, `Recepcion.jsx`, `OrdenTrabajoViewer.jsx`, `StoneViewer.jsx`)**:
  - Unificados los 5 puntos de impresión de QR con `QrPrintGrid`.
  - Agregado el botón **"Imprimir Solo QRs (Stickers)"** en `FormatoLoteFinaPrint.jsx` para alimentar papel adhesivo separado del formato normal.
  - Corregido el modal `piedrasQrList` en `LoteViewer.jsx`, moviéndolo fuera del contenedor `print:hidden` para permitir su impresión.

### Added / Fixed (CR-2026-019 — Soporte Nativo de Fotografías `.HEIC` / `.HEIF`)
- **Backend (`backend/app/main.py`, `backend/requirements.txt`, `backend/tests/test_upload.py`)**:
  - Integrado `pillow-heif` (`register_heif_opener()`) en `POST /upload/image` para decodificar nativamente fotografías `.HEIC` y `.HEIF` (iPhone/iOS), conservando su orientación vertical (`irot`/EXIF), normalizando el modo de color a `RGB` y almacenándolas como `.webp` estándar.
  - Permitida la recepción segura de archivos con extensión `.heic`/`.heif` cuando el navegador o Windows envía `content_type` vacío o `application/octet-stream`, delegando la verificación binaria estricta a Pillow y rechazando con `HTTP 400` cualquier archivo falso o corrupto.
- **Frontend (`imageUpload.js`, `PhotoCaptureInput.jsx`, `DossierViewer.jsx`, `LoteViewer.jsx`, `StoneViewer.jsx`)**:
  - Ampliado el filtro de selección de archivos a `accept="image/*,.heic,.heif"` en `PhotoCaptureInput` y `DossierViewer`, omitiendo intentos fallidos de pre-compresión `<canvas>` en cliente para `.HEIC`/`.HEIF`.
  - En los slots manuales de `DossierViewer`, los archivos `.HEIC`/`.HEIF` locales se convierten automáticamente a `.webp` vía `/upload/image` para garantizar su visualización e impresión PDF en Chrome/Edge.
  - Eliminados manejadores legacy sin uso en `LoteViewer.jsx` y `StoneViewer.jsx`, y corregida vulnerabilidad transitiva de `parse5` en `package-lock.json` (`0` vulnerabilidades en `npm audit`).

### Fixed (CR-2026-018 — Eliminación de Redundancia y Herencia de Fotos entre Etapas)
- **Frontend (`StoneViewer.jsx`, `DossierViewer.jsx`, `dossierTemplate.js`)**:
  - `StoneViewer.jsx` (`loadFormDataForState`) deja de heredar `fotos_urls` y `foto_url` de la etapa anterior al avanzar de estado, iniciando cada nueva etapa con lista de fotos vacía.
  - `buildStonePhotoGroups` (`DossierViewer.jsx`) y `buildInitialPhotos` (`dossierTemplate.js`) deduplican cronológicamente entre etapas (`Ingreso` → `Desbaste` → `Tallado` → `Tratamiento` → `Entregado`) para que el modal *"Elegir de la piedra"* y los slots iniciales muestren únicamente las fotos propias de cada etapa, incluso en registros históricos que ya tenían fotos heredadas.

### Added / Changed (CR-2026-017 — Página Dedicada de Entrega y Cierre con 3 Fotos en Dossier)
- **Frontend (`frontend/src/utils/dossierTemplate.js`, `frontend/src/components/DossierViewer.jsx`, `frontend/src/components/DossierViewer.test.jsx`)**:
  - Agregada la página final **ENTREGA Y CIERRE** (siempre presente: Página 4 de 4 sin tratamiento, o Página 5 de 5 con tratamiento) con 3 espacios fotográficos en la misma disposición de la portada (1 principal frontal grande + 2 secundarias apiladas: lateral/cono y posterior/desde atrás) y el bloque de **Especificaciones de Cierre**.
  - Liberada la Página 3 (`ETAPA 03 | TALLA TERMINADA`) de las Especificaciones de Cierre, y mantenida la Página 4 (`ETAPA 04 | TALLA CON TRATAMIENTO`) como única página opcional del dossier.
  - Estandarizada también la Página 2 (`ETAPA 02 | RECORTE Y DESBASTE`) al formato de 3 fotografías (1 principal grande `fig2_1` + 2 secundarias apiladas `fig2_2`, `fig2_3`).

### Added / Changed (CR-2026-016-B / ADR-011 — Tratamiento en Piedras, Tolerancia +10% en `RN-02`, Selector de Fotos y Dossier Dinámico 3/4 Páginas)
- **Documentación e Invariantes (`docs/BUSINESS_RULES.md`, `docs/adr/ADR-011-tratamiento-piedras-y-dossier-dinamico.md`)**:
  - Actualizada `RN-02` (Conservación de peso en `Piedra`): cuando una piedra incluye tratamiento (`requiere_tratamiento = True`), se permite una variación positiva de peso de hasta **+10%** respecto al peso anterior (`<= round(peso_referencia * 1.10, 4)`); sin tratamiento se mantiene la monotonicidad decreciente estricta.
- **Backend (`backend/app/models.py`, `backend/app/migrations.py`, `backend/app/schemas/base.py`, `backend/app/routers/piedras.py`, `backend/app/config/entity_field_access.yaml`)**:
  - Agregados los campos `requiere_tratamiento`, `tipos_tratamiento`, `peso_post_tratamiento_ct`, `notas_tratamiento` y `fotos_tratamiento_urls` a `HistorialEstadoPiedra` (con migración SQLite idempotente y permisos RBAC por campo sincronizados en `ENTITY_FIELD_ACCESS.md`).
  - Persistencia, herencia automática entre etapas (`Desbaste` → `Tallado` → `Entregado`), validación `RN-02` (+10%) y consolidación en `GET /piedras/{id}/dossier`.
- **Frontend (`frontend/src/utils/dossierTemplate.js`, `frontend/src/components/DossierViewer.jsx`, `frontend/src/components/StoneViewer.jsx`)**:
  - Corregido `buildInitialPhotos` para asignar fotos estrictamente por etapa sin cruces ni repeticiones (los espacios sin foto quedan vacíos).
  - Agregado selector **"Elegir de la piedra"** en cada `PhotoSlot` de `DossierViewer.jsx` con todas las fotos cargadas agrupadas por etapa.
  - Dossier dinámico de **3 páginas** (con *Especificaciones de Cierre* al pie de Página 3) cuando `requiere_tratamiento = false`, o **4 páginas** (*Etapa 04 | Talla con Tratamiento* con los tipos reales + *Especificaciones de Cierre* en Página 4) cuando `requiere_tratamiento = true`.
  - Checkbox **"¿Requiere tratamiento?"** en `StoneViewer.jsx` (`Desbaste`, `Tallado` y `Entregado`) para capturar múltiples tratamientos, peso post-tratamiento opcional, notas y fotos opcionales.

### Added / Changed (CR-2026-016 — Dossier de Trazabilidad Interactivo para Piedras Finas)
- **Backend (`backend/app/routers/piedras.py`, `backend/app/schemas/base.py`)**:
  - Nuevo endpoint `GET /piedras/{id}/dossier` exclusivo de `Administrador` (`403` otros roles), habilitado únicamente para lotes `Fina` cuando la piedra alcanzó el estado `Tallado` o `Entregado` (`400` en estados previos o lotes comerciales).
  - Calcula automáticamente el peso del cristal original (rastreando la piedra madre raíz en recortes), pesos por etapa (`Ingreso`, `Desbaste`, `Tallado`, `Entregado`), rendimiento de talla (`%`), pérdida de talla (`%`), participación en el cristal (`%`), dimensiones, notas y URLs de fotografías por etapa.
- **Frontend (`frontend/src/components/DossierViewer.jsx`, `frontend/src/utils/dossierTemplate.js`, `frontend/src/components/StoneViewer.jsx`, `frontend/src/App.jsx`)**:
  - Nueva ruta `/trazabilidad/:id/dossier` y botón **"Generar Dossier de Trazabilidad"** en `StoneViewer` (exclusivo para `Administrador` en piedras `Tallado` o `Entregado`).
  - Plantilla A4 de 4 páginas basada en el Dossier de Trazabilidad (`Esmeraldas MZ`), con edición directa en navegador (`contentEditable`) de todo texto y número, controles interactivos de fotografía (subir/reemplazar, zoom, encuadre/arrastre, modo `Cover`/`Contain`), impresión nativa a PDF (páginas 1–4) y exportación a archivo `.htm` independiente.

### Added / Changed (CR-2026-015 / ADR-010 — Reversión a Estado Anterior y Edición Directa de Piedra por Administrador)
- **Backend (`backend/app/routers/piedras.py`, `backend/app/schemas/base.py`, `RN-15`)**:
  - Nuevo endpoint `POST /piedras/{id}/revertir` exclusivo de `Administrador` (`403` otros roles): permite devolver una piedra en proceso (`Desbaste`/`Tallado`) a un estado estrictamente anterior (`Ingreso`/`Desbaste`), eliminando los registros de `HistorialEstadoPiedra` posteriores y actualizando `estado_actual`. Bloqueado si la piedra está `Entregada` (`403`) o si el lote/OT están cerrados o anulados (`400`).
  - Nuevo endpoint `PUT /piedras/{id}/estado` exclusivo de `Administrador`: sobrescribe directamente el registro actual de `HistorialEstadoPiedra` (peso, medidas, foto, notas, proceso, ubicación, tallador, plan de corte), validando siempre `RN-01` (`suma_lote <= lote.peso_total_ct`) y `peso_ct <= peso_fase_anterior` fuera de `Ingreso` (recalibrando la referencia cuando se edita `Ingreso`).
- **Frontend (`frontend/src/components/StoneViewer.jsx`)**:
  - Para `Administrador` en piedras en proceso, al consultar pestañas de estados anteriores se muestra el botón **"Volver a {estado} y habilitar edición"**, y en el estado vigente guardado se habilita **"Habilitar edición (Admin)"** / **"Guardar Corrección: {estado}"**.
- **Documentación y Tests (`docs/BUSINESS_RULES.md`, `docs/adr/ADR-010-*.md`, `test_business_invariants.py`, `StoneViewer.test.jsx`)**:
  - Documentada `RN-15` y `ADR-010`; agregados tests de regresión backend (`test_rn15_admin_revert_and_direct_edit`) y frontend.

### Added / Changed (CR-2026-014 — Corrección de Carga de Imágenes, EXIF, Backup y Captura Directa con Cámara)
- **Infraestructura, Proxy y Backend (`frontend/nginx.conf`, `frontend/vite.config.js`, `backend/app/main.py`)**:
  - Configurado `client_max_body_size 15M;` y proxy `location /uploads/` en `frontend/nginx.conf` (además de proxy `/uploads` en `vite.config.js`), resolviendo el error `413` / conexión al subir fotos grandes y la visualización de imágenes WebP en Docker.
  - Aplicado `ImageOps.exif_transpose(img)` en `POST /upload/image` para evitar que fotos verticales tomadas desde móvil/tablet se guarden rotadas.
- **Captura Directa con Cámara y Compresión en Cliente (`PhotoCaptureInput.jsx`, `imageUpload.js`)**:
  - Nuevo componente reutilizable `PhotoCaptureInput` con botón **Tomar Foto** (solicita permiso `navigator.mediaDevices.getUserMedia` con cámara trasera por defecto y modal en vivo, o fallback automático a `<input type="file" capture="environment">` en contextos HTTP de red local) + botón **Subir Fotografía**, reemplazando los 7 inputs duplicados en `Recepcion.jsx`, `LoteViewer.jsx` y `StoneViewer.jsx`.
  - Compresión/redimensionado previo en cliente vía Canvas (`compressImageForUpload`) y mensajes de error HTTP específicos (`413`, `400`, `403`, permiso denegado) en `uploadImageFile`.
- **Script de Respaldo (`scripts/backup.ps1`)**:
  - Corregida compatibilidad de codificación en PowerShell 5.1 y extracción exacta del snapshot generado por `backend/backup.py`.

### Added / Changed (CR-2026-013 — Prefijo Fijo `RUCOM-` y Formato Monetario en Vivo)
- **`RucomInput.jsx`**: Nuevo componente reutilizable con prefijo visual fijo `RUCOM-` antes del campo (integrado en `Recepcion.jsx`, `OrdenTrabajoViewer.jsx` y `AdminPanel.jsx`), restringiendo la captura al número y normalizando valores pegados a `RUCOM-<dígitos>`.
- **`CurrencyInput.jsx` y `currency.js` (`formatCOPLive`)**: Preformateo en vivo mientras el usuario escribe (`10000` → `$10,000` preservando decimales explícitos como `$10,000.5` y posición del cursor), agregando automáticamente `.00 COP` al perder el foco (`$10,000.00 COP`) si no se especificaron decimales.

### Added / Changed (CR-2026-012 — Totales Entregados Parciales y Valor por Quilate de la OT)
- **Totales Entregados en Tiempo Real (`ordenes.py`, `OrdenTrabajoViewer.jsx`)**:
  - `recalculate_orden_totals` y `_serialize_orden` ahora consolidan `quilates_entregados` y `piedras_entregadas` desde los lotes activos mientras la OT está `Abierta` (entregas parciales o lotes entregados pendientes de cierre de OT), además de mantener respaldo en frontend para vistas de resumen y listado.
- **Valor por Quilate de Toda la Orden (`OrdenTrabajoViewer.jsx`, `RN-08`)**:
  - La sección `Liquidación Contable` y la exportación CSV muestran ahora el `Valor por quilate` consolidado de toda la orden (calculado como `total_facturar / quilates_entregados` cuando hay entregas valorizadas), agregando etiqueta `(aprox.)` y nota explícita de aproximación cuando el cálculo no es exacto o existen lotes entregados sin tarifa asignada.

### Added / Changed (CR-2026-011 / ADR-009 — Aprovechamiento de Recortes, Splitting en Fina y Entregas Extra)
- **Splitting de Piedras `Fina` (`RN-14`, `POST /piedras/{id}/split`, `GET /piedras/{id}/detalle`)**:
  - La piedra madre conserva su código original con peso reducido post-corte y genera nuevos registros `Piedra` vinculados vía `piedra_padre_id` con formato sin guion (`TRZ-YYYY-NNN-XXXR1`, `R2`, ..., o recursivo `...R1R1`) y `qr_token` HMAC-SHA256 propio.
  - Validación estricta de conservación de peso (`peso_post_corte + sum(recortes) <= peso_pre_corte`), monotonicidad decreciente en `POST /piedras/{id}/estado` y prohibición de retroceso a `Ingreso`.
  - Endpoint `GET /lotes/{id}/piedras-qr` exclusivo de `Administrador` para reimpresión de QRs individuales incluidos recortes.
- **Aprovechamiento de Recortes en `Comercial_*` (`POST /lotes/{id}/recortes` y `POST /lotes/{id}/entregas`)**:
  - Doble punto de entrada: registro durante el proceso (`Recibido`/`EnProceso`) y directamente dentro del formulario de entregas parciales, evitando auto-cierre prematuro en lotes `Fina` con recortes o `Comercial_*` con `aprovechamiento_recortes` / `Estimado`.
  - Validación por lote en `PUT /ordenes/{id}/cerrar` (`Estimado` o `aprovechamiento_recortes` permiten conteo extra, manteniendo siempre `quilates_entregados <= peso_total_ct` y `<= quilates_recibidos`).
- **Aislamiento de Evidencia Interna (`RegistroRecorteLote`)**:
  - Nota justificativa obligatoria y fotografía WebP opcional (`/uploads/*.webp`) almacenadas en `registros_recorte_lote`, ocultas de `Cliente`/`Portador` en `entity_field_access.yaml` y excluidas del **Acta "Recibido a Satisfacción"** (`print:hidden`).
- **Endurecimiento RBAC / Seguridad (`RN-10` / OWASP API5)**:
  - Recepción, entregas y cierre de OT (`POST /lotes/`, `POST /lotes/{id}/entregas`, `POST /ordenes/`, `PUT /ordenes/{id}/cerrar`) restringidos a `Administrador` y `Operador` (con guardias UI en `Navbar`, `Home`, `LoteViewer`, `OrdenTrabajoViewer`); `Tallador` habilitado en taller (`split`, `recortes`, notas, estado de proceso) con verificación `qr_token` y sin PII/finanzas; `Cliente`/`Portador` bloqueados (`403`) en escrituras.
  - Validación segura de `foto_url` (`^/uploads/[a-zA-Z0-9_-]+\.webp$`) y límite de 10 MB (`413`) + manejo de imágenes corruptas (`400`) en `POST /upload/image`.
- **Migración y UI (`StoneViewer.jsx`, `LoteViewer.jsx`, `OrdenTrabajoViewer.jsx`)**:
  - Migración SQLite no destructiva e idempotente (`migrations.py`), modal de división con barra de conservación de peso y QRs imprimibles en `StoneViewer`, modal de recorte comercial y toggle en entregas en `LoteViewer`, badge `+Recortes` en `OrdenTrabajoViewer`, más `ADR-009` y `RN-14`.

### Added / Changed (CR-2026-010 — Estandarización Monetaria, Sistema Toast, Navegación Responsive y Accesibilidad UI)
- **Estandarización Monetaria COP (`currency.js`, `CurrencyInput.jsx`)**:
  - Formato unificado `$60,000.00 COP` mediante `formatCOP` y limpieza de entrada con `parseCOPInput`.
  - Nuevo componente controlado `CurrencyInput` (edición numérica cruda en foco y formato COP al perder foco) integrado en `Recepcion.jsx` (con vista previa de estimado), `AdminPanel.jsx` y `OrdenTrabajoViewer.jsx` (manteniendo valores numéricos crudos en exportación CSV).
- **Sistema Global de Notificaciones Toast (`useToastStore.js`, `ToastContainer.jsx`)**:
  - Reemplazo de `alert()` nativos por notificaciones toast accesibles (`role="status"`, `aria-live="polite"`) con variantes `error`, `warning`, `success` e `info` en `Recepcion.jsx`, `AdminPanel.jsx`, `OrdenTrabajoViewer.jsx`, `LoteViewer.jsx`, `StoneViewer.jsx` y `DynamicActorSelect.jsx`.
- **Correcciones Funcionales UI**:
  - Soporte 1:N de `ot.lotes` con badges clicables hacia `/lotes/:id` y buscador en `OrdenTrabajoList.jsx`.
  - Envío con `Enter` en buscadores de `Home.jsx`, flujo post-registro para `Administrador` en `Register.jsx`, estados vacíos en `AdminPanel.jsx`, formato de fecha `es-CO` en `LoteViewer.jsx` y estado `isSaving` + grid responsive en `StoneViewer.jsx`.
- **Navegación Responsive, Layout y Accesibilidad (a11y)**:
  - `Navbar.jsx`: menú hamburguesa móvil (`md:hidden`, `aria-label="Abrir menú"`, `aria-expanded`) con cierre automático al navegar, enlaces rápidos (`Inicio`, `Órdenes`, `Nueva OT`, y para `Administrador` `Panel Admin` / `+ Crear Usuario`), y eliminación del botón redundante `Cambiar Usuario`.
  - `App.jsx`: ocultamiento del banner superior duplicado en `/login` y `/register` mediante `useLocation()`.
  - Modales accesibles (`role="dialog"`, `aria-modal="true"` y cierre con tecla `Escape`) en `Recepcion.jsx`, `LoteViewer.jsx`, `AdminPanel.jsx`, `StoneViewer.jsx` y `DynamicActorSelect.jsx`.
- **Pruebas**: 47/47 tests pasando en `vitest` (15 suites) y 37/37 tests pasando en `pytest` (incluidos `test_business_invariants.py`).

### Added (CR-2026-009 — Rediseño del Documento Contable de OT)
- **Documento Contable (`OrdenTrabajoViewer.jsx`)**:
  - Rediseño en bloques estructurados para facturación (Encabezado, Identificación Fiscal/Cumplimiento, Balance de Material y Liquidación, Desglose por Tratamiento Gemológico en tabla compacta 4×3, Observaciones y Detalle de Lotes al final).
  - Regla de tarifa por quilate: se muestra `Valor por quilate` en el resumen (y CSV) únicamente cuando la OT tiene 1 solo lote activo; en OTs multilote se omite del resumen y se desglosa por lote al final.
  - Aislamiento de impresión (`printMode`): los **Códigos QR de Lotes** permanecen visibles en la interfaz web y ocultos en la impresión/PDF del documento contable (`print:hidden`), manteniendo funcional el botón independiente **Reimprimir QRs**.

### Added (CR-2026-008 / ADR-008 — Ingreso a Granel por Conteo Estimado)
- **Conteo Estimado en Lotes a Granel (`RN-13`)**:
  - Soporte en `Lote` para `modo_conteo` (`Especifico` | `Estimado`) y `peso_piedra_muestra_ct` (exclusivo para calidades `Comercial_A/B/C`; rechazado en `Fina` con `HTTP 422`), calculando `cantidad_piedras = max(1, floor(peso_total_ct / peso_piedra_muestra_ct))`.
  - Entregas y cierre en lotes `Estimado`: permiten entregar más o menos piedras que la estimación, requieren cierre manual (`cerrar_lote == True`) y no exigen `motivo_discrepancia`, manteniendo inviolable `quilates_entregados <= peso_total_ct`.
  - Cierre de OT (`PUT /ordenes/{id}/cerrar`): soporta OTs con lotes `Estimado` cuyas piedras entregadas superen la estimación inicial.
  - UI actualizada en `Recepcion.jsx`, `LoteViewer.jsx` y `OrdenTrabajoViewer.jsx`, junto con `ADR-008`, `docs/BUSINESS_RULES.md`, `docs/ENTITY_FIELD_ACCESS.md` y tests TDD en backend/frontend.

### Added (CR-2026-001 / ADR-007 — Entregas Parciales por Lote y Facturación por Ítem)
- **Entregas Parciales y Notas por Lote (`EntregaLote`, `NotaLote`, `RN-11`, `RN-12`)**:
  - Soporte de entregas parciales o totales por lote (`POST /lotes/{id}/entregas`) tanto en lotes `Comercial_*` como `Fina` (con `piedra_ids` opcional para marcar piedras como `Entregado`).
  - Cierre anticipado de lote con `motivo_discrepancia` obligatorio (`HTTP 422` si está vacío cuando el acumulado es menor a `cantidad_piedras`).
  - Notas de proceso editables en `Recibido` / `EnProceso` (`POST /lotes/{id}/notas`, `PUT /lotes/{id}/notas/{nota_id}`), inmutabilidad de notas vinculadas a entregas, fotografía WebP opcional en lote y trazabilidad de `ultima_nota`.
- **Acta Imprimible "Recibido a Satisfacción"**: Vista imprimible limpia por entrega con cláusula de deslinde, QR del lote, datos de cliente/portador con cédula verificada y última nota, omitiendo valores financieros y firma digital en pantalla.
- **Facturación Desglosada por Lote (`RN-08`)**: `valor_por_quilate` asignable por lote (exclusivo `Administrador`), cálculo de `lote.total_facturar` y suma automática en `ot.total_facturar` con tabla desglosada por ítem en "Detalles Facturación" y sección de reimpresión de QRs de lotes en la OT.
- **Recepción y Cierre Desacoplado (`RN-05`, `RN-07`)**: Creación de OT con solo `cliente_id` obligatorio; creación de lote con `responsable_id` + `portador_id` obligatorios; bloqueo de cierre de OT mientras existan lotes activos sin estado `Entregado` y derivación automática de totales entregados.
- **Documentación y Gobernanza**: Actualizados `docs/BUSINESS_RULES.md` (ERD, `RN-05`, `RN-07`, `RN-08`, `RN-11`, `RN-12`, diagramas Mermaid), `docs/adr/ADR-007-entregas-parciales-lote-y-facturacion-por-lote.md`, `docs/adr/README.md`, `.agent/rules/business-rules.md` y `MEMORY.md`.

### Added (Órdenes de Trabajo, Granel Comercial y Pre-Facturación)
- **Calidades y Tipos de Piedra en `Lote`**: Soporte para `tipo_piedra` (*Esmeralda* por defecto) y `calidad` (`Fina`, `Comercial_A`, `Comercial_B`, `Comercial_C`). Solo la calidad `Fina` genera piedras individuales con seguimiento detallado por fases; las calidades comerciales generan únicamente el código/QR de lote.
- **Órdenes de Trabajo (`OrdenTrabajo` / `OT-YYYY-NNN`)**: Nueva entidad 1:1 con `Lote`, router `/ordenes/` (`GET`, `PUT /cerrar`, `PATCH /facturacion`) y vistas `OrdenTrabajoList.jsx` + `OrdenTrabajoViewer.jsx` con navegación bidireccional `OT ↔ Trazabilidad`.
- **RUCOM opcional por OT**: Campo `rucom` específico e independiente por Orden de Trabajo (no asociado ni heredado del cliente).
- **Reglas de Negocio y Desglose Opcional**: Validación estricta de `quilates_entregados <= quilates_recibidos`, `piedras_entregadas <= piedras_recibidas` y consistencia matemática del desglose opcional por tratamiento (Aceite/Resina no endurecida, Resina endurecida, Sin Especificar, Sin Tratamiento).
- **Reporte Contable Pre-Facturación ("Detalles Facturación")**: Vista imprimible PDF y exportación CSV (UTF-8 BOM) con NIT/CC, Correo, RUCOM, Valor por quilate, Total COP, Fechas y Notas de Facturación (sin conexión a Siigo).
- **Migración No Destructiva (`backend/app/migrations.py`)**: Actualización automática e idempotente de SQLite en arranque sin pérdida de datos.

### Security & Quality (Nov 2026)
- **Migración `python-jose` → `PyJWT>=2.10.0`**: Eliminadas 3 vulnerabilidades abiertas (`PYSEC-2026-4298`, `PYSEC-2026-1325`) en `backend/requirements.txt` y `backend/Dockerfile`, logrando **0 CVEs** en `pip-audit`.
- **Hardening JWT (`backend/app/auth.py`)**: Validación estricta de claims requeridos (`exp`, `sub`), reemplazo de `datetime.utcnow()` por `datetime.now(timezone.utc)`, y validación *fail-fast* de `JWT_SECRET_KEY` cuando `ENVIRONMENT=production`.
- **Auditoría Frontend (`npm audit`)**: Resueltas 3 vulnerabilidades de severidad alta (`source-map-js`, `undici`, `vite`) dejando **0 vulnerabilidades**.
- **Refactorización Pydantic V2 (`backend/app/schemas/base.py`)**: Migrados 6 esquemas de `class Config:` a `model_config = ConfigDict(from_attributes=True)`.
- **Cobertura de Pruebas (TDD)**:
  - Backend (`pytest`): 22/22 tests pasando (incluyendo 3 nuevos tests negativos de JWT en `test_auth.py`).
  - Frontend (`vitest`): 17/17 tests pasando en 6 suites (`App`, `api`, `useAuthStore`, `Login`, `Recepcion`, `StoneViewer`).
- **Metodología y Context Engineering (`AGENTS.md`, `MEMORY.md`)**: Adoptado enfoque XP (TDD), Spec-Driven Development, Design by Contract y Pre-Task Security Gates.

### Added
- **Rebranding a Sistema de Trazabilidad / Tracker System**:
  - Reemplazo de logotipos propietarios (`Logo.png`, `mainLogoGreen.png`) por gráficos vectoriales libres (`/logo.svg`, `/main-logo.svg`, `/favicon.svg`).
  - Estandarización de contenedores y volúmenes a `tracker-caddy`, `tracker-backend`, `tracker-frontend`, `tracker-data`, `tracker-uploads` y base de datos `tracker.db`.
  - Actualización de `title="Tracker API"`, `issuer_name="Tracker System"` en TOTP 2FA y prefijo de lotes/piedras a `TRZ-`.
- **Cambio de Contraseña en el Navegador (`/change-password` y `POST /auth/change-password`)**:
  - Endpoint autenticado `POST /auth/change-password` con verificación criptográfica `bcrypt` de la contraseña actual, validación de longitud mínima (6 caracteres) y bloqueo de reutilización de la misma clave.
  - Componente [`ChangePassword.jsx`](frontend/src/components/ChangePassword.jsx) integrado con ruta protegida `/change-password` y acceso directo desde [`Navbar.jsx`](frontend/src/components/Navbar.jsx).
  - Pruebas unitarias en `backend/tests/test_api.py` (`test_change_password_flow`) y `frontend/src/App.test.jsx`.
- **Áreas de Custodia / Ubicaciones**: Nuevo router `backend/app/routers/ubicaciones.py` (`/ubicaciones/`) con autosembrado de etapas departamentales y de custodia (*Recepción*, *Bóveda / Caja Fuerte*, *Área de Desbaste*, *Área de Talla*, *Control de Calidad*, *En manos del Cliente*).
- **Selector de Custodia en Frontend**: Selector dinámico de área de custodia en `StoneViewer.jsx`, con herencia automática entre estados y badge histórico.
- **Tokens Criptográficos en Códigos QR (Anti-Enumeración / Anti-Falsificación)**:
  - Generación de `qr_token` vía HMAC-SHA256 en lotes y piedras.
  - Codificación física en URLs de códigos QR (`/piedra/{id}?token={qr_token}`).
  - Validación obligatoria de token en `GET /piedras/{id}/historial` y `POST /piedras/{id}/estado` para usuarios con rol `Operador`, bloqueando accesos por adivinación o predicción secuencial (`GSX-...`).
  - Acceso administrativo global para `Administrador` desde el dashboard.
- **Store Centralizado de Autenticación (Zustand)**: Creación de `frontend/src/store/useAuthStore.js` para manejo reactivo y centralizado de credenciales, roles y sincronización de sesión.
- **Suite de Pruebas Automatizadas**:
  - `backend/tests/test_ubicaciones.py`: pruebas para listado, autosembrado y permisos RBAC en ubicaciones.
  - `test_qr_token_protection` en `test_api.py`: verificación de bloqueo a operadores sin token o con token inválido y autorización a administradores. (18/18 pruebas aprobadas).
- **Scripts de Respaldo y Restauración en Caliente**:
  - `scripts/backup.ps1` y `scripts/backup.sh`: Respaldos en caliente de SQLite con API nativa, copia de fotografías WebP, cálculo de sumas de verificación SHA-256 en manifiesto, compresión ZIP/tar opcional y política de rotación automática (mantener los últimos N respaldos).
  - `scripts/restore.ps1` y `scripts/restore.sh`: Restauración interactiva con snapshot preventivo automático antes de sobrescribir y reconexión limpia de SQLAlchemy.
  - `backend/backup.py`: Utilidad nativa de hot backup de SQLite dentro del contenedor sin bloquear lecturas ni escrituras.
- **Protección Triple en `reset_db.py`**:
  - Bloqueo en entornos de producción (`ENVIRONMENT=production`).
  - Confirmación obligatoria interactiva (`DESTRUIR_DATOS`) o flag explícito `--force` en CI/scripts.
  - Respaldo de emergencia previo (`.pre_reset_<timestamp>.bak`) antes de ejecutar `drop_all()`.
  - Sembrado completo de usuario Administrador y de las 6 áreas de custodia iniciales.
- **Guía de Respaldos y Recuperación**: Creación de `BACKUP_AND_RECOVERY_GUIDE.md` con instrucciones detalladas, programación de tareas desatendidas (Windows Task Scheduler y Linux Cron) y pasos de recuperación ante desastres.
- **Soporte de Docker Compose para Producción**: Inclusión de `docker-compose.prod.yml` y unificación de `.env.example` en la raíz.

### Changed
- **Cliente API Frontend (DRY)**: Refactorización de `frontend/src/utils/api.js` para autorresolver endpoints relativos (`/lotes/`, `/procesos/`, `/ubicaciones/`) con prefijo `/api` o `VITE_API_URL`, inyección automática de cabeceras `Authorization: Bearer` y cierre de sesión sincronizado ante códigos 401.
- **Refactorización de Componentes de Frontend**:
  - `Navbar.jsx`: Eliminación de decodificación manual `atob()` de JWT; uso reactivo de `useAuthStore`.
  - `Login.jsx`, `Register.jsx`, `LoteViewer.jsx`, `StoneViewer.jsx`, `DynamicActorSelect.jsx`, `DashboardViewer.jsx`: Migración a `fetchAuth` con rutas relativas estandarizadas.
  - `App.jsx`: `ProtectedRoute` simplificado mediante `useAuthStore`.
- **Configuración de Caddy**: Adaptado para soportar tanto red local/LAN por HTTP (`CADDY_DOMAIN=:80`) como producción con certificados SSL automáticos.
- **Alembic**: Actualización de `backend/alembic/env.py` y `backend/alembic.ini` para detección precisa de metadata y evolución de esquemas en SQLite.

### Removed
- **Código Muerto `verify_device_code`**: Eliminada la función y dependencias en `backend/app/main.py` y su inyección de cabeceras `X-Device-Code` en el frontend.
- **Archivos Obsoletos y Redundantes**:
  - `frontend/tailwind.config.js`: Eliminado (Tailwind v4 utiliza `@theme` nativo en `src/index.css`).
  - `frontend/src/assets/`: Eliminados archivos no utilizados (`hero.png`, `react.svg`, `vite.svg`).
  - `frontend/README.md`: Eliminado boilerplate de Vite.
  - `backend/gemstone.db`: Eliminada base de datos local huérfana en favor de volúmenes Docker persistentes.

### Fixed
- **Sincronización de Base de Datos y Modelos**: Alineadas las columnas `cedula`, `telefono` y `email` en la tabla `personas` para resolver error 500 en inicio de sesión.
- **URL de Imágenes en Producción**: Corregida la concatenación de `VITE_API_URL` en `StoneViewer.jsx` para evitar rutas mal formadas (`"undefined/uploads/..."`).
- **Advertencias de Docker Compose**: Retirado el atributo obsoleto `version: '3.8'` de `docker-compose.yml`.
