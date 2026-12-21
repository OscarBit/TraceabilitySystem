# Reglas de Negocio y Modelo de Dominio — Tracker System

Este documento define el modelo de datos, las invariantes de dominio (`RN-01` a `RN-15`), los flujos operativos críticos y la hoja de ruta evolutiva del sistema **Tracker System** para la trazabilidad de esmeraldas y piedras preciosas.

> **Fuente de verdad técnica**: [`backend/app/models.py`](../backend/app/models.py), [`backend/app/schemas/base.py`](../backend/app/schemas/base.py), [`backend/app/routers/`](../backend/app/routers/), [`backend/app/auth.py`](../backend/app/auth.py) y [`backend/app/utils/security.py`](../backend/app/utils/security.py).

---

## 1. Modelo Entidad-Relación (ERD)

```mermaid
erDiagram
    Persona ||--o{ OrdenTrabajo : "cliente (cliente_id)"
    Persona ||--o{ OrdenTrabajo : "recepcion (responsable_recepcion_id)"
    Persona ||--o{ OrdenTrabajo : "entrega/retiro (responsable_entrega_id)"
    Persona ||--o{ Lote : "cliente (cliente_id)"
    Persona ||--o{ Lote : "responsable (responsable_id)"
    Persona ||--o{ Lote : "portador (portador_id)"
    Persona ||--o{ EntregaLote : "portador (portador_id)"
    Persona ||--o{ EntregaLote : "responsable entrega (responsable_entrega_id)"
    Persona ||--o{ NotaLote : "autor (autor_id)"
    Persona ||--o{ HistorialEstadoPiedra : "tallador (tallador_id)"

    OrdenTrabajo ||--o{ Lote : "agrupa (orden_trabajo_id)"
    Lote ||--o{ Piedra : "contiene (lote_id)"
    Lote ||--o{ EntregaLote : "registra entregas (lote_id)"
    Lote ||--o{ NotaLote : "documenta notas (lote_id)"
    Lote ||--o{ RegistroRecorteLote : "audita recortes internos (lote_id)"
    EntregaLote |o--o{ NotaLote : "origina nota (entrega_id)"
    EntregaLote |o--o{ RegistroRecorteLote : "origina recorte (entrega_id)"
    Piedra ||--o{ Piedra : "origina recortes (piedra_padre_id)"
    Piedra ||--o{ RegistroRecorteLote : "madre del split (piedra_madre_id)"
    Piedra ||--o{ HistorialEstadoPiedra : "registra (piedra_id)"
    Proceso ||--o{ HistorialEstadoPiedra : "clasifica (proceso_id)"
    Ubicacion ||--o{ HistorialEstadoPiedra : "custodia (ubicacion_id)"

    Persona {
        int id PK
        string nombre
        enum rol "Cliente | Operador | Tallador | Administrador | Portador"
        string username UK "nullable"
        string email UK "nullable"
        string tipo_documento "nullable (CC para Portador)"
        string cedula "nullable"
        string telefono "nullable"
        string password_hash "nullable"
        string two_factor_code "nullable"
        string totp_secret "nullable (32 chars)"
    }

    OrdenTrabajo {
        string id PK "OT-YYYY-NNN"
        int cliente_id FK "nullable"
        int responsable_recepcion_id FK "nullable"
        int responsable_entrega_id FK "nullable"
        enum estado "Abierta | Entregada | Anulada"
        string rucom "nullable (propio de cada OT)"
        float quilates_recibidos
        int piedras_recibidas
        float quilates_entregados "nullable"
        int piedras_entregadas "nullable"
        int piedras_aceite_resina_no_endurecida "nullable"
        float quilates_aceite_resina_no_endurecida "nullable"
        int piedras_resina_endurecida "nullable"
        float quilates_resina_endurecida "nullable"
        int piedras_sin_especificar "nullable"
        float quilates_sin_especificar "nullable"
        int piedras_sin_tratamiento "nullable"
        float quilates_sin_tratamiento "nullable"
        float valor_por_quilate "nullable (COP)"
        float total_facturar "nullable (COP)"
        datetime fecha_recepcion
        datetime fecha_entrega "nullable"
        datetime fecha_facturacion "nullable"
        text notas_recepcion "nullable"
        text nota_proceso "nullable"
        text nota_figuras "nullable"
    }

    Lote {
        string id PK "TRZ-YYYY-NNN"
        string orden_trabajo_id FK "nullable"
        int cliente_id FK
        int responsable_id FK
        int portador_id FK "obligatorio en recepcion"
        int cantidad_piedras
        float peso_total_ct
        float quilates_entregados "default 0.0"
        int piedras_entregadas "default 0"
        float valor_por_quilate "nullable (COP)"
        float total_facturar "nullable (COP)"
        string foto_url "nullable (/uploads/*.webp)"
        text motivo_discrepancia "nullable"
        datetime fecha_entrega "nullable"
        string tipo_piedra "default Esmeralda"
        enum calidad "Fina | Comercial_A | Comercial_B | Comercial_C"
        enum modo_conteo "Especifico | Estimado"
        float peso_piedra_muestra_ct "nullable"
        enum estado_granel "Recibido | EnProceso | Entregado"
        datetime fecha_registro
        string qr_token "HMAC-SHA256 nullable"
        int is_active "1 activo | 0 anulado"
        text motivo_anulacion "nullable"
        bool aprovechamiento_recortes "default false"
        int piedras_recortes "default 0"
    }

    EntregaLote {
        int id PK
        string lote_id FK
        int portador_id FK
        int responsable_entrega_id FK
        int piedras_entregadas
        float quilates_entregados
        string foto_url "nullable (/uploads/*.webp)"
        text notas "nullable"
        bool identidad_verificada
        datetime fecha_entrega
    }

    NotaLote {
        int id PK
        string lote_id FK
        int autor_id FK
        int entrega_id FK "nullable"
        text contenido
        datetime fecha_creacion
        datetime fecha_actualizacion
    }

    Piedra {
        string id PK "TRZ-YYYY-NNN-XXX[R1..]"
        string lote_id FK
        string piedra_padre_id FK "nullable"
        enum estado_actual "Ingreso | Desbaste | Tallado | Entregado"
        string qr_token "HMAC-SHA256 nullable"
    }

    RegistroRecorteLote {
        int id PK
        string lote_id FK
        string piedra_madre_id FK "nullable"
        int entrega_id FK "nullable"
        int autor_id FK
        int cantidad_recortes
        float peso_recortes_ct "nullable"
        text nota "obligatoria"
        string foto_url "nullable (/uploads/*.webp)"
        datetime fecha_registro
    }

    HistorialEstadoPiedra {
        int id PK
        string piedra_id FK
        enum estado_registrado "Ingreso | Desbaste | Tallado | Entregado"
        float peso_ct "nullable"
        float longitud_mm "nullable"
        float ancho_mm "nullable"
        float profundo_mm "nullable"
        string plan_corte "nullable"
        int proceso_id FK "nullable"
        int ubicacion_id FK "nullable"
        int tallador_id FK "nullable"
        string foto_url "nullable (/uploads/*.webp)"
        text notas "nullable"
        datetime fecha_actualizacion
    }

    Proceso {
        int id PK
        string nombre
        text descripcion "nullable"
    }

    Ubicacion {
        int id PK
        string nombre
    }
```

