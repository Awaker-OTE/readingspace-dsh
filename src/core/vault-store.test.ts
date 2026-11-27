import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { ReadingSpaceConfigManager } from '../host/config-manager.ts'
import { ReadingSpaceVaultStore } from './vault-store.ts'

test('Standalone ReadingSpaceVaultStore powers all 9 unified spaces and opt-in Mode B sync', async () => {
  const standaloneDir = await mkdtemp(join(tmpdir(), 'rs-standalone-'))
  const externalObsDir = await mkdtemp(join(tmpdir(), 'rs-external-obs-'))

  try {
    // 1. Standalone initialization populates pure native seed with zero external branding
    const store = new ReadingSpaceVaultStore(standaloneDir, { allowStandaloneSeed: true })
    await store.initialize()

    const archives = await store.listArchives()
    assert.equal(archives.length, 2)

    const highlights = await store.getAllHighlights()
    assert.equal(highlights.length, 4)
    assert.equal(highlights.filter((h) => h.style === 'wavy').length, 1)
    assert.equal(highlights.filter((h) => h.style === 'underline').length, 1)

    // 2. Cross-space linkage: highlight -> mindmap node + Mermaid export
    const newHl = await store.upsertHighlight({
      archiveId: archives[0].id,
      filePath: archives[0].notePath,
      cardTitle: '测试跨模块联通卡片',
      content: '一次构建统一模型，所有空间天然互联。',
      style: 'wavy',
      color: 'blue',
      tags: ['架构'],
    })
    const linked = await store.attachHighlightToMindMap(newHl.id)
    assert.ok(linked.highlight.linkedMindMapIds?.includes(linked.mindMap.id))
    const mermaid = store.exportMindMapAsMermaid(linked.mindMap)
    assert.ok(mermaid.startsWith('mindmap'))

    // 3. Synapse todo toggle & prompt staging reorder
    const qns = await store.listQuickNotes()
    const todo = qns.find((q) => q.kind === 'todo')
    assert.ok(todo)
    const toggled = await store.toggleQuickNoteTodo(todo.clientNoteId)
    assert.equal(toggled?.completed, true)

    const stagingBefore = await store.listSynapsePrompts()
    assert.equal(stagingBefore.length, 2)
    const stagingAfter = await store.reorderSynapsePrompt(stagingBefore[1].id, 'up')
    assert.equal(stagingAfter[0].id, stagingBefore[1].id)

    // 4. Global search across archives, highlights, notes, and mindmaps
    const searchRes = await store.globalSearch('速记板')
    assert.ok(searchRes.highlights.length >= 1)
    assert.ok(searchRes.mindMaps.length >= 1)

    // 5. Opt-in Mode B external Obsidian Vault sync
    const syncRes = await store.syncWithExternalObsidianVault(externalObsDir, 'export')
    assert.equal(syncRes.exportedHighlights, 5)
    const extStore = new ReadingSpaceVaultStore(externalObsDir)
    assert.equal((await extStore.getAllHighlights()).length, 5)
  } finally {
    await rm(standaloneDir, { recursive: true, force: true })
    await rm(externalObsDir, { recursive: true, force: true })
  }
})

test('ReadingSpaceConfigManager defaults iconStyle to lucide and persists emoji toggle', async () => {
  const tempDshHome = await mkdtemp(join(tmpdir(), 'rs-dsh-home-'))
  const prevDshHome = process.env.DSH_HOME
  process.env.DSH_HOME = tempDshHome
  try {
    const mgr1 = new ReadingSpaceConfigManager()
    const initial = await mgr1.load()
    assert.equal(initial.iconStyle, 'lucide')

    const updated = await mgr1.update({ iconStyle: 'emoji' })
    assert.equal(updated.iconStyle, 'emoji')

    const mgr2 = new ReadingSpaceConfigManager()
    const reloaded = await mgr2.load()
    assert.equal(reloaded.iconStyle, 'emoji')
  } finally {
    if (prevDshHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevDshHome
    await rm(tempDshHome, { recursive: true, force: true })
  }
})
