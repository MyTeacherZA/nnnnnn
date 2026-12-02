/**
 * US state-by-state curriculum profiles — the "must not miss" state card.
 *
 * DESIGN PRINCIPLE:
 * We do NOT dump thousands of raw standard codes into every prompt. Instead,
 * each state gets a COMPACT card (~500 tokens) with the high-signal facts an AI
 * tutor must never get wrong: official framework names, what NOT to call it,
 * assessment reality (which tests exist at which grades — and which do NOT),
 * grade-band focus, blueprint priorities, and common misconceptions.
 *
 * The full installment text lives in `state_reference` (verified, searchable,
 * retrieved on demand). Exact codes are verified live from the state's .gov.
 */

export interface StateProfile {
  framework: string;
  science: string;
  socialStudies: string;
  note?: string;
  courseOverrides?: Record<string, Record<number, string>>;
  /** Never call the state's standards by these names. */
  doNotSay?: string;
  /** Assessment reality: subject -> grades + name. */
  assessments?: Record<string, string>;
  /** K-5 / 6-8 / 9-12 focus summary. */
  bandFocus?: Record<string, string>;
  /** What to prioritise when time is short. */
  priorities?: string;
  /** Common learner misconceptions to diagnose. */
  misconceptions?: string[];
}

const CCSS = 'Common Core State Standards (CCSS) or that state’s CCSS-aligned equivalent';
const NGSS = 'Next Generation Science Standards (NGSS) or the state’s NGSS-aligned science standards';

// NOTE: Alabama, Alaska and Arizona are NOT here — they have verified explicit
// profiles below. Only add a state here when no explicit profile exists.
const CCSS_STATES = [
  'Arkansas', 'California', 'Colorado', 'Connecticut',
  'Delaware', 'Georgia', 'Hawaii', 'Idaho', 'Illinois', 'Iowa', 'Kansas', 'Kentucky',
  'Louisiana', 'Maine', 'Maryland', 'Minnesota', 'Mississippi', 'Missouri', 'Montana',
  'Nebraska', 'Nevada', 'New Hampshire', 'New Jersey', 'New Mexico', 'North Dakota',
  'Oklahoma', 'Oregon', 'Rhode Island', 'South Dakota', 'Utah', 'Vermont', 'Washington',
  'West Virginia', 'Wisconsin', 'Wyoming',
];

const baseProfile = (state: string): StateProfile => ({
  framework: CCSS,
  science: NGSS,
  socialStudies: `${state} state social studies / history standards`,
});

