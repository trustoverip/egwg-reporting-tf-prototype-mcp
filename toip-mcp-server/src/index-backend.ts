/**
 * How Knowledge Indexing stores and queries Embedded Chunks. A backend refuses
 * writes and stores from another embedding space.
 */
export interface IndexedChunk {
  id: string
  metadata: Record<string, unknown>
}

export interface ScoredChunk extends IndexedChunk {
  score: number
}

export interface LexicalChunk extends ScoredChunk {
  vectorScore: number
}

export interface ChunkWrite {
  metadata: Record<string, string | number>
  vector: number[]
}

/** Exact organizational_unit values; an empty list matches nothing. */
export interface ChunkFilter {
  organizational_unit: string[]
}

export interface EmbeddingSpace {
  model: string
  dimensions: number
}

export interface IndexChanges {
  add?: ChunkWrite[]
  /** IndexedChunk ids. */
  remove?: string[]
}

export interface IndexBackend {
  isCreated(): Promise<boolean>
  create(): Promise<void>
  drop(): Promise<void>
  listChunks(): Promise<IndexedChunk[]>
  /**
   * Validated before anything is written. If the writing process dies, each
   * document keeps all of its changes or none, or the store refuses to be read
   * and has to be rebuilt (or deleted by hand if it cannot be opened). Power
   * loss is not covered.
   */
  update(changes: IndexChanges): Promise<void>
  queryVector(vector: number[], k: number, filter?: ChunkFilter): Promise<ScoredChunk[]>
  /** Lexical ranking over every chunk the filter admits. */
  queryText?(text: string, vector: number[], k: number, filter?: ChunkFilter): Promise<LexicalChunk[]>
  close(): Promise<void>
}

export function assertWritable(path: string, readOnly: boolean): void {
  if (readOnly) throw new Error(`${path} is open read-only`)
}

export function validateWrites(writes: ChunkWrite[], space: EmbeddingSpace): void {
  for (const { metadata, vector } of writes) {
    const chunkId = metadata.chunk_id
    if (typeof chunkId !== 'string' || chunkId === '') {
      throw new Error('Every indexed chunk needs a chunk_id')
    }
    if (typeof metadata.document_id !== 'string' || metadata.document_id === '') {
      throw new Error(`${chunkId}: missing document_id`)
    }
    if (metadata.embedding_model !== space.model) {
      throw new Error(`${chunkId}: embedded with ${metadata.embedding_model}, but this index holds ${space.model} vectors`)
    }
    if (vector.length !== space.dimensions || !vector.every(Number.isFinite)) {
      throw new Error(`${chunkId}: expected ${space.dimensions} finite vector values, got ${vector.length}`)
    }
  }
}