---

## 2. Catálogo de Reglas de Negocio e Invariantes (`RN-01` a `RN-15`)

| Código | Regla / Invariante | Implementación y Validación Exacta |
| :--- | :--- | :--- |
| **RN-01** | **Límites de peso y cantidad en `Lote`** | En creación (`LoteCreate`), `cantidad_piedras >= 1` y `peso_total_ct > 0`. Al registrar un estado con `peso_ct` en `POST /piedras/{id}/estado`, la suma del último `peso_ct` conocido de las demás piedras del lote más el `peso_ct` enviado **no puede superar** `lote.peso_total_ct` (HTTP `400`). |
| **RN-02** | **Conservación de peso en `Piedra` (con tolerancia `+10%` por tratamiento)** | El peso de una piedra no puede aumentar artificialmente durante su procesamiento. En `POST /piedras/{id}/estado`, se prohíbe retroceder a `Ingreso` tras avanzar a otra fase (`HTTP 400`). Si `data.peso_ct` o `data.peso_post_tratamiento_ct` no son nulos: cuando la piedra **no** tiene tratamiento (`requiere_tratamiento = False`), deben cumplir `peso <= peso_anterior` (y `<= ingreso_hist.peso_ct`); cuando la piedra **sí** tiene tratamiento (`requiere_tratamiento = True`), se permite una variación positiva de hasta `+10%` respecto al peso anterior (`peso <= round(peso_anterior * 1.10, 4)`, e igual margen respecto a `ingreso_hist.peso_ct`) para absorber la masa del aceite o resina (`HTTP 400` si excede). |
| **RN-03** | **Inmutabilidad de `HistorialEstadoPiedra` y bloqueo en `Entregado`** | Cada transición en `POST /piedras/{id}/estado` inserta una nueva fila en `HistorialEstadoPiedra` (modelo *append-only*). Si `piedra.estado_actual == EstadoPiedra.Entregado`: (1) no puede cambiar a otro estado (HTTP `403`); (2) no pueden modificarse `peso_ct`, `longitud_mm`, `ancho_mm` ni `profundo_mm` respecto al último historial (HTTP `403`, solo permite agregar notas); (3) `PATCH /piedras/{id}/plan_corte` rechaza cambios con HTTP `403`. |
| **RN-04** | **Herencia de `plan_corte` en `Desbaste`** | En `POST /piedras/{id}/estado`, si `data.estado == EstadoPiedra.Desbaste` y no se envía `data.plan_corte`, el backend consulta el registro de `Ingreso` en `HistorialEstadoPiedra` y hereda automáticamente su `plan_corte`. |
| **RN-05** | **Calidades `Fina` vs `Comercial_A/B/C` y prohibición de conversión** | Solo los lotes con `calidad == CalidadLote.Fina` generan registros individuales en `Piedra` (`{lote_id}-{i:03d}`) con su `qr_token` al crearse (`POST /lotes/`). Los lotes `Comercial_A`, `Comercial_B` y `Comercial_C` se gestionan a granel (`estado_granel`: `Recibido` \| `EnProceso` \| `Entregado`). Tanto los lotes `Comercial_*` como los `Fina` soportan entregas parciales acumulativas (`RN-11`); al crear el lote (`LoteCreate`) son obligatorios `responsable_id` y `portador_id` (`RolPersona.Portador` con cédula). En `PUT /lotes/{id}` (solo `Administrador`), se prohíbe convertir un lote entre `Fina` y cualquier `Comercial_*` (HTTP `400`). |
| **RN-06** | **`Portador` con cédula obligatoria y única** | En `PersonaCreate`, si `rol == RolPersona.Portador`, `cedula` es obligatoria y no puede estar en blanco. En `POST /personas/`, además se fuerza `tipo_documento = "CC"` y se valida que no exista otro `Portador` con la misma `cedula` (HTTP `400` si está duplicada). En `PUT /personas/{id}` (solo `Administrador`), la cédula de un `Portador` no puede quedar vacía (HTTP `422`). |
| **RN-07** | **Cierre desacoplado de `OrdenTrabajo`** | En `PUT /ordenes/{id}/cerrar` (restringido a `Administrador` y `Operador`, HTTP `403` para otros): (1) la OT debe estar en estado `Abierta` (rechaza `Anulada` o `Entregada` con HTTP `400`); (2) **todos los lotes activos** de la OT deben estar en estado `Entregado` (HTTP `400` si algún lote activo permanece en `Recibido` o `EnProceso`); (3) `quilates_entregados` y `piedras_entregadas` de la OT se derivan automáticamente sumando los lotes activos entregados tanto en entregas parciales/en curso (`recalculate_orden_totals` y serialización de OT) como al cierre (`quilates_entregados <= quilates_recibidos`, validación **por lote**: solo lotes con `Estimado` o `aprovechamiento_recortes` permiten superar `cantidad_piedras`, y en `Fina` hasta `len(lote.piedras)`, manteniendo siempre `quilates_entregados <= peso_total_ct`, HTTP `400`); (4) `identidad_verificada` debe ser `True` (HTTP `400`); (5) si el usuario no es `Administrador` y existen portadores autorizados en la OT o sus lotes activos, `responsable_entrega_id` debe pertenecer a ese conjunto (HTTP `403`); (6) `OrdenTrabajoCerrar.validate_breakdown` exige consistencia por categoría de tratamiento (piedras y quilates ambos `> 0` o ambos `0`) y que la suma del desglose no supere `piedras_entregadas` ni `quilates_entregados`; (7) fija `fecha_entrega` en UTC y `estado = Entregada`. |
| **RN-08** | **Pre-facturación por ítem (`Lote`) y `rucom` opcional por OT** | `rucom` es un campo opcional y propio de cada `OrdenTrabajo` (no global por cliente). La tarifa `valor_por_quilate` se asigna **por lote** (opcional en `POST /lotes/` o `PATCH /lotes/{id}/estado`, exclusivamente por `Administrador`; HTTP `403` para otros roles). Cada lote calcula `lote.total_facturar = round(lote.quilates_entregados * lote.valor_por_quilate, 2)` en COP. El total de la OT (`ot.total_facturar`) se calcula como la **suma de `total_facturar` de sus lotes activos** (facturación desglosada por ítem). Solo `Administrador` puede asignar o editar `valor_por_quilate` o `fecha_facturacion` (`PUT /ordenes/{id}`, `PATCH /ordenes/{id}/facturacion`, `POST /lotes/`, `PATCH /lotes/{id}/estado`, HTTP `403` para otros roles). **Documento Contable (`Detalles Facturación`):** muestra `Valor por quilate` de toda la orden en el resumen/CSV (tarifa del lote único cuando hay 1 lote activo o cociente `total_facturar / quilates_entregados` cuando hay entregas valorizadas), mostrando una **nota de aproximado** cuando el cálculo no es exacto (`round(valor_ct, 2) * quilates_entregados != total_facturar` o existen lotes entregados sin tarifa); en OTs multilote conserva además el desglose por lote al final del documento, sin incluir códigos QR de lotes en la impresión contable. |
| **RN-09** | **Anulación con motivo obligatorio y recálculo** | `POST /lotes/{id}/anular` y `POST /ordenes/{id}/anular` requieren rol `Administrador` (HTTP `403`) y un campo `nota` no vacío (HTTP `422`). Anular un lote fija `is_active = 0`, guarda `motivo_anulacion` y ejecuta `recalculate_orden_totals(ot, db)` sumando únicamente lotes con `is_active == 1`. Anular una OT fija `estado = Anulada` y desactiva (`is_active = 0`) todos sus lotes asociados. Tanto OTs como lotes anulados quedan bloqueados para edición (`PUT` devuelve HTTP `400`). |
| **RN-10** | **Seguridad: JWT, 2FA TOTP y `qr_token` HMAC** | Todas las rutas protegidas requieren JWT Bearer (`HS256`, `exp` obligatorio, expiración `ACCESS_TOKEN_EXPIRE_MINUTES = 1440` min / 24h). El rol `Administrador` exige 2FA TOTP (`pyotp`): si no tiene `totp_secret`, `POST /auth/token` lo genera y responde HTTP `403` con `detail="2FA_SETUP_REQUIRED"` y header `X-Provisioning-URI`; si ya tiene secreto y falta código, responde `403` (`2FA_REQUIRED`); si es inválido, `401`. Para los roles `Operador` y `Tallador`, `POST /piedras/{id}/estado`, `POST /piedras/{id}/split`, `GET /piedras/{id}/historial` y `GET /piedras/{id}/detalle` exigen `qr_token` / `token` válido verificado con `hmac.compare_digest` (HMAC-SHA256 sobre el `id` de la piedra, HTTP `403` si falta o es inválido). `GET /lotes/{id}/piedras-qr` está habilitado para `Administrador` y `Operador` (`403` otros roles). |
| **RN-11** | **Entregas parciales por lote, cierre anticipado y Acta Recibido a Satisfacción** | `POST /lotes/{id}/entregas` (restringido a `Administrador` y `Operador`) permite registrar entregas parciales o totales tanto en lotes `Comercial_*` como `Fina` (`piedra_ids` sin duplicados ni piedras ya entregadas y `len(piedra_ids) == piedras_entregadas`). Exige `identidad_verificada == True`, `portador_id` autorizado (salvo `Administrador`) y acumulado de quilates `<= peso_total_ct`. En `Fina`, auto-cierra únicamente al alcanzar `len(lote.piedras)` (incluidos recortes). En `Comercial_*`, si tiene `Estimado` o `aprovechamiento_recortes`, **nunca** auto-cierra por conteo (requiere `cerrar_lote == True`). Si se cierra con menos piedras que las esperadas (en `Especifico` o `Fina`), exige `motivo_discrepancia` no vacío (HTTP `422`). Cada entrega genera un registro `EntregaLote` apto para imprimir el Acta **Recibido a Satisfacción** (sin firma digital en pantalla, **sin** valores financieros y **sin** notas/fotos internas de recortes). |
| **RN-12** | **Notas editables en `EnProceso`, foto WebP opcional en lote y última nota** | Un `Lote` acepta `foto_url` (WebP vía `/upload/`) opcional en recepción o en cualquier estado no anulado. Las notas de proceso (`POST /lotes/{id}/notas` y `PUT /lotes/{id}/notas/{nota_id}`) son editables únicamente mientras el lote está en `Recibido` o `EnProceso` y la nota no pertenece a una entrega (`entrega_id is None`); las notas generadas por una entrega (`EntregaLote`) son inmutables. Tanto `LoteDetailResponse` como `OrdenLoteSummary` exponen `ultima_nota`, priorizando la nota más reciente (la de la última entrega si ya hubo entregas). |
| **RN-13** | **Ingreso a granel por conteo estimado (`Estimado`)** | Exclusivo para lotes a granel (`Comercial_A/B/C`; HTTP `422` en `Fina`). En `LoteCreate`, con `modo_conteo == Estimado`, se exige `0 < peso_piedra_muestra_ct <= peso_total_ct` y el backend calcula `cantidad_piedras = max(1, floor(peso_total_ct / peso_piedra_muestra_ct))`. `modo_conteo` es inmutable tras la creación. En `POST /lotes/{id}/entregas` y `PATCH /lotes/{id}/estado`, los lotes `Estimado` permiten entregar más o menos piedras que la estimación, requieren cierre manual (`cerrar_lote == True`) y no exigen `motivo_discrepancia`, manteniendo siempre `quilates_entregados <= peso_total_ct`. En `PUT /ordenes/{id}/cerrar`, si la OT incluye lotes activos `Estimado`, `piedras_entregadas` puede superar `piedras_recibidas` manteniendo `quilates_entregados <= quilates_recibidos`. |
| **RN-14** | **Aprovechamiento de Recortes (*Splitting* en `Fina` y entregas extra en `Comercial`)** | **(1) `Fina` (`POST /piedras/{id}/split`):** La piedra madre conserva su código original con peso reducido post-corte y los recortes nacen como nuevos registros `Piedra` (`{madre_id}R1`, `R2`, ..., o recursivo `...R1R1` sin guion antes de `R`) con `piedra_padre_id` y `qr_token` HMAC-SHA256 propio; se exige `peso_post_corte + sum(recortes) <= peso_pre_corte` (`HTTP 400`), `madre != Entregado` (`403`), lote activo no entregado y nota obligatoria (`422`), activando `lote.aprovechamiento_recortes = True`. **(2) `Comercial_*`:** Puede activarse en proceso (`POST /lotes/{id}/recortes`, por `Administrador`/`Operador`/`Tallador`) o directamente en entrega (`POST /lotes/{id}/entregas`, por `Administrador`/`Operador`), permitiendo superar `cantidad_piedras` mientras `quilates_entregados <= peso_total_ct` y evitando el auto-cierre prematuro en entregas parciales. **(3) Evidencia interna aislada:** La nota obligatoria y la foto WebP opcional (`/uploads/*.webp`) se almacenan en `RegistroRecorteLote` (`none` para `Cliente`/`Portador`) y permanecen **ocultas del Acta impresa** `"Recibido a Satisfacción"`. |
| **RN-15** | **Reversión y edición directa de estado en `Piedra` por `Administrador` (`CR-2026-015`)** | Exclusivo de `Administrador` (`HTTP 403` para otros roles). Bloqueado si `piedra.estado_actual == Entregado` (`403`), si `lote.is_active == 0` o `lote.estado_granel == "Entregado"` (`400`), o si la OT asociada tiene `estado != Abierta` (`400`). `POST /piedras/{id}/revertir` exige `estado_destino < estado_actual`, elimina las filas de `HistorialEstadoPiedra` posteriores a `estado_destino` y actualiza `piedra.estado_actual = estado_destino`. `PUT /piedras/{id}/estado` exige `data.estado == piedra.estado_actual`, sobrescribe directamente el registro actual de `HistorialEstadoPiedra` (medidas, `peso_ct`, `foto_url`, `notas`, `proceso_id`, `ubicacion_id`, `tallador_id`, `plan_corte`), valida siempre `RN-01` (`suma_lote <= lote.peso_total_ct`) y, si el estado no es `Ingreso`, mantiene `peso_ct <= peso_fase_anterior` (en `Ingreso` recalibra el peso inicial). |

