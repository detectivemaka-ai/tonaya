'use strict';

const APP_VERSION = '11 (5 ธ.ค. 2569)';

/* ---------- Data ---------- */

const KEY = 'tonaya-data-v1';
const GROUPS = ['อก', 'หลัง', 'ขา', 'ไหล่', 'แขน', 'แกนกลาง', 'คาร์ดิโอ'];
const MEALS = ['เช้า', 'กลางวัน', 'เย็น', 'ว่าง'];
const DAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const DAYS_FULL = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];

// Popular quick picks, looked up in the built-in Thai list (data/foods-th.js): [name, kcal, protein g, carbs g, fat g].
const QUICK_NAMES = ['ข้าวผัดกะเพราไก่ไข่ดาว', 'ข้าวมันไก่', 'ผัดไทยกุ้ง', 'ก๋วยเตี๋ยวเส้นเล็กน้ำใส หมู', 'ส้มตำไทย', 'ไก่ย่าง',
  'ข้าวเหนียว', 'ข้าวสวย', 'ไข่ต้ม', 'อกไก่ย่าง (แพ็ก 7-11)', 'ต้มยำกุ้งน้ำใส', 'หมูปิ้ง', 'ชาไทยเย็น', 'กาแฟเย็น (เย็นแบบไทย)', 'นมจืด', 'กล้วยหอม'];
const THAI_FOODS = QUICK_NAMES.map(n => (window.THAI_FOOD_DB || []).find(r => r[0] === n)).filter(Boolean)
  .map(r => [r[0], r[2], r[3], r[4], r[5]]);
// Accent colour per quick-food card, cycled.
const CARD_COLORS = ['#f97316', '#16a34a', '#4f46e5', '#dc2626', '#0891b2', '#ca8a04'];

