// Live web search adapter. Whichever key is present gets used; explicit
// SEARCH_PROVIDER overrides. Every provider normalises to:
//   { title, url, snippet, published?, source }

const withTimeout = (ms) => AbortSignal.timeout(ms);

export function activeSearchProvider() {
  const forced = (process.env.SEARCH_PROVIDER || '').trim().toLowerCase();
  if (forced) return forced;
  if (process.env.LINKUP_API_KEY) return 'linkup';
  if (process.env.TAVILY_API_KEY) return 'tavily';
  if (process.env.BRAVE_API_KEY) return 'brave';
  if (process.env.SERPER_API_KEY) return 'serper';
  if (process.env.EXA_API_KEY) return 'exa';
  if (process.env.PERPLEXITY_API_KEY) return 'perplexity';
  return 'mock';
}

const hostOf = (u) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return 'unknown';
  }
};

// POST https://api.linkup.so/v1/search — Bearer auth, results are
// { name, url, content }. `depth: 'deep'` reads across sources; 'standard' is
// sub-second and enough for verifying a single claim.
async function linkup(query, n) {
  const r = await fetch('https://api.linkup.so/v1/search', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.LINKUP_API_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      q: query,
      depth: process.env.LINKUP_DEPTH || 'standard',
      outputType: 'searchResults',
    }),
    signal: withTimeout(30000),
  });
  if (!r.ok) throw new Error(`linkup ${r.status}: ${await r.text()}`);
  const j = await r.json();
  return (j.results || [])
    .filter((x) => x.url && (x.content || x.name))
    .slice(0, n)
    .map((x) => ({
      title: x.name,
      url: x.url,
      snippet: x.content || '',
      published: x.date || null,
      source: hostOf(x.url),
    }));
}

async function tavily(query, n) {
  const r = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      api_key: process.env.TAVILY_API_KEY,
      query,
      max_results: n,
      search_depth: 'advanced',
      include_answer: false,
    }),
    signal: withTimeout(20000),
  });
  if (!r.ok) throw new Error(`tavily ${r.status}: ${await r.text()}`);
  const j = await r.json();
  return (j.results || []).map((x) => ({
    title: x.title,
    url: x.url,
    snippet: x.content,
    published: x.published_date || null,
    source: hostOf(x.url),
  }));
}

