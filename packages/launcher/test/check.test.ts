import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { checkMcp, parseToolsListLines } from '../src/check';

let dir: string | null = null;

afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = null;
});

async function writeFakeServer(code: string): Promise<string> {
  dir = await mkdtemp(path.join(os.tmpdir(), 'check-mcp-'));
  const file = path.join(dir, 'fake-mcp.mjs');
  await writeFile(file, code, 'utf8');
  return file;
}

describe('parseToolsListLines', () => {
  it('reads standard MCP { result: { tools } } for id === 2 and ignores other ids', () => {
    const lines = [
      JSON.stringify({ jsonrpc: '2.0', id: 1, result: { tools: [{ name: 'wrong_id' }] } }),
      JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        result: { tools: [{ name: 'say' }, { name: 'fire' }] },
      }),
      'not json',
    ];
    expect(parseToolsListLines(lines)).toEqual(['fire', 'say']);
  });

  it('also accepts legacy array result for id === 2', () => {
    const lines = [JSON.stringify({ jsonrpc: '2.0', id: 2, result: [{ name: 'view' }] })];
    expect(parseToolsListLines(lines)).toEqual(['view']);
  });
});

describe('checkMcp', () => {
  it('buffers partial JSON-RPC lines split across stdout chunks and waits for close', async () => {
    const server = await writeFakeServer(`
      const init = JSON.stringify({ jsonrpc: '2.0', id: 1, result: { protocolVersion: '2024-11-05' } });
      const list = JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        result: { tools: [{ name: 'fire' }, { name: 'say' }] },
      });
      process.stdin.resume();
      process.stdin.on('end', () => {
        const mid = Math.floor(list.length / 2);
        process.stdout.write(init + '\\n' + list.slice(0, mid));
        setTimeout(() => {
          process.stdout.write(list.slice(mid) + '\\n');
        }, 20);
      });
    `);
    const res = await checkMcp(server, ['fire', 'say']);
    expect(res).toEqual({ ok: true, found: ['fire', 'say'], missing: [], extra: [] });
  });

  it('reports missing and extra tools cleanly', async () => {
    const server = await writeFakeServer(`
      process.stdin.resume();
      process.stdin.on('end', () => {
        process.stdout.write(JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          result: { tools: [{ name: 'fire' }, { name: 'rogue' }] },
        }) + '\\n');
      });
    `);
    const res = await checkMcp(server, ['fire', 'say']);
    expect(res).toEqual({
      ok: false,
      found: ['fire', 'rogue'],
      missing: ['say'],
      extra: ['rogue'],
      error: 'missing: say; extra: rogue',
    });
  });

  it('handles an immediate child exit without crashing on EPIPE', async () => {
    const server = await writeFakeServer(`process.exit(1);`);
    const res = await checkMcp(server, ['fire']);
    expect(res.ok).toBe(false);
    expect(res.missing).toEqual(['fire']);
  });

  it('ignores malformed non-JSON stdout lines alongside a valid tools/list response', async () => {
    const server = await writeFakeServer(`
      process.stdin.resume();
      process.stdin.on('end', () => {
        process.stdout.write('not-json-banner\\n{broken json\\n');
        process.stdout.write(JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          result: { tools: [{ name: 'fire' }] },
        }) + '\\n');
        process.stdout.write('trailing noise\\n');
      });
    `);
    const res = await checkMcp(server, ['fire']);
    expect(res).toEqual({ ok: true, found: ['fire'], missing: [], extra: [] });
  });

  it('times out cleanly when the MCP server hangs', async () => {
    const server = await writeFakeServer(`setInterval(() => {}, 1000);`);
    const res = await checkMcp(server, ['fire'], 50);
    expect(res).toEqual({
      ok: false,
      found: [],
      missing: ['fire'],
      extra: [],
      error: 'timed out',
    });
  });
});
