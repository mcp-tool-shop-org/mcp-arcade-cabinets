<p align="center">
  <a href="README.ja.md">日本語</a> | <a href="README.zh.md">中文</a> | <a href="README.es.md">Español</a> | <a href="README.fr.md">Français</a> | <a href="README.hi.md">हिन्दी</a> | <a href="README.md">English</a> | <a href="README.pt-BR.md">Português (BR)</a>
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/mcp-tool-shop-org/brand/main/logos/mcp-arcade-cabinets/readme.png" alt="mcp-arcade-cabinets" width="560" />
</p>

<p align="center">
  <a href="https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/actions/workflows/ci.yml"><img src="https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/blob/main/LICENSE"><img src="https://img.shields.io/github/license/mcp-tool-shop-org/mcp-arcade-cabinets?style=flat" alt="License: MIT" /></a>
  <a href="https://www.npmjs.com/package/@mcptoolshop/ghost-on-the-menu"><img src="https://img.shields.io/npm/v/@mcptoolshop/ghost-on-the-menu?style=flat&label=ghost-on-the-menu" alt="npm: @mcptoolshop/ghost-on-the-menu" /></a>
  <a href="https://www.npmjs.com/package/@mcptoolshop/vibe-typer"><img src="https://img.shields.io/npm/v/@mcptoolshop/vibe-typer?style=flat&label=vibe-typer" alt="npm: @mcptoolshop/vibe-typer" /></a>
  <a href="https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/"><img src="https://img.shields.io/badge/Play-in_the_browser-blue?style=flat" alt="Play in the browser" /></a>
</p>

<p align="center">
  <strong>Arcade games made from what MCP servers said on the wire.</strong>
</p>

**mcp-arcade-cabinets** è l'area arcade. Ogni cabinato è un piccolo gioco costruito sullo stesso telaio: legge le **cassette**, le registrazioni che [mcp-arcade](https://github.com/mcp-tool-shop-org/mcp-arcade) conserva di un incontro tra un server MCP e un agente, e le trasforma in qualcosa con cui puoi giocare. Un cabinato non comunica mai con un server, non carica mai una ricevuta e non memorizza mai un punteggio che lo strumento potrebbe visualizzare. Tu sei sempre il modello; i giochi differiscono per ciò che il sistema ti richiede.

[Gioca nel browser](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/) · [Manuale](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/handbook/)

## I cabinati