const DEFAULT = {
  settings: { goal: 2000, weight: 70 },
  // Weekday (0 = Sunday) -> muscle groups planned. Empty = rest day.
  schedule: { 0: [], 1: ['อก', 'แขน'], 2: ['คาร์ดิโอ'], 3: ['ขา'], 4: ['คาร์ดิโอ'], 5: ['หลัง', 'ไหล่'], 6: [] },
  workouts: [],
  foods: [],
  weights: [], // [{ date, kg }]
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
const loggedOn = k => db.foods.some(f => f.date === k) || db.workouts.some(w => w.date === k);
function macrosOn(k) {
  const m = { p: 0, c: 0, f: 0 };
  for (const x of db.foods) if (x.date === k) { m.p += num(x.protein); m.c += num(x.carbs); m.f += num(x.fat); }
  return m;
}
// Targets from the calorie goal: 30% protein, 50% carbs, 20% fat.
// With a body weight: protein 1.6 g/kg (2 g/kg when building muscle), fat 25% of calories, carbs the rest.
// Without one: 30% protein, 50% carbs, 20% fat.
function macroTargets() {
  const g = num(db.settings.goal) || 2000;
  const kg = latestWeight();
  if (!kg) return { p: g * 0.3 / 4, c: g * 0.5 / 4, f: g * 0.2 / 9 };
  const p = kg * (db.settings.aim === 'gain' ? 2 : 1.6);
  const f = g * 0.25 / 9;
  return { p, f, c: Math.max(0, (g - p * 4 - f * 9) / 4) };
}

/* ---------- Body profile: BMI, BMR, TDEE ---------- */

const ACTIVITY = [
  [1.2, 'นั่งทำงาน แทบไม่ได้ออกกำลังกาย'],
  [1.375, 'ออกกำลังกายเบา ๆ 1-3 วัน/สัปดาห์'],
  [1.55, 'ออกกำลังกายปานกลาง 3-5 วัน/สัปดาห์'],
  [1.725, 'ออกกำลังกายหนัก 6-7 วัน/สัปดาห์'],
  [1.9, 'หนักมาก หรืองานใช้แรง'],
];
const AIMS = { lose: ['ลดน้ำหนัก', -500], keep: ['คงน้ำหนัก', 0], gain: ['เพิ่มกล้าม', 300] };

function bodyCalc(p) {
  const kg = num(p.weight), cm = num(p.height), age = num(p.age);
  if (!kg || !cm || !age || !p.sex) return null;
  const m = cm / 100;
  const bmi = kg / (m * m);
  // Mifflin-St Jeor equation.
  const bmr = 10 * kg + 6.25 * cm - 5 * age + (p.sex === 'm' ? 5 : -161);
  const tdee = bmr * (num(p.activity) || 1.2);
  const floor = p.sex === 'm' ? 1500 : 1200; // don't recommend going below this
  const target = Math.max(floor, Math.round((tdee + AIMS[p.aim || 'keep'][1]) / 10) * 10);
  // BMI bands for Asian adults (used in Thailand).
  const band = bmi < 18.5 ? ['น้ำหนักน้อย', 'warn'] : bmi < 23 ? ['ปกติ', 'good'] : bmi < 25 ? ['น้ำหนักเกิน', 'warn']
    : bmi < 30 ? ['อ้วนระดับ 1', 'warn'] : ['อ้วนระดับ 2', 'warn'];
  const healthy = [18.5 * m * m, 22.9 * m * m];
  return { bmi, band, bmr, tdee, target, floor, healthy };
}

function bodyResultHtml(r, p) {
  if (!r) return '<p class="muted" style="margin:10px 0 0">กรอกเพศ อายุ ส่วนสูง และน้ำหนักให้ครบ แอพจะคำนวณให้</p>';
  const capped = r.target === r.floor && r.tdee + AIMS[p.aim || 'keep'][1] < r.floor;
  return `<div class="bodyres">
    <div><span class="muted">BMI</span><b>${r.bmi.toFixed(1)}</b><span class="${r.band[1]}">${r.band[0]}</span></div>
    <div><span class="muted">เผาผลาญขณะพัก (BMR)</span><b>${fmt(r.bmr)}</b><span class="muted">แคล/วัน</span></div>
    <div><span class="muted">ใช้พลังงานต่อวัน (TDEE)</span><b>${fmt(r.tdee)}</b><span class="muted">แคล/วัน</span></div>
  </div>
  <div class="tip" style="margin-top:12px"><span>🎯</span><span>เป้าที่แนะนำสำหรับ<b>${AIMS[p.aim || 'keep'][0]}</b>: <b>${fmt(r.target)} แคล/วัน</b>
    ${capped ? `<br><span class="muted">ไม่ควรต่ำกว่า ${fmt(r.floor)} แคล จึงปัดขึ้นให้</span>` : ''}</span></div>
  <p class="muted" style="margin:8px 0 0">น้ำหนักที่เหมาะกับส่วนสูงนี้ (BMI 18.5-22.9): ${r.healthy[0].toFixed(0)}-${r.healthy[1].toFixed(0)} กก.</p>
  <button type="button" class="btn" data-act="use-target">ใช้ ${fmt(r.target)} แคล เป็นเป้าต่อวัน</button>`;
}
/* ---------- Weight goal: target weight by a date ---------- */

const KCAL_PER_KG = 7700; // ~7,700 kcal of energy per kg of body fat
const daysUntil = k => Math.round((parseKey(k) - parseKey(dateKey())) / 86400000);
function thaiDate(k) {
  const d = parseKey(k);
  return `${d.getDate()} ${['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'][d.getMonth()]} ${d.getFullYear() + 543}`;
}
// Average kcal eaten per day over the last 14 days that have food logged (needs 3+ days).
function avgEaten() {
  const days = [];
  for (let i = 1; i <= 14; i++) { const k = addDays(dateKey(), -i); const e = eatenOn(k); if (e > 0) days.push(e); }
  return days.length >= 3 ? { kcal: days.reduce((a, b) => a + b, 0) / days.length, n: days.length } : null;
}
// Trend from weigh-ins in the last 30 days spanning at least 7 days: kg per day.
function weightTrend() {
  const from = addDays(dateKey(), -30);
  const pts = db.weights.filter(w => w.date >= from);
  if (pts.length < 2) return null;
  const span = (parseKey(pts[pts.length - 1].date) - parseKey(pts[0].date)) / 86400000;
  if (span < 7) return null;
  return (pts[pts.length - 1].kg - pts[0].kg) / span;
}

function goalPlan() {
  const st = db.settings;
  const target = num(st.targetKg), date = st.targetDate;
  if (!target || !date) return null;
  const cur = latestWeight();
  const r = bodyCalc({ sex: st.sex, age: st.age, height: st.height, weight: cur, activity: st.activity });
  const days = daysUntil(date);
  const diff = cur - target; // > 0 means losing
  const lose = diff > 0;
  const plan = { target, date, cur, diff, days, lose, r };
  const start = st.goalStart && num(st.goalStart.kg) ? num(st.goalStart.kg) : cur;
  plan.start = start;
  plan.progress = start === target ? 1 : Math.max(0, Math.min(1, (start - cur) / (start - target)));
  if (Math.abs(diff) < 0.05) { plan.reached = true; return plan; }
  if (days <= 0) { plan.past = true; return plan; }
  plan.perWeek = Math.abs(diff) / days * 7;
  if (!r) return plan;
  plan.dailyGap = Math.abs(diff) * KCAL_PER_KG / days;
  plan.needKcal = Math.round((lose ? r.tdee - plan.dailyGap : r.tdee + plan.dailyGap) / 10) * 10;
  // Safe pace: lose at most ~1% of body weight and 1 kg a week; gain at most 0.5 kg a week.
  const maxWeek = lose ? Math.min(1, cur * 0.01) : 0.5;
  plan.tooFast = plan.perWeek > maxWeek + 0.001 || (lose && plan.needKcal < r.floor);
  if (plan.tooFast) {
    const safeWeek = lose ? Math.min(0.75, cur * 0.0075) : 0.35;
    plan.safeDate = addDays(dateKey(), Math.ceil(Math.abs(diff) / safeWeek * 7));
    plan.safeKcal = Math.max(lose ? r.floor : 0, Math.round((r.tdee + (lose ? -1 : 1) * safeWeek * KCAL_PER_KG / 7) / 10) * 10);
  }
  const goal = num(st.goal) || 2000;
  plan.projGoal = cur - (r.tdee - goal) * days / KCAL_PER_KG;
  const a = avgEaten();
  if (a) { plan.avg = a; plan.projActual = cur - (r.tdee - a.kcal) * days / KCAL_PER_KG; }
  const tr = weightTrend();
  if (tr != null) { plan.trend = tr; plan.projTrend = cur + tr * days; }
  return plan;
}

function goalHtml(pl) {
  if (!pl) return '<p class="muted" style="margin:10px 0 0">ใส่น้ำหนักที่อยากได้และวันที่ แอพจะคำนวณว่าต้องกินวันละเท่าไหร่</p>';
  const word = pl.lose ? 'ลด' : 'เพิ่ม';
  const bar = `<div class="meter" style="margin-top:12px"><i style="width:${pl.progress * 100}%"></i></div>
    <div class="spread muted" style="font-size:13px;margin-top:4px"><span>เริ่ม ${pl.start.toFixed(1)}</span><span>ตอนนี้ ${pl.cur.toFixed(1)}</span><span>เป้า ${pl.target.toFixed(1)} กก.</span></div>`;
  if (pl.reached) return bar + '<div class="tip" style="margin-top:12px"><span>🏆</span><span>ถึงน้ำหนักเป้าหมายแล้ว ยินดีด้วย!</span></div>';
  if (pl.past) return bar + '<div class="tip warn" style="margin-top:12px"><span>📅</span><span>วันที่เป้าหมายผ่านไปแล้ว ลองตั้งวันใหม่</span></div>';
  if (!pl.r) return bar + '<p class="muted" style="margin:10px 0 0">กรอกเพศ อายุ ส่วนสูง ในการ์ดข้อมูลร่างกายก่อน เพื่อคำนวณแคลที่ต้องกิน</p>';
  const p1 = (label, kg) => `<li><span class="grow">${label}</span><b>${kg.toFixed(1)} กก.</b></li>`;
  const rows = [p1(`กินตามเป้าตอนนี้ (${fmt(db.settings.goal)} แคล/วัน)`, pl.projGoal)];
  if (pl.avg) rows.push(p1(`กินแบบที่ผ่านมา (เฉลี่ย ${fmt(pl.avg.kcal)} แคล, ${pl.avg.n} วัน)`, pl.projActual));
  if (pl.trend != null) rows.push(p1(`ตามแนวโน้มน้ำหนักจริง (${pl.trend <= 0 ? '' : '+'}${(pl.trend * 7).toFixed(2)} กก./สัปดาห์)`, pl.projTrend));
  return `${bar}
  <div class="goalnum">
    <div><span class="muted">ต้อง${word}อีก</span><b>${Math.abs(pl.diff).toFixed(1)}</b><span class="muted">กก.</span></div>
    <div><span class="muted">เหลือเวลา</span><b>${fmt(pl.days)}</b><span class="muted">วัน</span></div>
    <div><span class="muted">เฉลี่ย</span><b>${pl.perWeek.toFixed(2)}</b><span class="muted">กก./สัปดาห์</span></div>
  </div>
  <div class="tip${pl.tooFast ? ' warn' : ''}" style="margin-top:12px"><span>${pl.tooFast ? '⚠️' : '🎯'}</span><span>
    ต้องกินประมาณ <b>${fmt(pl.needKcal)} แคล/วัน</b> (${pl.lose ? 'น้อยกว่า' : 'มากกว่า'}ที่ใช้ ${fmt(pl.dailyGap)} แคล/วัน)
    ${pl.tooFast ? `<br>เร็วเกินไป${pl.lose ? ' เสี่ยงเสียกล้ามเนื้อและโยโย่' : ''} แนะนำ <b>${fmt(pl.safeKcal)} แคล/วัน</b> จะถึงเป้าประมาณ <b>${thaiDate(pl.safeDate)}</b>` : ''}
  </span></div>
  <button type="button" class="btn" data-act="use-goal-kcal" data-kcal="${pl.tooFast ? pl.safeKcal : pl.needKcal}">ใช้ ${fmt(pl.tooFast ? pl.safeKcal : pl.needKcal)} แคล เป็นเป้าต่อวัน</button>
  <h3 class="sub">คาดการณ์น้ำหนักวันที่ ${thaiDate(pl.date)}</h3>
  <ul class="list proj">${rows.join('')}</ul>
  <p class="muted" style="margin:8px 0 0;font-size:12px">ประมาณจากไขมัน 1 กก. ≈ 7,700 แคล น้ำหนักจริงขึ้นลงตามน้ำและอาหารในแต่ละวันได้ 1-2 กก.</p>`;
}
function bindGoal() {
  const b = $('[data-act=use-goal-kcal]');
  if (b) b.onclick = () => { db.settings.goal = +b.dataset.kcal; save(); toast(`ตั้งเป้า ${fmt(b.dataset.kcal)} แคล/วันแล้ว`); render(); };
}

function profileFromForm(form) {
  const f = new FormData(form);
  return { sex: f.get('sex') || '', age: num(f.get('age')), height: num(f.get('height')), weight: num(f.get('weight')),
    activity: num(f.get('activity')) || 1.2, aim: f.get('aim') || 'keep' };
}
// Consecutive days with any log, counting back from today (or yesterday if today is still empty).
function streak() {
  let k = dateKey(), n = 0;
  if (!loggedOn(k)) k = addDays(k, -1);
  while (loggedOn(k) && n < 3650) { n++; k = addDays(k, -1); }
  return n;
}
const latestWeight = () => db.weights.length ? db.weights[db.weights.length - 1].kg : num(db.settings.weight);

// Simple estimate: cardio ~8 kcal/min, strength ~5 kcal/min, or ~7 kcal per set when no time given.
// Activities with MET values from the Compendium of Physical Activities (approximate).
// Calories = MET × body weight (kg) × hours.
const ACTIVITIES = [
  { id: 'football', icon: '⚽', name: 'ฟุตบอลกลางแจ้ง', group: 'คาร์ดิโอ', vars: [['เล่นทั่วไป', 7.0], ['แข่งขัน', 10.0]] },
  { id: 'walk', icon: '🚶', name: 'เดินกลางแจ้ง', group: 'คาร์ดิโอ', vars: [['ช้า ~3 กม./ชม.', 2.8], ['ปกติ ~5 กม./ชม.', 3.5], ['เร็ว ~6 กม./ชม.', 4.3]] },
  { id: 'incline', icon: '⛰️', name: 'เดินชัน', group: 'คาร์ดิโอ', vars: [['ชันน้อย 1-5%', 5.3], ['ชันมาก 6-15%', 8.0]] },
  { id: 'run', icon: '🏃', name: 'วิ่งกลางแจ้ง', group: 'คาร์ดิโอ', vars: [['8 กม./ชม.', 8.3], ['10 กม./ชม.', 9.8], ['12 กม./ชม.', 11.0]] },
  { id: 'treadmill', icon: '🏃‍♂️', name: 'วิ่งลู่วิ่ง', group: 'คาร์ดิโอ', vars: [['เดินเร็ว 6 กม./ชม.', 4.3], ['8 กม./ชม.', 8.3], ['10 กม./ชม.', 9.8], ['12 กม./ชม.', 11.0]] },
  { id: 'elliptical', icon: '🦵', name: 'เครื่องเดินวงรี (อีลิปติคอล)', group: 'คาร์ดิโอ', vars: [['เบา', 4.0], ['ปานกลาง', 5.0], ['หนัก', 7.0]] },
  // Swinging park "air walker": no Compendium entry, so rated like a light-moderate elliptical.
  { id: 'airwalker', icon: '🌳', name: 'เครื่องเดินอากาศ (สวนสาธารณะ)', group: 'คาร์ดิโอ', vars: [['สบาย ๆ', 3.5], ['เร็ว', 4.5]] },
  { id: 'bike-in', icon: '🚲', name: 'ปั่นจักรยานในร่ม', group: 'คาร์ดิโอ', vars: [['เบา', 3.5], ['ปานกลาง', 6.8], ['หนัก', 8.8]] },
  { id: 'bike-out', icon: '🚴', name: 'ปั่นจักรยานกลางแจ้ง', group: 'คาร์ดิโอ', vars: [['สบาย ๆ <16 กม./ชม.', 4.0], ['16-19 กม./ชม.', 6.8], ['19-22 กม./ชม.', 8.0], ['22-25 กม./ชม.', 10.0]] },
  { id: 'swim', icon: '🏊', name: 'ว่ายน้ำ', group: 'คาร์ดิโอ', vars: [['สบาย ๆ', 5.8], ['เร็ว', 9.8]] },
  { id: 'hike', icon: '🥾', name: 'เดินเขา', group: 'คาร์ดิโอ', vars: [['ทั่วไป', 6.0], ['แบกเป้', 7.8]] },
  { id: 'weights', icon: '🏋️', name: 'เวทเทรนนิ่ง', group: null, vars: [['ทั่วไป', 3.5], ['หนัก', 6.0]] },
];
const bodyKg = () => latestWeight() || 70;
const metBurn = (met, minutes) => met * bodyKg() * minutes / 60;

// Without a chosen activity: cardio ~MET 7, strength ~MET 5, or ~7 kcal per set when no time given.
function estimateBurn(group, minutes, sets) {
  if (minutes > 0) return metBurn(group === 'คาร์ดิโอ' ? 7 : 5, minutes);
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
  document.querySelectorAll('#tabs button[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $('#view').innerHTML = { today: viewToday, workout: viewWorkout, food: viewFood, summary: viewSummary }[tab]();
  bind();
}

// Day switcher shared by Today, Workout and Food. Tapping the date opens the iOS date picker.
function dayNav() {
  const past = viewDate < dateKey();
  return `<div class="daynav card${past ? ' past' : ''}">
    <button data-act="prev" aria-label="วันก่อนหน้า">‹</button>
    <label class="daypick"><strong>📅 ${niceDate(viewDate)}</strong>
      <input type="date" id="dayPick" value="${viewDate}" max="${dateKey()}" aria-label="เลือกวันที่"></label>
    <button data-act="next" aria-label="วันถัดไป" ${past ? '' : 'disabled'}>›</button>
  </div>${past ? `<div class="pastnote">กำลังดู/บันทึกย้อนหลังของ <b>${dateLong(viewDate)}</b> <button class="pill" data-act="today">กลับวันนี้</button></div>` : ''}`;
}
function dateLong(k) {
  const d = parseKey(k);
  return `${DAYS_FULL[d.getDay()]} ${thaiDate(k)}`;
}

function ring(eaten, budget, left) {
  const R = 74, C = 2 * Math.PI * R;
  const frac = Math.min(1, eaten / (budget || 1));
  const over = left < 0;
  return `<svg viewBox="0 0 180 180" class="ring" role="img" aria-label="เหลือ ${fmt(left)} แคล">
    <circle cx="90" cy="90" r="${R}" fill="none" stroke="var(--line)" stroke-width="14"/>
    <circle cx="90" cy="90" r="${R}" fill="none" stroke="${over ? 'var(--warn)' : 'var(--accent)'}" stroke-width="14"
      stroke-linecap="round" stroke-dasharray="${C * frac} ${C}" transform="rotate(-90 90 90)"/>
    <text x="90" y="72" text-anchor="middle" class="ring-sub">${over ? 'กินเกินไปแล้ว' : 'เหลือกินได้อีก'}</text>
    <text x="90" y="108" text-anchor="middle" class="ring-num" fill="${over ? 'var(--warn)' : 'var(--text)'}">${fmt(Math.abs(left))}</text>
    <text x="90" y="128" text-anchor="middle" class="ring-sub">แคลอรี่</text>
  </svg>`;
}

function macroBar(label, val, target, color) {
  const pct = Math.min(100, (val / (target || 1)) * 100);
  return `<div class="macro"><div class="spread"><span>${label}</span><span class="muted">${fmt(val)} / ${fmt(target)} ก.</span></div>
    <div class="meter"><i style="width:${pct}%;background:${color}"></i></div></div>`;
}

function weekStrip() {
  const t = dateKey(), start = weekStart(viewDate);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return `<div class="weekstrip">${days.map(k => {
    const cls = [k === t && 'today', k === viewDate && 'sel', loggedOn(k) && 'done', k > t && 'future'].filter(Boolean).join(' ');
    return `<button type="button" class="wd ${cls}" data-day="${k}" ${k > t ? 'disabled' : ''}><span>${DAYS[parseKey(k).getDay()]}</span><i>${loggedOn(k) ? '✓' : parseKey(k).getDate()}</i></button>`;
  }).join('')}<div class="streak" title="บันทึกต่อเนื่อง"><b>🔥 ${streak()}</b><span>วันติด</span></div></div>`;
}

function viewToday() {
  const t = viewDate, isToday = t === dateKey();
  const goal = num(db.settings.goal) || 2000;
  const eaten = eatenOn(t), burned = burnedOn(t);
  const left = goal - eaten + burned;
  const m = macrosOn(t), mt = macroTargets();
  const plan = db.schedule[parseKey(t).getDay()] || [];
  const doneGroups = new Set(workoutsOn(t).map(w => w.group));
  const installHint = !matchMedia('(display-mode: standalone)').matches && !navigator.standalone && /iPhone|iPad/.test(navigator.userAgent)
    ? `<div class="card install">📲 ติดตั้งเป็นแอพ: กดปุ่ม <b>แชร์</b> ใน Safari แล้วเลือก <b>เพิ่มไปยังหน้าจอโฮม</b></div>` : '';
  const mealIcons = { 'เช้า': '🍳', 'กลางวัน': '🍛', 'เย็น': '🍲', 'ว่าง': '🍌' };

  const st = db.settings;
  const profileHint = !(st.sex && st.age && st.height)
    ? `<div class="card install">🧮 กรอกเพศ อายุ ส่วนสูง น้ำหนัก เพื่อให้แอพคำนวณเป้าแคลที่เหมาะกับคุณ <button class="pill" data-go="summary">กรอกข้อมูล</button></div>` : '';
  const gp = goalPlan();
  const goalCard = gp && !gp.past ? `<div class="card goalmini" data-go="summary">
    <div class="spread"><b>🎯 ${gp.start.toFixed(1)} → ${gp.target.toFixed(1)} กก.</b><span class="muted">${gp.reached ? 'ถึงเป้าแล้ว!' : `อีก ${Math.abs(gp.diff).toFixed(1)} กก. · ${fmt(gp.days)} วัน`}</span></div>
    <div class="meter"><i style="width:${gp.progress * 100}%"></i></div></div>` : '';
  return `${installHint}
  ${profileHint}
  ${goalCard}
  ${dayNav()}
  ${weekStrip()}
  <div class="card hero">
    ${ring(eaten, goal + burned, left)}
    <div class="hero-side">
      <div><span class="muted">เป้า</span><b>${fmt(goal)}</b></div>
      <div><span class="muted">กินแล้ว</span><b>${fmt(eaten)}</b></div>
      <div><span class="muted">ออกกำลังกาย</span><b class="good">+${fmt(burned)}</b></div>
    </div>
  </div>
  <div class="card macros">
    ${macroBar('โปรตีน', m.p, mt.p, '#e11d48')}
    ${macroBar('คาร์บ', m.c, mt.c, '#d97706')}
    ${macroBar('ไขมัน', m.f, mt.f, '#ca8a04')}
  </div>
  ${isToday ? `<div class="card">
    <h2>โค้ชบอกว่า</h2>
    ${tipsHtml(coachTips(t))}
  </div>` : ''}
  <div class="card">
    <h2>มื้ออาหาร</h2>
    <ul class="list meals">${MEALS.map(meal => {
      const k = db.foods.filter(f => f.date === t && f.meal === meal).reduce((a, f) => a + num(f.kcal), 0);
      return `<li><span class="meal-ic">${mealIcons[meal]}</span><div class="grow"><b>มื้อ${meal}</b><div class="muted">${k ? fmt(k) + ' แคล' : 'ยังไม่ได้บันทึก'}</div></div>
        <button class="pill" data-add-meal="${meal}">+ บันทึก</button></li>`;
    }).join('')}</ul>
  </div>
  <div class="card">
    <div class="spread"><h2>${isToday ? 'ตารางวันนี้' : 'ตารางของวันนั้น'}</h2><span class="muted">${DAYS_FULL[parseKey(t).getDay()]}</span></div>
    ${plan.length ? `<div class="chips">${plan.map(g => `<span class="chip${doneGroups.has(g) ? ' on' : ''}">${doneGroups.has(g) ? '✓ ' : ''}${esc(g)}</span>`).join('')}</div>`
      : '<p class="muted" style="margin:0">วันพัก</p>'}
    <button class="btn ghost" data-go="workout">+ บันทึกการออกกำลังกาย</button>
  </div>`;
}

let wGroup = 'อก';
let wAct = null, wVar = 0;
function viewWorkout() {
  const items = workoutsOn(viewDate);
  const recent = [...new Map(db.workouts.slice().reverse().map(w => [w.name, w])).values()].slice(0, 8);
  return `${dayNav()}
  <form class="card" id="wForm">
    <h2>เพิ่มการออกกำลังกาย</h2>
    <label>เลือกกิจกรรม</label>
    <div class="actgrid">${ACTIVITIES.map(a => `<button type="button" class="act${wAct === a.id ? ' on' : ''}" data-activity="${a.id}"><span>${a.icon}</span>${a.name}</button>`).join('')}</div>
    <div id="wVars"></div>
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
    <p id="wPreview" class="muted preview"></p>
    <button class="btn" type="submit">บันทึก</button>
    <p class="muted credit">แคลคำนวณจากค่า MET (Compendium of Physical Activities) × น้ำหนักตัว ${fmt(bodyKg())} กก. × เวลา เป็นค่าประมาณ</p>
  </form>
  <div class="card">
    <div class="spread"><h2>${niceDate(viewDate)}</h2><span class="muted kcal">${fmt(burnedOn(viewDate))} แคล · ${fmt(minutesOn(viewDate))} นาที</span></div>
    ${items.length ? `<ul class="list">${items.map(w => `<li>
      <div class="grow tap" data-edit-w="${esc(w.id)}"><b>${esc(w.name)}</b><div class="muted">${esc(w.group)}${w.sets ? ` · ${w.sets}×${w.reps || '-'}` : ''}${w.kg ? ` · ${w.kg} กก.` : ''}${w.minutes ? ` · ${w.minutes} นาที` : ''}${w.level ? ` · ${esc(w.level)}` : ''}</div></div>
      <span class="kcal">${fmt(w.kcal)} แคล</span>
      <button class="x" data-del-w="${esc(w.id)}" aria-label="ลบ">✕</button></li>`).join('')}</ul>`
      : '<p class="muted" style="margin:0">ยังไม่มีรายการ</p>'}
    ${items.length ? '<p class="muted hint">แตะที่รายการเพื่อแก้ไขหรือย้ายวัน</p>' : ''}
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
    <label for="fSearch">ค้นหาอาหาร</label>
    <input id="fSearch" type="search" placeholder="เช่น กะเพรา, ชาไทย, ส้มตำ" autocomplete="off" enterkeyhint="search">
    <div id="fResults"></div>
    <label>เลือกด่วน</label>
    <div class="qcards">${quick.map((q, i) => `<button type="button" class="qcard" data-quick="${i}">
      <span class="qname">${esc(q[0])}</span><span class="qk" style="background:${CARD_COLORS[i % CARD_COLORS.length]}">${fmt(q[1])} <small>kcal</small></span></button>`).join('')}</div>
    <div id="fPicked" class="picked" hidden></div>
    <label for="fName">ชื่ออาหาร</label>
    <input id="fName" name="name" required placeholder="เช่น ข้าวผัดกะเพรา" autocomplete="off">
    <div class="row">
      <div><label for="fKcal">แคลอรี่</label><input id="fKcal" name="kcal" required inputmode="numeric" placeholder="500"></div>
    </div>
    <div class="row">
      <div><label for="fPro">โปรตีน (ก.)</label><input id="fPro" name="protein" inputmode="numeric" placeholder="-"></div>
      <div><label for="fCarb">คาร์บ (ก.)</label><input id="fCarb" name="carbs" inputmode="numeric" placeholder="-"></div>
      <div><label for="fFat">ไขมัน (ก.)</label><input id="fFat" name="fat" inputmode="numeric" placeholder="-"></div>
    </div>
    <button class="btn" type="submit">บันทึก</button>
    <details class="barcode">
      <summary>สินค้ามีบาร์โค้ด (ขนม นม เครื่องดื่ม)</summary>
      <div class="row" style="margin-top:8px">
        <input id="fBarcode" inputmode="numeric" placeholder="ตัวเลขใต้บาร์โค้ด เช่น 8850..." autocomplete="off">
        <button type="button" class="pill" data-act="barcode" style="flex:none">ค้นหา</button>
      </div>
    </details>
    <p class="muted credit">ข้อมูลอาหาร: ค่าประมาณในแอพ (อาหารไทยแต่ละร้านต่างกันได้), สินค้าจาก <a href="https://world.openfoodfacts.org" target="_blank" rel="noopener">Open Food Facts</a> (ODbL) และดูค่าที่วัดจริงได้ที่ <a href="https://inmu.mahidol.ac.th/thaifcd/home" target="_blank" rel="noopener">Thai FCD สถาบันโภชนาการ ม.มหิดล</a></p>
  </form>
  <div class="card">
    <div class="spread"><h2>${niceDate(viewDate)}</h2><span class="muted kcal">${fmt(eatenOn(viewDate))} / ${fmt(db.settings.goal)} แคล</span></div>
    ${items.length ? MEALS.map(m => {
      const list = items.filter(f => f.meal === m);
      if (!list.length) return '';
      return `<p class="muted" style="margin:10px 0 0">${m}</p><ul class="list">${list.map(f => `<li>
        <div class="grow tap" data-edit-f="${esc(f.id)}"><b>${esc(f.name)}</b><div class="muted">${f.serving ? esc(f.serving) + ' · ' : ''}${f.protein || f.carbs || f.fat ? `P ${fmt(f.protein)} · C ${fmt(f.carbs)} · F ${fmt(f.fat)} ก.` : ''}${f.src === 'off' ? ' · OFF' : ''}</div></div>
        <span class="kcal">${fmt(f.kcal)} แคล</span>
        <button class="x" data-del-f="${esc(f.id)}" aria-label="ลบ">✕</button></li>`).join('')}</ul>`;
    }).join('') : '<p class="muted" style="margin:0">ยังไม่มีรายการ</p>'}
    ${items.length ? '<p class="muted hint">แตะที่รายการเพื่อแก้ไขหรือย้ายวัน</p>' : ''}
  </div>`;
}
// Recently logged foods first, then common Thai dishes: [name, kcal, protein].
function quickFoods() {
  const recent = [...new Map(db.foods.slice().reverse().map(f => [f.name, f])).values()].slice(0, 6);
  return [...recent.map(f => [f.name, f.kcal, f.protein, f.carbs, f.fat]),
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
  if (!goal) out += `<text x="0" y="12">${fmt(max / 1.1)}</text>`;
  out += '</svg>';
  return out + `<div class="legend">${series.map(s => `<span><i style="background:${s.color}"></i>${s.name}</span>`).join('')}</div>`;
}

function weightChart() {
  const pts = db.weights.slice(-14);
  if (!pts.length) return '<p class="muted" style="margin:0">ยังไม่มีข้อมูล กด "+ บันทึก" เพื่อเริ่มติดตามน้ำหนัก</p>';
  const W = 320, H = 140, P = 26;
  const vals = pts.map(p => p.kg);
  const tgt = num(db.settings.targetKg);
  const lo = Math.min(...vals, tgt || Infinity) - 1, hi = Math.max(...vals, tgt || -Infinity) + 1;
  const x = i => pts.length === 1 ? W / 2 : P + (i / (pts.length - 1)) * (W - 2 * P);
  const y = v => 14 + (1 - (v - lo) / (hi - lo)) * (H - 40);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.kg)}`).join('');
  const diff = vals[vals.length - 1] - vals[0];
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">
    ${tgt ? `<line x1="${P}" x2="${W - 4}" y1="${y(tgt)}" y2="${y(tgt)}" stroke="var(--warn)" stroke-dasharray="4 3"/><text x="${W - 4}" y="${y(tgt) - 4}" text-anchor="end">เป้า ${tgt}</text>` : ''}
    <path d="${line}" fill="none" stroke="var(--accent)" stroke-width="2.5"/>
    ${pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.kg)}" r="4" fill="var(--accent)"/><text x="${x(i)}" y="${y(p.kg) - 9}" text-anchor="middle">${p.kg}</text>
      <text x="${x(i)}" y="${H - 4}" text-anchor="middle">${parseKey(p.date).getDate()}/${parseKey(p.date).getMonth() + 1}</text>`).join('')}
  </svg>${pts.length > 1 ? `<p class="muted" style="margin:4px 0 0">${diff === 0 ? 'คงที่' : diff < 0 ? `ลดลง ${Math.abs(diff).toFixed(1)} กก.` : `เพิ่มขึ้น ${diff.toFixed(1)} กก.`} ในช่วงนี้</p>` : ''}`;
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

  const st = db.settings;
  const prof = { sex: st.sex, age: st.age, height: st.height, weight: latestWeight(), activity: st.activity, aim: st.aim };
  return `
  <form class="card" id="pForm">
    <h2>ข้อมูลร่างกาย</h2>
    <label>เพศ</label>
    <div class="chips">${[['m', 'ชาย'], ['f', 'หญิง']].map(([v, l]) => `<label class="chip radio${st.sex === v ? ' on' : ''}"><input type="radio" name="sex" value="${v}" ${st.sex === v ? 'checked' : ''}>${l}</label>`).join('')}</div>
    <div class="row">
      <div><label for="pAge">อายุ (ปี)</label><input id="pAge" name="age" inputmode="numeric" value="${esc(st.age || '')}" placeholder="30"></div>
      <div><label for="pH">ส่วนสูง (ซม.)</label><input id="pH" name="height" inputmode="numeric" value="${esc(st.height || '')}" placeholder="170"></div>
      <div><label for="pW">น้ำหนัก (กก.)</label><input id="pW" name="weight" inputmode="decimal" value="${esc(latestWeight() || '')}" placeholder="70"></div>
    </div>
    <label for="pAct">กิจกรรมต่อสัปดาห์</label>
    <select id="pAct" name="activity">${ACTIVITY.map(([v, l]) => `<option value="${v}" ${num(st.activity || 1.2) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <label>เป้าหมาย</label>
    <div class="chips">${Object.entries(AIMS).map(([v, [l]]) => `<label class="chip radio${(st.aim || 'keep') === v ? ' on' : ''}"><input type="radio" name="aim" value="${v}" ${(st.aim || 'keep') === v ? 'checked' : ''}>${l}</label>`).join('')}</div>
    <div id="pResult">${bodyResultHtml(bodyCalc(prof), prof)}</div>
  </form>
  <form class="card" id="gForm">
    <h2>เป้าหมายน้ำหนัก</h2>
    <div class="row">
      <div><label for="gKg">น้ำหนักที่อยากได้ (กก.)</label><input id="gKg" name="targetKg" inputmode="decimal" value="${esc(st.targetKg || '')}" placeholder="65"></div>
      <div><label for="gDate">ภายในวันที่</label><input id="gDate" name="targetDate" type="date" min="${addDays(dateKey(), 1)}" value="${esc(st.targetDate || '')}"></div>
    </div>
    <div id="gResult">${goalHtml(goalPlan())}</div>
  </form>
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
    <div class="spread"><h2>น้ำหนัก</h2><button class="pill" data-act="weight">+ บันทึก</button></div>
    ${weightChart()}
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
    </div>
    <button class="btn" type="submit">บันทึกการตั้งค่า</button>
    <div class="row"><button type="button" class="btn ghost" data-act="export">สำรองข้อมูล</button><button type="button" class="btn ghost" data-act="import">นำเข้าข้อมูล</button></div>
    <input type="file" id="importFile" accept="application/json,.json" hidden>
    <p class="muted" style="margin:10px 0 0">ข้อมูลทั้งหมดอยู่ในเครื่องนี้เท่านั้น ควรกด "สำรองข้อมูล" เก็บไว้เป็นระยะ</p>
    <div class="spread version"><span class="muted">TONAYA เวอร์ชัน ${APP_VERSION}</span><button type="button" class="pill" data-act="force-update">เช็กอัปเดต</button></div>
  </form>`;
}

function bindUseTarget() {
  const b = $('[data-act=use-target]');
  if (!b) return;
  b.onclick = () => {
    const p = profileFromForm($('#pForm'));
    const r = bodyCalc(p);
    if (!r) return;
    db.settings.goal = r.target; save();
    toast(`ตั้งเป้า ${fmt(r.target)} แคล/วันแล้ว`); render();
  };
}

function setGroup(g) {
  wGroup = g;
  document.querySelectorAll('[data-group]').forEach(x => x.classList.toggle('on', x.dataset.group === g));
}
function renderVars() {
  const box = $('#wVars');
  if (!box) return;
  const a = ACTIVITIES.find(x => x.id === wAct);
  box.innerHTML = a ? `<label>ความหนัก</label><div class="chips">${a.vars.map(([l, m], i) =>
    `<button type="button" class="chip${i === wVar ? ' on' : ''}" data-var="${i}">${l} <span class="muted">MET ${m}</span></button>`).join('')}</div>` : '';
  box.querySelectorAll('[data-var]').forEach(b => b.onclick = () => { wVar = +b.dataset.var; renderVars(); updatePreview(); });
}
function updatePreview() {
  const el = $('#wPreview');
  if (!el) return;
  const a = ACTIVITIES.find(x => x.id === wAct);
  const minutes = num($('#wMin').value), sets = num($('#wSets').value);
  if ($('#wKcal').value) { el.textContent = ''; return; }
  const kcal = a && minutes ? metBurn(a.vars[wVar][1], minutes) : (minutes || sets) ? estimateBurn(wGroup, minutes, sets) : 0;
  el.innerHTML = kcal ? `🔥 ประมาณ <b>${fmt(kcal)} แคล</b>${a && minutes ? ` (${a.name} ${a.vars[wVar][0]} ${fmt(minutes)} นาที)` : ''}` : '';
}

/* ---------- Food search ---------- */

const SRC_LABEL = {
  th: 'ค่าประมาณจากรายการอาหารไทยในแอพ',
  mine: 'จากที่คุณเคยบันทึก',
  off: 'จาก Open Food Facts (ข้อมูลบนฉลาก)',
};
// Countable eating units: amounts go up in whole pieces. Anything else (จาน, ชาม, แก้ว, กรัม...)
// goes up in halves.
const PIECE_UNITS = ['ลูก', 'ชิ้น', 'ไม้', 'ฟอง', 'คู่', 'ตัว', 'แผ่น', 'แท่ง', 'คำ', 'เม็ด', 'พู', 'ห่อ', 'ช้อน', 'ทัพพี',
  'เส้น', 'ซอง', 'กระป๋อง', 'กล่อง', 'สกู๊ป', 'แก้ว', 'ขวด', 'ถุง', 'ฝัก', 'หัว', 'ไข่', 'สกู๊ป'];
const UNIT_RE = new RegExp(`^(\\d+(?:\\.\\d+)?) (${PIECE_UNITS.join('|')})(\\S*)(\\s*\\(.*\\))?$`);
// Split a serving like "5 ชิ้น" into a per-unit food so it can be counted one piece at a time.
function perUnit(item) {
  const m = UNIT_RE.exec(item.serving || '');
  if (!m) return { ...item, unit: null };
  const n = parseFloat(m[1]);
  const unit = m[2] + m[3];
  if (n === 1 || ['10 เส้น'].includes(item.serving)) return { ...item, unit, per: n };
  const k = 1 / n;
  return { ...item, serving: `1 ${unit}`, kcal: item.kcal * k, p: item.p * k, c: item.c * k, f: item.f * k, unit, per: 1 };
}
const QTY_PIECES = [1, 2, 3, 4, 5, 8, 10];
const QTY_PLATES = [0.5, 1, 1.5, 2];
let picked = null; // { name, serving, kcal, p, c, f, src, unit }
let portion = 1;
const qtyText = q => (q === 0.5 ? 'ครึ่ง' : String(+q.toFixed(2)));
function servingFor(item, q) {
  if (q === 1) return item.serving;
  if (item.unit && item.per === 1) return `${qtyText(q)} ${item.unit}`;
  const m = /^1 (\S+)(.*)$/.exec(item.serving || '');
  if (m) return `${q === 0.5 ? 'ครึ่ง' : qtyText(q)}${q === 0.5 ? '' : ' '}${m[1]}${m[2]}`;
  return `${item.serving} ×${qtyText(q)}`;
}

// Thai has no spaces; match every space-separated term as a substring.
function matches(name, q) {
  const n = name.toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every(t => n.includes(t));
}
function searchLocal(q) {
  if (!q.trim()) return [];
  const mine = [...new Map(db.foods.slice().reverse().map(f => [f.name + '|' + (f.baseServing ?? f.serving ?? ''), f])).values()]
    .filter(f => matches(f.name, q))
    .map(f => ({ name: f.name, serving: f.baseServing ?? f.serving ?? '', kcal: f.kcal / (f.portion || 1), p: num(f.protein) / (f.portion || 1),
      c: num(f.carbs) / (f.portion || 1), f: num(f.fat) / (f.portion || 1), src: f.src === 'off' ? 'off' : 'mine' }))
    .map(perUnit);
  const th = (window.THAI_FOOD_DB || []).filter(r => matches(r[0] + ' ' + r[6] + ' ' + (r[7] || ''), q))
    .map(r => perUnit({ name: r[0], serving: r[1], kcal: r[2], p: r[3], c: r[4], f: r[5], src: 'th' }));
  const seen = new Set(mine.map(m => m.name + '|' + m.serving));
  return [...mine.slice(0, 5), ...th.filter(t => !seen.has(t.name + '|' + t.serving))].slice(0, 30);
}

function resultsHtml(list, q) {
  const rows = list.map((r, i) => `<li><button type="button" class="res" data-res="${i}">
    <span class="grow"><b>${esc(r.name)}</b><span class="muted"> ${esc(r.serving)}</span>
    <span class="muted src">${r.src === 'th' ? 'ค่าประมาณ' : r.src === 'off' ? 'Open Food Facts' : 'เคยบันทึก'}</span></span>
    <span class="kcal">${fmt(r.kcal)} แคล${r.unit && r.per === 1 ? `<small class="muted">/${esc(r.unit)}</small>` : ''}</span></button></li>`).join('');
  const online = q.trim() ? `<button type="button" class="pill online" data-act="off-search">🔎 ค้น "${esc(q.trim())}" ในฐานข้อมูลสินค้าออนไลน์</button>` : '';
  if (!q.trim()) return '';
  return `<ul class="list results">${rows || '<li class="muted">ไม่พบในรายการในแอพ</li>'}</ul>${online}`;
}

let lastResults = [];
function showResults(list, q) {
  lastResults = list;
  const box = $('#fResults');
  box.innerHTML = resultsHtml(list, q);
  box.querySelectorAll('[data-res]').forEach(b => b.onclick = () => pick(lastResults[+b.dataset.res]));
  const on = box.querySelector('[data-act=off-search]');
  if (on) on.onclick = () => offSearch(q.trim());
}

function fillForm() {
  if (!picked) return;
  const k = portion;
  $('#fName').value = picked.name;
  $('#fKcal').value = Math.round(picked.kcal * k);
  $('#fPro').value = picked.p ? Math.round(picked.p * k) : '';
  $('#fCarb').value = picked.c ? Math.round(picked.c * k) : '';
  $('#fFat').value = picked.f ? Math.round(picked.f * k) : '';
}
function pick(item) {
  if (!item) return;
  picked = item.unit === undefined ? perUnit(item) : item; portion = 1;
  const pieces = !!(picked.unit && picked.per === 1);
  const chips = pieces ? QTY_PIECES : QTY_PLATES;
  const step = pieces ? 1 : 0.5;
  const unitLabel = pieces ? picked.unit : (picked.serving ? `× ${picked.serving}` : 'เท่า');
  const box = $('#fPicked');
  box.hidden = false;
  box.innerHTML = `<div class="spread"><b>${esc(picked.name)}</b><button type="button" class="x" data-act="unpick" aria-label="ล้าง">✕</button></div>
    <div class="muted">${pieces ? `${esc(picked.serving)} = ${fmt(picked.kcal)} แคล` : esc(picked.serving || '')} · ${SRC_LABEL[picked.src] || ''}</div>
    <label>${pieces ? 'กินกี่' + esc(picked.unit) : 'ปริมาณ'}</label>
    <div class="stepper">
      <button type="button" data-step="-1" aria-label="ลด">−</button>
      <input id="fQty" inputmode="decimal" value="1" aria-label="จำนวน">
      <span class="unit">${esc(unitLabel)}</span>
      <button type="button" data-step="1" aria-label="เพิ่ม">+</button>
    </div>
    <div class="chips" style="margin-top:8px">${chips.map(v => `<button type="button" class="chip${v === 1 ? ' on' : ''}" data-qty="${v}">${pieces ? v : qtyText(v)}</button>`).join('')}</div>
    <p class="muted qtysum" id="fQtySum"></p>`;
  const qty = $('#fQty');
  const setQty = (v, fromInput) => {
    v = Math.max(step === 1 ? 1 : 0.5, Math.min(100, Math.round(v / (step / 2)) * (step / 2) || step));
    portion = v;
    if (!fromInput) qty.value = qtyText(v) === 'ครึ่ง' ? '0.5' : qtyText(v);
    box.querySelectorAll('[data-qty]').forEach(x => x.classList.toggle('on', +x.dataset.qty === v));
    $('#fQtySum').textContent = `${servingFor(picked, v)} ≈ ${fmt(picked.kcal * v)} แคล`;
    fillForm();
  };
  box.querySelectorAll('[data-step]').forEach(b => b.onclick = () => setQty(portion + step * +b.dataset.step));
  box.querySelectorAll('[data-qty]').forEach(b => b.onclick = () => setQty(+b.dataset.qty));
  qty.oninput = () => { const v = num(qty.value); if (v > 0) setQty(v, true); };
  qty.onblur = () => setQty(portion);
  box.querySelector('[data-act=unpick]').onclick = clearPick;
  $('#fResults').innerHTML = ''; $('#fSearch').value = '';
  setQty(1);
  box.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
function clearPick() {
  picked = null; portion = 1;
  const box = $('#fPicked'); if (box) { box.hidden = true; box.innerHTML = ''; }
}

/* ---------- Open Food Facts (online, runs on the phone) ---------- */

const OFF = 'https://world.openfoodfacts.org';
const OFF_FIELDS = 'code,product_name,product_name_th,brands,serving_size,nutriments';
function fromOff(prod) {
  const n = prod.nutriments || {};
  const name = [prod.product_name_th || prod.product_name, prod.brands].filter(Boolean).join(' · ');
  const perServing = n['energy-kcal_serving'] != null;
  const g = key => num(perServing ? n[key + '_serving'] : n[key + '_100g']);
  let kcal = perServing ? num(n['energy-kcal_serving']) : num(n['energy-kcal_100g']);
  if (!kcal && n['energy_100g'] && !perServing) kcal = num(n['energy_100g']) / 4.184;
  if (!name || !kcal) return null;
  return { name, serving: perServing ? (prod.serving_size || '1 หน่วยบริโภค') : '100 ก./มล.',
    kcal, p: g('proteins'), c: g('carbohydrates'), f: g('fat'), src: 'off' };
}
async function offFetch(url) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 12000);
  try { const r = await fetch(url, { signal: ctl.signal }); if (!r.ok) throw new Error(r.status); return await r.json(); }
  finally { clearTimeout(t); }
}
async function offSearch(q) {
  const box = $('#fResults');
  box.innerHTML = '<p class="muted">กำลังค้นหาออนไลน์...</p>';
  try {
    const url = `${OFF}/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=20&fields=${OFF_FIELDS}`;
    const data = await offFetch(url);
    const list = (data.products || []).map(fromOff).filter(Boolean);
    showResults([...searchLocal(q), ...list], q);
    if (!list.length) toast('ไม่พบสินค้าออนไลน์');
  } catch (e) {
    showResults(searchLocal(q), q);
    toast(navigator.onLine ? 'ค้นออนไลน์ไม่สำเร็จ ลองใหม่อีกครั้ง' : 'ไม่มีอินเทอร์เน็ต');
  }
}
async function offBarcode(code) {
  code = code.replace(/\D/g, '');
  if (code.length < 8) { toast('กรอกตัวเลขบาร์โค้ด 8 ถึง 13 หลัก'); return; }
  toast('กำลังค้นหา...');
  try {
    const data = await offFetch(`${OFF}/api/v2/product/${code}.json?fields=${OFF_FIELDS}`);
    const item = data.status === 1 ? fromOff(data.product) : null;
    if (item) pick(item);
    else toast('ไม่พบสินค้านี้ หรือไม่มีข้อมูลแคล กรอกเองจากฉลากได้เลย');
  } catch (e) {
    toast(navigator.onLine ? 'ค้นออนไลน์ไม่สำเร็จ' : 'ไม่มีอินเทอร์เน็ต');
  }
}

