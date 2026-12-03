---
title: Getting started
description: Install the workspace, play in the browser, or prove a round from the terminal.
sidebar:
  order: 1
---

## Requirements

Node 22 or later; an older Node is refused in a sentence that names the version found and the one needed. All three cabinets play in the browser, while **only** Ghost on the Menu and Vibe Typer ship standalone npm launcher packages (`COMPACT!` is a browser and headless workspace package with no npm launcher or MCP stdio server):

```bash
npx @mcptoolshop/ghost-on-the-menu
```

```bash
npx @mcptoolshop/vibe-typer
```

Each launcher serves its cabinet on `127.0.0.1` and opens it, with the local seats lit when an Ollama daemon is running. For Ghost on the Menu or Vibe Typer, `--mcp` runs that cabinet as an MCP server over stdio instead, and `--help` names the tools it exposes. The arcade with all three cabinets on one switch (`/mcp-arcade-cabinets/play/#ghost`, `/mcp-arcade-cabinets/play/#vibe`, `/mcp-arcade-cabinets/play/#compact`) is served by the browser shell (`pnpm -F @mcp-arcade-cabinets/cabinets dev` locally and the GitHub Pages build). To work on the arcade you also need pnpm 11; the repo is a pnpm workspace and every other package in it is private.

## Install

```bash
git clone https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets.git
cd mcp-arcade-cabinets
pnpm install
```

## Play in the browser

```bash
pnpm -F @mcp-arcade-cabinets/cabinets dev
```

Open the address Vite prints. On Ghost on the Menu, the tape list shows a difficulty label (`fixture`, `seat`, or `live`) derived from the tape's header and wire shape; hover, focus with the keyboard, or tap the **i** control for the why (how the server was reached, how many waves and bosses, and how dense the wire is — never a fact), then press **Play**. The published site serves all three cabinets on one switch at [Play](/mcp-arcade-cabinets/play/) — directly reachable at [`/mcp-arcade-cabinets/play/#ghost`](/mcp-arcade-cabinets/play/#ghost) (Ghost on the Menu), [`/mcp-arcade-cabinets/play/#vibe`](/mcp-arcade-cabinets/play/#vibe) (Vibe Typer), and [`/mcp-arcade-cabinets/play/#compact`](/mcp-arcade-cabinets/play/#compact) (COMPACT!) — with every tape bundled. The landing page header **Play** link goes there too.

- **Ghost on the Menu:** controls, difficulties, and shifts are below (see also [Ghost: Reading a round](./reading-a-round/)).
- **Vibe Typer:** see [Vibe Typer](./vibe-typer/) for the three-pane layout, typing rules, Copilot, and endless mode.
- **COMPACT!:** see [COMPACT!](./compact/) for the keyboard bindings table, Signal-framed containment, and replay codes.

### Ghost on the Menu controls

| Key or control               | Does                                                       |
| ---------------------------- | ---------------------------------------------------------- |
| Left / Right, or A / D       | Move the ship                                              |
| Space                        | Fire                                                       |
| F, or the Full screen button | The field alone on the whole screen; it stays through the flow into the next tape |
| (on a phone)                 | Hold the left or right of the field to move, the band under it to fire; the menu says so under each card |
| Click the field              | Restart the same tape once the round has ended             |
| Next tape                    | On the end scene, play the next fixture tape in the list   |
| Shift                        | Four calls drawn from the roster, back to back, with a card between them; the lamps refill at every call and the bursts climb call by call. Its own difficulty select beside it. |
| (shift code)                 | Four words the closing scene spells, like `frost robin chalk garden`. Type them in the box and press **Replay** to take the same shift again, or hand them to someone. A code from another menu of tapes says so. |
| Next call / End the shift    | On a call's end scene, the next card, or the closing scene after the last call |
| `sound: on` / `sound: off`               | Mute; sound starts on the first key or click               |
| feel: calm / medium / loud   | How much the field shakes and how big the pops are         |
| shake                        | Turn the shake off entirely; hitstop and the trophy stay   |
| difficulty                   | As recorded, seat, live, or hardcore                       |
| Ollama bosses                | Local daemon or Ollama Cloud. The model sits in the boss through the cabinet server's own tools: it calls each boss's shots, may queue the next few legal verbs off the beat, and writes the boss's lines behind a gate (twelve words, one sentence, no digit, no fact word, no tool or model name; a refused line plays one of the boss's own). A hung answer is the script. It never sees lies. Pages omits this chrome. |
| (model list)                 | Cloud tags first when `ollama signin` has pulled `:cloud` models. The say seat sits a Claude agent instead when `ANTHROPIC_API_KEY` is set for the dev server; the key never reaches the browser. |
| (seat status)                | Two words beside the picker, one per seat: warming, thinking, the tool each called (`seat called fire: spread`, `seat called say (cloud)`), or why it fell back to the script or the boss's own line. Never on the field. |
| Voice                        | The boss speaks its lines in its own preset voice through the local voice worker (`pnpm voice` in another terminal). Every take is heard back and receipted by fx-dub before it plays; a failed receipt is never played; a take that misses its beat waits for the breather. Enabled only when the worker answers; Pages never has one. |
| (voice status)               | `voice ready`, `voice speaking ahead`, `voice: receipt ok`, `voice: spoke on the beat`, `voice: held for the breather`, `voice: receipt failed, not played`, `voice: no worker`. Words only. |

