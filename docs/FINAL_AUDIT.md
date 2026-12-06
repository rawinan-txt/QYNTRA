# QYNTRA final audit: product, security and GitHub readiness

Date: 2026-12-06 · Audited commit: `8ed30f5` (19 commits, branch `main`, no remote configured) · Auditor: Claude Code (Lead)

## 1. Executive summary

**Readiness: READY WITH CONDITIONS.**

- **P0: none.** The audit found no secrets, credentials, tokens or private keys in the working tree or in any of the 19 commits. No market data, `paper.db` or research results were ever committed.
- **Quantitative core verified independently.** 15/15 checks pass against hand or library reference implementations: EMA, RSI, Sharpe, drawdown, next-open fills, costs, leverage cap and stop-out. Walk-forward windows are chronological in all 5,500 property cases. The paper API passed 23/23 lifecycle and no-look-ahead checks against the stored parquet.
- **All five workspaces work end to end**, tested on an isolated temporary data root. There were no console errors, 5xx responses or external requests, and no page overflow at 375, 768, 1280 or 1920 px.
- **Four P1 items fixed in this commit:**
  - The tracked ingest logs (they expose a local path) are now untracked and `*.log` is ignored.
  - Two README screenshots that still showed the old brand were replaced.
  - An outdated hero description in the README was corrected.
  - A misleading "open source" claim in the case study was reworded.
- **Conditions before publishing, all your decisions:**
  - the commit author email in history;
  - optional history clean-up for the two logs;
  - a licence choice;
  - confirming the Dukascopy terms, including whether the screenshots with derived figures may be shown.

  See §7.

## 2. Scope and safety measures

- **No deployment, push, remote, GitHub repository or history rewrite.** The `goldquant` package was not renamed. No calculations were changed. No dependencies were added to the project.
- **Isolated testing.**
  - Every write test ran against a second backend on port 8001 with `GOLDQUANT_DATA_DIR` pointed at a temporary copy of the parquet files in the session scratchpad.
  - It started with zero paper sessions and zero research results.
  - Every temporary session was deleted, and the temporary root was never in the repository.
- **User data untouched (verified by hash after testing).**
  - `backend/data/paper/paper.db` SHA-256 `9533e6cf…07eb1b` is unchanged.
  - All 15 files in `backend/data/research/` are unchanged (`sha256sum -c`).
- **Holdout not re-evaluated.**
  - The only research job run was a walk-forward preset on the temporary root.
  - The optimization screenshot shows the existing saved result `rj_184ee571`, opened through a read-only GET.
- **Local tools only.** No code or secrets were sent to external scanners. One web search covered the public Dukascopy terms.

## 3. Tests performed

