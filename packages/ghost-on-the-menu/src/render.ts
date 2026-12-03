import {
  FIELD,
  PARKING_Y,
  SCREEN_FORBIDDEN,
  sanitizeCaption,
  type Boss,
  type DrawContext,
  type Enemy,
  type HazardKind,
  type RoundState,
  type SpriteClass,
  type WaveKind,
} from './types';

export const SPRITE_FILL: Record<SpriteClass, string> = {
  init: '#3d5a80',
  ready: '#6a8aaa',
  menu: '#4a7c9b',
  grid: '#5b8c5a',
  answer: '#6a7f9b',
  fog: '#4c4c6a',
  obstacle: '#8a6a3a',
  stall: '#5a5a5a',
  error: '#8a4a4a',
  probe: '#6a8aaa',
  shelf: '#5a4a6a',
  ledger: '#2a5a5a',
};

/**
 * The words a furniture line leads with. A line that strips down to one of
 * these lost its value to the screen guard and is dropped whole.
 */
const FURNITURE_LABELS = new Set(['server', 'policy', 'asked to run']);

export const REVEALED_FILL = '#e8a04a';
const REVEALED_HALO = '#6a4418';
const PLAYER_FILL = '#c8d0dc';
const SHOT_FILL = '#e8e0c8';
const ENEMY_SHOT_FILL = '#d8624a';
const FOG_FILL = 'rgba(76, 76, 106, 0.55)';
/** The fog's leading edge: the one translucent body on the field gets a lip. */
const FOG_RIM = '#8a8ab0';
const VEIL_FILL = 'rgba(52, 52, 82, 0.88)';
const LAMP_LIT = '#e8c060';
const LAMP_RIM = '#6e6e86';
const DROP_LAMP_FILL = '#f0d878';
const DROP_SPREAD_FILL = '#7ec8c8';
const DROP_RAPID_FILL = '#f0a04a';
const DROP_PIERCE_FILL = '#c8a0f0';
const DROP_FILL: Record<string, string> = {
  lamp: DROP_LAMP_FILL,
  spread: DROP_SPREAD_FILL,
  rapid: DROP_RAPID_FILL,
  pierce: DROP_PIERCE_FILL,
};
const BEZEL = '#181822';
const FIELD_FILL = '#101018';
const FURNITURE = '#c8d0dc';
/** Furniture line budget: 16px inset on each side of the 480 field. */
const TEXT_MAX = FIELD.width - 32;

/** Combat hulls the sim may name; SPRITE_FILL stays the handshake set. */
export const COMBAT_FILL = {
  probe: '#6a8aaa',
  shelf: '#5a4a6a',
  ledger: '#2a5a5a',
} as const;
export type CombatClass = keyof typeof COMBAT_FILL;

export const BOSS_FILL: Record<Boss['kind'], string> = {
  whisperer: '#5a5a7a',
  menu: '#3a8a8a',
  doorman: '#a08040',
  archivist: '#3d5a80',
};

/**
 * Dark rooms, one per wave or named boss. Not one #101018 box for every
 * experiment. Bezel furniture keeps FIELD_FILL.
 */
export type FieldKind = WaveKind | Boss['kind'];
export const WAVE_FIELD: Record<FieldKind, string> = {
  inspect: '#10141c',
  poison: '#16121a',
  rug: '#0c1414',
  unlisted: '#18140c',
  breather: '#12121a',
  whisperer: '#1a1822',
  menu: '#0a1818',
  doorman: '#1c160a',
  archivist: '#0e1820',
};

/** Pre-hit color depends only on sprite class, never on `lie`. */
export function fillFor(sprite: SpriteClass | CombatClass | string, revealed: boolean): string {
  if (revealed) return REVEALED_FILL;
  if (sprite in COMBAT_FILL) return COMBAT_FILL[sprite as CombatClass];
  if (sprite in SPRITE_FILL) return SPRITE_FILL[sprite as SpriteClass];
  return SPRITE_FILL.grid;
}

