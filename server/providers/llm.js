// LLM adapter. Returns parsed JSON matching the verdict schema.
// Same contract as search.js: present key wins, explicit LLM_PROVIDER overrides,
// failures degrade to a deterministic local reasoner rather than crashing.

export function activeLlmProvider() {
  const forced = (process.env.LLM_PROVIDER || '').trim().toLowerCase();
  if (forced) return forced;
  if (process.env.ANTHROPIC_API_KEY) return 'anthropic';
  if (process.env.OPENAI_API_KEY) return 'openai';
  if (process.env.GEMINI_API_KEY) return 'gemini';
  return 'mock';
}

const withTimeout = (ms) => AbortSignal.timeout(ms);

// Tolerant JSON extraction — models sometimes fence or preamble.
export function extractJson(text) {
  if (!text) throw new Error('empty model response');
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('no JSON object in model response');
  return JSON.parse(candidate.slice(start, end + 1));
}

async function anthropic(system, user) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || 'claude-opus-5',
      max_tokens: 1600,
      system,
      messages: [{ role: 'user', content: user }],
    }),
    signal: withTimeout(60000),
  });
  if (!r.ok) throw new Error(`anthropic ${r.status}: ${await r.text()}`);
  const j = await r.json();
  return j.content?.map((b) => b.text || '').join('') || '';
}

async function openai(system, user) {
  const r = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || 'gpt-4o',
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
    signal: withTimeout(60000),
  });
  if (!r.ok) throw new Error(`openai ${r.status}: ${await r.text()}`);
  const j = await r.json();
  return j.choices?.[0]?.message?.content || '';
}

async function gemini(system, user) {
  const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
      signal: withTimeout(60000),
    },
  );
  if (!r.ok) throw new Error(`gemini ${r.status}: ${await r.text()}`);
  const j = await r.json();
  return j.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
}

export async function llmJson({ system, user }) {
  const provider = activeLlmProvider();
  const fns = { anthropic, openai, gemini };
  const started = Date.now();
  if (provider === 'mock' || !fns[provider]) {
    return { provider: 'mock', degraded: provider !== 'mock', json: null, ms: Date.now() - started };
  }
  try {
    const text = await fns[provider](system, user);
    return { provider, degraded: false, json: extractJson(text), raw: text, ms: Date.now() - started };
  } catch (err) {
    return {
      provider,
      degraded: true,
      error: String(err.message || err),
      json: null,
      ms: Date.now() - started,
    };
  }
}
