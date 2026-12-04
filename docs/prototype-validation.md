# End-to-end prototype: runbook, evidence and limitations

## Current baseline and evidence (December 4, 2026)

The current upstream `main` baseline is [`5989c25`](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/commit/5989c252125dbc4088574abcef966d48de7b380b), including the merged [index consistency diagnostics (#25)](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/pull/25), [synthetic validation package (#34)](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/pull/34), and [optional WARM backend (#42)](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/pull/42). The [current synthetic workflow](../.github/workflows/prototype-e2e.yml) runs the acquisition-to-MCP consumer path independently with `TOIP_INDEX_BACKEND=vectra` and `TOIP_INDEX_BACKEND=warm`.

At this pinned revision, [Python identity](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/actions/runs/47254078598), [TypeScript contract](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/actions/runs/47254078569), and [synthetic end-to-end jobs for both backends](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/actions/runs/47254078583) completed successfully. These are fixture-bound test results, not a real-corpus relevance verdict, verified source authenticity, independent interoperability assessment, or acceptance of [issue #26](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/issues/26).

Each backend's job publishes a distinct 14-day synthetic artifact, `prototype-e2e-evidence-vectra` or `prototype-e2e-evidence-warm`, containing the manifest, CLI result, MCP report and normalization failure report. The manifest identifies the actual executed revision; the historical comparison baseline below must not be mistaken for the code executed today. [Retrieval evaluation PR #23](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/pull/23) remains open and does not establish adjudicated real-source relevance.

The historical results in the following sections remain valid **only for the revisions and fixtures identified there**. Earlier observed defects corrected on `main` must not be reclassified as present failures; historical successful execution must not be reclassified as acceptance of the current implementation.

## At a glance

This suite tests the **existing** ToIP knowledge-retrieval pipeline, from generated source artifacts through normalization and indexing to calls made by an actual MCP stdio client. It is a **synthetic demonstration** and a diagnostic baseline for [upstream issue #26](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/issues/26), not a production deployment or a new implementation of the pipeline.

| Question | Answer |
| --- | --- |
| Can an unfamiliar contributor reproduce a complete test without organizational credentials? | **Yes:** the Actions workflow has successfully executed the local synthetic path. |
| Has it been tested with real ToIP meeting and wiki knowledge? | **No:** a representative authorized corpus and human-adjudicated relevance evaluation are still required. |
| Is all tested behavior correct? | **Not fully established:** a missing-parent false-success was observed on a historical baseline and addressed by merged [PR #24](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/pull/24). Current synthetic checks pass; approved real-source evaluation remains outstanding. |
| Does green CI mean issue #26 is closed? | **No:** current CI verifies the declared synthetic behavior on both backends. It does not adjudicate real-corpus relevance or close the remaining acceptance criteria. |
| Where should a reviewer begin? | [Run the demonstration](#run-the-demonstration), then [interpret the evidence](#how-to-read-the-evidence) and [review the outstanding acceptance requirements](#what-remains-for-upstream-issue-26). |

### Reader paths

**Adopter:** follow the current local instructions and inspect the backend-specific synthetic query and MCP reports. **Reviewer:** bind each result to its executed commit, backend and fixture, and distinguish historical failure observations from current regression evidence. **Maintainer:** reconcile the still-open evaluation PR #23 and approved real-source evidence before determining whether #26 can be accepted.

## Historical observed results and disposition (2026-11-11)

[Actions run 43013672692](https://github.com/sankarshanmukhopadhyay/egwg-reporting-tf-prototype-mcp/actions/runs/43013672692)
completed successfully for branch commit `0ccf1aa785a63977c39b1544c762fd4491eb978c`. An earlier [substantive test run](https://github.com/sankarshanmukhopadhyay/egwg-reporting-tf-prototype-mcp/actions/runs/43013470881) passed at `2b621924`; subsequent documentation-only commits were revalidated by the latest run.
The workflow executed the existing Python tests and TypeScript tests/build,
generated and self-verified three normalized documents (one Zoom, two
Confluence), indexed three chunks, and repeated indexing with all three
documents skipped as already present. The CLI query and actual stdio
MCP-client calls succeeded for discovery, pagination, filtering, empty
results and traceable search output.

The deliberately injected missing-parent scenario reproduced a **FAIL** on the historical baseline:
unresolved hits could be presented as normal search results. PR #24 has since merged;
the original failure remains historical evidence rather than a claim about current `main`. The Actions workflow is green because the diagnostic
probe itself executed and correctly recorded this known defect; its result
must not be interpreted as assurance PASS. The synthetic *execution* disposition is **CONDITIONAL PASS**, not a full
#26 acceptance decision: real-corpus validation is still required. The failure must not be silently
counted among passing assurance checks.
The run uploaded `prototype-e2e-evidence` containing the synthetic manifest,
CLI query and MCP client report (14-day retention). No approved real ToIP
corpus was evaluated. See the later November 12 consolidated section for additional
negative-case evidence; this paragraph reports the earlier baseline run.

This result describes the tested commit, not future changes. Recheck Actions on any subsequent review head.

### Historical regression disposition (November 16, 2026)

The source baseline has advanced beyond the historical pinned run. PRs #24, #35 and #36 have merged, and Manthan independently replayed their affected cases. Current
registry-aware curation refuses a missing or invalid ingestion registry without
publishing curated documents. The earlier missing-registry normalization defect
is therefore a historical observation, not an expected failure on the current
branch. The negative-case probe now asserts the fail-closed behavior and treats
unexpected publication as a FAIL. The historical missing-parent retrieval
observation remains separately scoped to its recorded baseline, with corrective
work merged through PR #24. Neither correction establishes real-corpus relevance
or independent issue #26 acceptance.

## Consolidated evidence (November 12, 2026)

The existing CI-backed demonstration and [ManthanNimodiya's independent issue #26 assessment](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/issues/26#issuecomment-6817798276) exercised the same pinned upstream commit, but different synthetic corpora, runtimes and test matrices. **The observations are complementary, not interchangeable.** Manthan tested 8 documents/11 chunks using Node 22, Python 3.13 and 31 SDK calls. This fork's smaller repeatable fixture uses 3 documents/3 chunks with Node 24/Python 3.12. Neither evaluated authorized real-world source content, and his [script and logs](https://gist.github.com/ManthanNimodiya/022069a5186d763b4686cf4e22265449) have since been supplied for independent reproduction, but have not been executed by this fork's CI.

This fork now runs **isolated negative-case probes** in addition to the initial end-to-end smoke path. They record results in `normalization-failures.json` and `mcp-client-report.json`. They are diagnostic reproductions, **not** fixes to normalization, index pruning, or MCP retrieval. A recorded `FAIL` remains an assurance defect even when the automation successfully captures it.

| Boundary and finding | Evidence origin | Consolidated assessment |
| --- | --- | --- |
| Unchanged ingestion, curation and index reruns | Automated fork CI and Manthan's independent report | PASS for the synthetic inputs only |
| SDK discovery, search, filtering and pagination | Both; additional parameter/error cases reported by Manthan | Narrow synthetic client behavior verified; not client interoperability certification |
| Missing curated parent presented as ordinary retrieval result | Historical baseline and Manthan; subsequently replayed | Historical FAIL; #24 merged and Manthan confirmed the corrected result against #36's head |
| Edited source without ingestion/curation pruning can leave superseded content selected | Historical probe; Manthan replayed #35 | Historical FAIL; #35 merged and independently replayed against its head |
| Altered curated metadata with unchanged SAID accepted on retrieval | Historical probe; Manthan replayed #36 | Historical FAIL; #36 merged and independently replayed against its head |
| Missing ingestion registry changes identifiers and suppresses artifact linkage | Historical probe; Manthan replayed #35 | Historical FAIL; #35 merged and independently replayed against its head |
| Stale chunks after edits; missing data directory | Manthan's report (fork also separately exercises missing-parent corpus) | Reported failures; full Manthan test matrix not yet independently incorporated |
| Malformed curated JSON interrupts ingest | Manthan's report | Reported on the pinned baseline; [PR #28](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/pull/28) subsequently merged into upstream main, but is absent from the pinned control |
| Empty query, unknown WG, nonlexical query, listing identifiers | Manthan's report | Interface and evidence-interpretation limitations; do not convert weak candidate retrieval into an answer-quality claim |

The fork probes deliberately keep each altered input in an isolated temporary directory or independent MCP process. They do not change production implementation, trusted fixtures, or the original index. The external report's distinct observations must remain attributed to its author; automated reproductions are credited to the fork harness rather than misrepresented as Manthan's original scripts.

### Upstream #26 acceptance accounting

This is a **validation disposition**, not issue closure or a claim of upstream acceptance.

| Issue criterion | Evidence status |
| --- | --- |
| Pinned commit, runtime and manifest | PARTIAL: fully documented synthetic baseline; approved representative corpus still unavailable |
| Existing suites and build | PASS on CI synthetic workflow and separately reported by Manthan |
| Acquisition-to-retrieval pipeline | PASS for generated Zoom/Confluence fixtures only |
| Normalized records, verified SAIDs, unchanged rerun | PASS for unmodified generated fixtures; integrity/registry adverse failures recorded separately |
| Human-adjudicated real-corpus retrieval | NOT DONE; no authorization or real corpus available |
| Actual SDK MCP calls, filtering, pagination, errors | PASS on targeted fork paths; Manthan independently replayed this PR's runbook and linked his [scripts/logs](https://gist.github.com/ManthanNimodiya/022069a5186d763b4686cf4e22265449) |
| Attribution and adverse lineage/index behavior | PARTIAL: reproducible failures for important boundaries; not all negative cases automated |
| Independent assessment of PRs #23–#25 | PARTIAL: Manthan replayed #25 on its reviewed head; #23 has not been independently replayed here |
| Consolidated report and disposition | PARTIAL: synthetic evidence and known defects consolidated here; independent governance acceptance and real-corpus adjudication remain |

**Disposition: CONDITIONAL PASS for synthetic execution only; overall issue #26 remains INDETERMINATE pending approved real-corpus relevance adjudication and independent acceptance.** This distinction prevents missing evidence from being counted as PASS. Recording material defects does not itself require fixing them to complete the issue's validation objective; corrective changes belong to their respective owner workstreams.

## Purpose and authority

This is a **validation artifact**, not an alternative implementation, new data
model, production deployment, or claim of ToIP organizational knowledge quality.
The normative handoffs remain in `AGENTS.md`, implemented on upstream `main`.
The target for upstream contribution is
[issue #26](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/issues/26).

The historical control baseline is upstream commit
`7c35c6ba2dde40bd451bafe03685748167299271` (PR #22 integrated), originally assessed on fork branch `test/end-to-end-prototype-validation`. Those observations do not represent the current `main` revision or include subsequent merged changes.

## What gets exercised

| Boundary | Input | Check | Does not prove |
| --- | --- | --- | --- |
| Acquisition fixture | Locally generated Zoom VTT and Confluence CSV | Format selection and raw-to-processed handoff | Live network acquisition, access to real Zoom/Confluence |
| Normalization | Processed records, ingestion registry | Source diversity, deterministic rerun, self-addressed curated documents | Authenticity of source or approval to publish it |
| Indexing | Curated synthetic documents | Indexed chunks, repeated ingestion, CLI results | Retrieval relevance on real ToIP corpus |
| MCP transport | Stdio child process, official client SDK | Tool discovery, search, listing, filters, pagination, empty results | Other MCP clients, hosts, or transport modes |
| Negative case | Existing index with intentionally absent parent corpus | Whether unresolved provenance is represented as normal evidence | Corrupt index detection or full Raw Artifact verification |

A SAID verifies the serialized curated representation. It does **not** by
itself authenticate the source system or its asserted authority. The vector
index is derived and rebuildable; search results are retrieval-time joins, not
authoritative records.

## Run the demonstration

Requirements: Python 3.12, Node.js 24, npm and network access **once** for
dependency and embedding-model installation. No account credentials, Zoom
download, or external ToIP corpus are needed for this synthetic demonstration.
The first `fastembed` invocation downloads a model, so an offline runtime
with no cached model cannot finish the indexing stage. The commands use `npm ci` rather than `npm install` to honor the lockfile. The `--rebuild` flag **deletes the selected backend index** (`toip-mcp-server/.index` for Vectra, `.index-warm` for WARM); run in a disposable checkout or preserve any existing local index first.

Check out upstream `main` at the revision you intend to validate and run the following commands **from the repository root**. Record that revision with the resulting evidence. The data generator creates an isolated corpus; these default commands use Vectra at `toip-mcp-server/.index`.

```bash
cd mcp_data_generation
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m unittest discover --start-directory tests --top-level-directory . --verbose
.venv/bin/python -m tests.prototype_demo --output ../.prototype-demo
.venv/bin/python -m tests.prototype_failures --output ../.prototype-demo
cd ../toip-mcp-server
npm ci
npm test
npm run build
npm run ingest -- --data ../.prototype-demo/curated --rebuild
npm run ingest -- --data ../.prototype-demo/curated
TOIP_DATA_DIR=../.prototype-demo/curated npm run query -- --json "governance framework"
TOIP_DEMO_OUTPUT=../.prototype-demo node test/prototype-client.mjs
```

To exercise the **same generated fixture** with the optional WARM backend, execute the index and consumer steps again from `toip-mcp-server`, selecting its separate index path:

```bash
TOIP_INDEX_BACKEND=warm npm run ingest -- --data ../.prototype-demo/curated --rebuild
TOIP_INDEX_BACKEND=warm npm run ingest -- --data ../.prototype-demo/curated
TOIP_INDEX_BACKEND=warm TOIP_DATA_DIR=../.prototype-demo/curated npm run query -- --json "governance framework"
TOIP_INDEX_BACKEND=warm TOIP_DEMO_OUTPUT=../.prototype-demo node test/prototype-client.mjs
```

These invocations use the same corpus but distinct backend stores; they do not independently evaluate real-world relevance. If the optional `warm-memory` dependency is unavailable, do not treat a skipped WARM test as a WARM PASS.

`tests.prototype_demo` intentionally refuses an existing non-empty output
directory. To rerun from scratch, select a **new empty output directory** and
set `TOIP_DEMO_OUTPUT` consistently for the Node probe. Keep `TOIP_DATA_DIR` set for direct CLI queries, because ingestion's `--data` option does **not** persist a query-time data-directory setting. The MCP-client probe sets its own corpus path from `TOIP_DEMO_OUTPUT` and invokes the compiled server. Do not point these commands at production data or use `--prune` on an actual corpus.

After generating the fixture, run `python -m tests.prototype_failures --output ../.prototype-demo` **from `mcp_data_generation`** to test historical failure boundaries against current behavior. This command leaves the baseline files untouched and writes a separate diagnostic report; the workflow invokes it automatically.

The demonstration uses the existing generated fixture builders from
`mcp_data_generation/tests/fixtures.py`: one synthetic Zoom transcript and
two synthetic Confluence pages plus an excluded historical version. It does not
redistribute meeting transcripts or Confluence exports.

## How to read the evidence

`manifest.json` records the execution revision separately from the historical control, plus input names/digests, number of curated documents,
sources, verified SAIDs, curated-output hashes and unchanged ingest/curation
reruns. `mcp-client-report.json` records tool discovery, pagination, filters,
retrieval, malformed requests, empty paths and adverse provenance probes.
`normalization-failures.json` records isolated normalization lifecycle checks, distinguishing regressions still observed from defects now rejected. GitHub Actions also
uploads the synthetic CLI output as `query.json`.

The manifest records `executed_commit` from the checked-out Git revision and `tracked_source_modified` for tracked working-tree changes. A missing Git revision is recorded as `null`, never replaced with the historical control. `reference_baseline` names the earlier comparison point, not the code executed. Untracked source files are not covered by the tracked-change flag; use a clean checkout for repeatable evidence.

The workflow publishes the four synthetic evidence files under **one artifact per backend**, `prototype-e2e-evidence-vectra` and `prototype-e2e-evidence-warm` (14-day retention); the files also remain under `.prototype-demo/` when run locally:

| File | What it establishes | What it cannot establish |
| --- | --- | --- |
| `manifest.json` | Input hashes and source types, curated counts, verified SAIDs, rerun stability and curated hashes | Authenticity, consent or real-source coverage |
| `query.json` | CLI result structure, identifiers and source fields through the actual retrieval implementation | Semantic correctness of the passages or source authenticity |
| `mcp-client-report.json` | Actual SDK/stdio tool discovery, search, listing/filter/pagination checks, invalid request cases, missing-parent and metadata-tampering observations | Conformance across other MCP clients or production assurance |
| `normalization-failures.json` | Isolated source-revision and missing-registry checks using actual normalization entry points | Source authenticity or full corpus lifecycle coverage |

Reports use these **check outcomes**:

- **PASS**: executed check proved its *narrow* assertion on the pinned corpus.
- **FAIL**: observed behavior contradicts an expected boundary. In particular,
  the historical baseline could render a missing-parent hit as ordinary retrieval evidence.
  PR #24 has since merged; preserve the original observation without attributing it to current `main`.
- **INDETERMINATE**: requested execution or evidence is missing or did not
  match a supported outcome. Do not translate this into PASS.

A green synthetic workflow is **not** an acceptance judgment on the overall
prototype. Unknown source authenticity, actual retrieval usefulness, and live
client interoperability remain unresolved until separately tested.

## What remains for upstream issue #26

Issue #26 also requires a representative, **approved** Zoom/Confluence corpus
and human-adjudicated retrieval. The synthetic run does not satisfy these
requirements. Record the following in an access-controlled validation report:

1. Repository commit, OS, runtimes, lockfiles, model version and configuration.
2. Source manifest: per-source hashes, capture date, access permissions,
   retention restrictions and whether transformed excerpts may be shared.
3. Input/output counts for acquisition, processing, curation and indexing.
4. Curated SAID verification and repeated-ingest/curation behavior.
5. A human-approved query set (exact term, conceptual match, source-specific,
   group-filtered, ambiguous, cross-document, and deliberately unsupported).
6. For each query: expected relevant source passage, actual retrieval order,
   false-relevance evidence, missing attribution and independently adjudicated
   judgment. Distinguish precision, recall and reciprocal-rank metrics where
   proposed in PR #23 from source authenticity.
7. Actual MCP-client captures for `search` and `list_documents`, filtering,
   pagination, empty/error paths, and source-reference inspection.
8. Injected or isolated missing-parent, mismatched identifier, stale-index and
   invalid-record scenarios; record both expected and actual outcomes.
9. One disposition: `PASS`, `CONDITIONAL PASS`, or `INDETERMINATE`, with
   blocking defects, material assurance gaps and non-blocking limitations
   identified separately.

Do not commit confidential meeting content, authentication tokens, sensitive
personal information or real-corpus outputs to public fixtures or Action
artifacts. Limit any shared report to non-sensitive counts, sanitized references
and independently reproducible assertions. The test workflow deliberately
publishes synthetic evidence only.

## Collaboration and upstream contribution

The existing work is complementary:

- [#23](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/pull/23)
  supplies offline evaluation metrics, not a real-corpus result.
- [#24](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/pull/24)
  addresses unresolved retrieval-time provenance joins.
- [#25](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/pull/25)
  supplies read-only index consistency diagnostics.

PRs #24 and #25 have merged; preserve their review-head evidence as historical, not as current candidates. PR #23 remains open and must be assessed on its actual head before its behavior can be attributed to `main`. Refresh the baseline explicitly when comparing integration outcomes. Do not duplicate production
logic inside this demonstrator. Manthan's independent findings are attributed in the consolidated evidence
above. His [scripts and logs](https://gist.github.com/ManthanNimodiya/022069a5186d763b4686cf4e22265449) are available as independently supplied evidence; they are not executed by this workflow.

For subsequent contributions: confirm required contribution/DCO policy; verify the
current review head in Actions; run proportionate system-level adversarial review;
disclose residual findings; obtain independent review and authorized acceptance.
An AI-assisted implementation or self-review is not independent review.

## Current limits

The fixture is synthetic and small; its query matches are not evidence of
real-world ranking quality. The CLI and MCP interface are exercised through the
actual repository code but without remote consumer interoperability. The current
suite does not verify a full Raw Artifact record join, cannot attest content
authenticity and does not exercise live acquisition. An embedding-model download
may depend on availability of external hosting. These are deliberate
limitations, not implicitly completed issue #26 acceptance criteria.


## Historical PR review-head assessment (updated November 23, 2026)

The following distinguishes historical candidate assessments from subsequent merges and independent replays. The pinned baseline `7c35c6b` does not include these changes.

| Candidate | Review head | Observed failure addressed | Evidence and outstanding boundary |
| --- | --- | --- | --- |
| [#23](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/pull/23) | `9418e7d` | Retrieval ranking lacks a reproducible comparison surface | Offline evaluation utility can assess *captured* results. It does not establish real-corpus relevance or make ranking trustworthy without human-judged queries. |
| [#24](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/pull/24) | Historical candidate `a85f169`; merged | Missing/mismatched normalized parent yielded ordinary result | Corrective retrieval behavior merged; Manthan subsequently replayed the missing-parent case on #36's head. Does not establish source authenticity. |
| [#25](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/pull/25) | Review head `1b3d7b6`; newer amendments pending CI | Stale index and missing parent can remain unnoticed until retrieval | Manthan replayed 13/13 tests and reported SAID integrity, empty-content and diagnostic aggregation gaps. The read-only utility does not repair the index. |

**Evidence classification:** the historical candidate assessment is distinct from Manthan's later independent replay of #25, #35 and #36. This suite has not run his entire external matrix. Since this dated assessment, #25 has merged; #23 remains open and requires its own review. The pinned historical control excludes subsequent fixes; current branch execution is separately identified in the generated manifest.

**External independent contribution:** Manthan's [MCP SDK scripts and failure logs](https://gist.github.com/ManthanNimodiya/022069a5186d763b4686cf4e22265449) were supplied after the first validation report. They are linked for reproducibility, not misrepresented as incorporated into this CI workflow.

**Disposition for #26:** synthetic execution remains **CONDITIONAL PASS** and material adverse observations remain FAIL. Overall #26 remains **INDETERMINATE** until an authorized real-source corpus, adjudicated relevance evidence, and independent maintainer acceptance (or explicit acceptance of a reduced synthetic-only scope) are available. Do not tick real-corpus acceptance or infer upstream approval from this PR.
