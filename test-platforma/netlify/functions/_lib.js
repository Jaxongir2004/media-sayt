const crypto = require('crypto');
const { SUPABASE_URL: URL_, SUPABASE_SERVICE_KEY: KEY, APP_SECRET: SECRET } = process.env;

async function db(path, opt = {}) {
  const r = await fetch(`${URL_}/rest/v1/${path}`, {
    ...opt,
    headers: { apikey: KEY, ...(String(KEY).startsWith('eyJ') ? { Authorization: `Bearer ${KEY}` } : {}), 'Content-Type': 'application/json', Prefer: 'return=representation', ...(opt.headers || {}) },
  });
  const t = await r.text();
  if (!r.ok) throw new Error(t);
  return t ? JSON.parse(t) : null;
}

const mac = b => crypto.createHmac('sha256', SECRET).update(b).digest('base64url');
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

function sign(payload) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + 7 * 864e5 })).toString('base64url');
  return body + '.' + mac(body);
}
function verify(tok) {
  try {
    const [b, s] = String(tok || '').split('.');
    if (!b || !s || !same(s, mac(b))) return null;
    const p = JSON.parse(Buffer.from(b, 'base64url'));
    return p.exp > Date.now() ? p : null;
  } catch { return null; }
}
function hash(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(pw, salt, 32).toString('hex');
}
function check(pw, h) {
  const [salt, k] = String(h || '').split(':');
  return !!k && same(crypto.scryptSync(pw, salt, 32).toString('hex'), k);
}
const res = (code, obj) => ({ statusCode: code, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj) });
const bearer = e => (e.headers.authorization || '').replace('Bearer ', '');

async function settings() {
  const o = {};
  (await db('settings?select=key,value')).forEach(x => { o[x.key] = x.value; });
  return o;
}

const num = (v, d) => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? d : Number(v));

async function pages(path) {
  const out = [];
  for (let o = 0; ; o += 1000) {
    const r = await db(`${path}&limit=1000&offset=${o}`);
    out.push(...r);
    if (r.length < 1000) break;
  }
  return out;
}

async function ratingRows() {
  const [students, attempts, prog, adj] = await Promise.all([
    pages('students?select=id,nickname,first_name,last_name,hidden,is_blocked&order=id'),
    pages('attempts?select=student_id,topic_num,correct,total,total_ms,passed&kind=in.(main,confirm)&order=id'),
    pages('progress?select=student_id,passes,mastered&order=student_id'),
    pages('adjustments?select=student_id,points&order=id'),
  ]);
  const A = {};
  students.forEach(s => {
    A[s.id] = { id: s.id, nick: s.nickname, name: `${s.first_name || ''} ${s.last_name || ''}`.trim(), hidden: !!s.hidden, blocked: !!s.is_blocked, c: 0, t: 0, ms: 0, pt: 0, m: 0, partial: 0, adj: 0 };
  });
  const best = {}, fast = {};
  attempts.forEach(a => {
    const r = A[a.student_id];
    if (!r) return;
    const key = `${a.student_id}:${a.topic_num}`;
    const ratio = a.total ? a.correct / a.total : 0;
    if (!best[key] || ratio > best[key].ratio) best[key] = { sid: a.student_id, c: a.correct, t: a.total, ratio };
    if (a.passed && a.total) {
      const per = a.total_ms / a.total;
      if (!fast[key] || per < fast[key].per) fast[key] = { sid: a.student_id, per };
    }
  });
  Object.values(best).forEach(x => { const r = A[x.sid]; r.c += x.c; r.t += x.t; });
  Object.values(fast).forEach(x => { const r = A[x.sid]; r.ms += x.per; r.pt += 1; });
  prog.forEach(x => { const r = A[x.student_id]; if (r) { if (x.mastered) r.m++; else r.partial += x.passes; } });
  adj.forEach(x => { const r = A[x.student_id]; if (r) r.adj += x.points; });
  return students.map(s => {
    const r = A[s.id];
    return { ...r, acc: r.t ? (r.c / r.t) * 100 : null, speed: r.pt ? r.ms / r.pt / 1000 : null, score: r.m * 100 + r.partial * 30 + r.adj };
  });
}

module.exports = { db, sign, verify, hash, check, res, bearer, same, settings, ratingRows, num };
