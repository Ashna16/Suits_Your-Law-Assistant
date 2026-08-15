# Official Source Registry

Sentinel grounds every factual claim in official government sources. This document
defines the source governance lifecycle and the rules for adding, suspending, and
reactivating source authorities.

## Approved Sources

| Source ID | Authority | Jurisdiction | Family |
|---|---|---|---|
| `dos-visa-bulletin` | U.S. Department of State | US | Visa Bulletin |
| `uscis-chart-use-guidance` | USCIS | US | Chart Use Guidance |
| `canada-express-entry-rounds` | IRCC | CA | Express Entry Rounds |
| `ircc-programme-notices` | IRCC | CA | Programme Notices |

## Source Governance Lifecycle

### 1. Source Proposal

To add a new official source:
1. Identify the government authority and canonical URL.
2. Confirm the source publishes machine-parseable or consistently structured data.
3. Assign a stable `sourceId`, `jurisdiction`, `sourceFamily`, and `policyCategory`.
4. Add the entry to `config/official-sources.json` with status `active`.
5. Create a corresponding fixture in `tests/fixtures/sources/`.
6. Submit a PR for review.

### 2. Active Source

An active source is approved for use in new verdict grounding. Source verification
and claim validation services accept citations referencing active sources.

### 3. Suspension

When a source becomes unreliable (changed URL structure, removed content, or
authority change):
1. Set `status` to `suspended` in the registry.
2. Record `suspendedAt` and `suspensionReason`.
3. Suspended sources are **excluded from new verdict grounding** but remain in the
   registry so historical verdicts that cited them remain auditable.

### 4. Review Required

When a source URL changes path but the authority remains official:
1. Set `status` to `review_required`.
2. The source cannot be used for new grounding until reviewed.
3. After review, update the `canonicalUrl` and set status back to `active`.

### 5. Historical Citation

Past verdicts may reference source versions from any status (active, suspended, or
review_required). The registry never deletes entries — it only changes their status.
This preserves audit trails for all prior verdicts.

### 6. Reactivation

To reactivate a suspended source:
1. Confirm the source is again publishing reliable data at the expected URL.
2. Set `status` back to `active`.
3. Clear `suspendedAt` and `suspensionReason`.

## What Is NOT an Official Source

The following are **never** approved as grounding sources:
- Third-party immigration trackers or forums
- Social media posts (Twitter/X, Reddit, Facebook)
- News articles (even from reputable outlets)
- Blog posts or opinion pieces
- Immigration lawyer websites

These may be used as *claim inputs* (what the case-holder heard) but never as
*evidence* for verdict grounding.

## Source Metadata Requirements

Every retrieved source version must include:
- `sourceId` — matches a registry entry
- `retrievedUrl` — the actual URL fetched
- `retrievedAt` — ISO 8601 timestamp of retrieval
- `sourceHash` — content hash for change detection
- `versionLabel` — human-readable version identifier
- `versionStatus` — `current`, `historical`, or `superseded`

Optional but recommended:
- `publicationDate` — when the source was published (if available)
- `effectiveDate` — when the policy takes effect (if available)
- `archivedSnapshotRef` — reference to the archived copy in S3
