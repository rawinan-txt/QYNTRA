# QYNTRA — Design System: Obsidian Champagne

Adopted on 2026-12-05. It replaces the blue Cinematic Balanced accents. The motion system and the Overview hero are documented in `docs/CINEMATIC_DESIGN.md`.

The design system is built on the existing stack: Tailwind v4 `@theme` tokens in `frontend/src/index.css` (mirrored for canvas charts in `src/lib/theme.ts`), small React primitives in `frontend/src/components/ui`, and inline SVG icons. It uses no UI framework, external font, CDN, remote asset or paid service.

## Principle
**Gold means brand, selection and the primary action, and nothing else.** Financial meaning is never gold:
- green is profit, up candles and Buy;
- red is loss, Sell and destructive actions;
- amber is warnings;
- blue `info` is neutral information and pending or running states.

Gold appears once or twice per view: the primary button, the active navigation item, the selected tab or segment, and the focus ring. Row-level actions stay neutral.

## Tokens
Components use the semantic utilities (`bg-surface`, `text-primary`, `border-field`, …), never raw hex. The token names `primary` / `primary-strong` were kept, so about 75 usages adopted champagne without a blind replace.

| Token | Value | Use |
|---|---|---|
| `bg` | `#080D16` | Obsidian app background, with faint warm (top-right) and cool (bottom-left) static tints |
| `surface` / `surface-2` | `#141B28` / `#1B2433` | Panels / elevated and hover |
| `hero` | `#0B111C` | Overview coin stage |
| `line` / `line-strong` | `#293241` / `#3A475C` | Dividers / decorative borders (not essential indicators) |
| `field` | `#6B778C` | Input, select and textarea boundaries |
| `text` / `muted` / `faint` | `#E9EEF5` / `#9AA6B8` / `#8E9AAD` | Body / secondary / captions and placeholders |
| `champagne` | `#F1E7D2` | Active navigation label, hero brand line, secondary quick-action links |
| `primary` | `#D8B56A` | Gold accents: selection borders, active indicators, links, focus ring |
| `primary-strong` / `primary-hover` / `primary-active` | `#D8B56A` / `#E5C783` / `#C9A458` | Solid gold fills: rest / hover / pressed |
| `on-primary` | `#17110A` | Ink on gold fills. Never white on gold. |
| `info` / `info-soft` | `#7DA9D8` / `#A9C8EA` | Info banners, `info` badges (running jobs, pending orders), non-P&L chart lines (equity, entry level, train series) |
| `up` | `#22C55E` | Profit, up candles, Buy |
| `down` / `down-soft` | `#F25B5B` / `#F87171` | Loss text, Sell, destructive actions / danger text on red tint. Candles keep `#EF4444`. |
| `warn` | `#F59E0B` | Warnings. Always with an icon or a "Warning" label. |
| `cyan` / `violet` | `#38D9E6` / `#A78BFA` | Categorical series only |
| `gold` / `gold-hi` / `gold-deep` | `#D4AF5F` / `#F3D894` / `#8A6420` | Coin stage glow and the SVG coin fallback only |

Chart series (`THEME.series`): train `#7DA9D8`, validation `#A78BFA`, test `#F59E0B`, fourth `#38D9E6`. The identities are unchanged; only train moved from bright blue to the softer `info` blue. Charts never use gold, and candles, markers and up/down are unchanged.

## Contrast (WCAG 2.2 AA, measured)
| Pair | bg | surface | surface-2 | Need |
|---|---|---|---|---|
| `text` | 16.7 | 14.8 | 13.4 | 4.5 |
| `muted` | 7.9 | 7.0 | 6.3 | 4.5 |
| `faint` (captions, placeholders) | 6.8 | 6.1 | 5.5 | 4.5 |
| `primary` gold text and links | 9.9 | 8.8 | 8.0 | 4.5 |
| `champagne` | 15.8 | 14.1 | 12.7 | 4.5 |
| `info` / `info-soft` | 7.9 / 11.2 | 7.0 / 10.0 | 6.3 / 9.0 | 4.5 |
| `up` | 8.5 | 7.6 | 6.8 | 4.5 |
| `down` | 6.0 | 5.3 | 4.8 | 4.5 |
| `warn` | 9.1 | 8.0 | 7.3 | 4.5 |
| `field` input boundary (non-text) | 4.3 | 3.8 | 3.5 | 3.0 |
| Focus ring (`primary`, 2 px, 2 px offset) | 9.9 | 8.8 | 8.0 | 3.0 |

- `on-primary` ink on gold: 9.6 at rest, 11.4 on hover, 8.0 pressed.
- On tinted backgrounds:
  - gold text on `primary/10`: 7.3;
  - `info-soft` on an info tint: 8.4;
  - `down-soft` on a red tint: 5.7;
  - `warn` on a warn tint: 7.0.
- Disabled controls use 40–45 % opacity. WCAG exempts disabled controls, and they stay legible.

Findings during the change:
1. The old input border (`line-strong` on `bg`, about 2:1) failed the 3:1 non-text rule. Inputs now use the dedicated `field` token.
2. White text on gold would be about 2:1, so every former white-on-blue fill was switched to `on-primary`: the primary button, skip link, replay Play/Pause, terminal Backtest toggle and the emphasized quick-action icon.
3. Amber `warn` and gold differ by hue, not luminance (contrast 1.1). Warnings are therefore never colour-only: they carry an icon, a "Warning" label or explicit text, and gold never marks status.
4. Tailwind v4 `transition-colors` also animates `outline-color`, so focus rings fade in over 150 ms. The final ring is gold everywhere (verified after the transition).

## Rules
- One meaning per colour. Gold never signals a warning, a P&L value or a chart series. Up/down never decorate anything that isn't P&L, price direction or the Buy/Sell side.
- Type scale: 11 (caption) · 12 · 13 (body) · 15 (title) · 18 · 24 px. Numbers use the mono stack with tabular figures (`.num`).
- Radius 4 / 6 / 10 px. Shadows: `card`, `raise`, `pop`, `glow` (`glow` is now champagne). Gold buttons get a faint inset top highlight for the metal; there are no heavy gradients or glassmorphism.
- Motion: the `.gq-*` utilities and `lib/motion.ts` (CINEMATIC_DESIGN §3). Everything respects `prefers-reduced-motion`.
- Focus: a 2 px `primary` outline on `:focus-visible` for every interactive element. Inside clipped joined panels, use `.gq-inset-focus`.

## Components (`src/components/ui`)
| Component | Notes |
|---|---|
| `Button`, `IconButton`, `buttonClass`, `Spinner` | Variants primary (champagne, one per view) / secondary (neutral, row actions) / ghost / danger, sizes sm / md / lg, a loading state, optional icon. `IconButton` requires an accessible `label`. `buttonClass` styles links (e.g. report downloads) as buttons. |
| `Field`, `Input`, `NumberInput`, `Select` | The label is always rendered; hint and error are wired via `aria-describedby`; `aria-invalid` is set on error. Errors appear only after a touch or submit (`lib/formTouch.ts`). |
| `Card` | Header with title, subtitle and actions; `flush` variant for tables. |
| `Badge` | neutral / primary (selection, brand) / info (pending, running) / up / down / warn. |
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
