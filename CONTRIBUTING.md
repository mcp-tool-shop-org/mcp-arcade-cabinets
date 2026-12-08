# Contributing to mcp-arcade-cabinets

Thank you for helping improve `mcp-arcade-cabinets`.

## Prerequisites

- **Node.js** `>= 22`
- **pnpm** `11` (`corepack enable`)

## Development Setup

```bash
git clone https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets.git
cd mcp-arcade-cabinets
pnpm install --frozen-lockfile --ignore-scripts
```

Run the local development shell:

```bash
pnpm -F @mcp-arcade-cabinets/cabinets dev
```

## Verification Gates

Before opening a pull request, run the full verification suite locally:

```bash
pnpm lint
pnpm typecheck
pnpm build
pnpm test
pnpm verify
```

If you change package boundaries or add top-level modules, verify the architecture map:

```bash
npx --yes @dogfood-lab/atlas@1.28.0 check
```

## Pull Request Guidelines

- Keep changes focused on a single fix or feature slice.
- Add or update Vitest unit and property-based tests for behavior changes.
- Ensure `pnpm lint` (ESLint + Prettier), `pnpm typecheck`, `pnpm test`, and CI checks pass with zero warnings.
- Never commit secrets, credentials, `.env` files, personal paths, or generated build outputs.

## Security

Do not open public issues for security vulnerabilities. Follow the private reporting process in [SECURITY.md](SECURITY.md) or submit a report via [GitHub Security Advisories](https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/security/advisories/new).
