# Progress Log

## 2026-12-03 — Day 1
- Environment: Windows 11, Node 26.13 / npm 11.20, uv 0.13.9 (Python via uv), git 2.56.
- Git initialized (`main`).
- Architecture and API contract v1 defined.
- Dukascopy datafeed probed: hourly/minute `.bi5` candle files are reachable, but the feed **rate-limits heavily** (HTTP 503 and connection timeouts after a short burst). The downloader has to throttle and back off.
- Team: Data Engineer (Sonnet) → `backend/`, Frontend Engineer (Sonnet) → `frontend/`, Lead (Opus) → docs, review, integration.

### Day 1 milestone: real-data chart working
- Backend (Data Engineer): ingestion (throttled downloader, bi5 decoder, validation), Parquet store and provenance, H1→H4/D1 resampler, `MarketDataService`, FastAPI contract v1. 38 pytest tests pass.
- Frontend (Frontend Engineer): Vite/React/TS/Tailwind v4 dark terminal UI, lightweight-charts v5 candlesticks, H1/H4/D1, zoom/pan, crosshair OHLC legend (UTC), provenance status bar, loading/error/NO_DATA states. 16 Vitest tests pass; build and lint are clean.
- Dukascopy throttled heavily (503s and timeouts). The Lead stopped all ingestion, including a retry loop the agent had started, and stopped the Data Engineer agent. The Lead added `--offline` (cache-only rebuild) and cut retries to 4 attempts.
- Real dataset, rebuilt offline from 45 cached monthly files: **H1 22,166 / H4 5,994 / D1 1,167 candles, 2023-01-02 → 2026-09-30 UTC**. Validation dropped 10,690 closed-market flat bars; 0 other issues. Spot check: D1 2024-12-31 close $2,624.26 matches the known year-end gold price.
- End-to-end verified through the Vite proxy: all endpoints, error codes, UTC alignment, H4/D1 consistency with H1, and a desktop screenshot of the real chart.

## 2026-12-03 — Phase 2: Backtesting MVP
- Lead (Opus 5.5) wrote `docs/BACKTESTING.md` (normative quant rules) and API contract v1.1 before any code. Then two Sonnet 5.5 teammates worked in parallel with strict file ownership: Backend Quant Engineer → `backend/**`, Frontend Engineer → `frontend/**`.
- Backend: `goldquant.backtest` (SMA-seeded EMA, Wilder RSI, `ema_cross`, `rsi_reversion`, bar-by-bar engine, metrics), `GET /api/v1/strategies`, `POST /api/v1/backtests`. 86 pytest tests pass (48 new).
- Frontend: Backtesting Workspace (config panel built from `/strategies` with live validation, metrics cards, equity + drawdown chart, sortable trade table, assumptions + disclaimer, Buy/Sell/exit markers on the candlestick chart, loading/error/empty states, responsive). 55 Vitest tests pass (39 new); lint and build are clean.
- Lead quant review: an independent hand-calculated 6-bar scenario (long → reversal → short → end-of-data) matched the engine to the cent: equity curve, both trades' net P&L ($743.00 / $153.00) and $14.00 commission. SL-first conflict fill verified (100.30). EMA/RSI matched independent formulas on 300 points. On real data: every trade's `entry_t` > `signal_t` (no look-ahead), and Σ trade net P&L = net profit.
- E2E on the real dataset (headless Edge through the Vite proxy): default EMA 20/50 on H4 → 113 trades, +38.40 %, Sharpe 0.44, max DD −69.66 %. The large drawdown is real exposure: gold ranged $1,808 → $5,549 in the dataset, against a $10k account. No console errors. Desktop and 390 px mobile layouts checked.
- Lead integration fix: the equity chart could not fit 5,994+ points (lightweight-charts default `minBarSpacing` 0.5 px). Set it to 0.01. The Vite proxy target can now be overridden with `GOLDQUANT_API_URL`.
- Clarified spec: gap TP fills (at the open) pay slippage; only intrabar TP limit fills are slippage-free.

