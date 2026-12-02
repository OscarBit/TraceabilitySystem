# Metodología de Desarrollo, Gobernanza y Arquitectura para Proyectos Asistidos por AI

> Este documento reúne la metodología de ingeniería, el flujo de requerimientos, el sistema de reglas de negocio, la estructura documental, el modelo de roles (incluyendo el **Rol Crítico Senior**) y los archivos base necesarios para replicar este sistema de trabajo en cualquier proyecto de desarrollo.

---

## 1. Visión General y Pilares Metodológicos

La metodología combina cuatro disciplinas complementarias para lograr velocidad de desarrollo con agentes AI sin sacrificar rigor arquitectónico, seguridad ni integridad del dominio:

1. **Extreme Programming (XP) + TDD Estricto:**
   - Valores: Comunicación, Simplicidad, Feedback, Coraje y Respeto.
   - Ciclo **Red → Green → Refactor**: todo cambio funcional o corrección parte de un test que falla (`pytest`, `vitest`) antes de escribir código de producción.
2. **Spec-Driven Development (SDD) & Design by Contract (DbC):**
   - Ninguna funcionalidad se codifica sin una especificación previa de entradas, salidas, invariantes y criterios de aceptación.
   - Los contratos se refuerzan mediante tipado estricto (Pydantic, PEP 484/`mypy`, constraints SQLAlchemy, validación de esquemas).
3. **Context Engineering (Memoria y Gobernanza Viva):**
   - El conocimiento del proyecto no vive solo en el chat: se persiste en `AGENTS.md`, `MEMORY.md`, `docs/BUSINESS_RULES.md`, `docs/adr/` y `.agent/rules/`.
4. **Blindaje de Dominio y Seguridad por Diseño (Pre-Task Gates & Drift Check):**
   - Antes de tocar código se verifican estándares de seguridad por capa (OWASP, CIS Docker, Vite Security) y se ejecutan pruebas automáticas de invariantes y cobertura de permisos (`test_business_invariants.py`).

---

## 2. Estructura de Archivos Necesarios para Replicar la Metodología

Para implementar esta metodología en un nuevo repositorio, se recomienda crear la siguiente estructura base desde el inicio del proyecto:

```text
mi-proyecto/
├── AGENTS.md                              # Constitución del proyecto para agentes AI y equipo
├── MEMORY.md                              # Memoria viva (estado actual, hitos, próximos pasos)
├── CHANGELOG.md                           # Registro cronológico de cambios por versión/CR
├── README.md                              # Guía de arranque rápido y arquitectura general
├── .agent/
│   └── rules/
│       └── business-rules.md              # Reglas cortas y obligatorias siempre cargadas en contexto
├── docs/
│   ├── DEVELOPMENT_METHODOLOGY.md         # Este documento (playbook metodológico)
│   ├── BUSINESS_RULES.md                  # Catálogo canónico de dominio, ERD e invariantes (RN-XX)
│   ├── ENTITY_FIELD_ACCESS.md             # Espejo legible de la matriz RBAC por campo
│   ├── CHANGE_REQUEST_TEMPLATE.md         # Plantilla mini-ADR para traducir solicitudes (CR)
│   └── adr/
│       ├── README.md                      # Índice de Architecture Decision Records
│       └── ADR-001-stack-y-persistencia.md
├── backend/
│   ├── app/
│   │   └── config/
│   │       └── entity_field_access.yaml   # Fuente de verdad viva para RBAC por campo y never_expose
│   └── tests/
│       └── test_business_invariants.py    # Drift Check (modelos vs YAML) + tests de invariantes RN-XX
└── .github/
    └── workflows/
        └── ci.yml                         # Harness CI: pip-audit, npm audit, lint, pytest, vitest, docker
```

### ¿Qué función cumple cada archivo?

