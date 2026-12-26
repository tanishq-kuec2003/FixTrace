<div align="center">

<img src="allfiles/assests/banner.png" alt="FixTrace - Scan it. Report it. Fix it. Trace it." width="100%" />

<br/>

**Open-source maintenance management and asset lifecycle tracking.**
<br/>
QR-based fault reporting with mobile OTP verification, governed work orders, automated SLA escalation, Digital Asset Passports, and AI-assisted fault intelligence—in one multi-tenant platform.

<br/>

[Documentation](docs/) · [Architecture](docs/ARCHITECTURE.md) · [Database](docs/DATABASE.md) · [API](docs/API.md) · [Roadmap](#-roadmap) · [Getting Started](#-getting-started)

<br/>

[![CI](https://img.shields.io/github/actions/workflow/status/tanishq-kuec2003/FixTrace/ci.yml?branch=main&label=CI&logo=githubactions&logoColor=white)](https://github.com/tanishq-kuec2003/FixTrace/actions)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Status](https://img.shields.io/badge/status-production%20ready-14B8A6.svg)](#-project-status)
[![Phase](https://img.shields.io/badge/phases-0--6%20complete-14B8A6.svg)](#-roadmap)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)
[![Conventional Commits](https://img.shields.io/badge/commits-conventional-FE5196.svg?logo=conventionalcommits&logoColor=white)](https://www.conventionalcommits.org)

<br/>

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB)
![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-2D3748?logo=prisma&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-DC382D?logo=redis&logoColor=white)
![Nginx](https://img.shields.io/badge/Nginx-009639?logo=nginx&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)

</div>

---

> [!TIP]
> **Phases 0–6 are complete.** FixTrace includes multi-tenant auth (Staff Email/Password + Tenant Mobile OTP), asset & QR registry, governed work orders with optimistic locking, BullMQ notifications & SLA escalation, Digital Asset Passports, smart technician recommendations, recurring failure detection, automated unit tests, production Docker Compose, and GitHub Actions CI.

## 📑 Table of Contents

- [Why FixTrace](#-why-fixtrace)
- [How it works](#-how-it-works)
- [Features](#-features)
- [User roles](#-user-roles)
- [Tech stack](#-tech-stack)
- [Architecture](#-architecture)
- [Multi-tenancy](#-multi-tenancy)
- [Data model](#-data-model)
- [Work order lifecycle](#-work-order-lifecycle)
- [Security](#-security)
- [Project structure](#-project-structure)
- [Getting started](#-getting-started)
- [Production deployment](#-production-deployment)
- [Available scripts](#-available-scripts)
- [Testing](#-testing)
- [Roadmap](#-roadmap)
- [Project status](#-project-status)
- [Contributing](#-contributing)
- [Author](#-author)
- [License](#-license)

---

## 💡 Why FixTrace

Most colleges, hostels, offices, hospitals and property teams still run maintenance through phone calls, WhatsApp groups, spreadsheets and paper registers. The result is predictable:

| Problem | What it looks like in practice |
|---|---|
| Lost requests | A broken AC is reported verbally and never reaches anyone |
| Fake / spam reports | Anonymous QR forms get flooded with bogus tickets |
| No ownership | Nobody knows who is responsible for the repair |
| No visibility | Reporters keep asking "has it been fixed yet?" |
| No history | Past repairs, downtime and recurring issues are unknown |
| Repeat failures | The same equipment keeps failing and nobody notices the pattern |
| Missed deadlines | No SLA tracking and no automatic escalation |

**FixTrace replaces that with one transparent, trackable system:**

- **One loop, from verified fault to verified fix.** Scan QR, verify via OTP, report, assign, accept/repair, verify, close.
- **Every asset has a digital identity.** A scannable SVG QR label opens the public fault form for tenants or the full asset passport for staff.
- **History that builds itself.** Every repair, relocation, inspection and status change feeds the printable **Digital Asset Passport**.
- **Accountability by design.** Role-based transitions, live suspension enforcement, and immutable organization audit logs.
- **Data-driven maintenance.** Real MTTR, SLA compliance, asset health scores (0–100), technician scoring, and recurring failure alerts computed directly from PostgreSQL.

## 🔄 How it works

```text
  Scan QR  ──►  OTP Verify & Report  ──►  Manager Triage  ──►  Technician Assigned
                                                                       │
   Passport Updated  ◄──  Closed  ◄──  Manager Verifies  ◄──  Accept & Repair
```

1. **Scan** the QR label attached to an asset (`/report/:qrCodeId`).
2. **Verify & Report**: tenants verify their mobile number via 6-digit OTP (blocking anonymous spam) and submit fault details, priority, category, and evidence URLs.
3. **Triage & Dispatch**: facility managers receive a real-time notification, review smart technician recommendations, and assign a worker; a BullMQ SLA timer starts automatically.
4. **Accept or Decline**: the assigned technician accepts the job (automatically marking the asset `MAINTENANCE`) or declines with a mandatory reason (returning it to triage).
5. **Repair & Hold**: the technician logs progress notes, updates field asset status/location, puts blocked jobs `ON_HOLD` (notifying management), and marks repairs `RESOLVED` with resolution notes.
6. **Verify & Close**: a manager verifies the repair (restoring the asset to `OPERATIONAL` if no other active tickets remain) or reopens it if verification fails.
7. **Trace**: every event persists in `AssetHistory`, `WorkOrderUpdate`, and `AuditLog`, feeding the printable Digital Asset Passport.

## ✨ Features

**Status legend:** ✅ Done · 🚧 In progress · 📋 Planned

| Area | Capability | Status |
|---|---|:---:|
| **Foundation** | Modular monolith architecture, Docker Compose (dev + prod), GitHub Actions CI | ✅ |
| | Multi-tenant Prisma/PostgreSQL schema with migrations | ✅ |
| **Auth & Roles** | Unified login page: Staff (Email + Password) and Client/Tenant (Mobile Phone + OTP) | ✅ |
| | Manager-controlled worker onboarding, one-time credential handoff & password resets | ✅ |
| | Live RBAC & instant member suspension enforced on every backend request | ✅ |
| | Strict multi-tenant & role-level data isolation (`TENANT` isolated to own reports) | ✅ |
| **Assets & QR** | Asset registry with locations, departments, warranty tracking, search & filters | ✅ |
| | Auto-generated downloadable SVG QR labels + technician field status/inspection updates | ✅ |
| **Fault Reporting** | Public QR landing (`/report/:qrCodeId`) with OTP verification & anti-spam ticket cap | ✅ |
| **Work Orders** | 9-state governed state machine with separation of duties & accept/decline flow | ✅ |
| | Optimistic concurrency control (`version` + `409 Conflict` UI recovery) | ✅ |
| | Immutable `WorkOrderUpdate` activity timeline | ✅ |
| **Role Portals** | Dedicated `/dashboard` (Manager/Admin), `/worker` (Technician), `/tenant` (Client), and `/profile` | ✅ |
| **Notifications & SLA** | Redis + BullMQ background workers, in-app `<NotificationBell />`, priority SLA timers & auto-escalation | ✅ |
| **Analytics & Audit** | MTTR, SLA compliance %, asset uptime health, technician workload, at-risk queue & filterable Audit Logs | ✅ |
| **Digital Asset Passport** | Printable `/assets/:id/passport` dossier with 0–100 Health Score (A–F), warranty countdown, MTTR/MTBF & repair ledger | ✅ |
| **Intelligent Insights** | Smart technician recommendation scoring, rolling recurring-failure alerts & AI/heuristic fault briefings + preventive plans | ✅ |

> AI-assisted briefings and preventive maintenance plans are clearly badged (`AI Assisted` when `LLM_API_KEY` is configured, or `Rule Engine` deterministic fallback) and never execute maintenance actions automatically.

## 👥 User roles

Permissions are enforced on the **backend** via `requireAuth` (with live membership & suspension checks) and `requireRole`.

| Role | Login Method | Responsibilities |
|---|---|---|
| **Organisation Admin (`ADMIN`)** | Email + Password | Full org control, asset CRUD, locations/departments, staff creation, role changes, suspension, password resets, analytics & audit logs |
| **Facility Manager (`FACILITY_MANAGER`)** | Email + Password | Asset management, worker creation (`TECHNICIAN` / `VIEWER`), worker password resets, work order triage/assignment/verification/closure, analytics & audit logs |
| **Technician (`TECHNICIAN`)** | Email + Password | Dedicated `/worker` queue, accept or decline assignments, repair execution (`IN_PROGRESS`, `ON_HOLD`, `RESOLVED`), field asset status/location/inspection updates |
| **Viewer (`VIEWER`)** | Email + Password | Internal read-only visibility into org assets, passports, and work orders; can report faults |
| **Tenant / Client (`TENANT`)** | Mobile Phone + OTP | QR-triggered registration, isolated `/tenant` portal showing only their own reports and live updates (capped at 5 active tickets) |

## 🧰 Tech stack

| Layer | Technology | Why |
|---|---|---|
| Frontend | React, TypeScript, Vite, React Router, Axios, `qrcode.react` | Fast, type-safe SPA with zero-bloat SVG QR labels |
| Backend | Node.js 20, Express.js, TypeScript | Clean REST API with custom rate limiting, Helmet, CORS allowlist & graceful shutdown |
| Validation | Zod | Strict schema validation for API payloads and fail-fast startup env config |
| Database | PostgreSQL 16, Prisma ORM | Relational integrity, transactions, composite indexes, optimistic locking, migrations |
| Queue & Workers | Redis 7, BullMQ | Asynchronous in-app notifications and exact delayed SLA breach escalations |
| Intelligence | Deterministic scoring engine + optional OpenAI-compatible LLM (`fetch`) | Works out of the box with zero API keys; upgrades seamlessly with `LLM_API_KEY` |
| Testing | Node native test runner (`node:test` via `tsx --test`) | Fast TypeScript unit tests covering RBAC state machine, SLA, phone & health scoring |
| Deployment & CI | Multi-stage Dockerfiles, Nginx reverse proxy, Docker Compose, GitHub Actions | Reproducible production stack and automated verification on every push |

## 🏗️ Architecture

FixTrace is a **modular monolith** paired with a dedicated BullMQ worker process, served behind Nginx in production.

```mermaid
flowchart LR
    subgraph Client["Client"]
        SPA["React + Vite SPA"]
        QR["QR Scan (/report/:qrCodeId)"]
    end

    NGINX["Nginx Reverse Proxy (:80)"]

    subgraph Backend["Backend Services (Node.js + TypeScript)"]
        API["Express API (:5000)\nAuth · RBAC · Rate Limit · Routes · Services"]
        WORKER["BullMQ Workers\nNotifications · SLA Escalation"]
    end

    DB[("PostgreSQL 16")]
    REDIS[("Redis 7")]
    LLM["Optional OpenAI-compatible LLM"]

    SPA --> NGINX
    QR --> NGINX
    NGINX -->|/api/*| API
    API --> DB
    API --> REDIS
    API -.->|optional| LLM
    REDIS --> WORKER
    WORKER --> DB
```

## 🏢 Multi-tenancy

FixTrace uses **logical (row-level) isolation** in a shared PostgreSQL database.

- Every tenant-owned table carries an `organizationId`.
- The active `organizationId` and `orgRole` are verified **on the server** from the JWT and live `OrganizationMember` lookup on every request—never trusted from client request bodies.
- Suspended members (`isSuspended: true`) are blocked immediately without waiting for JWT expiration.
- `TENANT` accounts are strictly blocked (`403`) from internal asset, maintenance, location, department, analytics, and audit endpoints, and can only view work orders where `reporterId === req.user.userId`.

## 🗄️ Data model

The schema contains **13 models** and **8 enums** (`Organization`, `User`, `OrganizationMember`, `OtpChallenge`, `Location`, `Department`, `Asset`, `MaintenanceLog`, `WorkOrder`, `WorkOrderUpdate`, `AssetHistory`, `Notification`, `AuditLog`). See [docs/DATABASE.md](docs/DATABASE.md) for additional reference.

<details>
<summary><b>Entity-relationship diagram</b> (click to expand)</summary>

```mermaid
erDiagram
    ORGANIZATION ||--o{ ORGANIZATION_MEMBER : has
    USER ||--o{ ORGANIZATION_MEMBER : joins
    ORGANIZATION ||--o{ LOCATION : owns
    ORGANIZATION ||--o{ DEPARTMENT : owns
    ORGANIZATION ||--o{ ASSET : owns
    ORGANIZATION ||--o{ WORK_ORDER : owns
    ORGANIZATION ||--o{ NOTIFICATION : scopes
    ORGANIZATION ||--o{ AUDIT_LOG : records
    LOCATION |o--o{ ASSET : houses
    DEPARTMENT |o--o{ ASSET : manages
    ASSET ||--o{ WORK_ORDER : "has faults"
    ASSET ||--o{ ASSET_HISTORY : "asset passport"
    USER |o--o{ WORK_ORDER : reports
    USER |o--o{ WORK_ORDER : "assigned to"
    WORK_ORDER ||--o{ WORK_ORDER_UPDATE : "activity log"
    WORK_ORDER |o--o{ NOTIFICATION : triggers
    USER ||--o{ NOTIFICATION : receives
    USER |o--o{ AUDIT_LOG : performs
```

</details>

**Key design choices**

- **Enums** enforce valid statuses, roles, priorities, notification types, and audit actions at the database level.
- **`OtpChallenge`** stores bcrypt-hashed 6-digit OTPs with 5-minute expiry, 60-second resend cooldown, 5-attempt lockout, and single-use `consumedAt`.
- **`version` on `WorkOrder`** enforces optimistic concurrency control so concurrent edits fail safely with `409 Conflict`.
- **`slaDueAt`, `slaBreachedAt`, `escalatedAt`** track priority-based SLA windows (`CRITICAL` 4h, `HIGH` 12h, `MEDIUM` 48h, `LOW` 120h).
- **Three audit layers:** `WorkOrderUpdate` (ticket trail), `AssetHistory` (asset passport timeline), and `AuditLog` (org-wide security & governance log).

## 🚦 Work order lifecycle

Status changes are enforced by `workOrderStateMachine.ts` with separation of duties (technicians cannot verify or close their own repairs). Every transition writes a `WorkOrderUpdate` entry.

```mermaid
stateDiagram-v2
    [*] --> OPEN
    OPEN --> UNDER_REVIEW
    OPEN --> ASSIGNED
    OPEN --> REJECTED
    UNDER_REVIEW --> ASSIGNED
    UNDER_REVIEW --> REJECTED
    ASSIGNED --> IN_PROGRESS: accept
    ASSIGNED --> UNDER_REVIEW: technician declines
    ASSIGNED --> ON_HOLD
    ASSIGNED --> REJECTED
    IN_PROGRESS --> ON_HOLD: alerts managers
    ON_HOLD --> IN_PROGRESS
    ON_HOLD --> ASSIGNED
    ON_HOLD --> REJECTED
    IN_PROGRESS --> RESOLVED: resolution notes required
    RESOLVED --> VERIFIED: manager only
    RESOLVED --> IN_PROGRESS: reopened with reason
    VERIFIED --> CLOSED
    CLOSED --> [*]
    REJECTED --> [*]
```

## 🔐 Security

- Passwords and OTP codes are hashed with `bcrypt`; never stored in plain text.
- Fail-fast environment validation via Zod (`src/lib/env.ts`) blocks startup if `JWT_SECRET` or `DATABASE_URL` is missing/weak.
- **RBAC + live suspension checks** enforced in `authMiddleware.ts` on every protected route.
- **Strict tenant & role isolation** enforced in query filters and verified in unit tests.
- **IP rate limiting** on `/api/auth` (30 req / 15 min) and `/api/public` (60 req / min), with `trust proxy` configured for Nginx `X-Forwarded-For`.
- Helmet security headers, strict CORS origin allowlist, 1 MB JSON payload cap, and sanitized production error responses.

To report a vulnerability, please read [SECURITY.md](SECURITY.md) and **do not open a public issue**.

## 📁 Project structure

```text
FixTrace/
├── .github/
│   └── workflows/
│       └── ci.yml                 # Automated backend, frontend & Docker CI
├── apps/
│   ├── backend/
│   │   ├── Dockerfile             # Multi-stage build (builder + non-root runner)
│   │   ├── prisma/                # schema.prisma and migrations
│   │   └── src/
│   │       ├── __tests__/         # Unit tests (state machine, SLA, health scoring)
│   │       ├── lib/               # env, prisma, redis, sla, phone, sms, audit, state machine
│   │       ├── middleware/        # authMiddleware (JWT + RBAC), rateLimit
│   │       ├── queues/            # BullMQ notification & SLA queues
│   │       ├── routes/            # auth, public, users, assets, workOrders, notifications, auditLogs, analytics, intelligence
│   │       ├── services/          # intelligence.service, aiSummary.service
│   │       ├── workers/           # BullMQ notification & SLA escalation workers
│   │       ├── app.ts             # Express app factory & /api/health
│   │       └── index.ts           # Server bootstrap & graceful shutdown
│   └── frontend/
│       ├── Dockerfile             # Multi-stage Vite build -> Nginx 1.27
│       ├── nginx.conf             # SPA fallback & /api reverse proxy
│       └── src/
│           ├── components/        # ProtectedRoute, NotificationBell
│           ├── context/           # AuthContext + role-home routing
│           ├── lib/               # Axios API client (VITE_API_URL)
│           ├── pages/             # Login, Dashboard, TechnicianHome, TenantHome, PublicReport, WorkOrders, WorkOrderDetails, AssetDetails, AssetPassport, Analytics, AuditLogs, Team, Infrastructure, Profile
│           └── types/             # asset, workOrder, intelligence
├── docs/                          # Architecture, database & API documentation
├── docker-compose.yml             # Local dev PostgreSQL & Redis
├── docker-compose.prod.yml        # Full production stack (Postgres, Redis, Migrate, API, Worker, Nginx)
└── .env.prod.example              # Production environment template
```

## 🚀 Getting started

### Prerequisites

- [Node.js](https://nodejs.org) 20 LTS or newer
- [Docker](https://www.docker.com) and Docker Compose
- [Git](https://git-scm.com)

### Local development setup

```bash
# 1. Clone the repository
git clone [https://github.com/tanishq-kuec2003/FixTrace.git](https://github.com/tanishq-kuec2003/FixTrace.git)
cd FixTrace

# 2. Start PostgreSQL and Redis
docker compose up -d

# 3. Install backend dependencies & run migrations
cd apps/backend
npm install
npx prisma migrate dev

# 4. Install frontend dependencies
cd ../frontend
npm install
```

Create `apps/backend/.env`:

```env
NODE_ENV=development
PORT=5000
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/fixtrace?schema=public"
REDIS_URL="redis://localhost:6379"
JWT_SECRET="replace_with_a_long_random_secret_at_least_16_chars"
CORS_ORIGINS="http://localhost:5173"

# Optional: enables LLM-powered fault briefings & preventive plans (leave blank for built-in rule engine)
# LLM_API_KEY=""
# LLM_API_URL="[https://api.openai.com/v1/chat/completions](https://api.openai.com/v1/chat/completions)"
# LLM_MODEL="gpt-4o-mini"
```

Start the three local processes in separate terminals:

```bash
# Terminal 1 — Backend API (http://localhost:5000)
cd apps/backend && npm run dev

# Terminal 2 — BullMQ Workers (notifications + SLA monitor)
cd apps/backend && npm run worker

# Terminal 3 — Frontend SPA (http://localhost:5173)
cd apps/frontend && npm run dev
```

> **Testing Tenant OTP locally:** Copy an asset's QR link (`/report/<qrCodeId>`) from its Asset Details page and open it in an Incognito tab. In `development`, the 6-digit OTP prints directly in Terminal 1 as `[DEV OTP]`.

### Troubleshooting

| Problem | Fix |
|---|---|
| Unix commands (`mkdir`, `cp`) fail in PowerShell | Use Git Bash as your VS Code terminal on Windows |
| Prisma `EPERM` lock error on Windows during `migrate dev` | Stop `npm run dev` and `npm run worker`, run `npx prisma migrate dev`, then restart |
| Cannot connect to DB or Redis | Run `docker compose ps` and check `http://localhost:5000/api/health` |

## 🐳 Production deployment

Deploy the complete stack (PostgreSQL 16, Redis 7, automatic Prisma migrations, Express API, BullMQ Worker, and Nginx Frontend) with Docker Compose:

```bash
# 1. Create production env file and set strong POSTGRES_PASSWORD & JWT_SECRET
cp .env.prod.example .env.prod

# 2. Build and start all services
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build

# 3. Verify all containers and readiness check
docker compose --env-file .env.prod -f docker-compose.prod.yml ps
curl http://localhost:8080/api/health
```

Open `http://localhost:8080` in your browser. To stop containers while keeping database/Redis volumes:

```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml down
```

## 📜 Available scripts

| Directory | Command | Description |
|---|---|---|
| `apps/backend` | `npm run dev` | Start Express API with `tsx watch` |
| `apps/backend` | `npm run worker` | Start BullMQ notification & SLA workers |
| `apps/backend` | `npm run build` | Compile TypeScript to `dist/` |
| `apps/backend` | `npm test` | Run unit tests (`tsx --test`) |
| `apps/backend` | `npx tsc --noEmit` | Run strict TypeScript type-checking |
| `apps/frontend` | `npm run dev` | Start Vite dev server |
| `apps/frontend` | `npm run build` | Type-check and build production bundle |
| Root | `docker compose up -d` | Start local Postgres + Redis |

## 🧪 Testing

- **Backend unit tests (`npm test` in `apps/backend`):** Verifies work order state transitions, separation of duties, `TENANT`/`VIEWER` locks, phone E.164 normalization, SLA windows, asset health grades, warranty windows, and MTTR/MTBF math.
- **GitHub Actions CI (`.github/workflows/ci.yml`):** Automatically runs Prisma schema validation, backend type-checking, build, unit tests, frontend Vite build, and production Docker builds on every push and pull request to `main`.

## 🗺️ Roadmap

| Phase | Focus | Status |
|---|---|:---:|
| **0** | Architecture, database schema, repository & local Docker setup | ✅ Complete |
| **1** | Core foundation: authentication, organizations, memberships, RBAC, tenant isolation | ✅ Complete |
| **2** | Asset management: CRUD, locations, departments, SVG QR labels, lifecycle history | ✅ Complete |
| **3** | Maintenance workflow: fault reporting, work orders, optimistic locking, mobile OTP tenant portal, worker & manager profiles | ✅ Complete |
| **4** | Operational intelligence: Redis, BullMQ workers, notification bell, SLA monitoring & escalation, analytics & audit logs | ✅ Complete |
| **5** | Advanced features: printable Digital Asset Passport, smart technician ranking, recurring failure alerts, AI/heuristic fault briefings | ✅ Complete |
| **6** | Production readiness: rate limiting, env validation, unit tests, multi-stage Dockerfiles, Nginx reverse proxy & GitHub Actions CI | ✅ Complete |

## 📍 Project status

- **Current milestone:** All planned core phases (0–6) are implemented and containerized.
- **Production SMS hook:** `apps/backend/src/lib/smsProvider.ts` logs OTPs to console in development and is ready to plug into MSG91 or Twilio for live SMS delivery in production.

## 🤝 Contributing

Contributions, ideas and bug reports are welcome.

1. Fork the repository and create a branch: `git checkout -b feat/short-description`
2. Make your changes with tests where applicable.
3. Run backend typecheck/tests and frontend build before committing.
4. Use [Conventional Commits](https://www.conventionalcommits.org) such as `feat(assets): add QR code generation`.
5. Open a pull request describing what changed and why.

Please read [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md) first.

## 👤 Author

**Tanishq Verma**
B.Tech ECE, IIIT Kota

[![LinkedIn](https://img.shields.io/badge/LinkedIn-0A66C2?logo=linkedin&logoColor=white)](https://www.linkedin.com/in/tanishq-verma-8a5615327)
[![GitHub](https://img.shields.io/badge/GitHub-181717?logo=github&logoColor=white)](https://github.com/tanishq-kuec2003)

## 📄 License

Distributed under the **MIT License**. See [LICENSE](LICENSE) for details.

---

<div align="center">

If FixTrace is useful or interesting to you, consider giving it a ⭐

</div>