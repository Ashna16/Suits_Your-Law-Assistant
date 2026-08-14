# Supported Case Fields — Governance

## Scope

Sentinel supports two immigration categories for the initial release:

1. **U.S. Employment-Based Green Card** (`us_employment_based`)
2. **Canadian Express Entry** (`ca_express_entry`)

No other immigration categories are supported. Attempts to validate unsupported case types produce a safe failure result.

## U.S. Employment-Based Case Fields

### Required for Matching
| Field | Type | Description |
|-------|------|-------------|
| `preferenceCategory` | EB-1 through EB-5 | Employment-based preference category |
| `chargeabilityCountry` | Enum | Country of chargeability for Visa Bulletin lookup |
| `priorityDate` | YYYY-MM-DD | Priority date for final action date comparison |
| `caseStatus` | Enum | Current case processing status |

### Optional Match-Relevant
| Field | Type | Description |
|-------|------|-------------|
| `chartUseContext` | Enum or null | Which Visa Bulletin chart applies (final action dates or dates for filing) |
| `filingDate` | YYYY-MM-DD or null | Date the application was filed |
| `i140ApprovalDate` | YYYY-MM-DD or null | I-140 petition approval date |
| `concurrentFiling` | Boolean | Whether I-485 was filed concurrently |

## Canadian Express Entry Case Fields

### Required for Matching
| Field | Type | Description |
|-------|------|-------------|
| `programme` | Enum | Express Entry programme stream |
| `crsScore` | Integer 0–1200 | Comprehensive Ranking System score |
| `profileStatus` | Enum | Current profile status |

### Optional Match-Relevant
| Field | Type | Description |
|-------|------|-------------|
| `categoryEligibility` | Array of categories | Category-based draw eligibility (required for category-based draws) |
| `drawType` | Enum or null | Type of draw the case targets |
| `profileSubmittedAt` | ISO datetime or null | Profile submission timestamp |
| `tieBreakTimestamp` | ISO datetime or null | Tie-breaking timestamp when CRS scores are equal |

## Identity-Sensitive Fields

The following fields must **never** enter provider-bound projections:

- `applicantName`, `employer`, `role`
- `receiptNumber`, `passportNumber`, `aNumber`
- `socialSecurityNumber`, `dateOfBirth`
- `email`, `phone`, `address`
- `alienRegistrationNumber`

These fields exist only in the server-side `RawCaseRecord` and are stripped during projection.

## Missing-Information Behavior

When a case is missing required matching fields, the system produces a `CaseValidationResult` with:
- `validationStatus: 'missing_required_fields'`
- `matchReady: false`
- `safeFailureReason` describing what is missing

This maps to the `not_enough_verified_information` verdict outcome, ensuring no speculative matching occurs.

## Privacy Projection

Before any case data is sent to external providers, it passes through a projection allowlist that:
1. Includes only explicitly allowlisted non-identity fields
2. Detects and blocks identity-sensitive field names
3. Scans free-text fields for identity patterns (receipt numbers, A-numbers, SSNs, passport numbers)
4. Returns a `ProjectionValidationResult` with blocked field details on failure

Projection failures block provider-bound use entirely — no best-effort redaction is attempted.
