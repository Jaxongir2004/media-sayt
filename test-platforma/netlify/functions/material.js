const { db, verify, res, bearer, settings } = require('./_lib');
const get = async p => (await db(p))[0];

exports.handler = async e => {
  try {
    const p = verify(bearer(e));
    if (!p || p.role !== 'student') return res(401, { error: 'Qayta kiring' });
    const b = JSON.parse(e.body || '{}');
    const num = Number(b.topic);
    const need = Number((await settings()).reading_seconds) || 60;
    const me = await get(`students?id=eq.${p.sid}&select=id,is_blocked`);
    if (!me || me.is_blocked) return res(401, { error: 'Qayta kiring' });
    const topic = await get(`topics?num=eq.${num}&select=title,published`);
    if (!topic || !topic.published) return res(403, { error: 'Mavzu hali yuklanmagan' });
    if (num > 1) {
      const prev = await get(`progress?student_id=eq.${me.id}&topic_num=eq.${num - 1}&select=mastered`);
      if (!prev || !prev.mastered) return res(403, { error: 'Avval oldingi mavzuni tugating' });
    }
    const m = await get(`materials?topic_num=eq.${num}&select=lecture,slides_url`);
    if (!m) return res(404, { error: 'Bu mavzu uchun material yuklanmagan' });
    let pr = await get(`progress?student_id=eq.${me.id}&topic_num=eq.${num}&select=read_at,read_started`);
    const up = async o => (await db('progress?on_conflict=student_id,topic_num', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({ student_id: me.id, topic_num: num, ...o }),
    }))[0];

    if (b.action === 'get') {
      if (!pr || (!pr.read_at && !pr.read_started)) pr = await up({ read_started: new Date().toISOString() });
      const wait = pr.read_at ? 0 : Math.max(0, need - Math.floor((Date.now() - new Date(pr.read_started)) / 1000));
      return res(200, { title: topic.title, lecture: m.lecture, slides_url: m.slides_url, read: !!pr.read_at, wait });
    }
    if (b.action === 'done') {
      if (pr && pr.read_at) return res(200, { ok: true });
      const el = pr && pr.read_started ? (Date.now() - new Date(pr.read_started)) / 1000 : 0;
      if (el < need - 2) return res(409, { error: 'Hali erta. Mavzuni diqqat bilan o\'qing', wait: Math.ceil(need - el) });
      await up({ read_at: new Date().toISOString() });
      return res(200, { ok: true });
    }
    return res(400, { error: 'Noma\'lum amal' });
  } catch (err) {
    return res(500, { error: 'Server xatosi' });
  }
};
