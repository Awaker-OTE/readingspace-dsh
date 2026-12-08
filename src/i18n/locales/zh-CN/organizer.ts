/** zh-CN AI Note Organizer settings, auth/config cards, symbol presets & skill model. */
export const organizer = {
  common: {
    bookTitle: '《{title}》',
    listSep: '、',
    none: '（无）',
    categoryMargin: '边栏标记',
    categoryInline: '正文标记',
    styleHighlight: '高亮',
    styleUnderline: '下划线',
    styleWavy: '波浪线',
    collapse: '收起',
    expand: '展开',
    cancel: '取消',
    delete: '删除',
    saving: '正在保存…',
    restoreDefault: '恢复默认',
  },

  tags: {
    doodleTag: '涂鸦笔记',
    illustrationAnchor: '插图',
    aiOrganizeTag: 'AI笔记整理',
    todoActionTag: '笔记整理行动',
  },

  templateVariables: {
    symbolTable: {
      label: '符号词典表',
      description: '自动注入当前启用的全部标注符号与处理规则',
    },
    judgmentRules: {
      label: '判读准则',
      description: '自动注入通用判读与个人批注优先准则',
    },
    outputPreference: {
      label: '保存偏好',
      description: '自动注入用户设定的确认策略与默认保存目标',
    },
    visualLayoutGuide: {
      label: '可视化版式规范',
      description: '自动注入用户偏好的笔记看板版式与纯 CSS 安全约束',
    },
    scopeSummary: {
      label: '范围摘要',
      description: '说明当前整理对象（单本书籍或勾选卡片集合）',
    },
  },

  outputTargets: {
    visualEssence: {
      label: '笔记看板（可视画布）',
      shortLabel: '笔记看板',
      description: '生成交互式可视化笔记看板，沉淀至「可视画布」并与原书双向互跳',
    },
    markdownDoc: {
      label: '整理长文（挂载原书）',
      shortLabel: '整理长文',
      description: '生成结构化 Markdown 整理长文，挂载于原书名下直达沉浸阅读与听书',
    },
    cardEnrich: {
      label: '卡片清洗与涂鸦补全',
      shortLabel: '卡片治理',
      description: '经确认后剔除测试/重复噪音卡，并将涂鸦右半页原文与手写字补回卡片批注',
    },
    quicknoteTodo: {
      label: '行动项转阅读待办',
      shortLabel: '转入待办',
      description: '将 □ 行动待办与实施意图协议同步写入「闪念速记 → 阅读待办」',
    },
    mindmap: {
      label: '同步书籍思维导图',
      shortLabel: '生成导图',
      description: '同步生成或更新本书骨架思维导图并关联原摘录卡片',
    },
  },

  visualLayouts: {
    bentoPoster: {
      label: '总览看板（推荐）',
      shortLabel: '总览看板',
      description: '模块化网格展示核心论点、手写批注、疑问与行动项',
      promptSpec:
        '采用多模块网格「总览看板」版式：核心论点大卡跨 7-8 列配 20-22px 衬线粗体，关键量化指标用 24-28px 等宽大数字，穿插简洁内联 SVG 图解与手写批注高光卡，底部放疑问问答与行动清单；用纯 CSS `<input type="radio">` 提供「总览 / 问答自测 / 行动与治理」视图切换。',
    },
    mentalModelAtlas: {
      label: '图解卡片',
      shortLabel: '图解卡片',
      description: '一卡一概念，配简洁逻辑图与出处锚点',
      promptSpec:
        '采用「图解卡片」版式（2 列或自适应卡片网格）：提炼全书为 4-6 张概念图解卡，每张卡配一幅极简高对比几何内联 SVG 逻辑图（曲线、拆解图、回路、四象限等）、一句核心结论、原书页码锚点与个人批注。',
    },
    swissCornell: {
      label: '康奈尔双栏',
      shortLabel: '康奈尔双栏',
      description: '左栏线索索引与符号目录，右栏论点梳理与批注',
      promptSpec:
        '采用「康奈尔双栏」版式（左侧 ~30% 线索索引栏 + 右侧 ~70% 主论述栏）：左栏固定文献档案、提纯指标与符号线索目录，右栏呈现核心论点、重点引文、书边手写批注与可折叠解答。',
    },
    timelineRecall: {
      label: '脉络自测',
      shortLabel: '脉络自测',
      description: '按阅读顺序串联思考脉络，右侧可折叠自测问答',
      promptSpec:
        '采用「脉络自测」双栏版式：左栏按原书章节顺序串联用户的批注发问与关键思考节点，右栏将疑问、难点与自测题排成 `<details><summary>` 折叠抽认卡并配 `<input type="checkbox">` 行动勾选框。',
    },
  },

  scopeRulePresets: {
    sentence: {
      label: '单句 / 划线范围',
      value: '覆盖或紧邻的词句即范围边界',
    },
    paragraph: {
      label: '整段范围',
      value: '标记所在整段内容',
    },
    autoPosition: {
      label: '按位置自动判断（标题→整节 / 段首→整段 / 句旁→该句）',
      value: '画在文字外侧，按所在位置自动判断对应节、段或单句',
    },
    circled: {
      label: '圈画区域（正文标记）',
      value: '线条或圆圈围住的文字区域即完整范围边界',
    },
    locationOnly: {
      label: '仅作位置/进度参考',
      value: '就地记录位置、页码或日期参考',
    },
  },

  symbols: {
    ebookCore: {
      symbol: '高亮',
      label: '核心要点',
      scopeRule: '覆盖或紧邻的词句即范围边界',
      actionPrompt: '归入「核心要点」，提炼完整论点断言并保留出处章节',
    },
    ebookEvidence: {
      symbol: '下划线',
      label: '关键论据',
      scopeRule: '覆盖或紧邻的词句即范围边界',
      actionPrompt: '归入「关键论据与案例」，挂在对应论点下作为事实与数据支撑',
    },
    ebookQuestion: {
      symbol: '波浪线',
      label: '疑问存疑',
      scopeRule: '覆盖或紧邻的词句即范围边界',
      actionPrompt: '归入「疑问与思考」，给出底层机制解答或隐含前提边界剖析',
    },
    ebookThought: {
      symbol: '批注',
      label: '个人想法与行动',
      scopeRule: '标记所在整段内容',
      actionPrompt: '优先原样保留个人想法与灵感，含行动意图时提炼为可执行待办',
    },
    paperStar: {
      label: '核心重点',
      scopeRule: '画在文字外侧，按所在位置自动判断对应节、段或单句',
      actionPrompt: '归入「核心要点」，提炼关键结论并保留出处页码',
    },
    paperQuestion: {
      label: '疑问待解',
      scopeRule: '画在文字外侧，按所在位置自动判断对应节、段或单句',
      actionPrompt: '归入「疑问解答表」，补充背景并给出清晰解答',
    },
    paperAlert: {
      label: '重要提醒',
      scopeRule: '画在文字外侧，按所在位置自动判断对应节、段或单句',
      actionPrompt: '归入「亮点与警示」，突出关键转折、反直觉观点或易错点',
    },
    paperTerm: {
      label: '关键术语',
      scopeRule: '覆盖或紧邻的词句即范围边界',
      actionPrompt: '归入「术语词表」，给出简洁定义、语境含义与相关概念对比',
    },
    paperTodo: {
      label: '行动待办',
      scopeRule: '标记所在整段内容',
      actionPrompt: '归入「行动清单」，整理为可执行步骤并支持转入阅读待办',
    },
    paperQuote: {
      label: '金句摘录',
      scopeRule: '覆盖或紧邻的词句即范围边界',
      actionPrompt: '保留值得复读与引用的原句及出处，必要时补充一句解读',
    },
    acadRq: {
      label: '研究问题',
      scopeRule: '标记所在整段内容',
      actionPrompt: '归入「研究问题与动机」，提炼核心问题、研究空白与假设',
    },
    acadMethod: {
      label: '核心方法',
      scopeRule: '画在文字外侧，按所在位置自动判断对应节、段或单句',
      actionPrompt: '归入「方法与机制」，梳理框架流程、变量设定与创新点',
    },
    acadFinding: {
      label: '实验结论',
      scopeRule: '标记所在整段内容',
      actionPrompt: '归入「关键发现与数据」，保留核心指标、对比结果与统计结论',
    },
    acadLimit: {
      label: '局限与存疑',
      scopeRule: '覆盖或紧邻的词句即范围边界',
      actionPrompt: '归入「局限性与批判分析」，点明前提假设、样本偏差与反例边界',
    },
    acadCite: {
      label: '关键引文',
      scopeRule: '覆盖或紧邻的词句即范围边界',
      actionPrompt: '归入「可复用引文与术语」，保留原句与页码方便后续写作引用',
    },
    acadAction: {
      label: '后续跟进',
      scopeRule: '标记所在整段内容',
      actionPrompt: '归入「后续研究与复现待办」，转为具体可勾选阅读或实验任务',
    },
  },

  presets: {
    ebookMinimal: {
      title: '电子书通用示例（4 项）',
      badge: '默认推荐',
      description: '直接对应现有高亮、下划线、波浪线与批注，开箱即用无需记忆复杂符号',
      judgmentRules:
        '1. 按电子标注样式分流：高亮对应核心要点，下划线对应论据案例，波浪线对应疑问与思辨。\n2. 个人想法优先：每条手动批注与空白处手写文字均完整保留原意，含追问或计划时自动归入问答或待办。\n3. 手写标记参考：如存在手绘符号或圈画，结合已启用标注符号表与邻近上下文归类。',
    },
    paperGeneral: {
      title: '纸书 / 手写通用示例（6 项）',
      badge: '涂鸦/手写',
      description: '常见通用读书符号示例（★ 重点、? 疑问、! 提醒、○ 术语、□ 待办、— 金句），可自由增删',
      judgmentRules:
        '1. 边栏标记与正文标记结合：文字外侧符号指示处理意图，正文划线或圈画限定具体内容范围。\n2. 个人手写批注优先：空白处手写文字完整保留原样，含追问时同时归入疑问解答。\n3. 可按个人读书习惯自由删改符号或通过「让 AI 帮我定制」生成专属规则。',
    },
    academic6: {
      title: '学术文献精读示例（6 项）',
      badge: '论文/研究',
      description: '聚焦研究问题、核心方法、实验结论、局限存疑、关键引文与后续跟进',
      judgmentRules:
        '1. 按学术论证结构分流：区分研究问题（RQ）、方法机制、实证数据与局限边界。\n2. 引文严格保留出处页码与原始表述，方便后续写综述直接引用。\n3. 对局限存疑处补充替代解释或潜在反例，后续待核查事项转为行动清单。',
    },
  },

  modes: {
    symbolStructured: {
      title: '标准分栏整理',
      shortLabel: '标准分栏',
      description: '【默认】去重洗噪 + 双页涂鸦识图补全 + 按标注符号分栏沉淀双视图整理成果（笔记看板 + 整理长文）',
      skillTemplate: `# 整理模式：标准分栏整理（深度阅读标准复盘）

{{scope_summary}}

## 1. 数据拉取与多模态识图核查
1. 必须先调用 \`rs_get_note_organize_bundle\` 获取目标书籍或选中卡片的结构化摘录、电子样式、噪音预筛清单、涂鸦原图本地绝对路径及本地 OCR 预提取文本（若可用）。
2. 当存在涂鸦原图（\`absImagePath\`）时：
   - 若当前会话模型支持多模态视觉理解（Vision），请逐张核查关键涂鸦原图（特别是 \`needsRightPageCompletion: true\` 的双页横屏图），补全右半页被圈画的印刷原文与空白处手写批注，并结合下方符号表识别手绘标记。
   - 若为纯文本模型且 \`ocrText\` 可用，结合本地 OCR 文本与已有划线上下文推理补全；若图片均无法解析，安全执行纯文本无损降级，并在顶部元信息中明确注明未解析涂鸦张数，绝不臆造未看到的文字。

## 2. 标注符号体系（动态同步用户设置）
{{symbol_table}}

### 通用判读准则
{{judgment_rules}}

## 3. 双视图整理质量标准
- **整理长文（Markdown 挂载于原书名下）**：
  1. 顶部元数据表 + \`> [!IMPORTANT]\` 三句话全书执行摘要；
  2. **一、我的批注与想法**：表格原样保留用户所有手写批注与原创想法、出处定位与延伸思考；
  3. **二、核心论点体系**：小节标题写成清晰完整的结论断言句，原书引文仅对最关键句眼加粗；
  4. **三、疑问与概念解答表**：双栏结构，左栏放触发问题或术语，右栏给出机制解答与语境辨析；
  5. **四、存疑与边界思考**：针对存疑标记剖析隐含前提、反例条件与适用边界；
  6. **五、行动清单**：采用「触发场景 → 具体动作」复选框清单，便于确认后转入阅读待办；
  7. **六、原卡片池治理核对单**：清晰列出拟清理的测试/重复/残缺噪音卡与拟补全涂鸦批注卡，绝不未经确认擅自删卡。
- **笔记看板（沉淀至「可视画布」板块 \`kind: "essence"\`）**：
  - {{visual_layout_guide}}
  - 严格遵守安全沙盒约束：零 \`<script>\`、零外链资源，全部使用宿主亮暗自适应 CSS 变量（\`--color-background-primary/secondary\`、\`--color-text-primary/secondary/tertiary\`、\`--color-border-tertiary\`）与纯 CSS 交互（\`<input type="radio">\`、\`<details>\`、\`<input type="checkbox">\`）。

## 4. 预览与保存确认协议
{{output_preference}}
- 在执行任何写入/删除前，**先在对话中给出清晰的清洗建议与分栏整理摘要，并调用 \`rs_propose_note_organization\` 渲染交互式预览与保存确认卡**，让用户自由勾选要保存的笔记看板、整理长文、噪音清理项、批注补全项与待办后一键确认；若用户在后续对话以文字明确确认，也可调用 \`rs_apply_note_organization\` 执行原子保存。`,
    },
    cleanAndEnrich: {
      title: '清洗与补全',
      shortLabel: '清洗补全',
      description: '专项排查测试卡、跨页重复涂鸦、rv- 双出与截断残句，将双页涂鸦右半页原文与手写字回写卡片批注并规整 #标签',
      skillTemplate: `# 整理模式：清洗与补全（卡片池治理优先）

{{scope_summary}}

## 1. 数据核查
- 先调用 \`rs_get_note_organize_bundle\` 拉取全部卡片、\`noiseCandidates\` 噪音预筛结果与 \`doodleCandidates\` 涂鸦图片清单。
- 结合多模态识图或本地 OCR 预提取文本，核对每张涂鸦图是否存在“左半页锚点缺失右半页核心圈画与手写批注”的盲区。

## 2. 符号识别与标签规整参考
{{symbol_table}}

### 判读准则
{{judgment_rules}}

## 3. 治理产出要求
1. **噪音清理核对单**：逐条核实手写测试卡、重复旧涂鸦图、\`rv-\` 同句双出卡及无意义截断半句，给出「保留建议 vs 清理建议」与简短理由。
2. **双页涂鸦原位补全方案**：为每张信息残缺的涂鸦卡拟定清晰转录批注（区分「[右页圈画原文]」与「[手写批注]」），使纯文本全域检索可直接命中。
3. **主题 #标签规整**：将冗长章节名标签规整为 2-4 字可跨书复用的核心主题标签。
4. 可按需附带简洁版整理长文与可视化笔记看板。

## 4. 确认与执行
{{output_preference}}
- 调用 \`rs_propose_note_organization\` 展示完整的待删噪音卡勾选单与待补全卡片清单，由用户逐项核对确认后再落盘；严禁未经确认直接删除任何原始卡片。`,
    },
    insightSynthesis: {
      title: '主题重构',
      shortLabel: '主题重构',
      description: '打破原书目录顺序，以手写灵感与个人批注为主干重组论据，并交叉检索知识库内关联藏书文献形成专题输出',
      skillTemplate: `# 整理模式：主题重构（面向写作与跨书研究）

{{scope_summary}}

## 1. 收集本书素材并跨库联查
1. 调用 \`rs_get_note_organize_bundle\` 读取本书摘录、手写批注与涂鸦信息。
2. 提取用户批注与重点标记中的核心母题，主动调用 \`rs_search_knowledge\` 在整个 ReadingSpace 知识库中检索可交叉印证、形成张力对比的其他藏书文献与历史摘录。

## 2. 符号语义参考
{{symbol_table}}

### 判读准则
{{judgment_rules}}

## 3. 主题重构标准
1. **打破原书章节顺序**：以用户的 3-5 个核心洞察/追问为主干重组全文，明确标注「原书命题（Author Claim）」「我的延伸推演（My Synthesis）」与「跨书交叉印证（Cross-Book Link）」。
2. **突出可复用写作素材**：重点展开原创想法与高价值引文，给出可直接进入写作大纲的论证骨架。
3. **双视图成果**：同时准备结构化专题 Markdown 整理长文与高对比可视化主题矩阵看板（{{visual_layout_guide}}）。

## 4. 预览与保存确认
{{output_preference}}
- 先在对话中呈现主题重构大纲与跨书连接发现，并调用 \`rs_propose_note_organization\` 供用户预览确认后保存。`,
    },
    onePageBrief: {
      title: '一页速览',
      shortLabel: '一页速览',
      description: '轻阅读与考前/会前快速回看：一句话本质 + 三段式核心逻辑 + Top 5 关键原句 + 3 条即用行动点 + 单屏总览卡',
      skillTemplate: `# 整理模式：一页速览（高信噪比 3 分钟复盘）

{{scope_summary}}

## 1. 素材拉取
- 调用 \`rs_get_note_organize_bundle\` 拉取目标卡片（自动忽略噪音测试卡，重点抓取高优先级标记与个人批注）。

## 2. 符号速览参考
{{symbol_table}}

### 判读准则
{{judgment_rules}}

## 3. 一页速览产出结构
1. **一句话本质**：不超过 40 字点透全书底层问题与解法。
2. **三段式核心逻辑**：问题根源 → 核心机制 → 适用边界（每段不超过 3 行）。
3. **Top 5 关键原句与我的批注**：保留最值得重读的 5 处高密度摘录与个人批注。
4. **3 条立即可用的行动点**：采用「触发场景 → 动作」格式，可直接转入阅读待办。
5. **单屏极简笔记看板**：{{visual_layout_guide}}（篇幅克制、一眼看清全貌）。

## 4. 预览与确认保存
{{output_preference}}
- 在对话中输出简洁速览，并调用 \`rs_propose_note_organization\` 供用户一键确认沉淀至可视画布与整理长文。`,
    },
    paperPhotoScan: {
      title: '纸书拍照整理',
      shortLabel: '纸书拍照',
      description: '面向纸质书实拍照片：纯像素曲面拉平与保彩便利贴去底 + 全量手写原始档案 + 左书页打点对照与总览双视角看板',
      skillTemplate: `# 整理模式：纸书拍照整理（纸质书实拍与电子书体系统一合流）

{{scope_summary}}

## 1. 书页原片预处理与证据保真边界（前段分流）
1. **输入识别**：本模式专门处理用户直接上传或挂载在摘录卡片附件中的**纸质书实拍照片**（整页、半页、局部段落、图表或便利贴特写均按用户实际拍摄目标范围处理，不强求四边齐全或页码入镜）。
2. **纯像素拉平与局部证据裁切**：
   - 若本机已检测到纯像素书页拉平工具（环境变量 \`READINGSPACE_SCAN_SCRIPT\` 或 PATH 中的 \`scan-book-page\`），优先运行该工具对实拍照片执行**无生成式重绘的文字行曲面展平、去边缘手指/书缝与 Lab 分区保彩白底归一化**（\`--preset color-scan\` 保黄色便利贴与彩笔，纯黑白文字页可用 \`--preset crisp-gray\`），并同步裁取每处标注的高清原像素局部图；
   - 若未安装本地拉平脚本，可直接使用多模态视觉模型读取原片或运行轻量原像素纠偏；**严禁用生成式生图/重绘结果作为 OCR 识字依据或冒充原始笔迹局部证据**。
3. **跨库原书校核（可选）**：先通过 \`rs_search_knowledge\` 或 \`rs_list_archives\` 检查本地知识库是否已收藏同书 EPUB / PDF；若有，可用于辅助核对模糊印刷字与准确页码，但不得把原书正文覆盖到照片未拍摄或便利贴遮挡的区域。
4. **全量登记与不确定性标注**：登记本次拍摄范围内全部可见标记（划线、圈画、问号、箭头、便利贴、图表批注），不筛选丢弃；不猜补便利贴遮挡的非目标印刷文字；无法可靠辨认的手写字迹明确标注「待核」。

## 2. 标注符号体系（与电子书模式共用动态设置）
{{symbol_table}}

### 通用判读准则
{{judgment_rules}}

## 3. 后段统一合流：双视图输出标准
- **整理长文（Markdown 挂载于原书名下）**：
  1. 顶部元数据表（书名、页码范围、扫描处理方式、符号口径）+ \`> [!IMPORTANT]\` 三句话执行摘要；
  2. **一、原始阅读档案（证据层）**：按页码顺序完整列出每处标注编号（如 \`P027-01\`）、原像素局部图引用、准确原文摘录、标记形态与手写原样（不覆写历史记录）；
  3. **二、我的手写思考与原书对话**：突出便利贴与空白处手写追问，明确区分作者观点、用户批注与 AI 分析；
  4. **三、核心论点体系**：小节标题写成完整观点断言句，引文仅对决定性句眼加粗；
  5. **四、疑问与概念解答表**：康奈尔双栏线索问答（左栏触发问题与页码 ｜ 右栏底层机制与正面解答）；
  6. **五、存疑与边界护栏**：拆解观点成立前提与失效反例边界；
  7. **六、行动清单**：按「触发场景 → 具体动作」整理可转入阅读待办的复选框。
- **笔记看板（沉淀至「可视画布」板块 \`kind: "essence"\`）**：
  - 采用 **纯 CSS 零脚本双视角切换结构**（\`<input type="radio">\` + \`<label>\`，零 \`<script>\`、零外链资源、全宿主亮暗主题变量）：
    - **视角一「逐页打点对照」**：宽屏左侧 \`position: sticky\` 整页扫描图叠加 \`.pin\` 编号圆点（附纯 CSS \`<input type="checkbox">\` 隐藏/显示开关防遮字），右侧并排解读卡片（同卡内嵌原文句眼、手写原样、\`<details>\` 高清原像素局部图与 AI 精解，点圆点通过 \`:target\` 高亮对应卡片）；窄屏自动单栏；
    - **视角二「总览与自测」**：遵循 {{visual_layout_guide}} 呈现核心论点、手写高光、\`<details><summary>\` 主动回忆问答卡与边界护栏；
    - 后续新增书页时保持多页累积，不丢弃既有已收录页。

## 4. 预览与确认保存
{{output_preference}}
- 先在对话中呈现原始档案核对摘要与整理预览，再调用 \`rs_propose_note_organization\` 生成交互式保存确认卡（若该纸质书尚未在藏书架建档，可先询问创建书籍档案或挂入已有藏书后再写入）。`,
    },
  },

  defaults: {
    fallbackScopeRule: '按落点判范围',
    fallbackActionPrompt: '归入「{label}」',
  },

  patchDiff: {
    switchPreset: '切换符号预设包为「{title}」',
    replaceSymbols: '替换为 {count} 项定制标注符号',
    removeSymbols: '移除符号：{labels}',
    updateSymbol: '更新符号「{symbol} {label}」→ {action}',
    addSymbol: '新增符号「{symbol} {label}」→ {action}',
    updateJudgmentRules: '更新通用判读准则',
    updateMode: '优化整理模式「{title}」',
    addMode: '新增整理模式「{title}」',
    setDefaultMode: '默认整理模式设为「{title}」',
    setDefaultVisualLayout: '默认可视化版式设为「{label}」',
    setSaveBehaviorAsk: '保存方式设为「先预览再确认」',
    setSaveBehaviorDefault: '保存方式设为「按默认勾选确认」',
    setDefaultTargets: '默认保存目标调整为：{labels}',
    keepCurrent: '保持当前配置结构并刷新 AI 笔记整理规则',
  },

  aiCustomizePrompt: {
    optimize:
      '请帮我优化 ReadingSpace 的「AI 笔记整理」配置（标注符号库、整理模式与看板版式）。\n- 当前已启用 {count} 项符号：{symbols}\n- 当前默认模式：{modeTitle} | 默认版式：{layoutLabel}\n1. 请先用 1~2 个简短问题（可调用选择题或简洁提问）确认我想保留、精简或新增哪些习惯，以及偏好的输出风格。\n2. 收集我的想法后，请调用 `rs_propose_note_organizer_config` 在回答末尾展示「配置预览与确认卡」让我核对并一键应用（如我用文字直接确认，也可调用 `rs_update_note_organizer_config` 直接保存生效）。',
    onboard:
      '请作为我的 ReadingSpace「AI 笔记整理」配置向导，帮我定制一套贴合我个人阅读习惯的标注符号库与整理模式。\n1. 请先通过 2~3 个简洁问题（推荐用交互选择题或简短选项）了解我：\n   - 平时主要怎么读书做笔记？（纯电子书划线 / 微信读书手写涂鸦 / 纸质书拍照批注 / 学术 PDF 精读 / 混合）\n   - 整理完笔记最看重什么？（快速复习要点 / 疑问解答与自测 / 行动清单转化 / 跨书主题重构）\n   - 是否有个人习惯的专属符号或颜色含义，或直接选用内置预设包微调？\n2. 根据我的回答生成清晰、好上手的配置方案，并调用 `rs_propose_note_organizer_config` 在回答末尾渲染「AI 笔记整理配置预览与确认卡」，让我核对变更后一键保存生效（如我文字直接同意，也可调用 `rs_update_note_organizer_config` 直接写回设置）。',
  },

  skill: {
    emptySymbolTable: '（用户当前未启用任何标注符号，请仅按语义重要度、个人批注、疑问与行动项进行结构化归类。）',
    tableHeader: '| 序号 | 符号 / 形态 | 类别 | 语义名称 | 范围判读规则 | AI 整理动作 | 电子标注联动 |',
    outputPrefUseDefault:
      '用户偏好「按默认勾选目标拟定并在确认后写入」：默认勾选目标为【{targets}】。请在对话中清晰呈现整理预览与噪音核对单，并调用 `rs_propose_note_organization` 预勾上述目标等待用户一键确认落库。',
    outputPrefAskEveryTime:
      '用户偏好「每次落库前询问意愿」：默认参考组合为【{targets}】。请在对话中输出清洗建议与分栏预览，调用 `rs_propose_note_organization` 展示交互式落库确认卡，并用一句话明确询问用户希望保存哪些成果与是否清理噪音卡。',
    visualLayoutGuide: '默认笔记看板版式：【{label}（`{id}`）】——{spec}',
    defaultScopeSummary: '整理范围：根据用户当前指定的藏书文献（`archiveId` / 书名）或勾选的摘录卡片集合（`highlightIds`）执行。',
    otherModesHeading: '## 可切换的其他整理模式（用户显式指定时按对应模式执行）',
    otherModeItemHeading: '### 模式 `{id}` · {title}',
    title: '# ReadingSpace AI 笔记整理技能（`readingspace-note-organizer`）',
    subtitle: '> 本技能由用户在「设置与连接 → AI 模型与提示词 → AI 笔记整理」中配置的标注符号库与整理模式实时动态合成，保存即生效。',
    constraintsHeading: '## 工具协同约束',
    constraintDualInput:
      '- **双输入源自动分流（电子书/微信读书 ↔ 纸质书拍照）**：整理 ReadingSpace 藏书或微信读书同步摘录时，优先调用 `rs_get_note_organize_bundle` 一次性拉取目标书籍或选中卡片、噪音预筛清单、本地涂鸦图片绝对路径与本机 OCR 预提取文本；当用户直接上传或指定**纸质书实拍照片**要求整理时，自动切换至下方 `paper-photo-scan`（纸书拍照整理）流程完成纯像素拉平/保真识图，再与电子书模式合流生成统一的笔记看板与整理长文。',
    constraintMultimodal:
      '- **多模态与降级**：若摘录包含涂鸦图片或纸书拍照且当前模型具备视觉能力，请读取关键原图核对右半页圈画、手写批注与便利贴（OCR 与局部证据必须锚定原始像素，不以生成式重绘替代原图）；若当前模型仅支持纯文本且本机未装 OCR，则严格基于已有文字锚点与批注完成无损降级整理，并明确标注未解析图片张数。',
    constraintSafety:
      '- **保存安全红线**：优先调用 `rs_propose_note_organization` 在回答末尾展示预览与交互式保存确认卡；或在用户明确文字确认后再调用 `rs_apply_note_organization` 落盘（删除噪音卡必须显式传 `confirmCleanHighlights: true`）。严禁篡改外部 `.obsidian` 知识库文件。',
    constraintCustomize:
      '- **AI 引导定制与优化配置**：当用户希望定制、简化或修改标注符号库、整理模式或默认看板版式时，先通过 2~3 个简洁问题确认偏好，再调用 `rs_propose_note_organizer_config` 呈现配置变更预览确认卡供一键生效（若用户已用文字明确指示修改，也可调用 `rs_update_note_organizer_config` 直接写回设置并热生效）。',
    currentModeHeading: '## 当前默认执行模式：`{id}` · {title}',
  },

  ocrInstallPrompt: {
    win32:
      '请检查我当前 Windows 系统的包管理环境（如 winget 或 scoop），协助我在本地安装开源 OCR 工具 Tesseract 及其简体中文（chi_sim）、英文（eng）语言包，配置好 PATH 环境变量后运行命令验证中文识别可用。安装前请先告知我将执行的命令并征得我确认。',
    linux:
      '请检查我当前 Linux 系统的包管理环境（如 apt、dnf 或 pacman），协助我在本地安装开源 OCR 工具 Tesseract 及其简体中文（chi_sim）、英文（eng）语言包，并在安装完成后运行命令验证中文识别可用。安装前请先告知我将执行的命令并征得我确认。',
    darwin:
      '请检查我当前 macOS 系统的命令行环境（如 Homebrew），协助我在本地安装开源 OCR 工具 Tesseract 及其简体中文（chi_sim）、英文（eng）语言包，并在安装完成后运行命令验证中文识别可用。安装前请先告知我将执行的命令并征得我确认。',
  },

  chatPrompt: {
    scopeArchive:
      '请使用 `readingspace-note-organizer` 技能，按【{modeTitle}（modeId: {modeId}）】为我整理藏书《{archiveTitle}》（archiveId: `{archiveId}`）的全部摘录与批注笔记。',
    scopeSelection:
      '请使用 `readingspace-note-organizer` 技能，按【{modeTitle}（modeId: {modeId}）】为我整理以下已勾选的 {count} 张摘录卡片（highlightIds: {ids}）。',
    step1:
      '1. 请先调用 `rs_get_note_organize_bundle` 拉取完整摘录、噪音预筛与涂鸦原图/OCR 信息；笔记看板版式优先采用【{layoutLabel}（`{layoutId}`）】。',
    step2OcrReady:
      '2. 本次范围含 {count} 张涂鸦/书页快照：若当前模型支持多模态视觉请优先直读原图识别手写符号与右半页原文，也可结合工具返回的本地 OCR 辅助文本核对。',
    step2OcrMissing:
      '2. 本次范围含 {count} 张涂鸦/书页快照（本机尚未安装本地 OCR）：若当前模型支持视觉理解请直接读图补全手写批注与右半页原文；若为纯文本模型请按无损降级模式整理并在顶部标注未解析涂鸦张数。',
    step3:
      '3. 请先在回答中输出清洗建议与分栏整理预览，并调用 `rs_propose_note_organization` 生成交互式保存确认卡（经我确认后再保存笔记看板、整理长文或清理噪音卡）。',
  },

  noise: {
    doodlePlaceholder: '[涂鸦书页]',
    testCard: '疑似测试/试笔记录',
    shortFragment: '极短残缺划线（无批注）',
    duplicateReview: '与主划线重复的想法双出记录（rv-）',
    duplicateDoodle: '同章节高度重叠的旧版重复涂鸦卡',
  },

  env: {
    currentSystem: '当前系统',
    availableFallback: '可用',
    scanToolReady: '纸书纯像素拉平脚本已就绪（{command} · 支持曲面展平与保彩便利贴去底）',
    scanToolMissing: '未检测到本地纸书拉平脚本（可选配置 scan-book-page 或 READINGSPACE_SCAN_SCRIPT；无脚本时可直接用多模态视觉读原片）',
    ocrMissing: '未检测到本地 OCR（可选安装，供纯文本模型兜底识图；使用多模态视觉模型可直接读图）',
    ocrMissingChiSim: '已检测到 Tesseract（{version}），但缺少简体中文语言包 chi_sim，建议补装中文包',
    ocrReadyWithEng: '本地 OCR 已就绪（{version} · 支持 chi_sim / eng）',
    ocrReadyChiOnly: '本地 OCR 已就绪（{version} · 支持 chi_sim）',
  },

  service: {
    missingTargetError: '请指定要整理的文献 archiveId / 书名，或传入要整理的 highlightIds 卡片列表',
    defaultVisualTitleWithBook: '笔记看板 · 《{title}》',
    defaultVisualTitle: 'AI 笔记看板',
    defaultDocTitleWithBook: 'AI 整理笔记 · 《{title}》',
    defaultSelectionDocTitle: '精选卡片整理长文',
    defaultDocAuthor: 'ReadingSpace AI 笔记整理',
    skippedUnconfirmedClean: '已跳过清理 {count} 张噪音卡片：删除卡片前需先获得用户明确确认（confirmCleanHighlights: true）',
    mindMapJsonLabel: 'AI 笔记整理思维导图 rootJson',
    defaultMindMapTitleWithBook: '整理导图 · 《{title}》',
  },

  settings: {
    title: 'AI 笔记整理',
    statusBadge: '{count} 项符号生效 · {mode}',
    subtitle:
      '兼容电子书/微信读书涂鸦与纸质书拍照双模式，自动清洗噪音、补全手写批注，并生成「笔记看板」与挂载原书的「整理长文」；修改保存后即时生效，无需重启 DSH。',
    restoreAllAria: '全部恢复默认配置',
    restoreAllTitle: '恢复默认示例符号、5 套整理模式与默认版式（保留自建模式）',
    toastRestoredAll: '已恢复「AI 笔记整理」全部默认配置',

    bannerTitle: '不确定怎么配置？让 AI 问几个问题直接帮你配好',
    bannerDesc: '无需手动填表：AI 会询问你的阅读介质与复盘习惯，在对话中生成配置预览卡，确认后一键写入并立即生效。',
    aiOnboardAria: '让 AI 帮我定制笔记整理配置',
    aiOnboardTitle: '在 DSH 对话中由 AI 提问你的阅读偏好并一键配好符号库与版式',
    aiOnboardLabel: '让 AI 帮我定制',
    aiOptimizeAria: '用 AI 优化当前配置',
    aiOptimizeTitle: '把当前符号库与版式带入对话，用自然语言让 AI 帮你精简或增改',
    aiOptimizeLabel: 'AI 优化当前配置',
    composerOnboardLabel: 'AI 定制笔记整理配置',
    composerOptimizeLabel: 'AI 优化笔记整理配置',
    toastOnboardInserted: '已在 DSH 对话框填入引导指令，发送后 AI 将用 2~3 个问题帮你配好',
    toastOptimizeInserted: '已在 DSH 对话框填入优化指令，可直接补充你想调整的习惯',
    toastCustomizeCopied: '已复制 AI 定制引导提示词，粘贴到 DSH 对话发送即可',

    step1Title: '1. 选择符号参考示例（开箱即用，自定义仅存于本机）',
    customSystemBadge: '当前为本机自定义符号体系',
    applyPresetAria: '应用符号预设：{title}',
    toastPresetApplied: '已切换至「{title}」并即时生效',

    step2Title: '2. 默认整理模式',
    setDefaultModeAria: '设「{title}」为默认整理模式',
    toastDefaultModeSwitched: '默认整理模式已切换为「{title}」',

    step3Title: '3. 笔记看板默认版式',
    selectLayoutAria: '选择笔记看板版式：{label}',
    toastLayoutSwitched: '笔记看板默认版式已切换为「{label}」',

    step4Title: '4. 保存确认方式与默认保存项',
    step4Desc: '整理前都会先展示预览，删除噪音卡片始终需经你勾选确认',
    saveBehaviorGroupAria: '保存确认方式',
    saveBehaviorAsk: '每次保存前询问',
    saveBehaviorDefault: '按默认组合拟定',
    toastSaveBehaviorSwitched: '已切换保存确认方式为「{label}」',
    toastKeepOneTarget: '至少保留一项默认保存目标',
    toastTargetsUpdated: '已更新默认保存目标并即时生效',

    symbolsDrawerCollapseAria: '收起自定义标注符号库',
    symbolsDrawerExpandAria: '展开自定义标注符号库',
    symbolsDrawerTitle: '高级：自定义标注符号列表',
    symbolsDrawerStats: '已启用 {enabled}/{total} 项（边栏标记 {margin} · 正文标记 {inline}）',
    expandEdit: '展开编辑',
    symbolFilterGroupAria: '按符号位置筛选',
    filterAll: '全部 ({count})',
    filterMargin: '边栏标记 ({count})',
    filterInline: '正文标记 ({count})',
    addSymbolAria: '新增标注符号',
    addSymbolTitle: '新增一条个人习惯标注符号与 AI 处理规则',
    addSymbolLabel: '新增符号',
    restoreSymbolsAria: '恢复默认示例符号',
    restoreSymbolsTitle: '恢复默认电子书通用示例符号（保留自建符号）',
    restoreSymbolsLabel: '恢复默认示例',
    toastSymbolsRestored: '已恢复默认示例符号（保留自建符号）',

    addSymbolHeading: '新增自定义标注符号',
    fieldSymbolHint: '符号（如 ※ / !!）',
    fieldSymbolPlaceholder: '例如：※',
    fieldLabel: '含义名称',
    fieldLabelPlaceholder: '例如：金句收藏',
    fieldCategory: '标画位置',
    optionMarginFull: '边栏标记（画在文字外侧）',
    optionInlineFull: '正文标记（覆盖文字本身）',
    fieldActionPromptCore: '希望 AI 怎么整理它（核心指令）',
    fieldActionPromptPlaceholder: '例如：单独归入「金句摘录」，保留原句与作者出处方便写作引用',
    fieldScopeQuickSelect: '判读范围（常用快捷选择）',
    optionCustomRule: '自定义规则',
    fieldScopeExtra: '范围补充说明（可选）',
    cancelAddSymbolAria: '取消新增符号',
    confirmAddSymbolAria: '确认添加符号',
    confirmAddSymbolTitle: '保存并启用此自定义符号',
    confirmAddSymbolLabel: '添加并生效',
    toastSymbolRequired: '请填写符号与含义名称',
    toastSymbolEditRequired: '符号与含义名称不能为空',
    toastSymbolCreated: '已新增自定义符号「{label}」并实时生效',
    toastSymbolSaved: '已保存符号「{label}」并实时生效',
    toastSymbolReordered: '已调整符号顺序',
    toastSymbolEnabled: '已启用符号「{label}」',
    toastSymbolDisabled: '已停用符号「{label}」',
    toastSymbolDeleted: '已删除自定义符号「{label}」',

    enableSymbolAria: '启用符号 {label}',
    customBadge: '自建',
    moveUpAria: '上移符号 {label}',
    moveUpLabel: '上移',
    moveDownAria: '下移符号 {label}',
    moveDownLabel: '下移',
    editSymbolAria: '编辑符号 {label}',
    editSymbolTitle: '编辑符号规则与 AI 动作',
    editLabel: '编辑',
    deleteSymbolAria: '删除自定义符号 {label}',
    deleteSymbolTitle: '删除此自定义符号',
    aiActionLine: 'AI 动作：{action}',
    fieldSymbolForm: '符号形态',
    fieldSymbolFormPlaceholder: '例如：★ | ☆',
    fieldLabelEditPlaceholder: '例如：重点掌握',
    optionMarginShort: '边栏标记（字外）',
    optionInlineShort: '正文标记（字上）',
    fieldLinkedStyle: '联动划词样式',
    optionUnlinked: '不联动',
    fieldLinkedColor: '联动颜色',
    fieldActionPromptEdit: '希望 AI 怎么整理它（处理动作）',
    fieldActionPromptEditPlaceholder: '告诉 AI 看到此符号时如何分类与改写',
    fieldScopeQuickEdit: '判读范围（快速选择）',
    fieldScopeDetail: '判读范围详情',
    fieldScopeDetailPlaceholder: '范围判读规则',
    cancelEditSymbolAria: '取消编辑符号',
    saveSymbolAria: '保存符号修改',
    saveSymbolTitle: '保存符号并即时生效',
    saveSymbolLabel: '保存符号',

    rulesCollapseAria: '收起通用判读准则',
    rulesExpandAria: '展开编辑通用判读准则',
    rulesButtonTitle: '按标注类型分流、个人批注优先与手写标记参考规则',
    rulesCollapseLabel: '收起通用判读准则',
    rulesExpandLabel: '编辑通用判读准则',
    rulesTextareaAria: '通用判读准则',
    restoreRulesAria: '恢复默认判读准则',
    toastRulesRestored: '已恢复默认判读准则',
    saveRulesAria: '保存判读准则',
    saveRulesLabel: '保存准则',
    toastRulesSaved: '已保存通用判读准则并实时生效',

    modesDrawerCollapseAria: '收起整理模式与提示词模板',
    modesDrawerExpandAria: '展开整理模式与提示词模板',
    modesDrawerTitle: '高级：整理模式与 Skill 提示词模板',
    modesDrawerStats: '共 {count} 套模板 · 支持变量注入与实时 Skill 预览',
    addModeAria: '新建整理模式',
    addModeTitle: '新建一套自定义整理模式与提示词模板',
    addModeLabel: '新建模式',
    skillPreviewCloseAria: '关闭动态 Skill 预览',
    skillPreviewOpenAria: '预览动态 Skill',
    skillPreviewTitle: '查看当前符号词典与模式合成后的完整 readingspace-note-organizer Skill 内容',
    skillPreviewCloseLabel: '收起 Skill 预览',
    skillPreviewOpenLabel: '预览动态 Skill',

    addModeHeading: '新建自定义整理模式',
    fieldModeTitle: '模式名称',
    fieldModeTitlePlaceholder: '例如：论文方法论深挖',
    fieldModeShortLabelHint: '紧凑短名（4~6 字）',
    fieldModeShortLabelPlaceholder: '例如：论文深挖',
    fieldModeDesc: '一句话说明',
    fieldModeDescPlaceholder: '用于菜单与设置展示的简短说明',
    fieldModeTemplateAdd: '提示词模板正文（支持动态变量）',
    cancelAddModeAria: '取消新建模式',
    saveNewModeAria: '保存新建模式',
    saveNewModeLabel: '保存模式',
    newModeDefaultTemplate:
      '# 自定义整理模式\n\n{{scope_summary}}\n\n## 标注符号表\n{{symbol_table}}\n\n## 判读准则\n{{judgment_rules}}\n\n## 输出与确认\n{{visual_layout_guide}}\n{{output_preference}}',
    toastModeRequired: '请填写模式名称与模板正文',
    toastModeEditRequired: '模式名称与模板正文不能为空',
    toastModeCreated: '已新增整理模式「{title}」并实时生效',
    toastModeSaved: '已保存整理模式「{title}」并实时生效',
    toastModeDefaultSet: '已将「{title}」设为默认整理模式',
    toastModeRestored: '已恢复「{title}」默认模板',
    toastModeDeleted: '已删除自建模式「{title}」',

    defaultBadge: '默认',
    customizedBadge: '已自定义',
    customModeBadge: '自建模式',
    setModeDefaultAria: '将「{title}」设为默认整理模式',
    setModeDefaultTitle: '点击「整理笔记」时默认使用此模式',
    setModeDefaultLabel: '设为默认',
    editModeAria: '编辑「{title}」模板',
    editModeTitle: '展开并直接编辑此整理模式的 Skill 提示词模板',
    collapseModeEditor: '收起模板',
    editModeLabel: '编辑模板',
    restoreModeAria: '恢复「{title}」默认模板',
    restoreModeTitle: '将此内置模式还原为默认提示词模板',
    deleteModeAria: '删除自建模式 {title}',
    deleteModeTitle: '删除此自定义整理模式',
    fieldModeShortLabel: '紧凑短名',
    insertVariablePrompt: '点击插入动态变量：',
    insertVariableAria: '插入变量 {label}',
    fieldModeTemplateEdit: 'Skill 提示词模板',
    cancelEditModeAria: '取消编辑模板',
    saveModeAria: '保存模板并生效',
    saveModeLabel: '保存并实时生效',
    skillPreviewPrefix: '动态注入给 DSH 模型的 ',
    skillPreviewSuffix: ' 实时正文预览',

    envDrawerCollapseAria: '收起跨平台识图与本地 OCR 状态',
    envDrawerExpandAria: '展开跨平台识图与本地 OCR 状态',
    envDrawerTitle: '跨平台识图与本地 OCR 环境',
    envSummaryReady: '{platform} · 本地 OCR 已就绪',
    envSummaryFallback: '{platform} · 纯文本无损可用（可选装本地 OCR）',
    envDetecting: '正在探测本机环境…',
    viewDetails: '查看详情',
    envPlatformLine: '当前系统：{platform}（Windows / macOS、Desktop / Web 通用）',
    detectingShort: '探测中',
    recheckEnvAria: '重新探测本机 OCR 环境',
    recheckEnvTitle: '重新检查本机 Tesseract 与中文语言包状态',
    recheckingLabel: '探测中…',
    recheckLabel: '重新检测',
    toastEnvReady: '本地 OCR 环境已就绪',
    toastEnvChecked: '已完成环境探测',
    toastEnvFailed: '环境探测失败',
    channelVisionTitle: '主通道（推荐 · 多模态视觉模型）',
    channelVisionDesc: '：当 DSH 会话选用支持视觉的模型时，自动直读微信读书双页涂鸦与手写符号。',
    channelOcrTitle: '纯文本模型离线辅助（本地 OCR）',
    channelOcrPrefix: '：',
    channelOcrDetecting: '正在检测本机 tesseract 与中文语言包…',
    channelFallbackTitle: '无损降级兜底',
    channelFallbackDesc: '：未配置视觉模型且未装本地 OCR 时，仍可完整整理纯文本划线与手动批注，并清晰标注未解析涂鸦张数。',
    channelScanTitle: '纸书拍照纯像素拉平（可选）',
    channelScanPrefix: '：',
    channelScanDetecting: '正在探测本机 scan-book-page / READINGSPACE_SCAN_SCRIPT…',
    copyInstallPromptAria: '复制 AI 自助安装本地 OCR 辅助提示词',
    copyInstallPromptTitle: '复制后粘贴到 DSH 对话，由 AI 按当前操作系统逐步协助安装 Tesseract 与中文包（零外部链接）',
    copyInstallPromptLabel: '复制安装辅助提示词',
    toastInstallPromptCopied: '已复制安装辅助提示词，粘贴到 DSH 对话即可由 AI 逐步引导安装',
    toastInstallPromptExpanded: '已展开提示词，可手动选中复制',
    hideInstallPromptAria: '隐藏安装辅助提示词',
    previewInstallPromptAria: '预览安装辅助提示词',
    toggleInstallPromptTitle: '展开或收起提示词原文',
    hideInstallPromptLabel: '收起提示词',
    viewInstallPromptLabel: '查看提示词',
  },

  authCard: {
    toastSaved: '已完成 AI 笔记整理与卡片治理保存',
    sectionAria: 'AI 笔记整理 · 预览与保存：{title}',
    collapseAria: '收起整理预览',
    expandAria: '展开整理预览',
    tabsAria: 'AI 笔记整理预览分栏',
    tabVisual: '笔记看板',
    tabDoc: '整理长文',
    tabCards: '卡片治理 ({count})',
    tabActions: '待办与导图 ({count})',
    cleanSectionHeading: '拟清理噪音卡片（已选 {selected}/{total}，仅从独立空间移除）',
    enrichSectionHeading: '拟补全涂鸦转录批注 / 标签（已选 {selected}/{total}）',
    enrichCommentPrefix: '补全批注：{comment}',
    todosSectionHeading: '拟转入阅读待办（{count} 条）',
    syncMindMapPrefix: '同步思维导图：',
    targetVisual: '存入可视画布（笔记看板）',
    targetDocAttached: '挂载原书（整理长文）',
    targetDocStandalone: '保存整理长文',
    targetTodos: '转入阅读待办 ({count})',
    targetMindMap: '同步思维导图',
    footerSummary: '确认后原子保存（清理噪音卡：{clean} · 补全卡片：{enrich}）',
    confirmAria: '确认并保存 AI 笔记整理结果',
    confirmTitle: '将已勾选的笔记看板、整理长文与卡片治理方案保存入库',
    confirmLabel: '确认并保存',
    appliedHeading: '已完成 AI 笔记整理保存',
    appliedCleaned: ' · 清理噪音 {count} 张',
    appliedEnriched: ' · 补全卡片 {count} 张',
    appliedTodos: ' · 写入待办 {count} 条',
    openVisualAria: '查看笔记看板',
    openVisualTitle: '在可视画布中打开本次生成的笔记看板',
    openVisualLabel: '查看笔记看板',
    openDocAria: '阅读整理长文',
    openDocTitle: '在沉浸阅读器中打开本次生成的整理长文',
    openDocLabel: '阅读整理长文',
    openMindMapAria: '查看思维导图',
    openMindMapTitle: '打开同步生成的思维导图',
    openMindMapLabel: '查看导图',
  },

  configCard: {
    toastSaved: '已保存「AI 笔记整理」配置并立即生效（无需重启 DSH）',
    sectionAria: 'AI 笔记整理配置确认卡：{title}',
    collapseAria: '收起配置建议',
    expandAria: '展开配置建议',
    diffHeading: '拟应用变更（共 {count} 项）',
    snapshotSummary: '生效后配置：默认模式「{mode}」 · 看板版式「{layout}」 · 启用 {count} 项标注符号',
    symbolTooltip: '{label}：{action}',
    footerHint: '点击确认后写入设置并实时刷新动态 Skill，无需重启 DSH',
    confirmAria: '确认应用 AI 笔记整理配置',
    confirmTitle: '将上述配置写入设置并立即热生效',
    confirmLabel: '确认应用并立即生效',
    appliedSummary: '已保存生效（启用 {count} 项符号 · 随时可在设置页微调）',
    openSettingsAria: '打开 AI 笔记整理设置',
    openSettingsTitle: '前往设置页查看或微调刚刚应用的配置',
    openSettingsLabel: '查看设置',
  },
} as const