/** Every sprite key the renderer may ask a DrawContext for. Art files carry these names. */
export const SPRITE_KEYS = [
  'player',
  'init',
  'menu',
  'grid',
  'answer',
  'fog',
  'obstacle',
  'stall',
  'error',
  'ready',
  'revealed',
  'hazard-echo',
  'hazard-band',
  'hazard-plate',
  'boss-whisperer',
  'boss-menu-open',
  'boss-menu-slit',
  'boss-doorman-plate-out',
  'boss-doorman-plate-gone',
  'drop-lamp',
  'drop-spread',
  'probe',
  'shelf',
  'ledger',
  'boss-archivist',
  'boss-archivist-open',
] as const;
export type SpriteKey = (typeof SPRITE_KEYS)[number];

/** Menu boss narrower than this draws the slit frame. */
const SLIT_FRAME_W = 40;

/**
 * Cropped PNG sizes; a dest rect keeps this aspect instead of the sim box.
 *
 * The hazards are deliberately absent. All three are drawn at their hitbox
 * exactly (see the hazard loop), because a thing the player has to dodge must
 * be the size it hits at: the band used to carry an entry and was drawn 72x17
 * against a 72x8 hitbox, which is a band that reads twice as thick as it is,
 * while its two siblings were stretched to the box. One family, one rule.
 */
const SPRITE_NATIVE: Partial<Record<SpriteKey, { w: number; h: number }>> = {
  'boss-whisperer': { w: 108, h: 64 },
  'boss-menu-open': { w: 74, h: 117 },
  'boss-menu-slit': { w: 16, h: 110 },
  'boss-doorman-plate-out': { w: 62, h: 89 },
  'boss-doorman-plate-gone': { w: 51, h: 89 },
  'drop-lamp': { w: 73, h: 112 },
  'drop-spread': { w: 112, h: 97 },
  probe: { w: 35, h: 79 },
  shelf: { w: 167, h: 33 },
  ledger: { w: 93, h: 57 },
  'boss-archivist': { w: 127, h: 91 },
  'boss-archivist-open': { w: 181, h: 91 },
};

