import { hash } from '@huggingface/blake3-jit'
import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { chunkMetadata, toEmbeddedChunks } from '../../src/chunks.js'
import type { ChunkWrite, IndexBackend } from '../../src/index-backend.js'
import { openBackend, type BackendKind, type BackendOptions } from '../../src/open-backend.js'
import type { NormalizedDocument } from '../../src/types.js'

export const DIM = 8
const here = path.dirname(fileURLToPath(import.meta.url))
const run = promisify(execFile)

export function normalizedDocument(
  title: string,
  text: string,
  units: string[],
  date = '2026-10-01'
): NormalizedDocument {
  const unsigned = {
    schema_version: 1 as const,
    identifier: '',
    document: { project: 'Synthetic', organizational_unit: units, title, date },
    provenance: {
      artifact_id: 'sha256:' + title,
      source_system: 'Zoom',
      source_identifier: title,
      source_url: '',
      collected_at: '2026-10-01T00:00:00Z',
    },
    content: { content_type: 'Transcript', text },
  }
  const placeholder = 'urn:said:' + '#'.repeat(44)
  const digest = hash(Buffer.from(JSON.stringify({ ...unsigned, identifier: placeholder }), 'utf8'))
  const identifier =
    'urn:said:E' + Buffer.from(new Uint8Array([0, ...digest])).toString('base64url').slice(1)
  return { ...unsigned, identifier } as NormalizedDocument
}

export function axis(dimensions: number, at: number, weight = 1): number[] {
  const vector = new Array(dimensions).fill(0)
  vector[at % dimensions] = weight
  return vector
}

export function writesFor(doc: NormalizedDocument, vector: number[]): ChunkWrite[] {
  return toEmbeddedChunks(doc).map((chunk) => ({ vector, metadata: chunkMetadata(chunk) }))
}

export function inChild(script: string, args: string[]) {
  return run(process.execPath, ['--import', 'tsx', path.join(here, script), ...args], { cwd: path.join(here, '..', '..') })
}

export async function listInChild(kind: BackendKind, indexPath: string): Promise<string[]> {
  return JSON.parse((await inChild('list-chunks.ts', [kind, indexPath, String(DIM)])).stdout)
}

export async function updateInChild(
  kind: BackendKind, indexPath: string, changes: { add: ChunkWrite[]; removeDocuments: string[] }
): Promise<void> {
  const file = path.join(path.dirname(indexPath), `changes-${Date.now()}-${Math.random()}.json`)
  await fs.writeFile(file, JSON.stringify(changes))
  await inChild('apply-update.ts', [kind, indexPath, String(DIM), file])
}

/** A temporary store whose indexes are closed and removed after the test. */
export async function tempStore(t: TestContext, kind: BackendKind, dimensions = DIM) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), `toip-${kind}-`))
  const indexPath = path.join(dir, 'index')
  const opened: IndexBackend[] = []
  t.after(async () => {
    for (const index of opened) await index.close()
    await fs.rm(dir, { recursive: true, force: true })
  })
  const open = async (options: BackendOptions = {}) => {
    const index = await openBackend({ kind, path: indexPath, dimensions, ...options })
    opened.push(index)
    return index
  }
  return { dir, indexPath, open }
}
