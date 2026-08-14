export {
  // Outcome
  VerdictOutcome,
  VERDICT_OUTCOMES,

  // Urgency
  UrgencyLabel,
  GATED_URGENCY_LABELS,

  // Fallback
  FallbackStatus,
  FallbackInfo,
  NoFallback,
  FallbackState,

  // Citation
  Citation,

  // Legal boundary
  PROHIBITED_DIRECTIVE_PHRASES,
  REQUIRED_SAFE_UNCERTAINTY_PHRASES,
  LegalBoundaryNotice,

  // Full verdict response
  VerdictResponseSchema,

  // Validation helpers
  validateVerdict,
  isValidVerdict,
  getVerdictValidationErrors,
  detectProhibitedPhrases,
  containsSafeUncertaintyPhrase,
} from './verdict.js';

export type {
  VerdictResponse,
} from './verdict.js';