---

## 3. Flujos Operativos (Diagramas de Secuencia)

### 3.1 Autenticación y 2FA TOTP (`Administrador` vs `Operador`)

```mermaid
sequenceDiagram
    actor U as Usuario
    participant API as FastAPI (/auth/token)
    participant DB as SQLite (Persona)
    participant TOTP as pyotp

    U->>API: POST /auth/token (username, password, [two_factor_code])
    API->>DB: Buscar Persona por username
    alt Usuario no existe o password_hash inválido
        API-->>U: 401 Usuario o contraseña incorrectos
    else Credenciales válidas
        alt rol == "Administrador"
            alt totp_secret es NULL (Primer ingreso)
                API->>TOTP: random_base32() + provisioning_uri
                API->>DB: Guardar totp_secret
                API-->>U: 403 2FA_SETUP_REQUIRED + Header X-Provisioning-URI
            else totp_secret existe y falta two_factor_code
                API-->>U: 403 2FA_REQUIRED
            else two_factor_code presente
                API->>TOTP: totp.verify(two_factor_code)
                alt Código inválido
                    API-->>U: 401 Código 2FA incorrecto
                else Código válido
                    API-->>U: 200 access_token (JWT 24h) + user
                end
            end
        else rol != "Administrador" (ej. Operador)
            API-->>U: 200 access_token (JWT 24h) + user
        end
    end
```

