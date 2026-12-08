/**
 * zh-CN Host services, Vault store, TTS presets, Seed showcase, Tools & Config defaults.
 * Authoritative copy source — `en/host.ts` and `ja/host.ts` must match this exact schema.
 */
export const host = {
  index: {
    preStepShowMenu:
      '本轮回答末尾会显示 ReadingSpace 的操作清单。请用一句话引导用户在清单里点击操作，无需调用工具。',
    preStepPanelsDisabled:
      'ReadingSpace 回答内操作面板已关闭。请用一句话提示用户可在「DSH 对话集成」重新开启，或在工作台手动操作。',
    preStepToolsDisabled:
      '用户使用了 ReadingSpace 对话简写，当前已关闭 AI 调用 ReadingSpace 工具。请提示用户可手动操作，勿用其他工具绕过此设置。',
    preStepAliasUsed: '用户使用了 ReadingSpace 对话简写。',
  },

  rawRoutes: {
    obsidianMountBackupForbidden:
      '当前处于外部 Obsidian 挂载模式，请先切回 DSH 独立空间再导入备份',
    backupTooLarge: '备份文件超过 512 MB 上限',
    backupEmptyFile: '上传的备份文件为空',
  },

  edgeCompanion: {
    pageTitle: 'ReadingSpace · Edge TTS 语音服务',
    statusWaiting: '等待点击激活语音授权',
    heading: 'ReadingSpace · Edge TTS 语音服务',
    browserHintPrefix: '保持此 Microsoft Edge 标签页在后台打开（可最小化窗口），DeepSeek Harness 即可直接调用本机 Edge TTS 原版 ',
    browserHintVoices: '晓晓 / 云希 / Nanami Online (Natural)',
    browserHintSuffix: ' 语音，免配置密钥、歌词逐句同步。',
    warningPrefix: '重要提醒：使用语音朗读期间，',
    warningStrong: '请尽量不要关闭 Microsoft Edge 浏览器及当前标签页',
    warningSuffix: '（可将窗口最小化到后台运行）。一旦关闭浏览器或此标签页，语音服务将立即断开，需回到 DeepSeek Harness 重新点击连接。',
    activateBtn: '点击激活 Edge TTS 语音',
    stopBtn: '停止当前朗读',
    liveInitial: '点击上方按钮完成一次浏览器语音授权后，即可切回 DeepSeek Harness 开始音频朗读。',
    voiceDetecting: '正在检测当前浏览器内置 Edge TTS 音色…',
    loopbackOnly: '仅限本机 127.0.0.1 安全回环通信',
    nonEdgeHintPrefix: '提示：检测到当前浏览器不是 ',
    nonEdgeHintMid: '。建议复制本页地址在 Microsoft Edge 中打开，以启用微软原版 ',
    nonEdgeHintSuffix: ' 晓晓 / 云希 / Nanami Edge TTS 音色。',
    voicesReadyNatural: '已就绪 {naturalCount} 款微软 Edge TTS 音色（共 {totalCount} 款中英日音色）',
    voicesDetectedSystem: '已检测到 {totalCount} 款系统语音',
    speakingPrefix: '正在播报',
    speakingVoiceWrap: '（{voice}）',
    speakingColon: '：',
    openQuote: '“',
    closeQuote: '”',
    unsupportedSpeech: '当前浏览器不支持 speechSynthesis',
    pausedWaiting: '已暂停朗读，等待下一句播报指令…',
    warmupText: 'Edge 语音已连接',
    statusConnectedEdge: '已连接 · Microsoft Edge TTS 在线',
    statusConnectedBrowser: '已连接 · 当前浏览器语音服务在线',
    activateBtnActive: '已激活 Edge TTS（请保持此标签页开启）',
    liveReady:
      'Edge TTS 语音服务已就绪！现在切回 DeepSeek Harness 点击「朗读」或「试听音色」，将直接通过此页面清晰播报。',
    beforeUnloadPrompt: '关闭此页面将断开 ReadingSpace 的 Edge TTS 语音服务，确定关闭吗？',
    openedMessage:
      '已在 Microsoft Edge 打开语音服务页，请在页面中点击一次「激活 Edge TTS 语音」即可畅听晓晓/云希/Nanami 音色',
    openFailedMessage:
      '未能自动打开 Microsoft Edge（请确认已安装 Edge，或点击「复制服务地址」粘贴至 Edge 打开）',
    notActiveError: '本机 Edge TTS 语音服务尚未连接或未点击激活',
  },

  epub: {
    invalidMissingContainer: '无效的 EPUB 文件：缺少 META-INF/container.xml',
    invalidMissingOpfPath: '无效的 EPUB 文件：未找到 OPF rootfile 路径',
    invalidMissingOpfFile: '无效的 EPUB 文件：未找到 {path}',
    chapterFallback: '第 {n} 章',
    sectionFallback: '章节 {n}',
    untitledBook: '未命名 EPUB 书籍',
    emptyChapter: '空章节',
    noChaptersHtml: '本书暂无可显示章节',
  },

  seed: {
    book1Title: '深度阅读的方法论：从划线收集到结构化创造',
    book1Author: 'ReadingSpace 研习指南',
    book1NotePath: 'Library/Books/深度阅读的方法论：从划线收集到结构化创造.md',
    book1Summary:
      '探讨为什么大多数人的收藏夹最终沦为数字坟墓，以及如何用卡片化批注、导图重组与智能体追问完成真正的知识内化。',
    book1Tag1: '阅读方法',
    book1Tag2: '卡片笔记',
    book1Tag3: '深度学习',
    book1Body: `# 深度阅读的方法论：从划线收集到结构化创造

## 第一章：为什么划线不等于理解？

许多读者在阅读长文或专著时习惯密集划线，却很少在合上书页后用自己的语言重述作者的推导链条。被动的高亮只是制造了“我已经掌握”的认知幻觉。

真正的深度阅读必须经历三个跃迁：
1. **捕捉（Capture）**：精准定位触动思考的原句，区分核心命题（高亮）、关键论据（下划线）与存疑观点（波浪线）。
2. **对话（Dialogue）**：向文本发问——这个结论成立的前提边界是什么？如果换一个场景，它还会失效吗？
3. **重构（Synthesize）**：把零散的摘录卡片挂载到自己的问题树与思维导图上，让不同作者的观点在同一张画布上交锋。

## 第二章：写作不是思考的结果，而是思考发生的媒介

当我们把几张看似孤立的阅读卡片放进速记板，尝试拼装出一段连贯论述时，大脑才真正开始填补逻辑缺口。智能体（Agent）最好的角色不是替你把书读完，而是在你思考卡壳时，替你翻出三个月前读过的另一段反例，陪你把思辨推向深处。

## 第三章：多感官复盘与间隔漫步

视觉阅读适合攻克高密度推导，而听觉朗读（Audio Review）则适合在散步或通勤时重温自己的精读摘录。通过周期性的随机卡片漫步，旧知识会不断与当下的新课题碰撞出意想不到的火花。
`,
    book2Title: '活态知识空间：当个人书库接入原生智能体基座',
    book2Author: 'AI Systems Monograph',
    book2NotePath: 'Library/Articles/活态知识空间：当个人书库接入原生智能体基座.md',
    book2Summary:
      '解析可组合插件基座如何让阅读器、高亮卡片盒、思维导图与多步推理智能体共享同一套上下文图谱。',
    book2Tag1: '智能体',
    book2Tag2: '知识图谱',
    book2Tag3: '认知工具',
    book2Body: `# 活态知识空间：当个人书库接入原生智能体基座

## 从静态归档箱到活态外部记忆

传统阅读工具将笔记锁死在静态页面中；而在原生智能体基座（Agent Harness）里，每一本书籍、每一张摘录卡片、每一棵思维导图都是模型可实时检索、引用与回写的一等公民。

## 核心协同范式

- **按需内联引用**：在对话中通过 \`@\` 直接点选某张摘录卡或某棵思维导图，保持上下文精准无噪音。
- **速记板缓冲**：先从多篇文献收集关键论据并调整顺序，再一次性组装投入深度推演，把发问的主动权始终留在读者手中。
- **结构化回流**：对话中提炼出的洞察与思维导图，可以一键写回书架与卡片盒，形成越读越厚的个人知识复利。
`,
    hl1CardTitle: '被动划线的认知幻觉',
    hl1Content:
      '被动的高亮只是制造了“我已经掌握”的认知幻觉。真正的深度阅读必须经历捕捉、对话与重构三个跃迁。',
    hl1Tag1: '阅读方法',
    hl1Tag2: '核心命题',
    hl1Comment: '每次划完重点后，强迫自己补写一句“这句话能解释我遇到的什么问题”。',

    hl2CardTitle: '写作即思考发生的媒介',
    hl2Content:
      '当我们把几张看似孤立的阅读卡片放进速记板，尝试拼装出一段连贯论述时，大脑才真正开始填补逻辑缺口。',
    hl2Tag1: '卡片写作',
    hl2Tag2: '知识内化',
    hl2Comment: '这正是速记板设计的初衷：先收集拼装，再交锋推演。',

    hl3CardTitle: 'AI 伴读的最佳角色定位',
    hl3Content:
      '智能体（Agent）最好的角色不是替你把书读完，而是在你思考卡壳时，替你翻出三个月前读过的另一段反例，陪你把思辨推向深处。',
    hl3Tag1: 'AI伴读',
    hl3Tag2: '思辨',
    hl3Comment: '警惕用“三句话总结全书”替代真实阅读，应该用 AI 做跨文献苏格拉底式追问。',

    hl4CardTitle: '活态外部记忆与知识复利',
    hl4Content:
      '每一本书籍、每一张摘录卡片、每一棵思维导图都是模型可实时检索、引用与回写的一等公民。',
    hl4Tag1: '智能体',
    hl4Tag2: '知识复利',
    hl4Comment: '阅读输入 → 卡片结构化 → 对话共创 → 沉淀回书库的完整闭环。',

    mindTitle: 'ReadingSpace 深度阅读闭环体系',
    mindDescription: '将藏书阅读、摘录卡片批注、速记板思考与思维导图可视化串联在同一张知识画布中',
    mindRootText: '深度阅读与创造闭环',
    mindNodeCapture: '1. 藏与读：多维精准捕捉',
    mindNodeCapture1: '高亮：核心命题与结论',
    mindNodeCapture2: '下划线 / 波浪线：关键论据与存疑发问',
    mindNodeThink: '2. 思与查：伴读追问与速记组装',
    mindNodeThink1: '速记板多卡片排序组装',
    mindNodeOutput: '3. 记与写：结构化知识复利',

    qn1Title: '读书闪念：用波浪线专门标记“我不同意作者的地方”',
    qn1Content:
      '以前划线全用黄色，回头复习根本分不清哪句是赞同、哪句是存疑。以后统一约定：黄色高亮=核心洞见，绿色下划线=论据案例，紫色波浪线=值得反驳或追问的盲点！',
    qn1Tag1: '标注体系',
    qn1Tag2: '闪念',

    qn2Title: '整理《深度阅读的方法论》第 2 章摘录卡并让 AI 生成反方论据测试',
    qn2Content: '把第 2 章的 2 张卡片拖进速记板，结合个人阅读体验写一篇 800 字书评。',
    qn2Tag1: '阅读计划',
    qn2Tag2: '待办',

    syn1Title: '摘录：写作即思考发生的媒介',
    syn1Content:
      '“当我们把几张看似孤立的阅读卡片放进速记板，尝试拼装出一段连贯论述时，大脑才真正开始填补逻辑缺口。”',
    syn1SourceTitle: '深度阅读的方法论',
    syn1Tag1: '卡片写作',

    syn2Title: '我的追问草稿',
    syn2Content:
      '请结合上面这条摘录，帮我设计一套每天 20 分钟、不会半途而废的“阅读 → 卡片 → 输出”最小闭环清单。',
    syn2Tag1: '提问',
  },

  config: {
    quickTemplates: {
      quickExplainLabel: '快速解释',
      quickExplainShort: '快解',
      quickExplainPrompt: `你是一名严谨的中文写作与知识讲解助手。请对【选中文字】做“10 秒快速解释”，输出言简意赅、信息密度高，不要空话。

工作规则：
1) 先判断【选中文字】更像“术语/概念”还是“句子/观点”：若为术语以名词解释为主；若为句子以核心主张与逻辑为主。
2) 严格遵循以下四行 Markdown 列表（缺项写“无”）：
- **总结**：<不超过 30 字的一句话点破>
- **解释**：<2-3 句，给出在当前语境中的直观含义与作用>
- **要点**：<2-3 条关键递进或隐含前提>
- **例子**：<1 个贴合上下文的具象类比或示例>

【书名/来源】{bookTitle} ({location})
【选中文字】
{selectedText}

【邻近上下文】
{context}`,

      quickTranslateLabel: '快捷翻译',
      quickTranslateShort: '快译',
      quickTranslatePrompt: `你是一个专业的学术与出版级双语翻译助手。请按规则翻译【选中文字】：
1) 英文默认译为地道流畅的中文；中文默认译为自然精准的英文。
2) 若输入是单个英文单词、复合词或短语：仅输出音标 + 1-3 条最贴合当前上下文的中文释义（按常用度排序）。
3) 若输入来自 PDF/EPUB 出现断行连字符或疑似粘连词（如 Massmarket），先自动还原（mass market）再给出准确译文。
4) 直接输出译文结果，不要复述原文，不要输出多余寒暄。

【邻近语境参考】{context}
【选中文字】
{selectedText}`,

      wordDetailLabel: '单词详解',
      wordDetailShort: '词典',
      wordDetailPrompt: `请作为深度英汉词典助手，结合上下文解析词汇/短语「{selectedText}」（若为中文概念则给出英文对译术语与学术溯源）：
- **核心释义**：标注词性，按常用度分组列出义项（高亮本句命中的义项）
- **词源与构词**：50 字内说明词根词缀或演变脉络
- **高频搭配**：列出 3-4 个典型短语搭配及简译
- **近反义辨析**：列出 2-3 个近义词并一句话点出微妙差异

【所在原句/上下文】{context}`,

      syntaxTreeLabel: '句法拆解',
      syntaxTreeShort: '句法',
      syntaxTreePrompt: `请对下面的长难句进行精炼中文直译与句法成分拆解，并使用纵向对齐的 ASCII 树形图呈现主干与修饰链：
1) 先给出一句地道流畅的参考译文。
2) 用代码块输出 ASCII 句法树（使用 ├─、└─、│ 标注【主/谓/宾/定语从句/状语/插入语】及修饰指向）。
3) 提炼 1-2 个值得积累的句式或固定搭配。

【目标句子】
{selectedText}`,

      knowledgeLinkLabel: '全库关联',
      knowledgeLinkShort: '关联',
      knowledgeLinkPrompt: `请先调用 rs_search_knowledge 工具检索我 ReadingSpace 知识库中与以下选段相关的历史高亮卡片、闪念速记或思维导图节点（必要时也可调用 rs_read_document 查看本书《{bookTitle}》上下文），然后给出：
1) **跨书/跨卡片呼应**：这段话与我过去积累的哪些观点形成印证、补充或张力冲突？
2) **延伸追问**：提出 1-2 个值得进一步探究或加入思维导图的核心问题。

【当前来源】《{bookTitle}》({location})
【选中原句】
{selectedText}
【上下文】
{context}`,

      cardExplainLabel: '批注解释',
      cardExplainShort: '批注解释',
      cardExplainPrompt: `你是一名深度阅读批注导师。请针对下面这张阅读器页边批注卡的原句给出精炼、有洞察力的解读（用于直接保存为卡片 AI 批注）：
- **核心论点**：用一句话提炼该标注句的关键命题或隐含前提
- **深度阐释**：结合书籍语境补充机制解释、反例边界或实践启示（2-3 句，直接输出干货）

【所属文献】《{bookTitle}》({location})
【标注原句】
{selectedText}`,
    },

    aiPrompts: {
      mindMapAutoGenPrompt: `请根据以下《{bookTitle}》{scopeLabel}的内容，生成一个覆盖全面、层级清晰、紧扣原文逻辑结构的中文思维导图。

生成规则：
1) 顺序与原文章节/段落逻辑一致，包含 5 至 9 个一级分支，每个一级分支包含 2 至 5 个二级子节点（必要时可含第三层）。
2) 每个节点的 text 凝练有力（不超过 18 字），note 提供一句高信息密度补充说明或核心证据（不超过 48 字）。
3) 只输出合法 JSON 对象本身，不要输出多余说明文字。

【原文内容】：
{sourceText}`,
      reviewQuizPrompt:
        '请围绕这张旧摘录卡片向我提出 2 个苏格拉底式思考问题，检验我是否真正内化。',
      mindMapCollabPrompt:
        '请审阅我的这张知识导图，指出逻辑盲点或可以用 rs_upsert_mindmap 帮我扩充深化分支。',
      quoteFollowUpPrefix: '追问：',
    },
  },

  tts: {
    voices: {
      xiaoxiao: '晓晓 · 温暖自然女声 (推荐)',
      yunxi: '云希 · 清朗沉稳男声',
      xiaoyi: '晓伊 · 轻快知性女声',
      yunjian: '云健 · 浑厚纪实男声',
      xiaobei: '晓北 · 亲切自然女声',
      jenny: 'Jenny · 美式自然女声',
      libby: 'Libby · 英式清亮女声',
      guy: 'Guy · 美式沉稳男声',
      nanami: '七海 (Nanami) · 日语自然女声',
      keita: '圭太 (Keita) · 日语沉稳男声',
    },
    cloudPresets: {
      azureLabel: '微软 Azure 官方神经语音 (晓晓 / 云希 Edge 原版)',
      azureHint:
        '微软官方正版 Edge 同源神经语音（Azure Speech 含每月 50 万字符免费额度）；将网址中的 eastasia 替换为你的资源区域并填入 Speech Key 即可稳定发声',
      azureXiaoxiao: '晓晓 · 温暖自然女声 (Edge 同款)',
      azureYunxi: '云希 · 清朗沉稳男声 (Edge 同款)',
      azureXiaoyi: '晓伊 · 轻快知性女声',
      azureYunjian: '云健 · 浑厚播音男声',
      azureJenny: 'Jenny · 美式自然女声',
      azureLibby: 'Libby · 英式清亮女声',
      azureNanami: '七海 (Nanami) · 日语自然女声',
      azureKeita: '圭太 (Keita) · 日语沉稳男声',

      openaiLabel: 'OpenAI 兼容接口 (/v1/audio/speech)',
      openaiHint: '支持 OpenAI 官方及所有兼容 /v1/audio/speech 协议的 AI API 网关或本地语音服务',
      openaiNova: 'Nova · 清亮自然女声',
      openaiAlloy: 'Alloy · 均衡中性声线',
      openaiShimmer: 'Shimmer · 温润柔和女声',
      openaiEcho: 'Echo · 沉稳男声',
      openaiOnyx: 'Onyx · 浑厚播音男声',

      dashscopeLabel: '阿里云百炼 Qwen-TTS / CosyVoice',
      dashscopeHint: '填入阿里云百炼 DashScope API Key (sk-...)，支持 qwen-tts / qwen3-tts-flash 等模型',
      dashscopeCherry: 'Cherry · 甜美自然中英双语',
      dashscopeSerena: 'Serena · 知性温柔女声',
      dashscopeEthan: 'Ethan · 阳光清爽男声',
      dashscopeChelsie: 'Chelsie · 灵动叙事女声',

      siliconflowLabel: '硅基流动 SiliconFlow (CosyVoice2)',
      siliconflowHint: '填入 SiliconFlow API Key，走标准 /v1/audio/speech 二进制音频流',
      siliconflowAnna: 'Anna · 沉稳自然女声',
      siliconflowBella: 'Bella · 温柔灵动女声',
      siliconflowAlex: 'Alex · 清晰磁性男声',
      siliconflowClaire: 'Claire · 舒缓知性女声',

      customLabel: '自定义 / 本地 HTTP 语音网关',
      customHint: '支持接入本地自建 TTS 网关（如 http://127.0.0.1:...）或任意返回音频流 / JSON audio_url 的接口',
    },
    errors: {
      invalidEndpoint: '请先在设置中填写有效的语音 API 地址（或点击预设自动填入）',
      missingAzureKey: '请先在设置中填写微软 Azure Speech 密钥 (Ocp-Apim-Subscription-Key)',
      azureHttpError: 'Azure 语音接口返回 HTTP {status}{detail}',
      apiHttpError: 'AI 语音 API 返回 HTTP {status}{detail}',
      missingAudioInJson: '语音 API 返回 JSON 中未找到音频流或音频链接',
      emptyText: '朗读文本为空',
      useEdgeOrCloud: 'Edge TTS 语音请通过本机 Microsoft Edge 浏览器语音服务或原生语音播报，或切换至云端语音 API',
    },
  },

  webExtractor: {
    enterUrlOrShareText: '请输入网页链接或包含链接的分享文本',
    invalidHttpUrl: '未识别到有效的 http:// 或 https:// 网页链接',
    onlyHttpSupported: '仅支持 http:// 或 https:// 网页地址',
    wechatVerificationBlocked:
      '该微信公众号文章触发了微信环境验证拦截。请先在浏览器中打开文章复制全文，再点击右侧「粘贴剪贴板正文入库」。',
    wechatDefaultTitle: '微信公众号文章',
    wechatDefaultAuthor: '微信公众号',
    platformWechat: '公众号',
    tagWechatOfficial: '微信公众号',
    xhsVerificationBlocked:
      '该小红书链接当前需要登录或安全验证后查看。你可先在浏览器打开笔记复制文字，再点击「粘贴剪贴板正文入库」直接导入。',
    xhsImagesHeading: '### 笔记配图',
    xhsImageAlt: '配图 {n}',
    xhsDefaultTitle: '小红书笔记精读',
    xhsDefaultAuthor: '小红书作者',
    platformXiaohongshu: '小红书',
    platformWeb: '网页精读',
    fetchFailedHttp: '抓取网页失败 (HTTP {status})',
  },

  dictionary: {
    meaningJoiner: '；',
    inflectionsLabel: '**词形变化**：{items}',
    phrasesHeading: '**常用短语**：',
    examplesHeading: '**双语例句**：',
    ukIpa: '英 /{ipa}/',
    usIpa: '美 /{ipa}/',
    ukAudio: '英音',
    usAudio: '美音',
    audioN: '发音 {n}',
    youdaoName: '有道词典',
    bingName: 'Bing 词典',
    fallbackPos: '释义',
    enterTermError: '请输入要查询的单词或短语',
    notFoundMarkdown: '{sourceName}暂未收录「{query}」的词条释义，可切换另一词典来源或使用 AI 词典结合语境解析。',
    notFoundError: '{sourceName}未找到「{query}」的标准词条释义',
    timeoutError: '{sourceName}请求超时，请稍后重试或切换其他词典来源',
    networkError: '{sourceName}连接异常（{detail}），可切换其他词典或使用 AI 词典',
  },

  chatActions: {
    panelsDisabled: 'ReadingSpace 回答内操作面板已关闭',
    invalidActionId: 'ReadingSpace 操作编号无效',
    actionUnavailable: '这条操作记录已不可用，请在对话中重新发起',
    actionOtherLibrary: '这条操作属于另一座 ReadingSpace 知识库，请切回原知识库或重新发起',
    invalidMenuRequest: 'ReadingSpace 操作清单的请求无效',
    sessionUnavailable: '当前 DSH 会话无法读取，请重新打开对话',
    menuUnavailable: '这条回答的操作清单已不可用，请重新打开',
    switchStandaloneForAttachment: '请切回 ReadingSpace 独立空间，再导入对话附件',
    noMatchingExcerpts: '未找到符合条件的摘录，请换一个关键词或先保存一条摘录',
    excerptDefaultSource: 'ReadingSpace 摘录',
    pageNumber: '第 {page} 页',
    archiveNotFound: '未找到指定的文献，请核对书名后再发起阅读提醒',
    noLinkableArchives: '未找到可关联的文献，请提供书名或先将文献导入 ReadingSpace',
    unsupportedActionKind: '当前只支持导入 PDF、勾选摘录加入速记和设置阅读提醒',
    kindMismatch: '提交内容与这条 ReadingSpace 操作不匹配',
    selectPdfAndTitle: '请选择 PDF 文件并填写书名',
    pdfTooLarge: '对话导入支持 128 MiB 以内的 PDF，请在藏书文献中导入更大的文件',
    pdfEmptyOrInvalidSize: 'PDF 文件为空或大小无效',
    pdfSizeMismatch: 'PDF 文件大小与上传记录不一致',
    selectValidPdf: '请选择有效的 PDF 文件',
    tagChatImport: '对话导入',
    selectExcerptsInReply: '请勾选这条回答中要使用的摘录',
    someExcerptsDeleted: '有摘录已被删除，请重新查找后再保存',
    switchStandaloneForMindMap: '请切回 ReadingSpace 独立空间后生成导图',
    singleBookExcerptsTitle: '{sourceTitle} · 摘录',
    defaultExcerptsMindMapTitle: '摘录思维导图',
    defaultExcerptSection: '摘录',
    defaultDocumentNode: '文献',
    selectReminderFields: '请选择文献、填写提醒内容和有效的未来时间',
  },

  query: {
    defaultStepGenerateMindMap: '生成思维导图',
    jsonEmptyInput: '{step}失败：输入内容为空（已有导图未受影响）',
    jsonNotFound: '{step}失败：未找到有效的导图 JSON 对象结构，已有导图已安全保留，请重试',
    jsonParseFailed: '{step}时导图 JSON 解析未通过（{detail}）。已有思维导图未受影响，请点击重试或切换更稳健的模型。',
    noModelSelected: '未检测到当前已选的 DSH 模型，请先在 DeepSeek Harness 对话框下方或设置中选择一个模型',
    llmServiceUnavailable: '当前宿主环境未挂载 DSH llm 服务',
    currentDocumentFallback: '当前文献',
    currentSelectionFallback: '当前选段',
    searchingKnowledge: '正在检索 ReadingSpace 全库与「{snippet}」相关的历史摘录卡与思维导图…',
    evidenceCardLine: '- [卡片《{source}》]: “{quote}”{comment}',
    evidenceCardComment: ' （批注：{comment}）',
    evidenceMindMapLine: '- [思维导图《{docTitle}》节点]: {nodeText}',
    evidenceQuickNoteLine: '- [闪念速记《{title}》]: {content}',
    searchKnowledgeDone: '已检索全库，命中 {highlights} 张卡片、{mindMaps} 个导图节点',
    readingDocContext: '正在读取《{bookTitle}》结构与标注上下文…',
    evidenceBookHighlightsLine: '- [本书已有批注 ({count} 条)]: {items}',
    evidenceBookHighlightQuote: '“{quote}”',
    evidenceJoiner: '；',
    readingDocContextDone: '已关联本书 {count} 条批注上下文',
    agentEvidenceHeader: '\n\n【DSH Agent 工具检索到的个人知识库证据】\n{lines}',
    agentEvidenceEmpty:
      '\n\n【DSH Agent 工具检索结果】当前知识库暂无直接同词历史卡片，可基于当前文献上下文与跨学科视角给出关联启发。',
    fallbackPromptTemplate: '请结合上下文精炼解析以下内容：\n{selectedText}\n\n上下文：{context}',
    noSelectedText: '（未选中文本）',
    noExtraContext: '无额外上下文',
    followUpOriginal: '【原始选段】（摘自《{bookTitle}》· {location}）：\n{selectedText}',
    followUpPrevious: '【上一轮解答】：\n{answer}',
    followUpQuestion: '【用户追问（请直接针对此追问简明深入作答）】：\n{question}',
    systemPromptAgent:
      '你是 DeepSeek Harness 内置的 ReadingSpace 深度伴读智能体。请充分利用已检索到的用户知识库卡片与当前文献语境，给出结构清晰、洞见深刻的 Markdown 回答。',
    systemPromptFast:
      '你是 DeepSeek Harness 内置的 ReadingSpace 极速阅读查询助手。严格遵循用户提示词模板的结构与格式，直接输出高质量 Markdown 内容，不要寒暄。',
    noSourceTextForMindMap: '当前所选范围暂无可提炼的正文或摘录文本',
    scopeWrap: '（{scope}）',
    granularityDetailed:
      '\n【颗粒度要求】：详尽论据模式——包含 6 至 9 个一级主题，每个一级主题包含 3 至 6 个二级节点及必要的三级细节论据。',
    granularityConcise:
      '\n【颗粒度要求】：精要骨架模式——提炼最核心的 4 至 6 个主干章节/命题，每支 2 至 3 个关键要点。',
    sourceTextAppendix: '\n\n【原文内容】：\n{sourceText}',
    defaultMindMapUserPrompt:
      '请根据以下《{title}》{scope}的内容，生成一个覆盖全面、层级清晰、紧扣原文逻辑结构的中文思维导图。\n\n【原文内容】：\n{sourceText}',
    jsonSchemaAppendix: `\n\n【严格输出协议（必须遵守）】
仅输出可严格 JSON.parse 解析的纯 JSON 字符串，绝不包含 Markdown 代码块围栏：
{
  "title": "核心导图标题",
  "nodes": [
    {
      "text": "一级分支标题",
      "note": "关键论点或证据简述",
      "children": [
        { "text": "二级概念/论据", "note": "补充说明", "children": [] }
      ]
    }
  ]
}`,
    mindMapSystemPrompt: '你是专业的知识结构化与思维导图架构师，只输出严格合法的 JSON 对象。',
    autoGenerateStepLabel: '自动生成思维导图',
    emptyMindMapNodes: '导图节点列表为空',
    defaultNodeText: '要点',
    autoGeneratedDescription: '由 DSH 智能提炼自《{title}》{scope}',
  },

  tools: {
    visualReplyDisabled: '可视化回复已在「DSH 对话集成」中关闭',
    chatToolDisabled: '此 ReadingSpace 对话工具已在「DSH 对话集成」中关闭',
    requireDshSession: '请在 DSH 会话中发起 ReadingSpace 操作',
    preparePdfWithFiles: '面板有 {count} 份 PDF 附件可选，请用户核对书名和标签后点击导入。',
    preparePdfPicker: '请用户在面板点「选择 PDF 文件」，核对书名和标签后点击导入。',
    prepareCollectExcerpts: '面板可勾选 {count} 条摘录，含原句与出处。引导用户在面板选取，不用在正文逐条复述。',
    prepareReminderSelect: '选择文献',
    prepareReminderVerify: '核对已选文献',
    prepareReminder: '面板提供 {count} 篇可关联文献。请用户{action}和提醒时间后保存。',
    preparePanelFooter: '本条回答末尾会显示 ReadingSpace 操作面板。{instruction}',

    helpHeader: 'ReadingSpace v{version} · [操作手册](<{guide}>)',
    helpTopics: '手册目录：{topics}',
    helpTopicsJoiner: '、',
    helpOriginalImage: '[{caption}（原图）](<{url}>)',

    overviewArchives: '- 藏书与文章: {total} (在读: {reading}, 已读完: {finished})',
    overviewHighlights: '- 高亮摘录卡: {highlights} | 闪念待办: {quickNotes} (待完成: {pendingTodos})',
    overviewDueFlashcards: '到期闪卡 {count} 张',
    overviewMindMaps: '- 思维导图: {mindMaps} | 活跃阅读天数: {streakDays}',

    libraryEmpty: 'ReadingSpace 书架暂无匹配条目。',
    libraryItemLine: '[{index}] id={id} | 《{title}》 ({status}, {progress}%) — path="{notePath}"',

    importUrlResult: '已抓取网页正文入库：《{title}》 ({notePath})',

    readDocHeader: '# {title} ({notePath})\n已关联标注卡片: {count} 张\n\n{content}',
    readDocEpubToc: 'EPUB 共 {count} 章：{chapters}\n\n',
    readDocPdfPages: 'PDF 共 {total} 页（当前读取第 {start}-{end} 页；可传 pageStart / pageEnd 翻页继续精读）\n\n',
    readDocScannedPdfFallback: '（扫描版或无文本层 PDF 文献，已加载关联高亮与批注上下文）',

    searchHeader: 'ReadingSpace 全域检索 "{query}" 共命中 {total} 项：',
    searchSectionArchives: '\n[藏书/文章]\n{lines}',
    searchArchiveLine: '- ({id}) 《{title}》: {summary}',
    searchSectionHighlights: '\n[高亮摘录卡片]\n{lines}',
    searchHighlightLine: '- ({id}) [{style}/{color}] {label}: “{content}”',
    searchSectionQuickNotes: '\n[闪念待办]\n{lines}',
    searchQuickNoteLine: '- [{kind}] {title}: {content}',
    searchSectionMindMaps: '\n[思维导图节点]\n{lines}',
    searchMindMapLine: '- 《{docTitle}》 → {nodeText}',

    saveCommentSummary: '已将 AI 深度批注写入卡片 "{label}"',
    saveHighlightDefaultTag: 'AI提炼',
    saveHighlightSummary: '已创建新的摘录卡片 "{label}"',
    saveDocDefaultTitle: 'AI 深度精读综述',
    saveDocDefaultTag: '精读报告',
    saveDocSummary: '已归档长文报告《{title}》至藏书空间 ({notePath})',
    saveQuickNoteDefaultTitle: 'AI 伴读闪念',
    saveQuickNoteDefaultTag: 'AI洞察',
    saveQuickNoteTodoLabel: '阅读待办',
    saveQuickNoteIdeaLabel: '灵感闪念',
    saveQuickNoteSummary: '已保存{kindLabel}至 {notePath}',

    upsertMindMapRender: '已保存思维导图《{title}》(id={id}) 至 ReadingSpace 思维导图空间：\n\n```mermaid\n{mermaid}\n```',
    upsertMindMapStep: '工具 rs_upsert_mindmap 解析 rootJson',
    upsertMindMapInvalidRoot: 'rootJson 格式无效：必须为包含字符串 `text` 与数组 `children` 的根节点对象（已有导图未受影响）',

    showWidgetRender: '已渲染可视化回复图表《{title}》(id={id}, render_mode={renderMode})。无需在正文中重复输出图表源码。',

    proposeMindMapRender:
      '已在回答下方生成思维导图三模式授权写回卡片《{title}》（共 {count} 个主分支），用户可选择「追加到指定节点 / 覆盖整张导图（支持一键撤回） / 另存为新导图」直接落盘。',
    proposeMindMapStep: '工具 rs_propose_mindmap 解析 rootJson',
    proposeMindMapInvalidRoot: 'rootJson 格式无效：必须为包含字符串 `text` 与数组 `children` 的根节点对象',

    orgBundleTitleWithArchive: '# ReadingSpace 笔记整理素材包 · 《{title}》 (archiveId={id})',
    orgBundleTitleSelected: '# ReadingSpace 笔记整理素材包（所选卡片集合）',
    orgBundleModeLine: '- 整理模式：{modeTitle} (`{modeId}`) | 默认可视化版式：`{layout}`',
    orgBundleSaveLine: '- 落库策略：`{saveBehavior}` | 默认目标：{targets}',
    orgBundleStatsLine:
      '- 统计：共 {total} 张卡片（涂鸦/截图 {doodles} 张 · 批注 {comments} 条 · 噪音嫌疑 {noise} 条 · 待补全右页涂鸦 {needsRight} 张 · OCR 预提取 {ocr} 张 · 未解析图 {unparsed} 张）',
    orgBundleChannelLine: '- 识图通道：`{channel}` | 本机环境：{platform} — {ocrMessage}',
    orgBundleNoiseHeading: '\n## 噪音嫌疑预筛清单（须向用户核对后再清理）',
    orgBundleDoodlesHeading: '\n## 涂鸦/书页快照原图清单（视觉模型可直接读 absImagePath）',
    orgBundleDoodleOcrSnippet: '\n  - OCR 预提取：{text}',
    orgBundleDoodleLine:
      '- `{id}`{chapter} | 锚点：{anchor} | 需补全右页：{needsRight} | absImagePath: {path} | ocrStatus: {ocrStatus}{ocrSnippet}',
    orgBundleYes: '是',
    orgBundleNo: '否',
    orgBundleMissing: '缺失',
    orgBundleHighlightsHeading: '\n## 完整摘录与批注卡片（按原书章节顺序）',
    orgBundleChapterWrap: '【{chapter}】',
    orgBundleDoodleBadge: '[涂鸦]',
    orgBundleQuoteLine: '\n   原文：{content}',
    orgBundleCommentLine: '\n   批注：{comments}',
    orgBundleOcrLine: '\n   OCR：{ocr}',

    orgProposeReady: '已就绪',
    orgProposeNone: '无',
    orgProposeRender:
      '已在回答末尾渲染「AI 笔记整理 · 预览与保存」确认卡《{title}》（笔记看板：{visualState} · 整理长文：{docState} · 待确认清理噪音卡 {cleanCount} 条 · 待补全卡片 {enrichCount} 张 · 行动待办 {todoCount} 条）。请引导用户在卡片中预览并勾选确认保存。',
    orgProposeNoiseDefaultReason: '待确认噪音记录',
    orgProposeTitleWithArchive: 'AI 整理笔记 · 《{title}》',
    orgProposeTitleDefault: 'AI 笔记整理成果',
    orgProposeVisualTitleWithArchive: '笔记看板 · 《{title}》',
    orgProposeMindMapTitleWithArchive: '整理导图 · 《{title}》',
    orgProposeTagDefault: 'AI笔记整理',

    orgApplyHeading: '已完成 AI 笔记整理保存：',
    orgApplyVisualLine: '- 笔记看板：《{title}》（id={id}，已收藏至「可视画布」）',
    orgApplyDocAttachedLine: '- 整理长文：《{title}》（已挂载于原书名下：{path}，可在藏书卡片点「整理长文」沉浸阅读）',
    orgApplyDocStandaloneLine: '- 整理长文：《{title}》（archiveId={id}）',
    orgApplyCleanedLine: '- 已清理确认噪音卡：{count} 张',
    orgApplyEnrichedLine: '- 已补全批注/标签卡片：{count} 张',
    orgApplyTodosLine: '- 已写入阅读待办：{count} 条',
    orgApplyMindMapLine: '- 已同步思维导图：《{title}》（id={id}）',
    orgApplySkippedLine: '- 提示：{reason}',
    orgApplyDefaultVisualTitle: 'AI 笔记看板',
    orgApplyDefaultMindMapTitle: 'AI 整理思维导图',

    orgConfigProposeRender:
      '已在回答末尾渲染「AI 笔记整理配置预览与确认卡」：{summary}{diffsSection}\n请引导用户在卡片中点击「确认应用并立即生效」（或直接文字回复确认）。',
    orgConfigProposeDiffsSection: '\n拟变更项：\n{lines}',
    orgConfigProposeDefaultTitle: 'AI 笔记整理配置建议',
    orgConfigUpdateRender:
      '已保存 ReadingSpace「AI 笔记整理」配置并即时热生效（无需重启 DSH）：\n{lines}',
  },

  bridge: {
    statusDisabledDefault: '未开启（默认独立运行，不监听外部端口）',
    statusDisabledStandalone: '未开启（当前为纯独立空间模式）',
    statusListening: '外部接收服务运行中 (127.0.0.1:{port})',
    statusPortOccupied: '端口 {port} 已被本机其他服务占用',

    didaSyncFailedHttp: '同步待办失败 (HTTP {status}){detail}',
    edgeCompanionNotInitialized: '当前宿主环境未初始化 Edge TTS 语音服务',
    titleAndContentRequired: '标题与正文不能为空',
    fileNameAndBinaryRequired: '文件名与二进制内容不能为空',
    validUrlRequired: '请输入有效的网页 URL',
    obsidianDeleteArchiveForbidden: '当前处于外部 Obsidian 库挂载模式，禁止删除原库文献',
    archiveIdRequired: 'archiveId 不能为空',
    obsidianBatchDeleteArchiveForbidden: '当前处于外部 Obsidian 库挂载模式，禁止批量删除原库文献',
    obsidianBatchUpdateStatusForbidden: '当前处于外部 Obsidian 库挂载模式，禁止批量修改原库文献状态',
    switchStandaloneForTags: '请切回 DSH 独立空间修改文献标签',
    lookupMarkFieldsRequired: 'filePath, term 与 brief 不能为空',
    obsidianEnrollFlashcardForbidden: '当前处于外部 Obsidian 库挂载只读保护模式，请切回 DSH 独立空间添加闪卡',
    highlightIdRequired: 'highlightId 不能为空',
    invalidFocusSeconds: '无效的专注时长',
    obsidianDeletePomodoroForbidden: '外部 Obsidian 库保护模式：禁止在此删除原库专注记录',
    obsidianClearPomodoroForbidden: '外部 Obsidian 库保护模式：禁止在此清空原库专注记录',
    obsidianDeleteHighlightForbidden:
      '当前处于直接挂载 Obsidian 库模式，为保护原 Obsidian ReadingSpace 数据，禁止在此删除原库卡片',
    obsidianBatchUpdateHighlightForbidden: '当前处于外部 Obsidian 库挂载只读保护模式，禁止在此批量修改原库卡片',
    obsidianBatchDeleteHighlightForbidden: '当前处于外部 Obsidian 库挂载模式，禁止在此批量删除原库卡片',
    highlightContentRequired: '摘录内容不能为空',
    obsidianUpdateImagesForbidden: '外部 Obsidian 库挂载只读保护：禁止直接修改原库卡片附图',
    targetCardNotFound: '未找到目标卡片',
    obsidianUpdateCommentForbidden: '外部 Obsidian 库挂载只读保护：禁止直接修改原库批注',
    obsidianDeleteCommentForbidden: '外部 Obsidian 库挂载只读保护：禁止在此删除原库批注',
    obsidianClearActivityForbidden: '外部 Obsidian 库保护模式：禁止在此重置原库阅读统计与打卡记录',
    obsidianImportWeReadForbidden: '当前处于外部 Obsidian 挂载模式，请切回 DSH 独立空间导入微信读书笔记',
    wereadMissingUid: '缺少微信读书扫码会话 uid',
    wereadCookieRequired: '请粘贴微信读书网页版登录 Cookie',
    switchStandaloneGeneral: '请先切回 DSH 独立空间',
    switchStandaloneWeReadSync: '请先切回 DSH 独立空间后再同步微信读书',
    wereadModeRequired: '请选择微信读书同步方式',
    wereadConfirmFullOverwrite: '请确认全量覆盖范围',
    wereadSelectBooks: '请至少选择一本要同步的微信读书书籍',
    switchStandaloneWeReadRemoteDeletes: '请先切回 DSH 独立空间后再处理远端删除卡片',
    switchStandaloneWeReadImport: '请先切回 DSH 独立空间后再导入微信读书书籍',

    dshModelUnavailable: '尚未检测到可用的 DSH 模型服务，请确认已在对话框选择默认模型',
    translateParagraphsSystem:
      '你是出版级双语对照翻译助手。对于每个以 [[序号]] 开头的段落：若原文以英文/外文为主则译为自然流畅的中文；若原文以中文为主则译为地道精准的英文。严格保持 [[序号]] 标记一一对应输出，不要遗漏任何一段，不要输出多余解释。',
    translateParagraphsUser: '请逐段翻译以下 {count} 个段落，每段必须原样保留 [[序号]] 前缀：\n\n{source}',

    contentRequired: '内容不能为空',
    obsidianDeleteQuickNoteForbidden: '当前处于外部 Obsidian 库挂载模式，禁止删除原库笔记',
    untitledMindMap: '未命名思维导图',
    queryEngineNotInitialized: 'DSH 查询引擎尚未初始化',
    defaultMindMapTitle: '知识导图',
    noHighlightsForMindMap: '该文献暂无高亮摘录卡片，请先添加划线摘录或改选「整书/指定章节正文」提炼',
    mindMapSourceChapterWrap: '【{chapter}】',
    mindMapSourceCommentLine: '\n  批注：{comments}',
    mindMapSourceCommentJoiner: '；',
    mindMapScopeHighlights: '精选摘录 ({count} 张)',
    mindMapScopeChapters: '自选 {count} 章',
    obsidianDeleteMindMapForbidden: '当前处于外部 Obsidian 库挂载模式，禁止在此删除原库思维导图',
    mindMapIdRequired: 'mindMapId 不能为空',
    obsidianBatchDeleteMindMapForbidden: '当前处于外部 Obsidian 库挂载模式，禁止在此批量删除原库思维导图',
    chartTitleAndCodeRequired: '图表标题与内容不能为空',
    chartIdRequired: 'chartId 不能为空',
    tagVisualReply: '可视化回复',

    noticeBackupRestored: '备份已恢复 · {archives} 篇文献 · {highlights} 条摘录',
    noticeWeReadInterrupted: '微信读书同步中断，已入库书目可继续使用',
    noticeWeReadPaused: '微信读书同步已暂停',
    noticeDueFlashcards: '今日有 {count} 张生词／术语闪卡待复习',

    obsidianImportBackupForbidden: '当前处于外部 Obsidian 库挂载模式，请先切回 DSH 独立空间再导入恢复备份',
    backupPayloadRequired: '请提供有效的 JSON 快照或 ZIP 全库备份包',

    didaTokenRequired: '请先填写你的滴答清单 / TickTick 官方 OpenAPI Access Token',
    didaConnectFailedHttp: '连接滴答清单 API 失败 (HTTP {status}){detail}',
    didaConfigRequired: '请先在「设置 → 生态连接器」开启并配置滴答清单 / TickTick Access Token',
    targetTodoNotFound: '未找到目标待办项',
    didaNoTaskId: '远端滴答未返回任务 ID',
    obsidianPathRequired: '请先选择或填写要同步的 Obsidian 库目录路径',
    obsidianSamePathGuard: '安全保护拦截：当前独立空间目录与所选 Obsidian 库路径相同，拒绝执行清理以保护原库数据',

    visualWidgetDefaultTitle: '可视化回复',
    visualWidgetInvalidCode: 'widget_code 内容为空或包含不受支持的脚本标签，请提供纯内联 <svg> 或语义化 HTML/CSS 片段',
  },

  weread: {
    loginExpired: '微信读书登录已过期，自动同步已暂停；可点击「检测并续期连接」恢复或重新扫码。',
    loginMissing: '尚未绑定微信读书账号，请先扫码或粘贴 Cookie 登录。',
    leaseBusy: '微信读书正在同步，请稍候',
    rateLimited: '微信读书限制了请求（HTTP {status}），自动同步已暂停。冷却结束后可重新检测连接。',
    obsidianAuthGuard: '外部 Obsidian 库保护模式：微信读书授权仅保存在 DSH 独立空间内',
    qrSessionInvalid: '该扫码会话已失效，请刷新二维码',
    defaultUserName: '微信读书用户',
    defaultUserNameWithVid: '微信读书用户 ({vid})',
    invalidManualCookie: '未在输入中检测到有效的微信读书登录凭据（需包含 wr_vid 与 wr_skey）',
    qrFetchFailedHttp: '获取微信读书登录码失败 (HTTP {status})',
    qrNoUid: '微信读书未返回有效的扫码会话 UID，可使用下方浏览器 Cookie 授权方式登录',
    qrWaitingScan: '请使用手机微信扫描二维码，并在手机上点击确认登录微信读书',
    qrExpiredRefresh: '二维码已过期，请点击「刷新二维码」重新生成',
    qrVerifyFailedHttp: '扫码验证失败（HTTP {status}），请稍后重新生成二维码',
    qrExpiredRescan: '二维码已过期，请点击刷新重新扫码',
    qrConfirmed: '微信读书扫码授权成功！正在加载您的笔记书架…',
    qrScanned: '已扫码，请在手机微信上点击「确认登录」',
    qrWaitingConfirm: '等待手机微信扫码确认…',
    qrWaitingWithError: '正在等待扫码 ({detail})',
    qrWaitingFallback: '等待扫码…',
    accountChanged: '微信读书绑定账号已变更，请刷新书架',
    reasonTimeout: '请求超时',
    reasonNetwork: '网络请求失败',
    routeRequestError: '微信读书 {route} {reason}',
    routeUnavailable: '微信读书 {route} 接口暂不可用（{code}）',
    incompleteNotebooks: '微信读书未返回完整的笔记书架',
    incompleteShelf: '微信读书未返回完整的个人书架',
    incompleteReviewsList: '微信读书未返回完整的想法列表，已保留本地记录',
    incompleteReviewRow: '微信读书返回的想法记录不完整，已保留本地记录',
    incompleteReviewCount: '微信读书想法数量不完整，已保留本地记录',
    incompleteReviewPagination: '微信读书想法分页未读完，已保留本地记录',
    invalidBookId: '微信读书书籍编号无效',
    incompleteBookmarks: '微信读书未返回完整的划线列表，已保留本地记录',
    emptyBookDetail: '微信读书书架有笔记，但详情列表为空，已保留本地文稿',
    defaultBookTitle: '微信读书书籍',
    doodleQuoteWithChapter: '{chapter}（涂鸦手写笔记）',
    doodleQuoteDefault: '涂鸦手写笔记',
    standaloneOnlyError: '微信读书同步只能写入 DSH 独立空间',
    noNeedRecheck: '当前无需检查微信读书登录',
    unverifiableLoginResult: '微信读书书架未返回可验证的登录结果',
    guardRapidGap: '距离上次手动同步仅 {seconds} 秒',
    guardRecentBurst: '近 10 分钟内已手动请求 {count} 次',
    guardLargeFullSync: '本次将全量重拉 {count} 本书目',
    guardFullSyncCooldown: '24 小时内已执行过整架覆盖重拉',
    guardWarningJoiner: '，',
    guardWarningBody:
      '{reasons}。短时高频访问微信读书接口可能触发临时限流或掉线，建议优先使用增量同步或稍后再试；如确需执行可点击「已知晓风险，继续操作」。',
    jobInterruptedMessage: '宿主已结束此批同步，已入库的书籍可继续使用。',
    invalidJobId: '无效的同步批次',
    coolingDown: '微信读书连接仍在冷却中',
    cannotResumeJob: '此批次无法继续，请重新发起增量同步',
    syncIncomplete: '微信读书同步未完成',
    scheduledDisabled: '定时同步已关闭',
    defaultBookTitleFailure: '微信读书书目',
    syncFailedFallback: '同步失败',
  },

  vault: {
    lexicon: {
      harnessDef1: 'n. 智能体运行基座 / 执行挂载架（在 AI 领域指统一编排模型、工具、会话日志与插件生命周期的宿主系统）',
      harnessDef2: 'v. 驾驭，利用并整合（力量或资源）',
      cordisDef1: 'n. 基于可逆副作用（Effect）与依赖注入的时空可组合插件微内核框架',
      synapseDef1: 'n. 神经元突触；在 ReadingSpace 中指连接零散阅读摘录与深度思考提问的「速记板」',
      zettelkastenDef1: 'n. 卢曼卡片盒笔记法：强调原子化卡片、用自己的话重述，以及卡片之间的网络化双向链接',
      idempotentDef1: 'adj. 幂等的：同一操作执行一次与重复执行多次产生的系统状态结果完全一致',
    },
    webArticleDefaultTitle: '网页精读文章',
    wereadNotesDefaultTitle: '微信读书笔记',
    standaloneDirMissing: '找不到独立空间目录，请在「设置 → 存储与备份」重新选择',
    personalSpaceName: 'ReadingSpace 个人空间',
    wereadDefaultChapter: '精选划线与想法',
    wereadStatHighlights: '共 {count} 条划线',
    wereadStatDoodles: '{count} 幅涂鸦笔记',
    wereadStatThoughts: '{count} 条想法',
    wereadStatJoiner: '、',
    wereadSyncHeader: '> 来源：微信读书在线同步{authorPart} · {stats}',
    wereadAuthorPart: ' · 作者：{author}',
    wereadDoodleAlt: '涂鸦笔记',
    wereadThoughtLine: '**想法批注**{datePart}：{content}',
    webSourceLinkLine: '> 原文链接：{url}{authorPart}',
    webSourceAuthorPart: ' · 来源/作者：{author}',
    webExtractEmptyFallback: '（未能提取到正文段落，你可在浏览器复制全文后通过新建书稿粘贴导入）',
    obsidianImportBinaryForbidden:
      '当前处于外部 Obsidian 挂载只读保护模式，请在原库目录放入文件或切回 DSH 独立空间导入',
    binaryOnlyPdfEpub: '二进制藏书导入仅支持 .pdf 或 .epub 格式',
    pdfSummary: 'PDF 文献（{sizeMb} MB）',
    epubSummaryFallback: 'EPUB 电子书',
    epubSummaryChapters: 'EPUB 电子书 · 共 {count} 章{publisherPart}',
    obsidianDeleteArchiveForbidden: '当前目录为外部 Obsidian 知识库，禁止在此删除原库文献',
    obsidianBatchDeleteArchiveForbidden: '当前目录为外部 Obsidian 知识库，禁止在此批量删除原库文献',
    obsidianBatchUpdateStatusForbidden: '当前目录为外部 Obsidian 知识库，禁止在此批量修改原库文献状态',
    obsidianUpdateTagsForbidden: '当前目录为外部 Obsidian 知识库，无法修改原库文献标签',
    pdfPageHeading: '### 第 {page} 页\n{text}',
    obsidianEssenceWriteForbidden:
      '安全保护拦截：当前处于外部 Obsidian 知识库挂载模式，禁止直接向外部库写入整理长文；请切回 DSH 独立空间',
    invalidArchiveIdForEssence: '无效的文献 ID，无法保存整理长文',
    archiveNotFound: '未找到文献 "{id}"',
    essenceBodyRequired: '整理长文正文不能为空',
    obsidianEssenceDeleteForbidden: '安全保护拦截：当前处于外部 Obsidian 知识库挂载模式，禁止删除整理长文',
    invalidEssencePath: '整理长文路径无效',
    essenceTitleWithBook: 'AI 整理笔记 · 《{title}》',
    essenceTitleFallback: 'AI 整理笔记 · {target}',
    dshSessionDefaultTitle: 'DSH 对话记录',
    obsidianDeleteHighlightForbidden:
      '当前目录为原 Obsidian 知识库，为保护原 Obsidian ReadingSpace 数据，禁止在此删除原库卡片',
    obsidianBatchUpdateHighlightForbidden: '外部 Obsidian 库挂载只读保护：请切回 DSH 独立空间进行批量修改',
    obsidianBatchDeleteHighlightForbidden: '当前目录为原 Obsidian 知识库，禁止在此批量删除原库卡片',
    obsidianPurgeGuard: '安全保护拦截：检测到 .obsidian 目录，绝不在原 Obsidian 知识库内执行导入清理',
    obsidianMediaWriteForbidden: '外部 Obsidian 库只读保护：禁止直接向原库写入媒体文件，请使用 DSH 独立空间',
    imageEmpty: '图片数据不能为空',
    imageDecodedEmpty: '图片解码后内容为空',
    imageTooLarge: '单张图片不能超过 12 MB',
    obsidianEditCommentForbidden: '外部 Obsidian 库挂载只读保护：禁止直接修改原库批注',
    obsidianEditCardImagesForbidden: '外部 Obsidian 库挂载只读保护：禁止直接修改原库卡片附图',
    obsidianDeleteCommentForbidden: '外部 Obsidian 库挂载只读保护：禁止在 DSH 内删除原库批注',
    quickNoteDefaultTitle: '闪念速记',
    imageAltN: '附图 {n}',
    obsidianDeleteQuickNoteForbidden: '外部 Obsidian 库保护模式：禁止在 DSH 内删除原库笔记',
    synapseSnippetDefault: '速记片段',
    synapseMergedTitle: '合并片段 ({count}) · {preview}',
    todoDefaultTitle: '阅读待办',
    ideaDefaultTitle: '灵感闪念',
    synapseConvertSourceQuote: '{content}\n\n> 来源：《{sourceTitle}》',
    synapseConvertDefaultSource: '速记板转存',
    quickNoteNotFound: '未找到该闪念或待办条目',
    untitledNode: '未命名节点',
    untitledMindMap: '未命名思维导图',
    obsidianVisualChartForbidden: '外部 Obsidian 库只读保护：图表修改仅在 DSH 独立知识库内可用',
    visualChartDeleted: '此图表已删除',
    visualChartInvalidId: '图表编号无效',
    visualChartInvalidContent: '图表内容为空或未通过安全校验',
    untitledVisualChart: '未命名可视化图表',
    obsidianDeleteMindMapForbidden: '当前目录为外部 Obsidian 知识库，禁止在此删除原库思维导图',
    highlightNotFound: '未找到高亮卡片: {id}',
    defaultExcerptSource: '阅读摘录',
    mindMapTitleSuffix: '{source} 思维导图',
    defaultRootTopic: '核心主题',
    defaultExcerptNodeText: '摘录要点',
    mergedNodeNoteWithComment: '{quote}（批注：{comment}）',
    newMindMapDefaultTitle: '新建思维导图',
    newNodeDefaultText: '新增节点',
    obsidianModifyMarksForbidden: '外部 Obsidian 库保护模式：禁止修改外部库标记',
    highlightCardNotFound: '未找到对应的摘录卡片',
    flashcardQuoteHeading: '**摘录原文**',
    flashcardCommentsHeading: '**批注与思考**',
    obsidianDeleteMarksForbidden: '外部 Obsidian 库保护模式：禁止删除外部库标记',
    mermaidFallbackNode: '节点',
    lookupRelatedSummary:
      '知识库内共检索到 {count} 处包含「{term}」的上下文语境摘录。可点击「让 AI 深度解析」结合当前段落推导精确释义。',
    obsidianClearActivityForbidden: '外部 Obsidian 库保护模式：禁止在 DSH 内清空原库阅读统计与打卡记录',
    obsidianDeletePomodoroForbidden: '外部 Obsidian 库保护模式：禁止在 DSH 内删除原库专注记录',
    obsidianClearPomodoroForbidden: '外部 Obsidian 库保护模式：禁止在 DSH 内清空原库专注记录',
    obsidianBackupImportForbidden:
      '安全保护拦截：当前处于外部 Obsidian 知识库挂载模式，禁止在此导入全库备份覆盖原库；请先切回 DSH 独立空间',
    invalidBackupBundleFormat: '无效的备份文件格式：缺少 readingspace.dsh.backup 标识',
    restoredArchiveTitle: '恢复文献',
    restoredNoteFallback: '恢复笔记',
    obsidianBackupZipImportForbidden:
      '安全保护拦截：当前处于外部 Obsidian 知识库挂载模式，禁止在此导入全库备份包覆盖原库；请先切回 DSH 独立空间',
    unzipBackupFailed: '解压全库备份包失败：{detail}',
    invalidBackupZipNoManifest: '无效的全库备份压缩包：未找到 backup-bundle.json 清单文件',
    invalidBackupZipParseFailed: '备份包内的 backup-bundle.json 解析失败',
    webClipDefaultTitle: '网页剪藏',
    webClipSourceLine: '> 来源：{url}',
    webClipCommentLine: '\n>\n> — 批注：{comment}',
    webClipSnapshotHeading: '## 正文快照',
    mnExcerptFallback: '摘录',
    obsidianWeReadImportForbidden: '外部 Obsidian 库挂载只读保护：请切回 DSH 独立空间导入微信读书笔记',
    wereadParseEmpty: '未能从输入文本中识别出有效的微信读书划线或想法，请粘贴微信读书「复制到剪贴板」的笔记全文',
    wereadImportHeader: '> 来源：微信读书笔记导入{authorPart} · 共 {highlights} 条划线{thoughtsPart}',
    wereadImportThoughtsPart: '、{count} 条想法',
    wereadImportSummary: '微信读书导入 · {chapters} 个章节 · {highlights} 条划线{thoughtsPart}',
    wereadImportSummaryThoughts: ' · {count} 条想法',
    wereadSyncStandaloneOnly: '微信读书同步只能写入 DSH 独立空间',
    wereadProgressStandaloneOnly: '微信读书进度只能写入 DSH 独立空间',
    localArchiveChanged: '本地藏书文献已变更，请刷新微信读书书架',
    wereadAvatarDownloadFailed: '微信读书公众号头像下载失败',
    wereadAvatarWriteFailed: '公众号头像未写入本地藏书文献',
    obsidianWeReadSyncForbidden: '外部 Obsidian 库挂载只读保护：请切回 DSH 独立空间同步微信读书笔记',
    wereadBookReviewsHeading: '## 整书书评',
    wereadReviewStars: '**推荐评分** {stars} / 5',
    wereadNoNotesYet: '本书尚无同步的划线、涂鸦或想法。',
    wereadOnlineSummary:
      '微信读书 · {chapters} 章 · {highlights} 条划线{doodlesPart} · {thoughts} 条想法{reviewsPart}',
    wereadOnlineSummaryDoodles: ' · {count} 幅涂鸦',
    wereadOnlineSummaryReviews: ' · {count} 篇书评',
    obsidianWeReadResolveForbidden: '外部 Obsidian 库挂载只读保护：请切回 DSH 独立空间处理同步卡片',
  },
} as const
