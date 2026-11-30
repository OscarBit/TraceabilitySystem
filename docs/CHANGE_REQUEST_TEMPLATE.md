# Plantilla de Traducción de Solicitud de Cambio (Formato Alto Nivel / Mini-ADR)

> **Uso:** Todo agente AI debe traducir cualquier solicitud de **añadir o corregir funcionalidades** a esta estructura de alto nivel **antes** de escribir código. **No se activa** para preguntas, consultas o explicaciones sobre el sistema.

```markdown
## [CR-YYYY-NNN] Título corto y accionable del cambio

- **Tipo:** `Nueva Funcionalidad` | `Corrección (Bugfix)` | `Refactor` | `Cambio de Arquitectura`
- **Requiere ADR formal (`docs/adr/`):** `No` | `Sí -> ADR-NNN-...` *(Sí cuando introduce entidades, cambia invariantes RN, modifica seguridad/RBAC o stack)*

### 1. Contexto y Traducción de la Solicitud
- **Solicitud original del usuario:** <Resumen fiel en 1-2 líneas>
- **Problema / Necesidad de negocio:** <Qué resuelve en el flujo de transformación de esmeraldas>
- **Alcance (In / Out):** <Qué sí incluye y qué queda explícitamente fuera>

### 2. Análisis de Impacto en Reglas de Negocio (`docs/BUSINESS_RULES.md`)
- **Reglas verificadas:** `RN-01`..`RN-10`
- **Nivel de riesgo / Decisión:**
  - [ ] Cambio menor/cosmético (etiqueta, formato, renombrado no destructivo).
  - [ ] Cambio estructural o destructivo (elimina campo, columna, entidad, endpoint o altera/elimina `RN-XX`) -> **OBLIGATORIO ejecutar `/grill-me` con el usuario antes de codificar**.
- **Impacto:**
  - [ ] Sin impacto en reglas existentes (no altera ni agrega invariantes).
  - [ ] Afecta regla(s) existente(s): `<RN-XX>` *(requiere confirmación explícita si cambia comportamiento)*.
  - [ ] Agrega nueva regla: `<RN-XX>` *(documentar en `docs/BUSINESS_RULES.md` + test en `test_business_invariants.py`)*.

### 3. Impacto en Entidades y Acceso por Rol (`backend/app/config/entity_field_access.yaml`)
- **Entidades / Modelos afectados:** `<Ninguno | Persona | OrdenTrabajo | Lote | Piedra | HistorialEstadoPiedra | Proceso | Ubicacion>`
- **Campos nuevos o modificados:** `<Ninguno | lista de campos y roles con permiso read/write>`
- **Sincronización requerida:**
  - [ ] No aplica (sin cambios de esquema/campos).
  - [ ] Actualizar `entity_field_access.yaml` + `docs/ENTITY_FIELD_ACCESS.md`.

### 4. Decisión Técnica (Qué cambios se harán)
- **Backend (`models.py`, `schemas/`, `routers/`):** ...
- **Frontend (`components/`, `pages/`, `store/`):** ...
- **Alternativas descartadas / Riesgos:** ...

### 5. Criterios de Aceptación y Blindaje (TDD - XP)
1. **Test que falla primero (Red):** ...
2. **Invariantes y Drift Check:** `pytest tests/test_business_invariants.py` pasa al 100%.
3. **Suite completa:** `pytest tests/ -v` y `npm run test -- --run` en verde.
```