### 3.2 Recepción de OT, Creación de Lote (`Fina` / `Comercial`) y Generación de QRs

```mermaid
sequenceDiagram
    actor R as Receptor (Admin/Operador)
    participant API as FastAPI (/lotes)
    participant SEC as security.py (HMAC)
    participant DB as SQLite

    R->>API: POST /lotes/ (LoteCreate: responsable_id, portador_id, [valor_por_quilate, foto_url])
    alt valor_por_quilate enviado y rol != Administrador
        API-->>R: 403 Solo Administrador asigna tarifa (RN-08)
    end
    API->>DB: Validar portador_id (rol=Portador con cedula)
    API->>API: Generar lote_id (TRZ-YYYY-NNN) y lote_qr = HMAC(lote_id)
    alt orden_trabajo_id enviado
        API->>DB: Consultar OrdenTrabajo
        alt OT no existe o estado != Abierta
            API-->>R: 404 / 400 Error de OT
        end
    else Sin orden_trabajo_id
        API->>DB: Crear nueva OrdenTrabajo (OT-YYYY-NNN, estado=Abierta)
    end
    API->>DB: Insertar Lote (estado_granel="Recibido", is_active=1, portador_id)
    API->>DB: recalculate_orden_totals(ot)
    alt calidad == Fina
        loop i = 1 .. cantidad_piedras
            API->>SEC: generate_qr_token("TRZ-YYYY-NNN-XXX")
            API->>DB: Insertar Piedra (estado_actual=Ingreso, qr_token)
        end
    else calidad == Comercial_A / B / C
        Note over API,DB: No se crean registros en Piedra (manejo a granel)
    end
    API-->>R: 200 LoteResponse (id, qr_token, orden_trabajo_id, piedras_generadas[])
```

