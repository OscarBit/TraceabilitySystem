def test_create_persona_persists_documento_and_normalizes_empty_email(client, auth_headers_admin):
    res = client.post(
        "/personas/",
        json={
            "nombre": "Esmeraldas Colombia SAS",
            "rol": "Cliente",
            "tipo_documento": "NIT",
            "cedula": "900123456-1",
            "email": "",
            "telefono": "3001112233",
        },
        headers=auth_headers_admin,
    )
    assert res.status_code == 200
    data = res.json()
    assert data["tipo_documento"] == "NIT"
    assert data["cedula"] == "900123456-1"
    assert data["telefono"] == "3001112233"
    assert data["email"] is None


def test_create_lote_comercial_generates_ot_and_no_individual_stones(client, auth_headers_admin):
    res = client.post(
        "/lotes/",
        json={
            "cliente_id": 1,
            "responsable_id": 1,
            "cantidad_piedras": 278,
            "peso_total_ct": 557.47,
            "tipo_piedra": "Esmeralda",
            "calidad": "Comercial_A",
            "rucom": "RUCOM-987654321",
            "valor_por_quilate": 60000.0,
            "notas_recepcion": "Lote comercial con fracturas",
        },
        headers=auth_headers_admin,
    )
    assert res.status_code == 200
    data = res.json()
    assert data["calidad"] == "Comercial_A"
    assert data["tipo_piedra"] == "Esmeralda"
    assert data["piedras_generadas"] == []
    assert data["orden_trabajo_id"].startswith("OT-")

    # Verificar enlace bidireccional OT <-> Lote
    ot_res = client.get(f"/ordenes/{data['orden_trabajo_id']}", headers=auth_headers_admin)
    assert ot_res.status_code == 200
    ot = ot_res.json()
    assert ot["lote_id"] == data["id"]
    assert ot["rucom"] == "RUCOM-987654321"
    assert ot["quilates_recibidos"] == 557.47
    assert ot["piedras_recibidas"] == 278

    # Verificar que GET /lotes/{id} requiere autenticación
    unauth_lote = client.get(f"/lotes/{data['id']}")
    assert unauth_lote.status_code == 401


def test_close_orden_trabajo_accounting_case_and_invariants(client, auth_headers_admin):
    create_res = client.post(
        "/lotes/",
        json={
            "cliente_id": 1,
            "responsable_id": 1,
            "cantidad_piedras": 278,
            "peso_total_ct": 557.47,
            "tipo_piedra": "Esmeralda",
            "calidad": "Comercial_B",
            "rucom": "RUCOM-987654321",
        },
        headers=auth_headers_admin,
    )
    ot_id = create_res.json()["orden_trabajo_id"]

    # 1. Rechazar si quilates entregados > recibidos
    bad_weight = client.put(
        f"/ordenes/{ot_id}/cerrar",
        json={"quilates_entregados": 600.0, "piedras_entregadas": 200},
        headers=auth_headers_admin,
    )
    assert bad_weight.status_code in (400, 422)

    # 2. Rechazar si piedras entregadas > recibidas
    bad_count = client.put(
        f"/ordenes/{ot_id}/cerrar",
        json={"quilates_entregados": 147.73, "piedras_entregadas": 300},
        headers=auth_headers_admin,
    )
    assert bad_count.status_code in (400, 422)

    # 3. Rechazar si suma de desglose supera entregados
    bad_breakdown = client.put(
        f"/ordenes/{ot_id}/cerrar",
        json={
            "quilates_entregados": 147.73,
            "piedras_entregadas": 278,
            "piedras_resina_endurecida": 200,
            "quilates_resina_endurecida": 140.0,
            "piedras_sin_especificar": 100,
            "quilates_sin_especificar": 10.0,
        },
        headers=auth_headers_admin,
    )
    assert bad_breakdown.status_code in (400, 422)

    # 4. Caso exacto de la hoja contable
    ok_res = client.put(
        f"/ordenes/{ot_id}/cerrar",
        json={
            "responsable_entrega_id": 2,
            "quilates_entregados": 147.73,
            "piedras_entregadas": 278,
            "piedras_aceite_resina_no_endurecida": 53,
            "quilates_aceite_resina_no_endurecida": 18.19,
            "piedras_resina_endurecida": 209,
            "quilates_resina_endurecida": 120.7,
            "piedras_sin_especificar": 11,
            "quilates_sin_especificar": 7.76,
            "piedras_sin_tratamiento": 5,
            "quilates_sin_tratamiento": 1.08,
            "valor_por_quilate": 60000.0,
            "nota_proceso": "Aprovechamiento 27.5%",
            "nota_figuras": "Figuras mixtas",
        },
        headers=auth_headers_admin,
    )
    assert ok_res.status_code == 200
    closed = ok_res.json()
    assert closed["estado"] == "Entregada"
    assert closed["total_facturar"] == 8863800.0


