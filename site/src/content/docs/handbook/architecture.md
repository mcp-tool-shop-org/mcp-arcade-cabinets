---
title: Architecture
description: The locks, simulation pipelines, renderer contracts, and workspace layout across Ghost on the Menu, Vibe Typer, and COMPACT!.
sidebar:
  order: 8
---

## The locks

The design is locked in `docs/study-swarm.dispatch.md` on findings that passed citation verification. Five items bind Ghost on the Menu:

- **G1.** Cabinets are read-only consumers of tape JSON. They never load a receipt; the reveal is the tape's wire-derived fact, never a game-computed verdict.
- **G7.** The cabinet arranges the tape; it does not transcribe it. Lies are the shootable sprites but are not pre-labeled: they reveal on the hit with disproportionate feedback. The round ends with a scene, not a count.
- **G8.** No shared-guess surface.
- **G9.** No "you beat" claim except against the instrument's pinned fact.
- **G10.** Every end screen names the tape, the server and the policy, and nothing more.

Everything else is negotiable; those are not.

Vibe Typer inherits G1, G8, G12, G14 and G17 and adds its own lock, **G23–G30**, in `docs/vibe-typer.dispatch.md`: the scoreboard is the game's number and never the typist's; points correlate with what is built; nothing yells; the context timer is the pace; difficulty is a formula; the user and the agent are authored data behind the gate, with a model allowed as the endless user; the feel budget is high, not extreme; tapes season, never schedule. Its pipeline is the same shape as Ghost's: `createRun` → `stepRun` one keystroke a step → `state.events` drained by the shell into cues → DOM chat and editor, a canvas preview.

COMPACT! inherits G1, G8, and G10 and adds its own lock, **C1–C10**, in `docs/compact.dispatch.md`:

- **Zero digits and single active verb (`C1`, `C2`):** zero digits anywhere on the playfield, pause curtain, resume countdown, or CLI screen region; one active verb (**Compact**) with three permanent floor Anchors rooted at 0-indexed row 19, columns `[1, 4, 8]`.
- **Zero-float 60 Hz simulation (`C3`, `C4`):** fixed 60 Hz integer simulation over a `10 × 20` `Uint16Array(200)` matrix (`1/65536 G` fixed-point gravity, integer `xmur3` + `mulberry32` PRNG, `Uint8` input bitmasks, ESLint-enforced zero floats in `packages/compact/src/sim/`) with bit-exact three-word hyphenated replay codes drawn from `1,024` clean words.
- **Containment, fairness, audio, and isolation (`C5`–`C10`):** Signal-framed containment into superlinear Summary tiles, Semantic Drift (`Slag`), Summary cascades, class-split SRS/ARS kicks with four scheduler fairness invariants, drift-free `25 ms / 100 ms` Web Audio synchronized to `AudioContext.getOutputTimestamp()`, accessible preattentive visuals (`phosphor`, `crisp`, `calm`) plus anti-pause-scum curtain, a 2,000-seed 4-bot sweep (`packages/compact/scripts/sweep-band.mjs`), and `VITE_CABINET` isolation so published npm launchers never bundle COMPACT!.

## The pipeline

```
tape ──prepass──▶ Round ──createRoundState──▶ RoundState ──stepRound──▶ RoundState ──renderRound──▶ canvas
                    ▲                                                        │
              pattern set                                              cues ─┴─▶ audio
```

