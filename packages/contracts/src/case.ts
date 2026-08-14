import { z } from 'zod';

// ---------------------------------------------------------------------------
// Case Type — the two supported immigration categories for initial release
// ---------------------------------------------------------------------------

export const CaseType = z.enum(['us_employment_based', 'ca_express_entry']);
export type CaseType = z.infer<typeof CaseType>;

// ---------------------------------------------------------------------------
// U.S. Employment-Based Preference Categories
// ---------------------------------------------------------------------------

export const UsEbCategory = z.enum([
  'EB-1',
  'EB-2',
  'EB-3',
  'EB-4',
  'EB-5',
]);
export type UsEbCategory = z.infer<typeof UsEbCategory>;

// ---------------------------------------------------------------------------
// Country of Chargeability — ISO 3166-1 alpha-2 with special designations
// ---------------------------------------------------------------------------

export const ChargeabilityCountry = z.enum([
  'ALL_OTHER',
  'CHINA_MAINLAND',
  'INDIA',
  'MEXICO',
  'PHILIPPINES',
  'CENTRAL_AMERICA',
  'EL_SALVADOR',
  'GUATEMALA',
  'HONDURAS',
]);
export type ChargeabilityCountry = z.infer<typeof ChargeabilityCountry>;

// ---------------------------------------------------------------------------
// Chart Use Context — which Visa Bulletin chart applies
// ---------------------------------------------------------------------------

export const ChartUseContext = z.enum([
  'final_action_dates',
  'dates_for_filing',
]);
export type ChartUseContext = z.infer<typeof ChartUseContext>;

// ---------------------------------------------------------------------------
// Case Status — where a case stands in processing
// ---------------------------------------------------------------------------

export const CaseStatus = z.enum([
  'pending',
  'approved',
  'denied',
  'withdrawn',
  'rfe_issued',
]);
export type CaseStatus = z.infer<typeof CaseStatus>;

// ---------------------------------------------------------------------------
// Canadian Express Entry Programme
// ---------------------------------------------------------------------------

export const ExpressEntryProgramme = z.enum([
  'federal_skilled_worker',
  'federal_skilled_trades',
  'canadian_experience_class',
]);
export type ExpressEntryProgramme = z.infer<typeof ExpressEntryProgramme>;

// ---------------------------------------------------------------------------
// Express Entry Draw Type
// ---------------------------------------------------------------------------

export const DrawType = z.enum([
  'general',
  'category_based',
  'programme_specific',
]);
export type DrawType = z.infer<typeof DrawType>;

// ---------------------------------------------------------------------------
// Express Entry Category Eligibility
// ---------------------------------------------------------------------------

export const CategoryEligibility = z.enum([
  'healthcare',
  'stem',
  'trade',
  'transport',
  'agriculture_agri_food',
  'french_language',
  'none',
]);
export type CategoryEligibility = z.infer<typeof CategoryEligibility>;

// ---------------------------------------------------------------------------
// Express Entry Profile Status
// ---------------------------------------------------------------------------

export const ProfileStatus = z.enum([
  'active',
  'expired',
  'invited',
  'withdrawn',
]);
export type ProfileStatus = z.infer<typeof ProfileStatus>;

// ---------------------------------------------------------------------------
// Identity-Sensitive Fields — must NEVER enter provider-bound projections
// ---------------------------------------------------------------------------

export const IDENTITY_SENSITIVE_FIELDS = [
  'applicantName',
  'employer',
  'role',
  'receiptNumber',
  'passportNumber',
  'aNumber',
  'socialSecurityNumber',
  'dateOfBirth',
  'email',
  'phone',
  'address',
  'alienRegistrationNumber',
] as const;

export type IdentitySensitiveField = typeof IDENTITY_SENSITIVE_FIELDS[number];

// ---------------------------------------------------------------------------
// Identity Fields Schema — raw case data that includes sensitive info
// ---------------------------------------------------------------------------

export const IdentityFieldsSchema = z.object({
  applicantName: z.string().nullable().optional(),
  employer: z.string().nullable().optional(),
  role: z.string().nullable().optional(),
  receiptNumber: z.string().nullable().optional(),
  passportNumber: z.string().nullable().optional(),
  aNumber: z.string().nullable().optional(),
  socialSecurityNumber: z.string().nullable().optional(),
  dateOfBirth: z.string().datetime().nullable().optional(),
  email: z.string().email().nullable().optional(),
  phone: z.string().nullable().optional(),
  address: z.string().nullable().optional(),
  alienRegistrationNumber: z.string().nullable().optional(),
});
export type IdentityFields = z.infer<typeof IdentityFieldsSchema>;

