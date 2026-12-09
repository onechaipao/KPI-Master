/* KPI Master · หน้าเว็บ (ไม่ต้อง build ใช้กับโฮสต์ static ได้ทุกที่) */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const newId = () => crypto.randomUUID();
const fmt = (x, d = 1) => x == null || isNaN(x) ? '—' : Number(x).toLocaleString('th-TH', { minimumFractionDigits: d, maximumFractionDigits: d });
const num = s => { if (s === '' || s == null) return null; const x = parseFloat(String(s).replace(/,/g, '').replace('%', '')); return isNaN(x) ? NaN : x; };
const dt = s => s ? new Date(s).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '';
const LIMIT = 300;
let toastT;
const toast = m => { const l = $('#layer'); clearTimeout(toastT); l.querySelector('.toast')?.remove(); const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = m; l.appendChild(t); toastT = setTimeout(() => t.remove(), 3200); };
const CFG = window.KPI_CONFIG || {};

/* ================= Supabase ================= */
let sb = null;
try {
  sb = window.KPI_TEST_TOKEN
    ? supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { accessToken: async () => window.KPI_TEST_TOKEN })
    : supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
} catch (e) { sb = null; }
const errText = e => {
  const m = (e && (e.message || e.error_description)) || String(e);
  if (/row-level security|permission denied/i.test(m)) return 'ไม่มีสิทธิ์ทำรายการนี้';
  if (/duplicate key/i.test(m)) return 'ข้อมูลซ้ำกับที่มีอยู่แล้ว';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่';
  return m;
};
async function all(table, order, filter) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    let q = sb.from(table).select('*');
    if (filter) q = filter(q);
    order.forEach(c => { q = q.order(c); });
    const { data, error } = await q.range(from, from + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) return out;
  }
}
let pending = 0;
const busy = d => { pending += d; const s = $('#saving'); if (s) s.textContent = pending > 0 ? 'กำลังบันทึก…' : 'บันทึกแล้ว'; };
// ส่งคำสั่งเขียน ถ้าผิดพลาดแจ้งเตือนและโหลดข้อมูลใหม่ให้ตรงกับฐานข้อมูล
async function W(p, ok) {
  busy(1);
  try {
    const { data, error } = await p;
    if (error) throw error;
    if (ok) toast(ok);
    return data;
  } catch (e) {
    toast(errText(e)); await reload(); throw e;
  } finally { busy(-1); }
}

/* ================= state ================= */
let ME = null;            // { emp, role, name }
let DB = null, CUR = null, IDX = {}, MEMO = new Map(), lastLoad = 0;
const ROLE_TH = { manager: 'หัวหน้างาน / ผู้จัดการ', hr: 'HR', exec: 'ผู้บริหาร', admin: 'ผู้ดูแลระบบ' };
const role = () => ME.role;
const isStaff = () => ['hr', 'admin'].includes(role());
const viewAll = () => ['hr', 'admin', 'exec'].includes(role());

async function load() {
  const [ut, fam, pos, emp, units, lv, lw, rb, kp, sc, si, cy, st] = await Promise.all([
    all('unit_type', ['sort', 'id']), all('job_family', ['name']), all('job_position', ['name', 'id']), all('employee', ['code']),
    all('org_unit', ['name', 'id']), all('kpi_level', ['sort', 'id']), all('level_weight', ['family_id', 'level_id']), all('rating_band', ['sort', 'id']),
    all('kpi', ['code']), all('scorecard', ['id']), all('scorecard_item', ['sort', 'id']), all('cycle', ['start_date', 'id']), all('workflow_step', ['sort'])]);
  DB = {
    unitTypes: ut.map(x => ({ id: x.id, name: x.name, sort: x.sort })),
    families: fam.map(x => ({ id: x.id, name: x.name })),
    positions: pos.map(x => ({ id: x.id, name: x.name, family: x.family_id, active: x.active })),
    employees: emp.map(x => ({ id: x.id, code: x.code, name: x.name, unit: x.unit_id, pos: x.position_id, mgr: x.manager_id, start: x.start_date || '', active: x.active })),
    units: units.map(x => ({ id: x.id, name: x.name, type: x.type_id, parent: x.parent_id, head: x.head_id, active: x.active })),
    levels: lv.map(x => ({ id: x.id, name: x.name, bind: x.bind, sort: x.sort })),
    lw: {}, rating: rb.map(x => ({ id: x.id, name: x.name, min: Number(x.min_score), sort: x.sort })),
    kpis: kp.map(x => ({ id: x.id, code: x.code, name: x.name, en: x.name_en, dir: x.direction, method: x.method, input: x.input, unit: x.unit, freq: x.freq, calc: x.calc, numL: x.num_label, denL: x.den_label, active: x.active })),
    scorecards: sc.map(x => ({ id: x.id, level: x.level_id, owner: x.owner_id, items: [] })),
    cycles: cy.map(x => ({ id: x.id, name: x.name, freq: x.freq, start: x.start_date, end: x.end_date, status: x.status })),
    steps: st.map(x => ({ id: x.id, sort: x.sort, name: x.name, who: x.actor, on: x.enabled })),
    actuals: {}, reviews: {}, imports: []
  };
  lw.forEach(r => { (DB.lw[r.family_id] = DB.lw[r.family_id] || {})[r.level_id] = Number(r.weight); });
  const scMap = new Map(DB.scorecards.map(s => [s.id, s]));
  si.forEach(i => scMap.get(i.scorecard_id)?.items.push({ id: i.id, kpi: i.kpi_id, w: Number(i.weight), target: Number(i.target), thr: i.threshold == null ? null : Number(i.threshold), parent: i.parent_kpi_id, sort: i.sort }));
  if (!DB.cycles.find(c => c.id === CUR)) CUR = (DB.cycles.filter(c => c.status === 'open').pop() || DB.cycles[DB.cycles.length - 1] || {}).id || null;
  reindex();
  await loadCycle();
  lastLoad = Date.now();
}
async function loadCycle() {
  DB.actuals = {}; DB.reviews = {}; DB.imports = [];
  if (!CUR) return;
  const f = q => q.eq('cycle_id', CUR);
  const [ac, rv, ev, im] = await Promise.all([all('actual', ['owner_id', 'kpi_id'], f), all('review', ['employee_id'], f), all('review_event', ['id'], f), all('import_batch', ['at'], f)]);
  ac.forEach(a => { DB.actuals[a.owner_id + '|' + a.kpi_id] = { n: a.n == null ? null : Number(a.n), d: a.d == null ? null : Number(a.d), v: a.v == null ? null : Number(a.v), kind: a.owner_kind }; });
  rv.forEach(r => { DB.reviews[r.employee_id] = { step: r.step, hist: [] }; });
  ev.forEach(e => { (DB.reviews[e.employee_id] = DB.reviews[e.employee_id] || { step: 0, hist: [] }).hist.push({ at: dt(e.at), by: e.by_name, act: e.action, note: e.note }); });
  DB.imports = im.reverse().map(b => ({ id: b.id, name: b.name, by: b.by_name, at: dt(b.at), items: b.items, undone: b.undone }));
  MEMO.clear();
}
async function reload() { try { await load(); } catch (e) { toast(errText(e)); } go(); }
function reindex() {
  IDX = {};
  ['units', 'positions', 'employees', 'kpis', 'levels', 'families', 'unitTypes'].forEach(a => { IDX[a] = new Map(DB[a].map(x => [x.id, x])); });
  IDX.card = new Map(DB.scorecards.map(s => [s.level + '|' + s.owner, s]));
  IDX.kids = new Map(); DB.units.forEach(u => { if (u.parent) { const k = IDX.kids.get(u.parent) || []; k.push(u); IDX.kids.set(u.parent, k); } });
  MEMO.clear();
}
const byId = (arr, id) => id ? IDX[arr]?.get(id) : undefined;
const kpi = id => byId('kpis', id), emp = id => byId('employees', id), unit = id => byId('units', id), pos = id => byId('positions', id);
const posName = e => pos(e?.pos)?.name || '—', unitName = e => unit(e?.unit)?.name || '—';
const cyc = () => DB.cycles.find(c => c.id === CUR) || { name: '—', status: 'closed', freq: 'monthly', start: '' };
const cycOpen = () => cyc().status === 'open';

/* ================= scoring ================= */
const ancestors = id => { const out = []; let u = unit(id), guard = 0; while (u && guard++ < 100) { out.push(u); u = u.parent ? unit(u.parent) : null; } return out; };
const subtree = id => { const out = [id]; for (let i = 0; i < out.length; i++) (IDX.kids.get(out[i]) || []).forEach(k => out.push(k.id)); return out; };
const levelOwner = (lv, e) => {
  if (lv.bind === 'org') { const r = ancestors(e.unit).pop(); return r && { type: 'unit', id: r.id }; }
  if (lv.bind === 'position') return e.pos && { type: 'emp', id: e.pos };
  const t = lv.bind.slice(5); const u = ancestors(e.unit).find(a => a.type === t); return u && { type: 'unit', id: u.id };
};
const cardFor = (lvId, ownerId) => IDX.card.get(lvId + '|' + ownerId);
const posLevel = () => DB.levels.find(l => l.bind === 'position');
const indivCard = e => { const l = posLevel(); return l && e.pos ? cardFor(l.id, e.pos) : null; };
const actKey = (owner, k) => owner + '|' + k;
const value = (k, a) => { if (!a) return null; if (k.input === 'ratio') { if (a.n == null || a.d == null || a.d === 0) return null; return a.n / a.d * 100; } return a.v == null ? null : a.v; };
function scoreItem(k, it, a) {
  const v = value(k, a);
  if (v == null) return { v: null, r: null, st: 'none' };
  let met, r;
  if (k.dir === 'up') { met = v >= it.target; r = k.method === 'pass' ? (met ? 1 : 0) : (it.thr != null && v < it.thr ? 0 : Math.min(1, it.target > 0 ? v / it.target : 1)); }
  else { met = v <= it.target; r = k.method === 'pass' ? (met ? 1 : 0) : met ? 1 : (it.thr != null && v > it.thr ? 0 : (v > 0 ? it.target / v : 1)); }
  const below = it.thr != null && ((k.dir === 'up' && v < it.thr) || (k.dir === 'down' && v > it.thr));
  return { v, r, st: met ? 'ok' : (below || k.method === 'pass') ? 'off' : 'risk' };
}
function evalEmp(e) {
  if (MEMO.has(e.id)) return MEMO.get(e.id);
  const fam = pos(e.pos)?.family;
  const out = { levels: [], miss: 0 };
  let sum = 0, wsum = 0, incomplete = false;
  for (const lv of DB.levels) {
    const o = levelOwner(lv, e), sc = o && cardFor(lv.id, o.id);
    const lw = ((DB.lw[fam] || {})[lv.id]) || 0;
    const L = { lv, lw, sc, owner: o, items: [], score: null, miss: 0, annual: false };
    if (sc) {
      let s = 0, w = 0, counted = 0;
      for (const it of sc.items) {
        const k = kpi(it.kpi); if (!k) continue;
        const annual = k.freq === 'annual' && cyc().freq !== 'annual';
        const aOwner = o.type === 'unit' ? o.id : e.id;
        const a = DB.actuals[actKey(aOwner, k.id)];
        const res = annual ? { v: null, r: null, st: 'none' } : scoreItem(k, it, a);
        L.items.push({ it, k, a, res, annual, aOwner });
        if (annual) continue;
        counted++;
        if (res.r == null) { L.miss++; continue; }
        s += it.w * res.r; w += it.w;
      }
      L.annual = counted === 0;
      if (!L.annual && L.miss === 0) L.score = w ? s / w * 100 : null;
      if (!L.annual && L.miss) incomplete = true;
    }
    out.miss += L.miss;
    if (L.score != null && lw > 0) { sum += L.score * lw; wsum += lw; }
    out.levels.push(L);
  }
  out.overall = !incomplete && wsum ? sum / wsum : null;
  out.rating = out.overall == null ? null : (DB.rating.slice().sort((a, b) => b.min - a.min).find(r => out.overall >= r.min) || {}).name;
  MEMO.set(e.id, out);
  return out;
}
const STAT = { ok: ['ถึงเป้า', 'c-ok', 'ผลจริงถึงหรือดีกว่าเป้า'], risk: ['เสี่ยง', 'c-risk', 'ต่ำกว่าเป้า ควรมีแผนแก้ไข'], off: ['ต่ำกว่าเกณฑ์', 'c-off', 'ต่ำกว่าค่าขั้นต่ำ หรือไม่ผ่านเกณฑ์ผ่าน/ไม่ผ่าน'], none: ['ยังไม่มีผล', '', 'ยังไม่ได้กรอกค่าจริง'] };
const chip = st => `<span class="chip ${STAT[st][1]}" data-tip="${STAT[st][2]}">${STAT[st][0]}</span>`;
const tgtTxt = (k, it) => (k.dir === 'up' ? '≥ ' : '≤ ') + fmt(it.target, it.target % 1 ? 2 : 0) + (k.unit === '%' ? '%' : ' ' + k.unit);

/* ================= workflow ================= */
const activeSteps = () => DB.steps.filter((s, i) => s.on || i === 0);
const rv = id => DB.reviews[id] || { step: 0, hist: [] };
const headOf = e => (ancestors(e.unit).find(u => u.head && u.head !== e.id) || {}).head || null;
const canAct = (who, e) => {
  if (who === 'manager') return e.mgr ? e.mgr === ME.emp : isStaff();
  if (who === 'head') { const h = headOf(e); return h ? h === ME.emp : isStaff(); }
  if (who === 'hr') return isStaff();
  return ['exec', 'admin'].includes(role());
};
const actorName = (who, e) => who === 'manager' ? (emp(e.mgr)?.name || 'HR') : who === 'head' ? (emp(headOf(e))?.name || 'HR') : who === 'hr' ? 'HR' : 'ผู้บริหาร';
const reviewState = e => {
  const r = rv(e.id), st = activeSteps();
  if (r.step >= st.length) return { label: 'อนุมัติแล้ว', cls: 'c-ok', done: true };
  if (!cycOpen()) return { label: 'ปิดรอบ (ไม่ได้อนุมัติ)', cls: '', done: true };
  const s = st[r.step];
  return { label: r.step === 0 ? 'ร่าง' : 'รอ' + s.name, cls: r.step === 0 ? '' : 'c-risk', done: false, step: s, who: actorName(s.who, e) };
};
const myTurn = e => { const s = reviewState(e); return !s.done && canAct(s.step.who, e) && !(rv(e.id).step === 0 && evalEmp(e).miss); };
const myUnits = () => { if (!ME.emp) return []; const roots = DB.units.filter(u => u.head === ME.emp); return [...new Set(roots.flatMap(u => subtree(u.id)))]; };
let VIS = null;
const visibleEmps = () => {
  if (VIS) return VIS;
  const ok = e => e.active && e.unit && e.pos;
  if (viewAll()) return VIS = DB.employees.filter(ok);
  const mu = new Set(myUnits());
  return VIS = DB.employees.filter(e => ok(e) && e.id !== ME.emp && (e.mgr === ME.emp || mu.has(e.unit)));
};

/* ================= navigation ================= */
const MENU = [
  { g: null, items: [['home', 'หน้าหลัก', 'Home', 'งานที่รอคุณทำ และความคืบหน้าของรอบนี้', 'all']] },
  { g: 'การประเมิน', items: [
    ['collect', 'บันทึกผลงาน', 'Data Collection', 'กรอกค่าจริงของ KPI รายคนและรายหน่วยงาน', 'manager hr admin'],
    ['import', 'นำเข้าข้อมูล', 'Data Import', 'นำเข้าค่าจริงจากไฟล์ Excel หรือ CSV โดยจับคู่คอลัมน์เอง', 'manager hr admin'],
    ['reviews', 'แบบประเมินผล', 'Performance Reviews', 'ตรวจ ส่งต่อ อนุมัติ หรือส่งกลับแบบประเมินผลรายคน', 'all']] },
  { g: 'KPI', items: [
    ['kpis', 'คลัง KPI', 'KPI Library', 'นิยาม KPI กลาง: วิธีนับ ทิศทาง หน่วย และวิธีให้คะแนน', 'hr admin'],
    ['scorecards', 'สกอร์การ์ด', 'Scorecards', 'ชุด KPI น้ำหนัก เป้า และขั้นต่ำ ของแต่ละหน่วยงานหรือตำแหน่ง', 'hr admin']] },
  { g: 'องค์กร', items: [
    ['units', 'หน่วยงาน', 'Org Structure', 'สร้างและปรับโครงสร้างหน่วยงานได้ไม่จำกัดชั้น', 'hr admin'],
    ['positions', 'ตำแหน่งงาน', 'Positions', 'ตำแหน่งงานและกลุ่มตำแหน่ง', 'hr admin'],
    ['employees', 'พนักงาน', 'Employees', 'ทะเบียนพนักงาน หน่วยงาน ตำแหน่ง และหัวหน้าสายตรง', 'hr admin']] },
  { g: 'วิเคราะห์', items: [['reports', 'รายงาน', 'Reports', 'ผลประเมินตามหน่วยงาน การกระจายผล และ KPI ที่ต่ำกว่าเป้า', 'manager hr exec admin']] },
  { g: 'ระบบ', items: [['settings', 'ตั้งค่า', 'Settings', 'ระดับ KPI น้ำหนัก เกณฑ์ประเมิน ขั้นตอนอนุมัติ รอบประเมิน ผู้ใช้และสิทธิ์ และประวัติการใช้งาน', 'hr admin']] }];