### 3.3 Trazabilidad de Piedra (`Ingreso` → `Desbaste` → `Tallado` → `Entregado`)

```mermaid
sequenceDiagram
    actor Op as Operador / Administrador
    participant API as FastAPI (/piedras/{id}/estado)
    participant SEC as security.py (HMAC)
    participant DB as SQLite

    Op->>API: POST /piedras/{id}/estado (PiedraEstadoUpdate)
    API->>DB: Buscar Piedra
    alt rol == Operador y piedra.qr_token existe
        API->>SEC: verify_qr_token(piedra.id, data.qr_token)
        alt Token ausente o inválido
            API-->>Op: 403 Token QR no válido o ausente
        end
    end
    alt piedra.estado_actual == Entregado
        alt data.estado != Entregado o cambian medidas físicas
            API-->>Op: 403 Bloqueado (solo se permiten notas)
        end
    end
    opt data.peso_ct != None
        alt data.estado != Ingreso y data.peso_ct > peso_ingreso
            API-->>Op: 400 Conservación de peso violada (RN-02)
        end
        API->>DB: Sumar últimos pesos de otras piedras del Lote
        alt suma_otros + data.peso_ct > lote.peso_total_ct
            API-->>Op: 400 Límite de peso del Lote excedido (RN-01)
        end
    end
    opt data.estado == Desbaste y plan_corte vacío
        API->>DB: Heredar plan_corte desde estado Ingreso (RN-04)
    end
    API->>DB: Actualizar piedra.estado_actual + Insertar HistorialEstadoPiedra
    API-->>Op: 200 HistorialEstadoResponse
```

