import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { assessConsistency } from '../src/consistency.js'
import { loadDocuments, toSearchResult } from '../src/documents.js'
import type { IndexBackend } from '../src/index-backend.js'
import { BACKEND_KINDS, openBackend, type BackendKind } from '../src/open-backend.js'
import { search } from '../src/search.js'
import { axis, DIM, listInChild, normalizedDocument, tempStore, updateInChild, writesFor } from './support/fixtures.js'

const governance = normalizedDocument('governance', 'trust registry governance framework', ['Ecosystem Governance Working Group'])
const keri = normalizedDocument('keri', 'KERI witnesses and SAIDs', ['Technology Stack Working Group'])
const bite = normalizedDocument('bite', 'bite size trust episode planning', ['Ecosystem Governance Working Group', 'Bite Size Trust Task Force'])
const corpus = [governance, keri, bite]
const corpusWrites = corpus.flatMap((doc, i) => writesFor(doc, axis(DIM, i)))

async function seeded(t: TestContext, kind: BackendKind) {
  const store = await tempStore(t, kind)
  const index = await store.open()
  await index.create()
  await index.update({ add: corpusWrites })
  return { ...store, index }
}

const chunkIds = (chunks: { metadata: Record<string, unknown> }[]) =>
  chunks.map((chunk) => chunk.metadata.chunk_id as string).sort()

async function unitValues(index: IndexBackend, wg: string): Promise<string[]> {
  return (await index.listChunks())
    .map((chunk) => chunk.metadata.organizational_unit as string)
    .filter((value) => value.includes(wg))
}

