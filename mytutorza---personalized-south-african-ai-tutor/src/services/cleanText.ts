/**
 * Gentle cleanup: only strips $...$ and $$...$$ math-mode delimiters.
 * Does NOT mangle normal text, backslashes, or braces.
 */
export function stripLatex(text: string): string {
  if (!text) return text;
  let s = text;
  // Remove $$...$$ block math delimiters (keep inner text)
  s = s.replace(/\$\$([\s\S]*?)\$\$/g, '$1');
  // Remove $...$ inline math delimiters (keep inner text)
  s = s.replace(/\$([^$\n]+)\$/g, '$1');
  return s;
}
