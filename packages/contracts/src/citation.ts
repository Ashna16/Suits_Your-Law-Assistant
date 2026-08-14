import { z } from 'zod';

// ---------------------------------------------------------------------------
// Citation Reference — ties a factual claim to an official source version
// ---------------------------------------------------------------------------

export const CitationReferenceSchema = z.object({
  sourceId: z.string().min(1),
  sourceVersionRef: z.string().min(1),
  quotedText: z.string().nullable(),
  passageRef: z.string().nullable(),
  checkedAt: z.string().datetime(),
}).refine(
  (data) => data.quotedText !== null || data.passageRef !== null,
  { message: 'Citation must include either quotedText or passageRef' },
);
export type CitationReference = z.infer<typeof CitationReferenceSchema>;

// ---------------------------------------------------------------------------
// Grounded Factual Claim — a claim backed by a citation
// ---------------------------------------------------------------------------

export const GroundedFactualClaimSchema = z.object({
  claimText: z.string().min(1),
  citation: CitationReferenceSchema,
  verified: z.boolean(),
});
export type GroundedFactualClaim = z.infer<typeof GroundedFactualClaimSchema>;

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

export function validateCitationReference(data: unknown): CitationReference {
  return CitationReferenceSchema.parse(data);
}

export function getCitationErrors(data: unknown): string[] {
  const result = CitationReferenceSchema.safeParse(data);
  if (result.success) return [];
  return result.error.issues.map(
    (issue) => `${issue.path.join('.')}: ${issue.message}`,
  );
}