const allowed = v => MENU.flatMap(g => g.items).some(i => i[0] === v && (i[4] === 'all' || i[4].split(' ').includes(role())));
function renderNav(view) {
  const cnt = visibleEmps().filter(myTurn).length;
  const cur = view.startsWith('review-') ? 'reviews' : view;
  $('#side').innerHTML = `<div class="brand">KPI <b>Master</b></div>` + MENU.map(g => {
    const its = g.items.filter(i => i[4] === 'all' || i[4].split(' ').includes(role()));
    if (!its.length) return '';
    return (g.g ? `<div class="grp">${g.g}</div>` : '') + its.map(i => `<a class="nav${cur === i[0] ? ' on' : ''}" href="#${i[0]}" data-tip="${esc(i[3])}"${cur === i[0] ? ' aria-current="page"' : ''}>${i[1]}<small>${i[2]}</small>${i[0] === 'reviews' && cnt ? `<span class="cnt" aria-label="รอคุณ ${cnt} ใบ">${cnt}</span>` : ''}</a>`).join('');
  }).join('') + `<div style="margin-top:auto;padding:14px 12px 4px" class="sm mut">${esc(ME.name)}<br>${esc(ROLE_TH[role()])}<div class="row" style="margin-top:8px;gap:6px"><button class="btn sm" id="pwbtn">เปลี่ยนรหัสผ่าน</button><button class="btn sm" id="logout">ออกจากระบบ</button></div></div>`;
}
const ph = (title, sub, actions = '') => `<div class="ph"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div><div class="row">${actions}</div></div>`;
const more = (shown, total) => total > shown ? `<div class="more">แสดง ${shown.toLocaleString()} จาก ${total.toLocaleString()} รายการ ใช้ช่องค้นหาหรือเลือกหน่วยงานเพื่อดูส่วนที่เหลือ</div>` : '';
const unitOpts = (sel, blank = 'ทุกหน่วยงาน') => `<option value="">${blank}</option>` + DB.units.filter(u => u.active).map(u => `<option value="${u.id}" ${u.id === sel ? 'selected' : ''}>${esc('—'.repeat(Math.max(0, ancestors(u.id).length - 1)) + ' ' + u.name)}</option>`).join('');
const inUnit = (e, uid) => !uid || ancestors(e.unit).some(a => a.id === uid);
const matchQ = (e, q) => !q || (e.name + ' ' + e.code).toLowerCase().includes(q.toLowerCase());

/* ================= views ================= */
const V = {};
V.home = () => {
  const es = visibleEmps(), r = role();
  const mine = es.filter(myTurn);
  const fill = ['manager', 'hr', 'admin'].includes(r) && !viewAll() ? es.filter(e => evalEmp(e).miss && rv(e.id).step === 0 && cycOpen()) : [];
  const tasks = [
    ...fill.map(e => ({ t: `กรอกผลงานของ ${e.name} ให้ครบ`, d: `ยังขาด ${evalEmp(e).miss} ค่า`, a: `<a class="btn sm" href="#collect" data-emp="${e.id}">กรอกต่อ</a>`, c: 'c-risk', k: 'กรอกผล' })),
    ...mine.map(e => ({ t: `${rv(e.id).step === 0 ? 'ส่งแบบประเมิน' : reviewState(e).step.name}: ${e.name}`, d: `${posName(e)} · ${unitName(e)}`, a: `<a class="btn sm p" href="#review-${e.id}">เปิดแบบประเมิน</a>`, c: 'c-acc', k: 'รอคุณ' }))];
  const byStatus = {}; es.forEach(e => { const s = reviewState(e).label; byStatus[s] = (byStatus[s] || 0) + 1; });
  const total = es.length, approved = byStatus['อนุมัติแล้ว'] || 0;
  return ph(`สวัสดี ${esc(ME.name)}`, CUR ? `รอบ ${esc(cyc().name)} · ${cycOpen() ? 'เปิดอยู่' : 'ปิดแล้ว'}` : 'ยังไม่มีรอบประเมิน ' + (isStaff() ? 'เปิดรอบได้ที่ ตั้งค่า > รอบประเมิน' : 'รอ HR เปิดรอบ')) + `
  <div class="grid" style="margin-bottom:16px">
    <div class="card pad" data-tip="งานที่รอคุณทำในรอบนี้"><div class="mut sm">งานที่รอคุณ</div><div class="big">${tasks.length}</div></div>
    <div class="card pad" data-tip="จำนวนแบบประเมินผลที่คุณมีสิทธิ์เห็นในรอบนี้"><div class="mut sm">แบบประเมินผลในขอบเขตของคุณ</div><div class="big">${total.toLocaleString()}</div></div>
    <div class="card pad" data-tip="แบบประเมินผลที่ผ่านทุกขั้นแล้ว"><div class="mut sm">อนุมัติแล้ว</div><div class="big">${approved.toLocaleString()} <span class="mut" style="font-size:18px">/ ${total.toLocaleString()}</span></div><div class="bar" style="margin-top:8px"><i style="width:${total ? approved / total * 100 : 0}%"></i></div></div>
  </div>
  <section class="card" aria-labelledby="th"><h2 id="th" style="margin:0;padding:16px 20px 6px;font-size:18px">งานของฉัน</h2>
  ${tasks.length ? tasks.slice(0, 30).map(t => `<div class="row" style="padding:14px 20px;border-top:1px solid var(--line);justify-content:space-between"><div class="row" style="gap:14px"><span class="chip ${t.c}">${t.k}</span><div><div class="b">${esc(t.t)}</div><div class="mut sm">${esc(t.d)}</div></div></div>${t.a}</div>`).join('') + (tasks.length > 30 ? `<div class="more">มีอีก ${tasks.length - 30} งาน <a href="#reviews">ดูทั้งหมดในแบบประเมินผล</a></div>` : '') : `<div class="empty">ไม่มีงานค้าง</div>`}
  </section>
  <section class="card" style="margin-top:16px" aria-labelledby="sx"><h2 id="sx" style="margin:0;padding:16px 20px 6px;font-size:18px">สถานะแบบประเมินผลรอบนี้</h2>
  <div class="row" style="padding:8px 20px 18px">${Object.entries(byStatus).map(([s, n]) => `<span class="chip" style="font-size:14px;padding:6px 12px">${esc(s)} · ${n.toLocaleString()}</span>`).join('') || '<span class="mut">—</span>'}</div></section>`;
};

