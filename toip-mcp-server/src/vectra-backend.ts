import { LocalIndex, type MetadataFilter } from 'vectra'
import {
  assertWritable,
  validateWrites,
  type ChunkFilter,
  type EmbeddingSpace,
  type IndexBackend,
  type IndexChanges,
  type IndexedChunk,
  type ScoredChunk,
} from './index-backend.js'

export class VectraBackend implements IndexBackend {
  private readonly index: LocalIndex
  private checked = false

  constructor(
    private readonly path: string,
    private readonly space: EmbeddingSpace,
    private readonly readOnly = false
  ) {
    this.index = new LocalIndex(path)
  }

  // Vectra does not record the embedding model, so the stored items are checked once.
  private async checkEmbeddingSpace(): Promise<void> {
    if (this.checked) return
    for (const item of await this.index.listItems()) {
      const model = item.metadata.embedding_model
      if (model !== this.space.model || item.vector.length !== this.space.dimensions) {
        throw new Error(
          `${this.path} holds ${String(model)} vectors of ${item.vector.length} dimensions, ` +
            `not ${this.space.model} of ${this.space.dimensions}; rebuild the index`
        )
      }
    }
    this.checked = true
  }

  isCreated(): Promise<boolean> {
    return this.index.isIndexCreated()
  }

  async create(): Promise<void> {
    assertWritable(this.path, this.readOnly)
    await this.index.createIndex()
  }

  async drop(): Promise<void> {
    assertWritable(this.path, this.readOnly)
    await this.index.deleteIndex()
    this.checked = false
  }

  async listChunks(): Promise<IndexedChunk[]> {
    await this.checkEmbeddingSpace()
    return (await this.index.listItems()).map((item) => ({
      id: item.id,
      metadata: item.metadata as Record<string, unknown>,
    }))
  }

  async update({ add = [], remove = [] }: IndexChanges): Promise<void> {
    assertWritable(this.path, this.readOnly)
    validateWrites(add, this.space)
    if (add.length === 0 && remove.length === 0) return
    await this.checkEmbeddingSpace()
    await this.index.beginUpdate()
    try {
      for (const id of remove) await this.index.deleteItem(id)
      for (const { vector, metadata } of add) await this.index.insertItem({ vector, metadata })
      await this.index.endUpdate()
    } catch (error) {
      await this.index.cancelUpdate()
      throw error
    }
  }

  async queryVector(vector: number[], k: number, filter?: ChunkFilter): Promise<ScoredChunk[]> {
    await this.checkEmbeddingSpace()
    if (filter?.organizational_unit.length === 0) return []
    const selector: MetadataFilter | undefined = filter && { organizational_unit: { $in: filter.organizational_unit } }
    const results = await this.index.queryItems(vector, '', k, selector)
    return results.map(({ item, score }) => ({
      id: item.id,
      metadata: item.metadata as Record<string, unknown>,
      score,
    }))
  }

  async close(): Promise<void> {}
}
