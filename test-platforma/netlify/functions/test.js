const { db, verify, res, bearer, settings, num: toNum } = require('./_lib');

const shuffle = a => {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const get = async path => (await db(path))[0];

async function payload(run, S) {
  const q = await get(`questions?id=eq.${run.qids[run.idx]}&select=body,opt_a,opt_b,opt_c,opt_d`);
  const opts = [q.opt_a, q.opt_b, q.opt_c, q.opt_d];
  const left = Math.max(0, S.sec - Math.floor((Date.now() - new Date(run.asked_at)) / 1000));
  return { run: run.id, n: run.idx + 1, total: run.qids.length, text: q.body, options: run.perms[run.idx].map(i => opts[i]), seconds_left: left, seconds: S.sec };
}

exports.handler = async e => {
  try {
    const p = verify(bearer(e));
    if (!p || p.role !== 'student') return res(401, { error: 'Qayta kiring' });
    const b = JSON.parse(e.body || '{}');
    const st = await settings();
    const S = {
      sec: Math.max(1, toNum(st.question_seconds, 15)),
      brk: Math.max(0, toNum(st.break_minutes, 10)),
      conf: Math.max(0, toNum(st.confirm_runs, 2)),
      size: Math.max(1, toNum(st.test_size, 10)),
    };
    const me = await get(`students?id=eq.${p.sid}&select=id,is_blocked,break_until`);
    if (!me || me.is_blocked) return res(401, { error: 'Qayta kiring' });

    if (b.action === 'start') {
      const num = Number(b.topic);
      let run = await get(`runs?student_id=eq.${me.id}&finished=eq.false&order=id.desc&limit=1`);
      if (!run) {
        const wait = me.break_until ? new Date(me.break_until) - Date.now() : 0;
        if (wait > 0) return res(409, { error: 'Pauza tugamagan, kuting', wait_seconds: Math.ceil(wait / 1000) });
        const topic = await get(`topics?num=eq.${num}&select=published`);
        if (!topic || !topic.published) return res(403, { error: 'Mavzu hali yuklanmagan' });
        if (num > 1) {
          const prev = await get(`progress?student_id=eq.${me.id}&topic_num=eq.${num - 1}&select=mastered`);
          if (!prev || !prev.mastered) return res(403, { error: 'Avval oldingi mavzuni tugating' });
        }
        const pr = await get(`progress?student_id=eq.${me.id}&topic_num=eq.${num}&select=passes,mastered,read_at`);
        const mat = await get(`materials?topic_num=eq.${num}&select=topic_num`);
        if (!mat) return res(403, { error: 'Mavzu materiali hali yuklanmagan' });
        if (!(pr && (pr.read_at || pr.passes > 0 || pr.mastered))) return res(403, { error: 'Avval mavzuni o\'qing' });
        const kind = pr && pr.mastered ? 'practice' : pr && pr.passes > 0 ? 'confirm' : 'main';
        const bank = await db(`questions?topic_num=eq.${num}&archived=eq.false&select=id,correct`);
        if (!bank.length) return res(403, { error: 'Bu mavzuda savollar yo\'q' });
        const ids = shuffle(bank.map(x => x.id)).slice(0, S.size);
        const cor = {};
        bank.forEach(x => { cor[x.id] = x.correct - 1; });
        const prevPos = {};
        const hist = await db(`runs?student_id=eq.${me.id}&topic_num=eq.${num}&order=id.desc&limit=10&select=qids,perms`);
        if (hist.length) {
          const allIds = [...new Set(hist.flatMap(h => h.qids))];
          const cs = await db(`questions?id=in.(${allIds.join(',')})&select=id,correct`);
          const cm = {};
          cs.forEach(x => { cm[x.id] = x.correct - 1; });
          hist.forEach(h => h.qids.forEach((id, i) => { if (prevPos[id] === undefined) prevPos[id] = h.perms[i].indexOf(cm[id]); }));
        }
        const perms = ids.map(id => {
          let pm = shuffle([0, 1, 2, 3]);
          for (let t = 0; t < 30 && prevPos[id] !== undefined && pm.indexOf(cor[id]) === prevPos[id]; t++) pm = shuffle([0, 1, 2, 3]);
          return pm;
        });
        [run] = await db('runs', {
          method: 'POST',
          body: JSON.stringify({ student_id: me.id, topic_num: num, kind, qids: ids, perms, asked_at: new Date().toISOString() }),
        });
      }
      return res(200, await payload(run, S));
    }

    if (b.action === 'answer') {
      const run = await get(`runs?id=eq.${Number(b.run)}&student_id=eq.${me.id}`);
      if (!run || run.finished) return res(409, { error: 'Test tugagan' });
      const elapsed = Date.now() - new Date(run.asked_at);
      const q = await get(`questions?id=eq.${run.qids[run.idx]}&select=correct`);
      const choice = Number(b.choice);
      const timedOut = elapsed > (S.sec + 2) * 1000;
      const ok = !timedOut && choice >= 0 && choice <= 3 && run.perms[run.idx][choice] === q.correct - 1;
      const idx = run.idx + 1;
      const correct = run.correct + (ok ? 1 : 0);
      const ms = Math.round(run.total_ms + Math.min(elapsed, S.sec * 1000));
      const total = run.qids.length;
      const done = idx >= total;
      const upd = { idx, correct, total_ms: ms, asked_at: new Date().toISOString(), ...(done ? { finished: true, passed: correct === total } : {}) };
      const [nr] = await db(`runs?id=eq.${run.id}&idx=eq.${run.idx}`, { method: 'PATCH', body: JSON.stringify(upd) });
      if (!nr) return res(409, { error: 'Qayta urinib ko\'ring' });
      if (!done) return res(200, { verdict: ok, timedOut, next: await payload(nr, S) });

      const passed = correct === total;
      const brk = new Date(Date.now() + S.brk * 60000).toISOString();
      await db('attempts', { method: 'POST', body: JSON.stringify({ student_id: me.id, topic_num: run.topic_num, kind: run.kind, correct, total, total_ms: ms, passed }) });
      await db(`students?id=eq.${me.id}`, { method: 'PATCH', body: JSON.stringify({ break_until: brk }) });
      let passes = null, mastered = false;
      if (run.kind !== 'practice') {
        const pr = await get(`progress?student_id=eq.${me.id}&topic_num=eq.${run.topic_num}&select=passes,mastered`);
        passes = (pr ? pr.passes : 0) + (passed ? 1 : 0);
        mastered = !!(pr && pr.mastered) || passes >= 1 + S.conf;
        await db('progress?on_conflict=student_id,topic_num', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
          body: JSON.stringify({ student_id: me.id, topic_num: run.topic_num, passes, mastered }),
        });
      }
      return res(200, { verdict: ok, timedOut, result: { correct, total, passed, kind: run.kind, passes, need: 1 + S.conf, mastered, break_until: brk } });
    }

    return res(400, { error: 'Noma\'lum amal' });
  } catch (err) {
    return res(500, { error: 'Server xatosi' });
  }
};
