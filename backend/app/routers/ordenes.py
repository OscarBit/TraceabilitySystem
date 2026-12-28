from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from datetime import datetime, timezone
from typing import List, Optional
from app.database import get_db
from app.models import (
    CalidadLote,
    EstadoOrdenTrabajo,
    Lote,
    ModoConteoLote,
    NotaLote,
    OrdenTrabajo,
    Persona,
    RolPersona,
)
from app.schemas.base import (
    OrdenTrabajoCreate,
    OrdenTrabajoResponse,
    OrdenTrabajoCerrar,
    OrdenTrabajoFacturacionUpdate,
    OrdenTrabajoAdminUpdate,
    LoteAnular,
)
from app.auth import get_current_user
from app.utils.field_access import filter_fields_for_role

router = APIRouter(prefix="/ordenes", tags=["ordenes"])


def next_sequence_id(db: Session, model, prefix: str) -> str:
    year = datetime.now().year
    pattern = f"{prefix}-{year}-%"
    existing = db.query(model.id).filter(model.id.like(pattern)).all()
    max_seq = 0
    for (row_id,) in existing:
        try:
            seq = int(row_id.split("-")[-1])
            if seq > max_seq:
                max_seq = seq
        except ValueError:
            continue
    return f"{prefix}-{year}-{max_seq + 1:03d}"


def _compute_delivered_totals_from_lotes(
    activos: list[Lote],
    ot: OrdenTrabajo,
) -> tuple[Optional[float], Optional[int]]:
    if not activos:
        return ot.quilates_entregados, ot.piedras_entregadas

    sum_quilates = round(sum(l.quilates_entregados or 0.0 for l in activos), 4)
    sum_piedras = sum(l.piedras_entregadas or 0 for l in activos)
    has_deliveries = (
        sum_quilates > 0
        or sum_piedras > 0
        or any(l.estado_granel == "Entregado" for l in activos)
    )
    if has_deliveries:
        return sum_quilates, sum_piedras
    if ot.estado == EstadoOrdenTrabajo.Entregada:
        return (
            ot.quilates_entregados if ot.quilates_entregados is not None else 0.0,
            ot.piedras_entregadas if ot.piedras_entregadas is not None else 0,
        )
    return None, None


def recalculate_orden_totals(ot: OrdenTrabajo, db: Session) -> None:
    activos = db.query(Lote).filter(Lote.orden_trabajo_id == ot.id, Lote.is_active == 1).all()
    ot.quilates_recibidos = round(sum(l.peso_total_ct or 0.0 for l in activos), 4)
    ot.piedras_recibidas = sum(l.cantidad_piedras or 0 for l in activos)
    quilates_ent, piedras_ent = _compute_delivered_totals_from_lotes(activos, ot)
    ot.quilates_entregados = quilates_ent
    ot.piedras_entregadas = piedras_ent
    if any(l.total_facturar is not None for l in activos):
        ot.total_facturar = round(sum(l.total_facturar or 0.0 for l in activos), 2)
    elif ot.estado == EstadoOrdenTrabajo.Entregada and ot.valor_por_quilate is not None and ot.quilates_entregados is not None:
        ot.total_facturar = round(ot.quilates_entregados * ot.valor_por_quilate, 2)
    else:
        ot.total_facturar = None


def _get_ultima_nota_lote(lote_id: str, db: Session) -> Optional[str]:
    ultima = (
        db.query(NotaLote)
        .filter(NotaLote.lote_id == lote_id)
        .order_by(NotaLote.fecha_creacion.desc(), NotaLote.id.desc())
        .first()
    )
    return ultima.contenido if ultima else None


