const { db, verify, res, bearer, settings, num } = require('./_lib');
const get = async p => (await db(p))[0];

exports.handler = async e => {
  try {
    const p = verify(bearer(e));
    if (!p || p.role !== 'student') return res(401, { error: 'Qayta kiring' });
    const b = JSON.parse(e.body || '{}');
    const days = Math.max(0, num((await settings()).nick_days, 3));
    const me = await get(`students?id=eq.${p.sid}&select=id,nickname,nick_changed_at,nick_locked,is_blocked`);
    if (!me || me.is_blocked) return res(401, { error: 'Qayta kiring' });
    let next = me.nickname && me.nick_changed_at ? new Date(new Date(me.nick_changed_at).getTime() + days * 864e5) : null;
    if (next && next <= new Date()) next = null;

    if (b.action === 'get') {
      let nr = [];
      try { nr = await db(`messages?student_id=eq.${me.id}&reply=not.is.null&reply_seen=eq.false&select=id`); } catch (e2) { nr = []; }
      return res(200, { nickname: me.nickname, locked: me.nick_locked, next_change_at: next ? next.toISOString() : null, new_replies: nr.length });
    }

    if (b.action === 'my_messages') {
      const m = await db(`messages?student_id=eq.${me.id}&select=id,body,created_at,reply,replied_at,reply_seen&order=created_at.desc&limit=20`);
      const ids = m.filter(x => x.reply && !x.reply_seen).map(x => x.id);
      if (ids.length) await db(`messages?id=in.(${ids.join(',')})`, { method: 'PATCH', body: JSON.stringify({ reply_seen: true }) });
      return res(200, { messages: m.map(x => ({ body: x.body, created_at: x.created_at, reply: x.reply, replied_at: x.replied_at })) });
    }

    if (b.action === 'set_nickname') {
      const v = String(b.nickname || '').trim().replace(/\s+/g, ' ');
      if (!/^[\p{L}\p{N} .\-'ʻ’‘]{1,15}$/u.test(v)) return res(400, { error: '1–15 belgi: harf, raqam, bo\'sh joy, nuqta yoki chiziq' });
      if (me.nick_locked) return res(403, { error: 'Nickname o\'zgartirishga ruxsat yo\'q. Ustozga murojaat qiling' });
      if (next) return res(403, { error: `Nickname'ni ${next.toISOString().slice(0, 10)} dan keyin o'zgartira olasiz` });
      const all = await db('students?select=id,nickname&nickname=not.is.null');
      if (all.some(x => x.id !== me.id && x.nickname.toLowerCase() === v.toLowerCase())) return res(409, { error: 'Bu nickname band' });
      await db(`students?id=eq.${me.id}`, { method: 'PATCH', body: JSON.stringify({ nickname: v, nick_changed_at: new Date().toISOString() }) });
      return res(200, { nickname: v });
    }

    if (b.action === 'send_message') {
      const body = String(b.body || '').trim().slice(0, 1000);
      if (!body) return res(400, { error: 'Matn bo\'sh' });
      const since = encodeURIComponent(new Date(Date.now() - 3600e3).toISOString());
      const recent = await db(`messages?student_id=eq.${me.id}&created_at=gte.${since}&select=id`);
      if (recent.length >= 5) return res(429, { error: 'Juda ko\'p xabar yubordingiz. Keyinroq yozing' });
      await db('messages', { method: 'POST', body: JSON.stringify({ student_id: me.id, body }) });
      return res(200, { ok: true });
    }

    return res(400, { error: 'Noma\'lum amal' });
  } catch (err) {
    return res(500, { error: 'Server xatosi' });
  }
};
