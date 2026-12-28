import re
from typing import Any, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models import (
    CalidadLote,
    EstadoOrdenTrabajo,
    EstadoPiedra,
    HistorialEstadoPiedra,
    Lote,
    OrdenTrabajo,
    Piedra,
    Proceso,
    RegistroRecorteLote,
    RolPersona,
)
from app.schemas.base import (
    DossierDimensionesResponse,
    DossierFotosResponse,
    HistorialEstadoResponse,
    PiedraDetailResponse,
    PiedraDossierResponse,
    PiedraEstadoUpdate,
    PiedraRevertirRequest,
    PiedraSplitRequest,
    PiedraSplitResponse,
    PlanCorteUpdate,
)
from app.utils.field_access import filter_fields_for_role
from app.utils.security import generate_qr_token, verify_qr_token

router = APIRouter(prefix="/piedras", tags=["piedras"])

WORKSHOP_ROLES = (RolPersona.Administrador, RolPersona.Operador, RolPersona.Tallador)
ESTADOS_ORDEN = [
    EstadoPiedra.Ingreso,
    EstadoPiedra.Tratamiento,
    EstadoPiedra.Desbaste,
    EstadoPiedra.Tallado,
    EstadoPiedra.Entregado,
]


def require_admin_role(current_user) -> None:
    if current_user.rol != RolPersona.Administrador:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Solo el rol Administrador puede realizar esta acción.",
        )


def _validate_lote_y_ot_abiertos(db: Session, piedra: Piedra) -> Optional[Lote]:
    lote = db.query(Lote).filter(Lote.id == piedra.lote_id).first()
    if lote and lote.is_active == 0:
        raise HTTPException(status_code=400, detail="No se puede modificar una piedra de un lote anulado")
    if lote and lote.estado_granel == "Entregado":
        raise HTTPException(status_code=400, detail="No se puede modificar una piedra de un lote ya entregado")
    if lote and lote.orden_trabajo_id:
        ot = db.query(OrdenTrabajo).filter(OrdenTrabajo.id == lote.orden_trabajo_id).first()
        if ot and ot.estado != EstadoOrdenTrabajo.Abierta:
            raise HTTPException(status_code=400, detail="No se puede modificar una piedra de una OT cerrada o anulada")
    return lote


def lote_has_tratamiento(
    db: Session,
    lote: Optional[Lote],
    extra_requiere_tratamiento: bool = False,
) -> bool:
    if extra_requiere_tratamiento:
        return True
    if not lote:
        return False
    piedra_ids = [p.id for p in lote.piedras]
    if not piedra_ids:
        return False
    has_trat = (
        db.query(HistorialEstadoPiedra.id)
        .filter(
            HistorialEstadoPiedra.piedra_id.in_(piedra_ids),
            (
                (HistorialEstadoPiedra.requiere_tratamiento == True)  # noqa: E712
                | (HistorialEstadoPiedra.estado_registrado == EstadoPiedra.Tratamiento)
            ),
        )
        .first()
    )
    return has_trat is not None


def _validate_lote_weight_limit(
    db: Session,
    lote: Optional[Lote],
    piedra_id: str,
    peso_ct: float,
    req_trat: bool = False,
) -> None:
    if not lote:
        return
    suma_otros = 0.0
    for otra_piedra in lote.piedras:
        if otra_piedra.id != piedra_id:
            otra_hist = get_latest_historial(db, otra_piedra.id)
            if otra_hist and otra_hist.peso_ct is not None:
                suma_otros += otra_hist.peso_ct

    has_trat = lote_has_tratamiento(db, lote, extra_requiere_tratamiento=req_trat)
    max_lote_peso = _max_peso_permitido(lote.peso_total_ct, has_trat)
    if round(suma_otros + peso_ct, 4) > max_lote_peso:
        msg = (
            f"La suma de los pesos ({round(suma_otros + peso_ct, 4)} ct) excede el peso máximo permitido con tratamiento del lote ({max_lote_peso} ct)"
            if has_trat
            else f"La suma de los pesos ({round(suma_otros + peso_ct, 4)} ct) excede el peso total del lote ({lote.peso_total_ct} ct)"
        )
        raise HTTPException(
            status_code=400,
            detail=msg,
        )


def require_workshop_role(current_user) -> None:
    if current_user.rol not in WORKSHOP_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No tienes permisos operativos para modificar o registrar trazabilidad.",
        )


def verify_stone_qr_if_restricted(piedra: Piedra, qr_token: Optional[str], current_user) -> None:
    if current_user.rol in (RolPersona.Operador, RolPersona.Tallador) and piedra.qr_token:
        if not qr_token or not verify_qr_token(piedra.id, qr_token):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Token QR no válido o ausente. Debe escanear el código QR físico original de la piedra.",
            )


def get_latest_historial(db: Session, piedra_id: str) -> Optional[HistorialEstadoPiedra]:
    return (
        db.query(HistorialEstadoPiedra)
        .filter(HistorialEstadoPiedra.piedra_id == piedra_id)
        .order_by(HistorialEstadoPiedra.fecha_actualizacion.desc(), HistorialEstadoPiedra.id.desc())
        .first()
    )


def _normalize_stage_photos(
    foto_url: Optional[str],
    fotos_urls: Optional[list[str]],
) -> tuple[Optional[str], list[str]]:
    """Normaliza las fotos de una etapa distinguiendo omisión (None) de descarte total ([])."""
    if fotos_urls is not None:
        cleaned_list = list(dict.fromkeys([u for u in fotos_urls if u]))
        primary = cleaned_list[0] if cleaned_list else None
        return primary, cleaned_list
    cleaned_list = [foto_url] if foto_url else []
    primary = foto_url if foto_url else None
    return primary, cleaned_list


