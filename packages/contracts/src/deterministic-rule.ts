import { z } from 'zod';
import { VerdictOutcome, UrgencyLabel, FallbackStatus } from './verdict.js';
import { CaseType, IDENTITY_SENSITIVE_FIELDS } from './case.js';

// ---------------------------------------------------------------------------
// Rule Family — which matcher or evaluator produced the result
// ---------------------------------------------------------------------------

export const RuleFamily = z.enum([
  'us_visa_bulletin_matcher',
  'ca_express_entry_matcher',
  'urgency_gate',
  'fallback_reasoner',
]);
export type RuleFamily = z.infer<typeof RuleFamily>;

// ---------------------------------------------------------------------------
// Evidence Posture — confidence level of the source evidence behind a result
// ---------------------------------------------------------------------------

export const EvidencePosture = z.enum([
  'verified',
  'ambiguous',
  'conflicting',
  'stale',
  'absent',
]);
export type EvidencePosture = z.infer<typeof EvidencePosture>;

// ---------------------------------------------------------------------------
// Missing Field Status — why a required field is absent
// ---------------------------------------------------------------------------

export const MissingFieldReason = z.enum([
  'not_provided',
  'redacted',
  'invalid_format',
  'out_of_range',
]);
export type MissingFieldReason = z.infer<typeof MissingFieldReason>;

export const MissingFieldEntrySchema = z.object({
  fieldName: z.string().min(1),
  reason: MissingFieldReason,
});
export type MissingFieldEntry = z.infer<typeof MissingFieldEntrySchema>;

// ---------------------------------------------------------------------------
// Risk Level — severity classification for portfolio impact
// ---------------------------------------------------------------------------

export const RiskLevel = z.enum([
  'none',
  'low',
  'medium',
  'high',
  'critical',
]);
export type RiskLevel = z.infer<typeof RiskLevel>;

// ---------------------------------------------------------------------------
// Source Reference — ties a rule evaluation to an official source snapshot
// ---------------------------------------------------------------------------

export const SourceReferenceSchema = z.object({
  sourceId: z.string().min(1),
  sourceSnapshotId: z.string().min(1),
  sourceHash: z.string().min(1),
  sourceUrl: z.string().url(),
  publicationDate: z.string().datetime().nullable(),
  effectiveDate: z.string().datetime().nullable(),
  jurisdiction: z.enum(['CA', 'US']),
  sourceFamily: z.string().min(1),
});
export type SourceReference = z.infer<typeof SourceReferenceSchema>;

// ---------------------------------------------------------------------------
// Audit Trace — privacy-safe evaluation record for logging and replay
// ---------------------------------------------------------------------------

export const AuditTraceSchema = z.object({
  ruleFamily: RuleFamily,
  ruleVersion: z.string().min(1),
  normalizedInputSummary: z.record(z.string(), z.unknown()),
  sourceSnapshotIds: z.array(z.string().min(1)),
  missingFields: z.array(MissingFieldEntrySchema),
  decisionPath: z.array(z.string().min(1)),
  outcome: VerdictOutcome,
  executionDurationMs: z.number().min(0),
}).superRefine((data, ctx) => {
  // Audit trace must not contain identity-sensitive field names as keys
  for (const key of Object.keys(data.normalizedInputSummary)) {
    if ((IDENTITY_SENSITIVE_FIELDS as readonly string[]).includes(key)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['normalizedInputSummary', key],
        message: `Audit trace must not contain identity-sensitive field: ${key}`,
      });
    }
  }
});
export type AuditTrace = z.infer<typeof AuditTraceSchema>;

// ---------------------------------------------------------------------------
// Deterministic Rule Result — the canonical shared result contract
// ---------------------------------------------------------------------------

