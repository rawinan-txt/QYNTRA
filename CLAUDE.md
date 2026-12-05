# QYNTRA — Rules for Claude Code

QYNTRA is a **strictly personal, non-commercial portfolio project**: XAU/USD quantitative research and **historical** paper trading. No real-money trading, ever.

Brand: **QYNTRA** — *Markets. Decoded.* (formerly GoldQuant Lab). Internal identifiers keep the old name for compatibility: Python package `goldquant`, `GOLDQUANT_*` env vars, API routes, data paths. Do not rename them.

## PERMANENT CONSTRAINT — ABSOLUTE BUDGET: 0 THB ($0 USD)

Non-negotiable. Applies to every session, agent and subagent.

1. Never use paid APIs, services, hosting, databases, or infrastructure.
2. Never activate paid subscriptions or usage-based billing.
3. Never request credit card information.
4. Never enable automatic paid upgrades.
5. Prefer free, open-source, and locally hosted solutions.
6. Use real historical XAU/USD data only from sources whose terms permit our intended use.
7. If a free data source fails, investigate free and legally permitted alternatives.
8. Never substitute fabricated market data for real market data without explicitly labeling it as synthetic.
9. If a feature cannot be implemented at zero cost, propose a free alternative instead.
10. Never make purchases or activate billing without explicit user authorization.
11. Keep the project suitable for personal research and non-commercial portfolio demonstration.
12. Avoid publishing or redistributing third-party market datasets unless their licenses explicitly permit it.

When you delegate work to a subagent, include these rules in its prompt.

## Engineering rules
- UTC timestamps internally. Candle `t` = epoch seconds of the candle open.
- Validate downloaded data before storing it. Never commit market data: `backend/data/` is gitignored.
- `docs/API_CONTRACT.md` is the frontend/backend source of truth. Change it first, then the code.
- File ownership: `backend/**` belongs to the data/backend work, `frontend/**` to the UI work, and root docs belong to the Lead. Don't have two agents edit the same files at the same time.
- Write automated tests and avoid unnecessary dependencies. No AI price prediction yet.
- Commit working milestones. Keep the app runnable at every commit.

## Data source notes
- Primary: Dukascopy free historical datafeed (BID candles). Used for personal research only, stored locally and never redistributed. The feed rate-limits hard, so the downloader throttles and backs off.

## Key docs
`ARCHITECTURE.md`, `docs/API_CONTRACT.md`, `TASKS.md`, `PROGRESS.md`, `NEXT_STEPS.md`, `backend/README.md`.