let selEmp = null, collectTab = 'emp', colQ = '', colUnit = '', selUnit = null;
V.collect = () => {
  const head = ph('บันทึกผลงาน', `กรอกค่าจริงของรอบ ${esc(cyc().name)} ระบบบันทึกให้อัตโนมัติ และคำนวณผลทันที`, `<a class="btn" href="#import">นำเข้าจากไฟล์</a>`);
  if (!CUR) return head + `<div class="card empty">ยังไม่มีรอบประเมิน</div>`;
  if (!cycOpen()) return head + `<div class="notice">รอบนี้ปิดแล้ว แก้ค่าไม่ได้</div>`;
  const all = visibleEmps().filter(e => indivCard(e));
  const unitLevels = DB.levels.filter(l => l.bind !== 'position');
  const mu = new Set(myUnits());
  const units = DB.units.filter(u => u.active && (isStaff() || mu.has(u.id)) && unitLevels.some(l => cardFor(l.id, u.id)));
  const tabs = `<div class="tabs" role="tablist"><button class="tab ${collectTab === 'emp' ? 'on' : ''}" data-ctab="emp" role="tab" aria-selected="${collectTab === 'emp'}">รายคน</button>${units.length ? `<button class="tab ${collectTab === 'unit' ? 'on' : ''}" data-ctab="unit" role="tab" aria-selected="${collectTab === 'unit'}">หน่วยงาน</button>` : ''}</div>`;
  if (collectTab === 'unit' && units.length) {
    if (!units.find(u => u.id === selUnit)) selUnit = units[0].id;
    const u = unit(selUnit);
    const cards = unitLevels.map(l => [l, cardFor(l.id, u.id)]).filter(x => x[1]);
    return head + tabs + `<div class="card pad row" style="margin-bottom:12px"><label class="fld" style="flex:1 1 300px">หน่วยงาน<select id="selunit">${units.map(x => `<option value="${x.id}" ${x.id === u.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label><div class="mut sm" style="flex:2 1 300px">KPI ของหน่วยงานกรอกครั้งเดียว ทุกคนในหน่วยงานได้ค่าเดียวกัน</div></div>` +
      cards.map(([l, sc]) => `<div class="col" style="margin-bottom:16px"><h2 style="margin:4px 0;font-size:20px">${esc(l.name)}</h2>${sc.items.map((it, i) => kpiCard(kpi(it.kpi), it, u.id, i + 1, false)).join('')}</div>`).join('');
  }
  const es = all.filter(e => matchQ(e, colQ) && inUnit(e, colUnit));
  if (!es.find(e => e.id === selEmp)) selEmp = (es.find(e => evalEmp(e).miss && rv(e.id).step === 0) || es[0] || {}).id;
  const filters = all.length > 15 ? `<div class="filters"><input id="colq" placeholder="ค้นหาชื่อหรือรหัส" value="${esc(colQ)}" aria-label="ค้นหา">${viewAll() ? `<select id="colunit" aria-label="หน่วยงาน">${unitOpts(colUnit)}</select>` : ''}</div>` : '';
  if (!es.length) return head + tabs + filters + `<div class="card empty">${all.length ? 'ไม่พบตามที่ค้นหา' : 'ไม่มีพนักงานที่คุณต้องกรอกผล หรือตำแหน่งของพนักงานยังไม่มีสกอร์การ์ดรายบุคคล'}</div>`;
  const e = emp(selEmp), ev = evalEmp(e), L = ev.levels.find(l => l.lv.bind === 'position'), locked = rv(e.id).step > 0;
  const shown = es.slice(0, 100);
  const list = shown.map(x => { const lx = evalEmp(x).levels.find(l => l.lv.bind === 'position'); const m = lx?.miss || 0, n = indivCard(x)?.items.length || 0; return `<button class="pl ${x.id === selEmp ? 'on' : ''}" data-emp="${x.id}"><span class="row" style="justify-content:space-between;width:100%"><span class="b">${esc(x.name)}</span>${rv(x.id).step > 0 ? '<span class="chip">ส่งแล้ว</span>' : m ? `<span class="chip c-risk">ขาด ${m}</span>` : `<span class="chip c-ok">ครบ</span>`}</span><span class="mut sm">${esc(posName(x))}</span><span class="bar" style="width:100%"><i style="width:${n ? (n - m) / n * 100 : 0}%"></i></span></button>`; }).join('') + (es.length > 100 ? `<div class="mut sm" style="padding:10px">แสดง 100 จาก ${es.length} คน ค้นหาเพื่อหาคนที่เหลือ</div>` : '');
  const idx = es.indexOf(e), next = es[idx + 1];
  return head + tabs + filters + `<div class="row" style="align-items:flex-start;gap:20px">
    <section class="card" aria-label="รายชื่อ" style="flex:1 1 250px;max-width:300px;padding:10px;max-height:80vh;overflow-y:auto">${list}</section>
    <section class="col" style="flex:3 1 520px">
      <div class="card pad row" style="justify-content:space-between"><div><h2 style="margin:0;font-size:22px">${esc(e.name)}</h2><div class="mut sm">${esc(posName(e))} · ${esc(e.code)}${e.start && e.start > cyc().start ? ` · เริ่มงาน ${esc(e.start)} (กลางรอบ)` : ''}</div></div>
      <div style="text-align:right" data-tip="ผลรวมคะแนนถ่วงน้ำหนักของ KPI รายบุคคล คำนวณเมื่อกรอกครบ" class="tb"><div class="mut sm">คะแนน ${esc(L?.lv.name || '')}</div><div class="big" id="lvscore">${L && L.score != null ? fmt(L.score) + '%' : '—'}</div></div></div>
      ${locked ? `<div class="notice">แบบประเมินของคนนี้ส่งแล้ว (${esc(reviewState(e).label)}) ต้องให้ผู้ตรวจส่งกลับก่อนจึงแก้ได้</div>` : ''}
      ${L ? L.items.map((x, i) => kpiCard(x.k, x.it, e.id, i + 1, locked || x.annual)).join('') : ''}
      <div class="card pad row" style="justify-content:space-between;position:sticky;bottom:12px;box-shadow:0 8px 24px rgba(0,0,0,.08)"><span><span class="b" style="color:var(--ok)">บันทึกอัตโนมัติ</span> <span class="mut" id="leftmsg">· ${L && L.miss ? 'ยังขาด ' + L.miss + ' ค่า (กรอบสีส้ม)' : 'คนนี้กรอกครบแล้ว'}</span></span>
      <span class="row">${next ? `<button class="btn p" data-emp="${next.id}">คนถัดไป →</button>` : `<a class="btn p" href="#reviews">ไปที่แบบประเมินผล</a>`}</span></div>
    </section></div>`;
};
function kpiCard(k, it, owner, no, locked) {
  const a = DB.actuals[actKey(owner, k.id)] || {}, res = scoreItem(k, it, a), ratio = k.input === 'ratio';
  const inp = (f, lab, val) => `<label class="fld">${esc(lab)}<input class="kin${val == null || val === '' ? ' miss' : ''}" inputmode="decimal" data-owner="${owner}" data-kpi="${k.id}" data-f="${f}" value="${val ?? ''}" ${locked ? 'disabled' : ''}></label>`;
  return `<div class="card kcard" data-card="${owner}|${k.id}">
    <div><div class="b" style="font-size:17px">${no}. ${esc(k.name)}</div><div class="mut sm">${esc(k.en)} · <span data-tip="น้ำหนักของ KPI นี้ในระดับเดียวกัน รวมกันต้องเท่ากับ 100">น้ำหนัก ${it.w}</span> · <span data-tip="ทำได้ถึงค่านี้ได้คะแนนเต็มน้ำหนัก">เป้า ${tgtTxt(k, it)}</span>${it.thr != null ? ` · <span data-tip="ต่ำกว่าค่านี้ได้ 0 คะแนน">ขั้นต่ำ ${fmt(it.thr, 0)}</span>` : ''}${k.freq === 'annual' ? ' · <span data-tip="KPI รายปี กรอกในรอบประเมินรายปี">รายปี</span>' : ''} · <span class="help" tabindex="0" data-tip="วิธีนับ: ${esc(k.calc)}">?</span></div></div>
    <div class="kins">${ratio ? inp('n', k.numL || 'ตัวตั้ง', a.n) + '<span style="font-size:20px;padding-bottom:9px" class="mut">÷</span>' + inp('d', k.denL || 'ตัวหาร', a.d) : inp('v', 'ผลลัพธ์ (' + k.unit + ')', a.v)}</div>
    <div style="text-align:right" class="out">${outHtml(k, res)}</div></div>`;
}
const outHtml = (k, res) => { const color = res.st === 'ok' ? 'var(--ok)' : res.st === 'none' ? 'var(--mut)' : res.st === 'risk' ? 'var(--rk)' : 'var(--bad)'; return `<div class="big" style="font-size:24px;color:${color}">${res.v == null ? 'ยังไม่กรอก' : fmt(res.v) + (k.unit === '%' ? '%' : '')}</div>${res.v == null ? '<div class="mut sm">กรอกให้ครบเพื่อคำนวณ</div>' : chip(res.st)}`; };

/* ---------- import ---------- */
let IMP = null;
V.import = () => {
  const hist = DB.imports;
  let body = '';
  if (!CUR || !cycOpen()) body = `<div class="notice">${CUR ? 'รอบนี้ปิดแล้ว นำเข้าไม่ได้' : 'ยังไม่มีรอบประเมิน'}</div>`;
  else if (!IMP) body = `<div class="card pad col">
      <div class="b" style="font-size:18px">1. เลือกไฟล์ หรือวางข้อมูล</div>
      <p class="mut" style="margin:0">ใช้ไฟล์ที่มีอยู่ได้เลย ไม่ต้องใช้เทมเพลต แถวแรกต้องเป็นหัวคอลัมน์ 1 แถว = พนักงาน 1 คน หรือหน่วยงาน 1 หน่วย รองรับ Excel (.xlsx) และ CSV</p>
      <label class="fld">ไฟล์ <input type="file" id="impfile" accept=".xlsx,.xls,.csv"></label>
      <label class="fld">หรือวางข้อมูลจาก Excel ที่นี่ (คัดลอกทั้งตารางรวมหัวคอลัมน์) <textarea id="imppaste" placeholder="รหัสพนักงาน	สายที่ตรวจ	สายที่ต้องตรวจ"></textarea></label>
      <div class="row"><button class="btn p" id="impread">อ่านข้อมูล</button></div></div>`;
  else if (IMP.stage === 'map') {
    const opts = [['', '— ไม่ใช้ —'], ['emp', 'รหัสพนักงาน'], ['unit', 'ชื่อหน่วยงาน'], ...DB.kpis.filter(k => k.active).flatMap(k => k.input === 'ratio' ? [[k.id + ':n', `${k.code} ${k.name} · ${k.numL || 'ตัวตั้ง'}`], [k.id + ':d', `${k.code} ${k.name} · ${k.denL || 'ตัวหาร'}`]] : [[k.id + ':v', `${k.code} ${k.name} · ผลลัพธ์`]])];
    body = `<div class="card pad col"><div class="b" style="font-size:18px">2. จับคู่คอลัมน์ · ${esc(IMP.name)} · ${IMP.rows.length.toLocaleString()} แถว</div>
      <div class="scroll"><table><thead><tr><th>คอลัมน์ในไฟล์</th><th>ตัวอย่างแถวแรก</th><th class="tb" data-tip="บอกระบบว่าคอลัมน์นี้คือข้อมูลอะไร">จับคู่กับ</th></tr></thead><tbody>
      ${IMP.cols.map((c, i) => `<tr><td class="b">${esc(c)}</td><td class="mut">${esc(IMP.rows[0]?.[i] ?? '')}</td><td><select data-map="${i}" aria-label="จับคู่ ${esc(c)}" style="width:100%;max-width:440px">${opts.map(o => `<option value="${o[0]}" ${IMP.map[i] === o[0] ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select></td></tr>`).join('')}
      </tbody></table></div><div class="row"><button class="btn" id="impback">← เลือกไฟล์ใหม่</button><button class="btn p" id="impval">3. ตรวจข้อมูล</button></div></div>`;
  } else {
    const ok = IMP.res.filter(r => !r.err), bad = IMP.res.filter(r => r.err), show = [...bad, ...ok].slice(0, 500);
    body = `<div class="card pad col"><div class="b" style="font-size:18px">3. ผลการตรวจ: ผ่าน ${ok.length.toLocaleString()} ค่า · ไม่ผ่าน ${bad.length.toLocaleString()} ค่า</div>
      ${bad.length ? `<div class="notice w">แถวที่ไม่ผ่านจะไม่ถูกบันทึก แก้ในไฟล์แล้วนำเข้าใหม่ได้</div>` : ''}
      <div class="scroll" style="max-height:420px;overflow-y:auto"><table><thead><tr><th>แถว</th><th>พนักงาน / หน่วยงาน</th><th>KPI</th><th class="n">ค่า</th><th>ผล</th></tr></thead><tbody>
      ${show.map(r => `<tr><td class="n">${r.row}</td><td>${esc(r.who)}</td><td>${esc(r.kname)}</td><td class="n">${esc(r.val)}</td><td>${r.err ? `<span class="chip c-off">${esc(r.err)}</span>` : r.over ? `<span class="chip c-risk" data-tip="มีค่าเดิมอยู่แล้ว ย้อนกลับการนำเข้าได้ภายหลัง">เขียนทับค่าเดิม</span>` : '<span class="chip c-ok">ผ่าน</span>'}</td></tr>`).join('')}
      </tbody></table></div>${IMP.res.length > 500 ? `<div class="mut sm">แสดง 500 จาก ${IMP.res.length.toLocaleString()} ค่า (ค่าที่ไม่ผ่านแสดงก่อน)</div>` : ''}<div class="row"><button class="btn" id="impmap">← แก้การจับคู่</button><button class="btn p" id="imppost" ${ok.length ? '' : 'disabled'}>4. บันทึก ${ok.length.toLocaleString()} ค่า</button></div></div>`;
  }
  return ph('นำเข้าข้อมูล', `นำเข้าค่าจริงของรอบ ${esc(cyc().name)} จากไฟล์ ระบบตรวจทุกแถวก่อนบันทึก`) + body + `
  <section class="card" style="margin-top:16px"><h2 style="margin:0;padding:16px 20px 6px;font-size:18px">ประวัติการนำเข้ารอบนี้</h2>
  ${hist.length ? `<div class="scroll"><table><thead><tr><th>เวลา</th><th>ไฟล์</th><th>โดย</th><th class="n">จำนวนค่า</th><th></th></tr></thead><tbody>${hist.map(h => `<tr><td>${esc(h.at)}</td><td>${esc(h.name)}</td><td>${esc(h.by)}</td><td class="n">${h.items.length.toLocaleString()}</td><td>${h.undone ? '<span class="chip">ย้อนกลับแล้ว</span>' : cycOpen() ? `<button class="btn sm warn" data-undo="${h.id}" data-tip="คืนค่าก่อนนำเข้าไฟล์นี้">ย้อนกลับ</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">ยังไม่มีการนำเข้า</div>'}</section>`;
};
function guessMap(c) {
  const s = c.toLowerCase().trim();
  if (/รหัส|code|emp/.test(s)) return 'emp';
  if (/หน่วยงาน|แผนก|unit|dept/.test(s)) return 'unit';
  for (const k of DB.kpis) {
    if (k.input === 'ratio') { if (k.numL && s === k.numL.toLowerCase()) return k.id + ':n'; if (k.denL && s === k.denL.toLowerCase()) return k.id + ':d'; }
    else if (s === k.name.toLowerCase() || s === k.code.toLowerCase()) return k.id + ':v';
  }
  return '';
}
function loadTable(name, aoa) {
  aoa = aoa.filter(r => r && r.some(c => String(c ?? '').trim() !== ''));
  if (aoa.length < 2) { toast('ไม่พบข้อมูล ต้องมีหัวคอลัมน์และอย่างน้อย 1 แถว'); return; }
  const cols = aoa[0].map(c => String(c ?? '').trim());
  IMP = { name, cols, rows: aoa.slice(1).map(r => cols.map((_, i) => r[i] ?? '')), map: cols.map(guessMap), stage: 'map' };
  go();
}
function validateImport() {
  const res = [], ei = IMP.map.indexOf('emp'), ui = IMP.map.indexOf('unit');
  const byCode = new Map(DB.employees.map(e => [e.code.toUpperCase(), e])), byUnitName = new Map(DB.units.filter(u => u.active).map(u => [u.name.trim(), u]));
  const vis = new Set(visibleEmps().map(e => e.id)), mu = new Set(myUnits());
  const seen = new Set();
  IMP.rows.forEach((r, ri) => {
    let e = null, u = null, who = '', err0 = '';
    if (ei >= 0 && String(r[ei]).trim()) { who = String(r[ei]).trim(); e = byCode.get(who.toUpperCase()); if (!e) err0 = 'ไม่พบรหัสพนักงาน'; else if (!vis.has(e.id)) err0 = 'ไม่อยู่ในขอบเขตสิทธิ์ของคุณ'; }
    else if (ui >= 0 && String(r[ui]).trim()) { who = String(r[ui]).trim(); u = byUnitName.get(who); if (!u) err0 = 'ไม่พบหน่วยงาน'; else if (!isStaff() && !mu.has(u.id)) err0 = 'ไม่อยู่ในขอบเขตสิทธิ์ของคุณ'; }
    else err0 = 'ไม่มีรหัสพนักงานหรือชื่อหน่วยงาน';
    const per = {};
    IMP.map.forEach((m, ci) => { if (!m.includes(':')) return; const [kid, f] = m.split(':'); (per[kid] = per[kid] || {})[f] = r[ci]; });
    if (!Object.keys(per).length) { res.push({ row: ri + 2, who, kname: '—', val: '', err: 'ไม่ได้จับคู่คอลัมน์ KPI' }); return; }
    for (const [kid, f] of Object.entries(per)) {
      const k = kpi(kid), owner = e ? e.id : u ? u.id : null; let err = err0;
      const vals = {};
      for (const [ff, raw] of Object.entries(f)) { if (raw === '' || raw == null) continue; const x = num(raw); if (isNaN(x)) err = err || 'ค่าไม่ใช่ตัวเลข'; else vals[ff] = x; }
      if (!err && !Object.keys(vals).length) continue;
      if (!err && k.input === 'ratio' && (vals.n == null || vals.d == null)) err = 'ต้องมีทั้งตัวตั้งและตัวหาร';
      if (!err && k.input === 'ratio' && vals.d === 0) err = 'ตัวหารเป็น 0';
      if (!err && (vals.n < 0 || vals.d < 0)) err = 'ค่าติดลบ';
      if (!err && e) { const sc = indivCard(e); if (!sc || !sc.items.some(i => i.kpi === kid)) err = 'KPI นี้ไม่อยู่ในสกอร์การ์ดของคนนี้'; else if (rv(e.id).step > 0) err = 'แบบประเมินส่งแล้ว แก้ไม่ได้'; }
      if (!err && u && !DB.scorecards.some(s => s.owner === u.id && s.items.some(i => i.kpi === kid))) err = 'KPI นี้ไม่อยู่ในสกอร์การ์ดของหน่วยงานนี้';
      if (!err && seen.has(owner + kid)) err = 'ซ้ำกับแถวก่อนหน้าในไฟล์';
      if (!err) seen.add(owner + kid);
      res.push({ row: ri + 2, who: e ? e.code + ' ' + e.name : who, kname: k.code + ' ' + k.name, val: k.input === 'ratio' ? `${vals.n ?? '?'} / ${vals.d ?? '?'}` : vals.v, err, owner, kind: e ? 'emp' : 'unit', kid, vals, over: !err && !!DB.actuals[actKey(owner, kid)] });
    }
  });
  IMP.res = res; IMP.stage = 'val'; go();
}
const actualRow = (owner, kind, kid, a, source) => ({ cycle_id: CUR, owner_kind: kind, owner_id: owner, kpi_id: kid, n: a.n ?? null, d: a.d ?? null, v: a.v ?? null, source });
async function upsertActuals(rows) { for (let i = 0; i < rows.length; i += 500) await W(sb.from('actual').upsert(rows.slice(i, i + 500), { onConflict: 'cycle_id,owner_id,kpi_id' })); }
async function postImport() {
  const ok = IMP.res.filter(r => !r.err), id = newId();
  const items = ok.map(r => ({ owner: r.owner, kind: r.kind, kpi: r.kid, prev: DB.actuals[actKey(r.owner, r.kid)] ? (({ n, d, v }) => ({ n, d, v }))(DB.actuals[actKey(r.owner, r.kid)]) : null }));
  await W(sb.from('import_batch').insert({ id, cycle_id: CUR, name: IMP.name, items }));
  await upsertActuals(ok.map(r => actualRow(r.owner, r.kind, r.kid, r.vals, 'import:' + id)));
  toast(`บันทึก ${ok.length.toLocaleString()} ค่าแล้ว`); IMP = null; await reload();
}
async function undoImport(id) {
  const h = DB.imports.find(x => x.id === id); if (!h) return;
  const restore = h.items.filter(i => i.prev).map(i => actualRow(i.owner, i.kind, i.kpi, i.prev, 'undo:' + id));
  const del = h.items.filter(i => !i.prev);
  if (restore.length) await upsertActuals(restore);
  for (let i = 0; i < del.length; i += 200) {
    const part = del.slice(i, i + 200);
    for (const kid of [...new Set(part.map(x => x.kpi))]) await W(sb.from('actual').delete().eq('cycle_id', CUR).eq('kpi_id', kid).in('owner_id', part.filter(x => x.kpi === kid).map(x => x.owner)));
  }
  await W(sb.from('import_batch').update({ undone: true }).eq('id', id), 'ย้อนกลับแล้ว');
  await reload();
}

/* ---------- reviews ---------- */
let rvFilter = 'mine', rvSel = new Set(), rvQ = '', rvUnit = '';
V.reviews = () => {
  const es = visibleEmps();
  const groups = { mine: es.filter(myTurn), draft: es.filter(e => rv(e.id).step === 0 && !reviewState(e).done), done: es.filter(e => reviewState(e).done), all: es };
  const rows0 = groups[rvFilter].filter(e => matchQ(e, rvQ) && inUnit(e, rvUnit));
  const rows = rows0.slice(0, LIMIT).map(e => ({ e, ev: evalEmp(e), s: reviewState(e) }));
  const can = rows.filter(x => myTurn(x.e) && rv(x.e.id).step > 0);
  return ph('แบบประเมินผล', `รอบ ${esc(cyc().name)} · ${es.length.toLocaleString()} คนในขอบเขตของคุณ`, can.length ? `<button class="btn" id="selall">เลือกทั้งหมดในหน้านี้</button><button class="btn p" id="bulk" data-tip="ส่งต่อแบบประเมินที่เลือกพร้อมกัน">ส่งต่อที่เลือก</button>` : '') + `
  <div class="tabs" role="tablist">${[['mine', 'รอคุณดำเนินการ'], ['draft', 'ร่าง'], ['done', 'อนุมัติแล้ว'], ['all', 'ทั้งหมด']].map(t => `<button class="tab ${rvFilter === t[0] ? 'on' : ''}" data-rf="${t[0]}" role="tab" aria-selected="${rvFilter === t[0]}">${t[1]} · ${groups[t[0]].length.toLocaleString()}</button>`).join('')}</div>
  <div class="filters"><input id="rvq" placeholder="ค้นหาชื่อหรือรหัส" value="${esc(rvQ)}" aria-label="ค้นหา"><select id="rvunit" aria-label="หน่วยงาน">${unitOpts(rvUnit)}</select></div>
  <div class="card scroll">${rows.length ? `<table><thead><tr>${can.length ? '<th></th>' : ''}<th>พนักงาน</th>${DB.levels.map(l => `<th class="n tb" data-tip="คะแนนระดับ ${esc(l.name)}">${esc(l.name)}</th>`).join('')}<th class="n tb" data-tip="คะแนนรวมทุกระดับตามน้ำหนักระดับ">คะแนนรวม</th><th class="tb" data-tip="ผลตามเกณฑ์ประเมิน">ผลประเมิน</th><th class="tb" data-tip="ขั้นตอนปัจจุบันของแบบประเมิน">สถานะ</th></tr></thead><tbody>
  ${rows.map(x => `<tr>${can.length ? `<td>${can.includes(x) ? `<input type="checkbox" data-sel="${x.e.id}" aria-label="เลือก ${esc(x.e.name)}" ${rvSel.has(x.e.id) ? 'checked' : ''} style="width:20px;height:20px">` : ''}</td>` : ''}<td><a href="#review-${x.e.id}" class="b" style="color:var(--ink)">${esc(x.e.name)}</a><div class="mut sm">${esc(x.e.code)} · ${esc(posName(x.e))} · ${esc(unitName(x.e))}</div></td>
  ${x.ev.levels.map(L => `<td class="n">${L.annual ? '<span class="mut sm">รายปี</span>' : L.score != null ? fmt(L.score) + '%' : L.sc ? `<span class="chip c-risk">ขาด ${L.miss}</span>` : '<span class="mut">—</span>'}</td>`).join('')}
  <td class="n b">${x.ev.overall != null ? fmt(x.ev.overall) + '%' : '—'}</td><td>${x.ev.rating ? esc(x.ev.rating) : '<span class="mut">—</span>'}</td><td><span class="chip ${x.s.cls}" ${x.s.who ? `data-tip="ผู้ดำเนินการ: ${esc(x.s.who)}"` : ''}>${esc(x.s.label)}</span></td></tr>`).join('')}
  </tbody></table>${more(rows.length, rows0.length)}` : `<div class="empty">ไม่มีแบบประเมินในกลุ่มนี้</div>`}</div>`;
};
V.review = id => {
  const e = emp(id); if (!e || !visibleEmps().includes(e)) return `<div class="empty">ไม่พบแบบประเมิน หรือคุณไม่มีสิทธิ์ดู</div>`;
  const ev = evalEmp(e), s = reviewState(e), r = rv(e.id), st = activeSteps(), mine = !s.done && canAct(s.step.who, e);
  const steps = ['ร่าง', ...st.slice(1).map(x => x.name), 'อนุมัติแล้ว'];
  const curI = r.step >= st.length ? steps.length - 1 : r.step;
  const lvCards = ev.levels.map(L => `<div class="card pad" data-tip="${L.annual ? 'KPI ระดับนี้วัดรายปี ไม่นับในรอบนี้' : `น้ำหนักระดับนี้ในคะแนนรวม ${L.lw}`}"><div class="mut sm">${esc(L.lv.name)} · น้ำหนัก ${L.lw}</div><div class="big">${L.annual ? '<span class="mut" style="font-size:20px">วัดรายปี</span>' : L.score != null ? fmt(L.score) + '%' : L.sc ? `<span style="font-size:20px;color:var(--rk)">ขาด ${L.miss} ค่า</span>` : '<span class="mut" style="font-size:20px">ไม่มีสกอร์การ์ด</span>'}</div></div>`).join('');
  const sections = ev.levels.filter(L => L.sc).map((L, i, arr) => `<details class="card" ${i === arr.length - 1 || L.miss ? 'open' : ''}><summary><span>${esc(L.lv.name)} · ${L.items.length} KPI</span><span class="mut sm" style="font-weight:400">${L.annual ? 'วัดรายปี ยังไม่มีผลในรอบนี้' : L.score != null ? 'คะแนน ' + fmt(L.score) + '%' : 'ยังขาด ' + L.miss + ' ค่า'}</span></summary>
    <div class="scroll"><table><thead><tr><th>KPI</th><th class="n tb" data-tip="น้ำหนักในระดับนี้ รวมกัน 100">น้ำหนัก</th><th class="n tb" data-tip="ทำได้ถึงค่านี้ได้คะแนนเต็มน้ำหนัก">เป้า</th><th class="n tb" data-tip="ผลที่ทำได้จริงในรอบนี้">ผลจริง</th><th class="n tb" data-tip="น้ำหนัก × สัดส่วนที่ทำได้ ได้ไม่เกินน้ำหนัก">คะแนน</th><th class="tb" data-tip="ระบบคำนวณจากผลจริงเทียบเป้าและขั้นต่ำ">สถานะ</th></tr></thead><tbody>
    ${L.items.map(x => `<tr><td><div class="b">${esc(x.k.name)}</div><div class="mut sm">${esc(x.k.en)}${x.it.parent ? ` · สนับสนุน ${esc(kpi(x.it.parent)?.name || '')}` : ''}</div></td><td class="n">${x.it.w}</td><td class="n">${tgtTxt(x.k, x.it)}</td><td class="n">${x.annual ? '<span class="mut">รายปี</span>' : x.res.v != null ? fmt(x.res.v) + (x.k.unit === '%' ? '%' : '') + (x.k.input === 'ratio' ? `<div class="mut sm">${fmt(x.a.n, 0)} / ${fmt(x.a.d, 0)}</div>` : '') : '—'}</td><td class="n">${x.res.r != null ? fmt(x.it.w * x.res.r, 2) : '—'}</td><td>${chip(x.annual ? 'none' : x.res.st)}</td></tr>`).join('')}
    </tbody></table></div></details>`).join('');
  return `<p style="margin:0 0 10px"><a href="#reviews">← แบบประเมินผลทั้งหมด</a></p>` + ph(esc(e.name), `${esc(e.code)} · ${esc(posName(e))} · ${esc(unitName(e))} · หัวหน้างาน ${esc(emp(e.mgr)?.name || '—')}`) + `
  <ol class="steps" aria-label="ขั้นตอน" style="margin-bottom:16px">${steps.map((n, i) => `<li class="${i < curI ? 'done' : i === curI ? 'cur' : ''}">${esc(n)}</li>`).join('')}</ol>
  <div class="grid" style="margin-bottom:14px"><div class="card pad" style="background:var(--ink);color:var(--card);border-color:var(--ink)" data-tip="คะแนนรวม = ผลรวม (คะแนนระดับ × น้ำหนักระดับ) ÷ น้ำหนักของระดับที่มีผล"><div class="sm" style="opacity:.75">คะแนนรวม</div><div class="big">${ev.overall != null ? fmt(ev.overall) + '%' : '—'}</div><div class="b">${esc(ev.rating || (ev.miss ? 'กรอกยังไม่ครบ' : ''))}</div></div>${lvCards}</div>
  <div class="col">${sections}
  <section class="card pad col"><h2 style="margin:0;font-size:18px">ประวัติและความเห็น</h2>
    ${r.hist.length ? `<div class="scroll"><table><tbody>${r.hist.map(h => `<tr><td class="mut sm" style="white-space:nowrap">${esc(h.at)}</td><td>${esc(h.by)}</td><td>${esc(h.act)}${h.note ? ` · <span class="mut">${esc(h.note)}</span>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="mut">ยังไม่มีการดำเนินการ</div>'}
    ${mine ? `<label class="fld">ความเห็น (ต้องกรอกเมื่อส่งกลับ)<textarea id="rcomment"></textarea></label>
    <div class="row" style="justify-content:flex-end">${r.step > 0 ? `<button class="btn" id="rret" data-tip="ส่งกลับให้หัวหน้างานแก้ไข">ส่งกลับแก้ไข</button>` : ''}<button class="btn p" id="rgo" ${ev.miss && r.step === 0 ? 'disabled' : ''} data-tip="${ev.miss && r.step === 0 ? 'ต้องกรอกผลให้ครบก่อน' : 'ส่งต่อไปยังขั้นถัดไป'}">${r.step === 0 ? 'ส่งแบบประเมิน' : esc(s.step.name)}</button></div>` : `<div class="notice">${s.done ? (r.step >= st.length ? 'แบบประเมินนี้ผ่านทุกขั้นแล้ว' : 'รอบนี้ปิดแล้ว') : `ขั้นนี้รอ ${esc(s.who)} ดำเนินการ`}</div>`}
  </section></div>`;
};
async function reviewAction(id, action, note) {
  const step = await W(sb.rpc('review_action', { p_cycle: CUR, p_emp: id, p_action: action, p_note: note || null }));
  const evs = await W(sb.from('review_event').select('*').eq('cycle_id', CUR).eq('employee_id', id).order('id'));
  DB.reviews[id] = { step, hist: evs.map(e => ({ at: dt(e.at), by: e.by_name, act: e.action, note: e.note })) };
  MEMO.delete(id);
}

/* ---------- KPI library ---------- */
let kpiQ = '';
V.kpis = () => {
  const list = DB.kpis.filter(k => !kpiQ || (k.code + k.name + k.en).toLowerCase().includes(kpiQ.toLowerCase()));
  return ph('คลัง KPI', 'นิยาม KPI กลางที่ใช้ได้ทุกสกอร์การ์ด', `<button class="btn p" data-kedit="">+ เพิ่ม KPI</button>`) + `
  <div class="filters"><input id="kpiq" placeholder="ค้นหารหัสหรือชื่อ KPI" value="${esc(kpiQ)}" aria-label="ค้นหา KPI"></div>
  <div class="card scroll"><table><thead><tr><th>รหัส</th><th>KPI</th><th class="tb" data-tip="ยิ่งมากยิ่งดี หรือยิ่งน้อยยิ่งดี">ทิศทาง</th><th class="tb" data-tip="กรอกเป็นตัวตั้งกับตัวหาร หรือกรอกผลลัพธ์ตรงๆ">วิธีกรอก</th><th class="tb" data-tip="รอบการวัดผล">ความถี่</th><th class="tb" data-tip="วิธีแปลงผลจริงเป็นคะแนน">วิธีให้คะแนน</th><th></th></tr></thead><tbody>
  ${list.slice(0, LIMIT).map(k => `<tr${k.active ? '' : ' style="opacity:.5"'}><td class="mut">${esc(k.code)}</td><td><div class="b">${esc(k.name)}${k.active ? '' : ' (ปิดใช้)'}</div><div class="mut sm">${esc(k.en)} · ${esc(k.calc)}</div></td><td>${k.dir === 'up' ? 'มากดี' : 'น้อยดี'}</td><td>${k.input === 'ratio' ? 'ตัวตั้ง ÷ ตัวหาร' : 'ผลลัพธ์ (' + esc(k.unit) + ')'}</td><td>${k.freq === 'annual' ? 'รายปี' : 'รายเดือน'}</td><td>${k.method === 'pass' ? 'ผ่าน / ไม่ผ่าน' : 'ตามสัดส่วนเทียบเป้า'}</td><td><button class="btn sm" data-kedit="${k.id}">แก้ไข</button></td></tr>`).join('') || '<tr><td colspan="7" class="empty">ไม่พบ</td></tr>'}
  </tbody></table>${more(Math.min(LIMIT, list.length), list.length)}</div>`;
};
const sel = (n, o, v) => `<select name="${n}">${o.map(x => `<option value="${x[0]}" ${v === x[0] ? 'selected' : ''}>${x[1]}</option>`).join('')}</select>`;
function kpiForm(id) {
  const k = id ? kpi(id) : { code: '', name: '', en: '', dir: 'up', input: 'value', unit: '%', freq: 'monthly', method: 'linear', calc: '', numL: '', denL: '', active: true };
  const used = id && DB.scorecards.some(s => s.items.some(i => i.kpi === id));
  modal(`<h2 style="margin:0 0 14px">${id ? 'แก้ไข KPI' : 'เพิ่ม KPI'}</h2><form id="kform" class="col" data-id="${id || ''}">
    ${used ? '<div class="notice w">KPI นี้ใช้อยู่ในสกอร์การ์ด การเปลี่ยนทิศทางหรือวิธีกรอกมีผลกับการคำนวณของรอบที่ยังเปิดอยู่</div>' : ''}
    <div class="row"><label class="fld" style="flex:1 1 120px">รหัส<input name="code" required value="${esc(k.code)}"></label><label class="fld" style="flex:3 1 260px">ชื่อ KPI<input name="name" required value="${esc(k.name)}"></label></div>
    <label class="fld">ชื่อภาษาอังกฤษ<input name="en" value="${esc(k.en)}"></label>
    <label class="fld">วิธีนับ (เพื่อให้ทุกคนเข้าใจตัวเลขตรงกัน)<textarea name="calc" required>${esc(k.calc)}</textarea></label>
    <div class="row"><label class="fld" style="flex:1">ทิศทาง${sel('dir', [['up', 'ยิ่งมากยิ่งดี'], ['down', 'ยิ่งน้อยยิ่งดี']], k.dir)}</label><label class="fld" style="flex:1">ความถี่${sel('freq', [['monthly', 'รายเดือน'], ['annual', 'รายปี']], k.freq)}</label></div>
    <div class="row"><label class="fld" style="flex:1">วิธีกรอก${sel('input', [['value', 'ผลลัพธ์ตรงๆ'], ['ratio', 'ตัวตั้ง ÷ ตัวหาร']], k.input)}</label><label class="fld" style="flex:1">วิธีให้คะแนน${sel('method', [['linear', 'ตามสัดส่วนเทียบเป้า'], ['pass', 'ผ่าน / ไม่ผ่าน']], k.method)}</label></div>
    <div class="row"><label class="fld" style="flex:1">ชื่อตัวตั้ง<input name="numL" value="${esc(k.numL)}"></label><label class="fld" style="flex:1">ชื่อตัวหาร<input name="denL" value="${esc(k.denL)}"></label><label class="fld" style="flex:0 1 110px">หน่วย<input name="unit" value="${esc(k.unit)}"></label></div>
    <label class="row" style="gap:8px"><input type="checkbox" name="active" ${k.active ? 'checked' : ''} style="width:20px;height:20px"> เปิดใช้</label>
    <div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-close>ยกเลิก</button><button class="btn p">บันทึก</button></div></form>`);
}

/* ---------- scorecards ---------- */
let scLevel = null, scOwner = null;
const ownersFor = lv => lv.bind === 'org' ? DB.units.filter(u => !u.parent && u.active) : lv.bind === 'position' ? DB.positions.filter(p => p.active) : DB.units.filter(u => u.active && u.type === lv.bind.slice(5));
V.scorecards = () => {
  if (!DB.levels.length) return ph('สกอร์การ์ด', '') + `<div class="card empty">ยังไม่มีระดับ KPI เพิ่มได้ที่ ตั้งค่า</div>`;
  const lv = byId('levels', scLevel) || DB.levels[DB.levels.length - 1]; scLevel = lv.id;
  const owners = ownersFor(lv); if (!owners.find(o => o.id === scOwner)) scOwner = owners[0]?.id;
  const sc = scOwner && cardFor(lv.id, scOwner);
  const parentLv = DB.levels[DB.levels.indexOf(lv) - 1];
  const parentKpis = parentLv ? [...new Set(DB.scorecards.filter(s => s.level === parentLv.id).flatMap(s => s.items.map(i => i.kpi)))] : [];
  const tw = sc ? sc.items.reduce((a, b) => a + Number(b.w || 0), 0) : 0;
  const n = sc ? sc.items.length : 0;
  return ph('สกอร์การ์ด', 'ชุด KPI ของแต่ละระดับ ใส่น้ำหนัก เป้า ขั้นต่ำ และ KPI ระดับบนที่สนับสนุน') + `
  <div class="card pad row" style="margin-bottom:14px"><label class="fld">ระดับ<select id="sclv">${DB.levels.map(l => `<option value="${l.id}" ${l.id === lv.id ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label>
  <label class="fld" style="flex:1 1 240px">${lv.bind === 'position' ? 'ตำแหน่ง' : 'หน่วยงาน'}<select id="scow">${owners.map(o => `<option value="${o.id}" ${o.id === scOwner ? 'selected' : ''}>${esc(o.name)}${cardFor(lv.id, o.id) ? '' : ' (ยังไม่มี)'}</option>`).join('')}</select></label>
  ${sc ? `<div data-tip="น้ำหนักของทุก KPI ในสกอร์การ์ดนี้ต้องรวมเป็น 100" style="flex:1 1 220px"><div class="mut sm">น้ำหนักรวม <b style="color:${tw === 100 ? 'var(--ok)' : 'var(--bad)'}">${tw} / 100</b></div><div class="bar"><i style="width:${Math.min(100, tw)}%;background:${tw === 100 ? 'var(--ok)' : 'var(--bad)'}"></i></div></div>` : ''}</div>
  ${!scOwner ? `<div class="card empty">ยังไม่มี${lv.bind === 'position' ? 'ตำแหน่ง' : 'หน่วยงาน'}สำหรับระดับนี้</div>` : !sc ? `<div class="card empty">ยังไม่มีสกอร์การ์ด<div style="margin-top:12px"><button class="btn p" id="scnew">สร้างสกอร์การ์ด</button></div></div>` : `
  ${n > 7 ? `<div class="notice w" style="margin-bottom:12px">มี ${n} KPI โดยทั่วไปแนะนำ 5–7 ตัวต่อสกอร์การ์ด</div>` : ''}
  <div class="card scroll"><table><thead><tr><th>KPI</th><th class="n tb" data-tip="รวมทั้งสกอร์การ์ดต้องเท่ากับ 100">น้ำหนัก</th><th class="n tb" data-tip="ทำได้ถึงค่านี้ได้คะแนนเต็มน้ำหนัก">เป้า</th><th class="n tb" data-tip="ต่ำกว่าค่านี้ (หรือเกินค่านี้สำหรับ KPI ยิ่งน้อยยิ่งดี) ได้ 0 คะแนน เว้นว่างได้">ขั้นต่ำ</th>${parentLv ? `<th class="tb" data-tip="KPI ในระดับ ${esc(parentLv.name)} ที่ KPI นี้ช่วยให้สำเร็จ">สนับสนุน KPI</th>` : ''}<th></th></tr></thead><tbody>
  ${sc.items.map((it, i) => `<tr><td><select data-sci="${i}" data-f="kpi" aria-label="KPI" style="max-width:320px">${DB.kpis.filter(k => k.active || k.id === it.kpi).map(k => `<option value="${k.id}" ${k.id === it.kpi ? 'selected' : ''}>${esc(k.code + ' ' + k.name)}</option>`).join('')}</select></td>
  <td class="n"><input type="number" min="0" data-sci="${i}" data-f="w" value="${it.w}" style="width:90px;text-align:right" aria-label="น้ำหนัก"></td><td class="n"><input type="number" step="any" data-sci="${i}" data-f="target" value="${it.target}" style="width:100px;text-align:right" aria-label="เป้า"></td><td class="n"><input type="number" step="any" data-sci="${i}" data-f="thr" value="${it.thr ?? ''}" style="width:100px;text-align:right" aria-label="ขั้นต่ำ"></td>
  ${parentLv ? `<td><select data-sci="${i}" data-f="parent" aria-label="สนับสนุน KPI" style="max-width:260px"><option value="">— เลือก —</option>${parentKpis.map(id => `<option value="${id}" ${id === it.parent ? 'selected' : ''}>${esc(kpi(id)?.name || '')}</option>`).join('')}</select></td>` : ''}
  <td><button class="btn sm warn" data-scdel="${i}">ลบ</button></td></tr>`).join('')}
  </tbody></table></div><div class="row" style="margin-top:12px"><button class="btn" id="scadd">+ เพิ่ม KPI</button><span class="mut sm">แก้แล้วบันทึกอัตโนมัติ มีผลกับรอบที่ยังเปิดอยู่ทันที</span></div>`}`;
};
const itemRow = (sc, it, i) => ({ id: it.id, scorecard_id: sc.id, kpi_id: it.kpi, weight: it.w || 0, target: it.target ?? 0, threshold: it.thr, parent_kpi_id: it.parent || null, sort: i + 1 });

/* ---------- org ---------- */
V.units = () => {
  const kids = p => (IDX.kids.get(p) || []).filter(u => u.active);
  const cnt = new Map(); DB.employees.forEach(e => { if (e.active && e.unit) cnt.set(e.unit, (cnt.get(e.unit) || 0) + 1); });
  const node = u => `<li><div class="tnode"><span class="b">${esc(u.name)}</span><span class="chip">${esc(byId('unitTypes', u.type)?.name || '')}</span><span class="mut sm">${cnt.get(u.id) || 0} คน${u.head ? ' · หัวหน้า ' + esc(emp(u.head)?.name || '') : ''}</span><span style="margin-left:auto" class="row"><button class="btn sm" data-uadd="${u.id}" data-tip="เพิ่มหน่วยงานย่อยใต้หน่วยงานนี้">+ หน่วยงานย่อย</button><button class="btn sm" data-uedit="${u.id}">แก้ไข / ย้าย</button></span></div>${kids(u.id).length ? `<ul class="tree">${kids(u.id).map(node).join('')}</ul>` : ''}</li>`;
  const roots = DB.units.filter(u => !u.parent && u.active);
  return ph('หน่วยงาน', 'โครงสร้างองค์กรแบบต้นไม้ เพิ่มได้ไม่จำกัดชั้น ย้ายทั้งสาขาได้', `<button class="btn" id="utypes" data-tip="เพิ่มหรือเปลี่ยนชื่อประเภทหน่วยงาน เช่น สาขา ฝ่าย แผนก ทีม">ประเภทหน่วยงาน</button><button class="btn p" data-uadd="">+ หน่วยงานระดับบนสุด</button>`) + `<div class="card pad">${roots.length ? `<ul class="tree">${roots.map(node).join('')}</ul>` : '<div class="empty">ยังไม่มีหน่วยงาน เริ่มจากสร้างหน่วยงานระดับบนสุด เช่น ชื่อบริษัท</div>'}</div>`;
};
function unitForm(id, parent) {
  const u = id ? unit(id) : { name: '', type: (DB.unitTypes[parent ? DB.unitTypes.findIndex(t => t.id === unit(parent)?.type) + 1 : 0] || DB.unitTypes[DB.unitTypes.length - 1])?.id, parent: parent || null, head: null };
  const desc = id ? new Set(subtree(id)) : new Set();
  modal(`<h2 style="margin:0 0 14px">${id ? 'แก้ไขหน่วยงาน' : 'เพิ่มหน่วยงาน'}</h2><form id="uform" class="col" data-id="${id || ''}">
    <label class="fld">ชื่อหน่วยงาน<input name="name" required value="${esc(u.name)}"></label>
    <label class="fld">ประเภท<select name="type">${DB.unitTypes.map(t => `<option value="${t.id}" ${t.id === u.type ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
    <label class="fld">อยู่ภายใต้<select name="parent"><option value="">— ระดับบนสุด —</option>${DB.units.filter(x => x.active && !desc.has(x.id)).map(x => `<option value="${x.id}" ${x.id === u.parent ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
    <label class="fld">หัวหน้าหน่วยงาน (รหัสพนักงาน)<input name="head" list="emplist" value="${esc(emp(u.head)?.code || '')}" placeholder="เว้นว่างได้"></label>
    <div class="row" style="justify-content:space-between">${id ? `<button type="button" class="btn warn" data-uoff="${id}">ปิดใช้งาน</button>` : '<span></span>'}<span class="row"><button type="button" class="btn" data-close>ยกเลิก</button><button class="btn p">บันทึก</button></span></div></form>${empList()}`);
}
const empList = () => `<datalist id="emplist">${DB.employees.filter(e => e.active).slice(0, 5000).map(e => `<option value="${esc(e.code)}">${esc(e.name)}</option>`).join('')}</datalist>`;
const codeToId = c => { c = (c || '').trim(); if (!c) return null; const e = DB.employees.find(x => x.code.toUpperCase() === c.toUpperCase()); return e ? e.id : undefined; };
V.positions = () => {
  const cnt = new Map(); DB.employees.forEach(e => { if (e.active && e.pos) cnt.set(e.pos, (cnt.get(e.pos) || 0) + 1); });
  const pl = posLevel();
  return ph('ตำแหน่งงาน', 'ตำแหน่งงานแยกจากตัวคน กลุ่มตำแหน่งใช้กำหนดน้ำหนักของแต่ละระดับ KPI', `<button class="btn" id="fams">กลุ่มตำแหน่ง</button><button class="btn p" data-pedit="">+ เพิ่มตำแหน่ง</button>`) + `
  <div class="card scroll"><table><thead><tr><th>ตำแหน่ง</th><th class="tb" data-tip="กลุ่มตำแหน่งกำหนดน้ำหนักของระดับ KPI ในคะแนนรวม">กลุ่มตำแหน่ง</th><th class="n">พนักงาน</th><th class="tb" data-tip="มีสกอร์การ์ดรายบุคคลแล้วหรือยัง">สกอร์การ์ด</th><th></th></tr></thead><tbody>
  ${DB.positions.map(p => `<tr${p.active ? '' : ' style="opacity:.5"'}><td class="b">${esc(p.name)}${p.active ? '' : ' (ปิดใช้)'}</td><td>${esc(byId('families', p.family)?.name || '')}</td><td class="n">${cnt.get(p.id) || 0}</td><td>${pl && cardFor(pl.id, p.id) ? '<span class="chip c-ok">มีแล้ว</span>' : '<span class="chip c-risk">ยังไม่มี</span>'}</td><td><button class="btn sm" data-pedit="${p.id}">แก้ไข</button></td></tr>`).join('') || '<tr><td colspan="5" class="empty">ยังไม่มีตำแหน่ง</td></tr>'}</tbody></table></div>`;
};
function posForm(id) {
  const p = id ? pos(id) : { name: '', family: DB.families[0]?.id, active: true };
  modal(`<h2 style="margin:0 0 14px">${id ? 'แก้ไขตำแหน่ง' : 'เพิ่มตำแหน่ง'}</h2><form id="pform" class="col" data-id="${id || ''}"><label class="fld">ชื่อตำแหน่ง<input name="name" required value="${esc(p.name)}"></label>
  <label class="fld">กลุ่มตำแหน่ง<select name="family">${DB.families.map(f => `<option value="${f.id}" ${f.id === p.family ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>
  <label class="row" style="gap:8px"><input type="checkbox" name="active" ${p.active ? 'checked' : ''} style="width:20px;height:20px"> เปิดใช้</label>
  <div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-close>ยกเลิก</button><button class="btn p">บันทึก</button></div></form>`);
}
let empQ = '', empUnit = '', empInactive = false;
V.employees = () => {
  const list = DB.employees.filter(e => (empInactive || e.active) && matchQ(e, empQ) && (!empUnit || inUnit(e, empUnit)));
  return ph('พนักงาน', `${DB.employees.filter(e => e.active).length.toLocaleString()} คน · เพิ่มทีละมากๆ ได้ด้วยปุ่ม นำเข้าพนักงาน`, `<button class="btn" id="empimp">นำเข้าพนักงาน</button><button class="btn p" data-eedit="">+ เพิ่มพนักงาน</button>`) + `
  <div class="filters"><input id="empq" placeholder="ค้นหาชื่อหรือรหัส" value="${esc(empQ)}" aria-label="ค้นหาพนักงาน"><select id="empunit" aria-label="หน่วยงาน">${unitOpts(empUnit)}</select><label class="row" style="gap:6px"><input type="checkbox" id="empinact" ${empInactive ? 'checked' : ''} style="width:20px;height:20px"> แสดงคนที่พ้นสภาพ</label></div>
  <div class="card scroll"><table><thead><tr><th>รหัส</th><th>ชื่อ</th><th>หน่วยงาน</th><th>ตำแหน่ง</th><th>หัวหน้างาน</th><th>เริ่มงาน</th><th></th></tr></thead><tbody>
  ${list.slice(0, LIMIT).map(e => `<tr${e.active ? '' : ' style="opacity:.5"'}><td class="mut">${esc(e.code)}</td><td class="b">${esc(e.name)}${e.active ? '' : ' (พ้นสภาพ)'}</td><td>${esc(unitName(e))}</td><td>${esc(posName(e))}</td><td>${esc(emp(e.mgr)?.name || '—')}</td><td>${esc(e.start)}</td><td><button class="btn sm" data-eedit="${e.id}">แก้ไข</button></td></tr>`).join('') || '<tr><td colspan="7" class="empty">ไม่พบ</td></tr>'}</tbody></table>${more(Math.min(LIMIT, list.length), list.length)}</div>`;
};
function empForm(id) {
  const e = id ? emp(id) : { code: '', name: '', unit: null, pos: DB.positions[0]?.id, mgr: null, start: '', active: true };
  const o = (arr, v, blank) => (blank ? `<option value="">${blank}</option>` : '') + arr.map(x => `<option value="${x.id}" ${x.id === v ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  modal(`<h2 style="margin:0 0 14px">${id ? 'แก้ไขพนักงาน' : 'เพิ่มพนักงาน'}</h2><form id="eform" class="col" data-id="${id || ''}">
  <div class="row"><label class="fld" style="flex:1 1 140px">รหัสพนักงาน<input name="code" required value="${esc(e.code)}"></label><label class="fld" style="flex:2 1 220px">ชื่อ-นามสกุล<input name="name" required value="${esc(e.name)}"></label></div>
  <label class="fld">หน่วยงาน<select name="unit" required>${o(DB.units.filter(u => u.active), e.unit, '— เลือก —')}</select></label>
  <label class="fld">ตำแหน่ง<select name="pos" required>${o(DB.positions.filter(p => p.active || p.id === e.pos), e.pos, '— เลือก —')}</select></label>
  <label class="fld">หัวหน้างาน (รหัสพนักงาน)<input name="mgr" list="emplist" value="${esc(emp(e.mgr)?.code || '')}" placeholder="เว้นว่างได้"></label>
  <label class="fld">วันเริ่มงาน<input type="date" name="start" value="${esc(e.start)}"></label>
  <div class="row" style="justify-content:space-between">${id ? `<button type="button" class="btn ${e.active ? 'warn' : ''}" data-eact="${id}">${e.active ? 'พ้นสภาพ' : 'กลับมาทำงาน'}</button>` : '<span></span>'}<span class="row"><button type="button" class="btn" data-close>ยกเลิก</button><button class="btn p">บันทึก</button></span></div></form>${empList()}`);
}
function empImportForm() {
  modal(`<h2 style="margin:0 0 8px">นำเข้าพนักงาน</h2><p class="mut sm" style="margin:0 0 12px">วางข้อมูลจาก Excel 6 คอลัมน์ตามลำดับ มีหัวคอลัมน์หรือไม่ก็ได้: รหัสพนักงาน · ชื่อ-นามสกุล · ชื่อหน่วยงาน · ชื่อตำแหน่ง · รหัสหัวหน้างาน · วันเริ่มงาน (ปปปป-ดด-วว) รหัสที่มีอยู่แล้วจะถูกอัปเดต หน่วยงานและตำแหน่งต้องสร้างไว้ก่อน</p>
  <form id="eiform" class="col"><textarea name="t" style="min-height:200px" required></textarea><div class="err" id="eierr"></div><div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-close>ยกเลิก</button><button class="btn p">ตรวจและบันทึก</button></div></form>`);
}

/* ---------- reports ---------- */
let repUnit = '';
V.reports = () => {
  const es = visibleEmps().filter(e => inUnit(e, repUnit)).map(e => ({ e, ev: evalEmp(e) }));
  const scored = es.filter(x => x.ev.overall != null);
  const dist = DB.rating.map(r => ({ r, n: scored.filter(x => x.ev.rating === r.name).length }));
  const max = Math.max(1, ...dist.map(d => d.n));
  const iss = new Map(); es.forEach(x => x.ev.levels.forEach(L => L.items.forEach(i => { if (!i.annual && (i.res.st === 'risk' || i.res.st === 'off')) { const o = iss.get(i.k.id) || { k: i.k, owners: new Set() }; o.owners.add(i.aOwner); iss.set(i.k.id, o); } })));
  const issues = [...iss.values()].map(x => ({ k: x.k, n: x.owners.size })).sort((a, b) => b.n - a.n);
  const avg = scored.length ? scored.reduce((a, b) => a + b.ev.overall, 0) / scored.length : null;
  const sorted = es.slice().sort((a, b) => (b.ev.overall ?? -1) - (a.ev.overall ?? -1));
  return ph('รายงาน', `รอบ ${esc(cyc().name)} · ${es.length.toLocaleString()} คน · คำนวณได้ ${scored.length.toLocaleString()} คน`, `<button class="btn" id="repcsv" data-tip="ดาวน์โหลดผลรายคนเป็นไฟล์ CSV เปิดด้วย Excel ได้">ดาวน์โหลด CSV</button>`) + `
  <div class="filters"><select id="repunit" aria-label="หน่วยงาน">${unitOpts(repUnit)}</select></div>
  <div class="grid" style="margin-bottom:16px"><div class="card pad" data-tip="ค่าเฉลี่ยคะแนนรวมของคนที่กรอกครบ"><div class="mut sm">คะแนนรวมเฉลี่ย</div><div class="big">${avg != null ? fmt(avg) + '%' : '—'}</div></div>
  <div class="card pad" data-tip="คนที่ยังขาดค่าจริงอย่างน้อย 1 ค่า"><div class="mut sm">ยังกรอกไม่ครบ</div><div class="big">${(es.length - scored.length).toLocaleString()} คน</div></div>
  <div class="card pad" data-tip="KPI ที่มีผลต่ำกว่าเป้าอย่างน้อย 1 แห่ง"><div class="mut sm">KPI ที่ต่ำกว่าเป้า</div><div class="big">${issues.length}</div></div></div>
  <div class="row" style="align-items:flex-start;gap:16px">
  <section class="card pad col" style="flex:1 1 360px"><h2 style="margin:0;font-size:18px">การกระจายผลประเมิน</h2>${dist.map(d => `<div><div class="row" style="justify-content:space-between"><span>${esc(d.r.name)}</span><span class="b n">${d.n.toLocaleString()} คน</span></div><div class="bar" style="height:12px"><i style="width:${d.n / max * 100}%;background:var(--acc)"></i></div></div>`).join('')}</section>
  <section class="card col" style="flex:1 1 420px"><h2 style="margin:0;padding:16px 20px 0;font-size:18px">KPI ที่ต่ำกว่าเป้า</h2><div class="scroll"><table><thead><tr><th>KPI</th><th class="n tb" data-tip="จำนวนคนหรือหน่วยงานที่ผลต่ำกว่าเป้า">จำนวน</th></tr></thead><tbody>${issues.slice(0, 30).map(x => `<tr><td><div class="b">${esc(x.k.name)}</div><div class="mut sm">${esc(x.k.code)}</div></td><td class="n">${x.n.toLocaleString()}</td></tr>`).join('') || '<tr><td colspan="2" class="empty">ไม่มี</td></tr>'}</tbody></table></div></section></div>
  <section class="card" style="margin-top:16px"><h2 style="margin:0;padding:16px 20px 0;font-size:18px">รายคน</h2><div class="scroll"><table><thead><tr><th>พนักงาน</th>${DB.levels.map(l => `<th class="n">${esc(l.name)}</th>`).join('')}<th class="n">คะแนนรวม</th><th>ผลประเมิน</th><th>สถานะ</th></tr></thead><tbody>
  ${sorted.slice(0, LIMIT).map(x => `<tr><td><a href="#review-${x.e.id}" class="b" style="color:var(--ink)">${esc(x.e.name)}</a><div class="mut sm">${esc(x.e.code)} · ${esc(posName(x.e))}</div></td>${x.ev.levels.map(L => `<td class="n">${L.annual ? '<span class="mut sm">รายปี</span>' : L.score != null ? fmt(L.score) + '%' : '—'}</td>`).join('')}<td class="n b">${x.ev.overall != null ? fmt(x.ev.overall) + '%' : '—'}</td><td>${esc(x.ev.rating || '—')}</td><td>${esc(reviewState(x.e).label)}</td></tr>`).join('')}</tbody></table>${more(Math.min(LIMIT, sorted.length), sorted.length)}</div></section>`;
};
function reportCsv() {
  const es = visibleEmps().filter(e => inUnit(e, repUnit));
  const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const head = ['รหัส', 'ชื่อ', 'หน่วยงาน', 'ตำแหน่ง', ...DB.levels.map(l => l.name), 'คะแนนรวม', 'ผลประเมิน', 'สถานะ'];
  const rows = es.map(e => { const ev = evalEmp(e); return [e.code, e.name, unitName(e), posName(e), ...ev.levels.map(L => L.score == null ? '' : L.score.toFixed(2)), ev.overall == null ? '' : ev.overall.toFixed(2), ev.rating || '', reviewState(e).label]; });
  const blob = new Blob(['﻿' + [head, ...rows].map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `KPI ${cyc().name}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ---------- settings ---------- */
let setTab = 'levels', AUDIT = null, USERS = null;
const TBL_TH = { unit_type: 'ประเภทหน่วยงาน', job_family: 'กลุ่มตำแหน่ง', job_position: 'ตำแหน่ง', employee: 'พนักงาน', org_unit: 'หน่วยงาน', kpi_level: 'ระดับ KPI', level_weight: 'น้ำหนักระดับ', rating_band: 'เกณฑ์ผลประเมิน', kpi: 'KPI', scorecard: 'สกอร์การ์ด', scorecard_item: 'KPI ในสกอร์การ์ด', cycle: 'รอบประเมิน', workflow_step: 'ขั้นตอนอนุมัติ', actual: 'ค่าจริง', import_batch: 'การนำเข้า', app_user: 'สิทธิ์ผู้ใช้' };
const ACT_TH = { insert: 'เพิ่ม', update: 'แก้ไข', delete: 'ลบ' };
const auditLabel = a => { const d = a.row_data || {}; const name = d.name || d.code || (d.employee_id && emp(d.employee_id)?.name) || (d.owner_id && (emp(d.owner_id)?.name || unit(d.owner_id)?.name)) || ''; return `${ACT_TH[a.action] || a.action}${TBL_TH[a.tbl] || a.tbl}${name ? ' · ' + name : ''}${a.tbl === 'actual' && d.kpi_id ? ' · ' + (kpi(d.kpi_id)?.code || '') : ''}`; };
V.settings = () => {
  const T = [['levels', 'ระดับ KPI และน้ำหนัก'], ['rating', 'เกณฑ์ผลประเมิน'], ['flow', 'ขั้นตอนอนุมัติ'], ['cycles', 'รอบประเมิน'], ['users', 'ผู้ใช้และสิทธิ์'], ['audit', 'ประวัติการใช้งาน']];
  let b = '';
  if (setTab === 'levels') {
    b = `<section class="card" style="margin-bottom:16px"><div class="row" style="justify-content:space-between;padding:16px 20px 4px"><h2 style="margin:0;font-size:18px">ระดับ KPI</h2><button class="btn sm p" id="lvadd" data-tip="เพิ่มระดับใหม่ ระบบสร้างคอลัมน์น้ำหนักและหัวข้อในแบบประเมินให้เอง">+ เพิ่มระดับ</button></div>
    <div class="scroll"><table><thead><tr><th>#</th><th class="tb" data-tip="ชื่อที่แสดงเป็นหัวข้อในแบบประเมินผล">ชื่อระดับ</th><th class="tb" data-tip="สกอร์การ์ดของระดับนี้สร้างให้ใคร">ผูกกับ</th><th></th></tr></thead><tbody>
    ${DB.levels.map((l, i) => `<tr><td class="mut">${i + 1}</td><td><input value="${esc(l.name)}" data-lvname="${l.id}" aria-label="ชื่อระดับ"></td><td><select data-lvbind="${l.id}" aria-label="ผูกกับ"><option value="org" ${l.bind === 'org' ? 'selected' : ''}>บริษัท (หน่วยงานบนสุด)</option>${DB.unitTypes.map(t => `<option value="type:${t.id}" ${l.bind === 'type:' + t.id ? 'selected' : ''}>หน่วยงานประเภท ${esc(t.name)}</option>`).join('')}<option value="position" ${l.bind === 'position' ? 'selected' : ''}>ตำแหน่งงาน (รายบุคคล)</option></select></td>
    <td><div class="row"><button class="btn sm" data-lvup="${i}" ${i ? '' : 'disabled'} aria-label="เลื่อนขึ้น">↑</button><button class="btn sm warn" data-lvdel="${l.id}">ลบ</button></div></td></tr>`).join('')}</tbody></table></div></section>
    <section class="card"><h2 style="margin:0;padding:16px 20px 4px;font-size:18px">น้ำหนักของแต่ละระดับในคะแนนรวม</h2><p class="mut sm" style="margin:0 20px 6px">แยกตามกลุ่มตำแหน่ง ระดับที่ใส่ 0 แสดงในแบบประเมินแต่ไม่นับคะแนน ระดับที่ยังไม่มีผลในรอบ (เช่น รายปี) จะกระจายน้ำหนักให้ระดับอื่น</p>
    <div class="scroll"><table><thead><tr><th>กลุ่มตำแหน่ง</th>${DB.levels.map(l => `<th class="n">${esc(l.name)}</th>`).join('')}<th class="n">รวม</th></tr></thead><tbody>
    ${DB.families.map(f => { const w = DB.lw[f.id] || {}; const t = DB.levels.reduce((a, l) => a + Number(w[l.id] || 0), 0); return `<tr><td class="b">${esc(f.name)}</td>${DB.levels.map(l => `<td class="n"><input type="number" min="0" data-lw="${f.id}|${l.id}" value="${w[l.id] || 0}" style="width:84px;text-align:right" aria-label="น้ำหนัก ${esc(l.name)}"></td>`).join('')}<td class="n"><span class="chip ${t === 100 ? 'c-ok' : 'c-off'}">${t}</span></td></tr>`; }).join('')}</tbody></table></div></section>`;
  } else if (setTab === 'rating') {
    b = `<section class="card"><div class="row" style="justify-content:space-between;padding:16px 20px 4px"><h2 style="margin:0;font-size:18px">เกณฑ์ผลประเมิน</h2><button class="btn sm" id="rtadd">+ เพิ่มเกณฑ์</button></div><p class="mut sm" style="margin:0 20px 6px">คะแนนรวมตั้งแต่ค่าต่ำสุดขึ้นไปได้ผลประเมินนั้น ควรมีเกณฑ์ที่ขั้นต่ำเป็น 0 หนึ่งข้อ</p><div class="scroll"><table><thead><tr><th>ผลประเมิน</th><th class="n">คะแนนรวมขั้นต่ำ (%)</th><th></th></tr></thead><tbody>${DB.rating.map(r => `<tr><td><input value="${esc(r.name)}" data-rtn="${r.id}" aria-label="ชื่อผลประเมิน" style="width:100%"></td><td class="n"><input type="number" value="${r.min}" data-rtm="${r.id}" style="width:100px;text-align:right" aria-label="คะแนนขั้นต่ำ"></td><td><button class="btn sm warn" data-rtdel="${r.id}">ลบ</button></td></tr>`).join('')}</tbody></table></div></section>`;
  } else if (setTab === 'flow') {
    b = `<section class="card"><h2 style="margin:0;padding:16px 20px 4px;font-size:18px">ขั้นตอนอนุมัติ</h2><p class="mut sm" style="margin:0 20px 6px">ปิดขั้นที่ไม่ต้องการได้ ขั้นแรกปิดไม่ได้ ถ้าผู้ทำสองขั้นติดกันเป็นคนเดียวกัน ระบบข้ามขั้นที่สองให้เอง เปลี่ยนแล้วมีผลกับแบบประเมินที่ยังไม่อนุมัติ</p><div class="scroll"><table><thead><tr><th>#</th><th>ขั้นตอน</th><th>ผู้ทำ</th><th>เปิดใช้</th></tr></thead><tbody>${DB.steps.map((s, i) => `<tr><td class="mut">${i + 1}</td><td><input value="${esc(s.name)}" data-stn="${s.id}" aria-label="ชื่อขั้นตอน"></td><td>${{ manager: 'หัวหน้างานสายตรง', head: 'หัวหน้าหน่วยงาน', hr: 'HR', exec: 'ผู้บริหาร' }[s.who]}</td><td><input type="checkbox" data-stp="${s.id}" ${s.on || !i ? 'checked' : ''} ${i ? '' : 'disabled'} style="width:22px;height:22px" aria-label="เปิดใช้ ${esc(s.name)}"></td></tr>`).join('')}</tbody></table></div></section>`;
  } else if (setTab === 'cycles') {
    b = `<section class="card"><div class="row" style="justify-content:space-between;padding:16px 20px 4px"><h2 style="margin:0;font-size:18px">รอบประเมิน</h2><span class="row"><button class="btn sm" id="cycyear" data-tip="สร้างรอบรายปีสำหรับ KPI ที่วัดปีละครั้ง">+ รอบรายปี</button><button class="btn sm p" id="cycnew" data-tip="เปิดรอบเดือนถัดไป">+ เปิดรอบเดือนถัดไป</button></span></div><div class="scroll"><table><thead><tr><th>รอบ</th><th>ความถี่</th><th>ช่วงวันที่</th><th>สถานะ</th><th></th></tr></thead><tbody>${DB.cycles.slice().reverse().map(c => `<tr><td class="b">${esc(c.name)}</td><td>${c.freq === 'annual' ? 'รายปี' : 'รายเดือน'}</td><td>${esc(c.start)} ถึง ${esc(c.end)}</td><td><span class="chip ${c.status === 'open' ? 'c-ok' : ''}">${c.status === 'open' ? 'เปิด' : 'ปิดแล้ว'}</span></td><td>${c.status === 'open' ? `<button class="btn sm" data-cclose="${c.id}" data-tip="ล็อกผลทั้งรอบ ไม่มีใครแก้ค่าได้">ปิดรอบ</button>` : `<button class="btn sm" data-copen="${c.id}" data-tip="เปิดให้แก้ไขได้อีกครั้ง">เปิดอีกครั้ง</button>`}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">ยังไม่มีรอบ</td></tr>'}</tbody></table></div></section>`;
  } else if (setTab === 'users') {
    if (!USERS) { loadUsers(); b = '<div class="card empty">กำลังโหลด…</div>'; }
    else b = `<section class="card"><div class="row" style="justify-content:space-between;padding:16px 20px 4px"><h2 style="margin:0;font-size:18px">ผู้ใช้และสิทธิ์</h2><button class="btn sm p" id="uadd">+ ให้สิทธิ์ผู้ใช้</button></div>
      <p class="mut sm" style="margin:0 20px 6px">ผู้ใช้ทุกคนต้องเป็นพนักงานในทะเบียน ระบบออก PIN ให้ ผู้ใช้นำรหัสพนักงาน + PIN ไปเปิดใช้งานบัญชีและตั้งรหัสผ่านเองที่หน้าเข้าสู่ระบบ PIN ใช้ได้ครั้งเดียว อายุ 14 วัน</p>
      <div class="scroll"><table><thead><tr><th>รหัส</th><th>ชื่อ</th><th class="tb" data-tip="หัวหน้างาน/ผู้จัดการ: เห็นและกรอกผลเฉพาะลูกทีม · HR: จัดการทุกอย่าง · ผู้บริหาร: ดูทั้งหมดและอนุมัติ · ผู้ดูแลระบบ: ทุกอย่าง">บทบาท</th><th>สถานะบัญชี</th><th></th></tr></thead><tbody>
      ${USERS.map(u => { const e = emp(u.employee_id); return `<tr${u.active ? '' : ' style="opacity:.5"'}><td class="mut">${esc(e?.code)}</td><td class="b">${esc(e?.name)}</td><td><select data-urole="${u.employee_id}" aria-label="บทบาท" ${u.employee_id === ME.emp ? 'disabled' : ''}>${Object.entries(ROLE_TH).map(([k, v]) => `<option value="${k}" ${u.role === k ? 'selected' : ''}>${v}</option>`).join('')}</select></td><td>${!u.active ? '<span class="chip">ปิดสิทธิ์</span>' : u.auth_id ? '<span class="chip c-ok">ใช้งานแล้ว</span>' : `<span class="chip c-risk" data-tip="PIN หมดอายุ ${esc(dt(u.pin_expires))}">รอเปิดใช้งาน</span>`}</td><td><div class="row">${u.employee_id === ME.emp ? '' : `<button class="btn sm" data-ureset="${u.employee_id}" data-tip="ใช้เมื่อลืมรหัสผ่าน: ออก PIN ใหม่และตัดบัญชีเดิม">ออก PIN ใหม่</button><button class="btn sm ${u.active ? 'warn' : ''}" data-uact="${u.employee_id}" data-on="${u.active ? 0 : 1}">${u.active ? 'ปิดสิทธิ์' : 'เปิดสิทธิ์'}</button>`}</div></td></tr>`; }).join('')}</tbody></table></div></section>`;
  } else {
    if (!AUDIT) { loadAudit(); b = '<div class="card empty">กำลังโหลด…</div>'; }
    else b = `<section class="card scroll"><table><thead><tr><th>เวลา</th><th>ผู้ใช้</th><th>รายการ</th></tr></thead><tbody>${AUDIT.map(a => `<tr><td class="mut sm" style="white-space:nowrap">${esc(dt(a.at))}</td><td>${esc(a.by_name)}</td><td>${esc(auditLabel(a))}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">ยังไม่มี</td></tr>'}</tbody></table><div class="more">แสดง 300 รายการล่าสุด</div></section>`;
  }
  return ph('ตั้งค่า', 'ทุกอย่างในหน้านี้เปลี่ยนได้โดยไม่ต้องแก้โปรแกรม') + `<div class="tabs" role="tablist">${T.map(t => `<button class="tab ${setTab === t[0] ? 'on' : ''}" data-st="${t[0]}" role="tab" aria-selected="${setTab === t[0]}">${t[1]}</button>`).join('')}</div>` + b;
};
async function loadUsers() { try { USERS = await all('app_user', ['created_at', 'employee_id']); } catch (e) { USERS = []; toast(errText(e)); } go(); }
async function loadAudit() { const { data, error } = await sb.from('audit_log').select('*').order('id', { ascending: false }).limit(300); AUDIT = data || []; if (error) toast(errText(error)); go(); }
const showPin = (e, pin) => modal(`<h2 style="margin:0 0 10px">PIN สำหรับ ${esc(e.name)}</h2><p class="mut" style="margin:0 0 12px">ส่งรหัสพนักงานและ PIN นี้ให้เจ้าของบัญชี PIN แสดงครั้งเดียว ใช้ได้ 14 วัน</p><div class="sm mut">รหัสพนักงาน</div><div class="pin" style="margin-bottom:10px">${esc(e.code)}</div><div class="sm mut">PIN</div><div class="pin">${esc(pin)}</div><p class="mut sm">วิธีใช้: เปิดหน้าระบบ กด "เปิดใช้งานบัญชีครั้งแรก" ใส่รหัสพนักงาน PIN และตั้งรหัสผ่าน</p><div class="row" style="justify-content:flex-end"><button class="btn p" data-close>ปิด</button></div>`);

/* ================= modal & router ================= */
function modal(html) { $('#layer').innerHTML = `<div class="modal" role="dialog" aria-modal="true"><div class="card">${html}</div></div>`; $('#layer .modal input:not([type=hidden]), #layer .modal select, #layer .modal textarea, #layer .modal button')?.focus(); }
const closeModal = () => { $('#layer').innerHTML = ''; };
function go() {
  if (!DB) return;
  VIS = null;
  let v = (location.hash || '#home').slice(1);
  const base = v.startsWith('review-') ? 'reviews' : v;
  if (!allowed(base)) v = 'home';
  renderNav(v);
  $('#cyc').innerHTML = DB.cycles.length ? DB.cycles.slice().reverse().map(c => `<option value="${c.id}" ${c.id === CUR ? 'selected' : ''}>${esc(c.name)}${c.status === 'closed' ? ' (ปิดแล้ว)' : ''}</option>`).join('') : '<option>—</option>';
  $('#stage').innerHTML = CUR ? `<span class="chip ${cycOpen() ? 'c-ok' : ''}">${cycOpen() ? 'รอบเปิดอยู่' : 'รอบปิดแล้ว'}</span>` : '';
  const y = window.scrollY, f = document.activeElement?.id;
  $('#view').innerHTML = v.startsWith('review-') ? V.review(v.slice(7)) : V[v]();
  $('#side').classList.remove('open');
  if (f && ['colq', 'rvq', 'empq', 'kpiq'].includes(f)) { const el = document.getElementById(f); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } window.scrollTo(0, y); }
}
window.addEventListener('hashchange', () => { go(); window.scrollTo(0, 0); });
window.addEventListener('focus', () => { if (DB && Date.now() - lastLoad > 120000 && !pending && !$('#layer .modal')) reload(); });

/* ================= events ================= */
document.addEventListener('click', ev => {
  const t = ev.target.closest('button, a'); if (!t || !DB) return;
  const d = t.dataset;
  const run = f => Promise.resolve().then(f).catch(() => {});
  if (t.id === 'mbtn') { $('#side').classList.toggle('open'); return; }
  if (d.close !== undefined) { closeModal(); return; }
  if (t.id === 'logout') { run(async () => { await sb.auth.signOut(); location.hash = ''; location.reload(); }); return; }
  if (t.id === 'pwbtn') { modal(`<h2 style="margin:0 0 14px">เปลี่ยนรหัสผ่าน</h2><form id="pwform" class="col"><label class="fld">รหัสผ่านใหม่ (อย่างน้อย 8 ตัว)<input type="password" name="p1" minlength="8" required autocomplete="new-password"></label><label class="fld">ยืนยันรหัสผ่านใหม่<input type="password" name="p2" minlength="8" required autocomplete="new-password"></label><div class="err" id="pwerr"></div><div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-close>ยกเลิก</button><button class="btn p">บันทึก</button></div></form>`); return; }
  if (d.emp) { selEmp = d.emp; collectTab = 'emp'; if (t.tagName === 'BUTTON') { go(); window.scrollTo(0, 0); } return; }
  if (d.ctab) { collectTab = d.ctab; go(); return; }
  if (d.rf) { rvFilter = d.rf; rvSel.clear(); go(); return; }
  if (d.st) { setTab = d.st; if (d.st === 'audit') AUDIT = null; if (d.st === 'users') USERS = null; go(); return; }
  if (d.kedit !== undefined) { kpiForm(d.kedit); return; }
  if (d.uadd !== undefined && t.id !== 'uadd') { unitForm(null, d.uadd || null); return; }
  if (d.uedit) { unitForm(d.uedit); return; }
  if (d.uoff) { run(async () => { const u = unit(d.uoff); if (DB.units.some(x => x.parent === u.id && x.active) || DB.employees.some(e => e.unit === u.id && e.active)) { toast('ย้ายหน่วยงานย่อยและพนักงานออกก่อนจึงปิดใช้งานได้'); return; } await W(sb.from('org_unit').update({ active: false }).eq('id', u.id), 'ปิดใช้งานแล้ว'); u.active = false; closeModal(); reindex(); go(); }); return; }
  if (d.pedit !== undefined) { posForm(d.pedit); return; }
  if (d.eedit !== undefined) { empForm(d.eedit); return; }
  if (d.eact) { run(async () => { const e = emp(d.eact); await W(sb.from('employee').update({ active: !e.active }).eq('id', e.id), e.active ? 'บันทึกพ้นสภาพแล้ว' : 'บันทึกแล้ว'); e.active = !e.active; closeModal(); go(); }); return; }
  if (t.id === 'empimp') { empImportForm(); return; }
  if (t.id === 'utypes') { modal(`<h2 style="margin:0 0 14px">ประเภทหน่วยงาน</h2><p class="mut sm" style="margin:0 0 10px">เรียงจากใหญ่ไปเล็ก</p><form id="tform" class="col">${DB.unitTypes.map(x => `<input name="t:${x.id}" value="${esc(x.name)}" aria-label="ประเภท">`).join('')}<input name="new" placeholder="+ ประเภทใหม่ เช่น สาขา" aria-label="ประเภทใหม่"><div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-close>ยกเลิก</button><button class="btn p">บันทึก</button></div></form>`); return; }
  if (t.id === 'fams') { modal(`<h2 style="margin:0 0 14px">กลุ่มตำแหน่ง</h2><p class="mut sm" style="margin:0 0 10px">กลุ่มตำแหน่งกำหนดน้ำหนักของแต่ละระดับ KPI ตั้งน้ำหนักได้ที่ ตั้งค่า</p><form id="fform" class="col">${DB.families.map(x => `<input name="f:${x.id}" value="${esc(x.name)}" aria-label="กลุ่มตำแหน่ง">`).join('')}<input name="new" placeholder="+ กลุ่มใหม่ เช่น หัวหน้างาน" aria-label="กลุ่มใหม่"><div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-close>ยกเลิก</button><button class="btn p">บันทึก</button></div></form>`); return; }
  if (t.id === 'scnew') { run(async () => { const s = { id: newId(), level: scLevel, owner: scOwner, items: [] }; await W(sb.from('scorecard').insert({ id: s.id, level_id: s.level, owner_id: s.owner })); DB.scorecards.push(s); reindex(); go(); }); return; }
  if (t.id === 'scadd') { run(async () => { const sc = cardFor(scLevel, scOwner), k = DB.kpis.find(x => x.active); if (!k) { toast('ยังไม่มี KPI ในคลัง'); return; } const it = { id: newId(), kpi: k.id, w: 0, target: 100, thr: null, parent: null }; await W(sb.from('scorecard_item').insert(itemRow(sc, it, sc.items.length))); sc.items.push(it); MEMO.clear(); go(); }); return; }
  if (d.scdel) { run(async () => { const sc = cardFor(scLevel, scOwner), it = sc.items[+d.scdel]; await W(sb.from('scorecard_item').delete().eq('id', it.id)); sc.items.splice(+d.scdel, 1); MEMO.clear(); go(); }); return; }
  if (t.id === 'lvadd') { run(async () => { const id = newId(), sort = Math.max(0, ...DB.levels.map(l => l.sort)) + 1, bind = 'type:' + DB.unitTypes[DB.unitTypes.length - 1].id; await W(sb.from('kpi_level').insert({ id, name: 'ระดับใหม่', bind, sort })); const pi = DB.levels.findIndex(l => l.bind === 'position'); const lv = { id, name: 'ระดับใหม่', bind, sort }; if (pi >= 0) DB.levels.splice(pi, 0, lv); else DB.levels.push(lv); await saveLevelOrder(); reindex(); go(); }); return; }
  if (d.lvdel) { run(async () => { await W(sb.from('kpi_level').delete().eq('id', d.lvdel), 'ลบแล้ว'); DB.levels = DB.levels.filter(l => l.id !== d.lvdel); reindex(); go(); }); return; }
  if (d.lvup) { run(async () => { const i = +d.lvup; [DB.levels[i - 1], DB.levels[i]] = [DB.levels[i], DB.levels[i - 1]]; await saveLevelOrder(); reindex(); go(); }); return; }
  if (t.id === 'rtadd') { run(async () => { const r = { id: newId(), name: 'เกณฑ์ใหม่', min: 0, sort: DB.rating.length + 1 }; await W(sb.from('rating_band').insert({ id: r.id, name: r.name, min_score: 0, sort: r.sort })); DB.rating.push(r); MEMO.clear(); go(); }); return; }
  if (d.rtdel) { run(async () => { await W(sb.from('rating_band').delete().eq('id', d.rtdel)); DB.rating = DB.rating.filter(r => r.id !== d.rtdel); MEMO.clear(); go(); }); return; }
  if (t.id === 'cycnew' || t.id === 'cycyear') { run(async () => {
    const p = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    let c;
    if (t.id === 'cycnew') { const last = DB.cycles.filter(x => x.freq === 'monthly').pop(); const s = last ? new Date(last.end + 'T00:00:00') : new Date(); if (last) s.setDate(s.getDate() + 1); else s.setDate(1); const e = new Date(s.getFullYear(), s.getMonth() + 1, 0); c = { id: newId(), name: s.toLocaleDateString('th-TH', { month: 'short', year: 'numeric' }), freq: 'monthly', start: p(s), end: p(e), status: 'open' }; }
    else { const y = new Date().getFullYear(); if (DB.cycles.some(x => x.freq === 'annual' && x.start === `${y}-01-01`)) { toast('มีรอบรายปีของปีนี้แล้ว'); return; } c = { id: newId(), name: 'ปี ' + (y + 543), freq: 'annual', start: `${y}-01-01`, end: `${y}-12-31`, status: 'open' }; }
    await W(sb.from('cycle').insert({ id: c.id, name: c.name, freq: c.freq, start_date: c.start, end_date: c.end }), 'เปิดรอบ ' + c.name + ' แล้ว');
    CUR = c.id; await reload(); }); return; }
  if (d.cclose || d.copen) { run(async () => { const id = d.cclose || d.copen; await W(sb.from('cycle').update({ status: d.cclose ? 'closed' : 'open' }).eq('id', id), d.cclose ? 'ปิดรอบแล้ว' : 'เปิดรอบอีกครั้งแล้ว'); DB.cycles.find(c => c.id === id).status = d.cclose ? 'closed' : 'open'; MEMO.clear(); go(); }); return; }
  if (t.id === 'uadd') { modal(`<h2 style="margin:0 0 14px">ให้สิทธิ์ผู้ใช้</h2><form id="gform" class="col"><label class="fld">รหัสพนักงาน<input name="code" list="emplist" required></label><label class="fld">บทบาท<select name="role">${Object.entries(ROLE_TH).filter(([k]) => k !== 'admin' || role() === 'admin').map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label><div class="err" id="gerr"></div><div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-close>ยกเลิก</button><button class="btn p">ออก PIN</button></div></form>${empList()}`); return; }
  if (d.ureset) { run(async () => { const pin = await W(sb.rpc('reset_access', { p_emp: d.ureset })); USERS = null; showPin(emp(d.ureset), pin); go(); }); return; }
  if (d.uact) { run(async () => { await W(sb.rpc('set_access_active', { p_emp: d.uact, p_active: d.on === '1' }), 'บันทึกแล้ว'); USERS = null; go(); }); return; }
  if (t.id === 'repcsv') { reportCsv(); return; }
  if (t.id === 'impread') {
    const f = $('#impfile').files[0], txt = $('#imppaste').value.trim();
    if (f) { const rd = new FileReader(); rd.onload = () => { try { if (/\.csv$/i.test(f.name)) loadTable(f.name, parseCSV(rd.result)); else { if (!window.XLSX) { toast('อ่านไฟล์ Excel ไม่ได้ในขณะนี้ ลองบันทึกเป็น CSV'); return; } const wb = XLSX.read(new Uint8Array(rd.result), { type: 'array' }); loadTable(f.name + ' · ' + wb.SheetNames[0], XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false })); } } catch (e) { toast('อ่านไฟล์ไม่ได้'); } }; /\.csv$/i.test(f.name) ? rd.readAsText(f) : rd.readAsArrayBuffer(f); return; }
    if (txt) { loadTable('ข้อมูลที่วาง', txt.includes('\t') ? txt.split(/\r?\n/).map(l => l.split('\t')) : parseCSV(txt)); return; }
    toast('เลือกไฟล์หรือวางข้อมูลก่อน'); return;
  }
  if (t.id === 'impback') { IMP = null; go(); return; }
  if (t.id === 'impval') { document.querySelectorAll('[data-map]').forEach(s => { IMP.map[+s.dataset.map] = s.value; }); validateImport(); return; }
  if (t.id === 'impmap') { IMP.stage = 'map'; go(); return; }
  if (t.id === 'imppost') { t.disabled = true; run(postImport); return; }
  if (d.undo) { t.disabled = true; run(() => undoImport(d.undo)); return; }
  if (t.id === 'rgo' || t.id === 'rret') { run(async () => {
    const id = location.hash.slice(8), note = ($('#rcomment')?.value || '').trim();
    if (t.id === 'rret' && !note) { toast('ใส่เหตุผลในช่องความเห็นก่อนส่งกลับ'); $('#rcomment').focus(); return; }
    t.disabled = true;
    await reviewAction(id, t.id === 'rret' ? 'return' : 'advance', note);
    toast(t.id === 'rret' ? 'ส่งกลับแล้ว' : 'ดำเนินการแล้ว'); go(); }); return; }
  if (t.id === 'selall') { document.querySelectorAll('[data-sel]').forEach(c => { c.checked = true; rvSel.add(c.dataset.sel); }); return; }
  if (t.id === 'bulk') { run(async () => {
    if (!rvSel.size) { toast('ยังไม่ได้เลือก'); return; }
    t.disabled = true; let n = 0, fail = 0;
    for (const id of rvSel) { try { await reviewAction(id, 'advance'); n++; } catch (e) { fail++; } }
    rvSel.clear(); toast(`ดำเนินการ ${n} ใบแล้ว${fail ? ` ไม่สำเร็จ ${fail} ใบ` : ''}`); go(); }); return; }
});
async function saveLevelOrder() { DB.levels.forEach((l, i) => { l.sort = i + 1; }); await Promise.all(DB.levels.map(l => W(sb.from('kpi_level').update({ sort: l.sort }).eq('id', l.id)))); }

const saveTimers = new Map();
function queueActual(owner, kid) {
  if (saveTimers.has(owner + kid)) clearTimeout(saveTimers.get(owner + kid)); else busy(1);
  saveTimers.set(owner + kid, setTimeout(async () => {
    saveTimers.delete(owner + kid);
    const a = DB.actuals[actKey(owner, kid)] || {}, kind = unit(owner) ? 'unit' : 'emp';
    try {
      if (a.n == null && a.d == null && a.v == null) await W(sb.from('actual').delete().eq('cycle_id', CUR).eq('owner_id', owner).eq('kpi_id', kid));
      else await W(sb.from('actual').upsert(actualRow(owner, kind, kid, a, 'manual'), { onConflict: 'cycle_id,owner_id,kpi_id' }));
    } catch (e) { /* แจ้งแล้วใน W */ }
    busy(-1);
  }, 600));
}
document.addEventListener('change', ev => {
  const t = ev.target, d = t.dataset; if (!DB) return;
  const run = f => Promise.resolve().then(f).catch(() => {});
  if (t.id === 'cyc') { CUR = t.value; IMP = null; run(async () => { await loadCycle(); go(); }); return; }
  if (t.id === 'sclv') { scLevel = t.value; scOwner = null; go(); return; }
  if (t.id === 'scow') { scOwner = t.value; go(); return; }
  if (t.id === 'selunit') { selUnit = t.value; go(); return; }
  if (t.id === 'colunit') { colUnit = t.value; go(); return; }
  if (t.id === 'rvunit') { rvUnit = t.value; go(); return; }
  if (t.id === 'empunit') { empUnit = t.value; go(); return; }
  if (t.id === 'empinact') { empInactive = t.checked; go(); return; }
  if (t.id === 'repunit') { repUnit = t.value; go(); return; }
  if (d.sci) { run(async () => { const sc = cardFor(scLevel, scOwner), i = +d.sci, it = sc.items[i]; it[d.f] = d.f === 'kpi' || d.f === 'parent' ? (t.value || null) : (t.value === '' ? (d.f === 'thr' ? null : 0) : Number(t.value)); MEMO.clear(); await W(sb.from('scorecard_item').update(itemRow(sc, it, i)).eq('id', it.id)); go(); }); return; }
  if (d.sel) { t.checked ? rvSel.add(d.sel) : rvSel.delete(d.sel); return; }
  if (d.lvname) { run(async () => { const l = byId('levels', d.lvname); l.name = t.value.trim() || 'ไม่มีชื่อ'; await W(sb.from('kpi_level').update({ name: l.name }).eq('id', l.id)); go(); }); return; }
  if (d.lvbind) { run(async () => { const l = byId('levels', d.lvbind); if (DB.scorecards.some(s => s.level === l.id)) { toast('ระดับนี้มีสกอร์การ์ดแล้ว เปลี่ยนการผูกไม่ได้'); go(); return; } l.bind = t.value; await W(sb.from('kpi_level').update({ bind: l.bind }).eq('id', l.id)); MEMO.clear(); go(); }); return; }
  if (d.lw) { run(async () => { const [f, l] = d.lw.split('|'), w = Math.max(0, Number(t.value) || 0); (DB.lw[f] = DB.lw[f] || {})[l] = w; await W(sb.from('level_weight').upsert({ family_id: f, level_id: l, weight: w })); MEMO.clear(); go(); }); return; }
  if (d.rtn) { run(async () => { const r = DB.rating.find(x => x.id === d.rtn); r.name = t.value; await W(sb.from('rating_band').update({ name: r.name }).eq('id', r.id)); MEMO.clear(); }); return; }
  if (d.rtm) { run(async () => { const r = DB.rating.find(x => x.id === d.rtm); r.min = Number(t.value) || 0; await W(sb.from('rating_band').update({ min_score: r.min }).eq('id', r.id)); MEMO.clear(); }); return; }
  if (d.stn) { run(async () => { const s = DB.steps.find(x => x.id === d.stn); s.name = t.value.trim() || s.name; await W(sb.from('workflow_step').update({ name: s.name }).eq('id', s.id)); go(); }); return; }
  if (d.stp) { run(async () => { const s = DB.steps.find(x => x.id === d.stp); s.on = t.checked; await W(sb.from('workflow_step').update({ enabled: s.on }).eq('id', s.id), 'บันทึกแล้ว'); MEMO.clear(); go(); }); return; }
  if (d.urole) { run(async () => { const e = emp(d.urole); await W(sb.rpc('grant_access', { p_code: e.code, p_role: t.value }), 'เปลี่ยนบทบาทแล้ว'); USERS = null; go(); }); return; }
});
let inT;
document.addEventListener('input', ev => {
  const t = ev.target, d = t.dataset; if (!DB) return;
  const q = { colq: v => { colQ = v; }, rvq: v => { rvQ = v; }, empq: v => { empQ = v; }, kpiq: v => { kpiQ = v; } }[t.id];
  if (q) { q(t.value); clearTimeout(inT); inT = setTimeout(go, 250); return; }
  if (d.kpi && d.owner) {
    const key = actKey(d.owner, d.kpi), a = DB.actuals[key] = DB.actuals[key] || {}, x = num(t.value);
    if (t.value.trim() === '') a[d.f] = null; else if (!isNaN(x)) a[d.f] = x;
    const bad = t.value.trim() !== '' && (isNaN(x) || x < 0);
    t.classList.toggle('miss', t.value.trim() === '' || bad);
    if (bad) { toast('ใส่ได้เฉพาะตัวเลขที่ไม่ติดลบ'); return; }
    MEMO.clear(); VIS = null;
    queueActual(d.owner, d.kpi);
    const card = t.closest('[data-card]'), k = kpi(d.kpi);
    const e = emp(d.owner);
    const sc = e ? indivCard(e) : DB.scorecards.find(s => s.owner === d.owner && s.items.some(i => i.kpi === d.kpi));
    const it = sc?.items.find(i => i.kpi === d.kpi);
    if (it) card.querySelector('.out').innerHTML = outHtml(k, scoreItem(k, it, a));
    if (e) { const L = evalEmp(e).levels.find(l => l.lv.bind === 'position'); const s = $('#lvscore'); if (s) s.textContent = L && L.score != null ? fmt(L.score) + '%' : '—'; const m = $('#leftmsg'); if (m) m.textContent = '· ' + (L && L.miss ? 'ยังขาด ' + L.miss + ' ค่า (กรอบสีส้ม)' : 'คนนี้กรอกครบแล้ว'); }
    clearTimeout(inT); inT = setTimeout(() => renderNav((location.hash || '#home').slice(1)), 400);
  }
});
document.addEventListener('submit', ev => {
  ev.preventDefault(); if (!DB && !['login', 'claim'].includes(ev.target.id)) return;
  const f = ev.target, fd = Object.fromEntries(new FormData(f)), id = f.dataset.id;
  const btn = f.querySelector('button.p'); if (btn) btn.disabled = true;
  const done = () => { if (btn) btn.disabled = false; };
  (async () => {
    if (f.id === 'login' || f.id === 'claim') return authSubmit(f, fd);
    if (f.id === 'kform') {
      if (DB.kpis.some(k => k.code.toUpperCase() === fd.code.trim().toUpperCase() && k.id !== id)) { toast('รหัส KPI ซ้ำ'); return; }
      const row = { id: id || newId(), code: fd.code.trim(), name: fd.name.trim(), name_en: fd.en.trim(), direction: fd.dir, method: fd.method, input: fd.input, unit: fd.unit.trim() || '%', freq: fd.freq, calc: fd.calc.trim(), num_label: fd.numL.trim(), den_label: fd.denL.trim(), active: !!fd.active };
      await W(sb.from('kpi').upsert(row), 'บันทึกแล้ว');
      const k = { id: row.id, code: row.code, name: row.name, en: row.name_en, dir: row.direction, method: row.method, input: row.input, unit: row.unit, freq: row.freq, calc: row.calc, numL: row.num_label, denL: row.den_label, active: row.active };
      if (id) Object.assign(kpi(id), k); else DB.kpis.push(k);
    } else if (f.id === 'uform') {
      const head = codeToId(fd.head); if (head === undefined) { toast('ไม่พบรหัสพนักงานของหัวหน้าหน่วยงาน'); return; }
      const row = { id: id || newId(), name: fd.name.trim(), type_id: fd.type, parent_id: fd.parent || null, head_id: head };
      await W(sb.from('org_unit').upsert(row), 'บันทึกแล้ว');
      const u = { id: row.id, name: row.name, type: row.type_id, parent: row.parent_id, head: row.head_id, active: true };
      if (id) Object.assign(unit(id), u); else DB.units.push(u);
    } else if (f.id === 'pform') {
      const row = { id: id || newId(), name: fd.name.trim(), family_id: fd.family, active: !!fd.active };
      await W(sb.from('job_position').upsert(row), 'บันทึกแล้ว');
      const p = { id: row.id, name: row.name, family: row.family_id, active: row.active };
      if (id) Object.assign(pos(id), p); else DB.positions.push(p);
    } else if (f.id === 'eform') {
      const code = fd.code.trim();
      if (DB.employees.some(e => e.code.toUpperCase() === code.toUpperCase() && e.id !== id)) { toast('รหัสพนักงานซ้ำ'); return; }
      const mgr = codeToId(fd.mgr); if (mgr === undefined) { toast('ไม่พบรหัสพนักงานของหัวหน้างาน'); return; }
      if (mgr && mgr === id) { toast('หัวหน้างานเป็นคนเดียวกันไม่ได้'); return; }
      const row = { id: id || newId(), code, name: fd.name.trim(), unit_id: fd.unit || null, position_id: fd.pos || null, manager_id: mgr, start_date: fd.start || null };
      await W(sb.from('employee').upsert(row), 'บันทึกแล้ว');
      const e = { id: row.id, code, name: row.name, unit: row.unit_id, pos: row.position_id, mgr, start: fd.start || '', active: id ? emp(id).active : true };
      if (id) Object.assign(emp(id), e); else DB.employees.push(e);
    } else if (f.id === 'eiform') {
      return empImport(fd.t, done);
    } else if (f.id === 'tform') {
      const rows = DB.unitTypes.map((x, i) => ({ id: x.id, name: (fd['t:' + x.id] || x.name).trim(), sort: i + 1 }));
      if (fd.new.trim()) rows.push({ id: newId(), name: fd.new.trim(), sort: rows.length + 1 });
      await W(sb.from('unit_type').upsert(rows), 'บันทึกแล้ว');
      DB.unitTypes = rows;
    } else if (f.id === 'fform') {
      const rows = DB.families.map(x => ({ id: x.id, name: (fd['f:' + x.id] || x.name).trim() }));
      if (fd.new.trim()) rows.push({ id: newId(), name: fd.new.trim() });
      await W(sb.from('job_family').upsert(rows), 'บันทึกแล้ว');
      DB.families = rows;
    } else if (f.id === 'gform') {
      const e = DB.employees.find(x => x.code.toUpperCase() === fd.code.trim().toUpperCase() && x.active);
      if (!e) { $('#gerr').textContent = 'ไม่พบรหัสพนักงาน'; return; }
      const { data, error } = await sb.rpc('grant_access', { p_code: e.code, p_role: fd.role });
      if (error) { $('#gerr').textContent = errText(error); return; }
      USERS = null;
      if (data) showPin(e, data); else { toast('บันทึกบทบาทแล้ว (บัญชีนี้เปิดใช้งานแล้ว)'); closeModal(); }
      go(); return;
    } else if (f.id === 'pwform') {
      if (fd.p1 !== fd.p2) { $('#pwerr').textContent = 'รหัสผ่านสองช่องไม่ตรงกัน'; return; }
      const { error } = await sb.auth.updateUser({ password: fd.p1 });
      if (error) { $('#pwerr').textContent = errText(error); return; }
      toast('เปลี่ยนรหัสผ่านแล้ว');
    }
    closeModal(); reindex(); go();
  })().catch(() => {}).finally(done);
});
async function empImport(text, done) {
  const lines = text.split(/\r?\n/).map(l => l.split(l.includes('\t') ? '\t' : ',').map(s => s.trim())).filter(r => r.some(Boolean));
  if (lines.length && !DB.employees.some(e => e.code === lines[0][0]) && /รหัส|code/i.test(lines[0][0])) lines.shift();
  const errs = [], rows = [], byCode = new Map(DB.employees.map(e => [e.code.toUpperCase(), e]));
  const uName = new Map(DB.units.filter(u => u.active).map(u => [u.name, u.id])), pName = new Map(DB.positions.filter(p => p.active).map(p => [p.name, p.id]));
  const codes = new Set(lines.map(r => (r[0] || '').toUpperCase()));
  lines.forEach((r, i) => {
    const [code, name, un, pn, mc, sd] = r;
    if (!code || !name) { errs.push(`แถว ${i + 1}: ต้องมีรหัสและชื่อ`); return; }
    const uid = uName.get(un), pid = pName.get(pn);
    if (un && !uid) errs.push(`แถว ${i + 1}: ไม่พบหน่วยงาน "${un}"`);
    if (pn && !pid) errs.push(`แถว ${i + 1}: ไม่พบตำแหน่ง "${pn}"`);
    if (mc && !byCode.has(mc.toUpperCase()) && !codes.has(mc.toUpperCase())) errs.push(`แถว ${i + 1}: ไม่พบหัวหน้างาน "${mc}"`);
    if (sd && !/^\d{4}-\d{2}-\d{2}$/.test(sd)) errs.push(`แถว ${i + 1}: วันเริ่มงานต้องเป็น ปปปป-ดด-วว`);
    const ex = byCode.get(code.toUpperCase());
    rows.push({ id: ex ? ex.id : newId(), code: ex ? ex.code : code, name, unit_id: uid || (ex ? ex.unit : null), position_id: pid || (ex ? ex.pos : null), start_date: sd || (ex ? ex.start || null : null), mc });
  });
  if (errs.length) { $('#eierr').textContent = errs.slice(0, 5).join(' · ') + (errs.length > 5 ? ` และอีก ${errs.length - 5} ข้อ` : ''); done(); return; }
  const idOf = new Map(rows.map(r => [r.code.toUpperCase(), r.id]));
  const clean = rows.map(({ mc, ...r }) => r);
  for (let i = 0; i < clean.length; i += 500) await W(sb.from('employee').upsert(clean.slice(i, i + 500)));
  const withMgr = rows.filter(r => r.mc).map(r => ({ id: r.id, mgr: idOf.get(r.mc.toUpperCase()) || byCode.get(r.mc.toUpperCase())?.id }));
  for (const r of withMgr) await W(sb.from('employee').update({ manager_id: r.mgr }).eq('id', r.id));
  toast(`บันทึกพนักงาน ${rows.length.toLocaleString()} คนแล้ว`); closeModal(); await reload();
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#layer .modal')) closeModal(); });
function parseCSV(s) { const out = []; let row = [], cur = '', q = false; for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cur); out.push(row); row = []; cur = ''; } else cur += c; } if (cur || row.length) { row.push(cur); out.push(row); } return out; }

/* ================= login ================= */
const toEmail = code => `${code.trim().toLowerCase().replace(/[^a-z0-9._-]/g, c => '_' + c.charCodeAt(0).toString(16))}@${CFG.LOGIN_EMAIL_DOMAIN || 'example.com'}`;
function gate(html) { $('#app').hidden = true; $('#gate').hidden = false; $('#gate').innerHTML = html; }
function loginView(mode, msg) {
  const claim = mode === 'claim';
  gate(`<div class="login"><div class="card"><div class="brand">KPI <b>Master</b></div>
    <h1>${claim ? 'เปิดใช้งานบัญชี' : 'เข้าสู่ระบบ'}</h1><p class="mut" style="margin:0 0 16px">${claim ? 'ใช้รหัสพนักงานและ PIN ที่ได้รับจาก HR แล้วตั้งรหัสผ่านของคุณเอง' : 'ใช้รหัสพนักงานและรหัสผ่านของคุณ'}</p>
    <form id="${claim ? 'claim' : 'login'}" class="col">
      <label class="fld">รหัสพนักงาน<input name="code" required autocomplete="username"></label>
      ${claim ? '<label class="fld">PIN<input name="pin" required autocomplete="one-time-code" style="text-transform:uppercase"></label><label class="fld">ตั้งรหัสผ่าน (อย่างน้อย 8 ตัว)<input type="password" name="p1" minlength="8" required autocomplete="new-password"></label><label class="fld">ยืนยันรหัสผ่าน<input type="password" name="p2" minlength="8" required autocomplete="new-password"></label>' : '<label class="fld">รหัสผ่าน<input type="password" name="pw" required autocomplete="current-password"></label>'}
      <div class="err" id="lerr">${esc(msg || '')}</div>
      <button class="btn p">${claim ? 'เปิดใช้งานและเข้าสู่ระบบ' : 'เข้าสู่ระบบ'}</button>
      <a href="#" id="${claim ? 'tologin' : 'toclaim'}" class="sm">${claim ? '← กลับไปหน้าเข้าสู่ระบบ' : 'เปิดใช้งานบัญชีครั้งแรก / ได้ PIN ใหม่'}</a>
    </form></div></div>`);
  $('#gate input').focus();
}
document.addEventListener('click', e => { const a = e.target.closest('#toclaim, #tologin'); if (a) { e.preventDefault(); loginView(a.id === 'toclaim' ? 'claim' : 'login'); } });
async function authSubmit(f, fd) {
  const err = m => { $('#lerr').textContent = m; };
  const email = toEmail(fd.code);
  if (f.id === 'login') {
    const { error } = await sb.auth.signInWithPassword({ email, password: fd.pw });
    if (error) return err(/invalid/i.test(error.message) ? 'รหัสพนักงานหรือรหัสผ่านไม่ถูกต้อง' : errText(error));
    return start();
  }
  if (fd.p1 !== fd.p2) return err('รหัสผ่านสองช่องไม่ตรงกัน');
  let { data, error } = await sb.auth.signUp({ email, password: fd.p1 });
  if (error && /already|registered|exists/i.test(error.message)) ({ data, error } = await sb.auth.signInWithPassword({ email, password: fd.p1 }));
  if (error) return err(/invalid login/i.test(error.message) ? 'รหัสพนักงานนี้เคยเปิดใช้งานแล้ว ถ้าลืมรหัสผ่าน ให้ HR ออก PIN ใหม่' : /email/i.test(error.message) ? 'ระบบปฏิเสธชื่อบัญชี: ผู้ดูแลระบบต้องแก้ LOGIN_EMAIL_DOMAIN ใน config.js (' + errText(error) + ')' : errText(error));
  if (!data.session) return err('ผู้ดูแลระบบต้องปิด "Confirm email" ใน Supabase > Authentication > Sign In / Providers > Email ก่อน');
  const r = await sb.rpc('claim_account', { p_code: fd.code.trim(), p_pin: fd.pin.trim() });
  if (r.error) { await sb.auth.signOut(); return err(errText(r.error)); }
  return start();
}

/* ================= start ================= */
async function start() {
  if (!sb || !CFG.SUPABASE_URL || /xxxxxxxx/.test(CFG.SUPABASE_URL)) return gate(`<div class="login"><div class="card"><div class="brand">KPI <b>Master</b></div><h1>ยังไม่ได้ตั้งค่า</h1><p class="mut">แก้ไฟล์ config.js ใส่ SUPABASE_URL และ SUPABASE_ANON_KEY ของโปรเจกต์ Supabase แล้วอัปโหลดใหม่</p></div></div>`);
  let uid;
  if (window.KPI_TEST_TOKEN) uid = JSON.parse(atob(window.KPI_TEST_TOKEN.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub;
  else { const { data } = await sb.auth.getSession(); uid = data.session?.user?.id; }
  if (!uid) return loginView('login');
  const { data: u, error } = await sb.from('app_user').select('employee_id, role, active').eq('auth_id', uid).maybeSingle();
  if (error) return loginView('login', errText(error));
  if (!u || !u.active) { if (!window.KPI_TEST_TOKEN) await sb.auth.signOut(); return loginView('claim', 'บัญชีนี้ยังไม่ได้รับสิทธิ์ หรือถูกปิดสิทธิ์ ติดต่อ HR'); }
  gate('<p class="mut" style="padding:40px;text-align:center">กำลังโหลดข้อมูล…</p>');
  try { await load(); } catch (e) { return gate(`<div class="login"><div class="card"><h1>โหลดข้อมูลไม่ได้</h1><p class="err">${esc(errText(e))}</p><button class="btn" onclick="location.reload()">ลองใหม่</button></div></div>`); }
  ME = { emp: u.employee_id, role: u.role, name: emp(u.employee_id)?.name || '' };
  $('#gate').hidden = true; $('#app').hidden = false;
  go();
}
if (sb && !window.KPI_TEST_TOKEN) sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') { DB = null; loginView('login'); } });
start();
})();
