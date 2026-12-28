from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.auth import get_current_user
from app.database import get_db
from app.models import RolPersona, Tratamiento
from app.schemas.base import TratamientoCreate, TratamientoResponse

router = APIRouter(prefix="/tratamientos", tags=["tratamientos"])


@router.get("/", response_model=list[TratamientoResponse])
def get_tratamientos(
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    return db.query(Tratamiento).order_by(Tratamiento.nombre.asc()).offset(skip).limit(limit).all()


@router.post("/", response_model=TratamientoResponse)
def create_tratamiento(
    tratamiento: TratamientoCreate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    if current_user.rol not in (RolPersona.Administrador, RolPersona.Operador, RolPersona.Tallador):
        raise HTTPException(
            status_code=403,
            detail="No tienes permisos para crear tipos de tratamiento",
        )

    existing = (
        db.query(Tratamiento)
        .filter(Tratamiento.nombre.ilike(tratamiento.nombre))
        .first()
    )
    if existing:
        return existing

    db_trat = Tratamiento(nombre=tratamiento.nombre, descripcion=tratamiento.descripcion)
    db.add(db_trat)
    db.commit()
    db.refresh(db_trat)
    return db_trat
