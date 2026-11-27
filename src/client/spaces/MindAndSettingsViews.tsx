import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import type {
  DiscoveredVault,
  IconStyle,
  MindMapDoc,
  MindMapNode,
  ObsidianIntegrationMode,
  ReadingSpacePluginConfig,
} from '../../core/types.ts'
import { rsApi } from '../api.ts'
import { RsIcon, SpaceIcon } from '../icons.tsx'
import type { SpaceCommonProps } from './HomeAndDataViews.tsx'
import { uiCard, uiGhostBtn, uiInput, uiPillBtn, uiPrimaryBtn } from './shared-styles.ts'

export function MindSpaceView({ uiStore, onReloadOverview, onInsertToComposer }: SpaceCommonProps) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot)
  const [maps, setMaps] = useState<MindMapDoc[]>([])
  const [activeMap, setActiveMap] = useState<MindMapDoc | null>(null)
  const [selectedNodeId, setSelectedNodeId] = useState<string>('node-root')
  const [newChildText, setNewChildText] = useState('')
  const [newMapTitle, setNewMapTitle] = useState('')
  const [mermaidPreview, setMermaidPreview] = useState<string | null>(null)

  const loadMaps = useCallback(async () => {
    const res = await rsApi.listMindMaps()
    setMaps(res.mindMaps)
    const target =
      res.mindMaps.find((m) => m.id === ui.selectedMindMapId) ?? res.mindMaps[0] ?? null
    setActiveMap(target)
    if (target) setSelectedNodeId(target.root.id)
  }, [ui.selectedMindMapId])

  useEffect(() => {
    void loadMaps()
  }, [loadMaps])

  const handleCreateMindMap = async () => {
    if (!newMapTitle.trim()) return
    const res = await rsApi.saveMindMap({
      title: newMapTitle.trim(),
      root: { id: 'root', text: newMapTitle.trim(), color: '#6366f1', children: [] },
    })
    setNewMapTitle('')
    uiStore.navigateToMindMap(res.mindMap.id)
    await loadMaps()
    await onReloadOverview()
  }

  const handleAddChildNode = async () => {
    if (!activeMap || !newChildText.trim()) return
    const clone = structuredClone(activeMap)
    const insertChild = (node: MindMapNode): boolean => {
      if (node.id === selectedNodeId) {
        node.children.push({
          id: `n-${Date.now().toString(36)}`,
          text: newChildText.trim(),
          children: [],
        })
        return true
      }
      return node.children.some(insertChild)
    }
    if (!insertChild(clone.root)) {
      clone.root.children.push({
        id: `n-${Date.now().toString(36)}`,
        text: newChildText.trim(),
        children: [],
      })
    }
    const saved = await rsApi.saveMindMap(clone)
    setActiveMap(saved.mindMap)
    setNewChildText('')
    uiStore.showToast('已添加脑图分支节点')
  }

  const handleDeleteNode = async (targetId: string) => {
    if (!activeMap || targetId === activeMap.root.id) return
    const clone = structuredClone(activeMap)
    const prune = (node: MindMapNode) => {
      node.children = node.children.filter((c) => c.id !== targetId)
      node.children.forEach(prune)
    }
    prune(clone.root)
    const saved = await rsApi.saveMindMap(clone)
    setActiveMap(saved.mindMap)
    setSelectedNodeId(saved.mindMap.root.id)
  }

  const renderTreeBranch = (node: MindMapNode, depth = 0) => {
    const isSelected = node.id === selectedNodeId
    return (
      <div key={node.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 16, margin: '8px 0' }}>
        <div
          onClick={() => setSelectedNodeId(node.id)}
          style={{
            padding: depth === 0 ? '10px 16px' : '7px 13px',
            borderRadius: 10,
            border: isSelected ? '2px solid #818cf8' : '1px solid rgba(128,128,145,0.28)',
            background:
              depth === 0
                ? 'linear-gradient(135deg, #4f46e5, #7c3aed)'
                : isSelected
                  ? 'rgba(99,102,241,0.18)'
                  : 'var(--dsw-alias-bg-base, rgba(255,255,255,0.04))',
            color: depth === 0 ? '#fff' : 'inherit',
            fontWeight: depth === 0 ? 700 : 500,
            cursor: 'pointer',
            minWidth: 150,
            maxWidth: 280,
            boxShadow: isSelected ? '0 0 0 3px rgba(99,102,241,0.18)' : 'none',
          }}
        >
          <div>{node.text}</div>
          {(node.linkedHighlightId || node.linkedArchiveId) && (
            <div
              onClick={(e) => {
                e.stopPropagation()
                if (node.linkedArchiveId) {
                  uiStore.navigateToReader(node.linkedArchiveId, node.note)
                } else {
                  uiStore.setActiveSpace('highlights')
                }
              }}
              style={{
                marginTop: 5,
                fontSize: 10,
                padding: '2px 6px',
                borderRadius: 4,
                background: 'rgba(245, 158, 11, 0.22)',
                color: depth === 0 ? '#fef08a' : '#f59e0b',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <SpaceIcon uiStore={uiStore} name="link" size={11} />
              <span>已绑原书摘录 · 点击跳转原文</span>
            </div>
          )}
        </div>

        {node.children.length > 0 && (
          <div
            style={{
              paddingLeft: 14,
              borderLeft: '2px solid rgba(99, 102, 241, 0.35)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            {node.children.map((child) => renderTreeBranch(child, depth + 1))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top MindMap Selector & Creator */}
      <div style={{ ...uiCard, padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <SpaceIcon uiStore={uiStore} name="mind" size={16} />
            <span>脑图空间：</span>
          </span>
          <select
            value={activeMap?.id || ''}
            onChange={(e) => uiStore.navigateToMindMap(e.target.value)}
            style={{ ...uiInput, fontWeight: 600 }}
          >
            {maps.map((m) => (
              <option key={m.id} value={m.id}>{m.title}</option>
            ))}
          </select>
          <input
            type="text"
            value={newMapTitle}
            onChange={(e) => setNewMapTitle(e.target.value)}
            placeholder="新脑图名称..."
            style={{ ...uiInput, width: 160 }}
          />
          <button type="button" onClick={() => void handleCreateMindMap()} style={uiGhostBtn}>+ 新建脑图</button>
        </div>

        {activeMap && (
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={async () => {
                const res = await rsApi.saveMindMap(activeMap)
                setMermaidPreview(mermaidPreview ? null : res.mermaid)
              }}
              style={uiPillBtn}
            >
              {mermaidPreview ? '隐藏 Mermaid 源码' : '查看 Mermaid 图表源码'}
            </button>
            <button
              type="button"
              onClick={async () => {
                const res = await rsApi.saveMindMap(activeMap)
                onInsertToComposer({
                  id: `mind:${activeMap.id}`,
                  label: `脑图 · ${activeMap.title.slice(0, 14)}`,
                  serializedBlock: `<readingspace-mindmap title="${activeMap.title}">\n\`\`\`mermaid\n${res.mermaid}\n\`\`\`\n</readingspace-mindmap>\n请审阅我的这张知识导图，指出逻辑盲点或可以用 rs_upsert_mindmap 帮我扩充深化分支。`,
                })
              }}
              style={uiPrimaryBtn}
            >
              ✦ 发给 AI 协同推演脑图
            </button>
          </div>
        )}
      </div>

      {/* Node Editing Toolbar */}
      {activeMap && (
        <div style={{ ...uiCard, padding: '10px 14px', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, opacity: 0.78 }}>在当前选中节点下新增子分支：</span>
          <input
            type="text"
            value={newChildText}
            onChange={(e) => setNewChildText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void handleAddChildNode()}
            placeholder="输入子节点内容，回车添加..."
            style={{ ...uiInput, flex: 1, minWidth: 200 }}
          />
          <button type="button" onClick={() => void handleAddChildNode()} style={uiPrimaryBtn}>+ 添加子节点</button>
          {selectedNodeId !== activeMap.root.id && (
            <button type="button" onClick={() => void handleDeleteNode(selectedNodeId)} style={uiGhostBtn}>
              删除选中节点
            </button>
          )}
        </div>
      )}

      {mermaidPreview && (
        <pre style={{ ...uiCard, margin: 0, fontSize: 12, overflowX: 'auto' }}>{mermaidPreview}</pre>
      )}

      {/* Interactive MindMap Canvas */}
      <div style={{ ...uiCard, padding: 24, overflowX: 'auto', minHeight: 300 }}>
        {activeMap ? renderTreeBranch(activeMap.root) : <div>暂无思维导图</div>}
      </div>
    </div>
  )
}

/**
 * Settings & Strictly Opt-in External Ecosystem Connectors:
 * - Standalone ReadingSpace settings on top.
 * - External connectors (Obsidian Mode A Mount / Mode B Sync, Web & MarginNote Bridge)
 *   are OFF by default and only engage when the user flips their switches!
 */
export function SettingsSpaceView({
  config,
  onConfigSaved,
  uiStore,
  onReloadOverview,
}: SpaceCommonProps & {
  config: ReadingSpacePluginConfig | null
  onConfigSaved: (cfg: ReadingSpacePluginConfig) => void
}) {
  const ui = useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot)
  const [standalonePath, setStandalonePath] = useState(config?.standaloneLibraryPath || '')
  const [discoveredVaults, setDiscoveredVaults] = useState<DiscoveredVault[]>([])
  const [obsPathInput, setObsPathInput] = useState(config?.integrations.obsidianVaultPath || '')
  const [syncing, setSyncing] = useState(false)

  useEffect(() => {
    if (config) {
      setStandalonePath(config.standaloneLibraryPath)
      setObsPathInput(config.integrations.obsidianVaultPath)
    }
  }, [config])

  const patchConfig = async (patch: Parameters<typeof rsApi.updateConfig>[0], toast?: string) => {
    const res = await rsApi.updateConfig(patch)
    onConfigSaved(res.config)
    if (toast) uiStore.showToast(toast)
    await onReloadOverview()
  }

  const handleToggleObsidian = async (enabled: boolean) => {
    await patchConfig(
      { integrations: { obsidianEnabled: enabled } },
      enabled ? '已开启 Obsidian 连接器配置' : '已关闭外部 Obsidian 连接，恢复纯独立模式',
    )
    if (enabled) {
      const scanned = await rsApi.scanObsidianVaults()
      setDiscoveredVaults(scanned.vaults)
    } else {
      setDiscoveredVaults([])
    }
  }

  const handleScanVaults = async () => {
    const scanned = await rsApi.scanObsidianVaults()
    setDiscoveredVaults(scanned.vaults)
    uiStore.showToast(`扫描完成，发现 ${scanned.vaults.length} 个本地库`)
  }

  const handleRunModeBSync = async (direction: 'import' | 'export' | 'both') => {
    if (!obsPathInput.trim()) {
      uiStore.showToast('请先选择或输入目标 Obsidian 库路径')
      return
    }
    setSyncing(true)
    try {
      await patchConfig({ integrations: { obsidianVaultPath: obsPathInput.trim() } })
      const res = await rsApi.syncObsidianVault(obsPathInput.trim(), direction)
      uiStore.showToast(`同步完成：导入 ${res.importedHighlights} 张卡片 · 导出 ${res.exportedHighlights} 张卡片`)
      await onReloadOverview()
    } catch (err) {
      uiStore.showToast(err instanceof Error ? err.message : String(err))
    } finally {
      setSyncing(false)
    }
  }

  const integrations = config?.integrations

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 820 }}>
      {/* Section 1: Pure Standalone Space Settings */}
      <div style={uiCard}>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>1. ReadingSpace 独立个人空间设置</div>
        <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 12 }}>
          默认情况下，ReadingSpace 在 DeepSeek Harness 内作为完全独立的知识空间运行，不依赖也不探测任何外部软件。
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>独立空间本地存储目录</div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                value={standalonePath}
                onChange={(e) => setStandalonePath(e.target.value)}
                style={{ ...uiInput, flex: 1 }}
              />
              <button
                type="button"
                onClick={() => void patchConfig({ standaloneLibraryPath: standalonePath }, '已更新独立空间存储目录')}
                style={uiPrimaryBtn}
              >
                保存目录
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, paddingTop: 8, borderTop: '1px solid rgba(128,128,145,0.14)' }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>界面图标风格</div>
              <div style={{ fontSize: 11, opacity: 0.68 }}>
                选择空间导航栏与功能按钮使用极简线性图标还是彩色表情图标（默认使用 Lucide）
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              {(
                [
                  ['lucide', 'Lucide 线性图标（默认）'],
                  ['emoji', 'Emoji 表情图标'],
                ] as Array<[IconStyle, string]>
              ).map(([styleKey, label]) => {
                const active = (config?.iconStyle ?? ui.iconStyle) === styleKey
                return (
                  <button
                    key={styleKey}
                    type="button"
                    onClick={() => {
                      uiStore.setIconStyle(styleKey)
                      void patchConfig(
                        { iconStyle: styleKey },
                        `图标风格已切换为：${styleKey === 'lucide' ? 'Lucide 线性图标' : 'Emoji 表情图标'}`,
                      )
                    }}
                    style={{
                      ...uiPillBtn,
                      padding: '6px 11px',
                      fontWeight: active ? 700 : 500,
                      borderColor: active ? '#818cf8' : 'rgba(99, 102, 241, 0.30)',
                      background: active ? 'rgba(99,102,241,0.24)' : 'transparent',
                    }}
                  >
                    <RsIcon name="highlights" mode={styleKey} size={14} />
                    <RsIcon name="reader" mode={styleKey} size={14} />
                    <span>{label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, paddingTop: 8, borderTop: '1px solid rgba(128,128,145,0.14)' }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>默认展开形态</div>
              <div style={{ fontSize: 11, opacity: 0.68 }}>点击顶栏 ReadingSpace 按钮时的默认视图模式（随时可一键切换）</div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              {(
                [
                  ['workspace', 'fullscreen', '全屏主工作台'],
                  ['companion', 'sidebar', '轻量伴读侧栏'],
                ] as const
              ).map(([mode, iconName, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => void patchConfig({ defaultPresentation: mode }, `默认形态已设为：${label}`)}
                  style={{
                    ...uiPillBtn,
                    padding: '6px 11px',
                    background: config?.defaultPresentation === mode ? 'rgba(99,102,241,0.24)' : 'transparent',
                  }}
                >
                  <SpaceIcon uiStore={uiStore} name={iconName} size={13} />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Section 2: Strictly Opt-in External Ecosystem Connectors */}
      <div style={uiCard}>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>2. 可选外部生态互联（Integrations · 默认关闭）</div>
        <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 14 }}>
          如果你同时使用 Obsidian、ReadingSpace Web 浏览器扩展或 MarginNote 4，可按需打开以下连接器；不开启时保持零外部扫描与零端口占用。
        </div>

        {/* Connector A: Obsidian */}
        <div
          style={{
            padding: 12,
            borderRadius: 10,
            border: '1px solid rgba(128,128,145,0.2)',
            marginBottom: 12,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 13 }}>连接 Obsidian 知识库</div>
              <div style={{ fontSize: 11, opacity: 0.7 }}>支持「方式 A：直接挂载共用」与「方式 B：保持独立库 + 按需导入/导出同步」</div>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={integrations?.obsidianEnabled === true}
                onChange={(e) => void handleToggleObsidian(e.target.checked)}
              />
              <span>{integrations?.obsidianEnabled ? '已开启' : '未开启'}</span>
            </label>
          </div>

          {integrations?.obsidianEnabled && (
            <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid rgba(128,128,145,0.16)', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {(
                  [
                    ['mount', '方式 A：直接挂载模式（直接读写所选 Obsidian 库，实时同源）'],
                    ['sync', '方式 B：独立库 + 同步模式（保持 DSH 自有库，按需导入/导出）'],
                  ] as Array<[ObsidianIntegrationMode, string]>
                ).map(([m, desc]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => void patchConfig({ integrations: { obsidianMode: m } }, `已切换为${m === 'mount' ? '直接挂载模式' : '独立库同步模式'}`)}
                    style={{
                      ...uiPillBtn,
                      padding: '6px 10px',
                      background: integrations.obsidianMode === m ? 'rgba(99,102,241,0.22)' : 'transparent',
                    }}
                  >
                    {desc}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  value={obsPathInput}
                  onChange={(e) => setObsPathInput(e.target.value)}
                  placeholder="输入 Obsidian Vault 绝对路径，或点击右侧扫描本机库..."
                  style={{ ...uiInput, flex: 1 }}
                />
                <button type="button" onClick={() => void handleScanVaults()} style={uiGhostBtn}>
                  查找本机库
                </button>
                {integrations.obsidianMode === 'mount' && (
                  <button
                    type="button"
                    onClick={() => void patchConfig({ integrations: { obsidianVaultPath: obsPathInput.trim() } }, '已挂载所选 Obsidian 库')}
                    style={uiPrimaryBtn}
                  >
                    确认挂载
                  </button>
                )}
              </div>

              {discoveredVaults.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {discoveredVaults.map((v) => (
                    <button
                      key={v.path}
                      type="button"
                      onClick={() => setObsPathInput(v.path)}
                      style={uiPillBtn}
                    >
                      选择：{v.name} {v.hasReadingSpaceData ? '✓' : ''}
                    </button>
                  ))}
                </div>
              )}

              {integrations.obsidianMode === 'sync' && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" disabled={syncing} onClick={() => void handleRunModeBSync('import')} style={uiPrimaryBtn}>
                    ↙ 从该库增量导入卡片至 DSH
                  </button>
                  <button type="button" disabled={syncing} onClick={() => void handleRunModeBSync('export')} style={uiGhostBtn}>
                    ↗ 将 DSH 卡片导出至该库
                  </button>
                  <button type="button" disabled={syncing} onClick={() => void handleRunModeBSync('both')} style={uiGhostBtn}>
                    ⇄ 双向合并同步
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Connector B: Web Extension & MarginNote Local Bridge */}
        <div
          style={{
            padding: 12,
            borderRadius: 10,
            border: '1px solid rgba(128,128,145,0.2)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 13 }}>接收 ReadingSpace Web 浏览器扩展 / MarginNote 4 推送</div>
              <div style={{ fontSize: 11, opacity: 0.7 }}>开启后将在本机 `127.0.0.1:{integrations?.bridgePort ?? 27124}` 启动本地接收服务</div>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={integrations?.webMnBridgeEnabled === true}
                onChange={(e) =>
                  void patchConfig(
                    { integrations: { webMnBridgeEnabled: e.target.checked } },
                    e.target.checked ? '已启动本地接收服务' : '已关闭本地接收服务',
                  )
                }
              />
              <span>{integrations?.webMnBridgeEnabled ? '已开启' : '未开启'}</span>
            </label>
          </div>

          {integrations?.webMnBridgeEnabled && (
            <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid rgba(128,128,145,0.16)', fontSize: 12, lineHeight: 1.7 }}>
              <div>• 本地服务地址：`http://127.0.0.1:{integrations.bridgePort}/api/v1`</div>
              <div>• 连接配对 Token：`{integrations.bridgeToken}`</div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
