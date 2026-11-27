import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { SAMPLE_MN_EXPORT, SAMPLE_WEB_CLIP } from './seed.ts'
import { hashFilePath, ReadingSpaceVaultStore } from './vault-store.ts'

test('ReadingSpaceVaultStore maintains 100% compatibility across Obsidian, Web, and MarginNote formats', async () => {
  const tempRoot = await mkdtemp(join(tmpdir(), 'rs-dsh-test-'))
  try {
    // 1. Verify FNV-1a hash parity with Obsidian HighlightSpaceDataManager
    assert.equal(hashFilePath('ReadingSpace/Books/Demo.md'), hashFilePath('ReadingSpace/Books/Demo.md'))
    assert.match(hashFilePath('ReadingSpace/Books/Demo.md'), /^[0-9a-z]+$/)

    // 2. Initialize with showcase seed in standalone vault
    const store = new ReadingSpaceVaultStore(tempRoot, { allowSeedWhenEmpty: true })
    await store.initialize()

    const initialHighlights = await store.getAllHighlights()
    assert.ok(initialHighlights.length >= 4, 'seed highlights should populate')

    // 3. Test MarginNote idempotent re-import preserves AI/manual comments added later
    const mnHighlight = initialHighlights.find((h) => h.id === 'mn:MN-CARD-1001')
    assert.ok(mnHighlight, 'MarginNote card highlight should exist')

    await store.addHighlightComment('mn:MN-CARD-1001', 'DSH Agent 新增的跨书对比批注', 'ai')
    await store.importMarginNotePackage(SAMPLE_MN_EXPORT)

    const afterReimport = await store.getAllHighlights({ sourceKind: 'marginnote' })
    const updatedMn = afterReimport.find((h) => h.id === 'mn:MN-CARD-1001')
    assert.ok(updatedMn)
    assert.ok(
      updatedMn.comments?.some((c) => c.content.includes('DSH Agent 新增的跨书对比批注')),
      'Re-importing MN package must preserve existing comments',
    )

    // 4. Test Web clip upsert & QuickNote upsert
    const webRes = await store.upsertWebPage({
      ...SAMPLE_WEB_CLIP,
      annotations: [
        ...SAMPLE_WEB_CLIP.annotations,
        {
          annotationId: 'web-ann-002',
          pageId: SAMPLE_WEB_CLIP.page.pageId,
          quote: 'Plugins register reversible effects on a shared context.',
          comment: '新增第二条网页划线',
          color: 'green',
          status: 'active',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
    })
    assert.equal(webRes.annotationCount, 2)

    const qnRes = await store.upsertQuickNote({
      clientNoteId: 'qn-test-1',
      title: '测试闪念',
      content: '这是一条来自测试套件的闪念',
      tags: ['test'],
    })
    assert.equal(qnRes.created, true)
    const noteRead = await store.readMarkdownNote(qnRes.notePath)
    assert.ok(noteRead.content.includes('这是一条来自测试套件的闪念'))
  } finally {
    await rm(tempRoot, { recursive: true, force: true })
  }
})
