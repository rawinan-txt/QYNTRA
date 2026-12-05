# QYNTRA — Design System

> The palette below was updated by the Cinematic Balanced layer: see `docs/CINEMATIC_DESIGN.md` for current token values, contrast notes, the motion system and the Overview hero. Components and layout rules here still apply.

The design system is built on the existing stack: Tailwind v4 `@theme` tokens in `frontend/src/index.css`, small React primitives in `frontend/src/components/ui`, and inline SVG icons. There is no UI framework, no external font, CDN or remote asset, and nothing paid.

## Tokens (`index.css`, mirrored for canvas charts in `src/lib/theme.ts`)
| Token | Value | Use |
|---|---|---|
| `bg` | `#0B1120` | App background (dark navy) |
| `surface` / `surface-2` | `#151E30` / `#1B2638` | Panels, cards, inputs / raised and hover |
| `line` / `line-strong` | `#26324A` / `#334360` | Borders and dividers |
| `text` / `muted` / `faint` | `#E8EEF8` / `#94A3B8` / `#8391A7` | Body, secondary, captions (all ≥ 4.5:1 on `surface`) |
| `primary` / `primary-strong` | `#3B82F6` / `#2563EB` | Actions, selection, focus ring |
| `up` / `down` | `#22C55E` / `#EF4444` | Profit/loss and up/down candles **only** |
| `warn` | `#F59E0B` | Warnings, simulated-account notices, margin call |
| `gold` / `gold-hi` / `gold-deep` | `#D4AF5F` / `#F3D894` / `#8A6420` | Overview hero only: coin, gold CTA, hairline and glow. Never P&L, warnings or chart series. |

Rules:
- One meaning per colour. Primary never signals a warning, and up/down never decorate anything that isn't P&L or price direction.
- Categorical chart series (train/validation/test, balance/equity) use `THEME.series` and never reuse up/down.
- Type scale: 11 (caption) · 12 · 13 (body) · 15 (title) · 18 · 24 px. Numbers use the mono stack with tabular figures (`.num`).
- Radius 4 / 6 / 10 px. Shadows: `card`, `raise`, `pop`, `glow` (see CINEMATIC_DESIGN). Gradients only for the static background tint, the hairline accent and the hero. No glassmorphism.
- Motion: the `.gq-*` utilities and `lib/motion.ts` (CINEMATIC_DESIGN §3). Everything respects `prefers-reduced-motion`.
- Focus: a 2 px primary outline on `:focus-visible` for every interactive element.

## Components (`src/components/ui`)
| Component | Notes |
|---|---|
| `Button`, `IconButton`, `buttonClass`, `Spinner` | Variants primary / secondary / ghost / danger, sizes sm / md / lg, a loading state, optional icon. `IconButton` requires an accessible `label`. `buttonClass` styles links (e.g. report downloads) as buttons. |
| `Field`, `Input`, `NumberInput`, `Select` | The label is always rendered; hint and error are wired via `aria-describedby`; `aria-invalid` is set on error. Errors appear only after a touch or submit (`lib/formTouch.ts`). |
| `Card` | Header with title, subtitle and actions; `flush` variant for tables. |
| `Badge` | neutral / primary / up / down / warn. |
| `Stat` | Label (optional glossary tooltip), value, sub-line, tone. |
| `Table`, `Th`, `Td`, `Tr` | Dense financial table: sticky header, right-aligned numerics. |
| `Tabs`, `SegmentedControl` | Arrow-key navigation. Tabs use `role=tablist`/`tab` with `aria-selected`; the segmented control uses `role=radiogroup`/`radio`. |
| `Dialog`, `ConfirmDialog` | `role=dialog`, `aria-modal`, labelled; focus trap, Escape, focus returned to the opener. `ConfirmDialog` states the consequence and supports a danger variant (Reset / Finish / Delete in Paper). |
| `Banner` | info / warn / danger. Used for "historical data, not live", margin call, blown or finished session, and research warnings. |
| `Skeleton`, `SkeletonRows`, `EmptyState`, `ErrorState` | Shared loading / empty / error states. `ErrorState` offers Retry plus a hint when the API is unreachable. |
| `Icon` | Local inline-SVG set (navigation, actions, status). Decorative unless given a `label`. |
| `Term` | Accessible glossary tooltip (`lib/glossary.ts`): focusable, hover or focus, Escape closes. |

## Layout and navigation (`src/components/layout`, `src/App.tsx`, `src/app/navigation.ts`)
- Five workspaces: **Overview, Trading Terminal, Quant Research, Paper Trading, Research Library**.
- Desktop (≥ 1024 px): a collapsible sidebar (`nav` landmark, `aria-current`; collapsed state stored in `localStorage` under `gq.sidebar.collapsed`). Smaller screens: a top bar plus a menu drawer (focus trap, Escape).
- The workspace is reflected in `#/<workspace>` (no router dependency); there are no page reloads. A skip link is provided, and focus moves to the main region on workspace change.
- Hand-offs between workspaces (`NavIntent`): Overview quick actions; Library → open a result in Research; resume a Paper session.
- **No-leak mounting rule:** Terminal (the only `/ohlc` consumer) and Paper are never mounted together. Overview, Research and Library never call `/ohlc`. The shell remembers the open paper session id so Paper resumes after being unmounted. See `docs/PAPER_TRADING.md` §1.
- One shared footer (data coverage from the API plus a single risk notice). Terminal uses its richer status bar instead.
