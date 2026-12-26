# OrbitDesk

AI-powered, multi-tenant customer support helpdesk built with **Django REST Framework** and **Next.js 15**.

## Features

- **Multi-tenant Workspaces**: Strict organization-level data isolation across tickets, messages, knowledge base articles, and team members.
- **Ticket Management & Detail View**: Full conversation threads, public replies, internal team notes, status/priority updates, and agent assignment.
- **Knowledge Base & Cited AI Replies**: Upload PDF, DOCX, TXT, or MD documents (or paste text), auto-chunk and index content, and generate cited AI drafts with confidence scores and thumbs up/down feedback.
- **Team Management & Roles**: Invite members via shareable `/invite?token=...` links or temporary passwords, manage roles (`owner`, `admin`, `agent`), enforce permission guards, protect the last owner, and auto-unassign tickets on member removal.
- **Organization Settings**: Live workspace profile management (name, slug, timezone, monthly AI reply quota) with instant UI refresh.
- **Live Dashboard Metrics**: Real-time ticket counts, unassigned queue, resolution rate, priority distribution bars, AI helpfulness stats, indexed KB count, and team count.
- **Interactive AppShell**: Live workspace/user header, `⌘K` / `Ctrl+K` ticket search modal, notifications dropdown, dark/light theme toggle, and 12-hour JWT sessions.
- **Security Hardening**: Refresh-token rotation and blacklisting, DRF rate limiting (`anon`/`user` throttling), Django password validators, production HTTPS/HSTS config, and pytest isolation tests.

## Tech Stack

- **Backend:** Python 3.11+, Django 5.2, Django REST Framework, SimpleJWT, OpenAI SDK (Groq/OpenAI compatible), `pypdf`, `python-docx`, Gunicorn, `pytest-django`
- **Frontend:** Next.js 15 (App Router), React 19, TypeScript, `lucide-react`, custom CSS (dark & light themes)
- **Infra:** Docker, PostgreSQL 16, Redis 7, Nginx reverse proxy

## Local Development Setup

### 1. Environment Variables
```bash
cp .env.example .env
# Generate a strong SECRET_KEY
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

### 2. Backend (Django API)
```bash
cd backend
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver 8000
```

### 3. Frontend (Next.js)
```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`.

### 4. Run Tests
```bash
cd backend
pytest -v
```

## Production Deployment (Docker + PostgreSQL + Nginx)

```bash
cp .env.example .env
# Set DEBUG=0, strong SECRET_KEY, POSTGRES_PASSWORD, ALLOWED_HOSTS, and OPENAI_API_KEY
docker compose -f docker-compose.prod.yml up -d --build
```

## Key API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/auth/signup/` | Create user, organization, and owner membership |
| `POST` | `/api/auth/login/` | Obtain JWT access (12h) and refresh (7d) tokens |
| `POST` | `/api/auth/refresh/` | Rotate refresh token |
| `POST` | `/api/auth/accept-invite/` | Accept workspace invitation token |
| `GET` | `/api/me/` | Current user, role, and organization |
| `GET/PATCH` | `/api/organization/` | Read or update workspace settings (Owner/Admin) |
| `GET` | `/api/team/` | List members and pending invitations |
| `POST` | `/api/team/invite/` | Invite or add a team member (Owner/Admin) |
| `PATCH/DELETE` | `/api/team/members/<id>/` | Update role or remove member (Owner/Admin) |
| `DELETE` | `/api/team/invitations/<id>/` | Revoke pending invitation |
| `GET` | `/api/dashboard/` | Live workspace KPIs and breakdowns |
| `CRUD` | `/api/tickets/` | Tickets, `messages/`, `ai_reply/`, `ai_feedback/` |
| `CRUD` | `/api/articles/` | Knowledge articles, `upload/`, `reindex/` |