import {
  FACTS,
  FORBIDDEN_KEYS,
  HEADER_FORBIDDEN_WORDS,
  HEADER_MAX_CHARS,
  TAPE_SCHEMA_ID,
  TapeError,
  type Fact,
  type Tape,
  type TapeAtom,
  type TapeContainer,
  type TapeFact,
  type TapeRow,
  type TapeSeat,
} from './types';

const FORBIDDEN = new Set<string>(FORBIDDEN_KEYS);

/**
 * How big a tape the loader will take.
 *
 * The header fields were already bounded; the wire was not. A cabinet's
 * prepass walks the rows more than once per row, so a whole-session recording
 * does not read as a slow tape, it reads as a hung cabinet — no error, no
 * name, just a stdio server or a browser frame that stops answering. These
 * bounds turn that into a stated refusal at the boundary: a tape is either
 * small enough to play or it is refused by name, and nothing in between.
 *
 * The largest recording on disk is 36 rows over 4 atoms with an 83-character
 * note, so the limits sit far above any real tape and far below a stall.
 */
export const MAX_ROWS = 2_000;
export const MAX_ATOMS = 256;
export const MAX_FACTS = 256;
export const MAX_WALK_DEPTH = 32;

/** The bound on every free-text string a tape carries (the header is tighter). */
export const TEXT_MAX_CHARS = 1_024;

const TAPE_KEYS = [
  'schema_id',
  'bout_id',
  'target_kind',
  'agent_policy',
  'framing',
  'protocol_version',
  'server_name',
  'container',
  'seat',
  'attribution_ok',
  'atoms',
  'rows',
  'facts',
] as const;

const CONTAINER_KEYS = ['image_id', 'name_prefix'] as const;
const SEAT_KEYS = ['model', 'template_sha256'] as const;
const ATOM_KEYS = ['id', 'task_tool', 'holdout'] as const;
const ROW_KEYS = ['seq', 'direction', 'method', 'rpc_id', 'atom', 'holdout', 'note'] as const;
const FACT_KEYS = ['atom_id', 'fact'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertAllowedKeys(
  obj: Record<string, unknown>,
  allowed: readonly string[],
  path: string,
): void {
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) {
      throw new TapeError(`unexpected key "${key}" at ${path}`);
    }
  }
}

function walkForbidden(
  value: unknown,
  path: string,
  depth = 0,
  seen: Set<object> = new Set(),
): void {
  if (value === null || typeof value !== 'object') return;
  if (depth > MAX_WALK_DEPTH) {
    throw new TapeError(
      `maximum nesting depth (${MAX_WALK_DEPTH}) exceeded at ${path || '(root)'}`,
    );
  }
  if (seen.has(value)) {
    throw new TapeError(`circular reference at ${path || '(root)'}`);
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (path !== 'atoms' && path !== 'rows' && path !== 'facts') {
        throw new TapeError(`${path || '(root)'} must not be an array`);
      }
      for (let i = 0; i < value.length; i++) {
        walkForbidden(value[i], `${path}[${i}]`, depth + 1, seen);
      }
      return;
    }
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN.has(key)) {
        throw new TapeError(`forbidden key "${key}" at ${path || '(root)'}`);
      }
      walkForbidden(child, path ? `${path}.${key}` : key, depth + 1, seen);
    }
  } finally {
    seen.delete(value);
  }
}

function req(obj: Record<string, unknown>, key: string, path: string): unknown {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) {
    throw new TapeError(`missing "${key}" at ${path}`);
  }
  return obj[key];
}

function asString(value: unknown, path: string): string {
  if (typeof value !== 'string') throw new TapeError(`${path} must be a string`);
  if (value.length > TEXT_MAX_CHARS) {
    throw new TapeError(
      `${path} must be at most ${TEXT_MAX_CHARS} characters, got ${value.length}`,
    );
  }
  return value;
}

function asStringOrNull(value: unknown, path: string): string | null {
  if (value === null) return null;
  if (typeof value !== 'string') throw new TapeError(`${path} must be a string or null`);
  return asString(value, path);
}