## 2026-12-03/04 — Phase 3: Optimization & Overfitting Research
- **Pre-flight quant audit (Lead, `b0e679b`).** An independent rebuild of the EMA 20/50 H4 run from raw candles matched all 113 fills, P&L, the equity curve and the drawdown exactly. The +38.40 % / −69.66 % result is **valid**: peak $23,947.95 on 2026-01-29 (gold $5,548.76) → trough $7,265.95 on 2026-08-04 while long through gold's $1,476 fall; DD is measured from the running peak. Signals fill exactly one bar after the signal bar; bid/ask is consistent between fills and mark-to-market. Confirmed defects, fixed with regression tests: D1 Sharpe sign flip once equity < 0; D2 positions kept below zero equity (added a zero-equity stop-out + halt); D3 absurd order sizes (added a `max_leverage` 100× and 100-lot cap, counted).
- **Methodology first:** `docs/RESEARCH.md` + contract v1.3 before code. Then the same two Sonnet 5.5 teammates were reused (backend `backend/**`, frontend `frontend/**`).
- **Backend** `goldquant.research`: deterministic grid (limits, no truncation), cached and vectorized targets (equivalence-tested), chronological 60/20/20 split, prefix-only segment evaluation with `initial_target`, train ranking → validation selection → one frozen test, degradation and stability (Spearman, neighbour stability, n_trials), rolling/expanding walk-forward excluding the holdout, single-thread job worker (progress, cancel, time budget, 409 busy, local JSON results). 146 pytest tests pass.
- **Frontend**: Terminal | Research workspace switch; research config with live combination counts; progress/cancel; experiment summary; leaderboard; parameter heatmap; train/val/test comparison with degradation, stability and a gold buy-and-hold benchmark; three-segment equity; walk-forward folds and stitched OOS equity. Phase 2 follow-up: stop-out, capped entries, max leverage. 119 Vitest tests pass; lint and build are clean.
- **Lead verification on real data**: split indices and fold windows match independent formulas. The selected config's train/val/test metrics and 6 random candidates recomputed with the uncached Phase 2 strategy on true prefixes. Selection rule and Spearman re-derived. **Holdout isolation:** overwriting every test candle with random prices left all candidates and the selection byte-identical. Walk-forward fold 3 was independently re-optimized (same params, same OOS equity). Job lifecycle (busy 409, cancel, BUDGET_EXCEEDED, GRID_TOO_LARGE) was exercised on real data. Headless-Edge e2e: Terminal backtest (113 trades) → optimize → walk-forward → back to Terminal, no console errors.
- **Lead additions:** gold buy-and-hold benchmark per window and a regime warning. On the default EMA grid ~99 % of parameter sets were profitable in-sample, so the 2023–2026 gold uptrend drives results more than parameter choice. The walk-forward OOS was +114 % (2024-07 → 2025-12). Gold rose about +85 % over that same window and +137 % over the whole walk-forward region. *(Corrected in Phase 5: an earlier note compared the OOS return with the full-region change.)* Integration fixes: equity charts could not fit all segments (minBarSpacing), duplicate holdout warning.
- Default results (H4, EMA grid, 60/20/20): selected fast 15 / slow 20; Sharpe train 1.27 / val 2.07 / test 1.08; test +53.5 % while gold fell −4.0 % in the test window. Historical only: this does not make the strategy reliable.

