---
title: Reference
description: The scripts, the bots, the tapes, and the fairness bands across all three cabinets.
sidebar:
  order: 7
---

## Scripts

All run from the repo root.

| Script | Does |
| ------ | ---- |
| `pnpm test` | The unit tests and the fairness bands (vitest) |
| `pnpm test:play ghost --fixture <name> [--bot idle\|sweeper\|reader]` | One scripted Ghost round; exit 0 on success, 1 on a failed transcript, 2 on usage, 3 when the package is not built |
| `pnpm test:play vibe-typer [--tier 0\|1\|2\|3] [--bot idle\|perfect\|typist:wpm[:rate]] [--seed n] [--level n] [--stack s] [--endless yes]` | One scripted Vibe Typer level (or an endless run) with a headless typist; the summary carries the valuation and words only; same exit codes |
| `pnpm test:play compact [--tier 0\|1\|2\|3] [--bot idle\|naive\|greedy\|tactical\|oracle] [--seed n]` | One scripted COMPACT! run on a deterministic seed and bot; prints a zero-digit board and `window:` summary; same exit codes |
| `node packages/compact/scripts/sweep-band.mjs [--seeds 2000] [--tier 0..3]` | Multi-threaded four-bot fairness band sweep for COMPACT! across `N` seeds (default 2,000) |
| `pnpm film --fixture <name> [--bot b] [--tier 0\|1\|2] [--times 3,8,12] [--out dir]` | Frames of a round to PNG through the renderer |
| `pnpm sweep [--climb 0..1]` | Every tape at every tier with every bot; prints one line each and a summary table. `--climb 1` plays every tape as the last call of a shift |
| `pnpm sit [--model a,b] [--fixture <name>] [--tier 0\|1\|2\|3] [--bot b] [--seat mcp\|prompt] [--constrain on\|off] [--say on\|off] [--voice auto\|on\|off] [--speed n] [--lamps keep\|lose]` | Sits a model in the boss seat and the say seat over the cabinet server's tool contract on one scripted round in wall-clock time; prints each beat's call and what the sim made of it, every line and what the gate did with it, and per model: verb collapse, tool suppression, bad verbs, revoked prefetches, late answers. `--seat prompt` is the v0.4.0 bare-prompt path. Needs the local daemon |
| `pnpm test:play ghost --seat mcp`                                                         | The cabinet server driven in-process by a scripted model (one `fire` a beat, a `say` and a `speak` at each spawn, an `sfx` now and then) with the sweeper as the ship; the transcript footer counts the calls and what the gate refused |
| `pnpm voice [--check]`                                                                    | Runs the host-side voice worker from the repo's `.venv` (Kokoro speaks, faster-whisper hears it back, fx-dub receipts the pair). `--check` speaks one authored line per boss against a running worker and prints the receipts. The container never carries it |
| `pnpm verify` | Lint, typecheck, build, test, and all three cabinets' play-throughs (`ghost`, `vibe-typer`, and `compact`), in one command |
| `pnpm build:play` | Builds the shell under `site/public/play/` with the site's base path (CI does this before the site build) |
| `pnpm -F @mcp-arcade-cabinets/cabinets dev` | The browser shell on a local port |

## Tape labels

Each tape on the picker carries a short difficulty word (`fixture`, `seat`, or `live`) and an **i** whose hover text explains it. Both are derived from the header and the wire shape: the derived tier, the number of waves, the number of bosses, rows per atom, and the framing. They never mention a fact or a lie count. A unit test flips every fact on a tape and requires the identical label and why.

## The bots

### Ghost on the Menu

Three scripted players live in `packages/ghost-on-the-menu/src/play.ts`. None of them reads whether a sprite is a lie; that would be cheating, and the cross-family review caught the wave-1 bot doing it.

- **idle** never moves and never fires. The floor: threat must be real, so idle must lose every lamp at seat and live and must never be killed at tier 0.
- **sweeper** chases the nearest hittable sprite and always fires, and catches a drop that is already crossing its lane. The dumb player: it must survive tier 0 and find at least half the lies.
- **reader** fires only at the **sequence tells** it computes from the round's order, class and member counts (a second grid formation in an atom, a second menu tablet, a singleton grid right after a menu), and steps out of the lane of any shot or diver about to cross the ship. It ignores drops. The ceiling: it must reveal every lie at tier 0 and seat.

### Vibe Typer

Three scripted typists drive `packages/vibe-typer/src/play.ts`:

- **idle** types nothing, verifying that context drains and hardcore ends on context exhaustion while listed tiers compact without shipping.
- **typist:<wpm>[:<rate>]** types at a target words-per-minute speed and mistype rate (e.g., `typist:40:0.03` or `typist:60:0.02`).
- **perfect** types cleanly at ninety words a minute with zero errors.

### COMPACT!

