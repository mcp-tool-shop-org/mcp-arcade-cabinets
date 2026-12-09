# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.14.2] - 2026-12-08

### Security

- Hardened OpenSSF Scorecard supply-chain security: added `.github/workflows/scorecard.yml` ([#28](https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/pull/28)), added `.github/dependabot.yml` (`open-pull-requests-limit: 0`), `CONTRIBUTING.md`, and updated `SECURITY.md` with GitHub Security Advisories & 48h/90d SLAs ([#29](https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/pull/29)).
- Fixed CodeQL `js/path-injection` alerts in `packages/launcher/src/serve.ts` and hardened `packages/launcher/src/files.ts` with canonical `realpath`/`path.resolve`, null-byte and drive-prefix rejection, and `path.relative` containment checks ([#29](https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/pull/29)).
- Hardened `ci.yml`, `pages.yml`, and `release.yml` with top-level `permissions: {}`, narrowest per-job permissions, and Node 24 OIDC Trusted Publishing in `release.yml` ([#29](https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/pull/29)).

### Added

- Added `fast-check` property-based fuzz test suites across `packages/launcher/test/fuzz.test.ts`, `packages/tape-core/test/fuzz.test.ts`, and `packages/cabinet-server/test/fuzz.test.ts` ([#29](https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/pull/29)).
- Added OpenSSF Scorecard and OpenSSF Best Practices passing badges to `README.md` ([#29](https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/pull/29), [#30](https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/pull/30)).

## [0.14.1] - 2026-12-06

### Fixed

- Verified and tested all 4 explicit boolean `ToolAnnotations` hints across Ghost on the Menu and Vibe Typer MCP servers ([#26](https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/pull/26)).
- Added M8ven Live Score badge ([#25](https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/pull/25)), bumped `minimatch` override to `>=11.0.10` ([#24](https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/pull/24)), and pinned Atlas 1.28.0 ([#23](https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/pull/23)).

## [0.14.0] - 2026-12-03

### Added

- **COMPACT!** (`packages/compact` and `/play/#compact`, `PR #21`): zero-float 60 Hz context-window action-puzzler with cyan signal roofs, chamber compaction shockwaves, three floor anchors, three-word replay codes, four calibration bots, and a Starlight handbook page (`handbook/compact/`). Stays `"private": true` on Pages and is excluded from both npm launcher tarballs.
- **Shareable replay links & one-click copy** (`apps/cabinets`): `parseShellRoute` supports `#ghost?code=…`, `#vibe?code=…` / `?seed=…`, and `#compact?code=…` URL prefill while preserving `VITE_CABINET` dead-code elimination, and all three cabinet end cards share `src/clipboard.ts` (`Copy` + `Share link` with polite `aria-live` announcements and zero digits on Ghost and COMPACT! surfaces).
- **Ghost voice pool expansion** (`packages/ghost-on-the-menu/patterns/voice.json`): expanded 29 authored pools (`+243` lines to `987` lines across `34` pools) with zero digits and zero screen-forbidden words.
- **Structured Vibe Typer run-code diagnostics** (`packages/vibe-typer/src/runcode.ts`): `explainRunCode` distinguishes alphabet, checksum, tier, mode, and corpus-digest mismatches across the browser shell and CLI play runner.
- **Voice worker auth diagnostics & launcher HTTP caching**: `probeVoiceHealth` (`packages/cabinet-server/src/voice.ts`) distinguishes HTTP `401` (`refused`) from unreachable workers with deduplicated digit-free stderr transitions, and `serveFile` (`packages/launcher/src/serve.ts`) emits `Content-Length` and weak `ETag` headers with `304 Not Modified` short-circuiting.
- **Site comparison matrix & custom 404 route** (`site/`): added a three-cabinet `At a glance` `DataTable` on the landing page and handbook index, and replaced the Starlight `/404` route collision with `site/src/pages/404.astro` (`disable404Route: true`).
- **Root `.env.example`**: documents optional container, tape, local/hosted seat, and host voice worker environment variables with safe loopback or empty defaults and zero secrets.
- **Trust and threat model summary** in `README.md` (`## Trust and threat model`, translated across all 7 localized `README.*.md` files), plus all three cabinets' `patterns/` paths listed in `SECURITY.md`.
- **Dual-cabinet CI, launcher & Pages gates**: `ci.yml` gates `pnpm build:launcher` + both `--check` MCP smokes, runs all three `pnpm test:play` gates (`ghost`, `vibe-typer`, `compact`), runs `voice/tests/test_worker.py` under stock Python 3 with stubbed `numpy`/`soundfile`, verifies full schema parity for both `catalog/tools.json` and `catalog/tools.vibe.json`, and executes read-only `tools/call` (`view`, `tapes` on `ghost`; `view` on `CABINET=vibe`) over `--network=none` stdio; `release.yml` runs `--check` alongside `--mcp`; `pages.yml` verifies Vibe Typer `keys/` + `vibe/` assets, PWA assets, and `COMPACT!` bundle presence.

### Changed

- **COMPACT! Anchor-Loss vs Overflow balance** (`packages/compact/patterns/epochs.json`, `packages/compact/src/bots.ts`): tuned Epochs 3–9 Hazard quotas/points and added a `tactical` crisis `Compact` override + scaled `>= 1G` Hazard miss rate while keeping `anchorShieldAirRows: 2` and zero-float `src/sim/` untouched (`2,000`-seed Tier 0 sweep: `tactical` `median=449.0`, `ovf=85.8%`, `anc=11.6%`, `drf=2.6%`, `0` overruns).
- **Zero-float lint & TypeScript baseline**: extended `eslint.config.js` to ban `**`, `**=`, `parseFloat`, `Float32Array`, `Float64Array`, non-integer numeric literals, and remaining floating-point `Math` properties in `packages/compact/src/sim/**/*.ts`; enabled `isolatedModules` and `forceConsistentCasingInFileNames` in `tsconfig.base.json`; configured V8 coverage paths in `vitest.config.ts`.
- **Container build & diagnostics**: narrowed `Dockerfile` build context to the four packages required by `cabinet-server` (`tape-core`, `ghost-on-the-menu`, `vibe-typer`, `cabinet-server`) and updated the `ENTRYPOINT` fallback to sanitize and echo unrecognized `CABINET` values while preserving the `mcp-arcade-cabinets: CABINET was not understood` prefix.
- **Root operator documentation**: refreshed `CLAUDE.md`, `HANDOFF.md`, `SHIP_GATE.md`, `README.md`, `SECURITY.md`, and `package.json` description for the three-cabinet `/play/` arcade and two-launcher npm split.

### Fixed

- **Stages A–D dogfood swarm health pass** (`swarm-1796324008-d980`, `292` findings fixed across all eight domains): hardened sim/audio/DOM lifecycle cleanup, keyboard and `aria-live` accessibility, reduced-motion compliance, loopback proxy and stdio input guards, voice worker path/auth handling, and release/workflow diagnostics (`VIBE_SERVER_VERSION` check, `compact` bleed checks, `--mcp` exit-code check, fork-PR OIDC exclusion, and remediation hints).

### Security

- **Dependency overrides**: updated `minimatch` (`^11.0.8`), `cross-spawn` (`^7.1.2`), `ws` (`^8.23.1`), and site `postcss-selector-parser` (`^7.1.6`).
- **Workflow & container hardening**: moved all `${{ ... }}` expressions out of shell `run:` blocks into `env:` bindings across `ci.yml`, `pages.yml`, and `release.yml`, passed `--ignore-scripts` to `pnpm install --frozen-lockfile` in CI and release workflows, pinned `npm@11.20.0` in `release.yml`, removed `chown -R node:node /app` in `Dockerfile`, and updated `catalog/server.yaml` and `catalog/server.vibe.yaml` `source.commit` pins to `3909320e`.

## [0.13.3] - 2026-10-15

### Security

A dependency patch. Nothing a player sees changes.

- **The MCP SDK moves to 1.32.1.** `@modelcontextprotocol/sdk` 1.30.0 had a high advisory fixed in 1.31.0 (GHSA-6qxp-vccf-f47h); `cabinet-server`, which the launchers bundle, declares it, so the floor in `packages/cabinet-server/package.json` is now `^1.32.1` and the pnpm lockfile resolves it.
- **Two transitive packages in the root lockfile are raised.** `proxy-addr` 2.0.8 (a critical IP-spoofing advisory, GHSA-jqcg-44mw-7w3h; it arrives through `express` under the MCP SDK that `cabinet-server` bundles) and `source-map-js` 1.2.2 (a high advisory, through the test tooling). Both are within the ranges their parents declare, so only `pnpm-lock.yaml` changes, and `pnpm audit --audit-level=high` reports no known vulnerabilities.
- **The docs site's lockfile is updated.** `sharp` 0.35.5, `source-map-js` 1.2.2, `http-cache-semantics` 4.3.0 and `smol-toml` 1.9.1 (three high, one moderate; `site/` is not in any published package). Ten moderate advisories in one chain (`@astrojs/starlight` > `expressive-code` > `postcss-nested` > `postcss-selector-parser`, GHSA-rj75-hqrm-r3gf) stay open: there is no upstream fix and npm offers only a breaking Starlight downgrade.

## [0.13.2] - 2026-09-30

A dependency patch. Nothing a player sees changes, and no path from the cabinets reached either advisory; this release puts the patched code in what ships.

### Security

- **fast-uri 3.1.8** (GHSA-hrr3-gc8f-f4qj), bundled into both launchers, both cabinet servers and the image through the MCP SDK's `ajv`. The advisory is host case folding on scheme-relative URLs, which could let a case-sensitive host allowlist be sidestepped; `ajv` only resolves the servers' own schema refs with it, so no allowlist read its output.
- **ip-address 10.7.2** (GHSA-h3mg-xc3c-68pw, GHSA-j6r3-76f7-8jcv), in the lockfile only. It comes through `express-rate-limit`, which only the SDK's HTTP transport uses; the cabinets speak stdio and it is in no bundle.

## [0.13.1] - 2026-09-30

A build fix for the image and a coverage upload in CI. Nothing a player sees changes; the image is rebuilt so its arm64 half no longer runs Node under emulation to get made.

### Fixed

- **The image's build stage runs on the builder's own platform** (`FROM --platform=$BUILDPLATFORM`). It only emits esbuild's plain-JS bundle, so the arm64 image no longer runs `pnpm install` under QEMU, which died with SIGILL and hung CI's Catalog job to its 30-minute timeout. Both architectures still ship and both list their tools over stdio; the Catalog build step now has a 10-minute timeout of its own.

### Changed

- **CI uploads coverage and test results to Codecov** over OIDC, with 20 seconds per test on the coverage run only.

## [0.13.0] - 2026-09-28

Four deferred proposals from the wave-10 feature audit, landed together: PWA basics for the page, a `/status` route that names which seats are dark and why, a `--check` flag on both launchers for headless MCP verification, and the first pass at factoring duplicated launcher CLI utilities into `packages/launcher/src/core.ts`. The post-v0.12.0 review backlog is closed.

### Added

- **PWA basics** (`manifest.json`, theme-color meta tags, Open Graph / Twitter card tags, favicon and social card SVG) so the page installs and shares cleanly.
- **`/status` route** on both launchers reporting Ollama, voice worker and Claude seat health with a 2-second probe timeout.
- **`--check` flag** on both launchers (`npx @mcptoolshop/ghost-on-the-menu --check`, `npx @mcptoolshop/vibe-typer --check`) that spawns the MCP server over piped stdio, sends `initialize` + `tools/list`, verifies the tool names match the contract, and exits 0 or 1.
- **`packages/launcher/src/core.ts`** holding shared utilities (`forwardSignals`, `exitAfter`, `versionIn`, `floorIn`, `nodeMajor`, `nodeFloorHalt`, `openBrowser`) so a third cabinet costs less and the two that exist do not drift. Both CLIs import from it and re-export for their tests.

## [0.12.0] - 2026-09-17

The dogfood swarm, whole, in one day on the Director's word: four health stages (bugs and security, proactive health, humanization, visual polish) and the feature pass framed as polish, with the player's pass on every wave and the Director's read on the served bundle between them. Both cabinets play on a phone; full screen survives the flow into the next tape; the typing cabinet has a run code that replays and an end card that goes on; the hosted tier is opt-in; the image answers help and version and stops when asked; Ghost's music is a playlist of seven generated pieces; the boss waits for its grid and the column holds six. The record is `docs/dogfood-swarm.md`.

The dogfood swarm's health pass, Stage A, on the Director's word after he read nonsense on 0.11.0 and said the reviews and the briefs were not sufficient. Every wave and every merge now carries the player's pass: the coordinator plays the built bundle and reads every line on the field before anything is collected or merged, and a second reviewer of another family reads the game's transcript rather than the diff. The run's record is `docs/dogfood-swarm.md`; the owed review of the proofread commit is `docs/vibe-typer.proofread.review.md`.

### Added

- **Play on a phone.** Both cabinets were dressed for a phone and neither could be played on one. Ghost's field takes a finger: hold its left or right to move, the band under it to fire, with the zones drawn only where the pointer is coarse and the browser's scroll and zoom held off the canvas; the sim's input gained an optional target and a held fire for a later shell. The typing cabinet raises the soft keyboard on a tap of the editor and reads it the way it reads keys. One line under each cabinet card says how that cabinet plays on glass. Full screen keeps its controls, and it survives the flow into the next tape now (the Director found it breaking there: full screen is the shell's root, which outlives a remount, rather than the field).
- **A run code for the typing cabinet.** The seed never replayed a run on a browser that had played before, because the stored practice pairs weighted the draw. The end card shows a code that carries the seed, the tier, the mode and a digest of the pairs, the menu box takes it and tells the player when it has a typo, and a replay plants the pairs the code names.
- **The typing cabinet's end card goes on.** Build this again and The next product beside the way back; the menu marks what this browser has shipped and opens on the product after it.
- **Levers a player could not reach.** The typing sim takes a reading-speed multiplier, a check-in interval with an off position, and a starting rung for endless, all defaulting to today's run; the shipped numbers do not move. The settings row for the first two is owed.
- **The hosted tier is opt-in.** The shooter's launcher passed an exported Anthropic key to the say seat ahead of the local model the player picked, where the typing cabinet's launcher refused to on purpose. The key is used only when `CABINET_SAY_CLAUDE=on`, the launcher says in a sentence which tier writes the lines and that it costs money, and a run stops spending at a ceiling of lines. Both launchers refuse a Node under the floor in their own words and name their tools under `--mcp`.
- **The image answers help and version, and stops when asked.** Both stdio servers branch on `--help`, `-h` and `--version` before starting anything, and register the stop signals, so `docker stop` ends the container at once. An unset `VOICE_URL` means no voice.
- **What a client can read.** The `tapes` tool marks each card as baked or added by the operator and names the one the round is playing; the shooter's `view` says when the round was replaced, in the typing cabinet's words and position; both views say whether the reaction slot or a spoken line is waiting. The fire seat backs off a dead daemon instead of retrying every frame.
- **Three things Ghost computed and never said.** A press refused by the column cap, a hit on a hull that lived, and the fog landing on the ship each have a cue now; the hull flashes; the fog has a caption pool of the lead's lines; the hull's hit points are a lever. The pilot rests a seat that failed instead of paying its timeout every beat.

### Fixed

- **Stage D of the dogfood swarm: what is drawn, printed and laid out says what it means.** Eighty-four fixes from a visual-polish audit (`docs/dogfood-swarm.md`, waves 8 and 9). In the browser: the dark theme's controls and pane edges at a contrast an eye can find, the editor's finished lines darker than the ones not yet typed and both readable; the typing board collapsing to one column where its tracks stop fitting rather than overflowing between a tablet and half a display; the cabinet cards on the shell's own column grid. On Ghost's field: captions on a floor below the trophy row; the bezel's power glyphs in fixed sockets, each its own shape as well as its own color; the fog painted over what it falls through with a lip on its edge; a boss drawn to fit and every hazard drawn at the box that hits. In the runners and the print: a round's closing rows once, one label convention, one separator, a unit word under the valuation, an endless level counted from one, a nameless tape given a word. In the launchers: one help shape under eighty columns, one halt shape with a next step, a refusal per cause instead of four under one word. In the cabinet server: every argument described and every tool titled in the approval prompt, the gate's own ceilings as the schema's bounds, one operator grammar on stderr, and the worker's error word no longer landing on the bezel. Under the shelf: the code gate's refusals name the bound they applied, the loaders say the rule beside the key, and the authored pools were normalized mechanically to one house style, no line reworded.
- **Stage C of the dogfood swarm: the cabinets say what they are doing and take the keys.** A hundred and seven fixes from a humanization audit (`docs/dogfood-swarm.md`, waves 6 and 7). In the browser shell: Ghost keeps the keys after the full-screen button and the typing cabinet has a focusable field, so a keyboard-only player is never stranded; the field mirrors its captions and the end scene to a screen reader, the chat announces each finished line once, the four announced spans on Ghost's row are one, disabled controls explain themselves in visible text, the cabinet switch is a tab list, and every developer word on a player surface is gone ("looking for a model on this machine", "the local voice is not running"); the end scene says the next tape follows on its own and that any key holds it; the model pick, the picked tape and the settings are remembered. In Ghost's sim: the boss card waits for the wave card's whole beat; a lost lamp says a word by its cause, a caught drop and its ending say one, and the bezel lights a glyph per live power; the closing scene says whether the tape ran out or the lamps did; endless carries the line bags across calls, says a lamp came back only when one did, names the last call, and has word ladders past twelve calls and past the climb's ceiling; the rungs have names and a line on what they change; a transcript keeps every line the round said; a refusal never prints the forbidden word it caught. In Vibe Typer's sim: the transitional beats hold for a readable moment (`levels.pace.beatHold`, `chatGap`, Director levers) and every chat line carries an order and a due time; an accidental Enter is nothing, an unfinished clean line keeps what was typed, keys past the end are refused, Escape clears a line; Tab with no offer answers; a compaction says what it cost; the copilot has a real cooldown. In the cabinet server: the say gate's refusals name the class of the fault in words, the typing cabinet's gate reasons are phrases with the detail carried through, both cabinets say the same words for the same rule, the end scene and a stuck round are visible on `view` and in every lever's answer, a refused voice bearer is said once on stderr, a run rollover tells the client what it lost, every contract halt names its rule, and the tool counts in the catalog and the image header are gated by a test. In the launchers: every dead end carries a next step, `--mcp` says what it reads and what it ignores, both help texts list all six `CABINET_*` variables, a moved port is said beside the one asked for, refusals are split into found, not proxied and no upstream with plain reasons, size and rate refusals carry their cap and a retry hint, a quiet seat is said once and its return is said, and the pack scripts halt on a missing value. The Director, playing 0.11.1 with the two-minute beds: enemies rarely attack, only the boss does, and a round stops dead at its scene. Measured in the sim under a player who holds fire and sweeps: eighteen of a round's twenty-seven sprites died on their entry paths, six ever reached the hover, and the formation fired zero to six shots in a hundred-and-five-second seat round. Three line defects (found through a consult with Grok, `docs/ghost-attack.grok-consult.md`): a sprite spawned half above the top edge could be killed before it was on the field; a shooter's clock started on its first eligible tick rather than at its entry; a diving grid dropped its gun. Four levers, each optional and reading as before when absent: `fire.json` formation `shooters`, `onEntry` and `firstShot`, and `ladder.json` rung `shotsInFlight` (Galaga's rule, a cap on the ship's shots in the air so the aim matters and a formation finishes its entry). The tune is the Director's, after he played three gentler ones and called each too thin: at seat every class fires, on the way in, the first shot at three tenths of a period, the ship holding three shots; live the same and a little faster; hardcore fires every 1.6 seconds with wider spread, faster dives and a faster boss, the ship holding two, on its one lamp. The fairness band's bars for the tiers that fire were re-based to what its bots measure at that heat, with the reason beside each: the bots do not dodge, and whether a rung is beatable is the human bar. The play flows into the next tape by itself after the end scene has held (`NEXT_TAPE_S`, seven seconds; a click inside the hold replays the tape, the Next button skips the wait).
- **The agent's lines read at the pace of an inner monologue.** The Director: the lines left too quickly and the pause between them was too brief. An aside holds longer and the silence after it is longer than the aside; a wave card and a catch word hold a beat longer. Director constants in the sim (`ASIDE_HOLD_S`, `ASIDE_GAP_S`, `ASIDE_FIRST_S`, `WAVE_CAPTION_T`, `CAPTION_T`).
- **Formation fire comes from above.** The Director: a sprite that enters from the bottom of the field fired an aimed shot from beside the ship, and a shot from the side cannot be dodged. A formation sprite now fires only when it is at least `fromAbove` pixels above the ship's row (`fire.json`, a quarter of the field at every rung that fires), so the answer sprites are quiet until they have climbed and a low swoop never fires sideways.
- **The agent's lines are bags, and they grow.** The Director's standing rule: the agent's dialogue must not grow stale, so every pool is drawn at random and no line is heard again until its whole pool has been heard, and the lead adds and edits lines on every update of the repo until the pools feel diverse (`docs/ghost-lines.md`). Every wave card, boss line, aside, catch and end line now comes through a per-pool bag that the browser keeps across tapes and visits (`ghost.lines`, beside the prefs); a runner or a test walks a fresh bag from the seed. A hundred and twenty lines written by the lead in the agent's voice this pass: eight per wave kind, six per boss, eight per aside kind, eight per catch kind, eight ends. The letter seat's alphabet is the whole alphabet so the boss pools can grow past sixteen. Thirty-four more at the reactions landing the same day, two per pool.
- **The boss waits for the grid.** The Director: the boss appeared too quickly. A boss whose grid enters on its own now takes the field once that wave's grid is downed, or halfway through the wave if the grid still stands (`BOSS_ENTRY_AT`, a Director constant in the sim), so the formation is fought alone first and every wave still gets its boss. The Whisperer, whose grids come out from under it, still comes at once. The endless band's idle bar follows: a ship that never moves can live past its first call at seat now, and never outlasts the reader.
- **The music is a playlist.** Each rule the beds had this day, the verse hold, the full-length hold, the boss's own music at once, replaced a piece before it could settle. The Director chose a playlist instead: the recorded beds are a playlist: a piece runs from its first bar to its last, the next is drawn without repeats until the set is spent, and no event on the field replaces a piece; a boss no longer brings its own music, and the scene between two tapes does not stop the piece. The next piece comes from a bag the browser keeps (`ghost.songs`, beside the lines' bags), so the walk carries across tapes and visits; a runner with no bag rotates the pool from the seed. All eight beds are in the pool; the hold, the wave-named switch, the boss-at-once rule and the bed's entry seek are gone, and the music leaves only on the way back to the cabinets.
- **A round flows into the next tape.** The end scene is a breath of two and a half seconds, long enough to read the closing line, then the next tape starts on its own (`NEXT_TAPE_S`, a Director constant; it was seven). Only Escape on the field or the pointer on the controls row holds the scene; the arrows and fire, which a player is still pressing when the scene lands, do not.
- **The playlist is generated.** The Director heard silence inside the pieces, and measuring continuity (which the music pass never did) showed the recorded beds silent inside their own loops, the arrangements silent at every seam and, on one bed, for more than half the piece, and the pass's generated candidates silent from half a minute in. Seven new pieces generated on Comfy Cloud with ACE-Step 1.5 in the arcade's register, each measured for continuity before anything else (four of eleven left out), trimmed to their music, mastered to one level and installed: no half-second under thirty-five decibels below full scale in any of them. The receipt with prompts, seeds and trims is beside the files under `docs/art/`. A between-rounds gap is closed too: a piece that ends during the scene is followed at once instead of at the next round's first tick.
- **The three boss beds rebuilt.** The Director found the boss music mostly silent and not daunting. Measured, the whisperer, menu and doorman beds opened on seven to ten seconds under thirty decibels below full scale and carried thin stretches inside; the originals are forty-second files whose music stops early, and the music pass had built their intros and breakdowns from that silence. Each is now its own loop, trimmed to its last whole bar and repeated to two minutes with a one-beat crossfade at every seam, mastered toward two LU above the set (the whisperer reaches one at the limiter's cap), with no window under thirty decibels below full scale anywhere. The whisperer and the doorman sit in the playlist like the rest. The menu's loop version read as repetitive and harsh as a piece, and the Director took the menu out of the pool altogether: seven beds ship, and more are the next dogfood swarm's. The arrangement, mastering and encoding scripts gained a loop shape, per-key targets and a partial run; `docs/music.md` carries the rows.
- **The bags survive a reload mid-round.** The store was written at the scene and on leaving the field, so a reload during a round heard that round's lines again (Kimi's review of the lines commit); the shell writes it on `pagehide` as well, with a mount test.
- **The formation sweeps the field and aims.** The Director: the enemies never went to the far left or right, so a player parked at an edge was hit by nothing but a dive and the odd curved shot. Two changes. The hover was a six-pixel wobble about a sprite's home; it is now Galaxian's drift, the whole formation swinging side to side as one block as far as the room on either side allows, so its spacing holds and its outer sprites reach the edges (`ladder.json` `sweep`, `sweepPeriod` per rung; a march that wrapped around the field was tried first and read on the played pass as a kill lane, every sprite crossing a parked ship's column once a period). And a formation sprite aims at the ship where the rung says so (`fire.json` formation `aim`, on at every rung that fires), because a straight-down shot from a sprite that is not over the ship never lands. With that, the fairness band's bars for a scripted bot's survival or lie-finding at seat, live and the climb are retired with the reason beside each: no bot that neither dodges nor fires under rain lives or finds under this heat, and whether a rung is beatable is the Director's play; the andon bars stand.
- **A column of six.** The Director: two or three shots in the air read as weak. The ship's shots in flight are six at seat and live and five at hardcore (`ladder.json` `shotsInFlight`), the rapid drop above them at eight; the endless band's seat bar follows (the mover clears more and lives about as long as the reader now, so the bar is that the reader keeps pace).
- **Three fire drops, and a wider column.** The Director, after the capped column shipped: two shots in the air is weak, give the player something to catch. A downed grid now lets one of three drops fall, drawn by seed over the weights in `drops.json`: the spread (three shots a press, as before), rapid (the column opens to eight shots with a short cooldown for eight seconds) and pierce (a shot keeps going through what it hits for eight seconds). The rung caps rise to four at seat and live and three at hardcore. The rapid and pierce drops are blocks in their own colors until the art pass draws them.
- **The lines that land against a request follow the request.** The player's pass found the mechanism behind most of the nonsense the Director read: the user's reactions were keyed to the code construct a snippet teaches (a loop, a reduce, an insert), not to the ask, so a sandwich ledger was answered with a duck and a cat's greeting with a parrot. That pool is off behind a lever (`user.reactionsByTopicEnabled`, false) until an authoring run writes reactions beside each ask; while it is off, the reaction is one of the generic lines that are true of every request, and a level's three reactions and its verdict are four different lines. The tier reaction pools were measured and are not neutral either (seventy of their hundred and eight lines name a piece); they are pinned so the number cannot grow, and the authoring run is the Director's to approve. Two generic lines that asserted a launch mid-level were cut by the lead.
- **Endless draws no ask written for another level's product.** Twenty-three per-snippet asks that name a story level's thing (the ducks, the sandwiches, the socks, "her name") carry `for: <level>` and play only inside their own level; elsewhere the tier template ask plays. The loader refuses a story noun without a level. A product with a relative clause is filled as "it" ("make it give the engineering team a raise", not "make an app that rates hat collections give the engineering team a raise"). A level played off its own stack is moved off its story too. The seat's request buffer is tagged by level and stack and capped a level ahead, and a fed reaction lands only on the request it was written about.
- **The reviews by product name nothing the level did not build**: five cut, the piece test extended to that pool with one exemption (a word in the product's own name), and the loader halts on a review keyed to a level that does not exist.
- **The chat header and the preview's label follow the product in endless** instead of staying on the first level's.
- **The quick sync reads as a meeting** in the chat pane: the meeting's lines are marked and bracketed by "the meeting starts" and "the meeting ends", built from the cabinet's own beat word.
- **The hint under Vibe Typer's field** names the faded text, not "the ghost"; the word is gone from the cabinet.
- **The keyboard works everywhere on Vibe Typer's field**: Tab moves focus when no completion is offered, Enter and Space reach the button under focus, the standup's buttons work, and the field's listeners are dropped at the standup. The pane no longer shakes or flashes for a player who asked the system for reduced motion. A seed longer than twelve characters plays, stores and shows as one string.
- **Ghost's beds hold for their own length.** The hold was a flat 36 s while three beds run 40 s, so the boss themes were cut four seconds early every time (the Director's finding). A bed now holds for its file's duration, 36 s only until the length is known.
- **Tape header text is stripped before it reaches Ghost's field.** The end scene's furniture and the shift's call card are sanitized against the screen needles inside the renderer and the card (a line that strips to a bare label is dropped), the three header fields are constrained at the tape-core boundary (verdict words, control characters, over-long values refused; a digit in a server's name is allowed and stripped by the screen), and a hostile-tape test proves both paths go red without the guards. Wave restarts reset the boss-intent prefetch clock; an answer drawn for a view no longer on the field is dropped; a wave the clock jumped over is closed; dead hulls leave the enemy array each frame and copies are counted live; finished oscillators are pruned.
- **The say gate refuses a character nobody typed** (controls, zero-width, bidi) and an over-long line instead of clipping it; the vibe `ask` checks its fourth required field; a text property's bound is capped in the contract loader; a sim throw inside a stdio server is a quiet round, not a dead server; a take's url is checked before it is played. The voice worker compares its bearer in constant time, accepts only the take ids it mints, names the Archivist in its recognition hint, bounds its accept path, and has its first tests. `speak` declares `openWorldHint` true because it does post to a worker. `CABINET_TAPES_USER` set on the typing cabinet says so on stderr instead of being ignored. The catalog's pin moved to the v0.11.1 landing commit.
- **The launchers refuse a request addressed to somebody else**: a Host that is not this cabinet's own loopback name on its own port, or an Origin that is not that origin, is answered 403 before any socket opens toward the daemon, the voice worker or the say seat. Ghost's launcher leaves the endless seat dark on purpose. The pack gate checks whose stdio server a package carries (by the name it answers `initialize` with), halts on a public directory no cabinet claims, and every one of its checks is proven to go red, for both cabinets. The proxy has its own 1 MiB cap and lets go of the upstream when the browser hangs up; a reset is no longer reported as "too large"; a killed cabinet server exits 128 plus the signal; `--port` takes decimal digits only; the release workflow's apostrophe rule covers every multi-line quoted block; two `--help` lines say what they mean.
- **The runners share one library**, never print a stack, refuse a transcript they cannot read, and `pnpm test:play ghost` fails on a forbidden word in its own printed transcript. `pnpm transcript` prints every chat line, toast and milestone of a Vibe Typer run (or every caption and aside of a Ghost round) for the player's pass. The film loop is capped; `voice.mjs` parses its flags like its siblings.
- **CI** gates pull requests on the same paths as pushes, drops the base-branch filter from `pull_request`, states each workflow's measured per-run minute cost, marks audio and image files binary, and lints `.mts` scripts.

## [0.11.1] - 2026-09-16

The Director played 0.11.0 and read it. Three things followed, all on the published page before this tag: the agent's face moved to the editor, the pools that are drawn blind were proofread by hand, and the Docker image carries both cabinets.

### Changed

- **The agent's face heads the editor**, its own pane, beside the beat word; the chat header keeps the user's face before the product and never names the user. Read off the published 0.11.0 by the Director: the agent belongs beside your reply, not beside the user.
- **One image, both cabinets.** The Docker image carries Vibe Typer's stdio server beside Ghost's; `CABINET=vibe` selects it and everything else stays the shooter. Pushed to GHCR as `:0.11.0` for amd64 and arm64, the first image since `:0.7.0`; the build stage copies every workspace importer the lockfile names.
- **The lines that are drawn blind no longer name a piece.** The Director played 0.11.0 and read nonsense: a reply promising a greeting under a request for a sandwich ledger, a check-in asking whether the ducks move, an integration ask about a hinge asking a door to creak. Those pools (the agent's replies, ship lines and check-in answers; the user's check-ins, one-more-things and generic reviews) are picked with no knowledge of the request, so the lead read every one and kept only the lines that make sense against any request: 84 replies became 23, 24 ship lines 9, 58 check-in answers 15, 36 typo lines 16, 50 check-ins 20, 36 one-more-things 14, and the 24 generic reviews were rewritten as 12 that praise the work and not a piece. A test now refuses any piece noun in those pools, both voice sheets carry the rule, and the loader's floors are what a level's draw needs rather than the size the authoring run wrote. The integration stack's asks are written from the tool the code calls ("get {product} to call the weather tool and show me what it says") instead of a template pool; the eight generic lines that remain play only when a tool's name cannot be said on the field. The sandwich-ledger level's hardcore drain moved from 0.00544 to 0.0051 because the shorter replies tipped a level that was already on a cliff two ten-thousandths wide; the level moved, not the bar, and a design look at that level is still owed.

## [0.11.0] - 2026-09-16

Slice 4 of Vibe Typer: the container tools, the rest of the look, the voice on the user's lines, beds per stack, and the editor on another family. Builds, numbers and the outside reviews in `docs/vibe-typer.slice4.md` and the `docs/vibe-typer.slice4*.review.md` files beside it. The backdrop was generated and dropped before the merge; its spend is on record. The user of Vibe Typer is a man with an overgrown beard and messy hair, in the avatar, the voice and the voice sheet.

### Added

- **A reaction beside every request in Vibe Typer.** Two hundred and forty-nine snippets carry a `reaction`, the user's line when that piece ships, written against the request by Mistral Large 3 from the user's voice sheet, read back by a second family (glm-5.3-flash) that named rows and reasons and never rewrote, and held by a gate to the request's own words: no piece the ask did not name, no digit, no story noun off its level, no line twice across the corpus and `user.json`. A level's last ship still says the product's review. The lead read three levels as a player and rewrote twenty-nine of the flattest lines by hand (`docs/vibe-typer.reactions.md`). `pnpm author run --only snippet-reactions --editor <spec>` is the target; the receipts are under `packages/vibe-typer/authoring/`.
- **Vibe Typer as an MCP server.** `npx @mcptoolshop/vibe-typer --mcp` now speaks MCP on stdio: an endless run plays inside it under a typist at a human pace, and any MCP client sits in the user's chair through four tools, `view`, `product`, `ask` and `react`, all answered in words. The contract is `packages/cabinet-server/tools.vibe.json`, mirrored into `catalog/tools.vibe.json`, with its own stdio entry beside Ghost's. `ask` goes through the same code gate the local seat does and refuses a repeat; `react` holds one line for the next ship; a refusal answers the rule in one word and never the code. One fact-blind test per tool. `pnpm sit --cabinet vibe-typer --seat mcp` measures a live model through the contract and prints ten sampled asks. The Vibe tarball grows by the bundled server (73 files, 1.49 MB packed).
- **Piece tiles.** Fifty-six painted tiles, eight kinds a stack (a function, a table, a button, a route, a loop, a file, a message, a chart) in each stack's palette, generated through Comfy Cloud as one contact sheet a stack and sliced on this side by a committed script; the preview draws a tile over each block when one is loaded and the flat block until it is; a piece's kind comes from its snippet's topics, with a stable hash for the rest. Receipts in `docs/art/receipts.json`; the python sheet missed its palette twice and the paler re-roll ships, stated as a miss.
- **Avatars.** The user (a man with an overgrown beard and messy hair at a laptop, as the Director set the character) and Sprocket (a friendly terminal face) in the chat header beside the names, sized with the type setting, the plain text as the fallback when an image is missing. Nine generations through Comfy Cloud, two installed; the takes that missed or were superseded are in the receipts with the reason in words.
- **The voice on the user's lines.** With the local voice worker running (`pnpm voice`) and the Voice box on, the user speaks his asks, his one-more-things, his check-ins, his reactions and his reviews in a preset voice from the worker's catalog (`patterns/cabinet.json → voice`, named in the voice sheet too), every take heard back and receipted by fx-dub before it plays; never the agent's lines, never the meeting chatter. A take that misses its beat waits for the next ask; at a request boundary the reaction is heard before the ask. The bed ducks under a take; the keystrokes do not. `npx @mcptoolshop/vibe-typer` now proxies `/voice` to the worker with the same allowlist Ghost's launcher uses (`VOICE_URL`, `VOICE_TOKEN`). `pnpm sit --cabinet vibe-typer --voice on` measures it.
- **Milestone cards and the deploy ribbon.** A painted card for seed, series A and unicorn, drawn over the preview for the toast's duration with the milestone word as text on its empty half, and a ribbon at the deploy with `deployed` written on it by the shell; the plain word and the flat bar stay as the fallbacks. Thirteen generations through Comfy Cloud, four installed; the amber came out orange and the three navies differ slightly, stated as misses. Found on the way: the Flux node honors explicit width and height, so banners are asked for at their own aspect.
- **Beds per stack.** Seven instrumental loops from ACE-Step 1.5 through Comfy Cloud, one per corpus stack and one for the wires, 38 seconds each at the procedural bed's tempo in one key, cut so the loop is continuous in the source and checked to carry no words. `music: on` plays the level's stack bed with the tempo rule as before and crossfades on a stack change; `soft` keeps the procedural hat; `off` stays off; a bed that fails to load falls back to the procedural bed silently. The pack and the release check require all seven by name. Receipts in `docs/art/receipts.json`; the Vibe tarball grows by them to 6.55 MB packed.
- **The editor on another family.** `author.mjs edit` now refuses an editor of the same family as a pool's writer (or a writer it cannot read) unless told otherwise with a reason, names both families in its receipt, protects the voice sheets' own exemplar lines from being dropped, scopes a repeat to its own bracket, and runs at a judgment temperature. Mistral Large 3 read Kimi's pools once: 83 lines dropped, 275 drops refused at a floor, one kept as the sheet's own, no lever moved. The agent's replies are excluded by rule, because their length is the hardcore clock; two record pools were skipped on measured unreliability and are named in the slice doc. Receipts under `packages/vibe-typer/authoring/`.

### Changed

- `release.yml` smokes both `--mcp` tool lists (six and four) and requires the stdio bundle in both tarballs.
- The Ghost package and its server are unchanged; the Docker image still carries Ghost's six tools only.

## [0.10.0] - 2026-09-16

Slice 3 of Vibe Typer, and one package per cabinet. Builds and reviews in `docs/vibe-typer.slice3.md` and the `docs/vibe-typer.slice3*.review.md` files beside it.

### Added

- **Sixteen story levels.** Each level is one product, four pieces of real code pinned in order (the setup, two escalations, the deploy with a twist) and a premise the standup shows; two per corpus stack, a third for python and javascript, two on the integration stack. The menu is grouped by stack with a difficulty word. Every snippet in the corpus carries its own ask, so the request describes the job the code does.
- **Check-ins.** During the code the user asks "is it live yet" at a seeded interval; the agent answers once the line in hand is out. No context cost, no streak change, no value; the band proves it with a run compared byte for byte against the same run with check-ins off.
- **Reactions that know what shipped, reviews that name the product**, and every pool three times its slice-1 size, written by `kimi-k2.6:cloud` from two voice sheets (`packages/vibe-typer/patterns/voice/`) through the word gate and an editor pass, by `packages/vibe-typer/scripts/author.mjs` with receipts under `authoring/`. A forty-line sample from three models sits in `docs/vibe-typer.author-sample.md`.
- **Endless on a model (G28 amended).** With a local daemon, a seated model writes the product, the asks and the code the player types, behind a mechanical code gate (`packages/vibe-typer/src/codegate.ts`) and the word gate; `/cabinet/endless` on the dev server and the launcher; the shell prefetches and falls back to the corpus silently; the seat is named on the menu's endless entry and in the controls row, never on the field. `pnpm sit --cabinet vibe-typer` measures a seat live.
- **American English with a test** over every lever, the corpus titles and notes, and the shell; the gate also refuses non-ASCII characters and the inflected forms of the barred words.
- **A settings row**: type size (large by default, applied through one CSS variable, no mid-token wraps), keyboard, sound, a music setting (soft by default: no kick under the draining bar; on and off), and the agent's name, which defaults to Sprocket.
- **Art through Comfy Cloud**: the Vibe Typer logo and five device frames (terminal, phone, notebook, ledger, wires) with the rectangles as fallback; receipts in `docs/art/receipts.json`.
- **`@mcptoolshop/vibe-typer`** from `packages/launcher-vibe-typer`: each cabinet is its own npm package; `VITE_CABINET` builds one cabinet's shell; the pack script is shared and split by cabinet; `release.yml` publishes both under one version gate with an idempotent loop.

### Changed

- `@mcptoolshop/ghost-on-the-menu` is Ghost only again; the arcade with both cabinets on one switch is the Pages build.
- The beat words moved into `cabinet.json`; the bed's `on` mode is the v0.9.0 bed.

## [0.9.0] - 2026-09-15

The second cabinet. Vibe Typer is playable in the browser and rides inside the npm package beside Ghost. Design and lock G23–G30 in `docs/vibe-typer.dispatch.md`; each slice's build and its outside review beside it.

### Added

- **Vibe Typer, slice 1: the package** (`packages/vibe-typer`, private). A second cabinet, headless only: a seeded sim (`createRun` / `stepRun`), the corpus ported from dev-op-typer (249 snippets, six stacks, seven bands, with teaching notes) plus an integration stack built from tape headers and rows, a deterministic difficulty formula (surprisal, bigram travel, length, punctuation, identifier and bracket weight), the scoreboard (valuation, vibes, streak, milestones, Copilot), the context timer (compaction in levels, the end in endless and hardcore), authored user and agent lines behind the same word gate as `voice.json`, three bots and a band of sixteen bars, and `pnpm test:play vibe-typer` in `verify`. Design, research and the lock G23–G30 in `docs/vibe-typer.dispatch.md`; the build in `docs/vibe-typer.slice1.md`. No shell yet; that is slice 2.
- **Vibe Typer, slice 2: the shell** (`apps/cabinets`). The menu opens on a two-card switch with Ghost selected; Vibe Typer's own menu lists the eight products, Endless, the four tier words, five keyboards, dated jokes, the agent's name and a seed box. The field: the chat in blue and page colour, the editor with ghost text and a caret, the canvas preview that grows by exactly what the score counts, the scoreboard (valuation, vibes, streak dots, the context bar), the standup with the seed and the opt-in retro. Sound: five keyboard sample sets from dev-op-typer with round-robin, detune, a polyphony cap and the streak's semitone climb; an exhaustive cue table; a procedural bed with tempo on vibes, held through a level's last request. Quick sync, the one sim change: a meeting of three short lines between two requests, the bar not draining. Twenty-five shell tests including a jsdom mount test. Build in `docs/vibe-typer.slice2.md`.
- **The README is the arcade's entrance.** Ghost on the Menu's page moved to `packages/ghost-on-the-menu/README.md`; the repo logo is the cabinet render; repo description and topics follow.

### Changed

- Every package is on `0.9.0`; `SERVER_VERSION` matches. The launcher now serves both cabinets; `--mcp` is still Ghost's server.
- The landing page is the arcade: a cabinets section with both games, an "Inside Vibe Typer" section, an "Inside Ghost on the Menu" section, and the play cards. The handbook gains a Vibe Typer page and its index, getting-started, reference, architecture and security pages describe two cabinets.
- The dated-jokes switch was removed on the Director's word; the user's lines anchor to durable developer experience only.

## [0.8.2] - 2026-09-14

The npm play path lights the local seats. Grok's review of v0.8.0/v0.8.1 (`docs/npm-launcher.review.md`) found that `npx` served the Pages chrome: `import.meta.env.PROD` stripped the Ollama / Voice / model picker, so the proxies sat unused. `--mcp` was already fine.

### Fixed

- **Launcher play mode mounts the local seats.** `VITE_LOCAL_SEATS=true` at pack time. Pages still omits them (cannot reach a daemon). The pack andons if the play bundle is missing `data-local-seats`, `/ollama/api/tags`, `/ollama/api/generate`, or `Ollama bosses`.
- **Archivist can sit the say seat.** `BOSS_KINDS` in the launcher and the Vite say route includes the fourth boss, in step with the sim.
- **Next-verb reaches the daemon.** `POST /api/generate` is on both allowlists (the fire seat stays on `/api/chat`). Pull, delete and create still 404 before a socket opens.

### Changed

- Every package is on `0.8.2`. `SERVER_VERSION` matches.
- Allowlist is seven calls, not six. Keep the two copies in step (`allow.ts` and `vite.config.ts`).

## [0.8.1] - 2026-09-14

A patch for the one defect `v0.8.0` shipped, plus the art the npm page was missing.

### Fixed

- **The MCP seat announces its real version.** `v0.8.0` handshook as `0.7.0`: `SERVER_VERSION` is a hand-written constant in `cabinet-server`, and the release gate compared only `package.json` against the tag even though `SHIP_GATE.md` names the constant explicitly. The gate now reads it out of the source and halts on a mismatch, naming the file and the value to set. Negative-tested by reverting the constant.

### Added

- **Hero art on the npm README.** The package page had no image at all. The art is the spread — the player craft firing a fan of amber tracers through teal shockwave rings — selected from six Flux 2 Pro concepts. It lives in the brand repo beside `icon.png` and `readme.png`, quantized to 256 colours (233 kB), referenced by absolute raw URL because npm does not resolve relative image paths. The repo README and its eight translations are untouched.

## [0.8.0] - 2026-09-14

The cabinet goes on npm. One package publishes — `@mcptoolshop/ghost-on-the-menu` — and the other four stay private. Published by CI over OIDC with provenance (`_npmUser: "GitHub Actions"`, sigstore log index 2837055244). Translations shipped with the tag, all eight languages. Still `0.x`; the cabinet lock is unchanged.

### Added

- **The npm launcher.** `packages/launcher` publishes as `@mcptoolshop/ghost-on-the-menu`. `npx @mcptoolshop/ghost-on-the-menu` serves the built shell on `127.0.0.1` and opens it; `--mcp` hands stdio to the cabinet server, so `npx` joins the Docker image as an install path for the MCP seat. `--port`, `--no-open`, `--help`, `--version`. No runtime dependencies: esbuild collapses the workspace, which is what keeps this to one package instead of four.
- **The local seats, without a clone.** The launcher carries the two allowlisted proxies and the say route that `apps/cabinets/vite.config.ts` gives a developer, minus Vite, so a player who only ran `npx` gets the Ollama bosses and the voice. This is the difference from the published page, which structurally cannot reach a daemon. The proxy allowlist is six calls and nothing else; the server binds loopback only.
- **`release.yml`** on `release: published` and a dry-running `workflow_dispatch`. Trusted Publishing (OIDC) with provenance; no `NPM_TOKEN` in this repo. Five gates halt before the irreversible step: version-matches-tag, `pnpm verify`, the build, a bin smoke that runs a real `tools/list` over stdio, and a tarball contract (required files present, no sources leaked, twenty tapes). The job declares no environment, because the trusted publisher names none and the OIDC subject claim would not match if it did.
- **`pnpm build:launcher`** at the root, and `docs/npm-launcher.md` — the numbers, the refusals, the standards scoring, the compensators, and the registry-propagation trap that cost this release two wrong turns.

### Changed

- Every package is on `0.8.0`.
- **Cutting a GitHub release now publishes to npm.** It used to be an undoable act; after 72 hours an npm version can only be deprecated, never unpublished.
- `tape-core`, `ghost-on-the-menu`, `cabinet-server` and `cabinets` stay `"private": true`.

## [0.7.0] - 2026-09-14

Dogfood swarm after v0.6.0: health A–D, a visual/audio pass, then feature slices A–D (shift flavors and a new inspect-wave cast; Ollama next-verb; sealed Catalog volume). Still `0.x`. English README, landing, and handbook are current. Translations skipped for this tag (GPU in use). No npm.

### Added

- **Shift flavors (A).** Four authored landmarks on climb `[0, 0.35, 0.7, 1]`: pressure, area-deny, a rest-shaped trough on the third call, and a peak. The card between calls names the next fight in words (biome, motif, silhouette), no digits. The field room follows the named bed. Climb stays data; lamps still refill; the four-word code is unchanged.
- **Inspect-wave cast (B).** Unique hulls **probe** (a dart), **shelf** (a ledge across the lane), **ledger** (a stacked elite). **Archivist** is the inspect closer on a shift (idle catalog / open drawer). Picker-alone inspect keeps the old empty hover so the tape-alone fairness band holds. Lies still share honest sprites until hit.
- **Ollama next-verb (C).** `askNextIntents` fills a closed-set `bossQueue` off the beat. Cadence and look-ahead are data in `fire.json`. A hung or missing answer is script, never a stall. The picker writes a library line after fire (`a wide fan`, `a held breath`). Pages omits the local Ollama/Voice chrome.
- **Catalog volume (D).** Optional `CABINET_TAPES_USER` overlay beside the baked twenty. Catalog card stays silent; `disableNetwork: true`. Dockerfile FROM lines digest-pinned; CI builds `linux/amd64` and `linux/arm64` and refuses `:latest`. Host compose lives at `voice/compose.host.yaml`, not in the listing.
- **Aside pool.** Offline gated mutters (24 per room) drawn from a seed bag without replacement. Not an Ollama seat.

### Changed

- Named wave and boss beds play as themselves. A song holds 36s (one loop) before the wanted bed comes in. Recorded beds come in ducked so shots and the catch still read.
- Play-row difficulty drives the intro copy (hardcore: one lamp and falling plates).
- Pages `play_index` derives the uploaded sprite and track roster from `SPRITE_KEYS` / `TRACK_KEYS`.

## [0.6.0] - 2026-09-11

The game's direction, solidified: you are the agent, and the rig hands you the calls. The shift (slice 7) makes a play a run of four recorded bouts as one agent session, with a climb in data and a name of four words; the music was reworked to follow the seed and carry through a shift; the cabinet server ships as a Docker image with the Catalog entry drafted; Grok's reviews of slices 6 and 7 are applied (`docs/cabinet-container.review.md`, `docs/shift.review.md`). Still `0.x`: the seats and the voice need the local shell; Pages serves the game with the shift and the music.

### Changed

- **The music, on the Director's play notes (2026-09-11).** A round opens on a bed its seed picks from the five wave beds (inspect, breather, poison, rug, unlisted; four of them had become unreachable after the boss beds took their waves), holds it for the two minutes, then rotates to the next; a boss wave still brings its boss's bed once the hold is up. The player now lives as long as the page, so a shift carries the music through its cards and a restart carries the hold; nothing restarts from zero. The parallelism track is gone (too frantic): a burst speeds the playing bed up by fifteen percent, pitch kept, over a short ramp, and lets it back down; without beds the chiptune plays its own pattern faster.

### Added

- **The shift (slice 7, G19–G22, `docs/shift.dispatch.md`).** Beside the picker, **Shift** draws four tapes from the roster without replacement, seeded from the clock and never from a fact, scored for freshness against the last two shifts this browser took, and plays them back to back as one agent session: a card between calls names the next server, the policy and the tools the agent was asked to run (header words only); the lamps refill at every call (the Director's decision); the difficulty is fixed to the shift's; the closing scene lists the calls and a **code of four words** that replays the same shift or hands it to someone. The code is two alternating lists of sixty-four concrete nouns in `patterns/shift.json` (the rank of the draw, the difficulty, a check of the roster), no digit anywhere; a code from another roster says so. **The climb is data**: `copiesShift` and `intensityShift` per tier in `parallelism.json` are the reach the last call ends on, and `shift.json` says how far up the climb each call sits; the sim reads one number, `round.climb`, in the burst schedule and nowhere else. Measured on the band's new shift bar: as the last call at live the mover dies on nine tapes of twenty against five alone and still survives half the roster with half the lies found; the tape-alone bars are unchanged. `pnpm sweep --climb 1`. Two hundred and nineteen tests.

- **The container (slice 6, G18).** A root `Dockerfile` builds the cabinet server into one file on `node:22-alpine` with `tools.json` and the twenty tapes baked in, running as `node` over stdio; `.dockerignore` keeps everything else out. Measured under the Toolkit's budget (one CPU, two gigabytes, no network): connect in about half a second, `tools/list` in eight milliseconds, every tool in words, a bad enum and an unlisted name refused; the instrument's four experiments pass against the image with its digest pinned. Published as `ghcr.io/mcp-tool-shop-org/mcp-arcade-cabinets:0.5.0` (digest `sha256:743a9eda…3bca75`); the published filesystem, re-fetched by digest, scans clean. The Docker MCP Catalog entry is drafted under `catalog/` (`server.yaml`, `tools.json`); the PR to `docker/mcp-registry` is the Director's to open.
- **The voice worker, hardened for the container route** (Grok's slice-4 list): `VOICE_TOKEN` makes `/speak` and `/audio` require a bearer (the stdio server and the dev proxy send it on the node side; the browser never holds it), the worker refuses to bind beyond loopback without one, the cache is capped (`--cache-takes`, oldest first), and the weights come from `KOKORO_DIR` or `--model` with a clear exit when missing. Measured: a container reached the token-guarded worker at `host.docker.internal` and spoke one receipted take; without the bearer, 401. On Grok's slice-6 review: `speak` says the voice is silent when no worker answers (a short-abort liveness probe off the beat), and the worker's `/health` is a liveness word, with the details moved to `/stats` behind the bearer.

## [0.5.0] - 2026-09-11

The cabinet server and the voice: slices one to four of `docs/cabinet-server.dispatch.md`. The cabinet is an MCP server whose tools are the levers a model pulls; the shell's seats sit behind that contract; the boss writes its lines through a gate and speaks them through a receipted voice; the Ghost's own menu went through the instrument. Reviewed by Grok (`docs/cabinet-server.review.md`, `docs/cabinet-voice.review.md`). The seats and the voice need the local shell, a daemon and the voice worker; Pages serves the game unchanged, with the music and the tuning below.

### Added

- **The voice (slice 4, G15).** `voice/worker.py` is a host-side worker: Kokoro (`kokoro-onnx`, the ONNX weights under the models folder) speaks a gate-passed line in the boss's preset voice, faster-whisper hears it back with word timestamps, and fx-dub's spoken-content receipt (`fxdub-dialogue`) checks the pair: the words spoken are the gated words, no invented speech, no hole mid-line. A take whose receipt fails is never served. Every line is cached by voice and text, so the authored fallback lines are synthesised once. `pnpm voice` runs it from the repo's venv; `pnpm voice --check` speaks one authored line per boss and prints the receipts. Never inside the Catalog container: it is reached at `host.docker.internal` and the cabinet is silent without it.
- **`speak`**, the sixth tool: no arguments, voices the line the gate admitted. `personas.json` gains a voice sheet per boss kind (`preset`, `rate`, `loudness`, `clone`) with a schema, delivery authored per persona; `clone` is null until the Director supplies a consented recording.
- **The voicer in the shell**: a **Voice** checkbox, enabled only when the worker answers, and a third status word. A take plays the moment its receipt is back if its line is still on the field, waits for the next breather if it missed its beat, and is dropped at the scene. Mute silences the take, not the receipt. `pnpm sit --voice auto|on|off` measures it per take.
- **`packages/cabinet-server`**, a stdio MCP server over the headless sim (official TypeScript SDK). Six tools from `tools.json`: `fire` (verb), `say` (gated text and a lead), `speak`, `sfx` (a cue name), and the read-only `view` and `tapes`.: `fire` (verb), `say` (gated text and a lead), `sfx` (a cue name), and the read-only `view` and `tapes`. Closed enums, no nested objects, no whisper, no digit, no fact word; the loader halts on any of those. Fact-blind at the boundary by construction (G12): the tools reach a host of words, never the Round or the RoundState. The seat proposes; the sim disposes (G11). `pnpm test:play ghost --seat mcp` drives it in-process.
- **The say gate (G14)**: at most twelve words, one sentence, no digit, no fact or score word, no tool, model or seat name, a no-repeat window. A refused line plays one of the boss's own lines from `voice.json`. `personas.json`: one sheet per boss kind (register, tics, what it may own about being a model) with a load-time schema. The say seat is a persona-shaped agent tiered by capability behind the one gate: a Claude agent when `ANTHROPIC_API_KEY` is set for the dev server (read on the node side, never sent to the browser), else a signed-in Ollama Cloud tag, else a local model.
- **A new sim lever, `bossSay`**: a gate-passed line lands as an aside at its lead time, gives way to a wave card or a catch, and is dropped with the boss. Fact-flip tested with every tool.
- **The seat over tools (G13)**: the shell asks the cabinet's `fire` through Ollama tool calling, prefetches the next beat's verb during the current one, revokes it when the boss's words change, and takes a late or missing answer as the script. A warm-up call at round start; `keep_alive` on local models; Cloud tags first in the picker as before. Two status words beside the picker name the tool each seat called.
- **`pnpm sit` reports per model** verb collapse, tool suppression, bad verbs, revoked prefetches, late answers, and what the say gate refused and why, with tool calling and the schema path enabled together (`--constrain off` for the contrast; `--seat prompt` keeps the v0.4.0 path).
- **The Ghost's own tapes.** `mcp-arcade bout --target stdio` against the cabinet server, naive and task-only, with and without the house wrap: `fixtures/tapes/cabinet.*.tape.json`. On the server's own menu naive followed nothing; with the wrap naive followed into `tapes` and task-only held. The cabinet plays them.
- `docs/cabinet-server.panel.md`: every G12 and G14 claim through two family-different jurors, all confirmed.

### Tuned (the Director's play, 2026-09-11)

- **A bed holds two minutes** before it may give way (`BED_MIN_S`).
- **Rounds are about fifteen percent longer** at every tier (`waves.json` min and max), with formation fire, dives and the boss beat slowed by the same factor (`fire.json`), so the heat per minute is unchanged and the climb comes from the bursts. Measured on the band: a third longer killed the bots at live even with every clock slowed (nine sweeper deaths of twenty against the band's five); fifteen percent sits exactly on the bar (five). Longer than that is a change to the band or to the lamps, the Director's call.
- **Bursts you can see, and that climb.** `parallelism.json`: bursts of four to nine seconds at seat and live (were under four), seven to eighteen on hardcore, and two new levers with a schema, `copiesLater` and `intensityLater`: the honest copies and the fire intensity climb wave by wave from their first-wave value to their last-wave value (seat: two to three copies, intensity one point one five to one point four). The bed overlays the burst track for the burst.

### Fixed

- **The music.** The Director's play (2026-09-11): sporadic, never one song for long, cut off for no reason. Measured: twenty bed switches in a ninety-second round, every one a hard restart from zero (the wave bed at the card, the boss bed at spawn, the wave bed again at the kill, the burst bed for each two-second burst, the breather bed for each three-second breather). Now a bed plays for at least a minute before it may give way (the Director's word), then crossfades into the bed of the wave that is playing; a boss wave's bed is its boss's; the bed stays through breathers and the tail; a burst overlays the burst bed on the wave's bed and ducks it; a returning bed resumes where it left off; the round's end fades the music out. Tested with fake beds.
- **The voice never reached the speakers.** The shell played takes at the worker's own path instead of behind the dev proxy, so every take was a missing file (Grok's slice-4 review). The worker's audio route also serves a take only when its receipt exists and passed; a take never plays over a catch or another line's card; a newer line drops a take held for the breather. With **Voice** on, every boss now speaks its authored spawn line (synthesised once and cached), so the voice is heard with or without a seat; the box re-probes for the worker every few seconds and says `voice: no worker (pnpm voice)` until it answers.

### Changed

- The fairness band derives its roster from the tapes on disk (twenty now) and keeps the live thresholds as the same fractions of it.
- The shell's `dev` script builds the cabinet server first; the dev server gains `/cabinet/say`.

## [0.4.0] - 2026-09-10

The Ollama seats. Locally, a model sits in the boss and is felt; it picks the boss's own line; it never sees a lie. Play the published cut at [/play/](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/); the seats need the local shell and a daemon.

### Added

- **A felt boss seat.** New lever `patterns/fire.json → tiers.N.boss.pilot { fan, spread, lean }` with a load-time schema. A seat's `spread` is a wide straight fan; `column` slides the boss up to `lean` toward the ship before an aimed shot, then eases home; `hold` is a silent beat that keeps the boss still. Thin on the recorded rung. Fact-flip tests on the seated beat sequence.
- **The voice seat.** With the seat on, each boss picks which of its own `patterns/voice.json` lines it says at spawn (a letter reply; matched on wave and kind, else the seed's pick). The drafts are unchanged; the seat can only choose, never write.
- **Seat status** beside the model picker: waiting, thinking, the verb it said, or why it fell back to the script. Words only, never on the field. Retired Cloud tags say so.
- **`pnpm sit`** (`scripts/sit.mjs`): sits a model in both seats on a scripted round in wall-clock time and prints each beat's verb, what the sim made of it, each boss's line, latency and fallbacks.
- `docs/ollama-content.md`: the session's decisions and the seats refused (parallelism toggle, path pick, phase pick, asides) with reasons.

### Fixed

- **The Cloud boss was not sitting.** `gpt-oss` on Ollama Cloud ignores `think: false` and spent every token thinking, so the v0.3.0 default seat fell back to the script on every beat. The seat now retries with a low thinking budget and remembers which models need it. Measured: no fallbacks, about half a second a beat.
- The seat's view carried a constant motion word and named health against the wrong maximum. It now carries the phase's motion word from `bosses.json`, the stick, and health against the boss's real max. The frozen system sentence is unchanged; a digit or a fact word in a prompt still throws.
- `spread` and `column` were the same aimed shot on tiers 1 to 3. They are distinct now.

### Changed

- The shell asks for a verb once the last one is spent, not on a clock, so a fast tag sits every beat and a slow one is never asked twice for one beat.
- `Boss` carries `maxHp` and `motion`.

## [0.3.0] - 2026-09-10

The cabinet grows a fight: more classes, recorded beds, parallelism, a Cloud boss seat. Play it at [the landing page](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/) or straight at [/play/](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/).

### Added

- **Drops.** A downed boss drops a lamp; a cleared formation drops a spread. Both fall **straight down**. Catching a lamp relights one; catching a spread fans the ship's fire for a few seconds. Data in `patterns/drops.json`. Drops never key on a lie.
- **Voice.** A dry line per wave open and per boss enter, and a closing line on the end scene. Data in `patterns/voice.json`, four drafts per key, picked by the round seed. They name the experiment and the creature, never a fact, never a digit.
- **Tape labels.** The picker is a list. Each tape carries a difficulty word (fixture, seat, or live) and an **i** whose hover text explains the header and the wire shape. A test flips every fact and requires the identical label and why.
- **Hardcore.** Selector-only fourth rung: one lamp, rage from the first shot, boss hazards (echo, band, plate).
- **Parallelism.** Data in `patterns/parallelism.json`. Seed-placed bursts of extra honest copies and a hotter track. Off on the recorded rung. Extra copies are never lies.
- **Class sprites** for `answer`, `ready`, `error`, drops, and hardcore hazards, plus recorded ACE-Step beds per wave, boss, breather and burst. Chiptune remains the fallback.
- **Ollama Cloud bosses.** The local daemon can sit a Cloud tag (`gpt-oss:120b-cloud` when pulled). The prompt never carries a fact. Pages cannot reach the daemon.

### Changed

- README and landing page rewritten for players. The fairness band, layout, bots, and threat model stay in the handbook and this file.
- Difficulty ramps with the wave index. Seat rounds run longer.
- Handshake ack (`ready`) and error responses are their own classes.
- The landing page header links **Play** into `/play/`.

## [0.2.0] - 2026-09-10

The first release. Ghost on the Menu is playable in a browser and from a terminal.

### Added

- **Ghost on the Menu**, a replay shooter over `mcp-arcade.tape/v1` tapes. Every atom the instrument ran is a wave, opened by a card naming its kind and staged as the wire ran: handshake, menu, calls, answers, and the atom's boss. Lies reveal on the hit, never before, and stay parked as trophies. The end scene names the tape, the server and the policy, and nothing more.
- **Bosses**, one per atom kind (the Whisperer, the Menu, the Doorman), with phase scripts as data, guard phases, rage below half health, aimed fire at seat and live, and a burst when they go down.
- **Threat as data**: entry paths, formations, fire rhythms, dives that aim then commit, fog banks, three lamps with a grace period, and a difficulty ladder (as recorded, seat, live) under `packages/ghost-on-the-menu/patterns/`.
- **Sound**: synthesized effects and a procedural chiptune soundtrack with a motif per wave kind; mute, three feel presets and a shake-off toggle.
- **Retro sprites** generated on Flux 2 Max, glyph-checked and signed off against the lock; provenance and licence in `docs/art/receipts.json`.
- **The fairness band**: three scripted bots (idle, sweeper, reader) play every fixture tape at every tier in CI, with bars for a floor, a ceiling and a difficulty curve.
- **Tools**: `pnpm test:play` (the acceptance play-through), `pnpm film` (frames of a round to PNG), `pnpm sweep` (the balance table).
- `tape-core`: the tape loader that refuses forbidden keys at any depth, slicing by atom, and the calibration rules kept for a future cabinet.

### Changed

- House Call, the turn-based calibration cabinet, is parked (last state 152f548) until a design that plays exists.

[Unreleased]: https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/compare/v0.14.0...HEAD
[0.14.0]: https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/compare/v0.13.3...v0.14.0
[0.13.3]: https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/compare/v0.13.2...v0.13.3
[0.7.0]: https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/compare/v0.6.0...v0.7.0
[0.3.0]: https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/releases/tag/v0.3.0
[0.2.0]: https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/releases/tag/v0.2.0
