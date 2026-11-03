const crypto = require('crypto');
const { db, sign, verify, hash, res, bearer, same, settings, ratingRows } = require('./_lib');

const slug = s => s.toLowerCase().replace(/[‘’`'ʻʼ]/g, '').replace(/[^a-z0-9]/g, '');
const shuffle = a => {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const AL = 'abcdefghjkmnpqrstuvwxyz23456789';
const makePw = () => Array.from(crypto.randomBytes(7), b => AL[b % AL.length]).join('');

function parseQuestions(text) {
  const out = [], bad = [];
  String(text || '').replace(/\r/g, '').split(/\n\s*\n/).forEach((blk, i) => {
    const L = blk.split('\n').map(x => x.trim()).filter(Boolean);
    if (!L.length) return;
    const o = {}, q = [];
    let ans = 0, m;
    for (const l of L) {
      if ((m = l.match(/^(javob|answer)\s*[:\-]\s*([A-Da-d])/i))) ans = 'ABCD'.indexOf(m[2].toUpperCase()) + 1;
      else if ((m = l.match(/^([A-Da-d])[\)\.]\s*(.+)$/))) o[m[1].toUpperCase()] = m[2];
      else if (!Object.keys(o).length) q.push(l);
    }
    if (q.length && o.A && o.B && o.C && o.D && ans) out.push({ body: q.join(' '), opt_a: o.A, opt_b: o.B, opt_c: o.C, opt_d: o.D, correct: ans });
    else bad.push(i + 1);
  });
  return { out, bad };
}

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
      return res(200, { students: await db('students?select=id,first_name,last_name,login,nickname,hidden,nick_locked,is_blocked,break_until&order=first_name') });
    }

    if (b.action === 'list_topics') {
      const t = await db('topics?select=num,title,published&order=num');
      const q = await db('questions?select=topic_num&archived=eq.false');
      const c = {};
      q.forEach(x => { c[x.topic_num] = (c[x.topic_num] || 0) + 1; });
      return res(200, { topics: t.map(x => ({ ...x, count: c[x.num] || 0 })) });
    }

    if (b.action === 'set_published') {
      if (b.published) {
        const n = Number(b.num);
        const mat = (await db(`materials?topic_num=eq.${n}&select=topic_num`))[0];
        const qn = await db(`questions?topic_num=eq.${n}&archived=eq.false&select=id&limit=1`);
        if (!mat) return res(400, { error: 'Avval mavzu materialini (maruza matni yoki prezentatsiya) saqlang' });
        if (!qn.length) return res(400, { error: 'Avval savollar qo\'shing' });
      }
      await db(`topics?num=eq.${Number(b.num)}`, { method: 'PATCH', body: JSON.stringify({ published: !!b.published }) });
      return res(200, { ok: true });
    }

    if (b.action === 'list_questions') {
      return res(200, { questions: await db(`questions?topic_num=eq.${Number(b.num)}&archived=eq.false&select=id,body,correct&order=id`) });
    }

    if (b.action === 'add_questions') {
      const { out, bad } = parseQuestions(b.text);
      if (!out.length) return res(400, { error: 'Savol topilmadi. Formatni tekshiring' });
      await db('questions', { method: 'POST', body: JSON.stringify(out.map(x => ({ topic_num: Number(b.num), ...x }))) });
      return res(200, { added: out.length, skipped: bad });
    }

    if (b.action === 'archive_question') {
      await db(`questions?id=eq.${Number(b.id)}`, { method: 'PATCH', body: JSON.stringify({ archived: true }) });
      return res(200, { ok: true });
    }

    if (b.action === 'student_action') {
      const id = Number(b.id);
      const patch = o => db(`students?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(o) });
      const [cur] = await db(`students?id=eq.${id}&select=nick_locked,hidden,is_blocked`);
      if (!cur) return res(404, { error: 'O\'quvchi topilmadi' });
      switch (b.op) {
        case 'set_nick': {
          const v = String(b.value || '').trim();
          if (!v) { await patch({ nickname: null, nick_changed_at: null }); break; }
          if (v.length > 15) return res(400, { error: 'Nickname 15 belgidan oshmasin' });
          const all = await db('students?select=id,nickname&nickname=not.is.null');
          if (all.some(x => x.id !== id && x.nickname.toLowerCase() === v.toLowerCase())) return res(409, { error: 'Bu nickname band' });
          await patch({ nickname: v });
          break;
        }
        case 'delete':
          await db(`students?id=eq.${id}`, { method: 'DELETE' });
          break;
        case 'toggle_lock': await patch({ nick_locked: !cur.nick_locked }); break;
        case 'toggle_hidden': await patch({ hidden: !cur.hidden }); break;
        case 'toggle_block': await patch({ is_blocked: !cur.is_blocked }); break;
        case 'set_break': await patch({ break_until: new Date(Date.now() + Math.max(0, Number(b.value) || 0) * 60000).toISOString() }); break;
        case 'reset_topic': {
          const n = Number(b.value);
          if (!Number.isInteger(n)) return res(400, { error: 'Mavzu raqami noto\'g\'ri' });
          await db(`progress?student_id=eq.${id}&topic_num=eq.${n}`, { method: 'DELETE' });
          await db(`runs?student_id=eq.${id}&topic_num=eq.${n}&finished=eq.false`, { method: 'PATCH', body: JSON.stringify({ finished: true, passed: false }) });
          break;
        }
        case 'adjust': {
          const pts = Number(b.value);
          if (!Number.isFinite(pts) || !pts) return res(400, { error: 'Ball noto\'g\'ri' });
          await db('adjustments', { method: 'POST', body: JSON.stringify({ student_id: id, points: Math.round(pts), reason: String(b.reason || '').slice(0, 200) || '—' }) });
          break;
        }
        case 'reset_password': {
          const pw = makePw();
          await patch({ pass_hash: hash(pw) });
          return res(200, { password: pw });
        }
        default: return res(400, { error: 'Noma\'lum amal' });
      }
      return res(200, { ok: true });
    }

    if (b.action === 'list_messages') {
      let m;
      try {
        m = await db('messages?select=id,body,is_read,created_at,reply,replied_at,students(first_name,last_name,nickname)&order=created_at.desc&limit=100');
      } catch (e2) {
        m = await db('messages?select=id,body,is_read,created_at,students(first_name,last_name,nickname)&order=created_at.desc&limit=100');
      }
      return res(200, { messages: m, unread: m.filter(x => !x.is_read).length });
    }

    if (b.action === 'reply_message') {
      const text = String(b.text || '').trim().slice(0, 1000);
      if (!text) return res(400, { error: 'Javob matni bo\'sh' });
      await db(`messages?id=eq.${Number(b.id)}`, { method: 'PATCH', body: JSON.stringify({ reply: text, replied_at: new Date().toISOString(), reply_seen: false, is_read: true }) });
      return res(200, { ok: true });
    }

    if (b.action === 'mark_read') {
      await db(`messages?id=eq.${Number(b.id)}`, { method: 'PATCH', body: JSON.stringify({ is_read: true }) });
      return res(200, { ok: true });
    }

    if (b.action === 'get_settings') return res(200, { settings: await settings() });

    if (b.action === 'set_settings') {
      const keys = ['question_seconds', 'break_minutes', 'confirm_runs', 'test_size', 'nick_days', 'reading_seconds'];
      const rows = [];
      for (const k of keys) {
        if (b.values && b.values[k] !== undefined) {
          const v = Math.round(Number(b.values[k]));
          if (!Number.isFinite(v) || v < (['question_seconds', 'test_size'].includes(k) ? 1 : 0)) return res(400, { error: `${k} noto'g'ri` });
          rows.push({ key: k, value: String(v) });
        }
      }
      if (rows.length) await db('settings?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify(rows) });
      return res(200, { ok: true });
    }

    if (b.action === 'dedupe_questions') {
      const n = Number(b.num);
      const qs = await db(`questions?topic_num=eq.${n}&archived=eq.false&select=id,body,opt_a,opt_b,opt_c,opt_d&order=id`);
      const norm = x => String(x).toLowerCase().replace(/\s+/g, ' ').trim();
      const seen = new Set(), dup = [];
      qs.forEach(q => {
        const k = norm(q.body) + '|' + [q.opt_a, q.opt_b, q.opt_c, q.opt_d].map(norm).sort().join('|');
        if (seen.has(k)) dup.push(q.id); else seen.add(k);
      });
      if (dup.length) await db(`questions?id=in.(${dup.join(',')})`, { method: 'PATCH', body: JSON.stringify({ archived: true }) });
      return res(200, { removed: dup.length });
    }

    if (b.action === 'clear_topic') {
      await db(`questions?topic_num=eq.${Number(b.num)}&archived=eq.false`, { method: 'PATCH', body: JSON.stringify({ archived: true }) });
      return res(200, { ok: true });
    }

    if (b.action === 'rating_admin') return res(200, { rows: await ratingRows() });

    if (b.action === 'get_material') {
      const m = (await db(`materials?topic_num=eq.${Number(b.num)}&select=lecture,slides_url`))[0];
      return res(200, { material: m || { lecture: '', slides_url: '' } });
    }

    if (b.action === 'set_material') {
      const n = Number(b.num);
      const url = String(b.slides_url || '').trim();
      const lecture = String(b.lecture || '').slice(0, 60000);
      if (url && !/^https:\/\//i.test(url)) return res(400, { error: 'Havola https:// bilan boshlansin' });
      if (!url && !lecture.trim()) {
        await db(`materials?topic_num=eq.${n}`, { method: 'DELETE' });
        return res(200, { ok: true });
      }
      await db('materials?on_conflict=topic_num', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify({ topic_num: n, lecture, slides_url: url || null, updated_at: new Date().toISOString() }),
      });
      return res(200, { ok: true });
    }

    if (b.action === 'duel_create') {
      const a = Number(b.a), c = Number(b.b);
      if (!a || !c || a === c) return res(400, { error: 'Ikki xil o\'quvchi tanlang' });
      const pub = (await db('topics?published=eq.true&select=num')).map(x => x.num);
      const nums = Array.isArray(b.topics) && b.topics.length ? b.topics.map(Number).filter(n => pub.includes(n)) : pub;
      if (!nums.length) return res(400, { error: 'Ochiq mavzu yo\'q' });
      const bank = await db(`questions?topic_num=in.(${nums.join(',')})&archived=eq.false&select=id`);
      if (!bank.length) return res(400, { error: 'Tanlangan mavzularda savol yo\'q' });
      const ids = shuffle(bank.map(x => x.id)).slice(0, Math.max(1, Number(b.count) || 15));
      await db('duels?status=eq.running', { method: 'PATCH', body: JSON.stringify({ status: 'cancelled' }) });
      const [d] = await db('duels', { method: 'POST', body: JSON.stringify({ a_id: a, b_id: c, qids: ids, perms: ids.map(() => shuffle([0, 1, 2, 3])) }) });
      return res(200, { id: d.id, count: ids.length });
    }

    if (b.action === 'duel_cancel') {
      await db('duels?status=eq.running', { method: 'PATCH', body: JSON.stringify({ status: 'cancelled' }) });
      return res(200, { ok: true });
    }

    if (b.action === 'duel_state') {
      const d = (await db('duels?status=in.(running,finished)&order=id.desc&limit=1'))[0];
      if (!d) return res(200, { duel: null });
      const stu = await db(`students?id=in.(${d.a_id},${d.b_id})&select=id,nickname,first_name`);
      const nm = id => { const s = stu.find(x => x.id === id); return s ? s.nickname || s.first_name : '?'; };
      const qs = await db(`questions?id=in.(${d.qids.join(',')})&select=id,body,opt_a,opt_b,opt_c,opt_d`);
      const qm = {};
      qs.forEach(q => { qm[q.id] = q; });
      const side = s => {
        const idx = d[s + '_idx'], ans = d[s + '_ans'];
        let cur = null;
        if (idx < d.qids.length) {
          const q = qm[d.qids[idx]];
          const o = [q.opt_a, q.opt_b, q.opt_c, q.opt_d];
          cur = { n: idx + 1, text: q.body, options: d.perms[idx].map(i => o[i]) };
        }
        return { name: nm(d[s + '_id']), idx, correct: ans.filter(x => x.ok).length, ms: ans.reduce((x, y) => x + y.ms, 0), dots: ans.map(x => x.ok), cur };
      };
      return res(200, { duel: { id: d.id, status: d.status, winner: d.winner, total: d.qids.length, a: side('a'), b: side('b') } });
    }

    return res(400, { error: 'Noma\'lum amal' });
  } catch (err) {
    return res(500, { error: 'Server xatosi' });
  }
};
