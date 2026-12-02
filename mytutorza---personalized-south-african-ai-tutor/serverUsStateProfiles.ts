/**
 * US state-by-state curriculum profiles.
 *
 * DESIGN PRINCIPLE (important):
 * We do NOT pretend to store thousands of exact standard codes per grade — that
 * data cannot be verified here and would make the AI less accurate. Instead we
 * store, per state:
 *   1. the actual standards FRAMEWORK family the state uses (CCSS, TEKS, ...)
 *   2. genuine, well-known DIFFERENCES in course naming / sequence
 *   3. a research lock pointing at that state's own DOE (.gov)
 *
 * The generic grade-level map in serverUsStandardsNotes.ts remains the base.
 * Exact codes are always verified from the state's official documents at
 * response time via the web research lock — never invented by the model.
 */

export interface StateProfile {
  /** Math/ELA standards framework family. */
  framework: string;
  /** Science standards framework. */
  science: string;
  /** Social studies / history framework. */
  socialStudies: string;
  /** Known structural difference worth telling the model about. */
  note?: string;
  /** State-specific course names by subject -> grade. */
  courseOverrides?: Record<string, Record<number, string>>;
}

const CCSS = 'Common Core State Standards (CCSS) or that state’s CCSS-aligned equivalent';
const NGSS = 'Next Generation Science Standards (NGSS) or the state’s NGSS-aligned science standards';

const CCSS_STATES = [
  'Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut',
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
    // States with genuinely distinct framework families.
    // ------------------------------------------------------------------
    texas: {
      framework: 'Texas Essential Knowledge and Skills (TEKS)',
      science: 'Texas Essential Knowledge and Skills (TEKS) science',
      socialStudies: 'Texas Essential Knowledge and Skills (TEKS) social studies',
      note: 'Texas does not use Common Core. Use TEKS wording, TEKS course names (Algebra I, Geometry, Algebra II, Precalculus) and STAAR-style question conventions.',
      courseOverrides: {
        math: {
          9: 'Algebra I (TEKS)',
          10: 'Geometry (TEKS)',
          11: 'Algebra II (TEKS)',
          12: 'Precalculus / AP Calculus (TEKS-aligned)',
        },
      },
    },
    florida: {
      framework: 'Florida B.E.S.T. Standards (math and ELA)',
      science: 'Florida Next Generation Sunshine State Standards for Science',
      socialStudies: 'Florida Next Generation Sunshine State Standards for Social Studies',
      note: 'Florida replaced Common Core with B.E.S.T. Standards. Use B.E.S.T. course names and Florida Assessment of Student Thinking (FAST) conventions.',
      courseOverrides: {
        math: {
          9: 'Algebra I (B.E.S.T.)',
          10: 'Geometry (B.E.S.T.)',
          11: 'Algebra II (B.E.S.T.)',
          12: 'Precalculus / AP Calculus (B.E.S.T.-aligned)',
        },
      },
    },
    'newyork': {
      framework: 'New York State Next Generation Learning Standards',
      science: 'New York State Science Learning Standards (NGSS-based)',
      socialStudies: 'New York State Social Studies Framework',
      note: 'New York uses its own Next Generation Learning Standards, with Regents Examinations in core subjects. Reference Regents-style conventions where relevant.',
      courseOverrides: {
        math: {
          9: 'Algebra I (Regents)',
          10: 'Geometry (Regents)',
          11: 'Algebra II (Regents)',
          12: 'Precalculus / Advanced Algebra',
        },
      },
    },
    massachusetts: {
      framework: 'Massachusetts Curriculum Frameworks (CCSS-aligned with MA additions)',
      science: 'Massachusetts Science and Technology/Engineering Curriculum Framework',
      socialStudies: 'Massachusetts History and Social Science Curriculum Framework',
      note: 'Massachusetts frameworks include additional state-specific content beyond CCSS; MEAP/MCAS exam conventions may apply.',
    },
    virginia: {
      framework: 'Virginia Standards of Learning (SOL)',
      science: 'Virginia Standards of Learning (SOL) Science',
      socialStudies: 'Virginia Standards of Learning (SOL) History and Social Science',
      note: 'Virginia uses SOL standards and SOL-style exams, not Common Core.',
    },
    indiana: {
      framework: 'Indiana Academic Standards',
      science: 'Indiana Academic Standards for Science',
      socialStudies: 'Indiana Academic Standards for Social Studies',
      note: 'Indiana replaced Common Core with its own Academic Standards.',
    },
    northcarolina: {
      framework: 'North Carolina Standard Course of Study',
      science: 'North Carolina Essential Standards for Science',
      socialStudies: 'North Carolina Standard Course of Study — Social Studies',
      note: 'North Carolina uses the Standard Course of Study, not Common Core branding.',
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
    // ------------------------------------------------------------------
    // CCSS / NGSS states — use the base profile.
    // ------------------------------------------------------------------
  };
  for (const name of CCSS_STATES) {
    profiles[name.toLowerCase().replace(/\s+/g, '')] = baseProfile(name);
  }
  // Common alternate spellings.
  profiles.us = baseProfile('US');
  profiles['districtofcolumbia'] = baseProfile('District of Columbia');
  profiles.dc = baseProfile('District of Columbia');

  return profiles[s] || baseProfile(state || 'US');
}

/** Compact text for injection into the prompt. */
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
  return `State standards framework (${state || 'US'}): ${p.framework}\nScience framework: ${p.science}\nSocial studies framework: ${p.socialStudies}\n${p.note ? `State note: ${p.note}\n` : ''}${overrides}`;
}
