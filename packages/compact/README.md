# COMPACT! (`@mcp-arcade-cabinets/compact`)

Internal headless simulation, pattern levers, replay codec, and 4-bot fairness harness for the **COMPACT!** retro AI context-window cabinet.

`packages/compact` is a **private workspace package** (`"private": true`, zero standalone npm package or launcher) mounted in the browser shell at `/play/#compact` (`apps/cabinets`) and driven headlessly via `pnpm test:play compact`.

## Workspace scripts

From the repository root or `packages/compact/`:

| Command                                          | Purpose                                                                    |
| ------------------------------------------------ | -------------------------------------------------------------------------- |
| `pnpm -F @mcp-arcade-cabinets/compact typecheck` | Run `tsc --noEmit -p tsconfig.json` over package sources                   |
| `pnpm -F @mcp-arcade-cabinets/compact test`      | Execute Vitest unit and bot fairness band suites (`packages/compact/test`) |
| `pnpm -F @mcp-arcade-cabinets/compact build`     | Bundle `src/play.ts` to `dist/play.js` with `esbuild`                      |
| `pnpm -F @mcp-arcade-cabinets/compact sweep`     | Run `node scripts/sweep-band.mjs` (default `2000` seeds, `tier 0=calm`)    |
| `pnpm test:play compact --tier 0 --bot tactical` | Run the CLI play-through transcript and `SCREEN_FORBIDDEN` gate from root  |
| `pnpm transcript compact`                        | Capture sample CLI transcripts from root                                   |

`sweep-band.mjs` accepts `--seeds <n>`, `--tier <0..3>` (`0=calm`, `1=steady`, `2=hot`, `3=master`), and `--help`.

## Pattern levers (`patterns/*.json`)

Every rule parameter and diegetic string lives under `packages/compact/patterns/` and is validated eagerly at load time by `src/patterns.ts` (`loadPatterns`). Malformed values or forbidden tokens halt immediately with `patterns/<file>: <key> (<reason>)`.

| File                       | Controls                                                                                                                                                                                       |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `patterns/cabinet.json`    | Cabinet title, tagline, `0..3` tier names/start epochs, and diegetic UI labels                                                                                                                 |
| `patterns/physics.json`    | `10 x 20` well (`4` hidden buffer + `16` visible rows), `65536` sub-row `1G` unit, Anchors `[1, 4, 8]`, DAS/ARR/DCD, lock reset caps, cascade/quarantine/buffer ticks, and `stateHash` cadence |
| `patterns/epochs.json`     | Ten-epoch ladder (`spark` through `horizon`): `1/64 G` to `20G`, ARE/DAS/lock delay, epoch point gates, 12-bag piece quotas, and surge intervals                                               |
| `patterns/pieces.json`     | `SIGNAL` polyominoes + SRS/`180°` shaft kicks, `2x2` Noise tag rotation, and `3x2`/`4x2` bottom-aligned ARS kicks                                                                              |
| `patterns/compaction.json` | Minimum chamber size (`4`), superlinear Summary yield brackets, Hazard upgrade bonus, thrash heat, Drift slag cap, and repair chain threshold                                                  |
| `patterns/words.json`      | `1,024` unique lowercase ASCII words for 3-word replay codes, checked against `VOICE_FORBIDDEN`, `MODEL_FORBIDDEN`, and `FORM_FORBIDDEN`                                                       |

## Architectural locks (C1–C10)

- **C1 (Zero digits on screen):** No digit (`/\d/`) or `SCREEN_FORBIDDEN` / `VOICE_FORBIDDEN` / `MODEL_FORBIDDEN` / `FORM_FORBIDDEN` token may appear on the playfield, pause curtain, or `renderDiegeticScreen` CLI output.
- **C2 (Single active verb + floor Anchors):** `Compact` is the only active special verb (no Airlock/Purge key). Three Anchors sit permanently on row `19` columns `[1, 4, 8]`, stepping `intact` (`2 HP`) -> `cracked` (`1 HP`) -> `shattered` (`0 HP`, triggering a one-time `3x3` crater blast above the socket).
- **C3 (Zero-float 60 Hz deterministic sim):** `src/sim/` runs integer-only fixed-point physics over `Uint16Array(200)` with pre-allocated traversal buffers, `xmur3` + `mulberry32` PRNG, `Uint8` input masks, and a 60-tick rolling `stateHash`. ESLint forbids `/`, `/=`, `**`, `.sort()`, `parseFloat`, typed float arrays, non-integer literals, `Math.random`, and float `Math.*` in `src/sim/**/*.ts`.
- **C4 (Three-word codes & bounded RLE replay):** `encodeCompactCode` and `parseCompactCode` pack seed, tier, and checksum into 3 hyphenated words; `ReplayRecorder` and `encodeReplayPacket`/`decodeReplayPacket` validate header/frame caps strictly to block oversized replay DoS inputs.
- **C5 (Signal framing, yield, Drift & cascades):** Orthogonal `NOISE` pockets (`>= 4` cells absorbing adjacent `HAZARD` and enclosed Summary tiles) prime when every top-boundary roof cell is `SIGNAL` or Summary. Compaction turns primed pockets into Summary tiles (`4-5 -> 1x T1`, `6-7 -> 2x T1`, `8-9 -> 1x T2`, `10+ -> 2x T2`), upgrades Hazards, calcifies re-compacted `T2` into `SLAG` (Semantic Drift), enforces two-piece Anchor quarantine, vaporizes sub-rows on Summary-weighted row clears, and repairs `+1 HP` on a cracked Anchor at `Chain >= 2`.
- **C6 (Class-split rotation & Dual-Stream Quota Scheduler):** `SIGNAL` and `HAZARD` use 5-test SRS plus `180°` shaft flips; `2x2` slabs rotate internal sub-cell tags; `3x2`/`4x2` slabs use bottom-aligned ARS pivots with at most one floor kick per lowest row reached. Piece draws enforce the Clean Opening Quartet, Anti-Flood Slab Guard, High-Gravity Anchor Shield, Height-Triggered Signal Relief, and `NEXT+1`/`NEXT+2` Hazard masking.
- **C7 & C8 (Browser audio & Canvas shell):** `apps/cabinets/src/compact-audio.ts` synthesizes Web Audio cues on a 25 ms/100 ms lookahead with read-only DAC beat phase; `apps/cabinets/src/compact.ts` renders offscreen-atlas phosphor/crisp/calm tiles behind a non-numeric pause/blur curtain.
- **C9 (4-bot quantitative fairness bands):** `naive`, `greedy`, `tactical`, and `oracle` bots verify across 2,000 seeds that pure stacking stalls before Epoch 5, naive compaction triggers Semantic Drift, tactical containment clears `>= 3.5x` `naive`, and `oracle` records `0.0%` pre-Piece-250 dead boards while still terminating cleanly.
- **C10 (Launcher isolation):** `apps/cabinets/src/main.ts` gates COMPACT! behind `HAS_COMPACT` (`VITE_CABINET !== 'ghost' && VITE_CABINET !== 'vibe'`) and adds zero `public/` folders so existing npm launchers stay isolated.

For full design history, research grounding, and compensator tables, see [`docs/compact.dispatch.md`](../../docs/compact.dispatch.md) and the [repository README](../../README.md).
