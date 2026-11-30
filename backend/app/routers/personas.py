from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel
from app.database import get_db
from app.models import Persona, RolPersona
from app.schemas.base import PersonaCreate, PersonaUpdate, PersonaResponse
from app.auth import get_current_user
from app.utils.field_access import filter_fields_for_role

router = APIRouter(prefix="/personas", tags=["personas"])


def _clean_optional(val: str | None) -> str | None:
    if val is None:
        return None
    stripped = val.strip()
    return stripped if stripped else None


@router.post("/", response_model=PersonaResponse)
def create_persona(
    persona: PersonaCreate,
    db: Session = Depends(get_db),
    current_user: Persona = Depends(get_current_user),
):
    if current_user.rol not in (RolPersona.Administrador, RolPersona.Operador):
        raise HTTPException(
            status_code=403,
            detail="Solo Administradores u Operadores pueden registrar actores",
        )
    clean_cedula = _clean_optional(persona.cedula)
    clean_tipo = _clean_optional(persona.tipo_documento)
    if persona.rol == RolPersona.Portador:
        if not clean_cedula:
            raise HTTPException(status_code=422, detail="La cédula (CC) es obligatoria para el rol Portador")
        existing = (
            db.query(Persona)
            .filter(Persona.rol == RolPersona.Portador, Persona.cedula == clean_cedula)
            .first()
        )
        if existing:
            raise HTTPException(
                status_code=400,
                detail=f"Ya existe un Portador registrado con la cédula {clean_cedula} ({existing.nombre})",
            )
        clean_tipo = "CC"

    db_persona = Persona(
        nombre=persona.nombre.strip(),
        rol=persona.rol,
        email=_clean_optional(persona.email),
        tipo_documento=clean_tipo,
        cedula=clean_cedula,
        telefono=_clean_optional(persona.telefono),
    )
    db.add(db_persona)
    db.commit()
    db.refresh(db_persona)
    return filter_fields_for_role("Persona", db_persona, current_user.rol)


@router.put("/{id}", response_model=PersonaResponse)
def update_persona(
    id: int,
    data: PersonaUpdate,
    db: Session = Depends(get_db),
    current_user: Persona = Depends(get_current_user),
):
    if current_user.rol != RolPersona.Administrador:
        raise HTTPException(status_code=403, detail="Solo los administradores pueden editar actores")
    persona = db.query(Persona).filter(Persona.id == id).first()
    if not persona:
        raise HTTPException(status_code=404, detail="Persona no encontrada")
    if data.nombre is not None and data.nombre.strip():
        persona.nombre = data.nombre.strip()
    if data.email is not None:
        persona.email = _clean_optional(data.email)
    if data.tipo_documento is not None:
        persona.tipo_documento = _clean_optional(data.tipo_documento)
    if data.cedula is not None:
        clean_ced = _clean_optional(data.cedula)
        if persona.rol == RolPersona.Portador and not clean_ced:
            raise HTTPException(status_code=422, detail="La cédula de un Portador no puede quedar vacía")
        persona.cedula = clean_ced
    if data.telefono is not None:
        persona.telefono = _clean_optional(data.telefono)
    db.commit()
    db.refresh(persona)
    return filter_fields_for_role("Persona", persona, current_user.rol)


@router.get("/", response_model=list[PersonaResponse])
def get_personas(
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: Persona = Depends(get_current_user),
):
    personas = db.query(Persona).offset(skip).limit(limit).all()
    return filter_fields_for_role("Persona", personas, current_user.rol)


@router.get("/rol/{rol}", response_model=list[PersonaResponse])
def get_personas_by_rol(
    rol: str,
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: Persona = Depends(get_current_user),
):
    personas = db.query(Persona).filter(Persona.rol == rol).offset(skip).limit(limit).all()
    return filter_fields_for_role("Persona", personas, current_user.rol)


class EmailUpdate(BaseModel):
    email: str


@router.put("/{id}/email")
def update_persona_email(
    id: int,
    email_data: EmailUpdate,
    db: Session = Depends(get_db),
    current_user: Persona = Depends(get_current_user),
):
    if current_user.rol not in (RolPersona.Administrador, RolPersona.Operador):
        raise HTTPException(
            status_code=403,
            detail="Solo Administradores u Operadores pueden actualizar correos de actores",
        )
    persona = db.query(Persona).filter(Persona.id == id).first()
    if not persona:
        raise HTTPException(status_code=404, detail="Persona no encontrada")
    persona.email = _clean_optional(email_data.email)
    db.commit()
    return {"message": "Email actualizado correctamente"}
