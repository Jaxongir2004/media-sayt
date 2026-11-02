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

module.exports = { db, sign, verify, hash, check, res, bearer, same, settings };
