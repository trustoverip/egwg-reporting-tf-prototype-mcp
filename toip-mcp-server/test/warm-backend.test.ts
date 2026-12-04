import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { openBackend } from '../src/open-backend.js'
import { axis, DIM, listInChild, normalizedDocument, tempStore, updateInChild, writesFor } from './support/fixtures.js'

const skip = await openBackend({ kind: 'warm', dimensions: DIM })
  .then(() => undefined, (error: Error) => `warm backend unavailable: ${error.message}`)

test('warm: a second writer process is refused, a reader process is admitted', { skip }, async (t) => {
  const { indexPath, open } = await tempStore(t, 'warm')
  const index = await open()
  await index.create()
  await index.update({ add: writesFor(normalizedDocument('a', 'alpha', ['Group']), axis(DIM, 0)) })
  assert.equal((await listInChild('warm', indexPath)).length, 1)
  await assert.rejects(updateInChild('warm', indexPath, { add: [], removeDocuments: [] }), /already open/)
})

test('warm: one document never spans two batches', { skip }, async (t) => {
  const index = await (await tempStore(t, 'warm')).open()
  await index.create()
  const [write] = writesFor(normalizedDocument('huge', 'huge', ['Group']), axis(DIM, 0))
  const at = (i: number) => ({ ...write, metadata: { ...write.metadata, chunk_id: `${write.metadata.chunk_id}-${i}` } })
  await assert.rejects(index.update({ add: Array.from({ length: 4097 }, (_, i) => at(i)) }), /exceed one atomic WARM batch/)
  assert.deepEqual(await index.listChunks(), [])
  await index.update({ add: Array.from({ length: 4096 }, (_, i) => at(i)) })
  assert.equal((await index.listChunks()).length, 4096)
})

test('warm: a filter on more than 1024 values is refused, not truncated', { skip }, async (t) => {
  const index = await (await tempStore(t, 'warm')).open()
  await index.create()
  await index.update({ add: writesFor(normalizedDocument('a', 'alpha', ['Group']), axis(DIM, 0)) })
  const values = (n: number) => ['["Group"]', ...Array.from({ length: n - 1 }, (_, i) => `["Other ${i}"]`)]
  assert.equal((await index.queryVector(axis(DIM, 0), 5, { organizational_unit: values(1024) })).length, 1)
  await assert.rejects(index.queryVector(axis(DIM, 0), 5, { organizational_unit: values(1025) }), /at most 1024/)
})

test('warm: an update past one batch keeps every document', { skip }, async (t) => {
  const index = await (await tempStore(t, 'warm', 512)).open()
  await index.create()
  const writes = Array.from({ length: 4097 }, (_, i) =>
    writesFor(normalizedDocument(`bulk-${i}`, `bulk ${i}`, ['Group']), axis(512, i))).flat()
  await index.update({ add: writes })
  const stored = await index.listChunks()
  assert.equal(stored.length, 4097)
  await index.update({ remove: stored.map((chunk) => chunk.id) })
  assert.deepEqual(await index.listChunks(), [])
})

const here = path.dirname(fileURLToPath(import.meta.url))
const one = () => writesFor(normalizedDocument('a', 'alpha', ['Group']), axis(DIM, 0))

test('warm: drop is refused while another process owns the store', { skip }, async (t) => {
  const { indexPath, open } = await tempStore(t, 'warm')
  const seed = await open()
  await seed.create()
  await seed.update({ add: one() })
  await seed.close()

  const owner = spawn(
    process.execPath,
    ['--import', 'tsx', path.join(here, 'support', 'hold-writer.ts'), indexPath],
    { cwd: path.join(here, '..'), stdio: ['pipe', 'pipe', 'inherit'] }
  )
  t.after(() => void owner.kill('SIGKILL'))
  const exited = once(owner, 'exit')
  await Promise.race([once(owner.stdout, 'data'), exited])
  assert.equal(owner.exitCode, null)

  await assert.rejects((await open()).drop(), /store_locked/)
  await assert.rejects((await open({ model: 'other-model' })).drop(), /store_locked/)
  assert.equal((await listInChild('warm', indexPath)).length, 1)

  owner.stdin.end()
  await exited
  const after = await open()
  await after.drop()
  assert.equal(await after.isCreated(), false)
})

test('warm: no other writer gets in while drop is deleting', { skip }, async (t) => {
  const { indexPath, open } = await tempStore(t, 'warm')
  const index = await open()
  await index.create()
  await index.update({ add: one() })

  const rm = fs.rm
  let attempts = 0
  const mocked = t.mock.method(fs, 'rm', async (...args: Parameters<typeof rm>) => {
    await assert.rejects(updateInChild('warm', indexPath, { add: [], removeDocuments: [] }), /store_locked/)
    attempts++
    await rm(...args)
    await assert.rejects(updateInChild('warm', indexPath, { add: [], removeDocuments: [] }), /store_locked/)
  })
  await index.drop()
  mocked.mock.restore()
  assert.ok(attempts > 1)
  assert.deepEqual(await fs.readdir(indexPath).then((names) => names.includes('store.json')), false)
})

test('warm: a store from another embedding space can be rebuilt', { skip }, async (t) => {
  const { open } = await tempStore(t, 'warm')
  const old = await open({ model: 'old-model', dimensions: 4 })
  await old.create()
  await old.close()

  const index = await open()
  await index.drop()
  assert.equal(await index.isCreated(), false)
  await index.create()
  assert.deepEqual(await index.listChunks(), [])
  await index.update({ add: one() })
  await index.close()
  assert.equal((await (await open()).listChunks()).length, 1)
})

test('warm: a store that cannot be opened is not deleted', { skip }, async (t) => {
  const { indexPath, open } = await tempStore(t, 'warm')
  await fs.mkdir(indexPath)
  await fs.writeFile(path.join(indexPath, 'store.json'), '{')
  await assert.rejects((await open()).drop(), /was not deleted/)
  assert.equal(await fs.readFile(path.join(indexPath, 'store.json'), 'utf-8'), '{')
})
