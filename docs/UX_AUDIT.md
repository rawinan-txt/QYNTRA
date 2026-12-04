# GoldQuant Lab — UX Audit (baseline `1360801`, 2026-12-04)

Method: I inspected the running app (real local data) at 375 / 768 / 1280 / 1920 px with headless Edge, read the frontend source, and traced each workflow end to end. At baseline, all four widths had no horizontal overflow and no console errors. Screenshots are kept locally, not committed.

Priority: **P1** blocks or confuses a core workflow · **P2** slows the user down or hurts hierarchy · **P3** polish.

## Navigation and structure
| # | P | Finding (observed) | Direction |
|---|---|---|---|
| N1 | P1 | Only three workspaces. Saved research results sit at the bottom of Research, below the empty state; on 1920 px there were 10 full-width cards to scroll through. There is no overview of what exists (data coverage, experiments, paper sessions). | Sidebar with Overview, Terminal, Research, Paper, Library. Saved results move to the Library. |
| N2 | P2 | Two header rows (brand bar + workspace tabs) on every screen. On a 375 px phone they take ~110 px before the chart starts. | One compact top bar plus a collapsible sidebar on desktop; a compact menu and bottom-style nav on mobile. |
| N3 | P2 | The workspace switch is a small 3-button pill mixed into the chart toolbar (Terminal) or a separate bar (Research/Paper), so its position differs between workspaces. | Same navigation location everywhere. |
| N4 | P3 | The data/risk footer is repeated per workspace, and Paper shows the simulation notice three times (badge, footer line, disclaimer). | One status/footer pattern; the simulation notice shown once, prominently. |

## Visual system
| # | P | Finding | Direction |
|---|---|---|---|
| V1 | P1 | One accent colour (gold) means "primary action", "selected", "warning" and "brand" at once. A warning banner and a Run button look alike. | Separate tokens: primary (blue) for actions and selection, warn (amber) for warnings, up/down for P&L only. |
| V2 | P2 | Chart and series colours are hardcoded hex values in 6 files (`#d4af37`, `#26a69a`, `#ef5350`, …), not tied to the theme. | `lib/theme.ts` mirrors the CSS tokens. |
| V3 | P2 | No shared primitives: buttons, inputs, cards and badges are re-declared with ad-hoc class strings in each feature (e.g. three different "secondary button" styles). | `components/ui`: Button, Field/Input/Select, Card, Badge, Dialog, Tabs, Stat, Table. |
| V4 | P3 | Very dense 11–12 px text throughout; section labels at 10–11 px uppercase. | Type scale with 13 px body; captions only for labels. |

## Trading Terminal
| # | P | Finding | Direction |
|---|---|---|---|
| T1 | P2 | The backtest form is one long column (strategy, period, capital, sizing, costs, risk), all always visible. | Basic (strategy, params, timeframe, period) vs Advanced (sizing, costs, SL/TP) sections. |
| T2 | P2 | Results push the chart up into a small strip. The ten metric cards share one visual weight, so return and drawdown look as important as commission. | Headline metrics first (return, max DD, Sharpe, trades), the rest secondary; a resizable or tabbed results area. |
| T3 | P3 | Buy, sell and exit markers can't be filtered. Up to ~200 markers overlap on H1. | Marker filter (entries, exits, both, none). |

## Quant Research
| # | P | Finding | Direction |
|---|---|---|---|
| R1 | P1 | The setup is one ~20-field form. The start/stop/step inputs of a parameter range have **no column labels** (just "5 · 50 · 5"). | Range builder with labelled From / To / Step and a live count; Basic and Advanced sections. |
| R2 | P2 | Results open with tables. The conclusion (did the choice hold up out of sample? warnings) is spread across sections. | Conclusion summary first (test vs train, regime warning, holdout reuse), then details. |
| R3 | P2 | No visible workflow: Configure → Run → Compare → Interpret → Save is implicit. | A stepper or section header showing the workflow. Export lives next to the result. |

## Paper Trading
| # | P | Finding | Direction |
|---|---|---|---|
| P1 | P1 | New session = one form of 9 fields with technical terms (stop-out %, slippage /oz), no explanation and no review step. | Guided 4-step setup: timeframe/date → balance → leverage & costs (with explanations) → review & start. |
| P2 | P2 | Margin call is only a small text event. It is easy to miss during Play. | A prominent margin banner on the account panel. |
| P3 | P2 | Reset, Finish and Delete sit together top-right with similar styling. Their consequences are not explained before the confirm click. | Distinct styles; confirmation dialogs that state the consequence. |
| P4 | P3 | Session list and setup share one column on tablet, so resuming needs scrolling past the form. | Sessions first when any exist; setup as a step flow. |

## Accessibility
| # | P | Finding | Direction |
|---|---|---|---|
| A1 | P2 | Faint text `#7d8794` on `#11151a` passes, but several 10 px labels are hard to read. | Minimum 11 px, contrast ≥ 4.5:1 on new surfaces. |
| A2 | P2 | Confirmations are inline two-click buttons with no dialog semantics or focus management. | Accessible Dialog (focus trap, Escape, labelled). |
| A3 | P3 | Reduced-motion is handled only for the skeleton shimmer. | Respect `prefers-reduced-motion` for all transitions. |

## Preserve (works well)
Server-enforced replay cursor, with Terminal unmounted during Paper. Touched-only validation. Accessible metric tooltips (glossary). Coverage read from the API. Lazy-loaded workspaces. Non-colour-only trade markers. Saved reports flow.
