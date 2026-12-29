import os
from unittest.mock import patch


def test_system_lan_info_requires_auth(client):
    """Unauthenticated callers must not access internal network info."""
    resp = client.get("/system/lan-info")
    assert resp.status_code == 401


def test_system_lan_info_returns_detected_lan_ip(client, auth_headers_admin):
    """Authenticated users receive the detected private LAN IPv4 address."""
    with patch.dict(os.environ, {}, clear=False):
        os.environ.pop("LAN_HOST_IP", None)
        with patch("app.routers.system._detect_lan_ip", return_value="192.168.1.42"):
            resp = client.get("/system/lan-info", headers=auth_headers_admin)
    assert resp.status_code == 200
    data = resp.json()
    assert data["lan_ip"] == "192.168.1.42"
    assert data["is_private"] is True


def test_system_lan_info_respects_env_override(client, auth_headers_admin):
    """LAN_HOST_IP env var overrides auto-detection (essential for Docker)."""
    with patch.dict(os.environ, {"LAN_HOST_IP": "192.168.10.25"}):
        resp = client.get("/system/lan-info", headers=auth_headers_admin)
    assert resp.status_code == 200
    data = resp.json()
    assert data["lan_ip"] == "192.168.10.25"
    assert data["is_private"] is True
