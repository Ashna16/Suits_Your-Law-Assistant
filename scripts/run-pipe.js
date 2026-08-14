// Executes sentinel.pipe against the RocketRide engine and prints the verdict.
// Usage: node --env-file=.env scripts/run-pipe.js "your claim here"
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RocketRideClient } from 'rocketride';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const claim = process.argv[2] || 'Draw #372 came in at CRS 481 for CEC — cut-off is falling. Case id ca-ee-001.';

const pipeline = JSON.parse(fs.readFileSync(path.join(ROOT, 'sentinel.pipe'), 'utf8'));

const client = new RocketRideClient({
  auth: process.env.ROCKETRIDE_APIKEY,
  uri: process.env.ROCKETRIDE_URI || 'https://api.rocketride.ai',
});

const log = (...a) => console.log('[run-pipe]', ...a);

try {
  log('connecting to', process.env.ROCKETRIDE_URI || 'https://api.rocketride.ai');
  await client.connect();
  log('connected');

  const started = await client.use({ pipeline });
  const token = started?.token ?? started;
  log('pipeline started, token:', token);

  log('asking:', claim);
  const answer = await client.chat({ token, question: claim });
  console.log('\n--- ANSWER ---');
  console.log(typeof answer === 'string' ? answer : JSON.stringify(answer, null, 2));
} catch (err) {
  console.error('[run-pipe] FAILED:', err?.message || err);
  if (err?.stack) console.error(String(err.stack).split('\n').slice(1, 4).join('\n'));
  process.exitCode = 1;
} finally {
  try {
    await client.disconnect();
  } catch {
    /* ignore */
  }
}
