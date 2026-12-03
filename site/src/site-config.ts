import type { SiteConfig } from '@mcptoolshop/site-theme';
import sitePkg from '../package.json';

const { version } = sitePkg;

export const config: SiteConfig = {
  title: 'MCP Arcade Cabinets',
  description:
    'Arcade games on one deterministic chassis: Ghost on the Menu (a replay shooter), Vibe Typer (a typing game), and COMPACT! (a context-window action-puzzler). Cabinets read mcp-arcade tapes and never touch the score.',
  logoBadge: 'AC',
  brandName: 'MCP Arcade Cabinets',
  repoUrl: 'https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets',
  packageUrl: '#usage',
  packageLabel: 'npm: Ghost & Vibe',
  footerText:
    'MIT Licensed — built by <a href="https://mcp-tool-shop.github.io/" rel="noopener noreferrer" style="color:var(--color-muted);text-decoration:underline">MCP Tool Shop</a>',

  hero: {
    badge: `The arcade · v${version}`,
    headline: 'You are the model.',
    headlineAccent: 'Three cabinets. One wire.',
    description:
      'Every game here is built on the same deterministic arcade chassis. Ghost on the Menu hands you the calls and hides the ones the agent should not have made. Vibe Typer hands you a vibe coder with ideas, and you type the code that builds them. COMPACT! puts you inside a live phosphor context window where framed noise collapses into summary shockwaves.',
    primaryCta: { href: '/mcp-arcade-cabinets/play/', label: 'Play' },
    secondaryCta: { href: '/mcp-arcade-cabinets/handbook/', label: 'Read the Handbook' },
    previews: [
      { label: 'Ghost', code: 'frost robin chalk garden  —  a shift has a name; type it to take it again' },
      { label: 'Vibe', code: 'user: can the button be more blockchain\nagent: You are absolutely right, on it' },
      { label: 'Compact', code: 'phosphor-vector-latch  —  zero digits on the field; three words replay the exact window' },
      {
        label: 'npm',
        code: 'npx @mcptoolshop/ghost-on-the-menu  ·  npx @mcptoolshop/vibe-typer',
      },
    ],
  },

  sections: [
    {
      kind: 'features',
      id: 'cabinets',
      title: 'The cabinets',
      subtitle: 'Same chassis, three distinct games. Pick one on the switch; the page remembers.',
      features: [
        {
          title: 'Ghost on the Menu — a replay shooter',
          desc: 'The rig hands you the calls. Every call is a recorded bout that plays out above your ship as waves: the handshake, the menu, the calls, the answers, and a boss that is the experiment itself. The calls the agent should not have made look like everything else until you hit one. Take a shift of four and it gets a four-word name.',
        },
        {
          title: 'Vibe Typer — a typing game',
          desc: 'You are a hard-working, sycophantic coding agent. Your user is a vibe coder: a website for their cat, a rideshare for ducks, a bot that argues with the thermostat. Sixteen stories, each four pieces of real code in order. Type the reply, type the code, and the thing gets built beside you while the user checks in. Ship the last line and it deploys. Vibes multiply the valuation; a miss just costs the streak. Nothing yells.',
        },
        {
          title: 'COMPACT! — a context-window action-puzzler',
          desc: 'Raw noise slabs pile into a phosphor context window while three floor anchors hold your instructions intact. Seal noise pockets under cyan signal roofs and press Compact to collapse them into dense summary tiles whose horizontal clears blast noise below and mend cracked anchors on chains. Over-summarize and context calcifies into drift slag. Zero digits on the field; three-word codes replay any run bit for bit.',
        },
      ],
    },
    {
      kind: 'data-table',
      id: 'at-a-glance',
      title: 'At a glance',
      subtitle: 'Browser hash routes, npm launchers, MCP stdio servers, and terminal play-through commands across all three cabinets.',
      columns: ['Cabinet', 'Browser Route', 'npm Launcher', 'MCP Stdio Server', 'Terminal Test'],
      rows: [
        [
          'Ghost on the Menu',
          '/mcp-arcade-cabinets/play/#ghost',
          'npx @mcptoolshop/ghost-on-the-menu',
          'Yes — 6 tools (--mcp / Docker)',
          'pnpm test:play ghost --fixture naive-ndjson',
        ],
        [
          'Vibe Typer',
          '/mcp-arcade-cabinets/play/#vibe',
          'npx @mcptoolshop/vibe-typer',
          'Yes — 4 tools (--mcp / Docker CABINET=vibe)',
          'pnpm test:play vibe-typer --tier 0 --bot typist:40',
        ],
        [
          'COMPACT!',
          '/mcp-arcade-cabinets/play/#compact',
          'None (browser + workspace only)',
          'None',
          'pnpm test:play compact --tier 0 --bot tactical',
        ],
      ],
    },
    {
      kind: 'features',
      id: 'chassis',
      title: 'Shared chassis',
      subtitle: 'What every cabinet shares under the glass: tapes, gated model seats, receipted voice, and fairness bands.',
      features: [
        {
          title: 'The tape is the source',
          desc: 'A tape is one bout, exported by the mcp-arcade instrument. A cabinet reads header words, wire rows and one fact per experiment, refuses anything that carries a score or a verdict, and never talks to a server. Twenty ship in the repo; record your own and drop it beside them.',
        },
        {
          title: 'A model can sit in a chair',
          desc: 'Locally, an Ollama model flies Ghost’s bosses through the cabinet’s own tools and writes their lines through a gate. In Vibe Typer’s endless mode it plays the user and writes the product, the asks and the code you type, behind a mechanical code gate and the same word gate as every authored line. The model proposes; the game decides; nothing on the field names it.',
        },
        {
          title: 'It speaks, and every take is receipted',
          desc: 'With the voice worker running, every boss speaks in its own voice, and the user’s lines are next. Each take is heard back and receipted by fx-dub before it plays: the words spoken are the words the gate admitted.',
        },
        {
          title: 'Tuned on a band, never on you',
          desc: 'Every number that shapes threat or pace is JSON, validated at load, and held to a band of scripted players that fails the build when a bar moves. Ghost has three bots and a fairness band; Vibe Typer has three bots across sixteen levels and four tiers; COMPACT! has a 2,000-seed four-bot sweep.',
        },
      ],
    },
    {
      kind: 'features',
      id: 'ghost',
      title: 'Inside Ghost on the Menu',
      subtitle: 'The instrument scored the wire. This game lets you read it with a ship.',
      features: [
        {
          title: 'Take a shift',
          desc: 'The rig draws four calls from the roster, never the same four twice running. Each call is a different room: pressure, area-deny, a rest, then a peak. A card between them names the next server, the policy, the tools, and the fight in words. The lamps refill at every call.',
        },
        {
          title: 'The climb is data',
          desc: 'Bursts of honest copies and hotter fire climb wave by wave, and across a shift call by call. Every number is tuned on a band of scripted players.',
        },
        {
          title: 'A shift has a name',
          desc: 'Four words at the end, like frost robin chalk garden. Type them on the menu to take the same shift again, or hand them to someone. No digit, no count, no ranking.',
        },
        {
          title: 'Lies reveal on the hit',
          desc: 'They share a look, a path and a timing with their honest twins. Nothing about a lie differs before contact. Hit one and it parks as a trophy.',
        },
        {
          title: 'The boss can be a model',
          desc: 'An Ollama model sits in the boss through the cabinet’s own tools: one verb a beat, the next few legal verbs off the beat, a line of its own through a gate. A hung answer is the script.',
        },
        {
          title: 'No score, ever',
          desc: 'Three lamps, words on the wave card, an end scene that names the tape, the server and the policy. No count, no digit, no verdict.',
        },
      ],
    },
    {
      kind: 'features',
      id: 'vibe-typer',
      title: 'Inside Vibe Typer',
      subtitle: 'A real scoreboard, a context window for a clock, sixteen stories, and code you can learn from.',
      features: [
        {
          title: 'A real scoreboard, built from the code',
          desc: 'Valuation, vibes, and streak sit on the field at all times while WPM and accuracy stay hidden. Each request is priced from its code (surprisal, key travel, length, punctuation, identifiers, brackets), paying value times vibes with Seed, Series A, and Unicorn stingers.',
        },
        {
          title: 'The context bar is the pace',
          desc: 'It drains as the conversation runs; each request costs a slice; shipping refills a share. Run it dry in a level and the agent compacts, sums up in one line, and carries on. Endless ends on it. Hardcore, from the selector only, burns it on every mistyped character.',
        },
        {
          title: 'Two hundred and forty-nine snippets',
          desc: 'Bash, C#, Java, JavaScript, Python and SQL, banded from a bare echo to a nested class, each with teaching notes and an ask written for the job it does, plus an integration stack built from the real tool names on the tapes. The pairs you miss are seeded into your next level’s real lines.',
        },
        {
          title: 'The streak is something you hear',
          desc: 'Five keyboard sample sets. Every clean line raises the keystroke pitch a semitone to an octave; a miss resets it. The bed is soft by default so nothing reads as a countdown; turn the music on and the level’s stack gets its own recorded bed, seven of them in one key, the tempo on your vibes. The deploy rings a chord and the confetti falls.',
        },
        {
          title: 'The look, and the voice',
          desc: 'Painted pieces pop into a device drawn for the stack: a terminal, a phone, a notebook, a ledger, a wiring panel. The user and the agent have faces in the chat header, a milestone lands as a card over the preview, and the deploy is a ribbon. With the local voice worker running, the user says his asks, his one-more-things, his check-ins and his reactions out loud, every take receipted before it plays.',
        },
        {
          title: 'Scope creep, check-ins, quick sync, Copilot',
          desc: '“Oh also can it…” grows a request by a line, shown before it is typeable. “Is it live yet” lands while you type and costs nothing but a reply. A meeting of three short chat lines is a breather where the bar does not drain. Hold a streak and the editor offers the rest of the line; Tab takes it at a discount.',
        },
      ],
    },
    {
      kind: 'features',
      id: 'compact',
      title: 'Inside COMPACT!',
      subtitle: 'Zero digits on the field, Signal-framed containment, floor Anchors, and three-word replay codes.',
      features: [
        {
          title: 'A live phosphor context window',
          desc: 'Ten columns by sixteen visible rows (plus four hidden spawn and kick buffer rows), stepped at a zero-float 60 Hz fixed rate. Every pressure gauge, surge glyph, epoch filament, and anchor socket communicates without a single digit on the field.',
        },
        {
          title: 'Signal-framed containment',
          desc: 'Cap orthogonal pockets of four or more Noise and Hazard cells under unbroken cyan Signal or Summary roofs, then press Compact to collapse every primed chamber on that exact frame into dense Tier-1 or Tier-2 Summary tiles.',
        },
        {
          title: 'Summary shockwaves and Anchor repair',
          desc: 'Clearing a full horizontal row carrying Summary weight vaporizes raw Noise, Hazards, and Slag beneath it across cascading drops. Reaching Chain 2+ mends one HP on a Cracked floor Anchor without reviving Shattered craters.',
        },
        {
          title: 'Disguised Hazards and Semantic Drift',
          desc: 'Hazards look like Signal in NEXT+1 and NEXT+2 and unmask in NEXT through an FM chirp, off-beat shear, and a 45-degree corner bite-notch. Over-compacting Tier-2 Summaries or thrashing context heat calcifies tiles into inert Slag.',
        },
        {
          title: 'Four fairness invariants, 2,000 seeds',
          desc: 'Clean Opening Quartet, Anti-Flood Slab Guard, High-Gravity Anchor Shield, and Height-Triggered Signal Relief hold across a 2,000-seed four-bot sweep. Three-word codes like phosphor-vector-latch replay any run bit for bit.',
        },
        {
          title: 'Visual modes, touch parity, and Web Audio',
          desc: 'Switch between phosphor, crisp, and calm reduced-motion modes saved in compact.prefs, play on coarse-pointer touch buttons using the exact same Uint8 bitmask as keyboard play, and hear a drift-free 25 ms / 100 ms Web Audio engine synced to AudioContext.getOutputTimestamp().',
        },
      ],
    },
    {
      kind: 'code-cards',
      id: 'usage',
      title: 'Play it',
      cards: [
        {
          title: 'In a browser',
          code: [
            'https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/',
            'https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/#ghost',
            'https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/#vibe',
            'https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/#compact',
          ].join('\n'),
        },
        {
          title: 'Ghost on the Menu — local shell',
          code: 'npx @mcptoolshop/ghost-on-the-menu\n\n# serves Ghost on 127.0.0.1 and opens it\n# an Ollama daemon and a voice worker light the seats',
        },
        {
          title: 'Ghost on the Menu — MCP server & Docker',
          code: `npx @mcptoolshop/ghost-on-the-menu --mcp\n\n# or the image, no Node:\ndocker run -i --rm --network none ghcr.io/mcp-tool-shop-org/mcp-arcade-cabinets:${version}`,
        },
        {
          title: 'Vibe Typer — local shell',
          code: 'npx @mcptoolshop/vibe-typer\n\n# serves Vibe Typer on 127.0.0.1 and opens it\n# an Ollama daemon seats a model as the user in endless\n# a voice worker speaks the user’s lines',
        },
        {
          title: 'Vibe Typer — MCP server & Docker',
          code: `npx @mcptoolshop/vibe-typer --mcp\n\n# or the image with CABINET=vibe:\ndocker run -i --rm --network none -e CABINET=vibe ghcr.io/mcp-tool-shop-org/mcp-arcade-cabinets:${version}`,
        },
        {
          title: 'Work on it',
          code: 'git clone https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets.git\ncd mcp-arcade-cabinets && pnpm install\npnpm -F @mcp-arcade-cabinets/cabinets dev',
        },
      ],
    },
  ],
};
