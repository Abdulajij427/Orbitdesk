# OrbitDesk v3.0

AI-first, multi-tenant customer support helpdesk built with **Django REST Framework** and **Next.js 15** — featuring an **Autonomous AI Agent**, **Workflow Engine (Triggers & Macros)**, **Omnichannel Intake**, **Embeddable Live Chat Widget**, and **CSAT Surveys**.

[https://github.com/Abdulajij427/Orbitdesk/actions/workflows/ci.yml/badge.svg]

## Key Features

- **Autonomous AI Agent (v3.0):** Automatically drafts cited RAG replies and auto-resolves confident tickets (`>= 0.85` confidence) across portal, email, widget, and WhatsApp channels.
- **Workflow Engine (v2.0):** If/else **Trigger Rules** (auto-tag, auto-priority, auto-status, auto-assign) and **1-Click Macros** managed at `/workflows`.
- **Omnichannel Intake:**
  - Public branded **Customer Portal** (`/portal/[slug]`)
  - **Embeddable Live Chat Widget** (`/widget.js`) for any external website
  - **Inbound Email Webhook** (`/api/webhooks/inbound-email/<slug>/`)
  - **WhatsApp Webhook** (`/api/webhooks/whatsapp/<slug>/`)
  - Round-robin auto-assignment across workspace agents
- **CSAT Surveys:** 1-click customer satisfaction page (`/csat/[id]`) feeding live CSAT % into the Dashboard.
- **Ticket Management & Productivity:** Full thread, public replies, internal notes, SSE streaming AI replies, SLA timers, tags, priority/status filters, bulk updates, pagination, and CSV export.
- **Team, RBAC & Audit Logs:** Invite link (`/invite?token=...`) or temp password, `owner`/`admin`/`agent` roles, last-owner protection, password reset UI (`/reset-password`), branding/plan settings, and live Audit Logs.
- **Knowledge Base & RAG:** PDF/DOCX/TXT/MD upload, extraction, chunking, and cited retrieval with thumbs up/down feedback.
- **Security & Production Infra:** 12h JWT + refresh-token rotation/blacklist, DRF throttling, optional Sentry hook, PostgreSQL 16, Redis 7, Gunicorn, Nginx, DB backup script (`scripts/backup-db.sh`), pytest suite, and GitHub Actions CI.

## Embeddable Live Chat Widget

Add this line before `</body>` on any external site:

```html
<script
  src="[https://your-domain.com/widget.js](https://your-domain.com/widget.js)"
  data-org="your-workspace-slug"
  data-api="[https://your-domain.com/api](https://your-domain.com/api)"
></script>
```

## Local Setup

```bash
cp .env.example .env

# Backend
cd backend
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver 8000

# Frontend (new terminal)
cd frontend
npm install
npm run dev
```

## Run Tests

```bash
cd backend
pytest -v
```

## Production Deployment

```bash
cp .env.example .env
# Set DEBUG=0, strong SECRET_KEY, POSTGRES_PASSWORD, ALLOWED_HOSTS, and OPENAI_API_KEY
docker compose -f docker-compose.prod.yml up -d --build
```