for (const kind of BACKEND_KINDS) {
  const skip = await openBackend({ kind, dimensions: DIM })
    .then(() => undefined, (error: Error) => `${kind} backend unavailable: ${error.message}`)

  test(`${kind}: create, detect and drop an index`, { skip }, async (t) => {
    const index = await (await tempStore(t, kind)).open()
    assert.equal(await index.isCreated(), false)
    await index.create()
    assert.equal(await index.isCreated(), true)
    await index.drop()
    assert.equal(await index.isCreated(), false)
  })

  test(`${kind}: stored chunks keep their identity and full metadata`, { skip }, async (t) => {
    const { index } = await seeded(t, kind)
    const listed = await index.listChunks()
    const byChunk = new Map(listed.map((chunk) => [chunk.metadata.chunk_id, chunk.metadata]))
    assert.equal(listed.length, corpusWrites.length)
    for (const { metadata } of corpusWrites) assert.deepEqual(byChunk.get(metadata.chunk_id), metadata)
    const report = assessConsistency(listed, corpus.map((doc) => ({ filename: `${doc.document.title}.json`, parsed: doc })))
    assert.equal(report.status, 'consistent', JSON.stringify(report.findings))
  })

  test(`${kind}: search hits resolve to their documents and provenance`, { skip }, async (t) => {
    const { dir, index } = await seeded(t, kind)
    const docsDir = path.join(dir, 'documents')
    await fs.mkdir(docsDir)
    for (const doc of corpus) await fs.writeFile(path.join(docsDir, `${doc.document.title}.json`), JSON.stringify(doc))
    const documents = await loadDocuments(docsDir)
    const written = new Map(corpusWrites.map((write) => [write.metadata.chunk_id, write.metadata]))

    const hits = [
      ...(await search(index, 'KERI witnesses', 10, { vector: axis(DIM, 1) })).hits,
      ...(index.queryText ? await index.queryText('KERI witnesses', axis(DIM, 1), 10) : []),
    ]
    assert.ok(hits.some((hit) => hit.metadata.document_id === keri.identifier))
    for (const hit of hits) {
      assert.deepEqual(hit.metadata, written.get(hit.metadata.chunk_id as string))
      const doc = corpus.find((d) => d.identifier === hit.metadata.document_id)!
      const resolution = toSearchResult(hit.metadata, hit.score, documents.get(doc.identifier))
      assert.equal(resolution.status, 'resolved')
      if (resolution.status !== 'resolved') continue
      assert.equal(resolution.result.chunk_id, hit.metadata.chunk_id)
      assert.deepEqual(resolution.result.organizational_unit, doc.document.organizational_unit)
      assert.deepEqual(resolution.result.source, {
        system: doc.provenance.source_system,
        identifier: doc.provenance.source_identifier,
        url: doc.provenance.source_url,
      })
    }
  })

  test(`${kind}: a reader opens beside the writer and cannot write`, { skip }, async (t) => {
    const { index, open } = await seeded(t, kind)
    const reader = await open({ readOnly: true })
    assert.deepEqual(chunkIds(await reader.listChunks()), chunkIds(await index.listChunks()))
    const [write] = writesFor(normalizedDocument('late', 'late words', ['Group']), axis(DIM, 5))
    await assert.rejects(reader.update({ add: [write] }), /read-only/)
    await assert.rejects(reader.drop(), /read-only/)
    assert.equal((await reader.listChunks()).length, 3)
    await index.close()
    const writer = await open()
    await writer.update({ add: [write] })
    assert.equal((await writer.listChunks()).length, 4)
  })

  test(`${kind}: a store from another embedding space is refused`, { skip }, async (t) => {
    const { index, open } = await seeded(t, kind)
    const [write] = writesFor(normalizedDocument('other', 'other words', ['Group']), axis(DIM, 5))
    await assert.rejects(
      index.update({ add: [{ ...write, metadata: { ...write.metadata, embedding_model: 'other-model' } }] }),
      /embedded with other-model/
    )
    await index.close()
    for (const options of [{ dimensions: DIM / 2 }, { model: 'other-model' }]) {
      const other = await open(options)
      await assert.rejects(other.listChunks(), /incompatible store schema|rebuild the index/)
      await other.close()
    }
  })

  test(`${kind}: listing returns every chunk past one page`, { skip }, async (t) => {
    const index = await (await tempStore(t, kind)).open()
    await index.create()
    const writes = Array.from({ length: 1001 }, (_, i) =>
      writesFor(normalizedDocument(`page-${i}`, `entry ${i}`, ['Group']), axis(DIM, i))).flat()
    await index.update({ add: writes })
    assert.deepEqual(chunkIds(await index.listChunks()), chunkIds(writes))
  })

  test(`${kind}: vector queries rank by cosine, best first`, { skip }, async (t) => {
    const { index } = await seeded(t, kind)
    const query = [0.2, 1, 0.5, 0, 0, 0, 0, 0]
    const hits = await index.queryVector(query, 3)
    assert.deepEqual(hits.map((hit) => hit.metadata.document_id), [keri.identifier, bite.identifier, governance.identifier])
    for (let i = 1; i < hits.length; i++) assert.ok(hits[i - 1].score >= hits[i].score)
    assert.ok(Math.abs(hits[0].score - 1 / Math.hypot(0.2, 1, 0.5)) < 1e-6)
    assert.equal((await index.queryVector(query, 1)).length, 1)
    if (index.queryText) {
      const cosine = new Map(hits.map((hit) => [hit.id, hit.score]))
      const text = await index.queryText('KERI governance episode', query, 10)
      assert.equal(text.length, 3)
      for (let i = 1; i < text.length; i++) assert.ok(text[i - 1].score >= text[i].score)
      for (const hit of text) assert.ok(Math.abs(hit.vectorScore - cosine.get(hit.id)!) < 1e-6)
    }
  })

  test(`${kind}: filters restrict to exact organizational_unit values`, { skip }, async (t) => {
    const { index } = await seeded(t, kind)
    const values = await unitValues(index, 'Ecosystem Governance')
    assert.equal(values.length, 2)
    const hits = await index.queryVector(axis(DIM, 1), 10, { organizational_unit: values })
    assert.deepEqual(hits.map((hit) => hit.metadata.document_id).sort(), [governance.identifier, bite.identifier].sort())
    const one = await index.queryVector(axis(DIM, 1), 10, { organizational_unit: [values.find((v) => v.includes('Bite'))!] })
    assert.deepEqual(one.map((hit) => hit.metadata.document_id), [bite.identifier])
    assert.deepEqual(await index.queryVector(axis(DIM, 1), 10, { organizational_unit: [] }), [])
    assert.deepEqual(await index.queryVector(axis(DIM, 1), 10, { organizational_unit: ['["Nobody"]'] }), [])
    if (index.queryText) {
      const text = await index.queryText('governance trust', axis(DIM, 1), 10, { organizational_unit: values })
      assert.deepEqual(text.map((hit) => hit.metadata.document_id).sort(), [governance.identifier, bite.identifier].sort())
      assert.deepEqual(await index.queryText('governance', axis(DIM, 1), 10, { organizational_unit: [] }), [])
    }
  })

  test(`${kind}: removal and replacement survive reopening`, { skip }, async (t) => {
    const { indexPath, open } = await tempStore(t, kind)
    await updateInChild(kind, indexPath, { add: corpusWrites, removeDocuments: [] })
    const edited = normalizedDocument('keri', 'KERI witnesses, watchers and SAIDs', ['Technology Stack Working Group'])
    await updateInChild(kind, indexPath, { add: writesFor(edited, axis(DIM, 3)), removeDocuments: [keri.identifier] })

    const expected = chunkIds([...writesFor(governance, []), ...writesFor(bite, []), ...writesFor(edited, [])])
    assert.deepEqual(await listInChild(kind, indexPath), expected)
    const index = await open({ readOnly: true })
    assert.deepEqual(chunkIds(await index.listChunks()), expected)
    const [top] = await index.queryVector(axis(DIM, 3), 1)
    assert.equal(top.metadata.document_id, edited.identifier)
    assert.ok(!(await index.queryVector(axis(DIM, 1), 10)).some((hit) => hit.metadata.document_id === keri.identifier))
    if (index.queryText) {
      assert.deepEqual((await index.queryText('watchers', axis(DIM, 3), 10)).map((hit) => hit.metadata.document_id), [edited.identifier])
    }
  })

  test(`${kind}: a rejected update writes nothing`, { skip }, async (t) => {
    const { index } = await seeded(t, kind)
    const before = chunkIds(await index.listChunks())
    const [good] = writesFor(normalizedDocument('extra', 'extra words', ['Technology Stack Working Group']), axis(DIM, 4))
    const bad = { ...good, metadata: { ...good.metadata, chunk_id: good.metadata.chunk_id + '-bad' }, vector: [1, 2, 3] }
    await assert.rejects(index.update({ add: [good, bad] }), /expected 8 finite vector values/)
    await assert.rejects(index.update({ add: [{ ...good, vector: axis(DIM, 0, Number.NaN) }] }), /finite/)
    assert.deepEqual(chunkIds(await index.listChunks()), before)
  })

  test(`${kind}: a corrupt store is an error, not an empty index`, { skip }, async (t) => {
    const { indexPath } = await tempStore(t, kind)
    await updateInChild(kind, indexPath, { add: corpusWrites, removeDocuments: [] })
    assert.equal((await listInChild(kind, indexPath)).length, 3)
    for (const entry of await fs.readdir(indexPath, { recursive: true, withFileTypes: true })) {
      if (entry.isFile()) await fs.writeFile(path.join(entry.parentPath, entry.name), 'not an index')
    }
    await assert.rejects(listInChild(kind, indexPath), (error: Error) => {
      assert.doesNotMatch(error.message, /already open/)
      return true
    })
  })

  test(`${kind}: search ranks a working group the global top N would miss`, { skip }, async (t) => {
    const index = await (await tempStore(t, kind)).open()
    await index.create()
    const crowd = Array.from({ length: 60 }, (_, i) =>
      normalizedDocument(`crowd-${i}`, `registry governance notes ${i}`, ['Technology Stack Working Group']))
    const small = normalizedDocument('small', 'registry governance for a small task force', ['Bite Size Trust Task Force'])
    await index.update({ add: [...crowd.flatMap((doc) => writesFor(doc, axis(DIM, 0))), ...writesFor(small, axis(DIM, 1))] })
    const { hits } = await search(index, 'registry governance', 3, { filterWg: 'bite size', vector: axis(DIM, 0) })
    assert.deepEqual(hits.map((hit) => hit.metadata.document_id), [small.identifier])
    assert.deepEqual(hits[0].matched_terms, ['registry', 'governance'])
    const none = await search(index, 'registry', 3, { filterWg: 'no such group', vector: axis(DIM, 0) })
    assert.deepEqual(none.hits, [])
  })

  test(`${kind}: search reaches a term match outside the vector candidates only with lexical support`, { skip }, async (t) => {
    const index = await (await tempStore(t, kind)).open()
    await index.create()
    const crowd = Array.from({ length: 60 }, (_, i) =>
      normalizedDocument(`crowd-${i}`, `weekly meeting notes ${i}`, ['Ecosystem Governance Working Group']))
    const target = normalizedDocument('target', 'witness rotation for KERI identifiers', ['Technology Stack Working Group'])
    await index.update({ add: [...crowd.flatMap((doc) => writesFor(doc, axis(DIM, 0))), ...writesFor(target, axis(DIM, 1))] })
    const { hits } = await search(index, 'KERI witness', 3, { vector: axis(DIM, 0) })
    const found = hits.find((hit) => hit.metadata.document_id === target.identifier)
    assert.equal(Boolean(found), Boolean(index.queryText))
    if (found) {
      assert.equal(hits[0], found)
      assert.equal(found.vector_candidate, false)
      assert.equal(found.vector_score, 0)
      assert.deepEqual(found.matched_terms, ['keri', 'witness'])
    }
  })
}