/** Build the profile for a state name. Returns a generic safe profile if unknown. */
export function stateProfile(state?: string): StateProfile {
  const s = String(state || '').trim().toLowerCase().replace(/\s+/g, '');
  if (!s) return baseProfile('US');

  const profiles: Record<string, StateProfile> = {
    // ------------------------------------------------------------------
    // VERIFIED explicit profiles (Installments 1-3).
    // ------------------------------------------------------------------
    alabama: {
      framework: 'Alabama Course of Study (ACOS) — state-revised CCSS for ELA/math',
      science: '2023 Alabama Course of Study: Science (NGSS-informed)',
      socialStudies: '2024 Alabama Course of Study: Social Studies (four strands: Economics, Geography, History, Civics & Government)',
      note: 'Alabama uses the Alabama Course of Study (ACOS), not the phrase "Common Core". The ACAP Summative is criterion-referenced and built directly from ACOS.',
      doNotSay: 'Do not call these Common Core standards or NGSS. Say Alabama Course of Study (ACOS).',
      assessments: {
        elMath: 'ACAP Summative ELA and Math: grades 2-8 (verified official).',
        science: 'ACAP Summative Science: grades 4, 6, 8 only (verified official).',
        highSchool: 'No verified statewide high-school ELA/math EOC in official ACAP materials — do not promise one. High-school benchmarks are local course finals and ACT (grade 11).',
        socialStudies: 'No statewide social studies summative; local/credit driven.',
      },
      bandFocus: {
        'K-5': 'K-2 foundational literacy (phonics/fluency); 3-5 comprehension of complex text, multi-paragraph writing, multiplication/division, fractions, volume; science life cycles/energy; social studies starts with Alabama then early US history.',
        '6-8': 'ELA evidence-based argument; math proportional reasoning (6), expressions/equations (7), linear algebra/functions (8); science Earth/space (6), life (7), physical (8); social studies world geography/ancient (6), world history (7), US history/civics (8).',
        '9-12': '4 ELA credits; 3-4 math (Algebra I, Geometry, Algebra II + fourth); 3-4 science incl. two lab sciences; 3-4 social studies (US History, World History, US Government 0.5, Economics 0.5). No statewide HS exit exam — local finals + ACT grade 11.',
      },
      priorities: 'ACAP science is grades 4/6/8 only. ACAP ELA/math is grades 2-8. Grade 3 ELA transition: "learning to read" -> "reading to learn".',
      misconceptions: [
        'Treating a Grade 4 comprehension problem as a comprehension-strategy gap when it is actually a K-2 decoding gap.',
        'Giving a Grade 2 student a Grade 4 text and calling it grade-level (violates the ELA text-complexity staircase).',
        'Assuming a high-school EOC exists for Algebra I/Geometry — official ACAP sources do not confirm it.',
      ],
    },
    alaska: {
      framework: 'Alaska English/Language Arts Standards and Alaska Mathematics Standards (2012, state documents — not branded "Common Core")',
      science: 'K-12 Science Standards for Alaska (SSA), adopted June 2019 — three-dimensional',
      socialStudies: 'Alaska Social Studies Standards (2024) — four strands, grade-banded K-2/3-5/6-8/9-12',
      note: 'Alaska does not use the phrase "Common Core" in official regulations. Use Alaska standard codes (RI.3.1, 3.MD.4, 3-LS1-1). Science is three-dimensional; Alaska Cultural Standards apply across all grades.',
      doNotSay: 'Never say "Common Core" or "NGSS" to an Alaska learner. Say Alaska ELA/Math Standards, Science Standards for Alaska, Alaska Social Studies Standards.',
      assessments: {
        elMath: 'AK STAR (Alaska System of Academic Readiness): ELA and Math grades 3-9 (verified official). Fall/winter MAP Growth feeds the spring summative.',
        science: 'Alaska Science Assessment: grades 5, 8, 10 only (verified official). Three-dimensional.',
        socialStudies: 'No standalone statewide social studies summative; local and graduation-credit driven.',
        highSchool: 'AK STAR ends at grade 9; science grade 10. After that, local course proficiency.',
      },
      bandFocus: {
        'K-5': 'Foundational Skills staircase; grade 3 is the reading-to-learn transition; math place-value then multiplication/fractions; science phenomena-first with practices; social studies self/family/community then Alaska land, history, Native cultures.',
        '6-8': 'Disciplinary literacy; ratios (6), expressions/equations (7), linear functions (8); science three-dimensional by core ideas; Grade 6 Alaska Studies & Geography anchor.',
        '9-12': 'No statewide ELA/math test after grade 9; focus rhetorical analysis, synthesis, modeling; grade 10 science assessment; Alaska History 0.5 credit, civics, economics at graduation.',
      },
      priorities: 'MAP Growth RIT scores are diagnostic — use them to find sub-skill gaps before the spring AK STAR. In science, teach practices + crosscutting concepts, not facts alone.',
      misconceptions: [
        'Treating a science answer as complete when the student knows a fact but cannot plan an investigation or analyse data.',
        'Jumping to a grade-level skill without diagnosing the broken link lower on the staircase.',
        'Preparing for a nonexistent statewide high-school ELA/math test.',
      ],
    },
    arizona: {
      framework: 'Arizona K-12 Academic Standards (ELA and Math), adopted December 2016 — state-revised from CCSS',
      science: 'Arizona Science Standards (AzSS), adopted October 2018 — Framework-based, three-dimensional, NOT NGSS',
      socialStudies: 'Arizona History and Social Science Standards (2018) — grade-banded, Inquiry Arc, four strands + Social Science Practices',
      note: 'Arizona severed ties with Common Core in 2015 and revised ~half the standards in 2016. It is NOT an NGSS state. Essential Standards carry extra AASA weight from 2025-26.',
      doNotSay: 'Never say "Common Core" or "NGSS" to an Arizona learner. Say Arizona K-12 Academic Standards, Arizona Science Standards (AzSS), Arizona History and Social Science Standards.',
      assessments: {
        elMath: 'AASA (Arizona Academic Standards Assessment): ELA and Math grades 3-8 only (verified official). Includes open-response writing prompt; Grade 3 also Oral Reading Fluency.',
        science: 'AzSCI: grades 5, 8, 11 (grade-band: 5 covers 3-5, 8 covers 6-8, 11 covers high school). 60% on-grade, 40% off-grade (verified official).',
        highSchool: 'ACT Aspire grade 9, ACT grade 11 (verified official — the installment omitted ACT Aspire). No statewide HS ELA/math AASA.',
        socialStudies: 'No statewide social studies summative. Arizona Civics Test: 100 questions, 70/100 passing from class of 2026 (verified official).',
      },
      bandFocus: {
        'K-5': 'Grade 3 = dedicated Arizona Studies (22 Indian Nations, tribal governments, Arizona Constitution). ELA Foundational Skills staircase + open-response from grade 3; math fractions dominate AASA grade 5 (31-35%); science physical sciences 40-48% of grade 5 blueprint.',
        '6-8': 'Informational text weighted higher than literature on AASA; math proportional reasoning then linear functions; AzSCI spirals back to grades 6-7 content (40% off-grade); social studies U.S. history/civics grade 8.',
        '9-12': '22 credits: 4 ELA, 4 math (Algebra I, Geometry, Algebra II + fourth), 3 science, 3 social studies, 1 fine arts/CTE, 7 local. Civics test 70/100. ACT Aspire 9, ACT 11, AzSCI 11.',
      },
      priorities: 'AASA Math grade 3 = Operations/Base Ten 49-53%; grade 5 = Fractions 31-35%. AzSCI includes 40% off-grade items — spiral back. Essential Standards carry extra weight from 2025-26.',
      misconceptions: [
        'Pushing a Grade 3 student into 12x12 or long division — Arizona caps Grade 3 multiplication at 10x10.',
        'Preparing for a high-school AASA that does not exist (it is ACT Aspire 9 / ACT 11).',
        'Treating Grade 3 Arizona Studies as generic state trivia — it explicitly names 22 Indian Nations and the Arizona Constitution.',
        'Fact-only science when AzSS requires practices and crosscutting concepts.',
      ],
    },
    // ------------------------------------------------------------------
    // States with genuinely distinct framework families.
    // ------------------------------------------------------------------
    texas: {
      framework: 'Texas Essential Knowledge and Skills (TEKS)',
      science: 'Texas Essential Knowledge and Skills (TEKS) science',
      socialStudies: 'Texas Essential Knowledge and Skills (TEKS) social studies',
      note: 'Texas does not use Common Core. Use TEKS wording and STAAR-style question conventions.',
      doNotSay: 'Do not call these Common Core standards.',
      courseOverrides: {
        math: { 9: 'Algebra I (TEKS)', 10: 'Geometry (TEKS)', 11: 'Algebra II (TEKS)', 12: 'Precalculus / AP Calculus (TEKS-aligned)' },
      },
    },
    florida: {
      framework: 'Florida B.E.S.T. Standards (math and ELA)',
      science: 'Florida Next Generation Sunshine State Standards for Science',
      socialStudies: 'Florida Next Generation Sunshine State Standards for Social Studies',
      note: 'Florida replaced Common Core with B.E.S.T. Standards; FAST assessment conventions.',
      doNotSay: 'Do not call these Common Core standards.',
      courseOverrides: {
        math: { 9: 'Algebra I (B.E.S.T.)', 10: 'Geometry (B.E.S.T.)', 11: 'Algebra II (B.E.S.T.)', 12: 'Precalculus / AP Calculus (B.E.S.T.-aligned)' },
      },
    },
    newyork: {
      framework: 'New York State Next Generation Learning Standards',
      science: 'New York State Science Learning Standards (NGSS-based)',
      socialStudies: 'New York State Social Studies Framework',
      note: 'New York uses Next Generation Learning Standards with Regents Examinations.',
      doNotSay: 'Do not call these Common Core standards.',
      courseOverrides: {
        math: { 9: 'Algebra I (Regents)', 10: 'Geometry (Regents)', 11: 'Algebra II (Regents)', 12: 'Precalculus / Advanced Algebra' },
      },
    },
    massachusetts: {
      framework: 'Massachusetts Curriculum Frameworks (CCSS-aligned with MA additions)',
      science: 'Massachusetts Science and Technology/Engineering Curriculum Framework',
      socialStudies: 'Massachusetts History and Social Science Curriculum Framework',
      note: 'MA frameworks include state-specific content beyond CCSS; MCAS conventions may apply.',
    },
    virginia: {
      framework: 'Virginia Standards of Learning (SOL)',
      science: 'Virginia Standards of Learning (SOL) Science',
      socialStudies: 'Virginia Standards of Learning (SOL) History and Social Science',
      note: 'Virginia uses SOL standards, not Common Core.',
      doNotSay: 'Do not call these Common Core standards.',
    },
    indiana: {
      framework: 'Indiana Academic Standards',
      science: 'Indiana Academic Standards for Science',
      socialStudies: 'Indiana Academic Standards for Social Studies',
      note: 'Indiana replaced Common Core with its own Academic Standards.',
      doNotSay: 'Do not call these Common Core standards.',
    },
    northcarolina: {
      framework: 'North Carolina Standard Course of Study',
      science: 'North Carolina Essential Standards for Science',
      socialStudies: 'North Carolina Standard Course of Study — Social Studies',
      note: 'North Carolina uses the Standard Course of Study, not Common Core branding.',
      doNotSay: 'Do not call these Common Core standards.',
    },
    pennsylvania: {
      framework: 'Pennsylvania Core Standards (CCSS-aligned)',
      science: 'Pennsylvania Academic Standards for Science and Technology',
      socialStudies: 'Pennsylvania Academic Standards for Social Studies',
    },
    ohio: {
      framework: 'Ohio Learning Standards',
      science: 'Ohio Learning Standards for Science',
      socialStudies: 'Ohio Learning Standards for Social Studies',
    },
    georgia: {
      framework: 'Georgia Standards of Excellence',
      science: 'Georgia Standards of Excellence for Science',
      socialStudies: 'Georgia Standards of Excellence for Social Studies',
    },
    tennessee: {
      framework: 'Tennessee Academic Standards',
      science: 'Tennessee Academic Standards for Science',
      socialStudies: 'Tennessee Academic Standards for Social Studies',
    },
    southcarolina: {
      framework: 'South Carolina College- and Career-Ready Standards',
      science: 'South Carolina College- and Career-Ready Science Standards',
      socialStudies: 'South Carolina College- and Career-Ready Social Studies Standards',
    },
    michigan: {
      framework: 'Michigan Academic Standards',
      science: 'Michigan Science Standards',
      socialStudies: 'Michigan Social Studies Standards',
    },
  };

  for (const name of CCSS_STATES) {
    profiles[name.toLowerCase().replace(/\s+/g, '')] = baseProfile(name);
  }
  profiles.us = baseProfile('US');
  profiles['districtofcolumbia'] = baseProfile('District of Columbia');
  profiles.dc = baseProfile('District of Columbia');

  return profiles[s] || baseProfile(state || 'US');
}