def _extract_stage_fotos(hist: Optional[HistorialEstadoPiedra]) -> list[str]:
    if hist is None:
        return []
    if hist.fotos_urls is not None:
        return list(hist.fotos_urls)
    if hist.foto_url:
        return [hist.foto_url]
    return []


def _dedupe_str_list(items: Optional[list[str]]) -> list[str]:
    if not items:
        return []
    deduped: list[str] = []
    seen: set[str] = set()
    for item in items:
        cleaned = item.strip() if isinstance(item, str) else ""
        if cleaned and cleaned not in seen:
            seen.add(cleaned)
            deduped.append(cleaned)
    return deduped


def _max_peso_permitido(peso_ref: float, requiere_tratamiento: bool) -> float:
    return round(peso_ref * 1.10, 4) if requiere_tratamiento else round(peso_ref, 4)


def _resolve_tratamiento_para_estado(
    data: Any,
    ref_hist: Optional[HistorialEstadoPiedra],
    preserve_existing_photos: bool = False,
) -> tuple[bool, list[str], list[str]]:
    if data.requiere_tratamiento is None:
        if getattr(data, "estado", None) == EstadoPiedra.Tratamiento:
            req_trat = True
        else:
            req_trat = bool(ref_hist.requiere_tratamiento) if ref_hist else False
    else:
        req_trat = bool(data.requiere_tratamiento)

    if data.tipos_tratamiento is not None:
        tipos = _dedupe_str_list(data.tipos_tratamiento)
    elif req_trat and ref_hist and ref_hist.tipos_tratamiento:
        tipos = _dedupe_str_list(ref_hist.tipos_tratamiento)
    else:
        tipos = []

    if data.fotos_tratamiento_urls is not None:
        fotos_trat = _dedupe_str_list(data.fotos_tratamiento_urls)
    elif preserve_existing_photos and ref_hist and ref_hist.fotos_tratamiento_urls:
        fotos_trat = _dedupe_str_list(ref_hist.fotos_tratamiento_urls)
    else:
        fotos_trat = []

    return req_trat, tipos, fotos_trat


def _validate_rn02_peso(
    peso_valor: Optional[float],
    peso_ref: Optional[float],
    requiere_tratamiento: bool,
    error_detail: str,
) -> None:
    if peso_valor is None or peso_ref is None:
        return
    if round(peso_valor, 4) > _max_peso_permitido(peso_ref, requiere_tratamiento):
        raise HTTPException(status_code=400, detail=error_detail)


def _serialize_historial_item(hist: HistorialEstadoPiedra) -> dict[str, Any]:
    """Serializa un registro de historial normalizando fotos_urls en registros legacy."""
    fotos_urls = _extract_stage_fotos(hist)
    foto_url = hist.foto_url if hist.foto_url is not None else (fotos_urls[0] if fotos_urls else None)
    return {
        "id": hist.id,
        "piedra_id": hist.piedra_id,
        "estado_registrado": hist.estado_registrado,
        "peso_ct": hist.peso_ct,
        "longitud_mm": hist.longitud_mm,
        "ancho_mm": hist.ancho_mm,
        "profundo_mm": hist.profundo_mm,
        "plan_corte": hist.plan_corte,
        "proceso_id": hist.proceso_id,
        "ubicacion_id": hist.ubicacion_id,
        "tallador_id": hist.tallador_id,
        "foto_url": foto_url,
        "fotos_urls": fotos_urls,
        "notas": hist.notas,
        "requiere_tratamiento": bool(hist.requiere_tratamiento),
        "tipos_tratamiento": list(hist.tipos_tratamiento) if hist.tipos_tratamiento is not None else [],
        "peso_post_tratamiento_ct": hist.peso_post_tratamiento_ct,
        "notas_tratamiento": hist.notas_tratamiento,
        "fotos_tratamiento_urls": list(hist.fotos_tratamiento_urls) if hist.fotos_tratamiento_urls is not None else [],
        "fecha_actualizacion": hist.fecha_actualizacion,
    }


def _resolve_plan_corte_para_estado(
    db: Session,
    piedra_id: str,
    estado: EstadoPiedra,
    plan_corte: Optional[str],
    proceso_id: Optional[int],
) -> Optional[str]:
    """Resuelve plan_corte desde Proceso.nombre si se envía proceso_id y aplica herencia RN-04 en Desbaste."""
    resolved = plan_corte.strip() if isinstance(plan_corte, str) else plan_corte
    if proceso_id is not None and not resolved:
        proceso = db.query(Proceso).filter(Proceso.id == proceso_id).first()
        if not proceso:
            raise HTTPException(status_code=404, detail="Proceso no encontrado")
        resolved = proceso.nombre

    if estado != EstadoPiedra.Ingreso and not resolved:
        latest_hist = get_latest_historial(db, piedra_id)
        if latest_hist and latest_hist.plan_corte:
            resolved = latest_hist.plan_corte
        elif estado == EstadoPiedra.Desbaste:
            ingreso_hist = (
                db.query(HistorialEstadoPiedra)
                .filter(
                    HistorialEstadoPiedra.piedra_id == piedra_id,
                    HistorialEstadoPiedra.estado_registrado == EstadoPiedra.Ingreso,
                )
                .order_by(HistorialEstadoPiedra.fecha_actualizacion.asc(), HistorialEstadoPiedra.id.asc())
                .first()
            )
            if ingreso_hist:
                resolved = ingreso_hist.plan_corte
    return resolved


def serialize_registro_recorte(reg: RegistroRecorteLote) -> dict:
    return {
        "id": reg.id,
        "lote_id": reg.lote_id,
        "piedra_madre_id": reg.piedra_madre_id,
        "entrega_id": reg.entrega_id,
        "autor_id": reg.autor_id,
        "autor_nombre": reg.autor.nombre if reg.autor else None,
        "cantidad_recortes": reg.cantidad_recortes,
        "peso_recortes_ct": reg.peso_recortes_ct,
        "nota": reg.nota,
        "foto_url": reg.foto_url,
        "fecha_registro": reg.fecha_registro,
    }