async function brave(query, n) {
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${n}`;
  const r = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'X-Subscription-Token': process.env.BRAVE_API_KEY,
    },
    signal: withTimeout(20000),
  });
  if (!r.ok) throw new Error(`brave ${r.status}: ${await r.text()}`);
  const j = await r.json();
  return (j.web?.results || []).map((x) => ({
    title: x.title,
    url: x.url,
    snippet: x.description,
    published: x.age || null,
    source: hostOf(x.url),
  }));
}

async function serper(query, n) {
  const r = await fetch('https://google.serper.dev/search', {
    method: 'POST',
    headers: {
      'X-API-KEY': process.env.SERPER_API_KEY,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ q: query, num: n }),
    signal: withTimeout(20000),
  });
  if (!r.ok) throw new Error(`serper ${r.status}: ${await r.text()}`);
  const j = await r.json();
  return (j.organic || []).map((x) => ({
    title: x.title,
    url: x.link,
    snippet: x.snippet,
    published: x.date || null,
    source: hostOf(x.link),
  }));
}

async function exa(query, n) {
  const r = await fetch('https://api.exa.ai/search', {
    method: 'POST',
    headers: {
      'x-api-key': process.env.EXA_API_KEY,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      query,
      numResults: n,
      type: 'auto',
      contents: { text: { maxCharacters: 600 } },
    }),
    signal: withTimeout(20000),
  });
  if (!r.ok) throw new Error(`exa ${r.status}: ${await r.text()}`);
  const j = await r.json();
  return (j.results || []).map((x) => ({
    title: x.title,
    url: x.url,
    snippet: x.text || x.summary || '',
    published: x.publishedDate || null,
    source: hostOf(x.url),
  }));
}

async function perplexity(query, n) {
  const r = await fetch('https://api.perplexity.ai/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.PERPLEXITY_API_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: 'sonar',
      messages: [
        {
          role: 'user',
          content: `Find current official sources about: ${query}. Summarise the factual findings only.`,
        },
      ],
    }),
    signal: withTimeout(30000),
  });
  if (!r.ok) throw new Error(`perplexity ${r.status}: ${await r.text()}`);
  const j = await r.json();
  const text = j.choices?.[0]?.message?.content || '';
  const cites = j.citations || j.search_results?.map((s) => s.url) || [];
  if (!cites.length) {
    return [{ title: 'Perplexity synthesis', url: '', snippet: text, published: null, source: 'perplexity.ai' }];
  }
  return cites.slice(0, n).map((u, i) => ({
    title: `Source ${i + 1}`,
    url: typeof u === 'string' ? u : u.url,
    snippet: i === 0 ? text.slice(0, 800) : '',
    published: null,
    source: hostOf(typeof u === 'string' ? u : u.url),
  }));
}

// Offline stub. Real-shaped IRCC/USCIS results so the pipeline and the verdict
// still demo correctly with zero keys configured.
function mock(query) {
  const q = query.toLowerCase();
  const ircc = (title, snippet, url, published) => ({
    title,
    url,
    snippet,
    published,
    source: hostOf(url),
  });
  if (/visa bulletin|i-?485|uscis|green card|eb-?2|priority date|adjustment of status/.test(q)) {
    return [
      ircc(
        'Visa Bulletin For September 2026',
        'Employment-based Second Preference (EB-2) final action date for all chargeability areas except those listed advances to 01DEC2023. Applicants whose priority date is earlier than the applicable cut-off date may be allotted a visa number.',
        'https://travel.state.gov/content/travel/en/legal/visa-law0/visa-bulletin.html',
        '2026-08-12',
      ),
      ircc(
        'USCIS Adjustment of Status Filing Charts',
        'For August 2026, USCIS will accept employment-based adjustment of status applications using the Dates for Filing chart.',
        'https://www.uscis.gov/green-card/green-card-processes-and-procedures/visa-availability-priority-dates/adjustment-of-status-filing-charts-from-the-visa-bulletin',
        '2026-08-01',
      ),
      ircc(
        'Check Case Processing Times — USCIS',
        'Form I-485 employment-based processing at the Nebraska Service Center is currently reported around 13.5 months.',
        'https://egov.uscis.gov/processing-times/',
        '2026-07-20',
      ),
    ];
  }
  if (q.includes('stem') || q.includes('category')) {
    return [
      ircc(
        'Express Entry: category-based selection draw results',
        'The most recent STEM occupations category-based draw issued 1,000 invitations with a CRS cut-off score of 491. Candidates below the cut-off remain in the pool.',
        'https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/express-entry/submit-profile/rounds-invitations.html',
        '2026-08-06',
      ),
      ircc(
        'Ministerial Instructions — category-based selection',
        'Category-based selection targets candidates with work experience in designated occupations, including several STEM NOC codes.',
        'https://www.canada.ca/en/immigration-refugees-citizenship/corporate/mandate/policies-operational-instructions-agreements/ministerial-instructions.html',
        '2026-05-21',
      ),
    ];
  }
  if (/pnp|provincial|nomination|allocation|ontario|oinp/.test(q)) {
    return [
      ircc(
        '2026-27 provincial nominee allocations by province',
        'Provincial nominee allocations have been revised for the 2027 intake. Allocations govern how many nominations a province may issue; federal Express Entry rounds continue on their published schedule.',
        'https://www.canada.ca/en/immigration-refugees-citizenship/news/notices.html',
        '2026-08-11',
      ),
      ircc(
        'Express Entry — provincial nominee programme overview',
        'A provincial nomination adds 600 points to a candidate’s Comprehensive Ranking System score. Candidates without a nomination are unaffected by allocation changes except through pool competition.',
        'https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/provincial-nominees.html',
        '2026-06-04',
      ),
    ];
  }
  if (q.includes('crs') || q.includes('draw') || q.includes('cut') || /round|invitation|ita/.test(q)) {
    return [
      ircc(
        'Ministerial instructions: Express Entry round of invitations #372',
        'A Canadian Experience Class round issued 4,500 invitations to apply with a minimum Comprehensive Ranking System score of 481. The tie-break rule applies to profiles submitted before the stated date.',
        'https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/express-entry/submit-profile/rounds-invitations.html',
        '2026-08-18',
      ),
      ircc(
        'Comprehensive Ranking System (CRS) criteria',
        'CRS point allocation across core human capital, spouse factors, skill transferability and additional points remains as published.',
        'https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/express-entry/eligibility/criteria-comprehensive-ranking-system/grid.html',
        '2026-03-02',
      ),
    ];
  }
  return [
    ircc(
      'Express Entry — official programme page',
      'No published change matching the claim was located in official sources. Express Entry programme rules as published remain in effect.',
      'https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/express-entry.html',
      '2026-08-01',
    ),
  ];
}

export async function webSearch(query, { maxResults = 6 } = {}) {
  const provider = activeSearchProvider();
  const started = Date.now();
  const fns = { linkup, tavily, brave, serper, exa, perplexity };
  if (provider === 'mock' || !fns[provider]) {
    return { provider: 'mock', degraded: provider !== 'mock', results: mock(query), ms: Date.now() - started };
  }
  try {
    const results = await fns[provider](query, maxResults);
    return { provider, degraded: false, results, ms: Date.now() - started };
  } catch (err) {
    // Never let a flaky key kill a live demo — degrade loudly, not silently.
    return {
      provider,
      degraded: true,
      error: String(err.message || err),
      results: mock(query),
      ms: Date.now() - started,
    };
  }
}
