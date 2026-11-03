const { db, verify, res, bearer, settings, num } = require('./_lib');

exports.handler = async e => {
  try {
    const p = verify(bearer(e));
    if (!p || p.role !== 'student') return res(401, { error: 'Qayta kiring' });
    const [topics, prog, mats, me, st, att] = await Promise.all([
      db('topics?select=num,title,published&order=num'),
      db(`progress?student_id=eq.${p.sid}&select=topic_num,passes,mastered,read_at`),
      db('materials?select=topic_num'),
      db(`students?id=eq.${p.sid}&select=break_until,is_blocked`),
      settings(),
      db(`attempts?student_id=eq.${p.sid}&kind=in.(main,confirm)&select=topic_num,correct,total&limit=1000`),
    ]);
    if (!me[0] || me[0].is_blocked) return res(401, { error: 'Qayta kiring' });
    const by = {};
    prog.forEach(x => { by[x.topic_num] = x; });
    const has = new Set(mats.map(x => x.topic_num));
    const bestPct = {};
    att.forEach(a => {
      const v = a.total ? Math.round((a.correct / a.total) * 100) : 0;
      if (bestPct[a.topic_num] === undefined || v > bestPct[a.topic_num]) bestPct[a.topic_num] = v;
    });
    const need = 1 + Math.max(0, num(st.confirm_runs, 2));
    return res(200, {
      break_until: me[0].break_until,
      need,
      topics: topics.map(t => ({
        ...t,
        passes: by[t.num]?.passes || 0,
        mastered: !!by[t.num]?.mastered,
        read: !!by[t.num]?.read_at,
        best: bestPct[t.num] ?? null,
        has_material: has.has(t.num),
        locked: t.num > 1 && !by[t.num - 1]?.mastered,
      })),
    });
  } catch (err) {
    return res(500, { error: 'Server xatosi' });
  }
};
