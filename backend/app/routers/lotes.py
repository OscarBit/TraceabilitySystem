from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List
from app.database import get_db
from app.models import (
    Lote,
    Piedra,
    EstadoPiedra,
    HistorialEstadoPiedra,
    RolPersona,
    CalidadLote,
    OrdenTrabajo,
    EstadoOrdenTrabajo,
)
from app.schemas.base import LoteCreate, LoteUpdate, LoteResponse, LoteDetailResponse, LoteAnular
from app.utils.security import generate_qr_token
from app.auth import get_current_user
from app.utils.field_access import filter_fields_for_role
from app.routers.ordenes import next_sequence_id, recalculate_orden_totals

router = APIRouter(prefix="/lotes", tags=["lotes"])


@router.get("/", response_model=List[LoteDetailResponse])
def list_lotes(db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    lotes = db.query(Lote).order_by(Lote.fecha_registro.desc()).all()
    payload = [
        {
            "id": l.id,
            "cliente_id": l.cliente_id,
            "cantidad_piedras": l.cantidad_piedras,
            "peso_total_ct": l.peso_total_ct,
            "tipo_piedra": l.tipo_piedra,
            "calidad": l.calidad,
            "estado_granel": l.estado_granel,
            "responsable_id": l.responsable_id,
            "portador_id": l.portador_id,
            "portador_nombre": l.portador.nombre if l.portador else None,
            "portador_cedula": l.portador.cedula if l.portador else None,
            "fecha_registro": l.fecha_registro,
            "qr_token": l.qr_token,
            "is_active": l.is_active,
            "motivo_anulacion": l.motivo_anulacion,
            "orden_trabajo_id": l.orden_trabajo_id,
            "piedras": [],
        }
        for l in lotes
    ]
    return filter_fields_for_role("Lote", payload, current_user.rol)


@router.post("/", response_model=LoteResponse)
def create_lote(lote_data: LoteCreate, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    lote_id = next_sequence_id(db, Lote, "TRZ")
    lote_qr = generate_qr_token(lote_id)

    if lote_data.orden_trabajo_id:
        ot = db.query(OrdenTrabajo).filter(OrdenTrabajo.id == lote_data.orden_trabajo_id).first()
        if not ot:
            raise HTTPException(status_code=404, detail="Orden de trabajo no encontrada")
        if ot.estado != EstadoOrdenTrabajo.Abierta:
            raise HTTPException(status_code=400, detail="Solo se pueden agregar lotes a órdenes de trabajo abiertas")
        ot_id = ot.id
        cliente_id = ot.cliente_id or lote_data.cliente_id
    else:
        ot_id = next_sequence_id(db, OrdenTrabajo, "OT")
        ot = OrdenTrabajo(
            id=ot_id,
            cliente_id=lote_data.cliente_id,
            responsable_recepcion_id=lote_data.responsable_id,
            responsable_entrega_id=lote_data.portador_id,
            estado=EstadoOrdenTrabajo.Abierta,
            rucom=lote_data.rucom.strip() if lote_data.rucom and lote_data.rucom.strip() else None,
            quilates_recibidos=0.0,
            piedras_recibidas=0,
            valor_por_quilate=lote_data.valor_por_quilate,
            notas_recepcion=lote_data.notas_recepcion,
        )
        db.add(ot)
        db.flush()
        cliente_id = lote_data.cliente_id

    if lote_data.portador_id and not ot.responsable_entrega_id:
        ot.responsable_entrega_id = lote_data.portador_id

    nuevo_lote = Lote(
        id=lote_id,
        orden_trabajo_id=ot_id,
        cliente_id=cliente_id,
        cantidad_piedras=lote_data.cantidad_piedras,
        peso_total_ct=lote_data.peso_total_ct,
        tipo_piedra=lote_data.tipo_piedra.strip() or "Esmeralda",
        calidad=lote_data.calidad,
        estado_granel="Recibido",
        responsable_id=lote_data.responsable_id,
        portador_id=lote_data.portador_id or ot.responsable_entrega_id,
        qr_token=lote_qr,
    )
    db.add(nuevo_lote)
    db.flush()

    recalculate_orden_totals(ot, db)

    piedras_generadas = []
    if lote_data.calidad == CalidadLote.Fina:
        for i in range(1, lote_data.cantidad_piedras + 1):
            piedra_id = f"{lote_id}-{i:03d}"
            piedra_qr = generate_qr_token(piedra_id)

            nueva_piedra = Piedra(
                id=piedra_id,
                lote_id=lote_id,
                estado_actual=EstadoPiedra.Ingreso,
                qr_token=piedra_qr,
            )
            db.add(nueva_piedra)
            piedras_generadas.append({"id": piedra_id, "qr_token": piedra_qr})

    db.commit()

    return filter_fields_for_role(
        "Lote",
        {
            "id": lote_id,
            "qr_token": lote_qr,
            "tipo_piedra": nuevo_lote.tipo_piedra,
            "calidad": nuevo_lote.calidad,
            "orden_trabajo_id": ot_id,
            "piedras_generadas": piedras_generadas,
        },
        current_user.rol,
    )


@router.put("/{id}", response_model=LoteDetailResponse)
def update_lote(
    id: str,
    data: LoteUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    if current_user.rol != RolPersona.Administrador:
        raise HTTPException(status_code=403, detail="Solo los administradores pueden editar lotes")

    lote = db.query(Lote).filter(Lote.id == id).first()
    if not lote:
        raise HTTPException(status_code=404, detail="Lote no encontrado")
    if lote.is_active == 0:
        raise HTTPException(status_code=400, detail="No se puede editar un lote anulado")

    if data.tipo_piedra is not None and data.tipo_piedra.strip():
        lote.tipo_piedra = data.tipo_piedra.strip()

    if data.calidad is not None and data.calidad != lote.calidad:
        if lote.calidad == CalidadLote.Fina or data.calidad == CalidadLote.Fina:
            raise HTTPException(
                status_code=400,
                detail="No se puede convertir entre calidad Fina y Comercial después de crear el lote",
            )
        lote.calidad = data.calidad
    if data.portador_id is not None:
        lote.portador_id = data.portador_id

    db.commit()
    db.refresh(lote)
    return get_lote(id, db, current_user)


@router.get("/{id}", response_model=LoteDetailResponse)
def get_lote(id: str, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    lote = db.query(Lote).filter(Lote.id == id).first()
    if not lote:
        raise HTTPException(status_code=404, detail="Lote no encontrado")

    piedras_detalles = []
    for piedra in lote.piedras:
        historial = (
            db.query(HistorialEstadoPiedra)
            .filter(HistorialEstadoPiedra.piedra_id == piedra.id)
            .order_by(HistorialEstadoPiedra.fecha_actualizacion.desc())
            .first()
        )
        piedras_detalles.append({
            "id": piedra.id,
            "estado_actual": piedra.estado_actual,
            "peso_ct": historial.peso_ct if historial else None,
            "tallador_id": historial.tallador_id if historial else None,
            "plan_corte": historial.plan_corte if historial else None,
            "proceso_id": historial.proceso_id if historial else None,
        })

    return filter_fields_for_role(
        "Lote",
        {
            "id": lote.id,
            "cliente_id": lote.cliente_id,
            "cantidad_piedras": lote.cantidad_piedras,
            "peso_total_ct": lote.peso_total_ct,
            "tipo_piedra": lote.tipo_piedra,
            "calidad": lote.calidad,
            "estado_granel": lote.estado_granel,
            "responsable_id": lote.responsable_id,
            "portador_id": lote.portador_id,
            "portador_nombre": lote.portador.nombre if lote.portador else None,
            "portador_cedula": lote.portador.cedula if lote.portador else None,
            "fecha_registro": lote.fecha_registro,
            "qr_token": lote.qr_token,
            "is_active": lote.is_active,
            "motivo_anulacion": lote.motivo_anulacion,
            "orden_trabajo_id": lote.orden_trabajo_id,
            "piedras": piedras_detalles,
        },
        current_user.rol,
    )


@router.post("/{id}/anular")
def anular_lote(id: str, data: LoteAnular, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    if current_user.rol != RolPersona.Administrador:
        raise HTTPException(status_code=403, detail="Solo los administradores pueden anular lotes")

    lote = db.query(Lote).filter(Lote.id == id).first()
    if not lote:
        raise HTTPException(status_code=404, detail="Lote no encontrado")

    if not data.nota or data.nota.strip() == "":
        raise HTTPException(status_code=422, detail="La nota (motivo) es requerida para anular el lote")

    lote.is_active = 0
    lote.motivo_anulacion = data.nota
    db.flush()

    if lote.orden_trabajo_id:
        ot = db.query(OrdenTrabajo).filter(OrdenTrabajo.id == lote.orden_trabajo_id).first()
        if ot:
            recalculate_orden_totals(ot, db)

    db.commit()
    return {"message": "Lote anulado exitosamente", "is_active": 0}
