# ReadingSpace for DeepSeek Harness

在 DSH 中阅读 PDF、EPUB、Markdown 和网页，留下能跳回原文的批注。也可以直接在对话回答下方查藏书、整理摘录和设置阅读提醒。

[下载安装](#安装) · [快速上手](#快速上手) · [图文手册](assets/user-guide/guide.zh-CN.md) · [English](README.en.md)

![在 DSH 回答末尾打开 ReadingSpace 的全部功能](assets/user-guide/images/chat-catalog-overview.png)

## 安装

从 [GitHub Releases](https://github.com/Awaker-OTE/readingspace-dsh/releases) 找到 `v0.4.0`，使用附件 `dsh-readingspace-0.4.0.tgz`。包内含阅读器、对话面板和图文手册。

- DSH Desktop →「插件」→「添加插件」→ 粘贴 Release 附件的下载地址 → 确认安装并启用 ReadingSpace。
- DSH Web → 在 Web 使用的 profile 安装。默认 profile 为 `web`，自定义环境请替换为实际 profile 名。

```bash
dsh plugin --profile web add https://github.com/Awaker-OTE/readingspace-dsh/releases/download/v0.4.0/dsh-readingspace-0.4.0.tgz
```

刷新界面，或按宿主提示重启。进入「插件」核对 `dsh-readingspace` 已启用，再从左侧打开 ReadingSpace。插件的宿主范围见 [包清单](package.json)，本次安装验收使用 DSH `0.2.2-rc.5`。

使用社区插件市场 `dshmarket` 时，可在条目上线后搜索 ReadingSpace，从市场核对版本和安装来源。

## 快速上手

1. 在已配置模型的 DSH 对话中发送 `RS`。
2. 在回答末尾打开「全部功能」→「导入 PDF」→ 选本地文件或本轮 PDF 附件。
3. 核对书名和标签 →「导入到 ReadingSpace」→「在阅读器中打开」。

输入 `/rs` 可以选用操作清单或预设提示词。遇到操作问题，可直接问「ReadingSpace 怎么导入本地 PDF？」查看安装版本的步骤和配图。

## 可以做什么

| 任务 | 操作 |
| --- | --- |
| 收录与阅读 | 导入文件或网页，查看阅读进度和章节。用高亮、下划线、波浪线区分观点、证据与疑问。 |
| 在对话里处理资料 | 查阅藏书、定位 PDF 页码、勾选最近摘录，或剪藏本条回答。PDF 导入和阅读提醒可在提交前核对。 |
| 整理与复习 | 把摘录送到速记板或闪卡，生成思维导图，创建阅读待办，或朗读原文。 |
| 带着资料对话 | 在伴读侧栏保留阅读上下文，用 `@` 引用文献、摘录或导图节点，也可以切到全屏工作台。 |
| 管理资料 | 全域检索、导出全库备份。按需连接微信读书或配置 Obsidian、滴答清单、浏览器扩展与 MarginNote。 |

![在 DSH 对话旁使用 ReadingSpace 伴读侧栏](assets/user-guide/images/companion.png)

资料默认存放在本机独立库 `~/.dsh/readingspace`。「设置与连接 → AI 模型与提示词 → DSH 对话集成」可分别控制对话简写、`/rs`、回答内面板和模型工具。AI 操作使用 DSH 已配置的模型，外部同步按所选服务授权。

## 帮助与反馈

- [图文操作手册](assets/user-guide/guide.zh-CN.md) 涵盖阅读器、对话操作、同步、备份与设置。
- [GitHub Issues](https://github.com/Awaker-OTE/readingspace-dsh/issues) 可提交问题。请附插件版本、DSH 运行端、复现步骤和实际结果，有报错时附脱敏截图。

## 开发

使用 pnpm 和支持 `--experimental-strip-types` 的 Node.js 运行以下命令。

```bash
pnpm install
pnpm run typecheck
pnpm test
pnpm run build
```

完成构建后，可以用 `pnpm run install:dsh` 将本地构建安装到 Desktop 和 Web profile，或用 `node scripts/install-local.mjs desktop` 指定单个 profile。卸载使用 `node scripts/install-local.mjs --uninstall`。

源码分别位于 [资料库与测试](src/core/)、[DSH 宿主服务](src/host/)和[工作台与阅读器](src/client/)。插件提供 9 个 `rs_*` 工具，其中 `rs_help` 查询随包手册，`rs_prepare_action` 为当前回答准备交互表单。完整定义见 [工具注册](src/host/tools.ts)。

## 许可

[ReadingSpace Source-Available License](LICENSE) · © 2026 AwakerOTE
