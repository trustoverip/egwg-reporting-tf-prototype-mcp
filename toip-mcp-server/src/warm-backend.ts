/** WARM (warm-memory) backend. Each Embedded Chunk is one WARM document whose id is its chunk_id. */
import fs from 'fs/promises'
import path from 'path'
import {
  assertWritable,
  validateWrites,
  type ChunkFilter,
  type ChunkWrite,
  type EmbeddingSpace,
  type IndexBackend,
  type IndexChanges,
  type IndexedChunk,
  type LexicalChunk,
  type ScoredChunk,
} from './index-backend.js'

// The parts of warm-memory 0.7.7 used here. They are typed locally, and the
// package is imported by a variable, so tsc builds without the optional package.
interface WarmHit {
  documentId: string
  metadata: Record<string, unknown>
  score: number
  lexicalScore: number
  semanticScore?: number
}

interface WarmDocument {
  id: string
  text: string
  metadata: Record<string, unknown>
  embeddings: number[][]
  chunkWords: number
  overlapWords: number
  storeText: boolean
}

type WarmOp = { op: 'memorize'; document: WarmDocument } | { op: 'delete'; id: string }

type WarmFilter = { filter?: { organizational_unit: { $in: string[] } } }

interface WarmEngine {
  writeBatch(ops: WarmOp[]): Promise<{ op: string; chunks?: number }[]>
  listDocuments(after?: string | null, limit?: number | null): Promise<{ id: string; metadata: Record<string, unknown> }[]>
  searchDocuments(
    text: string,
    options: { k: number; embedding: number[]; semanticWeight: number } & WarmFilter
  ): Promise<WarmHit[]>
  searchVectors(vector: number[], k: number, options: { mode: 'exact' } & WarmFilter): Promise<WarmHit[]>
  flush(): Promise<void>
  close(): void
}

interface WarmConfig {
  embeddingModel: string
  embeddingRevision: string
  embeddingDimensions: number
}

interface WarmModule {
  WarmMemorySystem: {
    new (dimensions: number, storagePath: string, config?: WarmConfig): WarmEngine
    openReadOnly(dimensions: number, storagePath: string, config: WarmConfig): WarmEngine
  }
}

const WARM_PACKAGE = 'warm-memory'
const LOCK_FILE = '.hms.lock'
const STORE_FILE = 'store.json'
const HYPERVECTOR_DIMENSIONS = 1024
const CHUNK_WORDS = 4096
const LIST_PAGE = 1000
// WARM's limits for one writeBatch, with its 32 MiB encoded size budgeted at half.
const MAX_BATCH_OPS = 4096
const MAX_BATCH_VALUES = 1_048_576
const MAX_BATCH_BYTES = 16 * 2 ** 20
const MAX_FILTER_VALUES = 1024

export class WarmBackend implements IndexBackend {
  private engine: WarmEngine | undefined
  private closed = false

  private constructor(
    private readonly warm: WarmModule,
    private readonly path: string,
    private readonly space: EmbeddingSpace,
    private readonly readOnly: boolean
  ) {}

  static async load(path: string, space: EmbeddingSpace, readOnly = false): Promise<WarmBackend> {
    let warm: WarmModule
    try {
      warm = (await import(WARM_PACKAGE)) as WarmModule
    } catch (error) {
      throw new Error(
        `TOIP_INDEX_BACKEND=warm needs the optional ${WARM_PACKAGE} package, which did not load ` +
          `(${(error as Error).message}). Run npm install without --omit=optional.`
      )
    }
    return new WarmBackend(warm, path, space, readOnly)
  }

  private open(): WarmEngine {
    if (this.closed) throw new Error(`${this.path} is closed`)
    if (this.engine) return this.engine
    const { WarmMemorySystem } = this.warm
    const config = {
      embeddingModel: this.space.model,
      embeddingRevision: '1',
      embeddingDimensions: this.space.dimensions,
    }
    this.engine = this.readOnly
      ? WarmMemorySystem.openReadOnly(HYPERVECTOR_DIMENSIONS, this.path, config)
      : new WarmMemorySystem(HYPERVECTOR_DIMENSIONS, this.path, config)
    return this.engine
  }

  async isCreated(): Promise<boolean> {
    if (this.engine) return true
    try {
      await fs.access(path.join(this.path, STORE_FILE))
      return true
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
      throw error
    }
  }

  async create(): Promise<void> {
    assertWritable(this.path, this.readOnly)
    await this.open().flush()
  }

  async drop(): Promise<void> {
    assertWritable(this.path, this.readOnly)
    if (!(await this.isCreated())) return
    this.engine ??= await this.openForDrop()
    // The engine stays open, and so keeps its writer lock, until the store is empty.
    // The lock file stays in place: another writer must contend on the same file.
    const entries = (await fs.readdir(this.path)).filter((name) => name !== LOCK_FILE && name !== STORE_FILE)
    // The manifest goes last, so an interrupted drop still reads as a created store.
    for (const name of [...entries, STORE_FILE]) {
      await fs.rm(path.join(this.path, name), { recursive: true, force: true })
    }
    this.engine.close()
    this.engine = undefined
  }

  private async openForDrop(): Promise<WarmEngine> {
    try {
      return this.open()
    } catch (error) {
      if (this.closed || (error as Error).message.includes('[store_locked]')) throw error
      try {
        const manifest = JSON.parse(await fs.readFile(path.join(this.path, STORE_FILE), 'utf-8'))
        const stored = manifest.embedding_space
        return new this.warm.WarmMemorySystem(manifest.dimensions, this.path, stored && {
          embeddingModel: stored.model,
          embeddingRevision: stored.revision,
          embeddingDimensions: stored.dimensions,
        })
      } catch (cause) {
        throw new Error(
          `${this.path} cannot be opened (${(cause as Error).message}), so its writer lock cannot be ` +
            `taken and it was not deleted. Stop every process using it, then delete the directory.`
        )
      }
    }
  }

