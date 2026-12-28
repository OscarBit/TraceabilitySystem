import pyotp
from app.auth import create_access_token, get_password_hash
from app.models import (
    EntregaLote,
    HistorialEstadoPiedra,
    Lote,
    NotaLote,
    OrdenTrabajo,
    Persona,
    Piedra,
    Proceso,
    RegistroRecorteLote,
    RolPersona,
    Tratamiento,
    Ubicacion,
)
from app.schemas.base import (
    EntregaLoteResponse,
    HistorialEstadoResponse,
    LoteDetailResponse,
    LoteResponse,
    NotaLoteResponse,
    OrdenLoteSummary,
    OrdenTrabajoResponse,
    PersonaResponse,
    PiedraDetailResponse,
    PiedraListDetailResponse,
    PiedraQRResponse,
    ProcesoResponse,
    RegistroRecorteLoteResponse,
    TratamientoResponse,
    UbicacionResponse,
)
from app.database import Base
from app.utils.field_access import (
    filter_fields_for_role,
    load_field_access_config,
    validate_none_fields_are_nullable,
    validate_yaml_coverage,
)


def _headers_for(username: str, rol: str) -> dict[str, str]:
    token = create_access_token({"sub": username, "rol": rol})
    return {"Authorization": f"Bearer {token}"}


def _ensure_tallador(test_db) -> dict[str, str]:
    db = test_db()
    user = db.query(Persona).filter(Persona.username == "tallador_test").first()
    if not user:
        user = Persona(
            nombre="Tallador Test",
            rol=RolPersona.Tallador,
            username="tallador_test",
            password_hash=get_password_hash("tallador123"),
            cedula="777888999",
            telefono="3007778899",
        )
        db.add(user)
        db.commit()
    db.close()
    return _headers_for("tallador_test", "Tallador")


# ==============================================================================
# 1. DRIFT CHECK: models.py + schemas/base.py <-> entity_field_access.yaml
# ==============================================================================
def test_yaml_drift_check_covers_all_models_and_schemas():
    discovered_models = {cls.__name__: cls for cls in Base.__subclasses__()}
    models_map = {
        "Persona": Persona,
        "Ubicacion": Ubicacion,
        "Proceso": Proceso,
        "Lote": Lote,
        "OrdenTrabajo": OrdenTrabajo,
        "Piedra": Piedra,
        "HistorialEstadoPiedra": HistorialEstadoPiedra,
        "EntregaLote": EntregaLote,
        "NotaLote": NotaLote,
        "RegistroRecorteLote": RegistroRecorteLote,
        "Tratamiento": Tratamiento,
    }
    assert set(discovered_models.keys()) == set(models_map.keys()), (
        f"Modelos ORM no registrados en el Drift Check: {set(discovered_models.keys()) ^ set(models_map.keys())}"
    )
    schemas_map = {
        "Persona": [PersonaResponse],
        "Ubicacion": [UbicacionResponse],
        "Proceso": [ProcesoResponse],
        "Lote": [LoteResponse, LoteDetailResponse, OrdenLoteSummary],
        "OrdenTrabajo": [OrdenTrabajoResponse],
        "Piedra": [PiedraQRResponse, PiedraListDetailResponse, PiedraDetailResponse],
        "HistorialEstadoPiedra": [HistorialEstadoResponse],
        "EntregaLote": [EntregaLoteResponse],
        "NotaLote": [NotaLoteResponse],
        "RegistroRecorteLote": [RegistroRecorteLoteResponse],
        "Tratamiento": [TratamientoResponse],
    }
    errors = validate_yaml_coverage(models_map, schemas_map)
    assert errors == [], f"Drift detectado en entity_field_access.yaml: {errors}"

    nullable_errors = validate_none_fields_are_nullable(
        schemas_map,
        roles_to_check=["Administrador", "Operador", "Tallador"],
    )
    assert nullable_errors == [], f"Campos 'none' no son Optional en Pydantic: {nullable_errors}"

    cfg = load_field_access_config()
    assert set(cfg["never_expose"]["Persona"]) == {
        "password_hash",
        "totp_secret",
        "two_factor_code",
    }


# ==============================================================================
# 2. RBAC POR CAMPO Y RECHAZO 401 SIN JWT
# ==============================================================================
def test_missing_jwt_returns_401_on_all_protected_endpoints(client):
    endpoints = [
        ("POST", "/ordenes/", {"cliente_id": 1, "responsable_recepcion_id": 1}),
        ("GET", "/ordenes/", None),
        ("GET", "/ordenes/OT-2026-001", None),
        ("GET", "/personas/", None),
        ("GET", "/personas/rol/Cliente", None),
        ("POST", "/personas/", {"nombre": "X", "rol": "Cliente"}),
        ("PUT", "/personas/1/email", {"email": "x@example.com"}),
    ]
    for method, url, payload in endpoints:
        res = client.request(method, url, json=payload) if payload is not None else client.request(method, url)
        assert res.status_code == 401, f"{method} {url} devolvió {res.status_code} en vez de 401"


def test_tallador_cannot_create_persona_or_update_email(client, test_db):
    tallador_headers = _ensure_tallador(test_db)
    res_create = client.post(
        "/personas/",
        json={"nombre": "No Autorizado", "rol": "Cliente"},
        headers=tallador_headers,
    )
    assert res_create.status_code == 403

    res_email = client.put(
        "/personas/1/email",
        json={"email": "hack@example.com"},
        headers=tallador_headers,
    )
    assert res_email.status_code == 403


