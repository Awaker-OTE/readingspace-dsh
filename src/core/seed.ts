import type { MarginNoteExportPackage, QuickNotePayload, WebPageUpsertPayload } from './types.ts'

/**
 * Sample multi-edition ReadingSpace seed data populated ONLY into a brand-new
 * standalone `~/.dsh/readingspace-vault` directory (never written into an
 * existing user Obsidian Vault).
 */
export const SAMPLE_OBSIDIAN_BOOK_NOTE = {
  notePath: 'ReadingSpace/Books/Everything-is-a-Plugin-架构随笔.md',
  content: `---
title: Everything is a Plugin：现代智能体基座设计笔记
tags:
  - agent-architecture
  - cordis
  - reading-space
source: obsidian
created: 2026-11-27T09:00:00+08:00
---

# Everything is a Plugin：现代智能体基座设计笔记

## 核心论点

优秀的智能体运行环境（Agent Harness）不应当把上下文拼装、工具执行、界面渲染与存储硬编码成一个不可拆解的黑盒单体，而应当围绕**可逆副作用（Effect-scoped Registration）**与**能力接缝（Capability Seam）**构建。

> 当阅读资产（PDF 摘录、网页划线、闪念碎片）也通过标准接缝接入 Agent 基座时，知识库就不再只是静态归档箱，而成了模型随时可检索、可追问、可回写的活态外部记忆。

## 关键设计原则

1. **前缀稳定性与 KV 缓存命中**：将系统指令与工具 Schema 固定在请求前缀，把动态引用放在用户轮次尾部，能够维持 80% 以上的上下文缓存复用率。
2. **文件级同构兼容**：跨端协同最稳固的契约不是脆弱的私有数据库，而是可读的本地 Markdown 与幂等 JSON 映射。
`,
}

export const SAMPLE_OBSIDIAN_HIGHLIGHTS = [
  {
    id: 'obs-seed-001',
    filePath: SAMPLE_OBSIDIAN_BOOK_NOTE.notePath,
    content: '当阅读资产（PDF 摘录、网页划线、闪念碎片）也通过标准接缝接入 Agent 基座时，知识库就不再只是静态归档箱，而成了模型随时可检索、可追问、可回写的活态外部记忆。',
    tags: ['agent-architecture', '核心洞见'],
    sourceKind: 'obsidian' as const,
    sourceTitle: 'Everything is a Plugin：现代智能体基座设计笔记',
    comment: '这正是 ReadingSpace 适配 DeepSeek Harness 的核心价值：打通 Obsidian、Web 剪藏与 MarginNote 的全端输入，直接喂给原生 Agent 循环。',
  },
  {
    id: 'obs-seed-002',
    filePath: SAMPLE_OBSIDIAN_BOOK_NOTE.notePath,
    content: '将系统指令与工具 Schema 固定在请求前缀，把动态引用放在用户轮次尾部，能够维持 80% 以上的上下文缓存复用率。',
    tags: ['kv-cache', 'prompt-engineering'],
    sourceKind: 'obsidian' as const,
    sourceTitle: 'Everything is a Plugin：现代智能体基座设计笔记',
    comment: '设计 rs_* 工具与 @rs 行内引用时遵循这一条，既省 Token 又能按需精准拉取书摘。',
  },
]

export const SAMPLE_WEB_CLIP: WebPageUpsertPayload = {
  protocolVersion: 2,
  syncMode: 'annotations',
  page: {
    pageId: 'web-seed-cordis-composability',
    url: 'https://deepseek-harness.github.io/deepseek-harness/',
    canonicalUrl: 'https://deepseek-harness.github.io/deepseek-harness/',
    title: 'DeepSeek Harness — Spatiotemporal Composability in Practice',
    source: 'ReadingSpace Web Extension',
    author: 'DeepSeek AI',
    pageNote: '从浏览器插件 ReadingSpace Web 同步过来的精读批注示例。',
    tags: ['dsh', 'cordis', 'web-clip'],
    readingStatus: 'reading',
  },
  annotations: [
    {
      annotationId: 'web-ann-001',
      pageId: 'web-seed-cordis-composability',
      quote: 'Every part of the product is a plugin, including the model adapter, the tool registry, the session log, and the agent loop itself, so each is replaceable from configuration.',
      comment: 'Cordis 的微内核设计让第三方插件拥有和官方内置模块完全对等的扩展权限。',
      color: 'yellow',
      status: 'active',
      createdAt: '2026-11-27T09:15:00+08:00',
      updatedAt: '2026-11-27T09:15:00+08:00',
    },
  ],
}

export const SAMPLE_MN_EXPORT: MarginNoteExportPackage = {
  schema: 'reading-space.mn-export.v1',
  exportId: 'mn-seed-20261127',
  createdAt: '2026-11-27T09:30:00+08:00',
  source: {
    app: 'MarginNote 4',
    addon: 'ReadingSpaceMN',
    addonVersion: '0.3.0',
  },
  documents: [
    {
      mnDocMd5: '9f8e7d6c5b4a3210fedcba9876543210',
      title: 'How to Take Smart Notes (卢曼卡片盒精读)',
      fileName: 'How-to-Take-Smart-Notes.pdf',
      virtualFilePath: 'marginnote:9f8e7d6c5b4a3210fedcba9876543210',
    },
  ],
  excerpts: [
    {
      mnNoteId: 'MN-CARD-1001',
      mnDocMd5: '9f8e7d6c5b4a3210fedcba9876543210',
      text: 'Writing is not the outcome of thinking; writing is the medium in which thinking takes place.',
      range: { startPage: 42, endPage: 42 },
      color: 'yellow',
      createdAt: '2026-11-27T09:28:00+08:00',
      updatedAt: '2026-11-27T09:28:00+08:00',
    },
  ],
  cards: [
    {
      mnNoteId: 'MN-CARD-1001',
      title: '写作本身就是思考发生的媒介',
      excerptText: 'Writing is not the outcome of thinking; writing is the medium in which thinking takes place.',
      tags: ['zettelkasten', 'marginnote'],
      comments: [
        {
          id: 'mn-cmt-1',
          type: 'manual',
          content: '来自 MarginNote 4 PDF 第 42 页摘录卡：配合 DSH Agent 可以直接围绕这张卡片展开主题追问与观点碰撞。',
          createdAt: '2026-11-27T09:29:00+08:00',
        },
      ],
    },
  ],
}

export const SAMPLE_QUICK_NOTE: QuickNotePayload = {
  protocolVersion: 2,
  clientNoteId: 'qn-seed-dsh-workflow',
  targetFolder: 'ReadingSpace/Inbox',
  title: '阅读工作流升级灵感：跨书摘录一键转对话引用',
  content: '以后在网页划的高亮、在 MarginNote 摘的 PDF 卡片，全都会实时汇聚到 ReadingSpace Hub。在 DSH 输入框里直接敲 `@rs` 就能把任意书摘塞进当前会话，让 DeepSeek 帮我对比不同作者的论证逻辑！',
  tags: ['闪念', 'workflow', 'dsh'],
  sourceContext: {
    title: 'ReadingSpace × DeepSeek Harness',
    url: 'https://github.com/deepseek-ai/deepseek-harness',
  },
}
