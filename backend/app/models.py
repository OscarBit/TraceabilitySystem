import enum
from sqlalchemy import Column, Integer, String, Float, ForeignKey, DateTime, Enum, Text, Boolean, JSON
from sqlalchemy.orm import relationship
from datetime import datetime, timezone
from .database import Base

class RolPersona(enum.Enum):
    Cliente = "Cliente"
    Operador = "Operador"
    Tallador = "Tallador"
    Administrador = "Administrador"
    Portador = "Portador"

class EstadoPiedra(enum.Enum):
    Ingreso = "Ingreso"
    Tratamiento = "Tratamiento"
    Desbaste = "Desbaste"
    Tallado = "Tallado"
    Entregado = "Entregado"

class CalidadLote(enum.Enum):
    Fina = "Fina"
    Comercial_A = "Comercial_A"
    Comercial_B = "Comercial_B"
    Comercial_C = "Comercial_C"

class ModoConteoLote(enum.Enum):
    Especifico = "Especifico"
    Estimado = "Estimado"

class EstadoOrdenTrabajo(enum.Enum):
    Abierta = "Abierta"
    Entregada = "Entregada"
    Anulada = "Anulada"

class Persona(Base):
    __tablename__ = "personas"

    id = Column(Integer, primary_key=True, index=True)
    nombre = Column(String(255), nullable=False)
    rol = Column(Enum(RolPersona), nullable=False)
    username = Column(String(50), unique=True, index=True, nullable=True)
    email = Column(String(255), unique=True, index=True, nullable=True)
    tipo_documento = Column(String(20), nullable=True)
    cedula = Column(String(50), nullable=True)
    telefono = Column(String(50), nullable=True)
    password_hash = Column(String(255), nullable=True)
    two_factor_code = Column(String(10), nullable=True)
    totp_secret = Column(String(32), nullable=True)

class Ubicacion(Base):
    __tablename__ = "ubicaciones"

    id = Column(Integer, primary_key=True, index=True)
    nombre = Column(String(255), nullable=False)

class Lote(Base):
    __tablename__ = "lotes"

    id = Column(String(50), primary_key=True, index=True)
    orden_trabajo_id = Column(String(50), ForeignKey("ordenes_trabajo.id"), nullable=True, index=True)
    cliente_id = Column(Integer, ForeignKey("personas.id"), nullable=False)
    cantidad_piedras = Column(Integer, nullable=False)
    peso_total_ct = Column(Float, nullable=False)
    tipo_piedra = Column(String(100), default="Esmeralda", nullable=False)
    calidad = Column(Enum(CalidadLote), default=CalidadLote.Fina, nullable=False)
    trazabilidad_por_pieza = Column(Boolean, default=False, nullable=False)
    modo_conteo = Column(Enum(ModoConteoLote), default=ModoConteoLote.Especifico, nullable=False)
    peso_piedra_muestra_ct = Column(Float, nullable=True)
    estado_granel = Column(String(30), default="Recibido", nullable=False)
    responsable_id = Column(Integer, ForeignKey("personas.id"), nullable=False)
    portador_id = Column(Integer, ForeignKey("personas.id"), nullable=True)
    fecha_registro = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    qr_token = Column(String(255), nullable=True)
    is_active = Column(Integer, default=1)  # 1 for active, 0 for rejected
    motivo_anulacion = Column(Text, nullable=True)
    valor_por_quilate = Column(Float, nullable=True)
    quilates_entregados = Column(Float, default=0.0, nullable=False)
    piedras_entregadas = Column(Integer, default=0, nullable=False)
    total_facturar = Column(Float, nullable=True)
    foto_url = Column(String(1024), nullable=True)
    motivo_discrepancia = Column(Text, nullable=True)
    fecha_entrega = Column(DateTime, nullable=True)
    aprovechamiento_recortes = Column(Boolean, default=False, nullable=False)
    piedras_recortes = Column(Integer, default=0, nullable=False)
    fecha_programada_desbaste = Column(DateTime, nullable=True)
    fecha_aprobacion_talla = Column(DateTime, nullable=True)
    aprobacion_talla_medio = Column(String(30), nullable=True)

    cliente = relationship("Persona", foreign_keys=[cliente_id])
    responsable = relationship("Persona", foreign_keys=[responsable_id])
    portador = relationship("Persona", foreign_keys=[portador_id])
    piedras = relationship("Piedra", back_populates="lote", order_by="Piedra.id.asc()")
    orden_trabajo = relationship("OrdenTrabajo", back_populates="lotes", foreign_keys=[orden_trabajo_id])
    entregas = relationship("EntregaLote", back_populates="lote", order_by="EntregaLote.fecha_entrega.asc()")
    notas = relationship("NotaLote", back_populates="lote", order_by="NotaLote.fecha_creacion.asc()")
    registros_recortes = relationship(
        "RegistroRecorteLote",
        back_populates="lote",
        order_by="RegistroRecorteLote.fecha_registro.asc(), RegistroRecorteLote.id.asc()",
    )


