# ToIP MCP Server

Local MCP server for hybrid semantic and keyword search over LFDT meeting
transcripts, closed captions, chat logs, AI summaries and Confluence wiki
pages. No API key required — embeddings run locally via `fastembed`.

## Setup

```bash
npm install
```

## Ingest

Reads the curated documents produced by `mcp_data_generation` (step 4), chunks
them, embeds with a local model, and writes a local vector index (~25 MB model
downloaded on first run):

```bash
npm run ingest
```

By default it reads `../mcp_data_generation/data/curated`. Point it elsewhere
with `--data` or `TOIP_DATA_DIR`:

```bash
npm run ingest -- --data /path/to/curated
TOIP_DATA_DIR=/path/to/curated npm run ingest
```

Options:

| Option | Effect |
|---|---|
| `--data <dir>` | curated documents to index |
| `--batch <n>` | embedding batch size (default 32) |
| `--limit <n>` | stop after n documents — useful for a trial run |
| `--prune` | drop indexed documents the curated directory no longer holds |
| `--rebuild` | delete the index and start over |

**Ingest resumes.** Each document is committed in its own transaction, so an
interrupted run picks up where it left off. Chunks are keyed by `document_id`,
the document's SAID. A document is skipped only when exactly its expected chunks
are indexed; a partly indexed one is replaced.

An edited document has a new SAID, so it is indexed as a new document and its
old version is left behind, just like a document removed from curation. A full
run reports how many indexed documents are no longer in the curated directory;
`--prune` deletes them. `--prune` refuses to run with `--limit`, because a
limited run never sees the rest of the corpus and would prune documents that
are still there. For the same reason it refuses to prune when any curated file
could not be read or is not a valid Normalized Document; those files are
skipped with a warning.

`--rebuild` deletes the index and starts clean. With the `warm` backend it is
refused while another process holds the store for writing, and a store too
damaged to open is left for you to delete by hand.

