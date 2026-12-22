# ADR-001: Stack Tecnológico, Persistencia SQLite y Procesamiento de Imágenes WebP

- **Estado**: Aceptado
- **Fecha**: 2026-11-30

## Contexto

Tracker System requiere operar de forma autónoma, ligera y resiliente en entornos de taller/oficina esmeraldera con despliegue mediante Docker Compose, minimizando dependencias externas de infraestructura y el consumo de almacenamiento para evidencias fotográficas de piedras.

## Decisión

1. **Backend**: Python 3.12+ con **FastAPI**, validación estricta mediante **Pydantic** y ORM **SQLAlchemy**.
2. **Persistencia**: **SQLite** (`sqlite:///./tracker.db` por defecto, configurable vía `DATABASE_URL`) respaldado por volumen persistente Docker (`app_tracker-data`) y migraciones no destructivas al arranque (`run_non_destructive_migrations`).
3. **Frontend**: **React 19** + **Vite** + **Tailwind CSS v4** + **Zustand** + **React Router DOM**, servido detrás de proxy inverso (Nginx/Caddy).
4. **Imágenes**: Endpoint `POST /upload/image` convierte cualquier imagen subida (incluyendo formatos móviles `.HEIC` / `.HEIF` mediante `pillow-heif`) a formato **WebP** (calidad `80`, orientación EXIF normalizada, ancho máximo `1024px` con `Image.Resampling.LANCZOS`) usando **Pillow**, almacenándola en el volumen persistente `app_tracker-uploads` (`/uploads/{uuid}.webp`).

## Consecuencias

- **Positivas**: Cero latencia de red hacia motor de BD externo, respaldo simple de un único archivo SQLite, reducción significativa del peso de imágenes en disco gracias a WebP.
- **Negativas / Trade-offs**: SQLite limita la concurrencia de escritura simultánea bajo alta carga; una eventual migración a PostgreSQL está facilitada por el uso de SQLAlchemy ORM (evitando SQL crudo).
- **Restricción operativa**: Los volúmenes `app_tracker-data` y `app_tracker-uploads` nunca deben eliminarse ni recrearse destructivamente.

## Referencias

- [`backend/app/database.py`](../../backend/app/database.py)
- [`backend/app/main.py`](../../backend/app/main.py)
- [`backend/requirements.txt`](../../backend/requirements.txt)