def _serialize_piedra_summary(piedra: Piedra, db: Session) -> dict:
    hist = get_latest_historial(db, piedra.id)
    return {
        "id": piedra.id,
        "estado_actual": piedra.estado_actual,
        "piedra_padre_id": piedra.piedra_padre_id,
        "peso_ct": hist.peso_ct if hist else None,
        "tallador_id": hist.tallador_id if hist else None,
        "plan_corte": hist.plan_corte if hist else None,
        "proceso_id": hist.proceso_id if hist else None,
    }


def apply_piedra_estado_transition(
    db: Session,
    piedra: Piedra,
    data: Any,
    current_user,
    auto_commit: bool = True,
) -> HistorialEstadoPiedra:
    id = piedra.id
    verify_stone_qr_if_restricted(piedra, data.qr_token, current_user)

    # RN-03: Mantener verificación de estado Entregado (403) antes de otras validaciones
    if piedra.estado_actual == EstadoPiedra.Entregado:
        if data.estado != EstadoPiedra.Entregado:
            raise HTTPException(status_code=403, detail="No se puede cambiar el estado de una piedra Entregada")

        last_hist = get_latest_historial(db, id)
        if last_hist:
            if (
                data.peso_ct != last_hist.peso_ct
                or data.longitud_mm != last_hist.longitud_mm
                or data.ancho_mm != last_hist.ancho_mm
                or data.profundo_mm != last_hist.profundo_mm
            ):
                raise HTTPException(status_code=403, detail="Las medidas físicas no pueden cambiar en estado Entregado")

    lote = db.query(Lote).filter(Lote.id == piedra.lote_id).first()
    if lote and lote.is_active == 0:
        raise HTTPException(status_code=400, detail="No se puede modificar una piedra de un lote anulado")

    if data.estado == EstadoPiedra.Ingreso:
        non_ingreso = (
            db.query(HistorialEstadoPiedra)
            .filter(
                HistorialEstadoPiedra.piedra_id == id,
                HistorialEstadoPiedra.estado_registrado != EstadoPiedra.Ingreso,
            )
            .first()
        )
        if non_ingreso:
            raise HTTPException(
                status_code=400,
                detail="No se puede retroceder una piedra al estado Ingreso después de haber avanzado en el proceso",
            )

    latest_hist = get_latest_historial(db, id)
    req_trat, tipos_tratamiento, fotos_tratamiento_urls = _resolve_tratamiento_para_estado(
        data, latest_hist
    )

    if data.peso_ct is not None or data.peso_post_tratamiento_ct is not None:
        ingreso_hist = None
        if data.estado != EstadoPiedra.Ingreso:
            ingreso_hist = (
                db.query(HistorialEstadoPiedra)
                .filter(
                    HistorialEstadoPiedra.piedra_id == id,
                    HistorialEstadoPiedra.estado_registrado == EstadoPiedra.Ingreso,
                )
                .order_by(HistorialEstadoPiedra.fecha_actualizacion.asc(), HistorialEstadoPiedra.id.asc())
                .first()
            )
            if ingreso_hist and ingreso_hist.peso_ct is not None and not req_trat:
                _validate_rn02_peso(
                    data.peso_ct,
                    ingreso_hist.peso_ct,
                    False,
                    f"El peso no puede ser mayor al de Ingreso ({ingreso_hist.peso_ct} ct)",
                )
                _validate_rn02_peso(
                    data.peso_post_tratamiento_ct,
                    ingreso_hist.peso_ct,
                    False,
                    f"El peso post-tratamiento no puede ser mayor al de Ingreso ({ingreso_hist.peso_ct} ct)",
                )

        peso_ref = (
            latest_hist.peso_ct
            if latest_hist and latest_hist.peso_ct is not None
            else (ingreso_hist.peso_ct if data.estado != EstadoPiedra.Ingreso and ingreso_hist else None)
        )
        if peso_ref is not None:
            _validate_rn02_peso(
                data.peso_ct,
                peso_ref,
                req_trat,
                f"El peso no puede superar el límite permitido respecto al último peso registrado ({peso_ref} ct)",
            )
            _validate_rn02_peso(
                data.peso_post_tratamiento_ct,
                peso_ref,
                req_trat,
                f"El peso post-tratamiento no puede superar el límite permitido respecto al último peso registrado ({peso_ref} ct)",
            )

        if data.peso_ct is not None and data.peso_post_tratamiento_ct is not None:
            _validate_rn02_peso(
                data.peso_post_tratamiento_ct,
                data.peso_ct,
                req_trat,
                f"El peso post-tratamiento no puede superar el límite permitido respecto al peso de la etapa ({data.peso_ct} ct)",
            )

        if data.peso_ct is not None:
            _validate_lote_weight_limit(db, lote, id, data.peso_ct, req_trat=req_trat)

    # RN-04: Resuelve desde Proceso si llega proceso_id, o hereda "plan_corte" de la etapa previa
    plan_corte = _resolve_plan_corte_para_estado(
        db, id, data.estado, data.plan_corte, data.proceso_id
    )

    piedra.estado_actual = data.estado

    foto_url, fotos_urls = _normalize_stage_photos(data.foto_url, data.fotos_urls)

    nuevo_historial = HistorialEstadoPiedra(
        piedra_id=id,
        estado_registrado=data.estado,
        peso_ct=data.peso_ct,
        longitud_mm=data.longitud_mm,
        ancho_mm=data.ancho_mm,
        profundo_mm=data.profundo_mm,
        plan_corte=plan_corte,
        proceso_id=data.proceso_id,
        ubicacion_id=data.ubicacion_id,
        tallador_id=data.tallador_id,
        foto_url=foto_url,
        fotos_urls=fotos_urls,
        notas=data.notas,
        requiere_tratamiento=req_trat,
        tipos_tratamiento=tipos_tratamiento,
        peso_post_tratamiento_ct=data.peso_post_tratamiento_ct,
        notas_tratamiento=data.notas_tratamiento,
        fotos_tratamiento_urls=fotos_tratamiento_urls,
    )

    db.add(nuevo_historial)
    if auto_commit:
        db.commit()
        db.refresh(nuevo_historial)
    else:
        db.flush()
    return nuevo_historial


