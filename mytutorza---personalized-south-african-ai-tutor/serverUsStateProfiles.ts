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

// NOTE: States with verified explicit cards below are NOT here. Only add a
// state here when no explicit profile exists.
const CCSS_STATES = [
  'Arkansas', 'California', 'Colorado', 'Minnesota', 'Mississippi', 'Missouri', 'Montana',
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
    // VERIFIED explicit profiles (Installments 7, 8, 11-20).
    // ------------------------------------------------------------------
    idaho: {
      framework: 'Idaho Content Standards: ELA/Literacy and Mathematics (2022; five-year cycle ending June 30, 2027) — state-revised from CCSS, not branded Common Core',
      science: 'Idaho Content Standards: Science (2022) — NGSS-based, adopted with modifications, three-dimensional',
      socialStudies: 'Idaho Content Standards: K-12 Social Studies (revised November 2025) — five categories: History, Geography, Economics, Civics and Government, Global Perspectives; not C3',
      note: 'Idaho standards are statutory five-year instruments. Use 2022 ELA/math/science and 2025 social studies. Science is NGSS-based but modified — do not say "NGSS" without qualification. Social studies has five categories, not C3.',
      doNotSay: 'Do not say Common Core for ELA/math; do not say NGSS verbatim for science; do not say C3 for social studies.',
      assessments: {
        elMath: 'ISAT (Idaho Standards Achievement Test) ELA and Math grades 3-8 and 11 (verified official). Four levels: Below Basic, Basic, Proficient, Advanced — Level 3+ meets standards.',
        science: 'ISAT Science grades 5, 8, 11 only — six item clusters + twelve standalone items; three-dimensional.',
        socialStudies: 'No statewide social studies summative; local and graduation requirements (Civics Exam for future graduates).',
        highSchool: 'ISAT ELA/Math grade 11 is default; SAT/PSAT secondary college-readiness measures. Idaho has sought a waiver for a State Board-approved assessment list.',
      },
      bandFocus: {
        'K-5': 'ELA foundational staircase; ISAT cut scores give precise targets (grade 3 ELA Level 3 begins 2432); math Number Sense/Computation; science three-dimensional only tested in grade 5; social studies five categories at every grade, grade-specific K-5.',
        '6-8': 'Argument from sources; ratios → expressions → linear functions; science ISAT grade 8 only; social studies five categories + Historical Thinking and Geography Skills as standalone strands.',
        '9-12': '2025 graduates: 46 credits (9 ELA, 6 math, 6 science, 5 social studies, 2 humanities, 1 health, Senior Project, Government & Civics Proficiency). Class of 2026+: 47 credits, Civics Exam, Future Readiness Project, 1 digital literacy, 2 fine arts/world languages.',
      },
      priorities: 'Use published ISAT scale-score ranges to set specific targets (e.g. grade 3 ELA Proficient = 2432-2489). Science ISAT only grades 5/8/11 — grades 3-4/6-7/9-10 use interim assessments only.',
      misconceptions: [
        'Calling Idaho ELA/math Common Core or science NGSS verbatim.',
        'Preparing a grade 3/4 student for a summative science test that does not exist.',
        'Treating social studies as history-only — five categories required.',
        'Using the wrong graduation credit track (2025 vs 2026+).',
      ],
    },
    illinois: {
      framework: 'Illinois Learning Standards: ELA and Mathematics — full CCSS adopted 2010 (codified in 23 IAC Appendix D)',
      science: 'Illinois Learning Standards: Science — full NGSS adopted January 2014',
      socialStudies: 'Illinois Learning Standards: Social Science — C3-aligned, adopted January 2016; inquiry standards + disciplinary standards',
      note: 'Full CCSS and full NGSS state by regulation. Social science is a state document built on C3 — call it Illinois Learning Standards: Social Science, not "C3". High school assessment changed from SAT to ACT with Writing in 2024-25.',
      doNotSay: 'Do not call social science "C3" as the legal label. Do not prepare for a state-mandated SAT — Illinois uses ACT with Writing.',
      assessments: {
        elMath: 'IAR (Illinois Assessment of Readiness) ELA and Math grades 3-8 only. ELA forms: LAT+RST or NWT+RST. Math Type 1 (skills), Type 2 (reasoning), Type 3 (modeling).',
        science: 'ISA (Illinois Science Assessment) grades 5 and 8; grade 11 science now via ACT Science section.',
        highSchool: 'ACT with Writing grade 11 (replaced SAT beginning 2024-25). Participation required, no minimum score to graduate.',
        socialStudies: 'No statewide summative; local and graduation requirements (2 years social studies incl. US History + 1 semester civics).',
      },
      bandFocus: {
        'K-5': 'CCSS foundational staircase; IAR task models as genres (RST on both forms); informational text weighting; fraction progression; NGSS scenario-based science with domain subscores; C3 inquiry skills grade-banded.',
        '6-8': 'RST synthesis across sources; ratios → expressions → linear functions; ISA grade 8; inquiry skills with claims and evidence.',
        '9-12': 'State minimum 16.75 credits (districts typically 20-27): 4 ELA (2 writing-intensive), 3 math (Algebra I + geometry), 2 science (lab), 2 social studies (US History + civics semester), consumer education, FAFSA and constitution tests. ACT with Writing grade 11.',
      },
      priorities: '2025 unified four-level system across IAR/ACT/ISA: Below Proficient, Approaching, Proficient, Above — only Proficient/Above count. IAR math item types diagnose reasoning vs modeling gaps. Teach the Research Simulation Task (appears on both forms).',
      misconceptions: [
        'Preparing for a state SAT that no longer exists.',
        'Treating "Approaching Proficient" as proficient.',
        'Treating social science as history-only instead of inquiry + four disciplines.',
      ],
    },
    indiana: {
      framework: 'Indiana Academic Standards: ELA and Mathematics (revised 2023-24, implemented 2024-25, assessed 2025-26) — state-revised, not CCSS',
      science: 'Indiana Academic Standards: Science (2022) — NGSS-based, three-dimensional, not NGSS verbatim',
      socialStudies: 'Indiana Academic Standards: Social Studies (2023) — four domains: History, Civics and Government, Geography, Economics; not C3',
      note: 'Indiana replaced CCSS in 2014. ELA/math revised 2023-24. ILEARN redesigned to a through-year model (3 checkpoints + shorter summative) in 2025-26. New 42-credit Indiana Diploma for class of 2029+.',
      doNotSay: 'Do not say Common Core, NGSS verbatim, or C3.',
      assessments: {
        elMath: 'ILEARN ELA and Math grades 3-8 — through-year: 3 Checkpoints (non-scoring, diagnostic) + spring summative. Four levels: Below, Approaching, At, Above Proficiency.',
        science: 'ILEARN Science grades 4 and 6 (CAT, phenomenon-based, three-dimensional) + Biology ECA.',
        socialStudies: 'ILEARN Social Studies grade 5 only (fixed-form, four domains) + optional U.S. Government ECA.',
        highSchool: 'SAT School Day grade 11 — federal accountability + graduation pathway (EBRW 480, Math 530 college-ready benchmarks).',
      },
      bandFocus: {
        'K-5': 'Four ELA reporting categories (Reading Foundations, Reading Comprehension, Writing, Communication & Collaboration); persuasive writing prompt grades 3-5; math Number Sense/Computation dominant, no calculator grades 3-5; science only tested grade 4; social studies four domains, essential standards marked "E".',
        '6-8': 'Argumentative writing prompt; ratios/proportional reasoning; Desmos calculators on some items; science only tested grade 6; no statewide social studies summative in 6-8.',
        '9-12': 'New Indiana Diploma (class of 2029+): 42 credits — 8 ELA (incl Communication 1), 7 Math (incl Personal Finance 1), 7 Science/Tech/Engineering (incl CS 1), 5 Social Studies (US History 2, US Gov 1, World Perspectives 2), 2 PE/Health, 1 College & Careers, 12 electives. Plus postsecondary readiness competency.',
      },
      priorities: 'Use the published ILEARN cut scores (e.g. grade 5 social studies At Proficiency 450-503). Use Checkpoints formatively. Prioritize essential standards ("E"). Grades 3-5 no calculator — build fluency.',
      misconceptions: [
        'Calling Indiana standards Common Core / NGSS / C3.',
        'Preparing for a science or social studies summative at an untested grade.',
        'Using the old 40-credit Core 40 diploma for class of 2029+.',
        'Letting students depend on calculators in grades 3-5.',
      ],
    },
    iowa: {
      framework: 'Iowa Academic Standards: ELA and Mathematics (adopted 2024, implemented 2024-25) — state-revised; originally CCSS in 2010 but current document is 2024',
      science: 'Iowa Academic Standards: Science (adopted 2015, revised May 2025) — NGSS-based three-dimensional performance expectations',
      socialStudies: 'Iowa Academic Standards: Social Studies — C3-aligned inquiry arc with compelling/supporting questions',
      note: 'CORRECTION: The statewide assessment ISASP is being REPLACED by the "Iowa Learning Expectations and Academic Development Assessment" (Iowa LEAD), first administered spring 2026, aligned to the 2024 standards. Four new achievement levels: Below, Approaching, Meeting, Exceeding Grade-Level Expectations. Science currently grades 5, 8, 10 (moving to 5, 8, 11 in 2027). Local-control state for graduation credits.',
      doNotSay: 'Do not say Common Core for ELA/math (2024 Iowa standards are current). Do not call social studies "C3" as the legal label. Do not treat old ISASP "Proficient" and new Iowa LEAD "Meeting" labels as interchangeable.',
      assessments: {
        elMath: 'Iowa LEAD (replacing ISASP from spring 2026) ELA and Math grades 3-11. Domain scores and Depth of Knowledge (DOK) scores reported.',
        science: 'Iowa LEAD Science grades 5, 8, 10 ( grades 5, 8, 11 from 2027) — three-dimensional, phenomenon-based.',
        socialStudies: 'No statewide summative; local and graduation requirements.',
        highSchool: 'Iowa LEAD ELA/Math grades 9-11; science grade 10 (11 from 2027).',
      },
      bandFocus: {
        'K-5': '2024 standards with anchor standards; informational text 55-65% of IAR/LEAD blueprint; cluster emphasis in math; science phenomenon-based; C3 inquiry with compelling questions.',
        '6-8': 'Informational text structure; ratios → expressions → linear functions; DOK scores reveal recall vs application; science grade 8; inquiry with claims and evidence.',
        '9-12': 'State minimum "4-3-3-3": 4 years ELA, 3 math, 3 science, 3 social studies (incl 1 American History + 0.5 U.S. Government), PE each semester. Districts add their own totals (often 48-50 credits). A computer science course may count as math.',
      },
      priorities: 'Use domain and DOK scores diagnostically — a "Meeting" overall student may be Low in a specific domain or DOK 1-only. Confirm which performance-level framework the score report uses (old 3-level vs new 4-level). Ask the district for exact credit requirements.',
      misconceptions: [
        'Calling the 2024 ELA/math standards Common Core.',
        'Using old ISASP Proficient / Not-Yet-Proficient labels interchangeably with new Iowa LEAD labels.',
        'Assuming a single statewide credit count — Iowa is local-control.',
        'Preparing grade 3/4 students for a summative science test.',
      ],
    },
    kentucky: {
      framework: 'Kentucky Academic Standards (KAS): Reading and Writing (revised, effective 2025-26) — structured literacy; Mathematics (current, under revision from fall 2025) — state-revised from CCSS',
      science: 'Kentucky Academic Standards for Science (2022, effective July 2023) — NGSS-aligned and three-dimensional',
      socialStudies: 'Kentucky Academic Standards for Social Studies (2019; legislature revised 2022) — C3-aligned inquiry arc with four practices: Questioning, Investigating Disciplinary Concepts, Using Evidence, Communicating Conclusions',
      note: 'Kentucky is in active standards transition. Reading/Writing revised 2025-26 with structured literacy; math under revision (confirm district version); KSA Writing discontinued from 2026-27 per HB 257.',
      doNotSay: 'Do not say Common Core; do not promise a KSA Writing test for 2026-27+ students.',
      assessments: {
        elMath: 'KSA (Kentucky Summative Assessment) Reading and Math grades 3-8 and 10 only. Four levels: Novice (1), Apprentice (2), Proficient (3), Distinguished (4). Scale 400-600. Proficient/Distinguished is the target.',
        science: 'KSA Science grades 4, 7, 11 only — three-dimensional, NGSS-aligned.',
        socialStudies: 'KSA Social Studies grades 5, 8, 11 only — inquiry-based.',
        highSchool: 'KSA Reading grade 10; KSA Math grade 10; KSA Writing grade 11 (discontinued 2026-27 onward). No KSA ELA/math in 9, 11 (reading), 12. 22 credits: 10 foundational + 12 personalized via Individual Learning Plan.',
      },
      bandFocus: {
        'K-5': 'Structured literacy: K-2 decodable texts for fluency, K-5 encoding/decoding. Math domains; formulas embedded in items (no reference sheet). Science KSA only grade 4 (not 3/5). Social studies KSA grade 5; four disciplinary lenses + inquiry practices.',
        '6-8': 'Text-based writing and complex text; ratios → expressions → linear functions; science KSA grade 7; social studies KSA grade 8 with source analysis and evidence-based argument.',
        '9-12': '22 credits: 10 foundational (English I-II, Algebra I & Geometry, 2 social studies, 2 lab sciences, health 0.5, PE 0.5, visual/performing arts 1) + 12 personalized aligned to KAS and ILP. Civic literacy 0.5 credit or civics test (grade 9 2025-26+); financial literacy 1 credit (grade 9 from July 1 2025+); technology competency.',
      },
      priorities: 'Confirm standards version (math under revision). Apprentice is below proficiency. KSA Writing is being phased out — do not prep later cohorts. Science three-dimensional; social studies inquiry practices.',
      misconceptions: [
        'Calling KAS Common Core.',
        'Preparing a 2026-27+ student for KSA Writing.',
        'Assuming math reference sheets are provided — formulas are embedded in items.',
        'Treating social studies as chronology recall rather than inquiry practices.',
      ],
    },
    louisiana: {
      framework: 'Louisiana Student Standards (LSS): ELA (2026 revision) and Mathematics — state-revised from CCSS',
      science: 'Louisiana Student Standards for Science (LSSS, adopted March 2017) — multidimensional (SEP+DCI+CCC), explicitly NOT NGSS verbatim',
      socialStudies: 'Louisiana Student Standards for Social Studies (LSSSS, adopted March 2023, implemented 2023-24) — state-specific skills-and-content; grade sequence: grade 3 US history, 4-5 world history, 6-8 US history',
      note: 'CORRECTION: For students entering high school during/after 2024-25, the third graduation exam pair is Biology or Civics (earlier cohorts: Biology or U.S. History). Do not say Common Core or NGSS.',
      doNotSay: 'Do not call ELA/math Common Core or science NGSS verbatim. Do not tell a 2024-25+ entrant they must pass U.S. History — it is Biology or Civics.',
      assessments: {
        elMath: 'LEAP 2025 ELA and Math grades 3-8, plus English I/II and Algebra I/Geometry EOCs. Five levels: Advanced (5), Mastery (4), Basic (3), Approaching Basic (2), Unsatisfactory (1). Mastery+ is proficient.',
        science: 'LEAP 2025 Science grades 3-8 and Biology EOC. Multidimensional — every item aligns to at least two of SEP/DCI/CCC.',
        socialStudies: 'LEAP 2025 Social Studies grades 3-8 and U.S. History/Civics EOCs. Testing time cut 50% in grades 3-8.',
        highSchool: 'Graduation: pass one of each pair — English I or II; Algebra I or Geometry; Biology or Civics (2024-25+ entrants) / Biology or U.S. History (earlier). TOPS University Diploma 24 units; Jump Start Career Diploma 23 units.',
      },
      bandFocus: {
        'K-5': 'ELA foundational staircase; LEAP Literary Analysis and Research Simulation tasks; science multidimensional with SEPs 2&6 (developing models, constructing explanations) weighted 55-65%; social studies grade 3 US history, grades 4-5 world history.',
        '6-8': 'RST synthesis across sources; ratios → expressions → linear functions; science multidimensional; social studies US history with causation/continuity-change.',
        '9-12': 'TOPS University: 4 English, 4 Math (Algebra I, Geometry, Algebra II), 4 Science, 4 Social Studies, 2 Foreign Language, 1 Art, 1.5 PE, 0.5 Health, 1 Financial Literacy (2024-27 cohorts), 2 Electives = 24. From 2027-28: +1 Computer Science, electives reduced to 1. Jump Start Career: 23 units with 9-unit career sequence.',
      },
      priorities: 'Mastery is the proficiency line. Science items align to ≥2 dimensions; SEPs 2&6 dominate. Social studies grade sequence is specific. EOCs are graduation-required — retake if failed.',
      misconceptions: [
        'Calling LSS Common Core or LSSS NGSS.',
        'Telling a 2024-25+ entrant U.S. History is the third required exam (it is Biology or Civics).',
        'Teaching science as fact recall when every item needs two dimensions.',
        'Treating social studies as a generic blend instead of the grade-level sequence.',
      ],
    },
    maine: {
      framework: 'Maine Learning Results (MLR): ELA and Mathematics — based on CCSS (2020 standards remain current; review cycle paused 2025)',
      science: 'Maine Learning Results: Science and Engineering — heavily adapted from NGSS; the Maine Science Assessment is built on NGSS Performance Expectations',
      socialStudies: 'Maine Learning Results: Social Studies (2019) — C3-aligned, pillars: government, history, geography, personal finance, economics',
      note: 'Legal document is Maine Learning Results. ELA/math are CCSS-based but Maine-specific; review cycle paused 2025. Locally controlled — SAUs set credit totals. Assessment system is MECAS with MTYA (through-year) and Maine Science Assessment.',
      doNotSay: 'Do not say Common Core without qualification for ELA/math. Do not call social studies "C3" as the legal label.',
      assessments: {
        elMath: 'MTYA (Maine Through Year Assessment) reading and math grades 3-8 and 2nd year of HS. Three administrations: fall (required, interim/RIT), winter (optional, interim/RIT), spring (required, summative + interim). Four levels: Well Below, Below, At, Above State Expectations.',
        science: 'Maine Science Assessment grades 5, 8, 3rd year of HS — NGSS three-dimensional, item clusters around a problem scenario, three sessions (60 min grades 5/8, 50 min HS).',
        socialStudies: 'No statewide summative; local and graduation requirements.',
        highSchool: 'MTYA in 2nd year of HS (reading/math); Maine Science in 3rd year. State minimum: 4 years English, 2 Social Studies (incl. American history, government, civics, personal finance), 2 Math, 2 Science (1 lab), 1 Fine Arts. SAUs set totals (commonly 20-24).',
      },
      bandFocus: {
        'K-5': 'CCSS-based foundational staircase; MTYA fall baseline and spring summative; science phenomenon-based clusters only at grade 5; social studies research/source-evaluation skills and five pillars (incl. personal finance).',
        '6-8': 'Informational text and evidence argument; ratios → expressions → linear functions; MTYA fall diagnostic; science grade 8 clusters; source credibility and inquiry.',
        '9-12': 'Local-control credits; MTYA grade 10; Maine Science grade 11; personal finance is graduation requirement; multiple demonstration pathways (portfolios, performances, projects).',
      },
      priorities: 'Use fall/winter MTYA RIT scores formatively. Target "At State Expectations". Science three-dimensional and cluster-based. Ask the SAU for exact credits. Teach source evaluation and research skills explicitly.',
      misconceptions: [
        'Calling MLR ELA/math Common Core without qualification.',
        'Treating Below State Expectations as almost proficient.',
        'Preparing grade 3/4 students for a summative science test.',
        'Assuming a single statewide credit count — local control.',
      ],
    },
    maryland: {
      framework: 'Maryland College and Career Ready Standards (MCCRS) for ELA/Literacy and Mathematics — based on CCSS, adopted 2010, implemented 2013-14',
      science: 'Maryland Next Generation Science Standards (NGSS) — adopted 2013, three-dimensional',
      socialStudies: 'Maryland State Social Studies Standards — C3-mandated by COMAR 13A.04.08.01; six standards: Civics, Peoples of the Nations and World, Geography, Economics, History, Skills and Processes',
      note: 'MCCRS are Maryland-adapted CCSS, not verbatim. Science is NGSS. Social studies is C3-aligned by regulation. MCAP Government and Life Science MISA EOCs count 20% of final course grade.',
      doNotSay: 'Do not call MCCRS Common Core as a casual label. Do not treat science as fact recall.',
      assessments: {
        elMath: 'MCAP ELA/L grades 3-8 and 10 (linear grades 3-5, MST 6-8/10); MCAP Math grades 3-8 + Algebra I (CAT), Geometry and Algebra II (linear). Four levels: Distinguished (4), Proficient (3), Developing (2), Beginning (1).',
        science: 'MCAP MISA (Maryland Integrated Science Assessment) grades 5 and 8; high school Life Science MISA EOC. NGSS three-dimensional, linear fixed form.',
        socialStudies: 'MCAP Social Studies grade 8 with Evidence Based Argument Set; MCAP American Government high school EOC (Civics 46-50% of blueprint). Both required by state law.',
        highSchool: '21 credits minimum: 4 English, 3 Math (Algebra I, Geometry), 3 Science (lab), 3 Social Studies (US History, World History, Government), 1 Fine Arts, 0.5 PE, 0.5 Health, 1 Technology, 2 World Language/Advanced Tech/CTE. 75 hours service learning + environmental literacy. EOCs count 20% of course grade.',
      },
      bandFocus: {
        'K-5': 'MCCRS foundational staircase; linear MCAP; fractions progression; MISA grade 5 item sets; social studies six standards with inquiry skills.',
        '6-8': 'MST ELA with sustained reading across texts; adaptive math; MISA grade 8; MCAP Social Studies 8 with EBAS requiring primary-source argument.',
        '9-12': 'MCAP ELA grade 10; Math EOCs; Life Science MISA; Government EOC (20% of grade, 240-650 scale). Six Maryland social studies standards throughout.',
      },
      priorities: 'Level 3 (Proficient) is the line. Government EOC blueprint dominated by Civics. Life Science MISA DCI weights: Matter/Energy and Interdependent Relationships 20-25% each. 75 service-learning hours required.',
      misconceptions: [
        'Calling MCCRS verbatim Common Core.',
        'Preparing for a statewide social studies test in grades other than 8 / Government EOC.',
        'Treating the Government EOC as a high-stakes exit exam — it is 20% of course grade.',
        'Ignoring the six Maryland social studies standards in favor of history-only.',
      ],
    },
    kansas: {
      framework: 'Kansas Standards for English Language Arts (2023) — state-revised with structured literacy; 2017 Kansas Mathematics Standards — state-revised from CCSS',
      science: 'Kansas Science Standards — full NGSS adopted 2013, three-dimensional',
      socialStudies: 'Kansas History, Government, and Social Studies Standards (2020) — five standards, inquiry-based; C3-informed but not C3-adopted',
      note: 'Do not say Common Core. ELA is the 2023 Kansas Standards (structured literacy, not 2017 KCCRS); math is 2017. Science is NGSS (accurate). HGSS is a classroom-based assessment model — there is NO statewide social studies summative test.',
      doNotSay: 'Do not call ELA/math Common Core; do not call HGSS "C3" as the legal label; do not promise a statewide social studies test.',
      assessments: {
        elMath: 'KAP ELA and Math grades 3-8 and 10 only — two sessions of 45-60 min. Four levels: Limited (1), Basic (2), College and Career Ready (3), Advanced (4). Level 2 is at grade level but not on track.',
        science: 'KAP Science grades 5, 8, 11 — NGSS-aligned, three-dimensional, two 45-min sessions.',
        socialStudies: 'HGSS Classroom-Based Assessment at grades 4, 7, and one of 10/11/12 — inquiry products scored with the HGSS Student Friendly Rubric. NOT a statewide summative test.',
        highSchool: 'KAP ELA/Math grade 10 only. No KAP in grades 9, 11, 12.',
      },
      bandFocus: {
        'K-5': 'Structured literacy (semantics, syntax, morphology); math cluster-organized with KAP cluster map; NGSS science only tested grade 5; HGSS five standards with a Focus Standard per grade and inquiry products by end of 3-5 band.',
        '6-8': 'Informational text and argument; ratios → expressions → linear functions with cluster diagnosis; KAP science grade 8; HGSS inquiry products by end of 6-8 band.',
        '9-12': 'State minimum 21 units (classes 2025-2027): 4 ELA, 3 History/Government, 3 Science (1 lab), 3 Math, 1 PE/Health, 1 Fine Arts, 6 electives. Class of 2028: 3.5 ELA + 0.5 communication, 0.5 PE + 0.5 health. Districts add requirements.',
      },
      priorities: 'Use KAP Level 3 (College and Career Ready) as target on the 220-380 scale. Use the KAP Predictive Interim Cluster Map for math. Science three-dimensional. HGSS is an inquiry PRODUCT — teach to the Student Friendly Rubric, not recall items.',
      misconceptions: [
        'Calling Kansas ELA 2017 KCCRS or math Common Core.',
        'Preparing for a statewide social studies test that does not exist.',
        'Treating KAP Level 2 as proficiency — it is at grade level but not college/career ready.',
        'Assuming a single credit count — districts add requirements and class of 2028 differs.',
      ],
    },
    connecticut: {
      framework: 'Connecticut Core Standards (CT Core Standards) for ELA and Mathematics — full CCSS adopted July 2010',
      science: 'Connecticut Next Generation Science Standards (CT NGSS) — full NGSS adopted November 2015',
      socialStudies: 'Connecticut Elementary and Secondary Social Studies Standards (2023) — C3-aligned (not the superseded 2015 frameworks)',
      note: 'Connecticut is a full CCSS state for ELA/math and full NGSS for science — legally accurate to say Common Core and NGSS here. Social studies: use the 2023 standards, not the older 2015 frameworks.',
      doNotSay: 'Do not confuse the 2023 social studies standards with the 2015 Connecticut Social Studies Frameworks.',
      assessments: {
        elMath: 'Smarter Balanced ELA and Math grades 3–8 only (CAT + performance task). No Smarter Balanced in high school.',
        science: 'NGSS Assessment grades 5, 8, 11 — reports residual-based results at DCI and SEP level.',
        highSchool: 'Connecticut SAT School Day grade 11 is the high school ELA/math accountability measure (also a college entrance exam).',
        socialStudies: 'No statewide social studies summative; local and graduation-credit driven.',
      },
      bandFocus: {
        'K-5': 'ELA Foundational Skills staircase; Smarter Balanced performance task from grade 3; math Major Work 65–85% of instructional time; grade 3 fractions limited to denominators 2,3,4,6,8; NGSS science storylines; social studies grade themes K communities → 3 CT & local history → 4 US geography → 5 US History I.',
        '6-8': 'Disciplinary literacy via grades 6–12 Literacy standards; argument writing from sources; ratios → expressions → linear functions; grade 8 NGSS; social studies: 6–7 World Regional Studies I/II, 8 US History II.',
        '9-12': '25 credits: 9 humanities (4 ELA, 3 social studies incl. 1 American history + 0.5 civics, 1 fine arts, 1 humanities elective), 9 STEM (4 math incl. Algebra I, Geometry, Algebra II or probability/statistics; 3 science incl. life + physical), 1 PE, 1 health, 1 world language. Class of 2027 adds 0.5 Personal Financial Management & Financial Literacy.',
      },
      priorities: 'Smarter Balanced performance tasks require synthesis across sources in extended writing. NGSS residual reporting lets the tutor target a specific DCI or SEP. Ask the student’s graduating class before advising on courses.',
      misconceptions: [
        'Preparing a Connecticut high-school student for Smarter Balanced (it ends at grade 8; SAT grade 11 is the measure).',
        'Using the 2015 social studies frameworks instead of the 2023 standards.',
        'Pushing grade 3 students into fractions with denominators beyond 2,3,4,6,8.',
      ],
    },
    delaware: {
      framework: 'Delaware Content Standards: ELA and Mathematics — full CCSS effective 2010–11 (14 DE Admin. Code 501)',
      science: 'Delaware Content Standards: Science (NGSS) — full NGSS effective 2013–14; Delaware was an NGSS partner state',
      socialStudies: 'Delaware Content Standards: Social Studies — state-specific, grade clusters K–3, 4–5, 6–8, 9–12 with end-of-cluster expectations; NOT C3-cited',
      note: 'Delaware is full CCSS (ELA/math) and full NGSS (science) by regulation. Social studies is state-specific and cluster-based — do not use C3 language.',
      doNotSay: 'Do not tell a Delaware student their social studies standards are C3.',
      assessments: {
        elMath: 'Smarter Balanced ELA and Math grades 3–8 (CAT + performance task); SAT grade 11; PSAT grades 9–10 for growth.',
        science: 'DCAS Science Integrative Transfer Assessment grades 5, 8, and high school Biology — applies knowledge to unique real-life problems.',
        socialStudies: 'DCAS Social Studies grades 4, 7, and U.S. History EOC (administered whenever the course is taken). No Grade 5/6/8/9/10/12 social studies test.',
        highSchool: 'SAT grade 11 is the ELA/math measure. DCAS Biology and U.S. History EOCs.',
      },
      bandFocus: {
        'K-5': 'CCSS foundational skills staircase; end-of-cluster expectations define K–3 and 4–5 destinations; grade 4 DCAS is first social studies accountability point; Delaware-specific content (e.g. Ona Judge) is core.',
        '6-8': 'Ratios → expressions → linear functions; grade 8 DCAS science ITA; grade 7 DCAS social studies; discipline literacy via grades 6–12 Literacy standards.',
        '9-12': '24 credits: 4 ELA, 4 math (Geometry, Algebra I, Algebra II or Integrated Math III), 3 science (Biology required), 3 social studies (U.S. History required), 2 world language (same language or Novice-high proficiency), 1 PE, 0.5 health, 3 career pathway, 3.5 electives. A senior-year math credit is mandatory.',
      },
      priorities: 'Respect NGSS assessment boundaries (e.g. 5-PS1-1 excludes atomic-scale mechanisms). The ITA requires transfer to real-life scenarios, not fact recall. Social studies accountability is only grades 4, 7 and U.S. History EOC.',
      misconceptions: [
        'Preparing for a nonexistent grade 5/6/8 social studies state test.',
        'Using C3 framing for Delaware social studies.',
        'Teaching beyond NGSS assessment boundaries.',
      ],
    },
    hawaii: {
      framework: 'Hawaiʻi Common Core Standards for ELA and Mathematics — full CCSS (ELA revised standards implemented 2025–26)',
      science: 'Next Generation Science Standards (NGSS) — adopted February 2016',
      socialStudies: 'Hawaiʻi Core Standards for Social Studies (HCSSS) — C3-aligned, adopted October 2018, written by Hawaii educators',
      note: 'Single statewide district (HIDOE). Social studies standards are HCSSS, built on C3 but not "C3" itself. Hawaiian history and culture are core content.',
      doNotSay: 'Do not call the social studies standards "C3" — they are HCSSS.',
      assessments: {
        elMath: 'Smarter Balanced ELA and Math grades 3–8 and 11 only. Confirm the current blueprint — shortened blueprints with omitted math Performance Tasks have been used.',
        science: 'Hawaii State Science (NGSS) Assessment grades 5, 8, and Biology 1 EOC. Six item clusters + twelve standalone items.',
        socialStudies: 'No statewide social studies summative; local and graduation-credit driven.',
        highSchool: 'Smarter Balanced grade 11 is the only high-school ELA/math statewide test; Biology 1 EOC for science.',
      },
      bandFocus: {
        'K-5': 'CCSS foundational staircase; Performance Task genre from grade 3; NGSS cluster-based science (grade 5 blueprint lists 5-PS1-1–4, 5-PS2); HCSSS inquiry with Hawaiian history and culture as core.',
        '6-8': 'Argument writing from sources; ratios → expressions → linear functions; grade 8 HSA science; HCSSS inquiry continuing with Hawaiian content integrated.',
        '9-12': '24 credits: 4 ELA (incl. Expository Writing 0.5), 4 social studies (U.S. History & Government, World History & Culture, Modern History of Hawaiʻi 0.5, Participation in a Democracy 0.5, elective), 3 math (Algebra 1, Geometry, elective), 3 science (Biology 1 + 2), 2 world language/fine arts/CTE/JROTC, 1 PE, 0.5 health, 0.5 Personal Transition Plan, 6 electives. Academic Honors needs 4 math incl. Algebra 2 and a beyond-Algebra-2 course.',
      },
      priorities: 'HSA science uses item clusters — practise multi-question scenario tasks. Modern History of Hawaiʻi and Participation in a Democracy are graduation requirements. Hawaiian sovereignty and identity are core content.',
      misconceptions: [
        'Calling HCSSS "C3".',
        'Treating Hawaiian history and culture as supplementary rather than core.',
        'Over-investing in math Performance Task strategy when the current blueprint omits it.',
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
      framework: 'B.E.S.T. Standards for ELA and Mathematics (adopted 2020) — explicitly replaced Common Core',
      science: 'Next Generation Sunshine State Standards (NGSSS) for Science — not NGSS',
      socialStudies: 'Florida State Academic Standards for Social Studies (NGSSS, 2024 edition) — not C3',
      note: 'Florida is a fully independent-standards state. B.E.S.T. is not CCSS; NGSSS is not NGSS and not C3. Benchmark codes are the diagnostic tool: MA.912.AR.2.5 (B.E.S.T. math), SC.912.L.14.3 / SS.912.A.1.2 (NGSSS).',
      doNotSay: 'Never say Common Core, NGSS or C3 in a Florida context. Say B.E.S.T. for ELA/math and NGSSS for science/social studies.',
      assessments: {
        elMath: 'FAST (Florida Assessment of Student Thinking): ELA Reading grades 3-10, Math grades 3-8. Three windows: PM1 (Aug-Sep, baseline), PM2 (Dec-Jan, diagnostic), PM3 (May, accountability score).',
        science: 'Statewide Science Assessment grades 5 and 8; Biology 1 EOC (30% of course grade).',
        socialStudies: 'Civics EOC grade 7 (passing required to advance to grade 9); U.S. History EOC grade 11.',
        highSchool: 'Grade 10 FAST ELA (Level 3+) and Algebra 1 EOC (Level 3+, or ACT Math 16 / SAT Math 420 / PERT concordant) are graduation requirements. Geometry EOC 30% of course grade.',
      },
      bandFocus: {
        'K-5': 'B.E.S.T. Foundations strand (K-5 staircase, cursive writing grades 3-5); direct-application math with Financial Literacy strand from grade 5; NGSSS science with Nature of Science; NGSSS social studies strands incl. African American History, Holocaust Education, Financial Literacy from grade 4.',
        '6-8': 'Rhetoric strand begins grade 6; FAST math procedural fluency; NGSSS science grade 8; Civics EOC grade 7 is the key accountability point.',
        '9-12': '24-credit diploma: 4 ELA, 4 math (Algebra 1 + Geometry), 3 science (Biology 1), 3 social studies (World History, U.S. History, U.S. Government 0.5, Economics with Financial Literacy 0.5), 1 fine arts/CTE, 1 PE, 8 electives. Grade 10 FAST ELA and Algebra 1 EOC required.',
      },
      priorities: 'FAST Level 3 = "On Grade Level" and the graduation line. PM1/PM2 are diagnostics — intervene before PM3. EOCs are 30% of final course grade.',
      misconceptions: [
        'Calling B.E.S.T. Common Core, or NGSSS NGSS/C3.',
        'Treating FAST as a single spring test rather than three progress-monitoring windows.',
        'Teaching beyond NGSS assessment boundaries (e.g. atomic-scale mechanisms in 5-PS1-1, which are explicitly excluded).',
        'Ignoring Nature of Science benchmarks in NGSSS science.',
      ],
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
      framework: 'Georgia K–12 English Language Arts Standards (approved 2023, fully implemented 2025–26) and Georgia K–12 Mathematics Standards (adopted 2021, implemented 2023–24) — GSE ELA is deprecated',
      science: 'Georgia Standards of Excellence (GSE) for Science — three-dimensional, implemented 2017–18',
      socialStudies: 'Georgia Standards of Excellence (GSE) for Social Studies',
      note: 'Georgia is mid-transition. ELA changed in 2025–26 and math in 2023–24. Check the student’s materials for outdated GSE ELA or pre-2021 math. Never call these Common Core.',
      doNotSay: 'Do not call ELA "GSE ELA" (deprecated) or any of these Common Core.',
      assessments: {
        elMath: 'Georgia Milestones EOG ELA and Math grades 3–8 (ELA revised 2025–26). EOC American Literature & Composition; Algebra: Concepts & Connections; Geometry: Concepts & Connections.',
        science: 'Georgia Milestones EOG Science grades 5 and 8; EOC Biology.',
        socialStudies: 'Georgia Milestones EOG Social Studies grade 8 only; EOC United States History.',
        highSchool: 'EOCs are the final exam for their courses and count toward course grade via Grade Conversion Score. Four achievement levels: Beginning, Developing, Proficient, Distinguished Learner.',
      },
      bandFocus: {
        'K-5': 'Science of Reading-aligned ELA with Extended Writing Tasks in grades 3 and 5; flexible math strategies over a single algorithm; GSE science through phenomena; GSE social studies strands incl. map-and-globe and information-processing skills.',
        '6-8': 'Arguments from sources; proportional reasoning then linear functions; GSE science grade 8; grade 8 social studies EOG is the only middle-school social studies test.',
        '9-12': '23 credits: 4 ELA, 4 math (Algebra, Geometry, Advanced Algebra + 1), 4 science (Biology, Physical Science/Physics, Chemistry/Earth Systems/Environmental + 1), 3 social studies (World History, U.S. History, American Government 0.5, Personal Finance & Economics 0.5), 3 CTAE/Fine Arts/World Language, 1 Health/PE, 4 electives. Four-year college admission needs two units of the same world language.',
      },
      priorities: 'EOC preparation is course-grade preparation. Use the Georgia Milestones blueprint to allocate review time by reporting category. Proficient Learner is the grade-level target.',
      misconceptions: [
        'Using deprecated GSE ELA materials in a 2025–26 classroom.',
        'Treating Georgia math as Common Core-derived when it is the 2021 state-specific standard.',
        'Reciting dates instead of analysing primary sources on the grade 8 social studies EOG and U.S. History EOC.',
      ],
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
