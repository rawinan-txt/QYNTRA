# GoldQuant Lab — Cinematic Balanced design

This is the visual and motion layer on top of the Modern FinTech design system (`docs/DESIGN_SYSTEM.md`). It is purely presentational: no API contract, calculation, backtest, research or paper-trading rule changes. It adds no new runtime dependency, external font, CDN or paid asset.

## 1. Direction
A calm financial command center. Depth comes from layering (a darker obsidian background, raised surfaces with a faint top highlight, soft long shadows), a restrained blue → cyan → violet accent family, and one generative centerpiece on Overview. Financial data stays flat, high-contrast and still.

| Do | Don't |
|---|---|
| One ambient visual, on Overview only | Motion behind or over charts and numbers |
| Accents on chrome (hairlines, selection, focus) | Neon text, glow on metrics, heavy blur or glass |
| Motion that explains a change (navigate, load, complete, select, expand) | Looping decoration, flashing or counting-up P&L, fake "live" pulses |
| Static fallbacks and reduced-motion parity | Effects that need WebGL to understand the page |

## 2. Tokens (`frontend/src/index.css`, mirrored in `src/lib/theme.ts`)
| Token | Value | Contrast | Role |
|---|---|---|---|
| `bg` | `#070D18` | — | Obsidian background. Two very faint static radial tints (blue top-right, violet bottom-left). |
| `surface` / `surface-2` | `#101B2D` / `#14223A` | — | Panels / raised and hover |
| `line` / `line-strong` | `#1F2E47` / `#2C3E5E` | — | Borders |
| `text` | `#EDF4FF` | 14.1:1 on `surface-2` | Body |
| `muted` / `faint` | `#94A3B8` / `#8A9BB4` | ≥ 5.5:1 on all surfaces | Secondary / captions |
| `primary` | `#4F8CFF` | ≥ 4.84:1 on all surfaces | Accents, selection, links, focus ring |
| `primary-strong` | `#2F6FEB` | white text 4.57:1 | Solid button fills |
| `cyan` / `violet` | `#38D9E6` / `#A78BFA` | ≥ 5.7:1 | Decorative accents and categorical chart series only |
| `up` | `#22C55E` | ≥ 6.8:1 | Profit and up candles only |
| `down` | `#F25B5B` (UI text) / `#EF4444` (candles) | ≥ 4.87:1 | Loss and down candles only |
| `warn` | `#F59E0B` | ≥ 7.2:1 | Warnings, simulated-account notices |

`#4F8CFF` with white text is only 3.2:1, so solid primary buttons use `primary-strong`. `#EF4444` text on `surface-2` is 4.14:1, so UI loss text uses `#F25B5B`; chart candles keep `#EF4444`.

Shadows: `card` (inset top highlight + 1 px drop), `raise` (hover and hero cards), `pop` (dialogs, drawer), `glow` (focus-adjacent selection ring, used sparingly). Gradients are limited to the static background tint, the 1 px `.gq-hairline` accent and the hero.

## 3. Motion system (`index.css` utilities, `src/lib/motion.ts`)
| Token | ms | Used for |
|---|---|---|
| `--dur-press` | 150 | Hover and press (`.gq-interactive`: colour, border, 1 px lift) |
| `--dur-panel` | 240 | Panel expansion (`.gq-collapse` grid-rows), confirmation pop (`.gq-pop`) |
| `--dur-page` | 280 | Workspace entrance (`.gq-page` opacity fade, restarts each time a workspace is shown) |
| `--dur-reveal` | 320 | Card / section reveal (`.gq-reveal`, staggered 45 ms by `stagger(i)`, capped at 8) |
| `--dur-data` | 220 | Data-visualisation state changes (heatmap / leaderboard selection) |
| draw / wipe | 700–900 | One-time chart reveal when a result first loads (`.gq-wipe` clip, `.gq-draw` stroke) |

Rules:
- Only `transform`, `opacity` and `clip-path` are animated. No layout properties, no animation on candle or metric values.
- A reveal never interpolates a number. The final, correct values are rendered immediately and the container is unmasked.
- Order feedback (`.gq-pop`) runs only after the server has acknowledged the action. Pending, filled, rejected and closed keep distinct static labels.
- `prefers-reduced-motion: reduce` turns every utility off and shows the final state. The hero renders one still frame.
- No flashing, strobing or parallax.

