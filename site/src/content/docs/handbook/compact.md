---
title: COMPACT!
description: The context-window action-puzzler — zero digits on the field, Signal-framed containment, floor Anchors, and bit-exact three-word replay codes.
sidebar:
  order: 5
---

**COMPACT!** is the arcade's third browser cabinet: a falling-block action-puzzler set inside a live phosphor context window, mounted at [`/play/#compact`](/mcp-arcade-cabinets/play/#compact). COMPACT! is a browser and headless CLI workspace package (`@mcp-arcade-cabinets/compact`) only — unlike Ghost on the Menu and Vibe Typer, it has no standalone npm launcher package and no MCP stdio server. Every pressure curve, chamber yield, rotation kick, and replay word lives in JSON levers under `packages/compact/patterns/`, backed by a zero-float 60 Hz deterministic simulation and a four-bot fairness sweep over two thousand seeds. Zero digits ever appear on the field.

## The field

A `10 × 16` visible phosphor well (`160` visible cells backed by `4` hidden spawn and kick buffer rows). On the left bezel sit the cabinet title, the current **epoch** word, the **chamber primed** latch, and non-numeric **chain** harmonic bars. Around the well runs a clockwise `1 px` epoch filament that turns solid white at the ninety-nine-percent gate until an active line clear or compaction crosses into the next epoch. Above the well, radix glyphs (`dot`, `bar`, `slab`) count up toward the next telegraphed monolith surge. On the right sit three previews — `NEXT` at full scale where disguised hazards unmask, and `NEXT+1` / `NEXT+2` dimmed where hazards remain masked — above three octagonal **core anchor** indicators.

## The rules

- **One signature verb (`Compact`).** There is no separate airlock or ejection key. You shift, rotate (`CW`, `CCW`, and `180°` shaft flip), drop, and press **Compact**.
- **Four active block classes:**
  - **Signal (`I, O, T, S, Z, J, L`):** Unified cyan-phosphor polyominoes (`5`-test SRS kicks plus `180°` 1-wide shaft flips). Conductive across full `10`-wide horizontal rows.
  - **Noise Slabs (`2×2`, `3×2`, and telegraphed `4×2` surges):** Matte hatched blocks that never clear on ordinary horizontal rows. `2×2` slabs rotate internal sub-cell tags in place without climbing; `3×2` and `4×2` slabs use a bottom-aligned ARS pivot with wall nudges and at most one upward floor kick per lowest row reached.
  - **Disguised Hazards:** Masked as clean Signal in `NEXT+1` and `NEXT+2`, then unmasked on entering `NEXT` via three redundant cues: an inharmonic bit-crush FM chirp, an off-beat horizontal glitch-shear, and a permanent `45°` corner bite-notch with internal dot stippling.
  - **Protected Floor Anchors:** Three octagonal cores rooted permanently in the floor (0-indexed `row 19`, columns `1`, `4`, and `8` in the `10 × 20` grid), each starting at `Intact` (`2 HP` -> `Cracked 1 HP` -> `Shattered 0 HP`). Live Anchors conduct horizontal `row 19` clears without being consumed.
- **Signal-Framed Containment:** An orthogonal pocket of four or more Noise/Hazard cells primes (`>> <<` amber circuit traces) when every cell directly above its top boundary is sealed by unbroken Signal or Summary tiles. Pressing **Compact** collapses all primed chambers board-wide on that exact frame into superlinear **Summary Tiles** (`Tier-1` gold diamonds and `Tier-2` white-hot ultra-summaries) while sanitizing enclosed Hazards into `+1` Summary tier upgrades.
- **Conductive Summary Shockwaves & Anchor Repair:** Clearing a full horizontal row carrying `k` Summary weight (`Tier-1 = 1`, `Tier-2 = 2`) vaporizes up to `k` rows of raw Noise, Hazards, and Slag directly beneath it, triggering step-cascade gravity (`8f` per step, `5f` at `Chain 4+`). Reaching **Chain 2+** mends `+1 HP` on a `Cracked` Anchor (`1 -> 2 HP`, never reviving `0 HP` shattered craters).
- **Semantic Drift (`Slag`):** Re-compacting an enclosed `Tier-2` Summary a third time — or spamming rapid-fire compactions before context heat cools across piece locks — calcifies into inert, non-conductive **Slag** until blasted away by an adjacent Summary shockwave.
- **Quarantine & Shatter Relief:** Landing a Hazard on an exposed Anchor rail starts a two-piece quarantine countdown. Clearing its row or compacting an adjacent primed chamber neutralizes it; pressing `Compact` with an unsanitized Hazard on an Anchor, or letting quarantine expire, fractures the Anchor (`-1 HP`). When an Anchor shatters (`1 -> 0 HP`), a `3 × 3` relief blast clears suffocating blocks directly above its socket.

