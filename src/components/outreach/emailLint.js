export const SLOT = '[MANUAL_INSIGHT_SLOT]';

const CLICHES = [
  'hope this email finds you', 'hope this finds you', 'delve', 'esteemed', 'groundbreaking', 'passionate',
  'thrilled', 'aligns seamlessly', 'aligns perfectly', 'aligns well', 'cutting-edge', 'deeply impressed',
  'keen interest', 'leverage', 'tapestry', 'renowned', 'honored to', 'i am writing to express',
];

export const wordCount = (text) => (text.replace(SLOT, '').match(/\S+/g) || []).length;

export function lintEmail(body) {
  const lower = body.toLowerCase();
  const words = wordCount(body);
  const warnings = CLICHES.filter((c) => lower.includes(c)).map((c) => `Cliché: "${c}"`);
  if (words > 170) warnings.push(`${words} words. Aim for about 130.`);
  if (/\bc?gpa\b/.test(lower)) warnings.push('Mentions your GPA. Leave that to the CV.');
  // Matches any bracketed capitals so a half-deleted slot is caught too.
  const blocked = /\[[A-Z_ ]{4,}\]?|MANUAL_INSIGHT_SLOT/.test(body);
  return { words, warnings, blocked };
}

export const signature = (p) =>
  `Regards,\n${p.name}\n${p.headline}\n${p.email}\nGoogle Scholar: ${p.links.scholar}\nPortfolio: ${p.links.portfolio}`;
