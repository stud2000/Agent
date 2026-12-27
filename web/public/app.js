const $ = id => document.getElementById(id);
const el = (tag, text) => Object.assign(document.createElement(tag), { textContent: text ?? '' });
const STATES = ['new', 'applied', 'replied', 'interview', 'offer', 'rejected'];
let me, tab = 'all', armed = false, mode, timer;

async function api(path, method = 'GET', body) {
  const file = body instanceof FormData;
  const r = await fetch('/api/' + path, { method, headers: file ? {} : { 'Content-Type': 'application/json' },
    body: body && (file ? body : JSON.stringify(body)) });
  const d = await r.json().catch(() => ({ error: 'Too many requests or server error' }));
  if (!r.ok) throw new Error(d.error || 'Request failed');
  return d;
}
function say(t) {
  $('msg').textContent = t; $('msg').hidden = false;
  clearTimeout(timer); timer = setTimeout(() => $('msg').hidden = true, 5000);
}
const on = (id, fn) => $(id).onclick = async () => {
  $(id).disabled = true;
  try { await fn(); } catch (e) { say(e.message); }
  $(id).disabled = false;
};

async function load(fill = true) {
  try { me = await api('me'); } catch { me = null; }
  $('auth').hidden = !!me; $('main').hidden = $('logout').hidden = !me;
  if (!me) return;
  if (fill) { $('name').value = me.name || ''; $('role').value = me.role || ''; $('skills').value = me.skills.join(', '); }
  $('verify').hidden = me.verified;
  $('filetext').textContent = me.hasPdf ? 'Resume uploaded. Click or drop a PDF to replace it.' : 'Click or drop your resume PDF here (max 2 MB)';
  $('quota').textContent = me.mailReady ? `${me.left} emails left today. Only posts with a hiring email can be applied to.` : 'Email sending is not set up yet.';
  const count = s => me.jobs.filter(j => j.status === s).length;
  $('stats').replaceChildren(...[['Jobs', me.jobs.length], ['Applied', count('applied')], ['Interviews', count('interview')], ['Offers', count('offer')]]
    .map(([k, v]) => { const d = el('div', k); d.prepend(el('b', v)); return d; }));
  $('learn').replaceChildren(...me.learn.map(x => el('li', `${x.skill}: asked in ${x.count} saved jobs`)));
  draw();
}

function draw() {
  $('tabs').replaceChildren(...['all', 'with email', ...STATES].map(s => {
    const b = el('button', s);
    b.className = s === tab ? 'on' : '';
    b.onclick = () => { tab = s; draw(); };
    return b;
  }));
  const q = $('filter').value.toLowerCase();
  const list = me.jobs.filter(j => (tab === 'all' || (tab === 'with email' ? j.email : j.status === tab))
    && `${j.title} ${j.company}`.toLowerCase().includes(q));
  $('jobs').replaceChildren(...(list.length ? list.map(card) : [el('p', 'No jobs here yet.')]));
}

function where(location) {
  const list = location.split(', ');
  if (list.length <= 3) return location;
  return list.includes('India') ? `India and ${list.length - 1} other countries` : `${list.length} countries`;
}

function card(j) {
  const box = el('article'), score = el('div'), info = el('div'), pick = el('select');
  const link = el('a', j.title);
  if (/^https?:/.test(j.url)) Object.assign(link, { href: j.url, target: '_blank', rel: 'noopener' });
  score.className = 'score';
  score.append(el('b', `${j.score}%`), el('small', 'match'));
  const mail = el('p', j.email ? `Email ready: ${j.email}` : 'No email in this post. Apply on the job page.');
  mail.className = j.email ? 'ready' : 'muted';
  for (const s of STATES) pick.add(new Option(s));
  pick.value = j.status;
  pick.setAttribute('aria-label', 'Status');
  pick.onchange = async () => {
    try { await api('jobs/' + j.id, 'PATCH', { status: pick.value }); await load(false); say('Saved'); } catch (e) { say(e.message); }
  };
  info.append(link, el('p', `${j.company}, ${where(j.location)}`), mail);
  const actions = el('div'), go = el('button', j.status === 'new' ? 'Apply' : 'Applied');
  actions.className = 'actions';
  go.className = 'primary';
  go.disabled = j.status !== 'new';
  go.onclick = () => applyTo(j, go);
  actions.append(go, pick);
  box.append(score, info, actions);
  return box;
}

