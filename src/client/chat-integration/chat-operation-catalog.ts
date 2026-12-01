import type { SettingsTabId, VisualChartSubTab } from '../../core/types.ts'
import type { RsIconName } from '../icons.tsx'
import type { SettingsDeepLinkTarget } from '../state.ts'

export type ChatInlineOperation =
  | 'import_pdf' | 'library' | 'resume' | 'collect_excerpts' | 'reading_reminder' | 'guide'
  | 'local-file' | 'web-import' | 'new-book'
  | 'book-reader' | 'pdf-page' | 'book-status' | 'book-tags' | 'book-highlights' | 'book-notes' | 'book-reference'
  | 'global-search' | 'highlight-search' | 'mind-search'
  | 'note-new' | 'todo-new' | 'note-list' | 'todo-list' | 'synapse-new'
  | 'mind-new' | 'mind-generate' | 'dictionary' | 'flashcards'
  | 'speak-text' | 'pomodoro' | 'reading-goals' | 'focus-history' | 'library-overview'
  | 'reply-library' | 'report-draft' | 'backup-zip'

type ChatOperationLink =
  | { kind: 'settings'; tab: SettingsTabId; focus?: SettingsDeepLinkTarget['focusSection'] }
  | { kind: 'weread'; tab: 'qr' | 'paste' }
  | { kind: 'mini'; panel: 'synapse' | 'audio' }
  | { kind: 'highlights'; tab: 'cards' | 'vocab' }
  | { kind: 'visual-charts'; subTab: VisualChartSubTab; openImporter?: boolean }
  | { kind: 'visual-sidebar' }
  | { kind: 'archive' | 'archive-batch' | 'backup-restore' | 'multi-turn' }

interface CatalogItem {
  label: string
  icon: RsIconName
  keywords?: string
}

export type ChatOperationEntry = CatalogItem & (
  | { id: ChatInlineOperation; link?: undefined }
  | { id: string; link: ChatOperationLink }
)

interface OperationGroup {
  label: string
  icon: RsIconName
  entries: readonly ChatOperationEntry[]
}

