import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

// Serves the living spec (docs/forge/sentinel.spec.yaml) so the guardrails the
// system claims can be read out of the same file the implementation is checked
// against, rather than retyped into the UI.
const FILE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'docs',
  'forge',
  'sentinel.spec.yaml',
);

const PIPE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'sentinel.pipe');

/**
 * Reads the RocketRide pipeline definition off disk so the UI renders the real
 * graph rather than a picture of one. If sentinel.pipe changes, the panel
 * changes — the file is the source of truth for what is displayed.
 */
export function readPipeline() {
  try {
    const doc = JSON.parse(fs.readFileSync(PIPE, 'utf8'));
    const components = doc.components || [];
    const byClass = (t) => components.filter((c) => c.provider.startsWith(t));
    return {
      ok: true,
      engine: 'rocketride',
      file: 'sentinel.pipe',
      project_id: doc.project_id,
      version: doc.version,
      component_count: components.length,
      source: components.find((c) => c.config?.mode === 'Source')?.id ?? null,
      model: byClass('llm')[0]?.provider ?? null,
      tools: components.filter((c) => c.provider.startsWith('tool_')).map((c) => ({
        id: c.id,
        provider: c.provider,
        name: c.name ?? c.provider,
      })),
      components: components.map((c) => ({
        id: c.id,
        provider: c.provider,
        name: c.name ?? c.provider,
        description: c.description ?? null,
        inputs: (c.input || []).map((i) => i.from),
        control: (c.control || []).map((i) => ({ from: i.from, classType: i.classType })),
      })),
    };
  } catch (err) {
    return { ok: false, error: String(err.message || err), components: [] };
  }
}

export function readSpec() {
  try {
    const doc = YAML.parse(fs.readFileSync(FILE, 'utf8'));
    return {
      ok: true,
      name: doc.name,
      title: doc.title,
      intent: doc.intent,
      guardrails: (doc.guardrails || []).map((g) => ({
        id: g.id,
        rule: g.rule,
        enforced_by: g.enforced_by,
      })),
      capabilities: (doc.capabilities || []).map((c) => c.id),
      acceptance: doc.acceptance || [],
    };
  } catch (err) {
    return { ok: false, error: String(err.message || err), guardrails: [], acceptance: [] };
  }
}
