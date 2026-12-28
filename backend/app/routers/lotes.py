from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from datetime import datetime, timezone
from typing import List
from app.database import get_db
from app.models import (
    Lote,
    Piedra,
    Persona,
    EstadoPiedra,
    HistorialEstadoPiedra,
    RolPersona,
    CalidadLote,
    ModoConteoLote,
    OrdenTrabajo,
    EstadoOrdenTrabajo,
    EntregaLote,
    NotaLote,
    RegistroRecorteLote,
)
from app.schemas.base import (
    LoteCreate,
    LoteUpdate,
    LoteResponse,
    LoteDetailResponse,
    LoteAnular,
    LoteEstadoUpdate,
    LoteProgramacionDesbasteUpdate,
    LoteRecorteCreate,
    BatchPiedraEstadoRequest,
    HistorialEstadoResponse,
    NotaLoteCreate,
    NotaLoteUpdate,
    NotaLoteResponse,
    EntregaLoteCreate,
    EntregaLoteResponse,
    PiedraQRResponse,
    RegistroRecorteLoteResponse,
)
from app.utils.security import generate_qr_token
from app.auth import get_current_user
from app.utils.field_access import filter_fields_for_role
from app.routers.ordenes import next_sequence_id, recalculate_orden_totals
from app.routers.piedras import (
    apply_piedra_estado_transition,
    get_latest_historial,
    lote_has_tratamiento,
    require_workshop_role,
    serialize_registro_recorte,
    _serialize_historial_item,
)

router = APIRouter(prefix="/lotes", tags=["lotes"])

DESK_ROLES = (RolPersona.Administrador, RolPersona.Operador)


def require_desk_role(current_user) -> None:
    if current_user.rol not in DESK_ROLES:
        raise HTTPException(
            status_code=403,
            detail="Solo Administradores u Operadores pueden realizar operaciones de recepción o entrega.",
        )


def _validate_portador(portador_id: int, db: Session) -> Persona:
    portador = db.query(Persona).filter(Persona.id == portador_id).first()
    if not portador:
        raise HTTPException(status_code=404, detail="Portador no encontrado")
    if portador.rol != RolPersona.Portador:
        raise HTTPException(status_code=422, detail="La persona asignada debe tener rol Portador")
    if not portador.cedula or not portador.cedula.strip():
        raise HTTPException(status_code=422, detail="El Portador debe tener cédula registrada")
    return portador


def _serialize_nota(nota: NotaLote) -> dict:
    return {
        "id": nota.id,
        "lote_id": nota.lote_id,
        "autor_id": nota.autor_id,
        "autor_nombre": nota.autor.nombre if nota.autor else None,
        "entrega_id": nota.entrega_id,
        "contenido": nota.contenido,
        "fecha_creacion": nota.fecha_creacion,
        "fecha_actualizacion": nota.fecha_actualizacion,
    }


def _serialize_entrega(entrega: EntregaLote) -> dict:
    return {
        "id": entrega.id,
        "lote_id": entrega.lote_id,
        "portador_id": entrega.portador_id,
        "portador_nombre": entrega.portador.nombre if entrega.portador else None,
        "portador_cedula": entrega.portador.cedula if entrega.portador else None,
        "responsable_entrega_id": entrega.responsable_entrega_id,
        "responsable_entrega_nombre": entrega.responsable_entrega.nombre if entrega.responsable_entrega else None,
        "piedras_entregadas": entrega.piedras_entregadas,
        "quilates_entregados": entrega.quilates_entregados,
        "foto_url": entrega.foto_url,
        "notas": entrega.notas,
        "identidad_verificada": entrega.identidad_verificada,
        "fecha_entrega": entrega.fecha_entrega,
    }


