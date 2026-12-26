const express = require('express'), mongoose = require('mongoose'), bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken'), cookieParser = require('cookie-parser');
const helmet = require('helmet'), { rateLimit } = require('express-rate-limit');
const { SKILLS, has, match, learn } = require('./match');

const User = mongoose.model('User', new mongoose.Schema({
  email: { type: String, unique: true, required: true },
  password: { type: String, required: true },
  name: String, role: String, resume: String, skills: [String],
  jobs: [{ url: String, title: String, company: String, location: String,
           description: String, score: Number, status: { type: String, default: 'new' } }],
}));

const app = express();
const SECRET = process.env.JWT_SECRET;
app.set('trust proxy', 1);
app.use(helmet(), express.json({ limit: '100kb' }), cookieParser(), express.static(__dirname + '/public'));

const wrap = fn => (req, res, next) => fn(req, res).catch(next);
const str = (v, max) => String(v ?? '').trim().slice(0, max);
const limit = rateLimit({ windowMs: 15 * 60e3, limit: 20 });
const searchLimit = rateLimit({ windowMs: 60e3, limit: 3 });

function signIn(res, user) {
  res.cookie('token', jwt.sign({ id: String(user._id) }, SECRET, { expiresIn: '7d' }),
    { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', maxAge: 7 * 864e5 });
  res.json({ ok: true });
}
async function requireUser(req, res, next) {
  try {
    req.user = await User.findById(jwt.verify(req.cookies.token, SECRET).id);
  } catch { req.user = null; }
  req.user ? next() : res.status(401).json({ error: 'Please log in' });
}

app.post('/api/register', limit, wrap(async (req, res) => {
  const email = str(req.body.email, 200).toLowerCase(), password = String(req.body.password ?? '');
  if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 8)
    return res.status(400).json({ error: 'Use a valid email and a password of 8+ characters' });
  if (await User.findOne({ email })) return res.status(409).json({ error: 'Account already exists' });
  signIn(res, await User.create({ email, password: await bcrypt.hash(password, 12) }));
}));
app.post('/api/login', limit, wrap(async (req, res) => {
  const user = await User.findOne({ email: str(req.body.email, 200).toLowerCase() });
  if (!user || !(await bcrypt.compare(String(req.body.password ?? ''), user.password)))
    return res.status(401).json({ error: 'Wrong email or password' });
  signIn(res, user);
}));
app.post('/api/logout', (req, res) => res.clearCookie('token').json({ ok: true }));

app.get('/api/me', requireUser, (req, res) => {
  const { email, name, role, resume, skills, jobs } = req.user;
  res.json({ email, name, role, resume, skills, learn: learn(jobs, resume || ''),
    jobs: [...jobs].sort((a, b) => b.score - a.score)
      .map(j => ({ id: j._id, url: j.url, title: j.title, company: j.company, location: j.location, score: j.score, status: j.status })) });
});
app.put('/api/profile', requireUser, wrap(async (req, res) => {
  const u = req.user;
  u.name = str(req.body.name, 100);
  u.role = str(req.body.role, 100);
  u.resume = str(req.body.resume, 20000);
  const typed = str(req.body.skills, 1000).toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
  u.skills = [...new Set([...typed, ...SKILLS.filter(s => has(s, u.resume))])];
  await u.save();
  res.json({ ok: true });
}));

app.post('/api/search', requireUser, searchLimit, wrap(async (req, res) => {
  const u = req.user;
  if (!u.role || !u.skills.length) return res.status(400).json({ error: 'Save your role and skills first' });
  const url = 'https://himalayas.app/jobs/api/search?' + new URLSearchParams({ q: u.role, country: 'IN', sort: 'recent' });
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) return res.status(502).json({ error: `Job site returned ${r.status}. Try later.` });
  const found = (await r.json()).jobs || [];
  const known = new Set(u.jobs.map(j => j.url));
  let added = 0;
  for (const j of found) {
    const m = match(j, u.skills);
    if (m && !known.has(m.url)) { u.jobs.push(m); known.add(m.url); added++; }
  }
  if (u.jobs.length > 200) u.jobs.splice(0, u.jobs.length - 200);
  await u.save();
  res.json({ checked: found.length, added });
}));
app.patch('/api/jobs/:id', requireUser, wrap(async (req, res) => {
  const job = req.user.jobs.id(req.params.id);
  const status = String(req.body.status);
  if (!job || !['new', 'applied', 'replied', 'interview', 'offer', 'rejected'].includes(status))
    return res.status(400).json({ error: 'Bad request' });
  job.status = status;
  await req.user.save();
  res.json({ ok: true });
}));
app.delete('/api/me', requireUser, wrap(async (req, res) => {
  await req.user.deleteOne();
  res.clearCookie('token').json({ ok: true });
}));
app.use((err, req, res, next) => { console.error(err.message); res.status(500).json({ error: 'Something went wrong' }); });

module.exports = { app, User };
if (require.main === module) {
  if (!SECRET || !process.env.MONGODB_URI) throw new Error('Set JWT_SECRET and MONGODB_URI');
  mongoose.connect(process.env.MONGODB_URI).then(() => app.listen(process.env.PORT || 3000, () => console.log('Running')));
}