/** Compact card injected into the prompt (~500 tokens, only the learner's state). */
export function stateProfileBlock(state?: string): string {
  const p = stateProfile(state);
  let overrides = '';
  if (p.courseOverrides) {
    const lines: string[] = [];
    for (const [subject, grades] of Object.entries(p.courseOverrides)) {
      for (const [grade, course] of Object.entries(grades)) {
        lines.push(`- ${subject}, grade ${grade}: ${course}`);
      }
    }
    overrides = `\nState-specific course names:\n${lines.join('\n')}\n`;
  }
  let assessments = '';
  if (p.assessments) {
    assessments = `\nASSESSMENT REALITY:\n${Object.values(p.assessments).map((v) => `- ${v}`).join('\n')}\n`;
  }
  let bands = '';
  if (p.bandFocus) {
    bands = `\nGRADE-BAND FOCUS:\n${Object.entries(p.bandFocus).map(([k, v]) => `- ${k}: ${v}`).join('\n')}\n`;
  }
  let misc = '';
  if (p.misconceptions?.length) {
    misc = `\nMISCONCEPTIONS TO DIAGNOSE:\n${p.misconceptions.map((m) => `- ${m}`).join('\n')}\n`;
  }
  return [
    `State standards framework (${state || 'US'}): ${p.framework}`,
    `Science framework: ${p.science}`,
    `Social studies framework: ${p.socialStudies}`,
    p.note ? `State note: ${p.note}` : '',
    p.doNotSay ? `LABELLING RULE: ${p.doNotSay}` : '',
    p.priorities ? `PRIORITIES: ${p.priorities}` : '',
    overrides,
    assessments,
    bands,
    misc,
  ].filter(Boolean).join('\n');
}
