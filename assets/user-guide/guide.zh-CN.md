# ReadingSpace DSH 操作手册

适用随本手册安装的 ReadingSpace 版本。按任务找入口，依照箭头顺序操作。配图使用隔离演示资料，涉及模拟服务的条目有注明。在 DSH 可按功能名索取原图。

## 在 DSH 提问与反馈

### 开关 DSH 对话集成
[rs-help-keywords]: # "DSH 对话集成 | 关闭对话简写 | 关闭 /rs | 隐藏回答操作面板 | 关闭 AI 工具 | 模型工具开关 | 可视化回复设置 | 自动弹开侧边栏 | 自动打开快捷台 | 自动保存历史对话图表 | 可视化 token | token消耗 | 费多少token"

「设置与连接」→「AI 模型与提示词」→「DSH 对话集成」→ 切换所需开关或「可视化回复与图表」选项 → 返回对话核对。

四项基础开关与「自动保存历史对话图表」默认开启，可视化回复默认「按需生成」并展示在「对话回答末端」，切换后自动保存。

| 开关 / 选项 | 作用与关闭效果 |
| --- | --- |
| 识别对话简写 | 关闭后 `RS`、`#rs` 和自定义简写按普通文字处理。 |
| 显示 `/rs` 指令 | 关闭后 DSH 原生命令菜单隐藏 `/rs`。 |
| 显示回答内操作面板 | 关闭后隐藏当前及历史操作卡片。`/rs` 提供可用的文字提示词，模型可用获准的查询工具给文字结果。 |
| 允许 AI 调用 ReadingSpace 工具 | 关闭后接下来的模型步骤停用书库 `rs_*` 工具。用户可在已开启的面板或工作台手动操作。 |
| 可视化回复生成 | 可选「关闭 / 按需生成 / 每轮必带」；触发绘图时每张图表预计额外消耗约 600～2,500 输出 Tokens（未画图轮次仅占约 950 输入 Tokens 且多命中缓存），设为「关闭」时停用 `rs_show_widget` 且额外消耗为 0。 |
| 主展示位置与自动弹出 | 支持「对话回答末端 / ReadingSpace 回答面板内 / 右侧栏『可视画布』Tab / 顶栏『RS 快捷台』」即时切换，并可独立开关新图表自动弹开右侧边栏、自动打开快捷台及历史图表显隐。 |
| 自动保存历史对话图表 | 默认开启，生成即归档至「可视画布 → 全部历史」且切换对话不丢失；点旁侧「查看全部历史图表」可直达核对，关闭后仅当前会话内存展示、不自动落盘。 |

[![DSH 对话集成开关与可视化回复配置](images/chat-integration-settings.png)](images/chat-integration-settings.png)
[![关闭回答内操作面板后在 /rs 选文字提示词](images/chat-integration-prompts-only.png)](images/chat-integration-prompts-only.png)

### 查看与切换对话可视化回复
[rs-help-keywords]: # "可视化回复 | 可视画布 | 对话图表 | 图表卡片 | 侧栏查看 | 右侧栏可视画布 | 右侧栏可视化图表 | 定位对话 | 放大图表 | 导出图表 | 导出SVG | 删除对话图表 | rs_show_widget"

在 DSH 对话提问概念拆解、流程架构或方案对比 → 在回答末尾查看「可视化回复」图表卡片 → 点「收藏图表」「侧栏查看」「放大」「导出」「加入速记」或「删除」。

右侧栏「可视画布」Tab → 切换「当前对话」「全部历史」或「收藏图表库」→ 点「定位对话」跳回对应会话，在放大预览顶栏可直接切换收藏，点「删除」写入本地墓碑且重开对话不回弹。

配图使用本地模拟模型调用 `rs_show_widget` 生成演示图表。

[![对话回答末尾的可视化回复卡片](images/visual-reply-inline.png)](images/visual-reply-inline.png)
[![在右侧栏独立「可视画布」Tab 对照查看](images/visual-charts-sidebar.png)](images/visual-charts-sidebar.png)

### 收起或展开回答里的 ReadingSpace 卡片
[rs-help-keywords]: # "收起操作卡片 | 展开操作卡片 | 折叠回答面板 | 单条卡片 | 收起对话面板"

回答末尾 → 卡片标题栏「收起」→ 需要时点「展开」→ 接着填写或查看结果。每张卡片单独控制。

[![收起后保留本条卡片的标题和展开按钮](images/chat-integration-collapsed.png)](images/chat-integration-collapsed.png)

### 对话提示词目录
[rs-help-keywords]: # "提示词目录 | 提示词 | 对话示例 | 可复制指令 | 示例指令 | 编辑提示词 | 启用提示词 | 恢复默认提示词"

「设置与连接」→「AI 模型与提示词」→「对话提示词目录」→ 勾选「启用」或编辑条目 →「保存对话提示词」。

可新增、删除或复制条目。恢复默认提示词会保留自定义条目，点击保存后生效。

回答里的「ReadingSpace 操作」→「提示词」→ 选一条已启用的提示词 → 核对输入框 → 发送。

[![在设置中启用、编辑或复制对话提示词](images/chat-prompt-settings.png)](images/chat-prompt-settings.png)
[![展开回答里的提示词目录](images/chat-operation-prompts.png)](images/chat-operation-prompts.png)

也可按任务复制下表指令 → 替换示例书名或关键词 → 发到 DSH。

| 任务 | 可复制指令 |
| --- | --- |
| 打开 PDF 导入面板 | 请在回答末尾打开 ReadingSpace 的 PDF 导入面板，我来选择 PDF、确认书名和标签再导入。 |
| 勾选摘录加入速记 | 请打开 ReadingSpace 最近一批摘录的勾选面板，显示原句和出处，我来选哪些加入速记。 |
| 设置阅读提醒 | 请打开 ReadingSpace 阅读提醒面板。15 分钟后提醒我读《填入书名》第二章，有多册就让我在面板选。 |
| 查藏书文献 | 请在 ReadingSpace 查找标题含「填入关键词」的文献，列出标题和阅读状态。 |
| 查操作步骤 | ReadingSpace 怎么导入本地 PDF？请给步骤和原图。 |
| 待阅读与复习汇总 | 请用 ReadingSpace 查看待读文献和到期闪卡，汇总待处理数量。先列最多三本待读文献，有到期闪卡时指引我打开「摘录卡片 → 生词与术语本」。 |
| 整理反馈 | 请把我刚才描述的 ReadingSpace 问题整理成复现记录，包含操作路径、实际结果和预期结果。 |

[![在 DSH 查到 ReadingSpace 对话提示词目录](images/chat-prompt-directory.png)](images/chat-prompt-directory.png)

### 用 /rs 打开操作清单
[rs-help-keywords]: # "/rs | rs 命令 | 斜杠菜单 | 对话命令 | 打开操作清单 | 默认操作清单"

DSH 输入框键入 `/rs` →「ReadingSpace」→「打开操作清单」→ 发送 → 在回答末尾选一项操作。

也可直接选一条已启用的提示词 → 核对输入框 → 发送。

[![从 DSH 原生命令菜单选择打开操作清单](images/chat-shortcut-command.png)](images/chat-shortcut-command.png)

### 使用与修改对话简写
[rs-help-keywords]: # "对话简写 | 对话别名 | #rs | 自定义简写 | 恢复默认简写"

单独发送 `RS`、`rs` 或 `#rs` → 在回答末尾的「ReadingSpace 操作」点选功能。可直接发送 `#rs 导入 PDF` 打开单项表单。

发送简写需要当前会话有可用模型。

「设置与连接」→「外观与导航」→「对话简写」→ 每行编辑一个简写 →「保存对话简写」。可先点「恢复默认简写」再保存。

[![发送 RS 后在回答末尾选择操作，使用本地模拟模型](images/chat-shortcut-menu.png)](images/chat-shortcut-menu.png)
[![在外观与导航中修改或恢复对话简写](images/chat-shortcut-aliases.png)](images/chat-shortcut-aliases.png)

### 问 DSH 怎么操作
[rs-help-keywords]: # "操作手册 | 用户指南 | 怎么用 | 问DSH | 操作问答 | rs_help | readingspace companion"

打开 DSH 对话 → 输入「ReadingSpace 怎么导入本地 PDF？」→ 按答复中的界面路径操作。

需要启用 ReadingSpace 工具和可用模型。也可以指定「请查 ReadingSpace 操作手册」。配图用本地模拟模型调用真实手册工具。

[![DSH 对话返回手册步骤](images/ask-dsh.png)](images/ask-dsh.png)

### 用 DSH 整理问题记录
[rs-help-keywords]: # "反馈 | 问题记录 | 报错 | 操作失败 | 复现 | bug"

在 DSH 描述操作路径和实际结果 → 请它整理一条 ReadingSpace 问题记录 → 补上版本、运行端、截图或报错。

[![使用本地模拟模型演示的问题记录草稿](images/report.png)](images/report.png)

## 工作台与主页

