import fs from 'node:fs/promises'
import { performance } from 'node:perf_hooks'
import { openBackend, type BackendKind } from '../../src/open-backend.js'

const [kind, indexPath, vectorFile] = process.argv.slice(2)
const vector: number[] = JSON.parse(await fs.readFile(vectorFile, 'utf-8'))
const started = performance.now()
const index = await openBackend({ kind: kind as BackendKind, path: indexPath, dimensions: vector.length, readOnly: true })
await index.queryVector(vector, 10)
const first = performance.now() - started
const again = performance.now()
await index.queryVector(vector, 10)
const second = performance.now() - again
await index.close()
process.stdout.write(JSON.stringify({
  first_query_ms: first,
  second_query_ms: second,
  rss_mb: process.memoryUsage().rss / 2 ** 20,
}))
