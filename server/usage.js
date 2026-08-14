import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Usage metering hook. Every pipeline run is one billable event; this is the
// shape a usage-based billing provider (Flexprice et al.) would consume.
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data');
const LOG = path.join(DIR, 'usage-log.jsonl');

let counter = 0;

// Rehydrate from the log so the meter survives a restart — a usage counter
// that resets on every reload is not a billing story.
const memory = (() => {
  try {
    return fs
      .readFileSync(LOG, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l));
  } catch {
    return [];
  }
})();

export function recordUsage(fields) {
  counter += 1;
  const event = {
    event_id: `evt_${Date.now().toString(36)}_${counter}`,
    event_name: 'sentinel.case_check',
    quantity: 1,
    timestamp: new Date().toISOString(),
    ...fields,
  };
  memory.push(event);
  try {
    fs.mkdirSync(DIR, { recursive: true });
    fs.appendFileSync(LOG, `${JSON.stringify(event)}\n`);
  } catch {
    // Metering must never break a run.
  }
  return event;
}

export function usageSummary() {
  return {
    total_events: memory.length,
    events: memory.slice(-25).reverse(),
    by_trigger: memory.reduce((acc, e) => ({ ...acc, [e.trigger]: (acc[e.trigger] || 0) + 1 }), {}),
  };
}