### 3.4 Entregas Parciales por Lote, Cierre Anticipado y Acta Recibido a Satisfacción

```mermaid
sequenceDiagram
    actor U as Usuario (Admin / Operador)
    participant API as FastAPI (/lotes/{id}/entregas)
    participant DB as SQLite (Lote, EntregaLote, NotaLote, Piedra)
    participant Print as Vista Imprimible (Acta)

    U->>API: POST /lotes/{id}/entregas (piedras, quilates, portador_id, identidad_verificada, [piedra_ids, cerrar_lote, motivo_discrepancia, notas, foto_url])
    API->>DB: Verificar Lote activo y estado != Entregado
    alt identidad_verificada == False
        API-->>U: 400 Debe confirmar cédula física (RN-11)
    end
    alt rol != Administrador y portador_id != lote.portador_id
        API-->>U: 403 Portador no autorizado
    end
    alt acumulado > cantidad_piedras o acumulado_ct > peso_total_ct
        API-->>U: 400 Supera límites del lote (RN-11)
    end
    API->>DB: Insertar EntregaLote + NotaLote (si notas)
    opt calidad == Fina y piedra_ids presente
        API->>DB: Transicionar piedras a Entregado (HistorialEstadoPiedra)
    end
    alt acumulado_piedras == cantidad_piedras
        API->>DB: lote.estado_granel = Entregado, fecha_entrega = UTC
    else acumulado_piedras < cantidad_piedras
        alt cerrar_lote == True
            alt motivo_discrepancia vacío
                API-->>U: 422 Motivo de discrepancia obligatorio (RN-11)
            else motivo_discrepancia presente
                API->>DB: lote.estado_granel = Entregado, motivo_discrepancia, fecha_entrega = UTC
            end
        else cerrar_lote == False
            API->>DB: lote.estado_granel = EnProceso
        end
    end
    API->>DB: Recalcular lote.total_facturar y totales de OT
    API-->>U: 200 EntregaLoteResponse + Lote actualizado
    U->>Print: Imprimir Acta "Recibido a Satisfacción" (sin valores financieros)
```