@router.post("/{id}/estado", response_model=HistorialEstadoResponse)
def update_piedra_estado(
    id: str,
    data: PiedraEstadoUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    require_workshop_role(current_user)

    piedra = db.query(Piedra).filter(Piedra.id == id).first()
    if not piedra:
        raise HTTPException(status_code=404, detail="Piedra no encontrada")

    nuevo_historial = apply_piedra_estado_transition(db, piedra, data, current_user, auto_commit=True)

    return filter_fields_for_role(
        "HistorialEstadoPiedra",
        _serialize_historial_item(nuevo_historial),
        current_user.rol,
    )


@router.post("/{id}/revertir")
def revertir_piedra_estado(
    id: str,
    data: PiedraRevertirRequest,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    require_admin_role(current_user)

    piedra = db.query(Piedra).filter(Piedra.id == id).first()
    if not piedra:
        raise HTTPException(status_code=404, detail="Piedra no encontrada")

    if piedra.estado_actual == EstadoPiedra.Entregado:
        raise HTTPException(status_code=403, detail="No se puede revertir el estado de una piedra Entregada")

    _validate_lote_y_ot_abiertos(db, piedra)

    idx_actual = ESTADOS_ORDEN.index(piedra.estado_actual)
    idx_destino = ESTADOS_ORDEN.index(data.estado_destino)
    if idx_destino >= idx_actual:
        raise HTTPException(
            status_code=400,
            detail="Solo se puede revertir a un estado estrictamente anterior al estado actual",
        )

    estados_posteriores = ESTADOS_ORDEN[idx_destino + 1 :]
    (
        db.query(HistorialEstadoPiedra)
        .filter(
            HistorialEstadoPiedra.piedra_id == id,
            HistorialEstadoPiedra.estado_registrado.in_(estados_posteriores),
        )
        .delete(synchronize_session=False)
    )

    piedra.estado_actual = data.estado_destino
    db.commit()
    db.refresh(piedra)

    return {"id": piedra.id, "estado_actual": piedra.estado_actual}


@router.put("/{id}/estado", response_model=HistorialEstadoResponse)
def edit_piedra_estado_actual(
    id: str,
    data: PiedraEstadoUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    require_admin_role(current_user)

    piedra = db.query(Piedra).filter(Piedra.id == id).first()
    if not piedra:
        raise HTTPException(status_code=404, detail="Piedra no encontrada")

    if piedra.estado_actual == EstadoPiedra.Entregado:
        raise HTTPException(status_code=403, detail="No se puede editar una piedra Entregada")

    lote = _validate_lote_y_ot_abiertos(db, piedra)

    if data.estado != piedra.estado_actual:
        raise HTTPException(
            status_code=400,
            detail="La edición directa solo aplica al estado actual de la piedra",
        )

    hist = (
        db.query(HistorialEstadoPiedra)
        .filter(
            HistorialEstadoPiedra.piedra_id == id,
            HistorialEstadoPiedra.estado_registrado == data.estado,
        )
        .order_by(HistorialEstadoPiedra.fecha_actualizacion.desc(), HistorialEstadoPiedra.id.desc())
        .first()
    )

    prev_hist = None
    if data.estado != EstadoPiedra.Ingreso:
        idx_actual = ESTADOS_ORDEN.index(data.estado)
        estados_anteriores = ESTADOS_ORDEN[:idx_actual]
        prev_hist = (
            db.query(HistorialEstadoPiedra)
            .filter(
                HistorialEstadoPiedra.piedra_id == id,
                HistorialEstadoPiedra.estado_registrado.in_(estados_anteriores),
                HistorialEstadoPiedra.peso_ct.isnot(None),
            )
            .order_by(HistorialEstadoPiedra.fecha_actualizacion.desc(), HistorialEstadoPiedra.id.desc())
            .first()
        )

    req_trat, tipos_tratamiento, fotos_tratamiento_urls = _resolve_tratamiento_para_estado(
        data, hist or prev_hist, preserve_existing_photos=True
    )

    if data.peso_ct is not None or data.peso_post_tratamiento_ct is not None:
        if prev_hist and prev_hist.peso_ct is not None:
            _validate_rn02_peso(
                data.peso_ct,
                prev_hist.peso_ct,
                req_trat,
                f"El peso no puede superar el límite permitido respecto a {prev_hist.estado_registrado.value} ({prev_hist.peso_ct} ct)",
            )
            _validate_rn02_peso(
                data.peso_post_tratamiento_ct,
                prev_hist.peso_ct,
                req_trat,
                f"El peso post-tratamiento no puede superar el límite permitido respecto a {prev_hist.estado_registrado.value} ({prev_hist.peso_ct} ct)",
            )

        if data.peso_ct is not None and data.peso_post_tratamiento_ct is not None:
            _validate_rn02_peso(
                data.peso_post_tratamiento_ct,
                data.peso_ct,
                req_trat,
                f"El peso post-tratamiento no puede superar el límite permitido respecto al peso de la etapa ({data.peso_ct} ct)",
            )

        if data.peso_ct is not None:
            _validate_lote_weight_limit(db, lote, id, data.peso_ct)

    plan_corte = _resolve_plan_corte_para_estado(
        db, id, data.estado, data.plan_corte, data.proceso_id
    )

    foto_url, fotos_urls = _normalize_stage_photos(data.foto_url, data.fotos_urls)

    if hist:
        hist.peso_ct = data.peso_ct
        hist.longitud_mm = data.longitud_mm
        hist.ancho_mm = data.ancho_mm
        hist.profundo_mm = data.profundo_mm
        hist.plan_corte = plan_corte
        hist.proceso_id = data.proceso_id
        hist.ubicacion_id = data.ubicacion_id
        hist.tallador_id = data.tallador_id
        hist.foto_url = foto_url
        hist.fotos_urls = fotos_urls
        hist.notas = data.notas
        hist.requiere_tratamiento = req_trat
        hist.tipos_tratamiento = tipos_tratamiento
        hist.peso_post_tratamiento_ct = data.peso_post_tratamiento_ct
        hist.notas_tratamiento = data.notas_tratamiento
        hist.fotos_tratamiento_urls = fotos_tratamiento_urls
    else:
        hist = HistorialEstadoPiedra(
            piedra_id=id,
            estado_registrado=data.estado,
            peso_ct=data.peso_ct,
            longitud_mm=data.longitud_mm,
            ancho_mm=data.ancho_mm,
            profundo_mm=data.profundo_mm,
            plan_corte=plan_corte,
            proceso_id=data.proceso_id,
            ubicacion_id=data.ubicacion_id,
            tallador_id=data.tallador_id,
            foto_url=foto_url,
            fotos_urls=fotos_urls,
            notas=data.notas,
            requiere_tratamiento=req_trat,
            tipos_tratamiento=tipos_tratamiento,
            peso_post_tratamiento_ct=data.peso_post_tratamiento_ct,
            notas_tratamiento=data.notas_tratamiento,
            fotos_tratamiento_urls=fotos_tratamiento_urls,
        )
        db.add(hist)

    db.commit()
    db.refresh(hist)
    return filter_fields_for_role(
        "HistorialEstadoPiedra",
        _serialize_historial_item(hist),
        current_user.rol,
    )


@router.get("/{id}/detalle", response_model=PiedraDetailResponse)
def get_piedra_detalle(
    id: str,
    token: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    piedra = db.query(Piedra).filter(Piedra.id == id).first()
    if not piedra:
        raise HTTPException(status_code=404, detail="Piedra no encontrada")

    verify_stone_qr_if_restricted(piedra, token, current_user)

    latest_hist = get_latest_historial(db, piedra.id)
    lote = piedra.lote
    recortes = [_serialize_piedra_summary(child, db) for child in piedra.recortes]

    payload = {
        "id": piedra.id,
        "lote_id": piedra.lote_id,
        "estado_actual": piedra.estado_actual,
        "piedra_padre_id": piedra.piedra_padre_id,
        "peso_ct": latest_hist.peso_ct if latest_hist else None,
        "tallador_id": latest_hist.tallador_id if latest_hist else None,
        "plan_corte": latest_hist.plan_corte if latest_hist else None,
        "proceso_id": latest_hist.proceso_id if latest_hist else None,
        "recortes": recortes,
        "lote_estado": lote.estado_granel if lote else None,
        "lote_is_active": lote.is_active if lote else None,
    }
    return filter_fields_for_role("Piedra", payload, current_user.rol)


def _calc_pct(part: Optional[float], whole: Optional[float]) -> Optional[float]:
    if part is None or whole is None or whole <= 0:
        return None
    return round((part / whole) * 100, 2)


def _calc_loss_pct(part: Optional[float], whole: Optional[float]) -> Optional[float]:
    if part is None or whole is None or whole <= 0:
        return None
    return round(((whole - part) / whole) * 100, 2)


def _find_root_piedra(db: Session, piedra: Piedra) -> Piedra:
    current = piedra
    visited = {current.id}
    while current.piedra_padre_id:
        if current.piedra_padre_id in visited:
            break
        parent = db.query(Piedra).filter(Piedra.id == current.piedra_padre_id).first()
        if not parent:
            break
        visited.add(parent.id)
        current = parent
    return current


@router.get("/{id}/dossier", response_model=PiedraDossierResponse)
def get_piedra_dossier(
    id: str,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    require_admin_role(current_user)

    piedra = db.query(Piedra).filter(Piedra.id == id).first()
    if not piedra:
        raise HTTPException(status_code=404, detail="Piedra no encontrada")

    lote = piedra.lote
    is_trazable = bool(lote and (lote.calidad == CalidadLote.Fina or lote.trazabilidad_por_pieza))
    if not lote or not is_trazable:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El Dossier de Trazabilidad aplica únicamente para lotes con trazabilidad por pieza.",
        )

    historial = (
        db.query(HistorialEstadoPiedra)
        .filter(HistorialEstadoPiedra.piedra_id == piedra.id)
        .order_by(HistorialEstadoPiedra.fecha_actualizacion.asc(), HistorialEstadoPiedra.id.asc())
        .all()
    )

    has_tallado_or_entregado = piedra.estado_actual in (EstadoPiedra.Tallado, EstadoPiedra.Entregado) or any(
        h.estado_registrado in (EstadoPiedra.Tallado, EstadoPiedra.Entregado) for h in historial
    )
    if not has_tallado_or_entregado:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El Dossier solo se genera cuando la piedra ha alcanzado el estado Tallado o Entregado.",
        )

    # Latest record per phase
    by_estado: dict[EstadoPiedra, HistorialEstadoPiedra] = {}
    for item in historial:
        by_estado[item.estado_registrado] = item

    ing = by_estado.get(EstadoPiedra.Ingreso)
    trat = by_estado.get(EstadoPiedra.Tratamiento)
    desb = by_estado.get(EstadoPiedra.Desbaste)
    tall = by_estado.get(EstadoPiedra.Tallado)
    ent = by_estado.get(EstadoPiedra.Entregado)

    root_piedra = _find_root_piedra(db, piedra)
    root_ing = (
        db.query(HistorialEstadoPiedra)
        .filter(
            HistorialEstadoPiedra.piedra_id == root_piedra.id,
            HistorialEstadoPiedra.estado_registrado == EstadoPiedra.Ingreso,
        )
        .order_by(HistorialEstadoPiedra.id.asc())
        .first()
    )
    cristal_original_ct = (
        root_ing.peso_ct
        if root_ing and root_ing.peso_ct is not None
        else lote.peso_total_ct
    )

    peso_ingreso = ing.peso_ct if ing else None
    peso_tratamiento = trat.peso_ct if trat else None
    peso_desbaste = desb.peso_ct if desb else None
    peso_tallado = tall.peso_ct if tall else None
    peso_entregado = ent.peso_ct if ent else None

    # Base para rendimiento de talla: Desbaste (o Tratamiento / Ingreso si no hubo peso en Desbaste)
    base_talla = peso_desbaste if peso_desbaste is not None else (peso_tratamiento if peso_tratamiento is not None else peso_ingreso)

    latest_dim_source = ent or tall or desb or trat or ing
    tallador_rec = tall or desb or trat
    tallador_nombre = (
        tallador_rec.tallador.nombre
        if tallador_rec and tallador_rec.tallador
        else None
    )

    recorte_reg = None
    if piedra.piedra_padre_id:
        recorte_reg = (
            db.query(RegistroRecorteLote)
            .filter(
                RegistroRecorteLote.lote_id == lote.id,
                RegistroRecorteLote.piedra_madre_id == piedra.piedra_padre_id,
            )
            .order_by(RegistroRecorteLote.id.desc())
            .first()
        )

    root_ing_fotos = _extract_stage_fotos(root_ing) if piedra.piedra_padre_id and root_ing else []
    ing_fotos = _extract_stage_fotos(ing)
    ingreso_fotos = root_ing_fotos if root_ing_fotos else ing_fotos
    if not ingreso_fotos and lote.foto_url:
        ingreso_fotos = [lote.foto_url]

    ingreso_foto = (
        root_ing.foto_url
        if piedra.piedra_padre_id and root_ing and root_ing.foto_url
        else (ing.foto_url if ing else None)
    )

    tratamiento_recs = [h for h in historial if h.requiere_tratamiento]
    requiere_tratamiento = bool(tratamiento_recs)
    tipos_tratamiento: list[str] = []
    peso_post_tratamiento_ct: Optional[float] = None
    notas_tratamiento: Optional[str] = None
    fotos_tratamiento_urls: list[str] = []

    if tratamiento_recs:
        for rec in reversed(tratamiento_recs):
            if not tipos_tratamiento and rec.tipos_tratamiento:
                tipos_tratamiento = _dedupe_str_list(rec.tipos_tratamiento)
            if peso_post_tratamiento_ct is None and rec.peso_post_tratamiento_ct is not None:
                peso_post_tratamiento_ct = rec.peso_post_tratamiento_ct
            if notas_tratamiento is None and rec.notas_tratamiento:
                notas_tratamiento = rec.notas_tratamiento
        all_trat_fotos: list[str] = []
        for rec in tratamiento_recs:
            if rec.fotos_tratamiento_urls:
                all_trat_fotos.extend(rec.fotos_tratamiento_urls)
        fotos_tratamiento_urls = _dedupe_str_list(all_trat_fotos)

    latest_plan_rec = None
    for h in reversed(historial):
        if h.plan_corte:
            latest_plan_rec = h
            break

    return PiedraDossierResponse(
        piedra_id=piedra.id,
        lote_id=lote.id,
        orden_trabajo_id=lote.orden_trabajo_id,
        tipo_piedra=lote.tipo_piedra,
        calidad=lote.calidad.value,
        trazabilidad_por_pieza=bool(lote.trazabilidad_por_pieza or lote.calidad == CalidadLote.Fina),
        estado_actual=piedra.estado_actual.value,
        es_recorte=bool(piedra.piedra_padre_id),
        piedra_padre_id=piedra.piedra_padre_id,
        cliente_nombre=lote.cliente.nombre if lote.cliente else None,
        tallador_nombre=tallador_nombre,
        plan_corte=latest_plan_rec.plan_corte if latest_plan_rec else None,
        cristal_original_ct=cristal_original_ct,
        peso_ingreso_ct=peso_ingreso,
        peso_tratamiento_ct=peso_tratamiento,
        peso_desbaste_ct=peso_desbaste,
        peso_tallado_ct=peso_tallado,
        peso_entregado_ct=peso_entregado,
        rendimiento_talla_pct=_calc_pct(peso_tallado, base_talla),
        perdida_talla_pct=_calc_loss_pct(peso_tallado, base_talla),
        participacion_cristal_pct=_calc_pct(peso_tallado, cristal_original_ct),
        perdida_total_pct=_calc_loss_pct(peso_tallado, cristal_original_ct),
        dimensiones=DossierDimensionesResponse(
            longitud_mm=latest_dim_source.longitud_mm if latest_dim_source else None,
            ancho_mm=latest_dim_source.ancho_mm if latest_dim_source else None,
            profundo_mm=latest_dim_source.profundo_mm if latest_dim_source else None,
        ),
        notas={
            "Ingreso": ing.notas if ing else None,
            "Tratamiento": trat.notas if trat else None,
            "Desbaste": desb.notas if desb else None,
            "Tallado": tall.notas if tall else None,
            "Entregado": ent.notas if ent else None,
        },
        fechas={
            "Ingreso": ing.fecha_actualizacion if ing else None,
            "Tratamiento": trat.fecha_actualizacion if trat else None,
            "Desbaste": desb.fecha_actualizacion if desb else None,
            "Tallado": tall.fecha_actualizacion if tall else None,
            "Entregado": ent.fecha_actualizacion if ent else None,
        },
        fotos=DossierFotosResponse(
            lote_foto_url=lote.foto_url,
            ingreso_foto_url=ingreso_foto or lote.foto_url,
            tratamiento_foto_url=trat.foto_url if trat else None,
            desbaste_foto_url=desb.foto_url if desb else None,
            tallado_foto_url=tall.foto_url if tall else None,
            entregado_foto_url=ent.foto_url if ent else None,
            recorte_foto_url=recorte_reg.foto_url if recorte_reg else None,
            ingreso_fotos_urls=ingreso_fotos,
            tratamiento_fotos_urls=_extract_stage_fotos(trat),
            desbaste_fotos_urls=_extract_stage_fotos(desb),
            tallado_fotos_urls=_extract_stage_fotos(tall),
            entregado_fotos_urls=_extract_stage_fotos(ent),
        ),
        requiere_tratamiento=requiere_tratamiento,
        tipos_tratamiento=tipos_tratamiento,
        peso_post_tratamiento_ct=peso_post_tratamiento_ct,
        notas_tratamiento=notas_tratamiento,
        fotos_tratamiento_urls=fotos_tratamiento_urls,
    )


@router.get("/{id}/historial", response_model=list[HistorialEstadoResponse])
def get_piedra_historial(
    id: str,
    token: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    piedra = db.query(Piedra).filter(Piedra.id == id).first()
    if not piedra:
        raise HTTPException(status_code=404, detail="Piedra no encontrada")

    verify_stone_qr_if_restricted(piedra, token, current_user)

    historial = (
        db.query(HistorialEstadoPiedra)
        .filter(HistorialEstadoPiedra.piedra_id == id)
        .order_by(HistorialEstadoPiedra.fecha_actualizacion.asc(), HistorialEstadoPiedra.id.asc())
        .all()
    )

    serialized_historial = [_serialize_historial_item(item) for item in historial]
    return filter_fields_for_role("HistorialEstadoPiedra", serialized_historial, current_user.rol)


@router.patch("/{id}/plan_corte")
def update_plan_corte(
    id: str,
    data: PlanCorteUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    require_workshop_role(current_user)

    piedra = db.query(Piedra).filter(Piedra.id == id).first()
    if not piedra:
        raise HTTPException(status_code=404, detail="Piedra no encontrada")

    if piedra.estado_actual == EstadoPiedra.Entregado:
        raise HTTPException(status_code=403, detail="No se puede cambiar el plan de corte de una piedra Entregada")

    lote = db.query(Lote).filter(Lote.id == piedra.lote_id).first()
    if lote and lote.is_active == 0:
        raise HTTPException(status_code=400, detail="No se puede modificar una piedra de un lote anulado")

    last_hist = get_latest_historial(db, id)

    if last_hist:
        last_hist.plan_corte = data.plan_corte
        db.commit()
    else:
        nuevo_historial = HistorialEstadoPiedra(
            piedra_id=id,
            estado_registrado=EstadoPiedra.Ingreso,
            plan_corte=data.plan_corte,
            proceso_id=data.proceso_id,
        )
        db.add(nuevo_historial)
        db.commit()

    return {"message": "Plan de corte actualizado", "plan_corte": data.plan_corte}


@router.post("/{id}/split", response_model=PiedraSplitResponse)
def split_piedra_fina(
    id: str,
    data: PiedraSplitRequest,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    require_workshop_role(current_user)

    madre = db.query(Piedra).filter(Piedra.id == id).first()
    if not madre:
        raise HTTPException(status_code=404, detail="Piedra madre no encontrada")

    verify_stone_qr_if_restricted(madre, data.qr_token, current_user)

    if madre.estado_actual == EstadoPiedra.Entregado:
        raise HTTPException(status_code=403, detail="No se puede dividir una piedra que ya fue Entregada")

    lote = db.query(Lote).filter(Lote.id == madre.lote_id).first()
    if not lote:
        raise HTTPException(status_code=404, detail="Lote asociado no encontrado")
    if lote.is_active == 0:
        raise HTTPException(status_code=400, detail="No se puede dividir una piedra de un lote anulado")
    if lote.orden_trabajo_id:
        ot = db.query(OrdenTrabajo).filter(OrdenTrabajo.id == lote.orden_trabajo_id).first()
        if ot and ot.estado == EstadoOrdenTrabajo.Anulada:
            raise HTTPException(status_code=400, detail="No se puede dividir una piedra de una OT anulada")
    if lote.calidad != CalidadLote.Fina:
        raise HTTPException(status_code=400, detail="El splitting individual de piedras solo aplica para calidad Fina")
    if lote.estado_granel == "Entregado":
        raise HTTPException(status_code=400, detail="No se pueden registrar recortes en un lote ya entregado")

    latest_hist = get_latest_historial(db, madre.id)
    if not latest_hist or latest_hist.peso_ct is None or latest_hist.peso_ct <= 0:
        raise HTTPException(
            status_code=400,
            detail="La piedra madre debe tener un peso registrado (> 0 ct) antes de registrar recortes",
        )

    peso_pre_corte = latest_hist.peso_ct
    suma_recortes = round(sum(r.peso_ct for r in data.recortes), 4)
    total_resultante = round(data.peso_madre_post_corte_ct + suma_recortes, 4)

    if total_resultante > round(peso_pre_corte, 4):
        raise HTTPException(
            status_code=400,
            detail=(
                f"Conservación de peso violada: peso post-corte ({data.peso_madre_post_corte_ct} ct) "
                f"+ recortes ({suma_recortes} ct) = {total_resultante} ct supera el peso previo ({peso_pre_corte} ct)"
            ),
        )

    suma_otros = 0.0
    for otra in lote.piedras:
        if otra.id != madre.id:
            otra_hist = get_latest_historial(db, otra.id)
            if otra_hist and otra_hist.peso_ct is not None:
                suma_otros += otra_hist.peso_ct

    if round(suma_otros + total_resultante, 4) > round(lote.peso_total_ct, 4):
        raise HTTPException(
            status_code=400,
            detail=f"La suma resultante ({round(suma_otros + total_resultante, 4)} ct) excede el peso total del lote ({lote.peso_total_ct} ct)",
        )

    # Determinar siguiente índice secuencial sin guion antes de R ({madre.id}R1, R2, ...)
    child_pattern = re.compile(rf"^{re.escape(madre.id)}R(\d+)$")
    existing_children = db.query(Piedra.id).filter(Piedra.id.like(f"{madre.id}R%")).all()
    max_seq = 0
    for (cid,) in existing_children:
        match = child_pattern.fullmatch(cid)
        if match:
            seq = int(match.group(1))
            if seq > max_seq:
                max_seq = seq

    nota_split = data.notas.strip()
    recortes_generados = []

    try:
        for idx, rec in enumerate(data.recortes, start=1):
            rec_id = f"{madre.id}R{max_seq + idx}"
            if len(rec_id) > 50:
                raise HTTPException(
                    status_code=400,
                    detail="El código del recorte excede la longitud máxima permitida (50 caracteres)",
                )
            rec_qr = generate_qr_token(rec_id)
            nueva_piedra = Piedra(
                id=rec_id,
                lote_id=lote.id,
                piedra_padre_id=madre.id,
                estado_actual=EstadoPiedra.Ingreso,
                qr_token=rec_qr,
            )
            db.add(nueva_piedra)
            db.flush()

            split_foto_url, split_fotos_urls = _normalize_stage_photos(data.foto_url, None)
            rec_nota = rec.notas.strip() if rec.notas and rec.notas.strip() else f"Recorte originado de {madre.id}: {nota_split}"
            db.add(
                HistorialEstadoPiedra(
                    piedra_id=rec_id,
                    estado_registrado=EstadoPiedra.Ingreso,
                    peso_ct=round(rec.peso_ct, 4),
                    longitud_mm=rec.longitud_mm,
                    ancho_mm=rec.ancho_mm,
                    profundo_mm=rec.profundo_mm,
                    plan_corte=rec.plan_corte if rec.plan_corte is not None else latest_hist.plan_corte,
                    proceso_id=rec.proceso_id if rec.proceso_id is not None else (data.proceso_id if data.proceso_id is not None else latest_hist.proceso_id),
                    ubicacion_id=rec.ubicacion_id if rec.ubicacion_id is not None else (data.ubicacion_id if data.ubicacion_id is not None else latest_hist.ubicacion_id),
                    tallador_id=rec.tallador_id if rec.tallador_id is not None else (data.tallador_id if data.tallador_id is not None else latest_hist.tallador_id),
                    foto_url=split_foto_url,
                    fotos_urls=split_fotos_urls,
                    notas=rec_nota,
                )
            )
            recortes_generados.append({"id": rec_id, "qr_token": rec_qr})

        # Actualizar peso reducido post-corte de la piedra madre (conserva su estado e ID)
        split_foto_url, split_fotos_urls = _normalize_stage_photos(data.foto_url, None)
        db.add(
            HistorialEstadoPiedra(
                piedra_id=madre.id,
                estado_registrado=madre.estado_actual,
                peso_ct=round(data.peso_madre_post_corte_ct, 4),
                longitud_mm=data.longitud_mm,
                ancho_mm=data.ancho_mm,
                profundo_mm=data.profundo_mm,
                plan_corte=latest_hist.plan_corte,
                proceso_id=data.proceso_id if data.proceso_id is not None else latest_hist.proceso_id,
                ubicacion_id=data.ubicacion_id if data.ubicacion_id is not None else latest_hist.ubicacion_id,
                tallador_id=data.tallador_id if data.tallador_id is not None else latest_hist.tallador_id,
                foto_url=split_foto_url,
                fotos_urls=split_fotos_urls,
                notas=f"[SPLIT] {nota_split}",
            )
        )

        lote.aprovechamiento_recortes = True
        lote.piedras_recortes = (lote.piedras_recortes or 0) + len(data.recortes)
        if lote.estado_granel == "Recibido":
            lote.estado_granel = "EnProceso"

        reg = RegistroRecorteLote(
            lote_id=lote.id,
            piedra_madre_id=madre.id,
            entrega_id=None,
            autor_id=current_user.id,
            cantidad_recortes=len(data.recortes),
            peso_recortes_ct=suma_recortes,
            nota=nota_split,
            foto_url=data.foto_url,
        )
        db.add(reg)
        db.commit()
        db.refresh(reg)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Conflicto de concurrencia al generar códigos de recorte. Intente nuevamente.",
        )

    return {
        "piedra_madre_id": madre.id,
        "peso_madre_pre_corte_ct": peso_pre_corte,
        "peso_madre_post_corte_ct": round(data.peso_madre_post_corte_ct, 4),
        "lote_id": lote.id,
        "recortes_generados": filter_fields_for_role("Piedra", recortes_generados, current_user.rol),
        "registro_recorte": filter_fields_for_role("RegistroRecorteLote", serialize_registro_recorte(reg), current_user.rol),
    }
