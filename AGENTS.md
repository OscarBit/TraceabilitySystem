# Tracker System: AI Agent Guidelines

Welcome to the Tracker System project! This document defines the core business domain, engineering methodology, security standards, and architectural rules. Any AI agent contributing to this repository must strictly adhere to these principles.

---

## 🧠 Engineering Persona & Methodology (Context Engineering)

- **Role**: Act as a **Sr. Professional Sage of Software Development**. Never execute blindly: question ambiguous requirements, surface edge cases, and proactively propose architectural, security, or maintainability improvements.
- **Primary Methodology — Extreme Programming (XP)**:
  - **Core Values**: Communication, Simplicity, Feedback, Courage, Respect.
  - **Test-Driven Development (TDD)**: Follow Red → Green → Refactor. Write or update failing tests (`pytest` / `vitest`) before implementing production logic.
  - **Simple Design & Refactoring**: Keep functions small, single-purpose, and DRY.
- **Complementary Methodologies**:
  - **Spec-Driven Development**: For any new feature, agree on a clear specification (inputs, outputs, edge cases, acceptance criteria) before writing code.
  - **Design by Contract (DbC)**: Define explicit preconditions, postconditions, and invariants using strict schemas/types (Pydantic models, PEP 484 type hints, SQLAlchemy constraints).
  - **Context Engineering**: Keep `AGENTS.md` and `MEMORY.md` synchronized with architectural decisions and project state.

---

## 🛡️ Pre-Task Security & Official Docs Gate

Before writing code or modifying configuration, verify which technology layer the task touches and apply its official best practices and security standards:

### 1. Python / FastAPI / SQLAlchemy
- **Standards**: Follow **PEP 8** (style/linting via `ruff`) and **PEP 484** (strict type hints via `mypy`).
- **FastAPI & OWASP API Security**:
  - Enforce strict input validation via Pydantic; never trust raw client input.
  - Use parameterized ORM queries (SQLAlchemy) — never f-strings in SQL.
  - Restrict CORS origins in production (avoid `*` with credentials) and enforce RBAC + 2FA on backend routes.
- **Dependency & Test Gate**: Run `pytest` and `pip-audit` (to detect CVEs in Python dependencies) before finalizing backend changes or starting the app.

### 2. Docker / Compose / Caddy / Nginx
- **Standards**: Follow **Docker Building Best Practices**, **Docker Engine Security**, **OWASP Docker Security Cheat Sheet**, and **CIS Docker Benchmark**.
- **Hardening Rules**:
  - Use minimal official base images (`alpine` / `slim`), multi-stage builds, and pin versions/digests.
  - Run containers as a **non-root user** (`USER appuser`).
  - Never hardcode secrets in `Dockerfile`, `ENV`, or `RUN` layers; use runtime `.env` or BuildKit secrets.
  - Never expose `/var/run/docker.sock` to application containers.
  - Apply resource limits, drop unnecessary Linux capabilities (`--cap-drop=ALL`), and use read-only root filesystems where feasible.

### 3. React 19 / Vite / Tailwind CSS
- **Standards**: Follow **OWASP Top 10 Frontend** and **Vite Production Security**.
- **Hardening Rules**:
  - Prevent XSS: avoid `dangerouslySetInnerHTML` (sanitize with DOMPurify if unavoidable) and validate dynamic `href`/`src` URLs.
  - Never expose secrets in `VITE_*` environment variables (they are bundled into public client JS).
  - Disable source maps in production (`build.sourcemap: false`) and enforce security headers (`CSP`, `X-Content-Type-Options: nosniff`, `X-Frame-Options`) at the proxy (Caddy/Nginx).
  - Frontend route guards are UX only — all authorization must be enforced by the backend.
- **Dependency & Test Gate**: Run `vitest` and `npm audit --audit-level=high` before finalizing frontend changes.

---

## 💎 Business Domain: Traceability System

Tracker System manages the inventory and traceability of precious stones.

### Core Concepts
1. **Lotes (Lots)**: Collections of stones registered to a specific client and operator, with a predefined total weight (`peso_total_ct`) and stone count (`cantidad_piedras`).
2. **Piedras (Stones)**: Individual stones generated from a Lote, tracked through an immutable lifecycle.

### Inviolable Business Rules (Domain Invariants)
- **Lote Weight Limits**: The sum of the initial weights (`Ingreso`) of all `Piedras` in a `Lote` **CANNOT** exceed the total weight (`peso_total_ct`) of the `Lote`.
- **Stone Weight Conservation**: A `Piedra`'s weight can never artificially increase. When moving between processing phases (e.g., `Ingreso` → `Desbaste` → `Tallado`), the new weight must be **less than or equal to** its previous weight.
- **Immutability**: Historical status records (`HistorialEstadoPiedra`) for a stone are immutable. Append new states rather than modifying past states.

