import type {
  ArchiveItem,
  MindMapDoc,
  QuickNotePayload,
  ReadingActivityDay,
  SynapsePromptItem,
} from './types.ts'

/**
 * Pure, standalone-native showcase seed for ReadingSpace on DeepSeek Harness.
 * Zero external software branding — demonstrates the full closed loop:
 * 「藏 － 读 － 思 － 查 － 记 － 写 － 图 － 听」.
 */

export const SEED_ARCHIVES: Array<{
  meta: Omit<ArchiveItem, 'createdAt' | 'updatedAt'>
  markdownBody: string
}> = [
  {
    meta: {
      id: 'arc-smart-reading',
      title: '深度阅读的方法论：从划线收集到结构化创造',
      author: 'ReadingSpace 研习指南',
      itemType: 'book',
      readingStatus: 'reading',
      progress: 68,
      notePath: 'Library/Books/深度阅读的方法论：从划线收集到结构化创造.md',
      coverColor: 'linear-gradient(135deg, #4f46e5, #7c3aed)',
      summary: '探讨为什么大多数人的收藏夹最终沦为数字坟墓，以及如何用卡片化批注、脑图重组与智能体追问完成真正的知识内化。',
      tags: ['阅读方法', '卡片笔记', '深度学习'],
    },
    markdownBody: `# 深度阅读的方法论：从划线收集到结构化创造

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
  },
  {
    meta: {
      id: 'arc-agent-memory',
      title: '活态知识空间：当个人书库接入原生智能体基座',
      author: 'AI Systems Monograph',
      itemType: 'article',
      readingStatus: 'unread',
      progress: 25,
      notePath: 'Library/Articles/活态知识空间：当个人书库接入原生智能体基座.md',
      sourceUrl: 'https://deepseek-harness.github.io/deepseek-harness/',
      coverColor: 'linear-gradient(135deg, #0284c7, #2563eb)',
      summary: '解析可组合插件基座如何让阅读器、高亮卡片盒、思维导图与多步推理智能体共享同一套上下文图谱。',
      tags: ['智能体', '知识图谱', '认知工具'],
    },
    markdownBody: `# 活态知识空间：当个人书库接入原生智能体基座

## 从静态归档箱到活态外部记忆

传统阅读工具将笔记锁死在静态页面中；而在原生智能体基座（Agent Harness）里，每一本书籍、每一张摘录卡片、每一棵脑图都是模型可实时检索、引用与回写的一等公民。

## 核心协同范式

- **按需内联引用**：在对话中通过 \`@\` 直接点选某张摘录卡或某棵思维导图，保持上下文精准无噪音。
- **速记板缓冲（Synapse Staging）**：先从多篇文献收集关键论据并调整顺序，再一次性组装投入深度推演，把发问的主动权始终留在读者手中。
- **结构化回流**：对话中提炼出的洞察与思维导图，可以一键写回书架与卡片盒，形成越读越厚的个人知识复利。
`,
  },
]

export const SEED_HIGHLIGHTS = [
  {
    id: 'hl-seed-1',
    archiveId: 'arc-smart-reading',
    filePath: SEED_ARCHIVES[0].meta.notePath,
    sourceTitle: SEED_ARCHIVES[0].meta.title,
    cardTitle: '被动划线的认知幻觉',
    content: '被动的高亮只是制造了“我已经掌握”的认知幻觉。真正的深度阅读必须经历捕捉、对话与重构三个跃迁。',
    style: 'highlight' as const,
    color: 'yellow' as const,
    tags: ['阅读方法', '核心命题'],
    linkedMindMapIds: ['mind-seed-reading-loop'],
    comment: '每次划完重点后，强迫自己补写一句“这句话能解释我遇到的什么问题”。',
  },
  {
    id: 'hl-seed-2',
    archiveId: 'arc-smart-reading',
    filePath: SEED_ARCHIVES[0].meta.notePath,
    sourceTitle: SEED_ARCHIVES[0].meta.title,
    cardTitle: '写作即思考发生的媒介',
    parentCardId: 'hl-seed-1',
    content: '当我们把几张看似孤立的阅读卡片放进速记板，尝试拼装出一段连贯论述时，大脑才真正开始填补逻辑缺口。',
    style: 'underline' as const,
    color: 'green' as const,
    tags: ['卡片写作', '知识内化'],
    linkedMindMapIds: ['mind-seed-reading-loop'],
    comment: '这正是 Synapse 速记板设计的初衷：先收集拼装，再交锋推演。',
  },
  {
    id: 'hl-seed-3',
    archiveId: 'arc-smart-reading',
    filePath: SEED_ARCHIVES[0].meta.notePath,
    sourceTitle: SEED_ARCHIVES[0].meta.title,
    cardTitle: 'AI 伴读的最佳角色定位',
    content: '智能体（Agent）最好的角色不是替你把书读完，而是在你思考卡壳时，替你翻出三个月前读过的另一段反例，陪你把思辨推向深处。',
    style: 'wavy' as const,
    color: 'purple' as const,
    tags: ['AI伴读', '思辨'],
    linkedMindMapIds: ['mind-seed-reading-loop'],
    comment: '警惕用“三句话总结全书”替代真实阅读，应该用 AI 做跨文献苏格拉底式追问。',
  },
  {
    id: 'hl-seed-4',
    archiveId: 'arc-agent-memory',
    filePath: SEED_ARCHIVES[1].meta.notePath,
    sourceTitle: SEED_ARCHIVES[1].meta.title,
    cardTitle: '活态外部记忆与知识复利',
    content: '每一本书籍、每一张摘录卡片、每一棵脑图都是模型可实时检索、引用与回写的一等公民。',
    style: 'highlight' as const,
    color: 'blue' as const,
    tags: ['智能体', '知识复利'],
    linkedMindMapIds: ['mind-seed-reading-loop'],
    comment: '阅读输入 → 卡片结构化 → 对话共创 → 沉淀回书库的完整闭环。',
  },
]