// ---------------------------------------------------------------------------
// U.S. Employment-Based Case Profile — match-relevant fields
// ---------------------------------------------------------------------------

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const UsEmploymentBasedCaseSchema = z.object({
  caseType: z.literal('us_employment_based'),
  preferenceCategory: UsEbCategory,
  chargeabilityCountry: ChargeabilityCountry,
  priorityDate: z.string().regex(ISO_DATE_REGEX, 'Priority date must be YYYY-MM-DD format'),
  caseStatus: CaseStatus,
  chartUseContext: ChartUseContext.nullable(),
  // Optional match-relevant fields
  filingDate: z.string().regex(ISO_DATE_REGEX, 'Filing date must be YYYY-MM-DD format').nullable().optional(),
  i140ApprovalDate: z.string().regex(ISO_DATE_REGEX, 'I-140 approval date must be YYYY-MM-DD format').nullable().optional(),
  concurrentFiling: z.boolean().optional(),
  notes: z.string().nullable().optional(),
});
export type UsEmploymentBasedCase = z.infer<typeof UsEmploymentBasedCaseSchema>;

// ---------------------------------------------------------------------------
// Canadian Express Entry Case Profile — match-relevant fields
// ---------------------------------------------------------------------------

export const CaExpressEntryCaseSchema = z.object({
  caseType: z.literal('ca_express_entry'),
  programme: ExpressEntryProgramme,
  crsScore: z.number().int().min(0).max(1200),
  categoryEligibility: z.array(CategoryEligibility),
  drawType: DrawType.nullable(),
  profileStatus: ProfileStatus,
  profileSubmittedAt: z.string().datetime().nullable(),
  // Tie-break timestamp — used when CRS scores are equal
  tieBreakTimestamp: z.string().datetime().nullable().optional(),
  notes: z.string().nullable().optional(),
});
export type CaExpressEntryCase = z.infer<typeof CaExpressEntryCaseSchema>;

// ---------------------------------------------------------------------------
// Discriminated Case Profile Union
// ---------------------------------------------------------------------------

export const CaseProfileSchema = z.discriminatedUnion('caseType', [
  UsEmploymentBasedCaseSchema,
  CaExpressEntryCaseSchema,
]);
export type CaseProfile = z.infer<typeof CaseProfileSchema>;

// ---------------------------------------------------------------------------
// Full Raw Case Record — includes identity fields (server-side only)
// ---------------------------------------------------------------------------

