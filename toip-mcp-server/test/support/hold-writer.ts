import { openBackend } from '../../src/open-backend.js'
import { DIM } from './fixtures.js'

const index = await openBackend({ kind: 'warm', path: process.argv[2], dimensions: DIM })
await index.listChunks()
process.stdout.write('ready')
for await (const _ of process.stdin);
await index.close()
