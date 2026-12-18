/**
 * Learner-facing display names for the personalisation profile.
 *
 * The internal profile values (archetype / modality / pace) stay exactly as
 * computed — they drive the tutoring engine server-side and are never shown
 * verbatim. These helpers translate them into playful, confidence-building
 * learner names that hint at the trait without naming the underlying method.
 * Display-only: no payload, storage, or AI behaviour changes.
 */

const ARCHETYPE_NAMES: Record<string, string> = {
  'The Leader': 'Captain Momentum',
  'The Collaborator': 'The Team Spark',
  'The Communicator': 'The Story Weaver',
  'The Builder': 'The Precision Architect',
  'The Architect': 'The Precision Architect',
  'The Explorer': 'The Curious Voyager',
  'The Nurturer': 'The Heart Anchor',
  'The Analyst': 'The Deep Thinker',
  'The Strategist': 'The Master Tactician',
  'The Visionary': 'The Big-Picture Dreamer',
  'The Intuitive': 'The Gut-Feeling Genius',
  'The Master Builder': 'The Grand Creator',
  'The Master Teacher': 'The Guiding Light',
  // Element-profile names (same spirit, kept distinct).
  'The Trailblazer': 'Captain Momentum',
  'The Catalyst': 'The Spark Launcher',
};

const ARCHETYPE_BLURBS: Record<string, string> = {
  'The Leader': 'First to start, happiest when leading the charge.',
  'The Collaborator': 'Two heads, endless ideas — you shine with a partner.',
  'The Communicator': 'Ideas click when you say them out loud or write them down.',
  'The Builder': 'Step by step, brick by brick — solid answers, built to last.',
  'The Architect': 'Step by step, brick by brick — solid answers, built to last.',
  'The Explorer': 'New angles keep you hooked; variety is fuel, not distraction.',
  'The Nurturer': 'You remember best when it matters to someone — including you.',
  'The Analyst': 'You love the “why” behind the answer, all the way down.',
  'The Strategist': 'You play the long game: plan, execute, win.',
  'The Visionary': 'You connect dots others don’t even see yet.',
  'The Intuitive': 'Your gut has read the room before the room happened.',
  'The Master Builder': 'Big vision, real-world build — you learn by making.',
  'The Master Teacher': 'Explaining it to someone else is how it becomes yours.',
  'The Trailblazer': 'First to start, happiest when leading the charge.',
  'The Catalyst': 'Your energy gets everyone (including future-you) moving.',
};

export function coolArchetypeName(raw: string | undefined | null): string {
  if (!raw) return 'The Rising Star';
  return ARCHETYPE_NAMES[raw] || 'The Rising Star';
}

export function coolArchetypeBlurb(raw: string | undefined | null, fallback?: string): string {
  if (raw && ARCHETYPE_BLURBS[raw]) return ARCHETYPE_BLURBS[raw];
  return fallback || 'A learner with a style that is all your own.';
}

export function coolArchetypeMonogram(raw: string | undefined | null): string {
  const name = coolArchetypeName(raw);
  const lastWord = name.split(' ').filter(Boolean).pop() || 'Star';
  return lastWord.charAt(0).toUpperCase();
}

const MODALITY_NAMES: Record<string, string> = {
  Visual: 'See-It-Solver',
  Auditory: 'Talk-It-Through Whiz',
  Kinesthetic: 'Hands-On Hustler',
  'Logical-Rule': 'The Logic Ladder',
};

export function coolModalityName(raw: string | undefined | null): string {
  if (!raw) return 'Multi-Tool Learner';
  return MODALITY_NAMES[raw] || 'Multi-Tool Learner';
}

const PACE_NAMES: Record<string, string> = {
  'High Processing Speed': 'Turbo Pace',
  'Methodical / Precision-Paced': 'Steady & Precise Pace',
  'Reflective / Contextual-Paced': 'Deep & Unhurried Pace',
};

export function coolPaceName(raw: string | undefined | null): string {
  if (!raw) return 'Your Own Pace';
  return PACE_NAMES[raw] || 'Your Own Pace';
}

const ELEMENT_PACE_NAMES: Record<string, string> = {
  Fire: 'Sprint & Spark Pace',
  Earth: 'Steady Builder Pace',
  Air: 'Chat & Connect Pace',
  Water: 'Flow & Feel Pace',
};

const ELEMENT_PACE_LINES: Record<string, string> = {
  Fire: 'Short bursts of focus, quick wins, then re-energise.',
  Earth: 'Longer calm blocks, step by step, built to last.',
  Air: 'Talk it through, question it, connect the dots.',
  Water: 'Gentle connections — themes weaving together until it clicks.',
};

export function coolElementPaceName(element: string | undefined | null): string {
  if (!element) return 'Your Pace';
  return ELEMENT_PACE_NAMES[element] || 'Your Pace';
}

export function coolElementPaceLine(element: string | undefined | null, fallback?: string): string {
  if (element && ELEMENT_PACE_LINES[element]) return ELEMENT_PACE_LINES[element];
  return fallback || 'A rhythm that fits how you work best.';
}
