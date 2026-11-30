# ADR-006: Endurecimiento de Contratos RBAC, Drift Check Dinámico y Auditorías de Seguridad en CI

- **Estado:** Aceptado
- **Fecha:** 2026-11-30
- **Relacionado con:** [ADR-005](./ADR-005-control-campos-por-rol-y-blindaje-invariantes.md), [`docs/BUSINESS_RULES.md`](../BUSINESS_RULES.md), [`backend/app/utils/field_access.py`](../../backend/app/utils/field_access.py)

## Contexto
Tras la revisión arquitectónica (*Sr. Sage Critique*) sobre el blindaje implementado en `ADR-005`, se identificaron cuatro riesgos latentes que podían comprometer la estabilidad en producción o la seguridad del sistema:

1. **Riesgo de HTTP 500 por `ResponseValidationError`**: `filter_fields_for_role` asigna `None` a los campos con permiso `none`, pero no existía verificación automatizada de que dichos campos fuesen `Optional[...]` en los `response_model` de Pydantic.
2. **Drift Check estático**: `test_yaml_drift_check_covers_all_models_and_schemas` listaba los modelos ORM manualmente, permitiendo que una nueva tabla SQLAlchemy pasara desapercibida.
3. **Brecha de RBAC en escritura de actores**: `POST /personas/` y `PUT /personas/{id}/email` exigían JWT (`get_current_user`), pero no restringían el rol del invocador (permitiendo a roles de taller como `Tallador` crear actores o modificar correos).
4. **Inconsistencia entre `AGENTS.md` y CI + deprecación UTC**: `models.py` seguía usando `datetime.utcnow` (deprecado en Python 3.12+/SQLAlchemy 2.0) y `.github/workflows/ci.yml` no ejecutaba `pip-audit` ni `npm audit`.

## Decisión
1. **Validación de nulabilidad en contratos Pydantic (`validate_none_fields_are_nullable`)**:
   - Todo campo marcado como `none` para roles autenticados (`Administrador`, `Operador`, `Tallador`) en `entity_field_access.yaml` debe ser `Optional` en sus esquemas de respuesta Pydantic; el suite de invariantes falla si no lo es.
2. **Introspección dinámica de modelos ORM**:
   - `test_yaml_drift_check_covers_all_models_and_schemas` compara `Base.__subclasses__()` contra el mapa de entidades cubiertas en el YAML.
3. **RBAC explícito de escritura en `/personas/`**:
   - `POST /personas/` y `PUT /personas/{id}/email` quedan restringidos a `Administrador` y `Operador` (HTTP `403` para `Tallador` u otros roles).
4. **Timestamps UTC conscientes de zona horaria (`timezone.utc`)**:
   - Reemplazo de `datetime.utcnow` por `lambda: datetime.now(timezone.utc)` en `backend/app/models.py`.
5. **Gates de seguridad en CI (`.github/workflows/ci.yml`)**:
   - Ejecución obligatoria de `pip-audit -r requirements.txt` en `test-backend` y `npm audit --audit-level=high` en `test-frontend`.

## Consecuencias
- **Positivas:** Se previenen fallos 500 en runtime al filtrar campos, se impide el registro de modelos ORM sin política de acceso, se cierra la escritura no autorizada de actores y se alinea el pipeline de CI con `AGENTS.md`.
- **Deuda reconocida para futuras iteraciones:** Aislamiento por fila (*Row-Level Security*) para que `Tallador` solo consulte sus piedras asignadas y verificación automática de sincronía entre `entity_field_access.yaml` y `docs/ENTITY_FIELD_ACCESS.md`.
 