class EntregaLote(Base):
    __tablename__ = "entregas_lote"

    id = Column(Integer, primary_key=True, index=True)
    lote_id = Column(String(50), ForeignKey("lotes.id"), nullable=False, index=True)
    portador_id = Column(Integer, ForeignKey("personas.id"), nullable=False)
    responsable_entrega_id = Column(Integer, ForeignKey("personas.id"), nullable=False)
    piedras_entregadas = Column(Integer, nullable=False)
    quilates_entregados = Column(Float, nullable=False)
    foto_url = Column(String(1024), nullable=True)
    notas = Column(Text, nullable=True)
    identidad_verificada = Column(Boolean, default=True, nullable=False)
    fecha_entrega = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)

    lote = relationship("Lote", back_populates="entregas")
    portador = relationship("Persona", foreign_keys=[portador_id])
    responsable_entrega = relationship("Persona", foreign_keys=[responsable_entrega_id])


class NotaLote(Base):
    __tablename__ = "notas_lote"

    id = Column(Integer, primary_key=True, index=True)
    lote_id = Column(String(50), ForeignKey("lotes.id"), nullable=False, index=True)
    autor_id = Column(Integer, ForeignKey("personas.id"), nullable=False)
    entrega_id = Column(Integer, ForeignKey("entregas_lote.id"), nullable=True)
    contenido = Column(Text, nullable=False)
    fecha_creacion = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)
    fecha_actualizacion = Column(DateTime, nullable=True)

    lote = relationship("Lote", back_populates="notas")
    autor = relationship("Persona", foreign_keys=[autor_id])
    entrega = relationship("EntregaLote", foreign_keys=[entrega_id])


class OrdenTrabajo(Base):
    __tablename__ = "ordenes_trabajo"

    id = Column(String(50), primary_key=True, index=True)
    cliente_id = Column(Integer, ForeignKey("personas.id"), nullable=True)
    responsable_recepcion_id = Column(Integer, ForeignKey("personas.id"), nullable=True)
    estado = Column(Enum(EstadoOrdenTrabajo), default=EstadoOrdenTrabajo.Abierta, nullable=False)

    # Datos regulatorios y de entrega (RUCOM es opcional y propio de cada OT)
    rucom = Column(String(100), nullable=True)
    responsable_entrega_id = Column(Integer, ForeignKey("personas.id"), nullable=True)

    # Totales de material (consolidado de lotes activos)
    quilates_recibidos = Column(Float, default=0.0, nullable=False)
    piedras_recibidas = Column(Integer, default=0, nullable=False)
    quilates_entregados = Column(Float, nullable=True)
    piedras_entregadas = Column(Integer, nullable=True)

    # Desglose opcional por tratamiento al finalizar (independiente de transformación)
    piedras_aceite_resina_no_endurecida = Column(Integer, nullable=True)
    quilates_aceite_resina_no_endurecida = Column(Float, nullable=True)
    piedras_resina_endurecida = Column(Integer, nullable=True)
    quilates_resina_endurecida = Column(Float, nullable=True)
    piedras_sin_especificar = Column(Integer, nullable=True)
    quilates_sin_especificar = Column(Float, nullable=True)
    piedras_sin_tratamiento = Column(Integer, nullable=True)
    quilates_sin_tratamiento = Column(Float, nullable=True)
    desglose_figuras = Column(JSON, nullable=True)

    # Valores contables (COP)
    valor_por_quilate = Column(Float, nullable=True)
    total_facturar = Column(Float, nullable=True)

    # Fechas
    fecha_recepcion = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)
    fecha_entrega = Column(DateTime, nullable=True)
    fecha_facturacion = Column(DateTime, nullable=True)

    # Notas de recepción y facturación
    notas_recepcion = Column(Text, nullable=True)
    nota_proceso = Column(Text, nullable=True)
    nota_figuras = Column(Text, nullable=True)

    cliente = relationship("Persona", foreign_keys=[cliente_id])
    responsable_recepcion = relationship("Persona", foreign_keys=[responsable_recepcion_id])
    responsable_entrega = relationship("Persona", foreign_keys=[responsable_entrega_id])
    lotes = relationship("Lote", back_populates="orden_trabajo", foreign_keys=[Lote.orden_trabajo_id])

