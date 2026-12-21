# Matriz de Control de Acceso a Campos por Rol (`ENTITY_FIELD_ACCESS`)

> **Fuente de verdad viva:** [`backend/app/config/entity_field_access.yaml`](../backend/app/config/entity_field_access.yaml)  
> **Verificación automática:** `pytest tests/test_business_invariants.py` (Drift Check entre `models.py`, `schemas/base.py` y el YAML).

## Convenciones
- `rw`: Lectura y escritura permitida.
- `r`: Solo lectura permitida.
- `none`: Campo oculto en respuestas API (serializado como `None` o excluido) y sin permiso de escritura.

## Campos `never_expose` (Prohibidos para TODOS los roles)
| Entidad | Campo | Motivo |
| :--- | :--- | :--- |
| `Persona` | `password_hash` | Hash de contraseña (bcrypt). |
| `Persona` | `totp_secret` | Secreto TOTP 2FA del Administrador. |
| `Persona` | `two_factor_code` | Código temporal 2FA. |

---

## Reglas Críticas del Negocio Esmeraldero
1. **`Operador` vs. Portador / Finanzas / Cliente:**
   - **SÍ puede leer** `portador_nombre`, `portador_cedula`, `responsable_entrega_nombre` y `responsable_entrega_cedula` para verificar la cédula física del autorizado al entregar la mercancía.
   - **NO puede leer** campos financieros (`valor_por_quilate`, `total_facturar`, `fecha_facturacion`), regulatorios (`rucom`) ni PII sensible del cliente (`cliente_cedula`, `cliente_email`, `cliente_tipo_documento`).
2. **`Tallador` vs. Cliente / Finanzas:**
   - **NO puede leer** datos del cliente (`cliente_id`, `cliente_nombre`, `cliente_tipo_documento`, `cliente_cedula`, `cliente_email`), datos de portadores ni campos financieros/RUCOM.
   - **SÍ puede leer** medidas físicas, `plan_corte`, `proceso_id`, `calidad`, `tipo_piedra` y notas técnicas.

---

## 1. `Persona`
| Campo | Administrador | Operador | Tallador | Cliente | Portador |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `id` | `rw` | `r` | `r` | `r` | `r` |
| `nombre` | `rw` | `r` | `r` | `r` | `r` |
| `rol` | `rw` | `r` | `r` | `r` | `r` |
| `username` | `rw` | `none` | `none` | `none` | `none` |
| `email` | `rw` | `none` | `none` | `r` | `none` |
| `tipo_documento` | `rw` | `r` | `none` | `r` | `r` |
| `cedula` | `rw` | `r` | `none` | `none` | `r` |
| `telefono` | `rw` | `r` | `none` | `none` | `r` |
| `password_hash` | `none` | `none` | `none` | `none` | `none` |
| `two_factor_code` | `none` | `none` | `none` | `none` | `none` |
| `totp_secret` | `none` | `none` | `none` | `none` | `none` |

