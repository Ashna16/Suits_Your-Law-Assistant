# ADR: Model Provider Posture

## Status

Accepted

## Context

Sentinel uses AI model providers for claim verification, evidence analysis, and verdict generation. The system must protect case-holder privacy while leveraging provider capabilities. Provider outages, privacy breaches, and latency affect verdict reliability.

## Decision

### Initial Posture: Hosted Single Provider

Sentinel launches with a **hosted single-provider** mode using a managed API endpoint. This balances privacy controls with operational simplicity.

### Allowed Modes

| Mode | Description | When to Use |
|---|---|---|
| `hosted_single_provider` | One managed API provider | Initial launch, simplest privacy boundary |
| `hosted_multi_provider` | Multiple managed providers with routing | When provider diversity reduces outage risk |
| `self_hosted` | On-premises or VPC-hosted model | When data residency requirements demand it |
| `disabled` | No provider calls; deterministic fallback only | During outages, privacy incidents, or testing |

### Privacy Controls

1. **Fail-closed behavior**: If payload validation fails, the provider call is blocked — no best-effort transmission.
2. **Projection-only payloads**: Only redacted case projections (from the shared case-field allowlist) may be sent. Identity fields are never transmitted.
3. **Payload audit hashing**: Every provider-bound payload is hashed for audit trail without storing raw content long-term.
4. **Disallowed identifiers**: applicantName, employer, role, receiptNumber, passportNumber, aNumber, socialSecurityNumber, dateOfBirth, email, phone, address, alienRegistrationNumber.

### Timeout and Fallback

- **Timeout**: 30 seconds per provider call.
- **Max retries**: 2 attempts before fallback.
- **Fallback required**: Yes — the deterministic local reasoner must handle all cases when the provider is unavailable.
- **Circuit breaker**: After 3 consecutive failures, provider calls are disabled until manual re-enablement.

### Secret Management

- Provider API keys are stored as environment variables (`${MODEL_PROVIDER_API_KEY}`).
- Keys are never logged, included in audit records, or committed to source control.
- Key rotation follows the provider's recommended cadence.

### Criteria for Disabling Provider Calls

1. Privacy breach detected (identity leak in payload audit).
2. Provider SLA violation exceeding acceptable risk threshold.
3. Regulatory requirement changes affecting data residency.
4. Manual operational decision during incident response.

## Consequences

- Provider switching requires updating the `currentMode` in policy configuration and redeploying.
- Self-hosted mode requires additional infrastructure provisioning not covered by this decision.
- Deterministic fallback must be maintained and tested as a first-class execution path.
