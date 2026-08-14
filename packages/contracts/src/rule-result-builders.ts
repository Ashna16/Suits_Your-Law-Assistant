import { randomUUID } from 'node:crypto';
import type { VerdictOutcome, UrgencyLabel, FallbackStatus } from './verdict.js';
import type { CaseType } from './case.js';
import {
  DeterministicRuleResultSchema,
  type DeterministicRuleResult,
  type RuleFamily,
  type EvidencePosture,
  type RiskLevel,
  type SourceReference,
  type MissingFieldEntry,
  type AuditTrace,
  type RuleContractError,
} from './deterministic-rule.js';

// ---------------------------------------------------------------------------
// Builder input types
// ---------------------------------------------------------------------------

export interface RuleResultInput {
  ruleFamily: RuleFamily;
  ruleVersion: string;
  caseType: CaseType;
  outcome: VerdictOutcome;
  evidencePosture: EvidencePosture;
  riskLevel: RiskLevel;
  urgency: UrgencyLabel;
  urgencyRationale: string | null;
  fallbackStatus: FallbackStatus;
  fallbackReason: string | null;
  sourceReferences: SourceReference[];
  requiredFieldsChecked: string[];
  missingFields: MissingFieldEntry[];
  summary: string;
  decisionPath: string[];
  normalizedInputSummary: Record<string, unknown>;
  executionDurationMs: number;
  correlationId?: string;
}

// ---------------------------------------------------------------------------
// Result builders
// ---------------------------------------------------------------------------

/**
 * Builds a validated deterministic rule result.
 * Throws a typed RuleContractError-shaped error if validation fails.
 */
export function buildRuleResult(input: RuleResultInput): DeterministicRuleResult {
  const now = new Date().toISOString();
  const auditTrace: AuditTrace = {
    ruleFamily: input.ruleFamily,
    ruleVersion: input.ruleVersion,
    normalizedInputSummary: input.normalizedInputSummary,
    sourceSnapshotIds: input.sourceReferences.map((s) => s.sourceSnapshotId),
    missingFields: input.missingFields,
    decisionPath: input.decisionPath,
    outcome: input.outcome,
    executionDurationMs: input.executionDurationMs,
  };

  const result = {
    ruleFamily: input.ruleFamily,
    ruleVersion: input.ruleVersion,
    caseType: input.caseType,
    outcome: input.outcome,
    evidencePosture: input.evidencePosture,
    riskLevel: input.riskLevel,
    urgency: input.urgency,
    urgencyRationale: input.urgencyRationale,
    fallbackStatus: input.fallbackStatus,
    fallbackReason: input.fallbackReason,
    sourceReferences: input.sourceReferences,
    requiredFieldsChecked: input.requiredFieldsChecked,
    missingFields: input.missingFields,
    summary: input.summary,
    auditTrace,
    evaluatedAt: now,
    correlationId: input.correlationId ?? randomUUID(),
  };

  return DeterministicRuleResultSchema.parse(result);
}

/**
 * Builds a verified rule result — enforces at least one source reference.
 */
export function buildVerifiedResult(
  input: Omit<RuleResultInput, 'evidencePosture'> & {
    sourceReferences: [SourceReference, ...SourceReference[]];
  },
): DeterministicRuleResult {
  if (input.sourceReferences.length === 0) {
    const err: RuleContractError = {
      errorCode: 'missing_source_reference',
      message: 'Verified results require at least one source reference',
      ruleFamily: input.ruleFamily,
    };
    throw new RuleResultValidationError(err);
  }
  return buildRuleResult({ ...input, evidencePosture: 'verified' });
}

/**
 * Builds an insufficient-evidence result with missing field details.
 */
export function buildInsufficientEvidenceResult(
  input: Omit<RuleResultInput, 'outcome' | 'evidencePosture'> & {
    evidencePosture: Exclude<EvidencePosture, 'verified'>;
    missingFields: [MissingFieldEntry, ...MissingFieldEntry[]];
  },
): DeterministicRuleResult {
  return buildRuleResult({
    ...input,
    outcome: 'not_enough_verified_information',
  });
}

/**
 * Builds a fallback result when a provider is unavailable or errored.
 */
export function buildFallbackResult(
  input: Omit<RuleResultInput, 'outcome' | 'fallbackStatus'> & {
    fallbackStatus: Exclude<FallbackStatus, 'none'>;
    fallbackReason: string;
  },
): DeterministicRuleResult {
  return buildRuleResult({
    ...input,
    outcome: 'fallback',
  });
}

// ---------------------------------------------------------------------------
// Custom error class for contract violations
// ---------------------------------------------------------------------------

export class RuleResultValidationError extends Error {
  public readonly contractError: RuleContractError;

  constructor(contractError: RuleContractError) {
    super(`[${contractError.errorCode}] ${contractError.message}`);
    this.name = 'RuleResultValidationError';
    this.contractError = contractError;
  }
}
