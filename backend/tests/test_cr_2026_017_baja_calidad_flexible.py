from app.auth import create_access_token, get_password_hash
from app.models import Lote, OrdenTrabajo, Persona, Piedra, RolPersona


def _admin_headers() -> dict[str, str]:
    token = create_access_token({"sub": "admin_test", "rol": "Administrador"})
    return {"Authorization": f"Bearer {token}"}


def _operador_headers() -> dict[str, str]:
    token = create_access_token({"sub": "operador_test", "rol": "Operador"})
    return {"Authorization": f"Bearer {token}"}


def _seed_actors(test_db) -> tuple[int, int, int]:
    db = test_db()
    cliente = db.query(Persona).filter(Persona.rol == RolPersona.Cliente).first()
    if not cliente:
        cliente = Persona(nombre="Cliente Test", rol=RolPersona.Cliente, cedula="12345")
        db.add(cliente)
    resp = db.query(Persona).filter(Persona.username == "admin_test").first()
    if not resp:
        resp = Persona(
            nombre="Admin Test",
            rol=RolPersona.Administrador,
            username="admin_test",
            password_hash=get_password_hash("admin123"),
        )
        db.add(resp)
    op = db.query(Persona).filter(Persona.username == "operador_test").first()
    if not op:
        op = Persona(
            nombre="Operador Test",
            rol=RolPersona.Operador,
            username="operador_test",
            password_hash=get_password_hash("op123"),
        )
        db.add(op)
    portador = db.query(Persona).filter(Persona.rol == RolPersona.Portador).first()
    if not portador:
        portador = Persona(
            nombre="Portador Test",
            rol=RolPersona.Portador,
            tipo_documento="CC",
            cedula="1099887766",
            telefono="3001112233",
        )
        db.add(portador)
    db.commit()
    db.refresh(cliente)
    db.refresh(resp)
    db.refresh(portador)
    ids = (cliente.id, resp.id, portador.id)
    db.close()
    return ids


def test_comercial_trazable_generates_piedras_and_qr(client, test_db):
    cliente_id, resp_id, portador_id = _seed_actors(test_db)
    res_traz = client.post(
        "/lotes/",
        json={
            "cliente_id": cliente_id,
            "responsable_id": resp_id,
            "portador_id": portador_id,
            "cantidad_piedras": 5,
            "peso_total_ct": 50.0,
            "calidad": "Comercial_B",
            "trazabilidad_por_pieza": True,
        },
        headers=_admin_headers(),
    )
    assert res_traz.status_code == 200, res_traz.text
    body = res_traz.json()
    assert body["trazabilidad_por_pieza"] is True
    assert len(body["piedras_generadas"]) == 5
    assert all(p["qr_token"] for p in body["piedras_generadas"])

    # Prohibir cambiar trazabilidad_por_pieza luego de creado
    res_put = client.put(
        f"/lotes/{body['id']}",
        json={"trazabilidad_por_pieza": False},
        headers=_admin_headers(),
    )
    assert res_put.status_code == 400

    # Granel por defecto en Comercial_B
    res_granel = client.post(
        "/lotes/",
        json={
            "cliente_id": cliente_id,
            "responsable_id": resp_id,
            "portador_id": portador_id,
            "cantidad_piedras": 10,
            "peso_total_ct": 50.0,
            "calidad": "Comercial_B",
        },
        headers=_admin_headers(),
    )
    assert res_granel.status_code == 200
    assert res_granel.json()["trazabilidad_por_pieza"] is False
    assert res_granel.json()["piedras_generadas"] == []


