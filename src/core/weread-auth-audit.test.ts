import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { WeReadSyncService } from '../host/weread-sync-service.ts'
import { ReadingSpaceVaultStore } from './vault-store.ts'

async function fixture(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'rs-weread-account-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return { dir, service: new WeReadSyncService(), store: new ReadingSpaceVaultStore(dir) }
}

test('server cooldown survives rebind, logout and restart, honors both Retry-After formats and checks once after expiry', async (t) => {
  const { dir, service, store } = await fixture(t)
  const start = Date.UTC(2026, 5, 1, 12)
  let now = start
  t.mock.method(Date, 'now', () => now)
  await service.saveManualCookie(dir, 'wr_vid=reader-a; wr_skey=demo')
  let calls = 0
  let response = new Response('', { status: 429, headers: { 'retry-after': '120' } })
  t.mock.method(globalThis, 'fetch', async () => { calls++; return response.clone() })
  await assert.rejects(service.fetchNotebooks(store), /429/)
  assert.equal((await service.getSyncStatus(dir)).retryAfterAt, start + 120_000)
  await service.logout(dir)
  const restarted = new WeReadSyncService()
  await restarted.saveManualCookie(dir, 'wr_vid=reader-b; wr_skey=demo')
  await assert.rejects(restarted.verifyAndRenewSession(dir, { forceResume: true }), /429/)
  await assert.rejects(restarted.startQrLogin(dir), /429/)
  assert.equal(calls, 1)
  now += 120_000
  response = new Response('', { status: 403, headers: { 'retry-after': new Date(now + 60_000).toUTCString() } })
  await assert.rejects(restarted.verifyAndRenewSession(dir, { forceResume: true }), /403/)
  assert.equal((await restarted.getSyncStatus(dir)).retryAfterAt, now + 60_000)
  now += 60_000
  response = new Response('', { status: 429 })
  await assert.rejects(restarted.verifyAndRenewSession(dir, { forceResume: true }), /429/)
  assert.equal((await restarted.getSyncStatus(dir)).retryAfterAt, now + 30 * 60_000)
  now += 30 * 60_000
  response = Response.json({ books: [] })
  assert.equal((await restarted.verifyAndRenewSession(dir, { forceResume: true })).sync.pauseReason, undefined)
  assert.equal(calls, 4)
})

test('library restores preserve the local binding in place, and a clean library stays signed out', async (t) => {
  const { dir, service, store } = await fixture(t)
  const rel = '.reading-space/metadata/weread-auth.json'
  await service.saveManualCookie(dir, 'wr_vid=local; wr_skey=local-fixture')
  const original = await readFile(join(dir, rel))
  const inode = (await stat(join(dir, rel))).ino
  const files = new Map([[rel, Buffer.from(JSON.stringify({ cookies: { wr_vid: 'backup', wr_skey: 'sample' } }))]])
  const bundle = await store.exportFullBackupBundle()
  for (const mode of ['replace', 'merge'] as const) {
    await store.importBackupBundle(bundle, { mode, extractedFiles: files })
    assert.deepEqual(await readFile(join(dir, rel)), original)
    assert.equal((await stat(join(dir, rel))).ino, inode)
    assert.equal((await service.getSessionStatus(dir)).vid, 'local')
  }
  await service.logout(dir)
  await store.importBackupBundle(bundle, { mode: 'replace', extractedFiles: files })
  assert.equal((await service.getSessionStatus(dir)).loggedIn, false)
})