  async listChunks(): Promise<IndexedChunk[]> {
    const engine = this.open()
    const chunks: IndexedChunk[] = []
    let after: string | null = null
    for (;;) {
      const page = await engine.listDocuments(after, LIST_PAGE)
      if (page.length === 0) return chunks
      for (const { id, metadata } of page) chunks.push({ id, metadata })
      after = page[page.length - 1].id
    }
  }

  async update({ add = [], remove = [] }: IndexChanges): Promise<void> {
    assertWritable(this.path, this.readOnly)
    validateWrites(add, this.space)
    if (add.length === 0 && remove.length === 0) return
    const batches = await this.batches(add, remove)
    const engine = this.open()
    for (const ops of batches) {
      const results = await engine.writeBatch(ops)
      const split = results.findIndex((result) => result.op === 'memorize' && result.chunks !== 1)
      if (split !== -1) {
        throw new Error(`WARM split ${(ops[split] as { document: WarmDocument }).document.id} into ${results[split].chunks} chunks`)
      }
    }
  }

  // Split only between documents, so each document's changes commit together.
  private async batches(add: ChunkWrite[], remove: string[]): Promise<WarmOp[][]> {
    const ops: WarmOp[] = [
      ...remove.map((id): WarmOp => ({ op: 'delete', id })),
      ...add.map((write): WarmOp => ({
        op: 'memorize',
        document: {
          id: write.metadata.chunk_id as string,
          text: String(write.metadata.text ?? ''),
          metadata: write.metadata,
          embeddings: [write.vector],
          chunkWords: CHUNK_WORDS,
          overlapWords: 0,
          storeText: false,
        },
      })),
    ]
    const sizes = ops.map(sizeOf)
    if (fits(sizes.reduce(plus, EMPTY))) return [ops]

    const owner = new Map<string, string>()
    if (remove.length > 0) {
      for (const chunk of await this.listChunks()) owner.set(chunk.id, String(chunk.metadata.document_id))
    }
    const byDocument = new Map<string, number[]>()
    ops.forEach((op, i) => {
      const documentId = op.op === 'delete' ? owner.get(op.id) ?? op.id : String(op.document.metadata.document_id)
      const group = byDocument.get(documentId)
      if (group) group.push(i)
      else byDocument.set(documentId, [i])
    })

    const batches: WarmOp[][] = []
    let current: WarmOp[] = []
    let used = EMPTY
    for (const [documentId, group] of byDocument) {
      const size = group.reduce((sum, i) => plus(sum, sizes[i]), EMPTY)
      if (!fits(size)) throw new Error(`${documentId}: its chunk changes exceed one atomic WARM batch`)
      if (!fits(plus(used, size))) {
        batches.push(current)
        current = []
        used = EMPTY
      }
      for (const i of group) current.push(ops[i])
      used = plus(used, size)
    }
    if (current.length > 0) batches.push(current)
    return batches
  }

  private filterOptions(filter?: ChunkFilter): WarmFilter | null {
    if (!filter) return {}
    const values = filter.organizational_unit
    if (values.length === 0) return null
    if (values.length > MAX_FILTER_VALUES) {
      throw new Error(`WARM filters on at most ${MAX_FILTER_VALUES} organizational_unit values, not ${values.length}`)
    }
    return { filter: { organizational_unit: { $in: values } } }
  }

  async queryVector(vector: number[], k: number, filter?: ChunkFilter): Promise<ScoredChunk[]> {
    const options = this.filterOptions(filter)
    if (options === null) return []
    const hits = await this.open().searchVectors(vector, k, { mode: 'exact', ...options })
    return hits.map((hit) => ({ id: hit.documentId, metadata: hit.metadata, score: hit.score }))
  }

  async queryText(text: string, vector: number[], k: number, filter?: ChunkFilter): Promise<LexicalChunk[]> {
    const options = this.filterOptions(filter)
    if (options === null || text.trim() === '') return []
    // With semanticWeight 0 the ranking is BM25 alone; the embedding only fills in semanticScore.
    const hits = await this.open().searchDocuments(text, { k, embedding: vector, semanticWeight: 0, ...options })
    return hits.map((hit) => {
      if (typeof hit.semanticScore !== 'number') {
        throw new Error(`WARM returned ${hit.documentId} without a vector score`)
      }
      return { id: hit.documentId, metadata: hit.metadata, score: hit.lexicalScore, vectorScore: hit.semanticScore }
    })
  }

  async close(): Promise<void> {
    this.closed = true
    this.engine?.close()
    this.engine = undefined
  }
}

interface BatchSize {
  ops: number
  values: number
  bytes: number
}

const EMPTY: BatchSize = { ops: 0, values: 0, bytes: 0 }

function sizeOf(op: WarmOp): BatchSize {
  if (op.op === 'delete') return { ops: 1, values: 0, bytes: op.id.length }
  const { document } = op
  const values = document.embeddings.reduce((sum, vector) => sum + vector.length, 0)
  const bytes = document.id.length + Buffer.byteLength(document.text) +
    Buffer.byteLength(JSON.stringify(document.metadata)) + 4 * values
  return { ops: 1, values, bytes }
}

const plus = (a: BatchSize, b: BatchSize): BatchSize =>
  ({ ops: a.ops + b.ops, values: a.values + b.values, bytes: a.bytes + b.bytes })

const fits = (size: BatchSize) =>
  size.ops <= MAX_BATCH_OPS && size.values <= MAX_BATCH_VALUES && size.bytes <= MAX_BATCH_BYTES
