# QYNTRA — Cinematic Balanced design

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
> **Superseded on 2026-12-05 by Obsidian Champagne.** Current values and contrast are in `docs/DESIGN_SYSTEM.md`. The table below is the historical Cinematic Balanced palette.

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

## 4. Golden Particle Core (Overview hero)
*Replaced the C2 "Market Intelligence Core" torus-knot field on 2026-12-05. The worker, pause policy and disposal rules carried over.*

A 3D gold coin with an original QYNTRA emblem and a slow orbit of gold dust. It is rendered with raw WebGL1 in a Web Worker on an `OffscreenCanvas` (`features/overview/hero/`). Three.js was evaluated and rejected: about 150 kB gzip for one decorative object, against a hero chunk of about 7.7 kB gzip.

**Geometry (`coinGeometry.ts`).** The coin is a lathe (surface of revolution) built from a hand-made profile:
- a recessed field and a raised rim with a sloped inner wall;
- an elliptical outer bevel with smooth normals;
- a straight edge with visible thickness (2 × 0.082 of the radius), mirrored for the back.

The mesh is 180 segments, 16-bit indexed, built deterministically. Fine detail is engraved per pixel in the shader as height fields with derivative-based anti-aliasing:
- the emblem: an octagonal ring whose tail cuts through it, plus a centre diamond, with a chiselled V-section;
- a domed bead border;
- 60 engraved dial ticks, every fifth one long, and an incised ring;
- faint lathe lines, faded before they alias;
- 220-ridge edge reeding;
- a guilloché rosette on the back.

No text, no currency or crypto symbol, no third-party logo.

**Material and light (`coinGL.ts`).** The finish is a proof coin: a mirror field (roughness 0.07) and frosted relief (0.42).
- Specular is GGX with Schlick Fresnel and a gold F0 of (1.00, 0.76, 0.31). Metals have no diffuse term.
- Reflections come from a procedural studio environment, with lobe width set by roughness. It has a warm key softbox and a large near-frontal softbox whose sheen sweeps across the field as the coin turns. A cool side strip, a warm rim light from behind and a faint warm floor bounce complete it.
- Engraved areas get cavity darkening. Output goes through ACES tone mapping and gamma, as premultiplied alpha.

**Motion.**
- The coin turns about the vertical axis at about 28 s per revolution, lingering face-on and moving faster through edge-on: `spinAngle`, dφ/dt = v·(1 − 0.7 cos 2φ), always forward.
- It sways gently and tilts with the pointer (mouse and pen only; damped, at most one message per frame). Hovering brightens the exposure by 6 %.
- Intro: a 1.4 s exposure, scale and fade ramp in the shader, plus a single CSS canvas entrance.
- Dust: about 640 heads, each with 6 short fading trail copies, in a tilted ring plus loose motes. It is depth-tested against the coin, so the coin hides particles behind it, and dimmed to 18 % where it passes in front of the face so the emblem stays legible.

**Policy (unchanged from C2).**
- Lazy chunk imported only by Overview.
- The loop runs only when `shouldAnimate` holds: Overview active, tab visible, on screen, motion allowed. Otherwise the worker draws one finished still frame: intro complete, no pointer offset.
- Reduced motion: a still frame, no tilt.
- `aria-hidden`, with the visible caption "Decorative 3D render, not market data". It is not driven by prices.
- All buffers, shaders and programs are deleted and the context is released on unmount.

**Quality tiers.**
- `pickQuality` sends ≤ 4 cores, ≤ 4 GB device memory or Save-Data to the low tier. Low tier: DPR 1, no MSAA, 112 segments, 340 dust heads with 4 trails.
- High tier: DPR ≤ 1.5, MSAA. It drops to the low tier once if more than 30 of its first 120 frames exceed 26 ms.

**Fallback (`CoinFallback.tsx`).** The same coin as inline SVG (gradients, rim, beads, ticks, emblem) in a fixed three-quarter pose. It is shown while the chunk loads, without `OffscreenCanvas`, when WebGL is unavailable or software-only (`failIfMajorPerformanceCaveat`), and after context loss.

**Gold across the app.** Since Obsidian Champagne, the app accent itself is champagne (`primary`, see `docs/DESIGN_SYSTEM.md`), so the hero CTA is a normal `Button variant="primary"`. The metal shades `gold`, `gold-hi` and `gold-deep` stay limited to the coin stage glow and the SVG fallback. Gold never marks P&L, warnings or chart series, and amber `warn` keeps its meaning.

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

## 7. Golden Particle Core results (2026-12-05)
Measured with the `webapp-testing` skill: a Python Playwright script, production build (`vite preview`), headless Edge, 4 s of rAF sampling, a single machine (integrated AMD GPU, 60 Hz).

| Metric | Before (torus knot, `91e008c`) | After (golden coin) |
|---|---|---|
| Main JS chunk | 282.64 kB (88.42 kB gzip) | 286.16 kB (89.60 kB gzip): +1.2 kB gzip, mostly the SVG fallback, which must be in the main chunk to serve as the Suspense fallback |
| Hero chunks | wrapper 2.06 kB (1.00 kB gzip) + worker 5.15 kB (2.3 kB gzip) | wrapper 3.06 kB (1.38 kB gzip) + worker 15.87 kB (6.3 kB gzip), loaded only on Overview |
| Overview frames at 1440×900, animating | p50 16.7 / p95 16.9 ms, 0 of 241 > 25 ms | p50 16.7 / p95 16.8 ms, 0 of 240 > 25 ms |
| Library frames with Overview hidden | p95 17.0 ms | p95 16.8 ms; the hero reports `animating=false` |
| WebGL init in the worker (context, shaders, buffers) | not measured | 2.1 s on the first, cold GPU-process start; 60–960 ms afterwards. Off the UI thread, so page ready time is unchanged (≈ 0.95–1.1 s at every width). |
| JS heap after 5 Overview ↔ Library cycles | 4 → 6 MB | 4 → 6 MB; still one hero canvas |
| Reduced motion | still frame | still frame, `animating=false`, p95 16.8 ms |
| `--disable-gpu` | SVG fallback | SVG coin fallback, p95 16.7 ms |
| Console errors / external requests / overflow (375, 768, 1280, 1920) | 0 / 0 / none | 0 / 0 / none |

Screenshots: `docs/screenshots/overview.png` (1440), `overview-mobile.png` (375), `overview-coin.png` (close-up) and `overview-fallback.png` (no GPU).

