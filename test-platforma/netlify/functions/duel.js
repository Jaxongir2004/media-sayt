const { db, verify, res, bearer, settings, num } = require('./_lib');
const get = async p => (await db(p))[0];
const qrow = id => get(`questions?id=eq.${id}&select=id,body,opt_a,opt_b,opt_c,opt_d,correct`);
const sideOf = (d, sid) => (d.a_id === sid ? 'a' : d.b_id === sid ? 'b' : null);
const sum = a => a.reduce((x, y) => ({ c: x.c + (y.ok ? 1 : 0), ms: x.ms + y.ms }), { c: 0, ms: 0 });

async function payload(d, idx, asked, sec) {
  const q = await qrow(d.qids[idx]);
  const o = [q.opt_a, q.opt_b, q.opt_c, q.opt_d];
  const left = Math.max(0, sec - Math.floor((Date.now() - new Date(asked)) / 1000));
  return { run: d.id, n: idx + 1, total: d.qids.length, text: q.body, options: d.perms[idx].map(i => o[i]), seconds_left: left, seconds: sec };
}

async function finalize(d) {
  const A = sum(d.a_ans), B = sum(d.b_ans);
  const w = A.c !== B.c ? (A.c > B.c ? 'a' : 'b') : A.ms !== B.ms ? (A.ms < B.ms ? 'a' : 'b') : 'draw';
  await db(`duels?id=eq.${d.id}&status=eq.running`, { method: 'PATCH', body: JSON.stringify({ status: 'finished', winner: w, finished_at: new Date().toISOString() }) });
}

async function outcome(d, s) {
  const o = s === 'a' ? 'b' : 'a';
  const opp = await get(`students?id=eq.${d[o + '_id']}&select=nickname,first_name`);
  return {
    id: d.id,
    outcome: d.winner === 'draw' ? 'draw' : d.winner === s ? 'win' : 'lose',
    me: sum(d[s + '_ans']),
    opp: sum(d[o + '_ans']),
    opp_name: opp ? opp.nickname || opp.first_name : 'Raqib',
    total: d.qids.length,
  };
}

exports.handler = async e => {
  try {
    const p = verify(bearer(e));
    if (!p || p.role !== 'student') return res(401, { error: 'Qayta kiring' });
    const b = JSON.parse(e.body || '{}');
    const sec = Math.max(1, num((await settings()).question_seconds, 15));
    const d = await get(`duels?or=(a_id.eq.${p.sid},b_id.eq.${p.sid})&status=in.(running,finished)&order=id.desc&limit=1`);

    if (b.action === 'check') {
      if (!d) return res(200, {});
      const s = sideOf(d, p.sid);
      if (d.status === 'finished') {
        if (Date.now() - new Date(d.finished_at) > 5 * 60e3 || Number(b.seen) === d.id) return res(200, {});
        return res(200, { result: await outcome(d, s) });
      }
      const idx = d[s + '_idx'];
      if (idx >= d.qids.length) return res(200, { waiting: true });
      let asked = d[s + '_asked'];
      if (!asked) {
        asked = new Date().toISOString();
        const r = await db(`duels?id=eq.${d.id}&${s}_asked=is.null`, { method: 'PATCH', body: JSON.stringify({ [s + '_asked']: asked }) });
        if (!r.length) asked = (await get(`duels?id=eq.${d.id}&select=${s}_asked`))[s + '_asked'];
      }
      return res(200, { question: await payload(d, idx, asked, sec) });
    }

    if (b.action === 'answer') {
      if (!d || d.id !== Number(b.run) || d.status !== 'running') return res(409, { error: 'Duel tugagan' });
      const s = sideOf(d, p.sid);
      const idx = d[s + '_idx'];
      const total = d.qids.length;
      if (idx >= total) return res(409, { error: 'Siz tugatgansiz' });
      const asked = d[s + '_asked'] || new Date().toISOString();
      const elapsed = Date.now() - new Date(asked);
      const q = await qrow(d.qids[idx]);
      const choice = Number(b.choice);
      const timedOut = elapsed > (sec + 2) * 1000;
      const ok = !timedOut && choice >= 0 && choice <= 3 && d.perms[idx][choice] === q.correct - 1;
      const nowIso = new Date().toISOString();
      const upd = { [s + '_idx']: idx + 1, [s + '_ans']: [...d[s + '_ans'], { ok, ms: Math.min(Math.round(elapsed), sec * 1000), c: choice }], [s + '_asked']: nowIso };
      const [nd] = await db(`duels?id=eq.${d.id}&${s}_idx=eq.${idx}&status=eq.running`, { method: 'PATCH', body: JSON.stringify(upd) });
      if (!nd) return res(409, { error: 'Qayta urinib ko\'ring' });
      if (idx + 1 < total) return res(200, { verdict: ok, timedOut, next: await payload(nd, idx + 1, nowIso, sec) });
      if (nd.a_idx >= total && nd.b_idx >= total) await finalize(nd);
      return res(200, { verdict: ok, timedOut, done: true });
    }

    return res(400, { error: 'Noma\'lum amal' });
  } catch (err) {
    return res(500, { error: 'Server xatosi' });
  }
};
