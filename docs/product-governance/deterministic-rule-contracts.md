# Deterministic Rule Contracts

## Purpose

Every deterministic matcher, risk gate, fallback path, audit event, and verdict response in Sentinel shares a single canonical rule result contract. This ensures consistent operational semantics across the U.S. Visa Bulletin matcher, Canadian Express Entry matcher, urgency gates, and the local fallback reasoner.

## Outcome States

| Outcome | Meaning |
|---|---|
| `affected` | A verified policy change impacts this case |
| `not_affected` | A verified policy change does not impact this case |
| `monitor` | Evidence is ambiguous or conflicting — monitor for updates |
| `urgent_review` | Verified evidence indicates time-sensitive impact |
| `fallback` | The model provider was unavailable; a deterministic local evaluation was used |
| `not_enough_verified_information` | Required evidence is absent, ambiguous, conflicting, or stale |

## Evidence Posture

Every rule result carries an explicit evidence posture:

- **verified** — at least one official source reference backs the determination. Source references are mandatory.
- **ambiguous** — evidence exists but is unclear or incomplete.
- **conflicting** — two or more source snapshots disagree.
- **stale** — the most recent source snapshot is older than the configured freshness threshold.
- **absent** — no source evidence is available for this evaluation.

## Source References

Source references tie a rule evaluation to an official source snapshot. Each reference includes:

- `sourceId` — the registry identifier of the official source
- `sourceSnapshotId` — the specific snapshot version used
- `sourceHash` — integrity hash of the snapshot content
- `sourceUrl` — the canonical URL of the official source
- `publicationDate` / `effectiveDate` — when the source was published and when it takes effect
- `jurisdiction` — CA or US
- `sourceFamily` — the category of source (visa_bulletin, express_entry_rounds, etc.)

**Constraint:** A rule result with `evidencePosture: 'verified'` must include at least one source reference. The schema enforces this at validation time.

## Missing Fields

When a case projection lacks required fields, the result records each missing field with a reason:

- `not_provided` — the field was not supplied
- `redacted` — the field was removed by privacy projection
- `invalid_format` — the field was present but malformed
- `out_of_range` — the field value is outside accepted bounds

## Audit Trace

Every rule result includes an audit trace for logging, replay, and compliance:

- `ruleFamily` — which matcher or evaluator produced the result
- `ruleVersion` — the version of the rule logic
- `normalizedInputSummary` — case facts evaluated (must not contain identity-sensitive fields)
- `sourceSnapshotIds` — snapshot identifiers consulted
- `missingFields` — fields that were required but absent
- `decisionPath` — ordered list of evaluation steps taken
- `outcome` — the final verdict outcome
- `executionDurationMs` — how long the evaluation took

**Privacy constraint:** The `normalizedInputSummary` must never contain identity-sensitive fields (applicantName, employer, role, receiptNumber, passportNumber, aNumber, etc.). The schema enforces this at validation time.

## Fallback Semantics

When the model provider is unavailable, the rule result uses:

- `outcome: 'fallback'`
- `fallbackStatus` set to the failure reason (provider_unavailable, model_error, timeout, insufficient_sources)
- `fallbackReason` with a human-readable explanation

Fallback verdicts are never silently mapped to verified outcomes.

## Result Builders

Helper functions enforce contract invariants at construction time:

- `buildVerifiedResult()` — requires at least one source reference
- `buildInsufficientEvidenceResult()` — requires at least one missing field entry
- `buildFallbackResult()` — requires a non-none fallback status and reason
- `buildRuleResult()` — general-purpose builder with full validation

## Contract Errors

Invalid rule outputs produce typed `RuleContractError` objects safe for logs (no raw case data). Error codes: `invalid_rule_result`, `missing_source_reference`, `identity_field_leak`, `unknown_outcome`, `unknown_rule_family`, `schema_validation_failed`.
