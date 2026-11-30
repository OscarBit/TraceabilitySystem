# ADR-005: Control de Campos por Rol y Blindaje de Invariantes en Backend

- **Estado**: Aceptado
- **Fecha**: 2026-11-30

## Contexto

Los guardias de ruta o visibilidad de campos en el frontend React son únicamente mejoras de experiencia de usuario (UX) y pueden ser evadidos mediante peticiones HTTP directas. Campos sensibles como tarifas (`valor_por_quilate`, `total_facturar`), fechas contables, anulación de lotes/OTs, edición de actores y estadísticas globales deben protegerse estrictamente en el servidor.

## Decisión

1. **Autorización estricta en backend (RBAC)**:
   - Solo `Administrador` puede: registrar usuarios (`POST /auth/register`), consultar estadísticas (`GET /dashboard/stats`), editar actores (`PUT /personas/{id}`), editar/anular lotes (`PUT /lotes/{id}`, `POST /lotes/{id}/anular`), editar/anular OTs (`PUT /ordenes/{id}`, `POST /ordenes/{id}/anular`), editar facturación (`PATCH /ordenes/{id}/facturacion`) y asignar `valor_por_quilate` o `fecha_facturacion` durante `PUT /ordenes/{id}/cerrar`.
   - Cualquier intento de un rol no autorizado recibe HTTP `403 Forbidden`.
2. **Validación de invariantes en esquemas y routers**:
   - Schemas Pydantic (`OrdenTrabajoCerrar`, `PersonaCreate`, `LoteCreate`) aplican validaciones declarativas (`ge=0`, `gt=0`, `@model_validator`) antes de tocar la base de datos.
   - Los routers validan estado actual (`Abierta` vs `Entregada` vs `Anulada`), motivos obligatorios de anulación (`RN-09`) y recálculo automático de totales (`recalculate_orden_totals`).

## Consecuencias

- **Positivas**: Ningún cliente HTTP o agente de frontend puede alterar tarifas, saltar anulaciones o violar invariantes de negocio mediante manipulación de payloads.
- **Negativas / Trade-offs**: Requiere mantener sincronizados los contratos Pydantic y los formularios del frontend para evitar errores `403`/`422` inesperados en la interfaz.

## Referencias

- [`backend/app/schemas/base.py`](../../backend/app/schemas/base.py)
- [`backend/app/routers/ordenes.py`](../../backend/app/routers/ordenes.py)
- [`backend/app/routers/lotes.py`](../../backend/app/routers/lotes.py)
- [`backend/app/routers/personas.py`](../../backend/app/routers/personas.py)
- [`backend/app/routers/dashboard.py`](../../backend/app/routers/dashboard.py)
