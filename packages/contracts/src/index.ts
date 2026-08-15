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

// Case field contracts
export {
  CaseType,
  UsEbCategory,
  ChargeabilityCountry,
  ChartUseContext,
  CaseStatus,
  ExpressEntryProgramme,
  DrawType,
  CategoryEligibility,
  ProfileStatus,
  IDENTITY_SENSITIVE_FIELDS,
  IdentityFieldsSchema,
  UsEmploymentBasedCaseSchema,
  CaExpressEntryCaseSchema,
  CaseProfileSchema,
  RawCaseRecordSchema,
  US_EB_REQUIRED_MATCH_FIELDS,
  CA_EE_REQUIRED_MATCH_FIELDS,
  ValidationStatus,
  validateUsEbCase,
  validateCaEeCase,
  validateCaseProfile,
  getUsEbProjectionFields,
  getCaEeProjectionFields,
} from './case.js';

export type {
  IdentitySensitiveField,
  IdentityFields,
  UsEmploymentBasedCase,
  CaExpressEntryCase,
  CaseProfile,
  RawCaseRecord,
  CaseValidationResult,
} from './case.js';

// Privacy projection
export {
  RedactedProjectionSchema,
  getProjectionAllowlist,
  isIdentitySensitiveField,
  detectIdentityFields,
  detectIdentityInFreeText,
  buildRedactedProjection,
  buildRedactedProjectionFromRecord,
  validateProjection,
} from './privacy-projection.js';

export type {
  RedactedProjection,
  ProjectionValidationResult,
} from './privacy-projection.js';

// Retention policies
export {
  ArtifactClass,
  ARTIFACT_CLASSES,
  DeletionMode,
  RetentionPolicyEntrySchema,
  RetentionPolicyMatrixSchema,
  RedactionAuditRecordSchema,
  validateRetentionPolicies,
  findRetentionPolicy,
  findMissingRetentionClasses,
  isExpiryBlockedByLegalHold,
} from './retention.js';

export type {
  RetentionPolicyEntry,
  RetentionPolicyMatrix,
  RedactionAuditRecord,
} from './retention.js';

// Provider boundary
export {
  ProviderMode,
  ProviderBoundaryPolicySchema,
  validateProviderBoundaryPolicy,
  validateProviderPayload,
  requiresFallback,
} from './provider-boundary.js';

export type {
  ProviderBoundaryPolicy,
  ProviderBoundaryValidationResult,
} from './provider-boundary.js';

// Deterministic rule contracts
export {
  RuleFamily,
  EvidencePosture,
  MissingFieldReason,
  MissingFieldEntrySchema,
  RiskLevel,
  SourceReferenceSchema,
  AuditTraceSchema,
  DeterministicRuleResultSchema,
  RuleContractErrorSchema,
  validateRuleResult,
  isValidRuleResult,
  getRuleResultErrors,
  validateAuditTrace,
  validateSourceReference,
  detectIdentityFieldsInTrace,
} from './deterministic-rule.js';

export type {
  MissingFieldEntry,
  SourceReference,
  AuditTrace,
  DeterministicRuleResult,
  RuleContractError,
} from './deterministic-rule.js';

// Rule result builders
export {
  buildRuleResult,
  buildVerifiedResult,
  buildInsufficientEvidenceResult,
  buildFallbackResult,
  RuleResultValidationError,
} from './rule-result-builders.js';

export type {
  RuleResultInput,
} from './rule-result-builders.js';