def _serialize_orden(ot: OrdenTrabajo, db: Session) -> dict:
    lotes = db.query(Lote).filter(Lote.orden_trabajo_id == ot.id).order_by(Lote.fecha_registro.asc()).all()
    activos = [l for l in lotes if l.is_active == 1]
    primary_lote = activos[0] if activos else (lotes[0] if lotes else None)

    cliente_id = ot.cliente_id or (primary_lote.cliente_id if primary_lote else None)
    cliente = db.query(Persona).filter(Persona.id == cliente_id).first() if cliente_id else None
    resp_rec = db.query(Persona).filter(Persona.id == ot.responsable_recepcion_id).first() if ot.responsable_recepcion_id else None
    resp_entrega = db.query(Persona).filter(Persona.id == ot.responsable_entrega_id).first() if ot.responsable_entrega_id else None

    tipos = sorted({l.tipo_piedra for l in activos}) if activos else []
    calidades = [l.calidad for l in activos] if activos else []
    quilates_entregados, piedras_entregadas = _compute_delivered_totals_from_lotes(activos, ot)

    return {
        "id": ot.id,
        "lote_id": primary_lote.id if primary_lote else None,
        "lotes": [
            {
                "id": l.id,
                "tipo_piedra": l.tipo_piedra,
                "calidad": l.calidad,
                "trazabilidad_por_pieza": bool(l.trazabilidad_por_pieza or l.calidad == CalidadLote.Fina),
                "modo_conteo": l.modo_conteo or ModoConteoLote.Especifico,
                "peso_piedra_muestra_ct": l.peso_piedra_muestra_ct,
                "cantidad_piedras": l.cantidad_piedras,
                "peso_total_ct": l.peso_total_ct,
                "estado_granel": l.estado_granel,
                "is_active": l.is_active,
                "portador_id": l.portador_id,
                "portador_nombre": l.portador.nombre if l.portador else None,
                "portador_cedula": l.portador.cedula if l.portador else None,
                "valor_por_quilate": l.valor_por_quilate,
                "total_facturar": l.total_facturar,
                "quilates_entregados": l.quilates_entregados or 0.0,
                "piedras_entregadas": l.piedras_entregadas or 0,
                "foto_url": l.foto_url,
                "motivo_discrepancia": l.motivo_discrepancia,
                "ultima_nota": _get_ultima_nota_lote(l.id, db),
                "qr_token": l.qr_token,
                "aprovechamiento_recortes": bool(l.aprovechamiento_recortes),
                "piedras_recortes": l.piedras_recortes or 0,
            }
            for l in lotes
        ],
        "cliente_id": cliente_id,
        "responsable_recepcion_id": ot.responsable_recepcion_id,
        "estado": ot.estado,
        "rucom": ot.rucom,
        "responsable_entrega_id": ot.responsable_entrega_id,
        "quilates_recibidos": ot.quilates_recibidos,
        "piedras_recibidas": ot.piedras_recibidas,
        "quilates_entregados": quilates_entregados,
        "piedras_entregadas": piedras_entregadas,
        "piedras_aceite_resina_no_endurecida": ot.piedras_aceite_resina_no_endurecida,
        "quilates_aceite_resina_no_endurecida": ot.quilates_aceite_resina_no_endurecida,
        "piedras_resina_endurecida": ot.piedras_resina_endurecida,
        "quilates_resina_endurecida": ot.quilates_resina_endurecida,
        "piedras_sin_especificar": ot.piedras_sin_especificar,
        "quilates_sin_especificar": ot.quilates_sin_especificar,
        "piedras_sin_tratamiento": ot.piedras_sin_tratamiento,
        "quilates_sin_tratamiento": ot.quilates_sin_tratamiento,
        "desglose_figuras": ot.desglose_figuras,
        "valor_por_quilate": ot.valor_por_quilate,
        "total_facturar": ot.total_facturar,
        "fecha_recepcion": ot.fecha_recepcion,
        "fecha_entrega": ot.fecha_entrega,
        "fecha_facturacion": ot.fecha_facturacion,
        "notas_recepcion": ot.notas_recepcion,
        "nota_proceso": ot.nota_proceso,
        "nota_figuras": ot.nota_figuras,
        "tipo_piedra": ", ".join(tipos) if tipos else None,
        "calidad": calidades[0] if len(set(calidades)) == 1 else (primary_lote.calidad if primary_lote else None),
        "cliente_nombre": cliente.nombre if cliente else None,
        "cliente_tipo_documento": cliente.tipo_documento if cliente else None,
        "cliente_cedula": cliente.cedula if cliente else None,
        "cliente_email": cliente.email if cliente else None,
        "responsable_recepcion_nombre": resp_rec.nombre if resp_rec else None,
        "responsable_entrega_nombre": resp_entrega.nombre if resp_entrega else None,
        "responsable_entrega_cedula": resp_entrega.cedula if resp_entrega else None,
    }


@router.post("/", response_model=OrdenTrabajoResponse)
def create_orden(
    data: OrdenTrabajoCreate,
    db: Session = Depends(get_db),
    current_user: Persona = Depends(get_current_user),
):
    if current_user.rol not in (RolPersona.Administrador, RolPersona.Operador):
        raise HTTPException(
            status_code=403,
            detail="Solo Administradores u Operadores pueden abrir órdenes de trabajo",
        )
    ot_id = next_sequence_id(db, OrdenTrabajo, "OT")
    nueva_ot = OrdenTrabajo(
        id=ot_id,
        cliente_id=data.cliente_id,
        responsable_recepcion_id=data.responsable_recepcion_id if data.responsable_recepcion_id is not None else current_user.id,
        responsable_entrega_id=data.portador_id,
        estado=EstadoOrdenTrabajo.Abierta,
        rucom=data.rucom.strip() if data.rucom and data.rucom.strip() else None,
        quilates_recibidos=0.0,
        piedras_recibidas=0,
        valor_por_quilate=data.valor_por_quilate,
        notas_recepcion=data.notas_recepcion,
    )
    db.add(nueva_ot)
    db.commit()
    db.refresh(nueva_ot)
    return filter_fields_for_role("OrdenTrabajo", _serialize_orden(nueva_ot, db), current_user.rol)


