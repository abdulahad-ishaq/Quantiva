# Quantiva — AI-Powered Financial Intelligence Agent

**Understand Markets. Discover Signals.**

Quantiva is an AI-powered financial intelligence platform focused on the **Pakistan Stock Exchange (PSX)**, combining real-time market data, macro benchmarks (USD/PKR & Brent Crude), live geopolitical/financial RSS intelligence, quantitative technicals, and an autonomous **Google Gemini** tool-using research agent.

Built for the **DevFest Pakistan 2026 Buildathon — Agents of Change**.

---

## Key Capabilities

- **Autonomous AI Intelligence Agent (`AI Intelligence`)**: Multi-step Gemini function-calling orchestrator executing 7 Zod-validated backend tools (`get_market_overview`, `get_stock_data`, `search_financial_news`, `get_economic_indicators`, `analyze_sector_impact`, `compare_historical_events`, `generate_intelligence_report`) with expandable step-by-step tool traces, source timestamps, and 8-section structured reports.
- **Public Demo Mode & Live Mode**: Runs publicly without requiring login for rapid evaluation, with an explicit **Demo Mode** toggle (`DEMO DATA — NOT LIVE MARKET DATA`) when reproducible sample fixtures are desired.
- **PSX Terminal & Analytics**: Live Market Overview, Markets & Dossier charts, PSX Screener, Multi-source RSS Intelligence Feed, Backtesting engine, Paper Trading simulator, Personal Watchlists & Alerts, and Investigation History.
- **Firebase Auth & Firestore Persistence**: Optional Google Sign-In persists watchlists, alerts, paper portfolios, reports, and saved AI investigations under strict owner-only `firestore.rules`.

---

## Architecture Overview

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Recharts, Lucide Icons (`src/`)
- **Backend**: Express + Vite middleware server (`server.ts`, `server/routes/`, `server/services/`)
- **AI Orchestration**: Google `@google/genai` Function Calling wrapped in an ADK-compatible `AgentOrchestratorAdapter` (`server/services/intelligenceAgentService.ts`) — see [`docs/AGENT_ARCHITECTURE.md`](./docs/AGENT_ARCHITECTURE.md)
- **Database & Auth**: Firebase Auth + Cloud Firestore (`firebase-blueprint.json`, `firestore.rules`)
- **Cloud Compatibility**: Structured Google Cloud Logging JSON output (`server/services/logger.ts`) and Cloud Run production `Dockerfile`

---

## Data Providers & Known Limitations

- **Equities, FX & Commodities**: Yahoo Finance v8 Chart API (`OGDC.KA`, `PSO.KA`, `SYS.KA`, `MEBL.KA`, `PKR=X`, `BZ=F`, etc.).
- **KSE-100 Index**: Primary fetch via Yahoo Finance (`^KSE`) with PSX DPS fallback (`dps.psx.com.pk`); if external providers block or fail in a runtime environment, the UI explicitly displays `UNAVAILABLE` and records the gap in `dataLimitations` rather than fabricating index values.
- **SBP Policy Rate, CPI & FX Reserves**: Not retrieved from a dedicated State Bank of Pakistan API in this MVP; the economic indicators tool explicitly reports this coverage boundary.
- **News & Geopolitics**: Live RSS feeds (Dawn Business, Business Recorder, BBC Business, Al Jazeera, WSJ Markets) ranked and scored with rule-based financial sentiment, sanitized against prompt injection.

---

## Environment Variables

Copy `.env.example` to `.env` for local development (never commit secrets):

| Variable | Required | Description |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Yes (for AI Agent & Assistant) | Server-side Google Gemini API key |
| `GEMINI_MODEL` | No | Overrides default Gemini model (`gemini-4-hydrogen`) |
| `GOOGLE_CLOUD_PROJECT` | No | Optional GCP project ID included in structured logs |
| `PORT` | No | Server listen port (default `3000`; set automatically by Cloud Run) |
| `ALLOWED_ORIGINS` | No | Optional comma-separated additional CORS origins for `/api/*` |

---

## Local Development & Testing

```bash
# Install dependencies
npm install

# Run full-stack Express + Vite server on port 3000
npm run dev

# Type-check and lint
npm run lint
npm run lint:rules

# Run automated validation, security & tool tests
npm test

# Production frontend build
npm run build
```

---

## Deploying to Google Cloud Run

A production multi-stage `Dockerfile` is included at the repository root.

```bash
# Build and deploy from source to Google Cloud Run
gcloud run deploy quantiva \
  --source . \
  --region asia-south1 \
  --allow-unauthenticated \
  --set-env-vars "NODE_ENV=production,GEMINI_MODEL=gemini-4-hydrogen" \
  --set-secrets "GEMINI_API_KEY=GEMINI_API_KEY:latest"
```

---

## Disclaimer

Quantiva is an informational and educational financial intelligence tool. All outputs, sector impact assessments, and quantitative signals are for research and simulation purposes only and do **not** constitute investment, tax, or legal advice.