## 2026-12-04 — Phase 4: Historical Paper Trading
- The Lead wrote `docs/PAPER_TRADING.md` and contract v1.4 first. The same two Sonnet 5.5 teammates implemented the backend (`backend/**`) and frontend (`frontend/**`) in parallel.
- **Interruption:** both teammates hit the 5-hour usage limit mid-phase, and the machine was restarted. Recovery (Lead, solo, no new agents): all uncommitted work was preserved and inspected. Backend core, store, service and routes, and the frontend workspace, were present. One core test had a wrong expectation (realized P&L after negative-balance protection is the true loss −20,570, not −10,000; the code was right). API tests and the README section were missing and have been added.
- **Backend** `goldquant.paper`: pure broker core (next-open market fills, BID/ASK fills per BACKTESTING §5, SL/TP on exit-side levels, SL-first, gap fills, margin at fill, linear-in-BID stop-out at 50 %, negative-balance protection → `blown`). SQLite store (WAL, one transaction per mutation, per-session lock). Replay service (cursor by timestamp, client-driven `advance`, finish/reset/delete, journal notes). 175 pytest tests pass (29 new: 19 core + 10 API).
- **Frontend**: Terminal | Research | Paper. Paper workspace: sessions, replay chart from revealed candles only, Next/Play/Pause/speed/auto-pause, order ticket with margin preview, pending orders, positions (SL/TP edit, close), account dashboard, summary, equity curve, journal with notes, events, assumptions. The Terminal is unmounted while Paper is active (no full-history data in the app). 139 Vitest tests pass; lint and build are clean.
- **Lead verification**: (1) No-leak API test scans every endpoint (session, candles incl. `limit`/`before_t`, advance, orders, trades, events, equity, list, errors) for times or prices beyond the cursor using marker candles. (2) Real H1 session from 2025-03-03, checked against an independent oracle: long with SL/TP filled at the next open and hit TP after 15 candles, net $145.32; short closed manually at the next open, net −$64.40; floating P&L and equity at the ASK mark; balance = initial + Σ net. (3) Real stop-out: 1-lot short on $2,000 at 500× during the 2025-04-21 rally liquidated at the solved b* = 3364.512 (equity 334.82 = 50 % × 669.64 margin), with spread + slippage on the fill. (4) Restart: a new service on the same DB returns an identical session. (5) Headless-Edge e2e: create → buy → next → play/pause → close → journal, zero `/ohlc` requests while in Paper, no candle beyond the cursor in any response, no console errors, Terminal intact afterwards. The test session was deleted from the local DB.

## 2026-12-04 — Phase 5: Final polish & portfolio preparation
- **Audit:** baseline green (175 backend, 139 frontend). A UI audit at 1440 px and 390 px found these problems: the mobile toolbar overflowed and the chart didn't fill the screen; the Paper form showed errors before any input; the header price placeholder appeared on non-Terminal workspaces; there was one 529 kB bundle; saved research results could not be re-opened.
- **Team:** Lead (Opus 5.5) plus two Sonnet 5.5 teammates with strict ownership. Frontend owned `frontend/**`. Docs owned `README.md` and the new `docs/CASE_STUDY|METHODOLOGY|SETUP|DEMO.md`. The Lead owned the backend, the contract, `docs/REPORTS.md`, screenshots, integration and the commit.
- **Research reports (Lead):** contract v1.5 and `goldquant.research.reports`. Reports are generated on demand from saved results (nothing is recomputed) as self-contained HTML (inline SVG, no scripts, strict CSP, print → PDF) or Markdown, from both the API and the CLI. They cover 11 sections: research question, provenance, strategy, parameters, periods, assumptions, metrics, benchmark, overfitting/stability, limitations and conclusions. Conclusions use fixed, cautious templates and flag holdout reuse. 9 new tests check every number against the saved file, along with escaping, path traversal and malformed files.
- **Frontend (teammate + Lead fixes):**
  - layout: responsive toolbar and chart; validation shown only after touch or submit; header label per workspace; shared loading/empty/error states with retry;
  - accessible metric tooltips (glossary); coverage/risk footer read from the API; higher contrast and a stronger focus ring; trade markers that don't rely on colour and simplify when zoomed out;
  - Saved reports panel (View / Open report / Markdown);
  - lazy-loaded Research, Paper and backtest panels, so the largest chunk is 428 kB (was 529 kB), plus memoised heavy views.
  - Lead integration fixes: View now scrolls to the re-opened result; the initial chart zoom is capped at ≥ 6 px per bar so phone candles stay legible (they blended to grey before).
- **Docs (teammate, reviewed by Lead):** portfolio README with a Mermaid architecture diagram, METHODOLOGY, SETUP (reproducibility and troubleshooting), CASE_STUDY and DEMO. The Lead checked the formulas and test claims against the code, and **corrected a Phase 3 statement**: the walk-forward OOS +114 % did not trail buy-and-hold over the same window. Gold rose ~+85 % in that window; +137 % was the whole region.
- **QA:** 184 backend and 180 frontend tests pass; lint and build are clean, with no chunk warning. A headless-Edge run covered terminal, backtest, saved optimize and walk-forward results, opening the report and printing it to PDF, the Markdown download, a new walk-forward job (it excludes the holdout, so no new holdout look), paper buy with SL/TP plus replay, mobile with no overflow, and the API error shape. It saw zero console errors and zero HTTP errors. QA paper sessions were deleted; the user's own session was kept. Screenshots are in `docs/screenshots/`. They show charts only; no dataset is included.