## 4. Market Intelligence Core (Overview hero)
An abstract, slowly rotating torus-knot particle field, rendered with raw WebGL1 in a small module running in a Web Worker on an `OffscreenCanvas` (no Three.js: a full 3D engine would add roughly 150 kB gzip for one decorative object).
- It is decorative and labelled as such. It is `aria-hidden` with a visible "Abstract visual — not market data" caption. It is not driven by prices, and nothing in it implies a live feed or a prediction.
- Lazy-loaded chunk imported only by Overview. No WebGL context exists in other workspaces.
- The animation loop runs only when `shouldAnimate` holds: Overview active, document visible, canvas on screen (IntersectionObserver), motion allowed.
- Static fallback: an inline SVG ring rendered when WebGL is unavailable, fails to initialise, or loses its context; reduced motion draws a single frame.
- Device pixel ratio capped at 1.5 and particle count scaled to canvas area. All GL buffers and programs are deleted and the context released (`WEBGL_lose_context`) on unmount.
- `pointer-events: none`; hero text and actions sit on an opaque-enough scrim to stay ≥ 4.5:1.

## 5. Performance budgets
Measured with `scratchpad/e2e/perf.mjs`: production build, headless Edge at 1440×900, 4 s of idle rAF sampling per workspace.

Baseline (`bca4fdb`):

| Workspace | Ready (ms) | p50 / p95 frame (ms) | Frames > 25 ms | Long tasks (max ms) |
|---|---|---|---|---|
| Overview | 825 | 16.7 / 17.0 | 1 | 1 (58) |
| Terminal | 1451 | 16.7 / 16.9 | 0 | 3 (369) |
| Research | 635 | 16.7 / 16.8 | 0 | 1 (56) |
| Paper | 575 | 16.7 / 16.8 | 0 | 1 (50) |
| Library | 509 | 16.7 / 16.9 | 0 | 2 (57) |

Main JS chunk 272.9 kB (85.6 kB gzip). No external network requests.

Budgets:
- Overview with the hero animating: p95 frame ≤ 20 ms and ≤ 3 % of frames over 25 ms on the default GPU path. Report, not assume, the software-rendering (`--disable-gpu`) result.
- Other workspaces: no regression beyond measurement noise (p95 ≤ 18 ms) and zero hero canvases.
- Ready time per workspace ≤ baseline + 250 ms.
- Main chunk growth ≤ 5 kB gzip; hero chunk ≤ 8 kB gzip.
- Zero external requests; zero console errors.

## 6. Results (C4, final build)
| Workspace | Ready (ms) | p50 / p95 frame (ms) | Frames > 25 ms | Long tasks (max ms) | Hero canvas |
|---|---|---|---|---|---|
| Overview (hero animating) | 940 | 16.7 / 16.8 | 2 of 235 (0.9 %) | 3 (66) | 1 |
| Terminal | 1433 | 16.7 / 16.8 | 0 | 3 (98) | 0 |
| Research | 674 | 16.7 / 16.8 | 0 | 1 (100) | 0 |
| Paper | 598 | 16.7 / 16.8 | 0 | 0 | 0 |
| Library | 522 | 16.7 / 16.8 | 0 | 2 (92) | 0 |

- Overview, reduced motion: still frame, p95 16.9 ms. Overview with `--disable-gpu`: WebGL refuses the software path (`failIfMajorPerformanceCaveat`), the SVG fallback renders, p95 16.7 ms.
- Ready times are single runs and vary by about ±150 ms between runs (Overview measured 486–940 ms across runs). All runs were within the budget.
- An intermediate build created the WebGL context on the UI thread and caused a **2.1 s long task** (cold GPU-process start is ~630 ms for `getContext` alone). Moving rendering to a Web Worker with `OffscreenCanvas` removed it. Browsers without `OffscreenCanvas` get the static fallback.
- Bundle: main chunk 282.4 kB (88.4 kB gzip), +2.8 kB gzip over baseline. Hero: 2.0 kB wrapper (1.0 kB gzip) plus 5.2 kB worker, loaded only on Overview. No new dependency.
- Zero external network requests and zero console errors on every run.
- Only one machine was measured (AMD Radeon integrated GPU, Windows, headless Edge, 60 Hz). Higher refresh rates and other GPUs were not tested.

