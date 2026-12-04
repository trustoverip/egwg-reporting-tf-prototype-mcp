import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { BACKEND_KINDS, openBackend } from '../src/open-backend.js'
import { CHUNKS_PER_DOCUMENT, crashDocuments, crashWrites } from './support/crash-documents.js'
import { DIM, tempStore } from './support/fixtures.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const TRIALS = 12
const warmSkip = await openBackend({ kind: 'warm', dimensions: DIM })
  .then(() => false as const, (error: Error) => `warm backend unavailable: ${error.message}`)

for (const kind of BACKEND_KINDS) {
  const skip = kind === 'warm' && warmSkip
  test(`${kind}: killing the writer never leaves a readable partial document`, { skip }, async (t) => {
    let readable = 0
    let refused = 0
    for (let trial = 0; trial < TRIALS; trial++) {
      const { indexPath, open } = await tempStore(t, kind)
      const seed = await open()
      await seed.create()
      for (const document of crashDocuments()) await seed.update({ add: crashWrites(document, 0) })
      await seed.close()

      const child = spawn(
        process.execPath,
        ['--import', 'tsx', path.join(here, 'support', 'crash-writer.ts'), kind, indexPath],
        { cwd: path.join(here, '..'), stdio: ['ignore', 'pipe', 'inherit'] }
      )
      const exited = once(child, 'exit')
      await Promise.race([once(child.stdout, 'data'), exited])
      await new Promise((resolve) => setTimeout(resolve, Math.random() * 100))
      child.kill('SIGKILL')
      const [, signal] = await exited
      assert.equal(signal, 'SIGKILL', 'the writer failed before it was killed')

      let chunks
      try {
        chunks = await (await open()).listChunks()
      } catch {
        refused++
        continue
      }
      readable++
      for (const document of crashDocuments()) {
        const stored = chunks.filter((chunk) => chunk.metadata.document_id === document.identifier)
        assert.equal(stored.length, CHUNKS_PER_DOCUMENT)
        assert.equal(new Set(stored.map((chunk) => chunk.metadata.chunk_id)).size, CHUNKS_PER_DOCUMENT)
        assert.equal(new Set(stored.map((chunk) => chunk.metadata.date)).size, 1)
      }
    }
    t.diagnostic(`${readable} stores readable and whole, ${refused} refused`)
    if (kind === 'warm') assert.equal(refused, 0)
  })
}
