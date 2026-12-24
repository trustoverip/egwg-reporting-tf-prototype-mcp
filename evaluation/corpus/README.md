# Reporting corpus selection (#46)

Read-only evaluation utility for GitHub recursive tree metadata. It does not
download content, authorize processing, prove completeness, or change ingestion.
Use a pinned cache commit and save the complete GitHub tree response (for example
`gh api repos/LFDT-way/mcp-cache/git/trees/<commit>?recursive=1`).
Verify the response belongs to that commit's tree; the revision in configuration
is operator-supplied, not independently authenticated by this tool.

Run `node evaluation/corpus/select.mjs tree.json config.json > private-manifest.json`.
Config: revision (40-character commit SHA), start and end (UTC calendar dates,
half-open), directories (explicit exact Zoom directory paths). Example:
```json
{"revision":"db555ff750f2059561511b65099777f9cfe679f0","start":"2026-05-01","end":"2026-11-01","directories":["zoom/toip/ecosystem_governance_egwg_monthly_naeu"]}
```
This interval is illustrative, not approved. Run tests with
`node --test evaluation/corpus/select.test.mjs`.

Recording IDs are directory plus filename timestamp, not verified meeting IDs.
Only exact .summary.md suffixes are selected; other recording files are counted
but excluded. `with_summary` counts files, not usable summary content: three
2025 EGWG recordings at the cited cache revision contain only summary headers
and are skipped by ingestion. Blob identity is not source authenticity or
semantic deduplication. Unknown filenames remain visible. A selected directory
with no files fails; zero observed recordings in an existing directory is not
zero meetings.
Compare with authoritative calendar and source owners; review summary content,
duplicates and permissions before use. All 33 summary files in the two EGWG
meeting folders at `db555ff` have `Approved: false` in their headers. The
corpus owner must decide whether those unapproved AI summaries may be used as
report evidence; the selector does not inspect or override approval status.
No Confluence page selection is inferred
from compressed export filenames; use existing normalization and independently
review page IDs, organizational scope and event dates. Current snapshots do not
establish historical page state. Keep manifests and source content private unless
explicitly releasable. Reconcile selected source records with the actual index
before reporting; this utility does not enforce ingestion or retrieval filters.