## 2026-12-04 — UX overhaul: Modern FinTech product experience
- **Audit (Lead):** `docs/UX_AUDIT.md`. Built from the running app at 375/768/1280/1920 px plus the source. Key findings:
  - research results were buried under Research;
  - parameter range inputs had no labels;
  - one gold accent meant action, selection and warning at once;
  - the 9-field Paper setup had no explanations;
  - destructive actions used two-click buttons;
  - header rows were duplicated.
- **Foundation (Lead, `8034171`):** navy/slate/blue tokens with a separate `warn` token, type/radius/shadow scale, `lib/theme.ts` for charts, and `app/navigation.ts` (workspace ids, cross-workspace intents, no-leak mounting rules).
- **Team:** two Sonnet 5.5 teammates with disjoint ownership inside `frontend/**`. The shell teammate had components, App, index.css, api, Overview and Library; the workspaces teammate had Terminal, backtest, chart, Research, Paper and the existing libs.
  - The user paused the team mid-way ("stop all"). On "continue", the stopped teammates could not be resumed. The shell work was complete; the Lead verified it and finished the remaining Paper integration solo:
    - wired the guided setup;
    - hand-offs from other workspaces and session resume;
    - ConfirmDialogs that state each consequence;
    - margin-call / blown / finished banners;
    - tabbed journal;
    - Play stops when hidden;
    - type and lint fixes.
  - The Lead also removed the gold alias (no `*-gold` classes remain), the duplicate Terminal footer and the repeated simulation notices, and fixed a Library placeholder that named a non-existent strategy.
- **Result:**
  - collapsible sidebar and mobile drawer across five workspaces (Overview, Trading Terminal, Quant Research, Paper Trading, Research Library);
  - Overview from existing endpoints only (coverage times, no prices);
  - Terminal: toolbar, Basic/Advanced backtest form, headline-first metrics, marker filter, paginated trades;
  - Research: Configure → Run → Compare → Interpret → Save/Export workflow, labelled From/To/Step range builder, conclusions first, export next to the result;
  - Paper: 4-step guided setup, distinct Buy/Sell, prominent margin banner, confirm dialogs;
  - Library: search, filters and sort, open / HTML / Markdown;
  - shared primitives in `components/ui` (`docs/DESIGN_SYSTEM.md`).
  - No backend, API contract, calculation or execution-rule changes.
- **QA:** 184 backend and 217 frontend tests pass; lint and build are clean (main chunk 273 kB, was 428 kB). A headless-Edge end-to-end run covered:
  - quick action → backtest and marker filter;
  - Library search, Markdown export, HTML report and open → Research conclusions;
  - Paper wizard → buy with SL/TP → step/play → navigate away and resume → Finish dialog (Escape closes) → finished banner → delete of the QA session.
  - The user's own session was opened read-only, never modified.
  - Zero console errors, zero HTTP errors, no candle beyond the cursor, zero `/ohlc` requests while Paper is visible (including Overview/Library/Research round-trips), no Terminal chart mounted with Paper, and no horizontal overflow at 375/768/1280/1920 px.

## 2026-12-04 — Cinematic Balanced UX/UI layer (C1–C4)
- **C1 foundation (`a88e7a3`, `941e955`):**
  - obsidian / blue / cyan / violet tokens with measured contrast (solid fills `#2F6FEB` for white text; UI loss text `#F25B5B`);
  - depth shadows and a static background tint;
  - motion utilities (`.gq-page`, `.gq-reveal`, `.gq-wipe`, `.gq-draw`, `.gq-pop`, `.gq-interactive`, `.gq-collapse`) and `lib/motion.ts`, with reduced-motion parity;
  - `docs/CINEMATIC_DESIGN.md` with baseline measurements and budgets;
  - shared `strategyLabel` helper.
- **C2 Overview (`92bf32b`):**
  - "Market Intelligence Core": a decorative WebGL1 torus-knot particle field. No 3D engine. Labelled as an abstract visual, not market data.
  - Rendered in a Web Worker on an `OffscreenCanvas` after measurement showed a 2.1 s UI-thread stall from cold context creation.
  - Animates only when Overview is active, visible and on screen, and motion is allowed. SVG fallback; resources released on unmount.
  - Overview rebuilt as a landing workspace: hero, quick-action cards, compact data status, recent research, paper sessions.