export const DeterministicRuleResultSchema = z.object({
  ruleFamily: RuleFamily,
  ruleVersion: z.string().min(1),
  caseType: CaseType,
  outcome: VerdictOutcome,
  evidencePosture: EvidencePosture,
  riskLevel: RiskLevel,
  urgency: UrgencyLabel,
  urgencyRationale: z.string().nullable(),
  fallbackStatus: FallbackStatus,
  fallbackReason: z.string().nullable(),
  sourceReferences: z.array(SourceReferenceSchema),
  requiredFieldsChecked: z.array(z.string().min(1)),
  missingFields: z.array(MissingFieldEntrySchema),
  summary: z.string().min(1),
  auditTrace: AuditTraceSchema,
  evaluatedAt: z.string().datetime(),
  correlationId: z.string().uuid(),
}).superRefine((data, ctx) => {
  // Verified outcomes require at least one source reference
  if (
    data.evidencePosture === 'verified' &&
    data.sourceReferences.length === 0
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['sourceReferences'],
      message: 'Verified evidence posture requires at least one source reference',
    });
  }

  // not_enough_verified_information outcome requires non-verified evidence posture
  if (
    data.outcome === 'not_enough_verified_information' &&
    data.evidencePosture === 'verified'
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['evidencePosture'],
      message: 'not_enough_verified_information outcome cannot have verified evidence posture',
    });
  }

  // Gated urgency labels require a rationale
  if (
    (data.urgency === 'time_sensitive_review' || data.urgency === 'urgent_review') &&
    !data.urgencyRationale
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['urgencyRationale'],
      message: 'Gated urgency labels require an evidence-backed rationale',
    });
  }

  // Fallback status != 'none' requires a reason
  if (data.fallbackStatus !== 'none' && !data.fallbackReason) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['fallbackReason'],
      message: 'Non-none fallback status requires a fallback reason',
    });
  }

  // Fallback outcome must have non-none fallback status
  if (data.outcome === 'fallback' && data.fallbackStatus === 'none') {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['fallbackStatus'],
      message: 'Fallback outcome requires a non-none fallback status',
    });
  }

  // Missing fields present → outcome should not be affected or not_affected (safe uncertainty)
  if (
    data.missingFields.length > 0 &&
    data.outcome !== 'not_enough_verified_information' &&
    data.outcome !== 'monitor' &&
    data.outcome !== 'fallback' &&
    data.evidencePosture !== 'verified'
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['missingFields'],
      message: 'Missing fields with non-verified evidence should result in safe uncertainty outcomes',
    });
  }
});
export type DeterministicRuleResult = z.infer<typeof DeterministicRuleResultSchema>;

// ---------------------------------------------------------------------------
// Rule Contract Error — typed internal error safe for logs
// ---------------------------------------------------------------------------

export const RuleContractErrorSchema = z.object({
  errorCode: z.enum([
    'invalid_rule_result',
    'missing_source_reference',
    'identity_field_leak',
    'unknown_outcome',
    'unknown_rule_family',
    'schema_validation_failed',
  ]),
  message: z.string().min(1),
  path: z.array(z.string()).optional(),
  ruleFamily: RuleFamily.optional(),
});
export type RuleContractError = z.infer<typeof RuleContractErrorSchema>;

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

export function validateRuleResult(data: unknown): DeterministicRuleResult {
  return DeterministicRuleResultSchema.parse(data);
}

export function isValidRuleResult(data: unknown): data is DeterministicRuleResult {
  return DeterministicRuleResultSchema.safeParse(data).success;
}

export function getRuleResultErrors(data: unknown): string[] {
  const result = DeterministicRuleResultSchema.safeParse(data);
  if (result.success) return [];
  return result.error.issues.map(
    (issue) => `${issue.path.join('.')}: ${issue.message}`,
  );
}

export function validateAuditTrace(data: unknown): AuditTrace {
  return AuditTraceSchema.parse(data);
}

export function validateSourceReference(data: unknown): SourceReference {
  return SourceReferenceSchema.parse(data);
}

/**
 * Checks whether any keys in the normalized input summary are identity-sensitive.
 * Returns the list of violations found.
 */
export function detectIdentityFieldsInTrace(
  normalizedInputSummary: Record<string, unknown>,
): string[] {
  return Object.keys(normalizedInputSummary).filter((key) =>
    (IDENTITY_SENSITIVE_FIELDS as readonly string[]).includes(key),
  );
}
