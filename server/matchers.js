// Deterministic relevance matching: which fields of THIS case a claim touches.
// Per-country rule sets keep the pipeline itself country-agnostic.

const CA_RULES = [
  { field: 'crs_score', re: /crs|cut ?off|cutoff|score|points?/, label: (f) => `CRS ${f.crs_score}` },
  { field: 'noc_code', re: /noc|occupation|stem|engineer|category/, label: (f) => `NOC ${f.noc_code}` },
  {
    field: 'category_eligibility',
    re: /stem|category|healthcare|trades|french/,
    label: (f) => (f.category_eligibility || []).join(', '),
  },
  { field: 'program', re: /fsw|federal skilled|express entry|cec|program/, label: (_f, c) => c.program },
  {
    field: 'provincial_nomination',
    re: /pnp|provincial|nomination|allocation/,
    label: (f) => `Provincial nomination: ${String(f.provincial_nomination).toLowerCase()}`,
  },
  {
    field: 'work_permit_expiry',
    re: /permit|expiry|expire|status|bridging/,
    label: (f) => `Work permit to ${f.work_permit_expiry}`,
  },
];

const US_RULES = [
  {
    field: 'priority_date',
    re: /priority date|visa bulletin|final action|dates for filing|retrogress|current/,
    label: (f) => `Priority date ${f.priority_date}`,
  },
  { field: 'category', re: /eb-?[123]|employment[- ]based|category/, label: (f) => `${f.category} ${f.chargeability_country}` },
  {
    field: 'chargeability_country',
    re: /india|china|country cap|per[- ]country/,
    label: (f) => f.chargeability_country,
  },
  { field: 'i485_filed', re: /i-?485|adjustment of status|aos|filing/, label: (f) => `I-485 filed ${f.i485_filed}` },
  {
    field: 'service_center',
    re: /processing time|service center|premium processing|backlog|uscis/,
    label: (f) => f.service_center,
  },
  { field: 'ead_ap_status', re: /ead|advance parole|work permit|auto[- ]?extend|fee/, label: (f) => `EAD / AP ${f.ead_ap_status}` },
  { field: 'biometrics', re: /biometric|appointment|asc/, label: (f) => `Biometrics ${f.biometrics}` },
];

export function matchToCase(caseFile, ingest, searchResults) {
  const hay = `${ingest.queries.join(' ')} ${ingest.topics.join(' ')} ${searchResults
    .map((r) => `${r.title} ${r.snippet}`)
    .join(' ')}`.toLowerCase();

  const rules = caseFile.country === 'US' ? US_RULES : CA_RULES;
  const f = caseFile.facts;

  const matched_fields = rules
    .filter((r) => r.re.test(hay) && f[r.field] !== undefined)
    .map((r) => ({ field: r.field, label: String(r.label(f, caseFile)) }));

  const matched_exposures = (caseFile.exposure || []).filter((e) => {
    const tokens = e
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length > 4);
    return tokens.some((t) => hay.includes(t));
  });

  return {
    matched_fields: matched_fields.length ? matched_fields : [{ field: 'program', label: caseFile.program }],
    matched_exposures,
    unmatched: matched_fields.length === 0,
  };
}