| Area | Method | Result |
|---|---|---|
| Backend unit/integration | `uv run pytest -q` | 184 passed, 1 warning (Starlette `httpx` test-client deprecation, third-party) |
| Frontend unit | `npm test` (Vitest) | 280 passed |
| Lint / types / build | `npm run lint`, `npm run build` (tsc + Vite) | 0 problems; build clean |
| Indicator & metric correctness | Independent script against pandas `ewm`, a hand-written Wilder RSI, numpy Sharpe/drawdown | 15/15 pass |
| Engine execution rules | Hand-computed long and short round trips: signal on bar j fills at open[j+1]; long at ask+slip, exit at bid−slip; commission per side; leverage cap 98.03 lots; stop-out at equity 0 then halt | Pass |
| Causality | Changing future prices leaves past EMA and RSI identical | Pass |
| Walk-forward windows | `fold_windows` over 5,500 parameter cases: train precedes test, tests contiguous and non-overlapping, rolling train length constant | 0 violations |
| OHLC API vs stored data | H1/H4/D1 from `/api/v1/ohlc` vs an independent UTC-bucket resample of the parquet | max abs diff 0.000000; UTC-aligned; strictly increasing |
| Paper lifecycle (API) | Create, pending order, next candle, fill at BID open + spread + slippage, mark at BID close, margin, SL/TP edit, close, balance reconciliation, journal note, stop-out, invalid lots, finish, refuse after finish, reset, delete | 23/23 pass |
| Paper no-look-ahead | Every `t`/`entry_t`/`exit_t` in candles, advance, trades, equity and events ≤ cursor; `before_t` far in the future still capped | Pass |
| Browser e2e (headless Edge, isolated stack) | Overview; Terminal H1/D1/H4 switching (140–336 ms) with OHLC legend; default H4 EMA 20/50 backtest reproduces **113 trades / +38.40 %**; walk-forward run; Library search, Markdown download, HTML report, Open result; Paper wizard → buy → next → play/pause → close → journal → finish/reset/delete confirmations | All functional checks pass (3 first-run failures were wrong selectors or timing in the test script, re-verified separately) |
| Network hygiene | Request listeners across all workspaces | 0 external requests, 0 console errors, 0 5xx, 0 `/ohlc` requests while Paper is visible |
| Responsive | All workspaces at 375/768/1280/1920 | No horizontal overflow |
| Hero coin | Normal / `prefers-reduced-motion` / `--disable-gpu` | Animates (init ≈ 1–2.8 s off the main thread) / still frame / SVG fallback; stops animating outside Overview |
| Performance | Frame sampling at 1440 px; build output | p50 16.7 ms, p95 16.8 ms, 0 frames > 25 ms; heap 4 → 5 MB after workspace cycles; main JS 89.52 kB gzip, lightweight-charts 57.97 kB gzip, CSS 9.47 kB gzip, hero 1.38 kB + worker 15.87 kB raw |
| Secrets | Pattern scan of the tree and of `git log -p` over all commits (keys, tokens, passwords, private keys, `.env`, connection strings) | None. Hits were only design "tokens" and `resetToken` |
| Data in history | `git log --all --name-only` for `.parquet`, `.bi5`, `.db`, `.csv`, research JSON | None ever committed |
| Outbound network in code | grep for URLs and HTTP clients | Only the Dukascopy datafeed (ingestion, run manually) and localhost CORS origins |
| Dependency licences | `package-lock.json`, installed Python metadata | Runtime: React/ReactDOM/scheduler (MIT), lightweight-charts (Apache-2.0), fancy-canvas (MIT). Dev tree: MIT/ISC/BSD/Apache/0BSD/BlueOak, 12 MPL-2.0 (build tooling only), 1 CC-BY-4.0 (data package). Backend: FastAPI, pydantic, pytest (MIT); pandas, numpy, uvicorn, starlette, httpx (BSD); pyarrow (Apache-2.0). No GPL/AGPL. |

## 4. Findings

### P0: blocks publication
None.

### P1: should be fixed or decided before publication

| ID | Finding | Evidence | Status |
|---|---|---|---|
| P1-1 | Ingest logs are tracked. They hold per-month row counts and tracebacks with a local absolute path (`C:\Users\<user>\goldquant-lab`). They contain no prices or secrets. | `backend/ingest3.log`, `backend/ingest4.log`, added in `c4a0c88` | **Fixed in the working tree.** Untracked (`git rm --cached`, files kept on disk) and `*.log` added to `.gitignore`. **They remain in history**: removing them needs a history rewrite (your decision, §7). |
| P1-2 | The commit author email is a personal address on all 19 commits and would be public on GitHub. | `git log --format=%ae` (value deliberately not repeated here) | **Your decision.** Use GitHub's noreply address for future commits. Changing past commits means rewriting history. |
| P1-3 | Two README/DEMO screenshots showed the old "GoldQuant Lab" header and pre-champagne colours. | `docs/screenshots/paper-confirm.png`, `research-optimize.png` | **Fixed.** Recaptured on the isolated root (temporary session deleted; read-only view of the saved result). |
| P1-4 | The README described the hero as an "abstract, decorative WebGL visual", which no longer matches the shipped gold coin. | `README.md:13` | **Fixed.** |
| P1-5 | The case study said "Everything is local and open source", but the repository has no licence and the data is not open. | `docs/CASE_STUDY.md:11` | **Fixed.** Reworded to "built with free, open-source tooling" plus the licence caveat. |
| P1-6 | Data licensing is unconfirmed. No explicit Dukascopy licence for this use was found, and the public disclaimer pages do not grant redistribution. The repo ships no data. However, the README screenshots and DEMO show charts and figures derived from the data (for example the +53.48 % test return), while `docs/SETUP.md` says reports derived from the data should be kept private. | Dukascopy legal pages; `docs/SETUP.md:55,94`; `README.md:28-33` | **Your decision.** Confirm the terms, or accept the low risk of small derived visuals in a non-commercial portfolio and make the SETUP wording consistent. |
| P1-7 | No licence file. Default copyright applies: others may view the code on GitHub, but may not legally copy, modify or reuse it. | No `LICENSE`; `README.md:154` states All Rights Reserved | **Kept as All Rights Reserved**, as instructed. Your decision. |