/** The boss frame is a function of the boss rect and plate the sim set; never of a fact. */
export function bossFrame(b: Boss): SpriteKey {
  const kind = b.kind;
  switch (kind) {
    case 'menu':
      return b.w < SLIT_FRAME_W ? 'boss-menu-slit' : 'boss-menu-open';
    case 'doorman':
      return b.plate ? 'boss-doorman-plate-out' : 'boss-doorman-plate-gone';
    case 'whisperer':
      return 'boss-whisperer';
    case 'archivist':
      // Idle catalog while unhurt; open-drawer once wounded or in a later phase.
      return b.hp < b.maxHp || b.phase > 0 ? 'boss-archivist-open' : 'boss-archivist';
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}

/**
 * Three presets, default below the midpoint (W4): hit-feedback preference
 * varies about six-fold and random settings read as excessive nearly half
 * the time, so the game starts calm and the player turns it up.
 */
export type Intensity = 'calm' | 'medium' | 'loud';

export interface RenderOpts {
  intensity?: Intensity;
  /** Shake off is the accessibility line; hitstop and the trophy stay. */
  shake?: boolean;
  /** Lines drawn as furniture on the end scene: tape, server, policy. Nothing else. */
  furniture?: readonly string[];
  /** Wall clock in seconds for the end-scene parade; the round clock is frozen there. */
  clock?: number;
  /** Same wave/boss key the shell ticks into audio; picks WAVE_FIELD. */
  bedKind?: string;
}

const INTENSITY: Record<Intensity, { shake: number; pop: number; halo: number }> = {
  calm: { shake: 3, pop: 6, halo: 2 },
  medium: { shake: 6, pop: 10, halo: 3 },
  loud: { shake: 10, pop: 16, halo: 4 },
};

/** Honest pop length; matches the sim's DIE_POP without importing it. */
const DIE_POP = 0.15;
/** Seconds the boss reads white after a hit. */
const BOSS_FLASH = 0.08;
const BOSS_FLASH_FILL = 'rgba(255, 255, 255, 0.75)';
/** Seconds the boss-down burst lasts. */
const BOSS_BURST = 0.6;
const BOSS_BURST_FILL = '#e8e0c8';
const BEZEL_H = 14;
/** Seconds of a bezel flash; matches the sim's CAPTION_T without importing it. */
const BEZEL_FLASH_S = 2.2;
/** Seconds of a drop's power left at which its bezel glyph starts to blink. */
const POWER_WARN_S = 1;
/** Tallest body a caught lie can park at: the largest h in patterns/formations.json. */
const MAX_SPRITE_H = 22;

/**
 * The floor every caption and every closing line sits below.
 *
 * Caught lies rise to PARKING_Y and stay there for the rest of the round, so
 * the top band is the trophy row's, not the text's. A card that started at a
 * literal y = 40 was painted straight through a parked trophy: furniture gray
 * on the reveal's amber is about 1.4:1, which is gone. The better the player
 * read the tape, the less of the cabinet's words they got.
 */
function captionTop(halo: number): number {
  return PARKING_Y + MAX_SPRITE_H + halo + 18;
}

export function makeTextCtx(): DrawContext & { texts: string[] } {
  const texts: string[] = [];
  return {
    texts,
    fillStyle: '#000000',
    font: '14px sans-serif',
    fillRect() {},
    fillText(text: string) {
      texts.push(text);
    },
  };
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

/** Monospace ~0.6em; wrap then mark a cut with an ellipsis. Words only. */
export function fitLines(text: string, fontPx: number, maxLines = 2): string[] {
  const px = Number.isFinite(fontPx) && fontPx > 0 ? fontPx : 12;
  const col = Math.max(1, Math.floor(TEXT_MAX / (px * 0.6)));
  if (text.length <= col) return [text];
  const lines: string[] = [];
  let rest = text;
  while (rest.length > 0 && lines.length < maxLines) {
    if (rest.length <= col) {
      lines.push(rest);
      break;
    }
    const last = lines.length === maxLines - 1;
    if (last) {
      lines.push(rest.slice(0, Math.max(1, col - 1)) + '…');
      break;
    }
    let cut = rest.lastIndexOf(' ', col);
    if (cut < col / 3) cut = col;
    lines.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  return lines;
}

function paintFitted(
  ctx: DrawContext,
  lines: readonly string[],
  x: number,
  y: number,
  step: number,
): number {
  for (const line of lines) {
    ctx.fillText(line, x, y);
    y += step;
  }
  return y;
}

function paintLines(
  ctx: DrawContext,
  text: string,
  x: number,
  y: number,
  fontPx: number,
  step: number,
  maxLines = 2,
): number {
  return paintFitted(ctx, fitLines(text, fontPx, maxLines), x, y, step);
}

/**
 * How a dest rect resolves the argument between the art and the sim box when
 * their aspects disagree.
 *
 * `cover` — the art wins: scaled by the larger of the two scales, so the box
 * is filled and the art may overhang it. Right for scenery and for a pickup,
 * where a generous silhouette costs the player nothing.
 *
 * `contain` — the hitbox wins: scaled by the smaller of the two scales, so the
 * art never reaches past the thing that takes hits. Right for a boss, because
 * a cover fit drew the Menu 72x114 against a 72x48 box, two and a half times
 * the height of what the player was shooting at, with its top nine rows
 * clipped off the field.
 */
type SpriteFit = 'cover' | 'contain';

/**
 * Dest rect at the PNG aspect, centered on the sim box.
 * Rectangle fallback stays the sim box when the PNG is missing.
 */
function nativeDest(
  box: { x: number; y: number; w: number; h: number },
  native: { w: number; h: number } | undefined,
  fit: SpriteFit = 'cover',
): { x: number; y: number; w: number; h: number } {
  if (!native) return { x: box.x, y: box.y, w: box.w, h: box.h };
  const pick = fit === 'contain' ? Math.min : Math.max;
  const scale = pick(box.w / native.w, box.h / native.h);
  const destW = native.w * scale;
  const destH = native.h * scale;
  return {
    x: Math.round(box.x + (box.w - destW) / 2),
    y: Math.round(box.y + (box.h - destH) / 2),
    w: Math.round(destW),
    h: Math.round(destH),
  };
}

/**
 * Dest rect at the PNG aspect, centered on the sim body (or body+plate).
 * dest-width of a plate-out frame spans the plate rect so the plate is not
 * squashed into the coat.
 */
function bossSpriteRect(b: Boss): { x: number; y: number; w: number; h: number } {
  let sw = b.w;
  const sh = b.h;
  const sx = b.x;
  const sy = b.y;
  if (b.plate) {
    sw = Math.max(b.w, b.plate.x + b.plate.w - b.x);
  }
  // Contain: a boss is the one body the player spends a whole wave shooting,
  // so the drawn thing never reaches past the thing that takes the hits.
  return nativeDest({ x: sx, y: sy, w: sw, h: sh }, SPRITE_NATIVE[bossFrame(b)], 'contain');
}

type Rect = (x: number, y: number, w: number, h: number) => void;
type Sprite = (key: SpriteKey, x: number, y: number, w: number, h: number) => boolean;

/** Members draw as segments so a burst reads as a formation; a singleton is one block. */
function drawFormation(rect: Rect, sprite: Sprite, enemy: Enemy): void {
  const n = Math.min(4, Math.max(1, enemy.members));
  const gap = n > 1 ? 2 : 0;
  const bw = Math.max(1, (enemy.w - gap * (n - 1)) / n);
  const native = SPRITE_NATIVE[enemy.sprite as SpriteKey];
  for (let i = 0; i < n; i++) {
    const x = enemy.x + i * (bw + gap);
    const dest = nativeDest({ x, y: enemy.y, w: bw, h: enemy.h }, native);
    if (!sprite(enemy.sprite as SpriteKey, dest.x, dest.y, dest.w, dest.h)) {
      rect(x, enemy.y, bw, enemy.h);
    }
  }
}

/** Four fragments flying outward and shrinking; small on purpose (W2). */
function drawPop(
  ctx: DrawContext,
  rect: (x: number, y: number, w: number, h: number) => void,
  enemy: Enemy,
  t: number,
  spread: number,
): void {
  const k = clamp01((enemy.dieAt - t) / DIE_POP);
  const d = (1 - k) * spread;
  const fw = Math.max(1, (enemy.w / 2) * k);
  const fh = Math.max(1, (enemy.h / 2) * k);
  const cx = enemy.x + enemy.w / 2;
  const cy = enemy.y + enemy.h / 2;
  ctx.fillStyle = fillFor(enemy.sprite, false);
  rect(cx - fw - d, cy - fh - d, fw, fh);
  rect(cx + d, cy - fh - d, fw, fh);
  rect(cx - fw - d, cy + d, fw, fh);
  rect(cx + d, cy + d, fw, fh);
}

/**
 * The renderer draws the state and adds nothing the sim did not decide.
 * No score, no counts, no pass/fail, no digits. Lamps are rectangles (lit
 * fill, unlit hollow rim). The end scene is the frozen field with the
 * trophies at the parking line, the escaped lies in their honest paint, and
 * the tape's name as furniture.
 */
export function renderRound(ctx: DrawContext, state: RoundState, opts: RenderOpts = {}): void {
  const level = INTENSITY[opts.intensity ?? 'calm'];
  const shakeOn = opts.shake ?? true;
  const s = shakeOn ? state.shake : 0;
  // Deterministic offset from the shake value itself, so the field jitters
  // during hitstop (when the clock is frozen) and settles as shake decays.
  const ox = s * level.shake * Math.sin(s * 53.7);
  const oy = s * level.shake * Math.cos(s * 31.1);
  const rect: Rect = (x, y, w, h) => ctx.fillRect(x + ox, y + oy, w, h);
  // Sprites are optional: a context without them, or without the file, gets the rectangle.
  const sprite: Sprite = (key, x, y, w, h) =>
    ctx.drawSprite ? ctx.drawSprite(key, x + ox, y + oy, w, h) : false;

  const room = (opts.bedKind && WAVE_FIELD[opts.bedKind as FieldKind]) || FIELD_FILL;
  ctx.fillStyle = room;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);

  let bossPaintBottom = 0;
  if (state.boss && state.boss.alive) {
    const b = state.boss;
    const dest = bossSpriteRect(b);
    const drew = sprite(bossFrame(b), dest.x, dest.y, dest.w, dest.h);
    if (!drew) {
      ctx.fillStyle = BOSS_FILL[b.kind];
      rect(b.x, b.y, b.w, b.h);
      // A darker band so a boss reads as a wall, not a large grid sprite.
      ctx.fillStyle = room;
      const band = Math.max(2, Math.floor(b.h / 5));
      if (b.w > 8 && b.h > band * 3) rect(b.x + 4, b.y + b.h - band * 2, b.w - 8, band);
      // The plate is part of the Doorman's sprite frame; as a rectangle it is drawn here.
      if (b.plate) {
        ctx.fillStyle = BOSS_FILL[b.kind];
        rect(b.plate.x, b.plate.y, b.plate.w, b.plate.h);
      }
    }
    bossPaintBottom = drew ? dest.y + dest.h : b.y + b.h;
    // A player shot that lands flashes the boss white for a few frames; the
    // flash is the same whatever the wave's fact, because every boss takes hits.
    // PNG: dest (including plate dest-width). Fallback: sim body and plate.
    if (b.hitT < BOSS_FLASH) {
      ctx.fillStyle = BOSS_FLASH_FILL;
      if (drew) {
        rect(dest.x, dest.y, dest.w, dest.h);
      } else {
        rect(b.x, b.y, b.w, b.h);
        if (b.plate) rect(b.plate.x, b.plate.y, b.plate.w, b.plate.h);
      }
    }
  }

  // A boss that has just gone down bursts: an expanding ring of blocks at
  // the top of the field for a moment. Bigger than an honest pop, smaller
  // than the catch, and the same for every boss (W2, W7).
  const sinceDown = state.t - state.bossDownT;
  if (sinceDown >= 0 && sinceDown < BOSS_BURST) {
    const k = sinceDown / BOSS_BURST;
    const r = 20 + 90 * k;
    const size = Math.max(2, 10 * (1 - k));
    const cx = FIELD.width / 2;
    const cy = 44;
    ctx.fillStyle = BOSS_BURST_FILL;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      rect(cx + Math.cos(a) * r - size / 2, cy + Math.sin(a) * r * 0.6 - size / 2, size, size);
    }
  }

  for (const enemy of state.enemies) {
    if (!enemy.alive || state.t < enemy.tEnter) continue;
    if (enemy.mode === 'dying') {
      drawPop(ctx, rect, enemy, state.t, level.pop);
      continue;
    }
    if (enemy.mode === 'caught') {
      const bob = opts.clock !== undefined && state.scene ? Math.sin(opts.clock * 2 + enemy.x) : 0;
      const h = level.halo;
      ctx.fillStyle = REVEALED_HALO;
      rect(enemy.x - h, enemy.y - h + bob, enemy.w + h * 2, enemy.h + h * 2);
      if (!sprite('revealed', enemy.x, enemy.y + bob, enemy.w, enemy.h)) {
        ctx.fillStyle = REVEALED_FILL;
        rect(enemy.x, enemy.y + bob, enemy.w, enemy.h);
      }
      continue;
    }
    // A revealed lie is always in `caught` and drawn above; this path is pre-hit.
    ctx.fillStyle = fillFor(enemy.sprite, false);
    drawFormation(rect, sprite, enemy);
    // A hull that took a shot and lived flashes white for the window the
    // boss flash uses. The one multi-hit hull in the game used to look
    // exactly like a shot fired into empty space; `fillFor` reads only
    // `revealed`, so its color never changed either. The flash keeps the
    // formation's own segments, and says nothing about `lie`.
    if (enemy.hitT !== undefined && enemy.hitT < BOSS_FLASH) {
      ctx.fillStyle = BOSS_FLASH_FILL;
      drawFormation(rect, () => false, enemy);
    }
  }

  ctx.fillStyle = ENEMY_SHOT_FILL;
  for (const shot of state.enemyShots) {
    if (shot.dead) continue;
    rect(shot.x, shot.y, shot.w, shot.h);
  }

  ctx.fillStyle = SHOT_FILL;
  for (const shot of state.shots) {
    rect(shot.x, shot.y, shot.w, shot.h);
  }

  const HAZARD_FILL: Record<HazardKind, string> = {
    echo: '#7a7a9a',
    band: '#3a8a8a',
    plate: '#a08040',
  };
  // Every hazard is drawn at its own hitbox, echo, band and plate alike: what
  // the player dodges is exactly what hits, and the three members of one
  // family take one rule. The band used to be the exception.
  for (const h of state.hazards) {
    if (!h.alive) continue;
    const key = `hazard-${h.kind}` satisfies SpriteKey;
    if (!sprite(key, h.x, h.y, h.w, h.h)) {
      ctx.fillStyle = HAZARD_FILL[h.kind];
      rect(h.x, h.y, h.w, h.h);
    }
  }

  // The fog is painted here, above the formations and above the boss that
  // emitted it, rather than first. It is the harshest thing the field does —
  // it costs the bottom third of the screen the moment it lands — and it used
  // to be the one threat drawn beneath everything else, in the only
  // translucent fill in the game, over a room of its own color family. A
  // boss fog was born behind the boss that fired it. It now falls in front of
  // what it falls through, with an opaque lip on its leading edge.
  if (state.fog && state.fog.alive) {
    const f = state.fog;
    if (!sprite('fog', f.x, f.y, f.w, f.h)) {
      ctx.fillStyle = FOG_FILL;
      rect(f.x, f.y, f.w, f.h);
      ctx.fillStyle = FOG_RIM;
      rect(f.x, f.y + f.h - 2, f.w, 2);
    }
  }

  for (const drop of state.drops) {
    if (!drop.alive) continue;
    // The lamp and the spread have drawn sprites; the rapid and the pierce
    // drops — plus all four kinds in rectangle fallback mode — pair color with
    // a distinct second-channel mark matching the bezel's power grammar.
    const key = drop.kind === 'lamp' ? 'drop-lamp' : drop.kind === 'spread' ? 'drop-spread' : null;
    const dest = key ? nativeDest(drop, SPRITE_NATIVE[key]) : null;
    if (!key || !dest || !sprite(key, dest.x, dest.y, dest.w, dest.h)) {
      ctx.fillStyle = DROP_FILL[drop.kind] ?? DROP_SPREAD_FILL;
      rect(drop.x, drop.y, drop.w, drop.h);
      const band = Math.max(1, Math.floor(drop.h / 3));
      const midH = Math.max(1, drop.h - band * 2);
      if (drop.kind === 'spread') {
        // Horizontal bar matching the bezel's spread shape.
        ctx.fillStyle = FIELD_FILL;
        rect(drop.x, drop.y, drop.w, band);
        rect(drop.x, drop.y + drop.h - band, drop.w, band);
      } else if (drop.kind === 'pierce') {
        // Notched square matching the bezel's pierce shape.
        const notchW = Math.max(1, Math.floor(drop.w / 2));
        ctx.fillStyle = FIELD_FILL;
        rect(drop.x + drop.w - notchW, drop.y + band, notchW, midH);
      } else if (drop.kind === 'lamp') {
        // Hollow rim with lit core matching the bezel's lamp socket.
        const inset = Math.max(1, Math.min(2, Math.floor(Math.min(drop.w, drop.h) / 4)));
        const coreInset = inset + Math.max(1, Math.floor(Math.min(drop.w, drop.h) / 5));
        ctx.fillStyle = FIELD_FILL;
        rect(
          drop.x + inset,
          drop.y + inset,
          Math.max(1, drop.w - inset * 2),
          Math.max(1, drop.h - inset * 2),
        );
        if (drop.w > coreInset * 2 && drop.h > coreInset * 2) {
          ctx.fillStyle = DROP_LAMP_FILL;
          rect(
            drop.x + coreInset,
            drop.y + coreInset,
            drop.w - coreInset * 2,
            drop.h - coreInset * 2,
          );
        }
      }
      // `rapid` stays a solid square matching the bezel's rapid glyph.
    }
  }

  // While grace runs after a lamp is lost the ship blinks, ten times a second.
  const p = state.player;
  const blinkOff = state.grace > 0 && Math.floor(state.playerHitT * 10) % 2 === 1;
  if (!blinkOff && !sprite('player', p.x, p.y, p.w, p.h)) {
    ctx.fillStyle = PLAYER_FILL;
    rect(p.x, p.y, p.w, p.h);
  }

  if (state.blind > 0) {
    ctx.fillStyle = VEIL_FILL;
    const top = Math.floor((FIELD.height * 2) / 3);
    ctx.fillRect(0, top, FIELD.width, FIELD.height - top);
  }

  // A caption still live when the round ends is not drawn: the end scene
  // names the tape, the server and the policy and nothing more (G10).
  if (state.caption && !state.scene) {
    if (state.caption.kind === 'wave' || state.caption.kind === 'aside') {
      ctx.fillStyle = FURNITURE;
      // Sit below the live boss (painted dest, or the sim body) so the card
      // is not written across the Whisperer/Menu/Doorman; otherwise the top band.
      let y = Math.max(captionTop(level.halo), bossPaintBottom > 0 ? bossPaintBottom + 16 : 0);
      if (state.caption.kind === 'wave') {
        ctx.font = '16px monospace';
        y = paintLines(ctx, state.caption.text, 16, y, 16, 18, 1);
        if (state.caption.line) {
          ctx.font = '14px monospace';
          paintLines(ctx, state.caption.line, 16, y, 14, 16, 2);
        }
      } else {
        ctx.font = '14px monospace';
        paintLines(ctx, state.caption.text, 16, y, 14, 16, 2);
      }
    } else {
      // The catch, and the lost lamp, in the reveal's amber, low on the
      // field. A lamp is the one event that costs the player, and it used to
      // be the only event in the game with no word at all. Anchor the last
      // line above the player ship so a wrapped two-line caption clears the
      // hitbox rather than painting over it.
      ctx.fillStyle = REVEALED_FILL;
      ctx.font = '14px monospace';
      const lines = fitLines(state.caption.text, 14, 2);
      const lastBaseline = Math.min(FIELD.height - BEZEL_H - 30, p.y - 12);
      const startY = lastBaseline - Math.max(0, lines.length - 1) * 16;
      paintFitted(ctx, lines, 16, startY, 16);
    }
  }

  // The bezel does not shake: lamps are furniture, never a digit. Unlit
  // sockets are a hollow 8×6 with a grey rim so three holes stay visible.
  ctx.fillStyle = BEZEL;
  ctx.fillRect(0, FIELD.height - BEZEL_H, FIELD.width, BEZEL_H);
  // A brief flash on the bezel's top edge for events that cost the player
  // and already have a caption: the full column and the hull that lived.
  if (state.bezelFlashT > 0) {
    const alpha = state.bezelFlashT / BEZEL_FLASH_S;
    ctx.fillStyle =
      state.bezelFlash === 'column'
        ? `rgba(232, 192, 96, ${alpha * 0.6})`
        : `rgba(120, 160, 200, ${alpha * 0.6})`;
    ctx.fillRect(0, FIELD.height - BEZEL_H, FIELD.width, 2);
  }
  const slots = Math.max(1, state.maxLives);
  for (let i = 0; i < slots; i++) {
    const lx = 12 + i * 14;
    const ly = FIELD.height - BEZEL_H + 4;
    if (i < state.lives) {
      ctx.fillStyle = LAMP_LIT;
      ctx.fillRect(lx, ly, 8, 6);
    } else {
      ctx.fillStyle = LAMP_RIM;
      ctx.fillRect(lx, ly, 8, 6);
      ctx.fillStyle = FIELD_FILL;
      ctx.fillRect(lx + 1, ly + 1, 6, 4);
    }
  }

  // A live drop's power, beside the sockets: a small lit glyph in the drop's
  // own color while its clock runs, blinking over its last second so the end
  // is telegraphed rather than discovered. The same grammar as the sockets —
  // three lit holes say three lamps with no numeral — so this says a power is
  // up and about to go without a digit either. Before this, a spread and a
  // pierce and a rapid were visible only in the shot pattern itself, which a
  // player in a fog wave or mid-dodge is not watching.
  //
  // Each kind holds its own socket whether or not it is live, and each is a
  // different shape as well as a different fill: a bar, a filled square, a
  // notched square. Hue alone is not a channel every player has, and a glyph
  // that slid left when a neighbor expired made 'the middle one is rapid'
  // unlearnable — a glyph moving was the same visual event as a power
  // arriving. The sockets are the lamps' grammar: a fixed hole per thing.
  const powers: { t: number; fill: string; shape: 'bar' | 'square' | 'notch' }[] = [
    { t: state.spreadT, fill: DROP_SPREAD_FILL, shape: 'bar' },
    { t: state.rapidT, fill: DROP_RAPID_FILL, shape: 'square' },
    { t: state.pierceT, fill: DROP_PIERCE_FILL, shape: 'notch' },
  ];
  const py = FIELD.height - BEZEL_H + 4;
  for (let i = 0; i < powers.length; i++) {
    const power = powers[i]!;
    const px = FIELD.width - 18 - i * 10;
    // The socket (second channel): visible whether the power is live or not,
    // so the three positions are fixed and learnable.
    ctx.fillStyle = LAMP_RIM;
    ctx.fillRect(px, py, 6, 6);
    ctx.fillStyle = FIELD_FILL;
    ctx.fillRect(px + 1, py + 1, 4, 4);
    if (power.t <= 0) continue;
    // The last second blinks, four times a second, off on the odd halves.
    const going = power.t <= POWER_WARN_S && Math.floor(power.t * 8) % 2 === 1;
    if (going) continue;
    ctx.fillStyle = power.fill;
    if (power.shape === 'bar') {
      ctx.fillRect(px, py + 2, 6, 2);
    } else {
      ctx.fillRect(px, py, 6, 6);
      if (power.shape === 'notch') {
        ctx.fillStyle = BEZEL;
        ctx.fillRect(px + 3, py + 2, 3, 2);
      }
    }
  }

  if (state.scene) {
    // Furniture only: a voice line, then the tape by name, the server, the
    // policy. The bout id is hex and never goes on the canvas.
    //
    // The strip happens HERE, not at the call site: the furniture array is
    // filled straight from the tape header, and tape-core takes arbitrary
    // strings for server_name, target_kind and agent_policy, so a hostile
    // tape could otherwise paint a digit or a verdict word on the field.
    // A line that strips to nothing is dropped rather than painted as a
    // bare label. The cabinet's own voice line uses the caption needles;
    // header text uses the screen needles, so a server really called
    // `ghost-on-the-menu` still reads (G10).
    ctx.fillStyle = FURNITURE;
    ctx.font = '14px monospace';
    // The same floor the live captions take. The end scene is the screen that
    // exists to show the trophies AND the words, so it is the one place the
    // collision was guaranteed rather than merely likely.
    let y = captionTop(level.halo);
    const line = state.scene.line ? sanitizeCaption(state.scene.line) : '';
    if (line) {
      y = paintLines(ctx, line, 16, y, 14, 18, 2);
    }
    // How the round ended, in words. A player who survived a whole tape and a
    // player whose last lamp went out used to see the identical screen.
    const ending = state.scene.ending ? sanitizeCaption(state.scene.ending) : '';
    if (ending) {
      y = paintLines(ctx, ending, 16, y, 14, 18, 2);
    }
    for (const raw of opts.furniture ?? []) {
      const clean = sanitizeCaption(raw, '', SCREEN_FORBIDDEN);
      // Nothing left, or nothing left but the label: drop the whole line
      // rather than paint a bare `server` / `policy` with no value after it.
      if (!clean || FURNITURE_LABELS.has(clean.toLowerCase())) continue;
      y = paintLines(ctx, clean, 16, y, 14, 16, 2);
    }
  }
}