@router.get("/", response_model=List[OrdenTrabajoResponse])
def list_ordenes(
    estado: Optional[EstadoOrdenTrabajo] = None,
    db: Session = Depends(get_db),
    current_user: Persona = Depends(get_current_user),
):
    query = db.query(OrdenTrabajo).order_by(OrdenTrabajo.fecha_recepcion.desc())
    if estado:
        query = query.filter(OrdenTrabajo.estado == estado)
    return filter_fields_for_role("OrdenTrabajo", [_serialize_orden(ot, db) for ot in query.all()], current_user.rol)


@router.get("/{id}", response_model=OrdenTrabajoResponse)
def get_orden(
    id: str,
    db: Session = Depends(get_db),
    current_user: Persona = Depends(get_current_user),
):
    ot = db.query(OrdenTrabajo).filter(OrdenTrabajo.id == id).first()
    if not ot:
        raise HTTPException(status_code=404, detail="Orden de trabajo no encontrada")
    return filter_fields_for_role("OrdenTrabajo", _serialize_orden(ot, db), current_user.rol)


@router.put("/{id}", response_model=OrdenTrabajoResponse)
def admin_update_orden(
    id: str,
    data: OrdenTrabajoAdminUpdate,
    db: Session = Depends(get_db),
    current_user: Persona = Depends(get_current_user),
):
    if current_user.rol != RolPersona.Administrador:
        raise HTTPException(status_code=403, detail="Solo los administradores pueden editar órdenes de trabajo")

    ot = db.query(OrdenTrabajo).filter(OrdenTrabajo.id == id).first()
    if not ot:
        raise HTTPException(status_code=404, detail="Orden de trabajo no encontrada")
    if ot.estado == EstadoOrdenTrabajo.Anulada:
        raise HTTPException(status_code=400, detail="No se puede editar una orden anulada")

    if data.cliente_id is not None:
        ot.cliente_id = data.cliente_id
        for lote in db.query(Lote).filter(Lote.orden_trabajo_id == ot.id).all():
            lote.cliente_id = data.cliente_id
    if data.responsable_recepcion_id is not None:
        ot.responsable_recepcion_id = data.responsable_recepcion_id
    if data.responsable_entrega_id is not None:
        ot.responsable_entrega_id = data.responsable_entrega_id
    if data.rucom is not None:
        ot.rucom = data.rucom.strip() or None
    if data.valor_por_quilate is not None:
        ot.valor_por_quilate = data.valor_por_quilate
        if ot.quilates_entregados is not None:
            ot.total_facturar = round(ot.quilates_entregados * ot.valor_por_quilate, 2)
    if data.fecha_facturacion is not None:
        ot.fecha_facturacion = data.fecha_facturacion
    if data.notas_recepcion is not None:
        ot.notas_recepcion = data.notas_recepcion
    if data.nota_proceso is not None:
        ot.nota_proceso = data.nota_proceso
    if data.nota_figuras is not None:
        ot.nota_figuras = data.nota_figuras

    db.commit()
    db.refresh(ot)
    return filter_fields_for_role("OrdenTrabajo", _serialize_orden(ot, db), current_user.rol)


