# Forge PRD vs. what is actually built

Diff of `docs/forge/PRD.md` (Forge v1, 100% confidence) against this repository.
Everything below was checked against running code, not assumed.

## P0 requirements met

| ID | Requirement | Evidence |
| --- | --- | --- |
| US-001 | Claim → verdict with citations | `/api/analyze` SSE; six example claims verified |
| US-002 | Official sources shown per verdict | `sources` array rendered in every verdict card |
| US-003 | US: category / chargeability / priority date vs bulletin | `sandbox.js` date comparison, `matchers.js` US rules |
| US-004 | CA: CRS + category vs draw | `sandbox.js` CRS comparison, `matchers.js` CA rules |
| US-005 | Identity excluded from provider payloads | `store.js::redactedProjection` — 4 of 19 (CA), 4 of 21 (US), verified no leakage |
| US-006 | Five-stage progress reflecting real work | Backend `stage` events over SSE; no timers |
| US-007 | Insufficient evidence → no action recommendation | `insufficient_evidence` flag; action suppressed to `null`; sources still listed |
| US-008 | Urgency only for case-specific time-sensitive impact | Threshold comparison gated on claim relevance; action ladder enforced in `normalise()` |
| US-009 | Labeled fallback when provider unavailable | `localReasoner` + `degraded` flag; "offline fallback in use" in UI |

## P0 requirements partially met

| ID | Gap | What exists | What is missing |
| --- | --- | --- | --- |
| US-010 | Lawyer multi-case impact view | Counsel desk lists every matter with last verdict, exposure pill, urgency and timestamp | Grouping *by a specific official update* into affected / monitor / unaffected / needs-review cohorts. Today the desk shows each case's most recent verdict, not one update fanned across the portfolio. |

## P0 requirements not built

| ID | Requirement | Note |
| --- | --- | --- |
| US-013 | Missing case data → safe incomplete-data state | No required-field check exists. Both seeded cases are complete, so the path is never exercised. A case with a missing CRS score would silently take the non-numeric branch rather than asking for the field. |
| US-014 | Unauthorized access denied + audited | **No authentication or authorization of any kind.** Every endpoint is open; any client can read any case. This is the single largest gap between the PRD and the build. |

## P1 requirements not built

| ID | Requirement |
| --- | --- |
| US-011 | Expert approval gate before major rule changes activate |
| US-012 | Enterprise identity hiding conditioned on role-based authorization (view is presentation-only over the same data) |

## Non-functional gaps

| NFR | Status |
| --- | --- |
| RBAC across four role types | Not built |
| GDPR access / correction / deletion / export | Not built — no data-subject endpoints |
| Retention policy + durations | Not defined; store grows unbounded |
| Proactive monitoring within 24h of publication | Not built — `/api/simulate-event` is manually triggered; no scheduler, no change detection |
| Source snapshot, version, effective date, source hash | Not built — sources are used transiently, never archived |
| RAG layer with policy corpus | Not built — retrieval is direct search + prompt, no vector store or corpus |
| WCAG 2.2 AA | Not audited |
| Scale targets (10,000 monitored cases) | Not tested; JSON file store would not hold |
| Performance < 2 min | Met comfortably — 2.6–5.0s per verdict |

## Honest summary for the demo

Nine of eleven P0 acceptance criteria are met and demonstrable end to end. The two
that are not — incomplete-case handling and access control — are both real, and
the absence of auth is the one worth naming out loud rather than being caught on.

The largest architectural gap is that **the PRD assumes a monitoring system**
(detect change → archive version → evaluate portfolio → expert gate → alert) while
the build has the *pipeline* that such a system would call, triggered manually.
The reasoning half is real; the scheduler and the source-archive half are not.

---

# Architecture diff (Forge Architecture Design vs. build)

## Where the build already matches the recommended architecture

These were independent decisions that Forge's architecture arrived at separately —
worth naming, because they are the load-bearing ones.

| Architecture principle | Implementation |
| --- | --- |
| Deterministic rules for eligibility-sensitive logic; model explains rather than decides | `sandbox.js` computes the CRS / priority-date comparison; the prompt marks it authoritative and forbids recomputation |
| Privacy boundary before model boundary | `store.js::redactedProjection` allowlist + `privacy.js::assertRedacted` block-on-fail scan |
| Local redaction, not cloud redaction (a cloud redactor is itself a processor) | Redaction and the leakage scan both run in-process |
| Synchronous where users wait, with streamed stage events | SSE `stage` events emitted as each step executes |
| Proactive must reuse reactive logic, not a parallel path | `/api/simulate-event` calls the identical `runPipeline` |
| Deterministic fallback, labelled | `localReasoner` + `degraded` flag surfaced in the UI |
| Urgency gated on verified, case-specific, time-sensitive change | Threshold comparison gated on claim relevance; action ladder enforced in `normalise()` |

**Concern #1 (Critical — raw identity leakage) is now implemented**, not just
designed: `server/privacy.js` scans every provider-bound payload for the case's
identity values and every held field, and fails the run rather than leaking.
Verified both directions — clean projections pass; injected name, employer,
email, passport/UCI and receipt number are all blocked. An early version produced
false positives on the US case (held values appearing inside released ones, e.g.
"EB-2" within "I-485 · EB-2"), which would have blocked every legitimate US run;
the scan now excludes values the allowlist itself legitimately emits.

## Architecture components not built

| Component | Status |
| --- | --- |
| Claim Verification Service | **Not built.** Verdicts cite sources, but no service validates each factual statement against a citation. Directly gates the "100% citation coverage" target and Concern #2 (Critical). |
| Source Monitor / Source Archive | Not built. No scheduled fetch, hashing, snapshotting or version history. Sources are used transiently. Concern #4. |
| Identity / RBAC | Not built. No authentication at all. |
| Expert Review Service | Not built. |
| Portfolio Impact Service | Partial — desk lists per-case latest verdicts, not one update fanned across a portfolio. |
| Enterprise Guardrail Service | Presentation-only; no k-anonymity threshold, no role-gated drill-down. |
| Audit ledger | Partial — usage events only; no denied-access, export, or reviewer-decision audit. |
| Notifications | Simulated in-UI only, labelled as such. |

## Infrastructure delta

| Recommended | Current |
| --- | --- |
| PostgreSQL + pgvector, S3 snapshots | JSON file store (`server/data/store.json`) |
| EKS, containers, 2 API + 2 worker replicas | Single Node process, no container |
| SQS + EventBridge Scheduler | No queue, no scheduler |
| Managed OIDC, MFA, 15-min tokens | No auth |
| Terraform, separate accounts | None |
| OpenTelemetry, correlation IDs | Console logging; per-run usage events |

The delta is expected — the architecture describes a production system and the
build is a working prototype of the reasoning core. The point of this table is
that the *domain* decisions line up while the *platform* work has not started.

## Suggested next three, in order

1. **Claim Verification Service** — highest-value remaining safety control, and the
   only Critical concern not yet addressed in code.
2. **Authentication + case ownership checks** — closes P0 US-014 and unblocks the
   enterprise and lawyer stories from being demo-only.
3. **Source Monitor + Archive** — turns proactive alerting from a button into a system.