| Archivo | Propósito | Frecuencia de actualización |
| :--- | :--- | :--- |
| `AGENTS.md` | Define persona técnica, metodología (XP/TDD/DbC), gates de seguridad por tecnología, reglas de negocio resumidas y Change Gate. | Al cambiar stack, reglas globales o gobernanza. |
| `.agent/rules/business-rules.md` | Reglas de dominio inviolables y prohibiciones de seguridad en formato compacto para inyección automática al agente. | Cada vez que nace o cambia una `RN-XX`. |
| `MEMORY.md` | Estado actual del sistema, hitos recientes (`CR-YYYY-NNN` / `ADR-NNN`) y objetivos activos. Evita que el agente pierda contexto entre sesiones. | Al cerrar cada CR o hito relevante. |
| `docs/BUSINESS_RULES.md` | Fuente documental canónica: ERD en Mermaid, definición formal de `RN-01..RN-NN`, flujos de proceso y supuestos de evolución. | Con cada nueva entidad, flujo o `RN-XX`. |
| `docs/CHANGE_REQUEST_TEMPLATE.md` | Plantilla estándar para traducir cualquier petición de cambio a un mini-ADR antes de escribir código. | Estable (solo si evoluciona el proceso). |
| `docs/adr/README.md` + `ADR-NNN-*.md` | Registro histórico de decisiones estructurales (por qué se eligió X sobre Y, consecuencias y riesgos). | En cambios estructurales o de arquitectura. |
| `backend/app/config/entity_field_access.yaml` | Matriz viva por entidad, campo y rol (`rw`, `r`, `none`) + lista `never_expose` (hashes, secretos). | Cada vez que se añade/modifica un campo o schema. |
| `docs/ENTITY_FIELD_ACCESS.md` | Documentación legible para humanos sincronizada con el YAML. | Junto con `entity_field_access.yaml`. |
| `backend/tests/test_business_invariants.py` | Pruebas automatizadas que impiden *drift* entre modelos/schemas y YAML, y validan todas las `RN-XX`. | En cada CR que toque modelos, RBAC o `RN-XX`. |
| `.github/workflows/ci.yml` | Verifica `pip-audit`, `npm audit`, linter, `pytest`, `vitest`, build y `docker-compose` en cada PR/push. | Al añadir servicios o checks de calidad. |

---

## 3. Flujos Separados de Requerimientos (Change Gate vs. Consulta)

No toda interacción del usuario debe activar burocracia documental. La metodología separa estrictamente **consultas** de **cambios seguros** y **cambios estructurales/destructivos**:

```mermaid
flowchart TD
    U["Solicitud del Usuario"] --> Q{"¿Es solo consulta,\npregunta o explicación?"}
    Q -- "Sí (Ruta A)" --> R1["Responder directamente\n(Sin CR, sin editar docs)"]
    Q -- "No: pide añadir, corregir\no modificar (Change Gate)" --> CR["Traducir a Change Request\n(docs/CHANGE_REQUEST_TEMPLATE.md)"]
    CR --> D{"¿Es cambio destructivo\no estructural?"}
    D -- "Sí (Ruta C):\nElimina campo/entidad/endpoint\no altera/elimina RN-XX" --> GRILL["BLOQUEO OBLIGATORIO:\nEjecutar /grill-me con el usuario\npara resolver diseño y migración"]
    GRILL --> ADR["Crear/Actualizar ADR formal\n(docs/adr/ADR-NNN-*.md)"]
    ADR --> CRIT
    D -- "No (Ruta B):\nCambio menor o feature\ncompatible con RN-XX" --> CRIT["Revisión del Rol Crítico Sr.\n(State-of-the-Art Gate)"]
    CRIT -- "Rechazado / Observaciones" --> CR
    CRIT -- "Aprobado" --> TDD["Ciclo XP: TDD\nRed -> Green -> Refactor"]
    TDD --> VERIFY["Verificar Invariantes + Seguridad\n(pytest, vitest, audits, drift check)"]
    VERIFY --> CLOSE["Cierre Obligatorio:\nActualizar docs, MEMORY.md,\nCHANGELOG.md y commit convencional"]
```

