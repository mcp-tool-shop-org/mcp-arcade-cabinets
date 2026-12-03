---
title: Security
description: What the cabinet touches, what it never does, and where to report a problem.
sidebar:
  order: 9
---

The cabinets never write to the filesystem or transmit data off-origin: Ghost on the Menu and Vibe Typer read bundled tapes and patterns, COMPACT! runs from bundled JSON levers, and browser preferences or practice pairs stay locally in `localStorage`.

## Data touched

- The tape files under `fixtures/tapes/`, bundled into the browser build. A tape carries wire events, atom ids, tool names and the instrument's pinned facts. `tape-core` refuses any document that carries a score, a verdict, an operator call or NRP, at any depth, so the game cannot show what it was never given.
- The pattern data under `packages/ghost-on-the-menu/patterns/`, `packages/vibe-typer/patterns/` (the typing corpus included), and `packages/compact/patterns/`, the keyboard samples under `apps/cabinets/public/keys/`, and the persona sheets and tool contracts under `packages/cabinet-server/`.
- Vibe Typer keeps its menu choices, the run count and the key pairs you missed in this browser's `localStorage` under a `vibe.` prefix. COMPACT! persists its visual mode, DAS/drop, and music preferences in `localStorage` under `compact.prefs`. They never leave the browser and nothing reads them but the game.

## Data not touched

No receipts, no proofs, no instrument code, no filesystem writes from the game. The terminal tools run under Node and read the repo's own fixtures; `film` and `sweep` write PNG frames and bundles under an ignored `film/` directory, and the voice worker writes wav files and receipts under `film/voice/`. Only Ghost on the Menu and Vibe Typer run as stdio MCP servers (`COMPACT!` has no MCP server or npm launcher); their tools return words, and none reads a file, runs a command, or returns a fact from the tape.

## Permissions, network, telemetry, secrets

A browser. The published shell is static files on one origin; its only requests are for its own assets. No telemetry, no secrets read, stored or transmitted. The local Vite shell may proxy `/ollama` to a daemon on this machine, including Cloud tags already signed in, and `/voice` to the voice worker on this machine; the prompt never carries a fact. The dev server's `/cabinet/say` reads `ANTHROPIC_API_KEY` from its own environment when set and calls the Anthropic API from the node side; the key never reaches the browser and is never written to the repo. GitHub Pages cannot reach any of them.

## Art and license

The sprite images were generated on a partner image API through Comfy Cloud and are committed as files. Their provenance (model, seed, prompt, job id) and the license check are recorded in `docs/art/receipts.json`. Under the provider's developer terms the outputs are owned by the customer and may be used commercially; they may not be used to train, distill or fine-tune other models, and their provenance metadata must not be stripped. They are game assets, not training data.

## Reporting

See [SECURITY.md](https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/blob/main/SECURITY.md) in the repo for the reporting address and response timeline. Supported versions: `0.13.x` (current release: `0.13.3`).
