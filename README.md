# MCP Knowledge Retrieval Platform

A prototype for retrieving organizational knowledge through the Model Context Protocol (MCP), with explicit links from search results to the documents from which they were derived. It acquires source material, normalizes documents, generates searchable chunks and embeddings, and exposes retrieval through a local MCP server.

**Current focus:** Zoom meeting material and Confluence pages, verifiable Normalized Document identity, traceable retrieval, and reproducible evaluation. The project is under active development. A working retrieval path is not, by itself, proof of source authenticity, completeness, retrieval quality, or production readiness.

## What is available today

| Area | Implemented in the current `main` | Important qualification |
| --- | --- | --- |
| Source handling | Zoom transcripts, captions, chat and AI summaries; Confluence export parsing | GitHub and YouTube are architectural targets, not completed ingestion integrations. |
| Normalization | Source-specific parsing, curation, provenance fields and self-addressed Normalized Documents (SAIDs) | The authoritative Raw Artifact and provenance contracts are still being refined in [#8](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/issues/8). |
| Indexing | Local chunking and `fastembed` embeddings behind an `IndexBackend` contract; Vectra is the default, with WARM as an optional backend; incremental ingestion and explicit pruning/rebuild options | Both indexes are derived and rebuildable, not authoritative for provenance. WARM has a separate store and optional dependency; updates and pruning must be coordinated with source and curation changes. |
| Retrieval | Local MCP `search` and `list_documents` tools; CLI query path; missing/mismatched parent suppression and v1 document-SAID verification | Search combines semantic and keyword ranking. Unresolved or altered document joins are withheld; a valid SAID does not authenticate the originating source. |
| Tests | Python identity/normalization checks; TypeScript contract, backend and retrieval-integrity tests; synthetic acquisition-to-MCP CI on Vectra and WARM | Successful synthetic execution does not establish source authenticity, real-corpus relevance or production readiness. |

**Scope:** The implementation supports current-state retrieval. It does not provide historical as-of or bitemporal queries. The proposed [temporal lifecycle assessment](docs/temporal-lifecycle.md) ([PR #29](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/pull/29)) describes document identity, observation timestamps, supersession and retention boundaries, without claiming a merged historical-query capability.

## How it fits together

The [repository architecture and workstream boundaries](AGENTS.md) govern the data models and their ownership. In particular, retrieval does not make the index authoritative for provenance.

```mermaid
flowchart TD
    S["Source systems<br/>Zoom and Confluence"]
    A["Content Acquisition<br/>Collected source files"]
    N["Knowledge Normalization<br/>SAID-bearing Normalized Documents"]
    C["Knowledge Indexing<br/>Embedded Chunks"]
    V[("Rebuildable index: Vectra or WARM")]
    R["MCP Retrieval Layer"]
    O["Search Results"]
    U["MCP client or local CLI"]

    S --> A --> N --> C --> V --> R --> O --> U
    N -. "Resolve document metadata and provenance" .-> R
```

**Architecture boundary:** Content Acquisition owns source evidence; the Raw Artifact data model remains under discussion in [#8](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/issues/8). Each backend's index is a derived retrieval structure, not the authority for document metadata or provenance. The dashed path represents the retrieval-time document lookup, not a second source of truth.

The primary components are:

| Path | Responsibility | Start here |
| --- | --- | --- |
| [`mcp_data_generation/`](mcp_data_generation/) | Source parsing, ingestion registry, curation, SAID generation and identity tests | [Data generation guide](mcp_data_generation/README.md) |
| [`toip-mcp-server/`](toip-mcp-server/) | Chunking, local embeddings/index, hybrid search, CLI and MCP tools | [MCP server guide](toip-mcp-server/README.md) |
| [`scripts/`](scripts/) | Source acquisition utilities | [Acquisition instructions](mcp_data_generation/README.md#step-1-collect-raw-data) |
| [`AGENTS.md`](AGENTS.md) | Architectural workstreams, data-model ownership and source-of-truth rules | [Architecture and contributor guidance](AGENTS.md) |

**Retrieval integrity:** Merged [PR #24](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/pull/24) withholds unresolved parent joins; merged [PR #36](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/pull/36) independently verifies complete v1 Normalized Document SAIDs at document load and withholds altered or conflicting records. MCP and CLI distinguish empty results from withheld results; neither mechanism authenticates underlying source material. See the [retrieval integrity guide](toip-mcp-server/README.md#retrieval-integrity-and-said-validation).

**Identity and evidence boundaries.** A Normalized Document SAID identifies an exact serialized record, including its provenance metadata; it does not identify a meeting or wiki page independently of revisions. Source-reference fields and content hashes help trace records, but do not independently establish the authenticity or authority of the source. An index hit is not a verified historical assertion.

For audience-specific instructions, see the [Operator and administration guide](docs/operator-guide.md).

## Try the local pipeline

The operational path below distinguishes **creating an index** from **using it to retrieve results**. The MCP server and CLI read indexed chunks and resolve document metadata from the curated directory at query time.

```mermaid
flowchart TD
    RAW["Raw source files"]
    ING["Ingestion engine"]
    PROC["Processed documents"]
    CUR["Curation and SAID generation"]
    DOC["Curated Normalized Documents"]
    IDX["Index ingestion<br/>Chunk and embed"]
    VEC[("Local derived index")]
    Q["MCP search or CLI query"]
    JOIN["Retrieval-time document lookup"]
    OUT["Search response"]

    RAW --> ING --> PROC --> CUR --> DOC
    DOC --> IDX --> VEC --> Q --> JOIN --> OUT
    DOC -. "Resolve title, source and provenance" .-> JOIN
```

**Operational boundary:** This depicts the ordinary current-state path, not a formal document state machine, automatic supersession policy, or historical as-of retrieval. Curation selects only registry-referenced processed records; source updates may still require explicit curation and index pruning; see the [component guides](mcp_data_generation/README.md) for lifecycle commands.

The workflow expects source material in the layout described by the [data generation guide](mcp_data_generation/README.md). The full source corpus is **not** committed to this repository. The documented read-only source cache is [LFDT-way/mcp-cache](https://github.com/LFDT-way/mcp-cache); use only data you are authorized to access and process. An existing local raw tree can be selected with `--raw`.

Requirements: Python 3, Node.js and npm. The first embedding operation downloads a model; after installation, embeddings run locally. The documented commands below use the default `mcp_data_generation/data/raw` input and default output directories, so prepare the raw input or consult the guide for alternate paths.

From the repository root:

```bash
cd mcp_data_generation
python3 -m venv .venv
./.venv/bin/python -m pip install -r requirements.txt
./.venv/bin/python -m src.ingestion_engine
./.venv/bin/python -m src.curate

cd ../toip-mcp-server
npm ci
npm run build
npm run ingest -- --limit 20
npm run query -- "bite size trust scripts"
```

This is a **small trial**, not a complete corpus build. The indexer resumes from existing records; `--limit` bounds documents newly indexed, and a trial with `--limit` must not be combined with `--prune`. The server and the CLI must be pointed to the **same curated directory** as the indexer. To start the stdio MCP server after building and indexing:

```bash
npm start
```

For a custom curated directory, set `TOIP_DATA_DIR` for retrieval as well as selecting `--data` during ingestion. The [server guide](toip-mcp-server/README.md#index-backends) documents backend selection (`TOIP_INDEX_BACKEND=vectra` by default, `warm` optional), separate index paths, lifecycle operations, MCP client configuration and search options. The backend choice does not change the normalized-document source of truth. **Do not run destructive index rebuild or pruning commands against an existing corpus without understanding their effects.**

### MCP tools

- **`search`** returns ranked passages with matching-term information and document/source references; it supports working-group filtering and an `all_chunks` option. Ranking is evidence of retrieval similarity, not source credibility or answer correctness.
- **`list_documents`** pages through indexed documents, optionally filtering by working group or content type.

The CLI uses the same search implementation and provides a `--json` output option for inspecting retrieval results. See [search behavior and command flags](toip-mcp-server/README.md#how-search-works).

## Test and interpret the results

Run the existing tests from their component directories:

```bash
cd mcp_data_generation
./.venv/bin/python -m unittest discover --start-directory tests --top-level-directory . --verbose

cd ../toip-mcp-server
npm test
npm run build
```

The [Document identity workflow](.github/workflows/document-identity.yml) runs Python checks in CI with generated fixtures; the [TypeScript contract workflow](.github/workflows/typescript-contract.yml) builds and runs the TypeScript tests, including retrieval-integrity regressions. The current [synthetic end-to-end workflow](.github/workflows/prototype-e2e.yml) additionally runs full ingestion, CLI retrieval and MCP stdio checks against both Vectra and WARM. These checks cover declared invariants, not an independently adjudicated assessment of real-world retrieval.

[Issue #26](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/issues/26) tracks reproducible end-to-end validation: a pinned baseline, source-diverse corpus, real MCP client calls, failure cases and an evidence-backed disposition. Independent synthetic testing identified provenance and lifecycle defects on earlier baselines. The missing-parent and invalid-document-SAID retrieval corrections have since merged (#24 and #36); the historical observations do not by themselves prove that the entire end-to-end system has been revalidated. **A green component or synthetic test run must not be read as a production-assurance PASS.** Approved real-source relevance evaluation and independent acceptance remain separate requirements.

### Reproducible synthetic end-to-end assessment

The [prototype validation runbook](docs/prototype-validation.md) provides an isolated Zoom/Confluence fixture, full Python and TypeScript checks, a real stdio MCP client probe, and adverse provenance tests. The workflow [`prototype-e2e.yml`](.github/workflows/prototype-e2e.yml) runs separate `vectra` and `warm` jobs and captures backend-specific evidence artifacts. Green execution establishes only those synthetic consumer-path checks; it does **not** turn recorded material failures or unassessed real-source relevance into PASS. See [issue #26](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/issues/26) for the unresolved real-corpus and human-adjudication requirement.

## Current priorities and how to contribute

The workstream issues organize implementation responsibility. They should be read with [`AGENTS.md`](AGENTS.md), rather than treating the directory layout as the architecture:

| Workstream | Open coordination |
| --- | --- |
| Cross-workstream data models and provenance | [#8](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/issues/8) |
| Content Acquisition | [#9](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/issues/9) |
| Knowledge Normalization | [#10](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/issues/10) |
| Knowledge Indexing | [#11](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/issues/11) |
| MCP Retrieval Layer | [#12](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/issues/12) |
| Testing & Evaluation | [#26](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/issues/26) |

Immediate work emphasizes **reconciling reproducible synthetic checks with the remaining independently adjudicated real-corpus evidence**, before expanding schemas or source integrations. The index diagnostics ([#25](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/pull/25)), synthetic validation package ([#34](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/pull/34)), and optional WARM backend ([#42](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/pull/42)) have merged. [Retrieval evaluation (#23)](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/pull/23) remains an open review candidate and must not be represented as implemented on `main`. [Issue #26](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/issues/26) remains open because synthetic tests are not a substitute for approved real-source relevance assessment and independent disposition.

Before contributing, identify the owning workstream and affected model, reproduce the behavior on a pinned revision, and propose the smallest testable correction. Keep raw evidence, normalization, indexing and MCP response responsibilities separate. Follow repository DCO/CLA checks and do not include sensitive source material or credentials in fixtures, commits or CI artifacts.

## License

See [LICENSE](LICENSE).
