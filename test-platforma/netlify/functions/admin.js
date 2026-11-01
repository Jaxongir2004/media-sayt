const crypto = require('crypto');
const { db, sign, verify, hash, res, bearer, same } = require('./_lib');

const slug = s => s.toLowerCase().replace(/[‘’`'ʻʼ]/g, '').replace(/[^a-z0-9]/g, '');
const AL = 'abcdefghjkmnpqrstuvwxyz23456789';
const makePw = () => Array.from(crypto.randomBytes(7), b => AL[b % AL.length]).join('');

exports.handler = async e => {
  try {
    const b = JSON.parse(e.body || '{}');

    if (b.action === 'login') {
      const ok = b.password && process.env.ADMIN_PASSWORD && same(String(b.password), process.env.ADMIN_PASSWORD);
      return ok ? res(200, { token: sign({ role: 'admin' }) }) : res(401, { error: 'Parol xato' });
    }

    const p = verify(bearer(e));
    if (!p || p.role !== 'admin') return res(401, { error: 'Qayta kiring' });

    if (b.action === 'add_students') {
      const taken = new Set((await db('students?select=login')).map(x => x.login));
      const rows = [];
      for (const line of String(b.names || '').split('\n')) {
        const [first, ...rest] = line.trim().split(/\s+/);
        if (!first) continue;
        const last = rest.join(' ');
        const base = slug(first) + slug(last) || 'user';
        let login = base, i = 1;
        while (taken.has(login)) login = base + ++i;
        taken.add(login);
        const password = makePw();
        rows.push({ first_name: first, last_name: last, login, password, pass_hash: hash(password) });
      }
      if (!rows.length) return res(400, { error: 'Ro\'yxat bo\'sh' });
      await db('students', { method: 'POST', body: JSON.stringify(rows.map(({ password, ...s }) => s)) });
      return res(200, { students: rows.map(s => ({ name: `${s.first_name} ${s.last_name}`.trim(), login: s.login, password: s.password })) });
    }

    if (b.action === 'list_students') {
      return res(200, { students: await db('students?select=id,first_name,last_name,login,nickname&order=first_name') });
    }

    return res(400, { error: 'Noma\'lum amal' });
  } catch (err) {
    return res(500, { error: 'Server xatosi' });
  }
};
