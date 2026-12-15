from app.auth import create_access_token
from app.models import Persona, Proceso, RolPersona


def _create_actor(db, nombre: str, rol: RolPersona, username: str = None, cedula: str = None) -> int:
    actor = Persona(
        nombre=nombre,
        rol=rol,
        username=username,
        tipo_documento="CC" if rol == RolPersona.Portador else None,
        cedula=cedula,
    )
    db.add(actor)
    db.commit()
    db.refresh(actor)
    return actor.id


def test_desbaste_proceso_id_resuelve_plan_corte_y_mantiene_herencia_rn04(
    client, test_db, auth_headers_admin, auth_headers_operador
):
    db = test_db()
    cliente_id = _create_actor(db, "Cliente Esmeralda Fina", RolPersona.Cliente)
    portador_id = _create_actor(db, "Portador Fina", RolPersona.Portador, cedula="900111222")
    proc_ingreso = Proceso(nombre="Talla Esmeralda Clásica", descripcion="Corte inicial")
    proc_desbaste = Proceso(nombre="Gota / Pera", descripcion="Ajustado en desbaste")
    db.add_all([proc_ingreso, proc_desbaste])
    db.commit()
    db.refresh(proc_ingreso)
    db.refresh(proc_desbaste)
    proc_ingreso_id = proc_ingreso.id
    proc_desbaste_id = proc_desbaste.id
    db.close()

    try:
        ot_res = client.post("/ordenes/", json={"cliente_id": cliente_id}, headers=auth_headers_operador)
        assert ot_res.status_code == 200
        ot_id = ot_res.json()["id"]

        lote_res = client.post(
            "/lotes/",
            json={
                "orden_trabajo_id": ot_id,
                "cliente_id": cliente_id,
                "responsable_id": 1,
                "portador_id": portador_id,
                "cantidad_piedras": 2,
                "peso_total_ct": 10.0,
                "calidad": "Fina",
            },
            headers=auth_headers_operador,
        )
        assert lote_res.status_code == 200
        piedras = lote_res.json()["piedras_generadas"]
        p1_id, p1_qr = piedras[0]["id"], piedras[0]["qr_token"]
        p2_id, p2_qr = piedras[1]["id"], piedras[1]["qr_token"]

        # Registrar Ingreso con proc_ingreso en ambas piedras
        for pid, pqr in ((p1_id, p1_qr), (p2_id, p2_qr)):
            res_ing = client.post(
                f"/piedras/{pid}/estado",
                json={
                    "estado": "Ingreso",
                    "peso_ct": 4.0,
                    "proceso_id": proc_ingreso_id,
                    "qr_token": pqr,
                },
                headers=auth_headers_operador,
            )
            assert res_ing.status_code == 200
            assert res_ing.json()["plan_corte"] == "Talla Esmeralda Clásica"

        # P1 pasa a Desbaste especificando nuevo proceso_id sin plan_corte -> debe resolver Proceso.nombre
        res_desb_1 = client.post(
            f"/piedras/{p1_id}/estado",
            json={
                "estado": "Desbaste",
                "peso_ct": 3.5,
                "proceso_id": proc_desbaste_id,
                "qr_token": p1_qr,
            },
            headers=auth_headers_operador,
        )
        assert res_desb_1.status_code == 200
        assert res_desb_1.json()["proceso_id"] == proc_desbaste_id
        assert res_desb_1.json()["plan_corte"] == "Gota / Pera"

        # P2 pasa a Desbaste sin proceso_id ni plan_corte -> debe heredar Ingreso.plan_corte (RN-04)
        res_desb_2 = client.post(
            f"/piedras/{p2_id}/estado",
            json={
                "estado": "Desbaste",
                "peso_ct": 3.8,
                "qr_token": p2_qr,
            },
            headers=auth_headers_operador,
        )
        assert res_desb_2.status_code == 200
        assert res_desb_2.json()["plan_corte"] == "Talla Esmeralda Clásica"

        # Admin edita P2 en Desbaste con PUT usando proc_desbaste -> también resuelve Proceso.nombre
        res_put = client.put(
            f"/piedras/{p2_id}/estado",
            json={
                "estado": "Desbaste",
                "peso_ct": 3.7,
                "proceso_id": proc_desbaste_id,
            },
            headers=auth_headers_admin,
        )
        assert res_put.status_code == 200
        assert res_put.json()["plan_corte"] == "Gota / Pera"
    finally:
        client.delete(f"/procesos/{proc_ingreso_id}", headers=auth_headers_admin)
        client.delete(f"/procesos/{proc_desbaste_id}", headers=auth_headers_admin)


