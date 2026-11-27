# ReadingSpace for DeepSeek Harness (`dsh-readingspace`)

将 ReadingSpace 多端生态（Obsidian 版、ReadingSpace Web 浏览器扩展、ReadingSpace MarginNote 4 插件）统一汇聚至 **DeepSeek Harness (`dsh`)** 的全功能插件包。

## 核心特性（V0.1 初版）

1. **四端文件级 100% 同构存储（`src/core/`）**
   - 原生兼容 Obsidian ReadingSpace 的 `.reading-space/highlights/<fnv1a>_<ts>.json` 与 `file-mapping.json`。
   - 默认提供带演示数据的安全独立库 `~/.dsh/readingspace-vault`，同时自动扫描本机已安装的 Obsidian Vault，支持一键无损切换共享知识库。
2. **多端兼容 HTTP Bridge（`src/host/bridge-server.ts`）**
   - 内置 DSH 同源路由 `/readingspace/bridge/api/v1/*` 与 `127.0.0.1:27124` 智能端口守护（Obsidian 未启动时自动接管 Web 剪藏与 MarginNote `reading-space.mn-export.v1` 推送；Obsidian 运行时自动退让进入共享 Vault 协同模式）。
3. **Agent 原生赋能（Tools + `@` 引用 + Skill）**
   - 模型工具：`rs_overview`、`rs_search_highlights`、`rs_read_note`、`rs_save_insight`、`rs_import_marginnote`。
   - 输入框 `@` 行内引用：输入 `@` 实时检索书摘高亮、MarginNote 卡片与思跃闪念，选中后自动注入结构化溯源上下文。
   - 内置助读技能：`readingspace-companion`（支持 `/readingspace-companion` 直接唤起）。
4. **双模 Web / Desktop 界面（`src/client/`）**
   - 会话顶栏 `ReadingSpace` 胶囊开关 + 分栏阅读工作台抽屉；
   - 自动兼容注册 `dsh-better-sidebar` / 原生右侧栏 `ReadingSpace` 专属标签页；
   - 对话消息流专属 `rs_*` 彩色书摘工具结果卡片。

## 构建与安装

```bash
pnpm install
pnpm run test
pnpm run typecheck
pnpm run build
pnpm run install:dsh
```

卸载回退：

```bash
node scripts/install-local.mjs --uninstall
```