@router.put("/{id}/cerrar", response_model=OrdenTrabajoResponse)
def cerrar_orden(
    id: str,
    data: OrdenTrabajoCerrar,
    db: Session = Depends(get_db),
    current_user: Persona = Depends(get_current_user),
):
    if current_user.rol not in (RolPersona.Administrador, RolPersona.Operador):
        raise HTTPException(
            status_code=403,
            detail="Solo Administradores u Operadores pueden cerrar órdenes de trabajo",
        )
    ot = db.query(OrdenTrabajo).filter(OrdenTrabajo.id == id).first()
    if not ot:
        raise HTTPException(status_code=404, detail="Orden de trabajo no encontrada")
    if ot.estado == EstadoOrdenTrabajo.Anulada:
        raise HTTPException(status_code=400, detail="No se puede cerrar una orden anulada")
    if ot.estado == EstadoOrdenTrabajo.Entregada:
        raise HTTPException(status_code=400, detail="Esta orden de trabajo ya fue entregada")

    recalculate_orden_totals(ot, db)

    activos = db.query(Lote).filter(Lote.orden_trabajo_id == ot.id, Lote.is_active == 1).all()
    no_entregados = [l.id for l in activos if l.estado_granel != "Entregado"]
    if no_entregados:
        raise HTTPException(
            status_code=400,
            detail=f"Todos los lotes activos deben estar en estado 'Entregado' antes de cerrar la OT. Pendientes: {', '.join(no_entregados)}",
        )

    from app.routers.piedras import lote_has_tratamiento

    derived_quilates = round(sum(l.quilates_entregados or 0.0 for l in activos), 4) if activos else (data.quilates_entregados or 0.0)
    derived_piedras = sum(l.piedras_entregadas or 0 for l in activos) if activos else (data.piedras_entregadas or 0)

    max_ot_quilates = round(
        sum(
            round(l.peso_total_ct * 1.10, 4) if lote_has_tratamiento(db, l) else round(l.peso_total_ct, 4)
            for l in activos
        ),
        4,
    ) if activos else round(ot.quilates_recibidos, 4)

    if round(derived_quilates, 4) > max_ot_quilates:
        raise HTTPException(
            status_code=400,
            detail=f"Los quilates entregados ({derived_quilates} ct) no pueden superar el máximo permitido ({max_ot_quilates} ct)",
        )

    for l in activos:
        max_lote_q = round(l.peso_total_ct * 1.10, 4) if lote_has_tratamiento(db, l) else round(l.peso_total_ct, 4)
        if round(l.quilates_entregados or 0.0, 4) > max_lote_q:
            raise HTTPException(
                status_code=400,
                detail=f"Los quilates entregados del lote {l.id} ({l.quilates_entregados} ct) superan su máximo permitido ({max_lote_q} ct)",
            )
        is_trazable = bool(l.trazabilidad_por_pieza) or l.calidad == CalidadLote.Fina
        if is_trazable:
            max_trazable = len(l.piedras) if l.piedras else (l.cantidad_piedras or 0)
            if (l.piedras_entregadas or 0) > max_trazable:
                raise HTTPException(
                    status_code=400,
                    detail=f"Las piedras entregadas del lote {l.id} ({l.piedras_entregadas}) superan las registradas ({max_trazable})",
                )
        else:
            permite_extra = (l.modo_conteo or ModoConteoLote.Especifico) == ModoConteoLote.Estimado or bool(l.aprovechamiento_recortes)
            if not permite_extra and (l.piedras_entregadas or 0) > (l.cantidad_piedras or 0):
                raise HTTPException(
                    status_code=400,
                    detail=f"Las piedras entregadas del lote {l.id} ({l.piedras_entregadas}) superan las recibidas ({l.cantidad_piedras})",
                )

    if not activos and derived_piedras > ot.piedras_recibidas:
        raise HTTPException(
            status_code=400,
            detail=f"Las piedras entregadas ({derived_piedras}) no pueden superar las recibidas ({ot.piedras_recibidas})",
        )

    total_piedras_cat = sum(
        x for x in (
            data.piedras_aceite_resina_no_endurecida,
            data.piedras_resina_endurecida,
            data.piedras_sin_especificar,
            data.piedras_sin_tratamiento,
        ) if x is not None
    )
    total_quilates_cat = sum(
        x for x in (
            data.quilates_aceite_resina_no_endurecida,
            data.quilates_resina_endurecida,
            data.quilates_sin_especificar,
            data.quilates_sin_tratamiento,
        ) if x is not None
    )
    if total_piedras_cat > derived_piedras or round(total_quilates_cat, 4) > round(derived_quilates, 4):
        raise HTTPException(
            status_code=422,
            detail="El desglose por tratamiento supera las piedras o quilates entregados de los lotes.",
        )

    if data.valor_por_quilate is not None or data.fecha_facturacion is not None:
        if current_user.rol != RolPersona.Administrador:
            raise HTTPException(status_code=403, detail="Solo los administradores pueden asignar valores de facturación")
        if data.valor_por_quilate is not None:
            ot.valor_por_quilate = data.valor_por_quilate
        if data.fecha_facturacion is not None:
            ot.fecha_facturacion = data.fecha_facturacion

    if not data.identidad_verificada:
        raise HTTPException(
            status_code=400,
            detail="Debe confirmar la verificación de la cédula física del autorizado para retiro",
        )

    portadores_autorizados = {l.portador_id for l in activos if l.portador_id is not None}
    if ot.responsable_entrega_id:
        portadores_autorizados.add(ot.responsable_entrega_id)

    target_entrega_id = data.responsable_entrega_id or ot.responsable_entrega_id or (
        next(iter(portadores_autorizados)) if portadores_autorizados else None
    )

    if current_user.rol != RolPersona.Administrador:
        if portadores_autorizados and target_entrega_id not in portadores_autorizados:
            raise HTTPException(
                status_code=403,
                detail="Solo puede retirar la mercancía el Portador autorizado en la recepción de los lotes",
            )

    if data.rucom is not None:
        ot.rucom = data.rucom.strip() or None
    ot.responsable_entrega_id = target_entrega_id
    ot.quilates_entregados = derived_quilates
    ot.piedras_entregadas = derived_piedras

    ot.piedras_aceite_resina_no_endurecida = data.piedras_aceite_resina_no_endurecida
    ot.quilates_aceite_resina_no_endurecida = data.quilates_aceite_resina_no_endurecida
    ot.piedras_resina_endurecida = data.piedras_resina_endurecida
    ot.quilates_resina_endurecida = data.quilates_resina_endurecida
    ot.piedras_sin_especificar = data.piedras_sin_especificar
    ot.quilates_sin_especificar = data.quilates_sin_especificar
    ot.piedras_sin_tratamiento = data.piedras_sin_tratamiento
    ot.quilates_sin_tratamiento = data.quilates_sin_tratamiento
    ot.desglose_figuras = (
        [item.model_dump() for item in data.desglose_figuras]
        if data.desglose_figuras is not None
        else None
    )

    ot.nota_proceso = data.nota_proceso
    ot.nota_figuras = data.nota_figuras
    ot.fecha_entrega = datetime.now(timezone.utc)
    ot.estado = EstadoOrdenTrabajo.Entregada

    if any(l.total_facturar is not None for l in activos):
        ot.total_facturar = round(sum(l.total_facturar or 0.0 for l in activos), 2)
    elif ot.valor_por_quilate is not None:
        ot.total_facturar = round(ot.quilates_entregados * ot.valor_por_quilate, 2)

    db.commit()
    db.refresh(ot)
    return filter_fields_for_role("OrdenTrabajo", _serialize_orden(ot, db), current_user.rol)