def test_programacion_desbaste_rbac_validacion_y_operador_qr_lote_fina(
    client, test_db, auth_headers_admin, auth_headers_operador
):
    db = test_db()
    cliente_id = _create_actor(db, "Cliente Formato", RolPersona.Cliente, username="cliente_fmt")
    portador_id = _create_actor(db, "Portador Formato", RolPersona.Portador, cedula="900333444")
    _create_actor(db, "Tallador Formato", RolPersona.Tallador, username="tallador_fmt")
    db.close()

    tallador_headers = {"Authorization": f"Bearer {create_access_token({'sub': 'tallador_fmt', 'rol': 'Tallador'})}"}
    cliente_headers = {"Authorization": f"Bearer {create_access_token({'sub': 'cliente_fmt', 'rol': 'Cliente'})}"}

    ot_res = client.post("/ordenes/", json={"cliente_id": cliente_id}, headers=auth_headers_operador)
    ot_id = ot_res.json()["id"]

    lote_res = client.post(
        "/lotes/",
        json={
            "orden_trabajo_id": ot_id,
            "cliente_id": cliente_id,
            "responsable_id": 1,
            "portador_id": portador_id,
            "cantidad_piedras": 1,
            "peso_total_ct": 5.0,
            "calidad": "Fina",
        },
        headers=auth_headers_operador,
    )
    lote_id = lote_res.json()["id"]

    # Operador y Admin pueden leer QRs de piedras para imprimir el formato
    assert client.get(f"/lotes/{lote_id}/piedras-qr", headers=auth_headers_operador).status_code == 200
    assert client.get(f"/lotes/{lote_id}/piedras-qr", headers=auth_headers_admin).status_code == 200
    assert client.get(f"/lotes/{lote_id}/piedras-qr", headers=tallador_headers).status_code == 403

    # Tallador y Cliente no pueden actualizar programación/aprobación
    payload = {
        "fecha_programada_desbaste": "2026-12-20T09:00:00Z",
        "fecha_aprobacion_talla": "2026-12-15T14:30:00Z",
        "aprobacion_talla_medio": "Telefónica",
    }
    assert client.patch(f"/lotes/{lote_id}/programacion-desbaste", json=payload, headers=tallador_headers).status_code == 403
    assert client.patch(f"/lotes/{lote_id}/programacion-desbaste", json=payload, headers=cliente_headers).status_code == 403

    # Medio inválido -> 422
    bad_res = client.patch(
        f"/lotes/{lote_id}/programacion-desbaste",
        json={"aprobacion_talla_medio": "WhatsApp"},
        headers=auth_headers_operador,
    )
    assert bad_res.status_code == 422

    # Operador guarda programación y aprobación
    ok_res = client.patch(
        f"/lotes/{lote_id}/programacion-desbaste",
        json=payload,
        headers=auth_headers_operador,
    )
    assert ok_res.status_code == 200
    data = ok_res.json()
    assert data["cliente_nombre"] == "Cliente Formato"
    assert data["responsable_nombre"] == "Test Client"
    assert data["orden_fecha_recepcion"] is not None
    assert data["aprobacion_talla_medio"] == "Telefónica"
    assert data["fecha_programada_desbaste"].startswith("2026-12-20")
    assert data["fecha_aprobacion_talla"].startswith("2026-12-15")

    # Tallador nunca recibe cliente_nombre (RBAC YAML)
    tallador_lote = client.get(f"/lotes/{lote_id}", headers=tallador_headers)
    assert tallador_lote.status_code == 200
    assert tallador_lote.json()["cliente_nombre"] is None
    assert tallador_lote.json()["aprobacion_talla_medio"] == "Telefónica"