/* ---------- Events ---------- */

function bind() {
  document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { tab = b.dataset.go; render(); window.scrollTo(0, 0); });
  const prev = $('[data-act=prev]'), next = $('[data-act=next]');
  if (prev) prev.onclick = () => setDay(addDays(viewDate, -1));
  if (next) next.onclick = () => setDay(addDays(viewDate, 1));
  const pick = $('#dayPick');
  if (pick) pick.onchange = () => { if (pick.value) setDay(pick.value); };
  const back = $('[data-act=today]');
  if (back) back.onclick = () => setDay(dateKey());
  document.querySelectorAll('[data-day]').forEach(b => b.onclick = () => setDay(b.dataset.day));
  document.querySelectorAll('[data-edit-f]').forEach(b => b.onclick = () => openEdit('f', b.dataset.editF));
  document.querySelectorAll('[data-edit-w]').forEach(b => b.onclick = () => openEdit('w', b.dataset.editW));

  // Workout form
  document.querySelectorAll('[data-group]').forEach(b => b.onclick = () => {
    wGroup = b.dataset.group;
    document.querySelectorAll('[data-group]').forEach(x => x.classList.toggle('on', x === b));
  });
  document.querySelectorAll('[data-activity]').forEach(b => b.onclick = () => {
    const a = ACTIVITIES.find(x => x.id === b.dataset.activity);
    if (wAct === a.id) { wAct = null; } else { wAct = a.id; wVar = a.vars.length > 2 ? 1 : 0; }
    document.querySelectorAll('[data-activity]').forEach(x => x.classList.toggle('on', x.dataset.activity === wAct));
    if (wAct) {
      $('#wName').value = a.name;
      if (a.group) setGroup(a.group);
      if (!$('#wMin').value && a.group) $('#wMin').value = 30;
    }
    renderVars(); updatePreview();
  });
  if ($('#wForm')) {
    renderVars(); updatePreview();
    ['#wMin', '#wSets', '#wKcal'].forEach(id => $(id).addEventListener('input', updatePreview));
  }
  document.querySelectorAll('[data-recent-w]').forEach(b => b.onclick = () => {
    const w = db.workouts.find(x => x.id === b.dataset.recentW);
    if (!w) return;
    wAct = w.activity || null;
    const a = ACTIVITIES.find(x => x.id === wAct);
    wVar = a ? Math.max(0, a.vars.findIndex(v => v[0] === w.level)) : 0;
    document.querySelectorAll('[data-activity]').forEach(x => x.classList.toggle('on', x.dataset.activity === wAct));
    setTimeout(() => { renderVars(); updatePreview(); });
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
    const act = ACTIVITIES.find(x => x.id === wAct);
    const v = act && act.vars[wVar];
    const kcal = f.get('kcal') ? num(f.get('kcal')) : v && minutes ? metBurn(v[1], minutes) : estimateBurn(wGroup, minutes, sets);
    db.workouts.push({ id: uid(), date: viewDate, name: f.get('name').trim(), group: wGroup,
      sets, reps: num(f.get('reps')), kg: num(f.get('kg')), minutes, kcal: Math.round(kcal),
      ...(v ? { activity: act.id, level: v[0], met: v[1] } : {}) });
    wAct = null;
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
    clearPick();
    $('#fName').value = q[0]; $('#fKcal').value = q[1];
    $('#fPro').value = q[2] || ''; $('#fCarb').value = q[3] || ''; $('#fFat').value = q[4] || '';
  });
  const fs = $('#fSearch');
  if (fs) {
    fs.oninput = () => showResults(searchLocal(fs.value), fs.value);
    fs.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); fs.blur(); } };
  }
  const bc = $('[data-act=barcode]');
  if (bc) bc.onclick = () => offBarcode($('#fBarcode').value);
  const ff = $('#fForm');
  if (ff) ff.onsubmit = e => {
    e.preventDefault();
    const f = new FormData(ff);
    db.foods.push({ id: uid(), date: viewDate, meal: fMeal, name: f.get('name').trim(),
      kcal: Math.round(num(f.get('kcal'))), protein: num(f.get('protein')), carbs: num(f.get('carbs')), fat: num(f.get('fat')),
      ...(picked && picked.name === f.get('name').trim()
        ? { serving: servingFor(picked, portion), baseServing: picked.serving, src: picked.src === 'mine' ? undefined : picked.src, portion }
        : {}) });
    clearPick();
    save(); toast('บันทึกแล้ว 🍚'); render();
  };
  document.querySelectorAll('[data-del-f]').forEach(b => b.onclick = () => {
    db.foods = db.foods.filter(x => x.id !== b.dataset.delF); save(); render();
  });

  document.querySelectorAll('[data-add-meal]').forEach(b => b.onclick = () => {
    fMeal = b.dataset.addMeal; tab = 'food'; render(); window.scrollTo(0, 0);
  });
  const wb = $('[data-act=weight]');
  if (wb) wb.onclick = () => openSheet('weight');

  // Schedule + settings
  document.querySelectorAll('[data-sched]').forEach(b => b.onclick = () => {
    const d = b.dataset.sched, g = b.dataset.g;
    const cur = new Set(db.schedule[d] || []);
    cur.has(g) ? cur.delete(g) : cur.add(g);
    db.schedule[d] = GROUPS.filter(x => cur.has(x));
    save(); b.classList.toggle('on', cur.has(g));
  });
  const pf = $('#pForm');
  if (pf) {
    const update = () => {
      const p = profileFromForm(pf);
      pf.querySelectorAll('label.radio').forEach(l => l.classList.toggle('on', l.querySelector('input').checked));
      Object.assign(db.settings, { sex: p.sex, age: p.age, height: p.height, activity: p.activity, aim: p.aim });
      if (p.weight >= 20 && p.weight <= 400 && p.weight !== latestWeight()) logWeight(p.weight);
      save();
      $('#pResult').innerHTML = bodyResultHtml(bodyCalc(p), p);
      bindUseTarget();
      if ($('#gResult')) { $('#gResult').innerHTML = goalHtml(goalPlan()); bindGoal(); }
    };
    pf.oninput = update; pf.onchange = update;
    pf.onsubmit = e => e.preventDefault();
    bindUseTarget();
  }
  const gf = $('#gForm');
  if (gf) {
    const upd = () => {
      const kg = num(gf.targetKg.value), d = gf.targetDate.value;
      const changed = kg !== num(db.settings.targetKg) || d !== db.settings.targetDate;
      db.settings.targetKg = kg >= 20 && kg <= 400 ? kg : 0;
      db.settings.targetDate = /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '';
      if (changed && db.settings.targetKg && db.settings.targetDate) db.settings.goalStart = { date: dateKey(), kg: latestWeight() };
      save();
      $('#gResult').innerHTML = goalHtml(goalPlan());
      bindGoal();
    };
    gf.oninput = upd; gf.onchange = upd; gf.onsubmit = e => e.preventDefault();
    bindGoal();
  }
  const sf = $('#sForm');
  if (sf) sf.onsubmit = e => {
    e.preventDefault();
    const f = new FormData(sf);
    db.settings.goal = num(f.get('goal')) || 2000;
    save(); toast('บันทึกการตั้งค่าแล้ว'); render();
  };
  const fu = $('[data-act=force-update]');
  if (fu) fu.onclick = forceUpdate;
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

