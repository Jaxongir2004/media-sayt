const { db, sign, check, res } = require('./_lib');

exports.handler = async e => {
  try {
    const { login, password } = JSON.parse(e.body || '{}');
    const key = encodeURIComponent(String(login || '').trim().toLowerCase());
    const [s] = await db(`students?login=eq.${key}&select=*`);
    if (!s || s.is_blocked || !check(String(password || ''), s.pass_hash)) return res(401, { error: 'Login yoki parol xato' });
    return res(200, { token: sign({ sid: s.id, role: 'student' }), name: `${s.first_name} ${s.last_name}`.trim() });
  } catch (err) {
    return res(500, { error: 'Server xatosi. Keyinroq urinib ko\'ring' });
  }
};
