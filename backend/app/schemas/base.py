import math
import re
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from typing import List, Optional
from datetime import datetime
from app.models import RolPersona, EstadoPiedra, CalidadLote, EstadoOrdenTrabajo, ModoConteoLote

SAFE_FOTO_URL_RE = re.compile(r"^/uploads/[a-zA-Z0-9_-]+\.webp$")


def validate_safe_foto_url(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if not SAFE_FOTO_URL_RE.fullmatch(cleaned):
        raise ValueError("foto_url debe ser una ruta relativa segura con formato /uploads/<nombre>.webp")
    return cleaned

# Persona
class PersonaBase(BaseModel):
    nombre: str
    rol: RolPersona
    email: Optional[str] = None
    tipo_documento: Optional[str] = None
    cedula: Optional[str] = None
    telefono: Optional[str] = None

class PersonaCreate(PersonaBase):
    @model_validator(mode="after")
    def validate_portador_cedula(self) -> "PersonaCreate":
        if self.rol == RolPersona.Portador and (not self.cedula or not self.cedula.strip()):
            raise ValueError("La cédula (CC) es obligatoria para el rol Portador (Responsable de Entrega/Retiro).")
        return self

class PersonaUpdate(BaseModel):
    nombre: Optional[str] = None
    email: Optional[str] = None
    tipo_documento: Optional[str] = None
    cedula: Optional[str] = None
    telefono: Optional[str] = None

class PersonaResponse(PersonaBase):
    id: int
    model_config = ConfigDict(from_attributes=True)

# Proceso
class ProcesoBase(BaseModel):
    nombre: str
    descripcion: Optional[str] = None

class ProcesoCreate(ProcesoBase):
    pass

class ProcesoResponse(ProcesoBase):
    id: int
    model_config = ConfigDict(from_attributes=True)

# Tratamiento (Catálogo reutilizable)
class TratamientoBase(BaseModel):
    nombre: str = Field(..., min_length=1)
    descripcion: Optional[str] = None

    @field_validator("nombre")
    @classmethod
    def check_nombre_not_blank(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("El nombre del tratamiento es obligatorio.")
        return cleaned

class TratamientoCreate(TratamientoBase):
    pass

class TratamientoResponse(TratamientoBase):
    id: int
    model_config = ConfigDict(from_attributes=True)

# Ubicacion (Áreas de custodia)
class UbicacionBase(BaseModel):
    nombre: str

class UbicacionCreate(UbicacionBase):
    pass

class UbicacionResponse(UbicacionBase):
    id: int
    model_config = ConfigDict(from_attributes=True)

# Lote
class LoteCreate(BaseModel):
    orden_trabajo_id: Optional[str] = None
    cliente_id: int
    cantidad_piedras: Optional[int] = Field(default=None, ge=1)
    peso_total_ct: float = Field(..., gt=0)
    responsable_id: int
    portador_id: int
    tipo_piedra: str = "Esmeralda"
    calidad: CalidadLote = CalidadLote.Fina
    trazabilidad_por_pieza: Optional[bool] = None
    modo_conteo: ModoConteoLote = ModoConteoLote.Especifico
    peso_piedra_muestra_ct: Optional[float] = Field(default=None, gt=0)
    rucom: Optional[str] = None
    valor_por_quilate: Optional[float] = Field(default=None, ge=0)
    foto_url: Optional[str] = None
    notas_recepcion: Optional[str] = None

    @field_validator("foto_url")
    @classmethod
    def check_foto_url(cls, v: Optional[str]) -> Optional[str]:
        return validate_safe_foto_url(v)

    @model_validator(mode="after")
    def validate_modo_conteo(self) -> "LoteCreate":
        if self.calidad == CalidadLote.Fina:
            self.trazabilidad_por_pieza = True
        elif self.trazabilidad_por_pieza is None:
            self.trazabilidad_por_pieza = False

        if self.modo_conteo == ModoConteoLote.Estimado:
            if self.calidad == CalidadLote.Fina or self.trazabilidad_por_pieza:
                raise ValueError("El conteo estimado solo aplica para lotes a granel (no para lotes con trazabilidad por pieza).")
            if self.peso_piedra_muestra_ct is None:
                raise ValueError("El peso de la piedra muestra (peso_piedra_muestra_ct) es obligatorio en modo Estimado.")
            if self.peso_piedra_muestra_ct > self.peso_total_ct:
                raise ValueError("El peso de la piedra muestra no puede superar el peso total del lote.")
            self.cantidad_piedras = max(1, math.floor(self.peso_total_ct / self.peso_piedra_muestra_ct))
        else:
            if self.cantidad_piedras is None or self.cantidad_piedras < 1:
                raise ValueError("La cantidad de piedras (>= 1) es obligatoria en modo Especifico.")
            self.peso_piedra_muestra_ct = None
        return self

class LoteUpdate(BaseModel):
    tipo_piedra: Optional[str] = None
    calidad: Optional[CalidadLote] = None
    trazabilidad_por_pieza: Optional[bool] = None
    portador_id: Optional[int] = None

class LoteEstadoUpdate(BaseModel):
    estado_granel: Optional[str] = None
    foto_url: Optional[str] = None
    valor_por_quilate: Optional[float] = Field(default=None, ge=0)
    quilates_entregados: Optional[float] = Field(default=None, ge=0)
    piedras_entregadas: Optional[int] = Field(default=None, ge=0)

    @field_validator("foto_url")
    @classmethod
    def check_foto_url(cls, v: Optional[str]) -> Optional[str]:
        return validate_safe_foto_url(v)

class NotaLoteCreate(BaseModel):
    contenido: str = Field(..., min_length=1)

class NotaLoteUpdate(BaseModel):
    contenido: str = Field(..., min_length=1)

class NotaLoteResponse(BaseModel):
    id: int
    lote_id: str
    autor_id: Optional[int] = None
    autor_nombre: Optional[str] = None
    entrega_id: Optional[int] = None
    contenido: str
    fecha_creacion: datetime
    fecha_actualizacion: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)

class RegistroRecorteLoteResponse(BaseModel):
    id: Optional[int] = None
    lote_id: Optional[str] = None
    piedra_madre_id: Optional[str] = None
    entrega_id: Optional[int] = None
    autor_id: Optional[int] = None
    autor_nombre: Optional[str] = None
    cantidad_recortes: Optional[int] = None
    peso_recortes_ct: Optional[float] = None
    nota: Optional[str] = None
    foto_url: Optional[str] = None
    fecha_registro: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class LoteRecorteCreate(BaseModel):
    cantidad_recortes: Optional[int] = Field(default=None, ge=1)
    peso_recortes_ct: Optional[float] = Field(default=None, gt=0)
    nota: str = Field(..., min_length=1)
    foto_url: Optional[str] = None

    @field_validator("nota")
    @classmethod
    def check_nota_not_blank(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("La nota interna de aprovechamiento es obligatoria.")
        return cleaned

    @field_validator("foto_url")
    @classmethod
    def check_foto_url(cls, v: Optional[str]) -> Optional[str]:
        return validate_safe_foto_url(v)


class EntregaLoteCreate(BaseModel):
    piedras_entregadas: int = Field(..., ge=0)
    quilates_entregados: float = Field(..., ge=0)
    portador_id: Optional[int] = None
    identidad_verificada: bool = True
    foto_url: Optional[str] = None
    notas: Optional[str] = None
    cerrar_lote: bool = False
    motivo_discrepancia: Optional[str] = None
    piedra_ids: Optional[List[str]] = None
    aprovechamiento_recortes: Optional[bool] = None
    cantidad_recortes: Optional[int] = Field(default=None, ge=1)
    peso_recortes_ct: Optional[float] = Field(default=None, gt=0)
    nota_aprovechamiento: Optional[str] = None
    foto_aprovechamiento_url: Optional[str] = None

    @field_validator("foto_url", "foto_aprovechamiento_url")
    @classmethod
    def check_fotos(cls, v: Optional[str]) -> Optional[str]:
        return validate_safe_foto_url(v)

class EntregaLoteResponse(BaseModel):
    id: int
    lote_id: str
    portador_id: Optional[int] = None
    portador_nombre: Optional[str] = None
    portador_cedula: Optional[str] = None
    responsable_entrega_id: Optional[int] = None
    responsable_entrega_nombre: Optional[str] = None
    piedras_entregadas: int
    quilates_entregados: float
    foto_url: Optional[str] = None
    notas: Optional[str] = None
    identidad_verificada: bool
    fecha_entrega: datetime

    model_config = ConfigDict(from_attributes=True)

class PiedraQRResponse(BaseModel):
    id: str
    qr_token: str

class LoteResponse(BaseModel):
    id: str
    qr_token: Optional[str] = None
    tipo_piedra: str
    calidad: CalidadLote
    trazabilidad_por_pieza: bool = False
    modo_conteo: ModoConteoLote = ModoConteoLote.Especifico
    peso_piedra_muestra_ct: Optional[float] = None
    cantidad_piedras: int
    orden_trabajo_id: str
    piedras_generadas: List[PiedraQRResponse]

class PiedraListDetailResponse(BaseModel):
    id: str
    estado_actual: EstadoPiedra
    piedra_padre_id: Optional[str] = None
    peso_ct: Optional[float] = None
    tallador_id: Optional[int] = None
    plan_corte: Optional[str] = None
    proceso_id: Optional[int] = None

    model_config = ConfigDict(from_attributes=True)


class PiedraDetailResponse(BaseModel):
    id: Optional[str] = None
    lote_id: Optional[str] = None
    estado_actual: Optional[EstadoPiedra] = None
    piedra_padre_id: Optional[str] = None
    peso_ct: Optional[float] = None
    tallador_id: Optional[int] = None
    plan_corte: Optional[str] = None
    proceso_id: Optional[int] = None
    recortes: Optional[List[PiedraListDetailResponse]] = []
    lote_estado: Optional[str] = None
    lote_is_active: Optional[int] = None

    model_config = ConfigDict(from_attributes=True)


class LoteDetailResponse(BaseModel):
    id: str
    cliente_id: Optional[int] = None
    cliente_nombre: Optional[str] = None
    cantidad_piedras: int
    peso_total_ct: float
    tipo_piedra: str
    calidad: CalidadLote
    trazabilidad_por_pieza: bool = False
    modo_conteo: ModoConteoLote = ModoConteoLote.Especifico
    peso_piedra_muestra_ct: Optional[float] = None
    estado_granel: str
    responsable_id: Optional[int] = None
    responsable_nombre: Optional[str] = None
    portador_id: Optional[int] = None
    portador_nombre: Optional[str] = None
    portador_cedula: Optional[str] = None
    fecha_registro: datetime
    orden_fecha_recepcion: Optional[datetime] = None
    qr_token: Optional[str] = None
    is_active: int = 1
    motivo_anulacion: Optional[str] = None
    orden_trabajo_id: Optional[str] = None
    valor_por_quilate: Optional[float] = None
    total_facturar: Optional[float] = None
    quilates_entregados: float = 0.0
    piedras_entregadas: int = 0
    foto_url: Optional[str] = None
    motivo_discrepancia: Optional[str] = None
    ultima_nota: Optional[str] = None
    fecha_entrega: Optional[datetime] = None
    aprovechamiento_recortes: Optional[bool] = False
    piedras_recortes: Optional[int] = 0
    fecha_programada_desbaste: Optional[datetime] = None
    fecha_aprobacion_talla: Optional[datetime] = None
    aprobacion_talla_medio: Optional[str] = None
    notas: Optional[List[NotaLoteResponse]] = []
    entregas: List[EntregaLoteResponse] = []
    piedras: Optional[List[PiedraListDetailResponse]] = []
    registros_recortes: Optional[List[RegistroRecorteLoteResponse]] = []

    model_config = ConfigDict(from_attributes=True)


class LoteProgramacionDesbasteUpdate(BaseModel):
    fecha_programada_desbaste: Optional[datetime] = None
    fecha_aprobacion_talla: Optional[datetime] = None
    aprobacion_talla_medio: Optional[str] = None

    @field_validator("aprobacion_talla_medio")
    @classmethod
    def check_aprobacion_talla_medio(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            return None
        if cleaned not in ("Presencial", "Telefónica"):
            raise ValueError("aprobacion_talla_medio debe ser 'Presencial' o 'Telefónica'")
        return cleaned

# Piedra
class PiedraEstadoUpdate(BaseModel):
    estado: EstadoPiedra
    peso_ct: Optional[float] = None
    longitud_mm: Optional[float] = None
    ancho_mm: Optional[float] = None
    profundo_mm: Optional[float] = None
    plan_corte: Optional[str] = None
    proceso_id: Optional[int] = None
    ubicacion_id: Optional[int] = None
    tallador_id: Optional[int] = None
    foto_url: Optional[str] = None
    fotos_urls: Optional[List[str]] = None
    notas: Optional[str] = None
    requiere_tratamiento: Optional[bool] = None
    tipos_tratamiento: Optional[List[str]] = None
    peso_post_tratamiento_ct: Optional[float] = Field(default=None, ge=0)
    notas_tratamiento: Optional[str] = None
    fotos_tratamiento_urls: Optional[List[str]] = None
    qr_token: Optional[str] = None

    @field_validator("foto_url")
    @classmethod
    def check_foto_url(cls, v: Optional[str]) -> Optional[str]:
        return validate_safe_foto_url(v)

    @field_validator("fotos_urls")
    @classmethod
    def check_fotos_urls(cls, v: Optional[List[str]]) -> Optional[List[str]]:
        if v is None:
            return None
        deduped: List[str] = []
        seen: set[str] = set()
        for item in v:
            cleaned = validate_safe_foto_url(item)
            if cleaned and cleaned not in seen:
                seen.add(cleaned)
                deduped.append(cleaned)
        return deduped

    @field_validator("tipos_tratamiento")
    @classmethod
    def check_tipos_tratamiento(cls, v: Optional[List[str]]) -> Optional[List[str]]:
        if v is None:
            return None
        deduped: List[str] = []
        seen: set[str] = set()
        for item in v:
            cleaned = item.strip() if isinstance(item, str) else ""
            if cleaned and cleaned not in seen:
                seen.add(cleaned)
                deduped.append(cleaned)
        return deduped

    @field_validator("fotos_tratamiento_urls")
    @classmethod
    def check_fotos_tratamiento_urls(cls, v: Optional[List[str]]) -> Optional[List[str]]:
        if v is None:
            return None
        deduped: List[str] = []
        seen: set[str] = set()
        for item in v:
            cleaned = validate_safe_foto_url(item)
            if cleaned and cleaned not in seen:
                seen.add(cleaned)
                deduped.append(cleaned)
        return deduped


class PiedraRevertirRequest(BaseModel):
    estado_destino: EstadoPiedra


class DossierFotosResponse(BaseModel):
    lote_foto_url: Optional[str] = None
    ingreso_foto_url: Optional[str] = None
    tratamiento_foto_url: Optional[str] = None
    desbaste_foto_url: Optional[str] = None
    tallado_foto_url: Optional[str] = None
    entregado_foto_url: Optional[str] = None
    recorte_foto_url: Optional[str] = None
    ingreso_fotos_urls: List[str] = []
    tratamiento_fotos_urls: List[str] = []
    desbaste_fotos_urls: List[str] = []
    tallado_fotos_urls: List[str] = []
    entregado_fotos_urls: List[str] = []


class DossierDimensionesResponse(BaseModel):
    longitud_mm: Optional[float] = None
    ancho_mm: Optional[float] = None
    profundo_mm: Optional[float] = None


class PiedraDossierResponse(BaseModel):
    piedra_id: str
    lote_id: str
    orden_trabajo_id: Optional[str] = None
    tipo_piedra: str
    calidad: str
    trazabilidad_por_pieza: bool = True
    estado_actual: str
    es_recorte: bool = False
    piedra_padre_id: Optional[str] = None
    cliente_nombre: Optional[str] = None
    tallador_nombre: Optional[str] = None
    plan_corte: Optional[str] = None
    cristal_original_ct: Optional[float] = None
    peso_ingreso_ct: Optional[float] = None
    peso_tratamiento_ct: Optional[float] = None
    peso_desbaste_ct: Optional[float] = None
    peso_tallado_ct: Optional[float] = None
    peso_entregado_ct: Optional[float] = None
    rendimiento_talla_pct: Optional[float] = None
    perdida_talla_pct: Optional[float] = None
    participacion_cristal_pct: Optional[float] = None
    perdida_total_pct: Optional[float] = None
    dimensiones: DossierDimensionesResponse
    notas: dict[str, Optional[str]] = {}
    fechas: dict[str, Optional[datetime]] = {}
    fotos: DossierFotosResponse
    requiere_tratamiento: bool = False
    tipos_tratamiento: List[str] = []
    peso_post_tratamiento_ct: Optional[float] = None
    notas_tratamiento: Optional[str] = None
    fotos_tratamiento_urls: List[str] = []

    model_config = ConfigDict(from_attributes=True)


class PiedraRecorteInput(BaseModel):
    peso_ct: float = Field(..., gt=0)
    longitud_mm: Optional[float] = Field(default=None, gt=0)
    ancho_mm: Optional[float] = Field(default=None, gt=0)
    profundo_mm: Optional[float] = Field(default=None, gt=0)
    plan_corte: Optional[str] = None
    proceso_id: Optional[int] = None
    ubicacion_id: Optional[int] = None
    tallador_id: Optional[int] = None
    notas: Optional[str] = None


class PiedraSplitRequest(BaseModel):
    peso_madre_post_corte_ct: float = Field(..., gt=0)
    longitud_mm: Optional[float] = Field(default=None, gt=0)
    ancho_mm: Optional[float] = Field(default=None, gt=0)
    profundo_mm: Optional[float] = Field(default=None, gt=0)
    recortes: List[PiedraRecorteInput] = Field(..., min_length=1)
    proceso_id: Optional[int] = None
    ubicacion_id: Optional[int] = None
    tallador_id: Optional[int] = None
    notas: str = Field(..., min_length=1)
    foto_url: Optional[str] = None
    qr_token: Optional[str] = None

    @field_validator("notas")
    @classmethod
    def check_notas_not_blank(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("La nota justificativa es obligatoria al dividir una piedra.")
        return cleaned

    @field_validator("foto_url")
    @classmethod
    def check_foto_url(cls, v: Optional[str]) -> Optional[str]:
        return validate_safe_foto_url(v)


class PiedraSplitResponse(BaseModel):
    piedra_madre_id: str
    peso_madre_pre_corte_ct: float
    peso_madre_post_corte_ct: float
    lote_id: str
    recortes_generados: List[PiedraQRResponse]
    registro_recorte: RegistroRecorteLoteResponse

class PlanCorteUpdate(BaseModel):
    plan_corte: Optional[str] = None
    proceso_id: Optional[int] = None

class LoteAnular(BaseModel):
    nota: str

class HistorialEstadoResponse(BaseModel):
    id: int
    piedra_id: str
    estado_registrado: EstadoPiedra
    peso_ct: Optional[float]
    longitud_mm: Optional[float]
    ancho_mm: Optional[float]
    profundo_mm: Optional[float]
    plan_corte: Optional[str]
    proceso_id: Optional[int]
    ubicacion_id: Optional[int]
    tallador_id: Optional[int]
    foto_url: Optional[str]
    fotos_urls: Optional[List[str]] = []
    notas: Optional[str]
    requiere_tratamiento: Optional[bool] = False
    tipos_tratamiento: Optional[List[str]] = []
    peso_post_tratamiento_ct: Optional[float] = None
    notas_tratamiento: Optional[str] = None
    fotos_tratamiento_urls: Optional[List[str]] = []
    fecha_actualizacion: datetime

    model_config = ConfigDict(from_attributes=True)

# Orden de Trabajo
class FiguraDesgloseItem(BaseModel):
    figura: str = Field(..., min_length=1)
    cantidad_piedras: int = Field(..., ge=0)
    quilates: float = Field(..., ge=0)

    @field_validator("figura")
    @classmethod
    def check_figura_not_blank(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("El nombre de la figura es obligatorio.")
        return cleaned

    @model_validator(mode="after")
    def check_consistency(self) -> "FiguraDesgloseItem":
        if (self.cantidad_piedras > 0 and self.quilates <= 0) or (self.quilates > 0 and self.cantidad_piedras <= 0):
            raise ValueError(
                f"Inconsistencia en figura '{self.figura}': cantidad_piedras y quilates deben ser ambos > 0 o ambos 0."
            )
        return self


class BatchPiedraItemUpdate(BaseModel):
    piedra_id: str
    estado: EstadoPiedra
    peso_ct: Optional[float] = None
    longitud_mm: Optional[float] = None
    ancho_mm: Optional[float] = None
    profundo_mm: Optional[float] = None
    plan_corte: Optional[str] = None
    proceso_id: Optional[int] = None
    ubicacion_id: Optional[int] = None
    tallador_id: Optional[int] = None
    foto_url: Optional[str] = None
    fotos_urls: Optional[List[str]] = None
    notas: Optional[str] = None
    requiere_tratamiento: Optional[bool] = None
    tipos_tratamiento: Optional[List[str]] = None
    peso_post_tratamiento_ct: Optional[float] = Field(default=None, ge=0)
    notas_tratamiento: Optional[str] = None
    fotos_tratamiento_urls: Optional[List[str]] = None
    qr_token: Optional[str] = None

    @field_validator("foto_url")
    @classmethod
    def check_foto_url(cls, v: Optional[str]) -> Optional[str]:
        return validate_safe_foto_url(v)

    @field_validator("fotos_urls", "fotos_tratamiento_urls")
    @classmethod
    def check_fotos_list(cls, v: Optional[List[str]]) -> Optional[List[str]]:
        if v is None:
            return None
        return [u for item in v if (u := validate_safe_foto_url(item))]


class BatchPiedraEstadoRequest(BaseModel):
    items: List[BatchPiedraItemUpdate] = Field(..., min_length=1)


class OrdenTrabajoCerrar(BaseModel):
    responsable_entrega_id: Optional[int] = None
    identidad_verificada: bool = True
    rucom: Optional[str] = None
    quilates_entregados: Optional[float] = Field(default=None, ge=0)
    piedras_entregadas: Optional[int] = Field(default=None, ge=0)

    piedras_aceite_resina_no_endurecida: Optional[int] = Field(default=None, ge=0)
    quilates_aceite_resina_no_endurecida: Optional[float] = Field(default=None, ge=0)
    piedras_resina_endurecida: Optional[int] = Field(default=None, ge=0)
    quilates_resina_endurecida: Optional[float] = Field(default=None, ge=0)
    piedras_sin_especificar: Optional[int] = Field(default=None, ge=0)
    quilates_sin_especificar: Optional[float] = Field(default=None, ge=0)
    piedras_sin_tratamiento: Optional[int] = Field(default=None, ge=0)
    quilates_sin_tratamiento: Optional[float] = Field(default=None, ge=0)
    desglose_figuras: Optional[List[FiguraDesgloseItem]] = None

    valor_por_quilate: Optional[float] = Field(default=None, ge=0)
    fecha_facturacion: Optional[datetime] = None
    nota_proceso: Optional[str] = None
    nota_figuras: Optional[str] = None

    @model_validator(mode="after")
    def validate_breakdown(self) -> "OrdenTrabajoCerrar":
        categories = [
            ("Aceite/Resina no endurecida", self.piedras_aceite_resina_no_endurecida, self.quilates_aceite_resina_no_endurecida),
            ("Resina endurecida", self.piedras_resina_endurecida, self.quilates_resina_endurecida),
            ("Sin Especificar", self.piedras_sin_especificar, self.quilates_sin_especificar),
            ("Sin Tratamiento", self.piedras_sin_tratamiento, self.quilates_sin_tratamiento),
        ]
        total_piedras_cat = 0
        total_quilates_cat = 0.0
        for label, p, q in categories:
            if p is not None and q is not None:
                if (p > 0 and q <= 0) or (q > 0 and p <= 0):
                    raise ValueError(f"Inconsistencia en categoría '{label}': piedras y quilates deben ser ambos > 0 o ambos 0.")
            if p is not None:
                total_piedras_cat += p
            if q is not None:
                total_quilates_cat += q

        if self.piedras_entregadas is not None and total_piedras_cat > self.piedras_entregadas:
            raise ValueError(
                f"La suma de piedras del desglose ({total_piedras_cat}) supera las piedras entregadas ({self.piedras_entregadas})."
            )
        if self.quilates_entregados is not None and round(total_quilates_cat, 4) > round(self.quilates_entregados, 4):
            raise ValueError(
                f"La suma de quilates del desglose ({round(total_quilates_cat, 4)} ct) supera los quilates entregados ({self.quilates_entregados} ct)."
            )
        if self.desglose_figuras:
            total_p_fig = sum(item.cantidad_piedras for item in self.desglose_figuras)
            total_q_fig = sum(item.quilates for item in self.desglose_figuras)
            if self.piedras_entregadas is not None and total_p_fig > self.piedras_entregadas:
                raise ValueError(
                    f"La suma de piedras del desglose por figuras ({total_p_fig}) supera las piedras entregadas ({self.piedras_entregadas})."
                )
            if self.quilates_entregados is not None and round(total_q_fig, 4) > round(self.quilates_entregados, 4):
                raise ValueError(
                    f"La suma de quilates del desglose por figuras ({round(total_q_fig, 4)} ct) supera los quilates entregados ({self.quilates_entregados} ct)."
                )
        return self

class OrdenTrabajoFacturacionUpdate(BaseModel):
    rucom: Optional[str] = None
    valor_por_quilate: Optional[float] = Field(default=None, ge=0)
    fecha_facturacion: Optional[datetime] = None
    nota_proceso: Optional[str] = None
    nota_figuras: Optional[str] = None
    desglose_figuras: Optional[List[FiguraDesgloseItem]] = None

class OrdenTrabajoCreate(BaseModel):
    cliente_id: int
    responsable_recepcion_id: Optional[int] = None
    portador_id: Optional[int] = None
    rucom: Optional[str] = None
    valor_por_quilate: Optional[float] = Field(default=None, ge=0)
    notas_recepcion: Optional[str] = None

class OrdenTrabajoAdminUpdate(BaseModel):
    cliente_id: Optional[int] = None
    responsable_recepcion_id: Optional[int] = None
    responsable_entrega_id: Optional[int] = None
    rucom: Optional[str] = None
    valor_por_quilate: Optional[float] = Field(default=None, ge=0)
    fecha_facturacion: Optional[datetime] = None
    notas_recepcion: Optional[str] = None
    nota_proceso: Optional[str] = None
    nota_figuras: Optional[str] = None
    desglose_figuras: Optional[List[FiguraDesgloseItem]] = None

class OrdenLoteSummary(BaseModel):
    id: str
    tipo_piedra: str
    calidad: CalidadLote
    trazabilidad_por_pieza: bool = False
    modo_conteo: ModoConteoLote = ModoConteoLote.Especifico
    peso_piedra_muestra_ct: Optional[float] = None
    cantidad_piedras: int
    peso_total_ct: float
    estado_granel: str
    is_active: int
    portador_id: Optional[int] = None
    portador_nombre: Optional[str] = None
    portador_cedula: Optional[str] = None
    valor_por_quilate: Optional[float] = None
    total_facturar: Optional[float] = None
    quilates_entregados: float = 0.0
    piedras_entregadas: int = 0
    foto_url: Optional[str] = None
    motivo_discrepancia: Optional[str] = None
    ultima_nota: Optional[str] = None
    qr_token: Optional[str] = None
    aprovechamiento_recortes: Optional[bool] = False
    piedras_recortes: Optional[int] = 0

class OrdenTrabajoResponse(BaseModel):
    id: str
    lote_id: Optional[str] = None
    lotes: List[OrdenLoteSummary] = []
    cliente_id: Optional[int] = None
    responsable_recepcion_id: Optional[int] = None
    estado: EstadoOrdenTrabajo
    rucom: Optional[str] = None
    responsable_entrega_id: Optional[int] = None
    quilates_recibidos: float
    piedras_recibidas: int
    quilates_entregados: Optional[float] = None
    piedras_entregadas: Optional[int] = None

    piedras_aceite_resina_no_endurecida: Optional[int] = None
    quilates_aceite_resina_no_endurecida: Optional[float] = None
    piedras_resina_endurecida: Optional[int] = None
    quilates_resina_endurecida: Optional[float] = None
    piedras_sin_especificar: Optional[int] = None
    quilates_sin_especificar: Optional[float] = None
    piedras_sin_tratamiento: Optional[int] = None
    quilates_sin_tratamiento: Optional[float] = None
    desglose_figuras: Optional[List[FiguraDesgloseItem]] = None

    valor_por_quilate: Optional[float] = None
    total_facturar: Optional[float] = None
    fecha_recepcion: datetime
    fecha_entrega: Optional[datetime] = None
    fecha_facturacion: Optional[datetime] = None
    notas_recepcion: Optional[str] = None
    nota_proceso: Optional[str] = None
    nota_figuras: Optional[str] = None

    # Datos enriquecidos para el reporte contable
    tipo_piedra: Optional[str] = None
    calidad: Optional[CalidadLote] = None
    cliente_nombre: Optional[str] = None
    cliente_tipo_documento: Optional[str] = None
    cliente_cedula: Optional[str] = None
    cliente_email: Optional[str] = None
    responsable_recepcion_nombre: Optional[str] = None
    responsable_entrega_nombre: Optional[str] = None
    responsable_entrega_cedula: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)