@router.patch("/{id}/facturacion", response_model=OrdenTrabajoResponse)
def update_orden_facturacion(
    id: str,
    data: OrdenTrabajoFacturacionUpdate,
    db: Session = Depends(get_db),
    current_user: Persona = Depends(get_current_user),
):
    if current_user.rol != RolPersona.Administrador:
        raise HTTPException(status_code=403, detail="Solo los administradores pueden editar datos de facturación")

    ot = db.query(OrdenTrabajo).filter(OrdenTrabajo.id == id).first()
    if not ot:
        raise HTTPException(status_code=404, detail="Orden de trabajo no encontrada")

    if data.rucom is not None:
        ot.rucom = data.rucom.strip() or None
    if data.valor_por_quilate is not None:
        ot.valor_por_quilate = data.valor_por_quilate
        if ot.quilates_entregados is not None:
            ot.total_facturar = round(ot.quilates_entregados * ot.valor_por_quilate, 2)
    if data.fecha_facturacion is not None:
        ot.fecha_facturacion = data.fecha_facturacion
    if data.nota_proceso is not None:
        ot.nota_proceso = data.nota_proceso
    if data.nota_figuras is not None:
        ot.nota_figuras = data.nota_figuras

    db.commit()
    db.refresh(ot)
    return filter_fields_for_role("OrdenTrabajo", _serialize_orden(ot, db), current_user.rol)


@router.post("/{id}/anular")
def anular_orden(
    id: str,
    data: LoteAnular,
    db: Session = Depends(get_db),
    current_user: Persona = Depends(get_current_user),
):
    if current_user.rol != RolPersona.Administrador:
        raise HTTPException(status_code=403, detail="Solo los administradores pueden anular órdenes")
    ot = db.query(OrdenTrabajo).filter(OrdenTrabajo.id == id).first()
    if not ot:
        raise HTTPException(status_code=404, detail="Orden de trabajo no encontrada")
    if not data.nota or not data.nota.strip():
        raise HTTPException(status_code=422, detail="El motivo es obligatorio para anular")

    ot.estado = EstadoOrdenTrabajo.Anulada
    for lote in db.query(Lote).filter(Lote.orden_trabajo_id == ot.id).all():
        lote.is_active = 0
        lote.motivo_anulacion = data.nota
    db.commit()
    return {"message": "Orden de trabajo anulada exitosamente", "estado": "Anulada"}
