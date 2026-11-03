const { verify, res, bearer, ratingRows } = require('./_lib');

exports.handler = async e => {
  try {
    const p = verify(bearer(e));
    if (!p || p.role !== 'student') return res(401, { error: 'Qayta kiring' });
    const rows = (await ratingRows()).filter(r => r.nick && !r.hidden && !r.blocked);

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
