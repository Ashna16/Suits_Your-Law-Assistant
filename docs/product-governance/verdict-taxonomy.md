# Verdict Safety Taxonomy

Sentinel triages whether a news item, official update, or claim affects a specific
immigration case. It does **not** provide legal advice. This document defines the
approved verdict labels, urgency controls, fallback handling, and legal-advice
boundary rules that all services must follow.

## Approved Outcome States

| Outcome | Meaning |
|---|---|
| `affected` | The case-holder's position, timeline, or eligibility has changed. |
| `not_affected` | The claim does not change anything for this case. |
| `monitor` | A trend that could matter soon but requires no action this week. |
| `urgent_review` | A published threshold has been crossed; time-sensitive review may be needed. |
| `fallback` | The system could not produce a fully verified verdict (provider failure, timeout, etc.). |
| `not_enough_verified_information` | Insufficient verified sources to make any determination. |

Any outcome label outside this set **must be rejected** by schema validation. No
service may introduce custom outcome labels without updating this taxonomy and the
shared contract.

## Urgency Labels

| Label | When to use |
|---|---|
| `none` | No urgency — the case position did not change. |
| `monitor` | Something to watch; no action needed this week. |
| `time_sensitive_review` | A deadline or window is approaching; review may be needed soon. |
| `urgent_review` | A published threshold has been crossed for this case. |

### Urgency Gating Rules

- `time_sensitive_review` and `urgent_review` are **gated labels**. They require:
  1. Official evidence from a checked source (not model speculation).
  2. A case-specific impact (not general programme news).
  3. A time-sensitive reason documented in `urgencyRationale`.
- `urgent_review` must **not** be treated as a generic severity level. It is
  reserved for cases where a published threshold (draw cut-off, priority date,
  filing window) has actually been crossed for the specific case.

## Fallback Handling

Fallback is a **first-class visible state**. It must never be silently mapped to a
verified outcome.

- When the system cannot produce a fully verified verdict, the outcome **must** be
  set to `fallback` with `isFallback: true`.
- The `reason` field is required and must explain what went wrong (e.g.,
  "Search provider timed out after 20s").
- The `status` field categorises the failure: `provider_unavailable`,
  `model_error`, `timeout`, or `insufficient_sources`.
- User-facing surfaces must clearly label fallback results so case-holders know the
  verdict was not fully verified.

## Legal-Advice Boundary

Sentinel is a triage tool. It determines whether review may be needed. It does
**not** provide legal advice, legal representation, or legal instruction.

### Prohibited Directive Phrases

The following phrases must **never** appear in user-facing verdict text:

- "you must"
- "you should file"
- "you are required to"
- "you need to file"
- "we advise"
- "we recommend filing"
- "legal advice"
- "this constitutes legal"
- "you are obligated"
- "take immediate legal action"
- "consult your lawyer immediately and file"
- "failure to act will result in"
- "you have a legal right to"
- "as your legal counsel"

### Required Safe Uncertainty Wording

Any verdict with urgency of `time_sensitive_review` or `urgent_review` **must**
include at least one of these phrases to make clear Sentinel is triaging, not
advising:

- "may warrant review"
- "consider consulting"
- "this is not legal advice"
- "review may be needed"
- "a qualified professional"

### Taxonomy Constraints

1. The taxonomy must not contain any label that implies guaranteed immigration
   outcome, legal representation, or legal instruction.
2. `urgent_review` must be available only as a gated outcome label and must not be
   treated as a generic severity level.
3. `fallback` must remain a first-class visible state and must never be silently
   mapped to a verified outcome.