**Upgrading from an index built before #8.** Chunks are now stored in the
[#8](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/issues/8)
Embedded Chunk shape, and ingest refuses to resume an older index. Re-curate
(`python -m src.curate --prune` in `mcp_data_generation`), then run
`npm run ingest -- --rebuild` once.

The full corpus is large — 6766 documents at the last count (4663 from Zoom,
2103 from Confluence), which is tens of thousands of chunks, the better part
of an hour on a laptop, and an index of several hundred MB. Try `--limit 20`
first.

## How search works

Search is **hybrid**: semantic similarity and keyword matching, fused by rank.
Pure vector search misbehaved on this corpus in two ways that mattered.

First, meeting transcripts are stylistically near-identical, so cosine scores
compress into a narrow band — everything useful landed between 0.73 and 0.76,
and a deliberately bad query scored higher than four of five good hits. No
threshold can separate a real match from a near miss on a scale like that.

Second, a distinctive query term could be missing from every result. Asking
about "SAIDs" returned five chunks that never mention them, because the
embedding matched the surrounding meeting-speak instead.

So `search` over-fetches candidates by vector (10 per requested result, at
least 50), rescores them on keyword overlap, and combines the two rankings with
Reciprocal Rank Fusion. RRF fuses *ranks* rather than scores, which is exactly
what a compressed score scale needs — it does not care that one signal spans
0.73–0.76 and the other 0–1.

Three details make the keyword half work:

- **Local IDF.** A term's weight comes from how many *candidates* contain it,
  not the whole corpus. A word present in every candidate carries no
  information for that query, which is the judgement we want and one a global
  IDF would miss.
- **Light stemming.** A trailing plural `s` is dropped, so "SAIDs" matches
  "SAID" and "tools" matches "tool". Words of three characters or fewer are
  left alone.
- **One chunk per document.** Several adjacent chunks of one long transcript
  matching the same query crowds out every other meeting without adding
  anything. Pass `all_chunks` / `--all-chunks` to see them all.

Every result reports **which query terms it actually contains**. That is a far
better "did we find anything" signal than any score: a result set where nothing
matched any term means the corpus probably does not answer the question,
however confident the cosine looks. The MCP tool puts the count in its header.

## Index backends

`TOIP_INDEX_BACKEND` chooses the index: `vectra` (default, `.index/`) or `warm`
(`.index-warm/`). `warm` needs the optional
[`warm-memory`](https://github.com/writerslogic/warm) package and adds its BM25
matches to the search candidates. The server, `query` and `check-consistency`
open the index read-only, so with `warm` you can run `ingest` while the server
is up and restart it to pick up the new index. An index built with another
embedding model is refused; rebuild it with `npm run ingest -- --rebuild`.
`npm run compare-backends -- --data DIR --cases FILE` compares the backends
on one corpus.

## Query the index directly

Same search path as the MCP tool, without the server:

```bash
npm run query "bite size trust scripts"
npm run query -- --limit 10 --text 0 "bite size trust scripts"
npm run query -- --wg "Ecosystem Governance" "reporting templates"
```

| Option | Effect |
|---|---|
| `--limit N` | results to return, 1–20 (default 5) |
| `--wg NAME` | only meetings whose `organizational_unit` contains NAME |
| `--all-chunks` | allow several chunks from one document |
| `--text N` | characters of chunk text to print, `0` for none (default 300) |
| `--json` | #8 Search Results, plus the component scores and matched terms, instead of the summary |

`--wg` is applied inside the vector query, before ranking, so a small task
force is ranked on its own chunks rather than on whatever survived of the
global top 50. The match is a case-insensitive substring of any entry in
`organizational_unit`; it is resolved against the distinct values in the index
and passed to the backend as an exact-match list, because backend metadata
filters have no substring operator. The MCP `search` tool behaves identically.

**CLI provenance status:** `npm run query -- --json "query"` reports separate `results` and `unresolved` entries. Both text and JSON modes return exit status 1 when indexed hits exist but none resolves. Empty searches exit 0; mixed results warn while returning the resolved subset. The MCP `search` response likewise reports withheld joins without counting them as successful results.

## Run

```bash
npm start
```

Search results join each chunk to its curated document for the title, project
and source, so the server reads the same curated directory as ingest. Set
`TOIP_DATA_DIR` if it is not `../mcp_data_generation/data/curated`.

## Reproducible SDK client evaluation

The [prototype validation runbook](../docs/prototype-validation.md) invokes
an actual MCP SDK stdio client against a fully synthetic Zoom/Confluence
corpus and records failure outcomes separately from successful test execution.
The [prototype-e2e workflow](../.github/workflows/prototype-e2e.yml) runs the
Python and TypeScript suites, build and consumer-path probe. This is a
diagnostic synthetic baseline, **not** human-adjudicated real-source retrieval
quality or independent assurance. See [issue #26](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/issues/26).

## Test

```bash
npm test
```

Checks the handoff from curation to the server against
`mcp_data_generation/tests/normalized_document.example.json`, the same
document the Python tests check curate's output against.

## Cursor / Claude Desktop config

Add to your MCP config:

```json
{
  "mcpServers": {
    "toip-knowledge-base": {
      "command": "node",
      "args": ["/absolute/path/to/toip-mcp-server/dist/index.js"]
    }
  }
}
```

Or for development (no build step):

```json
{
  "mcpServers": {
    "toip-knowledge-base": {
      "command": "npx",
      "args": ["tsx", "/absolute/path/to/toip-mcp-server/src/index.ts"]
    }
  }
}
```

## Tools

- **search** — hybrid semantic + keyword search over all document chunks (see
  [How search works](#how-search-works)). Returns matching passages with title,
  project, date, WG, source, document and chunk ids, the component scores, and the query terms each
  passage contains. Optional `filter_wg` narrows by working group;
  `all_chunks` allows several chunks from one document.
- **list_documents** — list indexed documents with metadata, newest first,
  50 per page (`limit`, up to 500) with `offset` for paging. Optional
  `filter_wg` (substring of the working group) and `content_type` (exact,
  case-insensitive) narrow the list. The header reports how many documents
  match and the offset of the next page. The corpus holds thousands of
  documents, so an unfiltered listing is deliberately paged rather than
  returned whole.

## Data schema

The server follows the data models in
[#8](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/issues/8)
and `AGENTS.md`:

| Model | Where it lives |
|---|---|
| Normalized Document | curated JSON from `mcp_data_generation` (step 4), read by ingest and by the server |
| Embedded Chunk | vector index metadata: `chunk_id` (`<document SAID>#chunk-001`), `document_id`, `chunk_index`, `content_type`, `date`, `organizational_unit`, `text`, `embedding_model` |
| Search Result | built at query time by joining a chunk to its document; `npm run query -- --json` prints it |

The index carries only what a chunk needs for search and filtering. Title,
project and source come from the curated document, so the index is not a
source of truth for document metadata and can be rebuilt at any time.

## Retrieval integrity and SAID validation

A vector hit is insufficient to establish a usable provenance join.
An absent or mismatched parent is withheld by the merged #24 behavior.
The SAID verification added by #36 recalculates each complete v1 Normalized Document's
BLAKE3-256 URN SAID when the document store loads; invalid identifiers and
conflicting duplicate copies are withheld and reported as
`invalid_document_said` rather than `missing_document`. Affected documents
do not appear as ordinary `list_documents` entries. The listing counts distinct
withheld document identifiers, not their indexed chunks, and returns an MCP
error when an existing index has no resolvable documents. Empty indexes and
filter-only no-match results are not integrity errors. CLI and MCP search share
these outcomes. No automated index repair occurs, and the long-running server
must be restarted after changing the curated corpus because it caches document
metadata.

JSON key order is part of the v1 SAID identity. Reformatting that sorts object
keys changes the computed SAID and causes the document to be withheld until
it is regenerated with the canonical Python SAID process and reindexed.

This establishes agreement with the claimed content address, **not**
source authenticity, source-system authorization, historical validity, or the
integrity of stored vector chunks. The checks do not substitute for independent source or governance assurance.

## Read-only consistency inspection

Run `npm run check-consistency -- --data /path/to/curated --index /path/to/index`
to examine the indexed chunks against the normalized-document directory.
Without options, the tool uses the same default directories as ingestion and
respects `TOIP_DATA_DIR`. It does not compute embeddings, mutate the index,
prune entries, or claim to authenticate source files.

The JSON report distinguishes missing parents, duplicate chunk IDs, invalid
chunk metadata, malformed curated documents, duplicate document identifiers,
and normalized documents without indexed chunks. Findings produce exit code 1;
inaccessible index/input produces exit code 2; no findings produces exit code 0.

A normalized document with indexable text lacking indexed chunks may be awaiting ingestion. Empty-text documents are exempt. An orphan may arise after a revised SAID
before `--prune` is performed. These are operational observations, not
automatic repair instructions. The tool checks normalized-document SAIDs using the retrieval verifier, but does not authenticate Raw Artifacts or permissions.

Missing-parent findings are grouped by normalized document identifier with an affected-chunk count; the diagnostic remains read-only.