// With a hiring email the agent sends it. Otherwise only the job site can take the application.
async function applyTo(j, button) {
  if (!j.email) {
    if (!/^https?:/.test(j.url)) return say('This job has no valid link');
    window.open(j.url, '_blank', 'noopener');
    const note = `Hello,\n\nI am applying for the ${j.title} role at ${j.company}. My skills include ${me.skills.slice(0, 5).join(', ')}.\n\nRegards,\n${me.name || ''}`;
    try { await navigator.clipboard.writeText(note); } catch { return say('Job page opened. Set the status to applied after you submit.'); }
    return say('Job page opened and cover note copied. Set the status to applied after you submit.');
  }
  if (button.textContent !== 'Confirm send') {
    button.textContent = 'Confirm send';
    return say(`Click again to email your resume to ${j.email}`);
  }
  button.disabled = true;
  try {
    const d = await api('apply/' + j.id, 'POST');
    await load(false);
    say(d.sent ? `Application sent to ${j.email}` : d.failed ? 'The email service rejected it. Try again later.'
      : 'Not sent: daily limit reached or you already wrote to this address');
  } catch (e) {
    say(e.message);
    button.disabled = false;
    button.textContent = 'Apply';
  }
}

async function upload(file) {
  if (!file) return;
  const data = new FormData();
  data.append('resume', file);
  say('Reading your resume...');
  try { await api('resume', 'POST', data); await load(false); $('skills').value = me.skills.join(', '); say('Resume saved and skills added'); }
  catch (e) { say(e.message); }
  $('file').value = '';
}
$('file').onchange = () => upload($('file').files[0]);
$('drop').ondragover = e => e.preventDefault();
$('drop').ondrop = e => { e.preventDefault(); upload(e.dataTransfer.files[0]); };
$('filter').oninput = () => draw();

function ask(kind) {
  const list = me.jobs.filter(j => kind === 'apply' ? j.status === 'new' && j.email : j.due);
  if (!list.length) return say(kind === 'apply' ? 'No new jobs with a hiring email' : 'No follow-ups due');
  mode = kind;
  $('who').textContent = `Send to up to ${Math.min(list.length, me.left)}: ${list.map(j => `${j.company} (${j.email})`).join(', ')}`;
  $('confirm').hidden = false;
}
on('apply', async () => ask('apply'));
on('followup', async () => ask('followup'));
on('no', async () => { $('confirm').hidden = true; });
on('yes', async () => {
  say('Sending...');
  const d = await api(mode, 'POST');
  $('confirm').hidden = true;
  await load(false);
  say(`Sent ${d.sent}, failed ${d.failed}`);
});
const creds = () => ({ email: $('email').value, password: $('password').value });
const profile = () => Object.fromEntries(['name', 'role', 'skills'].map(k => [k, $(k).value]));
on('register', async () => { await api('register', 'POST', creds()); await load(); });
on('login', async () => { await api('login', 'POST', creds()); await load(); });
on('logout', async () => { await api('logout', 'POST'); await load(); });
on('save', async () => { await api('profile', 'PUT', profile()); await load(); say('Profile saved'); });
on('search', async () => {
  await api('profile', 'PUT', profile());
  say('Searching...');
  const d = await api('search', 'POST');
  await load();
  say(`Checked ${d.checked}, added ${d.added}`);
});
on('sendcode', async () => { await api('verify/send', 'POST'); say('Code sent. Check spam too.'); });
on('checkcode', async () => { await api('verify/check', 'POST', { code: $('code').value }); await load(false); say('Email verified'); });
on('remove', async () => {
  if (!armed) { armed = true; return say('Click Delete account again to erase everything.'); }
  armed = false; await api('me', 'DELETE'); await load(); say('Account deleted');
});
load();
