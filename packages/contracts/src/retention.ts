import { z } from 'zod';

// ---------------------------------------------------------------------------
// Artifact Class — governed categories of data that require retention policies
// ---------------------------------------------------------------------------

export const ArtifactClass = z.enum([
  'case_record',
  'redaction_map',
  'provider_payload_audit',
  'verdict_audit_log',
  'source_snapshot',
  'review_decision',
  'operational_telemetry',
]);
export type ArtifactClass = z.infer<typeof ArtifactClass>;

export const ARTIFACT_CLASSES = ArtifactClass.options;

// ---------------------------------------------------------------------------
// Deletion Mode — how artifacts are removed when retention expires
// ---------------------------------------------------------------------------

export const DeletionMode = z.enum([
  'hard_delete',
  'soft_delete',
  'archive_then_delete',
]);
export type DeletionMode = z.infer<typeof DeletionMode>;

// ---------------------------------------------------------------------------
// Retention Policy Entry — one row in the retention policy matrix
// ---------------------------------------------------------------------------

export const RetentionPolicyEntrySchema = z.object({
  artifactClass: ArtifactClass,
  owner: z.string().min(1),
  defaultRetentionDays: z.number().int().min(1),
  deletionMode: DeletionMode,
  exportEligible: z.boolean(),
  legalHoldSupported: z.boolean(),
  auditRequired: z.boolean(),
  reviewCadence: z.string().min(1),
});
export type RetentionPolicyEntry = z.infer<typeof RetentionPolicyEntrySchema>;

// ---------------------------------------------------------------------------
// Retention Policy Matrix — the full configuration
// ---------------------------------------------------------------------------

export const RetentionPolicyMatrixSchema = z.object({
  policyVersion: z.string().min(1),
  updatedAt: z.string().datetime(),
  policies: z.array(RetentionPolicyEntrySchema),
});
export type RetentionPolicyMatrix = z.infer<typeof RetentionPolicyMatrixSchema>;

// ---------------------------------------------------------------------------
// Redaction Audit Record — tracks what was redacted and when
// ---------------------------------------------------------------------------

export const RedactionAuditRecordSchema = z.object({
  auditId: z.string().min(1),
  caseId: z.string().min(1),
  redactedFields: z.array(z.string().min(1)),
  redactionTimestamp: z.string().datetime(),
  expiresAt: z.string().datetime().nullable(),
  legalHoldActive: z.boolean(),
  projectionHash: z.string().min(1),
});
export type RedactionAuditRecord = z.infer<typeof RedactionAuditRecordSchema>;

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

/**
 * Validates and parses a retention policy matrix from JSON.
 */
export function validateRetentionPolicies(data: unknown): RetentionPolicyMatrix {
  return RetentionPolicyMatrixSchema.parse(data);
}

/**
 * Looks up a retention policy by artifact class. Returns null if not found.
 */
export function findRetentionPolicy(
  matrix: RetentionPolicyMatrix,
  artifactClass: string,
): RetentionPolicyEntry | null {
  return matrix.policies.find((p) => p.artifactClass === artifactClass) ?? null;
}

/**
 * Validates that all known artifact classes have a retention policy entry.
 * Returns the names of any classes missing policies.
 */
export function findMissingRetentionClasses(matrix: RetentionPolicyMatrix): string[] {
  const covered = new Set(matrix.policies.map((p) => p.artifactClass));
  return ARTIFACT_CLASSES.filter((ac) => !covered.has(ac));
}

/**
 * Checks whether a redaction audit record's expiry is blocked by a legal hold.
 * Returns true if the record should NOT be expired.
 */
export function isExpiryBlockedByLegalHold(record: RedactionAuditRecord): boolean {
  return record.legalHoldActive && record.expiresAt !== null;
}
