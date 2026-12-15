import io
from sqlalchemy import create_engine, inspect, text
from PIL import Image

from app.auth import create_access_token
from app.migrations import run_non_destructive_migrations
from app.models import Lote, OrdenTrabajo, Persona, Piedra, RolPersona


def _headers_for(username: str, rol: str) -> dict[str, str]:
    token = create_access_token({"sub": username, "rol": rol})
    return {"Authorization": f"Bearer {token}"}


def _ensure_user(test_db, username: str, rol: RolPersona, cedula: str) -> tuple[int, dict[str, str]]:
    db = test_db()
    user = db.query(Persona).filter(Persona.username == username).first()
    if not user:
        user = Persona(
            nombre=f"User {username}",
            rol=rol,
            username=username,
            password_hash="hash",
            cedula=cedula,
            telefono="3000000000",
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    uid = user.id
    db.close()
    return uid, _headers_for(username, rol.value)


def _ensure_portador(test_db, cedula: str = "4455667788") -> int:
    db = test_db()
    port = db.query(Persona).filter(Persona.rol == RolPersona.Portador, Persona.cedula == cedula).first()
    if not port:
        port = Persona(
            nombre="Portador Split Test",
            rol=RolPersona.Portador,
            tipo_documento="CC",
            cedula=cedula,
            telefono="3004455667",
        )
        db.add(port)
        db.commit()
        db.refresh(port)
    pid = port.id
    db.close()
    return pid


def test_fina_splitting_lifecycle_weight_conservation_and_qr(
    client, test_db, auth_headers_admin, auth_headers_operador
):
    portador_id = _ensure_portador(test_db)
    _, tallador_headers = _ensure_user(test_db, "tallador_split", RolPersona.Tallador, "700111222")

    # 1. Crear lote Fina con 2 piedras (peso total 10.0 ct)
    lote_res = client.post(
        "/lotes/",
        json={
            "cliente_id": 1,
            "responsable_id": 1,
            "portador_id": portador_id,
            "cantidad_piedras": 2,
            "peso_total_ct": 10.0,
            "calidad": "Fina",
        },
        headers=auth_headers_operador,
    )
    assert lote_res.status_code == 200
    lote_id = lote_res.json()["id"]
    ot_id = lote_res.json()["orden_trabajo_id"]
    p1 = lote_res.json()["piedras_generadas"][0]
    p2 = lote_res.json()["piedras_generadas"][1]
    p1_id, p1_qr = p1["id"], p1["qr_token"]
    p2_id, p2_qr = p2["id"], p2["qr_token"]

    # 2. No permite split si la piedra madre no tiene peso registrado aún
    no_weight = client.post(
        f"/piedras/{p1_id}/split",
        json={
            "peso_madre_post_corte_ct": 3.0,
            "recortes": [{"peso_ct": 1.0}],
            "notas": "Intento sin peso previo",
            "qr_token": p1_qr,
        },
        headers=auth_headers_operador,
    )
    assert no_weight.status_code == 400

    # 3. Registrar peso inicial en Ingreso (p1=6.0 ct, p2=4.0 ct) y avanzar p1 a Desbaste (5.5 ct)
    assert (
        client.post(
            f"/piedras/{p1_id}/estado",
            json={"estado": "Ingreso", "peso_ct": 6.0, "plan_corte": "Esmeralda", "qr_token": p1_qr},
            headers=auth_headers_operador,
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/piedras/{p2_id}/estado",
            json={"estado": "Ingreso", "peso_ct": 4.0, "qr_token": p2_qr},
            headers=auth_headers_operador,
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/piedras/{p1_id}/estado",
            json={"estado": "Desbaste", "peso_ct": 5.5, "qr_token": p1_qr},
            headers=tallador_headers,
        ).status_code
        == 200
    )

    # 3b. Monotonicidad RN-02: peso en Tallado no puede superar peso en Desbaste (5.5) aunque <= Ingreso (6.0)
    non_mono = client.post(
        f"/piedras/{p1_id}/estado",
        json={"estado": "Tallado", "peso_ct": 5.8, "qr_token": p1_qr},
        headers=auth_headers_operador,
    )
    assert non_mono.status_code == 400

    # 3c. Prohibir transición hacia atrás a Ingreso
    back_ingreso = client.post(
        f"/piedras/{p1_id}/estado",
        json={"estado": "Ingreso", "peso_ct": 5.0, "qr_token": p1_qr},
        headers=auth_headers_operador,
    )
    assert back_ingreso.status_code == 400

    # 4. Rechazar split sin nota obligatoria (422) o violando conservación de peso (post_corte + recortes > 5.5 -> 400)
    missing_nota = client.post(
        f"/piedras/{p1_id}/split",
        json={
            "peso_madre_post_corte_ct": 3.5,
            "recortes": [{"peso_ct": 1.0}],
            "notas": "   ",
            "qr_token": p1_qr,
        },
        headers=tallador_headers,
    )
    assert missing_nota.status_code == 422

    exceed_weight = client.post(
        f"/piedras/{p1_id}/split",
        json={
            "peso_madre_post_corte_ct": 4.0,
            "recortes": [{"peso_ct": 1.0}, {"peso_ct": 0.6}],
            "notas": "Excede 5.5 ct",
            "qr_token": p1_qr,
        },
        headers=tallador_headers,
    )
    assert exceed_weight.status_code == 400

    # 5. Split válido por Tallador con QR válido: 5.5 ct -> madre 3.5 ct + R1 (1.1 ct) + R2 (0.7 ct)
    split_ok = client.post(
        f"/piedras/{p1_id}/split",
        json={
            "peso_madre_post_corte_ct": 3.5,
            "recortes": [{"peso_ct": 1.1}, {"peso_ct": 0.7}],
            "notas": "Fractura diagonal: se rescatan dos recortes aprovechables",
            "foto_url": "/uploads/split_evidencia.webp",
            "qr_token": p1_qr,
        },
        headers=tallador_headers,
    )
    assert split_ok.status_code == 200, split_ok.json()
    split_body = split_ok.json()
    assert split_body["piedra_madre_id"] == p1_id
    assert split_body["peso_madre_post_corte_ct"] == 3.5
    recortes = split_body["recortes_generados"]
    assert len(recortes) == 2
    r1_id, r1_qr = recortes[0]["id"], recortes[0]["qr_token"]
    r2_id, r2_qr = recortes[1]["id"], recortes[1]["qr_token"]
    # Formato SIN guion antes de R
    assert r1_id == f"{p1_id}R1"
    assert r2_id == f"{p1_id}R2"
    assert r1_qr and r2_qr

    # 6. Verificar detalle de piedra y conservación RN-02 en el recorte R1
    det_r1 = client.get(f"/piedras/{r1_id}/detalle?token={r1_qr}", headers=tallador_headers)
    assert det_r1.status_code == 200
    assert det_r1.json()["piedra_padre_id"] == p1_id
    assert det_r1.json()["peso_ct"] == 1.1
    assert "qr_token" not in det_r1.json()

    r1_inflate = client.post(
        f"/piedras/{r1_id}/estado",
        json={"estado": "Desbaste", "peso_ct": 1.2, "qr_token": r1_qr},
        headers=tallador_headers,
    )
    assert r1_inflate.status_code == 400

    # 7. Split recursivo sobre R1 (1.1 ct -> R1 post=0.7 + R1R1=0.35) y segundo split sobre madre (3.5 -> 2.8 + R3=0.6)
    rec_split = client.post(
        f"/piedras/{r1_id}/split",
        json={
            "peso_madre_post_corte_ct": 0.7,
            "recortes": [{"peso_ct": 0.35}],
            "notas": "Sub-recorte de R1",
            "qr_token": r1_qr,
        },
        headers=auth_headers_operador,
    )
    assert rec_split.status_code == 200
    r1r1 = rec_split.json()["recortes_generados"][0]
    assert r1r1["id"] == f"{p1_id}R1R1"

    split_2 = client.post(
        f"/piedras/{p1_id}/split",
        json={
            "peso_madre_post_corte_ct": 2.8,
            "recortes": [{"peso_ct": 0.6}],
            "notas": "Tercer recorte directo de la madre",
            "qr_token": p1_qr,
        },
        headers=auth_headers_admin,
    )
    assert split_2.status_code == 200
    r3 = split_2.json()["recortes_generados"][0]
    assert r3["id"] == f"{p1_id}R3"

    # 8. Endpoint Admin/Operador para reimprimir QRs de piedras (Tallador -> 403, Operador/Admin -> 200)
    assert client.get(f"/lotes/{lote_id}/piedras-qr", headers=auth_headers_operador).status_code == 200
    assert client.get(f"/lotes/{lote_id}/piedras-qr", headers=tallador_headers).status_code == 403
    qr_list_res = client.get(f"/lotes/{lote_id}/piedras-qr", headers=auth_headers_admin)
    assert qr_list_res.status_code == 200
    assert len(qr_list_res.json()) == 6  # p1, p2, R1, R2, R1R1, R3

    # 9. Entrega parcial en Fina con splits: 2 piedras (igual a cantidad_piedras=2) NO auto-cierra porque hay 6 piedras activas
    ent_1 = client.post(
        f"/lotes/{lote_id}/entregas",
        json={
            "piedras_entregadas": 2,
            "quilates_entregados": 6.0,
            "portador_id": portador_id,
            "identidad_verificada": True,
            "piedra_ids": [p1_id, p2_id],
            "cerrar_lote": False,
        },
        headers=auth_headers_operador,
    )
    assert ent_1.status_code == 200
    lote_mid = client.get(f"/lotes/{lote_id}", headers=auth_headers_admin).json()
    assert lote_mid["estado_granel"] == "EnProceso"
    assert lote_mid["aprovechamiento_recortes"] is True
    assert len(lote_mid["registros_recortes"]) == 3
    # La nota interna de recortes NO debe aparecer en ultima_nota ni en entregas
    assert lote_mid["ultima_nota"] is None

    # 10. Entregar las 4 piedras recorte restantes -> auto-cierra Fina cuando llega a len(lote.piedras) == 6
    ent_2 = client.post(
        f"/lotes/{lote_id}/entregas",
        json={
            "piedras_entregadas": 4,
            "quilates_entregados": 2.35,
            "portador_id": portador_id,
            "identidad_verificada": True,
            "piedra_ids": [r1_id, r2_id, r1r1["id"], r3["id"]],
        },
        headers=auth_headers_operador,
    )
    assert ent_2.status_code == 200
    lote_done = client.get(f"/lotes/{lote_id}", headers=auth_headers_admin).json()
    assert lote_done["estado_granel"] == "Entregado"
    assert lote_done["piedras_entregadas"] == 6

    # 11. Cierre de OT exitoso (6 > 2 piedras_recibidas permitido porque lote Fina tiene aprovechamiento_recortes)
    close_ot = client.put(
        f"/ordenes/{ot_id}/cerrar",
        json={"responsable_entrega_id": portador_id, "identidad_verificada": True},
        headers=auth_headers_operador,
    )
    assert close_ot.status_code == 200
    assert close_ot.json()["piedras_entregadas"] == 6
    assert close_ot.json()["quilates_entregados"] == 8.35

    # 12. Split prohibido en piedra Entregada (RN-03 -> 403)
    split_delivered = client.post(
        f"/piedras/{p1_id}/split",
        json={
            "peso_madre_post_corte_ct": 1.0,
            "recortes": [{"peso_ct": 0.5}],
            "notas": "Ya entregada",
        },
        headers=auth_headers_admin,
    )
    assert split_delivered.status_code == 403


def test_comercial_aprovechamiento_in_process_and_delivery_and_ot_per_lot_guard(
    client, test_db, auth_headers_admin, auth_headers_operador
):
    portador_id = _ensure_portador(test_db, cedula="5566778899")
    _, tallador_headers = _ensure_user(test_db, "tallador_com", RolPersona.Tallador, "700333444")

    # Abrir OT con 2 lotes: Lote 1 Comercial_A (4 piedras, 10 ct) y Lote 2 Comercial_B Especifico SIN aprovechamiento (3 piedras, 5 ct)
    ot_res = client.post("/ordenes/", json={"cliente_id": 1}, headers=auth_headers_operador)
    ot_id = ot_res.json()["id"]

    l1_res = client.post(
        "/lotes/",
        json={
            "orden_trabajo_id": ot_id,
            "cliente_id": 1,
            "responsable_id": 1,
            "portador_id": portador_id,
            "cantidad_piedras": 4,
            "peso_total_ct": 10.0,
            "calidad": "Comercial_A",
        },
        headers=auth_headers_operador,
    )
    l1_id = l1_res.json()["id"]

    l2_res = client.post(
        "/lotes/",
        json={
            "orden_trabajo_id": ot_id,
            "cliente_id": 1,
            "responsable_id": 1,
            "portador_id": portador_id,
            "cantidad_piedras": 3,
            "peso_total_ct": 5.0,
            "calidad": "Comercial_B",
        },
        headers=auth_headers_operador,
    )
    l2_id = l2_res.json()["id"]

    # 1. Sin aprovechamiento, entregar > cantidad_piedras falla con 400
    over_l1 = client.post(
        f"/lotes/{l1_id}/entregas",
        json={
            "piedras_entregadas": 5,
            "quilates_entregados": 8.0,
            "portador_id": portador_id,
            "identidad_verificada": True,
        },
        headers=auth_headers_operador,
    )
    assert over_l1.status_code == 400

    # 2. Entrada en proceso (Tallador): POST /lotes/{id}/recortes requiere nota no vacía (422)
    bad_rec = client.post(
        f"/lotes/{l1_id}/recortes",
        json={"cantidad_recortes": 2, "nota": "  "},
        headers=tallador_headers,
    )
    assert bad_rec.status_code == 422

    ok_rec = client.post(
        f"/lotes/{l1_id}/recortes",
        json={
            "cantidad_recortes": 2,
            "peso_recortes_ct": 1.8,
            "nota": "Dos piedras fracturadas se dividieron en talla",
            "foto_url": "/uploads/comercial_recorte.webp",
        },
        headers=tallador_headers,
    )
    assert ok_rec.status_code == 200
    assert ok_rec.json()["nota"] == "Dos piedras fracturadas se dividieron en talla"

    # 3. Primera entrega parcial: 4 piedras (== cantidad_piedras=4) con cerrar_lote=False NO auto-cierra
    p_ent1 = client.post(
        f"/lotes/{l1_id}/entregas",
        json={
            "piedras_entregadas": 4,
            "quilates_entregados": 6.5,
            "portador_id": portador_id,
            "identidad_verificada": True,
            "cerrar_lote": False,
        },
        headers=auth_headers_operador,
    )
    assert p_ent1.status_code == 200
    l1_mid = client.get(f"/lotes/{l1_id}", headers=auth_headers_operador).json()
    assert l1_mid["estado_granel"] == "EnProceso"

    # 4. Segunda entrega parcial con 3 piedras extra (total 7 > 4) superando peso -> 400
    p_over_wt = client.post(
        f"/lotes/{l1_id}/entregas",
        json={
            "piedras_entregadas": 3,
            "quilates_entregados": 4.0,
            "portador_id": portador_id,
            "identidad_verificada": True,
            "cerrar_lote": True,
        },
        headers=auth_headers_operador,
    )
    assert p_over_wt.status_code == 400

    # 5. Segunda entrega parcial válida (3 extra, 3.0 ct, total 9.5 ct <= 10.0) con cerrar_lote=True sin motivo_discrepancia
    p_ent2 = client.post(
        f"/lotes/{l1_id}/entregas",
        json={
            "piedras_entregadas": 3,
            "quilates_entregados": 3.0,
            "portador_id": portador_id,
            "identidad_verificada": True,
            "cerrar_lote": True,
        },
        headers=auth_headers_operador,
    )
    assert p_ent2.status_code == 200
    l1_done = client.get(f"/lotes/{l1_id}", headers=auth_headers_operador).json()
    assert l1_done["estado_granel"] == "Entregado"
    assert l1_done["piedras_entregadas"] == 7
    assert l1_done["quilates_entregados"] == 9.5
    # Nota interna de recortes aislada de ultima_nota y de entregas
    assert l1_done["ultima_nota"] is None
    assert all(e["notas"] is None for e in l1_done["entregas"])

    # 6. Entregar Lote 2 normalmente (3 piedras, 4.0 ct)
    assert (
        client.post(
            f"/lotes/{l2_id}/entregas",
            json={
                "piedras_entregadas": 3,
                "quilates_entregados": 4.0,
                "portador_id": portador_id,
                "identidad_verificada": True,
            },
            headers=auth_headers_operador,
        ).status_code
        == 200
    )

    # 7. Simular anomalía en Lote 2 (piedras_entregadas > cantidad_piedras sin aprovechamiento) -> cerrar OT debe fallar por validación por lote
    db = test_db()
    l2_row = db.query(Lote).filter(Lote.id == l2_id).first()
    l2_row.piedras_entregadas = 4
    db.commit()
    db.close()

    bad_close = client.put(
        f"/ordenes/{ot_id}/cerrar",
        json={"responsable_entrega_id": portador_id, "identidad_verificada": True},
        headers=auth_headers_operador,
    )
    assert bad_close.status_code == 400

    # Restaurar Lote 2 a 3 piedras -> cerrar OT pasa
    db = test_db()
    l2_row = db.query(Lote).filter(Lote.id == l2_id).first()
    l2_row.piedras_entregadas = 3
    db.commit()
    db.close()

    ok_close = client.put(
        f"/ordenes/{ot_id}/cerrar",
        json={"responsable_entrega_id": portador_id, "identidad_verificada": True},
        headers=auth_headers_operador,
    )
    assert ok_close.status_code == 200
    assert ok_close.json()["piedras_entregadas"] == 10


def test_comercial_aprovechamiento_directly_inside_entrega_and_partial_deliveries(
    client, test_db, auth_headers_operador
):
    portador_id = _ensure_portador(test_db, cedula="6677889900")
    l_res = client.post(
        "/lotes/",
        json={
            "cliente_id": 1,
            "responsable_id": 1,
            "portador_id": portador_id,
            "cantidad_piedras": 4,
            "peso_total_ct": 10.0,
            "calidad": "Comercial_C",
        },
        headers=auth_headers_operador,
    )
    lote_id = l_res.json()["id"]

    # 1. Activar aprovechamiento directamente en entrega sin nota_aprovechamiento -> 422 (y sin dejar entrega huérfana)
    no_nota = client.post(
        f"/lotes/{lote_id}/entregas",
        json={
            "piedras_entregadas": 2,
            "quilates_entregados": 4.0,
            "portador_id": portador_id,
            "identidad_verificada": True,
            "aprovechamiento_recortes": True,
            "nota_aprovechamiento": "",
        },
        headers=auth_headers_operador,
    )
    assert no_nota.status_code == 422
    assert len(client.get(f"/lotes/{lote_id}", headers=auth_headers_operador).json()["entregas"]) == 0

    # 2. Entrega parcial 1 (2 de 4 piedras, habilitando aprovechamiento sin cantidad_recortes ni peso_recortes_ct)
    ent1 = client.post(
        f"/lotes/{lote_id}/entregas",
        json={
            "piedras_entregadas": 2,
            "quilates_entregados": 4.0,
            "portador_id": portador_id,
            "identidad_verificada": True,
            "aprovechamiento_recortes": True,
            "nota_aprovechamiento": "Se esperan recortes adicionales en la segunda entrega",
            "foto_aprovechamiento_url": "/uploads/evidencia_interna.webp",
            "notas": "Entrega parcial 1 para cliente",
        },
        headers=auth_headers_operador,
    )
    assert ent1.status_code == 200
    assert ent1.json()["notas"] == "Entrega parcial 1 para cliente"

    # 3. Entrega parcial 2 (4 piedras más -> total 6 > 4) cerrando el lote manualmente
    ent2 = client.post(
        f"/lotes/{lote_id}/entregas",
        json={
            "piedras_entregadas": 4,
            "quilates_entregados": 5.0,
            "portador_id": portador_id,
            "identidad_verificada": True,
            "cerrar_lote": True,
        },
        headers=auth_headers_operador,
    )
    assert ent2.status_code == 200
    lote_done = client.get(f"/lotes/{lote_id}", headers=auth_headers_operador).json()
    assert lote_done["estado_granel"] == "Entregado"
    assert lote_done["piedras_entregadas"] == 6
    assert lote_done["ultima_nota"] == "Entrega parcial 1 para cliente"
    assert len(lote_done["registros_recortes"]) == 1
    assert lote_done["registros_recortes"][0]["nota"] == "Se esperan recortes adicionales en la segunda entrega"
    assert lote_done["registros_recortes"][0]["foto_url"] == "/uploads/evidencia_interna.webp"


def test_delivery_piedra_ids_validations_and_safe_upload_hardening(
    client, test_db, auth_headers_operador, auth_headers_admin
):
    portador_id = _ensure_portador(test_db, cedula="7788990011")
    l_res = client.post(
        "/lotes/",
        json={
            "cliente_id": 1,
            "responsable_id": 1,
            "portador_id": portador_id,
            "cantidad_piedras": 2,
            "peso_total_ct": 5.0,
            "calidad": "Fina",
        },
        headers=auth_headers_operador,
    )
    lote_id = l_res.json()["id"]
    p1 = l_res.json()["piedras_generadas"][0]["id"]
    p2 = l_res.json()["piedras_generadas"][1]["id"]

    # Duplicado en piedra_ids -> 422
    dup = client.post(
        f"/lotes/{lote_id}/entregas",
        json={
            "piedras_entregadas": 2,
            "quilates_entregados": 2.0,
            "portador_id": portador_id,
            "identidad_verificada": True,
            "piedra_ids": [p1, p1],
        },
        headers=auth_headers_operador,
    )
    assert dup.status_code == 422

    # len(piedra_ids) != piedras_entregadas -> 422
    mismatch = client.post(
        f"/lotes/{lote_id}/entregas",
        json={
            "piedras_entregadas": 2,
            "quilates_entregados": 2.0,
            "portador_id": portador_id,
            "identidad_verificada": True,
            "piedra_ids": [p1],
        },
        headers=auth_headers_operador,
    )
    assert mismatch.status_code == 422

    # aprovechamiento_recortes=True en Fina -> 422
    fina_aprov = client.post(
        f"/lotes/{lote_id}/entregas",
        json={
            "piedras_entregadas": 1,
            "quilates_entregados": 1.0,
            "portador_id": portador_id,
            "identidad_verificada": True,
            "aprovechamiento_recortes": True,
            "nota_aprovechamiento": "No aplica a Fina aquí",
        },
        headers=auth_headers_operador,
    )
    assert fina_aprov.status_code == 422

    # foto_url insegura -> 422
    bad_foto = client.post(
        f"/lotes/{lote_id}/entregas",
        json={
            "piedras_entregadas": 1,
            "quilates_entregados": 1.0,
            "portador_id": portador_id,
            "identidad_verificada": True,
            "piedra_ids": [p1],
            "foto_url": "https://evil.example/xss.png",
        },
        headers=auth_headers_operador,
    )
    assert bad_foto.status_code == 422

    # Entrega válida de p1, luego intento de re-entregar p1 -> 400
    assert (
        client.post(
            f"/lotes/{lote_id}/entregas",
            json={
                "piedras_entregadas": 1,
                "quilates_entregados": 2.0,
                "portador_id": portador_id,
                "identidad_verificada": True,
                "piedra_ids": [p1],
            },
            headers=auth_headers_operador,
        ).status_code
        == 200
    )
    re_deliver = client.post(
        f"/lotes/{lote_id}/entregas",
        json={
            "piedras_entregadas": 1,
            "quilates_entregados": 2.0,
            "portador_id": portador_id,
            "identidad_verificada": True,
            "piedra_ids": [p1],
        },
        headers=auth_headers_operador,
    )
    assert re_deliver.status_code == 400

    # Upload hardening: archivo corrupto -> 400; > 10 MB -> 413; imagen válida -> 200 WebP
    corrupt_res = client.post(
        "/upload/image",
        files={"file": ("corrupt.png", b"not-a-valid-image", "image/png")},
        headers=auth_headers_operador,
    )
    assert corrupt_res.status_code == 400

    oversize_res = client.post(
        "/upload/image",
        files={"file": ("huge.png", b"x" * (10 * 1024 * 1024 + 1), "image/png")},
        headers=auth_headers_operador,
    )
    assert oversize_res.status_code == 413

    buf = io.BytesIO()
    Image.new("RGB", (20, 20), color="green").save(buf, format="PNG")
    buf.seek(0)
    ok_upload = client.post(
        "/upload/image",
        files={"file": ("valid.png", buf.getvalue(), "image/png")},
        headers=auth_headers_admin,
    )
    assert ok_upload.status_code == 200
    assert ok_upload.json()["url"].startswith("/uploads/")
    assert ok_upload.json()["url"].endswith(".webp")


def test_non_destructive_migration_pre_adr009_sqlite():
    eng = create_engine("sqlite:///:memory:")
    with eng.begin() as conn:
        conn.execute(text("CREATE TABLE personas (id INTEGER PRIMARY KEY, nombre VARCHAR(255) NOT NULL, rol VARCHAR(30) NOT NULL)"))
        conn.execute(text("CREATE TABLE ordenes_trabajo (id VARCHAR(50) PRIMARY KEY, estado VARCHAR(20) NOT NULL, quilates_recibidos FLOAT NOT NULL DEFAULT 0.0, piedras_recibidas INTEGER NOT NULL DEFAULT 0, fecha_recepcion DATETIME NOT NULL)"))
        conn.execute(text("""
            CREATE TABLE lotes (
                id VARCHAR(50) PRIMARY KEY,
                orden_trabajo_id VARCHAR(50),
                cliente_id INTEGER NOT NULL,
                cantidad_piedras INTEGER NOT NULL,
                peso_total_ct FLOAT NOT NULL,
                responsable_id INTEGER NOT NULL
            )
        """))
        conn.execute(text("CREATE TABLE piedras (id VARCHAR(50) PRIMARY KEY, lote_id VARCHAR(50) NOT NULL, estado_actual VARCHAR(30), qr_token VARCHAR(255))"))
        conn.execute(text("INSERT INTO lotes VALUES ('TRZ-2026-999', NULL, 1, 5, 12.5, 1)"))
        conn.execute(text("INSERT INTO piedras VALUES ('TRZ-2026-999-001', 'TRZ-2026-999', 'Ingreso', 'tok')"))

    # Ejecutar dos veces para verificar idempotencia
    run_non_destructive_migrations(eng)
    run_non_destructive_migrations(eng)

    insp = inspect(eng)
    assert "registros_recorte_lote" in insp.get_table_names()
    lote_cols = {c["name"] for c in insp.get_columns("lotes")}
    assert {"aprovechamiento_recortes", "piedras_recortes"}.issubset(lote_cols)
    piedra_cols = {c["name"] for c in insp.get_columns("piedras")}
    assert "piedra_padre_id" in piedra_cols

    with eng.connect() as conn:
        row = conn.execute(text("SELECT id, aprovechamiento_recortes, piedras_recortes FROM lotes WHERE id = 'TRZ-2026-999'")).fetchone()
        assert row is not None
        assert row[1] in (0, False)
        assert row[2] == 0