### P2: minor or cosmetic

| ID | Finding | Evidence | Recommendation |
|---|---|---|---|
| P2-1 | A personal Windows folder name appeared in two docs. | `NEXT_STEPS.md:51`, `PROGRESS.md:119` | **Resolved in the publication candidate**: replaced with `<projects>\…` in every commit (§9). |
| P2-2 | "GoldQuant" still appears 100+ times in the repo. Classified: **internal** (package, env vars, CLI commands in README/SETUP/States.tsx, tests, `pyproject`), **historical** (PROGRESS entries before the rebrand, README §"formerly"). **No public-facing UI or report string** uses the old brand. | `git grep -i goldquant` | Keep. A rename is a separate tested migration (NEXT_STEPS). |
| P2-3 | `docs/SETUP.md` calls the data "licensed data". No explicit licence was found, so this can read as a stronger claim than intended. | `docs/SETUP.md:55,94` | Reword to "third-party data" when you settle P1-6. |
| P2-4 | Third-party test deprecation: Starlette recommends `httpx2` for `TestClient`. | pytest warning | Ignore until FastAPI/Starlette pin it. Not a runtime issue. |
| P2-5 | The backtest equity chart sets `attributionLogo: false`. The main and paper charts show the TradingView logo, which satisfies lightweight-charts' attribution requirement for the app. | `EquityChart.tsx:34`, `ChartView.tsx:59`, `PaperChart.tsx:53` | Optionally add a "Charts by TradingView Lightweight Charts" line to the README credits for belt-and-braces attribution. |
| P2-6 | Visual QA used Edge (Chromium) only. | Test logs | Spot-check Firefox and Safari before showcasing. |
| P2-7 | The coin needs ≈ 1–2.8 s to initialise on a cold start (shader compile and engraving bake, in a worker). The page is interactive throughout, with a static first frame. | `data-init-ms` | Acceptable. Documented in `docs/CINEMATIC_DESIGN.md`. |
| P2-8 | The original GoldQuant Lab backup folder still exists on disk. | `NEXT_STEPS.md` | Not deleted, as instructed. Remove manually when you no longer need it. |

## 5. Quantitative correctness notes

- **Fills.** Signals are computed on closed bars and fill at the next open, so there is no same-bar execution. The engine and the paper broker share the conventions in `docs/BACKTESTING.md` and `docs/PAPER_TRADING.md`. BID is stored; ASK = BID + spread; longs are marked at the bid and shorts at the ask.
- **SL/TP ambiguity.** When a candle touches both levels, the stop is assumed first (pessimistic). Gaps through a level fill at the open.
- **Stop-out.** The level is solved where equity reaches 0, then trading halts. After a gap, final equity can be slightly negative. This is documented (BACKTESTING §7) and was observed by the independent check.
- **Research.**
  - Optimization selects on train and validation; the holdout is evaluated once per job.
  - Repeated holdout looks are counted and surfaced as a warning, which the saved result shows ("evaluated by 2 earlier optimize jobs").
  - Walk-forward folds are chronological with no overlap.
  - `plan.py` refuses a holdout shorter than `MIN_SEGMENT_BARS`.
- **Regime dependence (methodological, not a bug).** The data is one strongly trending gold history (2023–2026), so strategy results are regime-dependent. The app says so in its conclusions and the README limitations.

## 6. Fixes applied in this commit