export const CHAT_OPERATION_GROUPS: readonly OperationGroup[] = [
  { label: '藏书文献与导入', icon: 'archive', entries: [
    { id: 'import_pdf', label: '导入 PDF', icon: 'fileText', keywords: '附件、本地文件' },
    { id: 'local-file', label: '导入本地文件', icon: 'upload', keywords: 'EPUB、Markdown、TXT、HTML、电子书' },
    { id: 'web-import', label: '网页入库', icon: 'link', keywords: '网址、剪藏、微信公众号、小红书' },
    { id: 'new-book', label: '新建书稿', icon: 'fileText', keywords: '粘贴正文、Markdown、文章' },
    { id: 'library', label: '查藏书文献', icon: 'search', keywords: '查藏书、书架、找文献、馆藏、搜索' },
    { id: 'book-status', label: '修改阅读状态', icon: 'checkSquare', keywords: '待读、在读、已读' },
    { id: 'book-tags', label: '管理文献标签', icon: 'tag', keywords: '分类、批量标签、#标签' },
    { id: 'bookshelf', label: '打开藏书文献', icon: 'archive', keywords: '打开藏书架、书架、列表视图、经典卡片、画廊、阅读状态', link: { kind: 'archive' } },
    { id: 'book-batch', label: '批量管理藏书文献', icon: 'listOrdered', keywords: '批量管理藏书', link: { kind: 'archive-batch' } },
    { id: 'weread-sync', label: '微信读书扫码与同步', icon: 'refresh', keywords: '微信读书、扫码、增量同步、全量覆盖、WeRead', link: { kind: 'weread', tab: 'qr' } },
    { id: 'weread-paste', label: '导入微信读书笔记', icon: 'fileText', keywords: '粘贴、文本导入、微信读书、WeRead', link: { kind: 'weread', tab: 'paste' } },
  ] },
  { label: '阅读与摘录', icon: 'reader', entries: [
    { id: 'resume', label: '继续阅读', icon: 'reader', keywords: '最近阅读、阅读进度、上次阅读位置' },
    { id: 'book-reader', label: '文献阅读与批注', icon: 'reader', keywords: '精读、PDF、EPUB、双语对照、高亮、下划线、波浪线、页边批注、框选图表' },
    { id: 'pdf-page', label: '定位 PDF 页码', icon: 'fileText', keywords: 'PDF、打开第几页、原文页码' },
    { id: 'collect_excerpts', label: '最近摘录', icon: 'synapse', keywords: '勾选、速记板、加入速记、最近一批' },
    { id: 'highlight-search', label: '查找摘录', icon: 'search', keywords: '笔记、卡片、划线、打开出处' },
    { id: 'book-highlights', label: '查看本书摘录', icon: 'highlights', keywords: '筛选、文献批注' },
    { id: 'book-notes', label: '导出读书笔记', icon: 'download', keywords: 'Markdown、批注、查词' },
    { id: 'manage-highlights', label: '摘录卡片管理', icon: 'highlights', keywords: '编辑、标签、批量整理、导出摘录、列表视图、原书章节排序、涂鸦笔记、远端已删', link: { kind: 'highlights', tab: 'cards' } },
    { id: 'reader-toolbar', label: '划词工具栏设置', icon: 'settings', keywords: '快解、快译、引用、追问', link: { kind: 'settings', tab: 'appearance', focus: 'selection-toolbar' } },
    { id: 'annotation-colors', label: '标注色板设置', icon: 'palette', keywords: '颜色、标签、高亮', link: { kind: 'settings', tab: 'reading', focus: 'highlight-palette' } },
  ] },
  { label: '闪念、待办与速记', icon: 'synapse', entries: [
    { id: 'note-new', label: '记闪念', icon: 'pencil', keywords: '新建笔记、闪念速记、闪记' },
    { id: 'todo-new', label: '新建待办', icon: 'checkSquare', keywords: '任务、期限、阅读计划' },
    { id: 'note-list', label: '查看闪念', icon: 'fileText' },
    { id: 'todo-list', label: '查看阅读待办', icon: 'checkSquare', keywords: '完成、重新打开、未完成任务' },
    { id: 'reading_reminder', label: '阅读提醒', icon: 'calendar', keywords: '选书、时间、重复周期' },
    { id: 'synapse-new', label: '加入速记', icon: 'synapse', keywords: '加入速记板、入速记板、暂存、保存文字' },
    { id: 'synapse-open', label: '打开速记板', icon: 'synapse', keywords: '排序、合并、转为闪念和待办', link: { kind: 'mini', panel: 'synapse' } },
  ] },
  { label: '查词与闪卡', icon: 'vocab', entries: [
    { id: 'dictionary', label: '在线查词', icon: 'vocab', keywords: '有道、Bing、词典、释义' },
    { id: 'flashcards', label: '复习到期闪卡', icon: 'vocab', keywords: '复习、记忆、翻面、评分' },
    { id: 'vocab', label: '词表与闪卡管理', icon: 'vocab', keywords: '新建词汇卡、摘录闪卡', link: { kind: 'highlights', tab: 'vocab' } },
  ] },
  { label: '思维导图', icon: 'mind', entries: [
    { id: 'mind-search', label: '查找导图', icon: 'search', keywords: '思维导图、导图节点、脑图、画布、编辑布局、导出' },
    { id: 'mind-new', label: '新建空白导图', icon: 'mind', keywords: '新建导图、新建脑图、根节点、编辑' },
    { id: 'mind-generate', label: '从文本生成导图', icon: 'sparkles', keywords: 'AI、提炼、思维导图、脑图、文字' },
    { id: 'visual-sidebar-open', label: '打开可视画布侧栏', icon: 'charts', keywords: '可视化回复、可视画布、可视化图表、图表侧边栏、实时图解', link: { kind: 'visual-sidebar' } },
    { id: 'visual-charts-library', label: '收藏图表库管理', icon: 'charts', keywords: '可视画布、可视化图表、收藏图表、导出SVG、图表标签', link: { kind: 'visual-charts', subTab: 'saved' } },
    { id: 'visual-charts-history', label: '查看全部历史图表', icon: 'clock', keywords: '可视画布、历史图表、未收藏', link: { kind: 'visual-charts', subTab: 'history' } },
    { id: 'visual-charts-import', label: '导入外部 SVG 或 HTML 图表', icon: 'download', keywords: '外部图表导入、导入SVG、导入HTML', link: { kind: 'visual-charts', subTab: 'saved', openImporter: true } },
  ] },
  { label: '朗读与专注', icon: 'volume', entries: [
    { id: 'speak-text', label: '朗读文字', icon: 'volume', keywords: '听、TTS、语音' },
    { id: 'audio-queue', label: '音频播放队列', icon: 'volume', keywords: '暂停、播放、调整速度', link: { kind: 'mini', panel: 'audio' } },
    { id: 'pomodoro', label: '番茄时钟', icon: 'timer', keywords: '专注、开始、暂停、休息' },
    { id: 'reading-goals', label: '阅读目标与打卡', icon: 'checkSquare', keywords: '今日阅读、打卡、目标' },
    { id: 'focus-history', label: '专注记录', icon: 'timer', keywords: '番茄钟历史、阅读时长' },
    { id: 'library-overview', label: '知识库概览', icon: 'home', keywords: '资料库概览、统计、数量、阅读活动、热力图' },
  ] },
  { label: '处理对话与求助', icon: 'clip', entries: [
    { id: 'reply-library', label: '处理本会话回答', icon: 'clip', keywords: '上一条回答、RS、收录、剪藏、摘录、速记、思维导图、脑图、朗读' },
    { id: 'multi-clip', label: '对话导出', icon: 'clip', keywords: '对话导出、多轮精选、剪藏问答、选择多条对话', link: { kind: 'multi-turn' } },
    { id: 'book-reference', label: '引用藏书文献', icon: 'link', keywords: '引用藏书到对话、@引用、加入上下文、指代' },
    { id: 'guide', label: '查手册', icon: 'helpCircle', keywords: '操作步骤、截图、原图、怎么用' },
    { id: 'report-draft', label: '撰写问题记录', icon: 'pencil', keywords: '问题反馈、复现、报告' },
  ] },
  { label: '知识库与设置', icon: 'settings', entries: [
    { id: 'global-search', label: '全域检索', icon: 'search', keywords: '文献正文、卡片、闪念、待办、导图节点、脑图节点' },
    { id: 'backup-zip', label: '导出全库备份', icon: 'download', keywords: 'ZIP、原件、完整知识库、完整资料库' },
    { id: 'restore', label: '从备份恢复', icon: 'upload', keywords: '合并导入、覆盖恢复', link: { kind: 'backup-restore' } },
    { id: 'appearance', label: '外观与导航', icon: 'palette', keywords: '皮肤、亮暗、按钮样式', link: { kind: 'settings', tab: 'appearance' } },
    { id: 'dialogue', label: 'DSH 对话集成设置', icon: 'settings', keywords: 'RS、/rs、开关、关闭、启用、调用工具、操作面板、可视化回复、可视画布、可视化图表', link: { kind: 'settings', tab: 'ai', focus: 'chat-integration' } },
    { id: 'prompts-settings', label: '对话提示词设置', icon: 'listOrdered', keywords: '提示词目录、启用、修改、自定义', link: { kind: 'settings', tab: 'ai', focus: 'chat-prompts' } },
    { id: 'ai-models', label: 'AI 模型分配', icon: 'cpu', keywords: '快解、快译、模型与提示词', link: { kind: 'settings', tab: 'ai', focus: 'ai-models' } },
    { id: 'tts-settings', label: '语音与朗读设置', icon: 'volume', keywords: 'Edge TTS、语音、恢复连接', link: { kind: 'settings', tab: 'tts' } },
    { id: 'library-storage', label: '知识库存储位置', icon: 'folder', keywords: '资料库存储位置、独立空间、备份', link: { kind: 'settings', tab: 'storage' } },
    { id: 'weread-connector', label: '微信读书连接器设置', icon: 'weread', keywords: '微信读书续期、扫码、连接、登录状态', link: { kind: 'settings', tab: 'connectors', focus: 'weread' } },
    { id: 'obsidian', label: 'Obsidian 连接设置', icon: 'link', keywords: '挂载、同步卡片', link: { kind: 'settings', tab: 'connectors', focus: 'obsidian' } },
    { id: 'dida', label: '滴答清单与 TickTick', icon: 'calendar', keywords: '待办同步、生态连接', link: { kind: 'settings', tab: 'connectors', focus: 'dida' } },
    { id: 'web-mn', label: '浏览器与 MarginNote 接收设置', icon: 'link', keywords: '浏览器扩展、摘录、推送、桥接', link: { kind: 'settings', tab: 'connectors', focus: 'web-mn' } },
    { id: 'about', label: '查看版本与联系方式', icon: 'info', keywords: '关于、版本、反馈', link: { kind: 'settings', tab: 'about' } },
  ] },
]

const operationEntries = CHAT_OPERATION_GROUPS.flatMap(({ entries }) => entries)
const quickIds: ChatInlineOperation[] = ['import_pdf', 'library', 'resume', 'collect_excerpts', 'reading_reminder', 'guide']
export const QUICK_CHAT_OPERATIONS = quickIds.flatMap((id) => operationEntries.filter((entry) => entry.id === id && !entry.link))

export function chatOperationLabel(id: ChatInlineOperation): string {
  return operationEntries.find((entry) => entry.id === id)?.label ?? id
}

export function searchChatOperations(query: string): OperationGroup[] {
  const terms = query.normalize('NFKC').trim().toLowerCase().split(/[\s,，、]+/u).filter(Boolean)
  return CHAT_OPERATION_GROUPS.map(({ label, icon, entries }) => ({
    label,
    icon,
    entries: entries.filter((entry) => {
      const text = `${label} ${entry.label} ${entry.keywords ?? ''}`.normalize('NFKC').toLowerCase()
      const compact = text.replace(/\s+/gu, '')
      return terms.every((term) => text.includes(term) || compact.includes(term))
    }),
  })).filter(({ entries }) => entries.length)
}