def test_role_based_field_filtering_admin_operador_tallador(
    client, test_db, auth_headers_admin, auth_headers_operador
):
    tallador_headers = _ensure_tallador(test_db)

    # Crear cliente con cédula y email, y portador con cédula
    cli_res = client.post(
        "/personas/",
        json={
            "nombre": "Cliente Confidencial",
            "rol": "Cliente",
            "tipo_documento": "NIT",
            "cedula": "900999888-1",
            "email": "finanzas@cliente.com",
            "telefono": "3109998877",
        },
        headers=auth_headers_admin,
    )
    assert cli_res.status_code == 200
    cliente_id = cli_res.json()["id"]

    port_res = client.post(
        "/personas/",
        json={
            "nombre": "Portador Verificado",
            "rol": "Portador",
            "cedula": "5544332211",
            "telefono": "3125544332",
        },
        headers=auth_headers_admin,
    )
    assert port_res.status_code == 200
    portador_id = port_res.json()["id"]

    # Crear lote comercial con OT, RUCOM y valor_por_quilate
    lote_res = client.post(
        "/lotes/",
        json={
            "cliente_id": cliente_id,
            "responsable_id": 1,
            "portador_id": portador_id,
            "cantidad_piedras": 10,
            "peso_total_ct": 20.0,
            "tipo_piedra": "Esmeralda",
            "calidad": "Comercial_A",
            "rucom": "RUCOM-SEC-001",
            "valor_por_quilate": 75000.0,
        },
        headers=auth_headers_admin,
    )
    assert lote_res.status_code == 200
    lote_id = lote_res.json()["id"]
    ot_id = lote_res.json()["orden_trabajo_id"]

    # Entregar el lote antes de cerrar la OT
    ent_res = client.post(
        f"/lotes/{lote_id}/entregas",
        json={
            "portador_id": portador_id,
            "identidad_verificada": True,
            "piedras_entregadas": 10,
            "quilates_entregados": 10.0,
        },
        headers=auth_headers_admin,
    )
    assert ent_res.status_code == 200

    # Cerrar OT para generar total_facturar y fecha_facturacion
    close_res = client.put(
        f"/ordenes/{ot_id}/cerrar",
        json={
            "responsable_entrega_id": portador_id,
            "identidad_verificada": True,
            "valor_por_quilate": 75000.0,
        },
        headers=auth_headers_admin,
    )
    assert close_res.status_code == 200

    # --- A. Administrador ve todo (excepto never_expose) ---
    ot_admin = client.get(f"/ordenes/{ot_id}", headers=auth_headers_admin).json()
    assert ot_admin["valor_por_quilate"] == 75000.0
    assert ot_admin["total_facturar"] == 750000.0
    assert ot_admin["rucom"] == "RUCOM-SEC-001"
    assert ot_admin["cliente_cedula"] == "900999888-1"
    assert ot_admin["cliente_email"] == "finanzas@cliente.com"
    assert ot_admin["responsable_entrega_cedula"] == "5544332211"

    # --- B. Operador SÍ ve portador_nombre/cedula, NO ve finanzas ni cliente_cedula/email/rucom ---
    ot_op = client.get(f"/ordenes/{ot_id}", headers=auth_headers_operador).json()
    assert ot_op["responsable_entrega_nombre"] == "Portador Verificado"
    assert ot_op["responsable_entrega_cedula"] == "5544332211"
    assert ot_op["lotes"][0]["portador_nombre"] == "Portador Verificado"
    assert ot_op["lotes"][0]["portador_cedula"] == "5544332211"
    assert ot_op["valor_por_quilate"] is None
    assert ot_op["total_facturar"] is None
    assert ot_op["fecha_facturacion"] is None
    assert ot_op["rucom"] is None
    assert ot_op["cliente_cedula"] is None
    assert ot_op["cliente_email"] is None

    # --- C. Tallador NO ve datos del cliente ni financieros ni cédula del portador ---
    ot_tal = client.get(f"/ordenes/{ot_id}", headers=tallador_headers).json()
    assert ot_tal["cliente_id"] is None
    assert ot_tal["cliente_nombre"] is None
    assert ot_tal["cliente_cedula"] is None
    assert ot_tal["cliente_email"] is None
    assert ot_tal["valor_por_quilate"] is None
    assert ot_tal["total_facturar"] is None
    assert ot_tal["rucom"] is None
    assert ot_tal["responsable_entrega_cedula"] is None
    assert ot_tal["tipo_piedra"] == "Esmeralda"

    lote_tal = client.get(f"/lotes/{lote_id}", headers=tallador_headers).json()
    assert lote_tal["cliente_id"] is None
    assert lote_tal["portador_nombre"] is None
    assert lote_tal["portador_cedula"] is None
    assert lote_tal["peso_total_ct"] == 20.0

    # --- D. never_expose nunca se filtra incluso para Administrador ---
    filtered_persona = filter_fields_for_role(
        "Persona",
        {
            "id": 2,
            "nombre": "Admin",
            "rol": "Administrador",
            "password_hash": "SECRET",
            "totp_secret": "SECRET",
            "two_factor_code": "123456",
        },
        "Administrador",
    )
    assert filtered_persona["password_hash"] is None
    assert filtered_persona["totp_secret"] is None
    assert filtered_persona["two_factor_code"] is None


