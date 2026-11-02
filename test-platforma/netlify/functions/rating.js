const { db, verify, res, bearer } = require('./_lib');

async function all(path) {
  const out = [];
  for (let o = 0; ; o += 1000) {
    const r = await db(`${path}&limit=1000&offset=${o}`);
    out.push(...r);
    if (r.length < 1000) break;
  }
  return out;
}

exports.handler = async e => {
  try {
    const p = verify(bearer(e));
    if (!p || p.role !== 'student') return res(401, { error: 'Qayta kiring' });
    const [students, attempts, prog, adj] = await Promise.all([
      all('students?select=id,nickname,hidden,is_blocked&order=id'),
      all('attempts?select=student_id,correct,total,total_ms,passed&kind=in.(main,confirm)&order=id'),
      all('progress?select=student_id,passes,mastered&order=student_id'),
      all('adjustments?select=student_id,points&order=id'),
    ]);
    const A = {};
    students.forEach(s => { A[s.id] = { id: s.id, nick: s.nickname, c: 0, t: 0, ms: 0, pt: 0, m: 0, partial: 0, adj: 0 }; });
    attempts.forEach(a => {
      const r = A[a.student_id];
      if (!r) return;
      r.c += a.correct; r.t += a.total;
      if (a.passed) { r.ms += a.total_ms; r.pt += a.total; }
    });
    prog.forEach(x => { const r = A[x.student_id]; if (r) { if (x.mastered) r.m++; else r.partial += x.passes; } });
    adj.forEach(x => { const r = A[x.student_id]; if (r) r.adj += x.points; });

    const rows = students.filter(s => s.nickname && !s.hidden && !s.is_blocked).map(s => {
      const r = A[s.id];
      return { ...r, acc: r.t ? (r.c / r.t) * 100 : null, speed: r.pt ? r.ms / r.pt / 1000 : null, score: r.m * 100 + r.partial * 30 + r.adj };
    });

    const build = (list, fmt) => {
      const ranked = list.map((r, i) => ({ rank: i + 1, name: r.nick, value: fmt(r), mine: r.id === p.sid }));
      return { top: ranked.slice(0, 10), me: ranked.find(x => x.mine) || null };
    };
    const lists = {
      overall: build(rows.filter(r => r.t > 0 || r.adj).sort((a, b) => b.score - a.score || (b.acc || 0) - (a.acc || 0)), r => `${r.score} ball`),
      accuracy: build(rows.filter(r => r.t > 0).sort((a, b) => b.acc - a.acc || b.t - a.t), r => `${r.acc.toFixed(1)}%`),
      speed: build(rows.filter(r => r.pt > 0).sort((a, b) => a.speed - b.speed), r => `${r.speed.toFixed(1)} s/savol`),
      mastered: build(rows.filter(r => r.m > 0 || r.partial > 0).sort((a, b) => b.m - a.m || b.partial - a.partial), r => (r.m ? `${r.m} ta mavzu` : `${r.partial} ta tasdiq`)),
    };
    return res(200, { lists });
  } catch (err) {
    return res(500, { error: 'Server xatosi' });
  }
};
