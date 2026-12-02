def _get_or_create_portador(client, auth_headers_admin) -> int:
    res = client.post(
        "/personas/",
        json={
            "nombre": "Portador Granel Test",
            "rol": "Portador",
            "cedula": "800700600",
            "telefono": "3008007006",
        },
        headers=auth_headers_admin,
    )
    if res.status_code == 200:
        return res.json()["id"]
    personas = client.get("/personas/rol/Portador", headers=auth_headers_admin).json()
    return personas[0]["id"]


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
    portador_id = _get_or_create_portador(client, auth_headers_admin)
    res = client.post(
        "/lotes/",
        json={
            "cliente_id": 1,
            "responsable_id": 1,
            "portador_id": portador_id,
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
    portador_id = _get_or_create_portador(client, auth_headers_admin)
    create_res = client.post(
        "/lotes/",
        json={
            "cliente_id": 1,
            "responsable_id": 1,
            "portador_id": portador_id,
            "cantidad_piedras": 278,
            "peso_total_ct": 557.47,
            "tipo_piedra": "Esmeralda",
            "calidad": "Comercial_B",
            "rucom": "RUCOM-987654321",
            "valor_por_quilate": 60000.0,
        },
        headers=auth_headers_admin,
    )
    lote_id = create_res.json()["id"]
    ot_id = create_res.json()["orden_trabajo_id"]

    # 1. Rechazar si quilates entregados > recibidos
    bad_weight = client.post(
        f"/lotes/{lote_id}/entregas",
        json={"portador_id": portador_id, "identidad_verificada": True, "quilates_entregados": 600.0, "piedras_entregadas": 200},
        headers=auth_headers_admin,
    )
    assert bad_weight.status_code in (400, 422)

    # 2. Rechazar si piedras entregadas > recibidas
    bad_count = client.post(
        f"/lotes/{lote_id}/entregas",
        json={"portador_id": portador_id, "identidad_verificada": True, "quilates_entregados": 147.73, "piedras_entregadas": 300},
        headers=auth_headers_admin,
    )
    assert bad_count.status_code in (400, 422)

    # Entregar el lote completo (278 piedras, 147.73 ct)
    ent_ok = client.post(
        f"/lotes/{lote_id}/entregas",
        json={"portador_id": portador_id, "identidad_verificada": True, "quilates_entregados": 147.73, "piedras_entregadas": 278},
        headers=auth_headers_admin,
    )
    assert ent_ok.status_code == 200

    # 3. Rechazar si suma de desglose supera entregados
    bad_breakdown = client.put(
        f"/ordenes/{ot_id}/cerrar",
        json={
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
            "responsable_entrega_id": portador_id,
            "piedras_aceite_resina_no_endurecida": 53,
            "quilates_aceite_resina_no_endurecida": 18.19,
            "piedras_resina_endurecida": 209,
            "quilates_resina_endurecida": 120.7,
            "piedras_sin_especificar": 11,
            "quilates_sin_especificar": 7.76,
            "piedras_sin_tratamiento": 5,
            "quilates_sin_tratamiento": 1.08,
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
    portador_id = _get_or_create_portador(client, auth_headers_admin)
    create_res = client.post(
        "/lotes/",
        json={
            "cliente_id": 1,
            "responsable_id": 1,
            "portador_id": portador_id,
            "cantidad_piedras": 50,
            "peso_total_ct": 100.0,
            "tipo_piedra": "Esmeralda",
            "calidad": "Comercial_C",
        },
        headers=auth_headers_admin,
    )
    lote_id = create_res.json()["id"]
    ot_id = create_res.json()["orden_trabajo_id"]

    ent_res = client.post(
        f"/lotes/{lote_id}/entregas",
        json={
            "portador_id": portador_id,
            "identidad_verificada": True,
            "quilates_entregados": 40.0,
            "piedras_entregadas": 45,
            "cerrar_lote": True,
            "motivo_discrepancia": "5 piedras destruidas en proceso",
        },
        headers=auth_headers_admin,
    )
    assert ent_res.status_code == 200

    ok_res = client.put(
        f"/ordenes/{ot_id}/cerrar",
        json={},
        headers=auth_headers_admin,
    )
    assert ok_res.status_code == 200
    assert ok_res.json()["estado"] == "Entregada"
    assert ok_res.json()["piedras_resina_endurecida"] is None


def test_ot_first_1_to_n_lotes_and_admin_edits(client, auth_headers_admin, auth_headers_operador):
    portador_id = _get_or_create_portador(client, auth_headers_admin)
    # 1. Abrir OT primero sin lotes
    ot_res = client.post(
        "/ordenes/",
        json={
            "cliente_id": 1,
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
            "portador_id": portador_id,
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
            "portador_id": portador_id,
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
    l_res = client.post(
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
    lote_id = l_res.json()["id"]

    # 5. Operador NO puede entregar a un tercero no autorizado (403)
    spoof_res = client.post(
        f"/lotes/{lote_id}/entregas",
        json={"portador_id": 1, "quilates_entregados": 10.0, "piedras_entregadas": 5, "identidad_verificada": True},
        headers=auth_headers_operador,
    )
    assert spoof_res.status_code in (403, 422)

    # 6. Sin verificación de identidad física falla (400)
    no_verify = client.post(
        f"/lotes/{lote_id}/entregas",
        json={"portador_id": portador_id, "quilates_entregados": 10.0, "piedras_entregadas": 5, "identidad_verificada": False},
        headers=auth_headers_operador,
    )
    assert no_verify.status_code == 400

    # 7. Operador SÍ puede entregar al Portador autorizado con identidad verificada y luego cerrar OT
    ok_ent = client.post(
        f"/lotes/{lote_id}/entregas",
        json={"portador_id": portador_id, "quilates_entregados": 10.0, "piedras_entregadas": 5, "identidad_verificada": True},
        headers=auth_headers_operador,
    )
    assert ok_ent.status_code == 200

    ok_close = client.put(
        f"/ordenes/{ot_id}/cerrar",
        json={"responsable_entrega_id": portador_id, "identidad_verificada": True},
        headers=auth_headers_operador,
    )
    assert ok_close.status_code == 200
    assert ok_close.json()["responsable_entrega_nombre"] == "Carlos Mensajero"
    assert ok_close.json()["responsable_entrega_cedula"] == "1010202030"


def test_rn11_rn12_partial_deliveries_notes_discrepancy_and_ot_billing(client, auth_headers_admin, auth_headers_operador):
    portador_id = _get_or_create_portador(client, auth_headers_admin)

    # 1. Crear OT solo con cliente_id (responsable_recepcion_id deriva de current_user)
    ot_res = client.post("/ordenes/", json={"cliente_id": 1}, headers=auth_headers_operador)
    assert ot_res.status_code == 200
    ot_id = ot_res.json()["id"]
    assert ot_res.json()["responsable_recepcion_id"] == 1

    # 2. Operador no puede asignar valor_por_quilate al crear lote (403)
    forb = client.post(
        "/lotes/",
        json={
            "orden_trabajo_id": ot_id,
            "cliente_id": 1,
            "responsable_id": 1,
            "portador_id": portador_id,
            "cantidad_piedras": 4,
            "peso_total_ct": 10.0,
            "calidad": "Comercial_A",
            "valor_por_quilate": 50000.0,
        },
        headers=auth_headers_operador,
    )
    assert forb.status_code == 403

    # 3. Admin crea Lote 1 (Comercial_A) y Lote 2 (Fina) con valor_por_quilate distinto
    l1 = client.post(
        "/lotes/",
        json={
            "orden_trabajo_id": ot_id,
            "cliente_id": 1,
            "responsable_id": 1,
            "portador_id": portador_id,
            "cantidad_piedras": 10,
            "peso_total_ct": 20.0,
            "calidad": "Comercial_A",
            "valor_por_quilate": 50000.0,
            "foto_url": "/uploads/l1.webp",
        },
        headers=auth_headers_admin,
    )
    assert l1.status_code == 200
    l1_id = l1.json()["id"]

    l2 = client.post(
        "/lotes/",
        json={
            "orden_trabajo_id": ot_id,
            "cliente_id": 1,
            "responsable_id": 1,
            "portador_id": portador_id,
            "cantidad_piedras": 2,
            "peso_total_ct": 6.0,
            "calidad": "Fina",
            "valor_por_quilate": 100000.0,
        },
        headers=auth_headers_admin,
    )
    assert l2.status_code == 200
    l2_id = l2.json()["id"]
    l2_piedras = [p["id"] for p in l2.json()["piedras_generadas"]]

    # 4. Cambiar estado a EnProceso y agregar/editar nota de proceso (RN-12)
    est_res = client.patch(
        f"/lotes/{l1_id}/estado",
        json={"estado_granel": "EnProceso", "foto_url": "/uploads/l1_proc.webp"},
        headers=auth_headers_operador,
    )
    assert est_res.status_code == 200
    assert est_res.json()["estado_granel"] == "EnProceso"

    n1 = client.post(f"/lotes/{l1_id}/notas", json={"contenido": "Nota inicial"}, headers=auth_headers_operador)
    assert n1.status_code == 200
    n1_id = n1.json()["id"]

    n1_edit = client.put(
        f"/lotes/{l1_id}/notas/{n1_id}",
        json={"contenido": "Nota editada en proceso"},
        headers=auth_headers_operador,
    )
    assert n1_edit.status_code == 200
    assert n1_edit.json()["contenido"] == "Nota editada en proceso"

    # 5. Entrega parcial en Lote 1 (4 piedras, 8.0 ct) -> queda EnProceso, ultima_nota actualizada e inmutable
    e1 = client.post(
        f"/lotes/{l1_id}/entregas",
        json={
            "portador_id": portador_id,
            "identidad_verificada": True,
            "piedras_entregadas": 4,
            "quilates_entregados": 8.0,
            "notas": "Entrega parcial 1",
        },
        headers=auth_headers_operador,
    )
    assert e1.status_code == 200
    l1_detail = client.get(f"/lotes/{l1_id}", headers=auth_headers_admin).json()
    assert l1_detail["estado_granel"] == "EnProceso"
    assert l1_detail["piedras_entregadas"] == 4
    assert l1_detail["quilates_entregados"] == 8.0
    assert l1_detail["ultima_nota"] == "Entrega parcial 1"

    delivery_note_id = next(n["id"] for n in l1_detail["notas"] if n["entrega_id"] is not None)
    assert (
        client.put(
            f"/lotes/{l1_id}/notas/{delivery_note_id}",
            json={"contenido": "Intento editar nota de entrega"},
            headers=auth_headers_admin,
        ).status_code
        == 400
    )

    # 6. No se puede cerrar OT si algún lote activo no está Entregado (400)
    assert client.put(f"/ordenes/{ot_id}/cerrar", json={}, headers=auth_headers_admin).status_code == 400

    # 7. Cierre anticipado de Lote 1 con discrepancia (exige motivo_discrepancia 422)
    bad_disc = client.post(
        f"/lotes/{l1_id}/entregas",
        json={
            "portador_id": portador_id,
            "identidad_verificada": True,
            "piedras_entregadas": 4,
            "quilates_entregados": 7.0,
            "cerrar_lote": True,
        },
        headers=auth_headers_operador,
    )
    assert bad_disc.status_code == 422

    ok_disc = client.post(
        f"/lotes/{l1_id}/entregas",
        json={
            "portador_id": portador_id,
            "identidad_verificada": True,
            "piedras_entregadas": 4,
            "quilates_entregados": 7.0,
            "cerrar_lote": True,
            "motivo_discrepancia": "2 piedras fracturadas devueltas en polvo",
        },
        headers=auth_headers_operador,
    )
    assert ok_disc.status_code == 200
    l1_closed = client.get(f"/lotes/{l1_id}", headers=auth_headers_admin).json()
    assert l1_closed["estado_granel"] == "Entregado"
    assert l1_closed["piedras_entregadas"] == 8
    assert l1_closed["quilates_entregados"] == 15.0
    assert l1_closed["total_facturar"] == 750000.0

    # 8. Entrega total de Lote 2 (Fina) con piedra_ids -> piedras pasan a Entregado
    e2 = client.post(
        f"/lotes/{l2_id}/entregas",
        json={
            "portador_id": portador_id,
            "identidad_verificada": True,
            "piedras_entregadas": 2,
            "quilates_entregados": 5.0,
            "piedra_ids": l2_piedras,
            "notas": "Entrega total lote fino",
        },
        headers=auth_headers_admin,
    )
    assert e2.status_code == 200
    l2_closed = client.get(f"/lotes/{l2_id}", headers=auth_headers_admin).json()
    assert l2_closed["estado_granel"] == "Entregado"
    assert l2_closed["total_facturar"] == 500000.0
    assert all(p["estado_actual"] == "Entregado" for p in l2_closed["piedras"])

    # 9. Cerrar OT deriva totales y suma total_facturar de los lotes (750k + 500k = 1.25M)
    ot_close = client.put(f"/ordenes/{ot_id}/cerrar", json={}, headers=auth_headers_admin)
    assert ot_close.status_code == 200
    ot_data = ot_close.json()
    assert ot_data["estado"] == "Entregada"
    assert ot_data["piedras_entregadas"] == 10
    assert ot_data["quilates_entregados"] == 20.0
    assert ot_data["total_facturar"] == 1250000.0


def test_ot_partial_deliveries_expose_delivered_totals_while_abierta(client, test_db, auth_headers_admin, auth_headers_operador):
    from app.models import OrdenTrabajo

    portador_id = _get_or_create_portador(client, auth_headers_admin)
    ot_res = client.post("/ordenes/", json={"cliente_id": 1}, headers=auth_headers_admin)
    assert ot_res.status_code == 200
    ot_id = ot_res.json()["id"]

    l1 = client.post(
        "/lotes/",
        json={
            "orden_trabajo_id": ot_id,
            "cliente_id": 1,
            "responsable_id": 1,
            "portador_id": portador_id,
            "cantidad_piedras": 4,
            "peso_total_ct": 60.0,
            "calidad": "Comercial_A",
            "valor_por_quilate": 100000.0,
        },
        headers=auth_headers_admin,
    )
    assert l1.status_code == 200
    l1_id = l1.json()["id"]

    l2 = client.post(
        "/lotes/",
        json={
            "orden_trabajo_id": ot_id,
            "cliente_id": 1,
            "responsable_id": 1,
            "portador_id": portador_id,
            "cantidad_piedras": 2,
            "peso_total_ct": 43.15,
            "calidad": "Comercial_C",
            "valor_por_quilate": 40000.0,
        },
        headers=auth_headers_admin,
    )
    assert l2.status_code == 200
    l2_id = l2.json()["id"]

    # Sin entregas aún: sigue Abierta y sin totales entregados
    ot_empty = client.get(f"/ordenes/{ot_id}", headers=auth_headers_admin).json()
    assert ot_empty["quilates_entregados"] is None
    assert ot_empty["piedras_entregadas"] is None

    # Entrega parcial en Lote 1 (3 piedras, 16.72 ct)
    e1 = client.post(
        f"/lotes/{l1_id}/entregas",
        json={
            "portador_id": portador_id,
            "identidad_verificada": True,
            "piedras_entregadas": 3,
            "quilates_entregados": 16.72,
        },
        headers=auth_headers_operador,
    )
    assert e1.status_code == 200

    ot_partial_1 = client.get(f"/ordenes/{ot_id}", headers=auth_headers_admin).json()
    assert ot_partial_1["estado"] == "Abierta"
    assert ot_partial_1["quilates_entregados"] == 16.72
    assert ot_partial_1["piedras_entregadas"] == 3
    assert ot_partial_1["total_facturar"] == 1672000.0

    # Entrega parcial en Lote 2 (1 piedra, 11.22 ct) -> suma 27.94 ct, 4 piedras
    e2 = client.post(
        f"/lotes/{l2_id}/entregas",
        json={
            "portador_id": portador_id,
            "identidad_verificada": True,
            "piedras_entregadas": 1,
            "quilates_entregados": 11.22,
        },
        headers=auth_headers_operador,
    )
    assert e2.status_code == 200

    ot_partial_2 = client.get(f"/ordenes/{ot_id}", headers=auth_headers_admin).json()
    assert ot_partial_2["quilates_entregados"] == 27.94
    assert ot_partial_2["piedras_entregadas"] == 4
    assert ot_partial_2["total_facturar"] == 2120800.0

    # Verificar que GET /ordenes/ también expone los totales parciales
    list_res = client.get("/ordenes/", headers=auth_headers_admin).json()
    listed = next(o for o in list_res if o["id"] == ot_id)
    assert listed["quilates_entregados"] == 27.94
    assert listed["piedras_entregadas"] == 4

    # Simular OT preexistente en DB con columnas None (como OT-2026-002 antes del cambio)
    db = test_db()
    ot_row = db.query(OrdenTrabajo).filter(OrdenTrabajo.id == ot_id).first()
    ot_row.quilates_entregados = None
    ot_row.piedras_entregadas = None
    db.commit()
    db.close()

    ot_fallback = client.get(f"/ordenes/{ot_id}", headers=auth_headers_admin).json()
    assert ot_fallback["quilates_entregados"] == 27.94
    assert ot_fallback["piedras_entregadas"] == 4

    # Anular Lote 2 recalcula entregados y facturación solo con Lote 1
    anular_2 = client.post(f"/lotes/{l2_id}/anular", json={"nota": "Anulado en prueba"}, headers=auth_headers_admin)
    assert anular_2.status_code == 200
    ot_after_anular = client.get(f"/ordenes/{ot_id}", headers=auth_headers_admin).json()
    assert ot_after_anular["quilates_entregados"] == 16.72
    assert ot_after_anular["piedras_entregadas"] == 3
    assert ot_after_anular["total_facturar"] == 1672000.0