# ==============================================================================
# 3. INVARIANTES DE NEGOCIO (RN-01 a RN-10)
# ==============================================================================
def _ensure_portador_bi(test_db) -> int:
    db = test_db()
    port = db.query(Persona).filter(Persona.rol == RolPersona.Portador).first()
    if not port:
        port = Persona(
            nombre="Portador BI",
            rol=RolPersona.Portador,
            tipo_documento="CC",
            cedula="1122334455",
            telefono="3001122334",
        )
        db.add(port)
        db.commit()
        db.refresh(port)
    pid = port.id
    db.close()
    return pid


def test_rn01_rn02_rn03_rn04_stone_lifecycle_and_invariants(
    client, test_db, auth_headers_admin, auth_headers_operador
):
    portador_id = _ensure_portador_bi(test_db)
    # RN-05: Fina genera piedras individuales + QRs
    lote_res = client.post(
        "/lotes/",
        json={
            "cliente_id": 1,
            "responsable_id": 1,
            "portador_id": portador_id,
            "cantidad_piedras": 2,
            "peso_total_ct": 5.0,
            "calidad": "Fina",
        },
        headers=auth_headers_admin,
    )
    assert lote_res.status_code == 200
    piedras = lote_res.json()["piedras_generadas"]
    assert len(piedras) == 2
    p1_id, p1_qr = piedras[0]["id"], piedras[0]["qr_token"]
    p2_id, p2_qr = piedras[1]["id"], piedras[1]["qr_token"]

    # RN-01: Suma de pesos Ingreso <= Lote.peso_total_ct
    assert (
        client.post(
            f"/piedras/{p1_id}/estado",
            json={"estado": "Ingreso", "peso_ct": 3.5, "plan_corte": "Esmeralda Octagonal", "qr_token": p1_qr},
            headers=auth_headers_operador,
        ).status_code
        == 200
    )
    exceed_lote = client.post(
        f"/piedras/{p2_id}/estado",
        json={"estado": "Ingreso", "peso_ct": 2.0, "qr_token": p2_qr},
        headers=auth_headers_operador,
    )
    assert exceed_lote.status_code == 400

    # RN-02: Conservación de peso (Desbaste <= Ingreso)
    exceed_stone = client.post(
        f"/piedras/{p1_id}/estado",
        json={"estado": "Desbaste", "peso_ct": 3.6, "qr_token": p1_qr},
        headers=auth_headers_operador,
    )
    assert exceed_stone.status_code == 400

    # RN-04: Desbaste hereda plan_corte de Ingreso si no se provee
    desbaste_ok = client.post(
        f"/piedras/{p1_id}/estado",
        json={"estado": "Desbaste", "peso_ct": 3.0, "qr_token": p1_qr},
        headers=auth_headers_operador,
    )
    assert desbaste_ok.status_code == 200
    assert desbaste_ok.json()["plan_corte"] == "Esmeralda Octagonal"

    # RN-03: Inmutabilidad de Historial y bloqueo en Entregado
    entregado_ok = client.post(
        f"/piedras/{p1_id}/estado",
        json={"estado": "Entregado", "peso_ct": 2.5, "qr_token": p1_qr},
        headers=auth_headers_operador,
    )
    assert entregado_ok.status_code == 200

    revert_res = client.post(
        f"/piedras/{p1_id}/estado",
        json={"estado": "Tallado", "peso_ct": 2.5, "qr_token": p1_qr},
        headers=auth_headers_operador,
    )
    assert revert_res.status_code == 403

    measure_change = client.post(
        f"/piedras/{p1_id}/estado",
        json={"estado": "Entregado", "peso_ct": 2.0, "qr_token": p1_qr},
        headers=auth_headers_operador,
    )
    assert measure_change.status_code == 403

    plan_change = client.patch(
        f"/piedras/{p1_id}/plan_corte",
        json={"plan_corte": "Otro"},
        headers=auth_headers_operador,
    )
    assert plan_change.status_code == 403

    hist = client.get(f"/piedras/{p1_id}/historial?token={p1_qr}", headers=auth_headers_operador).json()
    assert [h["estado_registrado"] for h in hist] == ["Ingreso", "Desbaste", "Entregado"]