export const SEED_MINDMAP: MindMapDoc = {
  id: 'mind-seed-reading-loop',
  title: 'ReadingSpace 深度阅读闭环体系',
  description: '将藏书阅读、三态卡片批注、速记板思考与脑图可视化串联在同一张知识画布中',
  linkedArchiveId: 'arc-smart-reading',
  createdAt: Date.now() - 7200_000,
  updatedAt: Date.now() - 1800_000,
  root: {
    id: 'node-root',
    text: '深度阅读与创造闭环',
    color: '#6366f1',
    children: [
      {
        id: 'node-capture',
        text: '1. 藏与读：三态精准捕捉',
        color: '#f59e0b',
        linkedHighlightId: 'hl-seed-1',
        linkedArchiveId: 'arc-smart-reading',
        children: [
          {
            id: 'node-capture-1',
            text: '高亮：核心命题与结论',
            children: [],
          },
          {
            id: 'node-capture-2',
            text: '下划线 / 波浪线：关键论据与存疑发问',
            children: [],
          },
        ],
      },
      {
        id: 'node-think',
        text: '2. 思与查：伴读追问与速记组装',
        color: '#8b5cf6',
        linkedHighlightId: 'hl-seed-3',
        linkedArchiveId: 'arc-smart-reading',
        children: [
          {
            id: 'node-think-1',
            text: 'Synapse 速记板多卡片排序组装',
            linkedHighlightId: 'hl-seed-2',
            children: [],
          },
        ],
      },
      {
        id: 'node-output',
        text: '3. 记与写：结构化知识复利',
        color: '#10b981',
        linkedHighlightId: 'hl-seed-4',
        linkedArchiveId: 'arc-agent-memory',
        children: [],
      },
    ],
  },
}

export const SEED_QUICKNOTES: QuickNotePayload[] = [
  {
    clientNoteId: 'qn-seed-1',
    kind: 'note',
    completed: false,
    linkedArchiveId: 'arc-smart-reading',
    title: '读书闪念：用波浪线专门标记“我不同意作者的地方”',
    content: '以前划线全用黄色，回头复习根本分不清哪句是赞同、哪句是存疑。以后统一约定：黄色高亮=核心洞见，绿色下划线=论据案例，紫色波浪线=值得反驳或追问的盲点！',
    tags: ['标注体系', '闪念'],
  },
  {
    clientNoteId: 'qn-seed-2',
    kind: 'todo',
    completed: false,
    linkedArchiveId: 'arc-smart-reading',
    title: '整理《深度阅读的方法论》第 2 章摘录卡并让 AI 生成反方论据测试',
    content: '把第 2 章的 2 张卡片拖进 Synapse 速记板，结合个人阅读体验写一篇 800 字书评。',
    tags: ['阅读计划', '待办'],
  },
]

export const SEED_SYNAPSE_STAGING: Array<Omit<SynapsePromptItem, 'createdAt' | 'updatedAt'>> = [
  {
    id: 'syn-seed-1',
    title: '摘录：写作即思考发生的媒介',
    content: '“当我们把几张看似孤立的阅读卡片放进速记板，尝试拼装出一段连贯论述时，大脑才真正开始填补逻辑缺口。”',
    sourceTitle: '深度阅读的方法论',
    tags: ['卡片写作'],
    selected: true,
  },
  {
    id: 'syn-seed-2',
    title: '我的追问草稿',
    content: '请结合上面这条摘录，帮我设计一套每天 20 分钟、不会半途而废的“阅读 → 卡片 → 输出”最小闭环清单。',
    tags: ['提问'],
    selected: true,
  },
]

export function generateSeedActivityDays(): ReadingActivityDay[] {
  const days: ReadingActivityDay[] = []
  const now = new Date()
  const pattern = [18, 35, 0, 42, 25, 50, 15, 30, 45, 20, 60, 12, 38, 28]
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400_000)
    const dateStr = d.toISOString().slice(0, 10)
    const mins = pattern[13 - i] ?? 20
    days.push({
      date: dateStr,
      readingMinutes: mins,
      highlightsCreated: mins > 0 ? Math.max(1, Math.round(mins / 18)) : 0,
      notesCreated: mins >= 35 ? 1 : 0,
    })
  }
  return days
}