## Controls

| Key | Action |
| --- | ------ |
| `Left Arrow` / `A` | Move piece left |
| `Right Arrow` / `D` | Move piece right |
| `Down Arrow` / `S` | Soft drop (or non-locking sonic drop when `drop: sonic` is active) |
| `Space` | Hard drop (instant lock) |
| `Up Arrow` / `X` | Rotate clockwise (`CW`) |
| `Z` / `Control` | Rotate counter-clockwise (`CCW`) |
| `Shift` / `V` | Rotate `180°` (1-wide shaft flip) |
| `C` / `Enter` | **Compact** (collapse all primed chambers board-wide) |
| `Escape` / `P` | Pause and mask the well (or trigger the three-ring resume countdown) |

On touch devices, virtual digital arcade buttons feed the exact same `Uint8` input bitmask as keyboard play.

## Fair play, visual modes, and drift-free audio

- **Four scheduler fairness invariants:** Clean Opening Quartet (draws `1–4` flat-bottom Signal), Anti-Flood Slab Guard (never more than two consecutive Noise slabs across `12`-piece pacing bags and never back-to-back wide slabs), High-Gravity Anchor Shield (`>= 1G` swaps scheduled Hazards forward when all live Anchor rails have two or fewer open air rows), and Height-Triggered Signal Relief (`>= 75%` stack height with unframed Noise guarantees a wide horizontal Signal piece within two draws).
- **Anti-pause-scum curtain:** Pausing (`Escape` / `P`), window blur, or tab hiding masks both the well and all three previews behind an opaque phosphor curtain; resuming runs a `1.5 s` (`90`-frame) three-ring countdown with zero digits.
- **Visual modes & touch parity:** Cycle `phosphor` (pre-rendered offscreen bloom atlas), `crisp` (sharp vector edges), and `calm` (reduced motion: disables scanline sweep and off-beat glitch-shear while preserving static corner notches) with one click, persisted immediately in `compact.prefs`. Touch devices use virtual digital buttons feeding the exact same `Uint8` input bitmask as keyboard play.
- **Two-clock Web Audio:** Procedural synth cues and Dorian cascade bells run on a `25 ms / 100 ms` lookahead scheduler with background-stall clamping, click-free `0.001 -> 0` gain ramps, a `24`-voice priority stealer, and `AudioContext.getOutputTimestamp()` scanline synchronization.

## Three-word replay codes & CLI verification

Every run encodes its `30`-bit deterministic seed and `2`-bit difficulty tier into a three-word hyphenated code from `patterns/words.json` (`1,024` clean words), such as `phosphor-vector-latch`. Enter any three-word code on the menu to replay that exact sequence.

```bash
pnpm test:play compact --tier 0 --bot tactical
node packages/compact/scripts/sweep-band.mjs --seeds 2000
```

Four automated playtest bots (`naive`, `greedy`, `tactical`, and `oracle`, plus `idle`) verify survival scaling, compaction cadence, Semantic Drift punishment, and zero early dead-boards across two thousand seeds. Full research citations and lock **`C1`–`C10`** live in `docs/compact.dispatch.md`.