def test_rn05_rn06_rn07_rn08_rn09_ot_and_lote_invariants(
    client, auth_headers_admin, auth_headers_operador
):
    # RN-06: Portador requiere cédula y unicidad
    assert (
        client.post("/personas/", json={"nombre": "Sin CC", "rol": "Portador"}, headers=auth_headers_operador).status_code
        == 422
    )
    p_res = client.post(
        "/personas/",
        json={"nombre": "Portador RN06", "rol": "Portador", "cedula": "8899001122"},
        headers=auth_headers_operador,
    )
    assert p_res.status_code == 200
    portador_id = p_res.json()["id"]
    assert (
        client.post(
            "/personas/",
            json={"nombre": "Portador Dup", "rol": "Portador", "cedula": "8899001122"},
            headers=auth_headers_operador,
        ).status_code
        == 400
    )

    # RN-05: Comercial no genera piedras y no convierte a Fina
    l_com = client.post(
        "/lotes/",
        json={
            "cliente_id": 1,
            "responsable_id": 1,
            "portador_id": portador_id,
            "cantidad_piedras": 20,
            "peso_total_ct": 40.0,
            "calidad": "Comercial_A",
        },
        headers=auth_headers_admin,
    )
    assert l_com.status_code == 200
    assert l_com.json()["piedras_generadas"] == []
    lote_id = l_com.json()["id"]
    ot_id = l_com.json()["orden_trabajo_id"]

    assert client.put(f"/lotes/{lote_id}", json={"calidad": "Fina"}, headers=auth_headers_admin).status_code == 400

    # RN-07 & RN-08: Cierre OT, verificación identidad, cálculo total_facturar y bloqueo billing Operador
    assert (
        client.put(
            f"/ordenes/{ot_id}/cerrar",
            json={"responsable_entrega_id": portador_id, "identidad_verificada": False, "quilates_entregados": 10.0, "piedras_entregadas": 10},
            headers=auth_headers_operador,
        ).status_code
        == 400
    )
    assert (
        client.patch(
            f"/ordenes/{ot_id}/facturacion",
            json={"valor_por_quilate": 50000.0},
            headers=auth_headers_operador,
        ).status_code
        == 403
    )

    # RN-09: Anulación de OT por Operador prohibida (403); Admin sin motivo (422); Admin con motivo (200)
    assert (
        client.post(f"/ordenes/{ot_id}/anular", json={"nota": "Intento"}, headers=auth_headers_operador).status_code
        == 403
    )
    assert client.post(f"/ordenes/{ot_id}/anular", json={"nota": "   "}, headers=auth_headers_admin).status_code == 422
    anular_ok = client.post(
        f"/ordenes/{ot_id}/anular", json={"nota": "Error de ingreso"}, headers=auth_headers_admin
    )
    assert anular_ok.status_code == 200
    assert anular_ok.json()["estado"] == "Anulada"


def test_rn10_security_2fa_and_qr_hmac(client, test_db, auth_headers_operador):
    # RN-10: Admin requiere 2FA TOTP válido
    db = test_db()
    secret = pyotp.random_base32()
    admin_2fa = db.query(Persona).filter(Persona.username == "admin_2fa_rn10").first()
    if not admin_2fa:
        admin_2fa = Persona(
            nombre="Admin 2FA RN10",
            rol=RolPersona.Administrador,
            username="admin_2fa_rn10",
            password_hash=get_password_hash("AdminPass123!"),
            totp_secret=secret,
            cedula="1234567890",
        )
        db.add(admin_2fa)
        db.commit()
    else:
        secret = admin_2fa.totp_secret
    db.close()

    missing_2fa = client.post(
        "/auth/token", data={"username": "admin_2fa_rn10", "password": "AdminPass123!"}
    )
    assert missing_2fa.status_code == 403

    valid_code = pyotp.TOTP(secret).now()
    ok_2fa = client.post(
        "/auth/token",
        data={"username": "admin_2fa_rn10", "password": "AdminPass123!", "two_factor_code": valid_code},
    )
    assert ok_2fa.status_code == 200
    assert "access_token" in ok_2fa.json()

    # RN-10: Operador requiere qr_token HMAC válido en /piedras/{id}/estado
    portador_id = _ensure_portador_bi(test_db)
    lote_res = client.post(
        "/lotes/",
        json={"cliente_id": 1, "responsable_id": 1, "portador_id": portador_id, "cantidad_piedras": 1, "peso_total_ct": 2.0, "calidad": "Fina"},
        headers=auth_headers_operador,
    )
    pid = lote_res.json()["piedras_generadas"][0]["id"]
    bad_qr = client.post(
        f"/piedras/{pid}/estado",
        json={"estado": "Ingreso", "peso_ct": 1.0, "qr_token": "forged-hmac"},
        headers=auth_headers_operador,
    )
    assert bad_qr.status_code == 403


