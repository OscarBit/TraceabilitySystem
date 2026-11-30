# Reglas de Negocio y Modelo de Dominio — Tracker System

Este documento define el modelo de datos, las invariantes de dominio (`RN-01` a `RN-10`), los flujos operativos críticos y la hoja de ruta evolutiva del sistema **Tracker System** para la trazabilidad de esmeraldas y piedras preciosas.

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
    Persona ||--o{ HistorialEstadoPiedra : "tallador (tallador_id)"

    OrdenTrabajo ||--o{ Lote : "agrupa (orden_trabajo_id)"
    Lote ||--o{ Piedra : "contiene (lote_id)"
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
        int portador_id FK "nullable"
        int cantidad_piedras
        float peso_total_ct
        string tipo_piedra "default Esmeralda"
        enum calidad "Fina | Comercial_A | Comercial_B | Comercial_C"
        string estado_granel "default Recibido"
        datetime fecha_registro
        string qr_token "HMAC-SHA256 nullable"
        int is_active "1 activo | 0 anulado"
        text motivo_anulacion "nullable"
    }

    Piedra {
        string id PK "TRZ-YYYY-NNN-XXX"
        string lote_id FK
        enum estado_actual "Ingreso | Desbaste | Tallado | Entregado"
        string qr_token "HMAC-SHA256 nullable"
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

## 2. Catálogo de Reglas de Negocio e Invariantes (`RN-01` a `RN-10`)

| Código | Regla / Invariante | Implementación y Validación Exacta |
| :--- | :--- | :--- |
| **RN-01** | **Límites de peso y cantidad en `Lote`** | En creación (`LoteCreate`), `cantidad_piedras >= 1` y `peso_total_ct > 0`. Al registrar un estado con `peso_ct` en `POST /piedras/{id}/estado`, la suma del último `peso_ct` conocido de las demás piedras del lote más el `peso_ct` enviado **no puede superar** `lote.peso_total_ct` (HTTP `400`). |
| **RN-02** | **Conservación de peso en `Piedra`** | El peso de una piedra no puede aumentar artificialmente durante su procesamiento. En `POST /piedras/{id}/estado`, si `data.estado != EstadoPiedra.Ingreso` y `data.peso_ct` no es nulo, se compara contra el registro de `HistorialEstadoPiedra` con `estado_registrado == Ingreso`: si `data.peso_ct > ingreso_hist.peso_ct`, se rechaza con HTTP `400`. |
| **RN-03** | **Inmutabilidad de `HistorialEstadoPiedra` y bloqueo en `Entregado`** | Cada transición en `POST /piedras/{id}/estado` inserta una nueva fila en `HistorialEstadoPiedra` (modelo *append-only*). Si `piedra.estado_actual == EstadoPiedra.Entregado`: (1) no puede cambiar a otro estado (HTTP `403`); (2) no pueden modificarse `peso_ct`, `longitud_mm`, `ancho_mm` ni `profundo_mm` respecto al último historial (HTTP `403`, solo permite agregar notas); (3) `PATCH /piedras/{id}/plan_corte` rechaza cambios con HTTP `403`. |
| **RN-04** | **Herencia de `plan_corte` en `Desbaste`** | En `POST /piedras/{id}/estado`, si `data.estado == EstadoPiedra.Desbaste` y no se envía `data.plan_corte`, el backend consulta el registro de `Ingreso` en `HistorialEstadoPiedra` y hereda automáticamente su `plan_corte`. |
| **RN-05** | **Calidades `Fina` vs `Comercial_A/B/C` y prohibición de conversión** | Solo los lotes con `calidad == CalidadLote.Fina` generan registros individuales en `Piedra` (`{lote_id}-{i:03d}`) con su `qr_token` al crearse (`POST /lotes/`). Los lotes `Comercial_A`, `Comercial_B` y `Comercial_C` se gestionan a granel (`estado_granel`). En `PUT /lotes/{id}` (solo `Administrador`), se prohíbe convertir un lote entre `Fina` y cualquier `Comercial_*` (HTTP `400`). |
| **RN-06** | **`Portador` con cédula obligatoria y única** | En `PersonaCreate`, si `rol == RolPersona.Portador`, `cedula` es obligatoria y no puede estar en blanco. En `POST /personas/`, además se fuerza `tipo_documento = "CC"` y se valida que no exista otro `Portador` con la misma `cedula` (HTTP `400` si está duplicada). En `PUT /personas/{id}` (solo `Administrador`), la cédula de un `Portador` no puede quedar vacía (HTTP `422`). |
| **RN-07** | **Cierre de `OrdenTrabajo`** | En `PUT /ordenes/{id}/cerrar`: (1) la OT debe estar en estado `Abierta` (rechaza `Anulada` o `Entregada` con HTTP `400`); (2) se recalculan totales de lotes activos y se valida `quilates_entregados <= quilates_recibidos` y `piedras_entregadas <= piedras_recibidas` (HTTP `400`); (3) `identidad_verificada` debe ser `True` (HTTP `400`); (4) si el usuario no es `Administrador` y existen portadores autorizados en la OT o sus lotes activos, `responsable_entrega_id` debe pertenecer a ese conjunto (HTTP `403`); (5) `OrdenTrabajoCerrar.validate_breakdown` exige consistencia por categoría de tratamiento (piedras y quilates ambos `> 0` o ambos `0`) y que la suma del desglose no supere `piedras_entregadas` ni `quilates_entregados`; (6) fija `fecha_entrega` en UTC, `estado = Entregada` y actualiza `estado_granel = "Entregado"` en lotes activos. |
| **RN-08** | **Pre-facturación y `rucom` opcional por OT** | `rucom` es un campo opcional y propio de cada `OrdenTrabajo` (no global por cliente). `total_facturar` se calcula automáticamente como `round(quilates_entregados * valor_por_quilate, 2)` al cerrar la OT o al actualizar `valor_por_quilate` cuando ya existen `quilates_entregados`. Solo `Administrador` puede asignar/editar `valor_por_quilate` o `fecha_facturacion` (en cierre, `PUT /ordenes/{id}` o `PATCH /ordenes/{id}/facturacion`, HTTP `403` para otros roles). |
| **RN-09** | **Anulación con motivo obligatorio y recálculo** | `POST /lotes/{id}/anular` y `POST /ordenes/{id}/anular` requieren rol `Administrador` (HTTP `403`) y un campo `nota` no vacío (HTTP `422`). Anular un lote fija `is_active = 0`, guarda `motivo_anulacion` y ejecuta `recalculate_orden_totals(ot, db)` sumando únicamente lotes con `is_active == 1`. Anular una OT fija `estado = Anulada` y desactiva (`is_active = 0`) todos sus lotes asociados. Tanto OTs como lotes anulados quedan bloqueados para edición (`PUT` devuelve HTTP `400`). |
| **RN-10** | **Seguridad: JWT, 2FA TOTP y `qr_token` HMAC** | Todas las rutas protegidas requieren JWT Bearer (`HS256`, `exp` obligatorio, expiración `ACCESS_TOKEN_EXPIRE_MINUTES = 1440` min / 24h). El rol `Administrador` exige 2FA TOTP (`pyotp`): si no tiene `totp_secret`, `POST /auth/token` lo genera y responde HTTP `403` con `detail="2FA_SETUP_REQUIRED"` y header `X-Provisioning-URI`; si ya tiene secreto y falta código, responde `403` (`2FA_REQUIRED`); si es inválido, `401`. Para el rol `Operador`, `POST /piedras/{id}/estado` y `GET /piedras/{id}/historial` exigen `qr_token` / `token` válido verificado con `hmac.compare_digest` (HMAC-SHA256 sobre el `id` de la piedra, HTTP `403` si falta o es inválido). |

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

    R->>API: POST /lotes/ (LoteCreate)
    API->>API: Generar lote_id (TRZ-YYYY-NNN) y lote_qr = HMAC(lote_id)
    alt orden_trabajo_id enviado
        API->>DB: Consultar OrdenTrabajo
        alt OT no existe o estado != Abierta
            API-->>R: 404 / 400 Error de OT
        end
    else Sin orden_trabajo_id
        API->>DB: Crear nueva OrdenTrabajo (OT-YYYY-NNN, estado=Abierta)
    end
    API->>DB: Insertar Lote (estado_granel="Recibido", is_active=1)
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

### 3.4 Cierre de Orden de Trabajo, Verificación de Portador y Pre-facturación

```mermaid
sequenceDiagram
    actor U as Usuario (Admin / Operador)
    participant Schema as OrdenTrabajoCerrar
    participant API as FastAPI (/ordenes/{id}/cerrar)
    participant DB as SQLite

    U->>Schema: Validar payload (desglose tratamientos <= entregados)
    Schema-->>API: Payload válido
    API->>DB: Verificar OT existe y estado == Abierta
    API->>DB: recalculate_orden_totals(ot)
    alt quilates_entregados > recibidos o piedras_entregadas > recibidas
        API-->>U: 400 Supera totales recibidos (RN-07)
    end
    alt Envía valor_por_quilate o fecha_facturacion y rol != Administrador
        API-->>U: 403 Solo administradores asignan facturación (RN-08)
    end
    alt identidad_verificada == False
        API-->>U: 400 Debe confirmar cédula física del autorizado
    end
    alt rol != Administrador y portador no está en portadores_autorizados
        API-->>U: 403 Portador no autorizado (RN-07)
    end
    API->>DB: Fijar estado=Entregada, fecha_entrega=UTC, desglose y rucom
    opt valor_por_quilate != None
        API->>DB: total_facturar = round(quilates_entregados * valor_por_quilate, 2)
    end
    API->>DB: Lotes activos -> estado_granel = "Entregado"
    API-->>U: 200 OrdenTrabajoResponse
```

### 3.5 Anulación de Lote / Orden de Trabajo y Recálculo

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
| **1. Partición de piedras (*Splitting*)** | Relación estricta `1 Lote → N Piedras` fijas al ingreso (`Fina`), donde cada `Piedra` conserva un único `id` (`TRZ-YYYY-NNN-XXX`) hasta `Entregado`. No existe división de una piedra en múltiples hijas durante el desbaste/tallado. | Soportar *splitting* (`piedra_padre_id` en `Piedra` o tabla de derivación) para dividir una piedra madre en 2+ gemas hijas cuando presenta fracturas o inclusiones, conservando la suma de pesos (`sum(hijas) <= peso_padre`) y heredando el linaje QR. |
| **2. Alertas de rendimiento / merma** | Se valida únicamente el límite superior (`peso_actual <= peso_ingreso` y `sum <= peso_total_ct`). No existen alertas automáticas ni umbrales mínimos de rendimiento esperado por tipo de corte o calidad. | Incorporar cálculo automático de rendimiento (`(peso_entregado / peso_recibido) * 100`) y alertas configurables por merma anómala (ej. caída > X% entre `Desbaste` y `Tallado`, o por tallador/proceso). |
| **3. Base de cobro en pre-facturación** | El cobro se calcula exclusivamente sobre quilates entregados: `total_facturar = round(quilates_entregados * valor_por_quilate, 2)` (en COP). | Soportar modalidades de tarifa configurables por OT o cliente: cobro por **quilate entregado**, por **quilate recibido** (bruto), **tarifa fija** por piedra/lote o **escalas** según calidad (`Fina` vs `Comercial`). |
| **4. NIT / CC obligatorio para Cliente (DIAN)** | Solo el rol `Portador` exige `cedula` (`CC`) obligatoria y única. Para `Cliente`, `tipo_documento` y `cedula` son opcionales en `PersonaCreate`. | Exigir `tipo_documento` (`NIT`, `CC`, `CE`, `Pasaporte`) y número de identificación válido (con dígito de verificación para NIT) al crear/facturar clientes, como prerrequisito para facturación electrónica DIAN. |
| **5. Trazabilidad de tratamientos por piedra `Fina`** | El desglose de tratamientos (`aceite/resina no endurecida`, `resina endurecida`, `sin especificar`, `sin tratamiento`) se registra únicamente de forma agregada a nivel de `OrdenTrabajo` al momento del cierre. | Registrar el tratamiento aplicado **a nivel individual de cada `Piedra` `Fina`** (en `Piedra` o `HistorialEstadoPiedra`) para emitir certificados gemológicos individuales y conciliar automáticamente el desglose de la OT. |
