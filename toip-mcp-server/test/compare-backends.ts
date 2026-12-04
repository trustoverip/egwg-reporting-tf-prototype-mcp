/**
 * Runs the same chunks, embeddings and cases through search() on every backend
 * that loads, and reports retrieval quality and timings. --vectors caches the
 * chunk embeddings between runs.
 */
import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'
import {
  chunkMetadata,
  EMBEDDING_DIMENSIONS,
  EMBEDDING_MODEL,
  isNormalizedDocument,
  toEmbeddedChunks,
} from '../src/chunks.js'
import { embed, embedBatch } from '../src/embed.js'
import type { ChunkWrite, IndexBackend } from '../src/index-backend.js'
import { BACKEND_KINDS, openBackend, type BackendKind } from '../src/open-backend.js'
import { verifyNormalizedSaid } from '../src/said.js'
import { search, type SearchHit } from '../src/search.js'
import type { NormalizedDocument } from '../src/types.js'
import { inChild } from './support/fixtures.js'

const here = path.dirname(fileURLToPath(import.meta.url))

interface Case {
  id: string
  query: string
  expected_document_ids: string[]
  filter_wg?: string
  tag?: string
}

function option(args: string[], name: string): string | undefined {
  const at = args.indexOf(name)
  return at === -1 ? undefined : args[at + 1]
}

function parseCases(raw: unknown): Case[] {
  if (!Array.isArray(raw)) throw new Error('cases must be a JSON array')
  const ids = new Set<string>()
  return raw.map((entry, i) => {
    const c = entry as Case
    if (typeof c?.id !== 'string' || ids.has(c.id)) throw new Error(`case ${i}: missing or duplicate id`)
    if (typeof c.query !== 'string' || c.query.trim() === '') throw new Error(`case ${c.id}: query required`)
    if (!Array.isArray(c.expected_document_ids) || c.expected_document_ids.length === 0 ||
        !c.expected_document_ids.every((id) => typeof id === 'string')) {
      throw new Error(`case ${c.id}: expected_document_ids must list at least one id`)
    }
    if (c.filter_wg !== undefined && typeof c.filter_wg !== 'string') throw new Error(`case ${c.id}: filter_wg must be a string`)
    if (c.tag !== undefined && typeof c.tag !== 'string') throw new Error(`case ${c.id}: tag must be a string`)
    ids.add(c.id)
    return c
  })
}

async function readCorpus(dir: string): Promise<NormalizedDocument[]> {
  const names = (await fs.readdir(dir)).filter((name) => name.endsWith('.json')).sort()
  const docs: NormalizedDocument[] = []
  for (const name of names) {
    const parsed: unknown = JSON.parse(await fs.readFile(path.join(dir, name), 'utf-8'))
    if (!isNormalizedDocument(parsed) || !verifyNormalizedSaid(parsed)) {
      throw new Error(`${name} is not a schema_version 1 Normalized Document with a valid SAID`)
    }
    docs.push(parsed)
  }
  if (docs.length === 0) throw new Error(`No Normalized Documents in ${dir}`)
  return docs
}