def test_rn13_ingreso_granel_conteo_estimado(client, test_db, auth_headers_operador, auth_headers_admin):
    portador_id = _ensure_portador_bi(test_db)

    # 1. Fina no puede usar modo_conteo Estimado (HTTP 422)
    res_fina_est = client.post(
        "/lotes/",
        json={
            "cliente_id": 1,
            "responsable_id": 1,
            "portador_id": portador_id,
            "peso_total_ct": 100.0,
            "calidad": "Fina",
            "modo_conteo": "Estimado",
            "peso_piedra_muestra_ct": 2.5,
        },
        headers=auth_headers_operador,
    )
    assert res_fina_est.status_code == 422

    # 2. Estimado con peso_piedra_muestra_ct > peso_total_ct debe fallar (HTTP 422)
    res_bad_sample = client.post(
        "/lotes/",
        json={
            "cliente_id": 1,
            "responsable_id": 1,
            "portador_id": portador_id,
            "peso_total_ct": 5.0,
            "calidad": "Comercial_A",
            "modo_conteo": "Estimado",
            "peso_piedra_muestra_ct": 6.0,
        },
        headers=auth_headers_operador,
    )
    assert res_bad_sample.status_code == 422

    # 3. Creación exitosa de lote Comercial_A Estimado: floor(1500 / 4.7) = 319
    res_est = client.post(
        "/lotes/",
        json={
            "cliente_id": 1,
            "responsable_id": 1,
            "portador_id": portador_id,
            "peso_total_ct": 1500.0,
            "calidad": "Comercial_A",
            "modo_conteo": "Estimado",
            "peso_piedra_muestra_ct": 4.7,
        },
        headers=auth_headers_operador,
    )
    assert res_est.status_code == 200
    body_est = res_est.json()
    lote_id = body_est["id"]
    ot_id = body_est["orden_trabajo_id"]
    assert body_est["modo_conteo"] == "Estimado"
    assert body_est["peso_piedra_muestra_ct"] == 4.7
    assert body_est["cantidad_piedras"] == 319
    assert body_est["piedras_generadas"] == []

    # 4. Entrega que iguala la estimación (319) con cerrar_lote=False NO auto-cierra (queda EnProceso)
    ent_1 = client.post(
        f"/lotes/{lote_id}/entregas",
        json={
            "piedras_entregadas": 319,
            "quilates_entregados": 1000.0,
            "portador_id": portador_id,
            "identidad_verificada": True,
            "cerrar_lote": False,
        },
        headers=auth_headers_operador,
    )
    assert ent_1.status_code == 200
    lote_after_1 = client.get(f"/lotes/{lote_id}", headers=auth_headers_operador).json()
    assert lote_after_1["estado_granel"] == "EnProceso"

    # 5. Entrega adicional que supera la estimación (319 + 31 = 350 > 319) y excede peso (1000 + 600 > 1500) -> 400
    ent_over_weight = client.post(
        f"/lotes/{lote_id}/entregas",
        json={
            "piedras_entregadas": 31,
            "quilates_entregados": 600.0,
            "portador_id": portador_id,
            "identidad_verificada": True,
            "cerrar_lote": True,
        },
        headers=auth_headers_operador,
    )
    assert ent_over_weight.status_code == 400

    # 6. Cierre manual con más piedras que la estimación (350) y SIN motivo_discrepancia -> 200 y Entregado
    ent_close = client.post(
        f"/lotes/{lote_id}/entregas",
        json={
            "piedras_entregadas": 31,
            "quilates_entregados": 400.0,
            "portador_id": portador_id,
            "identidad_verificada": True,
            "cerrar_lote": True,
        },
        headers=auth_headers_operador,
    )
    assert ent_close.status_code == 200
    lote_closed = client.get(f"/lotes/{lote_id}", headers=auth_headers_operador).json()
    assert lote_closed["estado_granel"] == "Entregado"
    assert lote_closed["piedras_entregadas"] == 350
    assert lote_closed["motivo_discrepancia"] is None

    # 7. Cierre de OT con lote Estimado que entregó más piedras que piedras_recibidas -> 200
    close_ot = client.put(
        f"/ordenes/{ot_id}/cerrar",
        json={"responsable_entrega_id": portador_id, "identidad_verificada": True},
        headers=auth_headers_operador,
    )
    assert close_ot.status_code == 200
    assert close_ot.json()["piedras_entregadas"] == 350

    # 8. Lote Estimado también puede cerrar con MENOS piedras que la estimación sin motivo_discrepancia
    res_est_2 = client.post(
        "/lotes/",
        json={
            "cliente_id": 1,
            "responsable_id": 1,
            "portador_id": portador_id,
            "peso_total_ct": 500.0,
            "calidad": "Comercial_B",
            "modo_conteo": "Estimado",
            "peso_piedra_muestra_ct": 5.0,
        },
        headers=auth_headers_operador,
    )
    assert res_est_2.status_code == 200
    lote_id_2 = res_est_2.json()["id"]
    assert res_est_2.json()["cantidad_piedras"] == 100
    ent_less = client.post(
        f"/lotes/{lote_id_2}/entregas",
        json={
            "piedras_entregadas": 80,
            "quilates_entregados": 420.0,
            "portador_id": portador_id,
            "identidad_verificada": True,
            "cerrar_lote": True,
        },
        headers=auth_headers_operador,
    )
    assert ent_less.status_code == 200
    lote_2_closed = client.get(f"/lotes/{lote_id_2}", headers=auth_headers_admin).json()
    assert lote_2_closed["estado_granel"] == "Entregado"
    assert lote_2_closed["piedras_entregadas"] == 80
    assert lote_2_closed["motivo_discrepancia"] is None


def _ensure_role_user(test_db, username: str, rol: RolPersona, cedula: str) -> dict[str, str]:
    db = test_db()
    user = db.query(Persona).filter(Persona.username == username).first()
    if not user:
        user = Persona(
            nombre=f"Role {username}",
            rol=rol,
            username=username,
            password_hash=get_password_hash("rolepass123"),
            cedula=cedula,
            telefono="3009990000",
        )
        db.add(user)
        db.commit()
    db.close()
    return _headers_for(username, rol.value)


