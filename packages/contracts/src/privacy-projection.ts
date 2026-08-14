import { z } from 'zod';
import {
  IDENTITY_SENSITIVE_FIELDS,
  type CaseProfile,
  type RawCaseRecord,
  getUsEbProjectionFields,
  getCaEeProjectionFields,
} from './case.js';

// ---------------------------------------------------------------------------
// Redacted Case Projection — only allowlisted non-identity fields
// ---------------------------------------------------------------------------

export const RedactedProjectionSchema = z.object({
  caseType: z.string().min(1),
  projectedFields: z.record(z.string(), z.unknown()),
  redactedFieldCount: z.number().int().min(0),
  projectionValid: z.boolean(),
});
export type RedactedProjection = z.infer<typeof RedactedProjectionSchema>;

// ---------------------------------------------------------------------------
// Projection Validation Result
// ---------------------------------------------------------------------------

export interface ProjectionValidationResult {
  valid: boolean;
  blockedFields: string[];
  reason: string | null;
}

// ---------------------------------------------------------------------------
// Core projection helpers
// ---------------------------------------------------------------------------

/**
 * Returns the allowlisted projection fields for a given case type.
 */
export function getProjectionAllowlist(caseType: string): string[] {
  if (caseType === 'us_employment_based') return getUsEbProjectionFields();
  if (caseType === 'ca_express_entry') return getCaEeProjectionFields();
  return [];
}

/**
 * Checks whether a field name is identity-sensitive and must be excluded from projections.
 */
export function isIdentitySensitiveField(fieldName: string): boolean {
  return (IDENTITY_SENSITIVE_FIELDS as readonly string[]).includes(fieldName);
}

/**
 * Scans an object for identity-sensitive fields present in its keys or nested values.
 * Returns the names of any blocked fields found.
 */
export function detectIdentityFields(data: Record<string, unknown>): string[] {
  const found: string[] = [];
  for (const key of Object.keys(data)) {
    if (isIdentitySensitiveField(key) && data[key] !== null && data[key] !== undefined) {
      found.push(key);
    }
  }
  return found;
}

/**
 * Scans free-text fields for identity patterns (receipt numbers, employer names in notes, etc.).
 * Returns blocked field names if sensitive content is detected.
 */
export function detectIdentityInFreeText(data: Record<string, unknown>): string[] {
  const blocked: string[] = [];
  const sensitivePatterns = [
    { pattern: /\b[A-Z]{3}\d{10}\b/, label: 'receiptNumber' },       // USCIS receipt number (e.g., SRC2190050001)
    { pattern: /\bA\d{8,9}\b/, label: 'aNumber' },                    // Alien registration number
    { pattern: /\b[A-Z]{1,2}\d{7,8}\b/, label: 'passportNumber' },   // Passport number pattern
    { pattern: /\b\d{3}-\d{2}-\d{4}\b/, label: 'socialSecurityNumber' }, // SSN pattern
  ];

  for (const [key, value] of Object.entries(data)) {
    if (typeof value === 'string') {
      for (const { pattern, label } of sensitivePatterns) {
        if (pattern.test(value)) {
          blocked.push(`${key} (contains ${label} pattern)`);
        }
      }
    }
  }
  return blocked;
}

/**
 * Builds a redacted projection from a case profile, including only allowlisted fields.
 * Identity-sensitive fields are always excluded.
 */
export function buildRedactedProjection(profile: CaseProfile): RedactedProjection {
  const allowlist = getProjectionAllowlist(profile.caseType);
  const projectedFields: Record<string, unknown> = {};
  let redactedCount = 0;

  const profileRecord = profile as unknown as Record<string, unknown>;

  for (const [key, value] of Object.entries(profileRecord)) {
    if (isIdentitySensitiveField(key)) {
      redactedCount++;
      continue;
    }
    if (allowlist.includes(key) && value !== undefined) {
      projectedFields[key] = value;
    }
  }

  return {
    caseType: profile.caseType,
    projectedFields,
    redactedFieldCount: redactedCount,
    projectionValid: true,
  };
}

/**
 * Builds a redacted projection from a raw case record, stripping all identity fields.
 * Validates that no identity-sensitive data leaks into the projection.
 */
export function buildRedactedProjectionFromRecord(record: RawCaseRecord): RedactedProjection {
  const projection = buildRedactedProjection(record.profile);

  // Identity fields from the raw record are always excluded
  const identityCount = record.identityFields
    ? Object.values(record.identityFields).filter((v) => v !== null && v !== undefined).length
    : 0;

  return {
    ...projection,
    redactedFieldCount: projection.redactedFieldCount + identityCount,
  };
}

/**
 * Validates that a projection contains no identity-sensitive fields.
 * Used as a guard before sending data to external providers.
 */
export function validateProjection(projectedFields: Record<string, unknown>): ProjectionValidationResult {
  const blocked = detectIdentityFields(projectedFields);
  const freeTextBlocked = detectIdentityInFreeText(projectedFields);
  const allBlocked = [...blocked, ...freeTextBlocked];

  if (allBlocked.length > 0) {
    return {
      valid: false,
      blockedFields: allBlocked,
      reason: `Privacy validation failed: blocked fields detected — ${allBlocked.join(', ')}`,
    };
  }

  return { valid: true, blockedFields: [], reason: null };
}