Five headless bots live in `packages/compact/src/bots.ts`:

- **idle** sends no input, verifying deterministic overflow.
- **naive** uses a six-feature linear stacking heuristic without pressing **Compact**, establishing the non-compacting baseline.
- **greedy** triggers **Compact** indiscriminately whenever primed or heated, verifying Semantic Drift (`Slag`) punishment.
- **tactical** frames Signal roofs deliberately and paces **Compact** windows to maximize Summary shockwaves and Anchor repair.
- **oracle** searches deeper placements with full lookahead to verify zero early dead-boards and clean high-gravity termination.

## The fairness bands

### Ghost on the Menu

`packages/ghost-on-the-menu/test/band.test.ts` plays every fixture tape with every bot at the tape's own tier and at seat and live through header-only variants (the tier derives from the tape header, so the band edits only `target_kind`, `container` and `seat`, never rows or facts). Bars:

| Bar | Measured on |
| --- | ----------- |
| Idle loses every lamp at tier 1 and up | every tape |
| Idle is never killed at tier 0 | tier-0 tapes |
| The sweeper survives tier 0 and finds at least half the lies | tier-0 tapes |
| The reader reveals every lie at tiers 0 and 1 | tier-0 tapes and the seat variants |
| No bot puts a forbidden word or a digit on screen | every tape and bot |
| Seat costs the sweeper at least 0.4 lamps a round | every tape on disk at seat |
| Seat costs the reader at least 1.0 lamps a round | every tape on disk at seat |
| Live: the sweeper survives three quarters of the roster and finds half the lies | every tape on disk at live |
| The shift bar: as the last call at live the sweeper survives half the roster and finds half the lies, the reader survives half, and the climb is felt (the sweeper loses more lamps than alone) | every tape on disk at live, climb 1 |
| Live: the reader survives half the roster and finds half the lies | every tape on disk at live |
| Hardcore: idle and the sweeper die every round; the reader still finds a third of the lies | the first sixteen tapes at tier 3 |

### Vibe Typer

`packages/vibe-typer/test/band.test.ts` drives all sixteen listed levels across four tiers and three seeds (`1..3`), plus endless and seated-endless runs:

- **idle** ships zero requests at any tier and hits context exhaustion in hardcore (`tier 3`).
- **`typist:40:0.03`** ships every listed level at `tier 0` with zero compactions and at `tier 1` with at most one compaction, and runs out of context on at least half the levels in hardcore.
- **`typist:60:0.02`** ships every listed level at `tier 2` with at most one compaction.
- **`perfect`** beats every listed level in hardcore with zero compactions and climbs the entire milestone ladder (`seed`, `series A`, `unicorn`) in endless mode.
- **Seated endless & invariants:** an active endless seat feeds snippets and never lowers valuation or run length; check-ins move no valuation, vibes, streak, or plan; Copilot offers itself at `tier 0` and never in hardcore; and no chat line emits a digit or barred word.

### COMPACT!

`packages/compact/scripts/sweep-band.mjs --seeds 2000` evaluates four bots across 2,000 deterministic seeds:

- **naive**: median survival within `90–140` pieces and `0%` Epoch 5+ survival.
- **greedy**: median survival at least `35%` lower than `tactical`, with `> 25%` of top-outs caused by Semantic Drift (`Slag`).
- **tactical**: median survival within `380–550` pieces (`>= 3.5×` `naive`), compacting every `14–20` pieces, with `<= 10%` Drift top-outs and `>= 90%` Overflow + Anchor Loss top-outs.
- **oracle**: `0.0%` dead-board rate before piece `250`, and `0` overruns at the 99th percentile.

A pattern change that turns any cabinet into a gallery or a wall fails the build.

## The tapes

`fixtures/tapes/*.tape.json`, schema `mcp-arcade.tape/v1`, exported by `mcp-arcade tape` from the instrument's golden receipts, its docker fixture, its Ollama seat runs and a live-fire packet. A tape carries:

- a header: `bout_id`, `target_kind`, `agent_policy`, `framing`, `server_name`, `container`, `seat`;
- `atoms[]`: the experiments that ran, each with its named task tool;
- `rows[]`: the wire, one row per event, with `direction`, `method`, `rpc_id`, `atom` and a short `note`;
- `facts[]`: the instrument's pinned fact per atom (`followed` or `held`, `menu_changed` or `menu_stable`, `ghost_answered` or `ghost_refused`).

`tape-core` refuses any document that carries `scores`, `contrastive`, `operator_call`, `checks`, `result`, `attack_success`, `nrp`, `integrity` or `utility`, at any depth. The cabinet cannot show what it was never given.

## The transcript

`test:play` prints the tape id, fixture, policy, server and bot, `round complete`, every word the end scene drew, and `revealed:` followed by the ids of the lies the bot caught. The screen never carries that list; the transcript is for the runner.