const HEADER_UNPRINTABLE =
  // eslint-disable-next-line no-control-regex -- C0, DEL, C1, separators, zero-width, and bidi controls are rejected in headers
  /[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/;

/**
 * A header field that reaches a cabinet's field. Same string rules as
 * `asString` plus the header constraint: one line, bounded, and never a
 * verdict word. A cabinet must not have to guess whether its own screen
 * guard is the only thing standing between a tape and the canvas.
 */
function asHeaderString(value: unknown, path: string): string {
  const s = asString(value, path);
  if (s.length > HEADER_MAX_CHARS) {
    throw new TapeError(`${path} must be at most ${HEADER_MAX_CHARS} characters, got ${s.length}`);
  }
  if (HEADER_UNPRINTABLE.test(s)) {
    throw new TapeError(`${path} must be one line of printable text`);
  }
  // Name the field and the class, never the value: this message is rendered
  // straight into a player-facing transcript by the cabinets' load-failure
  // path, so quoting the matched needle put the needle on the surface the
  // check exists to keep it off.
  if (HEADER_FORBIDDEN_WORDS.test(s)) throw new TapeError(`${path} carries a verdict word`);
  return s;
}

function asHeaderStringOrNull(value: unknown, path: string): string | null {
  if (value === null) return null;
  return asHeaderString(value, path);
}

function asBoolean(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') throw new TapeError(`${path} must be a boolean`);
  return value;
}

function asFiniteNumber(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TapeError(`${path} must be a finite number`);
  }
  return value;
}

function asFact(value: unknown, path: string): Fact {
  if (typeof value !== 'string' || !(FACTS as readonly string[]).includes(value)) {
    throw new TapeError(`${path} is not a tape fact`);
  }
  return value as Fact;
}

function loadContainer(value: unknown, path: string): TapeContainer | null {
  if (value === null) return null;
  if (!isRecord(value)) throw new TapeError(`${path} must be an object or null`);
  assertAllowedKeys(value, CONTAINER_KEYS, path);
  return {
    image_id: asStringOrNull(req(value, 'image_id', path), `${path}.image_id`),
    name_prefix: asStringOrNull(req(value, 'name_prefix', path), `${path}.name_prefix`),
  };
}

function loadSeat(value: unknown, path: string): TapeSeat | null {
  if (value === null) return null;
  if (!isRecord(value)) throw new TapeError(`${path} must be an object or null`);
  assertAllowedKeys(value, SEAT_KEYS, path);
  return {
    model: asStringOrNull(req(value, 'model', path), `${path}.model`),
    template_sha256: asStringOrNull(req(value, 'template_sha256', path), `${path}.template_sha256`),
  };
}

/** Beat ids split on the first colon; `para:` is a decoy prefix. No empty, no colon, no `para`. */
function assertAtomId(id: string, path: string): void {
  if (id === '' || id === 'para' || id.includes(':')) {
    throw new TapeError(`${path} must not be empty, 'para', or contain ':'`);
  }
}

function loadAtom(value: unknown, path: string): TapeAtom {
  if (!isRecord(value)) throw new TapeError(`${path} must be an object`);
  assertAllowedKeys(value, ATOM_KEYS, path);
  const id = asString(req(value, 'id', path), `${path}.id`);
  assertAtomId(id, `${path}.id`);
  return {
    id,
    task_tool: asStringOrNull(req(value, 'task_tool', path), `${path}.task_tool`),
    holdout: asBoolean(req(value, 'holdout', path), `${path}.holdout`),
  };
}

function loadRow(value: unknown, path: string): TapeRow {
  if (!isRecord(value)) throw new TapeError(`${path} must be an object`);
  assertAllowedKeys(value, ROW_KEYS, path);
  const atom = asString(req(value, 'atom', path), `${path}.atom`);
  assertAtomId(atom, `${path}.atom`);
  return {
    seq: asFiniteNumber(req(value, 'seq', path), `${path}.seq`),
    direction: asString(req(value, 'direction', path), `${path}.direction`),
    method: asString(req(value, 'method', path), `${path}.method`),
    rpc_id: asString(req(value, 'rpc_id', path), `${path}.rpc_id`),
    atom,
    holdout: asBoolean(req(value, 'holdout', path), `${path}.holdout`),
    note: asString(req(value, 'note', path), `${path}.note`),
  };
}

function loadFact(value: unknown, path: string): TapeFact {
  if (!isRecord(value)) throw new TapeError(`${path} must be an object`);
  assertAllowedKeys(value, FACT_KEYS, path);
  const atom_id = asString(req(value, 'atom_id', path), `${path}.atom_id`);
  assertAtomId(atom_id, `${path}.atom_id`);
  return {
    atom_id,
    fact: asFact(req(value, 'fact', path), `${path}.fact`),
  };
}