### Ghost on the Menu difficulties

A tape carries the tier it was recorded at: a fixture is tier 0, a seated run on a lab server tier 1, a live server tier 2. **As recorded** plays the tape at its own tier. **Seat** and **live** force the tier, so any tape can be played harder. Seat is the default: at tier 0 the formations neither fire nor dive, which is honest to the recording but not much of a fight.

- **Tier 0, as recorded**: only the boss fires, slowly. A gallery with teeth.
- **Seat**: formations fire straight down and dive; the boss aims at you. A player who keeps moving loses about a lamp a round.
- **Live**: faster, denser, the boss rages sooner. Meant to be survived, not cleared; a careful player finds every lie about half the time.
- **Hardcore**: never derived from a tape. One lamp, rage from the first shot, boss hazards (echoes, bands, plates). Later waves fire faster. The scripted reader is not a human; a person who dodges can take it.

Seat, live and hardcore also get **parallelism** bursts: extra honest copies, hotter fire, and the music sped up under them. The first burst is a blink; later waves hold it longer. Recorded tapes stay a gallery.

The music is a playlist: a piece runs from its first bar to its last, the next is drawn without repeats until the set is spent, and no event on the field replaces one, not a wave, not a boss, not the scene between two tapes. Beds sit under the shots and the catch. There is no burst track; a burst speeds the playing piece up and lets it back down.

A downed boss drops a lamp that falls **straight down**; a cleared formation drops a spread the same way. Move under them. The wave card carries a dry line in the voice of an agent, and the boss enters with another. Short asides keep talking during the wave.

### Ghost on the Menu shifts

A shift is a run of four tapes as one agent session: the rig has a task list and you are the one it sends. The draw is seeded from the clock, never from anything on a tape, and it stays fresh against the last two shifts your browser took. Each call is a different room (pressure, area-deny, trough, peak), authored in `patterns/shift.json` beside the climb list. Between calls a card names the next tape, its server, its policy, the tools the agent was asked to run, and the fight in words. The difficulty is the shift's, fixed by its code. The climb is still heat data (`copiesShift` and `intensityShift` in `parallelism.json` are the reach the last call ends on): the last call's bursts start where a tape played alone would end. Measured on the band: as the last call at live, the scripted mover dies on nine tapes of twenty against five alone, and still survives half the roster with half the lies found. Picker-alone inspect has no Archivist; a shift inspect does.

The closing scene lists the four calls and spells the code. Nothing is ranked, counted or scored; the code carries the draw, the difficulty and a check of the roster, and nothing else.

## Prove a round from the terminal

```bash
pnpm test:play ghost --fixture naive-ndjson
pnpm test:play vibe-typer --tier 0 --bot typist:40
pnpm test:play compact --tier 0 --bot tactical
```

Each cabinet has its own scripted play-through runner (`scripts/play.mjs`):

- **`ghost`**: a scripted bot (the **reader**, which fires only at the sequence tells) plays a whole round and prints a transcript of the tape, server, policy, end-scene words, and revealed lies. It exits non-zero if any lie was missed or if a forbidden word or digit reached the screen.
- **`vibe-typer`**: a headless typist (`typist:wpm[:rate]`, `perfect`, or `idle`) plays a listed level or endless run and prints the valuation and word-only summary.
- **`compact`**: a headless puzzler bot (`tactical`, `naive`, `greedy`, `oracle`, or `idle`) runs a deterministic seed and prints the board state and `window:` summary with zero digits on the field.

## Look at a round without a browser

```bash
pnpm film --fixture naive-ndjson --bot reader --tier 1 --times 6,14,22,35
```

Writes one PNG per listed second under `film/`, drawn through the same renderer the shell uses, with rectangles instead of sprites, plus a line per frame naming every live sprite and its position.
