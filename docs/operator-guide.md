# Operator and administration guide

This guide describes the supported local stdio prototype and the conditions for
a future shared service. It is not a hosted deployment recipe: the current
server has no remote HTTP transport or built-in consumer authentication.
Do not expose stdio through an unauthenticated network bridge.

## 1. Establish the operating boundary

Record the approved corpus, source-cache revision, repository revision, operator,
authorized users, processing environment and retention policy. A working-group
filter is not access control. For local evaluation, every person and process
with access to the index must be authorized for its entire contents.
Keep raw, processed, curated and indexed data outside public commits and CI
artifacts. The index contains source text, not just vectors.

## 2. Prepare and install

Use a dedicated local account and writable workspace. Install Git, Python 3,
Node.js and npm; the [validation runbook](prototype-validation.md) describes
tested environments. Record actual versions. Allow the initial embedding model
download and package installation through approved network routes.
No GPU or hosted language model is required for retrieval. The component guide
reports a historical corpus of 6,766 documents and several hundred MB of index;
this is not a capacity guarantee. Measure raw and derived storage, peak rebuild
space, memory, ingestion duration and query latency before sizing a shared host.

From a clean checkout of the agreed revision, prepare the authorized raw tree
at the default location or use the documented custom path:

```sh
cd mcp_data_generation
python3 -m venv .venv
./.venv/bin/python -m pip install -r requirements.txt
./.venv/bin/python -m src.ingestion_engine
./.venv/bin/python -m src.curate
cd ../toip-mcp-server
npm ci
npm run build
npm run ingest -- --limit 20
npm run query -- "reporting templates"
```

Use a disposable index for this trial; a limited index is not a complete corpus.
For the approved full build use an isolated clean workspace and omit the limit.
See the [data generation guide](../mcp_data_generation/README.md) for raw layout,
source collection, cache manifests and registry handling.

## 3. Configuration and verification

| Setting | Purpose |
| --- | --- |
| MCP_RAW_DIR | Raw source tree, read only |
| MCP_PROCESSED_DIR | Processed output |
| MCP_REGISTRY_FILE | Ingestion registry outside raw tree |
| TOIP_DATA_DIR | Curated directory used by indexing and retrieval |
| TOIP_INDEX_BACKEND | vectra (default) or warm (optional dependency) |

For custom curation output, use the component guide's curation options and
point indexing and retrieval to the same resulting directory. Keep backend
stores separate; do not reuse incompatible indexes. Use absolute paths in
client configuration. The [server guide](../toip-mcp-server/README.md) defines
the backend and CLI options.

From the server directory run `npm run check-consistency` against the intended
data and index (explicit --data and --index for custom paths). Exit 0 means no
reported consistency findings, 1 means findings, 2 means inaccessible input.
It does not verify source authenticity or stored passage integrity. Run
`npm test`, `npm run build` and the Python suite in the data generation guide.
Use the [actual SDK stdio probe](prototype-validation.md) on isolated synthetic
inputs before using approved real content. Verify expected document counts,
source references, pagination, known queries and integrity failure handling.
Start with `npm start` for stdio, or let a configured local client launch the
built entry point as described in the server guide. This is not a listening
network daemon.

## 4. Routine administration and recovery

| Event | Operator action |
| --- | --- |
| New or revised sources | Pin and verify source snapshot; ingest, curate and index in order; reconcile expected, processed, curated and indexed records |
| Removed sources | Review dry-run and documented pruning behavior against the entire intended raw tree; never prune a partial collection as if complete |
| Corpus refresh | Stop consumer processes before changing their active corpus; build and validate a separate generation, then restart clients against the matched curated/index pair |
| Missing or invalid parent | Inspect consistency output and registry; regenerate from authorized inputs rather than editing SAIDs |
| Incompatible index | Rebuild in isolation using the selected backend and model |
| Failed refresh | Do not publish partial output; retain the last approved generation only if still authorized |
| Restore | Restore matched raw snapshot, registry, curated data, configuration and index or rebuild from preserved inputs; rerun checks before reopening access |

Preserve the registry to retain collection-time identity semantics. Back up
source and derived data with appropriate access restrictions; test restore,
not just backup creation. A WARM index directory includes its `master.key`;
keep it with the store for restore and protect every copy of the directory as
sensitive source content. A withdrawn source must not be reintroduced by
rollback. Stop and investigate on integrity errors; an empty search is not a
health check. Record version, corpus, backend, counts, failures, duration and
operator disposition without retaining sensitive query text unnecessarily.
For upgrades use a separate workspace and repeat acceptance; never silently
mix v1 and opt-in v2 documents or indexes.

## 5. Shared hosted service: outstanding requirements

A shared deployment requires a separately reviewed implementation and operating
authority. Proposed baseline: approved Linux host, persistent encrypted storage,
TLS endpoint, supported remote MCP transport, process supervision, identity
provider integration and restricted network access. Size from measured load;
no fixed infrastructure allocation is established by this guide.

Before admitting consumers, establish and test:

- Remote MCP protocol negotiation, tool discovery and calls through the actual
  deployed endpoint; reject unsupported transports and unauthenticated requests.
- Authentication of clients and users, explicit corpus authorization on every
  tool path, revocation and session handling. For a single approved corpus,
  enforce membership before retrieval; finer-grained access requires enforced
  policy, not caller-supplied filters.
- TLS, secret rotation, request limits, concurrency, timeouts, safe logs,
  monitoring and incident ownership. Prevent bypass of the access boundary.
- Controlled corpus refresh, backup/restore, rollback and source withdrawal.
- Approved downstream model processing and retention; local embeddings do not
  prevent an external agent from transmitting retrieved passages.
- Independent operator deployment and authorized consumer onboarding, including
  negative access tests and resource measurements.

Record unresolved controls as not established. Do not advertise a hosted URL
or authorize a pilot solely on green local CI. Technical qualification is
tracked in [#26](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/issues/26);
reporting acceptance in [#46](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/issues/46).