### 3.5 Cierre Desacoplado de Orden de Trabajo y Pre-facturación por Ítem

```mermaid
sequenceDiagram
    actor U as Usuario (Admin / Operador)
    participant Schema as OrdenTrabajoCerrar
    participant API as FastAPI (/ordenes/{id}/cerrar)
    participant DB as SQLite

    U->>Schema: Validar payload (desglose tratamientos <= entregados derivados)
    Schema-->>API: Payload válido
    API->>DB: Verificar OT existe y estado == Abierta
    API->>DB: Verificar todos los lotes activos en estado == Entregado
    alt Algún lote activo != Entregado
        API-->>U: 400 Todos los lotes activos deben estar Entregados (RN-07)
    end
    API->>DB: Derivar quilates_entregados y piedras_entregadas desde lotes activos
    alt Envía valor_por_quilate o fecha_facturacion y rol != Administrador
        API-->>U: 403 Solo administradores asignan facturación (RN-08)
    end
    alt identidad_verificada == False
        API-->>U: 400 Debe confirmar cédula física del autorizado
    end
    alt rol != Administrador y portador no está en portadores_autorizados
        API-->>U: 403 Portador no autorizado (RN-07)
    end
    API->>DB: Calcular ot.total_facturar = sum(lote.total_facturar activos)
    API->>DB: Fijar estado=Entregada, fecha_entrega=UTC, desglose y rucom
    API-->>U: 200 OrdenTrabajoResponse
```

