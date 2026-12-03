<p align="center">
  <a href="README.ja.md">日本語</a> | <a href="README.zh.md">中文</a> | <a href="README.es.md">Español</a> | <a href="README.md">English</a> | <a href="README.hi.md">हिन्दी</a> | <a href="README.it.md">Italiano</a> | <a href="README.pt-BR.md">Português (BR)</a>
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

**mcp-arcade-cabinets** est l’arcade. Chaque borne est un petit jeu construit sur le même châssis : elle lit des **cassettes**, les enregistrements que [mcp-arcade](https://github.com/mcp-tool-shop-org/mcp-arcade) conserve d’un affrontement entre un serveur MCP et un agent, et les transforme en quelque chose auquel vous pouvez jouer. Une borne ne communique jamais avec un serveur, ne charge jamais de reçu et ne conserve jamais de score que l’instrument pourrait voir. Vous êtes toujours le modèle ; les jeux diffèrent en fonction de ce que le système vous demande.

[Jouer dans le navigateur](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/) · [Manuel](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/handbook/)

## Les bornes

| Borne                                                         | Ce que c’est                                                                                                                                                                                                                                                                                                                                                                       | État                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **[Ghost on the Menu](packages/ghost-on-the-menu/README.md)** | Un court jeu de tir rétro. Le système vous fournit les instructions ; les instructions que l’agent n’aurait pas dû suivre sont cachées parmi les instructions honnêtes et se révèlent au moment de l’impact. Les boss sont l’expérience, et un modèle local peut s’y asseoir.                                                                                                      | Publié, `v0.14.0`. [Jouer](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/#ghost) · `npx @mcptoolshop/ghost-on-the-menu` · [Docker](https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/pkgs/container/mcp-arcade-cabinets)             |
| **[Vibe Typer](packages/vibe-typer/README.md)**               | Un jeu d’arcade de dactylographie. Vous êtes un agent de codage travailleur et obséquieux ; votre utilisateur est un codeur d’ambiances dont les demandes sont absurdes. Tapez le code, regardez la création se construire et l’évaluation augmenter. Niveaux, infinis, difficiles.                                                                                                | Publié, `v0.14.0`. [Jouer](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/#vibe) · `npx @mcptoolshop/vibe-typer` · [Conception et verrouillage](docs/vibe-typer.dispatch.md)                                                                 |
| **COMPACT!**                                                  | Un jeu d’action-puzzle en temps réel avec une fenêtre de contexte phosphorescente. Empilez des dalles de bruit surdimensionnées sous des toits de signaux cyan, appuyez sur Compact pour faire s’effondrer les chambres préparées en ondes de choc résumées, protégez trois points d’ancrage au sol et échangez des codes de relecture de trois mots. Zéro chiffre sur le terrain. | Publié sur Pages, `v0.14.0`. [Jouer](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/#compact) · [Manuel](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/handbook/compact/) · [Conception et verrouillage](docs/compact.dispatch.md) |
| **House Call**                                                | Un jeu d’étalonnage au tour par tour : indiquez une instruction et un niveau de confiance, puis la cassette révèle ce qui s’est passé.                                                                                                                                                                                                                                             | Mis en attente jusqu’à ce qu’il y ait une conception qui fonctionne. `tape-core` conserve ses règles de notation.                                                                                                                                          |

D’autres bornes seront ajoutées ici. Chacune aura son propre paquet, sa propre page dans le manuel et sa propre ligne dans ce tableau.

## Ce que toutes les bornes ont en commun

- **Cassettes en entrée, rien en sortie.** `packages/tape-core` charge `mcp-arcade.tape/v1`, rejette tout ce qui contient un score ou un verdict, et fournit les mots d’en-tête du jeu, les rangées de câbles et un seul fait concret par atome. Vingt enregistrements sont inclus dans `fixtures/tapes/`.
- **Une simulation sans tête et une coquille fine.** Chaque jeu est une simulation pure et pré-établie avec un déroulement de jeu scripté et une bande de tolérance qui fait échouer la construction. `apps/cabinets` est la coquille du navigateur qui les monte et c’est ce que Pages sert à l’adresse `/play/`.
- **Des leviers de données, pas du code.** Ondes, voix, difficulté, lignes : JSON dans le `patterns/` de chaque paquet, validé au chargement, de sorte que le jeu est ajusté sans reconstruction.
- **Un siège pour un modèle, derrière une porte.** Un modèle local ou cloud peut s’asseoir dans une borne (un boss dans Ghost, l’utilisateur dans le mode infini de Vibe Typer). Il ne remplit jamais qu’un levier d’un ensemble fermé, chaque ligne qu’il écrit passe une porte de mots, et rien sur le terrain ne l’identifie. Une borne peut également fonctionner comme un serveur MCP via stdio, de sorte qu’un agent peut être celui qui joue.
- **Une voix.** Un processus côté hôte (`voice/`) prononce les lignes qu’une porte a autorisées, puis [fx-dub](https://github.com/mcp-tool-shop-org/fx-dub) les valide avant qu’elles ne soient jouées.

Le compte rendu complet se trouve dans les pages [architecture](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/handbook/architecture/) et [sécurité](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/handbook/security/) du manuel.

## Disposition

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

## Jouer

Dans le navigateur : [`/play/`](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/). La page s’ouvre sur un sélecteur parmi les trois bornes publiées et se souvient de celle à laquelle vous avez joué en dernier. La page publiée n’a pas de démon, de sorte que les sièges du modèle et de la voix sont absents.

Localement, avec les sièges allumés, rien à cloner :

```bash
npx @mcptoolshop/ghost-on-the-menu
```

```bash
npx @mcptoolshop/vibe-typer
```

Chacune des bornes lancées par npm est son propre paquet. Chaque commande sert son jeu à l’adresse `127.0.0.1` et l’ouvre, et le `--mcp` de chacune exécute cette borne en tant que serveur MCP via stdio : les six outils de Ghost placent un modèle sur le siège du boss ; les quatre outils de Vibe Typer (`view`, `product`, `ask`, `react`) placent n’importe quel client MCP sur le siège de l’utilisateur pour une partie infinie. Node 22 ou version ultérieure. Ces deux paquets sont les seuls sur npm ; tous les autres paquets ici sont privés, et le sélecteur parmi les trois bornes (Ghost on the Menu, Vibe Typer et COMPACT !) est uniquement disponible dans la version Pages.

Pour travailler sur l’arcade, clonez-la. Vous avez besoin de Node 22 et de pnpm 11 :

```bash
git clone https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets.git
cd mcp-arcade-cabinets
pnpm install
pnpm -F @mcp-arcade-cabinets/cabinets dev
```

`pnpm verify` est la porte : lint, types, tests, construction et déroulement de jeu scripté de chaque borne. Pour le siège du modèle, exécutez un démon Ollama sur la même machine ; pour la voix, consultez [`voice/`](voice/) et `pnpm voice`.

Pour jouer à votre propre serveur, enregistrez un affrontement avec mcp-arcade, puis `mcp-arcade tape receipt.json -o your.tape.json` et placez-le à côté des éléments. Le conteneur prend un volume de cassettes en lecture seule de la même manière.

## Ajouter une borne

Un nouveau jeu commence comme une tâche dans `docs/` : la base de la recherche, le verrou qu’il hérite et étend, ses leviers de données et ses tranches. Ensuite, un paquet qui suit la forme ci-dessus, un montage dans `apps/cabinets`, une ligne dans le tableau ici et une page dans le manuel. La version reste `0.x` jusqu’à ce que le directeur en décide autrement, et aucun troisième paquet n’est ajouté à npm sans le même mot.

## Modèle de confiance et de menace

- **Données concernées :** Enregistrements groupés `mcp-arcade.tape/v1` sous `fixtures/tapes/` (plus les bandes d’opérateur en lecture seule facultatives lorsque `CABINET_TAPES_USER` est monté) et le fichier JSON du schéma statique de chaque armoire sous `packages/ghost-on-the-menu/patterns/`, `packages/vibe-typer/patterns/` et `packages/compact/patterns/`. `tape-core` rejette toute bande contenant un score, un verdict, un appel d’opérateur ou un NRP.
- **Données non concernées :** Aucun reçu, aucune preuve, aucun code d’instrument, aucune connexion active au serveur MCP, aucune écriture dans le système de fichiers à partir de l’interface du navigateur, et aucune télémétrie ou donnée sensible stockée.
- **Autorisations requises :** Aucune autorisation supplémentaire n’est requise au-delà de celles d’un navigateur standard pour `/play/`. Les exécutions locales en ligne de commande (`scripts/play.mjs`), les lanceurs npm (boucle `127.0.0.1`), les serveurs MCP stdio (`--mcp`) et le processus facultatif de gestion vocale de l’hôte (`voice/worker.py`, boucle `127.0.0.1`) s’exécutent avec les autorisations standard de l’utilisateur ; consultez [SECURITY.md](SECURITY.md) pour obtenir le modèle complet des menaces et les informations sur les vulnérabilités.

## Plus d’informations

Ce qui a été publié et quand est indiqué dans le [journal des modifications](CHANGELOG.md). Ce que les jeux touchent est indiqué dans [SECURITY.md](SECURITY.md).

MIT. Créé par [MCP Tool Shop](https://mcp-tool-shop.github.io/).