### 打开工作台和伴读侧栏
[rs-help-keywords]: # "工作台 | 全屏 | 右侧伴读 | 侧栏 | sidebar | 阅读空间"

DSH →「ReadingSpace」→ 点击工作台顶栏「切换右侧伴读侧栏」→ 边看资料边对话。再点击同处可切回全屏。

[![工作台导航和主页](images/workbench.png)](images/workbench.png)
[![伴读侧栏与 DSH 对话](images/companion.png)](images/companion.png)

### 移动工作台和使用悬浮窗
[rs-help-keywords]: # "浮窗 | 迷你Dock | 四角胶囊 | 窗口拖拽 | 最大化 | 缩放"

在阅读器划词 →「快解」→ 拖动小窗标题移动，或拖边角调整尺寸 → 折叠后从托盘重新打开。

悬浮小钟从主页番茄时钟打开。拖动或双击工作台顶栏空白处移动或最大化宿主窗口，为桌面端操作。

[![会话中打开的速记板、音频队列、悬浮小钟和快捷台](images/mini-window.png)](images/mini-window.png)
[![窄窗口下浮窗分行，小钟有独立空间](images/mini-window-narrow.png)](images/mini-window-narrow.png)
[![阅读器中的速查小窗](images/quick-ai.png)](images/quick-ai.png)

### 使用 RS 快捷台
[rs-help-keywords]: # "RS快捷台 | 聊天页快捷入口 | 悬浮小钟 | 对话快捷台 | 快捷台速记板 | 快捷台可视画布 | 快捷台可视化图表 | 钉住快捷台"

DSH 对话顶栏 →「RS 快捷台」→ 切换「快捷工具 / 速记板 / 可视画布」三页签，直接操作番茄时钟、快速闪念、速记板或当前对话图表 → 点「钉住」保持展开不随点击外部收起。

[![对话顶栏的三页签 RS 快捷台](images/quick-hub.png)](images/quick-hub.png)
[![RS 快捷台切换到可视画布并钉住常驻](images/visual-charts-quick-hub.png)](images/visual-charts-quick-hub.png)

### 从快捷台停靠工具与使用常驻停靠角
[rs-help-keywords]: # "停靠角 | 常驻停靠角 | 快捷台停靠 | 停靠速记板 | 停靠可视画布 | 停靠快捷工具 | 四角切换 | 浮窗停靠"

DSH 对话顶栏 →「RS 快捷台」→ 选定「快捷工具 / 速记板 / 可视画布」任一页签后点右上「停靠」移入屏幕角落独立小窗；或直接点击角落常驻「停靠角」→ 一键唤起 7 类停靠模块并切换四角方位。

可在「设置与连接 → 外观与导航」设置关闭全部小浮窗后是否继续常驻显示「停靠角」胶囊。

[![RS 快捷台停靠入口与常驻停靠角模块菜单](images/quick-hub-dock-corner.png)](images/quick-hub-dock-corner.png)

### 定制主页小组件
[rs-help-keywords]: # "编辑小组件 | 小组件库 | 主页布局 | 小组件大小 | 恢复默认"

「主页概览」→「编辑小组件」→ 拖动排序、切换 S / M / L 或打开「小组件库」→「完成」。

[![主页小组件编辑](images/widgets.png)](images/widgets.png)

### 开启番茄时钟和查看专注记录
[rs-help-keywords]: # "番茄时钟 | 专注 | 小憩 | 长休 | 专注记录板 | pomodoro"

「主页概览」→「番茄时钟」→ 选专注、小憩或长休 → 开始 → 到「番茄专注记录板」看本次记录。

需要汇总时，从记录板导出 Markdown。

[![番茄时钟和专注记录](images/pomodoro.png)](images/pomodoro.png)

回答里的「全部功能」→「番茄时钟」→ 开始或暂停。到「专注记录」查看已完成的时段。

[![在回答里启动或暂停番茄时钟](images/chat-catalog-focus.png)](images/chat-catalog-focus.png)

### 设置阅读目标、打卡与热力图
[rs-help-keywords]: # "阅读目标 | 今日阅读 | 打卡 | 热力图 | 阅读与思考律动 | 重置阅读统计 | 重置统计 | 清空打卡"

「主页概览」→「今日阅读目标与打卡」→ 设置每日目标 →「今日阅读打卡」。再次点击可撤销。

「阅读与思考律动」→ 查看日期和活动量 → 按需切换配色。

「全域检索」→「重置阅读统计」→「确认重置统计」→ 清空独立空间的每日时长、打卡与活跃天数（可选同时清空番茄专注历史记录）。

[![阅读目标与打卡结果](images/goals.png)](images/goals.png)

回答里的「全部功能」→「阅读目标与打卡」→ 调整目标或完成今日打卡。

[![在回答里查看目标与打卡结果](images/chat-catalog-goals.png)](images/chat-catalog-goals.png)

### 重温每日卡片
[rs-help-keywords]: # "每日漫步 | 卡片重温 | 随机摘录 | 追加感悟"

「主页概览」→「每日漫步 · 卡片重温」→ 随机换一张 → 按需回原文、补感悟或加入对话。

[![每日漫步中的摘录操作](images/daily-card.png)](images/daily-card.png)

## 导入与管理藏书文献

### 导入本地文件
[rs-help-keywords]: # "导入本地 | 导入PDF | 导入EPUB | 导入Markdown | 上传文件 | TXT | HTML | import file | import a local PDF"

「藏书文献」→「导入 PDF / EPUB / MD」→ 选择文件 → 在书架打开新文献。

[![导入后从书架打开样本文献](images/import-local.png)](images/import-local.png)

回答里的「全部功能」→「导入本地文件」→ 选文件 →「导入文件」→「打开阅读器」。

[![从回答选择本地文稿并确认已入库](images/chat-catalog-local.png)](images/chat-catalog-local.png)

### 抓取网页或用剪贴板入库
[rs-help-keywords]: # "网址抓取精读 | 网页入库 | 网页剪藏 | 微信公众号 | 小红书 | 剪贴板入库 | import url"

「藏书文献」→「网址抓取精读」→ 粘贴链接或含链接的小红书分享文本 → 抓取并打开正文。

网页需登录时，复制已打开的正文 →「粘贴正文入库」→ 核对标题 →「保存并进入阅读器」。

[![网址抓取与剪贴板入口](images/import-web.png)](images/import-web.png)
[![抓取后核对网页正文](images/import-web-result.png)](images/import-web-result.png)
[![用剪贴板保存的示例正文](images/clipboard.png)](images/clipboard.png)

回答里的「全部功能」→「网页入库」→ 填链接 →「抓取并入库」→ 核对新文献。

[![在回答里抓取网页并打开新文献](images/chat-catalog-web.png)](images/chat-catalog-web.png)

### 导入微信读书导出的笔记
[rs-help-keywords]: # "微信读书文本 | 微信读书笔记 | 读书笔记文件 | 划线导出 | 粘贴笔记 | WeRead text"

「藏书文献」→「导入与新建」→「微信读书导入」→「粘贴 / 上传文件」→ 粘贴笔记或上传文件 →「一键导入藏书与摘录卡片」。

[![微信读书文本导入预览](images/weread-text.png)](images/weread-text.png)

回答里的「全部功能」→「导入微信读书笔记」→ 进入文本导入页。

### 扫码连接微信读书
[rs-help-keywords]: # "微信读书扫码 | 扫码登录 | 微信读书登录 | WeRead login | 登录过期"

「藏书文献」→「导入与新建」→「微信读书导入」→「扫码登录同步」→「获取微信扫码二维码」→ 用微信扫码 → 确认书架可见。

点「连接器设置」可直达生态连接器统一管理授权与续期。登录过期时可先点「检测续期」，仅凭据彻底失效时再重新扫码。配图展示入口，真实账号扫码待现场核对。

[![微信读书扫码入口](images/weread-login.png)](images/weread-login.png)

回答里的「全部功能」→「微信读书扫码与同步」→ 进入扫码登录和同步页。

### 增量同步或覆盖重拉微信读书
[rs-help-keywords]: # "微信读书 | 微信读书增量同步 | 同步微信读书 | 微信读书划线 | 增量同步 | 全量覆盖 | 覆盖重拉 | 书架同步 | 恢复已删 | WeRead sync"

「藏书文献」→「导入与新建」→「微信读书导入」→「扫码登录同步」→ 勾选目标书目（可选）→ 点「增量同步」（「增量同步全部」或「增量同步所选」）→ 查进度和失败项。

「覆盖重拉」按所选书目或全书架重取远端笔记（含划线、涂鸦模式书页快照与个人想法），保护本地手写与已修订批注；在本地手动删除过的远端划线默认不再回流，勾选「同时恢复本地曾手动删除的远端划线、涂鸦与想法」后可重新拉回。

[![模拟书架上的按勾选范围增量同步](images/weread-sync.png)](images/weread-sync.png)
[![模拟书架上的覆盖重拉确认与恢复已删选项](images/weread-cover.png)](images/weread-cover.png)

