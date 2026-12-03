# Quantiva Autonomous Agent Architecture

Quantiva's intelligence centerpiece is a multi-step, tool-using financial research agent built with the **Google Gemini API** (`@google/genai` Function Calling) and designed around an **ADK-compatible orchestrator adapter** (`AgentOrchestratorAdapter` in `server/services/intelligenceAgentService.ts`).

---

## 1. Execution Flow (`POST /api/agent/investigate`)

1. **Request Validation & Guardrails**
   - Validated via Zod (`agentInvestigateRequestSchema`).
   - Protected by `agentLimiter` (`12` requests / `60s` per IP) in `server/middleware/security.ts`.
   - Publicly accessible via `optionalAuth` so Buildathon evaluators can test investigations immediately, while signed-in users can persist reports to Firestore.

2. **ADK-Compatible Orchestrator Adapter**
   - `AgentOrchestratorAdapter` defines a clean interface (`runInvestigation(...) => Promise<InvestigationResult>`).
   - `GeminiFunctionCallingAgentAdapter` implements the current loop using `@google/genai` (`ai.models.generateContent` with `tools: [{ functionDeclarations: AGENT_FUNCTION_DECLARATIONS }]`).
   - Replacing or delegating to an external Google ADK runtime requires only implementing a new `AgentOrchestratorAdapter`.

3. **Autonomous Multi-Step Tool Loop**
   - **Max Model Rounds**: `7`
   - **Max Tool Calls**: `10`
   - **Execution Timeout Guard**: `50,000 ms`
   - **Transient Retry**: Exponential backoff on transient `429`/`503` Gemini errors.
   - **Function Call Correlation**: Every `functionCall` part preserves its `id` and `name` in the corresponding `functionResponse` turn.

4. **Fallback Report Synthesis**
   - If the model completes tool gathering without invoking `generate_intelligence_report`, the orchestrator runs a strict JSON-schema synthesis pass over the actual tool outputs (`responseSchema`) so the UI still receives an 8-section structured report grounded strictly in observed data.

---

## 2. Registered Backend Tools (`server/services/agentTools.ts`)

| Tool | Purpose | Primary Data Sources |
| :--- | :--- | :--- |
| `get_market_overview` | PSX KSE-100 index status, session clock, advance/decline breadth, sector daily returns, top movers | Yahoo Finance, PSX DPS fallback, Demo fixture (if `demoMode: true`) |
| `get_stock_data` | Quote, OHLCV candles (`1mo`–`2y`), SMA-20/50, RSI-14, 20-day annualized volatility | Yahoo Finance historical chart API |
| `search_financial_news` | Keyword & sector search across financial/geopolitical RSS headlines with rule-based sentiment & impact tags | Dawn Business, Business Recorder, BBC Business, Al Jazeera, WSJ Markets |
| `get_economic_indicators` | USD/PKR FX rate, Brent Crude (`BZ=F`), plus transparent disclosure of SBP policy rate / CPI / FX reserve coverage | Yahoo Finance FX/Commodity charts + explicit data boundary notes |
| `analyze_sector_impact` | Maps macro shocks (PKR, oil, SBP rates) to PSX sectors (E&P, OMC, Power, Banking, Cement, Fertilizer, Tech) with live constituent quotes | Quantitative sector sensitivity matrix + live constituent quotes |
| `compare_historical_events` | Empirical return, max drawdown, and worst/best day comparisons over `6mo`, `1y`, `2y` | Yahoo Finance daily close series |
| `generate_intelligence_report` | Compiles the final 8-section evidence-backed intelligence report | Tool execution trace outputs only |

---

## 3. Data Integrity, Security & Prompt-Injection Defense

- **Zero Fabricated Market Data**: Unavailable external symbols or blocked feeds (`^KSE`, `SBP` direct APIs) return explicit `UNAVAILABLE` states and populate `dataLimitations` rather than guessing numbers.
- **Explicit Demo Isolation**: Sample datasets live in `server/services/demoDataProvider.ts`, run only when `demoMode: true`, and stamp `DEMO DATA — NOT LIVE MARKET DATA` across traces, sources, and banners.
- **Untrusted RSS Sanitization**: `sanitizeUntrustedText()` strips ASCII control characters and XML/role tags (`<system>`, `<instruction>`, `<assistant>`, `<user>`, `<tool>`, `<function>`) and wraps external headlines inside `<untrusted_external_news>` delimiters before entering model context.
- **Structured Cloud Logging**: `server/services/logger.ts` emits JSON logs compatible with Google Cloud Logging and automatically redacts secret-bearing keys (`apiKey`, `token`, `authorization`, etc.).
- **Firestore Owner Isolation**: Saved investigations at `/users/{userId}/investigations/{investigationId}` enforce `request.auth.uid == userId`, timestamp equality, and a `28 KB` payload cap in `firestore.rules`.
