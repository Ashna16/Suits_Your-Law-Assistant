import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  OfficialSourceEntrySchema,
  OfficialSourceRegistrySchema,
  SourceVersionMetadataSchema,
  validateRegistry,
  findSource,
  isActiveSource,
  getSourceVersionErrors,
  validateSourceForGrounding,
} from '../../packages/contracts/src/source.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixturesDir = resolve(__dirname, '../fixtures/sources');
const configDir = resolve(__dirname, '../../config');

function loadFixture(name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(resolve(fixturesDir, `${name}.json`), 'utf8'));
}

function loadRegistry(): unknown {
  return JSON.parse(readFileSync(resolve(configDir, 'official-sources.json'), 'utf8'));
}

// ---------------------------------------------------------------------------
// Registry validation
// ---------------------------------------------------------------------------

describe('Official Source Registry — schema validation', () => {
  it('official-sources.json passes registry schema validation', () => {
    const data = loadRegistry();
    const result = OfficialSourceRegistrySchema.safeParse(data);
    expect(result.success, `Errors: ${JSON.stringify(result.error?.issues)}`).toBe(true);
  });

  it('registry contains Canadian and U.S. sources', () => {
    const registry = validateRegistry(loadRegistry());
    const jurisdictions = new Set(registry.sources.map((s) => s.jurisdiction));
    expect(jurisdictions.has('CA')).toBe(true);
    expect(jurisdictions.has('US')).toBe(true);
  });

  it('registry contains all required source families', () => {
    const registry = validateRegistry(loadRegistry());
    const families = new Set(registry.sources.map((s) => s.sourceFamily));
    expect(families.has('visa_bulletin')).toBe(true);
    expect(families.has('chart_use_guidance')).toBe(true);
    expect(families.has('express_entry_rounds')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Source entry validation
// ---------------------------------------------------------------------------

describe('OfficialSourceEntry — valid entries', () => {
  const fixtures = ['dos-visa-bulletin', 'uscis-chart-use', 'canada-express-entry-rounds', 'suspended-source'];

  for (const name of fixtures) {
    it(`fixture "${name}" entry passes schema validation`, () => {
      const data = loadFixture(name);
      const result = OfficialSourceEntrySchema.safeParse(data.entry);
      expect(result.success, `Errors: ${JSON.stringify(result.error?.issues)}`).toBe(true);
    });
  }
});

describe('OfficialSourceEntry — invalid entries', () => {
  it('rejects entry with missing sourceId', () => {
    const data = loadFixture('dos-visa-bulletin');
    const invalid = { ...data.entry, sourceId: '' };
    expect(OfficialSourceEntrySchema.safeParse(invalid).success).toBe(false);
  });

  it('rejects entry with invalid jurisdiction', () => {
    const data = loadFixture('dos-visa-bulletin');
    const invalid = { ...data.entry, jurisdiction: 'UK' };
    expect(OfficialSourceEntrySchema.safeParse(invalid).success).toBe(false);
  });

  it('rejects entry with invalid source family', () => {
    const data = loadFixture('dos-visa-bulletin');
    const invalid = { ...data.entry, sourceFamily: 'blog_post' };
    expect(OfficialSourceEntrySchema.safeParse(invalid).success).toBe(false);
  });

  it('rejects entry with missing canonical URL', () => {
    const data = loadFixture('dos-visa-bulletin');
    const invalid = { ...data.entry, canonicalUrl: 'not-a-url' };
    expect(OfficialSourceEntrySchema.safeParse(invalid).success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Source version metadata validation
// ---------------------------------------------------------------------------

describe('SourceVersionMetadata — valid versions', () => {
  it('current version passes validation', () => {
    const data = loadFixture('dos-visa-bulletin');
    const result = SourceVersionMetadataSchema.safeParse(data.currentVersion);
    expect(result.success, `Errors: ${JSON.stringify(result.error?.issues)}`).toBe(true);
  });

  it('historical version passes validation', () => {
    const data = loadFixture('dos-visa-bulletin');
    const result = SourceVersionMetadataSchema.safeParse(data.historicalVersion);
    expect(result.success).toBe(true);
  });

  it('version without publication date passes (nullable)', () => {
    const data = loadFixture('canada-express-entry-rounds');
    const version = data.currentVersion as Record<string, unknown>;
    // effectiveDate is already null in this fixture
    expect(SourceVersionMetadataSchema.safeParse(version).success).toBe(true);
  });
});

describe('SourceVersionMetadata — invalid versions', () => {
  it('rejects version with missing sourceHash', () => {
    const data = loadFixture('dos-visa-bulletin');
    const invalid = { ...data.currentVersion as Record<string, unknown>, sourceHash: '' };
    expect(SourceVersionMetadataSchema.safeParse(invalid).success).toBe(false);
  });

  it('rejects version with missing retrievedAt', () => {
    const data = loadFixture('dos-visa-bulletin');
    const { retrievedAt: _, ...invalid } = data.currentVersion as Record<string, unknown>;
    expect(SourceVersionMetadataSchema.safeParse(invalid).success).toBe(false);
  });

  it('getSourceVersionErrors returns errors for invalid version', () => {
    const errors = getSourceVersionErrors({ sourceId: 'test' });
    expect(errors.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Registry lookup and validation helpers
// ---------------------------------------------------------------------------

describe('Registry helpers', () => {
  it('findSource returns entry for known sourceId', () => {
    const registry = validateRegistry(loadRegistry());
    const source = findSource(registry, 'dos-visa-bulletin');
    expect(source).not.toBeNull();
    expect(source!.authorityName).toContain('Department of State');
  });

  it('findSource returns null for unknown sourceId', () => {
    const registry = validateRegistry(loadRegistry());
    expect(findSource(registry, 'reddit-immigration-forum')).toBeNull();
  });

  it('isActiveSource returns true for active source', () => {
    const registry = validateRegistry(loadRegistry());
    expect(isActiveSource(registry, 'dos-visa-bulletin')).toBe(true);
  });

  it('isActiveSource returns false for unknown source', () => {
    const registry = validateRegistry(loadRegistry());
    expect(isActiveSource(registry, 'unknown-source')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Suspended source handling
// ---------------------------------------------------------------------------

describe('Suspended source handling', () => {
  it('suspended source entry has suspendedAt and suspensionReason', () => {
    const data = loadFixture('suspended-source');
    const result = OfficialSourceEntrySchema.safeParse(data.entry);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.status).toBe('suspended');
      expect(result.data.suspendedAt).not.toBeNull();
      expect(result.data.suspensionReason).not.toBeNull();
    }
  });

  it('validateSourceForGrounding rejects suspended source', () => {
    // Build a registry that includes the suspended source
    const suspendedData = loadFixture('suspended-source');
    const registry = validateRegistry({
      registryVersion: '1.0.0',
      updatedAt: '2026-08-14T00:00:00Z',
      sources: [suspendedData.entry],
    });
    const result = validateSourceForGrounding(registry, 'uscis-processing-times-legacy');
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.status).toBe('suspended');
      expect(result.reason).toContain('suspended');
    }
  });

  it('validateSourceForGrounding rejects unknown source', () => {
    const registry = validateRegistry(loadRegistry());
    const result = validateSourceForGrounding(registry, 'twitter-immigration-news');
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.status).toBe('unknown');
    }
  });

  it('validateSourceForGrounding accepts active source', () => {
    const registry = validateRegistry(loadRegistry());
    const result = validateSourceForGrounding(registry, 'dos-visa-bulletin');
    expect(result.valid).toBe(true);
  });

  it('validateSourceForGrounding rejects review_required source', () => {
    const reviewEntry = {
      ...loadFixture('dos-visa-bulletin').entry as Record<string, unknown>,
      sourceId: 'review-test',
      status: 'review_required',
    };
    const registry = validateRegistry({
      registryVersion: '1.0.0',
      updatedAt: '2026-08-14T00:00:00Z',
      sources: [reviewEntry],
    });
    const result = validateSourceForGrounding(registry, 'review-test');
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.status).toBe('review_required');
    }
  });
});