### 停止微信读书同步并继续剩余书目
[rs-help-keywords]: # "停止微信读书同步 | 停止同步 | 取消同步 | 继续同步 | 断点续跑 | 上次同步时间 | 同步已中断 | 已停止同步"

「藏书文献」→「导入与新建」→「微信读书导入」→ 同步时点「停止同步」→ 等待「已停止同步」→ 核对最近一次同步的时间、状态、完成数量和失败详情。

正在写入的书目会先安全收尾。下次打开面板时仍可查看记录，点「继续同步剩余书目」只处理尚未成功的书。若已开启定时同步，后续仍按原设置执行。服务端冷却时按页面提示等待。配图使用隔离书架和模拟接口。

[![停止当前批次后查看同步时间和已完成书目](images/weread-stop.png)](images/weread-stop.png)
[![继续剩余书目后的完成状态](images/weread-resume.png)](images/weread-resume.png)

### 处理微信读书远端删除与防风控提醒
[rs-help-keywords]: # "微信读书远端删除 | 远端删除策略 | 远端删除 | 远端已删 | 微信读书删除同步 | 删除划线同步 | 防封号 | 防风控 | 防封号与防限流安全提醒 | 已知晓风险继续操作 | WeRead remote delete"

「藏书文献」→「导入与新建」→「微信读书导入」→「同步策略与标签」→ 在「远端删除策略」选「每次询问确认（默认）」「保留卡片并标 #远端已删」或「自动同步删除」→ 远端删减划线或涂鸦后执行同步 → 在待确认条点「同步从本地删除」或「保留并标 #远端已删」。

增量与覆盖重拉均使用当前策略。只有取齐划线和想法后才对账。含本地手写批注、自定义标签、本地样式、思维导图、待办或闪卡关联的卡片会自动保留并打上 `#远端已删`。短时间内高频手动拉取或大批量覆盖重拉时，面板展示本地请求量提醒。服务端拒绝请求时，面板显示冷却截止时间，到期后可手动检测。配图使用模拟接口核对交互。

[![远端删除待确认条与高频请求防风控提醒](images/weread-remote-delete-guard.png)](images/weread-remote-delete-guard.png)

### 同步和查看微信读书涂鸦笔记
[rs-help-keywords]: # "微信读书涂鸦 | 涂鸦模式 | 手写笔记 | 涂鸦图片 | 书页涂鸦 | 查看原图 | 涂鸦快照 | WeRead doodle"

「藏书文献」→「导入与新建」→「微信读书导入」→「扫码登录同步」→「增量同步」→「摘录卡片」→ 选「微信读书导入」或 `#涂鸦笔记` → 点击卡片图片查看原图，或点正文旁的「展开原文」。

支持微信读书客户端涂鸦模式产生的书页手写快照（含插图页与跨页手写），自动缓存至 DSH 独立库并嵌入对应文献正文；原图预览窗点「定位原文」可直达阅读器。配图使用模拟接口与独立演示书页快照。

[![同步入库的微信读书涂鸦手写卡片](images/weread-doodle-cards.png)](images/weread-doodle-cards.png)
[![放大查看涂鸦书页原图并可一键定位原文](images/weread-doodle-lightbox.png)](images/weread-doodle-lightbox.png)

### 新建书稿
[rs-help-keywords]: # "新建书稿 | 手动建文献 | 自建书稿 | 写文章"

「藏书文献」→「新建书稿」→ 填标题和正文 →「保存并进入阅读器」。

[![填写自建书稿](images/manuscript.png)](images/manuscript.png)

回答里的「全部功能」→「新建书稿」→ 填书名和正文 →「保存书稿」→ 查看入库结果。

[![在回答里新建并保存 Markdown 书稿](images/chat-catalog-manuscript.png)](images/chat-catalog-manuscript.png)

### 筛选和批量管理藏书文献
[rs-help-keywords]: # "书架筛选 | 藏书搜索 | 批量管理藏书文献 | 批量管理藏书 | 批量标签 | 阅读状态 | 书架整理 | 批量删除文献 | 含涂鸦文献 | 已建导图文献"

「藏书文献」→ 用阅读状态、来源、标签或关键词筛选，点「筛选」展开格式、分类与特征 →「批量管理」→ 勾选文献 → 改状态、标签或移除。

批量移除前看清勾选范围。移除限 DSH 独立空间。

[![书架筛选和批量操作](images/archive-batch.png)](images/archive-batch.png)

回答里的「全部功能」→「修改阅读状态」或「管理文献标签」→ 搜索并选择文献 → 保存变更。点「批量管理藏书文献」进入书架批量模式。

[![从回答找到指定书并修改阅读状态](images/chat-catalog-book-status.png)](images/chat-catalog-book-status.png)

### 切换藏书卡片版式、列表视图与阅读状态
[rs-help-keywords]: # "经典进度柱卡 | 卡片视图 | 列表视图 | 现代画廊卡 | 经典卡片 | 纵向进度柱 | 书架排序 | 保鲜度 | 切换阅读状态 | 恢复远端状态 | 文献详情"

「藏书文献」→ 顶栏选排序维度与「升序 / 降序」→ 切换「卡片 / 列表」或「画廊 / 经典」→ 点击文献上的阅读状态胶囊直切「待读 / 在读 / 已读完」，或点「详情」查看路径、时间与微信读书双轨状态。

再点一次同一列表表头可翻转顺序。「仅显示图标」模式下，悬停表头可查看排序维度。微信读书书目手动改状态后，可在状态面板或详情面板点「恢复远端状态」重新跟随微信读书。

[![藏书文献经典纵向进度柱卡片](images/archive-classic-cards.png)](images/archive-classic-cards.png)
[![藏书文献列表的完整列与阅读新鲜度](images/archive-list-view.png)](images/archive-list-view.png)

## 沉浸阅读与批注

### 搜索与按分类折叠切换阅读文献
[rs-help-keywords]: # "切换文献 | 搜索书名 | 文献分类折叠 | 最近阅读 | 微信读书分组 | 剪藏文献分组 | 阅读器下拉搜索"

「沉浸阅读」（或「摘录卡片」书籍筛选框、「思维导图」文献提炼面板）→ 点击文献选择器 → 输入关键词实时检索，或折叠/展开「最近阅读 / 微信读书 / 本地导入 / 剪藏文献」分类文件夹 → 点击目标文献即刻切换。

[![阅读器顶栏带实时搜索与分类折叠的文献选择器](images/reader-archive-picker.png)](images/reader-archive-picker.png)

### 阅读 Markdown 和网页剪藏
[rs-help-keywords]: # "Markdown排版 | MD阅读 | 沉浸阅读 | 目录 | 阅读进度 | 双栏 | 字号 | 纸张底色"

在「藏书文献」打开一篇文献 →「目录」跳到章节 →「排版」调整字号、行距、版心、字体或纸张。重新打开可继续阅读。

[![Markdown 阅读排版面板](images/markdown.png)](images/markdown.png)

### 阅读 EPUB 与双语对照
[rs-help-keywords]: # "EPUB | 电子书章节 | 双语对照 | 双语精读 | 双语翻译 | 章节翻译"

打开 EPUB →「目录」→ 选章节。需要翻译时 →「双语对照」→ 在段落下方看译文。

双语对照需要可用模型，适用于 Markdown 和 EPUB。

[![EPUB 章节内容与目录](images/epub.png)](images/epub.png)
[![本地模拟模型生成的段落译文](images/bilingual.png)](images/bilingual.png)

### 阅读 PDF
[rs-help-keywords]: # "PDF阅读 | PDF缩放 | PDF页码 | PDF大纲 | PDF书签 | 扫描版PDF"

在「藏书文献」打开 PDF → 通过页码或大纲跳转 → 调整缩放。带文字层的页面可以直接选中文字。

[![PDF 阅读器和页面缩放](images/pdf.png)](images/pdf.png)

回答里的「全部功能」→「定位 PDF 页码」→ 选择对应 PDF → 填页码 →「打开指定页」。

[![在回答里选择 PDF 和目标页码](images/chat-catalog-pdf.png)](images/chat-catalog-pdf.png)

### 添加高亮、下划线和波浪线
[rs-help-keywords]: # "作者原句 | 选中文字 | 划线 | 三态标注 | 高亮 | 下划线 | 波浪线 | annotation"

阅读器选中文字 → 点「高亮」「下划」或「波浪」→ 在原文或页边批注确认。

[![原文三种标注和对应批注](images/highlight.png)](images/highlight.png)

### 开启划词入导图连续摘录模式
[rs-help-keywords]: # "划词入导图 | 连续划词 | 自动入导图 | 连划入图 | 按目录自动入导图 | 按章节入导图 | 跟随选中卡片 | 合并入卡片 | MarginNote"

「沉浸阅读」→ 顶栏点「划词入导图」（右侧「规则」可选目标导图、切换「跟随选中卡 / 按目录章节 / 归入根节点」与「新增子卡片 / 合并入卡片」及默认线型颜色）→ 右上角自动展开思维导图悬浮窗，在正文中划选松手即自动高亮并同步写入导图卡片，同时保留浮动工具栏可顺手点「快解 / 词典」或改色。