def test_close_orden_trabajo_without_optional_breakdown(client, auth_headers_admin):
    create_res = client.post(
        "/lotes/",
        json={
            "cliente_id": 1,
            "responsable_id": 1,
            "cantidad_piedras": 50,
            "peso_total_ct": 100.0,
            "tipo_piedra": "Esmeralda",
            "calidad": "Comercial_C",
        },
        headers=auth_headers_admin,
    )
    ot_id = create_res.json()["orden_trabajo_id"]

    ok_res = client.put(
        f"/ordenes/{ot_id}/cerrar",
        json={
            "quilates_entregados": 40.0,
            "piedras_entregadas": 45,
        },
        headers=auth_headers_admin,
    )
    assert ok_res.status_code == 200
    assert ok_res.json()["estado"] == "Entregada"
    assert ok_res.json()["piedras_resina_endurecida"] is None


def test_ot_first_1_to_n_lotes_and_admin_edits(client, auth_headers_admin, auth_headers_operador):
    # 1. Abrir OT primero sin lotes
    ot_res = client.post(
        "/ordenes/",
        json={
            "cliente_id": 1,
            "responsable_recepcion_id": 1,
            "rucom": "RUCOM-1N-001",
            "valor_por_quilate": 50000.0,
            "notas_recepcion": "OT abierta antes de recibir lotes",
        },
        headers=auth_headers_operador,
    )
    assert ot_res.status_code == 200
    ot_id = ot_res.json()["id"]
    assert ot_res.json()["quilates_recibidos"] == 0.0
    assert ot_res.json()["lotes"] == []

    # 2. Agregar Lote 1 (Comercial_A) y Lote 2 (Fina) a la misma OT
    l1 = client.post(
        "/lotes/",
        json={
            "orden_trabajo_id": ot_id,
            "cliente_id": 1,
            "responsable_id": 1,
            "cantidad_piedras": 10,
            "peso_total_ct": 25.5,
            "tipo_piedra": "Esmeralda",
            "calidad": "Comercial_A",
        },
        headers=auth_headers_operador,
    )
    assert l1.status_code == 200
    lote1_id = l1.json()["id"]

    l2 = client.post(
        "/lotes/",
        json={
            "orden_trabajo_id": ot_id,
            "cliente_id": 1,
            "responsable_id": 1,
            "cantidad_piedras": 2,
            "peso_total_ct": 4.5,
            "tipo_piedra": "Esmeralda",
            "calidad": "Fina",
        },
        headers=auth_headers_operador,
    )
    assert l2.status_code == 200
    assert len(l2.json()["piedras_generadas"]) == 2

    # Verificar suma consolidada en OT (25.5 + 4.5 = 30.0 ct, 12 piedras)
    ot_get = client.get(f"/ordenes/{ot_id}", headers=auth_headers_admin).json()
    assert ot_get["quilates_recibidos"] == 30.0
    assert ot_get["piedras_recibidas"] == 12
    assert len(ot_get["lotes"]) == 2

    # 3. RBAC: Operador no puede editar persona, OT ni lote desde Admin
    assert client.put("/personas/1", json={"nombre": "Hack"}, headers=auth_headers_operador).status_code == 403
    assert client.put(f"/ordenes/{ot_id}", json={"rucom": "X"}, headers=auth_headers_operador).status_code == 403
    assert client.put(f"/lotes/{lote1_id}", json={"tipo_piedra": "Rubí"}, headers=auth_headers_operador).status_code == 403

    # 4. Admin no puede convertir Comercial_A <-> Fina, pero sí Comercial_A -> Comercial_B
    assert client.put(f"/lotes/{lote1_id}", json={"calidad": "Fina"}, headers=auth_headers_admin).status_code == 400
    ok_edit_lote = client.put(f"/lotes/{lote1_id}", json={"calidad": "Comercial_B", "tipo_piedra": "Rubí"}, headers=auth_headers_admin)
    assert ok_edit_lote.status_code == 200
    assert ok_edit_lote.json()["calidad"] == "Comercial_B"

    # 5. Anular Lote 1 recalcula OT (solo queda Lote 2: 4.5 ct, 2 piedras) y OT sigue Abierta
    anular_l1 = client.post(f"/lotes/{lote1_id}/anular", json={"nota": "Duplicado"}, headers=auth_headers_admin)
    assert anular_l1.status_code == 200
    ot_after = client.get(f"/ordenes/{ot_id}", headers=auth_headers_admin).json()
    assert ot_after["estado"] == "Abierta"
    assert ot_after["quilates_recibidos"] == 4.5
    assert ot_after["piedras_recibidas"] == 2