- **C3 workspaces (`4e6283f`, Sonnet teammate with disjoint files, then Lead review):**
  - Terminal: grouped toolbar, clearer legend, panel transitions.
  - Research: validated presets that only prefill; Simple/Advanced over one result; split comparison; one-time equity reveal.
  - Paper: grouped replay controls; distinct Buy/Sell; server-acknowledged order feedback.
  - Library: human names, previews, warning explanations.
  - Lead review fixed two issues:
    - a stale "Pending" acknowledgement stayed visible after the order had filled; it is now tied to the replay cursor;
    - the primary-button hover state was 3.2:1; it now darkens instead.
- **C4 QA:**
  - 184 backend and 274 frontend tests pass; lint and build are clean.
  - Headless-Edge e2e covered: Overview actions; backtest and marker filter; Library search, Markdown, HTML and open; research presets (no API calls); Simple/Advanced with warnings in both; a walk-forward run (no holdout use); and Paper wizard, Buy, Sell, Close, Play/Pause, resume, Finish dialog and Delete on QA sessions only.
  - Results: zero `/ohlc` requests while Paper is visible; no candle beyond the cursor; zero console errors; zero external requests; no overflow at 375/768/1280/1920; visible focus rings; zero running animations under reduced motion.
  - Performance results are in `docs/CINEMATIC_DESIGN.md` §6.
- The user's session "Session 2026-01-01" was not modified by this work. It was found already advanced and finished at 11:14 UTC through the user's own app, with no request from the test backend; the teammate confirmed it made no API calls.

## 2026-12-05 — Rebrand to QYNTRA and relocation
- **Brand:** GoldQuant Lab → **QYNTRA** — *Markets. Decoded.* · Quantitative Market Intelligence Platform. Entries above keep the old name as historical record.
- **Relocation:** the project was copied (robocopy, no mirror/delete) from `<projects>\goldquant-lab` to `<projects>\qyntra`. 7,891 files were verified by size, and the data files by SHA-256: 45 raw `.bi5`, the H1 parquet (22,166 candles), `meta.json`, `paper.db` and the 15 saved research results. `git fsck` was clean and HEAD was identical. `backend/.venv` was rebuilt with `uv sync --frozen`, because its editable install embedded the old absolute path. The original folder was left intact.
- **Changed:** header, mobile drawer (with tagline), document titles (`<Workspace> · QYNTRA`), Overview hero ("Markets. Decoded."), HTML title/meta description, frontend package name `qyntra-frontend`, OpenAPI title, report disclaimer, report download filename `qyntra-report-{id}.*` (contract v1.5.1), README and docs. The overview, terminal, library, backtest and report screenshots were refreshed.
- **Unchanged on purpose:** Python package `goldquant`, the `GOLDQUANT_*` env vars, API routes, DB schema, data paths, saved result ids, and all calculations and execution rules.
- **QA from the new path:** 184 backend and 274 frontend tests pass; lint and build are clean. Headless Edge visited all five workspaces: QYNTRA brand and titles everywhere, no "GoldQuant" in the UI, hero animating on Overview (paused elsewhere), zero console, HTTP and external errors, zero `/ohlc` requests while Paper was visible, no overflow at 1440 px or 390 px. Read-only API check on the user's session: no candle, trade, event or equity point beyond the cursor. The backtest rerun reproduced 113 trades and +38.40 %.

## 2026-12-05 — Golden Particle Core and Overview refinement
- **Skills:** `frontend-design` (already installed) and Anthropic's `webapp-testing` (installed at user scope after reading `SKILL.md` and auditing its script). See `docs/SKILLS_USED.md`.
- **Hero:** the torus-knot particle field became a 3D gold coin, still raw WebGL1 in the existing worker with no new dependency.
  - Lathe geometry with a raised rim, beveled edge and real thickness.
  - Per-pixel engraving: an original octagonal "Q" emblem, beads, dial ticks, reeded edge and a guilloché back.
  - Proof finish (mirror field, frosted relief) with GGX lighting against a procedural studio environment.
  - An occluded gold-dust orbit with short trails, pointer tilt, and a hover brightening.
  - Quality tiers with an adaptive downgrade, and an SVG coin fallback. Details are in `docs/CINEMATIC_DESIGN.md` §4.
