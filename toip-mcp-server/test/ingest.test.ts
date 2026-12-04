import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs/promises'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'
import { chunkMetadata, toEmbeddedChunks } from '../src/chunks.js'
import { ingest, type Options } from '../src/ingest.js'
import { BACKEND_KINDS, openBackend } from '../src/open-backend.js'
import { axis, DIM, normalizedDocument, tempStore, writesFor } from './support/fixtures.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const examplePath = path.join(
  here,
  '..',
  '..',
  'mcp_data_generation',
  'tests',
  'normalized_document.example.json'
)

async function indexedWithUnreadableInput() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'toip-ingest-'))
  const indexPath = path.join(dir, 'index')
  const dataDir = path.join(dir, 'curated')
  await fs.mkdir(dataDir)

  const [chunk] = toEmbeddedChunks(JSON.parse(await fs.readFile(examplePath, 'utf-8')))
  const index = await openBackend({ kind: 'vectra', path: indexPath, dimensions: 3 })
  await index.create()
  await index.update({ add: [{ vector: [0.1, 0.2, 0.3], metadata: chunkMetadata(chunk) }] })

  await fs.writeFile(path.join(dataDir, 'broken.json'), '{')
  await fs.mkdir(path.join(dataDir, 'unreadable.json'))

  const options: Options = { dataDir, batchSize: 32, limit: Infinity, prune: false, rebuild: false }
  return { dir, index, options }
}

test('unreadable and malformed files are skipped with distinct warnings', async (t) => {
  const { dir, index, options } = await indexedWithUnreadableInput()
  const warn = t.mock.method(console, 'warn', () => {})
  t.mock.method(console, 'log', () => {})
  try {
    await ingest(index, options)

    const warnings = warn.mock.calls.map((call) => String(call.arguments[0]))
    assert.ok(warnings.some((w) => w.includes('broken.json is not valid JSON')))
    assert.ok(warnings.some((w) => w.includes('unreadable.json could not be read')))
    assert.equal((await index.listChunks()).length, 1)
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
})

test('--prune is refused when input files could not be validated', async (t) => {
  const { dir, index, options } = await indexedWithUnreadableInput()
  t.mock.method(console, 'warn', () => {})
  t.mock.method(console, 'log', () => {})
  try {
    await assert.rejects(ingest(index, { ...options, prune: true }), /--prune refused: 2 file/)
    assert.equal((await index.listChunks()).length, 1)
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
})

const warmSkip = await openBackend({ kind: 'warm', dimensions: DIM })
  .then(() => false as const, (error: Error) => `warm backend unavailable: ${error.message}`)

for (const kind of BACKEND_KINDS) {
  const skip = kind === 'warm' && warmSkip
  test(`${kind}: a partly indexed document is replaced, not skipped`, { skip }, async (t) => {
    const { dir, open } = await tempStore(t, kind)
    const doc = normalizedDocument('long', 'word '.repeat(1200), ['Group'])
    const writes = writesFor(doc, axis(DIM, 0))
    assert.ok(writes.length > 2)
    const expected = writes.map((write) => write.metadata.chunk_id).sort()
    const dataDir = path.join(dir, 'curated')
    await fs.mkdir(dataDir)
    await fs.writeFile(path.join(dataDir, 'long.json'), JSON.stringify(doc))
    const index = await open()
    await index.create()
    await index.update({ add: writes.slice(0, 1) })

    t.mock.method(console, 'warn', () => {})
    t.mock.method(console, 'log', () => {})
    let embedded = 0
    const embed = async (texts: string[]) => {
      embedded += texts.length
      return texts.map(() => axis(DIM, 0))
    }
    const options: Options = { dataDir, batchSize: 32, limit: Infinity, prune: false, rebuild: false }
    for (let run = 0; run < 2; run++) {
      await ingest(index, options, embed)
      const stored = (await index.listChunks()).map((chunk) => chunk.metadata.chunk_id).sort()
      assert.deepEqual(stored, expected)
      assert.equal(embedded, writes.length)
    }
  })
}