## 2. `OrdenTrabajo`
| Campo | Administrador | Operador | Tallador | Cliente | Portador |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `id` | `rw` | `r` | `r` | `r` | `r` |
| `lote_id` | `r` | `r` | `r` | `r` | `r` |
| `lotes` | `r` | `r` | `r` | `r` | `r` |
| `cliente_id` | `rw` | `r` | `none` | `r` | `none` |
| `responsable_recepcion_id` | `rw` | `r` | `r` | `none` | `none` |
| `estado` | `rw` | `r` | `r` | `r` | `r` |
| `rucom` | `rw` | `none` | `none` | `r` | `none` |
| `responsable_entrega_id` | `rw` | `rw` | `none` | `r` | `r` |
| `quilates_recibidos` | `rw` | `r` | `r` | `r` | `r` |
| `piedras_recibidas` | `rw` | `r` | `r` | `r` | `r` |
| `quilates_entregados` | `rw` | `rw` | `r` | `r` | `r` |
| `piedras_entregadas` | `rw` | `rw` | `r` | `r` | `r` |
| `piedras_aceite_resina_no_endurecida` | `rw` | `rw` | `r` | `r` | `none` |
| `quilates_aceite_resina_no_endurecida` | `rw` | `rw` | `r` | `r` | `none` |
| `piedras_resina_endurecida` | `rw` | `rw` | `r` | `r` | `none` |
| `quilates_resina_endurecida` | `rw` | `rw` | `r` | `r` | `none` |
| `piedras_sin_especificar` | `rw` | `rw` | `r` | `r` | `none` |
| `quilates_sin_especificar` | `rw` | `rw` | `r` | `r` | `none` |
| `piedras_sin_tratamiento` | `rw` | `rw` | `r` | `r` | `none` |
| `quilates_sin_tratamiento` | `rw` | `rw` | `r` | `r` | `none` |
| `valor_por_quilate` | `rw` | `none` | `none` | `r` | `none` |
| `total_facturar` | `rw` | `none` | `none` | `r` | `none` |
| `fecha_recepcion` | `rw` | `r` | `r` | `r` | `r` |
| `fecha_entrega` | `rw` | `rw` | `r` | `r` | `r` |
| `fecha_facturacion` | `rw` | `none` | `none` | `r` | `none` |
| `notas_recepcion` | `rw` | `r` | `r` | `r` | `none` |
| `nota_proceso` | `rw` | `rw` | `r` | `r` | `none` |
| `nota_figuras` | `rw` | `rw` | `r` | `r` | `none` |
| `tipo_piedra` | `r` | `r` | `r` | `r` | `r` |
| `calidad` | `r` | `r` | `r` | `r` | `r` |
| `cliente_nombre` | `r` | `r` | `none` | `r` | `none` |
| `cliente_tipo_documento` | `r` | `none` | `none` | `r` | `none` |
| `cliente_cedula` | `r` | `none` | `none` | `none` | `none` |
| `cliente_email` | `r` | `none` | `none` | `none` | `none` |
| `responsable_recepcion_nombre` | `r` | `r` | `r` | `none` | `none` |
| `responsable_entrega_nombre` | `r` | `r` | `none` | `r` | `r` |
| `responsable_entrega_cedula` | `r` | `r` | `none` | `none` | `r` |