def test_flexible_stages_repeat_and_lot_10pct_resin_tolerance(client, test_db):
    cliente_id, resp_id, portador_id = _seed_actors(test_db)
    res_lote = client.post(
        "/lotes/",
        json={
            "cliente_id": cliente_id,
            "responsable_id": resp_id,
            "portador_id": portador_id,
            "cantidad_piedras": 2,
            "peso_total_ct": 10.0,
            "calidad": "Comercial_C",
            "trazabilidad_por_pieza": True,
        },
        headers=_admin_headers(),
    )
    assert res_lote.status_code == 200
    lote_id = res_lote.json()["id"]
    ot_id = res_lote.json()["orden_trabajo_id"]
    p1 = res_lote.json()["piedras_generadas"][0]
    p2 = res_lote.json()["piedras_generadas"][1]

    # Ingreso sin peso individual (peso total del lote)
    r_ing = client.post(
        f"/piedras/{p1['id']}/estado",
        json={"estado": "Ingreso", "foto_url": "/uploads/ing1.webp"},
        headers=_admin_headers(),
    )
    assert r_ing.status_code == 200, r_ing.text

    # Avanzar a Tratamiento, luego Tallado, luego repetir Tratamiento y cambiar plan_corte
    r_trat1 = client.post(
        f"/piedras/{p1['id']}/estado",
        json={
            "estado": "Tratamiento",
            "peso_ct": 6.0,
            "requiere_tratamiento": True,
            "tipos_tratamiento": ["Resina"],
            "notas_tratamiento": "Impregnación inicial",
            "foto_url": "/uploads/trat1.webp",
        },
        headers=_admin_headers(),
    )
    assert r_trat1.status_code == 200, r_trat1.text

    r_talla = client.post(
        f"/piedras/{p1['id']}/estado",
        json={
            "estado": "Tallado",
            "peso_ct": 5.5,
            "plan_corte": "Esmeralda",
            "longitud_mm": 6.2,
            "ancho_mm": 4.8,
            "profundo_mm": 3.5,
            "foto_url": "/uploads/talla1.webp",
        },
        headers=_admin_headers(),
    )
    assert r_talla.status_code == 200, r_talla.text

    # Repetir etapa Tratamiento y cambiar figura a Oval
    r_trat2 = client.post(
        f"/piedras/{p1['id']}/estado",
        json={
            "estado": "Tratamiento",
            "peso_ct": 5.8,
            "plan_corte": "Oval",
            "notas_tratamiento": "Segundo sellado",
            "foto_url": "/uploads/trat2.webp",
        },
        headers=_admin_headers(),
    )
    assert r_trat2.status_code == 200, r_trat2.text

    # Pieza 2 hasta +10% total del lote (10.0 * 1.10 = 11.0 => 5.8 + 5.2 = 11.0 OK; 5.21 falla)
    r_p2_over = client.post(
        f"/piedras/{p2['id']}/estado",
        json={"estado": "Tallado", "peso_ct": 5.21, "plan_corte": "Redonda"},
        headers=_admin_headers(),
    )
    assert r_p2_over.status_code == 400

    r_p2_ok = client.post(
        f"/piedras/{p2['id']}/estado",
        json={"estado": "Tallado", "peso_ct": 5.2, "plan_corte": "Redonda"},
        headers=_admin_headers(),
    )
    assert r_p2_ok.status_code == 200, r_p2_ok.text

    # Dossier simplificado disponible para Comercial trazable en Tallado
    r_dos = client.get(f"/piedras/{p1['id']}/dossier", headers=_admin_headers())
    assert r_dos.status_code == 200, r_dos.text
    assert r_dos.json()["trazabilidad_por_pieza"] is True
    assert r_dos.json()["plan_corte"] == "Oval"

    # Entrega y cierre de OT con +10% (11.0 ct) y desglose por figuras
    r_ent = client.post(
        f"/lotes/{lote_id}/entregas",
        json={
            "piedras_entregadas": 2,
            "quilates_entregados": 11.0,
            "piedra_ids": [p1["id"], p2["id"]],
            "portador_id": portador_id,
            "identidad_verificada": True,
        },
        headers=_admin_headers(),
    )
    assert r_ent.status_code == 200, r_ent.text

    r_close = client.put(
        f"/ordenes/{ot_id}/cerrar",
        json={
            "responsable_entrega_id": portador_id,
            "identidad_verificada": True,
            "desglose_figuras": [
                {"figura": "Oval", "cantidad_piedras": 1, "quilates": 5.8},
                {"figura": "Redonda", "cantidad_piedras": 1, "quilates": 5.2},
            ],
        },
        headers=_admin_headers(),
    )
    assert r_close.status_code == 200, r_close.text
    assert len(r_close.json()["desglose_figuras"]) == 2


def test_batch_estado_and_tratamientos_catalog(client, test_db):
    cliente_id, resp_id, portador_id = _seed_actors(test_db)

    # Catálogo de tratamientos
    r_t_create = client.post(
        "/tratamientos/",
        json={"nombre": "Aceite de cedro", "descripcion": "Aceite natural"},
        headers=_operador_headers(),
    )
    assert r_t_create.status_code == 200, r_t_create.text
    r_t_list = client.get("/tratamientos/", headers=_operador_headers())
    assert r_t_list.status_code == 200
    assert any(t["nombre"] == "Aceite de cedro" for t in r_t_list.json())

    # Lote de 3 piezas en batch
    res_lote = client.post(
        "/lotes/",
        json={
            "cliente_id": cliente_id,
            "responsable_id": resp_id,
            "portador_id": portador_id,
            "cantidad_piedras": 3,
            "peso_total_ct": 30.0,
            "calidad": "Comercial_A",
            "trazabilidad_por_pieza": True,
        },
        headers=_admin_headers(),
    )
    assert res_lote.status_code == 200
    lote_id = res_lote.json()["id"]
    piedras = res_lote.json()["piedras_generadas"]

    r_batch = client.post(
        f"/lotes/{lote_id}/piedras/batch-estado",
        json={
            "items": [
                {
                    "piedra_id": p["id"],
                    "estado": "Tratamiento",
                    "peso_ct": 5.0,
                    "requiere_tratamiento": True,
                    "tipos_tratamiento": ["Aceite de cedro"],
                    "foto_url": f"/uploads/batch_{idx + 1}.webp",
                    "qr_token": p["qr_token"],
                }
                for idx, p in enumerate(piedras)
            ]
        },
        headers=_operador_headers(),
    )
    assert r_batch.status_code == 200, r_batch.text
    assert len(r_batch.json()) == 3