class Piedra(Base):
    __tablename__ = "piedras"

    id = Column(String(50), primary_key=True, index=True)
    lote_id = Column(String(50), ForeignKey("lotes.id"), nullable=False)
    piedra_padre_id = Column(String(50), ForeignKey("piedras.id"), nullable=True, index=True)
    estado_actual = Column(Enum(EstadoPiedra), default=EstadoPiedra.Ingreso)
    qr_token = Column(String(255), nullable=True)

    lote = relationship("Lote", back_populates="piedras")
    piedra_padre = relationship(
        "Piedra",
        remote_side=[id],
        back_populates="recortes",
        foreign_keys=[piedra_padre_id],
    )
    recortes = relationship(
        "Piedra",
        back_populates="piedra_padre",
        foreign_keys=[piedra_padre_id],
        order_by="Piedra.id.asc()",
    )
    historial = relationship(
        "HistorialEstadoPiedra",
        back_populates="piedra",
        order_by="HistorialEstadoPiedra.fecha_actualizacion.asc(), HistorialEstadoPiedra.id.asc()",
    )


class RegistroRecorteLote(Base):
    __tablename__ = "registros_recorte_lote"

    id = Column(Integer, primary_key=True, index=True)
    lote_id = Column(String(50), ForeignKey("lotes.id"), nullable=False, index=True)
    piedra_madre_id = Column(String(50), ForeignKey("piedras.id"), nullable=True, index=True)
    entrega_id = Column(Integer, ForeignKey("entregas_lote.id"), nullable=True, index=True)
    autor_id = Column(Integer, ForeignKey("personas.id"), nullable=False)
    cantidad_recortes = Column(Integer, default=0, nullable=False)
    peso_recortes_ct = Column(Float, nullable=True)
    nota = Column(Text, nullable=False)
    foto_url = Column(String(1024), nullable=True)
    fecha_registro = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)

    lote = relationship("Lote", back_populates="registros_recortes")
    piedra_madre = relationship("Piedra", foreign_keys=[piedra_madre_id])
    entrega = relationship("EntregaLote", foreign_keys=[entrega_id])
    autor = relationship("Persona", foreign_keys=[autor_id])

class Proceso(Base):
    __tablename__ = "procesos"

    id = Column(Integer, primary_key=True, index=True)
    nombre = Column(String(255), nullable=False)
    descripcion = Column(Text, nullable=True)


class Tratamiento(Base):
    __tablename__ = "tratamientos"

    id = Column(Integer, primary_key=True, index=True)
    nombre = Column(String(255), unique=True, nullable=False)
    descripcion = Column(Text, nullable=True)

class HistorialEstadoPiedra(Base):
    __tablename__ = "historial_estados_piedra"

    id = Column(Integer, primary_key=True, index=True)
    piedra_id = Column(String(50), ForeignKey("piedras.id"), nullable=False)
    estado_registrado = Column(Enum(EstadoPiedra), nullable=False)
    peso_ct = Column(Float, nullable=True)
    longitud_mm = Column(Float, nullable=True)
    ancho_mm = Column(Float, nullable=True)
    profundo_mm = Column(Float, nullable=True)
    plan_corte = Column(String(255), nullable=True) # Legacy text
    proceso_id = Column(Integer, ForeignKey("procesos.id"), nullable=True)
    ubicacion_id = Column(Integer, ForeignKey("ubicaciones.id"), nullable=True)
    tallador_id = Column(Integer, ForeignKey("personas.id"), nullable=True)
    foto_url = Column(String(1024), nullable=True)
    fotos_urls = Column(JSON, nullable=True)
    notas = Column(Text, nullable=True)
    requiere_tratamiento = Column(Boolean, default=False, nullable=False)
    tipos_tratamiento = Column(JSON, nullable=True)
    peso_post_tratamiento_ct = Column(Float, nullable=True)
    notas_tratamiento = Column(Text, nullable=True)
    fotos_tratamiento_urls = Column(JSON, nullable=True)
    fecha_actualizacion = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    piedra = relationship("Piedra", back_populates="historial")
    proceso = relationship("Proceso")
    ubicacion = relationship("Ubicacion")
    tallador = relationship("Persona")
