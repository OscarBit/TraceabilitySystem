from app.auth import create_access_token, get_password_hash
from app.models import EstadoPiedra, HistorialEstadoPiedra, Persona, Piedra, RolPersona
from app.utils.field_access import filter_fields_for_role, get_allowed_fields


def _headers_for(username: str, rol: str) -> dict[str, str]:
    token = create_access_token({"sub": username, "rol": rol})
    return {"Authorization": f"Bearer {token}"}


def _create_persona(db, *, nombre: str, rol: RolPersona, username: str | None = None, cedula: str = "1001"):
    persona = Persona(
        nombre=nombre,
        rol=rol,
        username=username,
        password_hash=get_password_hash("secret123") if username else None,
        cedula=cedula,
        telefono="3001112233",
    )
    db.add(persona)
    db.commit()
    db.refresh(persona)
    return persona


def _create_fina_lote(client, headers, test_db, *, cantidad_piedras: int = 1, peso_total_ct: float = 10.0):
    db = test_db()
    cliente = _create_persona(db, nombre="Cliente CR017", rol=RolPersona.Cliente, cedula="9001")
    portador = _create_persona(db, nombre="Portador CR017", rol=RolPersona.Portador, cedula="9002")
    cliente_id = cliente.id
    portador_id = portador.id
    db.close()

    resp = client.post(
        "/lotes/",
        json={
            "cliente_id": cliente_id,
            "responsable_id": 1,
            "portador_id": portador_id,
            "cantidad_piedras": cantidad_piedras,
            "peso_total_ct": peso_total_ct,
            "tipo_piedra": "Esmeralda",
            "calidad": "Fina",
        },
        headers=headers,
    )
    assert resp.status_code == 200, resp.text
    return resp.json(), portador_id


def test_multiples_fotos_deduplicacion_y_descarte_parcial_y_total(client, auth_headers_admin, test_db):
    lote, _ = _create_fina_lote(client, auth_headers_admin, test_db)
    piedra_id = lote["piedras_generadas"][0]["id"]

    # Ingreso con múltiples fotos y duplicados en el arreglo
    r_ing = client.post(
        f"/piedras/{piedra_id}/estado",
        json={
            "estado": "Ingreso",
            "peso_ct": 5.0,
            "fotos_urls": [
                "/uploads/ing_1.webp",
                "/uploads/ing_2.webp",
                "/uploads/ing_1.webp",
            ],
        },
        headers=auth_headers_admin,
    )
    assert r_ing.status_code == 200, r_ing.text
    body_ing = r_ing.json()
    assert body_ing["fotos_urls"] == ["/uploads/ing_1.webp", "/uploads/ing_2.webp"]
    assert body_ing["foto_url"] == "/uploads/ing_1.webp"

    # Desbaste: descarte parcial (quita ing_1, agrega desb_1)
    r_desb = client.post(
        f"/piedras/{piedra_id}/estado",
        json={
            "estado": "Desbaste",
            "peso_ct": 4.2,
            "fotos_urls": ["/uploads/ing_2.webp", "/uploads/desb_1.webp"],
        },
        headers=auth_headers_admin,
    )
    assert r_desb.status_code == 200, r_desb.text
    body_desb = r_desb.json()
    assert body_desb["fotos_urls"] == ["/uploads/ing_2.webp", "/uploads/desb_1.webp"]
    assert body_desb["foto_url"] == "/uploads/ing_2.webp"

    # Tallado: descarte total (fotos_urls: []) incluso si foto_url llega con valor residual
    r_tall = client.post(
        f"/piedras/{piedra_id}/estado",
        json={
            "estado": "Tallado",
            "peso_ct": 3.5,
            "foto_url": "/uploads/residual.webp",
            "fotos_urls": [],
        },
        headers=auth_headers_admin,
    )
    assert r_tall.status_code == 200, r_tall.text
    body_tall = r_tall.json()
    assert body_tall["fotos_urls"] == []
    assert body_tall["foto_url"] is None

    # PUT /estado actualiza la etapa Tallado con nuevas fotos múltiples
    r_put = client.put(
        f"/piedras/{piedra_id}/estado",
        json={
            "estado": "Tallado",
            "peso_ct": 3.5,
            "fotos_urls": ["/uploads/tall_1.webp", "/uploads/tall_2.webp"],
        },
        headers=auth_headers_admin,
    )
    assert r_put.status_code == 200, r_put.text
    body_put = r_put.json()
    assert body_put["fotos_urls"] == ["/uploads/tall_1.webp", "/uploads/tall_2.webp"]
    assert body_put["foto_url"] == "/uploads/tall_1.webp"

    # Dossier refleja *_fotos_urls por etapa
    r_dos = client.get(f"/piedras/{piedra_id}/dossier", headers=auth_headers_admin)
    assert r_dos.status_code == 200, r_dos.text
    fotos_dos = r_dos.json()["fotos"]
    assert fotos_dos["ingreso_fotos_urls"] == ["/uploads/ing_1.webp", "/uploads/ing_2.webp"]
    assert fotos_dos["desbaste_fotos_urls"] == ["/uploads/ing_2.webp", "/uploads/desb_1.webp"]
    assert fotos_dos["tallado_fotos_urls"] == ["/uploads/tall_1.webp", "/uploads/tall_2.webp"]
    assert fotos_dos["entregado_fotos_urls"] == []


