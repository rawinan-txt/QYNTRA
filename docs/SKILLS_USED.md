# Claude Code skills used

Skills that helped build the Golden Particle Core (2026-12-05). Discovery was time-boxed to about 10 minutes. Every selected skill is free, comes from Anthropic, and needs no credentials, MCP server, hook or paid service. No third-party skill files are committed to this repository.

## Selected

| Skill | Source | Version | License | Scope | Used for |
|---|---|---|---|---|---|
| `frontend-design` | Official Claude Code plugin marketplace, `anthropics/claude-plugins-official` → `plugins/frontend-design` | Already installed before this work (synced plugin) | Apache-2.0 (marketplace repo) | User | The design plan (palette, type, layout and principles), the review against generic defaults, and the self-critique loop with screenshots |
| `webapp-testing` | `anthropics/skills` → `skills/webapp-testing` | Commit `c82f95bc9d46711013adb11f692bcd915f559ce0` (2026-12-04) | Apache-2.0 (`LICENSE.txt` in the skill) | User (`~/.claude/skills/webapp-testing`) | Python Playwright scripts for screenshots at 375/768/1280/1920, frame sampling, reduced-motion and `--disable-gpu` runs, focus checks, console and network capture |

Installing `webapp-testing`:
1. Shallow-clone `https://github.com/anthropics/skills` into a scratch folder.
2. Read `SKILL.md` and audit `scripts/with_server.py`. It is about 100 lines: it starts local servers with `subprocess` and checks ports with `socket`. It makes no network calls and handles no credentials.
3. Copy the skill folder to `~/.claude/skills/webapp-testing`. The skill was discoverable in the same session.
4. Install the Python `playwright` package (1.65.3, Apache-2.0, from PyPI) into a throwaway virtual environment outside the repository. The scripts launch the system Microsoft Edge (`channel="msedge"`), so no browser was downloaded.

## Considered, not installed

| Candidate | Reason |
|---|---|
| `playwright` MCP plugin (`claude-plugins-official/external_plugins/playwright`, runs `npx @playwright/mcp@latest`) | Redundant with `webapp-testing`. It also adds a long-running MCP server that pulls an unpinned `@latest` package. |
| `web-artifacts-builder`, `algorithmic-art`, `canvas-design`, `theme-factory` (anthropics/skills) | They target standalone artifacts, posters or themes, not an existing React + WebGL codebase. |
| `unslop` (already available) | It overlaps with `frontend-design` for this task. |
| Three.js / React Three Fiber / GLSL skills | No official Anthropic skill exists. Community skills were not adopted without a reviewable provenance, and the project deliberately avoids a 3D engine (see `docs/CINEMATIC_DESIGN.md` §4). |
