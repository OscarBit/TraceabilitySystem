"""
Utilidad de Control de Acceso a Campos por Rol (RBAC por Campo).
Carga la configuración viva desde `backend/app/config/entity_field_access.yaml`
y filtra diccionarios, modelos ORM o esquemas Pydantic según el rol del usuario.
"""

from __future__ import annotations

from enum import Enum
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Set, Type, Union, get_args, get_origin

import yaml
from pydantic import BaseModel

DEFAULT_CONFIG_PATH = Path(__file__).resolve().parent.parent / "config" / "entity_field_access.yaml"

DEFAULT_NESTED_ENTITIES: Dict[str, Dict[str, str]] = {
    "OrdenTrabajo": {"lotes": "Lote"},
    "Lote": {
        "piedras": "Piedra",
        "piedras_generadas": "Piedra",
        "notas": "NotaLote",
        "entregas": "EntregaLote",
        "registros_recortes": "RegistroRecorteLote",
    },
    "Piedra": {
        "recortes": "Piedra",
    },
}


def _normalize_role(rol: str | Enum) -> str:
    if isinstance(rol, Enum):
        return str(rol.value)
    return str(rol)


@lru_cache(maxsize=4)
def load_field_access_config(config_path: Optional[str] = None) -> Dict[str, Any]:
    """Carga y cachea la matriz de acceso a campos desde YAML."""
    path = Path(config_path) if config_path else DEFAULT_CONFIG_PATH
    with path.open("r", encoding="utf-8") as fh:
        data = yaml.safe_load(fh)
    if not isinstance(data, dict) or "entities" not in data:
        raise ValueError(f"Configuración inválida en {path}")
    return data


def get_never_expose_fields(entity_name: str, config: Optional[Dict[str, Any]] = None) -> Set[str]:
    """Retorna los campos prohibidos para todos los roles en una entidad."""
    cfg = config or load_field_access_config()
    never = cfg.get("never_expose", {}).get(entity_name, [])
    return set(never)


def get_allowed_fields(
    entity_name: str,
    rol: str | Enum,
    config: Optional[Dict[str, Any]] = None,
) -> Set[str]:
    """Retorna el conjunto de campos legibles ('r' o 'rw') para el rol dado."""
    cfg = config or load_field_access_config()
    role_name = _normalize_role(rol)
    entity_cfg = cfg.get("entities", {}).get(entity_name, {})
    fields_cfg = entity_cfg.get("fields", {})
    never_expose = get_never_expose_fields(entity_name, cfg)

    allowed: Set[str] = set()
    for field_name, perms in fields_cfg.items():
        if field_name in never_expose:
            continue
        if isinstance(perms, dict):
            level = perms.get(role_name, "none")
            if level in ("r", "rw"):
                allowed.add(field_name)
    return allowed


def _to_plain_dict(obj: Any, candidate_fields: Iterable[str]) -> Dict[str, Any]:
    """Convierte un dict, BaseModel o instancia ORM a dict sin mutar el objeto original."""
    if isinstance(obj, dict):
        return dict(obj)
    if isinstance(obj, BaseModel):
        return obj.model_dump()
    result: Dict[str, Any] = {}
    for field in candidate_fields:
        if hasattr(obj, field):
            result[field] = getattr(obj, field)
    return result


def filter_fields_for_role(
    entity_name: str,
    data: Any,
    rol: str | Enum,
    *,
    nested_entities: Optional[Dict[str, str]] = None,
    config: Optional[Dict[str, Any]] = None,
) -> Any:
    """
    Filtra una respuesta (dict, ORM, Pydantic o lista de ellos) según los permisos
    del `rol` en `entity_field_access.yaml`.

    Los campos no autorizados o incluidos en `never_expose` se establecen en `None`
    para mantener compatibilidad con los `response_model` de Pydantic y el frontend.
    """
    if data is None:
        return None

    cfg = config or load_field_access_config()
    if isinstance(data, list):
        return [
            filter_fields_for_role(
                entity_name,
                item,
                rol,
                nested_entities=nested_entities,
                config=cfg,
            )
            for item in data
        ]

    entity_cfg = cfg.get("entities", {}).get(entity_name)
    if not entity_cfg:
        raise ValueError(f"Entidad desconocida en entity_field_access.yaml: {entity_name}")

    fields_cfg = entity_cfg.get("fields", {})
    allowed = get_allowed_fields(entity_name, rol, cfg)
    never_expose = get_never_expose_fields(entity_name, cfg)
    nested_map = nested_entities if nested_entities is not None else DEFAULT_NESTED_ENTITIES.get(entity_name, {})

    raw = _to_plain_dict(data, fields_cfg.keys())
    filtered: Dict[str, Any] = {}

    for key, value in raw.items():
        if key in never_expose or key not in allowed:
            filtered[key] = None
            continue
        if key in nested_map and value is not None:
            filtered[key] = filter_fields_for_role(
                nested_map[key],
                value,
                rol,
                config=cfg,
            )
        else:
            filtered[key] = value

    return filtered


