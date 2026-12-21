from app.auth import create_access_token, get_password_hash
from app.models import (
    CalidadLote,
    EstadoPiedra,
    HistorialEstadoPiedra,
    Lote,
    Persona,
    Piedra,
    RegistroRecorteLote,
    RolPersona,
)


def _headers_for(username: str, rol: str) -> dict[str, str]:
    token = create_access_token({"sub": username, "rol": rol})
    return {"Authorization": f"Bearer {token}"}


def _ensure_actors(db):
    cliente = db.query(Persona).filter(Persona.username == "dossier_cliente").first()
    if not cliente:
        cliente = Persona(
            nombre="Cliente Dossier",
            rol=RolPersona.Cliente,
            username="dossier_cliente",
            password_hash=get_password_hash("cliente123"),
        )
        db.add(cliente)

    portador = db.query(Persona).filter(Persona.cedula == "900123456").first()
    if not portador:
        portador = Persona(
            nombre="Portador Dossier",
            rol=RolPersona.Portador,
            tipo_documento="CC",
            cedula="900123456",
            telefono="3009001234",
        )
        db.add(portador)

    tallador = db.query(Persona).filter(Persona.username == "dossier_tallador").first()
    if not tallador:
        tallador = Persona(
            nombre="Maestro Tallador",
            rol=RolPersona.Tallador,
            username="dossier_tallador",
            password_hash=get_password_hash("tallador123"),
            cedula="900654321",
        )
        db.add(tallador)

    db.commit()
    return cliente, portador, tallador


def test_dossier_requires_admin_and_eligible_state(client, test_db, auth_headers_operador, auth_headers_admin):
    db = test_db()
    cliente, portador, tallador = _ensure_actors(db)

    lote = Lote(
        id="TRZ-2026-901",
        cliente_id=cliente.id,
        responsable_id=1,
        portador_id=portador.id,
        cantidad_piedras=1,
        peso_total_ct=15.0,
        tipo_piedra="Esmeralda",
        calidad=CalidadLote.Fina,
        foto_url="/uploads/lote_901.webp",
    )
    db.add(lote)
    piedra = Piedra(
        id="TRZ-2026-901-001",
        lote_id=lote.id,
        estado_actual=EstadoPiedra.Desbaste,
    )
    db.add(piedra)
    db.add(
        HistorialEstadoPiedra(
            piedra_id=piedra.id,
            estado_registrado=EstadoPiedra.Ingreso,
            peso_ct=15.0,
            foto_url="/uploads/ing_901.webp",
        )
    )
    db.add(
        HistorialEstadoPiedra(
            piedra_id=piedra.id,
            estado_registrado=EstadoPiedra.Desbaste,
            peso_ct=12.0,
            tallador_id=tallador.id,
            foto_url="/uploads/desb_901.webp",
        )
    )
    db.commit()
    db.close()

    # Unauthenticated -> 401
    assert client.get("/piedras/TRZ-2026-901-001/dossier").status_code == 401

    # Non-Admin (Operador, Tallador, Cliente) -> 403
    assert client.get("/piedras/TRZ-2026-901-001/dossier", headers=auth_headers_operador).status_code == 403
    assert (
        client.get(
            "/piedras/TRZ-2026-901-001/dossier",
            headers=_headers_for("dossier_tallador", "Tallador"),
        ).status_code
        == 403
    )
    assert (
        client.get(
            "/piedras/TRZ-2026-901-001/dossier",
            headers=_headers_for("dossier_cliente", "Cliente"),
        ).status_code
        == 403
    )

    # Admin when stone is still in Desbaste -> 400
    res_desb = client.get("/piedras/TRZ-2026-901-001/dossier", headers=auth_headers_admin)
    assert res_desb.status_code == 400