def test_strict_rbac_tallador_cliente_portador_and_qr_enforcement(
    client, test_db, auth_headers_admin, auth_headers_operador
):
    tallador_headers = _ensure_tallador(test_db)
    cliente_headers = _ensure_role_user(test_db, "cliente_rbac_test", RolPersona.Cliente, "1010202030")
    portador_headers = _ensure_role_user(test_db, "portador_rbac_test", RolPersona.Portador, "3030404050")
    portador_id = _ensure_portador_bi(test_db)

    # Crear OT + Lote Fina válido por Operador
    ot_res = client.post("/ordenes/", json={"cliente_id": 1}, headers=auth_headers_operador)
    assert ot_res.status_code == 200
    ot_id = ot_res.json()["id"]

    lote_res = client.post(
        "/lotes/",
        json={
            "orden_trabajo_id": ot_id,
            "cliente_id": 1,
            "responsable_id": 1,
            "portador_id": portador_id,
            "cantidad_piedras": 1,
            "peso_total_ct": 5.0,
            "calidad": "Fina",
        },
        headers=auth_headers_operador,
    )
    assert lote_res.status_code == 200
    lote_id = lote_res.json()["id"]
    piedra_id = lote_res.json()["piedras_generadas"][0]["id"]
    piedra_qr = lote_res.json()["piedras_generadas"][0]["qr_token"]

    # 1. Tallador NO puede recibir (POST /lotes/, POST /ordenes/) ni entregar/cerrar (POST /lotes/{id}/entregas, PUT /ordenes/{id}/cerrar)
    assert (
        client.post(
            "/lotes/",
            json={"cliente_id": 1, "responsable_id": 1, "portador_id": portador_id, "cantidad_piedras": 1, "peso_total_ct": 2.0},
            headers=tallador_headers,
        ).status_code
        == 403
    )
    assert client.post("/ordenes/", json={"cliente_id": 1}, headers=tallador_headers).status_code == 403
    assert (
        client.post(
            f"/lotes/{lote_id}/entregas",
            json={"piedras_entregadas": 1, "quilates_entregados": 2.0, "portador_id": portador_id, "identidad_verificada": True},
            headers=tallador_headers,
        ).status_code
        == 403
    )
    assert (
        client.put(
            f"/ordenes/{ot_id}/cerrar",
            json={"identidad_verificada": True},
            headers=tallador_headers,
        ).status_code
        == 403
    )

    # 2. Tallador en PATCH /lotes/{id}/estado: puede cambiar estado_granel/foto_url, NO quilates/piedras/valor_por_quilate
    assert (
        client.patch(
            f"/lotes/{lote_id}/estado",
            json={"estado_granel": "EnProceso", "foto_url": "/uploads/taller.webp"},
            headers=tallador_headers,
        ).status_code
        == 200
    )
    assert (
        client.patch(
            f"/lotes/{lote_id}/estado",
            json={"piedras_entregadas": 1},
            headers=tallador_headers,
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/lotes/{lote_id}/estado",
            json={"quilates_entregados": 1.0},
            headers=tallador_headers,
        ).status_code
        == 403
    )

    # 3. RN-10 para Tallador y Operador en /piedras/{id}/* (sin token -> 403)
    assert client.get(f"/piedras/{piedra_id}/historial", headers=tallador_headers).status_code == 403
    assert client.get(f"/piedras/{piedra_id}/detalle", headers=tallador_headers).status_code == 403
    assert client.get(f"/piedras/{piedra_id}/detalle", headers=auth_headers_operador).status_code == 403
    assert (
        client.post(
            f"/piedras/{piedra_id}/estado",
            json={"estado": "Ingreso", "peso_ct": 4.0},
            headers=tallador_headers,
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/piedras/{piedra_id}/split",
            json={"peso_madre_post_corte_ct": 2.0, "recortes": [{"peso_ct": 1.0}], "notas": "Sin QR"},
            headers=tallador_headers,
        ).status_code
        == 403
    )

    # Registrar Ingreso con token válido para probar split
    assert (
        client.post(
            f"/piedras/{piedra_id}/estado",
            json={"estado": "Ingreso", "peso_ct": 4.0, "qr_token": piedra_qr},
            headers=tallador_headers,
        ).status_code
        == 200
    )

    # 4. Cliente y Portador rechazados con 403 en TODOS los endpoints de escritura
    for role_headers in (cliente_headers, portador_headers):
        assert client.post("/ordenes/", json={"cliente_id": 1}, headers=role_headers).status_code == 403
        assert (
            client.post(
                "/lotes/",
                json={"cliente_id": 1, "responsable_id": 1, "portador_id": portador_id, "cantidad_piedras": 1, "peso_total_ct": 2.0},
                headers=role_headers,
            ).status_code
            == 403
        )
        assert client.patch(f"/lotes/{lote_id}/estado", json={"estado_granel": "EnProceso"}, headers=role_headers).status_code == 403
        assert client.post(f"/lotes/{lote_id}/notas", json={"contenido": "Hack"}, headers=role_headers).status_code == 403
        assert client.post(f"/lotes/{lote_id}/recortes", json={"nota": "Hack"}, headers=role_headers).status_code == 403
        assert (
            client.post(
                f"/lotes/{lote_id}/entregas",
                json={"piedras_entregadas": 1, "quilates_entregados": 1.0, "portador_id": portador_id, "identidad_verificada": True},
                headers=role_headers,
            ).status_code
            == 403
        )
        assert client.put(f"/ordenes/{ot_id}/cerrar", json={"identidad_verificada": True}, headers=role_headers).status_code == 403
        assert (
            client.post(
                f"/piedras/{piedra_id}/estado",
                json={"estado": "Desbaste", "peso_ct": 3.0, "qr_token": piedra_qr},
                headers=role_headers,
            ).status_code
            == 403
        )
        assert client.patch(f"/piedras/{piedra_id}/plan_corte", json={"plan_corte": "X"}, headers=role_headers).status_code == 403
        assert (
            client.post(
                f"/piedras/{piedra_id}/split",
                json={"peso_madre_post_corte_ct": 2.0, "recortes": [{"peso_ct": 1.0}], "notas": "Hack", "qr_token": piedra_qr},
                headers=role_headers,
            ).status_code
            == 403
        )

    # 5. Serialización limpia (sin HTTP 500) y ocultamiento de registros_recortes para Cliente y Portador
    for role_headers in (cliente_headers, portador_headers):
        l_get = client.get(f"/lotes/{lote_id}", headers=role_headers)
        assert l_get.status_code == 200
        assert l_get.json()["registros_recortes"] is None

        ot_get = client.get(f"/ordenes/{ot_id}", headers=role_headers)
        assert ot_get.status_code == 200

        ot_list = client.get("/ordenes/", headers=role_headers)
        assert ot_list.status_code == 200


