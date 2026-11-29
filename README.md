# ReadingSpace for DeepSeek Harness (`dsh-readingspace`)

简体中文 | [English](./README.en.md)

一个原生生长在 **DeepSeek Harness (`dsh`)** 中的独立个人阅读、思辨与知识创造空间——将 **「藏 － 读 － 思 － 查 － 记 － 写 － 图 － 听」** 完整闭环凝聚为一款开箱即用的插件（`v0.3.0`）。

---

## 核心特性

1. **默认 100% 独立纯净（Standalone First）**
   - 自带专属独立空间库（默认 `~/.dsh/readingspace`），开箱即用：默认不扫描外部软件、不开启后台端口、无需额外配置 API Key。
2. **多格式沉浸阅读与三态标注体系（Markdown / EPUB / PDF）**
   - 内置 Markdown、EPUB（支持章节目录导航）与 PDF（基于 `pdf.js`）阅读引擎，并支持网页文章 URL 一键抓取入库。
   - **三态标注卡片**：用 **高亮**（核心命题）、**下划线**（关键论据）、**波浪线**（存疑与发问）区分阅读意图，支持多色标签与卡片/脑图双向跳回原文位置。
3. **双形态切换与 DSH 原生深度集成**
   - **全屏沉浸主工作台**：左侧经典 ReadingSpace Dock，统一承载藏书、沉浸阅读、三态卡片盒、思跃闪念/待办、Synapse 速记板、交互式思维导图画布、音频朗读与阅读热力统计。
   - **轻量伴读侧栏 & 悬浮迷你 Dock**：紧凑停靠在 DeepSeek 会话侧边，支持对话中 `@` 内联引用卡片/脑图，以及直连 DSH 原生 LLM 服务的 **快速查询浮窗**（SSE 流式输出，零额外 Key 配置）。
4. **原生 Agent 工具集与伴读技能**
   - 自动注册 7 个 `rs_*` 工具（`rs_overview`、`rs_list_library`、`rs_import_url`、`rs_read_document`、`rs_search_knowledge`、`rs_save_card_or_note`、`rs_upsert_mindmap`）及内置 `readingspace-companion` Skill，兼容 `desktop`、`web`、`headless`、`sdk`、`acp` 多种 Profile。
5. **按需开启的外部生态连接器（默认关闭）**
   - **Obsidian 库互联**：支持方式 A（直接挂载共用库）与方式 B（保持独立库 + 单向/双向同步）；所有清理操作严格限定于 DSH 独立库内，绝不误删外部真实 Obsidian Vault。
   - **本地接收 Bridge**：按需开启后可接收 ReadingSpace Web 浏览器扩展与 MarginNote 4 推送。
   - **语音朗读与可选 TTS**：开箱支持神经语音与浏览器朗读复盘，亦可在设置中按需配置外部 TTS 服务。

---

## 在 DSH 查操作

在启用了 ReadingSpace 工具的 DSH 会话中，直接问「ReadingSpace 怎么导入本地 PDF？」。DSH 会查安装包内的手册，给出操作步骤与图文预览。[操作手册](assets/user-guide/guide.zh-CN.md)

## 环境要求

- **Node.js** `>= 20`
- **pnpm**（推荐）
- **DeepSeek Harness (`dsh`)** `>= 0.2.0-rc.1 < 0.3.0`

---

## 本地开发与安装

```bash
# 1. 安装依赖
pnpm install

# 2. 类型检查、单元测试与构建（生成 lib/ 并拷贝 pdf.js 运行时资源）
pnpm run typecheck
pnpm test
pnpm run build

# 3. 打包并安装到本地 DSH Profiles（desktop & web）
pnpm run install:dsh
```

执行 `pnpm run install:dsh` 完成后，重启或刷新 DeepSeek Harness 即可加载最新版本。

指定单个 Profile 安装或卸载：

```bash
# 仅安装到 desktop Profile
node scripts/install-local.mjs desktop

# 从本地 Profiles 卸载
node scripts/install-local.mjs --uninstall
```

---

## 目录结构

```text
├── src/
│   ├── core/          # 数据模型、独立空间存储引擎、EPUB 解析、示例数据与单元测试
│   ├── host/          # Cordis 宿主入口、RPC/SSE/静态流路由、DSH 原生查询、TTS、rs_* 工具
│   └── client/        # 工作台界面、Markdown/EPUB/PDF 阅读器、思维导图画布与聊天集成
├── assets/            # 内置伴读 Skill 文档与插件图标（pdf.js 运行时资源在构建阶段自动拷贝）
├── locale/            # 中英双语资源（en.json、zh.json）
├── scripts/           # 构建脚本（esbuild）与本地 DSH Profile 安装脚本
└── cordis.patch.yml   # DSH Cordis Bundle 补丁清单
```

---

## 许可协议（Source-Available）

本项目采用 [ReadingSpace Source-Available License](./LICENSE)（源码公开可用协议）发布 © 2026 AwakerOTE：允许个人阅读、学习与非商业学术研究免费下载安装及安全审阅；未经书面许可，严禁任何商业用途、换皮改版与二次打包分发。