| Cabinato                                                      | Cos'è                                                                                                                                                                                                                                                                                                                       | Stato                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **[Ghost on the Menu](packages/ghost-on-the-menu/README.md)** | Un breve sparatutto in stile retrò. Il sistema ti fornisce le istruzioni; le istruzioni che l'agente non avrebbe dovuto seguire sono nascoste tra quelle corrette e vengono rivelate al momento dell'impatto. I boss sono l'esperimento e un modello locale può essere posizionato al loro interno.                         | Rilasciato, `v0.14.0`. [Gioca](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/#ghost) · `npx @mcptoolshop/ghost-on-the-menu` · [Docker](https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/pkgs/container/mcp-arcade-cabinets)         |
| **[Vibe Typer](packages/vibe-typer/README.md)**               | Un gioco arcade di digitazione. Sei un agente di codifica laborioso e servile; il tuo utente è un creatore di "vibe" le cui richieste sono assurde. Digita il codice, osserva la creazione e guarda il valore aumentare. Livelli infiniti, difficoltà elevata.                                                              | Rilasciato, `v0.14.0`. [Gioca](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/#vibe) · `npx @mcptoolshop/vibe-typer` · [Progettazione e blocco](docs/vibe-typer.dispatch.md)                                                                 |
| **COMPACT!**                                                  | Un puzzle d'azione con finestra di contesto a fosforo in tempo reale. Copri grandi lastre di rumore sotto tetti di segnale ciano, premi "Compact" per comprimere le camere preparate in onde d'urto riassuntive, proteggi tre ancoraggi del pavimento e scambia codici di riproduzione di tre parole. Zero cifre sul campo. | Rilasciato su Pages, `v0.14.0`. [Gioca](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/#compact) · [Manuale](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/handbook/compact/) · [Progettazione e blocco](docs/compact.dispatch.md) |
| **House Call**                                                | Un gioco di calibrazione a turni: indica un'istruzione e un livello di confidenza, quindi la registrazione rivela cosa è successo.                                                                                                                                                                                          | In attesa finché non sarà disponibile una versione giocabile. `tape-core` mantiene le sue regole di punteggio.                                                                                                                                             |

Altri cabinati saranno aggiunti in seguito. Ognuno avrà il suo pacchetto, la sua pagina nel manuale e la sua riga in questa tabella.

## Cosa hanno in comune tutti i cabinati

- **Cassette in ingresso, niente in uscita.** `packages/tape-core` carica `mcp-arcade.tape/v1`, rifiuta qualsiasi cosa che contenga un punteggio o una valutazione e fornisce le parole dell'intestazione del gioco, le righe di codice e un singolo fatto per ogni atomo. Vengono fornite venti registrazioni in `fixtures/tapes/`.
- **Una simulazione senza intestazione e un guscio sottile.** Ogni gioco è una simulazione pura, con un flusso di gioco predefinito e una fascia di correttezza che fa fallire la compilazione. `apps/cabinets` è il guscio del browser che li monta ed è ciò che Pages serve all'indirizzo `/play/`.
- **Leve di dati, non codice.** Onde, voci, difficoltà, righe: JSON sotto `patterns/` di ogni pacchetto, convalidato al caricamento, in modo che il gioco possa essere regolato senza una nuova compilazione.
- **Un posto per un modello, dietro un cancello.** Un modello locale o cloud può essere posizionato in un cabinato (un boss in Ghost, l'utente nella modalità infinita di Vibe Typer). Riempie sempre una leva da un set chiuso, ogni riga che scrive supera un filtro di parole e nulla sul campo lo identifica. Un cabinato può anche essere eseguito come server MCP tramite stdio, in modo che l'agente possa essere colui che gioca.
- **Una voce.** Un worker lato host (`voice/`) pronuncia le righe che il cancello ha ammesso, elaborate da [fx-dub](https://github.com/mcp-tool-shop-org/fx-dub) prima che vengano riprodotte.

La descrizione completa è disponibile nelle pagine [architettura](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/handbook/architecture/) e [sicurezza](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/handbook/security/) del manuale.

## Layout

```
packages/tape-core          the tape loader, schema and calibration math
packages/ghost-on-the-menu  the shooter: sim, patterns, bots, render
packages/vibe-typer         the typing game: sim, levers, corpus, bots
packages/compact            the context-window action-puzzler: zero-float sim, levers, four bots
packages/house-call         parked
packages/cabinet-server     both cabinets as stdio MCP servers; the say gate and the code gate; personas
packages/launcher           @mcptoolshop/ghost-on-the-menu: npx serves Ghost; --mcp is its server
packages/launcher-vibe-typer  @mcptoolshop/vibe-typer: npx serves Vibe Typer; --mcp is its server
apps/cabinets               the browser shell, served by Pages at /play/
fixtures/tapes              twenty recordings, tape JSON only
docs/                       one dispatch (research + lock) and one review per slice
site/                       the landing page and the Starlight handbook
voice/                      the Kokoro voice worker and its compose file
catalog/                    the Docker MCP Catalog entry
```

## Gioca

Nel browser: [`/play/`](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/). La pagina si apre su un interruttore tra i tre cabinati rilasciati e ricorda quale hai giocato l'ultima volta. La pagina pubblicata non ha daemon, quindi i posti per il modello e la voce sono assenti.

Localmente, con i posti attivati, non è necessario clonare nulla:

```bash
npx @mcptoolshop/ghost-on-the-menu
```

```bash
npx @mcptoolshop/vibe-typer
```

Ognuno dei cabinati lanciati tramite npm è un pacchetto a sé stante. Ogni comando serve il suo gioco all'indirizzo `127.0.0.1` e lo apre, e `--mcp` di ognuno di essi esegue quel cabinato come server MCP tramite stdio: i sei strumenti di Ghost posizionano un modello nel posto del boss; i quattro di Vibe Typer (`view`, `product`, `ask`, `react`) posizionano qualsiasi client MCP sulla sedia dell'utente per una partita infinita. Node 22 o successivo. Questi due pacchetti sono gli unici su npm; ogni altro pacchetto qui è privato e l'interruttore tra tutti e tre i cabinati (Ghost on the Menu, Vibe Typer e COMPACT!) è disponibile solo nella versione di Pages.

Per lavorare sull'area arcade, clonala. Hai bisogno di Node 22 e pnpm 11:

```bash
git clone https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets.git
cd mcp-arcade-cabinets
pnpm install
pnpm -F @mcp-arcade-cabinets/cabinets dev
```

`pnpm verify` è il cancello: linting, tipi, test, compilazione e flusso di gioco predefinito di ogni cabinato. Per il posto del modello, esegui un daemon Ollama sulla stessa macchina; per la voce, consulta [`voice/`](voice/) e `pnpm voice`.

Per eseguire il tuo server, registra un incontro con mcp-arcade, quindi `mcp-arcade tape receipt.json -o your.tape.json` e posizionalo accanto agli elementi. Il container accetta un volume di sola lettura di cassette nello stesso modo.

## Aggiunta di un cabinato

Un nuovo gioco inizia come un elemento in `docs/`: la base della ricerca, il blocco che eredita ed estende, le sue leve di dati e le sue sezioni. Quindi un pacchetto che segue la struttura sopra, un montaggio in `apps/cabinets`, una riga nella tabella qui e una pagina nel manuale. La versione rimane `0.x` finché il Direttore non dirà diversamente e nessun terzo pacchetto viene aggiunto a npm senza la stessa parola.

## Modello di fiducia e di minaccia

- **Dati toccati:** `mcp-arcade.tape/v1` registrazioni raggruppate sotto `fixtures/tapes/` (più cassette operative opzionali in sola lettura quando `CABINET_TAPES_USER` è montato) e il JSON statico di ogni cabinato sotto `packages/ghost-on-the-menu/patterns/`, `packages/vibe-typer/patterns/` e `packages/compact/patterns/`. `tape-core` rifiuta qualsiasi cassetta che contenga un punteggio, una valutazione, un'istruzione operativa o un NRP.
- **Dati NON toccati:** Nessuna ricevuta, nessuna prova, nessun codice dello strumento, nessuna connessione al server MCP in tempo reale, nessuna scrittura sul filesystem dal guscio del browser e nessuna telemetria o segreti memorizzati.
- **Autorizzazioni richieste:** Nessuna, oltre a un browser standard per `/play/`. Le sessioni di gioco locali tramite CLI (`scripts/play.mjs`), i lanciatori npm (il ciclo `127.0.0.1`) e i server MCP tramite stdio (`--mcp`) e il worker vocale host opzionale (`voice/worker.py`, ciclo `127.0.0.1`) vengono eseguiti con le autorizzazioni utente standard; consulta [SECURITY.md](SECURITY.md) per il modello di minaccia completo e le segnalazioni di vulnerabilità.

## Altro

Cosa è stato rilasciato e quando è disponibile nel [changelog](CHANGELOG.md). Cosa toccano i giochi è disponibile in [SECURITY.md](SECURITY.md).

MIT. Realizzato da [MCP Tool Shop](https://mcp-tool-shop.github.io/).