def test_rn15_admin_revert_and_direct_edit(
    client, test_db, auth_headers_admin, auth_headers_operador
):
    portador_id = _ensure_portador_bi(test_db)
    lote_res = client.post(
        "/lotes/",
        json={
            "cliente_id": 1,
            "responsable_id": 1,
            "portador_id": portador_id,
            "cantidad_piedras": 1,
            "peso_total_ct": 10.0,
            "calidad": "Fina",
        },
        headers=auth_headers_admin,
    )
    assert lote_res.status_code == 200
    p1 = lote_res.json()["piedras_generadas"][0]
    p1_id, p1_qr = p1["id"], p1["qr_token"]

    # Avanzar Ingreso -> Desbaste -> Tallado
    assert client.post(
        f"/piedras/{p1_id}/estado",
        json={"estado": "Ingreso", "peso_ct": 4.0, "longitud_mm": 5.0, "notas": "Inicial", "qr_token": p1_qr},
        headers=auth_headers_operador,
    ).status_code == 200
    assert client.post(
        f"/piedras/{p1_id}/estado",
        json={"estado": "Desbaste", "peso_ct": 3.2, "notas": "Desbaste 1", "qr_token": p1_qr},
        headers=auth_headers_operador,
    ).status_code == 200
    assert client.post(
        f"/piedras/{p1_id}/estado",
        json={"estado": "Tallado", "peso_ct": 2.5, "notas": "Tallado 1", "qr_token": p1_qr},
        headers=auth_headers_operador,
    ).status_code == 200

    # Operador no puede revertir ni editar directamente (403)
    assert client.post(
        f"/piedras/{p1_id}/revertir",
        json={"estado_destino": "Desbaste"},
        headers=auth_headers_operador,
    ).status_code == 403
    assert client.put(
        f"/piedras/{p1_id}/estado",
        json={"estado": "Tallado", "peso_ct": 2.6, "qr_token": p1_qr},
        headers=auth_headers_operador,
    ).status_code == 403

    # Admin no puede revertir al mismo estado o a uno posterior (400)
    assert client.post(
        f"/piedras/{p1_id}/revertir",
        json={"estado_destino": "Tallado"},
        headers=auth_headers_admin,
    ).status_code == 400
    assert client.post(
        f"/piedras/{p1_id}/revertir",
        json={"estado_destino": "Entregado"},
        headers=auth_headers_admin,
    ).status_code == 400

    # Admin revierte Tallado -> Desbaste
    rev_desbaste = client.post(
        f"/piedras/{p1_id}/revertir",
        json={"estado_destino": "Desbaste"},
        headers=auth_headers_admin,
    )
    assert rev_desbaste.status_code == 200
    assert rev_desbaste.json()["estado_actual"] == "Desbaste"

    hist_after_rev = client.get(f"/piedras/{p1_id}/historial", headers=auth_headers_admin).json()
    assert [h["estado_registrado"] for h in hist_after_rev] == ["Ingreso", "Desbaste"]

    # Admin edita Desbaste directamente (permite subir peso respecto al error 3.2 -> 3.5, <= Ingreso 4.0)
    assert client.put(
        f"/piedras/{p1_id}/estado",
        json={"estado": "Desbaste", "peso_ct": 4.5},
        headers=auth_headers_admin,
    ).status_code == 400

    edit_desbaste = client.put(
        f"/piedras/{p1_id}/estado",
        json={
            "estado": "Desbaste",
            "peso_ct": 3.5,
            "longitud_mm": 4.8,
            "foto_url": "/uploads/fix.webp",
            "notas": "Peso corregido",
        },
        headers=auth_headers_admin,
    )
    assert edit_desbaste.status_code == 200
    assert edit_desbaste.json()["peso_ct"] == 3.5
    assert edit_desbaste.json()["longitud_mm"] == 4.8
    assert edit_desbaste.json()["foto_url"] == "/uploads/fix.webp"
    assert edit_desbaste.json()["notas"] == "Peso corregido"

    hist_after_edit = client.get(f"/piedras/{p1_id}/historial", headers=auth_headers_admin).json()
    assert [h["estado_registrado"] for h in hist_after_edit] == ["Ingreso", "Desbaste"]

    # Admin revierte Desbaste -> Ingreso y recalibra peso inicial (4.0 -> 5.5, <= lote 10.0)
    rev_ingreso = client.post(
        f"/piedras/{p1_id}/revertir",
        json={"estado_destino": "Ingreso"},
        headers=auth_headers_admin,
    )
    assert rev_ingreso.status_code == 200
    assert rev_ingreso.json()["estado_actual"] == "Ingreso"

    # RN-01 sigue aplicando (11.0 > 10.0)
    assert client.put(
        f"/piedras/{p1_id}/estado",
        json={"estado": "Ingreso", "peso_ct": 11.0},
        headers=auth_headers_admin,
    ).status_code == 400

    edit_ingreso = client.put(
        f"/piedras/{p1_id}/estado",
        json={"estado": "Ingreso", "peso_ct": 5.5, "notas": "Ingreso corregido"},
        headers=auth_headers_admin,
    )
    assert edit_ingreso.status_code == 200
    assert edit_ingreso.json()["peso_ct"] == 5.5

    # Bloqueo estricto en Entregado (403)
    assert client.post(
        f"/piedras/{p1_id}/estado",
        json={"estado": "Entregado", "peso_ct": 5.0},
        headers=auth_headers_admin,
    ).status_code == 200
    assert client.post(
        f"/piedras/{p1_id}/revertir",
        json={"estado_destino": "Ingreso"},
        headers=auth_headers_admin,
    ).status_code == 403
    assert client.put(
        f"/piedras/{p1_id}/estado",
        json={"estado": "Entregado", "peso_ct": 4.9},
        headers=auth_headers_admin,
    ).status_code == 403