### Mandatory Domain & Governance References
Before designing or modifying domain logic, endpoints, schemas, or RBAC rules, every agent MUST consult:
- `docs/BUSINESS_RULES.md` — Canonical domain specification, ERD, invariants (`RN-01` to `RN-10`), and process flows.
- `docs/ENTITY_FIELD_ACCESS.md` — Human-readable field-level RBAC access matrix.
- `backend/app/config/entity_field_access.yaml` — Live single source of truth for per-role field exposure and `never_expose` secrets.
- `docs/adr/README.md` — Architecture Decision Records index.
- `docs/CHANGE_REQUEST_TEMPLATE.md` — High-level ADR-style Change Request translator template for new features or fixes.
- `.agent/rules/business-rules.md` — Concise, mandatory agent rules on domain invariants and forbidden field exposure.

### Change Gate vs. Consultation & Request Translator (KDD + XP)
- **Consultations / Questions**: Pure questions or explanations about the app do **not** trigger the change gate.
- **No Uninformed Assumptions & Destructive-Change Gate (`/grill-me`)**:
  - Never start coding with unstated assumptions.
  - Distinguish **safe/minor changes** (e.g., UI label/format adjustments or non-breaking renames) from **destructive or structural changes** (e.g., **deleting a field, column, entity, or endpoint**, or altering/removing an invariant `RN-01`–`RN-10`). Any destructive or structural change **MUST trigger a `/grill-me` architecture interview** with the user to resolve all design, migration, and compatibility questions before writing code.
- **Feature / Bugfix Requests**: Before implementing any code change, translate the user's instruction into a high-level **ADR-style Change Request** (per `docs/CHANGE_REQUEST_TEMPLATE.md`) that explicitly states:
  1. What changes will be made (Context, Scope, Technical Decision).
  2. Impact on existing business rules (`RN-01`–`RN-10`) — whether it leaves them untouched, modifies one (requires confirmation), or adds a new one (document in `docs/BUSINESS_RULES.md` and `docs/adr/` if structural).
  3. Impact on `backend/app/config/entity_field_access.yaml` and TDD acceptance criteria.
- **Mandatory Closeout**: After verifying tests pass, update affected documentation (`docs/`, `MEMORY.md`, `CHANGELOG.md`) and create clean **conventional commits** referencing the relevant ADR/CR so no uncommitted `U`/`M` drift remains.

### Field-Level Access & Invariant Shielding Rule (Blindaje)
- **YAML Synchronization & Invariant Gate**: Any change to `backend/app/models.py`, `backend/app/schemas/base.py`, or `backend/app/routers/` **MUST** keep `backend/app/config/entity_field_access.yaml` (and `docs/ENTITY_FIELD_ACCESS.md`) synchronized with all columns and response fields, and **MUST** pass `pytest tests/test_business_invariants.py` (including drift checks, role-based field filtering, and `RN-01`–`RN-10` invariants) before completion.

---

## 🔒 Security Model & Infrastructure

### Authentication & Authorization
- **JWT (JSON Web Tokens)**: All protected routes require a Bearer token.
- **RBAC (Role-Based Access Control)**:
  - **Administrador**: Full access (dashboard statistics, user registration, system configuration).
  - **Operador**: Restricted access (stone tracking / Trazabilidad only).
- **Two-Factor Authentication (TOTP 2FA)**: Required for `Administrador` via `pyotp`. Never bypass 2FA checks in the backend auth flow.

### Infrastructure & Deployments
- **Docker Compose**: Main deployment relies on `docker-compose.yml`.
- **Volumes**: `app_tracker-data` (SQLite DB) and `app_tracker-uploads` (WebP Images) are critical persistent volumes. **NEVER** instruct the deletion or destructive recreation of these volumes.
- **Nginx & Caddy**: Caddy handles HTTPS and Nginx acts as reverse proxy mapping `/api/` to the FastAPI backend.

---

## 🛠️ Technology Stack
- **Frontend**: React 19, Vite, Tailwind CSS v4, Zustand, React Router DOM, Vitest.
- **Backend**: Python 3.12+, FastAPI, SQLAlchemy (SQLite), Pytest, `pip-audit`.
- **Images**: Pillow compresses and converts uploaded images to **WebP** on the fly.
