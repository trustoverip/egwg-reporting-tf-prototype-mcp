/** Offline, read-only index consistency report. Does not embed, reindex or prune. */
import fs from 'node:fs/promises'
import path from 'node:path'
import { assessConsistency, type CuratedEntry } from './consistency.js'
import { dataDir } from './documents.js'
import { configuredBackendKind, defaultIndexPath, openBackend } from './open-backend.js'

const args = process.argv.slice(2)
const kind = configuredBackendKind()
let indexPath = defaultIndexPath(kind)
let directory = dataDir()
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--help' && args.length === 1) {
    console.log('Usage: npm run check-consistency -- [--index DIR] [--data DIR]')
    process.exit(0)
  } else if (args[i] === '--index' && args[i + 1]) indexPath = args[++i]
  else if (args[i] === '--data' && args[i + 1]) directory = args[++i]
  else {
    console.error('Usage: npm run check-consistency -- [--index DIR] [--data DIR]')
    process.exit(2)
  }
}
async function main() {
  const index = await openBackend({ kind, path: indexPath, readOnly: true })
  if (!(await index.isCreated())) throw new Error('No index exists at ' + indexPath)
  const names = (await fs.readdir(directory)).filter(name => name.endsWith('.json')).sort()
  if (!names.length) throw new Error('No normalized documents in ' + directory)
  const curated: CuratedEntry[] = []
  for (const name of names) {
    try {
      curated.push({ filename: name, parsed: JSON.parse(await fs.readFile(path.join(directory, name), 'utf8')) })
    } catch (error) {
      curated.push({ filename: name, error: error instanceof Error ? error.message : String(error) })
    }
  }
  const items = await index.listChunks()
  const report = assessConsistency(items, curated)
  console.log(JSON.stringify(report, null, 2))
  if (report.status === 'findings') process.exitCode = 1
}
main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 2 })