### Detalle de las 3 Rutas

#### Ruta A — Consultas y Explicaciones
- **Disparador:** Preguntas sobre cómo funciona un endpoint, qué significa una regla, cómo desplegar, o auditorías de lectura.
- **Comportamiento:** Se responde directamente con precisión técnica. **No** se redacta un CR ni se exige actualizar `MEMORY.md` o `CHANGELOG.md`.

#### Ruta B — Cambios Menores o Nuevas Funcionalidades Compatibles
- **Disparador:** Ajustes visuales, nuevas vistas o endpoints que no rompen contratos ni eliminan datos/reglas existentes.
- **Flujo:**
  1. Traducir la petición a un **CR (`CR-YYYY-NNN`)** usando `docs/CHANGE_REQUEST_TEMPLATE.md` (Contexto, Alcance In/Out, Impacto en `RN-XX`, Impacto en `entity_field_access.yaml`, Decisión Técnica y Criterios TDD).
  2. Pasar la validación del **Rol Crítico Sr.**
  3. Escribir test que falla (**Red**), implementar lo mínimo limpio (**Green**), refactorizar (**Refactor**).
  4. Ejecutar suite completa + auditorías + cierre documental y commit convencional.

#### Ruta C — Cambios Estructurales o Destructivos (Bloqueo `/grill-me`)
- **Disparador:** Eliminar una columna, campo, entidad o endpoint; cambiar tipos de datos incompatibles; modificar o eliminar una regla `RN-XX`; alterar autenticación o RBAC.
- **Comportamiento:** **Está prohibido asumir o empezar a codificar.** El agente debe detenerse y conducir una entrevista de arquitectura (`/grill-me`) con el usuario para acordar migración de datos, retrocompatibilidad, impacto contable/legal y pruebas. Luego se formaliza un **ADR** en `docs/adr/`.

### Ejemplo Real de Traducción a CR (Caso `CR-2026-008 / ADR-008`)

> **Petición informal del usuario:** *"Necesito poder ingresar lotes comerciales al granel donde no contamos piedra por piedra, sino que pesamos una muestra y estimamos cuántas piedras hay, y que al entregar pueda salir una cantidad distinta sin que me obligue a escribir un motivo de discrepancia."*

**Traducción estructurada (Mini-ADR):**
- **ID:** `CR-2026-008` | **Requiere ADR:** `Sí -> ADR-008-ingreso-granel-conteo-estimado.md`
- **Impacto en RN:** No rompe `RN-01`..`RN-12`, pero agrega `RN-13` (conteo estimado solo en `Comercial_*`, `quilates_entregados <= peso_total_ct` sigue siendo inviolable).
- **Impacto en `entity_field_access.yaml`:** Nuevos campos en `Lote`: `modo_conteo` y `peso_piedra_muestra_ct` (`rw` para `Administrador`/`Operador`, `r` para otros según matriz).
- **Criterios TDD:** Test en `test_ordenes_granel.py` y `test_business_invariants.py` verificando que el cálculo `max(1, floor(peso_total_ct / peso_piedra_muestra_ct))` funciona, que permite entrega con conteo distinto sin `motivo_discrepancia`, y que rechaza exceder `peso_total_ct`.

---

## 4. Reglas de Negocio (`RN-XX`), Blindaje de Invariantes y RBAC por Campo

### 4.1 Cómo se estructuran las Reglas de Negocio
Cada invariante del dominio recibe un identificador único e inmutable (`RN-01`, `RN-02`, ...):
1. **Catálogo completo (`docs/BUSINESS_RULES.md`):** Incluye diagrama ERD, descripción formal, justificación de negocio, precondiciones/postcondiciones y flujos Mermaid.
2. **Resumen operativo (`.agent/rules/business-rules.md`):** Lista concisa de cumplimiento obligatorio para que el agente AI la tenga siempre presente.
3. **Respaldo ejecutable (`backend/tests/test_business_invariants.py`):** Cada `RN-XX` tiene al menos un test automatizado que falla si alguien rompe la regla.

