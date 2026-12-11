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