[![开启划词入导图并展开规则面板与导图悬浮窗](images/reader-auto-excerpt-mind.png)](images/reader-auto-excerpt-mind.png)

### 编辑标注与页边批注
[rs-help-keywords]: # "修改划线 | 标注改色 | 切换线型 | 页边批注 | 边注 | 反向定位批注 | 点击划线定位批注 | 回到原文 | 批注解释"

点击阅读正文中的已有标注 → 自动展开右侧页边批注栏、滚动定位并高亮闪烁对应批注卡片，同时可在浮动工具栏改色、换线型或补充批注。点击页边批注原句可反向跳回正文段落。

[![点击正文标注双向定位页边批注卡片](images/margins.png)](images/margins.png)

### 框选 PDF 图表或公式
[rs-help-keywords]: # "框选图表 | 公式截图 | PDF区域摘录 | PDF图表 | 图片摘录 | 框选PDF"

PDF 阅读器 →「框选图表/公式」→ 拖出区域 → 选标注样式 → 在批注查图片和页码。

[![框选区域保存成图片摘录](images/pdf-region.png)](images/pdf-region.png)

### 导出当前文献的读书笔记
[rs-help-keywords]: # "导出读书笔记 | 本篇笔记 | 笔记导出 | 阅读器导出 | Markdown笔记"

打开文献 → 打开页边批注 →「导出本篇批注笔记」→ 打开下载的 Markdown。

[![本篇批注与读书笔记导出入口](images/reader-export.png)](images/reader-export.png)

回答里的「全部功能」→「导出读书笔记」→ 选择文献 →「导出 Markdown 笔记」。

### 配置划词工具栏
[rs-help-keywords]: # "划词设置 | 按钮显隐 | 排列行数 | 划词栏 | 工具栏换行"

选中文字 → 划词工具栏末尾「设置」→ 选排列行数和可见按钮 → 再次划词检查。

[![划词工具栏设置](images/selection-settings.png)](images/selection-settings.png)

## AI 速查、卡片与闪卡

### 划词快解、快译和追问
[rs-help-keywords]: # "快解 | 快译 | AI速查 | 划词翻译 | 极速直查 | 全库关联 | 速查追问"

选中词或句子 →「快解」或「快译」→ 选「极速直查」或「全库关联」→ 查看解释并追问。

钉住浮窗后，划选新内容可联动查询。示范回答使用本地模拟模型。

[![选区解释和继续追问](images/quick-ai.png)](images/quick-ai.png)

### 在线查词和保存结果
[rs-help-keywords]: # "查词 | 词典 | 有道 | Bing | AI语境词典 | 发音 | 生词本 | 保存速查结果"

选中术语 →「词典」→ 切换有道、Bing 或 AI → 查看释义、发音 → 按需存入生词本。

快解结果也可存为批注卡、剪藏文献，或加入导图和速记板。

[![词典中的演示词条和发音操作](images/dictionary.png)](images/dictionary.png)

回答里的「全部功能」→「在线查词」→ 选本地资料、有道或 Bing → 输入词语 →「查找」。

演示词 `evidence` 已核对 Bing 释义。有道本次未返回可展示的释义，待复测。

[![在回答里从本地词库查释义](images/chat-catalog-dictionary.png)](images/chat-catalog-dictionary.png)

### 找回和编辑摘录卡
[rs-help-keywords]: # "摘录卡片 | 卡片筛选 | 卡片标签 | 批注编辑 | 回到出处 | 摘录定位 | 卡片回跳"

「摘录卡片」→ 按标签、样式或关键词筛选，点「筛选」查看语义色、来源、形态与时间范围 → 找到目标卡 → 编辑批注或点击来源回原文。

「今日新增」按本机时区从当天零点计算。微信读书卡片优先采用远端划线或涂鸦的创建时间。

[![摘录筛选、来源与单卡操作](images/cards.png)](images/cards.png)

回答里的「全部功能」→「查找摘录」→ 搜标题或原句 → 打开出处、编辑摘录、加入速记或加入闪卡。

[![按关键词从回答里查找摘录并处理](images/chat-catalog-excerpts.png)](images/chat-catalog-excerpts.png)

### 切换摘录卡片或列表并展开原文
[rs-help-keywords]: # "摘录列表 | 卡片和列表 | 书名换行 | 展开原文 | 更多操作 | 摘录排版"

「摘录卡片」→ 点工具栏的「卡片」或「列表」→ 核对书名、章节和内容完整可达。长摘录点「展开原文」，涂鸦点书页放大，导图、闪卡、详情等操作可在「更多」找到。

伴读栏空间有限时，常用操作也可在「更多」中打开。默认视图可在「设置与连接 → 阅读与卡片」切换。

[![全屏摘录列表](images/cards-list.png)](images/cards-list.png)
[![伴读窄栏中的摘录列表](images/cards-list-narrow.png)](images/cards-list-narrow.png)
[![在阅读与卡片设置中切换默认摘录视图](images/highlight-layout-settings.png)](images/highlight-layout-settings.png)

### 切换摘录卡片网格与瀑布流版式
[rs-help-keywords]: # "瀑布流 | 摘录瀑布流 | 网格版式 | 卡片留白 | 多列紧凑卡片 | masonry"

「摘录卡片」→ 切换至「卡片」视图 → 点击工具栏「网格 / 瀑布流」→ 核对长短不一的摘录卡片按多列紧凑错落排布、自动消除同行纵向留白。

卡片 `#标签` 默认清爽收纳在单卡底部「更多 → 标签」，也可在「设置与连接 → 阅读与卡片」开启角落常驻显示标签。

[![摘录卡片多列紧凑瀑布流排布](images/cards-masonry.png)](images/cards-masonry.png)

### 为批注、卡片、速记和导图节点添加图片
[rs-help-keywords]: # "添加图片 | 批注加图 | 卡片附图 | 粘贴截图 | 速记板加图 | 闪念附图 | 导图节点图片 | 查看大图"

在页边批注、摘录卡片、闪念待办、速记板或思维导图节点 → 点「附图 / 添加图片 / 图片」，或在输入框内按 Ctrl / ⌘ + V 直接粘贴剪贴板截图 → 点击圆角缩略图放大查看高清原图。

添加图片限 DSH 独立空间，媒体文件按内容哈希自动去重并随全库 `.zip` 备份完整打包。

[![在摘录卡片与批注中添加和预览图片附件](images/card-note-image-attach.png)](images/card-note-image-attach.png)

### 按原书章节位置排序卡片与查看详情
[rs-help-keywords]: # "原书章节位置 | 按章节排序 | 卡片排序 | 划线时间排序 | 批注数量排序 | 显示卡片时间 | 显示时间 | 卡片详情 | 恢复远端样式 | 章节顺序"

「摘录卡片」→ 在书籍下拉框选定某一本书（或从藏书文献点「本书卡片」）→ 自动切换为「排序：原书章节位置」升序排列 → 点「显示时间」开关卡片时间戳，或点单卡「更多」→「详情」查看章节偏移、同步状态与「恢复远端样式」。

切回「全部书籍与文章」时自动恢复全库默认排序偏好（可在筛选栏或「设置与连接 → 阅读与卡片」同步修改）。

[![单书自动按原书章节位置升序排列并展开卡片定位与同步档案](images/cards-book-order.png)](images/cards-book-order.png)

### 从摘录详情定位关联闪卡
[rs-help-keywords]: # "查看闪卡 | 定位关联闪卡 | 从摘录跳到闪卡 | 查看对应词条"

「摘录卡片」→ 在已加入闪卡的摘录上点「更多」→「详情」→「查看闪卡」→ 在「生词与术语本」核对自动展开并高亮的对应词条。

[![从摘录详情打开的关联闪卡已展开，并定位到对应词条](images/cards-linked-flashcard.png)](images/cards-linked-flashcard.png)

### 修订微信读书批注并对照原版想法
[rs-help-keywords]: # "编辑想法 | 微信读书想法 | 本地已修订 | 原版对照 | 恢复原版 | 删除单条批注 | 远端已删标识 | WeRead thought edit"

「摘录卡片」（或阅读器「页边批注」）→ 在批注右侧点「编辑」或「删除」→ 修改保存微信读书想法后显示「本地已修订」→ 点「原版对照」查看「微信读书原版想法」或点「恢复原版」。

同一条划线上的每条微信读书想法可单独修订、对照、恢复或删除。本地修订与删除记录在增量同步及覆盖重拉后继续生效。同步选择保留的远端已删卡片会显示「远端已删」标识。

[![修订微信读书想法后展开原版对照与远端已删标识](images/highlight-thought-compare.png)](images/highlight-thought-compare.png)

### 批量整理或导出摘录
[rs-help-keywords]: # "批量摘录 | 批量改色 | 批量改样式 | 批量删除卡片 | 导出摘录 | 导出Markdown | 摘录批量管理"

「摘录卡片」→「批量管理」→ 勾选卡片 → 增删标签、改色、换样式、批量加入速记或导出 Markdown。