def test_registros_legacy_sin_fotos_urls_se_normalizan_en_historial_y_dossier(client, auth_headers_admin, test_db):
    lote, _ = _create_fina_lote(client, auth_headers_admin, test_db)
    piedra_id = lote["piedras_generadas"][0]["id"]

    # Insertar filas legacy directamente en BD con fotos_urls=NULL
    db = test_db()
    db.add(
        HistorialEstadoPiedra(
            piedra_id=piedra_id,
            estado_registrado=EstadoPiedra.Ingreso,
            peso_ct=6.0,
            foto_url="/uploads/legacy_ing.webp",
            fotos_urls=None,
        )
    )
    db.add(
        HistorialEstadoPiedra(
            piedra_id=piedra_id,
            estado_registrado=EstadoPiedra.Tallado,
            peso_ct=4.0,
            foto_url="/uploads/legacy_tall.webp",
            fotos_urls=None,
        )
    )
    piedra = db.query(Piedra).filter(Piedra.id == piedra_id).first()
    piedra.estado_actual = EstadoPiedra.Tallado
    db.commit()
    db.close()

    r_hist = client.get(f"/piedras/{piedra_id}/historial", headers=auth_headers_admin)
    assert r_hist.status_code == 200, r_hist.text
    items = r_hist.json()
    assert len(items) == 2
    assert items[0]["fotos_urls"] == ["/uploads/legacy_ing.webp"]
    assert items[1]["fotos_urls"] == ["/uploads/legacy_tall.webp"]

    r_dos = client.get(f"/piedras/{piedra_id}/dossier", headers=auth_headers_admin)
    assert r_dos.status_code == 200, r_dos.text
    fotos_dos = r_dos.json()["fotos"]
    assert fotos_dos["ingreso_fotos_urls"] == ["/uploads/legacy_ing.webp"]
    assert fotos_dos["tallado_fotos_urls"] == ["/uploads/legacy_tall.webp"]


def test_entrega_lote_preserva_fotos_urls_en_estado_entregado(client, auth_headers_admin, test_db):
    lote, portador_id = _create_fina_lote(client, auth_headers_admin, test_db)
    lote_id = lote["id"]
    piedra_id = lote["piedras_generadas"][0]["id"]

    assert client.post(
        f"/piedras/{piedra_id}/estado",
        json={"estado": "Ingreso", "peso_ct": 5.0, "fotos_urls": ["/uploads/e_ing.webp"]},
        headers=auth_headers_admin,
    ).status_code == 200

    assert client.post(
        f"/piedras/{piedra_id}/estado",
        json={
            "estado": "Tallado",
            "peso_ct": 3.2,
            "fotos_urls": ["/uploads/e_tall_1.webp", "/uploads/e_tall_2.webp"],
        },
        headers=auth_headers_admin,
    ).status_code == 200

    r_ent = client.post(
        f"/lotes/{lote_id}/entregas",
        json={
            "piedras_entregadas": 1,
            "quilates_entregados": 3.2,
            "portador_id": portador_id,
            "identidad_verificada": True,
            "cerrar_lote": True,
            "piedra_ids": [piedra_id],
        },
        headers=auth_headers_admin,
    )
    assert r_ent.status_code in (200, 201), r_ent.text

    r_hist = client.get(f"/piedras/{piedra_id}/historial", headers=auth_headers_admin)
    assert r_hist.status_code == 200, r_hist.text
    ent_item = [h for h in r_hist.json() if h["estado_registrado"] == "Entregado"][-1]
    assert ent_item["foto_url"] == "/uploads/e_tall_1.webp"
    assert ent_item["fotos_urls"] == ["/uploads/e_tall_1.webp", "/uploads/e_tall_2.webp"]

    r_dos = client.get(f"/piedras/{piedra_id}/dossier", headers=auth_headers_admin)
    assert r_dos.status_code == 200, r_dos.text
    assert r_dos.json()["fotos"]["entregado_fotos_urls"] == [
        "/uploads/e_tall_1.webp",
        "/uploads/e_tall_2.webp",
    ]


