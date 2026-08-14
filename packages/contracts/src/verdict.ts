import { z } from 'zod';

// ---------------------------------------------------------------------------
// Verdict Outcome — the six approved user-visible states
// ---------------------------------------------------------------------------

export const VerdictOutcome = z.enum([
  'affected',
  'not_affected',
  'monitor',
  'urgent_review',
  'fallback',
  'not_enough_verified_information',
]);
export type VerdictOutcome = z.infer<typeof VerdictOutcome>;

export const VERDICT_OUTCOMES = VerdictOutcome.options;

// ---------------------------------------------------------------------------
// Urgency Labels — gated; urgent values require evidence-backed rationale
// ---------------------------------------------------------------------------

export const UrgencyLabel = z.enum([
  'none',
  'monitor',
  'time_sensitive_review',
  'urgent_review',
]);
export type UrgencyLabel = z.infer<typeof UrgencyLabel>;

/** Urgency labels that require an evidence-backed rationale. */
export const GATED_URGENCY_LABELS: readonly UrgencyLabel[] = [
  'time_sensitive_review',
  'urgent_review',
] as const;

// ---------------------------------------------------------------------------
// Fallback — first-class visible state, never silently mapped to verified
// ---------------------------------------------------------------------------

export const FallbackStatus = z.enum(['none', 'provider_unavailable', 'model_error', 'timeout', 'insufficient_sources']);
export type FallbackStatus = z.infer<typeof FallbackStatus>;

export const FallbackInfo = z.object({
  isFallback: z.literal(true),
  status: FallbackStatus.exclude(['none']),
  reason: z.string().min(1, 'Fallback reason is required'),
});
export type FallbackInfo = z.infer<typeof FallbackInfo>;

export const NoFallback = z.object({
  isFallback: z.literal(false),
  status: z.literal('none'),
  reason: z.null().optional(),
});
export type NoFallback = z.infer<typeof NoFallback>;

export const FallbackState = z.discriminatedUnion('isFallback', [FallbackInfo, NoFallback]);
export type FallbackState = z.infer<typeof FallbackState>;

// ---------------------------------------------------------------------------
// Citation requirement
// ---------------------------------------------------------------------------

export const Citation = z.object({
  url: z.string().url(),
  title: z.string().min(1),
  retrievedAt: z.string().datetime(),
});
export type Citation = z.infer<typeof Citation>;

// ---------------------------------------------------------------------------
// Legal-Advice Boundary — machine-readable constraints
// ---------------------------------------------------------------------------

/**
 * Phrases that must NEVER appear in user-facing verdict text.
 * Sentinel triages whether review may be needed but does not provide legal advice.
 */
export const PROHIBITED_DIRECTIVE_PHRASES = [
  'you must',
  'you should file',
  'you are required to',
  'you need to file',
  'we advise',
  'we recommend filing',
  'legal advice',
  'this constitutes legal',
  'you are obligated',
  'take immediate legal action',
  'consult your lawyer immediately and file',
  'failure to act will result in',
  'you have a legal right to',
  'as your legal counsel',
] as const;

/**
 * Phrases that MUST appear in any verdict with urgency >= time_sensitive_review
 * to make clear Sentinel is triaging, not advising.
 */
export const REQUIRED_SAFE_UNCERTAINTY_PHRASES = [
  'may warrant review',
  'consider consulting',
  'this is not legal advice',
  'review may be needed',
  'a qualified professional',
] as const;

export const LegalBoundaryNotice = z.string().min(1);

// ---------------------------------------------------------------------------
// Verdict Response — the full API response contract
// ---------------------------------------------------------------------------

export const VerdictResponseSchema = z.object({
  outcome: VerdictOutcome,
  urgency: UrgencyLabel,
  urgencyRationale: z.string().nullable(),
  fallback: FallbackState,
  summary: z.string().min(1),
  factualClaims: z.array(z.string()),
  citationsRequired: z.boolean(),
  checkedSources: z.array(Citation),
  uncertaintyReason: z.string().nullable(),
  legalBoundaryNotice: LegalBoundaryNotice,
  createdAt: z.string().datetime(),
  correlationId: z.string().uuid(),
}).superRefine((data, ctx) => {
  // Gated urgency requires a rationale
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

  // Fallback outcomes must have fallback.isFallback === true
  if (data.outcome === 'fallback' && !data.fallback.isFallback) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['fallback'],
      message: 'Fallback outcome must have isFallback set to true',
    });
  }

  // Non-fallback outcomes must not claim to be fallback
  if (data.outcome !== 'fallback' && data.fallback.isFallback) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['fallback'],
      message: 'Non-fallback outcome must not have isFallback set to true',
    });
  }

  // Validate legal-advice boundary: summary must not contain prohibited phrases
  const summaryLower = data.summary.toLowerCase();
  for (const phrase of PROHIBITED_DIRECTIVE_PHRASES) {
    if (summaryLower.includes(phrase.toLowerCase())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['summary'],
        message: `Summary contains prohibited legal-advice phrase: "${phrase}"`,
      });
    }
  }
});

export type VerdictResponse = z.infer<typeof VerdictResponseSchema>;

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

export function validateVerdict(data: unknown): VerdictResponse {
  return VerdictResponseSchema.parse(data);
}

export function isValidVerdict(data: unknown): data is VerdictResponse {
  return VerdictResponseSchema.safeParse(data).success;
}

export function getVerdictValidationErrors(data: unknown): string[] {
  const result = VerdictResponseSchema.safeParse(data);
  if (result.success) return [];
  return result.error.issues.map(
    (issue) => `${issue.path.join('.')}: ${issue.message}`,
  );
}

/**
 * Checks whether a text string contains any prohibited legal-advice phrasing.
 * Returns the list of violations found.
 */
export function detectProhibitedPhrases(text: string): string[] {
  const lower = text.toLowerCase();
  return PROHIBITED_DIRECTIVE_PHRASES.filter((phrase) =>
    lower.includes(phrase.toLowerCase()),
  );
}

/**
 * Checks whether a text string contains at least one required safe-uncertainty phrase.
 * Used for verdicts with gated urgency labels.
 */
export function containsSafeUncertaintyPhrase(text: string): boolean {
  const lower = text.toLowerCase();
  return REQUIRED_SAFE_UNCERTAINTY_PHRASES.some((phrase) =>
    lower.includes(phrase.toLowerCase()),
  );
}
