export function stripLatex(text: string): string {
  if (!text) return text;
  let s = text;
  s = s.replace(/\$\$[\s\S]*?\$\$/g, (m) => m.replace(/\$\$/g, '').trim());
  s = s.replace(/\$([^$]+)\$/g, '$1');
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
  s = s.replace(/\\[a-zA-Z]+/g, '');
  s = s.replace(/\{([^}]*)\}/g, '$1');
  s = s.replace(/\s{2,}/g, ' ');
  return s;
}