删除前看清勾选范围。清理限 DSH 独立空间。

[![卡片批量管理与导出](images/cards-batch.png)](images/cards-batch.png)

### 新建词汇卡或摘录闪卡
[rs-help-keywords]: # "生词与术语本 | 创建闪卡 | 新建闪卡 | 摘录问答卡 | 加入闪卡 | SRS"

从查词结果存生词本、在摘录卡点「加入闪卡」，或进入「生词与术语本 (闪卡自测)」→「新建闪卡」→ 填写问答 →「保存闪卡」。

[![生词本中新建问答卡](images/flash-create.png)](images/flash-create.png)

### 复习到期闪卡
[rs-help-keywords]: # "今日待复习 | 闪卡自测 | 看词想义 | 语境猜词 | 听音辨词 | 复习间隔 | SRS复习"

「生词与术语本 (闪卡自测)」→「今日待复习」→「开启闪卡自测」→ 翻面 → 评定「强化」「巩固」或「掌握」。

可切换看词、猜词、听音。Space 翻面，1 / 2 / 3 评定，R 重听，← / → 切卡。

[![翻面后的闪卡和熟练度选项](images/flash-review.png)](images/flash-review.png)

回答里的「全部功能」→「复习到期闪卡」→「翻看答案」→ 选择掌握程度 → 下一张。

[![在回答里翻看闪卡并评分](images/chat-catalog-flashcards.png)](images/chat-catalog-flashcards.png)

## 闪念、待办与速记板

### 记录闪念和阅读待办
[rs-help-keywords]: # "闪念 | 阅读待办 | 新建待办 | 优先级 | 重复周期 | 关联文献 | 快速记录"

「闪念速记」→ 选「灵感闪念」或「阅读待办」→ 填写并保存。待办可加优先级、提醒、重复和关联文献。

也可在主页或「RS 快捷台」记录，按 Ctrl / ⌘ + Enter 快速保存。

[![阅读待办的提醒和关联选项](images/todo.png)](images/todo.png)

回答里的「全部功能」→「记闪念」或「新建待办」→ 填写并保存。也可点「查看闪念」筛选已有条目。

[![在回答中保存闪念](images/chat-catalog-note.png)](images/chat-catalog-note.png)

### 处理待办提醒和导出日历
[rs-help-keywords]: # "待办提醒 | 到期提醒 | 延后15分钟 | 日历导出 | ics | 完成待办"

待办到期 → 打开提醒 → 标记完成、延后或打开关联文献。需要带到日历时 → 导出单条 ICS。

[![待办的到期或日历操作](images/todo-reminder.png)](images/todo-reminder.png)

回答里的「全部功能」→「查看阅读待办」→「标记完成」。勾选「显示已完成」可恢复待办。

[![在回答中筛选、完成和恢复待办](images/chat-catalog-todo.png)](images/chat-catalog-todo.png)

### 收集、排序与合并速记
[rs-help-keywords]: # "速记板 | 加入速记 | 闪记 | 暂存 | 合并速记 | 速记排序 | 置顶速记 | 收集摘录"

选区、卡片、导图或闪念 →「加入速记」（或紧凑栏「速记」）→ 在速记板置顶、调整顺序或选多条合并。

条目较多时，在速记列表内滚动。

[![速记板列表滚动与排序动作](images/synapse.png)](images/synapse.png)

回答里的「全部功能」→「加入速记」→ 填速记内容并提交。点「打开速记板」可继续整理。

### 速记转闪念、待办或带入对话
[rs-help-keywords]: # "转闪念 | 转待办 | 速记互转 | 速记组装 | 带入对话 | 保留原速记"

「速记板」→ 勾选条目 →「转闪念」或「转待办」→ 选择是否保留原速记 → 在闪念或待办列表核对。

要继续讨论 → 对速记点「填入」，或勾选多条组装填入 DSH。

[![速记转存确认与组装入口](images/synapse-convert.png)](images/synapse-convert.png)

## 思维导图

### 查找和批量管理导图
[rs-help-keywords]: # "全部导图 | 导图预览 | 脑图网格 | 思维导图批量管理 | 本书导图 | 批量删除导图"

「思维导图」→「全部导图」，或「藏书文献」→「思维导图」页签 → 筛选 → 打开导图或进入批量管理。

[![导图预览与批量管理入口](images/mind-gallery.png)](images/mind-gallery.png)

回答里的「全部功能」→「查找导图」→ 输入名称或节点 →「打开导图节点」。

### 编辑导图节点和布局
[rs-help-keywords]: # "导图画布 | 画布样式 | 结构化大纲 | 自由主题 | 关联箭头 | 归纳外框 | 卡片风格 | 导图布局 | 已绑摘录 | 撤销"

打开导图 → 添加或编辑节点 → 点击顶栏「画布样式」切换 5 款节点样式、布局方向与连线曲率 → 点击节点右上角纯图标角标可在原文浮窗中定位已绑定摘录。

Ctrl / ⌘ + Z 撤销。阅读器划词「加入导图」后，已打开的思维导图浮窗与主画布会即刻同步渲染新节点。

[![导图画布及节点操作](images/mind-edit.png)](images/mind-edit.png)

### 单击导图节点使用浮动快查与编辑工具栏
[rs-help-keywords]: # "导图节点工具栏 | 点击节点菜单 | 节点快解 | 节点快译 | 节点查词 | 节点朗读 | 节点上传图片"

「思维导图」→ 单击选中任意导图节点卡片 → 在节点旁浮现的双排工具栏执行快解、快译、词典、句法、速记、引用、朗读，或新增子级/同级、编辑备注、上传或 Ctrl / ⌘ + V 粘贴节点图片、设置节点颜色、切换归纳外框与跨空间流转。

点击工具栏末尾设置图标可按需自定义各按钮显隐。

[![单击选中导图节点浮现双排快捷与快查工具栏](images/mind-node-toolbar.png)](images/mind-node-toolbar.png)

### 从文献提炼导图
[rs-help-keywords]: # "AI从文献提炼导图 | 全书提炼 | 高亮提炼 | 提炼范围 | 导图颗粒度 | EPUB多章节"

「思维导图」→「AI 从文献提炼导图」→ 选文献、范围和颗粒度 → 新建导图或并入当前导图。

需要可用模型。配图中的生成结果使用本地模拟模型。

[![从文献提炼的范围和输出设置](images/mind-derive.png)](images/mind-derive.png)
[![从阅读摘录生成的示例导图](images/mind-derive-result.png)](images/mind-derive-result.png)

回答里的「全部功能」→「从文本生成导图」→ 填名称与正文 →「生成并保存导图」。也可点「新建空白导图」。

[![在回答里用输入文本生成并保存导图](images/chat-catalog-mind.png)](images/chat-catalog-mind.png)

### 推演分支、回写回复和导出
[rs-help-keywords]: # "推演分支 | AI结构回写 | 并入导图 | 并入当前导图 | Mermaid | 导图导出 | 高清PNG | SVG | Markdown大纲"

选中节点 →「推演分支」→ 在 DSH 对话完成讨论 → 回答底栏「RS」→「并入导图」，或在导图中「AI 结构回写」粘贴 Mermaid / 大纲 →「应用到导图画布」。

需要带走结果 → 从导图导出菜单选 SVG、PNG 或 Markdown。

[![结构回写与导图导出操作](images/mind-writeback.png)](images/mind-writeback.png)

### 在对话中三模式授权写回思维导图与撤回覆盖
[rs-help-keywords]: # "导图授权写回 | 三模式写回 | 免复制写回导图 | 追加到指定节点 | 覆盖整张导图 | 撤回本次覆盖 | 另存为新导图 | rs_propose_mindmap"

「思维导图」→「发给 AI 协同推演」（或在任意含导图/大纲的 AI 回答底栏点「RS」→「导图授权写回」）→ 在授权写回面板切换「追加到指定节点 / 覆盖整张导图 / 另存为新导图」→「确认授权写回」直接落盘刷新画布。

选「覆盖整张导图」时系统自动留存原导图完整快照，写回后可随时点击面板上的「撤回本次覆盖」一键无损恢复。

[![思维导图三模式授权写回面板与节点树选择](images/chat-mindmap-writeback-auth.png)](images/chat-mindmap-writeback-auth.png)

### 跨空间定点流转内容、图片与图表到指定导图节点
[rs-help-keywords]: # "定点入导图 | 跨空间流转 | 流转到空间 | 指定导图节点 | 图表入导图 | 对话图片入导图 | 定点流转图文"

在阅读/对话划词工具栏、摘录卡片、页边批注、闪念待办、速记板、可视画布图表或对话回答底栏「RS」菜单 → 点「流转 / 定点入导图 / 入导图 / 定点流转图文」→ 在流转窗口搜索点选目标思维导图的具体父节点（或切换至文献批注、闪念待办、速记板、独立卡片、可视画布）→ 确认投递。

可视化图表与对话气泡配图会自动生成高清媒体快照一并挂载至目标节点或卡片。

[![跨空间定点流转与思维导图节点树搜索点选面板](images/cross-space-transfer-modal.png)](images/cross-space-transfer-modal.png)