**Ejemplo de Invariante (`RN-02` — Conservación de peso):**
- *Regla:* En cualquier estado posterior a `Ingreso`, `peso_ct` debe ser `<=` al `peso_ct` registrado en `Ingreso`.
- *Implementación:* Validación explícita en el endpoint de transición antes de hacer `commit()`, devolviendo `HTTP 400/422` si se viola, más test unitario negativo en `test_business_invariants.py`.

### 4.2 Matriz Viva de Acceso por Campo (`entity_field_access.yaml`)
Para evitar fugas de información sensible (PII, precios, hashes) entre roles, la API **no** confía únicamente en ocultar botones en el frontend:

```yaml
version: "1.0"
roles: [Administrador, Operador, Tallador, Cliente, Portador]

never_expose:
  Persona:
    - password_hash
    - totp_secret
    - two_factor_code

entities:
  OrdenTrabajo:
    model: app.models.OrdenTrabajo
    schemas:
      - app.schemas.base.OrdenTrabajoResponse
    fields:
      valor_por_quilate:
        Administrador: rw
        Operador: none
        Tallador: none
        Cliente: r
        Portador: none
```

### 4.3 El Mecanismo de "Blindaje" (Drift Check)
En `test_business_invariants.py` existe una prueba de **cobertura del 100%**:
- Inspecciona dinámicamente todas las columnas de los modelos SQLAlchemy (`models.py`) y todos los campos de los schemas Pydantic (`schemas/base.py`).
- Los compara contra `entity_field_access.yaml`.
- **Si alguien agrega un campo nuevo al modelo o schema y olvida declararlo en el YAML**, el test falla inmediatamente en local y en CI. Esto garantiza que ningún campo quede expuesto por accidente.

---

## 5. Sistema de Roles por Tarea y Rol Crítico Senior

Para escalar proyectos complejos (tanto con equipos humanos como con subagentes o flujos `/teamwork` / `/swarm`), el trabajo se divide en **roles especializados** y se somete a un **Rol Crítico Senior** antes de ejecutar.

### 5.1 Roles Operativos por Fase

| Rol | Responsabilidad Principal | Artefactos que Produce / Modifica |
| :--- | :--- | :--- |
| **1. Arquitecto de Dominio / Product Translator** | Traduce pedidos del usuario a `CR-YYYY-NNN`, identifica impacto en `RN-XX`, conduce `/grill-me` en cambios destructivos y redacta ADRs. | `CR`, `docs/adr/ADR-NNN.md`, `docs/BUSINESS_RULES.md` |
| **2. Ingeniero Backend & Contratos (DbC)** | Diseña modelos SQLAlchemy, migraciones no destructivas, schemas Pydantic, RBAC por campo (`403`), endpoints y tests `pytest` (TDD). | `models.py`, `schemas/`, `routers/`, `entity_field_access.yaml`, `tests/` |
| **3. Ingeniero Frontend & UX** | Construye componentes React, estado global (Zustand), manejo de errores API, impresión/reportes y tests `vitest`. Nunca asume que un guard de UI sustituye al backend. | `frontend/src/`, `*.test.jsx` |
| **4. Especialista DevSecOps & QA** | Mantiene Docker/Compose/Caddy/Nginx endurecidos, ejecuta `pip-audit` y `npm audit`, gestiona backups/restore y el pipeline CI. | `Dockerfile`, `docker-compose*.yml`, `.github/workflows/ci.yml`, `scripts/` |
| **5. Curador de Contexto (Context Engineer)** | Garantiza que al cierre de cada tarea queden actualizados `MEMORY.md`, `CHANGELOG.md`, `docs/ENTITY_FIELD_ACCESS.md` y commits convencionales limpios. | `MEMORY.md`, `CHANGELOG.md`, `docs/` |

