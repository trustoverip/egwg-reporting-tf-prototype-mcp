import path from 'path'
import { fileURLToPath } from 'url'
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL } from './chunks.js'
import type { IndexBackend } from './index-backend.js'
import { VectraBackend } from './vectra-backend.js'

export const BACKEND_KINDS = ['vectra', 'warm'] as const
export type BackendKind = (typeof BACKEND_KINDS)[number]

export interface BackendOptions {
  kind?: BackendKind
  path?: string
  model?: string
  dimensions?: number
  readOnly?: boolean
}

const serverRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

export function defaultIndexPath(kind: BackendKind): string {
  return path.join(serverRoot, kind === 'vectra' ? '.index' : '.index-warm')
}

export function configuredBackendKind(): BackendKind {
  const kind = process.env.TOIP_INDEX_BACKEND ?? 'vectra'
  if (!BACKEND_KINDS.includes(kind as BackendKind)) {
    throw new Error(`TOIP_INDEX_BACKEND must be one of ${BACKEND_KINDS.join(', ')}, not "${kind}"`)
  }
  return kind as BackendKind
}

export async function openBackend({
  kind = configuredBackendKind(),
  path: indexPath = defaultIndexPath(kind),
  model = EMBEDDING_MODEL,
  dimensions = EMBEDDING_DIMENSIONS,
  readOnly = false,
}: BackendOptions = {}): Promise<IndexBackend> {
  const space = { model, dimensions }
  if (kind === 'vectra') return new VectraBackend(indexPath, space, readOnly)
  const { WarmBackend } = await import('./warm-backend.js')
  return WarmBackend.load(indexPath, space, readOnly)
}
