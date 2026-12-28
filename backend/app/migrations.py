from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine
from .database import Base


def run_non_destructive_migrations(engine: Engine) -> None:
    """Safely adds new columns and migrates 1:1 -> 1:N OT-Lote schema without losing data."""
    Base.metadata.create_all(bind=engine)
    inspector = inspect(engine)

    with engine.begin() as conn:
        if "personas" in inspector.get_table_names():
            persona_cols = {col["name"] for col in inspector.get_columns("personas")}
            if "tipo_documento" not in persona_cols:
                conn.execute(text("ALTER TABLE personas ADD COLUMN tipo_documento VARCHAR(20)"))

        if "lotes" in inspector.get_table_names():
            lote_cols = {col["name"] for col in inspector.get_columns("lotes")}
            if "orden_trabajo_id" not in lote_cols:
                conn.execute(text("ALTER TABLE lotes ADD COLUMN orden_trabajo_id VARCHAR(50)"))
            if "tipo_piedra" not in lote_cols:
                conn.execute(text("ALTER TABLE lotes ADD COLUMN tipo_piedra VARCHAR(100) NOT NULL DEFAULT 'Esmeralda'"))
            if "calidad" not in lote_cols:
                conn.execute(text("ALTER TABLE lotes ADD COLUMN calidad VARCHAR(20) NOT NULL DEFAULT 'Fina'"))
            if "estado_granel" not in lote_cols:
                conn.execute(text("ALTER TABLE lotes ADD COLUMN estado_granel VARCHAR(30) NOT NULL DEFAULT 'Recibido'"))
            if "portador_id" not in lote_cols:
                conn.execute(text("ALTER TABLE lotes ADD COLUMN portador_id INTEGER"))
            if "valor_por_quilate" not in lote_cols:
                conn.execute(text("ALTER TABLE lotes ADD COLUMN valor_por_quilate FLOAT"))
            if "quilates_entregados" not in lote_cols:
                conn.execute(text("ALTER TABLE lotes ADD COLUMN quilates_entregados FLOAT NOT NULL DEFAULT 0.0"))
            if "piedras_entregadas" not in lote_cols:
                conn.execute(text("ALTER TABLE lotes ADD COLUMN piedras_entregadas INTEGER NOT NULL DEFAULT 0"))
            if "total_facturar" not in lote_cols:
                conn.execute(text("ALTER TABLE lotes ADD COLUMN total_facturar FLOAT"))
            if "foto_url" not in lote_cols:
                conn.execute(text("ALTER TABLE lotes ADD COLUMN foto_url VARCHAR(1024)"))
            if "motivo_discrepancia" not in lote_cols:
                conn.execute(text("ALTER TABLE lotes ADD COLUMN motivo_discrepancia TEXT"))
            if "fecha_entrega" not in lote_cols:
                conn.execute(text("ALTER TABLE lotes ADD COLUMN fecha_entrega DATETIME"))
            if "modo_conteo" not in lote_cols:
                conn.execute(text("ALTER TABLE lotes ADD COLUMN modo_conteo VARCHAR(20) NOT NULL DEFAULT 'Especifico'"))
            if "peso_piedra_muestra_ct" not in lote_cols:
                conn.execute(text("ALTER TABLE lotes ADD COLUMN peso_piedra_muestra_ct FLOAT"))
            if "aprovechamiento_recortes" not in lote_cols:
                conn.execute(text("ALTER TABLE lotes ADD COLUMN aprovechamiento_recortes BOOLEAN NOT NULL DEFAULT 0"))
            if "piedras_recortes" not in lote_cols:
                conn.execute(text("ALTER TABLE lotes ADD COLUMN piedras_recortes INTEGER NOT NULL DEFAULT 0"))
            if "fecha_programada_desbaste" not in lote_cols:
                conn.execute(text("ALTER TABLE lotes ADD COLUMN fecha_programada_desbaste DATETIME"))
            if "fecha_aprobacion_talla" not in lote_cols:
                conn.execute(text("ALTER TABLE lotes ADD COLUMN fecha_aprobacion_talla DATETIME"))
            if "aprobacion_talla_medio" not in lote_cols:
                conn.execute(text("ALTER TABLE lotes ADD COLUMN aprobacion_talla_medio VARCHAR(30)"))
            if "trazabilidad_por_pieza" not in lote_cols:
                conn.execute(text("ALTER TABLE lotes ADD COLUMN trazabilidad_por_pieza BOOLEAN NOT NULL DEFAULT 0"))
                conn.execute(text("UPDATE lotes SET trazabilidad_por_pieza = 1 WHERE calidad = 'Fina'"))

        if "piedras" in inspector.get_table_names():
            piedra_cols = {col["name"] for col in inspector.get_columns("piedras")}
            if "piedra_padre_id" not in piedra_cols:
                conn.execute(text("ALTER TABLE piedras ADD COLUMN piedra_padre_id VARCHAR(50)"))

        if "historial_estados_piedra" in inspector.get_table_names():
            hist_cols = {col["name"] for col in inspector.get_columns("historial_estados_piedra")}
            if "fotos_urls" not in hist_cols:
                conn.execute(text("ALTER TABLE historial_estados_piedra ADD COLUMN fotos_urls JSON"))
            if "requiere_tratamiento" not in hist_cols:
                conn.execute(text("ALTER TABLE historial_estados_piedra ADD COLUMN requiere_tratamiento BOOLEAN NOT NULL DEFAULT 0"))
            if "tipos_tratamiento" not in hist_cols:
                conn.execute(text("ALTER TABLE historial_estados_piedra ADD COLUMN tipos_tratamiento JSON"))
            if "peso_post_tratamiento_ct" not in hist_cols:
                conn.execute(text("ALTER TABLE historial_estados_piedra ADD COLUMN peso_post_tratamiento_ct FLOAT"))
            if "notas_tratamiento" not in hist_cols:
                conn.execute(text("ALTER TABLE historial_estados_piedra ADD COLUMN notas_tratamiento TEXT"))
            if "fotos_tratamiento_urls" not in hist_cols:
                conn.execute(text("ALTER TABLE historial_estados_piedra ADD COLUMN fotos_tratamiento_urls JSON"))

        if "ordenes_trabajo" in inspector.get_table_names():
            ot_cols = {col["name"] for col in inspector.get_columns("ordenes_trabajo")}
            if "cliente_id" not in ot_cols:
                conn.execute(text("ALTER TABLE ordenes_trabajo ADD COLUMN cliente_id INTEGER"))
            if "responsable_recepcion_id" not in ot_cols:
                conn.execute(text("ALTER TABLE ordenes_trabajo ADD COLUMN responsable_recepcion_id INTEGER"))
            if "desglose_figuras" not in ot_cols:
                conn.execute(text("ALTER TABLE ordenes_trabajo ADD COLUMN desglose_figuras JSON"))

            # If legacy 1:1 ordenes_trabajo had lote_id NOT NULL, backfill lotes.orden_trabajo_id and rebuild table
            if "lote_id" in ot_cols:
                conn.execute(text("""
                    UPDATE lotes
                    SET orden_trabajo_id = (
                        SELECT ot.id FROM ordenes_trabajo ot WHERE ot.lote_id = lotes.id
                    )
                    WHERE orden_trabajo_id IS NULL
                """))
                conn.execute(text("""
                    UPDATE ordenes_trabajo
                    SET cliente_id = COALESCE(cliente_id, (SELECT l.cliente_id FROM lotes l WHERE l.id = ordenes_trabajo.lote_id)),
                        responsable_recepcion_id = COALESCE(responsable_recepcion_id, (SELECT l.responsable_id FROM lotes l WHERE l.id = ordenes_trabajo.lote_id))
                """))
                conn.execute(text("""
                    CREATE TABLE ordenes_trabajo_new (
                        id VARCHAR(50) NOT NULL PRIMARY KEY,
                        cliente_id INTEGER REFERENCES personas(id),
                        responsable_recepcion_id INTEGER REFERENCES personas(id),
                        estado VARCHAR(10) NOT NULL DEFAULT 'Abierta',
                        rucom VARCHAR(100),
                        responsable_entrega_id INTEGER REFERENCES personas(id),
                        quilates_recibidos FLOAT NOT NULL DEFAULT 0.0,
                        piedras_recibidas INTEGER NOT NULL DEFAULT 0,
                        quilates_entregados FLOAT,
                        piedras_entregadas INTEGER,
                        piedras_aceite_resina_no_endurecida INTEGER,
                        quilates_aceite_resina_no_endurecida FLOAT,
                        piedras_resina_endurecida INTEGER,
                        quilates_resina_endurecida FLOAT,
                        piedras_sin_especificar INTEGER,
                        quilates_sin_especificar FLOAT,
                        piedras_sin_tratamiento INTEGER,
                        quilates_sin_tratamiento FLOAT,
                        valor_por_quilate FLOAT,
                        total_facturar FLOAT,
                        fecha_recepcion DATETIME NOT NULL,
                        fecha_entrega DATETIME,
                        fecha_facturacion DATETIME,
                        notas_recepcion TEXT,
                        nota_proceso TEXT,
                        nota_figuras TEXT
                    )
                """))
                conn.execute(text("""
                    INSERT INTO ordenes_trabajo_new (
                        id, cliente_id, responsable_recepcion_id, estado, rucom, responsable_entrega_id,
                        quilates_recibidos, piedras_recibidas, quilates_entregados, piedras_entregadas,
                        piedras_aceite_resina_no_endurecida, quilates_aceite_resina_no_endurecida,
                        piedras_resina_endurecida, quilates_resina_endurecida,
                        piedras_sin_especificar, quilates_sin_especificar,
                        piedras_sin_tratamiento, quilates_sin_tratamiento,
                        valor_por_quilate, total_facturar,
                        fecha_recepcion, fecha_entrega, fecha_facturacion,
                        notas_recepcion, nota_proceso, nota_figuras
                    )
                    SELECT
                        id, cliente_id, responsable_recepcion_id, estado, rucom, responsable_entrega_id,
                        quilates_recibidos, piedras_recibidas, quilates_entregados, piedras_entregadas,
                        piedras_aceite_resina_no_endurecida, quilates_aceite_resina_no_endurecida,
                        piedras_resina_endurecida, quilates_resina_endurecida,
                        piedras_sin_especificar, quilates_sin_especificar,
                        piedras_sin_tratamiento, quilates_sin_tratamiento,
                        valor_por_quilate, total_facturar,
                        fecha_recepcion, fecha_entrega, fecha_facturacion,
                        notas_recepcion, nota_proceso, nota_figuras
                    FROM ordenes_trabajo
                """))
                conn.execute(text("DROP TABLE ordenes_trabajo"))
                conn.execute(text("ALTER TABLE ordenes_trabajo_new RENAME TO ordenes_trabajo"))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_ordenes_trabajo_id ON ordenes_trabajo (id)"))
