import io
import os
from PIL import Image
from app.auth import create_access_token


def _admin_headers():
    token = create_access_token(data={"sub": "adminuser", "rol": "Administrador", "id": 2})
    return {"Authorization": f"Bearer {token}"}


def test_upload_image_applies_exif_transpose(client, tmp_path):
    """Las fotos verticales con orientación EXIF 6 deben rotarse correctamente al guardar WebP."""
    img = Image.new("RGB", (200, 100), color="emerald" if False else "green")
    exif = img.getexif()
    exif[274] = 6  # Orientation: 90 CW (displays as 100x200 portrait)

    buf = io.BytesIO()
    img.save(buf, format="JPEG", exif=exif.tobytes())
    buf.seek(0)

    res = client.post(
        "/upload/image",
        files={"file": ("portrait.jpg", buf, "image/jpeg")},
        headers=_admin_headers(),
    )
    assert res.status_code == 200
    url = res.json()["url"]
    assert url.startswith("/uploads/") and url.endswith(".webp")

    saved_path = url.lstrip("/")
    try:
        with Image.open(saved_path) as saved:
            assert saved.height > saved.width, f"Expected portrait after EXIF transpose, got {saved.size}"
    finally:
        if os.path.exists(saved_path):
            os.remove(saved_path)


def test_upload_image_rejects_invalid_file(client):
    res = client.post(
        "/upload/image",
        files={"file": ("bad.jpg", io.BytesIO(b"not-an-image"), "image/jpeg")},
        headers=_admin_headers(),
    )
    assert res.status_code == 400


def test_upload_image_rejects_oversized_file(client):
    oversized = io.BytesIO(b"0" * (10 * 1024 * 1024 + 10))
    res = client.post(
        "/upload/image",
        files={"file": ("huge.jpg", oversized, "image/jpeg")},
        headers=_admin_headers(),
    )
    assert res.status_code == 413


def _build_heic_bytes(width=240, height=120, orientation=None):
    import pillow_heif

    pillow_heif.register_heif_opener()
    img = Image.new("RGB", (width, height), color="green")
    save_kwargs = {"format": "HEIF", "quality": 80}
    if orientation is not None:
        exif = img.getexif()
        exif[274] = orientation
        save_kwargs["exif"] = exif.tobytes()

    buf = io.BytesIO()
    img.save(buf, **save_kwargs)
    buf.seek(0)
    return buf


def test_upload_heic_image_converts_to_webp_and_applies_exif(client):
    """Fotos .HEIC de iPhone (con rotación EXIF 6) deben convertirse a WebP vertical."""
    buf = _build_heic_bytes(width=240, height=120, orientation=6)

    res = client.post(
        "/upload/image",
        files={"file": ("IMG_4821.HEIC", buf, "image/heic")},
        headers=_admin_headers(),
    )
    assert res.status_code == 200, res.text
    url = res.json()["url"]
    assert url.startswith("/uploads/") and url.endswith(".webp")

    saved_path = url.lstrip("/")
    try:
        with Image.open(saved_path) as saved:
            assert saved.format == "WEBP"
            assert saved.height > saved.width, f"Expected portrait after EXIF transpose, got {saved.size}"
    finally:
        if os.path.exists(saved_path):
            os.remove(saved_path)


def test_upload_heic_with_octet_stream_mime_succeeds(client):
    """En Windows/Chrome los .HEIC suelen llegar con application/octet-stream."""
    buf = _build_heic_bytes(width=180, height=140)

    res = client.post(
        "/upload/image",
        files={"file": ("foto_iphone.heic", buf, "application/octet-stream")},
        headers=_admin_headers(),
    )
    assert res.status_code == 200, res.text
    url = res.json()["url"]
    saved_path = url.lstrip("/")
    try:
        assert os.path.exists(saved_path)
    finally:
        if os.path.exists(saved_path):
            os.remove(saved_path)


def test_upload_fake_heic_with_octet_stream_is_rejected(client):
    """Un archivo corrupto o no-imagen renombrado a .heic debe ser rechazado con HTTP 400."""
    res = client.post(
        "/upload/image",
        files={"file": ("fake.heic", io.BytesIO(b"MZ-not-a-real-heic-payload"), "application/octet-stream")},
        headers=_admin_headers(),
    )
    assert res.status_code == 400


def test_upload_non_image_extension_with_octet_stream_is_rejected(client):
    """Archivos con extensión no permitida y application/octet-stream deben rechazarse antes de abrir."""
    res = client.post(
        "/upload/image",
        files={"file": ("payload.exe", io.BytesIO(b"MZ-binary"), "application/octet-stream")},
        headers=_admin_headers(),
    )
    assert res.status_code == 400
