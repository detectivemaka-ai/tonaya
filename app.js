'use strict';

/* ---------- Data ---------- */

const KEY = 'tonaya-data-v1';
const GROUPS = ['อก', 'หลัง', 'ขา', 'ไหล่', 'แขน', 'แกนกลาง', 'คาร์ดิโอ'];
const MEALS = ['เช้า', 'กลางวัน', 'เย็น', 'ว่าง'];
const DAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const DAYS_FULL = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];

// Rough calories for common Thai dishes (one plate/serving).
const THAI_FOODS = [
  ['ข้าวผัดกะเพราไก่ไข่ดาว', 630, 30], ['ข้าวมันไก่', 600, 25], ['ผัดไทยกุ้ง', 550, 22],
  ['ข้าวขาหมู', 690, 28], ['ส้มตำไทย', 120, 3], ['ไก่ย่าง (1 ไม้)', 180, 20],
  ['ข้าวเหนียว (1 ห่อ)', 300, 6], ['ก๋วยเตี๋ยวน้ำใส', 350, 18], ['ต้มยำกุ้ง (1 ถ้วย)', 150, 15],
  ['ข้าวสวย (1 ทัพพี)', 80, 2], ['ไข่ต้ม (1 ฟอง)', 75, 6], ['อกไก่ต้ม (100 ก.)', 165, 31],
  ['นมจืด (1 กล่อง)', 130, 7], ['กาแฟเย็น', 250, 4], ['ชาไทยเย็น', 300, 3], ['กล้วยหอม (1 ลูก)', 105, 1],
];

const DEFAULT = {
  settings: { goal: 2000, weight: 70 },
  // Weekday (0 = Sunday) -> muscle groups planned. Empty = rest day.
  schedule: { 0: [], 1: ['อก', 'แขน'], 2: ['คาร์ดิโอ'], 3: ['ขา'], 4: ['คาร์ดิโอ'], 5: ['หลัง', 'ไหล่'], 6: [] },
  workouts: [],
  foods: [],
};

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return Object.assign(structuredClone(DEFAULT), JSON.parse(raw));
  } catch (e) { /* fall through to defaults */ }
  return structuredClone(DEFAULT);
}
let db = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { toast('บันทึกไม่สำเร็จ: พื้นที่ในเครื่องเต็มหรือถูกปิดไว้'); }
}