def _serialize_lote_detail(lote: Lote, db: Session, include_piedras: bool = True) -> dict:
    piedras_detalles = []
    if include_piedras:
        for piedra in lote.piedras:
            historial = get_latest_historial(db, piedra.id)
            piedras_detalles.append({
                "id": piedra.id,
                "estado_actual": piedra.estado_actual,
                "piedra_padre_id": piedra.piedra_padre_id,
                "peso_ct": historial.peso_ct if historial else None,
                "tallador_id": historial.tallador_id if historial else None,
                "plan_corte": historial.plan_corte if historial else None,
                "proceso_id": historial.proceso_id if historial else None,
            })

    notas = (
        db.query(NotaLote)
        .filter(NotaLote.lote_id == lote.id)
        .order_by(NotaLote.fecha_creacion.asc(), NotaLote.id.asc())
        .all()
    )
    entregas = (
        db.query(EntregaLote)
        .filter(EntregaLote.lote_id == lote.id)
        .order_by(EntregaLote.fecha_entrega.asc(), EntregaLote.id.asc())
        .all()
    )
    registros_recortes = (
        db.query(RegistroRecorteLote)
        .filter(RegistroRecorteLote.lote_id == lote.id)
        .order_by(RegistroRecorteLote.fecha_registro.asc(), RegistroRecorteLote.id.asc())
        .all()
    )
    ultima_nota = notas[-1].contenido if notas else None

    return {
        "id": lote.id,
        "cliente_id": lote.cliente_id,
        "cliente_nombre": lote.cliente.nombre if lote.cliente else None,
        "cantidad_piedras": lote.cantidad_piedras,
        "peso_total_ct": lote.peso_total_ct,
        "tipo_piedra": lote.tipo_piedra,
        "calidad": lote.calidad,
        "trazabilidad_por_pieza": bool(lote.trazabilidad_por_pieza or lote.calidad == CalidadLote.Fina),
        "modo_conteo": lote.modo_conteo or ModoConteoLote.Especifico,
        "peso_piedra_muestra_ct": lote.peso_piedra_muestra_ct,
        "estado_granel": lote.estado_granel,
        "responsable_id": lote.responsable_id,
        "responsable_nombre": lote.responsable.nombre if lote.responsable else None,
        "portador_id": lote.portador_id,
        "portador_nombre": lote.portador.nombre if lote.portador else None,
        "portador_cedula": lote.portador.cedula if lote.portador else None,
        "fecha_registro": lote.fecha_registro,
        "orden_fecha_recepcion": lote.orden_trabajo.fecha_recepcion if lote.orden_trabajo else None,
        "qr_token": lote.qr_token,
        "is_active": lote.is_active,
        "motivo_anulacion": lote.motivo_anulacion,
        "orden_trabajo_id": lote.orden_trabajo_id,
        "valor_por_quilate": lote.valor_por_quilate,
        "total_facturar": lote.total_facturar,
        "quilates_entregados": lote.quilates_entregados or 0.0,
        "piedras_entregadas": lote.piedras_entregadas or 0,
        "foto_url": lote.foto_url,
        "motivo_discrepancia": lote.motivo_discrepancia,
        "ultima_nota": ultima_nota,
        "fecha_entrega": lote.fecha_entrega,
        "aprovechamiento_recortes": bool(lote.aprovechamiento_recortes),
        "piedras_recortes": lote.piedras_recortes or 0,
        "fecha_programada_desbaste": lote.fecha_programada_desbaste,
        "fecha_aprobacion_talla": lote.fecha_aprobacion_talla,
        "aprobacion_talla_medio": lote.aprobacion_talla_medio,
        "notas": [_serialize_nota(n) for n in notas],
        "entregas": [_serialize_entrega(e) for e in entregas],
        "piedras": piedras_detalles,
        "registros_recortes": [serialize_registro_recorte(r) for r in registros_recortes],
    }


