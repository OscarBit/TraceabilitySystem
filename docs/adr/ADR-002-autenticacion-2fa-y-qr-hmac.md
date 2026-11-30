# ADR-002: Autenticación JWT, 2FA TOTP para Administrador y Tokens QR HMAC-SHA256

- **Estado**: Aceptado
- **Fecha**: 2026-11-30

## Contexto

El sistema maneja inventario de alto valor (esmeraldas) con dos perfiles operativos principales: `Administrador` (acceso total, dashboard, usuarios, anulaciones, facturación) y `Operador` (registro de trazabilidad en planta). Se requiere evitar tanto el acceso administrativo no autorizado como la falsificación o enumeración de IDs de piedras (`TRZ-YYYY-NNN-XXX`) por operadores.

## Decisión

1. **Autenticación JWT**: Emisión de tokens `HS256` (`PyJWT`) con claims obligatorios `exp` y `sub`, validados por `get_current_user` y expiración de `ACCESS_TOKEN_EXPIRE_MINUTES = 1440` (24 horas). Las contraseñas se almacenan con `bcrypt`. En `ENVIRONMENT=production`, `JWT_SECRET_KEY` no puede usar el valor por defecto de desarrollo.
2. **2FA TOTP obligatorio para `Administrador`**: Implementado en `POST /auth/token` con `pyotp`:
   - Si el administrador no tiene `totp_secret`, se genera con `pyotp.random_base32()`, se persiste y se responde HTTP `403` con `detail="2FA_SETUP_REQUIRED"` y header `X-Provisioning-URI`.
   - En inicios posteriores sin código, responde `403` (`2FA_REQUIRED`); con código inválido, `401`. El `totp_secret` es permanente.
3. **Tokens QR anti-enumeración para `Operador`**: Al crear lotes (`Fina`) y piedras, `generate_qr_token(id)` calcula un **HMAC-SHA256** sobre el identificador usando `SECRET_KEY`. Los endpoints `POST /piedras/{id}/estado` y `GET /piedras/{id}/historial` exigen al `Operador` presentar dicho token y lo verifican en tiempo constante con `hmac.compare_digest`.

## Consecuencias

- **Positivas**: Protege operaciones críticas con segundo factor estándar (compatible con Google Authenticator/Authy) y garantiza que un `Operador` solo pueda consultar o actualizar piedras cuyo QR físico haya escaneado.
- **Negativas / Trade-offs**: La rotación de `SECRET_KEY` invalidaría los QRs físicos ya impresos; requiere gestión cuidadosa de secretos en producción.

## Referencias

- [`backend/app/auth.py`](../../backend/app/auth.py)
- [`backend/app/routers/auth.py`](../../backend/app/routers/auth.py)
- [`backend/app/utils/security.py`](../../backend/app/utils/security.py)
- [`backend/app/routers/piedras.py`](../../backend/app/routers/piedras.py)
