import os
from fastapi import FastAPI, HTTPException, Depends
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv

load_dotenv()

app = FastAPI(title="Tracker API", description="Sistema de Trazabilidad de Inventario")

# Configurar CORS para permitir solicitudes del frontend (React)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["*"],
)


from app.routers import personas, lotes, piedras, dashboard, auth, procesos, ubicaciones, ordenes, tratamientos, system
from app.migrations import run_non_destructive_migrations
from app.database import engine

run_non_destructive_migrations(engine)
from app.auth import get_current_user
from app.models import RolPersona
from fastapi.staticfiles import StaticFiles
from fastapi import UploadFile, File
import uuid
import os
from PIL import Image, ImageOps, UnidentifiedImageError
from pillow_heif import register_heif_opener
import io

register_heif_opener()

# Mount uploads directory
os.makedirs("uploads", exist_ok=True)
app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")

app.include_router(auth.router)
app.include_router(personas.router, dependencies=[Depends(get_current_user)])
app.include_router(lotes.router)
app.include_router(piedras.router)
app.include_router(procesos.router, dependencies=[Depends(get_current_user)])
app.include_router(dashboard.router, dependencies=[Depends(get_current_user)])
app.include_router(ubicaciones.router, dependencies=[Depends(get_current_user)])
app.include_router(ordenes.router, dependencies=[Depends(get_current_user)])
app.include_router(tratamientos.router, dependencies=[Depends(get_current_user)])
app.include_router(system.router, dependencies=[Depends(get_current_user)])

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
HEIF_EXTENSIONS = (".heic", ".heif")
GENERIC_BINARY_MIMES = ("", "application/octet-stream", "binary/octet-stream")


def _is_allowed_image_upload(content_type: str | None, filename: str | None) -> bool:
    normalized_type = (content_type or "").strip().lower()
    if normalized_type.startswith("image/"):
        return True
    normalized_name = (filename or "").strip().lower()
    if normalized_type in GENERIC_BINARY_MIMES and normalized_name.endswith(HEIF_EXTENSIONS):
        return True
    return False


@app.post("/upload/image")
async def upload_image(
    file: UploadFile = File(...),
    current_user=Depends(get_current_user),
):
    if current_user.rol not in (RolPersona.Administrador, RolPersona.Operador, RolPersona.Tallador):
        raise HTTPException(status_code=403, detail="No tienes permisos para subir imágenes")

    if not _is_allowed_image_upload(file.content_type, file.filename):
        raise HTTPException(status_code=400, detail="El archivo debe ser una imagen válida")

    contents = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(contents) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="La imagen supera el límite máximo permitido de 10 MB")

    unique_filename = f"{uuid.uuid4()}.webp"
    file_path = f"uploads/{unique_filename}"

    try:
        with Image.open(io.BytesIO(contents)) as img:
            img.load()
            img = ImageOps.exif_transpose(img)
            if img.width > 1024:
                ratio = 1024.0 / img.width
                new_height = int(img.height * ratio)
                img = img.resize((1024, new_height), Image.Resampling.LANCZOS)

            if img.mode != "RGB":
                img = img.convert("RGB")

            img.save(file_path, "WEBP", quality=80)
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        raise HTTPException(status_code=400, detail="El archivo de imagen está corrupto o no es compatible")

    return {"url": f"/uploads/{unique_filename}"}

@app.get("/")
def read_root():
    return {"message": "Tracker API funcionando."}
