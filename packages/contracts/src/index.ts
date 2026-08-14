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

// Source registry
export {
  Jurisdiction,
  SourceFamily,
  PolicyCategory,
  SourceStatus,
  OfficialSourceEntrySchema,
  SourceVersionStatus,
  SourceVersionMetadataSchema,
  OfficialSourceRegistrySchema,
  validateRegistry,
  findSource,
  isActiveSource,
  getSourceVersionErrors,
  validateSourceForGrounding,
} from './source.js';

export type {
  OfficialSourceEntry,
  SourceVersionMetadata,
  OfficialSourceRegistry,
} from './source.js';

// Citation references
export {
  CitationReferenceSchema,
  GroundedFactualClaimSchema,
  validateCitationReference,
  getCitationErrors,
} from './citation.js';

export type {
  CitationReference,
  GroundedFactualClaim,
} from './citation.js';