## 3. `Lote`
| Campo | Administrador | Operador | Tallador | Cliente | Portador |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `id` | `rw` | `r` | `r` | `r` | `r` |
| `orden_trabajo_id` | `rw` | `r` | `r` | `r` | `r` |
| `cliente_id` | `rw` | `r` | `none` | `r` | `none` |
| `cantidad_piedras` | `rw` | `r` | `r` | `r` | `r` |
| `peso_total_ct` | `rw` | `r` | `r` | `r` | `r` |
| `tipo_piedra` | `rw` | `r` | `r` | `r` | `r` |
| `calidad` | `rw` | `r` | `r` | `r` | `r` |
| `modo_conteo` | `rw` | `r` | `r` | `r` | `r` |
| `peso_piedra_muestra_ct` | `rw` | `r` | `r` | `r` | `none` |
| `estado_granel` | `rw` | `r` | `rw` | `r` | `r` |
| `responsable_id` | `rw` | `r` | `r` | `none` | `none` |
| `responsable_nombre` | `r` | `r` | `r` | `none` | `none` |
| `cliente_nombre` | `r` | `r` | `none` | `r` | `none` |
| `portador_id` | `rw` | `r` | `none` | `r` | `r` |
| `portador_nombre` | `r` | `r` | `none` | `r` | `r` |
| `portador_cedula` | `r` | `r` | `none` | `none` | `r` |
| `fecha_registro` | `rw` | `r` | `r` | `r` | `r` |
| `orden_fecha_recepcion` | `r` | `r` | `r` | `r` | `r` |
| `qr_token` | `rw` | `r` | `r` | `none` | `none` |
| `is_active` | `rw` | `r` | `r` | `r` | `r` |
| `motivo_anulacion` | `rw` | `r` | `r` | `r` | `none` |
| `valor_por_quilate` | `rw` | `none` | `none` | `r` | `none` |
| `quilates_entregados` | `rw` | `rw` | `r` | `r` | `r` |
| `piedras_entregadas` | `rw` | `rw` | `r` | `r` | `r` |
| `total_facturar` | `rw` | `none` | `none` | `r` | `none` |
| `foto_url` | `rw` | `rw` | `rw` | `r` | `r` |
| `motivo_discrepancia` | `rw` | `rw` | `r` | `r` | `none` |
| `fecha_entrega` | `rw` | `rw` | `r` | `r` | `r` |
| `ultima_nota` | `r` | `r` | `r` | `r` | `r` |
| `notas` | `r` | `r` | `r` | `r` | `none` |
| `entregas` | `r` | `r` | `r` | `r` | `r` |
| `piedras` | `r` | `r` | `r` | `r` | `none` |
| `piedras_generadas` | `r` | `r` | `r` | `none` | `none` |
| `aprovechamiento_recortes` | `rw` | `rw` | `rw` | `r` | `r` |
| `piedras_recortes` | `rw` | `rw` | `rw` | `r` | `r` |
| `fecha_programada_desbaste` | `rw` | `rw` | `r` | `r` | `none` |
| `fecha_aprobacion_talla` | `rw` | `rw` | `r` | `r` | `none` |
| `aprobacion_talla_medio` | `rw` | `rw` | `r` | `r` | `none` |
| `registros_recortes` | `r` | `r` | `r` | `none` | `none` |

## 4. `Piedra`
| Campo | Administrador | Operador | Tallador | Cliente | Portador |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `id` | `rw` | `r` | `r` | `r` | `none` |
| `lote_id` | `rw` | `r` | `r` | `r` | `none` |
| `piedra_padre_id` | `rw` | `r` | `r` | `r` | `none` |
| `estado_actual` | `rw` | `rw` | `rw` | `r` | `none` |
| `qr_token` | `rw` | `r` | `r` | `none` | `none` |
| `peso_ct` | `rw` | `rw` | `rw` | `r` | `none` |
| `tallador_id` | `rw` | `rw` | `rw` | `none` | `none` |
| `plan_corte` | `rw` | `rw` | `rw` | `r` | `none` |
| `proceso_id` | `rw` | `rw` | `rw` | `r` | `none` |
| `recortes` | `r` | `r` | `r` | `r` | `none` |
| `lote_estado` | `r` | `r` | `r` | `r` | `none` |
| `lote_is_active` | `r` | `r` | `r` | `r` | `none` |

## 5. `HistorialEstadoPiedra`
| Campo | Administrador | Operador | Tallador | Cliente | Portador |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `id` | `rw` | `r` | `r` | `r` | `none` |
| `piedra_id` | `rw` | `r` | `r` | `r` | `none` |
| `estado_registrado` | `rw` | `rw` | `r` | `r` | `none` |
| `peso_ct` | `rw` | `rw` | `r` | `r` | `none` |
| `longitud_mm` | `rw` | `rw` | `r` | `r` | `none` |
| `ancho_mm` | `rw` | `rw` | `r` | `r` | `none` |
| `profundo_mm` | `rw` | `rw` | `r` | `r` | `none` |
| `plan_corte` | `rw` | `rw` | `rw` | `r` | `none` |
| `proceso_id` | `rw` | `rw` | `r` | `r` | `none` |
| `ubicacion_id` | `rw` | `rw` | `r` | `none` | `none` |
| `tallador_id` | `rw` | `rw` | `r` | `none` | `none` |
| `foto_url` | `rw` | `rw` | `r` | `r` | `none` |
| `fotos_urls` | `rw` | `rw` | `rw` | `r` | `none` |
| `notas` | `rw` | `rw` | `r` | `r` | `none` |
| `requiere_tratamiento` | `rw` | `rw` | `rw` | `r` | `none` |
| `tipos_tratamiento` | `rw` | `rw` | `rw` | `r` | `none` |
| `peso_post_tratamiento_ct` | `rw` | `rw` | `rw` | `r` | `none` |
| `notas_tratamiento` | `rw` | `rw` | `rw` | `r` | `none` |
| `fotos_tratamiento_urls` | `rw` | `rw` | `rw` | `r` | `none` |
| `fecha_actualizacion` | `rw` | `rw` | `r` | `r` | `none` |