/* ---------- Add sheet (floating + button) ---------- */

function logWeight(kg, t = dateKey()) {
  db.weights = db.weights.filter(w => w.date !== t);
  db.weights.push({ date: t, kg: Math.round(kg * 10) / 10 });
  db.weights.sort((a, b) => a.date.localeCompare(b.date));
  db.settings.weight = latestWeight();
}

function setDay(k) {
  const t = dateKey();
  if (!k || k > t) k = t;
  viewDate = k; render();
}

function openSheet(mode = 'menu') {
  const sheet = $('#sheet');
  const past = viewDate < dateKey();
  const dayWeight = (db.weights.find(w => w.date === viewDate) || {}).kg;
  sheet.querySelector('.sheet-body').innerHTML = mode === 'weight' ? `
    <h2>บันทึกน้ำหนัก${past ? ` ${esc(dateLong(viewDate))}` : 'วันนี้'}</h2>
    <form id="wtForm"><input id="wtKg" name="kg" inputmode="decimal" required placeholder="กก." value="${esc(dayWeight || latestWeight() || '')}">
    <button class="btn" type="submit">บันทึก</button></form>` : `
    ${past ? `<p class="pastnote">บันทึกย้อนหลังของ <b>${esc(dateLong(viewDate))}</b> <button class="pill" data-sheet-today>เปลี่ยนเป็นวันนี้</button></p>` : ''}
    <div class="sheet-grid">
      ${MEALS.map(m => `<button data-sheet-meal="${m}"><span>${{ 'เช้า': '🍳', 'กลางวัน': '🍛', 'เย็น': '🍲', 'ว่าง': '🍌' }[m]}</span>อาหาร${m}</button>`).join('')}
      <button data-sheet="workout"><span>🏋️</span>ออกกำลังกาย</button>
      <button data-sheet="weight"><span>⚖️</span>บันทึกน้ำหนัก</button>
    </div>`;
  sheet.classList.add('open');
  sheet.querySelectorAll('[data-sheet-meal]').forEach(b => b.onclick = () => {
    closeSheet(); fMeal = b.dataset.sheetMeal; tab = 'food'; render(); window.scrollTo(0, 0);
  });
  const wo = sheet.querySelector('[data-sheet=workout]');
  if (wo) wo.onclick = () => { closeSheet(); tab = 'workout'; render(); window.scrollTo(0, 0); };
  const st = sheet.querySelector('[data-sheet-today]');
  if (st) st.onclick = () => { viewDate = dateKey(); render(); openSheet(); };
  const we = sheet.querySelector('[data-sheet=weight]');
  if (we) we.onclick = () => openSheet('weight');
  const wf = sheet.querySelector('#wtForm');
  if (wf) {
    setTimeout(() => wf.kg.focus(), 50);
    wf.onsubmit = e => {
      e.preventDefault();
      const kg = num(wf.kg.value);
      if (kg < 20 || kg > 400) { toast('กรอกน้ำหนักเป็นกิโลกรัม'); return; }
      logWeight(kg, viewDate); save(); closeSheet(); toast('บันทึกน้ำหนักแล้ว ⚖️'); render();
    };
  }
}
// Edit or move a logged food/workout entry (any day, including past days).
function openEdit(kind, id) {
  const list = kind === 'f' ? db.foods : db.workouts;
  const it = list.find(x => x.id === id);
  if (!it) return;
  const sheet = $('#sheet');
  let meal = it.meal;
  const field = (n, label, v, mode = 'numeric') => `<div><label for="e_${n}">${label}</label><input id="e_${n}" name="${n}" inputmode="${mode}" value="${esc(v ?? '')}"></div>`;
  sheet.querySelector('.sheet-body').innerHTML = `
    <h2>แก้ไข${kind === 'f' ? 'อาหาร' : 'การออกกำลังกาย'}</h2>
    <form id="eForm">
      <label for="e_name">ชื่อ</label><input id="e_name" name="name" required value="${esc(it.name)}" autocomplete="off">
      ${it.serving ? `<p class="muted" style="margin:4px 0 0">${esc(it.serving)}</p>` : ''}
      <label for="e_date">วันที่</label><input id="e_date" name="date" type="date" required value="${it.date}" max="${dateKey()}">
      ${kind === 'f' ? `<label>มื้อ</label><div class="chips">${MEALS.map(m => `<button type="button" class="chip${m === meal ? ' on' : ''}" data-emeal="${m}">${m}</button>`).join('')}</div>
      <div class="row">${field('kcal', 'แคลอรี่', it.kcal)}</div>
      <div class="row">${field('protein', 'โปรตีน (ก.)', it.protein || '')}${field('carbs', 'คาร์บ (ก.)', it.carbs || '')}${field('fat', 'ไขมัน (ก.)', it.fat || '')}</div>`
      : `<div class="row">${field('sets', 'เซ็ต', it.sets || '')}${field('reps', 'ครั้ง', it.reps || '')}${field('kg', 'กก.', it.kg || '', 'decimal')}</div>
      <div class="row">${field('minutes', 'นาที', it.minutes || '')}${field('kcal', 'แคลที่เผา', it.kcal)}</div>`}
      <button class="btn" type="submit">บันทึกการแก้ไข</button>
      <button class="btn ghost danger" type="button" data-edel>ลบรายการนี้</button>
    </form>`;
  sheet.classList.add('open');
  sheet.querySelectorAll('[data-emeal]').forEach(b => b.onclick = () => {
    meal = b.dataset.emeal;
    sheet.querySelectorAll('[data-emeal]').forEach(x => x.classList.toggle('on', x === b));
  });
  const ef = sheet.querySelector('#eForm');
  ef.onsubmit = e => {
    e.preventDefault();
    const f = new FormData(ef);
    const date = f.get('date');
    if (!date || date > dateKey()) { toast('เลือกวันที่ไม่เกินวันนี้'); return; }
    it.name = f.get('name').trim();
    it.date = date;
    it.kcal = Math.round(num(f.get('kcal')));
    if (kind === 'f') {
      it.meal = meal;
      for (const k of ['protein', 'carbs', 'fat']) it[k] = num(f.get(k));
    } else {
      for (const k of ['sets', 'reps', 'kg', 'minutes']) it[k] = num(f.get(k));
    }
    save(); closeSheet();
    const moved = date !== viewDate;
    if (moved) viewDate = date;
    toast(moved ? `ย้ายไป${niceDate(date)}แล้ว` : 'แก้ไขแล้ว'); render();
  };
  sheet.querySelector('[data-edel]').onclick = () => {
    if (kind === 'f') db.foods = db.foods.filter(x => x.id !== id);
    else db.workouts = db.workouts.filter(x => x.id !== id);
    save(); closeSheet(); toast('ลบแล้ว'); render();
  };
}
function closeSheet() { $('#sheet').classList.remove('open'); }
$('#fab').onclick = () => openSheet();
$('#sheet').onclick = e => { if (e.target.id === 'sheet') closeSheet(); };

document.querySelectorAll('#tabs button[data-tab]').forEach(b => b.onclick = () => {
  tab = b.dataset.tab; render(); window.scrollTo(0, 0);
});

// Refresh "today" when the app is reopened on a new day.
let lastToday = dateKey();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const t = dateKey();
  if (t !== lastToday) { if (viewDate === lastToday) viewDate = t; lastToday = t; }
  render();
});

render();

// Keep the installed app current: check for a new version on every open, and reload
// once when a new service worker takes over (not on the very first install).
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloaded) { reloaded = true; location.reload(); }
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
}

// Manual fallback: drop the offline copy and load the newest version from the server.
async function forceUpdate() {
  toast('กำลังอัปเดต...');
  try {
    if ('serviceWorker' in navigator) for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
    if ('caches' in window) for (const k of await caches.keys()) await caches.delete(k);
  } catch (e) { /* reload anyway */ }
  location.replace(location.pathname + '?v=' + Date.now());
}
