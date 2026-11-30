/**
 * Strips LaTeX / math-mode markup from AI replies so they render as plain text.
 * Safety net for when the model ignores the "no LaTeX" prompt instruction.
 */
export function stripLatex(text: string): string {
  if (!text) return text;
  let s = text;
  // Remove $$...$$ blocks
  s = s.replace(/\$\$[\s\S]*?\$\$/g, (m) => m.replace(/\$\$/g, '').trim());
  // Remove $...$ inline math
  s = s.replace(/\$([^$]+)\$/g, '$1');
  // Remove common LaTeX commands
  s = s.replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1)/($2)');
  s = s.replace(/\\sqrt\{([^}]*)\}/g, 'sqrt($1)');
  s = s.replace(/\\sqrt\[(\d+)\]\{([^}]*)\}/g, 'sqrt[$1]($2)');
  s = s.replace(/\\lim_\{([^}]*)\}/g, 'lim($1)');
  s = s.replace(/\\sum_\{([^}]*)\}\^\{([^}]*)\}/g, 'sum($1 to $2)');
  s = s.replace(/\\int_\{([^}]*)\}\^\{([^}]*)\}/g, 'int($1 to $2)');
  s = s.replace(/\\cdot/g, '*');
  s = s.replace(/\\times/g, 'x');
  s = s.replace(/\\pm/g, '+/-');
  s = s.replace(/\\neq/g, '!=');
  s = s.replace(/\\leq/g, '<=');
  s = s.replace(/\\geq/g, '>=');
  s = s.replace(/\\infty/g, 'infinity');
  s = s.replace(/\\alpha/g, 'alpha');
  s = s.replace(/\\beta/g, 'beta');
  s = s.replace(/\\theta/g, 'theta');
  s = s.replace(/\\pi/g, 'pi');
  s = s.replace(/\\Delta/g, 'Delta');
  s = s.replace(/\\nabla/g, 'nabla');
  // Remove remaining backslash commands
  s = s.replace(/\\[a-zA-Z]+/g, '');
  // Remove curly braces that were part of LaTeX
  s = s.replace(/\{([^}]*)\}/g, '$1');
  // Clean up double spaces
  s = s.replace(/\s{2,}/g, ' ');
  return s;
}
```<|end|><|start|>write to=assistant<|channel|>analysis<|message|>Created file successfully: Documents/GitHub/nnnnnn/mytutorza---personalized-south-african-ai-tutor/src/services/cleanText.ts

Now I need to apply this in the TutoringAgentTab where AI replies are displayed. Let me find where `aiReplyText` is set and where messages are rendered.

Actually, let me apply it at the point where the reply is received, so it's cleaned before being added to messages. Let me find that.<|end|><|start|>start_tool_calls_for_task_management<|channel|>analysis <|constrain|>xml<|message|><rfl:parameter name="path">
C:\Users\Lunga Manana\Documents\GitHub\nnnnnn\mytutorza---personalized-south-african-ai-tutor\src\components\TutoringAgentTab.tsx