// Headless check mode for both launchers.
// Spawns the MCP server over piped stdio, sends initialize + tools/list,
// and verifies the tools match the expected set.

import { spawn } from 'node:child_process';

const INIT = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'check', version: '0' },
  },
});

const NOTIFIED = JSON.stringify({
  jsonrpc: '2.0',
  method: 'notifications/initialized',
});

const LIST = JSON.stringify({
  jsonrpc: '2.0',
  id: 2,
  method: 'tools/list',
});

const CHECK_TIMEOUT_MS = 15000;

export interface CheckResult {
  ok: boolean;
  found: string[];
  missing: string[];
  extra: string[];
  error?: string;
}

/**
 * Extract tool names from JSON-RPC response lines for `tools/list` (`id === 2`).
 * Supports both standard MCP `{ result: { tools: [...] } }` and legacy array results.
 */
export function parseToolsListLines(lines: readonly string[]): string[] {
  const found = new Set<string>();
  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    let msg: unknown;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      continue;
    }
    if (!msg || typeof msg !== 'object') continue;
    const record = msg as Record<string, unknown>;
    if (record.id !== 2) continue;
    const res = record.result;
    const tools = Array.isArray(res)
      ? res
      : res && typeof res === 'object' && Array.isArray((res as Record<string, unknown>).tools)
        ? ((res as Record<string, unknown>).tools as unknown[])
        : null;
    if (!tools) continue;
    for (const t of tools) {
      if (t && typeof t === 'object' && typeof (t as Record<string, unknown>).name === 'string') {
        found.add((t as Record<string, unknown>).name as string);
      }
    }
  }
  return [...found].sort();
}

/**
 * Run a headless check on the MCP server at `serverPath`, expecting exactly
 * the named tools. Returns a result object suitable for printing and exiting.
 */
export async function checkMcp(
  serverPath: string,
  want: readonly string[],
  timeoutMs = CHECK_TIMEOUT_MS,
): Promise<CheckResult> {
  const wantSet = new Set(want);
  const lines: string[] = [];
  let remainder = '';

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: CheckResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    const child = spawn(process.execPath, [serverPath], {
      stdio: ['pipe', 'pipe', 'inherit'],
    });

    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      finish({ ok: false, found: [], missing: [...want], extra: [], error: 'timed out' });
    }, timeoutMs);

    child.stdout!.setEncoding('utf8');
    child.stdout!.on('data', (chunk: string) => {
      const text = remainder + chunk;
      const parts = text.split(/\r?\n/);
      remainder = parts.pop() ?? '';
      for (const line of parts) {
        const trimmed = line.trim();
        if (trimmed) lines.push(trimmed);
      }
    });

    child.on('close', () => {
      if (remainder.trim()) lines.push(remainder.trim());
      remainder = '';
      const foundArr = parseToolsListLines(lines);
      const found = new Set(foundArr);
      const missing = [...wantSet].filter((n) => !found.has(n)).sort();
      const extra = foundArr.filter((n) => !wantSet.has(n)).sort();
      if (missing.length === 0 && extra.length === 0) {
        finish({ ok: true, found: foundArr, missing: [], extra: [] });
      } else {
        const parts: string[] = [];
        if (missing.length) parts.push(`missing: ${missing.join(', ')}`);
        if (extra.length) parts.push(`extra: ${extra.join(', ')}`);
        finish({ ok: false, found: foundArr, missing, extra, error: parts.join('; ') });
      }
    });

    child.on('error', (err: Error) => {
      finish({ ok: false, found: [], missing: [...want], extra: [], error: err.message });
    });

    child.stdin!.on('error', () => {
      /* Child exited before stdin finished; 'close' resolves the result. */
    });
    child.stdin!.write(`${INIT}\n${NOTIFIED}\n${LIST}\n`);
    child.stdin!.end();
  });
}