- `.gitignore`: ignore `*.log`. `backend/ingest3.log` and `backend/ingest4.log` were removed from the index only; the files are still on disk.
- `README.md:13`: accurate hero description.
- `docs/CASE_STUDY.md:11`: removed the "open source" claim and added the licence caveat.
- `docs/screenshots/paper-confirm.png` and `research-optimize.png`: recaptured with the QYNTRA brand and the Obsidian Champagne theme.
- `NEXT_STEPS.md`: closed the screenshot follow-up and updated the stale bundle-size note.
- `docs/FINAL_AUDIT.md`: this report.

No source code, calculations, API or tests were changed.

## 7. Remaining steps before publication (your decisions)

1. **Author identity.** Set `git config user.email <your GitHub noreply address>` for future commits.
2. **History.** Decide whether to rewrite history (for example with `git filter-repo`) to change the author email on the 19 existing commits and drop the two logs. This is destructive: do it on a fresh clone, before the first push. It is not needed if you accept the email being public and the low-risk logs remaining in history.
3. **Licence.** Keep All Rights Reserved (people can view the code but not reuse it), or add a licence you choose.
4. **Data terms.** Confirm that the Dukascopy terms allow showing derived charts and figures in a public portfolio, or replace those screenshots with ones that show no figures. Then align the `docs/SETUP.md` wording (P2-3).
5. **Optional.** Generalise your folder name in `NEXT_STEPS.md` and `PROGRESS.md` (P2-1), and spot-check Firefox and Safari (P2-6).
6. **Publish.** Create the GitHub repository yourself, add the remote and push. Before the first push, run `git ls-files | grep -E "data/|\.db$|\.parquet$|\.log$"` and expect no output.

## 8. Remaining limitations

- No browser outside Chromium and no physical mobile device was tested. Mobile layouts were checked with emulated viewports.
- The Dukascopy licence status is based on public pages only. No legal review was done.
- Performance was measured on one development machine with a hardware GPU.
- The backtester and paper broker use idealised fills (constant spread, no swap or financing, no partial fills), as documented.

## 9. Addendum: publication candidate (2026-12-06)

The publication candidate is a separate local clone. History was rewritten there only; the original working repository was not modified.

- **Identity.** All 20 commits now use the GitHub noreply address for both author and committer. The name `rawinan-txt` (the GitHub username) was kept. Commit messages, order, and author and committer dates are unchanged (verified line by line).
- **Logs.** `backend/ingest3.log` and `backend/ingest4.log` were removed from every commit with `git-filter-repo`. Their blobs no longer exist in the object store. Resolves P1-1.
- **Paths.** The personal folder prefix was replaced with `<projects>\` in every commit. No personal paths, home directories or email addresses remain in any blob. Resolves P2-1.
- **Screenshots (P1-6).** Only the Overview and coin images remain in the current tree. `overview.png` and `overview-fallback.png` were cropped above the panels that showed a research figure. The other nine screenshots, which showed prices, P&L or research results, were removed, and README/DEMO now explain why. The nine images were then removed from every commit as well (42 historical blobs, none still in the object store).
- **Wording (P2-3).** "Licensed data" was replaced with "third-party market data" in SETUP, RESEARCH, DEMO and backend/README.
- **Licence.** Still All Rights Reserved; no licence file was added (P1-7).
- **Checks.** `git fsck --full --strict` is clean, there are no remotes, and no market data, databases, research JSON, logs or secrets exist in any commit.

- **Kept images: older versions checked.** All 12 historical versions of the four kept images were inspected. Seven older versions of `overview.png` and `overview-fallback.png` (before the final crop) show research figures from the Recent research and Paper sessions panels. Three show readable test Sharpe, test return, profitable folds and simulated equity; four show a partly cut-off profitable-folds line. They contain no personal information. The current versions, both `overview-mobile.png` versions and `overview-coin.png` are clean.

Remaining conditions:
1. Decide whether to replace the seven older `overview.png` / `overview-fallback.png` versions in history (for example, with the current cropped images) before the first push. Until then, this history should not be published if the data terms are unconfirmed.
2. Confirm the Dukascopy terms.
3. Create the GitHub repository and push yourself.
