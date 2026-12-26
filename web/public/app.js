const $ = id => document.getElementById(id);
const el = (tag, text) => Object.assign(document.createElement(tag), { textContent: text ?? '' });
let me, armed = false;

async function api(path, method = 'GET', body) {
  const r = await fetch('/api/' + path, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({ error: 'Too many requests or server error' }));
  if (!r.ok) throw new Error(d.error || 'Request failed');
  return d;
}
const say = t => $('msg').textContent = t;
const on = (id, fn) => $(id).onclick = () => fn().catch(e => say(e.message));

async function load() {
  try { me = await api('me'); } catch { me = null; }
  $('auth').hidden = !!me;
  $('main').hidden = !me;
  if (!me) return;
  for (const k of ['name', 'role', 'resume']) $(k).value = me[k] || '';
  $('skills').value = me.skills.join(', ');
  $('learn').replaceChildren(...me.learn.map(x => el('li', `${x.skill}: asked in ${x.count} saved jobs`)));
  $('jobs').replaceChildren(...me.jobs.map(card));
}

function card(j) {
  const box = el('article'), link = el('a', `${j.title} at ${j.company}`), pick = el('select'), mail = el('a', 'Draft email');
  if (/^https?:/.test(j.url)) Object.assign(link, { href: j.url, target: '_blank', rel: 'noopener' });
  for (const s of ['new', 'applied', 'replied', 'interview', 'offer', 'rejected']) pick.add(new Option(s));
  pick.value = j.status;
  pick.onchange = () => api('jobs/' + j.id, 'PATCH', { status: pick.value }).then(() => say('Saved')).catch(e => say(e.message));
  const body = `Hello,\n\nI am applying for the ${j.title} role at ${j.company}. My skills include ${me.skills.slice(0, 5).join(', ')}. I will attach my resume.\n\nRegards,\n${me.name || ''}`;
  mail.href = `mailto:?subject=${encodeURIComponent('Application: ' + j.title)}&body=${encodeURIComponent(body)}`;
  box.append(link, el('p', `${j.score}% match, ${j.location}`), pick, ' ', mail);
  return box;
}

const creds = () => ({ email: $('email').value, password: $('password').value });
const profile = () => Object.fromEntries(['name', 'role', 'skills', 'resume'].map(k => [k, $(k).value]));
on('register', async () => { await api('register', 'POST', creds()); say(''); await load(); });
on('login', async () => { await api('login', 'POST', creds()); say(''); await load(); });
on('logout', async () => { await api('logout', 'POST'); await load(); });
on('save', async () => { await api('profile', 'PUT', profile()); await load(); say('Profile saved'); });
on('search', async () => { say('Searching...'); const d = await api('search', 'POST'); await load(); say(`Checked ${d.checked}, added ${d.added}`); });
on('remove', async () => {
  if (!armed) { armed = true; return say('Click Delete account again to erase everything.'); }
  armed = false; await api('me', 'DELETE'); await load(); say('Account deleted');
});
load();
