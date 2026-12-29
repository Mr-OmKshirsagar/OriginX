# OriginX

OriginX is a full-stack misinformation analysis platform with a FastAPI backend and a React + Vite frontend.

It includes:

- Claim verification with evidence-backed scoring.
- URL/domain risk and propagation analysis.
- Trusted-source trending news aggregation.
- Real-time dashboard and history views backed by Supabase records.

## Readiness milestone

See [National hackathon readiness](docs/NATIONAL_HACKATHON_READINESS.md) for the actual feature scope, test plan, privacy defaults and reproducible judge demo. Claim DNA Lab at `/claim-dna` runs independently of third-party providers. Verification is stateless by default; persistent shared history is opt-in for fictional demo data only. Do not use the old anonymous database policy or expose service-role credentials.

## Multilingual Claim DNA (Phase 1)

The lab can compare related narrative candidates in English, Hindi and Marathi using a locally provisioned multilingual E5 model. Token-overlap mode remains available without model weights, credentials or external inference. See the [benchmark and setup guide](docs/CLAIM_DNA_SEMANTIC.md) for measured results, limitations and CPU model installation. Similarity does not establish truth or origin.

## Evidence Intelligence Graph (Phase 2)

The `/evidence-graph` workspace maps provider-returned article snippets, exact passage cues, source attribution, possible shared reporting, publication dates, and local Claim DNA variant links. A fictional demo is explicitly labeled and works without an API key. The graph is also available in Verify Claim. See [workflow, API and limitations](docs/EVIDENCE_INTELLIGENCE_GRAPH.md).

## Narrative Evolution (Phase 3)

The `/narrative-evolution` workspace replays timestamped observations, deduplicates platform-scoped records, compares narrative variants, inspects explicit parent references and measures sample-only reply activity. Use its fictional demo, authorized JSON import or bounded Reddit collection. See [method and demo](docs/NARRATIVE_EVOLUTION.md).

## Risk Alerts (Phase 4)

The `/risk-alerts` workspace detects review-worthy activity changes in declared, comparable historical windows, explains baseline and wording-cue rules, conditionally projects the next window and compares its replay error with a persistence baseline. Fictional scenarios include a surge, steady activity and an explicit coverage gap; no background monitoring or calibrated prediction is claimed. See [method, results and API](docs/RISK_ALERTS.md).

## Architecture

- `backend/`: FastAPI API server, services, Supabase integration, tests.
- `frontend/`: React UI with route-based pages and API service layer.
- `backend/sql/init_supabase.sql`: schema + policies for `claims` and `verification_history`.

## Prerequisites

- Python 3.11+
- Node.js 18+ (20 LTS recommended)
- npm 9+
- Optional: a dedicated Supabase synthetic-demo project (URL + backend-only service-role key)

## Quick Start

### 1) Backend

```bash
cd backend
python -m venv .venv
# Windows PowerShell
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt -r requirements-dev.txt
```

Create `backend/.env` from `backend/.env.example` and set optional demo persistence values only if needed:

- `SUPABASE_URL`
- `SUPABASE_KEY` (service-role key, server only)
- `ORIGINX_SHARED_DEMO_HISTORY=true` (only for synthetic data)

Recommended for local frontend integration:

- `BACKEND_CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173`

Run backend:

```bash
uvicorn app.main:app --reload
```

Backend base URL: `http://127.0.0.1:8000`

### 2) Frontend

```bash
cd frontend
npm install
```

Create `frontend/.env` (or `.env.local`) and set:

```text
VITE_API_BASE_URL=http://127.0.0.1:8000
```

Run frontend:

```bash
npm run dev
```

Frontend URL (default): `http://localhost:5173`

## Real-Time Product Behavior

- Dashboard (`/dashboard`)
  - Uses database-backed summary endpoint.
  - Auto-refreshes every 30 seconds.
  - Trending Topics are derived from live trending news topics.

- History (`/history`)
  - Reads latest verification records from database.
  - Auto-refreshes every 30 seconds.
  - Supports search, status filter, and sorting on live records.

- Verify Claim (`/verify`)
  - Calls backend verification API.
  - Persists generated verification into `verification_history`.

- URL Investigation (`/url-investigation`)
  - Uses domain-security and Reddit propagation APIs.
  - Refreshes analysis view periodically on the page.

- Trending News (`/trending`)
  - Uses trusted-source RSS aggregation.
  - Country/category aware.
  - Auto-refreshes every 30 minutes.

## Core API Endpoints

- `GET /health`
- `POST /verify-claim`
- `POST /verify-claim/final`
- `GET /dashboard/summary`
- `GET /history/verifications`
- `POST /analysis/claim-dna` (auto, semantic or lexical mode)
- `POST /analysis/evidence-graph` (live or explicitly synthetic)
- `POST /analysis/narrative-evolution` (fictional, submitted or Reddit sample)
- `POST /analysis/risk-alerts` (fictional or authorized submitted monitoring windows)
- `POST /analysis/domain-security`
- `POST /analysis/reddit-propagation`
- `GET /analysis/trending-news`

## Database Setup

Run the SQL script below in Supabase SQL Editor:

- `backend/sql/init_supabase.sql`

## Testing

Backend tests:

```bash
cd backend
pytest -q
```

Frontend production build:

```bash
cd frontend
npm run build
```

## API Documentation

When backend is running:

- Swagger UI: `http://127.0.0.1:8000/docs`
- ReDoc: `http://127.0.0.1:8000/redoc`
