# OrbitDesk v5.0

> Self-hosted, multi-tenant AI helpdesk with 2-way omnichannel threading, RAG cited replies, human-in-the-loop action guardrails, and signed webhook connectors.

[https://github.com/Abdulajij427/Orbitdesk/actions/workflows/ci.yml/badge.svg]

## Key Features

- **Multi-Tenant Workspace & RBAC** — Isolated organizations (`owner`, `admin`, `agent`), team invitations with token acceptance, last-owner protection, auto-unassign on removal, and workspace `AuditLog`.
- **True 2-Way Omnichannel Threading & Attachments** — Web Portal, Live Chat Widget (`widget.js`), Inbound Email (`In-Reply-To` / `References` / `[OD-XXXXXXXX]` reference matching), and WhatsApp webhooks thread replies into existing tickets automatically, with `multipart/form-data` file attachments and threaded outbound SMTP replies.
- **RAG Knowledge Base & Cited AI Replies** — Upload PDF, DOCX, TXT, or Markdown; chunked indexing with cited answers, SSE streaming (`ai_reply_stream`), confidence scoring, thumbs up/down feedback, and optional autonomous auto-resolve.
- **AI Action Engine with Guardrails (v4.0)** — Detects refund, credit, cancellation, and escalation intents into a **Human-in-the-Loop (HITL) Approvals Queue** (`/approvals`). Enforces workspace kill switch, HITL approval toggle, risk tiers (`low`/`medium`/`high`), and max auto-approve amount cap before executing any action.
- **Live External Action Connectors (v5.0)** — Configure Slack, Stripe, or generic webhook endpoints with **HMAC-SHA256 signatures** (`X-OrbitDesk-Signature`), unique idempotency keys (`X-OrbitDesk-Idempotency-Key`), delivery logs, and 1-click test pings dispatched off-thread via background worker pool (`ThreadPoolExecutor`).
- **Workflow Engine & Analytics** — 1-click Macros, automated Trigger Rules, round-robin assignment, bulk ticket updates, CSV export, 7-day trend chart, agent workload table, CSAT surveys (`good`/`bad`), and omnichannel intake breakdown.
- **Security Hardening** — Rotating JWT with token blacklist, DRF throttling (`anon: 30/min`, `user: 240/min`), strict multi-tenant query isolation, password reset flow, and optional Sentry error tracking.

## Tech Stack

- **Backend:** Django 5.2, Django REST Framework, SimpleJWT, Gunicorn (`gthread`: 3 workers × 4 threads), PostgreSQL 16, Redis 7
- **Frontend:** Next.js 15 (App Router), React 19, TypeScript, custom CSS
- **Infra & QA:** Docker Compose, Nginx, GitHub Actions CI, Pytest, `k6`

## Local Quick Start

```bash
git clone [https://github.com/Abdulajij427/Orbitdesk.git](https://github.com/Abdulajij427/Orbitdesk.git)
cd Orbitdesk

# Backend
cd backend
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver 0.0.0.0:8000

# Frontend (new terminal)
cd ../frontend
npm install
npm run dev
```

Open `http://localhost:3000`.

## Production (Docker Compose)

```bash
cp .env.example .env
# Set POSTGRES_PASSWORD, SECRET_KEY, ALLOWED_HOSTS, CORS_ALLOWED_ORIGINS
docker compose -f docker-compose.prod.yml up --build -d
```

## Free Deployment (Neon + Render + Vercel)

1. **PostgreSQL (Neon Free):** Create a project at https://neon.tech and copy the `postgres://...` connection string (`?sslmode=require`).
2. **Backend API (Render Free Web Service):** Connect this repo on https://render.com with Root Directory `backend`, Build Command `pip install -r requirements.txt && python manage.py collectstatic --noinput`, and Start Command `python manage.py migrate --noinput && gunicorn config.wsgi:application --bind 0.0.0.0:$PORT --worker-class gthread --workers 2 --threads 4 --timeout 60`. Set `DEBUG=0`, `SECRET_KEY`, `DATABASE_URL`, `ALLOWED_HOSTS=.onrender.com`, and `CORS_ALLOWED_ORIGINS=https://your-app.vercel.app`.
3. **Frontend (Vercel Hobby):** Import this repo on https://vercel.com with Root Directory `frontend`, set `NEXT_PUBLIC_API_URL=https://your-api.onrender.com/api`, and deploy. Update `CORS_ALLOWED_ORIGINS` on Render to match your live Vercel URL.

## Verification & Benchmarks

### Automated Tests & CI
- **Pytest suite:** **10/10 passing** (multi-tenant isolation, RBAC & invite flows, audit logs, bulk update/CSV, workflows/macros, WhatsApp & CSAT, HITL action guardrails, 2-way email/WhatsApp threading, file attachments, HMAC signed webhooks)
- **GitHub Actions (`OrbitDesk CI #15`):** Passing in **34s** (`backend-tests`: 24s, `frontend-build`: 27s)

```bash
cd backend && pytest -v
cd ../frontend && npm run build
```

### `k6` Load Test Results (`scripts/load-test.js`)
Tested locally against a single-process Django dev server (`runserver`, 25 ramping VUs + 10-VU concurrent email threading burst):

| Metric | Result | Notes |
| :--- | :--- | :--- |
| **Throughput** | **69.8 req/sec** | 4,237 total requests in 60.7s |
| **Median Latency (200 OK)** | **22.22 ms** | Real authenticated API reads |
| **Overall p(95) Latency** | **39.36 ms** | Target `< 500 ms` passed |
| **DRF Rate-Limit Enforcement** | **240 / 240 exact** | Clean `429` rejections after 240 req/min limit (0 crashes) |
| **Email Threading Burst** | **20 / 20 passed (100%)** | 10 VUs × 2 concurrent replies completed in **4.6 s** |

Run it yourself:

```bash
k6 run -e API_URL=http://localhost:8000/api \
  -e LOGIN_EMAIL="you@example.com" \
  -e LOGIN_PASSWORD="your-password" \
  scripts/load-test.js
```

## Key API Endpoints

- `POST /api/auth/signup/` · `POST /api/auth/login/` · `POST /api/auth/refresh/`
- `GET/PATCH /api/organization/` · `GET /api/audit-logs/` · `GET /api/dashboard/`
- `GET/POST /api/tickets/` · `POST /api/tickets/<id>/messages/` (JSON or multipart attachments)
- `POST /api/tickets/<id>/ai_reply/` · `POST /api/tickets/<id>/ai_reply_stream/` · `POST /api/tickets/<id>/propose_actions/`
- `GET/POST /api/actions/` · `POST /api/actions/<id>/approve/` · `POST /api/actions/<id>/reject/`
- `GET/POST /api/connectors/` · `POST /api/connectors/<id>/test/`
- `POST /api/webhooks/inbound-email/<slug>/` · `POST /api/webhooks/whatsapp/<slug>/`
- `GET/POST /api/public/portal/<slug>/` · `POST /api/public/csat/<ticket_id>/`

## License

MIT