def test_dossier_split_recorte_and_tallado_entregado_calculations(client, test_db, auth_headers_admin):
    db = test_db()
    cliente, portador, tallador = _ensure_actors(db)

    lote = Lote(
        id="TRZ-2026-902",
        cliente_id=cliente.id,
        responsable_id=1,
        portador_id=portador.id,
        cantidad_piedras=1,
        peso_total_ct=32.0,
        tipo_piedra="Esmeralda",
        calidad=CalidadLote.Fina,
        foto_url="/uploads/lote_902.webp",
        aprovechamiento_recortes=True,
    )
    db.add(lote)

    madre = Piedra(
        id="TRZ-2026-902-001",
        lote_id=lote.id,
        estado_actual=EstadoPiedra.Desbaste,
    )
    db.add(madre)
    db.add(
        HistorialEstadoPiedra(
            piedra_id=madre.id,
            estado_registrado=EstadoPiedra.Ingreso,
            peso_ct=32.0,
            foto_url="/uploads/madre_ing.webp",
            notas="Cristal original en bruto",
        )
    )

    recorte = Piedra(
        id="TRZ-2026-902-001R1",
        lote_id=lote.id,
        piedra_padre_id=madre.id,
        estado_actual=EstadoPiedra.Tallado,
    )
    db.add(recorte)
    db.add(
        RegistroRecorteLote(
            lote_id=lote.id,
            piedra_madre_id=madre.id,
            autor_id=2,
            cantidad_recortes=1,
            peso_recortes_ct=7.7,
            nota="Primer recorte selecto",
            foto_url="/uploads/recorte_split.webp",
        )
    )
    db.add(
        HistorialEstadoPiedra(
            piedra_id=recorte.id,
            estado_registrado=EstadoPiedra.Ingreso,
            peso_ct=7.7,
            plan_corte="Talla Esmeralda",
        )
    )
    db.add(
        HistorialEstadoPiedra(
            piedra_id=recorte.id,
            estado_registrado=EstadoPiedra.Desbaste,
            peso_ct=7.7,
            tallador_id=tallador.id,
            foto_url="/uploads/recorte_desb.webp",
        )
    )
    db.add(
        HistorialEstadoPiedra(
            piedra_id=recorte.id,
            estado_registrado=EstadoPiedra.Tallado,
            peso_ct=5.7,
            longitud_mm=11.2,
            ancho_mm=9.4,
            profundo_mm=6.1,
            plan_corte="Talla Esmeralda",
            tallador_id=tallador.id,
            foto_url="/uploads/recorte_tallado.webp",
            notas="Facetado completo",
        )
    )
    db.commit()
    db.close()

    res = client.get("/piedras/TRZ-2026-902-001R1/dossier", headers=auth_headers_admin)
    assert res.status_code == 200
    data = res.json()

    assert data["piedra_id"] == "TRZ-2026-902-001R1"
    assert data["lote_id"] == "TRZ-2026-902"
    assert data["es_recorte"] is True
    assert data["piedra_padre_id"] == "TRZ-2026-902-001"
    assert data["cristal_original_ct"] == 32.0
    assert data["peso_desbaste_ct"] == 7.7
    assert data["peso_tallado_ct"] == 5.7
    assert data["peso_entregado_ct"] is None
    assert data["rendimiento_talla_pct"] == 74.03
    assert data["perdida_talla_pct"] == 25.97
    assert data["participacion_cristal_pct"] == 17.81
    assert data["perdida_total_pct"] == 82.19
    assert data["tallador_nombre"] == "Maestro Tallador"
    assert data["plan_corte"] == "Talla Esmeralda"
    assert data["fotos"]["ingreso_foto_url"] == "/uploads/madre_ing.webp"
    assert data["fotos"]["desbaste_foto_url"] == "/uploads/recorte_desb.webp"
    assert data["fotos"]["tallado_foto_url"] == "/uploads/recorte_tallado.webp"
    assert data["fotos"]["recorte_foto_url"] == "/uploads/recorte_split.webp"

    # Transition to Entregado and verify peso_entregado_ct is populated
    db = test_db()
    rec = db.query(Piedra).filter(Piedra.id == "TRZ-2026-902-001R1").first()
    rec.estado_actual = EstadoPiedra.Entregado
    db.add(
        HistorialEstadoPiedra(
            piedra_id=rec.id,
            estado_registrado=EstadoPiedra.Entregado,
            peso_ct=5.72,
            foto_url="/uploads/recorte_entregado.webp",
        )
    )
    db.commit()
    db.close()

    res_ent = client.get("/piedras/TRZ-2026-902-001R1/dossier", headers=auth_headers_admin)
    assert res_ent.status_code == 200
    data_ent = res_ent.json()
    assert data_ent["estado_actual"] == "Entregado"
    assert data_ent["peso_entregado_ct"] == 5.72
    assert data_ent["fotos"]["entregado_foto_url"] == "/uploads/recorte_entregado.webp"
    assert data_ent["requiere_tratamiento"] is False
    assert data_ent["tipos_tratamiento"] == []
    assert data_ent["peso_post_tratamiento_ct"] is None
    assert data_ent["notas_tratamiento"] is None
    assert data_ent["fotos_tratamiento_urls"] == []


def test_dossier_con_tratamiento_consolidado(client, test_db, auth_headers_admin):
    db = test_db()
    cliente, _portador, tallador = _ensure_actors(db)

    lote = Lote(
        id="TRZ-2026-903",
        cliente_id=cliente.id,
        cantidad_piedras=1,
        peso_total_ct=15.0,
        tipo_piedra="Esmeralda",
        calidad=CalidadLote.Fina,
        responsable_id=1,
    )
    db.add(lote)
    db.flush()

    piedra = Piedra(
        id="TRZ-2026-903-001",
        lote_id=lote.id,
        estado_actual=EstadoPiedra.Tallado,
        qr_token="qr-903-1",
    )
    db.add(piedra)
    db.flush()

    db.add(
        HistorialEstadoPiedra(
            piedra_id=piedra.id,
            estado_registrado=EstadoPiedra.Ingreso,
            peso_ct=10.0,
        )
    )
    db.add(
        HistorialEstadoPiedra(
            piedra_id=piedra.id,
            estado_registrado=EstadoPiedra.Desbaste,
            peso_ct=8.0,
            tallador_id=tallador.id,
            requiere_tratamiento=True,
            tipos_tratamiento=["Aceite/Resina no endurecida"],
            notas_tratamiento="Inmersión inicial",
            fotos_tratamiento_urls=["/uploads/trat_desb.webp"],
        )
    )
    db.add(
        HistorialEstadoPiedra(
            piedra_id=piedra.id,
            estado_registrado=EstadoPiedra.Tallado,
            peso_ct=6.0,
            tallador_id=tallador.id,
            requiere_tratamiento=True,
            tipos_tratamiento=["Aceite/Resina no endurecida", "Otro"],
            peso_post_tratamiento_ct=6.25,
            notas_tratamiento="Sellado final",
            fotos_tratamiento_urls=["/uploads/trat_tall.webp"],
        )
    )
    db.commit()
    db.close()

    res = client.get("/piedras/TRZ-2026-903-001/dossier", headers=auth_headers_admin)
    assert res.status_code == 200
    data = res.json()
    assert data["requiere_tratamiento"] is True
    assert data["tipos_tratamiento"] == ["Aceite/Resina no endurecida", "Otro"]
    assert data["peso_post_tratamiento_ct"] == 6.25
    assert data["notas_tratamiento"] == "Sellado final"
    assert "/uploads/trat_desb.webp" in data["fotos_tratamiento_urls"]
    assert "/uploads/trat_tall.webp" in data["fotos_tratamiento_urls"]