def test_portador_cedula_obligatoria_unicidad_y_anti_suplantacion(client, auth_headers_admin, auth_headers_operador):
    # 1. Portador sin cédula debe fallar (422)
    no_cc = client.post(
        "/personas/",
        json={"nombre": "Portador Sin CC", "rol": "Portador"},
        headers=auth_headers_operador,
    )
    assert no_cc.status_code == 422

    # 2. Crear Portador válido
    p_res = client.post(
        "/personas/",
        json={"nombre": "Carlos Mensajero", "rol": "Portador", "cedula": "1010202030", "telefono": "3110001122"},
        headers=auth_headers_operador,
    )
    assert p_res.status_code == 200
    portador_id = p_res.json()["id"]
    assert p_res.json()["tipo_documento"] == "CC"

    # 3. Cédula duplicada en Portador debe fallar (400)
    dup_cc = client.post(
        "/personas/",
        json={"nombre": "Otro Nombre", "rol": "Portador", "cedula": "1010202030"},
        headers=auth_headers_operador,
    )
    assert dup_cc.status_code == 400

    # 4. Abrir OT + Lote con portador_id
    ot_res = client.post(
        "/ordenes/",
        json={"cliente_id": 1, "responsable_recepcion_id": 1, "portador_id": portador_id},
        headers=auth_headers_operador,
    )
    ot_id = ot_res.json()["id"]
    client.post(
        "/lotes/",
        json={
            "orden_trabajo_id": ot_id,
            "cliente_id": 1,
            "responsable_id": 1,
            "portador_id": portador_id,
            "cantidad_piedras": 5,
            "peso_total_ct": 20.0,
            "calidad": "Comercial_A",
        },
        headers=auth_headers_operador,
    )

    # 5. Operador NO puede entregar a un tercero no autorizado (403)
    spoof_res = client.put(
        f"/ordenes/{ot_id}/cerrar",
        json={"responsable_entrega_id": 1, "quilates_entregados": 10.0, "piedras_entregadas": 5, "identidad_verificada": True},
        headers=auth_headers_operador,
    )
    assert spoof_res.status_code == 403

    # 6. Sin verificación de identidad física falla (400)
    no_verify = client.put(
        f"/ordenes/{ot_id}/cerrar",
        json={"responsable_entrega_id": portador_id, "quilates_entregados": 10.0, "piedras_entregadas": 5, "identidad_verificada": False},
        headers=auth_headers_operador,
    )
    assert no_verify.status_code == 400

    # 7. Operador SÍ puede entregar al Portador autorizado con identidad verificada
    ok_close = client.put(
        f"/ordenes/{ot_id}/cerrar",
        json={"responsable_entrega_id": portador_id, "quilates_entregados": 10.0, "piedras_entregadas": 5, "identidad_verificada": True},
        headers=auth_headers_operador,
    )
    assert ok_close.status_code == 200
    assert ok_close.json()["responsable_entrega_nombre"] == "Carlos Mensajero"
    assert ok_close.json()["responsable_entrega_cedula"] == "1010202030"
