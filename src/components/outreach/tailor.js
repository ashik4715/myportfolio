// Reorders the CV for one professor by keyword overlap. It never adds or
// rewrites content, so a tailored CV can only say what masterProfile.json says.
const normalise = (value) => ` ${String(value).toLowerCase().replace(/[^a-z0-9#+]+/g, ' ')} `;

export function overlap(keywords, target) {
  const haystack = normalise(target);
  // Leading space only, so "robot" also matches "robotics".
  return keywords.filter((k) => haystack.includes(normalise(k).trimEnd())).length;
}

export function tailorProfile(profile, professor) {
  const target = (professor?.papers || []).map((p) => `${p.title} ${p.abstract} ${p.topic}`).join(' ');
  const rank = (items) =>
    items
      .map((item, index) => ({ item, index, score: overlap(item.keywords, target) }))
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .map(({ item }) => item);
  return {
    ...profile,
    researchInterests: rank(profile.researchInterests),
    publications: rank(profile.publications),
    skills: rank(profile.skills),
    experience: profile.experience.filter((e) => e.includeInCv),
  };
}

export const lastName = (name = '') => name.trim().split(/\s+/).pop() || 'Professor';

export const cvFileName = (professor) =>
  `CV_Ashikur_Rahman_${lastName(professor?.name).normalize('NFD').replace(/[^A-Za-z-]/g, '')}.pdf`;