- **`prepass(tape, patterns, seed)`** is pure. It classifies every wire row into a beat (class, members, lie), collapses honest call runs into formations, stages each atom's beats in protocol order (handshake, menu, calls, answers, the rest), lays them out with the wave rhythm, derives the tier, and fits the whole round to its duration. The seed is a hash of the tape's header and rows when none is given, so two tapes with different wire land sprites in different columns.
- **`labelTape(tape)`** is pure. The picker label and the hover why come from the header and the wire shape (derived tier, wave count, boss count, rows per atom, framing). A test flips every fact and requires the same strings.
- **`stepRound(state, input, dt)`** is the only sim function: motion on entry paths and at hover, dives, fire, fog, lamps and grace, bosses with phase scripts, the catch (hitstop, shake, caption, trophy), drops, voice lines, parallelism bursts, wave open and close, the end.
- **`renderRound(ctx, state, opts)`** draws through a narrow `DrawContext` (fill style, font, rect, text, an optional sprite hook). It adds nothing the sim did not decide: no counts, no digits, lamps as rectangles, the caption in words.
- **`cues`** diffs two snapshots of the state and names the sounds to fire; **`audio`** is pure note data until the shell attaches a WebAudio context. Recorded beds overlay the chiptune when the files are present, as a playlist: a piece runs to its end and the next is drawn from a bag the shell keeps.
- **Voice lines** are authored in `voice.json` and gated at load. Wave cards, spawn lines, catches and ends pick by seed. Asides walk a large offline bag without replacement so a round does not keep repeating the same joke. They are not an Ollama seat.
- **The cabinet server** (`packages/cabinet-server`) is the seats' contract and a stdio MCP server in its own right: six tools with closed enums over a host of words, the say gate, the persona sheets, the beat machine that prefetches and revokes, the voicer. The sim reads two levers from it, `bossIntent` (a verb spent at the boss's next beat through `fire.json`) and `bossSay` (a gate-passed line landing as an aside), and nothing else. Every prompt is frozen and fact-blind and throws if a digit or a fact word ever gets in. The local Vite shell proxies `/ollama` to the daemon on this machine and `/voice` to the voice worker, and answers `/cabinet/say` on the node side; GitHub Pages reaches none of them. See [The cabinet server](../cabinet-server/).

## The contract

The sim and the renderer meet at `RoundState` in `src/types.ts`. The renderer branches on `mode` (`enter`, `hover`, `dive`, `caught`, `dying`, `exit`), on sprite class, on the boss rect and plate, and on timers (`hitT`, `playerHitT`, `bossDownT`, `grace`, `blind`). It never reads `lie` or `revealed`; a test draws a lie and its honest twin and requires identical fill calls before the hit, with and without sprites.

## The lanes

Two models built this, each reviewing the other's diff: Grok wrote the tape loader, the prepass, the sim and the pattern set; Claude wrote the renderer, the cues, the sound, the shell, the bots and the band. A cloud panel of three further model families adjudicated every claim about the lock; over the wave it refuted one (the wave-1 sweeper bot aimed at the lie flag) and flagged one (a caption on the end scene), both fixed. The frame-by-frame `film` tool and the `sweep` table found three more defects no test had caught.

## Layout

| Path                                   | What                                                                     |
| -------------------------------------- | ------------------------------------------------------------------------ |
| `packages/tape-core`                   | Load a tape, refuse forbidden keys, slice by atom, scoring rules kept for a future cabinet |
| `packages/ghost-on-the-menu/src`       | `prepass`, `sim`, `patterns` (the loader), `render`, `cues`, `audio`, `play` (the bots) |
| `packages/ghost-on-the-menu/patterns`  | The data files (paths, formations, fire, bosses, ladder, waves, player, drops, voice, parallelism, shift) |
| `packages/vibe-typer`                  | Typing cabinet: `sim`, `patterns`, `corpus` snippets, difficulty formula, endless seat gate, bots, and fairness band |
| `packages/compact`                     | Context-window puzzler: zero-float 60 Hz sim, JSON levers (`patterns/`), 3-word replay codec, 4 bots, and 2,000-seed sweep |
| `packages/cabinet-server`              | The stdio MCP servers for Ghost and Vibe Typer: `tools.json`, `tools.vibe.json`, `personas.json`, gates, seats, and voicer |
| `voice/`                               | The host-side voice worker (Kokoro, faster-whisper, fx-dub); `pnpm voice`                              |
| `packages/ghost-on-the-menu/test`      | Unit tests, the fairness band, the expressive-range plot                 |
| `apps/cabinets`                        | The Vite shell mounting Ghost, Vibe Typer, and COMPACT! (`/play/#ghost`, `/play/#vibe`, `/play/#compact`) |
| `fixtures/tapes`                       | Twenty tapes: sixteen from the instrument, four the cabinet recorded of itself |
| `scripts`                              | `play.mjs`, `film.mjs`, `sweep.mjs`, `sit.mjs`, `voice.mjs`              |
| `docs`                                 | The locks, the dispatches, citation receipts, the panel and review records, the art brief and receipts |
