import type { ChunkWrite } from '../../src/index-backend.js'
import type { NormalizedDocument } from '../../src/types.js'
import { axis, DIM, normalizedDocument, writesFor } from './fixtures.js'

export const CHUNKS_PER_DOCUMENT = 11

export const crashDocuments = () =>
  ['one', 'two', 'three'].map((name) => normalizedDocument(name, 'word '.repeat(5000), ['Group']))

/** Each generation is one document-level write; `date` records which one a chunk came from. */
export const crashWrites = (document: NormalizedDocument, generation: number): ChunkWrite[] =>
  writesFor(document, axis(DIM, generation)).map((write) => ({
    ...write,
    metadata: { ...write.metadata, date: String(generation) },
  }))
