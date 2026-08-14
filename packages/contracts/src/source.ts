import { z } from 'zod';

// ---------------------------------------------------------------------------
// Jurisdiction — approved legal jurisdictions for source authorities
// ---------------------------------------------------------------------------

export const Jurisdiction = z.enum(['CA', 'US']);
export type Jurisdiction = z.infer<typeof Jurisdiction>;

// ---------------------------------------------------------------------------
// Source Family — categories of official immigration sources
// ---------------------------------------------------------------------------

export const SourceFamily = z.enum([
  'visa_bulletin',
  'chart_use_guidance',
  'express_entry_rounds',
  'uscis_processing',
  'ircc_notices',
]);
export type SourceFamily = z.infer<typeof SourceFamily>;

// ---------------------------------------------------------------------------
// Policy Category — immigration policy domains
// ---------------------------------------------------------------------------

export const PolicyCategory = z.enum([
  'employment_based_immigration',
  'express_entry',
  'adjustment_of_status',
  'processing_times',
  'programme_notices',
]);
export type PolicyCategory = z.infer<typeof PolicyCategory>;

// ---------------------------------------------------------------------------
// Source Status — lifecycle state of a registry entry
// ---------------------------------------------------------------------------

export const SourceStatus = z.enum(['active', 'suspended', 'review_required']);
export type SourceStatus = z.infer<typeof SourceStatus>;

// ---------------------------------------------------------------------------
// Official Source Registry Entry — an approved authority
// ---------------------------------------------------------------------------

export const OfficialSourceEntrySchema = z.object({
  sourceId: z.string().min(1),
  authorityName: z.string().min(1),
  jurisdiction: Jurisdiction,
  sourceFamily: SourceFamily,
  canonicalUrl: z.string().url(),
  policyCategory: PolicyCategory,
  status: SourceStatus,
  description: z.string().min(1),
  addedAt: z.string().datetime(),
  suspendedAt: z.string().datetime().nullable(),
  suspensionReason: z.string().nullable(),
});
export type OfficialSourceEntry = z.infer<typeof OfficialSourceEntrySchema>;

// ---------------------------------------------------------------------------
// Source Version Metadata — a retrieved snapshot of an official source
// ---------------------------------------------------------------------------

export const SourceVersionStatus = z.enum(['current', 'historical', 'superseded']);
export type SourceVersionStatus = z.infer<typeof SourceVersionStatus>;

export const SourceVersionMetadataSchema = z.object({
  sourceId: z.string().min(1),
  versionId: z.string().min(1),
  retrievedUrl: z.string().url(),
  retrievedAt: z.string().datetime(),
  sourceHash: z.string().min(1),
  versionLabel: z.string().min(1),
  versionStatus: SourceVersionStatus,
  publicationDate: z.string().datetime().nullable(),
  effectiveDate: z.string().datetime().nullable(),
  archivedSnapshotRef: z.string().nullable(),
});
export type SourceVersionMetadata = z.infer<typeof SourceVersionMetadataSchema>;

// ---------------------------------------------------------------------------
// Official Source Registry — the full registry container
// ---------------------------------------------------------------------------

export const OfficialSourceRegistrySchema = z.object({
  registryVersion: z.string().min(1),
  updatedAt: z.string().datetime(),
  sources: z.array(OfficialSourceEntrySchema),
});
export type OfficialSourceRegistry = z.infer<typeof OfficialSourceRegistrySchema>;

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

/**
 * Loads and validates a registry from parsed JSON.
 */
export function validateRegistry(data: unknown): OfficialSourceRegistry {
  return OfficialSourceRegistrySchema.parse(data);
}

/**
 * Looks up a source by ID in the registry. Returns null if not found.
 */
export function findSource(
  registry: OfficialSourceRegistry,
  sourceId: string,
): OfficialSourceEntry | null {
  return registry.sources.find((s) => s.sourceId === sourceId) ?? null;
}

/**
 * Checks whether a sourceId refers to an active source in the registry.
 */
export function isActiveSource(
  registry: OfficialSourceRegistry,
  sourceId: string,
): boolean {
  const source = findSource(registry, sourceId);
  return source !== null && source.status === 'active';
}

/**
 * Returns validation errors for a source version metadata record.
 */
export function getSourceVersionErrors(data: unknown): string[] {
  const result = SourceVersionMetadataSchema.safeParse(data);
  if (result.success) return [];
  return result.error.issues.map(
    (issue) => `${issue.path.join('.')}: ${issue.message}`,
  );
}

/**
 * Validates that a source version references an approved registry entry.
 * Returns a structured error if the source is unknown, suspended, or review-required.
 */
export function validateSourceForGrounding(
  registry: OfficialSourceRegistry,
  sourceId: string,
): { valid: true } | { valid: false; reason: string; status: 'unknown' | 'suspended' | 'review_required' } {
  const source = findSource(registry, sourceId);

  if (!source) {
    return { valid: false, reason: `Source "${sourceId}" is not in the official registry`, status: 'unknown' };
  }

  if (source.status === 'suspended') {
    return {
      valid: false,
      reason: `Source "${sourceId}" is suspended: ${source.suspensionReason ?? 'no reason provided'}`,
      status: 'suspended',
    };
  }

  if (source.status === 'review_required') {
    return {
      valid: false,
      reason: `Source "${sourceId}" requires review before use in new grounding`,
      status: 'review_required',
    };
  }

  return { valid: true };
}
