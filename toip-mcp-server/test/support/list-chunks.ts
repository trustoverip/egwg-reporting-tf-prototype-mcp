import { openBackend, type BackendKind } from '../../src/open-backend.js'

const [kind, indexPath, dimensions] = process.argv.slice(2)
const index = await openBackend({ kind: kind as BackendKind, path: indexPath, dimensions: Number(dimensions), readOnly: true })
const ids = (await index.listChunks()).map((chunk) => chunk.metadata.chunk_id).sort()
await index.close()
process.stdout.write(JSON.stringify(ids))
