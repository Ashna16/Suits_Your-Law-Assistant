import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  validateRegistry,
  validateSourceForGrounding,
  findSource,
} from '../../packages/contracts/src/source.js';
import {
  CitationReferenceSchema,
  GroundedFactualClaimSchema,
} from '../../packages/contracts/src/citation.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const configDir = resolve(__dirname, '../../config');

function loadRegistry() {
  return validateRegistry(
    JSON.parse(readFileSync(resolve(configDir, 'official-sources.json'), 'utf8')),
  );
}

// ---------------------------------------------------------------------------
// Integration: citation-bearing claims must reference approved sources
// ---------------------------------------------------------------------------

describe('Integration — citation source boundary', () => {
  it('a citation referencing an approved active source passes validation', () => {
    const registry = loadRegistry();
    const citation = {
      sourceId: 'dos-visa-bulletin',
      sourceVersionRef: 'vb-2026-10',
      quotedText: 'EB-2 India final action date: 01-MAR-2015',
      passageRef: null,
      checkedAt: '2026-08-14T08:00:00Z',
    };

    // Citation schema passes
    expect(CitationReferenceSchema.safeParse(citation).success).toBe(true);
    // Source is approved for grounding
    expect(validateSourceForGrounding(registry, citation.sourceId).valid).toBe(true);
  });

  it('a citation referencing an unapproved source is rejected at the source boundary', () => {
    const registry = loadRegistry();
    const citation = {
      sourceId: 'reddit-immigration-tracker',
      sourceVersionRef: 'post-12345',
      quotedText: 'Someone said the cut-off dropped to 470',
      passageRef: null,
      checkedAt: '2026-08-14T08:00:00Z',
    };

    // Citation schema itself may pass (it only checks structure)
    const citationResult = CitationReferenceSchema.safeParse(citation);
    expect(citationResult.success).toBe(true);

    // But source validation rejects it
    const sourceResult = validateSourceForGrounding(registry, citation.sourceId);
    expect(sourceResult.valid).toBe(false);
    if (!sourceResult.valid) {
      expect(sourceResult.status).toBe('unknown');
    }
  });

  it('a grounded factual claim with valid citation and approved source passes both checks', () => {
    const registry = loadRegistry();
    const claim = {
      claimText: 'The October 2026 Visa Bulletin advances EB-2 India to 01-MAR-2015.',
      citation: {
        sourceId: 'dos-visa-bulletin',
        sourceVersionRef: 'vb-2026-10',
        quotedText: 'INDIA EB-2: 01MAR15',
        passageRef: null,
        checkedAt: '2026-08-14T08:30:00Z',
      },
      verified: true,
    };

    expect(GroundedFactualClaimSchema.safeParse(claim).success).toBe(true);
    expect(validateSourceForGrounding(registry, claim.citation.sourceId).valid).toBe(true);
  });

  it('a citation without quotedText or passageRef is rejected', () => {
    const citation = {
      sourceId: 'dos-visa-bulletin',
      sourceVersionRef: 'vb-2026-10',
      quotedText: null,
      passageRef: null,
      checkedAt: '2026-08-14T08:00:00Z',
    };

    expect(CitationReferenceSchema.safeParse(citation).success).toBe(false);
  });

  it('a citation with passageRef but no quotedText is accepted', () => {
    const citation = {
      sourceId: 'dos-visa-bulletin',
      sourceVersionRef: 'vb-2026-10',
      quotedText: null,
      passageRef: 'table-eb2-india-row-3',
      checkedAt: '2026-08-14T08:00:00Z',
    };

    expect(CitationReferenceSchema.safeParse(citation).success).toBe(true);
  });

  it('all registry sources survive JSON serialization round-trip', () => {
    const registry = loadRegistry();
    const serialized = JSON.stringify(registry);
    const deserialized = JSON.parse(serialized);
    const result = validateRegistry(deserialized);
    expect(result.sources.length).toBe(registry.sources.length);
  });

  it('a suspended source blocks new grounding but preserves audit trail', () => {
    const suspendedEntry = {
      sourceId: 'legacy-source',
      authorityName: 'USCIS Legacy',
      jurisdiction: 'US' as const,
      sourceFamily: 'uscis_processing' as const,
      canonicalUrl: 'https://example.gov/legacy',
      policyCategory: 'processing_times' as const,
      status: 'suspended' as const,
      description: 'Legacy source',
      addedAt: '2026-01-01T00:00:00Z',
      suspendedAt: '2026-07-01T00:00:00Z',
      suspensionReason: 'URL changed',
    };

    const registry = validateRegistry({
      registryVersion: '1.0.0',
      updatedAt: '2026-08-14T00:00:00Z',
      sources: [suspendedEntry],
    });

    // Cannot use for new grounding
    const grounding = validateSourceForGrounding(registry, 'legacy-source');
    expect(grounding.valid).toBe(false);

    // But source still exists in registry (audit trail preserved)
    const source = findSource(registry, 'legacy-source');
    expect(source).not.toBeNull();
    expect(source!.status).toBe('suspended');
  });
});
