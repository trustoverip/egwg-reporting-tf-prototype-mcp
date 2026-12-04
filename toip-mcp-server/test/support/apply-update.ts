import fs from 'node:fs/promises'
import type { ChunkWrite } from '../../src/index-backend.js'
import { openBackend, type BackendKind } from '../../src/open-backend.js'

const [kind, indexPath, dimensions, changesPath] = process.argv.slice(2)
const changes: { add: ChunkWrite[]; removeDocuments: string[] } =
  JSON.parse(await fs.readFile(changesPath, 'utf-8'))
const index = await openBackend({ kind: kind as BackendKind, path: indexPath, dimensions: Number(dimensions) })
if (!(await index.isCreated())) await index.create()
const gone = new Set(changes.removeDocuments)
const remove = (await index.listChunks())
  .filter((chunk) => gone.has(chunk.metadata.document_id as string))
  .map((chunk) => chunk.id)
await index.update({ add: changes.add, remove })
await index.close()