## 6. `Proceso` y `Ubicacion`
| Entidad | Campo | Administrador | Operador | Tallador | Cliente | Portador |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| `Proceso` | `id`, `nombre`, `descripcion` | `rw` | `r` | `r` | `r` | `none` |
| `Ubicacion` | `id`, `nombre` | `rw` | `r` | `r` | `r` | `none` |

## 7. `EntregaLote`
| Campo | Administrador | Operador | Tallador | Cliente | Portador |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `id` | `rw` | `r` | `r` | `r` | `r` |
| `lote_id` | `rw` | `r` | `r` | `r` | `r` |
| `portador_id` | `rw` | `rw` | `none` | `r` | `r` |
| `portador_nombre` | `r` | `r` | `none` | `r` | `r` |
| `portador_cedula` | `r` | `r` | `none` | `none` | `r` |
| `responsable_entrega_id` | `rw` | `r` | `r` | `none` | `none` |
| `responsable_entrega_nombre` | `r` | `r` | `r` | `none` | `none` |
| `piedras_entregadas` | `rw` | `rw` | `r` | `r` | `r` |
| `quilates_entregados` | `rw` | `rw` | `r` | `r` | `r` |
| `foto_url` | `rw` | `rw` | `r` | `r` | `r` |
| `notas` | `rw` | `rw` | `r` | `r` | `r` |
| `identidad_verificada` | `rw` | `rw` | `r` | `r` | `r` |
| `fecha_entrega` | `rw` | `r` | `r` | `r` | `r` |

## 8. `NotaLote`
| Campo | Administrador | Operador | Tallador | Cliente | Portador |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `id` | `rw` | `r` | `r` | `r` | `none` |
| `lote_id` | `rw` | `r` | `r` | `r` | `none` |
| `autor_id` | `rw` | `r` | `r` | `none` | `none` |
| `autor_nombre` | `r` | `r` | `r` | `none` | `none` |
| `entrega_id` | `rw` | `r` | `r` | `r` | `none` |
| `contenido` | `rw` | `rw` | `rw` | `r` | `none` |
| `fecha_creacion` | `rw` | `r` | `r` | `r` | `none` |
| `fecha_actualizacion` | `rw` | `rw` | `rw` | `r` | `none` |

## 9. `RegistroRecorteLote`
| Campo | Administrador | Operador | Tallador | Cliente | Portador |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `id` | `rw` | `r` | `r` | `none` | `none` |
| `lote_id` | `rw` | `r` | `r` | `none` | `none` |
| `piedra_madre_id` | `rw` | `r` | `r` | `none` | `none` |
| `entrega_id` | `rw` | `r` | `r` | `none` | `none` |
| `autor_id` | `rw` | `r` | `r` | `none` | `none` |
| `autor_nombre` | `r` | `r` | `r` | `none` | `none` |
| `cantidad_recortes` | `rw` | `rw` | `rw` | `none` | `none` |
| `peso_recortes_ct` | `rw` | `rw` | `rw` | `none` | `none` |
| `nota` | `rw` | `rw` | `rw` | `none` | `none` |
| `foto_url` | `rw` | `rw` | `rw` | `none` | `none` |
| `fecha_registro` | `rw` | `r` | `r` | `none` | `none` |
