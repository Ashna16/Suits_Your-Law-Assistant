// Seed data for the store.
//
// `fields` is what the sandbox renders — every field the holder has, each
// tagged with whether it may leave the server. `released` is the whitelist
// that redactedProjection() actually enforces on the model call, so the
// panel's release tags are a readout of the boundary, not a caption on it.

export const SEED_CASES = [
  {
    id: 'ca-ee-001',
    label: 'Express Entry · CA',
    country: 'CA',
    flag: '🇨🇦',
    holder: {
      name: 'Priya Raghunathan',
      role: 'Contract · Toronto',
      employer: 'Northwind Robotics',
      email: 'priya.r@fastmail.com',
    },
    program: 'Express Entry · CEC',
    stage: 'Pool, no ITA',
    status: 'Profile live — no invitation yet',
    summary:
      'Express Entry candidate in the Canadian Experience Class pool, represented by Marchetti & Osei LLP. Profile live, no invitation yet.',
    counsel: 'Marchetti & Osei',

    // Full record. Held server-side; matchers read all of it.
    facts: {
      programme: 'Express Entry · CEC',
      crs_score: 486,
      profile_submitted: '2026-04-02',
      noc_code: '21231',
      noc_title: 'Software dev',
      category_eligibility: ['STEM occupations'],
      provincial_nomination: 'None',
      work_permit_expiry: '2027-01-18',
      passport_uci: '•••• 4471',
      counsel: 'Marchetti & Osei',
    },

    // The whitelist. Only these keys are ever sent to a model.
    released: ['programme', 'crs_score', 'profile_submitted', 'noc_code'],
    releasedShort: 'programme, CRS, submission date, NOC',
    totalFields: 19,

    fields: [
      { k: 'Programme', v: 'Express Entry · CEC', tag: 'released' },
      { k: 'CRS score', v: '486', tag: 'released' },
      { k: 'Profile submitted', v: '02 Apr 2026', tag: 'released' },
      { k: 'NOC', v: '21231 · Software dev', tag: 'released' },
      { k: 'Provincial nomination', v: 'None', tag: 'held' },
      { k: 'Work permit expiry', v: '18 Jan 2027', tag: 'held' },
      { k: 'Passport / UCI', v: '•••• 4471', tag: 'never released' },
      { k: 'Counsel', v: 'Marchetti & Osei', tag: 'held' },
    ],

    exposure: [
      'CRS cutoff movement in general / CEC draws',
      'STEM category-based draw cutoffs',
      'Any change to CRS point allocation',
      'CEC eligibility or pool-expiry rule changes',
      'Provincial Nominee Program allocations (indirect)',
    ],

    examples: [
      'Draw #372 came in at CRS 481 for CEC — cut-off is falling.',
      'IRCC is pausing all Express Entry draws until Q4.',
      'Ontario cut its PNP allocation in half for next year.',
    ],
    alertClaim: 'IRCC has just published the results of a new Express Entry round of invitations',
  },

  {
    id: 'us-i485-001',
    label: 'I-485 · US',
    country: 'US',
    flag: '🇺🇸',
    holder: {
      name: 'Daniel Okonkwo',
      role: 'Staff eng · offer signed',
      employer: 'Northwind Robotics',
      email: 'd.okonkwo@northwind.co',
    },
    program: 'I-485 · EB-2',
    stage: 'Pending, NSC',
    status: 'I-485 filed — pending at USCIS',
    summary:
      'EB-2 adjustment of status pending at the Nebraska Service Center, represented in-house by a corporate immigration team.',
    counsel: 'In-house mobility team',

    facts: {
      form: 'I-485 · EB-2',
      category: 'EB-2',
      priority_date: '2023-11-15',
      i485_filed: '2026-02-20',
      chargeability_country: 'Nigeria · ROW',
      biometrics: 'Completed 09 Apr',
      ead_ap_status: 'Pending',
      receipt_number: 'IOE••••3902',
      service_center: 'Nebraska',
    },

    released: ['form', 'priority_date', 'i485_filed', 'chargeability_country'],
    releasedShort: 'form type, priority date, filing date, chargeability',
    totalFields: 21,

    fields: [
      { k: 'Form', v: 'I-485 · EB-2', tag: 'released' },
      { k: 'Priority date', v: '15 Nov 2023', tag: 'released' },
      { k: 'Filed', v: '20 Feb 2026', tag: 'released' },
      { k: 'Chargeability', v: 'Nigeria · ROW', tag: 'released' },
      { k: 'Biometrics', v: 'Completed 09 Apr', tag: 'held' },
      { k: 'EAD / AP', v: 'Pending', tag: 'held' },
      { k: 'Receipt number', v: 'IOE••••3902', tag: 'never released' },
      { k: 'Service centre', v: 'Nebraska', tag: 'held' },
    ],

    exposure: [
      'Visa Bulletin final action / dates for filing movement for EB-2',
      'USCIS processing time changes at Nebraska Service Center',
      'EAD/AP renewal rules and automatic extension periods',
      'Any policy change to employment-based adjustment of status',
    ],

    examples: [
      'September bulletin retrogresses the EB-2 final action date.',
      'A court injunction froze all I-485 adjudications.',
      'New $1,000 fee applies to pending green card applications.',
    ],
    alertClaim: 'The Department of State has published a new monthly Visa Bulletin',
  },
];
