<div align="center">
  <img src="icon.svg" width="72" height="72" alt="ReadingSpace 图标" />
  <h1>ReadingSpace for DeepSeek Harness</h1>
  <p><strong>面向 DeepSeek Harness 的本地优先深度阅读、可视化图解与知识整理工作台</strong></p>
  <p>
    <a href="https://github.com/Awaker-OTE/readingspace-dsh/releases"><img src="https://img.shields.io/badge/version-v0.6.0-1f4e3d?style=flat-square" alt="Version v0.6.0" /></a>
    <img src="https://img.shields.io/badge/DSH-%3E%3D0.2.0--rc.1-334155?style=flat-square" alt="DSH >= 0.2.0-rc.1" />
    <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-475569?style=flat-square" alt="Windows | macOS" />
    <img src="https://img.shields.io/badge/mode-Desktop%20%7C%20Web-475569?style=flat-square" alt="Desktop | Web" />
    <img src="https://img.shields.io/badge/i18n-zh--CN%20%7C%20en%20%7C%20ja-475569?style=flat-square" alt="Languages: 简体中文 | English | 日本語" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-Source--Available-64748b?style=flat-square" alt="License" /></a>
  </p>

[![Listed on dsh-plugin.org](https://dsh-plugin.org/badges/listed.svg)](https://dsh-plugin.org/plugins/awaker-ote/readingspace-dsh)

  <p>
    <strong>简体中文</strong> ·
    <a href="README.en.md">English</a> ·
    <a href="README.ja.md">日本語</a>
  </p>

  <p>
    <a href="#安装与快速上手">安装与上手</a> ·
    <a href="#核心功能导览">核心功能</a> ·
    <a href="#生态连接与数据安全">生态与安全</a> ·
    <a href="#全功能图文操作手册">图文操作手册</a> ·
    <a href="#对话控制与模型工具">对话与工具</a> ·
    <a href="#开发与构建">开发构建</a>
  </p>
</div>

<p align="center">
  <a href="assets/user-guide/images/highlight.png">
    <img src="assets/user-guide/images/highlight.png" alt="ReadingSpace 沉浸阅读器、三态语义批注与九大空间导航" width="100%" />
  </a>
</p>

ReadingSpace 将文献收集、沉浸精读、三态批注、速记拼装、思维导图、可视画布、语音朗读与 **DSH 对话** 整合在同一套本地工作台中。每条摘录、卡片与导图节点都保留原文锚点，随时跳回出处核对，也能直接作为上下文带入 AI 对话继续推演。

---

## 工作流一览

围绕 **「藏 · 读 · 思 · 查 · 记 · 写 · 图 · 听」** 八个环节，ReadingSpace 打通从阅读输入到结构化输出的完整链路：

```mermaid
flowchart LR
  A["藏书文献<br/>PDF · EPUB · MD · 网页 · 微信读书"] --> B["沉浸阅读与批注<br/>高亮命题 · 下划论据 · 波浪存疑"]
  B --> C["速记拼装与对话联动<br/>@引用 · 伴读侧栏 · /rs 操作面板"]
  C --> D["结构化沉淀<br/>思维导图 · 可视画布 · 闪卡与待办"]
  D -. "保留章节与页码锚点，一键跳回原文" .-> B
```

- **本地优先存储**：默认独立知识库位于本机 `~/.dsh/readingspace`，文献原件、Markdown 笔记、卡片与导图全部保存在本地。
- **三种使用形态无缝切换**：支持 **全屏独立工作台**、对话右侧 **轻量伴读侧栏**、以及顶栏悬浮 **RS 快捷台（快捷工具 / 速记板 / 可视画布三页签）与屏幕角落常驻「停靠角」双位互通迷你小窗**。
- **跨平台双端一致**：同时支持 **Windows 与 macOS**，兼容 DSH **Desktop 桌面客户端** 与 **Web 网页端**。
- **中 / 英 / 日三语原生热切换**：支持 **简体中文 (`zh-CN`) / English (`en`) / 日本語 (`ja`)** 全界面热切换与 **「跟随系统」**（自动联动 DSH 宿主语言），无需重启；完整覆盖全工作台、伴读侧栏、悬浮迷你 Dock、工具栏、三态按钮、DSH 对话交互面板、内置预设/提示词、三语演示书库、Azure / Edge 日语神经语音及 `rs_help` 三语帮助检索。

---

## 安装与快速上手

### 1. 安装插件

前往 [GitHub Releases](https://github.com/Awaker-OTE/readingspace-dsh/releases) 获取最新安装包 `dsh-readingspace-0.6.0.tgz`（包内已完整内置阅读器、对话面板与随包图文手册）：

- **DSH Desktop（桌面端）**：打开 DSH →「插件」→「添加插件」→ 粘贴 Release 附件 `dsh-readingspace-0.6.0.tgz` 的下载链接（或选择下载好的本地 `.tgz` 文件）→ 确认安装并启用 `ReadingSpace`。
- **DSH Web（网页端）**：在 Web 服务对应的 profile 中安装（默认 profile 为 `web`，自定义环境请替换为实际名称）：

```bash
dsh plugin --profile web add https://github.com/Awaker-OTE/readingspace-dsh/releases/download/v0.6.0/dsh-readingspace-0.6.0.tgz
```

安装后刷新页面或按宿主提示重启，确认「插件」列表中 `dsh-readingspace` 已启用。若使用 `dshmarket` 社区市场，也可直接搜索 `ReadingSpace` 核对版本后安装。当前版本已在 DSH `0.2.2-rc.5` 完成验收（兼容范围见 [package.json](package.json)）。

### 2. 三十秒上手体验

1. **打开工作台或伴读侧栏**：点击会话顶栏右上角的 `ReadingSpace` 打开全屏工作台（或切换为右侧伴读侧栏），点击 `RS 快捷台` 随时取用速记、待办与可视画布。
2. **在对话中直接调用**：在已配置模型的 DSH 对话中发送 `RS`（或键入 `/rs`），即可在回答下方展开操作面板，完成导入 PDF、查藏书文献、勾选摘录或设置阅读提醒；键入 `@` 可直接引用文献、摘录或导图节点。
3. **直接向 DSH 提问用法**：遇到任何操作问题，直接用中文、英文或日文发送 *「ReadingSpace 怎么导入本地 PDF？」* 或 *「怎么同步微信读书？」*，`rs_help` 会自动按提问语言或当前插件语言检索随包三语图文手册（`guide.zh-CN.md` / `guide.en.md` / `guide.ja.md`），返回对应步骤与实拍原图。

---

## 核心功能导览

### 1. 多源藏书文献与三态沉浸精读

- **多渠道收录与双视图双版式书架**：支持导入本地 `PDF`（128 MiB 以内）、`EPUB`、`Markdown`；支持粘贴**网页、微信公众号、小红书**链接或分享口令自动提取洁净正文与配图；支持微信读书扫码同步（划线与涂鸦按原书章节及段内偏移精准排布）、新建独立书稿与剪贴板快速入库。藏书文献支持**卡片视图（现代画廊卡 / 经典纵向进度柱卡）↔ 高密度列表视图**、6 维正逆序排序、阅读状态胶囊一键直切（含微信读书远端状态对照恢复）与元数据详情浮层。
- **三态语义批注、瀑布流版式与全通道图文附件**：内置 **高亮（核心命题）· 下划线（关键论据）· 波浪线（存疑思辨）** 三种标注形态与最多 12 色自定义语义色板；阅读器点击正文已有标注可反向滚动高亮右侧对应批注卡片；摘录卡片提供**等宽网格 ↔ 多列紧凑瀑布流**双版式切换，支持上传或粘贴图片附件，选定单本书籍时自动按**原书章节位置升序**排列。
- **专业阅读辅助**：PDF 无文字层或图表页支持**框选区域摘录**；Markdown 支持一键 **AI 双语对照**；划选任意词句即可触发 AI 快解、快译、在线词典查词（有道 / 必应）与原句发音。

<table>
  <tr>
    <td width="50%" align="center">
      <a href="assets/user-guide/images/import-web.png"><img src="assets/user-guide/images/import-web.png" alt="藏书文献与网页抓取入库" /></a>
      <br /><sub>藏书文献管理与网页 / 公众号 / 小红书正文抓取</sub>
    </td>
    <td width="50%" align="center">
      <a href="assets/user-guide/images/pdf-region.png"><img src="assets/user-guide/images/pdf-region.png" alt="PDF 阅读与区域框选摘录" /></a>
      <br /><sub>PDF 精读、页码跳转与图表区域框选摘录</sub>
    </td>
  </tr>
</table>

### 2. DSH 对话深度联动与 `@` 知识引用

- **伴读侧栏同屏对照**：无需离开当前对话，在右侧伴读侧栏同步翻阅原文、摘录、速记与导图；在输入框键入 `@` 即可精准检索并引用书籍、单条摘录或导图分支。
- **可搜索的回答内操作目录**：发送 `RS` 或 `/rs` 呼出涵盖 7 大分组、20 余项操作的交互面板，在对话流中直接完成查库、翻页、记闪念、查词、复习闪卡与打卡。
- **回答底栏 `RS` 菜单、导图三模式授权写回与跨板块图文流转**：每轮 AI 回答底部均提供 `RS` 快捷入口，支持一键「剪藏问答 / 仅存回答」「加入速记」「生成导图」「导图授权写回（追加到指定节点 / 覆盖整张导图带一键撤回 / 另存为新导图）」「定点流转图文（连同回答内配图或可视化图表挂入导图节点、文献批注或速记板）」「朗读回答」，或打开「对话导出」勾选多轮问答打包存入藏书文献。

<table>
  <tr>
    <td width="50%" align="center">
      <a href="assets/user-guide/images/companion.png"><img src="assets/user-guide/images/companion.png" alt="DSH 对话旁的伴读侧栏" /></a>
      <br /><sub>对话与 ReadingSpace 伴读侧栏同屏协作</sub>
    </td>
    <td width="50%" align="center">
      <a href="assets/user-guide/images/chat-catalog-overview.png"><img src="assets/user-guide/images/chat-catalog-overview.png" alt="回答下方的可搜索全部功能目录" /></a>
      <br /><sub>回答内可搜索的 ReadingSpace 全部功能面板</sub>
    </td>
  </tr>
</table>

### 3. 可视化回复与独立「可视画布」

- **按需或每轮图解复杂概念**：开启后，模型在处理架构拆解、流程推演、方案对比或时间线梳理时，会调用 `rs_show_widget` 生成自适应亮暗主题的 SVG / HTML 交互式图表卡片。
- **四处展示位置即时路由**：支持将可视化回复设在 **对话回答末端（默认）、ReadingSpace 回答面板内、右侧栏独立「可视画布」Tab、或顶栏「RS 快捷台」**，切换后当前与历史图表即时同步迁移，并可独立配置新图表自动弹开侧栏或快捷台。
- **三栏生命周期、防回弹删除与外部导入**：可视画布提供 **「当前对话 / 全部历史 / 收藏图表库」** 三栏分层，生成图表默认自动归档至全部历史（可开关）；全场景与放大灯箱均支持双向收藏切换、单删/多选批删（写入本地墓碑防刷新回弹）、「清理未收藏历史」，并支持直接导入本地 `.svg` / `.html` 图表或粘贴代码实时沙盒预览入库。
- **AI 笔记整理与标注符号库（电子书 + 纸书拍照双模式）**：在设置页内置 3 套通用参考示例（电子书通用示例 4 项 / 纸书手写通用示例 6 项 / 学术文献精读示例 6 项，自定义配置仅存于本机）、5 套整理模式（标准分栏整理 / 清洗与补全 / 主题重构 / 一页速览 / 纸书拍照整理）与 4 套看板版式（总览看板 / 图解卡片 / 康奈尔双栏 / 脉络自测），并支持点击「让 AI 帮我定制」在对话中由 AI 提问偏好并一键写回设置，实时动态注入 `readingspace-note-organizer` 技能（保存即生效无需重启）；兼容微信读书/电子书涂鸦与纸质书实拍照片双输入源（支持可选本机纯像素书页拉平脚本探测与原像素局部证据锚定），经回答末尾交互式确认卡审阅后，同步保存 **「笔记看板」** 与挂载原书的 **「整理长文」**，支持噪音清理（防微信读书同步回弹）、涂鸦识图补全（跨平台视觉 / 本地 Tesseract OCR 自检 / 纯文本无损降级）与原书双向深链互跳。

<table>
  <tr>
    <td width="50%" align="center">
      <a href="assets/user-guide/images/visual-reply-inline.png"><img src="assets/user-guide/images/visual-reply-inline.png" alt="对话回答末尾的可视化回复卡片" /></a>
      <br /><sub>对话回答末尾直出主题自适应结构图解</sub>
    </td>
    <td width="50%" align="center">
      <a href="assets/user-guide/images/visual-charts-sidebar.png"><img src="assets/user-guide/images/visual-charts-sidebar.png" alt="右侧独立可视画布栏与收藏库" /></a>
      <br /><sub>右侧独立「可视画布」Tab 三栏对照与收藏管理</sub>
    </td>
  </tr>
</table>

### 4. 思维导图画布与 AI 双向推演

- **多布局与 5 款卡片样式**：支持左右平衡、向右逻辑、向左树状结构及圆角/平滑/直角连线，提供「经典色卡、极简横线、柔和胶囊、学术线框、紧凑大纲」5 套节点视觉风格，支持自由主题、跨节点关联线与彩色归纳外框。
- **AI 提炼、节点双排快查工具栏与三模式授权回写**：单击导图节点即可呼出双排浮动工具栏（一键快解 / 快译 / 词典 / 句法 / 速记 / 引用 / 朗读 / 上传粘贴节点图片 / 跨空间流转）；可选择文献全文或高亮摘录 **AI 一键提炼生成导图**，也可发往 DSH 协同推演后通过回答内授权写回卡片免复制一键落盘，支持导出 `SVG`、`PNG`、`Markdown` 与 `Mermaid`。

<table>
  <tr>
    <td width="50%" align="center">
      <a href="assets/user-guide/images/mind-edit.png"><img src="assets/user-guide/images/mind-edit.png" alt="思维导图画布与原文摘录绑定" /></a>
      <br /><sub>思维导图画布编辑与节点原文浮窗挂接</sub>
    </td>
    <td width="50%" align="center">
      <a href="assets/user-guide/images/mind-derive.png"><img src="assets/user-guide/images/mind-derive.png" alt="从藏书文献或高亮摘录 AI 提炼导图" /></a>
      <br /><sub>按文献全文或高亮摘录一键提炼思维导图</sub>
    </td>
  </tr>
</table>

### 5. 闪念待办、速记板拼装与 SRS 生词闪卡

- **闪念待办**：在同一空间管理「灵感闪念」与带到期提醒、重复周期、优先级及关联文献的「阅读待办」，支持导出标准 `.ics` 日历事件。
- **速记板（暂存拼装台）**：阅读或对话时随手将片段「加入速记」，支持置顶、拖拽排序、多条合并与补充统一分析指令，一键组装填入 DSH 输入框，也可双向转为闪念或待办。
- **SRS 生词与术语闪卡**：查词记录与摘录卡片可一键加入闪卡本，提供「看词想义、语境猜词、听音辨词」三种自测模式，按熟练度自动安排下次复习时间。

<table>
  <tr>
    <td width="50%" align="center">
      <a href="assets/user-guide/images/synapse.png"><img src="assets/user-guide/images/synapse.png" alt="闪念待办与速记板拼装" /></a>
      <br /><sub>闪念待办管理与右侧速记板卡片排序组装</sub>
    </td>
    <td width="50%" align="center">
      <a href="assets/user-guide/images/flash-review.png"><img src="assets/user-guide/images/flash-review.png" alt="生词与术语闪卡自测复习" /></a>
      <br /><sub>多模式闪卡自测与间隔重复熟练度评定</sub>
    </td>
  </tr>
</table>

### 6. 模块化主页、多引擎语音朗读、三语界面与外观定制

- **12 款可编排主页小组件**：包含空间总览、番茄专注时钟（支持弹出跨页面悬浮小钟与流水统计）、每日阅读目标打卡、每日漫步卡片重温、最近在读、思考热力图等，支持自由显隐与 `S / M / L` 宽度切换。
- **音频朗读与待播队列**：支持系统本地离线语音、Edge TTS 神经语音（内置中/英及日语 `ja-JP-NanamiNeural` / `ja-JP-KeitaNeural`，按文本语种自动切换发音）及多云 AI 语音 API，支持全文分章点播、摘录卡片连播与倍速调节。
- **中 / 英 / 日三语热切换与三语演示书库**：在「设置 → 外观与导航 → 界面语言」支持 **跟随系统 / 简体中文 / English / 日本語** 零重启实时切换（选择「跟随系统」时自动联动 DSH 宿主语言）；覆盖全工作台、伴读侧栏、悬浮迷你 Dock、工具栏、三态按钮与 DSH 对话交互面板，未手工修改的内置标注色、阅读状态、整理符号与默认 AI 提示词均自动随当前语言动态渲染；首次初始化空知识库时自动生成对应语言的演示书库。
- **双层主题架构**：内置 **书斋原典 · 流光星舱 · 灵动羽台** 3 套独立 UI 皮肤与 **7 款主题色盘** 任意混搭，支持跟随宿主或固定亮暗模式，全局可切换 `Lucide` 线性图标 / `Emoji` 图标及按钮三态显示（图标+文字 / 仅图标 / 仅文字）。

<table>
  <tr>
    <td width="50%" align="center">
      <a href="assets/user-guide/images/workbench.png"><img src="assets/user-guide/images/workbench.png" alt="主页概览与模块化小组件" /></a>
      <br /><sub>全屏工作台主页概览与 12 款模块化小组件</sub>
    </td>
    <td width="50%" align="center">
      <a href="assets/user-guide/images/appearance.png"><img src="assets/user-guide/images/appearance.png" alt="三套独立皮肤与七款主题色盘" /></a>
      <br /><sub>3 套独立 UI 皮肤 × 7 款色盘与按钮三态定制</sub>
    </td>
  </tr>
</table>

---

## 生态连接与数据安全

ReadingSpace 默认离线可用，所有外部服务均由用户按需开启并自行掌控授权：

| 连接能力 | 功能说明 | 平台与安全备注 |
| --- | --- | --- |
| **微信读书同步** | 扫码登录或生态连接器统一管理账号与单飞续期，按全架或勾选书目同步划线、涂鸦、想法与阅读进度。完整快照支持三档远端删除策略与 TXT / HTML / Markdown 导出稿解析。 | 本地删除记录防止同步回流，想法可逐条查看并恢复远端原版。账号数据独立保存，服务端拒绝请求时遵守冷却时间。 可停止本批、查看最近一次同步时间和结果，并继续剩余书目。 |
| **Obsidian 连接** | 支持 **方式 A（直接挂载读写现有库）** 与 **方式 B（保持 DSH 独立库 + 按需导入/导出/双向合并）**。 | **严格安全护栏**：DSH 内一切删除、清空或重置操作仅作用于 `~/.dsh/readingspace`，绝不删除或覆写含 `.obsidian` 的外部原库文件。 |
| **滴答清单 / TickTick** | 支持国内版（`dida365.com`）与国际版（`ticktick.com`）官方 OpenAPI，双向同步阅读待办与完成状态。 | 可精细控制新建自动推送、完成勾选对账与删除联动策略。 |
| **浏览器扩展 & MarginNote 4** | 启动本机 `127.0.0.1:27124` 鉴权接收桥，直接接收网页剪藏与 MarginNote 4 脑图摘录推送。 | 需发送端可访问本机回环地址（适用于桌面端与本机 Web 环境）。 |
| **Edge TTS 伴随语音** | 免密钥调用高自然度中/英/日神经朗读音色（内置日语 `ja-JP-NanamiNeural` / `ja-JP-KeitaNeural` 与自动语种侦测），支持试听与队列连播。 | 适用于 Windows / macOS 桌面端与本机 Web（远程 Web 环境可切换系统本地语音或云端语音 API）。 |
| **全库 ZIP 备份与恢复** | 一键导出含书籍原件、批注卡片、闪念待办、导图、收藏图表与设置的完整 `.zip` 归档。 | 恢复时可选「增量合并恢复（推荐）」或「全量覆盖恢复」。 |

---

## 全功能图文操作手册

随包内置中 / 英 / 日三语图文手册：**[简体中文 guide.zh-CN.md](assets/user-guide/guide.zh-CN.md)** · [English guide.en.md](assets/user-guide/guide.en.md) · [日本語 guide.ja.md](assets/user-guide/guide.ja.md)，共 **12 大专题、60+ 项具体操作**，每项均按「入口 → 操作 → 核对结果」编写并附 `2x` 高清实拍截图，可直接点击下方中文版章节查阅：

| 章节 | 涵盖操作内容 |
| --- | --- |
| **[1. 在 DSH 提问与反馈](assets/user-guide/guide.zh-CN.md#在-dsh-提问与反馈)** | 开关 DSH 对话集成、查看与切换可视化回复、编辑提示词目录、`/rs` 斜杠菜单、修改 `RS` 简写、向 DSH 查用法与生成问题反馈草稿 |
| **[2. 工作台与主页](assets/user-guide/guide.zh-CN.md#工作台与主页)** | 全屏工作台 / 伴读侧栏切换、顶栏 `RS 快捷台`、速查小窗与悬浮小钟、编排 12 款主页小组件、番茄时钟专注记录、每日打卡与卡片漫步 |
| **[3. 导入与管理藏书文献](assets/user-guide/guide.zh-CN.md#导入与管理藏书文献)** | 导入本地 PDF / EPUB / MD、抓取网页 / 公众号 / 小红书、新建独立书稿、粘贴微信读书笔记、扫码在线同步微信读书、标签筛选与批量管理 |
| **[4. 沉浸阅读与批注](assets/user-guide/guide.zh-CN.md#沉浸阅读与批注)** | 高亮 / 下划线 / 波浪线三态批注、「划词入导图」连续摘录（跟随导图选中卡片 / 按目录章节自动建树 / 合并入卡片）、页边批注双向定位、Markdown 双语对照、EPUB 分章跳读、PDF 缩放跳页与区域框选摘录 |
| **[5. AI 速查、卡片与闪卡](assets/user-guide/guide.zh-CN.md#ai-速查卡片与闪卡)** | 自定义划词工具栏与模型路由、AI 快解与快译、在线词典查词发音、筛选与批量编辑摘录卡片、新建生词问答闪卡与 SRS 到期自测复习 |
| **[6. 闪念、待办与速记板](assets/user-guide/guide.zh-CN.md#闪念待办与速记板)** | 记录灵感闪念、创建带提醒与重复周期的阅读待办、导出日历、速记板拖拽调序与合并填入对话、速记与闪念 / 待办双向转换 |
| **[7. 思维导图](assets/user-guide/guide.zh-CN.md#思维导图)** | 全部导图缩略预览与批量管理、画布节点编辑与 5 款卡片样式、从文献或摘录 AI 提炼导图、对话推演回写与 SVG / PNG / MD / Mermaid 导出 |
| **[8. 可视画布](assets/user-guide/guide.zh-CN.md#可视画布)** | 收藏与管理可视画布图表库、导入外部 SVG/HTML 图表、用 AI 笔记整理生成笔记看板与挂载原书的整理长文 |
| **[9. 音频朗读](assets/user-guide/guide.zh-CN.md#音频朗读)** | 划词朗读与全文点播、管理待播队列与连续播放、切换系统本地语音 / Edge TTS（含中/英/日语神经音色 `ja-JP-NanamiNeural`、`ja-JP-KeitaNeural`）/ 云端语音 API 与音色试听 |
| **[10. DSH 对话联动](assets/user-guide/guide.zh-CN.md#dsh-对话联动)** | `@` 引用文献与卡片、多轮对话精选打包入库、回答内 PDF 导入 / 摘录勾选 / 阅读提醒 / 查库 / 跳页 / 记闪念 / 查词 / 闪卡 / 导图 / 全域检索面板 |
| **[11. 搜索、存储和备份](assets/user-guide/guide.zh-CN.md#搜索存储和备份)** | 跨空间全域检索（书籍、正文、摘录、闪念、导图、图表）、查看存储统计、一键导出全库 `.zip` 备份与双模式恢复 |
| **[12. 设置与连接](assets/user-guide/guide.zh-CN.md#设置与连接)** | 切换 3 套皮肤与 7 款色盘、中 / 英 / 日界面语言热切换与跟随系统、定制空间导航与标注色板、配置 AI 路由与提示词、配置 AI 笔记整理（3 套符号预设 / AI 引导定制 / 4 套看板版式 / 本地 OCR 自检）、连接 Obsidian / 本地接收桥 / 滴答清单 |

---

## 对话控制与模型工具

在 **「设置与连接 → AI 模型与提示词 → DSH 对话集成」** 中，各项对话增强能力均可独立开关，即时生效：

- **识别对话简写**：控制 `RS`、`#rs` 及自定义简写是否触发快捷操作面板。
- **显示 `/rs` 指令**：控制 DSH 原生斜杠菜单是否注册 `/rs` 命令。
- **显示回答内操作面板**：关闭后隐藏回答下方交互面板，仅保留纯文本回复与 `/rs` 提示词填充。
- **允许 AI 调用 ReadingSpace 工具**：总控模型在对话中调用下方 `rs_*` 书库工具的权限。
- **可视化回复与图表设置**：支持「关闭 / 按需生成（默认）/ 每轮必带」与四处展示位置切换；触发绘图时每张图表预计额外消耗约 `600～2,500` 输出 Tokens，设为「关闭」时停用 `rs_show_widget` 且额外消耗为 `0`。

<details>
<summary><strong>展开查看全部 16 个 <code>rs_*</code> 原生模型工具说明</strong></summary>

<br />

| 工具名称 | 职责说明 |
| --- | --- |
| `rs_help` | 按提问语言或当前插件语言检索随包三语图文手册（`guide.zh-CN.md` / `guide.en.md` / `guide.ja.md`，未命中自动跨语兜底），返回准确的操作步骤、前提说明与实拍原图链接。 |
| `rs_prepare_action` | 在回答中准备 PDF 导入、摘录选择或阅读提醒表单。可从摘录定位原文、加入速记或生成导图，由用户确认提交。 |
| `rs_show_widget` | 在对话中渲染自适应亮暗主题的 SVG / HTML 可视化回复图表，并按用户设置路由展示位置。 |
| `rs_propose_mindmap` | 在回答下方渲染思维导图三模式授权写回卡片（追加到指定节点 / 覆盖整张导图带一键撤回 / 另存为新导图），免手工复制直接授权落盘。 |
| `rs_get_note_organize_bundle` | 按原书章节序拉取待整理文献/卡片包、预筛噪音候选、涂鸦本地图片路径与跨平台本地 OCR/多模态降级信息。 |
| `rs_propose_note_organization` | 在回答下方渲染 AI 笔记整理确认卡，分栏预审笔记看板、整理长文、卡片治理勾选单与待办导图，支持一键原子保存。 |
| `rs_apply_note_organization` | 执行 AI 笔记整理保存（笔记看板入可视画布、整理长文挂载原书、按授权清理噪音卡并写墓碑、补全涂鸦批注、写入阅读待办与思维导图）。 |
| `rs_propose_note_organizer_config` | 在回答下方渲染 AI 笔记整理配置预览与确认卡，展示 AI 推荐的符号预设、定制符号与看板版式变更明细，支持一键应用即时热生效。 |
| `rs_update_note_organizer_config` | 经用户明确确认后直接写回 AI 笔记整理设置（符号预设、增改删符号、整理模式与版式），实时刷新动态 Skill 无需重启 DSH。 |
| `rs_overview` | 读取知识库整体统计概览（藏书进度、三态摘录数、闪念待办、导图与近期阅读活跃度）。 |
| `rs_list_library` | 按阅读状态（全部 / 待读 / 在读 / 已读）或关键词列出藏书文献及阅读进度。 |
| `rs_read_document` | 按文献 ID、EPUB 章节序号或 PDF 页码区间读取原文内容，供精读分析与核对引用。 |
| `rs_search_knowledge` | 跨藏书文献、全文、批注卡片、闪念待办、速记板、思维导图与收藏图表执行全域检索。 |
| `rs_import_url` | 抓取网页文章链接，提取清洗后的 Markdown 正文并存入藏书文献。 |
| `rs_save_card_or_note` | 将精读批注、摘录卡片、灵感闪念/阅读待办或整理好的 Markdown 文档写入本地知识库。 |
| `rs_upsert_mindmap` | 创建或更新结构化思维导图节点树，支持关联文献与自动分组外框。 |

完整工具参数定义见 [`src/host/tools.ts`](src/host/tools.ts)，随包伴读技能说明见 [`assets/readingspace-companion.md`](assets/readingspace-companion.md)。

</details>

---

## 开发与构建

### 目录结构

- [`src/core/`](src/core/)：数据模型、本地独立知识库存储引擎（`~/.dsh/readingspace`）、EPUB 解析、可视化图表清洗器、三语演示种子与单元测试（含 i18n 零漂移门禁）。
- [`src/i18n/`](src/i18n/) 与 [`locale/`](locale/)：零外部依赖的 `zh-CN` / `en` / `ja` 强类型国际化内核、前后端同构词典、结构化错误码与宿主插件元数据。
- [`src/host/`](src/host/)：Cordis 宿主生命周期（[`src/index.ts`](src/index.ts)）、同源 RPC 与二进制/SSE 路由、DSH 原生模型运行时、多平台网页提取器、微信读书/Obsidian/滴答同步服务、Edge/云端 TTS（含中/英/日神经音色）与 `rs_*` 工具注册。
- [`src/client/`](src/client/)：React 工作台与伴读侧栏界面、Markdown/EPUB/PDF 三引擎阅读器、三态批注与闪卡、速记板、思维导图画布、可视化图表库与 DSH 对话集成组件。

### 本地验证与安装

环境要求：`pnpm` 及支持 `--experimental-strip-types` 的 Node.js（`>= 20`，推荐 `>= 22.6`）：

```bash
pnpm install
pnpm run typecheck
pnpm test
pnpm run build
```

构建完成后，一键打包并安装至本机 DSH `desktop` 与 `web` profiles：

```bash
pnpm run install:dsh
# 仅安装单个 profile：node scripts/install-local.mjs desktop
# 从本机 profiles 卸载：node scripts/install-local.mjs --uninstall
```

---

## 反馈与许可

- **问题反馈**：欢迎在 [GitHub Issues](https://github.com/Awaker-OTE/readingspace-dsh/issues) 提交建议或缺陷报告（建议附上插件版本、操作系统、DSH Desktop/Web 运行端、复现路径及脱敏截图；也可直接在 DSH 对话请 AI 协助整理复现草稿）。
- **开源许可**：[ReadingSpace Source-Available License](LICENSE) · © 2026 AwakerOTE