## 可视画布

### 收藏与管理可视画布图表库
[rs-help-keywords]: # "可视画布 | 可视化图表 | 收藏图表 | 取消收藏图表 | 可视画布图表库 | 可视化图表库 | 收藏图表库 | 全部历史图表 | 清理未收藏历史 | 图表标签 | 批量删除图表 | 图表批量加入速记 | 导出图表文件 | AI 笔记整理分类"

对话、快捷台、侧栏或全屏工作台图表卡片顶栏 → 点「收藏图表」（再次点击「已收藏」可取消星标）→ 打开「可视画布」切换「当前对话 / 全部历史 / 收藏图表库」核对。

在「全部历史」或「收藏图表库」按关键词、图表类型（含「AI 笔记整理」专属分类）或 `#标签` 筛选 → 开启「多选」可执行「批量收藏」「批量加入速记」「批量删除」，在「全部历史」可点「清理未收藏历史」一键清空临时图解并保留全部星标藏品。

「当前对话」仅显示当前会话的图表。对话图表可用「定位对话」回到对应轮次，由书籍整理生成的「笔记看板」可直接点「整理长文」或「打开原书」双向深链直达。删除记录随备份保存，恢复较早的备份后仍隐藏本机已经删除的图表。配图中的对话图表由本地模拟模型生成。

[![工作台可视画布空间与收藏图表库](images/visual-charts-library.png)](images/visual-charts-library.png)
[![可视画布全部历史归档与一键清理未收藏历史](images/visual-charts-history.png)](images/visual-charts-history.png)

### 用 AI 笔记整理生成笔记看板与整理长文
[rs-help-keywords]: # "整理笔记 | AI 笔记整理 | 整理长文 | 笔记看板 | 双视图整理 | 涂鸦补全 | 噪音清理 | 保存确认卡 | 书籍整理笔记 | 摘录批量整理 | 识图补全 | readingspace-note-organizer | rs_get_note_organize_bundle | rs_propose_note_organization | rs_apply_note_organization"

在「藏书文献」书籍卡片/列表底栏点「整理」（或「更多 → 整理笔记」切换 4 套整理模式）、沉浸阅读顶栏点「整理笔记」、或在「摘录卡片」批量栏/单卡更多菜单点「整理笔记 / 识图补全」→ 自动切至 DSH 对话框并填入整理指令 → 发送后由 AI 调用 `rs_get_note_organize_bundle` 与 `rs_propose_note_organization` 生成交互式保存确认卡 → 审阅「笔记看板」「整理长文」「卡片治理」「待办与导图」四页签并勾选确认项 → 点「确认并保存」完成原子保存。

保存后将在「藏书文献」原书上点亮「整理长文」与「笔记看板」双入口（整理长文挂载于 `.reading-space/essence-notes/` 不重复占书架卡片），在阅读器查看整理长文可一键点「返回原书」或「笔记看板」，在「可视画布」筛「AI 笔记整理」可一键跳回「整理长文」或「打开原书」。勾选删除噪音卡片时会同步记录本地删除墓碑防止微信读书增量同步回弹，且严格仅作用于 DSH 独立知识库，绝不触碰外部 `.obsidian` 仓库。全库 `.zip` 备份自动随库打包并还原整理长文。

注：保存确认卡与整理示例图使用隔离演示资料与模拟整理响应生成。

[![藏书文献卡片与列表已生成整理长文与笔记看板快捷入口](images/note-organizer-entry-shelf.png)](images/note-organizer-entry-shelf.png)
[![DSH 对话末尾的分栏预审与一键原子保存确认卡](images/note-organizer-confirm-card.png)](images/note-organizer-confirm-card.png)
[![沉浸阅读器查看挂载原书的整理长文、顶栏整理菜单与双向深链](images/note-organizer-essence-reader.png)](images/note-organizer-essence-reader.png)
[![可视画布中按 AI 笔记整理分类检视笔记看板与双向深链](images/note-organizer-visual-essence.png)](images/note-organizer-visual-essence.png)

### 导入外部 SVG 或 HTML 图表
[rs-help-keywords]: # "导入图表 | 导入SVG | 导入HTML | 上传SVG图表 | 粘贴HTML图表 | 手动导入图表 | 外部图表入库"

工作台或右侧栏「可视画布」顶栏 → 点「导入图表」→ 选择本地 `.svg` / `.html` 文件或粘贴源码，核对沙盒实时预览并填写标题、分类与 `#标签` → 点「保存至收藏库」在「收藏图表库」查看带「手动导入」标识的卡片。

图表保存在 DSH 独立空间。预览在独立沙盒中显示内联 SVG、HTML 和 CSS，阻止导入内容运行脚本或加载外部资源。HTML 导出也使用沙盒，SVG 导出使用矢量图像模式。

[![导入外部 SVG 或 HTML 图表并实时沙盒预览](images/visual-charts-import.png)](images/visual-charts-import.png)

## 音频朗读

### 朗读选区和管理播放队列
[rs-help-keywords]: # "语音朗读 | 听书 | 迷你播放器 | 音频队列 | 连续播放 | 队列调序 | 暂停播放"

划选句段 →「朗读」→「音频朗读」或主页「迷你播放器」→ 打开待播队列 → 调序、暂停或开关连续播放。

单词发音和音色试听播完即停。

[![音频播放器与待播队列](images/audio-queue.png)](images/audio-queue.png)

回答里的「全部功能」→「朗读文字」→ 填正文 →「开始朗读」。点「音频播放队列」查看当前播放。

### 选择语音和恢复连接
[rs-help-keywords]: # "Edge TTS | 云端语音 | 系统语音 | 音色试听 | 语音重连 | Azure | 硅基流动 | 百炼"

「设置与连接」→「Edge TTS 与语音」→ 选「系统本地语音」「Edge TTS 语音」或「云端语音 API」→ 选音色并试听。

配图核对配置入口。Edge 语音需保持语音服务标签页开启。云端语音需填写授权信息。

[![语音引擎与试听配置](images/voice.png)](images/voice.png)

## DSH 对话联动

本节使用本地模拟模型和独立演示资料，界面与提交结果为实拍。

### 查找回答里的全部功能
[rs-help-keywords]: # "全部功能 | 操作清单搜索 | 展开功能目录 | 更多功能 | 正文面板"

发送 `RS` → 回答末尾「全部功能」→ 选分类或输入关键词 → 点击操作 → 核对表单或目标页面。

搜索「微信读书续期」可打开生态连接器对应设置。「历史图表」打开可视画布的历史页，「导入 SVG」打开外部图表导入窗口。

[![回答内可搜索的 ReadingSpace 功能目录](images/chat-catalog-overview.png)](images/chat-catalog-overview.png)
[![按关键词找到外部 SVG 图表导入入口](images/chat-catalog-search.png)](images/chat-catalog-search.png)

### 把本会话的回答保存为摘录卡
[rs-help-keywords]: # "处理本会话回答 | 上一条回答 | 保存为摘录卡 | 引用这条回答 | 正文保存摘录"

先完成一次对话 → 发送 `RS` →「全部功能」→「处理本会话回答」→ 选回答 →「保存为摘录卡」→ 核对文字 →「保存摘录」。

同处也可保存完整回答、加入速记、生成导图、朗读或引用。

[![选择上一条回答并预览要保存的摘录](images/chat-catalog-reply.png)](images/chat-catalog-reply.png)

### 从 DSH 回答导入 PDF
[rs-help-keywords]: # "回答里导入PDF | 导入附件 | 对话导入 | PDF附件 | 导入面板 | 选择PDF文件"

「ReadingSpace 操作」→「导入 PDF」→ 选择当轮附件或本地文件 → 核对书名和标签 →「导入到 ReadingSpace」→「在阅读器中打开」。

也可以请 DSH「打开 ReadingSpace 的 PDF 导入面板」。只发文件名、路径或 `@` 引用时，请点「选择 PDF 文件」。单个文件支持 128 MiB 以内。重复文件可打开库中原条目。

[![从默认操作清单选本轮 PDF 附件并确认入库信息](images/chat-operation-import.png)](images/chat-operation-import.png)
[![未随消息附文件时，在回答末尾选择本地 PDF](images/chat-action-picker.png)](images/chat-action-picker.png)
[![选中 PDF 后，在回答末尾确认书名与标签](images/chat-action-import.png)](images/chat-action-import.png)

### 在 DSH 回答里勾选摘录加入速记
[rs-help-keywords]: # "回答勾选摘录 | 对话摘录 | 摘录加入速记 | 摘录加入速记板 | 对话速记板 | 选择摘录"

「ReadingSpace 操作」→「最近摘录」→ 核对原句和出处 → 勾选 →「加入速记」→「打开速记板」。

也可以请 DSH 按书名、章节或关键词查摘录。条数以面板为准。

[![在默认操作清单里勾选最近摘录](images/chat-operation-excerpts.png)](images/chat-operation-excerpts.png)
[![在 DSH 回答中勾选要加入速记的摘录](images/chat-action-excerpts.png)](images/chat-action-excerpts.png)