def test_split_puebla_fotos_urls_desde_foto_url(client, auth_headers_admin, test_db):
    lote, _ = _create_fina_lote(client, auth_headers_admin, test_db, cantidad_piedras=1, peso_total_ct=10.0)
    madre_id = lote["piedras_generadas"][0]["id"]

    assert client.post(
        f"/piedras/{madre_id}/estado",
        json={"estado": "Ingreso", "peso_ct": 8.0},
        headers=auth_headers_admin,
    ).status_code == 200

    r_split = client.post(
        f"/piedras/{madre_id}/split",
        json={
            "peso_madre_post_corte_ct": 5.0,
            "recortes": [{"peso_ct": 2.5}],
            "notas": "Corte de recorte CR-017",
            "foto_url": "/uploads/split_evidencia.webp",
        },
        headers=auth_headers_admin,
    )
    assert r_split.status_code == 200, r_split.text
    recorte_id = r_split.json()["recortes_generados"][0]["id"]

    r_hist_rec = client.get(f"/piedras/{recorte_id}/historial", headers=auth_headers_admin)
    assert r_hist_rec.status_code == 200
    assert r_hist_rec.json()[0]["fotos_urls"] == ["/uploads/split_evidencia.webp"]

    r_hist_madre = client.get(f"/piedras/{madre_id}/historial", headers=auth_headers_admin)
    assert r_hist_madre.status_code == 200
    assert r_hist_madre.json()[-1]["fotos_urls"] == ["/uploads/split_evidencia.webp"]


def test_urls_invalidas_en_fotos_urls_retornan_422(client, auth_headers_admin, test_db):
    lote, _ = _create_fina_lote(client, auth_headers_admin, test_db)
    piedra_id = lote["piedras_generadas"][0]["id"]

    for bad_url in [
        "https://evil.example.com/foto.webp",
        "/uploads/no_webp.png",
        "/uploads/../secret.webp",
    ]:
        resp = client.post(
            f"/piedras/{piedra_id}/estado",
            json={
                "estado": "Ingreso",
                "peso_ct": 5.0,
                "fotos_urls": ["/uploads/ok.webp", bad_url],
            },
            headers=auth_headers_admin,
        )
        assert resp.status_code == 422, f"Se esperaba 422 para {bad_url}, obtuvo {resp.status_code}"


def test_rbac_fotos_urls_por_rol(client, auth_headers_admin, test_db):
    lote, _ = _create_fina_lote(client, auth_headers_admin, test_db)
    piedra_id = lote["piedras_generadas"][0]["id"]
    qr_token = lote["piedras_generadas"][0]["qr_token"]

    db = test_db()
    tallador = _create_persona(db, nombre="Tallador CR017", rol=RolPersona.Tallador, username="tallador_cr017", cedula="9003")
    cliente = _create_persona(db, nombre="Cliente Read CR017", rol=RolPersona.Cliente, username="cliente_cr017", cedula="9004")
    tallador_username = tallador.username
    cliente_username = cliente.username
    db.close()

    tallador_headers = _headers_for(tallador_username, "Tallador")
    cliente_headers = _headers_for(cliente_username, "Cliente")

    assert client.post(
        f"/piedras/{piedra_id}/estado",
        json={
            "estado": "Ingreso",
            "peso_ct": 5.0,
            "fotos_urls": ["/uploads/rbac_1.webp", "/uploads/rbac_2.webp"],
        },
        headers=auth_headers_admin,
    ).status_code == 200

    # Tallador puede leer historial con QR token y ver fotos_urls
    r_tall = client.get(
        f"/piedras/{piedra_id}/historial?token={qr_token}",
        headers=tallador_headers,
    )
    assert r_tall.status_code == 200, r_tall.text
    assert r_tall.json()[0]["fotos_urls"] == ["/uploads/rbac_1.webp", "/uploads/rbac_2.webp"]

    # Cliente puede leer historial y ver fotos_urls
    r_cli = client.get(f"/piedras/{piedra_id}/historial", headers=cliente_headers)
    assert r_cli.status_code == 200, r_cli.text
    assert r_cli.json()[0]["fotos_urls"] == ["/uploads/rbac_1.webp", "/uploads/rbac_2.webp"]

    # Portador NO tiene acceso a fotos_urls en HistorialEstadoPiedra
    assert "fotos_urls" not in get_allowed_fields("HistorialEstadoPiedra", RolPersona.Portador)
    filtered = filter_fields_for_role(
        "HistorialEstadoPiedra",
        {"id": 1, "piedra_id": piedra_id, "fotos_urls": ["/uploads/rbac_1.webp"]},
        RolPersona.Portador,
    )
    assert filtered["fotos_urls"] is None