- **Overview UI:**
  - A larger hero (440–480 px on desktop): a 34–52 px headline, plain-language copy, and a gold primary CTA.
  - Data facts moved below the actions.
  - Quick actions became one joined panel, with explicit action labels in place of arrows.
  - Inset focus rings: a global unlayered `:focus-visible` rule had pushed the outline outside the clipped panel.
- **QA:**
  - 184 backend and 280 frontend tests pass (10 new tests for coin math and geometry); lint and build are clean.
  - Headless Edge at 375/768/1280/1920: coin rendered, no overflow, no console errors, no external requests.
  - Reduced motion gives a still frame; `--disable-gpu` gives the SVG fallback; the hero pauses outside Overview; pointer tilt was verified.
  - All five workspaces load. There are zero `/ohlc` requests while Paper is visible, and the user's paper sessions are listed and unmodified (read-only checks only).
  - Measurements are in `docs/CINEMATIC_DESIGN.md` §7.

## 2026-12-05 — Obsidian Champagne design system
- **Skills:** the already-installed `frontend-design` (design plan and restraint review) and `webapp-testing` (Playwright QA). Nothing new was installed.
- **Tokens first:**
  - `index.css` and `theme.ts` moved to obsidian neutrals with champagne `primary` (fills, hover, pressed) and `on-primary` ink.
  - New tokens: `champagne`, `info`/`info-soft`, `down-soft`, `field` and `hero`.
  - The body tint, hairline and `glow` are now warm.
  - The token names were kept, so about 75 usages followed without a global replace.
- **Targeted component changes:**
  - Every white-on-fill spot now uses dark ink.
  - The hardcoded light-blue and red text hexes became tokens.
  - Info banners, running jobs and pending orders use blue `info`, not gold.
  - The Badge gained an `info` tone; Library kind badges are neutral.
  - Row actions (Library "Open result", finished paper sessions) are secondary, so gold stays one primary action per view.
  - Secondary quick-action links are champagne.
  - The `gold` button variant was folded into `primary`.
  - Inputs got a ≥ 3:1 boundary.
  - Non-P&L chart lines (backtest equity, paper equity, paper entry level, the train series) moved from bright blue to `info` blue.
- **Unchanged:** candles, markers, up/down, Buy/Sell, amber warnings, red danger, the categorical series identities, the WebGL coin, and all calculations, APIs, data and sessions.
- **QA:**
  - 184 backend and 280 frontend tests pass; lint and build are clean (main JS 89.52 kB gzip, was 89.60; CSS 9.47 kB, was 9.80).
  - Headless Edge across all five workspaces at 375/768/1280/1920: no console, HTTP or external errors, no overflow, zero `/ohlc` requests while Paper is visible.
  - Coin: it animates, pauses outside Overview, renders a still frame under reduced motion and the SVG fallback with `--disable-gpu`; p95 16.9 ms.
  - Keyboard: the tab order is intact and every focus ring is champagne (9.9:1).
  - The user's paper session was viewed with a network guard that aborts any non-GET request. None was attempted.
  - Contrast table: `docs/DESIGN_SYSTEM.md`.
- **Screenshots refreshed:** overview, overview-mobile, overview-fallback, terminal, backtest, mobile, library, research-walkforward and paper. This also clears the old "GoldQuant Lab" header from `paper.png` and `research-walkforward.png`.


## 2026-12-06 — Final audit and GitHub readiness
- Full report: `docs/FINAL_AUDIT.md`. Verdict: **READY WITH CONDITIONS**, with no P0 findings.
- **Security:** the history scan found no secrets, credentials or market data in any commit.
- **Verified:**
  - Quant checks: 15/15 independent checks pass, the walk-forward window property check passes, and API OHLC matches an independent resample exactly.
  - Paper API: 23/23 checks pass, covering the lifecycle and no-look-ahead.
  - Browser e2e of all five workspaces ran on an isolated temporary data root. The user's `paper.db` and the 15 research files were verified unchanged by hash.
- **Fixed:**
  - The ingest logs are untracked and `*.log` is ignored.
  - Two stale screenshots were recaptured.
  - The README hero description and the case-study "open source" wording were corrected.
- **Open (user decisions):** the commit author email, an optional history clean-up, the licence choice, and confirming the Dukascopy terms for the derived figures in the screenshots.