---

### 5.2 El Rol Crítico Senior (Sr. State-of-the-Art Reviewer)

> **Principio rector:** Ninguna planificación (CR o ADR) pasa a fase de implementación sin superar la auditoría del **Rol Crítico Senior**. Su trabajo no es ser complaciente, sino detectar fallas de diseño, deuda técnica oculta, riesgos de seguridad y sobre-ingeniería *antes* de escribir código.

#### Perfil y Conocimiento *State of the Art* por Capa
El Rol Crítico Senior evalúa cada propuesta desde el estándar actual de la industria en cada especialidad:
- **En Dominio y Arquitectura:** Design by Contract (DbC), Event Sourcing / *append-only* donde aplica, cohesión y acoplamiento bajo, regla de *Zero Uninformed Assumptions*.
- **En Backend & Datos (Python/FastAPI/SQL):** OWASP API Security Top 10 (BOLA/BOPLA/Broken Function Level Authorization), transacciones ACID, migraciones idempotentes y no destructivas, tipado estricto PEP 484 y Pydantic v2.
- **En Frontend (React 19/Vite):** Prevención XSS, aislamiento de secretos (`VITE_*` es público), manejo determinista de estados de carga/error, separación estricta entre estado de servidor y estado de UI.
- **En Infraestructura & Seguridad:** CIS Docker Benchmark (usuario no-root, `--cap-drop=ALL`, sin `docker.sock`), gestión de secretos en runtime, rotación y verificación SHA-256 de respaldos.

#### Checklist Obligatorio del Rol Crítico Sr. (Gate de Planificación)
Antes de aprobar un CR o plan de implementación, el Crítico Sr. debe auditar y responder estas 6 preguntas:

1. **Integridad de Dominio (`RN-XX`):** ¿La propuesta respeta todas las reglas de negocio vigentes? ¿Introduce una condición de carrera o un estado inconsistente (ej. totales desincronizados tras una anulación)?
2. **Seguridad y RBAC por Campo (BOPLA):** ¿Qué rol puede leer o escribir cada campo nuevo? ¿Se actualizó `entity_field_access.yaml` y se validó en el backend con HTTP `403`, o se dejó erróneamente solo en el frontend?
3. **Detección de Cambios Destructivos Ocultos:** ¿El plan elimina, renombra o cambia el tipo de una columna/endpoint existente sin `/grill-me` ni estrategia de migración para datos en producción?
4. **Simplicidad y No Duplicación (DRY):** ¿Se está reutilizando la lógica/helpers existentes del proyecto o se está duplicando código entre endpoints/componentes? ¿Hay sobre-ingeniería innecesaria?
5. **Edge Cases y Fallos:** ¿Qué ocurre con valores nulos, cero, negativos, lotes vacíos, entregas parciales concurrentes o archivos inválidos?
6. **Verificabilidad TDD:** ¿Los criterios de aceptación definen claramente qué test debe fallar primero (**Red**) y qué aserción demuestra que el problema quedó blindado?

#### Ejemplo de Intervención del Rol Crítico Senior

> **Planificación propuesta (Borrador inicial):**  
> *"Para que el Operador no vea el `valor_por_quilate` en la orden de trabajo, ocultaremos la columna en `OrdenTrabajoViewer.jsx` cuando `user.rol !== 'Administrador'`."*
>
> **Veredicto del Rol Crítico Sr. — RECHAZADO:**  
> 1. **Falla OWASP API3 (Broken Object Property Level Authorization):** Ocultar la columna en React es solo UX; la respuesta JSON de `GET /ordenes/{id}` seguiría filtrando `valor_por_quilate` en la red.  
> 2. **Violación de `RN-08`:** El backend debe filtrar el campo vía `entity_field_access.yaml` (`Operador: none`) y rechazar cualquier intento de escritura con HTTP `403`.  
> 3. **Acción requerida:** Corregir el CR para incluir el filtro en el router/schema backend + test negativo en `test_business_invariants.py` antes de pasar a fase Red (TDD).