### 3.6 Anulación de Lote / Orden de Trabajo y Recálculo

```mermaid
flowchart TD
    A[Administrador solicita Anulación] --> B{¿Rol == Administrador?}
    B -- No --> ERR1[HTTP 403 Acceso denegado]
    B -- Sí --> C{¿Motivo/nota no vacío?}
    C -- No --> ERR2[HTTP 422 Motivo obligatorio]
    C -- Sí --> D{¿Tipo de entidad?}
    D -- Lote --> E[lote.is_active = 0<br/>lote.motivo_anulacion = nota]
    E --> F[recalculate_orden_totals en OT padre<br/>Suma solo lotes con is_active == 1]
    F --> G[Commit y respuesta 200]
    D -- OrdenTrabajo --> H[ot.estado = Anulada]
    H --> I[Todos los lotes de la OT:<br/>is_active = 0, motivo_anulacion = nota]
    I --> G
```

---

## 4. Supuestos Actuales vs. Evolución Futura del Negocio Esmeraldero

| Eje de Negocio | Supuesto Actual en el Sistema | Evolución Futura Requerida |
| :--- | :--- | :--- |
| **1. Partición de piedras (*Splitting*)** | Implementado en `ADR-009` (`RN-14`): `Piedra.piedra_padre_id`, códigos sin guion (`...001R1`, `...001R1R1`), conservación `post_corte + sum(recortes) <= pre_corte`, QR HMAC propio y `RegistroRecorteLote` interno. | Consolidar reportes gerenciales históricos de rendimiento madre vs. recortes por lote/tallador. |
| **2. Alertas de rendimiento / merma** | Se valida únicamente el límite superior (`peso_actual <= peso_ingreso` y `sum <= peso_total_ct`). No existen alertas automáticas ni umbrales mínimos de rendimiento esperado por tipo de corte o calidad. | Incorporar cálculo automático de rendimiento (`(peso_entregado / peso_recibido) * 100`) y alertas configurables por merma anómala (ej. caída > X% entre `Desbaste` y `Tallado`, o por tallador/proceso). |
| **3. Base de cobro en pre-facturación** | El cobro se calcula exclusivamente sobre quilates entregados: `total_facturar = round(quilates_entregados * valor_por_quilate, 2)` (en COP). | Soportar modalidades de tarifa configurables por OT o cliente: cobro por **quilate entregado**, por **quilate recibido** (bruto), **tarifa fija** por piedra/lote o **escalas** según calidad (`Fina` vs `Comercial`). |
| **4. NIT / CC obligatorio para Cliente (DIAN)** | Solo el rol `Portador` exige `cedula` (`CC`) obligatoria y única. Para `Cliente`, `tipo_documento` y `cedula` son opcionales en `PersonaCreate`. | Exigir `tipo_documento` (`NIT`, `CC`, `CE`, `Pasaporte`) y número de identificación válido (con dígito de verificación para NIT) al crear/facturar clientes, como prerrequisito para facturación electrónica DIAN. |
| **5. Trazabilidad de tratamientos por piedra `Fina`** | El desglose de tratamientos (`aceite/resina no endurecida`, `resina endurecida`, `sin especificar`, `sin tratamiento`) se registra únicamente de forma agregada a nivel de `OrdenTrabajo` al momento del cierre. | Registrar el tratamiento aplicado **a nivel individual de cada `Piedra` `Fina`** (en `Piedra` o `HistorialEstadoPiedra`) para emitir certificados gemológicos individuales y conciliar automáticamente el desglose de la OT. |