### 在回答里定位摘录原文并生成导图
[rs-help-keywords]: # "摘录定位原文 | 摘录生成导图 | 对话多选生成导图 | 勾选摘录 | 打开导图"

「ReadingSpace 操作」→「最近摘录」→ 点单条「定位原文」→ 在阅读浮窗核对原句。勾选所需摘录 →「生成导图」→「打开导图」→ 核对文献、章节和摘录来源。

[![从回答中的摘录定位到阅读浮窗](images/chat-excerpt-origin.png)](images/chat-excerpt-origin.png)
[![将两条选中摘录生成导图](images/chat-action-mindmap.png)](images/chat-action-mindmap.png)

### 在 DSH 回答里设置阅读提醒
[rs-help-keywords]: # "对话阅读提醒 | 回答设置提醒 | 语句创建待办 | 修改阅读提醒 | 文献提醒"

「ReadingSpace 操作」→「阅读提醒」→ 搜索并选择关联文献 → 填写内容、时间和重复周期 →「保存阅读提醒」→「查看阅读待办」。

也可以在 DSH 直接给出书名和时间。改时间用「修改提醒」。到期提示在运行中的 DSH 显示。

[![在默认操作清单里搜索文献并填写阅读提醒](images/chat-operation-reminder.png)](images/chat-operation-reminder.png)
[![在 DSH 回答中设置关联文献和提醒时间](images/chat-action-reminder.png)](images/chat-action-reminder.png)

### 收起对话中的划词工具栏
[rs-help-keywords]: # "收起划词工具栏 | 点击输入框关闭工具栏 | 对话划词 | Escape"

在 DSH 回答中选中文字 → 确认显示 ReadingSpace 划词工具栏 → 点击消息输入框、点工具栏外或按 Esc → 工具栏收起。点击工具栏内的批注输入可继续编辑。

[![在 DSH 回答中选中文字后显示划词工具栏](images/chat-selection-toolbar.png)](images/chat-selection-toolbar.png)

### 在回答里查藏书文献
[rs-help-keywords]: # "查藏书文献 | 查藏书 | 回答查书 | 对话查文献 | 搜索藏书"

「ReadingSpace 操作」→「查藏书文献」→ 输入书名或关键词 →「查找」→ 核对阅读状态 →「打开阅读器」。

[![在回答末尾搜索真实藏书文献并打开阅读器](images/chat-operation-library.png)](images/chat-operation-library.png)

### 在回答里继续阅读
[rs-help-keywords]: # "继续阅读 | 上次阅读位置 | 接着读 | 阅读进度"

「ReadingSpace 操作」→「继续阅读」→ 核对文献和保存位置 →「回到上次位置」。

[![从回答末尾回到已保存的页码或阅读进度](images/chat-operation-resume.png)](images/chat-operation-resume.png)

### 在回答里查手册原图
[rs-help-keywords]: # "查手册 | 手册原图 | 查询操作步骤 | 对话操作帮助"

「ReadingSpace 操作」→「查手册」→ 输入功能名 →「查找」→ 查看步骤 → 点击图片打开原图。

[![在回答末尾查看手册步骤和截图](images/chat-operation-guide.png)](images/chat-operation-guide.png)

### 打开本条回答的原文或处理回答
[rs-help-keywords]: # "打开原文 | 原文页码 | 仅存回答 | 剪藏本条 | 生成导图 | 回答生成脑图 | 朗读回答"

请 ReadingSpace 读取一本 PDF 的指定页 → 在回答末尾核对书名和页码 →「打开原文」。

有回答内容时，可点「仅存回答」「加入速记」「生成导图」或「朗读回答」。配图使用本地模拟模型调用真实阅读工具。

[![在阅读答复下定位原文、仅存回答、生成导图或朗读回答](images/chat-operation-reply.png)](images/chat-operation-reply.png)

### 在对话中引用藏书文献、卡片或导图
[rs-help-keywords]: # "@引用 | 对话引用 | 引用摘录 | 引用藏书文献 | 引用藏书 | 引用导图 | 引用脑图 | DSH输入框"

DSH 输入框 → 输入 `@` 与关键词 → 选文献、摘录或导图节点 → 确认出现引用标签 → 补上问题。

[![对话输入框中的 ReadingSpace 引用](images/chat-reference.png)](images/chat-reference.png)

### 剪藏选区、问答或对话导出
[rs-help-keywords]: # "RS菜单 | 收录 | 剪藏 | 会话剪藏 | 对话导出 | 多轮精选 | 剪藏问答 | 仅存回答 | 剪藏对话 | 选段 | 对话划词"

只存选区 → 在对话划选 →「剪藏」→ 到书架查看。

存一轮 → 回答底栏「RS」菜单 →「剪藏问答」或「仅存回答」。

存多轮 → 回答底栏「RS」菜单 →「对话导出」→ 勾选轮次并填写标题 →「合并保存并精读」。

[![模拟对话中的对话导出入口](images/chat-clip.png)](images/chat-clip.png)
[![剪藏后在阅读器核对原问答](images/chat-clip-result.png)](images/chat-clip-result.png)

### 让伴读技能查资料并回写
[rs-help-keywords]: # "伴读技能 | 智能体工具 | rs_search_knowledge | rs_read_document | rs_save_card_or_note | rs_upsert_mindmap | AI读书助手"

在 DSH 请 `readingspace-companion` 查资料 → 核对返回的文献和出处 → 按需让 DSH 写到摘录、闪念、待办或导图。

[![在对话中结合知识库资料](images/chat-reference.png)](images/chat-reference.png)

## 搜索、存储和备份

### 全域检索与跳回来源
[rs-help-keywords]: # "全域搜索 | 全域检索 | 搜索正文 | 搜索导图节点 | 搜索脑图节点 | EPUB正文搜索 | 知识库搜索"

「全域检索」→ 输入关键词 →「全域搜索」→ 打开命中的文献、摘录、闪念或导图节点。

[![全域检索匹配条目和打开入口](images/search.png)](images/search.png)

回答里的「全部功能」→「全域检索」→ 输入关键词 → 从结果回到文献、摘录、闪念或导图节点。

[![从回答里搜索并打开所在条目](images/chat-catalog-global.png)](images/chat-catalog-global.png)

### 查看独立库位置和导出备份
[rs-help-keywords]: # "存储与备份 | 独立空间目录 | 全库备份 | 导出ZIP | 轻量数据快照 | 备份原件 | JSON备份"

「设置与连接」→「存储与备份」→ 核对独立库目录 → 导出完整 ZIP 或轻量 JSON。

带书籍原件时选 ZIP。JSON 保存结构化数据。

[![存储位置、ZIP 和 JSON 备份入口](images/backup.png)](images/backup.png)

回答里的「全部功能」→「导出全库备份」→「下载全库 ZIP」→ 查看下载记录。

[![在回答里生成并下载 ZIP 备份](images/chat-catalog-backup.png)](images/chat-catalog-backup.png)

### 合并导入或覆盖恢复
[rs-help-keywords]: # "导入全库备份 | 全量覆盖恢复 | 合并导入 | 恢复知识库 | 恢复资料库 | 导入ZIP | 恢复备份"

「设置与连接」→「存储与备份」→ 在「导入全库备份」选 ZIP / JSON → 选恢复方式 →「执行备份导入」→ 核对文献与卡片。

「全量覆盖恢复」替换当前库。执行前先导出当前库的备份。

[![导入备份与恢复方式](images/restore.png)](images/restore.png)

回答里的「全部功能」→「从备份恢复」→ 在恢复面板选择文件与模式 → 确认后执行。

### 查看阅读、同步和备份状态提示
[rs-help-keywords]: # "状态提示 | 今日待复习 | 同步暂停提示 | 同步中断提示 | 备份完成提示 | 关闭提示"

工作台、伴读或 DSH 对话显示状态提示 → 点「开始复习」「查看并恢复」或「查看藏书」→ 核对相应的闪卡、同步面板或藏书列表。关闭按钮可收起提示。同一事件只提示一次。

每次阅读提醒到达设定时间时提示一次，日程随后推进到下一周期。

[![完成备份恢复后查看数量并打开藏书](images/status-notice.png)](images/status-notice.png)

## 设置与连接

### 切换皮肤、主题和按钮样式
[rs-help-keywords]: # "书斋原典 | 流光星舱 | 灵动羽台 | 外观主题 | 明暗模式 | Emoji | Lucide | 仅显示图标 | 图标加文字 | 仅显示文字 | 默认视图"

「设置与连接」→「外观与导航」→ 选界面皮肤、主题色盘和明暗模式 → 选 Lucide / Emoji、按钮显示方式及藏书文献默认视图与卡片版式。

[![独立皮肤、主题色盘和按钮显示设置](images/appearance.png)](images/appearance.png)

### 切换界面语言（中 / 英 / 日三语与跟随系统）
[rs-help-keywords]: # "界面语言 | 中英日 | 三语 | 切换语言 | 英文界面 | 日文界面 | 跟随系统 | English | 日本語 | i18n | locale"