async function chunkVectors(texts: string[], ids: string[], file?: string): Promise<number[][]> {
  const digest = createHash('sha256').update(EMBEDDING_MODEL).update('\0').update(ids.join('\n')).digest('hex')
  const width = EMBEDDING_DIMENSIONS
  if (file) {
    try {
      const meta = JSON.parse(await fs.readFile(`${file}.json`, 'utf-8'))
      const bytes = await fs.readFile(file)
      if (meta.digest === digest && bytes.byteLength === ids.length * width * 4) {
        const all = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
        return ids.map((_, i) => Array.from(all.subarray(i * width, (i + 1) * width)))
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }
  const vectors = await embedBatch(texts)
  if (file) {
    await fs.writeFile(file, Buffer.from(Float32Array.from(vectors.flat()).buffer))
    await fs.writeFile(`${file}.json`, JSON.stringify({ digest, model: EMBEDDING_MODEL, count: ids.length, dimensions: width }))
  }
  return vectors
}

function score(hits: SearchHit[], expected: string[], k: number) {
  const top = hits.slice(0, k)
  const ranked = top.map((hit) => hit.metadata.document_id as string)
  const wanted = new Set(expected)
  const first = ranked.findIndex((id) => wanted.has(id))
  return {
    recall: ranked.filter((id) => wanted.has(id)).length / wanted.size,
    reciprocal_rank: first === -1 ? 0 : 1 / (first + 1),
    document_ids: ranked,
    lexical_only: top.filter((hit) => !hit.vector_candidate).length,
    expected_found_lexical_only: top.filter((hit) =>
      !hit.vector_candidate && wanted.has(hit.metadata.document_id as string)).length,
  }
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

const round = (value: number) => Number(value.toFixed(2))

async function timed(action: () => Promise<unknown>): Promise<number> {
  const started = performance.now()
  await action()
  return performance.now() - started
}

async function storeBytes(dir: string): Promise<number> {
  let total = 0
  for (const entry of await fs.readdir(dir, { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) total += (await fs.stat(path.join(entry.parentPath, entry.name))).size
  }
  return total
}

function probeWrites(writes: ChunkWrite[], suffix: string): ChunkWrite[] {
  return writes.map((write) => ({
    vector: write.vector,
    metadata: {
      ...write.metadata,
      document_id: `${write.metadata.document_id}${suffix}`,
      chunk_id: `${write.metadata.chunk_id}${suffix}`,
    },
  }))
}

async function oneDocumentUpdate(index: IndexBackend, writes: ChunkWrite[], repeat: number) {
  const add: number[] = []
  const remove: number[] = []
  for (let i = 0; i < repeat; i++) {
    const probe = probeWrites(writes, `~probe-${i}`)
    add.push(await timed(() => index.update({ add: probe })))
    const probeId = probe[0].metadata.document_id
    const ids = (await index.listChunks()).filter((chunk) => chunk.metadata.document_id === probeId).map((chunk) => chunk.id)
    if (ids.length !== probe.length) throw new Error(`probe document has ${ids.length} chunks, expected ${probe.length}`)
    remove.push(await timed(() => index.update({ remove: ids })))
  }
  return { chunks: writes.length, repeat, median_add_ms: round(median(add)), median_remove_ms: round(median(remove)) }
}

async function coldStart(kind: BackendKind, indexPath: string, vectorFile: string, repeat: number) {
  const runs: { first_query_ms: number; second_query_ms: number; rss_mb: number }[] = []
  for (let i = 0; i < repeat; i++) {
    const { stdout } = await inChild('cold-query.ts', [kind, indexPath, vectorFile])
    runs.push(JSON.parse(stdout))
  }
  return {
    repeat,
    median_open_and_first_query_ms: round(median(runs.map((r) => r.first_query_ms))),
    median_second_query_ms: round(median(runs.map((r) => r.second_query_ms))),
    median_rss_mb: round(median(runs.map((r) => r.rss_mb))),
  }
}

const args = process.argv.slice(2)
const dataDir = option(args, '--data')
const casesFile = option(args, '--cases')
const k = Number(option(args, '--k') ?? 5)
const vectorsFile = option(args, '--vectors')
const repeat = Number(option(args, '--repeat') ?? 5)
if (!dataDir || !casesFile || !Number.isInteger(k) || k < 1 || k > 20 || !Number.isInteger(repeat) || repeat < 1) {
  console.error('Usage: npm run compare-backends -- --data DIR --cases FILE [--k 1-20] [--vectors FILE] [--repeat N]')
  process.exit(2)
}

const docs = await readCorpus(dataDir)
const casesText = await fs.readFile(casesFile, 'utf-8')
const cases = parseCases(JSON.parse(casesText))
const chunks = docs.flatMap(toEmbeddedChunks)
const vectors = await chunkVectors(chunks.map((chunk) => chunk.text), chunks.map((chunk) => chunk.chunk_id), vectorsFile)
const writes = chunks.map((chunk, i) => ({ vector: vectors[i], metadata: chunkMetadata(chunk) }))
const queryVectors = new Map<string, number[]>()
for (const c of cases) if (!queryVectors.has(c.query)) queryVectors.set(c.query, await embed(c.query))

const byDocument = new Map<string, ChunkWrite[]>()
for (const write of writes) {
  const id = write.metadata.document_id as string
  const group = byDocument.get(id)
  if (group) group.push(write)
  else byDocument.set(id, [write])
}
const probe = [...byDocument.values()].sort((a, b) => a.length - b.length)[Math.floor(byDocument.size / 2)]

const work = await fs.mkdtemp(path.join(os.tmpdir(), 'toip-compare-'))
const coldVector = path.join(work, 'query-vector.json')
await fs.writeFile(coldVector, JSON.stringify(queryVectors.get(cases[0].query)))
const packageVersion = async (name: string) =>
  JSON.parse(await fs.readFile(path.join(here, '..', 'node_modules', name, 'package.json'), 'utf-8')).version
const report: Record<string, unknown> = {
  corpus: { documents: docs.length, chunks: chunks.length },
  cases: { count: cases.length, sha256: createHash('sha256').update(casesText).digest('hex') },
  k,
  machine: {
    cpu: os.cpus()[0]?.model, cores: os.cpus().length, memory_gb: Math.round(os.totalmem() / 2 ** 30),
    platform: `${os.platform()} ${os.release()}`, node: process.version,
    vectra: await packageVersion('vectra'), warm_memory: await packageVersion('warm-memory').catch(() => null),
  },
  note: `One machine, one run. Timings are medians of ${repeat} repetitions where stated; the OS file cache is warm for both backends.`,
  backends: {},
}
const perBackend = new Map<string, Map<string, ReturnType<typeof score>>>()
try {
  for (const kind of BACKEND_KINDS) {
    const indexPath = path.join(work, kind)
    let index
    try {
      index = await openBackend({ kind, path: indexPath })
    } catch (error) {
      ;(report.backends as Record<string, unknown>)[kind] = { unavailable: (error as Error).message }
      continue
    }
    await index.create()
    const buildMs = await timed(() => index.update({ add: writes }))
    const bytesOnDisk = await storeBytes(indexPath)

    const perCase: ({ id: string; tag?: string } & ReturnType<typeof score>)[] = []
    const times: number[] = []
    for (const c of cases) {
      const started = performance.now()
      const { hits } = await search(index, c.query, k, { filterWg: c.filter_wg, vector: queryVectors.get(c.query) })
      times.push(performance.now() - started)
      perCase.push({ id: c.id, tag: c.tag, ...score(hits, c.expected_document_ids, k) })
    }
    perBackend.set(kind, new Map(perCase.map((c) => [c.id, c])))

    const updates = await oneDocumentUpdate(index, probe, repeat)
    await index.close()
    const cold = await coldStart(kind, indexPath, coldVector, repeat)

    const mean = (rows: typeof perCase, key: 'recall' | 'reciprocal_rank') =>
      round(rows.reduce((sum, c) => sum + c[key], 0) / rows.length)
    const tags = [...new Set(perCase.map((c) => c.tag ?? 'untagged'))].sort()
    ;(report.backends as Record<string, unknown>)[kind] = {
      lexical: Boolean(index.queryText),
      [`mean_recall@${k}`]: mean(perCase, 'recall'),
      [`mrr@${k}`]: mean(perCase, 'reciprocal_rank'),
      by_tag: Object.fromEntries(tags.map((tag) => {
        const rows = perCase.filter((c) => (c.tag ?? 'untagged') === tag)
        return [tag, { cases: rows.length, [`mean_recall@${k}`]: mean(rows, 'recall'), [`mrr@${k}`]: mean(rows, 'reciprocal_rank') }]
      })),
      expected_found_lexical_only: perCase.reduce((sum, c) => sum + c.expected_found_lexical_only, 0),
      build_ms: Math.round(buildMs),
      bytes_on_disk: bytesOnDisk,
      median_search_ms: round(median(times)),
      one_document_update: updates,
      cold_start: cold,
      cases: perCase,
    }
  }

  const [reference, ...others] = [...perBackend.keys()]
  report.versus_reference = Object.fromEntries(others.map((kind) => {
    const tally: Record<string, { wins: number; losses: number; ties: number }> = {}
    const differing = []
    for (const c of cases) {
      const ours = perBackend.get(kind)!.get(c.id)!
      const theirs = perBackend.get(reference)!.get(c.id)!
      const order = ours.reciprocal_rank - theirs.reciprocal_rank || ours.recall - theirs.recall
      const row = (tally[c.tag ?? 'untagged'] ??= { wins: 0, losses: 0, ties: 0 })
      if (order > 0) row.wins++
      else if (order < 0) row.losses++
      else row.ties++
      if (JSON.stringify(ours.document_ids) !== JSON.stringify(theirs.document_ids)) {
        differing.push({ case: c.id, [reference]: theirs.document_ids, [kind]: ours.document_ids })
      }
    }
    return [kind, { reference, by_tag: tally, ranking_differences: differing }]
  }))
} finally {
  await fs.rm(work, { recursive: true, force: true })
}

process.stdout.write(JSON.stringify(report, null, 2) + '\n')
