const express = require('express'), mongoose = require('mongoose'), bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken'), cookieParser = require('cookie-parser');
const helmet = require('helmet'), { rateLimit } = require('express-rate-limit');
const { SKILLS, has, match, learn } = require('./match');
const mail = require('./mail');
const crypto = require('crypto');
const multer = require('multer');

const User = mongoose.model('User', new mongoose.Schema({
  email: { type: String, unique: true, required: true },
  password: { type: String, required: true },
  name: String, role: String, resume: String, skills: [String], pdf: Buffer,
  verified: Boolean, code: String, codeExpires: Date, codeTries: Number, sentDay: String, sentCount: Number,
  jobs: [{ url: String, title: String, company: String, location: String,
           description: String, score: Number, email: String, appliedAt: Date, followedUp: Boolean, status: { type: String, default: 'new' } }],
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
  const u = req.user;
  res.json({ email: u.email, name: u.name, role: u.role, skills: u.skills, hasPdf: Boolean(u.pdf), verified: Boolean(u.verified),
    mailReady: mail.ready(), left: left(u), learn: learn(u.jobs, u.resume || ''),
    jobs: [...u.jobs].sort((a, b) => b.score - a.score).map(j => ({ id: j._id, url: j.url, title: j.title, company: j.company,
      location: j.location, score: j.score, status: j.status, email: j.email, due: due(j) })) });
});

async function pdfText(buffer) {
  const { getDocumentProxy, extractText } = await import('unpdf');
  const doc = await getDocumentProxy(new Uint8Array(buffer));
  return (await extractText(doc, { mergePages: true })).text.trim();
}
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } }).single('resume');
app.post('/api/resume', requireUser, limit, (req, res, next) => upload(req, res, async err => {
  if (err) return res.status(400).json({ error: 'Upload one PDF under 2 MB' });
  try {
    const file = req.file;
    if (!file || file.buffer.subarray(0, 5).toString() !== '%PDF-') return res.status(400).json({ error: 'Choose a PDF file' });
    let text = '';
    try { text = await pdfText(file.buffer); } catch (e) { console.error(e.message); }
    if (text.length < 50) return res.status(400).json({ error: 'No readable text in this PDF. Export it from your editor, not as a scan.' });
    const u = req.user;
    u.pdf = file.buffer;
    u.resume = text.slice(0, 20000);
    u.skills = [...new Set([...u.skills, ...SKILLS.filter(s => has(s, u.resume))])];
    await u.save();
    res.json({ ok: true, skills: u.skills });
  } catch (e) { next(e); }
}));

app.put('/api/profile', requireUser, wrap(async (req, res) => {
  const u = req.user;
  u.name = str(req.body.name, 100);
  u.role = str(req.body.role, 100);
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
    if (!m) continue;
    const old = u.jobs.find(x => x.url === m.url);
    if (old) old.email = m.email;
    else if (!known.has(m.url)) { u.jobs.push(m); known.add(m.url); added++; }
  }
  if (u.jobs.length > 200) u.jobs.splice(0, u.jobs.length - 200);
  await u.save();
  res.json({ checked: found.length, added });
}));
const DAILY = 10;
const today = () => new Date().toISOString().slice(0, 10);
const left = u => DAILY - (u.sentDay === today() ? u.sentCount || 0 : 0);
const due = j => Boolean(j.status === 'applied' && j.email && !j.followedUp && j.appliedAt && Date.now() - j.appliedAt > 7 * 864e5);
const hash = v => crypto.createHash('sha256').update(v).digest('hex');
const busy = new Set();

app.post('/api/verify/send', requireUser, limit, wrap(async (req, res) => {
  if (!mail.ready()) return res.status(503).json({ error: 'Email is not set up on the server yet' });
  const u = req.user, code = String(crypto.randomInt(100000, 1000000));
  u.code = hash(code); u.codeExpires = new Date(Date.now() + 15 * 60e3); u.codeTries = 0;
  await u.save();
  await mail.send({ to: u.email, subject: 'Your Job Agent code', text: `Your code is ${code}. It expires in 15 minutes.` });
  res.json({ ok: true });
}));
app.post('/api/verify/check', requireUser, limit, wrap(async (req, res) => {
  const u = req.user;
  if (!u.code || u.codeExpires < new Date() || u.codeTries >= 5) return res.status(400).json({ error: 'Request a new code' });
  u.codeTries++;
  const ok = hash(str(req.body.code, 10)) === u.code;
  if (ok) { u.verified = true; u.code = undefined; }
  await u.save();
  ok ? res.json({ ok }) : res.status(400).json({ error: 'Wrong code' });
}));

// Recipients come only from the job post, never from the browser.
function sendRoute(path, pick, build, mark) {
  app.post(path, requireUser, wrap(async (req, res) => {
    const u = req.user;
    if (!mail.ready()) return res.status(503).json({ error: 'Email is not set up on the server yet' });
    if (!u.verified) return res.status(400).json({ error: 'Verify your email first' });
    if (!u.pdf || !u.name) return res.status(400).json({ error: 'Save your name and upload your PDF resume first' });
    if (busy.has(u.id)) return res.status(429).json({ error: 'Already sending' });
    busy.add(u.id);
    try {
      let sent = 0, failed = 0;
      const used = new Set(u.jobs.filter(j => j.status !== 'new').map(j => j.email));
      for (const job of u.jobs.filter(j => pick(j, used, req))) {
        if (left(u) <= 0) break;
        if (path.startsWith('/api/apply') && used.has(job.email)) continue;
        const day = today();
        u.sentCount = (u.sentDay === day ? u.sentCount || 0 : 0) + 1;
        u.sentDay = day;
        try {
          await mail.send({ to: job.email, replyTo: u.email, ...build(u, job) });
          mark(job); used.add(job.email); sent++;
        } catch (e) { console.error(e.message); failed++; }
        await u.save();
      }
      res.json({ sent, failed });
    } finally { busy.delete(u.id); }
  }));
}
const fresh = (j, used) => j.status === 'new' && j.email && !used.has(j.email);
const application = (u, j) => ({ subject: `Application: ${j.title} - ${u.name}`, attachment: u.pdf,
    text: `Hello,\n\nI am applying for the ${j.title} role at ${j.company}. My skills include ${u.skills.filter(s => has(s, j.description)).slice(0, 5).join(', ')}. My resume is attached.\n\nPlease reply to ${u.email}.\n\nRegards,\n${u.name}` });
const applied = j => { j.status = 'applied'; j.appliedAt = new Date(); };
sendRoute('/api/apply', fresh, application, applied);
sendRoute('/api/apply/:id', (j, used, req) => String(j._id) === req.params.id && fresh(j, used), application, applied);
sendRoute('/api/followup', due,
  (u, j) => ({ subject: `Follow-up: ${j.title} - ${u.name}`,
    text: `Hello,\n\nI applied for the ${j.title} role and remain very interested. Is there any update?\n\nPlease reply to ${u.email}.\n\nRegards,\n${u.name}` }),
  j => { j.followedUp = true; });

app.patch('/api/jobs/:id', requireUser, wrap(async (req, res) => {
  const job = req.user.jobs.id(req.params.id);
  const status = String(req.body.status);
  if (!job || !['new', 'applied', 'replied', 'interview', 'offer', 'rejected'].includes(status))
    return res.status(400).json({ error: 'Bad request' });
  job.status = status;
  if (status === 'applied' && !job.appliedAt) job.appliedAt = new Date();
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
