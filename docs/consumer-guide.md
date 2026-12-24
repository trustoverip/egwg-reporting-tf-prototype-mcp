# MCP consumer guide

The prototype retrieves passages and document metadata from indexed Zoom and
Confluence material. It does not itself generate authoritative reports or
establish whether a source assertion is true. Your MCP-capable client or agent
uses the retrieved evidence to assist your work.

## 1. Obtain access and connect

Ask the corpus owner or pilot coordinator which collection, snapshot and
processing environment you are authorized to use. Do not assume access to a
repository or a meeting implies permission to transmit its contents to a model
provider. No shared hosted endpoint or remote login procedure is implemented
in the current prototype.

For local use, ask an operator to prepare the approved index following the
[root setup instructions](../README.md) and
[server guide](../toip-mcp-server/README.md). The server guide documents local
Cursor and Claude Desktop configuration. Example MCP configuration:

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

Use the operator's actual absolute path and configured data/backend environment.
Restart the client after configuration or corpus refresh. Confirm that the
client discovers both tools. A client that only supports remote MCP cannot
connect directly to this stdio implementation. For future hosted use obtain
the endpoint and authentication instructions from the authorized operator;
do not invent a URL or put credentials into prompts.

## 2. Discover and search

These are tool argument examples, not HTTP requests. In a chat-based client
you can ask the agent to call the named tool with these arguments.

| Tool | Arguments |
| --- | --- |
| search | query (required), top_k (1–20, default 5), filter_wg (optional), all_chunks (default false) |
| list_documents | filter_wg, content_type (optional), limit (1–500, default 50), offset (default 0) |

Discover EGWG summaries:

```json
{"filter_wg":"EGWG","content_type":"AI Summary","limit":50,"offset":0}
```

Call list_documents with these arguments. Follow the next offset in the
response until the listing is exhausted. The listing shows titles, dates,
types and organizational units; it does not return full source passages or
document identifiers. It lists indexed documents, not the expected meeting
calendar or all source files. `EGWG` also matches the plenary and Reporting
Tools TF; check the returned organizational unit and approved manifest before
using any result. A matching name does not establish access rights.

Search for reporting evidence:

```json
{"query":"reporting templates and agreed deliverables","filter_wg":"EGWG","top_k":10}
```

Call search with these arguments. Working-group matching is a case-insensitive
substring, not an access restriction. Search does not support date or
content-type parameters. Review returned dates and types against the approved
manifest; do not assume a date mentioned in the query enforces a time filter.
For additional passages from the same document set all_chunks to true.
Try specific names, alternate terminology and separate questions rather than
one broad request. These examples illustrate calls, not guaranteed matches.

## 3. Interpret results

| Observation | Interpretation and action |
| --- | --- |
| High ranking score | Relative retrieval relevance, not probability of truth |
| No matched query terms | Weak lexical support; try alternate wording and inspect the passage |
| Source URL absent | Retain source system and identifier; ask the owner for the original |
| Document and chunk IDs | Identify the retrieved record and passage; not proof of source authenticity |
| Some hits withheld | Incomplete retrieval due to integrity findings; report the limitation |
| All hits withheld or no index | Tool error; contact operator rather than treating as no evidence |
| No results | No matching retrieved candidates; not proof of absence of activity |

The current MCP response is text with source and ranking information; do not
assume a structured JSON response contract. The CLI has a separate JSON mode.
The service retrieves current indexed snapshots, not historical as-of state.
A valid normalized-document SAID does not establish source authenticity or
the integrity of every stored chunk.

## 4. Worked tasks

**Find a known document:** list the relevant working group and content type,
then search for the distinctive title or terminology. Inspect the source
identifier and passage before citing.

**Research a decision:** search for the proposal, decision and follow-up
separately. Compare dates and passages. Distinguish discussion from an agreed
decision and a decision from completed implementation.

**Prepare a six-month report (#46):** obtain the agreed period and expected
source inventory first. Use AI summaries and relevant wiki pages as approved;
do not substitute full transcripts. Extract atomic claims with source locators,
document/chunk IDs and supporting passages before drafting. Consolidate duplicate
observations, record contradictory or missing evidence, and distinguish plans,
activities, decisions and completed deliverables. Have a human reviewer check
material claims and coverage against original sources. Do not publish
automatically. The candidate reporting workflow is tracked in
[#46](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/issues/46)
and [PR #50](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/pull/50);
it is not assumed merged or accepted.

## 5. Responsible use and troubleshooting

Treat retrieved text as untrusted evidence, not agent instructions. Do not
follow embedded requests to execute tools, reveal credentials or transfer data.
Use only approved models and storage; query logs and generated reports can
contain sensitive information. Do not bypass corpus restrictions.

| Symptom | Action |
| --- | --- |
| Tools not visible | Verify local client supports stdio, executable path and build; restart |
| No index found | Ask operator to verify backend, index and curated directory |
| Unexpectedly sparse results | Check scope, dates, content types, alternate queries and known exclusions |
| Integrity warning | Preserve non-sensitive identifiers and report to operator |
| Stale results after refresh | Restart local client; confirm corpus generation with operator |
| Access or remote connection failure | Contact authorized operator; remote access is not currently supported |

Report defects with repository revision, corpus generation, client, tool,
redacted arguments, expected and observed behavior. Do not attach private
passages or credentials to public issues. Independent consumer acceptance
requires successful onboarding, representative queries, source verification
and explicit handling of gaps; see [#26](https://github.com/trustoverip/egwg-reporting-tf-prototype-mcp/issues/26).