def test_rn02_peso_tratamiento_tolerancia_10_porciento(
    client, test_db, auth_headers_admin, auth_headers_operador
):
    port_id = _ensure_portador_bi(test_db)
    lote_res = client.post(
        "/lotes/",
        json={
            "cliente_id": 1,
            "responsable_id": 1,
            "portador_id": port_id,
            "cantidad_piedras": 1,
            "peso_total_ct": 20.0,
            "tipo_piedra": "Esmeralda",
            "calidad": "Fina",
        },
        headers=auth_headers_admin,
    )
    assert lote_res.status_code == 200
    lote_id = lote_res.json()["id"]

    qr_res = client.get(f"/lotes/{lote_id}/piedras-qr", headers=auth_headers_admin)
    assert qr_res.status_code == 200
    p1_id = qr_res.json()[0]["id"]
    p1_qr = qr_res.json()[0]["qr_token"]

    # Ingreso: 10.0 ct
    assert client.post(
        f"/piedras/{p1_id}/estado",
        json={"estado": "Ingreso", "peso_ct": 10.0, "qr_token": p1_qr},
        headers=auth_headers_operador,
    ).status_code == 200

    # Sin tratamiento: cualquier aumento > 0% debe rechazarse (RN-02)
    assert client.post(
        f"/piedras/{p1_id}/estado",
        json={
            "estado": "Desbaste",
            "peso_ct": 10.5,
            "requiere_tratamiento": False,
            "qr_token": p1_qr,
        },
        headers=auth_headers_operador,
    ).status_code == 400

    # Con tratamiento: hasta +10% (10.0 * 1.10 = 11.0 ct) permitido; deduplica tipos y fotos
    res_desb = client.post(
        f"/piedras/{p1_id}/estado",
        json={
            "estado": "Desbaste",
            "peso_ct": 11.0,
            "requiere_tratamiento": True,
            "tipos_tratamiento": [
                "Aceite/Resina no endurecida",
                "Aceite/Resina no endurecida",
                "Resina endurecida",
            ],
            "notas_tratamiento": "Aceite inicial",
            "fotos_tratamiento_urls": ["/uploads/trat1.webp", "/uploads/trat1.webp"],
            "qr_token": p1_qr,
        },
        headers=auth_headers_operador,
    )
    assert res_desb.status_code == 200
    body_desb = res_desb.json()
    assert body_desb["requiere_tratamiento"] is True
    assert body_desb["tipos_tratamiento"] == ["Aceite/Resina no endurecida", "Resina endurecida"]
    assert body_desb["fotos_tratamiento_urls"] == ["/uploads/trat1.webp"]

    # Al avanzar a Tallado sin enviar requiere_tratamiento, hereda True y tipos_tratamiento
    # Rechaza > +10% respecto al peso anterior (11.0 * 1.10 = 12.1 ct)
    assert client.post(
        f"/piedras/{p1_id}/estado",
        json={
            "estado": "Tallado",
            "peso_ct": 12.11,
            "qr_token": p1_qr,
        },
        headers=auth_headers_operador,
    ).status_code == 400

    # Rechaza peso_post_tratamiento_ct > +10%
    assert client.post(
        f"/piedras/{p1_id}/estado",
        json={
            "estado": "Tallado",
            "peso_ct": 11.0,
            "peso_post_tratamiento_ct": 12.15,
            "qr_token": p1_qr,
        },
        headers=auth_headers_operador,
    ).status_code == 400

    # Acepta peso_post_tratamiento_ct dentro de +10% (12.1 ct) y hereda tratamiento
    res_tall = client.post(
        f"/piedras/{p1_id}/estado",
        json={
            "estado": "Tallado",
            "peso_ct": 11.0,
            "peso_post_tratamiento_ct": 12.1,
            "qr_token": p1_qr,
        },
        headers=auth_headers_operador,
    )
    assert res_tall.status_code == 200
    body_tall = res_tall.json()
    assert body_tall["requiere_tratamiento"] is True
    assert body_tall["tipos_tratamiento"] == ["Aceite/Resina no endurecida", "Resina endurecida"]
    assert body_tall["peso_post_tratamiento_ct"] == 12.1

    # Admin PUT /piedras/{id}/estado también respeta tolerancia +10%
    assert client.put(
        f"/piedras/{p1_id}/estado",
        json={
            "estado": "Tallado",
            "peso_ct": 11.0,
            "peso_post_tratamiento_ct": 12.2,
            "requiere_tratamiento": True,
        },
        headers=auth_headers_admin,
    ).status_code == 400

    res_put = client.put(
        f"/piedras/{p1_id}/estado",
        json={
            "estado": "Tallado",
            "peso_ct": 11.0,
            "peso_post_tratamiento_ct": 12.05,
            "requiere_tratamiento": True,
            "notas_tratamiento": "Ajuste post-tratamiento",
        },
        headers=auth_headers_admin,
    )
    assert res_put.status_code == 200
    assert res_put.json()["peso_post_tratamiento_ct"] == 12.05




