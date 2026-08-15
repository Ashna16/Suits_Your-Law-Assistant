import { z } from 'zod';
import { IDENTITY_SENSITIVE_FIELDS } from './case.js';
import {
  detectIdentityFields,
  detectIdentityInFreeText,
} from './privacy-projection.js';

// ---------------------------------------------------------------------------
// Provider Mode — operational deployment postures for model providers
// ---------------------------------------------------------------------------

export const ProviderMode = z.enum([
  'hosted_single_provider',
  'hosted_multi_provider',
  'self_hosted',
  'disabled',
]);
export type ProviderMode = z.infer<typeof ProviderMode>;

// ---------------------------------------------------------------------------
// Provider Boundary Policy — configuration for payload guards
// ---------------------------------------------------------------------------

export const ProviderBoundaryPolicySchema = z.object({
  policyVersion: z.string().min(1),
  updatedAt: z.string().datetime(),
  allowedProviderModes: z.array(ProviderMode),
  currentMode: ProviderMode,
  timeoutMs: z.number().int().min(1),
  maxRetries: z.number().int().min(0),
  fallbackRequired: z.boolean(),
  disallowedSensitiveCategories: z.array(z.string().min(1)),
  allowedProjectionFields: z.object({
    us_employment_based: z.array(z.string().min(1)),
    ca_express_entry: z.array(z.string().min(1)),
  }),
  blockOnValidationFailure: z.boolean(),
  auditPayloadHash: z.boolean(),
});
export type ProviderBoundaryPolicy = z.infer<typeof ProviderBoundaryPolicySchema>;

// ---------------------------------------------------------------------------
// Provider Boundary Validation Result
// ---------------------------------------------------------------------------

export interface ProviderBoundaryValidationResult {
  allowed: boolean;
  blockedReasons: string[];
  detectedSensitiveCategories: string[];
  policyVersion: string;
  payloadHash: string | null;
  projectionSchemaVersion: string | null;
  providerMode: string;
  fallbackRequired: boolean;
  auditEventRef: string | null;
}

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

/**
 * Validates and parses a provider boundary policy from JSON.
 */
export function validateProviderBoundaryPolicy(data: unknown): ProviderBoundaryPolicy {
  return ProviderBoundaryPolicySchema.parse(data);
}

/**
 * Validates a provider-bound payload against the boundary policy.
 * Fails closed: any validation issue blocks the payload.
 */
export function validateProviderPayload(
  policy: ProviderBoundaryPolicy,
  payload: Record<string, unknown>,
  caseType: string,
): ProviderBoundaryValidationResult {
  const blockedReasons: string[] = [];
  const detectedCategories: string[] = [];

  // Check provider mode
  if (policy.currentMode === 'disabled') {
    blockedReasons.push('Provider calls are disabled');
  }

  // Check for identity-sensitive fields
  const identityFields = detectIdentityFields(payload);
  if (identityFields.length > 0) {
    blockedReasons.push(`Identity-sensitive fields detected: ${identityFields.join(', ')}`);
    detectedCategories.push(...identityFields);
  }

  // Check for identity patterns in free text
  const freeTextBlocked = detectIdentityInFreeText(payload);
  if (freeTextBlocked.length > 0) {
    blockedReasons.push(`Identity patterns in free text: ${freeTextBlocked.join(', ')}`);
    detectedCategories.push(...freeTextBlocked);
  }

  // Check that all payload fields are in the allowlist
  const allowedFields = caseType === 'us_employment_based'
    ? policy.allowedProjectionFields.us_employment_based
    : caseType === 'ca_express_entry'
      ? policy.allowedProjectionFields.ca_express_entry
      : [];

  if (allowedFields.length === 0 && Object.keys(payload).length > 0) {
    blockedReasons.push(`No allowlist defined for case type: ${caseType}`);
  }

  for (const key of Object.keys(payload)) {
    if (!allowedFields.includes(key)) {
      blockedReasons.push(`Field "${key}" is not in the projection allowlist for ${caseType}`);
    }
  }

  // Fail closed on validation failure
  const allowed = policy.blockOnValidationFailure
    ? blockedReasons.length === 0
    : blockedReasons.length === 0;

  return {
    allowed,
    blockedReasons,
    detectedSensitiveCategories: detectedCategories,
    policyVersion: policy.policyVersion,
    payloadHash: null,
    projectionSchemaVersion: null,
    providerMode: policy.currentMode,
    fallbackRequired: policy.fallbackRequired,
    auditEventRef: null,
  };
}

/**
 * Checks whether the provider posture requires deterministic fallback.
 */
export function requiresFallback(policy: ProviderBoundaryPolicy): boolean {
  return policy.fallbackRequired || policy.currentMode === 'disabled';
}