def validate_yaml_coverage(
    models_map: Dict[str, Type[Any]],
    schemas_map: Dict[str, List[Type[BaseModel]]],
    config: Optional[Dict[str, Any]] = None,
) -> List[str]:
    """
    Verifica que toda columna SQLAlchemy en `models_map` y todo campo de respuesta
    en `schemas_map` esté declarado en `entity_field_access.yaml`, y que ningún campo
    `never_expose` tenga permisos distintos de `none`.
    Retorna una lista de errores (vacía si hay cobertura completa).
    """
    cfg = config or load_field_access_config()
    entities_cfg = cfg.get("entities", {})
    roles = cfg.get("roles", [])
    errors: List[str] = []

    for entity_name, model_cls in models_map.items():
        if entity_name not in entities_cfg:
            errors.append(f"Entidad '{entity_name}' falta en entity_field_access.yaml")
            continue
        declared_fields = set(entities_cfg[entity_name].get("fields", {}).keys())
        model_columns = {col.name for col in model_cls.__table__.columns}
        missing_cols = sorted(model_columns - declared_fields)
        if missing_cols:
            errors.append(f"Columnas de {entity_name} faltantes en YAML: {missing_cols}")

    for entity_name, schema_list in schemas_map.items():
        if entity_name not in entities_cfg:
            errors.append(f"Entidad '{entity_name}' (esquemas) falta en entity_field_access.yaml")
            continue
        declared_fields = set(entities_cfg[entity_name].get("fields", {}).keys())
        for schema_cls in schema_list:
            schema_fields = set(schema_cls.model_fields.keys())
            missing_schema = sorted(schema_fields - declared_fields)
            if missing_schema:
                errors.append(
                    f"Campos de {schema_cls.__name__} ({entity_name}) faltantes en YAML: {missing_schema}"
                )

    for entity_name, entity_cfg in entities_cfg.items():
        never = get_never_expose_fields(entity_name, cfg)
        fields_cfg = entity_cfg.get("fields", {})
        for field_name in never:
            perms = fields_cfg.get(field_name, {})
            for role_name in roles:
                if perms.get(role_name, "none") != "none":
                    errors.append(
                        f"Campo never_expose '{entity_name}.{field_name}' tiene permiso para {role_name}"
                    )

    return errors


def _field_allows_none(field_info: Any) -> bool:
    annotation = field_info.annotation
    if annotation is type(None):
        return True
    origin = get_origin(annotation)
    if origin is Union:
        return type(None) in get_args(annotation)
    return str(origin) == "types.UnionType" and type(None) in get_args(annotation)


def validate_none_fields_are_nullable(
    schemas_map: Dict[str, List[Type[BaseModel]]],
    config: Optional[Dict[str, Any]] = None,
    roles_to_check: Optional[List[str]] = None,
) -> List[str]:
    """
    Verifica que todo campo marcado como 'none' para algún rol en entity_field_access.yaml
    acepte None en los response_model de Pydantic, evitando ResponseValidationError (HTTP 500).
    """
    cfg = config or load_field_access_config()
    entities_cfg = cfg.get("entities", {})
    roles = roles_to_check if roles_to_check is not None else cfg.get("roles", [])
    errors: List[str] = []

    for entity_name, schema_list in schemas_map.items():
        fields_cfg = entities_cfg.get(entity_name, {}).get("fields", {})
        never = get_never_expose_fields(entity_name, cfg)
        for schema_cls in schema_list:
            for field_name, field_info in schema_cls.model_fields.items():
                if field_name in never:
                    if not _field_allows_none(field_info):
                        errors.append(
                            f"{schema_cls.__name__}.{field_name} está en never_expose pero no es Optional"
                        )
                    continue
                perms = fields_cfg.get(field_name, {})
                has_none = any(perms.get(role_name, "none") == "none" for role_name in roles)
                if has_none and not _field_allows_none(field_info):
                    errors.append(
                        f"{schema_cls.__name__}.{field_name} tiene permiso 'none' para algún rol pero no es Optional en Pydantic"
                    )
    return errors
