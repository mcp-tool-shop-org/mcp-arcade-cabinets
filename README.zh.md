<p align="center">
  <a href="README.ja.md">日本語</a> | <a href="README.md">English</a> | <a href="README.es.md">Español</a> | <a href="README.fr.md">Français</a> | <a href="README.hi.md">हिन्दी</a> | <a href="README.it.md">Italiano</a> | <a href="README.pt-BR.md">Português (BR)</a>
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

**mcp-arcade-cabinets** 是街机游戏平台。每个街机柜都是一个小型游戏，它们都基于相同的硬件平台：它读取**磁带**，即 [mcp-arcade](https://github.com/mcp-tool-shop-org/mcp-arcade) 记录的 MCP 服务器与代理之间的对战内容，并将这些内容转化为你可以玩的游戏。街机柜不会与服务器通信，不会加载任何记录，也不会保存任何仪器可以访问的分数。你始终是模型；游戏的不同之处在于它们对你提出的要求。

[在浏览器中玩](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/) · [手册](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/handbook/)

## 街机柜

| 街机柜                                                   | 它的用途                                                                                                                                                                       | 状态                                                                                                                                                                                                                                        |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **[菜单上的幽灵](packages/ghost-on-the-menu/README.md)** | 一款简短的复古射击游戏。游戏会给你提供指令；代理不应该执行的指令会隐藏在正常的指令中，并在击中目标时显现。Boss 是实验对象，一个本地模型可以坐在 Boss 的位置上。                | 已发布，`v0.14.0`。[玩](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/#ghost) · `npx @mcptoolshop/ghost-on-the-menu` · [Docker](https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets/pkgs/container/mcp-arcade-cabinets) |
| **[氛围输入器](packages/vibe-typer/README.md)**          | 一款打字街机游戏。你是一个勤奋、谄媚的编码代理；你的用户是一个氛围编码师，他的要求非常荒谬。输入代码，观察游戏构建过程，然后查看评估结果。关卡，无限，难度高。                 | 已发布，`v0.14.0`。[玩](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/#vibe) · `npx @mcptoolshop/vibe-typer` · [设计和锁定](docs/vibe-typer.dispatch.md)                                                                     |
| **COMPACT!**                                             | 一款实时磷光上下文窗口动作益智游戏。在青色信号屋顶下放置过大的噪声块，按下“压缩”按钮将准备好的房间压缩成简要的冲击波，保护三个地板锚点，并交换三个词的重放代码。场上没有数字。 | 已在 Pages 上发布，`v0.14.0`。[玩](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/#compact) · [手册](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/handbook/compact/) · [设计和锁定](docs/compact.dispatch.md)      |
| **House Call**                                           | 一款回合制校准游戏：声明一个指令和一个置信度，然后磁带会显示发生了什么。                                                                                                       | 暂停，直到有设计可以实现。`tape-core`保留其计分规则。                                                                                                                                                                                       |

更多的街机柜将会在这里发布。每个街机柜都有自己的包，手册中的自己的页面，以及此表格中的自己的行。

## 每个街机柜都具有的共同点

- **磁带输入，无输出。** `packages/tape-core`加载`mcp-arcade.tape/v1`，拒绝任何包含分数或结果的磁带，并提供游戏标题、指令行和每个原子中的一个封闭事实。二十个录音包含在`fixtures/tapes/`中。
- **无头模拟和精简外壳。** 每个游戏都是一个纯粹的、基于种子的模拟，具有脚本化的游戏流程和一个失败构建的公平性范围。`apps/cabinets`是浏览器外壳，它加载这些游戏，并且 Pages 在`/play/`处提供这些游戏。
- **数据杠杆，而不是代码。** 波形、声音、难度、行：每个包的`patterns/`中的 JSON，在加载时进行验证，因此游戏可以在不重新构建的情况下进行调整。
- **一个模型座位，位于闸门之后。** 一个本地或云模型可以坐在街机柜中（《菜单上的幽灵》中的 Boss，或《氛围输入器》无限模式中的用户）。它只会从封闭的集合中填充一个杠杆，它编写的每一行都通过一个词闸门，并且场上没有任何内容可以识别它。街机柜也可以通过 stdio 作为 MCP 服务器运行，因此代理也可以是玩游戏的人。
- **一个声音。** 一个主机端工作器（`voice/`）会说出闸门允许的指令，并在播放之前由 [fx-dub](https://github.com/mcp-tool-shop-org/fx-dub) 进行确认。

完整的说明在手册的[架构](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/handbook/architecture/)和[安全](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/handbook/security/)页面中。

## 布局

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

## 玩

在浏览器中：[`/play/`](https://mcp-tool-shop-org.github.io/mcp-arcade-cabinets/play/)。页面会打开一个包含已发布三个街机柜的切换器，并记住你上次玩的是哪个。已发布的页面没有守护进程，因此模型和声音座位在那里不可用。

本地，座位已启用，无需克隆：

```bash
npx @mcptoolshop/ghost-on-the-menu
```

```bash
npx @mcptoolshop/vibe-typer
```

每个通过 npm 启动的街机柜都是一个独立的包。每个命令都在`127.0.0.1`上提供其游戏并打开它，并且每个命令的`--mcp`都会将该街机柜作为 MCP 服务器通过 stdio 运行： 《菜单上的幽灵》的六个工具将一个模型放在 Boss 的座位上；《氛围输入器》的四个（`view`、`product`、`ask`、`react`）将任何 MCP 客户端放在用户的座位上，以进行无限运行。Node 22 或更高版本。这两个包是唯一在 npm 上的包；这里的每个其他包都是私有的，并且所有三个街机柜（《菜单上的幽灵》、《氛围输入器》和 COMPACT！）之间的切换仅在 Pages 构建中可用。

要使用街机柜进行开发，请克隆它。你需要 Node 22 和 pnpm 11：

```bash
git clone https://github.com/mcp-tool-shop-org/mcp-arcade-cabinets.git
cd mcp-arcade-cabinets
pnpm install
pnpm -F @mcp-arcade-cabinets/cabinets dev
```

`pnpm verify`是闸门：lint、类型、测试、构建和每个街机柜的脚本化游戏流程。对于模型座位，请在同一台机器上运行一个 Ollama 守护进程；对于声音，请参阅[`voice/`](voice/)和`pnpm voice`。

要玩你自己的服务器，请使用 mcp-arcade 记录一场对战，然后将`mcp-arcade tape receipt.json -o your.tape.json`并将其放在固定装置旁边。容器以与读取磁带相同的方式读取只读卷。

## 添加一个街机柜

一个新游戏从`docs/`中的一个分发开始：研究基础、它继承和扩展的锁定、其数据杠杆及其切片。然后是一个遵循上述形状的包，一个在`apps/cabinets`中的挂载，表格中的一行，以及手册中的一个页面。版本保持为`0.x`，直到导演另有指示，并且没有第三个包会发布到 npm，除非使用相同的词。

## 信任和威胁模型

- **已触及的数据：** 捆绑的`mcp-arcade.tape/v1`录音位于`fixtures/tapes/`中（以及可选的只读操作员磁带，当`CABINET_TAPES_USER`挂载时），以及每个街机柜的静态模式 JSON 位于`packages/ghost-on-the-menu/patterns/`、`packages/vibe-typer/patterns/`和`packages/compact/patterns/`中。`tape-core`拒绝任何包含分数、结果、操作员指令或 NRP 的磁带。
- **未触及的数据：** 没有收据、没有证明、没有仪器代码、没有实时 MCP 服务器连接、没有来自浏览器外壳的文件系统写入，也没有遥测或存储的秘密。
- **所需的权限：** 除了标准的浏览器之外，没有其他权限用于`/play/`。本地 CLI 游戏流程（`scripts/play.mjs`）、npm 启动器（`127.0.0.1`循环）、stdio MCP 服务器（`--mcp`）和可选的主机声音工作器（`voice/worker.py`，循环`127.0.0.1`）都使用标准用户权限运行；有关完整的威胁模型和漏洞报告，请参阅[SECURITY.md](SECURITY.md)。

## 更多

已发布的内容以及发布时间在[变更日志](CHANGELOG.md)中。游戏触及的内容在[SECURITY.md](SECURITY.md)中。

麻省理工学院。由[MCP工具店](https://mcp-tool-shop.github.io/)制作。
