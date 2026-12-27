const SKILLS = ['python', 'java', 'c++', 'javascript', 'typescript', 'html', 'css', 'react', 'next.js', 'node',
  'express', 'mongodb', 'sql', 'mysql', 'postgresql', 'redis', 'git', 'docker', 'kubernetes', 'aws', 'azure',
  'linux', 'django', 'flask', 'fastapi', 'graphql', 'tailwind', 'data structures', 'algorithms', 'machine learning'];

const has = (word, text) =>
  new RegExp(`(?<!\\w)${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\w)`, 'i').test(text);

// Only hiring-style addresses: other addresses in a post are often privacy, support or accessibility desks.
const HR = /\b(?:careers?|jobs?|hr|hiring|talent|recruit(?:ing|ment|er)?|apply|resumes?)(?:[._+-][\w-]+)?@[\w-]+(?:\.[\w-]+)+/i;
const findEmail = text => (String(text).match(HR) || [''])[0].toLowerCase();

function match(j, skills) {
  if (/\b(senior|sr|lead|staff|principal|manager)\b/i.test(j.title)) return null;
  const full = String(j.description || '').replace(/<[^>]+>/g, ' ');
  const hits = skills.filter(s => has(s, `${j.title} ${full}`)).length;
  if (!hits) return null;
  return { url: j.applicationLink, title: j.title, company: j.companyName, description: full.slice(0, 3000),
    email: findEmail(full), location: (j.locationRestrictions || []).join(', ') || 'Worldwide',
    score: Math.round(100 * hits / skills.length) };
}

function learn(jobs, resume) {
  return SKILLS.filter(s => !has(s, resume))
    .map(skill => ({ skill, count: jobs.filter(j => has(skill, `${j.title} ${j.description}`)).length }))
    .filter(x => x.count).sort((a, b) => b.count - a.count).slice(0, 5);
}
module.exports = { SKILLS, has, match, learn };