@router.get("/", response_model=List[LoteDetailResponse])
def list_lotes(db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    lotes = db.query(Lote).order_by(Lote.fecha_registro.desc()).all()
    payload = [_serialize_lote_detail(l, db, include_piedras=False) for l in lotes]
    return filter_fields_for_role("Lote", payload, current_user.rol)


@router.post("/", response_model=LoteResponse)
def create_lote(lote_data: LoteCreate, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    require_desk_role(current_user)
    _validate_portador(lote_data.portador_id, db)

    if lote_data.valor_por_quilate is not None and current_user.rol != RolPersona.Administrador:
        raise HTTPException(status_code=403, detail="Solo los administradores pueden asignar valor por quilate")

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
        trazabilidad_por_pieza=bool(lote_data.trazabilidad_por_pieza or lote_data.calidad == CalidadLote.Fina),
        modo_conteo=lote_data.modo_conteo,
        peso_piedra_muestra_ct=lote_data.peso_piedra_muestra_ct,
        estado_granel="Recibido",
        responsable_id=lote_data.responsable_id,
        portador_id=lote_data.portador_id,
        valor_por_quilate=lote_data.valor_por_quilate,
        foto_url=lote_data.foto_url,
        qr_token=lote_qr,
    )
    db.add(nuevo_lote)
    db.flush()

    recalculate_orden_totals(ot, db)

    piedras_generadas = []
    if nuevo_lote.trazabilidad_por_pieza:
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
            "trazabilidad_por_pieza": bool(nuevo_lote.trazabilidad_por_pieza),
            "modo_conteo": nuevo_lote.modo_conteo,
            "peso_piedra_muestra_ct": nuevo_lote.peso_piedra_muestra_ct,
            "cantidad_piedras": nuevo_lote.cantidad_piedras,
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
    if data.trazabilidad_por_pieza is not None and data.trazabilidad_por_pieza != bool(lote.trazabilidad_por_pieza):
        raise HTTPException(
            status_code=400,
            detail="No se puede cambiar el modo de trazabilidad (por pieza vs. a granel) después de crear el lote",
        )
    if data.portador_id is not None:
        _validate_portador(data.portador_id, db)
        lote.portador_id = data.portador_id

    db.commit()
    db.refresh(lote)
    return get_lote(id, db, current_user)


@router.patch("/{id}/estado", response_model=LoteDetailResponse)
def update_lote_estado(
    id: str,
    data: LoteEstadoUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    require_workshop_role(current_user)
    if current_user.rol == RolPersona.Tallador and (
        data.valor_por_quilate is not None
        or data.quilates_entregados is not None
        or data.piedras_entregadas is not None
    ):
        raise HTTPException(
            status_code=403,
            detail="El rol Tallador solo puede actualizar estado_granel o foto_url del lote",
        )

    lote = db.query(Lote).filter(Lote.id == id).first()
    if not lote:
        raise HTTPException(status_code=404, detail="Lote no encontrado")
    if lote.is_active == 0:
        raise HTTPException(status_code=400, detail="No se puede modificar un lote anulado")
    if lote.estado_granel == "Entregado" and data.estado_granel is not None and data.estado_granel != "Entregado":
        raise HTTPException(status_code=400, detail="Un lote entregado no puede volver a estados anteriores")

    if data.estado_granel is not None:
        if data.estado_granel not in ("Recibido", "EnProceso"):
            raise HTTPException(status_code=422, detail="estado_granel debe ser 'Recibido' o 'EnProceso'")
        lote.estado_granel = data.estado_granel

    if data.foto_url is not None:
        lote.foto_url = data.foto_url

    if data.valor_por_quilate is not None:
        if current_user.rol != RolPersona.Administrador:
            raise HTTPException(status_code=403, detail="Solo los administradores pueden asignar valor por quilate")
        lote.valor_por_quilate = data.valor_por_quilate
        if lote.quilates_entregados is not None and lote.quilates_entregados > 0:
            lote.total_facturar = round(lote.quilates_entregados * lote.valor_por_quilate, 2)

    if data.quilates_entregados is not None or data.piedras_entregadas is not None:
        if lote.estado_granel != "EnProceso":
            raise HTTPException(status_code=400, detail="Solo se pueden editar entregas parciales en estado 'EnProceso'")
        if data.piedras_entregadas is not None:
            if lote.calidad == CalidadLote.Fina:
                max_fina = len(lote.piedras) if lote.piedras else lote.cantidad_piedras
                if data.piedras_entregadas > max_fina:
                    raise HTTPException(status_code=400, detail="Las piedras entregadas no pueden superar el total de piedras del lote Fina")
            elif (
                lote.modo_conteo != ModoConteoLote.Estimado
                and not lote.aprovechamiento_recortes
                and data.piedras_entregadas > lote.cantidad_piedras
            ):
                raise HTTPException(status_code=400, detail="Las piedras entregadas no pueden superar el total del lote")
            lote.piedras_entregadas = data.piedras_entregadas
        if data.quilates_entregados is not None:
            if round(data.quilates_entregados, 4) > round(lote.peso_total_ct, 4):
                raise HTTPException(status_code=400, detail="Los quilates entregados no pueden superar el peso total del lote")
            lote.quilates_entregados = round(data.quilates_entregados, 4)
            if lote.valor_por_quilate is not None:
                lote.total_facturar = round(lote.quilates_entregados * lote.valor_por_quilate, 2)

    db.flush()
    if lote.orden_trabajo_id:
        ot = db.query(OrdenTrabajo).filter(OrdenTrabajo.id == lote.orden_trabajo_id).first()
        if ot:
            recalculate_orden_totals(ot, db)

    db.commit()
    db.refresh(lote)
    return get_lote(id, db, current_user)


@router.post("/{id}/notas", response_model=NotaLoteResponse)
def create_nota_lote(
    id: str,
    data: NotaLoteCreate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    require_workshop_role(current_user)
    lote = db.query(Lote).filter(Lote.id == id).first()
    if not lote:
        raise HTTPException(status_code=404, detail="Lote no encontrado")
    if lote.is_active == 0:
        raise HTTPException(status_code=400, detail="No se pueden agregar notas a un lote anulado")
    if lote.estado_granel == "Entregado":
        raise HTTPException(status_code=400, detail="No se pueden agregar notas a un lote ya entregado")
    if not data.contenido.strip():
        raise HTTPException(status_code=422, detail="El contenido de la nota es obligatorio")

    nota = NotaLote(
        lote_id=lote.id,
        autor_id=current_user.id,
        entrega_id=None,
        contenido=data.contenido.strip(),
    )
    db.add(nota)
    db.commit()
    db.refresh(nota)
    return filter_fields_for_role("NotaLote", _serialize_nota(nota), current_user.rol)


@router.put("/{id}/notas/{nota_id}", response_model=NotaLoteResponse)
def update_nota_lote(
    id: str,
    nota_id: int,
    data: NotaLoteUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    require_workshop_role(current_user)
    lote = db.query(Lote).filter(Lote.id == id).first()
    if not lote:
        raise HTTPException(status_code=404, detail="Lote no encontrado")
    if lote.is_active == 0:
        raise HTTPException(status_code=400, detail="No se pueden editar notas de un lote anulado")
    if lote.estado_granel == "Entregado":
        raise HTTPException(status_code=400, detail="No se pueden editar notas de un lote ya entregado")

    nota = db.query(NotaLote).filter(NotaLote.id == nota_id, NotaLote.lote_id == id).first()
    if not nota:
        raise HTTPException(status_code=404, detail="Nota no encontrada")
    if nota.entrega_id is not None:
        raise HTTPException(status_code=400, detail="Las notas asociadas a una entrega son inmutables")
    if not data.contenido.strip():
        raise HTTPException(status_code=422, detail="El contenido de la nota es obligatorio")

    nota.contenido = data.contenido.strip()
    nota.fecha_actualizacion = datetime.now(timezone.utc)
    db.commit()
    db.refresh(nota)
    return filter_fields_for_role("NotaLote", _serialize_nota(nota), current_user.rol)


@router.get("/{id}/piedras-qr", response_model=List[PiedraQRResponse])
def get_lote_piedras_qr(
    id: str,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    if current_user.rol not in DESK_ROLES:
        raise HTTPException(
            status_code=403,
            detail="Solo administradores u operadores pueden imprimir los QRs individuales del lote",
        )

    lote = db.query(Lote).filter(Lote.id == id).first()
    if not lote:
        raise HTTPException(status_code=404, detail="Lote no encontrado")

    return [
        {"id": p.id, "qr_token": p.qr_token}
        for p in lote.piedras
        if p.qr_token
    ]


@router.patch("/{id}/programacion-desbaste", response_model=LoteDetailResponse)
def update_lote_programacion_desbaste(
    id: str,
    data: LoteProgramacionDesbasteUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Registra o actualiza la fecha programada de desbaste y la aprobación de talla del cliente."""
    require_desk_role(current_user)

    lote = db.query(Lote).filter(Lote.id == id).first()
    if not lote:
        raise HTTPException(status_code=404, detail="Lote no encontrado")
    if lote.is_active == 0:
        raise HTTPException(status_code=400, detail="No se puede modificar un lote anulado")
    if lote.estado_granel == "Entregado":
        raise HTTPException(status_code=400, detail="No se puede modificar un lote ya entregado")

    fields_set = data.model_fields_set
    if "fecha_programada_desbaste" in fields_set:
        lote.fecha_programada_desbaste = data.fecha_programada_desbaste
    if "fecha_aprobacion_talla" in fields_set:
        lote.fecha_aprobacion_talla = data.fecha_aprobacion_talla
    if "aprobacion_talla_medio" in fields_set:
        lote.aprobacion_talla_medio = data.aprobacion_talla_medio

    db.commit()
    db.refresh(lote)
    return filter_fields_for_role("Lote", _serialize_lote_detail(lote, db), current_user.rol)


@router.post("/{id}/recortes", response_model=RegistroRecorteLoteResponse)
def create_recorte_lote(
    id: str,
    data: LoteRecorteCreate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    require_workshop_role(current_user)
    lote = db.query(Lote).filter(Lote.id == id).first()
    if not lote:
        raise HTTPException(status_code=404, detail="Lote no encontrado")
    if lote.is_active == 0:
        raise HTTPException(status_code=400, detail="No se pueden registrar recortes en un lote anulado")
    if lote.estado_granel not in ("Recibido", "EnProceso"):
        raise HTTPException(status_code=400, detail="Solo se pueden registrar recortes mientras el lote está en Recibido o EnProceso")
    if lote.calidad == CalidadLote.Fina:
        raise HTTPException(
            status_code=422,
            detail="Para lotes de calidad Fina, registre el recorte directamente sobre la piedra individual (/piedras/{id}/split)",
        )
    if data.peso_recortes_ct is not None and round(data.peso_recortes_ct, 4) > round(lote.peso_total_ct, 4):
        raise HTTPException(
            status_code=400,
            detail=f"El peso de recortes ({data.peso_recortes_ct} ct) no puede superar el peso total del lote ({lote.peso_total_ct} ct)",
        )

    lote.aprovechamiento_recortes = True
    if lote.estado_granel == "Recibido":
        lote.estado_granel = "EnProceso"
    if data.cantidad_recortes is not None:
        lote.piedras_recortes = (lote.piedras_recortes or 0) + data.cantidad_recortes

    reg = RegistroRecorteLote(
        lote_id=lote.id,
        piedra_madre_id=None,
        entrega_id=None,
        autor_id=current_user.id,
        cantidad_recortes=data.cantidad_recortes or 0,
        peso_recortes_ct=round(data.peso_recortes_ct, 4) if data.peso_recortes_ct is not None else None,
        nota=data.nota,
        foto_url=data.foto_url,
    )
    db.add(reg)
    db.commit()
    db.refresh(reg)
    return filter_fields_for_role("RegistroRecorteLote", serialize_registro_recorte(reg), current_user.rol)


@router.post("/{id}/entregas", response_model=EntregaLoteResponse)
def create_entrega_lote(
    id: str,
    data: EntregaLoteCreate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    require_desk_role(current_user)
    lote = db.query(Lote).filter(Lote.id == id).first()
    if not lote:
        raise HTTPException(status_code=404, detail="Lote no encontrado")
    if lote.is_active == 0:
        raise HTTPException(status_code=400, detail="No se pueden registrar entregas en un lote anulado")
    if lote.estado_granel == "Entregado":
        raise HTTPException(status_code=400, detail="Este lote ya fue entregado en su totalidad")
    if not data.identidad_verificada:
        raise HTTPException(
            status_code=400,
            detail="Debe confirmar la verificación de la cédula física del portador",
        )

    is_fina = lote.calidad == CalidadLote.Fina
    is_trazable = bool(lote.trazabilidad_por_pieza) or is_fina
    if is_trazable and data.aprovechamiento_recortes is True:
        raise HTTPException(
            status_code=422,
            detail="En lotes con trazabilidad por pieza los recortes deben registrarse directamente sobre la piedra (/piedras/{id}/split)",
        )

    target_portador_id = data.portador_id or lote.portador_id
    if not target_portador_id:
        raise HTTPException(status_code=422, detail="Se requiere un portador autorizado para la entrega")
    _validate_portador(target_portador_id, db)

    if current_user.rol != RolPersona.Administrador and lote.portador_id and target_portador_id != lote.portador_id:
        raise HTTPException(
            status_code=403,
            detail="Solo puede retirar la mercancía el Portador autorizado en la recepción del lote",
        )

    es_estimado = lote.modo_conteo == ModoConteoLote.Estimado
    new_piedras = (lote.piedras_entregadas or 0) + data.piedras_entregadas
    new_quilates = round((lote.quilates_entregados or 0.0) + data.quilates_entregados, 4)

    has_trat = lote_has_tratamiento(db, lote)
    max_peso_lote = round(lote.peso_total_ct * 1.10, 4) if has_trat else round(lote.peso_total_ct, 4)
    if round(new_quilates, 4) > max_peso_lote:
        raise HTTPException(
            status_code=400,
            detail=f"Los quilates entregados acumulados ({new_quilates} ct) superan el peso máximo del lote ({max_peso_lote} ct)",
        )

    piedras_a_entregar: list[Piedra] = []
    total_esperado_trazable = len(lote.piedras) if (is_trazable and lote.piedras) else lote.cantidad_piedras
    wants_recorte_log = (
        not is_trazable
        and (
            bool(data.aprovechamiento_recortes)
            or bool(data.foto_aprovechamiento_url)
            or bool(data.nota_aprovechamiento and data.nota_aprovechamiento.strip())
        )
    )

    if is_trazable:
        if new_piedras > total_esperado_trazable:
            raise HTTPException(
                status_code=400,
                detail=f"Las piedras entregadas acumuladas ({new_piedras}) superan el total de piedras registradas en el lote ({total_esperado_trazable})",
            )
        if data.piedra_ids is not None and len(data.piedra_ids) > 0:
            if len(data.piedra_ids) != len(set(data.piedra_ids)):
                raise HTTPException(status_code=422, detail="No se permiten códigos de piedra duplicados en piedra_ids")
            if len(data.piedra_ids) != data.piedras_entregadas:
                raise HTTPException(
                    status_code=422,
                    detail=f"La cantidad de piedra_ids ({len(data.piedra_ids)}) debe coincidir con piedras_entregadas ({data.piedras_entregadas})",
                )
            for pid in data.piedra_ids:
                piedra = db.query(Piedra).filter(Piedra.id == pid, Piedra.lote_id == lote.id).first()
                if not piedra:
                    raise HTTPException(status_code=404, detail=f"Piedra {pid} no encontrada en este lote")
                if piedra.estado_actual == EstadoPiedra.Entregado:
                    raise HTTPException(status_code=400, detail=f"La piedra {pid} ya fue entregada")
                piedras_a_entregar.append(piedra)

        if new_piedras < total_esperado_trazable and data.cerrar_lote:
            if not data.motivo_discrepancia or not data.motivo_discrepancia.strip():
                raise HTTPException(
                    status_code=422,
                    detail="El motivo de discrepancia es obligatorio para cerrar el lote con menos piedras de las recibidas",
                )
    else:
        if wants_recorte_log:
            if not data.nota_aprovechamiento or not data.nota_aprovechamiento.strip():
                raise HTTPException(
                    status_code=422,
                    detail="La nota interna de aprovechamiento es obligatoria al registrar recortes en la entrega",
                )
            if data.peso_recortes_ct is not None:
                if round(data.peso_recortes_ct, 4) > round(data.quilates_entregados, 4):
                    raise HTTPException(
                        status_code=422,
                        detail="El peso de los recortes no puede superar los quilates de esta entrega",
                    )
                if round(data.peso_recortes_ct, 4) > round(lote.peso_total_ct, 4):
                    raise HTTPException(
                        status_code=400,
                        detail=f"El peso de los recortes ({data.peso_recortes_ct} ct) supera el peso del lote ({lote.peso_total_ct} ct)",
                    )

        es_aprovechamiento = bool(lote.aprovechamiento_recortes) or bool(data.aprovechamiento_recortes)
        if not es_estimado and not es_aprovechamiento and new_piedras > lote.cantidad_piedras:
            raise HTTPException(
                status_code=400,
                detail=f"Las piedras entregadas acumuladas ({new_piedras}) superan el total del lote ({lote.cantidad_piedras})",
            )
        if not es_estimado and new_piedras < lote.cantidad_piedras and data.cerrar_lote:
            if not data.motivo_discrepancia or not data.motivo_discrepancia.strip():
                raise HTTPException(
                    status_code=422,
                    detail="El motivo de discrepancia es obligatorio para cerrar el lote con menos piedras de las recibidas",
                )

    for piedra in piedras_a_entregar:
        last_hist = get_latest_historial(db, piedra.id)
        last_foto_url = last_hist.foto_url if last_hist else None
        last_fotos_urls = (
            list(last_hist.fotos_urls)
            if last_hist and last_hist.fotos_urls is not None
            else ([last_foto_url] if last_foto_url else [])
        )
        piedra.estado_actual = EstadoPiedra.Entregado
        db.add(
            HistorialEstadoPiedra(
                piedra_id=piedra.id,
                estado_registrado=EstadoPiedra.Entregado,
                peso_ct=last_hist.peso_ct if last_hist else None,
                longitud_mm=last_hist.longitud_mm if last_hist else None,
                ancho_mm=last_hist.ancho_mm if last_hist else None,
                profundo_mm=last_hist.profundo_mm if last_hist else None,
                plan_corte=last_hist.plan_corte if last_hist else None,
                proceso_id=last_hist.proceso_id if last_hist else None,
                ubicacion_id=last_hist.ubicacion_id if last_hist else None,
                tallador_id=last_hist.tallador_id if last_hist else None,
                foto_url=last_foto_url,
                fotos_urls=last_fotos_urls,
                notas=data.notas.strip() if data.notas and data.notas.strip() else "Entregado en lote",
            )
        )

    now = datetime.now(timezone.utc)
    entrega = EntregaLote(
        lote_id=lote.id,
        portador_id=target_portador_id,
        responsable_entrega_id=current_user.id,
        piedras_entregadas=data.piedras_entregadas,
        quilates_entregados=round(data.quilates_entregados, 4),
        foto_url=data.foto_url,
        notas=data.notas.strip() if data.notas and data.notas.strip() else None,
        identidad_verificada=data.identidad_verificada,
        fecha_entrega=now,
    )
    db.add(entrega)
    db.flush()

    if data.notas and data.notas.strip():
        db.add(
            NotaLote(
                lote_id=lote.id,
                autor_id=current_user.id,
                entrega_id=entrega.id,
                contenido=data.notas.strip(),
            )
        )

    if wants_recorte_log:
        lote.aprovechamiento_recortes = True
        if data.cantidad_recortes is not None:
            lote.piedras_recortes = (lote.piedras_recortes or 0) + data.cantidad_recortes
        db.add(
            RegistroRecorteLote(
                lote_id=lote.id,
                piedra_madre_id=None,
                entrega_id=entrega.id,
                autor_id=current_user.id,
                cantidad_recortes=data.cantidad_recortes or 0,
                peso_recortes_ct=round(data.peso_recortes_ct, 4) if data.peso_recortes_ct is not None else None,
                nota=data.nota_aprovechamiento.strip(),
                foto_url=data.foto_aprovechamiento_url,
            )
        )

    if data.foto_url:
        lote.foto_url = data.foto_url

    lote.piedras_entregadas = new_piedras
    lote.quilates_entregados = new_quilates

    if is_trazable:
        if new_piedras == total_esperado_trazable:
            lote.estado_granel = "Entregado"
            lote.fecha_entrega = now
        elif data.cerrar_lote:
            if data.motivo_discrepancia and data.motivo_discrepancia.strip():
                lote.motivo_discrepancia = data.motivo_discrepancia.strip()
            lote.estado_granel = "Entregado"
            lote.fecha_entrega = now
        else:
            lote.estado_granel = "EnProceso"
    else:
        es_aprovechamiento_actual = bool(lote.aprovechamiento_recortes)
        if not es_estimado and not es_aprovechamiento_actual and new_piedras == lote.cantidad_piedras:
            lote.estado_granel = "Entregado"
            lote.fecha_entrega = now
        elif data.cerrar_lote:
            if data.motivo_discrepancia and data.motivo_discrepancia.strip():
                lote.motivo_discrepancia = data.motivo_discrepancia.strip()
            lote.estado_granel = "Entregado"
            lote.fecha_entrega = now
        else:
            lote.estado_granel = "EnProceso"

    if lote.valor_por_quilate is not None:
        lote.total_facturar = round(lote.quilates_entregados * lote.valor_por_quilate, 2)

    db.flush()
    if lote.orden_trabajo_id:
        ot = db.query(OrdenTrabajo).filter(OrdenTrabajo.id == lote.orden_trabajo_id).first()
        if ot:
            recalculate_orden_totals(ot, db)

    db.commit()
    db.refresh(entrega)
    return filter_fields_for_role("EntregaLote", _serialize_entrega(entrega), current_user.rol)


@router.get("/{id}", response_model=LoteDetailResponse)
def get_lote(id: str, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    lote = db.query(Lote).filter(Lote.id == id).first()
    if not lote:
        raise HTTPException(status_code=404, detail="Lote no encontrado")

    return filter_fields_for_role(
        "Lote",
        _serialize_lote_detail(lote, db, include_piedras=True),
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


@router.post("/{id}/piedras/batch-estado", response_model=List[HistorialEstadoResponse])
def batch_update_piedras_estado(
    id: str,
    data: BatchPiedraEstadoRequest,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    require_workshop_role(current_user)
    lote = db.query(Lote).filter(Lote.id == id).first()
    if not lote:
        raise HTTPException(status_code=404, detail="Lote no encontrado")
    if lote.is_active == 0:
        raise HTTPException(status_code=400, detail="No se puede modificar un lote anulado")
    if not (lote.trazabilidad_por_pieza or lote.calidad == CalidadLote.Fina):
        raise HTTPException(status_code=400, detail="Este lote se gestiona a granel y no tiene piezas individuales")

    resultados = []
    for item in data.items:
        piedra = db.query(Piedra).filter(Piedra.id == item.piedra_id, Piedra.lote_id == lote.id).first()
        if not piedra:
            raise HTTPException(status_code=404, detail=f"Piedra {item.piedra_id} no encontrada en este lote")
        hist = apply_piedra_estado_transition(db, piedra, item, current_user, auto_commit=False)
        resultados.append(hist)

    db.commit()
    for hist in resultados:
        db.refresh(hist)

    return filter_fields_for_role(
        "HistorialEstadoPiedra",
        [_serialize_historial_item(h) for h in resultados],
        current_user.rol,
    )