---

## 6. Plantillas Mínimas Listas para Copiar a Otro Proyecto

### 6.1 Esqueleto de `AGENTS.md`
```markdown
# <Nombre del Proyecto>: AI Agent Guidelines

## Persona y Metodología
- Actúa como **Sr. Software Engineer**. Cuestiona requerimientos ambiguos y no asumas decisiones destructivas.
- **XP + TDD:** Red -> Green -> Refactor. Escribe el test antes que la implementación.
- **Spec-Driven + DbC:** Define contratos claros (esquemas, tipos, precondiciones) antes de codificar.

## Gates de Seguridad por Capa
- **Backend:** Validación estricta de entrada, queries parametrizadas, RBAC en servidor, `pip-audit`.
- **Frontend:** Sin secretos en `VITE_*`, prevención XSS, `npm audit --audit-level=high`.
- **Docker:** Imágenes mínimas, usuario no-root, sin secretos en build, `--cap-drop=ALL`.

## Change Gate vs. Consulta
- **Consultas:** Responder directo sin burocracia.
- **Cambios menores/features:** Traducir a CR (`docs/CHANGE_REQUEST_TEMPLATE.md`) + Revisión Crítico Sr.
- **Cambios destructivos/estructurales:** Ejecutar entrevista `/grill-me` + ADR en `docs/adr/` antes de codificar.

## Cierre Obligatorio
- Ejecutar tests completos + drift check + auditoría de dependencias.
- Actualizar `MEMORY.md`, `CHANGELOG.md` y documentación afectada.
- Crear commits convencionales (`feat:`, `fix:`, `docs:`) referenciando el CR/ADR.
```

### 6.2 Esqueleto de `.agent/rules/business-rules.md`
```markdown
# Reglas Obligatorias de Dominio y Seguridad

1. **Invariantes (`RN-01`..`RN-NN`):**
   - `RN-01`: <Regla inviolable 1>
   - `RN-02`: <Regla inviolable 2>
2. **RBAC y Secretos:**
   - Nunca exponer hashes, tokens o secretos en schemas de respuesta (`never_expose`).
   - Todo nuevo campo en modelos/schemas debe declararse en `entity_field_access.yaml`.
3. **Gate de Cambio:**
   - Prohibido eliminar campos, entidades o alterar `RN-XX` sin `/grill-me` previo.
```

---

## 7. Checklist de Cierre Obligatorio (Definition of Done)

Ningún requerimiento (Ruta B o Ruta C) se considera terminado hasta cumplir todos estos puntos:

- [ ] **CR / ADR:** Solicitud traducida a `CR-YYYY-NNN` (y `ADR-NNN` si es estructural) y validada por el **Rol Crítico Senior**.
- [ ] **TDD & Suite Verde:** Tests nuevos escritos primero (Red → Green → Refactor) y suite completa pasando (`pytest` + `vitest`).
- [ ] **Blindaje & Drift Check:** `test_business_invariants.py` en verde (100% cobertura entre modelos, schemas y `entity_field_access.yaml`).
- [ ] **Seguridad:** `pip-audit` y `npm audit --audit-level=high` sin vulnerabilidades críticas/altas sin mitigar, y linter en verde.
- [ ] **Documentación Sincronizada:** `docs/BUSINESS_RULES.md`, `docs/ENTITY_FIELD_ACCESS.md`, `MEMORY.md` y `CHANGELOG.md` actualizados.
- [ ] **Git Limpio:** Commits convencionales referenciando el `CR` o `ADR`, sin archivos temporales ni cambios sin rastrear.