/* ---------- Helpers ---------- */

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const fmt = n => Math.round(n).toLocaleString('th-TH');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function dateKey(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function parseKey(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }
function addDays(k, n) { const d = parseKey(k); d.setDate(d.getDate() + n); return dateKey(d); }
function niceDate(k) {
  const t = dateKey();
  if (k === t) return 'วันนี้';
  if (k === addDays(t, -1)) return 'เมื่อวาน';
  const d = parseKey(k);
  return `${DAYS_FULL[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`;
}
// Monday-start week containing date k.
function weekStart(k) { const d = parseKey(k); const off = (d.getDay() + 6) % 7; return addDays(k, -off); }

const eatenOn = k => db.foods.filter(f => f.date === k).reduce((s, f) => s + num(f.kcal), 0);
const proteinOn = k => db.foods.filter(f => f.date === k).reduce((s, f) => s + num(f.protein), 0);
const burnedOn = k => db.workouts.filter(w => w.date === k).reduce((s, w) => s + num(w.kcal), 0);
const minutesOn = k => db.workouts.filter(w => w.date === k).reduce((s, w) => s + num(w.minutes), 0);
const workoutsOn = k => db.workouts.filter(w => w.date === k);

// Simple estimate: cardio ~8 kcal/min, strength ~5 kcal/min, or ~7 kcal per set when no time given.
function estimateBurn(group, minutes, sets) {
  if (minutes > 0) return minutes * (group === 'คาร์ดิโอ' ? 8 : 5);
  return sets * 7;
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}

/* ---------- Coach ---------- */

function coachTips(today = dateKey()) {
  const tips = [];
  const goal = num(db.settings.goal) || 2000;
  const net = eatenOn(today) - burnedOn(today);
  const start = weekStart(today);
  const thisWeek = db.workouts.filter(w => w.date >= start && w.date <= today);
  const doneGroups = new Set(thisWeek.map(w => w.group));

  if (net > goal) {
    const over = net - goal;
    tips.push({ warn: true, icon: '🍽️', text: `วันนี้กินเกินเป้า ${fmt(over)} แคล ลองเดินเร็วเพิ่มประมาณ ${fmt(over / 5)} นาที` });
  } else if (eatenOn(today) > 0 && goal - net < 300 && new Date().getHours() < 17) {
    tips.push({ warn: true, icon: '⚖️', text: `เหลืออีก ${fmt(goal - net)} แคลสำหรับวันนี้ มื้อเย็นเลือกเบา ๆ นะ` });
  }

  // Planned groups for days of this week that have already passed (yesterday or earlier),
  // so today isn't flagged early. Days before the first-ever log don't count.
  const firstLog = [...db.workouts, ...db.foods].reduce((m, x) => (x.date < m ? x.date : m), today);
  const missed = new Set();
  for (let k = start > firstLog ? start : firstLog; k < today; k = addDays(k, 1)) {
    for (const g of db.schedule[parseKey(k).getDay()] || []) if (!doneGroups.has(g)) missed.add(g);
  }
  const missedNames = [...missed].map(g => g === 'คาร์ดิโอ' ? 'คาร์ดิโอ' : `วัน${g}`);
  if (missedNames.length) tips.push({ warn: true, icon: '📅', text: `สัปดาห์นี้ขาด${missedNames.join(', ')} ตามตาราง` });

  let gap = 0;
  for (let k = addDays(today, -1); gap < 7 && workoutsOn(k).length === 0; k = addDays(k, -1)) gap++;
  if (workoutsOn(today).length === 0 && gap >= 3 && db.workouts.length > 0) {
    tips.push({ warn: true, icon: '🔥', text: `ไม่ได้ออกกำลังกายมา ${gap} วันแล้ว เริ่มเบา ๆ 15 นาทีวันนี้ก็พอ` });
  }

  const protein = proteinOn(today);
  const target = (num(db.settings.weight) || 70) * 1.6;
  if (protein > 0 && new Date().getHours() >= 18 && protein < target * 0.7) {
    tips.push({ warn: true, icon: '🥚', text: `โปรตีนวันนี้ ${fmt(protein)} ก. เป้าประมาณ ${fmt(target)} ก. ลองเพิ่มไข่หรืออกไก่` });
  }

  // Whole week on schedule: every planned group so far is done.
  const plannedSoFar = new Set();
  for (let k = start; k <= today; k = addDays(k, 1)) for (const g of db.schedule[parseKey(k).getDay()] || []) plannedSoFar.add(g);
  if (plannedSoFar.size > 0 && [...plannedSoFar].every(g => doneGroups.has(g))) {
    tips.push({ icon: '🏆', text: 'ทำครบตามตารางสัปดาห์นี้แล้ว เยี่ยมมาก!' });
  }

  if (!tips.length) {
    const plan = db.schedule[parseKey(today).getDay()] || [];
    tips.push(plan.length
      ? { icon: '💪', text: `วันนี้ตามตารางคือ ${plan.join(' + ')} ลุยเลย` }
      : { icon: '😌', text: 'วันนี้เป็นวันพัก ดื่มน้ำเยอะ ๆ และนอนให้พอ' });
  }
  return tips.slice(0, 3);
}

const tipsHtml = tips => tips.map(t => `<div class="tip${t.warn ? ' warn' : ''}"><span>${t.icon}</span><span>${esc(t.text)}</span></div>`).join('');

/* ---------- Views ---------- */

let tab = 'today';
let viewDate = dateKey();

function render() {
  const titles = { today: 'วันนี้', workout: 'ออกกำลังกาย', food: 'อาหาร', summary: 'สรุป' };
  $('#title').textContent = titles[tab];
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $('#view').innerHTML = { today: viewToday, workout: viewWorkout, food: viewFood, summary: viewSummary }[tab]();
  bind();
}

function dayNav() {
  return `<div class="daynav card">
    <button data-act="prev" aria-label="วันก่อนหน้า">‹</button>
    <strong>${niceDate(viewDate)}</strong>
    <button data-act="next" aria-label="วันถัดไป" ${viewDate >= dateKey() ? 'disabled' : ''}>›</button>
  </div>`;
}

function viewToday() {
  const t = dateKey();
  const goal = num(db.settings.goal) || 2000;
  const eaten = eatenOn(t), burned = burnedOn(t);
  const left = goal - eaten + burned;
  const pct = Math.min(100, (eaten / (goal + burned || 1)) * 100);
  const plan = db.schedule[new Date().getDay()] || [];
  const done = workoutsOn(t);
  const doneGroups = new Set(done.map(w => w.group));
  const installHint = !matchMedia('(display-mode: standalone)').matches && !navigator.standalone && /iPhone|iPad/.test(navigator.userAgent)
    ? `<div class="card install">📲 ติดตั้งเป็นแอพ: กดปุ่ม <b>แชร์</b> ใน Safari แล้วเลือก <b>เพิ่มไปยังหน้าจอโฮม</b></div>` : '';

  return `${installHint}
  <div class="card">
    <h2>แคลอรี่วันนี้</h2>
    <div class="stats">
      <div><b>${fmt(eaten)}</b><span class="muted">กินเข้า</span></div>
      <div><b>${fmt(burned)}</b><span class="muted">เผาผลาญ</span></div>
      <div><b style="color:${left < 0 ? 'var(--warn)' : 'var(--accent)'}">${fmt(left)}</b><span class="muted">${left < 0 ? 'เกินเป้า' : 'คงเหลือ'}</span></div>
    </div>
    <div class="meter${left < 0 ? ' over' : ''}"><i style="width:${pct}%"></i></div>
    <p class="muted" style="margin:6px 0 0">เป้า ${fmt(goal)} แคลต่อวัน</p>
  </div>
  <div class="card">
    <h2>โค้ชบอกว่า</h2>
    ${tipsHtml(coachTips(t))}
  </div>
  <div class="card">
    <div class="spread"><h2>ตารางวันนี้</h2><span class="muted">${DAYS_FULL[new Date().getDay()]}</span></div>
    ${plan.length ? `<div class="chips">${plan.map(g => `<span class="chip${doneGroups.has(g) ? ' on' : ''}">${doneGroups.has(g) ? '✓ ' : ''}${esc(g)}</span>`).join('')}</div>`
      : '<p class="muted" style="margin:0">วันพัก</p>'}
    <div class="row"><button class="btn" data-go="workout">+ ออกกำลังกาย</button><button class="btn ghost" data-go="food">+ อาหาร</button></div>
  </div>`;
}

let wGroup = 'อก';
function viewWorkout() {
  const items = workoutsOn(viewDate);
  const recent = [...new Map(db.workouts.slice().reverse().map(w => [w.name, w])).values()].slice(0, 8);
  return `${dayNav()}
  <form class="card" id="wForm">
    <h2>เพิ่มการออกกำลังกาย</h2>
    ${recent.length ? `<label>ท่าที่เคยทำ</label><div class="chips">${recent.map(w => `<button type="button" class="chip" data-recent-w="${esc(w.id)}">${esc(w.name)}</button>`).join('')}</div>` : ''}
    <label for="wName">ชื่อท่า</label>
    <input id="wName" name="name" required placeholder="เช่น สควอท, วิ่ง, เบนช์เพรส" autocomplete="off">
    <label>กลุ่มกล้ามเนื้อ</label>
    <div class="chips" id="wGroups">${GROUPS.map(g => `<button type="button" class="chip${g === wGroup ? ' on' : ''}" data-group="${g}">${g}</button>`).join('')}</div>
    <div class="row">
      <div><label for="wSets">เซ็ต</label><input id="wSets" name="sets" inputmode="numeric" placeholder="3"></div>
      <div><label for="wReps">ครั้ง</label><input id="wReps" name="reps" inputmode="numeric" placeholder="10"></div>
      <div><label for="wKg">กก.</label><input id="wKg" name="kg" inputmode="decimal" placeholder="0"></div>
    </div>
    <div class="row">
      <div><label for="wMin">นาที</label><input id="wMin" name="minutes" inputmode="numeric" placeholder="30"></div>
      <div><label for="wKcal">แคลที่เผา (เว้นว่าง = ประมาณให้)</label><input id="wKcal" name="kcal" inputmode="numeric" placeholder="อัตโนมัติ"></div>
    </div>
    <button class="btn" type="submit">บันทึก</button>
  </form>
  <div class="card">
    <div class="spread"><h2>${niceDate(viewDate)}</h2><span class="muted kcal">${fmt(burnedOn(viewDate))} แคล · ${fmt(minutesOn(viewDate))} นาที</span></div>
    ${items.length ? `<ul class="list">${items.map(w => `<li>
      <div class="grow"><b>${esc(w.name)}</b><div class="muted">${esc(w.group)}${w.sets ? ` · ${w.sets}×${w.reps || '-'}` : ''}${w.kg ? ` · ${w.kg} กก.` : ''}${w.minutes ? ` · ${w.minutes} นาที` : ''}</div></div>
      <span class="kcal">${fmt(w.kcal)} แคล</span>
      <button class="x" data-del-w="${esc(w.id)}" aria-label="ลบ">✕</button></li>`).join('')}</ul>`
      : '<p class="muted" style="margin:0">ยังไม่มีรายการ</p>'}
  </div>`;
}

let fMeal = 'เช้า';
function viewFood() {
  const items = db.foods.filter(f => f.date === viewDate);
  const quick = quickFoods();
  return `${dayNav()}
  <form class="card" id="fForm">
    <h2>เพิ่มอาหาร</h2>
    <label>มื้อ</label>
    <div class="chips" id="fMeals">${MEALS.map(m => `<button type="button" class="chip${m === fMeal ? ' on' : ''}" data-meal="${m}">${m}</button>`).join('')}</div>
    <label>เลือกด่วน</label>
    <div class="chips">${quick.map((q, i) => `<button type="button" class="chip" data-quick="${i}">${esc(q[0])} <span class="muted">${fmt(q[1])}</span></button>`).join('')}</div>
    <label for="fName">ชื่ออาหาร</label>
    <input id="fName" name="name" required placeholder="เช่น ข้าวผัดกะเพรา" autocomplete="off">
    <div class="row">
      <div><label for="fKcal">แคลอรี่</label><input id="fKcal" name="kcal" required inputmode="numeric" placeholder="500"></div>
      <div><label for="fPro">โปรตีน (ก.)</label><input id="fPro" name="protein" inputmode="numeric" placeholder="ไม่บังคับ"></div>
    </div>
    <button class="btn" type="submit">บันทึก</button>
  </form>
  <div class="card">
    <div class="spread"><h2>${niceDate(viewDate)}</h2><span class="muted kcal">${fmt(eatenOn(viewDate))} / ${fmt(db.settings.goal)} แคล</span></div>
    ${items.length ? MEALS.map(m => {
      const list = items.filter(f => f.meal === m);
      if (!list.length) return '';
      return `<p class="muted" style="margin:10px 0 0">${m}</p><ul class="list">${list.map(f => `<li>
        <div class="grow"><b>${esc(f.name)}</b>${f.protein ? `<div class="muted">โปรตีน ${fmt(f.protein)} ก.</div>` : ''}</div>
        <span class="kcal">${fmt(f.kcal)} แคล</span>
        <button class="x" data-del-f="${esc(f.id)}" aria-label="ลบ">✕</button></li>`).join('')}</ul>`;
    }).join('') : '<p class="muted" style="margin:0">ยังไม่มีรายการ</p>'}
  </div>`;
}
// Recently logged foods first, then common Thai dishes: [name, kcal, protein].
function quickFoods() {
  const recent = [...new Map(db.foods.slice().reverse().map(f => [f.name, f])).values()].slice(0, 6);
  return [...recent.map(f => [f.name, f.kcal, f.protein]),
    ...THAI_FOODS.filter(t => !recent.some(r => r.name === t[0]))].slice(0, 16);
}

function barChart(series, labels, goal) {
  const W = 320, H = 150, P = 22, n = labels.length;
  const max = Math.max(goal || 0, ...series.flatMap(s => s.values), 1) * 1.1;
  const bw = (W - P) / n;
  const per = series.length;
  const y = v => H - 18 - (v / max) * (H - 30);
  let out = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">`;
  if (goal) out += `<line x1="${P}" x2="${W}" y1="${y(goal)}" y2="${y(goal)}" stroke="var(--warn)" stroke-dasharray="4 3"/><text x="${P}" y="${y(goal) - 3}">เป้า ${fmt(goal)}</text>`;
  labels.forEach((l, i) => {
    const x0 = P + i * bw + bw * 0.15, w = (bw * 0.7) / per;
    series.forEach((s, j) => {
      const v = s.values[i];
      out += `<rect x="${x0 + j * w}" y="${y(v)}" width="${Math.max(w - 2, 2)}" height="${H - 18 - y(v)}" rx="3" fill="${s.color}"><title>${l}: ${fmt(v)}</title></rect>`;
    });
    out += `<text x="${P + i * bw + bw / 2}" y="${H - 4}" text-anchor="middle">${l}</text>`;
  });
  out += `<text x="0" y="12">${fmt(max / 1.1)}</text></svg>`;
  return out + `<div class="legend">${series.map(s => `<span><i style="background:${s.color}"></i>${s.name}</span>`).join('')}</div>`;
}

function viewSummary() {
  const t = dateKey();
  const keys = Array.from({ length: 7 }, (_, i) => addDays(t, i - 6));
  const labels = keys.map(k => DAYS[parseKey(k).getDay()]);
  const goal = num(db.settings.goal) || 2000;
  const eaten = keys.map(eatenOn), burned = keys.map(burnedOn), mins = keys.map(minutesOn);
  const sessions = keys.map(k => workoutsOn(k).length);
  const avg = eaten.filter(v => v > 0);
  const daysTrained = sessions.filter(s => s > 0).length;
  const order = [1, 2, 3, 4, 5, 6, 0];

  return `
  <div class="card">
    <h2>7 วันล่าสุด</h2>
    <div class="stats">
      <div><b>${daysTrained}</b><span class="muted">วันที่ออกกำลังกาย</span></div>
      <div><b>${fmt(mins.reduce((a, b) => a + b, 0))}</b><span class="muted">นาทีรวม</span></div>
      <div><b>${avg.length ? fmt(avg.reduce((a, b) => a + b, 0) / avg.length) : '-'}</b><span class="muted">แคลเฉลี่ย/วัน</span></div>
    </div>
  </div>
  <div class="card">
    <h2>แคลอรี่</h2>
    ${barChart([{ name: 'กินเข้า', color: 'var(--bar)', values: eaten }, { name: 'เผาผลาญ', color: 'var(--bar2)', values: burned }], labels, goal)}
  </div>
  <div class="card">
    <h2>นาทีที่ออกกำลังกาย</h2>
    ${barChart([{ name: 'นาที', color: 'var(--bar)', values: mins }], labels)}
  </div>
  <div class="card">
    <h2>โค้ชบอกว่า</h2>
    ${tipsHtml(coachTips(t))}
  </div>
  <div class="card">
    <h2>ตารางเวิร์กเอาต์รายสัปดาห์</h2>
    <p class="muted" style="margin:0 0 8px">แตะเพื่อเลือกกลุ่มกล้ามเนื้อของแต่ละวัน ไม่เลือก = วันพัก</p>
    <div class="week">${order.map(d => `<div class="day"><b>${DAYS[d]}</b><div class="chips">${GROUPS.map(g =>
      `<button type="button" class="chip${(db.schedule[d] || []).includes(g) ? ' on' : ''}" data-sched="${d}" data-g="${g}">${g}</button>`).join('')}</div></div>`).join('')}</div>
  </div>
  <form class="card" id="sForm">
    <h2>ตั้งค่า</h2>
    <div class="row">
      <div><label for="sGoal">เป้าแคลอรี่ต่อวัน</label><input id="sGoal" name="goal" inputmode="numeric" value="${esc(db.settings.goal)}"></div>
      <div><label for="sW">น้ำหนักตัว (กก.)</label><input id="sW" name="weight" inputmode="decimal" value="${esc(db.settings.weight)}"></div>
    </div>
    <button class="btn" type="submit">บันทึกการตั้งค่า</button>
    <div class="row"><button type="button" class="btn ghost" data-act="export">สำรองข้อมูล</button><button type="button" class="btn ghost" data-act="import">นำเข้าข้อมูล</button></div>
    <input type="file" id="importFile" accept="application/json,.json" hidden>
    <p class="muted" style="margin:10px 0 0">ข้อมูลทั้งหมดอยู่ในเครื่องนี้เท่านั้น ควรกด "สำรองข้อมูล" เก็บไว้เป็นระยะ</p>
  </form>`;
}

/* ---------- Events ---------- */

function bind() {
  document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { tab = b.dataset.go; viewDate = dateKey(); render(); });
  const prev = $('[data-act=prev]'), next = $('[data-act=next]');
  if (prev) prev.onclick = () => { viewDate = addDays(viewDate, -1); render(); };
  if (next) next.onclick = () => { if (viewDate < dateKey()) { viewDate = addDays(viewDate, 1); render(); } };

  // Workout form
  document.querySelectorAll('[data-group]').forEach(b => b.onclick = () => {
    wGroup = b.dataset.group;
    document.querySelectorAll('[data-group]').forEach(x => x.classList.toggle('on', x === b));
  });
  document.querySelectorAll('[data-recent-w]').forEach(b => b.onclick = () => {
    const w = db.workouts.find(x => x.id === b.dataset.recentW);
    if (!w) return;
    $('#wName').value = w.name; $('#wSets').value = w.sets || ''; $('#wReps').value = w.reps || '';
    $('#wKg').value = w.kg || ''; $('#wMin').value = w.minutes || '';
    wGroup = w.group;
    document.querySelectorAll('[data-group]').forEach(x => x.classList.toggle('on', x.dataset.group === wGroup));
  });
  const wf = $('#wForm');
  if (wf) wf.onsubmit = e => {
    e.preventDefault();
    const f = new FormData(wf);
    const sets = num(f.get('sets')), minutes = num(f.get('minutes'));
    const kcal = f.get('kcal') ? num(f.get('kcal')) : estimateBurn(wGroup, minutes, sets);
    db.workouts.push({ id: uid(), date: viewDate, name: f.get('name').trim(), group: wGroup,
      sets, reps: num(f.get('reps')), kg: num(f.get('kg')), minutes, kcal: Math.round(kcal) });
    save(); toast('บันทึกแล้ว 💪'); render();
  };
  document.querySelectorAll('[data-del-w]').forEach(b => b.onclick = () => {
    db.workouts = db.workouts.filter(w => w.id !== b.dataset.delW); save(); render();
  });

  // Food form
  document.querySelectorAll('[data-meal]').forEach(b => b.onclick = () => {
    fMeal = b.dataset.meal;
    document.querySelectorAll('[data-meal]').forEach(x => x.classList.toggle('on', x === b));
  });
  document.querySelectorAll('[data-quick]').forEach(b => b.onclick = () => {
    const q = quickFoods()[+b.dataset.quick];
    if (!q) return;
    $('#fName').value = q[0]; $('#fKcal').value = q[1]; $('#fPro').value = q[2] || '';
  });
  const ff = $('#fForm');
  if (ff) ff.onsubmit = e => {
    e.preventDefault();
    const f = new FormData(ff);
    db.foods.push({ id: uid(), date: viewDate, meal: fMeal, name: f.get('name').trim(),
      kcal: Math.round(num(f.get('kcal'))), protein: num(f.get('protein')) });
    save(); toast('บันทึกแล้ว 🍚'); render();
  };
  document.querySelectorAll('[data-del-f]').forEach(b => b.onclick = () => {
    db.foods = db.foods.filter(x => x.id !== b.dataset.delF); save(); render();
  });

  // Schedule + settings
  document.querySelectorAll('[data-sched]').forEach(b => b.onclick = () => {
    const d = b.dataset.sched, g = b.dataset.g;
    const cur = new Set(db.schedule[d] || []);
    cur.has(g) ? cur.delete(g) : cur.add(g);
    db.schedule[d] = GROUPS.filter(x => cur.has(x));
    save(); b.classList.toggle('on', cur.has(g));
  });
  const sf = $('#sForm');
  if (sf) sf.onsubmit = e => {
    e.preventDefault();
    const f = new FormData(sf);
    db.settings.goal = num(f.get('goal')) || 2000;
    db.settings.weight = num(f.get('weight')) || 70;
    save(); toast('บันทึกการตั้งค่าแล้ว'); render();
  };
  const ex = $('[data-act=export]');
  if (ex) ex.onclick = async () => {
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
    const name = `tonaya-backup-${dateKey()}.json`;
    const file = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const im = $('[data-act=import]'), file = $('#importFile');
  if (im) im.onclick = () => file.click();
  if (file) file.onchange = async () => {
    try {
      const data = JSON.parse(await file.files[0].text());
      if (!Array.isArray(data.workouts) || !Array.isArray(data.foods)) throw new Error('bad');
      db = Object.assign(structuredClone(DEFAULT), data);
      save(); toast('นำเข้าข้อมูลแล้ว'); render();
    } catch (e) { toast('ไฟล์ไม่ถูกต้อง'); }
  };
}

document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => {
  tab = b.dataset.tab; viewDate = dateKey(); render(); window.scrollTo(0, 0);
});

// Refresh "today" when the app is reopened on a new day.
document.addEventListener('visibilitychange', () => { if (!document.hidden && tab === 'today') render(); });

render();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