test('changing WeRead accounts isolates the shelf, same-book cards, documents, and remote-delete reconciliation', async (t) => {
  const { dir, service, store } = await fixture(t)
  const otherHost = new WeReadSyncService()
  const bind = (vid: string) => service.saveManualCookie(dir, `wr_vid=${vid}; wr_skey=demo`)
  let remoteEmpty = false
  const visited: string[] = []
  t.mock.method(globalThis, 'fetch', async (input: string | URL, init?: RequestInit) => {
    const url = new URL(input)
    const vid = /wr_vid=([^;]+)/.exec(new Headers(init?.headers).get('cookie') ?? '')?.[1]
    assert.ok(vid)
    if (url.pathname === '/user/notebooks') return Response.json({ books: [
      { book: { bookId: 'shared', title: '同一本书' }, noteCount: remoteEmpty ? 0 : 1 },
      { book: { bookId: `book-${vid}`, title: `仅${vid}可见` }, noteCount: 0 },
    ] })
    const book = url.searchParams.get('bookId')
    if (book) visited.push(book)
    if (url.pathname === '/web/book/readInfo') return Response.json({ bookInfo: { title: '同一本书' } })
    if (url.pathname === '/web/book/getProgress') return Response.json({ book: { progress: 10, readingTime: 90 } })
    if (url.pathname === '/book/bookmarklist') return Response.json({
      chapters: [{ chapterUid: 1, chapterIdx: 1, title: '引言' }],
      updated: remoteEmpty ? [] : [{ bookmarkId: 'same', chapterUid: 1, markText: `摘录 ${vid}` }],
    })
    if (url.pathname === '/review/list') return Response.json({ reviews: [] })
    assert.fail(url.pathname)
  })
  await bind('one')
  await service.settings(dir, { remoteDeletePolicy: 'delete' })
  const firstShelf = await otherHost.fetchNotebooks(store, { useCache: true })
  const first = (await service.syncSelectedBooks(store, [firstShelf[0]])).results[0].archive
  const firstCard = (await store.getAllHighlights({ archiveId: first.id }))[0]
  const oldDoc = await readFile(join(dir, first.notePath), 'utf8')
  await bind('two')
  const secondShelf = await otherHost.fetchNotebooks(store, { useCache: true })
  assert.deepEqual(secondShelf.map((book) => book.bookId), ['shared', 'book-two'])
  const second = (await service.syncSelectedBooks(store, [secondShelf[0]])).results[0].archive
  const secondCard = (await store.getAllHighlights({ archiveId: second.id }))[0]
  assert.notEqual(second.id, first.id)
  assert.notEqual(second.notePath, first.notePath)
  assert.notEqual(secondCard.id, firstCard.id)
  assert.equal(secondCard.content, '摘录 two')
  remoteEmpty = true
  const updatedShelf = await service.fetchNotebooks(store, { forceRefresh: true })
  await service.syncSelectedBooks(store, [updatedShelf[0]])
  assert.deepEqual(await store.getAllHighlights({ archiveId: second.id }), [])
  assert.equal((await store.getAllHighlights({ archiveId: first.id }))[0].content, '摘录 one')
  assert.equal(await readFile(join(dir, first.notePath), 'utf8'), oldDoc)
  assert.ok(visited.length > 0)
})

test('an existing binding owns legacy books, and two hosts serialize a single token rotation', async (t) => {
  const { dir, service, store } = await fixture(t)
  const second = new WeReadSyncService()
  const first = await store.importWeReadOnlineBook({
    bookId: 'old', title: '旧书', entries: [], chapterCount: 0, bookmarkCount: 0, reviewCount: 0,
  })
  const authPath = join(dir, '.reading-space/metadata/weread-auth.json')
  await writeFile(authPath, JSON.stringify({ cookies: { wr_vid: 'reader', wr_skey: 'original' }, updatedAt: 1 }))
  let rotations = 0
  t.mock.method(globalThis, 'fetch', async (input: string | URL, init?: RequestInit) => {
    const url = new URL(input)
    if (url.pathname === '/web/login/renewal') {
      rotations++
      await new Promise((resolve) => setTimeout(resolve, 80))
      return Response.json({ succ: 1, accessToken: 'updated', refreshToken: 'next' })
    }
    assert.equal(url.pathname, '/user/notebooks')
    const updated = new Headers(init?.headers).get('cookie')?.includes('wr_skey=updated')
    return updated ? Response.json({ books: [] }) : Response.json({ errcode: -2012 }, { status: 401 })
  })
  await Promise.all([service.fetchNotebooks(store), second.fetchNotebooks(store)])
  assert.equal(rotations, 1)
  assert.equal((await store.listArchives()).find((a) => a.id === first.archive.id)?.wereadMeta?.accountVid, 'reader')
  assert.equal(JSON.parse(await readFile(authPath, 'utf8')).cookies.wr_rt, 'next')
})
