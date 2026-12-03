<p align="center">
  <a href="README.md">English</a> | <a href="README.zh.md">中文</a> | <a href="README.es.md">Español</a> | <a href="README.fr.md">Français</a> | <a href="README.hi.md">हिन्दी</a> | <a href="README.it.md">Italiano</a> | <a href="README.pt-BR.md">Português (BR)</a>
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

**mcp-arcade-cabinets** はアーケードゲームです。各キャビネットは、同じシャーシ上に構築された小さなゲームです。**テープ**（[mcp-arcade](https://github.com/mcp-tool-shop-org/mcp-arcade) が MCP サーバーとエージェント間の対戦を記録したもの）を読み取り、それをプレイ可能なものに変換します。キャビネットはサーバーと通信したり、スコアを読み込んだり、エージェントが確認できるスコアを保存したりすることはありません。常にモデルであり、ゲームは、システムがあなたに求めるものが異なります。

[ブラウザでプレイ](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/) · [ハンドブック](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/handbook/)

## キャビネット

| キャビネット                                                     | 概要                                                                                                                                                                                                                                                                                         | 状態                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **[メニューに現れる幽霊](packages/ghost-on-the-menu/README.md)** | 短いレトロシューティングゲーム。システムは、エージェントが本来行うべきではなかった行動を、正直な行動の中に隠し、攻撃時に明らかにします。ボスは実験であり、ローカルモデルがその中に座ることができます。                                                                                       | リリース済み、`v0.14.0`。[プレイ](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/#ghost) · `npx @mcptoolshop/ghost-on-the-menu` · [Docker](https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/pkgs/container/mcp-arcade-cabinets)      |
| **[Vibe Typer](packages/vibe-typer/README.md)**                  | タイピングアーケードゲーム。あなたは、勤勉で、おべっかを使うコーディングエージェントです。あなたのユーザーは、突拍子もない要求をする「雰囲気コーダー」です。コードを入力し、システムがビルドされるのを見て、評価が上がっていくのを確認します。レベルは無限で、難易度も高いです。             | リリース済み、`v0.14.0`。[プレイ](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/#vibe) · `npx @mcptoolshop/vibe-typer` · [デザインとロック](docs/vibe-typer.dispatch.md)                                                                    |
| **COMPACT!**                                                     | ライブホスホアコンテキストウィンドウアクションパズル。青色の信号の屋根の下に、大きすぎるノイズスラブを配置し、「コンパクト」を押して、準備されたチャンバーを要約された衝撃波に崩壊させ、三つの床アンカーを保護し、三語のリプレイコードを交換します。フィールド上に数字は一切表示されません。 | Pagesでリリース済み、`v0.14.0`。[プレイ](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/#compact) · [ハンドブック](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/handbook/compact/) · [デザインとロック](docs/compact.dispatch.md) |
| **House Call**                                                   | ターンベースのキャリブレーションゲーム：行動と確信度を述べると、テープに何が起こったかが表示されます。                                                                                                                                                                                       | プレイ可能なデザインが完成するまで、保留状態です。`tape-core`は、独自のスコアリングルールを保持します。                                                                                                                                                    |

さらに多くのキャビネットがここに登場します。それぞれに独自のパッケージ、ハンドブック内の独自のページ、およびこの表の独自の行があります。

## すべてのキャビネットに共通するもの

- **テープをイン、何もアウトにしません。** `packages/tape-core`は`mcp-arcade.tape/v1`をロードし、スコアや評価を含むものをすべて拒否し、ゲームヘッダーの単語、ワイヤの行、およびアトムごとの1つの閉じた事実を渡します。20個の録音が`fixtures/tapes/`に同梱されています。
- **ヘッドレスシミュレーションと薄いシェル。** すべてのゲームは、スクリプト化されたプレイを通じて、純粋で、シードされたシミュレーションであり、ビルドに失敗する公平性のバンドがあります。`apps/cabinets`は、それらをマウントするブラウザシェルであり、Pagesが`/play/`で提供するものです。
- **データレバー、コードではありません。** 波、音声、難易度、行：各パッケージの`patterns/`にあるJSONで、ロード時に検証されるため、ゲームは再ビルドなしで調整できます。
- **モデルが座るための席、ゲートの後ろに。** ローカルまたはクラウドモデルは、キャビネット（Ghostのボス、Vibe Typerの無限モードのユーザー）に座ることができます。常に閉じたセットからレバーを1つだけ入力し、書き込んだすべての行は単語ゲートを通過し、フィールド上のものはそれを特定しません。キャビネットは、stdio経由でMCPサーバーとしても実行できるため、エージェントがプレイすることもできます。
- **音声。** ホスト側のワーカー（`voice/`）は、ゲートが許可した行を話し、[fx-dub](https://github.com/mcp-tool-shop-org/fx-dub)によって再生前に確認されます。

完全な説明は、ハンドブックの[アーキテクチャ](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/handbook/architecture/)と[セキュリティ](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/handbook/security/)のページにあります。

## レイアウト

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

## プレイ

ブラウザで：[`/play/`](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/)。ページを開くと、出荷された3つのキャビネットの中から選択でき、最後にプレイしたキャビネットを記憶します。公開されたページにはデーモンがないため、モデルと音声の席はそこにありません。

ローカルで、席が点灯している状態で、クローンする必要はありません。

```bash
npx @mcptoolshop/ghost-on-the-menu
```

```bash
npx @mcptoolshop/vibe-typer
```

npmで起動される各キャビネットは、独自のパッケージです。各コマンドは、ゲームを`127.0.0.1`で提供し、開き、各コマンドの`--mcp`は、そのキャビネットをstdio経由でMCPサーバーとして実行します。Ghostの6つのツールは、モデルをボスの席に配置します。Vibe Typerの4つ（`view`、`product`、`ask`、`react`）は、任意のMCPクライアントをユーザーの椅子に配置し、無限に実行します。Node 22以降が必要です。これらの2つのパッケージのみがnpmにあります。他のすべてのパッケージはプライベートであり、3つのキャビネット（メニューに現れる幽霊、Vibe Typer、COMPACT！）間の切り替えは、Pagesビルドでのみ可能です。

アーケードで作業するには、それをクローンします。Node 22とpnpm 11が必要です。

```bash
git clone https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets.git
cd mcp-arcade-cabinets
pnpm install
pnpm -F @mcp-arcade-cabinets/cabinets dev
```

`pnpm verify`はゲートです：lint、型、テスト、ビルド、および各キャビネットのスクリプト化されたプレイを通じて。モデルの席については、同じマシンでOllamaデーモンを実行します。音声については、[`voice/`](voice/)と`pnpm voice`を参照してください。

独自のサーバーをプレイするには、mcp-arcadeで対戦を記録し、次に`mcp-arcade tape receipt.json -o your.tape.json`をドロップして、フィクスチャの横に配置します。コンテナーは、テープの読み取り専用ボリュームを同じように受け取ります。

## キャビネットを追加する

新しいゲームは、`docs/`内のディスパッチとして開始されます。研究の根拠、継承および拡張するロック、データレバー、およびスライスです。次に、上記の形状に従うパッケージ、`apps/cabinets`でのマウント、この表の行、およびハンドブックのページを作成します。バージョンは、ディレクターが指示するまで`0.x`のままです。3番目のパッケージは、同じ単語なしではnpmに公開されません。

## 信頼と脅威モデル

- **アクセスされるデータ：** `fixtures/tapes/`にバンドルされた`mcp-arcade.tape/v1`録音（および`CABINET_TAPES_USER`がマウントされている場合、オプションの読み取り専用オペレーターテープ）、および各キャビネットの静的パターンJSON（`packages/ghost-on-the-menu/patterns/`、`packages/vibe-typer/patterns/`、および`packages/compact/patterns/`）。`tape-core`は、スコア、評価、オペレーターの呼び出し、またはNRPを含むテープをすべて拒否します。
- **アクセスされないデータ：** レシート、証明、インストルメントコード、ライブMCPサーバー接続、ブラウザシェルからのファイルシステムへの書き込み、およびテレメトリまたは保存された秘密。
- **必要な権限：** `/play/`の標準ブラウザを超えた権限はありません。ローカルCLIプレイ（`scripts/play.mjs`）、npmランチャー（`127.0.0.1`ループバック）、stdio MCPサーバー（`--mcp`）、およびオプションのホスト音声ワーカー（`voice/worker.py`、ループバック`127.0.0.1`）は、標準ユーザー権限で実行されます。完全な脅威モデルと脆弱性報告については、[SECURITY.md](SECURITY.md)を参照してください。

## その他

出荷されたものと、その時期は、[変更ログ](CHANGELOG.md)にあります。ゲームがアクセスするものは、[SECURITY.md](SECURITY.md)にあります。

MIT ライセンス。[MCP Tool Shop](https://mcp-tool-shop.github.io/) によって作成されました。