export const RawCaseRecordSchema = z.object({
  caseId: z.string().min(1),
  profile: CaseProfileSchema,
  identityFields: IdentityFieldsSchema.optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type RawCaseRecord = z.infer<typeof RawCaseRecordSchema>;

// ---------------------------------------------------------------------------
// US EB Required Matching Fields
// ---------------------------------------------------------------------------

export const US_EB_REQUIRED_MATCH_FIELDS = [
  'preferenceCategory',
  'chargeabilityCountry',
  'priorityDate',
  'caseStatus',
] as const;

// ---------------------------------------------------------------------------
// CA Express Entry Required Matching Fields
// ---------------------------------------------------------------------------

export const CA_EE_REQUIRED_MATCH_FIELDS = [
  'programme',
  'crsScore',
  'profileStatus',
] as const;

// ---------------------------------------------------------------------------
// Validation Result — outcome of case validation
// ---------------------------------------------------------------------------

export const ValidationStatus = z.enum(['valid', 'missing_required_fields', 'invalid_fields']);
export type ValidationStatus = z.infer<typeof ValidationStatus>;

export interface CaseValidationResult {
  caseType: CaseType;
  validationStatus: ValidationStatus;
  missingRequiredFields: string[];
  invalidFields: Array<{ field: string; reason: string }>;
  matchReady: boolean;
  projectionAllowedFields: string[];
  safeFailureReason: string | null;
}

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

/**
 * Validates a U.S. employment-based case profile for match readiness.
 */
export function validateUsEbCase(data: Record<string, unknown>): CaseValidationResult {
  const missing: string[] = [];
  const invalid: Array<{ field: string; reason: string }> = [];

  for (const field of US_EB_REQUIRED_MATCH_FIELDS) {
    if (data[field] === undefined || data[field] === null || data[field] === '') {
      missing.push(field);
    }
  }

  // Validate priority date format if present
  if (data.priorityDate && typeof data.priorityDate === 'string') {
    if (!ISO_DATE_REGEX.test(data.priorityDate)) {
      invalid.push({ field: 'priorityDate', reason: 'Must be YYYY-MM-DD format' });
    }
  }

  // Validate preference category if present
  if (data.preferenceCategory && !UsEbCategory.safeParse(data.preferenceCategory).success) {
    invalid.push({ field: 'preferenceCategory', reason: 'Must be a valid EB category (EB-1 through EB-5)' });
  }

  // Validate chargeability country if present
  if (data.chargeabilityCountry && !ChargeabilityCountry.safeParse(data.chargeabilityCountry).success) {
    invalid.push({ field: 'chargeabilityCountry', reason: 'Must be a supported chargeability country' });
  }

  const hasErrors = missing.length > 0 || invalid.length > 0;

  return {
    caseType: 'us_employment_based',
    validationStatus: missing.length > 0 ? 'missing_required_fields' : invalid.length > 0 ? 'invalid_fields' : 'valid',
    missingRequiredFields: missing,
    invalidFields: invalid,
    matchReady: !hasErrors,
    projectionAllowedFields: getUsEbProjectionFields(),
    safeFailureReason: hasErrors
      ? `Cannot proceed to bulletin matching: ${[...missing.map(f => `${f} is required`), ...invalid.map(f => `${f.field}: ${f.reason}`)].join('; ')}`
      : null,
  };
}

/**
 * Validates a Canadian Express Entry case profile for match readiness.
 */
export function validateCaEeCase(data: Record<string, unknown>): CaseValidationResult {
  const missing: string[] = [];
  const invalid: Array<{ field: string; reason: string }> = [];

  for (const field of CA_EE_REQUIRED_MATCH_FIELDS) {
    if (data[field] === undefined || data[field] === null || data[field] === '') {
      missing.push(field);
    }
  }

  // Validate CRS score bounds if present
  if (data.crsScore !== undefined && data.crsScore !== null) {
    const score = Number(data.crsScore);
    if (!Number.isInteger(score) || score < 0 || score > 1200) {
      invalid.push({ field: 'crsScore', reason: 'Must be an integer between 0 and 1200' });
    }
  }

  // Validate programme if present
  if (data.programme && !ExpressEntryProgramme.safeParse(data.programme).success) {
    invalid.push({ field: 'programme', reason: 'Must be a valid Express Entry programme' });
  }

  // Category eligibility required for category-based draws
  if (data.drawType === 'category_based') {
    const eligibility = data.categoryEligibility;
    if (!Array.isArray(eligibility) || eligibility.length === 0 || (eligibility.length === 1 && eligibility[0] === 'none')) {
      missing.push('categoryEligibility');
    }
  }

  const hasErrors = missing.length > 0 || invalid.length > 0;

  return {
    caseType: 'ca_express_entry',
    validationStatus: missing.length > 0 ? 'missing_required_fields' : invalid.length > 0 ? 'invalid_fields' : 'valid',
    missingRequiredFields: missing,
    invalidFields: invalid,
    matchReady: !hasErrors,
    projectionAllowedFields: getCaEeProjectionFields(),
    safeFailureReason: hasErrors
      ? `Cannot proceed to draw matching: ${[...missing.map(f => `${f} is required`), ...invalid.map(f => `${f.field}: ${f.reason}`)].join('; ')}`
      : null,
  };
}

/**
 * Validates any case profile based on its caseType.
 */
export function validateCaseProfile(data: Record<string, unknown>): CaseValidationResult {
  if (data.caseType === 'us_employment_based') {
    return validateUsEbCase(data);
  }
  if (data.caseType === 'ca_express_entry') {
    return validateCaEeCase(data);
  }
  return {
    caseType: data.caseType as CaseType,
    validationStatus: 'invalid_fields',
    missingRequiredFields: [],
    invalidFields: [{ field: 'caseType', reason: 'Must be us_employment_based or ca_express_entry' }],
    matchReady: false,
    projectionAllowedFields: [],
    safeFailureReason: 'Unsupported case type — cannot determine matching requirements',
  };
}

// ---------------------------------------------------------------------------
// Projection-allowed field lists (non-identity fields safe for providers)
// ---------------------------------------------------------------------------

export function getUsEbProjectionFields(): string[] {
  return [
    'caseType',
    'preferenceCategory',
    'chargeabilityCountry',
    'priorityDate',
    'caseStatus',
    'chartUseContext',
    'filingDate',
    'i140ApprovalDate',
    'concurrentFiling',
  ];
}

export function getCaEeProjectionFields(): string[] {
  return [
    'caseType',
    'programme',
    'crsScore',
    'categoryEligibility',
    'drawType',
    'profileStatus',
    'profileSubmittedAt',
    'tieBreakTimestamp',
  ];
}
