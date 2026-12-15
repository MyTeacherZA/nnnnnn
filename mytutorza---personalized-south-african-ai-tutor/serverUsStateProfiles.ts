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
const CCSS_STATES: string[] = [];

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
    arkansas: {
      framework: 'Arkansas Academic Standards for ELA and Mathematics',
      science: 'Arkansas Academic Standards for Science',
      socialStudies: 'Arkansas Academic Standards for Social Studies',
      note: 'ELA/math summative pattern is grades 3-10. Assessment name/blueprint transitioned after ACT Aspire under LEARNS — verify current ADE test name for the year before format drilling.',
      doNotSay: 'Do not name a specific test format without confirming the current ADE assessment for that year.',
      assessments: {
        elMath: 'Arkansas state summative ELA and Mathematics grades 3-10 (verify current assessment name/blueprint post-ACT Aspire transition).',
        science: 'Arkansas state science assessment in tested grades per current ADE schedule (confirm grades/year).',
        highSchool: 'Summative ELA/math through grade 10; HS science tied to coursework per ADE schedule; ACT college-readiness context.',
        socialStudies: 'No routine statewide social studies summative; civics graduation rules class-year dependent.',
      },
      bandFocus: {
        'K-5': 'AR standards foundations; state summative 3-5; elementary science checkpoint per ADE schedule.',
        '6-8': 'State summative 6-8; ratios to linear functions; middle science checkpoint per schedule.',
        '9-12': 'ELA/math summative ends grade 10; course proficiency + ACT context after.',
      },
      priorities: 'Verify current test name and tested science grades for the year. ELA/math run to grade 10.',
      misconceptions: [
        'Assuming grade 8 is the last ELA/math summative year.',
        'Drilling ACT Aspire formats without checking the post-LEARNS assessment.',
        'Guessing exact standard codes instead of verifying via ADE.',
      ],
    },
    california: {
      framework: 'California Common Core State Standards (CA CCSS) for ELA and Mathematics',
      science: 'Next Generation Science Standards (NGSS) as adopted in California (CA NGSS)',
      socialStudies: 'California History-Social Science Framework',
      note: 'CAASPP SBAC grades 3-8 and 11; CAST science 5, 8, and once in HS.',
      doNotSay: 'Use CA CCSS/CA NGSS/CA Framework naming.',
      assessments: {
        elMath: 'CAASPP Smarter Balanced ELA and Mathematics grades 3-8 and 11.',
        science: 'CAST grades 5, 8, and 11/once in HS by science course timing.',
        highSchool: 'Grade 11 CAASPP + CAST HS science timing by course completion.',
        socialStudies: 'No statewide social studies summative.',
      },
      bandFocus: {
        'K-5': 'CA CCSS foundations; CAASPP 3-5; Grade 5 CAST.',
        '6-8': 'CAASPP 6-8 performance tasks; Grade 8 CAST; Integrated Math readiness.',
        '9-12': 'Grade 11 CAASPP; CAST HS once by course timing.',
      },
      priorities: 'Grade 11 still takes SBAC in CA. Confirm HS CAST timing by science course.',
      misconceptions: [
        'Assuming CA HS uses SAT/ACT instead of grade 11 SBAC.',
        'Expecting a statewide social studies test.',
      ],
    },
    colorado: {
      framework: 'Colorado Academic Standards for ELA and Mathematics (Common Core-aligned)',
      science: 'Colorado Academic Standards for Science (NGSS-aligned)',
      socialStudies: 'Colorado Academic Standards for Social Studies',
      note: 'CMAS 3-8; PSAT9/10 and SAT 11 sequence; science 5, 8, HS (confirm HS timing).',
      doNotSay: 'Use Colorado Academic Standards naming, not generic CCSS/NGSS labels.',
      assessments: {
        elMath: 'CMAS ELA and Mathematics grades 3-8. PSAT9 grade 9, PSAT10 grade 10, SAT grade 11.',
        science: 'CMAS Science grades 5, 8, and high school (confirm tested grade/course).',
        highSchool: 'PSAT9 → PSAT10 → SAT sequence replaces CMAS ELA/math after grade 8.',
        socialStudies: 'No statewide social studies CMAS.',
      },
      bandFocus: {
        'K-5': 'Colorado standards; CMAS 3-5; Grade 5 science.',
        '6-8': 'CMAS 6-8; Grade 8 science; algebra readiness.',
        '9-12': 'PSAT/SAT sequence; HS science timing per CDE schedule.',
      },
      priorities: 'Map grade to CMAS vs PSAT vs SAT correctly. Confirm HS science year.',
      misconceptions: [
        'Expecting CMAS ELA/math in high school.',
        'Expecting a statewide social studies CMAS.',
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
      framework: 'Texas Essential Knowledge and Skills (TEKS) for ELAR (current; 2026 literary-works lists phase in 2030-31) and Mathematics (six strands incl. Personal Financial Literacy; review underway)',
      science: 'TEKS for Science (new science TEKS implemented 2025-26; content-specific discipline-based, NOT NGSS three-dimensional)',
      socialStudies: 'TEKS for Social Studies (strands H/G-Civ/Geo-C/E/S; adopted-2026 standards implementation ongoing — confirm version; statutorily embedded TX/U.S./world + govt + PFL)',
      note: 'Fully independent standards (not CCSS/NGSS/C3). STAAR levels Masters/Meets/Approaches (minimum passing)/Did Not Meet. Five EOCs are graduation gates. FHSP 22cr foundation; endorsements/Distinguished 26cr.',
      doNotSay: 'Do not call TEKS Common Core/NGSS/C3; for science teach content mastery, not NGSS phenomena PEs.',
      assessments: {
        elMath: 'STAAR RLA and Mathematics grades 3-8. EOCs: English I, English II, Algebra I. Levels Masters/Meets/Approaches (minimum passing)/Did Not Meet.',
        science: 'STAAR Science grades 5 and 8 only (new 2025-26 TEKS). EOC Biology by course.',
        highSchool: 'FHSP 22cr (4 ELA, 3 Math, 3 Science incl Biology, 3 SS, 2 LOTE, 1 PE, 1 Fine Arts, 5 electives); endorsements 26cr (STEM/Business/Public Svcs/Arts-Humanities/Multidisciplinary +4Math incl AlgII+4Sci) and Distinguished (endorsement+4+4, Top10% marker). HB27: PFL 0.5 satisfies economics req. Five EOCs Approaches+ to graduate.',
        socialStudies: 'STAAR Grade 8 Social Studies + HS U.S. History EOC. Grade 7 Texas History distinctive course.',
      },
      bandFocus: {
        'K-5': 'TEKS ELA/math foundations and process standards; STAAR grades 3-5; Grade 5 science.',
        '6-8': 'STAAR Reading/Math 6-8; Grade 8 science; Algebra I readiness pipeline. Grade 8 Reading/Math promotion stakes.',
        '9-12': 'Five course EOCs (English I/II, Algebra I, Biology, U.S. History) by enrollment year, not by grade alone.',
      },
      priorities: 'Map each EOC to enrolled course year. Approaches = minimum passing, Meets = readiness target. Confirm FHSP vs endorsement/Distinguished track + TEKS version in use.',
      misconceptions: [
        'Calling TEKS Common Core/NGSS/C3, or teaching TX science as NGSS phenomena learning.',
        'Expecting STAAR science in grades 3-4/6-7 (only 5/8 + Biology EOC).',
        'Missing STAAR Grade 8 Social Studies (it IS tested) or Grade 7 Texas History distinctiveness.',
        'Treating EOCs as grade-level tests instead of course tests.',
      ],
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
      framework: 'New York State Next Generation Learning Standards for ELA and Mathematics (adopted Sep 11 2017; assessed from Spring 2021)',
      science: 'New York State P-12 Science Learning Standards (NYSSLS, approved Dec 12 2016; NGSS-based three-dimensional)',
      socialStudies: 'New York State K-12 Social Studies Framework (2014, K-8 revised 2016; C3 Inquiry Arc)',
      note: 'Regents Diploma (22 credits) requires four Regents at 65+ plus a Pathway; Advanced requires nine Regents at 65+ plus a language/arts/CTE sequence. Regents scale: 85+ L4, 65-84 L3 passing, 55-64 L2, <55 L1. ELA Regents Next Generation-aligned from June 2026 (confirm cohort).',
      doNotSay: 'Do not call ELA/math "Common Core"; say NYS Next Generation Learning Standards. Use current science Regents names (Biology, Earth and Space Sciences, Chemistry, Physics), not superseded Living Environment/Earth Science.',
      assessments: {
        elMath: 'NYS Grades 3-8 ELA and Mathematics tests annually (Level 3 Proficient benchmark, Level 4 Advanced). HS Regents ELA/Algebra I/Geometry/Algebra II at 65+, by course.',
        science: 'Grade 5 + Grade 8 Science Tests (Grade 8 = Written + hands-on Performance Test, 3 stations). HS Regents Biology/Earth and Space Sciences/Chemistry/Physics at 65+ by course.',
        highSchool: '22 credits (4 ELA, 4 SS, 3 Science, 3 Math, 0.5 Health, 1 Arts, 1 World Language, 2 PE, 3.5 electives) + 4 Regents 65+ + Pathway. Advanced: 9 Regents 65+ (3 math, 2 science) + sequence. Limited appeal/safety-net rules — confirm NYSED.',
        socialStudies: 'No grades 3-8 test. HS Regents Global History & Geography II + U.S. History & Government (DBQ/thematic essay); pass at least one at 65+ (or approved AP alternative).',
      },
      bandFocus: {
        'K-5': 'Next Generation foundations→complex text (state tests 3-5, Level 3 target; check decoding first); fractions progression; Grade 5 science only; Framework Inquiry Arc SS locally.',
        '6-8': 'Grades 6-8 ELA/Math tests; Grade 8 science with Performance Test; unit-rate→linear functions; accelerated Grade 8 Algebra I Regents track; SS document argument toward Regents.',
        '9-12': 'Course Regents gates (ELA, Algebra I most common) at 65+; DBQ essay SS Regents; Advanced track = 3 math + 2 science Regents.',
      },
      priorities: 'Identify exact Regents exam + cohort standards version. Regents 65+ gates graduation — DBQ/timed essay and Grade 8 performance skills are decisive.',
      misconceptions: [
        'Calling NYS standards Common Core.',
        'Using superseded science Regents names (Living Environment/Earth Science).',
        'Expecting a grades 3-8 social studies test or treating Grade 8 science as a Regents.',
        'Assuming one generic HS test instead of course Regents + Pathway.',
      ],
      courseOverrides: {
        math: { 9: 'Algebra I (Regents)', 10: 'Geometry (Regents)', 11: 'Algebra II (Regents)', 12: 'Precalculus / Advanced Algebra' },
      },
    },
    massachusetts: {
      framework: '2017 Massachusetts Curriculum Frameworks for ELA/Literacy and Mathematics (aligned to, but adapted from, CCSS)',
      science: '2016 Massachusetts Science and Technology/Engineering (STE) Curriculum Framework (NOT NGSS)',
      socialStudies: '2018 Massachusetts History and Social Science Curriculum Framework',
      note: 'MA uses its own 2017/2016/2018 frameworks. ELA/Math share CCSS characteristics but depart in significant ways; science is STE, not NGSS.',
      doNotSay: 'Do not call ELA/Math "Common Core" as the state standard name; say Massachusetts Curriculum Frameworks (2017). Do not call science NGSS; say Massachusetts STE Framework (2016).',
      assessments: {
        elMath: 'MCAS ELA and Mathematics: grades 3-8 and grade 10 (verified official).',
        science: 'MCAS Science and Technology/Engineering (STE): grades 5 and 8 (verified official).',
        highSchool: 'High school MCAS STE: Biology and Introductory Physics (also other STE course tests by pathway, e.g., Chemistry/Technology-Engineering); administered in high school (typically grade 9/10 by course). Grade 10 ELA and Math MCAS administered.',
        socialStudies: 'MCAS Civics: grade 8 (end-of-course assessment + state performance task component; verified official). No other statewide social studies summative.',
      },
      bandFocus: {
        'K-5': 'K-2 foundational reading/fluency; grades 3-5 evidence-based reading/writing and MA math domains (fractions 3-5 progression). Grade 5 STE MCAS covers elementary STE (Earth/space, life, physical, engineering design). HSS topics build from local/community to MA/US foundations.',
        '6-8': 'ELA argument/evidence across texts; math ratios (6), expressions/equations (7), linear functions/geometry (8). Grade 8 STE MCAS covers middle-school STE practices + core ideas. Grade 8 Civics MCAS requires founding documents, institutions, rights/responsibilities, media literacy, and civic action/performance task.',
        '9-12': 'Grade 10 MCAS ELA/Math. HS STE MCAS by course (confirm Biology vs Introductory Physics before drilling). HSS follows 2018 framework (US/World History, civics/government); local assessments/credits apply.',
      },
      priorities: 'Identify the exact MCAS tested subject/course (especially HS STE course). Use MA framework language, not generic CCSS/NGSS. For grade 8, prepare both civics content and the performance-task/civic-reasoning component.',
      misconceptions: [
        'Calling MA science standards NGSS (MA uses STE).',
        'Labeling MA ELA/Math as plain Common Core instead of MA Curriculum Frameworks (2017).',
        'Assuming a statewide HS social studies MCAS exists beyond grade 8 civics.',
        'Drilling Biology content for a student taking Introductory Physics (or vice versa) without confirming the course/test.',
        'Stating old MCAS graduation competency-determination rules as current without checking post-2024 DESE graduation guidance.',
      ],
    },
    michigan: {
      framework: 'Michigan K-12 Standards for English Language Arts and Mathematics (Michigan-adopted, CCSS-aligned)',
      science: 'Michigan K-12 Science Standards (MSS, adopted 2015; NGSS-architecture/three-dimensional, but Michigan-named)',
      socialStudies: 'Michigan K-12 Social Studies Standards (2019 revision)',
      note: 'Michigan uses M-STEP for grades 3-7 ELA/Math and for Science/Social Studies at grades 5, 8, 11. Grade 8 uses PSAT 8/9 for ELA/Math accountability; grade 11 uses SAT (MME).',
      doNotSay: 'Do not call science "NGSS" as the state name; say Michigan K-12 Science Standards (MSS). Do not use pre-2019 social studies standards as current.',
      assessments: {
        elMath: 'M-STEP ELA and Math: grades 3-7 (CAT; ELA includes passage-based writing prompt each grade). Grade 8 ELA/Math accountability: PSAT 8/9. Grade 11 ELA/Math accountability: SAT with Essay (MME).',
        science: 'M-STEP Science: grades 5, 8, and 11 only (fixed-form, verified official).',
        socialStudies: 'M-STEP Social Studies: grades 5, 8, and 11 only (fixed-form, aligned to 2019 standards, verified official).',
        highSchool: 'Grade 11 MME: SAT with Essay (ELA/Math) + M-STEP Science + M-STEP Social Studies + WorkKeys.',
      },
      bandFocus: {
        'K-5': 'K-2 foundational skills; grades 3-5 evidence reading + writing prompt practice. Math major-work coherence. Grade 5 is the first M-STEP Science and Social Studies year (2019 SS standards; U.S. History-focused with MI history/civics/geography/economics).',
        '6-8': 'M-STEP ELA/Math in 6-7; grade 8 shifts to PSAT 8/9 for ELA/Math. Grade 8 M-STEP Science and Social Studies assessed. SS sequence: World Geography (6), World History/Geography (7), Integrated U.S. History (8).',
        '9-12': 'No M-STEP ELA/Math after 7; grade 11 SAT/MME covers ELA/Math accountability. M-STEP Science and Social Studies at grade 11. HS SS: World History/Geography, U.S. History/Geography, Civics, Economics (2019 standards).',
      },
      priorities: 'Map the student to the right test by grade (M-STEP vs PSAT 8/9 vs SAT). Do not promise science/social studies M-STEP in grades 3-4 or 6-7. Practice passage-based writing for grades 3-7 ELA.',
      misconceptions: [
        'Expecting M-STEP ELA/Math in grade 8 (grade 8 uses PSAT 8/9 for ELA/Math).',
        'Expecting science or social studies M-STEP in grades 3, 4, 6, or 7.',
        'Calling Michigan science standards plain NGSS instead of Michigan K-12 Science Standards (MSS).',
        'Using pre-2019 social studies standards for current M-STEP social studies alignment.',
      ],
    },
    minnesota: {
      framework: '2020 Minnesota K-12 Academic Standards in English Language Arts; 2007 Minnesota K-12 Academic Standards in Mathematics (currently assessed)',
      science: '2019 Minnesota K-12 Academic Standards in Science',
      socialStudies: '2021 Minnesota K-12 Academic Standards in Social Studies',
      note: 'MN standard years matter. ELA 2020 (MCA-IV/Alt MCA era). Science 2019 (MCA-IV/Alt MCA). Math currently assessed on 2007 standards (MCA-III/MTAS) while 2022 math standards transition is separate.',
      doNotSay: 'Do not use 2010 ELA or 2009 science as current standard names. Do not claim a statewide MCA social studies test.',
      assessments: {
        elMath: 'Reading MCA/MTAS: grades 3-8 and 10. Mathematics MCA/MTAS: grades 3-8 and 11 (verified official).',
        science: 'Science MCA/Alt MCA: grades 5, 8, and once in high school (life science/biology year, grades 9-12 depending on course timing) (verified official).',
        socialStudies: 'No statewide MCA social studies summative; locally assessed under 2021 standards.',
        highSchool: 'Reading grade 10, Math grade 11, Science once in HS life science year. MTAS/Alt MCA for eligible students in same grade/subject pattern.',
      },
      bandFocus: {
        'K-5': 'ELA 2020 strands (Reading, Writing, LSVEI) with foundational skills K-5. Math 2007 assessed strands. Grade 5 Science MCA is first statewide science checkpoint. Social studies local.',
        '6-8': 'Reading MCA 6-8, Math MCA 6-8. Grade 8 Science MCA. Embed disciplinary literacy; use phenomena/evidence in science. SS inquiry/civics locally assessed.',
        '9-12': 'Reading MCA grade 10; Math MCA grade 11; Science MCA once in HS during life science/biology course (confirm timing). No statewide SS MCA.',
      },
      priorities: 'Check HS science timing (life science course year). Use 2020 ELA / 2019 Science / 2021 SS / 2007-assessed Math naming. No social studies MCA.',
      misconceptions: [
        'Expecting a statewide social studies MCA.',
        'Giving Math MCA in grade 10 or Reading MCA in grade 11 (it is the opposite).',
        'Assuming HS science is grade 11 by default (it is taken in the life science/biology course year).',
        'Using old 2010 ELA or 2009 science standards as current.',
      ],
    },
    mississippi: {
      framework: 'Mississippi College- and Career-Readiness Standards (MS CCRS) for ELA and Mathematics',
      science: 'Mississippi College- and Career-Readiness Standards (MS CCRS) for Science (2018)',
      socialStudies: 'Mississippi College- and Career-Readiness Standards (MS CCRS) for Social Studies (2022)',
      note: 'Use MS CCRS naming. MAAP is the state assessment program.',
      doNotSay: 'Do not call standards generic Common Core/NGSS without the MS CCRS label. Do not assume U.S. History EOC is currently administered without checking current-year MDE schedule.',
      assessments: {
        elMath: 'MAAP ELA and Mathematics: grades 3-8 (verified official).',
        science: 'MAAP Science: grades 5 and 8. Biology MAAP End-of-Course in high school (verified official).',
        highSchool: 'MAAP EOCs: Algebra I, English II, Biology. U.S. History EOC was historically administered but not administered in 2025-26 per MDE reporting; confirm current year.',
        socialStudies: 'No statewide social studies MAAP in grades 3-8; U.S. History EOC status year-dependent (not 2025-26).',
      },
      bandFocus: {
        'K-5': 'Foundational ELA skills and evidence reading; math coherence/fractions 3-5. Grade 5 MAAP Science assessed. Social studies local (MS CCRS 2022).',
        '6-8': 'MAAP ELA/Math 6-8; ratios/expressions/linear readiness. Grade 8 Science MAAP assessed. Grade 8 math is Algebra I readiness pivot.',
        '9-12': 'High-stakes EOCs: English II, Algebra I, Biology. Align tutoring to tested course standards; confirm U.S. History EOC status for current year.',
      },
      priorities: 'EOC readiness (Algebra I, English II, Biology). Grade 8-to-Algebra I math pipeline. Use MS CCRS labels.',
      misconceptions: [
        'Assuming a current statewide U.S. History EOC without checking the year (not administered 2025-26).',
        'Expecting statewide social studies MAAP in grades 3-8.',
        'Treating MS standards as unnamed Common Core rather than MS CCRS.',
      ],
    },
    missouri: {
      framework: 'Missouri Learning Standards (MLS) for English Language Arts and Mathematics (2016)',
      science: 'Missouri Learning Standards (MLS) for Science (2016)',
      socialStudies: 'Missouri Learning Standards (MLS) for Social Studies (2016)',
      note: 'Use Missouri Learning Standards (MLS) naming. MAP is the assessment program.',
      doNotSay: 'Do not brand as Common Core/NGSS; say Missouri Learning Standards (MLS).',
      assessments: {
        elMath: 'MAP Grade-Level ELA and Mathematics: grades 3-8 (verified official).',
        science: 'MAP Grade-Level Science: grades 5 and 8 (verified official).',
        highSchool: 'Required EOCs: Algebra I, English II, Biology, Government. If Algebra I completed before HS, Algebra II is required for accountability. Optional EOCs include American History, English I, Geometry, Physical Science, Algebra II etc.',
        socialStudies: 'Government EOC required. American History EOC optional (not required). No grade 3-8 statewide social studies MAP.',
      },
      bandFocus: {
        'K-5': 'MLS foundations in ELA/math; MAP ELA/Math 3-5. Grade 5 Science MAP assessed.',
        '6-8': 'MAP ELA/Math 6-8; ratios to linear functions progression. Grade 8 Science MAP. Prepare for HS EOC course pathways.',
        '9-12': 'Required EOCs drive priorities: English II, Algebra I/II pathway, Biology, Government. English II includes passage-based writing prompt.',
      },
      priorities: 'Know required vs optional EOCs. Government (not American History) is required SS EOC. Check Algebra I timing for Algebra II accountability rule.',
      misconceptions: [
        'Treating American History as the required social studies EOC (Government is required).',
        'Assuming no HS math EOC after middle-school Algebra I (Algebra II becomes required for accountability).',
        'Forgetting English II includes a passage-based writing prompt.',
      ],
    },
    montana: {
      framework: 'Montana Content Standards for English Language Arts and Literacy and Mathematics',
      science: 'Montana Content Standards for Science',
      socialStudies: 'Montana Content Standards for Social Studies (Indian Education for All constitutional context)',
      note: 'MAST is Montana’s through-year assessment for ELA/Math grades 3-8. New ELA standards adopted for July 2027 implementation; confirm current assessed standard.',
      doNotSay: 'Do not present 2027 ELA standards as current assessed standards before implementation. Do not ignore IEFA context in Montana social studies.',
      assessments: {
        elMath: 'MAST (Montana Aligned to Standards Through-Year) ELA and Mathematics: grades 3-8 (verified official).',
        science: 'Montana Science Assessment (MSA): grades 5 and 8 (verified official).',
        highSchool: 'ACT with Writing: grade 11 (ELA, mathematics, science) statewide required. DLM alternates for eligible students (ELA/Math 3-8,11; Science 5,8,11).',
        socialStudies: 'No statewide social studies summative.',
      },
      bandFocus: {
        'K-5': 'MAST ELA/Math 3-5. Grade 5 MSA science. Build Montana Content Standards foundations and IEFA-aware social studies locally.',
        '6-8': 'MAST ELA/Math 6-8 through-year windows; use as diagnostic. Grade 8 MSA science.',
        '9-12': 'ACT with Writing grade 11 covers ELA/math/science. Social studies local per Montana standards/IEFA.',
      },
      priorities: 'Map to MAST windows (through-year). Grade 11 ACT prep. Confirm ELA standard version in use (current vs 2027 implementation).',
      misconceptions: [
        'Expecting a statewide social studies test.',
        'Treating MAST as a single end-of-year-only event (it is through-year).',
        'Assuming HS science is a separate MSA in grade 11 (ACT with Writing includes science).',
      ],
    },
    nebraska: {
      framework: 'Nebraska College and Career Ready Standards for English Language Arts and Mathematics (state-specific, not Common Core)',
      science: 'Nebraska College and Career Ready Standards for Science (state-specific)',
      socialStudies: 'Nebraska Social Studies Standards',
      note: 'Nebraska uses NSCAS. Standards are Nebraska CCR, not Common Core/NGSS branding.',
      doNotSay: 'Do not call Nebraska standards Common Core or NGSS.',
      assessments: {
        elMath: 'NSCAS ELA and Mathematics: grades 3-8 (verified official).',
        science: 'NSCAS Science: grades 5 and 8 (verified official).',
        highSchool: 'ACT administered as part of NSCAS for grade 11 (statewide). NSCAS-AA alternate: ELA/Math 3-8,11; Science 5,8,11.',
        socialStudies: 'No statewide social studies NSCAS summative.',
      },
      bandFocus: {
        'K-5': 'NSCAS ELA/Math 3-5. Grade 5 science assessed. Nebraska CCR foundations.',
        '6-8': 'NSCAS ELA/Math 6-8. Grade 8 science assessed. Build ACT-readiness skills gradually.',
        '9-12': 'Grade 11 ACT (NSCAS) is HS measure; include ACT reading/writing/math/science reasoning.',
      },
      priorities: 'Use Nebraska CCR naming. Grade 11 ACT prep. No SS statewide test.',
      misconceptions: [
        'Calling Nebraska standards Common Core.',
        'Expecting a statewide social studies NSCAS test.',
      ],
    },
    nevada: {
      framework: 'Nevada Academic Content Standards (NVACS) for ELA and Mathematics (CCSS-aligned)',
      science: 'Nevada Academic Content Standards (NVACS) for Science (NGSS-aligned)',
      socialStudies: 'Nevada Academic Content Standards for Social Studies',
      note: 'Use NVACS naming. SBAC for ELA/Math 3-8; Nevada Science 5,8,HS; ACT grade 11.',
      doNotSay: 'Do not omit NVACS naming in favor of generic CCSS/NGSS labels.',
      assessments: {
        elMath: 'Smarter Balanced (SBAC) ELA and Mathematics: grades 3-8 (verified official).',
        science: 'Nevada Science Assessment: grades 5, 8, and once in high school (verified official).',
        highSchool: 'ACT required for grade 11. NAA alternate for eligible students (3-8,11 ELA/Math; 5,8,11 science).',
        socialStudies: 'No statewide social studies summative.',
      },
      bandFocus: {
        'K-5': 'SBAC ELA/Math 3-5. Grade 5 Nevada Science assessed.',
        '6-8': 'SBAC ELA/Math 6-8. Grade 8 Nevada Science assessed.',
        '9-12': 'ACT grade 11. Nevada Science once in HS (confirm course timing).',
      },
      priorities: 'Grade 11 ACT. Confirm HS science timing. Use NVACS names.',
      misconceptions: [
        'Assuming HS science is only grade 11 (it is once in HS; timing may vary).',
        'Expecting statewide social studies summative.',
      ],
    },
    newhampshire: {
      framework: 'New Hampshire College and Career Ready Standards for ELA and Mathematics (CCSS-aligned)',
      science: 'New Hampshire College and Career Ready Science Standards (NGSS-based, three-dimensional)',
      socialStudies: 'New Hampshire Social Studies standards/framework (state-specific)',
      note: 'NH SAS for ELA/Math 3-8 and Science 5,8,11. SAT School Day grade 11 for ELA/Math.',
      doNotSay: 'Do not call science "just NGSS" without NH CCR Science naming; do not confuse civics graduation test with NH SAS social studies.',
      assessments: {
        elMath: 'NH SAS ELA and Mathematics: grades 3-8. SAT School Day grade 11 for ELA/Math (verified official).',
        science: 'NH SAS Science: grades 5, 8, and 11 (verified official).',
        highSchool: 'Grade 11 takes SAT School Day (ELA/Math) and NH SAS Science.',
        socialStudies: 'No NH SAS social studies summative. Civics graduation requirement: U.S. naturalization civics test (70%+).',
      },
      bandFocus: {
        'K-5': 'NH SAS ELA/Math 3-5. Grade 5 NH SAS Science.',
        '6-8': 'NH SAS ELA/Math 6-8. Grade 8 NH SAS Science. Build civics knowledge.',
        '9-12': 'Grade 11 SAT + NH SAS Science. Complete civics test graduation requirement.',
      },
      priorities: 'Grade 11 has both SAT and NH SAS Science. Track civics graduation requirement separately.',
      misconceptions: [
        'Thinking NH SAS includes a social studies test (it does not).',
        'Forgetting grade 11 takes NH SAS Science in addition to SAT.',
      ],
    },
    newjersey: {
      framework: '2023 New Jersey Student Learning Standards for ELA (NJSLS-ELA, adopted Oct 4 2023, implemented Sep 2024) and Mathematics (NJSLS-M, 2023 revision incl. elementary Data Literacy domain)',
      science: '2020 New Jersey Student Learning Standards for Science (NJSLS-S, NGSS-aligned three-dimensional; June 2026 revision of four PEs)',
      socialStudies: '2020 New Jersey Student Learning Standards for Social Studies (NJSLS-SS, adopted June 3 2020, implemented Sep 2022; C3-informed; 6.1 U.S. History, 6.2 World History, 6.3 Active Citizenship)',
      note: 'Two assessment layers: NJSLA accountability vs NJGPA graduation gate (Grade 11, cut 725 ELA + Math for Class of 2026, alternate pathways). 120-credit state minimum; FAFSA/NJAFAA required Classes of 2025-2027 (waiver option).',
      doNotSay: 'Do not call NJ standards "Common Core" (use NJSLS, 2023 ELA/Math revisions) or old NJCCCS. Science is NJSLS-Science, NJ\'s own NGSS-aligned document.',
      assessments: {
        elMath: 'NJSLA-Adaptive (from 2025-26) ELA grades 3-9; Mathematics grades 3-8 + Algebra I/Geometry/Algebra II EOCs. Five levels; Level 4 Meeting Expectations is proficiency benchmark.',
        science: 'NJSLA-Science grades 5, 8, 11 — fixed-form (not adaptive), NGSS-aligned; science uses its own 100-300 scale/proficiency labels.',
        highSchool: 'NJGPA Grade 11 ELA/Math graduation gate (725 both, Class of 2026; retakes/portfolio/substitute pathways). 120 credits min (20 ELA, 15 Math incl Algebra I/Geometry, 15 Science, 15 SS incl 10 U.S./5 World, 20 Health/PE, etc.); FAFSA Classes 2025-2027.',
        socialStudies: 'No statewide social studies assessment; local + 15-credit coursework (10 U.S. History, 5 World History).',
      },
      bandFocus: {
        'K-5': '2023 ELA foundational staircase → complex text (NJSLA-Adaptive 3-5, Level 4 target); 2023 Math incl. Data Literacy domain + fractions progression; Grade 5 NJSLA-S fixed-form phenomena; SS 6.1/6.2/6.3 inquiry locally.',
        '6-8': 'NJSLA-Adaptive 6-8; ratios→expressions→linear functions (rational/irrational moved to HS in 2023 revision); Grade 8 NJSLA-S; SS inquiry/corroboration, no state test.',
        '9-12': 'NJSLA ELA 9 + math EOCs (accountability); NJGPA 11 graduation gate 725; NJSLA-S 11; 120-credit + FAFSA requirements.',
      },
      priorities: 'Never conflate NJGPA (graduation, 725) with NJSLA (accountability). Level 4 = proficiency (Level 3 below line). Data Literacy + HS rational/irrational move are 2023-revision signatures.',
      misconceptions: [
        'Calling NJSLS "Common Core" or using NJCCCS as current.',
        'Treating NJGPA as just another accountability test (it gates graduation).',
        'Assuming NJSLA-Science is adaptive or uses ELA/math five-level labels identically.',
        'Expecting a statewide social studies test.',
        'Forgetting FAFSA/NJAFAA (Classes 2025-2027) and the 120-credit distribution.',
      ],
    },
    virginia: {
      framework: 'Virginia Standards of Learning (SOL) for English and Mathematics',
      science: 'Virginia Standards of Learning (SOL) for Science',
      socialStudies: 'Virginia Standards of Learning (SOL) for History and Social Science',
      note: 'New SOL versions rolled out 2023 Math / 2024 English / 2025 expanded HS Science — match materials to the tested year. SOL verified credits count toward diplomas.',
      doNotSay: 'Do not call these Common Core standards or NGSS; say Virginia SOL.',
      assessments: {
        elMath: 'SOL Reading and Mathematics grades 3-8 (Integrated Reading & Writing components at grades 5 and 8). EOC Reading/Writing; EOC Algebra I, Geometry, Algebra II (or AFDA pathway).',
        science: 'SOL Science grade 5 and grade 8. EOC Biology, Chemistry, or Earth Science by course.',
        highSchool: 'EOCs by course across English, math, science, and history/social science (incl. World Geography, World History I/II, Virginia & U.S. History, Government).',
        socialStudies: 'Virginia Studies SOL (grade 4) and Civics and Economics SOL (grade 8); HS history/social science EOCs by course.',
      },
      bandFocus: {
        'K-5': 'SOL English/Math; Reading/Math tested 3-5; Science tested grade 5 only; Virginia Studies history at grade 4.',
        '6-8': 'Reading/Math 6-8; Science grade 8; Civics and Economics grade 8; grade 8 integrated writing component.',
        '9-12': 'End-of-course SOLs by subject/course; verified credits for diploma types — confirm pathway.',
      },
      priorities: 'Identify the exact SOL course/test (many EOC choices). Confirm SOL version/year and diploma verified-credit needs.',
      misconceptions: [
        'Calling Virginia SOL Common Core/NGSS.',
        'Expecting a grade 4 science SOL (science is grades 5 and 8).',
        'Forgetting Virginia Studies (grade 4) and Civics (grade 8) are SOL-tested.',
        'Assuming a single HS grade-level test instead of EOCs.',
      ],
    },
    newmexico: {
      framework: 'New Mexico Common Core State Standards (NMCCSS) for ELA and Mathematics (full CCSS with NM additions)',
      science: 'New Mexico STEM Ready! Science Standards (NGSS-based three-dimensional, NM adaptations; Instructional Scope 2.0 Spring 2024)',
      socialStudies: 'New Mexico Social Studies Standards (6.29.11 NMAC, effective Feb 22 2022) — six strands incl. Ethnic/Cultural/Identity Studies and standalone Inquiry; C3-aligned',
      note: 'NMBAS: NM-MSSA 3-8 (mostly MC, ~3.25-5 hrs, four levels Novice/Nearing/Proficient/Advanced); SAT School Day 11; ASR science 5/8/11. Graduation transition: Class of 2029+ on 24-unit Diploma of Excellence (HB171/282).',
      doNotSay: 'Do not call science plain NGSS; say NM STEM Ready!. Do not treat Inquiry/Ethnic strands as optional.',
      assessments: {
        elMath: 'NM-MSSA ELA and Mathematics grades 3-8 (Proficient benchmark). Grade 11 SAT School Day (no NM-MSSA in HS).',
        science: 'Assessment of Science Readiness (ASR) grades 5, 8, 11 — three-dimensional NM STEM Ready!.',
        highSchool: 'Class of 2029+: 24 units (4 English, 4 Math incl Algebra I+Geometry — Algebra II NOT required, 4 Science incl lab, 4 Social Science incl NM history + civics/econ, 1 PE, LEA/elective concentration) + Next-Step Plans; competency demo removed. Earlier cohorts differ — confirm entering cohort.',
        socialStudies: 'No statewide summative; six-strand local assessment + graduation coursework.',
      },
      bandFocus: {
        'K-5': 'NMCCSS foundational staircase + fractions progression; NM-MSSA 3-5 selected-response format; ASR grade 5 only; SS six strands incl. Inquiry from Kindergarten.',
        '6-8': 'NM-MSSA 6-8 (disciplinary literacy; unit-rate → linear functions); ASR grade 8 CCC-connected phenomena; SS inquiry/corroboration strands.',
        '9-12': 'SAT 11 (accountability/college readiness, not graduation gate); ASR 11; Diploma of Excellence cohort rules + Next-Step Plans.',
      },
      priorities: 'Confirm graduation cohort before advising (pre-2029 vs Class of 2029+). Science = phenomenon + SEP + CCC; SS = all six strands with standalone Inquiry.',
      misconceptions: [
        'Calling NM science plain NGSS.',
        'Prepping grade 11 for NM-MSSA (SAT instead) or any grade for a SS state test.',
        'Applying new 24-unit diploma rules to earlier cohorts (or Algebra II as required for Class of 2029+).',
        'Covering SS content without Inquiry/source skills.',
      ],
    },
    northdakota: {
      framework: 'North Dakota ELA and Mathematics Content Standards (2023 revisions, implemented 2024-25; ELA aligned to NDCC 15.1-21-12.1 explicit reading; Math domains NO/AR/GM/DPS, HS spans 9-10/11-12)',
      science: 'North Dakota Science Content Standards (adopted Feb 2019; NGSS-aligned three-dimensional with ND Connections)',
      socialStudies: 'North Dakota Social Studies Content Standards (adopted Aug 2019; inquiry/C3-informed, seven strands incl. North Dakota Studies; Native American Essential Understandings required)',
      note: 'ND A+ replaced NDSA in Spring 2025 (new cut scores, not comparable). ACT is district-optional (Grade 11 District Testing; possible Grade 10 accountability substitution) — confirm district practice.',
      doNotSay: 'Do not call ND standards Common Core/NGSS verbatim, and do not use NDSA-era scores/labels. Say ND A+ (2025 onward).',
      assessments: {
        elMath: 'ND A+ ELA and Mathematics grades 3-8 and grade 10 (adaptive, criterion-referenced). Four levels: Novice/Approaching Proficient/Proficient (benchmark)/Advanced; 2025 cuts not comparable to NDSA.',
        science: 'ND A+ Science grades 4, 8, and 10 (three-dimensional).',
        highSchool: 'ND A+ ends grade 10. Graduation 22 units (4 ELA, 3 Math, 3 Science, 3 SS, 1 PE/Health, 3 CTE/WL/Fine Arts, 5 electives) + CS/Cybersecurity unit (Class of 2026+, integration-plan waiver) + 0.5 Financial Literacy; civics test per current ND rules.',
        socialStudies: 'No statewide summative; local assessment + coursework and Native American Essential Understandings.',
      },
      bandFocus: {
        'K-5': '2023 explicit-reading foundations→ND A+ 3-5 (L3 target, decoding first); NO/AR/GM/DPS math incl. fractions progression; Grade 4 is ONLY elementary science test; ND Studies + Essential Understandings SS.',
        '6-8': 'ND A+ 6-8; Grade 8 science; ratios→linear functions (unit-rate repair); DPS distinct; SS seven-strand inquiry/corroboration.',
        '9-12': 'ND A+ grade 10 final year; HS spans 9-10/11-12 (2023 Math); district-option ACT 11; 22-unit + CS/financial-literacy gates.',
      },
      priorities: 'ND A+ only (2025 cuts). Science 4/8/10, endpoint grade 10. SS = seven strands + Essential Understandings, no state test.',
      misconceptions: [
        'Using NDSA name/scores/labels after Spring 2025 (use ND A+ 2025 cuts).',
        'Expecting science at grade 5 or any ND A+ at grade 11.',
        'Treating ACT as universal/state-paid.',
        'Skipping North Dakota Studies/Native American Essential Understandings as optional.',
      ],
    },
    oklahoma: {
      framework: 'Oklahoma Academic Standards (OAS) for ELA (2021, first assessed Spring 2024; statutory classic-lit/nonfiction complete works) and Mathematics (2022, first assessed Spring 2024; statutory standard algorithms + Euclidean geometry fluency)',
      science: 'Oklahoma Academic Standards for Science (OAS-S, 2020; three-dimensional, integrated physical/life from Kindergarten, not NGSS verbatim)',
      socialStudies: 'Oklahoma Academic Standards for Social Studies (inquiry/C3-aligned with PALS integrated throughout; verify current standards year — revision in development)',
      note: 'Current structure: OSTP 3-8 + Grade 11 CCRA (ACT ELA/math + online CCRA Science/U.S. History). Legacy EOI four-exam gate (Algebra I + English II + two of five) is the PRIOR era — confirm cohort before using EOI framing. ACT science is not OAS-S aligned.',
      doNotSay: 'Do not use ACT science as the Oklahoma science proficiency measure.',
      assessments: {
        elMath: 'OSTP ELA and Mathematics grades 3-8 (2021/2022 standards from Spring 2024). Grade 11 CCRA ELA/math via ACT with Writing. Four levels Advanced/Proficient (benchmark)/Basic/lowest (confirm OSDE label for report year).',
        science: 'OSTP Science grades 5 and 8. Grade 11 CCRA Science Content (OAS-S, online, three-dimensional).',
        highSchool: 'Paths: College Prep/Work Ready (default) vs Core Curriculum (signed opt-out), both 23 units recent structure (4 LA, 3 Math, 3 Lab Science, 3 History/Citizenship, WL-or-CT 2 vs 1, Fine Arts/Speech 1, electives); Class of 2030+ Standard Curriculum (HB2672) 4 math + pathway units — confirm cohort. Legacy EOI gate only for prior-era cohorts.',
        socialStudies: 'Grade 11 CCRA U.S. History only; NO Grades 3-8 OSTP social studies. Civics test + Personal Financial Literacy mastery are separate graduation requirements.',
      },
      bandFocus: {
        'K-5': 'OAS foundations; OSTP 3-5; Grade 5 science.',
        '6-8': 'OSTP 6-8; Grade 8 science; algebra readiness.',
        '9-12': 'CCRA/ACT grade 11 structure; OAS-S three-dimensional science prep (not ACT science drilling).',
      },
      priorities: 'Separate ACT (ELA/math) from online CCRA Science/U.S. History. Identify diploma pathway/cohort (incl. legacy-EOI vs CCRA era) first.',
      misconceptions: [
        'Using ACT science scores for OAS-S proficiency.',
        'Expecting Grades 3-8 OSTP social studies (none; CCRA U.S. History Grade 11 only).',
        'Presenting the legacy four-EOI diploma gate as current for recent cohorts.',
        'Calling OAS "Common Core" or OAS-S "NGSS" verbatim; skipping PALS inquiry skills.',
      ],
    },
    oregon: {
      framework: 'Oregon Academic Standards for ELA and Mathematics (Common Core-aligned; ELA revision cycle toward 2026 adoption — confirm version in use)',
      science: '2022 Oregon Science Standards (adopted June 2022; full NGSS adoption with Oregon clarification statements/boundaries, climate-change elevation, localized MS sequence flexibility)',
      socialStudies: '2024 Oregon Social Science Standards (adopted June 2024; C3-aligned Essential Disciplinary Practices; domains Civics/Geography/Economics/History; civics/ethnic-studies/Holocaust-genocide mandates)',
      note: 'OSAS SBAC ELA/math 3-8+11, Science 5/8/11. Essential Skills graduation test-gate SUSPENDED through 2027-28 — OSAS is diagnostic/accountability, not a diploma gate currently. SB3 24-credit graduation (diplomas on/after Jul 1 2025).',
      doNotSay: 'Use Oregon Academic Standards / 2022 Oregon Science / 2024 Oregon Social Science naming; do not brand ELA/math simply "Common Core".',
      assessments: {
        elMath: 'OSAS Smarter Balanced ELA and Mathematics grades 3-8 and grade 11 (CAT + performance task; L3 Proficient benchmark, L2 Basic below line).',
        science: 'OSAS Science grades 5, 8, and 11 (2022 NGSS-aligned three-dimensional clusters; K-5 clarification statements/boundaries).',
        highSchool: 'SB3 24 credits (4 LA incl composition, 3 Math incl Algebra I+, 3 Science lab, 3 SS incl 0.5 Civics, 1 Future Planning, 0.5 Personal Financial Ed, 1 Health, 1 PE) + Personalized Learning; districts may require 26. Essential Skills gate suspended through 2027-28.',
        socialStudies: 'No statewide summative; 2024 standards Essential Disciplinary Practices + civics/ethnic/Holocaust mandates locally assessed.',
      },
      bandFocus: {
        'K-5': 'Oregon standards; SBAC 3-5; Grade 5 science clusters.',
        '6-8': 'SBAC 6-8 incl. performance tasks; Grade 8 science; argument/modeling emphasis.',
        '9-12': 'Grade 11 SBAC + science; local social studies credits.',
      },
      priorities: 'Grade 11 still takes SBAC. Teach CAT vs performance-task genre explicitly. Frame OSAS as diagnostic (Essential Skills gate suspended), graduation = SB3 credits + Personalized Learning.',
      misconceptions: [
        'Assuming Oregon HS uses SAT/ACT instead of SBAC grade 11.',
        'Framing OSAS as a current pass-to-graduate gate (suspended through 2027-28).',
        'Expecting a statewide social studies test.',
        'Ignoring 2024 SS mandates (civics/ethnic studies/Holocaust-genocide) or SB3 Future Planning/financial-ed credits.',
      ],
    },
    rhodeisland: {
      framework: 'Rhode Island Core Standards (RICS) for ELA and Mathematics (endorsed Mar 2021, RIGL 16-22-30; CCSS-aligned; HQCM-aligned materials required)',
      science: 'Next Generation Science Standards (NGSS) — verbatim RI adoption 2013, reaffirmed 2024; three-dimensional',
      socialStudies: 'Rhode Island Social Studies Standards (endorsed Feb 2023, implementation by 2026-27; twelve anchor standards, four domains; Civics Capstone required)',
      note: 'RICAS 440-560, Meeting Expectations (L3) benchmark. Class of 2028+ Readiness-Based Graduation: 4 ELA, 4 Math (Alg I+Geometry+Alg II), 3 Science (2 lab), 3 SS, 2 World Language, 1 addl college-prep, 3 Art/CS/Health-PE credits + Financial Literacy & CS proficiency + Civics Capstone. Earlier cohorts on prior 20-course system — always confirm graduating class.',
      doNotSay: 'Use RI Core Standards naming (not "Common Core" as legal label); NGSS is accurate for science. Do not expect RICAS in high school.',
      assessments: {
        elMath: 'RICAS ELA and Mathematics grades 3-8 (440-560; L4 Exceeding/L3 Meeting benchmark/L2 Partially/L1 Not Meeting). PSAT grade 10; SAT grade 11.',
        science: 'NGSA grades 5 (3-5 band), 8 (6-8 band), 11 (all HS NGSS) — confirm current RIDE cut scores/labels (Meeting benchmark; reported proficiency cut 60 on NGSA scale).',
        highSchool: 'Class of 2028+ Readiness-Based: credits above + Financial Literacy & Computer Science proficiency + Civics Capstone; RIDE-Approved Readiness Pathway substitutions with parental consent. Pre-2028 cohorts on prior system. DLM alternate same map.',
        socialStudies: 'No statewide summative; 2023 standards twelve anchors + Civics Capstone graduation requirement.',
      },
      bandFocus: {
        'K-5': 'RICS/HQCM foundations (decoding first); RICAS 3-5 (L3 Meeting target); Grade 5 NGSA banded phenomena; SS twelve anchors/Civic Guidebook practices locally.',
        '6-8': 'RICAS 6-8; Grade 8 NGSA; ratios→linear functions to Algebra I/II readiness for Class-of-2028 sequence.',
        '9-12': 'PSAT 10/SAT 11 (no RICAS); NGSA 11; Readiness-Based credits + proficiencies (FinLit/CS) + Civics Capstone for Class of 2028+.',
      },
      priorities: 'Confirm graduating class FIRST (pre-2028 vs Readiness-Based 2028+). RICAS ends grade 8; Grade 11 = SAT + NGSA.',
      misconceptions: [
        'Expecting RICAS in grades 9-12.',
        'Expecting a statewide social studies test (Capstone is the gate).',
        'Applying Class-of-2028 readiness rules (4 math incl Algebra II, FinLit/CS proficiency) to earlier cohorts.',
        'Using Common Core as the legal ELA/math label (use RI Core Standards 2021).',
      ],
    },
    southdakota: {
      framework: 'South Dakota Content Standards for ELA and Mathematics (2018; not verbatim CCSS; Oceti Sakowin Essential Understandings integrated)',
      science: 'South Dakota Science Standards (2015; Framework-based three-dimensional NGSS-aligned architecture)',
      socialStudies: 'South Dakota Social Studies Standards (2015; inquiry/C3-embedded; revision in progress — confirm version; SD + Indigenous content core)',
      note: 'ASSESSMENT TRANSITION — confirm year: prior pattern SBA ELA/Math 3-8+11 & SDSA Science 5/8/11 vs SD DOE 2025-26 table (SD-ACT Gr11; Science 5/8 general, alternate incl 11); new ELA assessment Spring 2027 / Math Spring 2028 phased in.',
      doNotSay: 'Do not assert SBA Grade 11, Science Grade 11 inclusion, or new-assessment status without confirming SD DOE schedule for the student\'s year. Do not say "Common Core".',
      assessments: {
        elMath: 'Smarter Balanced ELA and Mathematics grades 3-8 (current era; L3 Meets/Proficient benchmark). Grade 11: SD-ACT in 2025-26 table (prior SBA 11); new ELA/Math assessments described Spring 2027/2028 — confirm year.',
        science: 'SDSA cluster-based grades 5 and 8 in 2025-26 DOE table (alternate incl. 11; prior years incl. Grade 11 SDSA) — confirm cohort year. Labels Does Not Meet/Approaching/Meets (benchmark)/Exceeds.',
        highSchool: '22 units AR 24:43:11 (4 LA incl literature/American lit, 3 Math incl Alg I+Geometry, 3 Science incl Biology, 3 SS incl U.S. Hist/Gov + 0.5 finance/econ, 1 Fine Arts, electives) + Personal Learning Plan (Gr9-12 all); Advanced/Honors endorsements optional-additional. Confirm Grade 11 test form by year.',
        socialStudies: 'No statewide summative; 2015 inquiry/C3 standards (revision pending) + Oceti Sakowin Essential Understandings core.',
      },
      bandFocus: {
        'K-5': '2018 ELA/Math foundations (decoding/place value first); SBA 3-5 CAT+PT; Grade 5 SDSA clusters only; SS inquiry + Oceti Sakowin locally.',
        '6-8': 'SBA 6-8 CAT+PT; Grade 8 SDSA clusters; unit-rate→linear functions; SS C3 inquiry locally (no test).',
        '9-12': 'Grade 11 form by year (SBA→SD-ACT→future new); 22-unit + Personal Learning Plan gates; endorsements optional.',
      },
      priorities: 'Confirm SD DOE test-by-year FIRST (Gr11 form + SDSA Gr11 inclusion changed). Teach SBA PT + SDSA cluster genres for current cohorts.',
      misconceptions: [
        'Assuming SBA Grade 11 or SDSA Grade 11 continues unchanged across years.',
        'Expecting a statewide social studies test.',
        'Calling SD standards "Common Core" or treating Oceti Sakowin understandings as optional.',
        'Forgetting Personal Learning Plan / 0.5 personal finance-econ requirement.',
      ],
    },
    utah: {
      framework: 'Utah Core Standards for ELA and Mathematics (CCSS-aligned; elementary explicit phonics/spelling/grammar law, Acadience Gr1-3 context)',
      science: 'Utah Science with Engineering Education Standards (SEEd; adopted 2015 Gr6-8, extended 2019 K-5/9-12; NGSS-aligned three-dimensional)',
      socialStudies: 'Utah Core State Standards for Social Studies (2016 Gr7-12 / 2010 K-6; C3-aligned inquiry; dedicated Utah Studies MS course)',
      note: 'RISE ELA/Math 3-8, Writing 5/8 only, Science 4-8 every grade. Aspire Plus Reading/Math/Science 9-10 (English removed Spring 2025; predicted ACT ranges, not a graduation gate); ACT Gr11. Levels Highly/Proficient (benchmark)/Approaching/Below Proficient.',
      doNotSay: 'Use Utah Core/SEEd naming (not plain Common Core/NGSS). Do not drill an Aspire Plus English test (removed 2025) or RISE science in Grade 3.',
      assessments: {
        elMath: 'RISE ELA/Mathematics grades 3-8; Writing grades 5 and 8 only. Aspire Plus Reading Gr9-10 + Math SecMath I (Gr9)/II (Gr10) (English removed Spring 2025); ACT grade 11.',
        science: 'RISE Science grades 4-8 every grade; Aspire Plus Science Gr9-10 (multi-discipline skills, predicted ACT range); ACT science Gr11.',
        highSchool: '24cr R277-700-6 (confirm cohort table): 4 LA, 3 Math SecI-III (Calculus C+ satisfies all), 3 Science (2 foundation areas+1), SS 3.0->3.5 Class2029+ (adds American Constitutional Govt/Citizenship 0.5; elective offset verify), 1.5 Fine Arts, 1.5 PE, 0.5 Health, 1 CTE, 0.5 Digital Studies, 0.5 Gen Financial Literacy. Aspire Plus is diagnostic, not a gate.',
        socialStudies: 'No statewide summative; C3 Inquiry Arc + Utah Studies locally.',
      },
      bandFocus: {
        'K-5': 'Utah Core; RISE 3-5; science begins grade 4; SEEd phenomena/engineering.',
        '6-8': 'RISE 6-8; Grade 8 writing; Secondary Math readiness.',
        '9-10': 'Aspire Plus Reading/Math/Science by course (English removed 2025); grade 11 ACT.',
      },
      priorities: 'Confirm graduating class (SS 3.0 vs 3.5) + current R277-700-6 elective offset. Writing only 5/8; Science every grade 4-8.',
      misconceptions: [
        'Drilling Grade 3 RISE science (starts Grade 4) or an Aspire Plus English test (removed Spring 2025).',
        'Expecting statewide social studies RISE/Aspire test.',
        'Treating Aspire Plus predicted ACT ranges as a graduation gate.',
      ],
    },
    vermont: {
      framework: 'Common Core State Standards (CCSS) for ELA and Mathematics (full adoption in Vermont)',
      science: 'Next Generation Science Standards (NGSS) (adopted 2013, full verbatim adoption)',
      socialStudies: 'C3 Framework for Social Studies State Standards (adopted 2017, full adoption; Vermont K-8 Framework bands K-2/3-5/6-8)',
      note: 'CCSS/NGSS/C3 names ARE legally accurate in Vermont. Graduation is proficiency-based/local (EQS eff. Jul 1 2025): demonstrate proficiency in state content areas + local requirements; local totals vary 16.5-28.5cr, statewide ~22.5cr direction is draft/proposed — confirm district.',
      doNotSay: 'Do not relabel VT standards as state-invented names; CCSS/NGSS/C3 are the adopted frameworks.',
      assessments: {
        elMath: 'VTCAP (Cognia) ELA and Mathematics grades 3-9 (adaptive + performance task; 1500-2000 scale, Proficient benchmark, confirm grade/subject cuts e.g. Gr9 Math 1750 example).',
        science: 'VTCAP Science grades 5 (3-5 band), 8 (6-8 band), and 11 (HS NGSS) — three-dimensional.',
        highSchool: 'VTCAP ELA/math ends grade 9; science grade 11 remains. Graduation = proficiency demonstration (EQS Jul 1 2025) + local requirements; district proficiencies/credit equivalents binding (16.5-28.5cr range today). VTCAP is diagnostic, not a diploma gate.',
        socialStudies: 'No statewide VTCAP social studies; C3 Inquiry Arc locally toward Global Citizenship proficiency + Portrait of a Graduate.',
      },
      bandFocus: {
        'K-5': 'CCSS foundations; VTCAP 3-5; Grade 5 NGSS science.',
        '6-8': 'VTCAP 6-8; Grade 8 science.',
        '9-12': 'Grade 9 VTCAP ELA/math last year; Grade 11 science only.',
      },
      priorities: 'Confirm DISTRICT proficiency/credit requirements first (no single VT credit count). Grade 9 endpoint ELA/math; Science 5/8/11 only.',
      misconceptions: [
        'Expecting VTCAP ELA/math in grades 10-12.',
        'Expecting a statewide social studies test.',
        'Assuming a uniform VT credit total (16.5-28.5 local range; 22.5 is draft direction).',
        'Framing VTCAP as a pass-to-graduate gate (proficiency demonstration is the gate).',
      ],
    },
    washington: {
      framework: 'Washington State K-12 Learning Standards for ELA (CCSS adopted Jul 2011) and Mathematics (CCSS 2011; 2025-26 revision retaining CCSS core — confirm version in use)',
      science: 'Washington State 2013 K-12 Science Learning Standards (WSSLS; verbatim NGSS adopted Nov 2013)',
      socialStudies: 'Washington State K-12 Learning Standards for Social Studies (adopted Sep 2019; C3-aligned skills-foregrounded; tribal sovereignty/RCW 28A.320.170 core)',
      note: 'Graduation = 24 credits + High School & Beyond Plan + ≥1 pathway (SBA ELA 2548 / Math 2595, SAT/ACT, dual credit, CTE sequence, performance-based, combination, transition course). WCAS Gr11 is accountability, not a diploma gate (HB1599).',
      doNotSay: 'CCSS/NGSS labels ARE accurate in WA. Do not present WCAS Grade 11 or SBA alone as the diploma — HSBP + pathway required.',
      assessments: {
        elMath: 'SBA ELA and Mathematics grades 3-8 and grade 10 (CAT+PT; Standard Met L3 benchmark). Gr10 pathway scores ELA 2548 / Math 2595; retakes Gr11-12.',
        science: 'WCAS grades 5, 8, and 11 (three-dimensional clusters, fixed-form; Standard Met benchmark).',
        highSchool: '24cr (17 core + 4 electives + 3 Personalized Pathway Reqs; ≤2 flexible waivable →22) + HSBP + ≥1 pathway. Core incl WA Hist/Gov + US Hist + Civics/Econ 0.5ea; Math Alg1+Geo+1 (CS may sub 3rd); Sci 2 lab+1.',
        socialStudies: 'No statewide summative; 2019 C3-aligned standards + WA State History/beyond coursework.',
      },
      bandFocus: {
        'K-5': 'WA standards; SBA 3-5; Grade 5 WCAS.',
        '6-8': 'SBA 6-8; Grade 8 WCAS; claims-based diagnostics.',
        '9-12': 'SBA grade 10; WCAS grade 11 accountability only.',
      },
      priorities: 'HS SBA is Grade 10 (retakes 11-12 for pathway). WCAS clusters not adaptive. Credits + HSBP + pathway all required.',
      misconceptions: [
        'Treating WCAS Grade 11 as a graduation requirement.',
        'Expecting a first SBA administration in Grade 11 (it is Grade 10; 11-12 = retakes).',
        'Assuming 24 credits alone graduate a WA student (HSBP + pathway still required).',
        'Ignoring tribal sovereignty/nearest-tribe content (RCW 28A.320.170 core).',
      ],
    },
    westvirginia: {
      framework: 'West Virginia College- and Career-Readiness Standards (WVCCRS) ELA 2020 (Policy 2520.1A) and Mathematics 2024 (2520.2B; Mathematical Habits of Mind)',
      science: 'WVCCRS for Science (2022, Policy 2520.3C; NGSS-built three-dimensional PEs)',
      socialStudies: 'WVCCRS for Social Studies (2025, Policy 2520.4; C3 Inquiry Arc operationalized incl. informed action)',
      note: 'No EOCs and NO test-score diploma gate — credits + Personal Education Plan govern. WVGSA adaptive 3-8 (Science 5/8 band); SAT Gr11 free with science score. Golden Horseshoe MS tradition separate from WVGSA (confirm current admin).',
      doNotSay: 'Do not promise a Grade 11 WVGSA, an EOC, or a test-score diploma gate in WV. Say WVCCRS by subject/year.',
      assessments: {
        elMath: 'WVGSA ELA (incl. writing) and Mathematics grades 3-8 (adaptive; Exceeds/Meets benchmark/Partially/DoesNotMeet). Grade 11 SAT School Day.',
        science: 'WVGSA Science grades 5 and 8 (grade-band clusters). Grade 11 SAT science score (data reasoning).',
        highSchool: 'Policy 2510: 22cr prior → 23cr Class2028 (adds Personal Finance Gr11/12): 4 ELA (3 prescribed+1 pers.), 4 Math (2 prescribed AlgI+Geo +2 pers.; CS/DataSci may count pers.), 3 Sci (EarthSpace+Bio +1 pers.), 4 SS (World/US/Civics +1 pers.), 1 PF, 1 PE, 1 Health, 1 Arts, 4 PEP credits. CS credit Class2031+. No test gate.',
        socialStudies: 'No WVGSA SS test; Golden Horseshoe MS WV Studies separate tradition (confirm current admin). 2025 C3 standards inquiry/action.',
      },
      bandFocus: {
        'K-5': 'WV CCR; WVGSA 3-5; Grade 5 science band test.',
        '6-8': 'WVGSA 6-8; Grade 8 science band; Golden Horseshoe preparation.',
        '9-12': 'SAT grade 11 across ELA/math/science context.',
      },
      priorities: 'Separate WVGSA (3-8) from SAT (11); credits+PEP govern graduation. Confirm cohort (22 vs 23cr, PF/CS mandates) + Golden Horseshoe current status.',
      misconceptions: [
        'Expecting WVGSA/EOC/test-score gate in high school (none).',
        'Confusing Golden Horseshoe with a WVGSA social studies test.',
        'Missing Class2028 Personal Finance (Gr11/12) or Class2031 CS credit.',
        'Drilling Math content without Habits of Mind justification.',
      ],
    },
    wisconsin: {
      framework: 'Wisconsin Academic Standards for ELA and Mathematics',
      science: 'Wisconsin Academic Standards for Science (NGSS-based)',
      socialStudies: 'Wisconsin Academic Standards for Social Studies',
      note: 'Forward Exam tests science/social studies at 4 and 8, plus SS at 10. PreACT Secure 9-10, ACT 11. DPI reset performance-level cuts/labels in 2024 (Developing/Approaching/Meeting/Advanced in current reporting) — confirm year-specific labels.',
      doNotSay: 'Do not claim Wisconsin has no social studies state test (Forward SS at 4/8/10).',
      assessments: {
        elMath: 'Forward Exam ELA/Mathematics grades 3-8. PreACT Secure grades 9-10; ACT with Writing grade 11.',
        science: 'Forward Science grades 4 and 8. PreACT/ACT science in HS.',
        highSchool: 'PreACT Secure (9,10) then ACT with Writing (11); Forward SS grade 10 last SS test. Graduation: state-required ELA/math/science/SS course credits within district totals + WI civics test (confirm current passing standard) — confirm district credit total.',

        socialStudies: 'Forward Exam Social Studies grades 4, 8, and 10.',
      },
      bandFocus: {
        'K-5': 'WI standards; Forward 3-5; Science+SS first tested grade 4.',
        '6-8': 'Forward 6-8; Science/SS grade 8.',
        '9-12': 'PreACT/ACT sequence; Forward SS grade 10.',
      },
      priorities: 'First science/SS tests are grade 4. Track Forward SS at 4/8/10 separately.',
      misconceptions: [
        'Expecting first science test at grade 5 (it is grade 4).',
        'Assuming no SS state test in Wisconsin.',
      ],
    },
    wyoming: {
      framework: 'Wyoming Content and Performance Standards for ELA and Mathematics',
      science: 'Wyoming Science Content and Performance Standards',
      socialStudies: 'Wyoming Social Studies Content and Performance Standards',
      note: 'WY-TOPP ELA/math 3-10, Science 4/8/10, Writing 3/5/7/9; ACT grade 11.',
      doNotSay: 'Do not present the constitution exam as a WY-TOPP subject test.',
      assessments: {
        elMath: 'WY-TOPP ELA and Mathematics grades 3-10; Writing grades 3, 5, 7, 9. ACT with Writing grade 11.',
        science: 'WY-TOPP Science grades 4, 8, and 10. ACT science grade 11.',
        highSchool: 'WY-TOPP through grade 10; ACT grade 11 statewide.',
        socialStudies: 'No WY-TOPP summative; U.S./Wyoming constitution exam is a separate graduation requirement.',
      },
      bandFocus: {
        'K-5': 'WY standards; WY-TOPP 3-5; first science grade 4; writing grades 3/5.',
        '6-8': 'WY-TOPP 6-8; writing grade 7; Grade 8 science.',
        '9-12': 'WY-TOPP grade 10 (writing 9, science 10); ACT grade 11.',
      },
      priorities: 'ELA/math run to grade 10 (not 8). Writing and science have restricted grade patterns.',
      misconceptions: [
        'Expecting WY-TOPP to end at grade 8.',
        'Expecting writing tested every year.',
        'Treating constitution exam as WY-TOPP.',
      ],
    },
    northcarolina: {
      framework: 'North Carolina Standard Course of Study (NCSCOS) for ELA (2017, rev. 2019; 2025 revision under final review — confirm district version) and Mathematics (2017, rev. 2019; NC Math 1/2/3 HS sequence)',
      science: 'NCSCOS for Science — 2023 K-12 Science Standards (NGSS-aligned three-dimensional; implemented 2024-25)',
      socialStudies: 'NCSCOS for Social Studies (2021; C3-aligned; five strands: History, Geography, Economics, Civics and Government, Behavioral Sciences)',
      note: 'Five levels: L3 Grade-Level Proficient (minimum), L4 College/Career Ready, L5 Advanced. EOCs English II/Biology/NC Math 1/NC Math 3 count ≥20% of course grade. Future-Ready Core 22 credits + cohort add-ons (Arts course for 2025-26 Grade 9 entrants; Computer Science credit for 2026-27 entrants). CPR required.',
      doNotSay: 'Do not say "Common Core" (use NCSCOS) or plain "NGSS" (use NC Science Standards 2023).',
      assessments: {
        elMath: 'NC EOG Reading and Mathematics grades 3-8 (Grade 8 Math 1 students take EOC). EOC English II, NC Math 1, NC Math 3 by course.',
        science: 'NC EOG Science grades 5 and 8 (new tests from 2024-25 — use current NCDPI ranges). EOC Biology by course.',
        highSchool: 'Future-Ready Core 22cr (4 English, 4 Math NC Math1-3+1, 3 Science, 4 SS incl Founding Principles/EconPF/American/World History, 1 HealthPE+CPR, electives); cohort add-ons above. PreACT 10/ACT 11 (ACT 17 accountability indicator).',
        socialStudies: 'No standalone statewide summative; Founding Principles Civics Literacy is a graduation component.',
      },
      bandFocus: {
        'K-5': 'NCSCOS (confirm 2017 vs adopted 2025 ELA locally); EOG Reading/Math 3-5 (BOG3/Read-to-Achieve context); Grade 5 science (2023 stds); SS five-strand inquiry locally.',
        '6-8': 'EOG 6-8; Grade 8 science; Grade 8 math placement (EOG vs Math 1 EOC) decisive; SS source argument toward HS.',
        '9-12': 'EOCs by course at 20% grade weight (English II, Math 1/3, Biology); ACT sequence; cohort graduation add-ons.',
      },
      priorities: 'Aim Level 4 CCR (Level 3 GLP is minimum; L1-2 below line). Confirm ELA version, Grade 8 math placement, entering cohort, and current science ranges.',
      misconceptions: [
        'Using four-level (not five-level) NC reporting or old science cut scores.',
        'Assuming grade 8 math is always EOG.',
        'Expecting a grades 3-8 social studies test.',
        'Ignoring cohort add-ons (Arts 2025-26 entry; CS credit 2026-27 entry) or CPR.',
      ],
    },
    pennsylvania: {
      framework: 'Pennsylvania Core Standards (PA Core) for ELA and Mathematics (effective Mar 1, 2014; PA-revised CCSS-mirroring standards)',
      science: 'Pennsylvania STEELS Standards (Science, Technology & Engineering, Environmental Literacy & Sustainability; adopted Jan 2022, implemented Jul 1, 2025; NGSS-aligned three-dimensional)',
      socialStudies: 'Pennsylvania Academic Standards for Civics and Government, Economics, Geography, and History (four content areas; Economics updated effective Jul 1, 2026)',
      note: 'PSSA Science grades 5/8 STEELS-aligned (2025 field test no ISRs; 2026 operational). Keystone Proficient = 1500 (Alg I/Literature scales differ above; Biology same pattern) with FIVE graduation pathways incl. composite 4452. Structured-literacy laws (Acts 55/2022, 135/2024, 47/2025) govern early reading.',
      doNotSay: 'Do not say "Common Core" (use PA Core) and do not use pre-STEELS science standards/cuts; science is STEELS, PA\'s own NGSS-aligned document.',
      assessments: {
        elMath: 'PSSA ELA and Mathematics grades 3-8 (incl. Text-Dependent Analysis). Keystone Literature and Algebra I by course.',
        science: 'PSSA Science grades 5 and 8 (STEELS operational 2026; 2025 field test). Keystone Biology by course (Proficient 1500 pattern).',
        highSchool: 'Local credits (commonly 21-26.5; confirm district) + Keystone proficiency via 5 pathways: (1) Proficient each, (2) composite 4452 (≥1 Proficient, none below Basic), (3) alternative assessment/coursework, (4) CTE NOCTI/NIMS, (5) career portfolio (3 evidences). Financial Literacy 0.5 in many districts Class of 2026+.',
        socialStudies: 'No PSSA/Keystone social studies test; locally assessed.',
      },
      bandFocus: {
        'K-5': 'PA Core + structured-literacy law (systematic phonics first); PSSA 3-5 incl. TDA; Grade 5 STEELS science (2025 field-test caveat).',
        '6-8': 'PSSA 6-8; Grade 8 STEELS science; unit-rate→linear functions to Algebra I Keystone.',
        '9-12': 'Keystones Literature/Algebra I/Biology (1500 Proficient direct path); identify among 5 pathways + district credits early.',
      },
      priorities: 'Identify Keystone pathway (direct/composite/alternative/CTE/portfolio) + retakes early. Structured literacy for decoding gaps; phenomena-based STEELS science only.',
      misconceptions: [
        'Expecting PSSA science at grade 4 (now 5 and 8) or using pre-STEELS cuts/materials.',
        'Treating one failed Keystone as a dead end (composite 4452 + 3 other pathways exist).',
        'Expecting a social studies Keystone/PSSA test.',
        'Using whole-language strategies for PA decoding gaps (structured literacy is statutory).',
      ],
    },
    ohio: {
      framework: "Ohio's Learning Standards for ELA (revised Feb 2017) and Mathematics (revised Feb 2017)",
      science: "Ohio's Learning Standards for Science (adopted Feb 2018; three-dimensional Ohio structure, not NGSS verbatim)",
      socialStudies: "Ohio's Learning Standards for Social Studies (adopted Feb 2018; inquiry strands History/Geography/Government/Economics + Historical Thinking & Skills)",
      note: 'Five OST levels Limited/Basic/Proficient (benchmark)/Accomplished (CCR)/Advanced — cuts vary by test/year, confirm ODE tables. Graduation (Class of 2023+): 22 credits + EOC competency points + at least one pathway (ACT/SAT remediation-free, CCP, credential, apprenticeship, military, WorkKeys, diploma seal).',
      doNotSay: 'Do not call Ohio standards Common Core or NGSS; say Ohio\'s Learning Standards. Do NOT claim a Grades 3-8 OST Social Studies test (none — HS EOCs only).',
      assessments: {
        elMath: 'OST ELA and Mathematics grades 3-8. HS EOCs: English Language Arts II, Algebra I, Geometry (or Integrated Math I/II) by course (20% of course grade; confirm current competency scores).',
        science: 'OST Science grades 5 and 8 only. HS Biology EOC after biology instruction.',
        highSchool: '22 credits (4 ELA, 4 Math incl Algebra II/equivalent, 3 Science, 3 SS, electives incl. 0.5 Health/0.5 PE, Financial Literacy embedded) + required EOC competency points + at least one pathway (ACT/SAT/CCP/credential/apprenticeship/military/WorkKeys/diploma seal). Grade 3 ELA: Third Grade Reading Guarantee promotion context — confirm current cut/exemptions.',
        socialStudies: 'NO Grades 3-8 OST Social Studies. HS EOCs only: American History and American Government by course.',
      },
      bandFocus: {
        'K-5': '2017 ELA/Math foundations (Grade 3 Reading Guarantee stakes — target Proficient); OST 3-5; Grade 5 science only; SS strands/Historical Thinking locally (no OST).',
        '6-8': 'OST ELA/Math 6-8; Grade 8 science only; unit-rate→linear functions to Algebra I; SS source-credibility skills locally (no OST).',
        '9-12': 'Course EOCs (ELA II, Algebra I, Geometry/Integrated, Biology, American History, American Government) + 22cr/pathway gates; confirm competency scores by cohort.',
      },
      priorities: 'Map EOC to enrolled course; identify graduation pathway early. ELA II (not I) for Class of 2023+. Confirm ODE cuts/competency + Reading Guarantee rules for the year.',
      misconceptions: [
        'Expecting a Grades 3-8 (or Grade 4/6) OST Social Studies test — none exists; HS EOCs only.',
        'Expecting an ELA I EOC for classes of 2023+ (ELA II is the EOC).',
        'Expecting science OST in grades 3-4/6-7 (only 5 and 8 + Biology EOC).',
        'Assuming 22 credits alone graduate an Ohio student (EOC competency + pathway also required).',
        'Using one grade\'s example cut scores (e.g. 700/725) as universal across tests/years.',
      ],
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
      framework: 'Tennessee Academic Standards for ELA (approved Feb 2019; revision 2029-30) and Mathematics (2023 revision, implemented 2023-24)',
      science: 'Tennessee Academic Standards for Science (2022 revision, implemented 2025-26; three-dimensional phenomenon-based)',
      socialStudies: 'Tennessee Academic Standards for Social Studies (2017 adoption/2019-20 implemented; C3 Practices; seven strands C/E/G/H/P/T/TCA; revision 2027-28)',
      note: '8-year review cycle — confirm version in force. TCAP levels Below/Approaching/On Track (benchmark)/Mastered. EOCs factor into semester grade (district weight commonly 15-25%); ACT/SAT Gr11 required.',
      doNotSay: 'Do not promise a grades 3-5 social studies TCAP (paused; Grade 4 only in some administrations — confirm year). Confirm standards version by subject.',
      assessments: {
        elMath: 'TCAP Achievement ELA and Mathematics grades 3-8. HS EOCs English I/II; Algebra I/Geometry/Algebra II or Integrated Math I/II/III.',
        science: 'TCAP Science grades 3-8 every grade (one subpart/grade; 2022 standards from 2025-26). HS Biology I EOC (Chemistry/Physics EOCs may be offered).',
        highSchool: '22 units incl. Class2028+ 1 CS (substitutable for 4th math/3rd lab): 4 ELA, 4 Math (Alg I/II+Geometry+1; math ≥3 of 4 yrs), 3 Science, 3 SS, 0.5 PE+1 Lifetime Wellness, 0.5 Personal Finance, 2 WL, 1 Fine Arts, 3 Elective Focus. ACT/SAT Gr11; EOCs in semester grades — confirm district/cohort rules.',
        socialStudies: 'TCAP Grades 6-8 (Grade 4 only in some administrations — confirm year). HS U.S. History EOC.',
      },
      bandFocus: {
        'K-5': 'TN standards; TCAP 3-5 in ELA/math/science (science from grade 3).',
        '6-8': 'TCAP 6-8 incl. social studies; writing+reading parts in ELA.',
        '9-12': 'Course EOCs across English, math pathways, Biology, U.S. History.',
      },
      priorities: 'Science every grade 3-8; SS 6-8 only. Confirm standards version (Math2023/Science2022/SS2027-28rev/ELA2029-30rev) + math pathway + EOC grade weight.',
      misconceptions: [
        'Expecting grades 3-5 social studies TCAP (paused; Grade 4 only sometimes).',
        'Expecting science only at 5/8 (TN tests 3-8).',
        'Treating EOCs as standalone cut-score gates (they factor into semester grades; ACT/SAT Gr11 is the separate requirement).',
        'Missing Class-of-2028 CS credit or Personal Finance/Lifetime Wellness requirements.',
      ],
    },
    southcarolina: {
      framework: 'SC College- and Career-Ready (SCCCR) ELA Standards 2024 (approved Jan 17 2023, implemented 2024-25; PLDs) and Mathematics Standards 2023 (strands NR/PAFR/DPSR/MGSR + process standards)',
      science: 'SCCCR Science Standards 2021 (adopted Oct 2020; NGSS-aligned three-dimensional)',
      socialStudies: '2019 SCCCR Standards for Social Studies (inquiry/C3-aligned; coded indicators; Gr4-12 Jan 2019, K-3 May 2019)',
      note: 'EOCEP gateways Algebra 1/Intermediate Algebra/Biology 1/English 2/USHC count 20% of final grade; diploma gates = Biology 1 + USHC course passage. Tested science/SS grades change by proviso (2025-26: Science 4/6 only, no 3-8 SS).',
      doNotSay: 'Do not assume grade 8 science or grade 5/7 social studies is tested in a given year; do not use pre-2024 ELA / pre-2023 Math materials as current.',
      assessments: {
        elMath: 'SC READY ELA and Mathematics grades 3-8 (untimed; ELA text-dependent writing; Math Gr6-8 calculator/no-calculator sections). Levels Exceeds/Meets (benchmark)/Approaches/Does Not Meet. EOCEP English 2 + Algebra 1/Intermediate Algebra (20% grade).',
        science: 'SC READY Science Grades 4 and 6 in 2025-26 (Proviso 1.72 suspended Gr8; historically 4/6/8). EOCEP Biology 1 — diploma gate course.',
        highSchool: '24 units (Reg 43-234, Gr9 entrants 2023-24+: 4 ELA, 4 Math, 3 Science incl Biology 1, 3 SS incl USHC/Econ/Gov, 1 CS, 1 PE/JROTC/Band, 1 WL/CTE, 0.5 Personal Finance, 6.5 electives) + pass Biology 1 & USHC EOCEP courses.',
        socialStudies: 'No Grades 3-8 SC READY SS in 2025-26 (Proviso 1.72; historically 5/7). EOCEP USHC diploma gate course (document-based writing).',
      },
      bandFocus: {
        'K-5': '2024 ELA PLDs→SC READY 3-5 (Meets target, decoding first); 2023 Math strands NR/PAFR/DPSR/MGSR + fractions progression; Grade 4 science (2025-26); SS inquiry locally (no 3-8 test 2025-26).',
        '6-8': 'SC READY 6-8 (calc/no-calc Math); Grade 6 science 2025-26 (Gr8 suspended); SS suspended 2025-26 — teach USHC-bound document argument anyway.',
        '9-12': 'EOCEP gateways at 20% (English 2, Algebra 1/Intermediate, Biology 1, USHC); Biology 1 + USHC are diploma gates; 24-unit table incl CS/PF mandates.',
      },
      priorities: 'Confirm current-year proviso schedule FIRST. Diagnose via ELA PLDs + Math strands. Biology 1/USHC passage = diploma-critical.',
      misconceptions: [
        'Promising grade 8 science or grades 3-8 SS testing in 2025-26 (both suspended by Proviso 1.72).',
        'Using pre-2024 ELA or pre-2023 Math standards/materials as current.',
        'Confusing gateway EOCEPs (20% grade) with diploma gates (only Biology 1 + USHC courses).',
      ],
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