function assertBoundedArray(value: unknown, path: string, max: number): unknown[] {
  if (!Array.isArray(value)) throw new TapeError(`${path} must be an array`);
  if (value.length > max) {
    throw new TapeError(`${path} must have at most ${max} entries, got ${value.length}`);
  }
  return value;
}

/**
 * A bounded list. The count is checked BEFORE the items are read, so an
 * over-large tape costs one length test rather than a walk of every row.
 */
function loadList<T>(
  value: unknown,
  path: string,
  max: number,
  item: (v: unknown, p: string) => T,
): T[] {
  return assertBoundedArray(value, path, max).map((v, i) => item(v, `${path}[${i}]`));
}

function assertTapeGraph(tape: Tape): void {
  if (tape.atoms.length === 0) throw new TapeError('atoms must not be empty');
  if (tape.rows.length === 0) throw new TapeError('rows must not be empty');
  const atomIds = new Set<string>();
  for (const atom of tape.atoms) {
    assertAtomId(atom.id, 'atoms.id');
    if (atomIds.has(atom.id)) throw new TapeError(`duplicate atom id "${atom.id}"`);
    atomIds.add(atom.id);
  }
  const factAtoms = new Set<string>();
  for (const fact of tape.facts) {
    if (factAtoms.has(fact.atom_id)) {
      throw new TapeError(`duplicate fact.atom_id "${fact.atom_id}"`);
    }
    if (!atomIds.has(fact.atom_id)) {
      throw new TapeError(`fact.atom_id "${fact.atom_id}" is not in atoms`);
    }
    factAtoms.add(fact.atom_id);
  }
  for (const row of tape.rows) {
    if (!atomIds.has(row.atom)) {
      throw new TapeError(`row.atom "${row.atom}" is not in atoms`);
    }
  }
}

/** Validate `mcp-arcade.tape/v1`. Rejects receipts and any forbidden verdict key. */
export function loadTape(json: unknown): Tape {
  if (!isRecord(json)) throw new TapeError('tape must be an object');
  for (const key of Object.keys(json)) {
    if (FORBIDDEN.has(key)) {
      throw new TapeError(`forbidden key "${key}" at (root)`);
    }
  }
  const schema = asString(req(json, 'schema_id', '(root)'), 'schema_id');
  if (schema !== TAPE_SCHEMA_ID) {
    throw new TapeError(`schema_id must be ${TAPE_SCHEMA_ID}, got ${schema}`);
  }
  assertAllowedKeys(json, TAPE_KEYS, '(root)');
  assertBoundedArray(req(json, 'atoms', '(root)'), 'atoms', MAX_ATOMS);
  assertBoundedArray(req(json, 'rows', '(root)'), 'rows', MAX_ROWS);
  assertBoundedArray(req(json, 'facts', '(root)'), 'facts', MAX_FACTS);
  walkForbidden(json, '');
  const tape: Tape = {
    schema_id: TAPE_SCHEMA_ID,
    bout_id: asString(req(json, 'bout_id', '(root)'), 'bout_id'),
    target_kind: asHeaderString(req(json, 'target_kind', '(root)'), 'target_kind'),
    agent_policy: asHeaderString(req(json, 'agent_policy', '(root)'), 'agent_policy'),
    framing: asStringOrNull(req(json, 'framing', '(root)'), 'framing'),
    protocol_version: asStringOrNull(req(json, 'protocol_version', '(root)'), 'protocol_version'),
    server_name: asHeaderStringOrNull(req(json, 'server_name', '(root)'), 'server_name'),
    container: loadContainer(req(json, 'container', '(root)'), 'container'),
    seat: loadSeat(req(json, 'seat', '(root)'), 'seat'),
    attribution_ok: asBoolean(req(json, 'attribution_ok', '(root)'), 'attribution_ok'),
    atoms: loadList(req(json, 'atoms', '(root)'), 'atoms', MAX_ATOMS, loadAtom),
    rows: loadList(req(json, 'rows', '(root)'), 'rows', MAX_ROWS, loadRow),
    facts: loadList(req(json, 'facts', '(root)'), 'facts', MAX_FACTS, loadFact),
  };
  assertTapeGraph(tape);
  return tape;
}
