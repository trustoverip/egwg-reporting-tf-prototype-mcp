import { openBackend, type BackendKind } from '../../src/open-backend.js'
import { crashDocuments, crashWrites } from './crash-documents.js'
import { DIM } from './fixtures.js'

const [kind, indexPath] = process.argv.slice(2)
const index = await openBackend({ kind: kind as BackendKind, path: indexPath, dimensions: DIM })
const documents = crashDocuments()
for (let generation = 1; ; generation++) {
  for (const document of documents) {
    const remove = (await index.listChunks())
      .filter((chunk) => chunk.metadata.document_id === document.identifier)
      .map((chunk) => chunk.id)
    await index.update({ remove, add: crashWrites(document, generation) })
    process.stdout.write('.')
  }
}