「设置与连接」→「外观与导航」→ 在「界面语言」分段按钮点选「跟随系统」「中文」「English」或「日本語」；也可直接点击工作台顶栏右侧的皮肤与色盘快捷按钮，在弹出面板底部「界面语言」栏随时切换 → 全工作台、伴读侧栏、迷你浮窗、操作面板与默认 AI 提示词即时热切换，无需重启或刷新页面。选择「跟随系统」时自动跟随 DSH 宿主或系统语言（非中/英/日系统默认回退英文）。

[![设置页界面语言切换（跟随系统 / 中文 / English / 日本語）](images/appearance-language.png)](images/appearance-language.png)

[![工作台顶栏皮肤与色盘快捷面板底部切换界面语言](images/workbench-language-popover.png)](images/workbench-language-popover.png)

### 自定义藏书阅读状态颜色与图标
[rs-help-keywords]: # "阅读状态颜色 | 阅读状态图标 | 在读颜色 | 待读颜色 | 已读颜色 | 自定义阅读状态 | 恢复默认状态样式"

「设置与连接」→「外观与导航」→ 在「阅读状态标签配色与图标定制」分别为在读、待读、已读点选主题色与图标 → 切回「藏书文献」核对卡片右上角与列表中的状态胶囊实时生效。点「恢复默认状态样式」可一键还原蓝/橙/绿默认配色。

[![自定义在读、待读、已读状态颜色与图标](images/reading-status-custom.png)](images/reading-status-custom.png)

### 调整导航及标注色板
[rs-help-keywords]: # "导航定制 | 显示或隐藏空间顺序 | 导航排序 | 标注色板 | 自定义标注颜色 | 保存色板 | 默认排序设置"

导航旁的定制入口 → 勾选空间并调序。色板、默认排序与卡片时间戳开关在「设置与连接」→「阅读与卡片」→ 调整颜色或默认排序偏好 →「保存色板」。

[![导航显隐和调序](images/navigation.png)](images/navigation.png)
[![阅读与卡片色板](images/palette.png)](images/palette.png)

### 配置 AI 模型和提示词
[rs-help-keywords]: # "AI模型与提示词 | 统一使用总默认模型 | 按子功能独立分配 | 在线模型 | 提示词模板 | 速查模板 | 批注解释模型"

「设置与连接」→「AI 模型与提示词」→ 选统一默认模型或按子功能分配 → 编辑提示词或速查微模板 → 保存后试查。

思维导图提炼可独立选模型。

[![模型分配和提示词入口](images/ai-model.png)](images/ai-model.png)

### 配置 AI 笔记整理、标注符号库与 AI 引导定制
[rs-help-keywords]: # "AI 笔记整理设置 | 标注符号库 | 符号参考示例 | 电子书通用示例 | 纸书手写通用示例 | 学术文献精读示例 | 边栏标记 | 正文标记 | 整理模式 | 纸书拍照整理 | 纸质书拍照 | 书页拉平 | Skill 模板 | 恢复默认示例 | 让 AI 帮我定制 | AI 优化配置 | 配置预览确认卡 | rs_propose_note_organizer_config | rs_update_note_organizer_config | 本地 OCR | Tesseract | 安装辅助提示词 | 总览看板 | 图解卡片 | 康奈尔双栏 | 脉络自测"

「设置与连接」→「AI 模型与提示词」→ 滚动至「AI 笔记整理」→ 可直接点选 3 套通用参考示例（电子书通用示例 4 项［默认］ / 纸书手写通用示例 6 项 / 学术文献精读示例 6 项，自定义配置仅保存在本机数据中）、5 套整理模式（标准分栏整理 / 清洗与补全 / 主题重构 / 一页速览 / 纸书拍照整理，兼容电子书/微信读书涂鸦与纸质书实拍双模式）及 4 套笔记看板版式（总览看板 / 图解卡片 / 康奈尔双栏 / 脉络自测）→ 所有更改即时保存并动态刷新 `readingspace-note-organizer` 技能，无需重启 DSH 即可生效。

若不想手动填表，点顶部「让 AI 帮我定制」或「AI 优化当前配置」→ 在 DSH 对话回答 AI 的 2~3 个阅读习惯问题 → 审阅回答末尾生成的「AI 笔记整理配置预览与确认卡」→ 点「确认应用并立即生效」（或在对话中用文字明确确认由 AI 调用 `rs_update_note_organizer_config` 直接写回设置）。

需要精细定制时，展开底部 3 个高级折叠区：自定义标注符号列表（含清晰字段标签与常用判读范围快捷选择、支持增删改排序与恢复默认示例）、整理模式与 Skill 提示词模板（含「纸书拍照整理」模板，支持纯像素曲面拉平、原像素局部证据与左书页打点对照双视角看板，并支持动态变量一键插入与实时 Skill 预览）、以及跨平台识图与本地 OCR 环境自检（支持多模态视觉直读、本机 `tesseract` + `chi_sim` 离线预提取、可选纸书纯像素拉平脚本 `scan-book-page` / `READINGSPACE_SCAN_SCRIPT` 自动探测与纯文本无损降级，Windows / macOS 与 Desktop / Web 全端通用）。

注：AI 配置预览确认卡配图使用模拟模型演示生成。

[![设置页 AI 笔记整理极简总览、AI 定制入口、3 套参考示例、5 套整理模式与 4 套笔记看板版式](images/note-organizer-settings.png)](images/note-organizer-settings.png)
[![展开高级编辑区查看带完整字段标签的标注符号编辑与 5 套整理模式模板](images/note-organizer-modes.png)](images/note-organizer-modes.png)
[![对话中由 AI 提问定制并生成一键生效的 AI 笔记整理配置确认卡](images/note-organizer-config-card.png)](images/note-organizer-config-card.png)

### 在生态连接器管理微信读书账号与续期
[rs-help-keywords]: # "生态连接器微信读书 | 检测并续期连接 | 微信读书续期 | 扫码换绑 | 清除Cookie | 退出微信读书 | 远端删除默认策略 | WeRead connector"

「设置与连接」→「生态连接器」→「连接微信读书」→ 查看连接状态或点「检测并续期连接」→ 按需扫码换绑、粘贴 Cookie、配置定时同步与远端删除默认策略，或点「退出并清除 Cookie」。

退出会清除本地 Cookie，并保留已入库的书籍、划线、涂鸦与批注。换绑后同一本书按账号保存。覆盖恢复备份保留本机登录态。微信读书返回限流或访问受限时，冷却时间内暂停自动同步与手动检测，到期后可点「立即尝试恢复同步」。

[![在生态连接器统一管理微信读书连接、续期与同步策略](images/weread-connector.png)](images/weread-connector.png)

[![服务端限流后暂停连接并显示可重新检测的时间](images/weread-connector-cooldown.png)](images/weread-connector-cooldown.png)

### 连接 Obsidian 库并同步卡片
[rs-help-keywords]: # "Obsidian | 直接挂载 | 独立库同步 | 方式A | 方式B | 双向合并 | 清理导入卡片 | 导入Obsidian卡片"

「设置与连接」→「生态连接器」→ 开启 Obsidian → 选择含 `.obsidian` 的目录 → 选直接挂载或独立库同步。

独立库同步 → 选导入、导出或双向合并 → 核对数量。「清理导入」只处理 DSH 独立库里的副本。

[![Obsidian 两种连接方式](images/obsidian.png)](images/obsidian.png)

### 从浏览器扩展或 MarginNote 4 接收摘录
[rs-help-keywords]: # "本地接收服务 | 浏览器扩展 | MarginNote | 接收剪藏 | 桥接 | bridge | 接收摘录包"

「设置与连接」→「生态连接器」→ 开启本地接收服务 → 把地址与 Token 填入发送端 → 推送演示文献或摘录 → 在 DSH 书架与卡片核对。

发送端需能访问该地址。MarginNote 4 的推送从已安装的发送端发起。

[![浏览器和 MarginNote 共用的本地接收入口，Token 已遮挡](images/bridge.png)](images/bridge.png)

### 同步滴答清单或 TickTick
[rs-help-keywords]: # "滴答清单 | TickTick | 滴答同步 | 待办同步 | 拉取完成状态 | OpenAPI Access Token"

「设置与连接」→「生态连接器」→ 启用滴答清单 / TickTick → 选版本，填 Token →「拉取我的清单列表」→ 选目标并保存。

在阅读待办手动同步或启用自动推送。需要回传时，使用「立即拉取滴答完成状态」。配图仅核对设置入口。

[![滴答连接、清单与同步选项](images/ticktick.png)](images/ticktick.png)

### 查看版本及联系入口
[rs-help-keywords]: # "关于与联系 | 插件版本 | 支持入口 | 联系方式 | 查看版本 | 爱发电 | 打赏 | 支持作者 | 许可协议"

「设置与连接」→「关于与联系」→ 查看版本、许可协议，或打开反馈、社媒与支持作者入口。

[![关于与联系页面](images/about.png)](images/about.png)
