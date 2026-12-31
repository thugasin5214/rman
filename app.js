/* 走出去 · 界面层：商店、开局、等人、游戏画面。规则全在 engine.js / games.js。 */
{
const E = window.LBS;
const SA = !!window.LBS_STANDALONE;   // 独立部署版：真实地图瓦片 + 真实定位
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hyp = Math.hypot, TAU = Math.PI * 2;
const fmt = t => { t = Math.max(0, Math.ceil(t)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };

const NAMES = ['小鹿', '阿杰', '跑跑', '豆豆', '夜猫', '老王', 'Momo', '柚子', '大熊', '七七', '阿飞', '糖糖', 'KK', '小满', '橙子', '闪电', '木木', '阿岚', '肉包', 'Leo'];
const AVC = ['#ffd23f', '#ff8bd1', '#3de0ff', '#ffa63d', '#b07bff', '#5dff9e', '#ff4d5e', '#7fa8ff'];
const GHOST = ['#ff4d5e', '#ff8bd1', '#3de0ff', '#ffa63d', '#b07bff'];
const TEAM = { red: '#ff4d5e', blue: '#3da5ff' };
const PLACES = [
  { name: '上海 · 人民广场', lat: 31.2304, lng: 121.4737, seed: 11 },
  { name: '北京 · 三里屯', lat: 39.9334, lng: 116.4549, seed: 23 },
  { name: '深圳 · 南山科技园', lat: 22.5405, lng: 113.9530, seed: 37 },
  { name: '成都 · 太古里', lat: 30.6534, lng: 104.0831, seed: 41 },
  { name: '多伦多 · 皇后西街', lat: 43.6476, lng: -79.4040, seed: 53 }
];
const ICON = {
  freeze: 'M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5',
  grab: 'M6 3v9a6 6 0 0 0 12 0V3M6 7h4M14 7h4',
  power: 'M12 5.5a6.5 6.5 0 1 0 .01 0Z',
  invis: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM12 9a3 3 0 1 0 .01 0M4 4l16 16',
  radar: 'M12 10a2 2 0 1 0 .01 0M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7',
  shield: 'M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5Z',
  sweep: 'M12 2v4M12 18v4M2 12h4M18 12h4M12 7a5 5 0 1 0 .01 0',
  bell: 'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4ZM10 21h4'
};
const ICOL = { freeze: '#7fe3ff', grab: '#c79bff', power: '#ffd23f', invis: '#b8c2ea', radar: '#5dff9e', shield: '#ffb347', sweep: '#ff8bd1' };
const P2D = {}; for (const k in ICON) P2D[k] = new Path2D(ICON[k]);
const svg = (k, col) => `<svg viewBox="0 0 24 24" fill="${k === 'power' ? col : 'none'}" stroke="${col}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${ICON[k]}"/></svg>`;
const itemName = k => (E.games.pacman.items[k] || E.items[k] || {}).name || k;

/* ---------- 状态 ---------- */
const hot = window.claude && window.claude.hot;
let cfg = { gid: 'pacman', place: 0, off: { x: 0, y: 0 }, radius: 120, players: 8, minutes: 5, walkin: 45, mode: 'sim', myRole: 'rand', opts: {} };
const optsFor = gid => Object.assign({}, E.defaults(E.games[gid]), cfg.opts[gid] || {});
const maps = {};
const mapFor = i => maps[i] || (maps[i] = SA ? E.makeMap(1, 480, true) : E.makeMap(PLACES[i].seed, 480));
let gps = null;          // { lat, lng } 真实定位原点
const origin = () => ON.origin || (cfg.mode === 'gps' && gps ? gps : PLACES[cfg.place]);
const ON = { code: null, host: false, origin: null };   // 联机状态，详见下面的联机部分
/* 真实地图瓦片（独立版）：OpenStreetMap 标准底图，不需要 key，画完再压暗成夜色 */
const tiles = new Map(), tileStat = { ok: 0, bad: 0, warned: false };
function tileImg(z, x, y) {
  const k = z + '/' + x + '/' + y; let im = tiles.get(k);
  if (im) { tiles.delete(k); tiles.set(k, im); return im; }
  im = new Image(); im.onload = () => { im.ok = 1; tileStat.ok++; }; im.onerror = () => { im.bad = 1; tileStat.bad++; }; im.decoding = 'async';
  im.src = `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
  tiles.set(k, im); if (tiles.size > 400) tiles.delete(tiles.keys().next().value);
  return im;
}
function drawTiles(ctx, V, o) {
  const cl = Math.cos(o.lat * Math.PI / 180);
  const z = Math.max(3, Math.min(19, Math.round(Math.log2(156543.03 * cl * V.sc)) + ((window.devicePixelRatio || 1) > 1 ? 1 : 0))), n = 2 ** z;
  const lon2x = l => (l + 180) / 360 * n, lat2y = la => { const r = la * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n; };
  const x2lon = x => x / n * 360 - 180, y2lat = y => 180 / Math.PI * Math.atan(Math.sinh(Math.PI - 2 * Math.PI * y / n));
  const m2lat = y => o.lat + y / 111320, m2lng = x => o.lng + x / (111320 * cl), lat2m = la => (la - o.lat) * 111320, lng2m = l => (l - o.lng) * 111320 * cl;
  const wx0 = V.cx - V.w / 2 / V.sc, wx1 = V.cx + V.w / 2 / V.sc, wy0 = V.cy - V.h / 2 / V.sc, wy1 = V.cy + V.h / 2 / V.sc;
  const tx0 = Math.floor(lon2x(m2lng(wx0))), tx1 = Math.floor(lon2x(m2lng(wx1))), ty0 = Math.floor(lat2y(m2lat(wy1))), ty1 = Math.floor(lat2y(m2lat(wy0)));
  if ((tx1 - tx0 + 1) * (ty1 - ty0 + 1) <= 90) for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    const im = tileImg(z, ((tx % n) + n) % n, ty);
    if (!im.ok) continue;
    const x0 = V.x(lng2m(x2lon(tx))), x1 = V.x(lng2m(x2lon(tx + 1))), y0 = V.y(lat2m(y2lat(ty))), y1 = V.y(lat2m(y2lat(ty + 1)));
    ctx.drawImage(im, x0, y0, x1 - x0 + .6, y1 - y0 + .6);
  }
  // 压暗成和游戏一致的夜色：先乘一层蓝，再盖一层深色
  ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = '#5a6fd0'; ctx.fillRect(0, 0, V.w, V.h); ctx.restore();
  ctx.fillStyle = 'rgba(7,11,34,.55)'; ctx.fillRect(0, 0, V.w, V.h);
  if (!tileStat.warned && tileStat.bad >= 6 && tileStat.ok === 0) { tileStat.warned = true; toast('地图底图加载不出来，先用网格背景，不影响玩', 'bad'); }
  ctx.fillStyle = 'rgba(220,226,255,.8)'; ctx.font = '10px -apple-system,sans-serif'; ctx.textAlign = 'right';
  ctx.fillText('© OpenStreetMap 贡献者', V.w - 6, V.h - 5); ctx.textAlign = 'left';
}

/* ---------- 声音与震动 ---------- */
let AC = null;
const unlock = () => { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } } if (AC && AC.state === 'suspended') AC.resume(); };
addEventListener('pointerdown', unlock, { capture: true });
function tone(f, d, type, v, f2) {
  if (!AC) return;
  try {
    const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
    o.type = type || 'square'; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
    g.gain.setValueAtTime(v || .05, t); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + d + .02);
  } catch (e) { }
}
const SFX = {
  eat: () => tone(520, .07, 'square', .04, 760),
  pick: () => { tone(660, .08, 'triangle', .06); setTimeout(() => tone(990, .1, 'triangle', .06), 70); },
  freeze: () => tone(1800, .5, 'sine', .05, 300),
  caught: () => tone(400, .7, 'sawtooth', .06, 60),
  warn: () => tone(880, .06, 'square', .035),
  good: () => { tone(523, .1, 'square', .05); setTimeout(() => tone(659, .1, 'square', .05), 100); setTimeout(() => tone(784, .18, 'square', .05), 200); },
  push: () => { tone(1046, .09, 'sine', .06); setTimeout(() => tone(1318, .14, 'sine', .06), 110); }
};
const buzz = p => { if (!VS.vib) return; try { navigator.vibrate && navigator.vibrate(p); } catch (e) { } };

/* ---------- 语音播报和震动：戴耳机边跑边听，不用一直看屏幕。台词在 voice.js ---------- */
const VO = window.LBSVOICE || null;
const CANVIB = !!(navigator.vibrate && typeof navigator.vibrate === 'function');
const TTS = window.speechSynthesis && window.SpeechSynthesisUtterance ? window.speechSynthesis : null;
const VS = Object.assign({ voice: true, vib: true, every: 20, rate: 1.1 }, (() => { try { return JSON.parse(localStorage.getItem('lbs-voice') || '{}'); } catch (e) { return {}; } })());
const saveVS = () => { try { localStorage.setItem('lbs-voice', JSON.stringify(VS)); } catch (e) { } };
const SAY = { q: [], voice: null, primed: false, busy: false, busyAt: 0, last: {} };
function pickVoice() {
  if (!TTS) return;
  const vs = (TTS.getVoices && TTS.getVoices()) || [];
  SAY.voice = vs.find(v => /^zh[-_]CN/i.test(v.lang) && v.localService) || vs.find(v => /^zh[-_]CN/i.test(v.lang)) || vs.find(v => /^zh/i.test(v.lang) && !/HK|TW|yue/i.test(v.lang)) || vs.find(v => /^zh/i.test(v.lang)) || null;
}
if (TTS) { pickVoice(); try { if (TTS.addEventListener) TTS.addEventListener('voiceschanged', pickVoice); else TTS.onvoiceschanged = pickVoice; } catch (e) { } }
// iPhone 要在一次点按里先说过一句，之后才能自己开口：第一次点屏幕时悄悄说一个空格
function primeSpeech() {
  if (!TTS || SAY.primed) return; SAY.primed = true;
  try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; u.lang = 'zh-CN'; TTS.speak(u); } catch (e) { }
}
for (const k of ['pointerdown', 'touchend', 'click']) addEventListener(k, primeSpeech, { capture: true });
function pumpSay() {
  if (!TTS) return;
  if (SAY.busy && performance.now() - SAY.busyAt < 12000) return;   // 有的手机说完不报 onend，12 秒兜底
  const it = SAY.q.shift(); if (!it) { SAY.busy = false; return; }
  try {
    const u = new SpeechSynthesisUtterance(it.text);
    u.lang = SAY.voice ? SAY.voice.lang : 'zh-CN'; if (SAY.voice) u.voice = SAY.voice;
    u.rate = VS.rate || 1.1; u.volume = 1;
    const done = () => { if (SAY.cur !== u) return; SAY.cur = null; SAY.busy = false; setTimeout(pumpSay, 120); };
    u.onend = done; u.onerror = done;
    SAY.cur = u; SAY.curPri = it.pri; SAY.busy = true; SAY.busyAt = performance.now();
    TTS.speak(u);
  } catch (e) { SAY.busy = false; }
}
// pri 0 普通：队里只留最新一条普通播报 · 1 重要：排在普通前面 · 2 紧急：打断正在说的
function say(text, pri) {
  if (!VS.voice || !TTS || !text) return;
  pri = pri || 0;
  const now = performance.now(); if (SAY.last[text] && now - SAY.last[text] < 4000) return; SAY.last[text] = now;
  const it = { text, pri }; let cut = false;
  if (pri >= 2) {
    SAY.q = SAY.q.filter(x => x.pri >= 2); SAY.q.push(it);
    if (SAY.busy && SAY.cur && SAY.curPri !== 2) { cut = true; SAY.cur = null; SAY.busy = false; try { TTS.cancel(); } catch (e) { } }
  } else if (pri === 1) {
    const i = SAY.q.findIndex(x => x.pri < 1); if (i < 0) SAY.q.push(it); else SAY.q.splice(i, 0, it);
    if (SAY.q.length > 4) SAY.q = SAY.q.filter(x => x.pri > 0).slice(-4);
  } else { SAY.q = SAY.q.filter(x => x.pri > 0); SAY.q.push(it); }
  if (cut) setTimeout(pumpSay, 80); else pumpSay();   // Safari 刚 cancel 完马上说会被吞掉
}
function shutUp() { SAY.q = []; SAY.cur = null; SAY.busy = false; try { TTS && TTS.cancel(); } catch (e) { } }
// 震动；iPhone 的 Safari 不支持网页震动，对手靠近时改成两声低音
function haptic(kind) {
  if (!VS.vib || !kind || !VO) return;
  const pat = VO.HAPTIC[kind]; if (!pat) return;
  if (CANVIB) { try { navigator.vibrate(pat); } catch (e) { } return; }
  if (kind === 'danger') { tone(300, .16, 'square', .08); setTimeout(() => tone(300, .16, 'square', .08), 230); }
  else if (kind === 'hit') tone(180, .5, 'sawtooth', .07, 90);
  else if (kind === 'round') { tone(587, .09, 'triangle', .06); setTimeout(() => tone(880, .14, 'triangle', .06), 110); }
}
const VOX = { p: null, S: null, t: -1 };
const voHd = () => cfg.mode === 'gps' && gps ? (me.hdSrc ? me.hd : null) : (me.hd == null || isNaN(me.hd) ? null : me.hd);
function voOut(list) { for (const x of list) { if (x.hap) haptic(x.hap); if (x.text) say(x.text, x.pri); } }
function voReady() {
  if (!VO || !S || !me || (!VS.voice && !VS.vib)) return false;
  if (VOX.S !== S) { VOX.S = S; VOX.t = -1; VOX.p = VO.create(E, { every: VS.every }); shutUp(); }
  return true;
}
function voEv(ev) { if (voReady()) try { voOut(VOX.p.ev(ev, S, me)); } catch (e) { } }
function voTick() {
  if (!voReady()) return;
  const now = performance.now(); if (now - VOX.t < 250) return; VOX.t = now;
  try { voOut(VOX.p.tick(S, me, voHd())); } catch (e) { }
}
function voiceSheet() {
  const seg = (k, opts) => `<div class="seg" style="margin-top:6px">${opts.map(([v, n]) => `<button data-vs="${k}" data-v="${v}" class="${String(VS[k]) === String(v) ? 'on' : ''}">${n}</button>`).join('')}</div>`;
  sheet(`<h3>语音播报和震动</h3><p class="sub">戴上耳机，听方向和距离就能玩，不用一直盯着屏幕。方向按你面朝的方向说（左前方、右后方），还没拿到朝向时按东南西北说。</p>
    <div class="form">
    <div class="f"><label><span>语音播报</span><span></span></label>${TTS ? seg('voice', [[true, '开'], [false, '关']]) : '<small>这个浏览器不支持语音播报。</small>'}</div>
    <div class="f"><label><span>多久报一次方向</span><span></span></label>${seg('every', [[10, '10 秒'], [20, '20 秒'], [30, '30 秒'], [60, '60 秒']])}<small>对手靠近、被抓、拿到道具、比分和剩余时间会随时插播。</small></div>
    <div class="f"><label><span>语速</span><span></span></label>${seg('rate', [[0.9, '慢'], [1.1, '正常'], [1.35, '快']])}</div>
    <div class="f"><label><span>${CANVIB ? '震动' : '提示音（代替震动）'}</span><span></span></label>${seg('vib', [[true, '开'], [false, '关']])}<small>${CANVIB ? '对手靠近长震两下，被抓、被冻长震一下，拿到道具短震，开局和得分连震。' : '这台手机的浏览器不支持网页震动（iPhone 的 Safari 都不支持），对手靠近时改成两声低音。'}</small></div>
    </div>
    <p class="sub">手机锁屏后网页会暂停，播报也会停，所以游戏时屏幕要保持亮着（游戏会自动保持常亮），可以亮着屏放进口袋。听不到声音的话，先看看手机是不是静音了。</p>
    <div class="row"><button class="btn pri" id="vtest" style="flex:1">试听一下</button><button class="btn" data-close>好了</button></div>`);
}
function voiceBtn() { const b = $('#vob'); if (b) { b.textContent = VS.voice ? '🔊' : '🔇'; b.setAttribute('aria-label', VS.voice ? '语音播报已开' : '语音播报已关'); } }
voiceBtn();
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-vs]');
  if (b) {
    const k = b.dataset.vs, raw = b.dataset.v, v = raw === 'true' ? true : raw === 'false' ? false : +raw;
    VS[k] = v; saveVS(); voiceBtn();
    if (k === 'every' && VOX.p) VOX.p.setEvery(v);
    if (k === 'voice') { if (v) { primeSpeech(); say('语音播报已打开', 2); } else shutUp(); }
    if (k === 'vib' && v) haptic('item');
    if (k === 'rate') say('语速这样可以吗', 2);
    voiceSheet(); if (cur === 'create') renderCreate();
    return;
  }
  if (e.target.id === 'vtest') { primeSpeech(); const was = VS.voice; VS.voice = true; say('注意，鬼在你左后方 15 米', 2); VS.voice = was; haptic('danger'); }
  if (e.target.id === 'vob' || e.target.id === 'vosheet') voiceSheet();
});

/* ---------- 通用：提示、弹层、画布 ---------- */
function toast(msg, kind) {
  const t = document.createElement('div'); t.className = 'toast ' + (kind || ''); t.textContent = msg;
  const box = $('#toasts'); box.appendChild(t); while (box.children.length > 4) box.firstChild.remove();
  setTimeout(() => t.remove(), 2600);
}
function sheet(html) { $('#sheetc').innerHTML = html; $('#sheet').classList.add('on'); }
const closeSheet = () => $('#sheet').classList.remove('on');
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet' || e.target.closest('[data-close]')) closeSheet(); });
function fit(cv) {
  const r = cv.getBoundingClientRect(), d = Math.min(3, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const ctx = cv.getContext('2d'); ctx.setTransform(d, 0, 0, d, 0, 0);
  return { ctx, w: r.width, h: r.height };
}
function rulesSheet(gid) {
  const d = E.games[gid], ks = Object.keys((d.itemSpawn || {}).kinds || {});
  sheet(`<h3>${esc(d.name)}</h3><p class="sub">${esc(d.tagline)}</p><ul>${d.rules.map(r => `<li>${esc(r)}</li>`).join('')}</ul>
  <h4>道具</h4>${ks.map(k => { const it = E.itemDef({ def: d }, k); return `<div class="itemrow">${svg(k, ICOL[k])}<div><b>${esc(it.name)}</b>　${esc(it.desc)}</div></div>`; }).join('')}
  <button class="btn" data-close style="width:100%;margin-top:10px">知道了</button>`);
}

/* ---------- 地图绘制（街机霓虹风） ---------- */
function view(cx, cy, sc, w, h) { return { cx, cy, sc, w, h, x: x => w / 2 + (x - cx) * sc, y: y => h / 2 - (y - cy) * sc }; }
function drawMap(ctx, M, V, t) {
  ctx.fillStyle = '#070b22'; ctx.fillRect(0, 0, V.w, V.h);
  const wx0 = V.cx - V.w / 2 / V.sc - 20, wx1 = V.cx + V.w / 2 / V.sc + 20, wy0 = V.cy - V.h / 2 / V.sc - 20, wy1 = V.cy + V.h / 2 / V.sc + 20;
  if (M.blank) {   // 真实 GPS：独立版画真实地图，预览页只画雷达网格
    if (SA) drawTiles(ctx, V, origin());
    ctx.strokeStyle = SA ? 'rgba(58,99,255,.08)' : 'rgba(58,99,255,.18)'; ctx.lineWidth = 1; ctx.beginPath();
    const st = 20;
    for (let x = Math.floor(wx0 / st) * st; x < wx1; x += st) { ctx.moveTo(V.x(x), 0); ctx.lineTo(V.x(x), V.h); }
    for (let y = Math.floor(wy0 / st) * st; y < wy1; y += st) { ctx.moveTo(0, V.y(y)); ctx.lineTo(V.w, V.y(y)); }
    ctx.stroke(); return;
  }
  const H = M.half;
  ctx.fillStyle = '#0d1336';
  for (const r of M.xs) if (r.p + r.w > wx0 && r.p < wx1) ctx.fillRect(V.x(r.p), 0, r.w * V.sc, V.h);
  for (const r of M.ys) if (r.p + r.w > wy0 && r.p < wy1) ctx.fillRect(0, V.y(r.p + r.w), V.w, r.w * V.sc);
  for (const b of M.blocks) {
    if (b.x1 < wx0 || b.x0 > wx1 || b.y1 < wy0 || b.y0 > wy1) continue;
    ctx.fillStyle = b.kind === 'park' ? '#0b2a2c' : b.kind === 'plaza' ? '#121a45' : '#0a0f2c';
    ctx.fillRect(V.x(b.x0), V.y(b.y1), (b.x1 - b.x0) * V.sc, (b.y1 - b.y0) * V.sc);
  }
  if (V.sc > 1.2) {
    ctx.fillStyle = '#16564a'; ctx.beginPath();
    for (const tr of M.trees) if (tr.x > wx0 && tr.x < wx1 && tr.y > wy0 && tr.y < wy1) { ctx.moveTo(V.x(tr.x) + tr.r * V.sc, V.y(tr.y)); ctx.arc(V.x(tr.x), V.y(tr.y), tr.r * V.sc, 0, TAU); }
    ctx.fill();
  }
  // 道路中线
  if (V.sc > 2.2) {
    ctx.strokeStyle = 'rgba(255,210,63,.16)'; ctx.lineWidth = 1; ctx.setLineDash([6, 8]); ctx.beginPath();
    for (const r of M.xs) if (r.w > 10) { ctx.moveTo(V.x(r.p + r.w / 2), 0); ctx.lineTo(V.x(r.p + r.w / 2), V.h); }
    for (const r of M.ys) if (r.w > 10) { ctx.moveTo(0, V.y(r.p + r.w / 2)); ctx.lineTo(V.w, V.y(r.p + r.w / 2)); }
    ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.beginPath();
  for (const p of M.parts) {
    if (p.x1 < wx0 || p.x0 > wx1 || p.y1 < wy0 || p.y0 > wy1) continue;
    const rr = Math.min(3 * V.sc, 6), x = V.x(p.x0), y = V.y(p.y1), w = (p.x1 - p.x0) * V.sc, h = (p.y1 - p.y0) * V.sc;
    ctx.roundRect ? ctx.roundRect(x, y, w, h, rr) : ctx.rect(x, y, w, h);
  }
  ctx.fillStyle = '#111a52'; ctx.fill();
  ctx.strokeStyle = 'rgba(58,99,255,.28)'; ctx.lineWidth = Math.max(3, 1.6 * V.sc); ctx.stroke();
  ctx.strokeStyle = '#4a70ff'; ctx.lineWidth = Math.max(1, .45 * V.sc); ctx.stroke();
}
function drawZone(ctx, V, c, r, col, dim) {
  const x = V.x(c.x), y = V.y(c.y), R = r * V.sc;
  if (dim) { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, V.w, V.h); ctx.arc(x, y, R, 0, TAU); ctx.clip('evenodd'); ctx.fillStyle = 'rgba(3,5,18,.62)'; ctx.fillRect(0, 0, V.w, V.h); ctx.restore(); }
  ctx.strokeStyle = col || '#ffd23f'; ctx.lineWidth = 2.5; ctx.setLineDash([10, 7]);
  ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
}

/* ---------- 精灵 ---------- */
function pac(ctx, x, y, r, hd, t, col, alpha) {
  const m = .08 + .22 * Math.abs(Math.sin(t * 9)), a = -hd;
  ctx.globalAlpha = alpha == null ? 1 : alpha;
  ctx.fillStyle = col || '#ffd23f'; ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, r, a + m * Math.PI, a - m * Math.PI + TAU); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#0a0f2c'; ctx.beginPath(); ctx.arc(x + Math.cos(a - 1.2) * r * .45, y + Math.sin(a - 1.2) * r * .45, r * .13, 0, TAU); ctx.fill();
  ctx.globalAlpha = 1;
}
function ghost(ctx, x, y, r, col, hd, t, mode, alpha) {
  ctx.globalAlpha = alpha == null ? 1 : alpha;
  if (mode !== 'eyes') {
    ctx.fillStyle = mode === 'scared' ? (Math.sin(t * 12) > 0 ? '#2b44ff' : '#e8ecff') : col;
    ctx.beginPath(); ctx.arc(x, y - r * .1, r, Math.PI, 0);
    const b = y + r * .9, n = 4, wv = Math.sin(t * 10) * r * .12;
    ctx.lineTo(x + r, b);
    for (let i = 0; i < n; i++) { const x1 = x + r - (i + .5) * 2 * r / n, x2 = x + r - (i + 1) * 2 * r / n; ctx.quadraticCurveTo(x1, b - r * .35 + (i % 2 ? wv : -wv), x2, b); }
    ctx.closePath(); ctx.fill();
  }
  const ex = Math.cos(-hd) * r * .16, ey = Math.sin(-hd) * r * .16;
  for (const s of [-1, 1]) {
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(x + s * r * .38, y - r * .2, r * .26, r * .32, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#1b2a9e'; ctx.beginPath(); ctx.arc(x + s * r * .38 + ex, y - r * .2 + ey, r * .14, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function runner(ctx, x, y, r, col, hd) {   // 夺旗队员：带朝向的圆
  ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#0a0f2c'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(-hd) * r, y + Math.sin(-hd) * r); ctx.stroke();
}
function fruit(ctx, x, y, r, v, t) {
  const b = Math.sin(t * 3 + v) * r * .12;
  ctx.strokeStyle = '#5dff9e'; ctx.lineWidth = Math.max(1, r * .18); ctx.beginPath(); ctx.moveTo(x - r * .4, y - r * .1 + b); ctx.quadraticCurveTo(x, y - r * 1.3 + b, x + r * .5, y - r * 1 + b); ctx.stroke();
  ctx.fillStyle = ['#ff4d5e', '#ff6f91', '#ffb347', '#ff4d5e', '#ff8bd1'][v % 5];
  ctx.beginPath(); ctx.arc(x - r * .45, y + r * .2 + b, r * .55, 0, TAU); ctx.arc(x + r * .4, y + r * .35 + b, r * .55, 0, TAU); ctx.fill();
}
function itemTok(ctx, x, y, r, k, t) {
  const c = ICOL[k] || '#fff', pul = 1 + Math.sin(t * 4) * .06;
  ctx.fillStyle = 'rgba(10,15,44,.9)'; ctx.strokeStyle = c; ctx.lineWidth = 2;
  ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + Math.PI / 6; ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r * pul, y + Math.sin(a) * r * pul); } ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.save(); ctx.translate(x - r * .62, y - r * .62); ctx.scale(r * 1.24 / 24, r * 1.24 / 24);
  ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = c;
  if (k === 'power') { ctx.fillStyle = c; ctx.fill(P2D[k]); } else ctx.stroke(P2D[k]);
  ctx.restore();
}
function flagS(ctx, x, y, r, col, t) {
  ctx.strokeStyle = '#e8ecff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - r * 2.2); ctx.stroke();
  const w = Math.sin(t * 6) * r * .15;
  ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x, y - r * 2.2); ctx.quadraticCurveTo(x + r * .8, y - r * 2 + w, x + r * 1.5, y - r * 1.75); ctx.quadraticCurveTo(x + r * .8, y - r * 1.5 - w, x, y - r * 1.3); ctx.fill();
}
function trapS(ctx, x, y, r, col) {
  ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath();
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; ctx.moveTo(x + Math.cos(a) * r * .35, y + Math.sin(a) * r * .35); ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
  ctx.stroke(); ctx.beginPath(); ctx.arc(x, y, r * .35, 0, TAU); ctx.stroke();
}
function gameIcon(gid, size) {   // 商店卡片图标
  const c = document.createElement('canvas'), d = Math.min(3, devicePixelRatio || 1);
  c.width = c.height = size * d; c.className = 'gicon'; const ctx = c.getContext('2d'); ctx.scale(d, d);
  ctx.fillStyle = '#0a0f2c'; ctx.fillRect(0, 0, size, size);
  if (gid === 'pacman') { pac(ctx, size * .36, size * .5, size * .22, 0, .1); ghost(ctx, size * .74, size * .52, size * .16, '#ff4d5e', Math.PI, 0); }
  else if (gid === 'ctf') { flagS(ctx, size * .32, size * .8, size * .22, TEAM.red, 0); flagS(ctx, size * .62, size * .8, size * .22, TEAM.blue, 1); }
  else { ctx.strokeStyle = (E.upcoming.find(u => u.id === gid) || {}).color || '#888'; ctx.lineWidth = 3; ctx.setLineDash([4, 4]); ctx.strokeRect(size * .25, size * .25, size * .5, size * .5); }
  return c;
}

/* ---------- 商店 ---------- */
const NEARBY = [
  { gid: 'pacman', host: '阿杰', dist: 280, have: 5, need: 8, radius: 110, off: { x: 50, y: -30 }, place: 0, walkin: 60, minutes: 5, opts: { ghosts: 2 } },
  { gid: 'ctf', host: 'Momo', dist: 640, have: 6, need: 10, radius: 140, off: { x: -40, y: 60 }, place: 0, walkin: 75, minutes: 8, opts: {} }
];
function renderStore() {
  $('#here').textContent = PLACES[cfg.place].name;
  const nb = $('#nearby'); nb.innerHTML = '';
  NEARBY.forEach((n, i) => {
    const d = E.games[n.gid], c = document.createElement('div'); c.className = 'card';
    c.innerHTML = `<div class="ghead"></div><p>${esc(n.host)} 开的局 · 游戏区半径 ${n.radius} 米 · 时长 ${n.minutes} 分钟</p>
      <div class="meta"><span>距你 <b>${n.dist} 米</b></span><span>已有 <b>${n.have}/${n.need}</b> 人</span><span>入场时限 <b>${n.walkin} 秒</b></span></div>
      <div class="row"><button class="btn pri" data-join="${i}">加入</button><button class="btn" data-rules="${n.gid}">规则</button></div>`;
    const h = c.querySelector('.ghead'); h.appendChild(gameIcon(n.gid, 52)); h.insertAdjacentHTML('beforeend', `<div><h3>${esc(d.short)}</h3><span class="tag">${esc(PLACES[n.place].name)}</span></div>`);
    nb.appendChild(c);
  });
  const ix = LOG.idx(), lb = $('#logs');
  if (lb) { lb.parentElement.style.display = ix.length ? '' : 'none';
    lb.innerHTML = ix.map(x => `<button class="card" data-log="${esc(x.id)}"><div class="meta"><b>${esc(E.games[x.game] ? E.games[x.game].short : x.game)}</b><span>${esc(new Date(x.started).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }))}</span><span>${x.mode === 'gps' ? '真实 GPS' : '模拟'}</span><span>${x.n} 条</span></div><p>${esc(x.result || (x.over ? '已结束' : '没有正常结束'))}</p></button>`).join(''); }
  renderNetBand();
  const g = $('#games'); g.innerHTML = '';
  for (const id of ['pacman', 'ctf']) {
    const d = E.games[id], c = document.createElement('div'); c.className = 'card';
    c.innerHTML = `<div class="ghead"></div><p>${esc(d.tagline)}</p><div class="meta"><span>${d.minPlayers}–${d.maxPlayers} 人</span><span>道具 ${Object.keys(d.itemSpawn.kinds).length} 种</span></div>
      <div class="row"><button class="btn pri" data-open="${id}">开一局</button><button class="btn" data-rules="${id}">规则</button></div>`;
    const h = c.querySelector('.ghead'); h.appendChild(gameIcon(id, 52)); h.insertAdjacentHTML('beforeend', `<div><h3>${esc(d.name)}</h3><span class="tag">可以玩</span></div>`);
    g.appendChild(c);
  }
  for (const u of E.upcoming) {
    const c = document.createElement('div'); c.className = 'card dim';
    c.innerHTML = `<div class="ghead"></div><p>${esc(u.tagline)}</p><div class="meta"><span>用到：${esc(u.parts)}</span></div>`;
    const h = c.querySelector('.ghead'); h.appendChild(gameIcon(u.id, 52)); h.insertAdjacentHTML('beforeend', `<div><h3>${esc(u.name)}</h3><span class="tag">即将上线</span></div>`);
    g.appendChild(c);
  }
}
document.addEventListener('click', e => {
  const o = e.target.closest('[data-open]'); if (o) { cfg.gid = o.dataset.open; openCreate(); return; }
  const r = e.target.closest('[data-rules]'); if (r) { rulesSheet(r.dataset.rules); return; }
  const j = e.target.closest('[data-join]'); if (j) { closeSheet(); joinNearby(+j.dataset.join); return; }
  if (e.target.closest('[data-back]')) { stopLobby(); if (ON.code) netLeave(); show('store'); }
});
// 附近有人开局的推送（模拟）
let pushed = false;
function schedulePush() {
  if (pushed) return;
  setTimeout(() => {
    if (cur !== 'store' || pushed) return; pushed = true;
    const n = NEARBY[0];
    $('#push .pi').innerHTML = svg('bell', '#17120a');
    $('#pusht').textContent = '附近有人开了一局吃豆人';
    $('#pushb').textContent = `${n.host} 在 ${n.dist} 米外开局，还差 ${n.need - n.have} 人，点开加入`;
    $('#push').classList.add('on'); SFX.push(); buzz(60);
    setTimeout(() => $('#push').classList.remove('on'), 6500);
  }, 4500);
}
$('#push').addEventListener('click', () => { $('#push').classList.remove('on'); joinSheet(0); });
function joinSheet(i) {
  const n = NEARBY[i], d = E.games[n.gid];
  sheet(`<h3>${esc(d.name)}</h3><p class="sub">${esc(n.host)} 开的局 · 距你 ${n.dist} 米 · 已有 ${n.have}/${n.need} 人</p>
    <ul><li>游戏区半径 ${n.radius} 米，时长 ${n.minutes} 分钟。</li><li>加入后要在 ${n.walkin} 秒内走进游戏区（正式版一般给 5 到 10 分钟）。</li><li>${esc(d.rules[2])}</li></ul>
    <div class="row"><button class="btn pri" data-join="${i}" style="flex:1">加入</button><button class="btn" data-close>先不了</button></div>`);
}

/* ---------- 商店头图：AI 自己在街区里玩吃豆人 ---------- */
let demo = null;
function newDemo() {
  const seed = 1 + Math.floor(Math.random() * 1e6), players = [];
  for (let i = 0; i < 7; i++) players.push({ id: 'd' + i, name: NAMES[i], isBot: true, x: Math.cos(i) * 20, y: Math.sin(i) * 20 });
  const M = mapFor(cfg.place);
  demo = E.create('pacman', { seed, map: M, center: { x: 0, y: 0 }, radius: 75, players, walkin: 0, opts: { ghosts: 2, fruit: 26, time: 150 } });
  for (const p of demo.players) { const w = E.nearestWalkable(demo, p.x, p.y); p.x = w.x; p.y = w.y; }
  demo.ghostIdx = {};
}

/* ---------- 开局 ---------- */
let cmapV = null;
function openCreate() { show('create'); renderCreate(); }
function rangeF(id, label, v, min, max, step, unit, note) {
  return `<div class="f"><label for="${id}"><span>${esc(label)}</span><span id="${id}-v">${v}${unit ? ' ' + unit : ''}</span></label><input type="range" id="${id}" min="${min}" max="${max}" step="${step || 1}" value="${v}" data-unit="${unit || ''}">${note ? `<small>${esc(note)}</small>` : ''}</div>`;
}
function renderCreate() {
  const d = E.games[cfg.gid], o = optsFor(cfg.gid);
  cfg.players = Math.max(d.minPlayers, Math.min(12, cfg.players));
  $('#gseg').innerHTML = ['pacman', 'ctf'].map(id => `<button data-g="${id}" class="${id === cfg.gid ? 'on' : ''}">${esc(E.games[id].short)}</button>`).join('');
  $('#places').innerHTML = PLACES.map((p, i) => `<span class="chip ${i === cfg.place && cfg.mode === 'sim' ? 'on' : ''}" data-pl="${i}" role="button" tabindex="0">${esc(p.name)}</span>`).join('');
  const online = cfg.net === 'online';
  $('#go').textContent = online ? '创建联机房间' : '开局并通知附近玩家';
  $('#cform').innerHTML =
    `<div class="f"><label><span>玩法</span><span></span></label><div class="seg" id="nseg" style="margin-top:6px"><button data-n="solo" class="${online ? '' : 'on'}">单人（AI 陪玩）</button><button data-n="online" class="${online ? 'on' : ''}">真人联机</button></div><small>${online ? (SA ? (LBSNET.configured() ? '朋友用房间码或链接加入，房主的手机当裁判。人不够可以让 AI 补位。' : 'Firebase 还没配置，联机暂时用不了。') : '联机只在真机测试版里能用。') : '其他玩家由 AI 扮演。'}</small></div>` +
    `<div class="f"><label><span>定位方式</span><span></span></label><div class="seg" id="mseg" style="margin-top:6px"><button data-m="sim" class="${cfg.mode === 'sim' ? 'on' : ''}">${online ? '摇杆（桌面测试）' : '模拟（摇杆 + AI 玩家）'}</button><button data-m="gps" class="${cfg.mode === 'gps' ? 'on' : ''}">真实 GPS</button></div><small>${online ? '大家都选真实 GPS 才是实地玩；摇杆方便在电脑上开几个窗口测试。' : '真实 GPS 要你本人走动；其他玩家仍由 AI 扮演。'}</small></div>` +
    `<div class="f"><label><span>语音播报和震动</span><span>${VS.voice && TTS ? '语音开' : '语音关'} · ${VS.vib ? (CANVIB ? '震动开' : '提示音开') : (CANVIB ? '震动关' : '提示音关')}</span></label><button class="btn" id="vosheet" style="margin-top:6px;width:100%">设置 · 试听</button><small>戴耳机跑，耳机里报方向和距离，对手靠近时提醒，不用一直看屏幕。</small></div>` +
    rangeF('c-radius', '游戏区半径', cfg.radius, 50, 220, 10, '米', '拖动地图移动游戏区中心') +
    rangeF('c-players', online ? '人数上限' : '人数（含你）', cfg.players, d.minPlayers, 12, 1, '人', online ? '开始时人不够最少人数，会用 AI 补齐' : `正式版最多 ${d.maxPlayers} 人；原型里其余由 AI 扮演`) +
    (online ? `<div class="f"><label><span>AI 补位</span><span></span></label><div class="seg" id="fseg" style="margin-top:6px"><button data-fill="0" class="${cfg.fill ? '' : 'on'}">只要真人</button><button data-fill="1" class="${cfg.fill ? 'on' : ''}">补满到人数上限</button></div></div>` : '') +
    rangeF('c-minutes', '游戏时长', cfg.minutes, 2, 15, 1, '分钟') +
    rangeF('c-walkin', '入场时限', cfg.walkin, 20, 600, 5, '秒', '时限到还没走进游戏区的人只能观战') +
    (cfg.gid === 'pacman' && !online ? `<div class="f"><label><span>我的角色（试玩用）</span><span></span></label><div class="seg" id="rseg" style="margin-top:6px">${[['rand', '随机'], ['pac', '吃豆人'], ['ghost', '鬼']].map(([k, n]) => `<button data-r="${k}" class="${cfg.myRole === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>` : '');
  $('#rform').innerHTML = d.options.map(op => op.type === 'select'
    ? `<div class="f"><label for="o-${op.k}"><span>${esc(op.label)}</span><span></span></label><select id="o-${op.k}" data-k="${op.k}">${op.choices.map(([v, n]) => `<option value="${v}" ${o[op.k] === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>`
    : rangeF('o-' + op.k, op.label, o[op.k], op.min, op.max, op.step, op.unit).replace('<input', `<input data-k="${op.k}"`)).join('');
  drawCreate();
}
function drawCreate() {
  const cv = $('#cc'); if (!cv.offsetParent) return;
  const { ctx, w, h } = fit(cv), gp = cfg.mode === 'gps';
  const M = gp ? E.makeMap(1, 480, true) : mapFor(cfg.place);
  const sc = Math.min(w, h) / (cfg.radius * 2.5);
  const V = cmapV = view(cfg.off.x, cfg.off.y, sc, w, h);
  drawMap(ctx, M, V, 0);
  drawZone(ctx, V, cfg.off, cfg.radius, E.games[cfg.gid].color, true);
  if (cfg.gid === 'ctf') { ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.setLineDash([4, 6]); ctx.beginPath(); ctx.moveTo(V.x(cfg.off.x), V.y(cfg.off.y + cfg.radius)); ctx.lineTo(V.x(cfg.off.x), V.y(cfg.off.y - cfg.radius)); ctx.stroke(); ctx.setLineDash([]); }
  ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(w / 2, h / 2, 5, 0, TAU); ctx.fill();
  const P = gp && gps ? gps : PLACES[cfg.place];
  const lat = P.lat + cfg.off.y / 111320, lng = P.lng + cfg.off.x / (111320 * Math.cos(P.lat * Math.PI / 180));
  $('#cnote').textContent = (gp ? '以你当前位置为中心 · ' : '') + `${lat.toFixed(5)}, ${lng.toFixed(5)} · 半径 ${cfg.radius} 米 · 面积约 ${(Math.PI * cfg.radius * cfg.radius / 10000).toFixed(1)} 公顷` + (gp ? '' : ' · 示意街区');
}
$('#create').addEventListener('input', e => {
  const t = e.target; if (!t.matches('input[type=range],select')) return;
  const v = t.type === 'range' ? +t.value : t.value;
  if (t.type === 'range') $('#' + t.id + '-v').textContent = v + (t.dataset.unit ? ' ' + t.dataset.unit : '');
  if (t.dataset.k) { (cfg.opts[cfg.gid] = cfg.opts[cfg.gid] || {})[t.dataset.k] = v; }
  else cfg[t.id.slice(2)] = v;
  if (t.id === 'c-radius') drawCreate();
});
$('#create').addEventListener('click', e => {
  const g = e.target.closest('[data-g]'); if (g) { cfg.gid = g.dataset.g; renderCreate(); return; }
  const pl = e.target.closest('[data-pl]'); if (pl) { cfg.place = +pl.dataset.pl; cfg.off = { x: 0, y: 0 }; if (cfg.mode === 'gps') cfg.mode = 'sim'; renderCreate(); return; }
  const r = e.target.closest('[data-r]'); if (r) { cfg.myRole = r.dataset.r; renderCreate(); return; }
  const nb = e.target.closest('[data-n]'); if (nb) { cfg.net = nb.dataset.n; renderCreate(); return; }
  const fb = e.target.closest('[data-fill]'); if (fb) { cfg.fill = fb.dataset.fill === '1'; renderCreate(); return; }
  const m = e.target.closest('[data-m]');
  if (m) {
    if (m.dataset.m === 'sim') { cfg.mode = 'sim'; renderCreate(); return; }
    if (!navigator.geolocation) { toast('这个浏览器拿不到定位，先用模拟模式', 'bad'); return; }
    startCompass();
    toast('正在请求定位…');
    navigator.geolocation.getCurrentPosition(p => { gps = { lat: p.coords.latitude, lng: p.coords.longitude }; cfg.mode = 'gps'; cfg.off = { x: 0, y: 0 }; cfg.walkin = Math.max(cfg.walkin, 180); cfg.radius = Math.min(cfg.radius, 100); renderCreate(); toast(`已用你的位置做中心，定位精度约 ±${Math.round(p.coords.accuracy)} 米`, 'good'); },
      () => toast(SA ? '没拿到定位。请在 iPhone 的 设置 > 隐私与安全性 > 定位服务 里允许 Safari 使用定位，然后再试。' : '这个预览页面不允许读取定位，先用模拟模式。做成独立网页或 App 后就能用真实 GPS。', 'bad'), { enableHighAccuracy: true, timeout: 15000 });
  }
});
{ // 拖动地图移动游戏区中心
  const box = $('#cmap'); let drag = null;
  box.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, o: { ...cfg.off } }; box.setPointerCapture(e.pointerId); });
  box.addEventListener('pointermove', e => {
    if (!drag || !cmapV || cfg.mode === 'gps') return;
    const lim = 140;
    cfg.off.x = Math.max(-lim, Math.min(lim, drag.o.x - (e.clientX - drag.x) / cmapV.sc));
    cfg.off.y = Math.max(-lim, Math.min(lim, drag.o.y + (e.clientY - drag.y) / cmapV.sc));
    drawCreate();
  });
  box.addEventListener('pointerup', () => drag = null); box.addEventListener('pointercancel', () => drag = null);
}
$('#go').addEventListener('click', () => { if (cfg.net === 'online') { if (cfg.mode === 'gps') startCompass(); netCreateRoom(); } else startLobby({ host: true }); });

/* ---------- 等人加入（模拟推送与加入） ---------- */
let lob = null;
function startLobby(o) {
  const d = E.games[cfg.gid], names = NAMES.slice().sort(() => Math.random() - .5);
  lob = { host: o.host, hostName: o.hostName, need: cfg.players, list: [], names, t0: performance.now(), timer: null, notified: 24 + Math.floor(Math.random() * 30), auto: o.host ? null : performance.now() + 14000 };
  const me = { id: 'me', name: '你', isMe: true, col: '#ffd23f' };
  if (!o.host) lob.list.push(mkBot(o.hostName, true));
  for (let i = 1; i < (o.have || 1); i++) lob.list.push(mkBot());
  lob.list.push(me);
  show('lobby');
  $('#ltitle').textContent = (o.host ? '等人加入 · ' : '已加入 · ') + d.short;
  $('#lmeta').textContent = `半径 ${cfg.radius} 米 · ${cfg.minutes} 分钟`;
  $('#lnote').innerHTML = o.host
    ? `已推送给附近 1 公里内的 <b>${lob.notified}</b> 位玩家（模拟）。加入的人要在 <b>${cfg.walkin} 秒</b>内走进游戏区。`
    : `你加入了 ${esc(o.hostName)} 开的局。房主开始后，你要在 <b>${cfg.walkin} 秒</b>内走进游戏区。`;
  renderLobby(); lobbyTick();
}
function mkBot(name, host) {
  const n = name || lob.names.find(x => !lob.list.some(p => p.name === x)) || ('玩家' + lob.list.length);
  const a = Math.random() * TAU, dd = cfg.radius + 15 + Math.random() * 45;
  return { id: 'b' + lob.list.length + n, name: n, isBot: true, host, a, dd, col: AVC[lob.list.length % AVC.length] };
}
function renderLobby() {
  const d = E.games[cfg.gid], n = lob.list.length;
  $('#lcount').textContent = `${n}/${lob.need} 人`;
  $('#lprog').style.width = (n / lob.need * 100) + '%';
  $('#plist').innerHTML = lob.list.map(p => `<div class="pl"><span class="av" style="background:${p.col}">${esc(p.name.slice(0, 1))}</span><span>${esc(p.name)}${p.host ? ' <span class="tag">房主</span>' : ''}${p.isMe && lob.host ? ' <span class="tag">房主</span>' : ''}</span><small>${p.isMe ? (cfg.mode === 'gps' ? '你的位置' : '圈外约 40 米') : '距离 ' + Math.round(p.dd) + ' 米'}</small></div>`).join('');
  const b = $('#lgo');
  if (lob.host) { b.disabled = n < d.minPlayers; b.textContent = n >= lob.need ? '人齐了，开始入场' : n < d.minPlayers ? `至少 ${d.minPlayers} 人才能开始` : '人够了，开始入场'; }
  else { b.disabled = true; b.textContent = n >= lob.need ? '人齐了，马上开始' : '等房主开始…'; }
}
function lobbyTick() {
  clearTimeout(lob.timer);
  const n = lob.list.length;
  if (n < lob.need) {
    lob.timer = setTimeout(() => {
      if (cur !== 'lobby') return;
      const b = mkBot(); lob.list.splice(lob.list.length - 0, 0, b);
      toast(`${b.name} 加入了，距离 ${Math.round(b.dd)} 米`); SFX.pick(); renderLobby(); lobbyTick();
    }, 700 + Math.random() * 1200);
  } else if (!lob.host) lob.timer = setTimeout(() => cur === 'lobby' && launch(), 1500);
  if (!lob.host && lob.auto) setTimeout(() => cur === 'lobby' && lob && lob.list.length >= E.games[cfg.gid].minPlayers && launch(), Math.max(0, lob.auto - performance.now()));
}
function stopLobby() { if (lob) clearTimeout(lob.timer); }
$('#lgo').addEventListener('click', () => { if (cfg.mode === 'gps') startCompass(); if (ON.code) { if (ON.host) netStartGame(); return; } launch(); });
function joinNearby(i) {
  const n = NEARBY[i];
  Object.assign(cfg, { gid: n.gid, place: n.place, off: { ...n.off }, radius: n.radius, players: n.need, walkin: n.walkin, minutes: n.minutes, mode: 'sim', myRole: 'rand' });
  cfg.opts[n.gid] = Object.assign({}, cfg.opts[n.gid], n.opts);
  startLobby({ host: false, hostName: n.host, have: n.have });
}

/* ---------- 真实马路禁区（独立版）：开局从 OpenStreetMap 读取车行道，物品不刷在路上 ---------- */
const ROAD_HALF = { motorway: 10, trunk: 9, primary: 8, secondary: 7, tertiary: 6, unclassified: 4.5, residential: 4.5, living_street: 3.5, service: 3,
  motorway_link: 5, trunk_link: 5, primary_link: 5, secondary_link: 5, tertiary_link: 5 };
const ROAD_MARGIN = 5;   // 额外留出的 GPS 误差
function roadMask(M, segs) {
  const n = M.n, mask = new Uint8Array(n * n);
  for (const [x1, y1, x2, y2, b] of segs) {
    const i0 = Math.max(0, M.ci(Math.min(x1, x2) - b)), i1 = Math.min(n - 1, M.ci(Math.max(x1, x2) + b));
    const j0 = Math.max(0, M.ci(Math.min(y1, y2) - b)), j1 = Math.min(n - 1, M.ci(Math.max(y1, y2) + b));
    const dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy || 1;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const cx = M.cc(i), cy = M.cc(j); let t = ((cx - x1) * dx + (cy - y1) * dy) / L; t = t < 0 ? 0 : t > 1 ? 1 : t;
      if (hyp(cx - x1 - t * dx, cy - y1 - t * dy) <= b) mask[j * n + i] = 1;
    }
  }
  return mask;
}
function applyRoads(Sx, ways, o) {
  const cl = Math.cos(o.lat * Math.PI / 180), segs = [];
  for (const w of ways) {
    const b = (ROAD_HALF[w.tags && w.tags.highway] || 4) + ROAD_MARGIN, g = w.geometry || [];
    for (let i = 1; i < g.length; i++) segs.push([(g[i - 1].lon - o.lng) * 111320 * cl, (g[i - 1].lat - o.lat) * 111320, (g[i].lon - o.lng) * 111320 * cl, (g[i].lat - o.lat) * 111320, b]);
  }
  const M = Sx.map, mask = roadMask(M, segs);
  M.roads = segs; M.roadMaskArr = mask;
  M.spawnOk = (x, y) => { const i = M.ci(x), j = M.ci(y); return i < 0 || j < 0 || i >= M.n || j >= M.n || !mask[j * M.n + i]; };
  let inC = 0, blk = 0; const R = Sx.radius, c = Sx.center;
  for (let j = 0; j < M.n; j++) for (let i = 0; i < M.n; i++) if (hyp(M.cc(i) - c.x, M.cc(j) - c.y) <= R) { inC++; if (mask[j * M.n + i]) blk++; }
  return { ways: ways.length, segs: segs.length, share: inC ? blk / inC : 0 };
}
async function loadRoads(Sx) {
  const o = origin(), cl = Math.cos(o.lat * Math.PI / 180);
  const lat = o.lat + Sx.center.y / 111320, lng = o.lng + Sx.center.x / (111320 * cl), r = Math.round(Sx.radius + 40);
  const q = `[out:json][timeout:20];way["highway"~"^(${Object.keys(ROAD_HALF).join('|')})$"]["area"!="yes"](around:${r},${lat.toFixed(6)},${lng.toFixed(6)});out geom;`;
  const hosts = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
  Sx.roadState = 'loading';
  for (const h of hosts) {
    try {
      const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 15000);
      const res = await fetch(h, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctl.signal });
      clearTimeout(tm); if (!res.ok) throw new Error('HTTP ' + res.status);
      const js = await res.json(); if (S !== Sx) return;
      const info = applyRoads(Sx, (js.elements || []).filter(e => e.type === 'way'), o);
      const moved = E.relocateBlocked(Sx);
      Sx.roadState = 'ok';
      LOG.add('roads', { ok: true, host: h.split('/')[2], ways: info.ways, segs: info.segs, blockedShare: +info.share.toFixed(3), moved, margin: ROAD_MARGIN });
      toast(info.ways ? `已避开附近 ${info.ways} 段马路，物品不会刷在路上` : '游戏区里没找到车行道', 'good');
      if (info.share > .6) toast('游戏区大半是马路，物品可能挤在少数地方，换个开阔点的位置更好');
      return;
    } catch (e) { LOG.add('roads', { ok: false, host: h.split('/')[2], err: String(e && e.message || e).slice(0, 80) }); }
  }
  if (S === Sx) { Sx.roadState = 'fail'; toast('没拿到马路数据，这局物品可能刷在路上，注意安全', 'bad'); }
}

/* ---------- 方向：指南针优先，走路方向兜底 ---------- */
const CMP = { h: null, t: 0, on: false, asked: false };
function onOri(e) {
  let h = null;
  if (e.webkitCompassHeading != null && !isNaN(e.webkitCompassHeading)) h = e.webkitCompassHeading;
  else if (e.absolute && e.alpha != null) h = (360 - e.alpha) % 360;
  if (h != null) { const so = (screen.orientation && screen.orientation.angle) || window.orientation || 0; CMP.h = (h + so + 360) % 360; CMP.t = performance.now(); }
}
function startCompass() {   // 必须在点击里调用（iPhone 要用户授权）
  if (CMP.on || CMP.asked) return; CMP.asked = true;
  const go = () => { CMP.on = true; addEventListener('deviceorientationabsolute', onOri); addEventListener('deviceorientation', onOri); };
  try {
    if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function')
      DeviceOrientationEvent.requestPermission().then(r => { if (r === 'granted') go(); else toast('没开方向权限，箭头会按你走路的方向显示'); }).catch(() => { });
    else go();
  } catch (e) { }
}
const deg2hd = d => (90 - d) * Math.PI / 180;   // 罗盘角（北=0，顺时针）→ 地图角（东=0，逆时针）

/* ---------- 测试日志：只存在本机，手动导出 ---------- */
const LOG = {
  cur: null, last: 0, snapT: 0, holds: {}, frozenOff: false, inside: null,
  idx() { try { return JSON.parse(localStorage.getItem('lbs-log-index') || '[]'); } catch (e) { return []; } },
  setIdx(a) { try { localStorage.setItem('lbs-log-index', JSON.stringify(a)); } catch (e) { } },
  start(S, extra) {
    const o = origin(), lat0 = o.lat, lng0 = o.lng, cl = Math.cos(lat0 * Math.PI / 180);
    const id = 'g' + new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14) + Math.random().toString(36).slice(2, 5);
    this.cur = { v: 1, id, started: new Date().toISOString(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone, game: S.gid, mode: cfg.mode,
      origin: { lat: lat0, lng: lng0 }, center: { x: S.center.x, y: S.center.y, lat: lat0 + S.center.y / 111320, lng: lng0 + S.center.x / (111320 * cl) },
      radius: S.radius, walkin: S.walkin, tol: S.tol, opts: S.opts,
      players: S.players.map(p => ({ id: p.id, name: p.isMe ? '我' : p.name, bot: !!p.isBot })),
      device: { ua: navigator.userAgent, w: screen.width, h: screen.height, dpr: devicePixelRatio, lang: navigator.language },
      rows: [], end: null };
    Object.assign(this.cur, extra || {});
    this.holds = {}; this.frozenOff = false; this.inside = null; this.snapT = 0;
    const ix = this.idx().filter(x => x.id !== id); ix.unshift({ id, started: this.cur.started, game: S.gid, mode: cfg.mode, n: 0 });
    while (ix.length > 15) { const old = ix.pop(); try { localStorage.removeItem('lbs-log-' + old.id); } catch (e) { } }
    this.setIdx(ix); this.save(true);
  },
  add(k, d) {
    if (!this.cur) return;
    const r = Object.assign({ t: S ? +S.t.toFixed(2) : 0, w: Date.now(), k }, d);
    this.cur.rows.push(r); this.save();
  },
  save(force) {
    if (!this.cur) return;
    const now = Date.now(); if (!force && now - this.last < 3000) return; this.last = now;
    const txt = JSON.stringify(this.cur);
    for (let i = 0; i < 6; i++) {
      try { localStorage.setItem('lbs-log-' + this.cur.id, txt); break; }
      catch (e) { const ix = this.idx(); const old = ix.length > 1 ? ix.pop() : null; if (!old || old.id === this.cur.id) break; try { localStorage.removeItem('lbs-log-' + old.id); } catch (e2) { } this.setIdx(ix); }
    }
    const ix = this.idx(), it = ix.find(x => x.id === this.cur.id);
    if (it) { it.n = this.cur.rows.length; it.over = !!this.cur.end; it.result = this.cur.end ? this.cur.end.reason : ''; this.setIdx(ix); }
  },
  finish(S) {
    if (!this.cur) return;
    this.cur.end = { at: new Date().toISOString(), winner: S.winner, reason: S.reason, dur: +S.t.toFixed(1),
      stats: S.players.map(p => ({ id: p.id, role: p.role, out: p.out, dead: p.dead, stats: p.stats })) };
    this.save(true);
  },
  load(id) { try { return JSON.parse(localStorage.getItem('lbs-log-' + id)); } catch (e) { return null; } },
  // 每帧调用：抓捕计时开始/中断、冷冻离位、进出游戏区、每 2 秒全员快照
  tick(S, me) {
    if (!this.cur) return;
    const live = {};
    for (const k in S.holds) {
      const h = S.holds[k]; live[k] = 1;
      if (!this.holds[k]) { const a = E.P(S, h.a), b = E.P(S, h.b); this.add('holdStart', { rule: h.rule, a: h.a, b: h.b, d: +E.dist(a, b).toFixed(2), need: h.need }); }
      this.holds[k] = h.t;
    }
    for (const k in this.holds) if (!live[k]) { const [rule, a, b] = k.split(':'); this.add('holdEnd', { rule, a, b, held: +this.holds[k].toFixed(2) }); delete this.holds[k]; }
    const f = me.st.frozen;
    if (f && E.ok(me)) {
      const d = hyp(me.x - f.ax, me.y - f.ay), off = d > S.tol;
      if (off !== this.frozenOff) { this.frozenOff = off; this.add(off ? 'frozenOff' : 'frozenBack', { d: +d.toFixed(2), mv: +f.mv.toFixed(2) }); }
    } else this.frozenOff = false;
    if (me.inside !== this.inside) { this.inside = me.inside; this.add(me.inside ? 'zoneIn' : 'zoneOut', { dc: +(hyp(me.x - S.center.x, me.y - S.center.y) - S.radius).toFixed(1) }); }
    if (S.t - this.snapT >= 2) {
      this.snapT = S.t;
      this.add('snap', { ph: S.phase, myHd: me.hdSrc ? Math.round(((90 - me.hd * 180 / Math.PI) % 360 + 360) % 360) : null, hdSrc: me.hdSrc || null, ps: S.players.filter(p => !p.out).map(p => [p.id, +p.x.toFixed(1), +p.y.toFixed(1), (p.dead ? 'D' : '') + (p.down ? 'R' : '') + (p.st.frozen ? 'F' : '') + (p.st.shield ? 'S' : '') + (p.st.power ? 'P' : '') + (p.st.invis ? 'I' : '')]) });
    }
  }
};
function logCsv(L) {
  const cols = ['lat', 'lng', 'acc', 'spd', 'spdC', 'spdS', 'hd', 'crs', 'cmp', 'alt', 'x', 'y'];
  const head = 'k,t,wall_iso,lat,lng,acc_m,speed_raw_mps,speed_calc_mps,speed_smooth_mps,heading_gps_deg,course_calc_deg,compass_deg,alt_m,x_m,y_m,info';
  const rows = L.rows.map(r => {
    const info = Object.assign({}, r); for (const k of ['k', 't', 'w', ...cols]) delete info[k];
    const j = JSON.stringify(info); return [r.k, r.t, new Date(r.w).toISOString(), ...cols.map(c => r[c] ?? ''), j === '{}' ? '' : '"' + j.replace(/"/g, '""') + '"'].join(',');
  });
  return head + '\n' + rows.join('\n');
}
async function exportLog(id, kind) {
  const L = id ? LOG.load(id) : LOG.cur; if (!L) { toast('找不到这局的日志', 'bad'); return; }
  const base = `走出去-${L.game}-${L.started.slice(0, 16).replace(/[-:T]/g, '')}`;
  const txt = kind === 'csv' ? logCsv(L) : JSON.stringify(L, null, 1);
  const name = base + (kind === 'csv' ? '.csv' : '.json'), type = kind === 'csv' ? 'text/csv' : 'application/json';
  if (kind === 'copy') { try { await navigator.clipboard.writeText(JSON.stringify(L)); toast('已复制日志，可以粘贴给我', 'good'); } catch (e) { toast('复制失败，用「分享」试试', 'bad'); } return; }
  try {
    const file = new File([txt], name, { type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); toast('已下载 ' + name, 'good'); }
  catch (e) { toast('这个浏览器不能导出文件，用「复制」试试', 'bad'); }
}
function logSheet(id) {
  const L = LOG.load(id); if (!L) { toast('找不到这局的日志', 'bad'); return; }
  const gps = L.rows.filter(r => r.k === 'gps'), accs = gps.map(r => r.acc).filter(x => x != null).sort((a, b) => a - b);
  const med = accs.length ? accs[Math.floor(accs.length / 2)] : null;
  sheet(`<h3>测试日志</h3><p class="sub">${esc(E.games[L.game] ? E.games[L.game].short : L.game)} · ${esc(new Date(L.started).toLocaleString('zh-CN'))} · ${L.mode === 'gps' ? '真实 GPS' : '模拟'}</p>
    <ul><li>记录 ${L.rows.length} 条，其中 GPS 定位 ${gps.length} 次${med != null ? `，精度中位数 ±${Math.round(med)} 米` : ''}。</li><li>${L.end ? '结果：' + esc(L.end.reason) + `，用时 ${Math.round(L.end.dur)} 秒` : '这局没有正常结束'}。</li><li>日志只存在这台手机里，不会自动上传。导出后可以直接发给我分析。</li></ul>
    <div class="row" style="margin:8px 0"><button class="btn pri" data-exp="${esc(id)}" data-kind="json" style="flex:1">分享 / 导出 JSON</button><button class="btn" data-exp="${esc(id)}" data-kind="csv">CSV</button><button class="btn" data-exp="${esc(id)}" data-kind="copy">复制</button></div>
    <div class="row"><button class="btn red" data-dellog="${esc(id)}">删除这条</button><button class="btn" data-close style="margin-left:auto">关闭</button></div>`);
}
document.addEventListener('click', e => {
  const x = e.target.closest('[data-exp]'); if (x) { exportLog(x.dataset.exp, x.dataset.kind); return; }
  const l = e.target.closest('[data-log]'); if (l) { logSheet(l.dataset.log); return; }
  const dl = e.target.closest('[data-dellog]');
  if (dl) { const id = dl.dataset.dellog; try { localStorage.removeItem('lbs-log-' + id); } catch (e2) { } LOG.setIdx(LOG.idx().filter(i => i.id !== id)); closeSheet(); renderStore(); toast('已删除'); }
});

/* ---------- 真人联机（Firebase）：房间、位置同步、房主手机当裁判 ---------- */
// 数据结构：rooms/{码}/meta · members/{uid} · pos/{uid} · inputs/{uid}/{id} · state（房主写的快照）；lobby/{geohash5}/{码} 供「附近的房间」
const NS = { subs: [], meta: null, members: {}, pos: {}, seq: 0, recent: [], lastSeq: 0, lastBc: 0, lastPub: 0, lastSnapAt: 0, inq: [], nearby: {}, seenRooms: {}, myStart: null, lobbyWatch: null, gpsLL: null, seed: null, nearSubs: [], cell: null };
const NETM = () => LBSNET;
const toXY = (lat, lng) => { const o = origin(); return { x: (lng - o.lng) * 111320 * Math.cos(o.lat * Math.PI / 180), y: (lat - o.lat) * 111320 }; };
const toLL = (x, y) => { const o = origin(); return { lat: +(o.lat + y / 111320).toFixed(7), lng: +(o.lng + x / (111320 * Math.cos(o.lat * Math.PI / 180))).toFixed(7) }; };
const rp = s => 'rooms/' + ON.code + (s ? '/' + s : '');
const myName = () => { try { return localStorage.getItem('lbs-name') || ''; } catch (e) { return ''; } };
const r1 = v => Math.round(v * 10) / 10;
function unsubAll() { for (const f of NS.subs) try { f(); } catch (e) { } NS.subs = []; }
async function netEnsure() {
  if (!SA) { toast('联机只在真机测试版里能用', 'bad'); return false; }
  if (!LBSNET.configured()) { toast('Firebase 还没配置，联机暂时用不了', 'bad'); return false; }
  try { await LBSNET.init(); return true; }
  catch (e) { toast('连不上 Firebase：' + String(e && e.message || e).slice(0, 60), 'bad'); return false; }
}
function renderNetBand() {
  const b = $('#netband'); if (!b) return;
  b.style.display = SA ? '' : 'none'; if (!SA) return;
  $('#netsub').textContent = LBSNET.configured()
    ? '和朋友真的在街上玩：输入房间码，或者点开朋友发的链接。点「找附近的房间」会读取你的位置，看看附近有没有人开局。'
    : 'Firebase 还没配置，联机暂时用不了。配置好后这里就能输入房间码加入。';
  renderNetRooms();
}
function renderNetRooms() {
  const box = $('#netrooms'); if (!box) return;
  const now = Date.now(), list = [];
  for (const c in NS.nearby) for (const code in (NS.nearby[c] || {})) { const r = NS.nearby[c][code]; if (r && now - r.created < 30 * 60000) list.push(Object.assign({ code }, r)); }
  const here = NS.gpsLL;
  box.innerHTML = list.map(r => `<div class="card"><div class="ghead"><div><h3>${esc((E.games[r.gid] || {}).short || r.gid)} · ${esc(r.code)}</h3><span class="tag">${esc(r.name || '有人')} 开的局</span></div></div>
    <div class="meta"><span>已有 <b>${+r.n || 1} 人</b></span>${here ? `<span>距你约 <b>${Math.round(hyp((r.lng - here.lng) * 111320 * Math.cos(here.lat * Math.PI / 180), (r.lat - here.lat) * 111320) / 50) * 50} 米</b></span>` : ''}</div>
    <div class="row"><button class="btn pri" data-netjoin="${esc(r.code)}">加入</button></div></div>`).join('');
}
async function findNearby() {
  if (!await netEnsure()) return;
  navigator.geolocation.getCurrentPosition(p => {
    NS.gpsLL = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy };
    for (const f of NS.nearSubs) f(); NS.nearSubs = [];
    const cells = LBSNET.cellsAround(NS.gpsLL.lat, NS.gpsLL.lng);
    let first = true;
    for (const c of cells) NS.nearSubs.push(LBSNET.a.on('lobby/' + c, v => {
      NS.nearby[c] = v || {};
      for (const code in NS.nearby[c]) {
        const r = NS.nearby[c][code];
        if (!NS.seenRooms[code] && r && r.host !== LBSNET.uid && Date.now() - r.created < 30 * 60000 && !first) {
          $('#push .pi').innerHTML = svg('bell', '#17120a'); $('#pusht').textContent = `附近有人开了一局${(E.games[r.gid] || {}).short || ''}`;
          $('#pushb').textContent = `${r.name || '有人'} 开的局，房间码 ${code}，点开加入`; $('#push').dataset.code = code;
          $('#push').classList.add('on'); SFX.push(); buzz(60); setTimeout(() => $('#push').classList.remove('on'), 7000);
        }
        NS.seenRooms[code] = 1;
      }
      setTimeout(() => { first = false; }, 1500);
      if (cur === 'store') renderNetRooms();
    }));
    toast('正在看附近的房间，有人开局会提示你', 'good');
  }, () => toast('拿不到你的位置，可以直接输入房间码加入', 'bad'), { enableHighAccuracy: false, timeout: 10000 });
}
function netJoinPrompt(code) {
  sheet(`<h3>加入房间 ${esc(code)}</h3><p class="sub">起个名字，选好定位方式。</p>
    <input id="nick" maxlength="12" value="${esc(myName())}" placeholder="你的名字" style="width:100%;min-height:48px;font-size:17px;border-radius:12px;border:1px solid var(--line);background:var(--bg2);color:var(--ink);padding:0 12px;margin-bottom:10px">
    <div class="seg" style="margin-bottom:12px"><button data-jm="gps" class="on">真实 GPS（实地玩）</button><button data-jm="sim">摇杆（桌面测试）</button></div>
    <div class="row"><button class="btn pri" id="dojoin" data-code="${esc(code)}" style="flex:1">加入</button><button class="btn" data-close>取消</button></div>`);
}
function namePrompt(then) {
  if (myName()) { then(); return; }
  sheet(`<h3>起个名字</h3><p class="sub">房间里的人会看到这个名字。</p><input id="nick" maxlength="12" placeholder="你的名字" style="width:100%;min-height:48px;font-size:17px;border-radius:12px;border:1px solid var(--line);background:var(--bg2);color:var(--ink);padding:0 12px;margin-bottom:10px"><button class="btn pri" id="nickok" style="width:100%">好了</button>`);
  NS.afterName = then;
}
function saveNick() { const v = ($('#nick') && $('#nick').value || '').trim().slice(0, 12); if (!v) { toast('先起个名字', 'bad'); return false; } try { localStorage.setItem('lbs-name', v); } catch (e) { } return true; }
document.addEventListener('click', e => {
  const jm = e.target.closest('[data-jm]'); if (jm) { $$('[data-jm]').forEach(b => b.classList.toggle('on', b === jm)); return; }
  if (e.target.id === 'nickok') { if (saveNick()) { closeSheet(); const f = NS.afterName; NS.afterName = null; f && f(); } return; }
  if (e.target.id === 'dojoin') {
    if (!saveNick()) return;
    const m = ($$('[data-jm]').find(b => b.classList.contains('on')) || {}).dataset; cfg.mode = m && m.jm === 'sim' ? 'sim' : 'gps';
    if (cfg.mode === 'gps') startCompass();
    const code = e.target.dataset.code; closeSheet(); netJoin(code); return;
  }
  const nj = e.target.closest('[data-netjoin]'); if (nj) { netJoinPrompt(nj.dataset.netjoin); return; }
  if (e.target.id === 'joinbtn') { const c = ($('#joincode').value || '').trim().toUpperCase(); if (!/^[A-Z0-9]{4}$/.test(c)) { toast('房间码是 4 位字母或数字', 'bad'); return; } netJoinPrompt(c); return; }
  if (e.target.id === 'findnear') { findNearby(); return; }
  if (e.target.id === 'copylink') { const u = netLink(); (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => toast('链接已复制，发给朋友就能加入', 'good')).catch(() => toast('复制失败，把房间码告诉朋友也行')); return; }
  if (e.target.id === 'sharelink') { const u = netLink(); if (navigator.share) navigator.share({ title: '来走出去玩一局', text: `房间码 ${ON.code}`, url: u }).catch(() => { }); else toast('这个浏览器不能直接分享，点「复制链接」'); return; }
});
$('#push').addEventListener('click', e => { const c = $('#push').dataset.code; if (c) { e.stopImmediatePropagation(); $('#push').classList.remove('on'); delete $('#push').dataset.code; netJoinPrompt(c); } }, true);
const netLink = () => location.origin + location.pathname + '#room=' + ON.code;

async function netCreateRoom() {
  if (!await netEnsure()) return;
  namePrompt(async () => {
    const o = PLACES[cfg.place], base = cfg.mode === 'gps' && gps ? gps : o, cl = Math.cos(base.lat * Math.PI / 180);
    const center = { lat: +(base.lat + cfg.off.y / 111320).toFixed(7), lng: +(base.lng + cfg.off.x / (111320 * cl)).toFixed(7) };
    let code = null;
    for (let i = 0; i < 6 && !code; i++) { const c = LBSNET.newCode(); if (!await LBSNET.a.get('rooms/' + c + '/meta')) code = c; }
    if (!code) { toast('没能创建房间，再试一次', 'bad'); return; }
    ON.code = code; ON.host = true; ON.origin = center;
    const metaCfg = { radius: cfg.radius, minutes: cfg.minutes, walkin: cfg.walkin, players: cfg.players, fill: !!cfg.fill, opts: optsFor(cfg.gid), hostName: myName() };
    try {
      await LBSNET.a.set(rp('meta'), { host: LBSNET.uid, gid: cfg.gid, phase: 'lobby', created: Date.now(), center, cfg: metaCfg });
      await LBSNET.a.set(rp('members/' + LBSNET.uid), { name: myName(), joined: Date.now(), mode: cfg.mode });
      NS.cell = LBSNET.geohash(center.lat, center.lng, 5);
      await LBSNET.a.set('lobby/' + NS.cell + '/' + code, { host: LBSNET.uid, gid: cfg.gid, lat: center.lat, lng: center.lng, created: Date.now(), name: myName(), n: 1, need: cfg.players });
      LBSNET.a.onDisconnectRemove('lobby/' + NS.cell + '/' + code);
    } catch (e) { toast('创建房间失败：' + String(e && e.message || e).slice(0, 60), 'bad'); ON.code = null; ON.origin = null; return; }
    enterNetLobby();
  });
}
async function netJoin(code) {
  if (!await netEnsure()) return;
  const meta = await LBSNET.a.get('rooms/' + code + '/meta').catch(() => null);
  if (!meta || meta.phase === 'closed') { toast(`没找到房间 ${code}`, 'bad'); return; }
  const mine = await LBSNET.a.get('rooms/' + code + '/members/' + LBSNET.uid).catch(() => null);
  if (meta.phase !== 'lobby' && !mine) { toast('这个房间已经开打了，等下一局', 'bad'); return; }
  ON.code = code; ON.host = meta.host === LBSNET.uid; ON.origin = meta.center;
  Object.assign(cfg, { gid: meta.gid, radius: meta.cfg.radius, minutes: meta.cfg.minutes, walkin: meta.cfg.walkin, net: 'online' });
  try { await LBSNET.a.set(rp('members/' + LBSNET.uid), { name: myName(), joined: mine ? mine.joined : Date.now(), mode: cfg.mode }); }
  catch (e) { toast('加入失败：' + String(e && e.message || e).slice(0, 60), 'bad'); ON.code = null; ON.origin = null; return; }
  enterNetLobby();
}
function enterNetLobby() {
  unsubAll(); S = null; NS.members = {}; NS.pos = {}; NS.lastSeq = 0; NS.lastSnapAt = 0;
  const a = (Math.random() * TAU);
  NS.myStart = { x: Math.cos(a) * (cfg.radius + 40), y: Math.sin(a) * (cfg.radius + 40) };
  show('lobby'); history.replaceState(null, '', '#room=' + ON.code);
  NS.subs.push(LBSNET.a.on(rp('meta'), m => {
    NS.meta = m;
    if (!m || m.phase === 'closed') { if (ON.code) { toast('房主关闭了这个房间', 'bad'); netLeave(true); quitToStore(); } return; }
    if (m.phase === 'game' && m.seed && NS.seed !== m.seed && (!S || S.phase === 'over' || cur === 'lobby')) netBuildGame(m);
    if (cur === 'lobby') renderNetLobby();
  }));
  NS.subs.push(LBSNET.a.on(rp('members'), v => { NS.members = v || {}; if (cur === 'lobby') renderNetLobby(); if (ON.host && NS.cell && NS.meta && NS.meta.phase === 'lobby') LBSNET.a.update('lobby/' + NS.cell + '/' + ON.code, { n: Object.keys(NS.members).length }).catch(() => { }); }));
  NS.subs.push(LBSNET.a.on(rp('pos'), v => { NS.pos = v || {}; }));
  if (!ON.host) NS.subs.push(LBSNET.a.on(rp('state'), v => { if (v && S && v.sd === NS.seed) applySnap(v); }));
  // 等人阶段也上报位置，房间里的人能看到谁在往游戏区走
  stopLobbyGps();
  if (cfg.mode === 'gps' && navigator.geolocation) NS.lobbyWatch = navigator.geolocation.watchPosition(p => {
    NS.gpsLL = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy };
    if (Date.now() - NS.lastPub > 1500 && !S) { NS.lastPub = Date.now(); LBSNET.a.set(rp('pos/' + LBSNET.uid), Object.assign({ acc: r1(p.coords.accuracy || 0), t: Date.now() }, { lat: +p.coords.latitude.toFixed(7), lng: +p.coords.longitude.toFixed(7) })).catch(() => { }); }
  }, () => toast('拿不到定位，检查一下定位权限', 'bad'), { enableHighAccuracy: true, maximumAge: 2000 });
  else LBSNET.a.set(rp('pos/' + LBSNET.uid), Object.assign({ acc: 0, t: Date.now() }, toLL(NS.myStart.x, NS.myStart.y))).catch(() => { });
  renderNetLobby();
}
function stopLobbyGps() { if (NS.lobbyWatch != null) { navigator.geolocation.clearWatch(NS.lobbyWatch); NS.lobbyWatch = null; } }
function memberList() { return Object.entries(NS.members).map(([id, m]) => Object.assign({ id }, m)).sort((a, b) => a.joined - b.joined); }
function renderNetLobby() {
  if (!NS.meta) return;
  const d = E.games[NS.meta.gid], ms = memberList(), n = ms.length, need = NS.meta.cfg.players;
  $('#ltitle').textContent = `房间 ${ON.code} · ${d.short}`;
  $('#lmeta').textContent = `半径 ${NS.meta.cfg.radius} 米 · ${NS.meta.cfg.minutes} 分钟`;
  $('#lcount').textContent = `${n} 位真人${NS.meta.cfg.fill ? ` · 开始时 AI 补到 ${need} 人` : n < d.minPlayers ? ` · AI 会补到 ${d.minPlayers} 人` : ''}`;
  $('#lprog').style.width = Math.min(100, n / need * 100) + '%';
  $('#lnote').innerHTML = `把房间码 <b style="font-size:22px;letter-spacing:.15em;color:var(--y)">${esc(ON.code)}</b> 告诉朋友，或者发链接给他们。开始后每个人要在 <b>${NS.meta.cfg.walkin} 秒</b>内走进游戏区。
    <span class="row" style="margin-top:10px"><button class="btn" id="sharelink">分享链接</button><button class="btn" id="copylink">复制链接</button></span>`;
  const o = origin();
  $('#plist').innerHTML = ms.map((m, i) => {
    const q = NS.pos[m.id]; let dist = '';
    if (q) { const xy = toXY(q.lat, q.lng); const dc = hyp(xy.x, xy.y) - NS.meta.cfg.radius; dist = dc <= 0 ? '已在游戏区' : `离游戏区 ${Math.round(dc)} 米`; }
    return `<div class="pl"><span class="av" style="background:${AVC[i % AVC.length]}">${esc((m.name || '?').slice(0, 1))}</span><span>${esc(m.name || '?')}${m.id === NS.meta.host ? ' <span class="tag">房主</span>' : ''}${m.id === LBSNET.uid ? ' <span class="tag">你</span>' : ''}</span><small>${m.mode === 'sim' ? '摇杆 · ' : ''}${dist || '还没有位置'}</small></div>`;
  }).join('');
  const b = $('#lgo');
  if (ON.host) { b.disabled = NS.meta.phase !== 'lobby'; b.textContent = n < 2 ? '开始（会用 AI 补位）' : '开始，大家入场'; }
  else { b.disabled = true; b.textContent = NS.meta.phase === 'over' ? '等房主开下一局…' : '等房主开始…'; }
}
function drawNetLobby(now) {
  const cv = $('#lc'); if (!cv.offsetParent || !NS.meta) return;
  const { ctx, w, h } = fit(cv), R = NS.meta.cfg.radius, M = mapFor(0);
  const sc = Math.min(w, h) / ((R + 70) * 2.1), W = view(0, 0, sc, w, h);
  drawMap(ctx, M, W, 0); drawZone(ctx, W, { x: 0, y: 0 }, R, E.games[NS.meta.gid].color, true);
  memberList().forEach((m, i) => {
    const q = NS.pos[m.id]; if (!q) return; const xy = toXY(q.lat, q.lng), x = W.x(xy.x), y = W.y(xy.y), col = AVC[i % AVC.length];
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, m.id === LBSNET.uid ? 7 : 5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e8ecff'; ctx.font = '12px -apple-system,sans-serif'; ctx.textAlign = 'center'; ctx.fillText(m.id === LBSNET.uid ? '你' : m.name, x, y - 10);
  });
  const r = ((now / 1000) % 2.5) / 2.5;
  ctx.strokeStyle = `rgba(255,210,63,${.5 * (1 - r)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(W.x(0), W.y(0), r * Math.max(w, h) * .7, 0, TAU); ctx.stroke();
}
async function netStartGame() {
  if (!ON.host || !NS.meta || NS.meta.phase !== 'lobby') return;
  const d = E.games[NS.meta.gid], ms = memberList();
  const roster = ms.map(m => ({ id: m.id, name: m.name || '?', bot: false, mode: m.mode || 'gps' }));
  const want = NS.meta.cfg.fill ? Math.max(NS.meta.cfg.players, d.minPlayers) : d.minPlayers;
  const pool = NAMES.filter(x => !roster.some(r => r.name === x));
  for (let i = 0; roster.length < want; i++) roster.push({ id: 'b' + (i + 1), name: 'AI·' + (pool[i] || i + 1), bot: true });
  const seed = 1 + Math.floor(Math.random() * 1e9);
  try { await LBSNET.a.update(rp('meta'), { phase: 'game', seed, roster, startedAt: Date.now() }); }
  catch (e) { toast('开始失败：' + String(e && e.message || e).slice(0, 60), 'bad'); return; }
  if (NS.cell) LBSNET.a.remove('lobby/' + NS.cell + '/' + ON.code).catch(() => { });
}
function netBuildGame(m) {
  const c = m.cfg, R = c.radius, roster = m.roster || [];
  NS.seed = m.seed; NS.seq = 0; NS.recent = []; NS.lastSeq = 0; NS.inq = []; NS.lastBc = 0; NS.lastSnapAt = Date.now();
  stopLobbyGps();
  if (cfg.mode === 'gps' && !gps) gps = Object.assign({}, ON.origin);
  const rr = E.rng(m.seed * 13 + 5);
  const players = roster.map(r => {
    let x, y; const q = NS.pos[r.id];
    if (r.id === LBSNET.uid && cfg.mode !== 'gps') { x = NS.myStart.x; y = NS.myStart.y; }
    else if (q) { const xy = toXY(q.lat, q.lng); x = xy.x; y = xy.y; }
    else { const a = rr() * TAU, dd = R + 15 + rr() * 45; x = Math.cos(a) * dd; y = Math.sin(a) * dd; }
    return { id: r.id, name: r.id === LBSNET.uid ? '你' : r.name, isBot: !!r.bot, isMe: r.id === LBSNET.uid, x, y, remote: !r.bot && r.id !== LBSNET.uid };
  });
  const opts = Object.assign(E.defaults(E.games[m.gid]), c.opts || {}, { time: c.minutes * 60 });
  const anyGps = roster.some(r => !r.bot && r.mode !== 'sim');
  S = E.create(m.gid, { seed: m.seed, map: E.makeMap(1, 480, true), center: { x: 0, y: 0 }, radius: R, players, opts, walkin: c.walkin, tol: anyGps ? 4 : 1.5, autoStart: true });
  me = E.P(S, LBSNET.uid);
  if (!me) { toast('你不在这局的名单里，只能等下一局', 'bad'); S = null; return; }
  let gi = 0; for (const p of S.players) p.gcol = GHOST[gi++ % GHOST.length];
  fx = []; target = null; speed = 1; spectate = false; seenAct = ''; $('#spd').style.display = 'none';
  const gp = cfg.mode === 'gps';
  $('#joy').style.display = gp ? 'none' : '';
  if (gp) startGps();
  keepAwake();
  V = view(me.x, me.y, zoom, 1, 1);
  LOG.start(S, { room: ON.code, role: ON.host ? 'host' : 'client', online: true, roster });
  if (ON.host) {
    for (const r of roster) if (!r.bot && r.id !== LBSNET.uid) NS.subs.push(LBSNET.a.onChild(rp('inputs/' + r.id), (k, v) => { if (v) { NS.inq.push(Object.assign({ uid: r.id }, v)); LBSNET.a.remove(rp('inputs/' + r.id + '/' + k)).catch(() => { }); } }));
    if (SA) loadRoads(S);
  }
  show('play'); $('#ov').classList.remove('on'); renderInv(); lastT = performance.now();
  toast(gp ? '联机开始：走到游戏区里去' : '联机开始：用摇杆走进黄色虚线圈', 'good');
}
// 房主：把别人的位置和操作喂给引擎
function hostBeforeStep() {
  for (const p of S.players) {
    if (!p.remote) continue;
    const q = NS.pos[p.id]; if (!q) continue;
    const xy = toXY(q.lat, q.lng); p.x = xy.x; p.y = xy.y; if (q.hd != null) p.hd = q.hd; p.acc = q.acc; p.posT = q.t;
  }
  const inq = NS.inq.splice(0);
  for (const it of inq) {
    const p = E.P(S, it.uid); if (!p) continue;
    let r;
    if (it.type === 'use') { let i = p.inv[it.slot] === it.item ? it.slot : p.inv.indexOf(it.item); r = i < 0 ? { ok: false, msg: '这个道具已经没有了' } : E.useItem(S, it.uid, i, it.target); }
    else if (it.type === 'act' && S.def.act) r = S.def.act(S, it.uid, it.id);
    else r = { ok: false, msg: '房主这边不认识这个操作' };
    LOG.add('netInput', { from: it.uid, type: it.type, item: it.item, target: it.target, ok: r.ok, msg: r.msg || '' });
    if (!r.ok) E.ev(S, 'reject', { p: it.uid, msg: r.msg });
  }
}
function hostQueueEvent(ev) { ev.seq = ++NS.seq; NS.recent.push(ev); if (NS.recent.length > 60) NS.recent.shift(); }
function snap() {
  const holds = {}; for (const k in S.holds) { const h = S.holds[k]; holds[k] = { rule: h.rule, a: h.a, b: h.b, t: +h.t.toFixed(2), need: h.need }; }
  const flag = {}; if (S.flag) for (const t in S.flag) if (S.flag[t]) flag[t] = S.flag[t].id;
  return {
    sd: NS.seed, at: Date.now(), t: +S.t.toFixed(2), ph: S.phase, pt: +S.phaseT.toFixed(2), w: S.winner || null, r: S.reason || '',
    fl: S.fruitLeft == null ? null : S.fruitLeft, ft: S.fruitTotal || null, home: S.home || null, base: S.base || null, ax: S.ax == null ? null : S.ax, ay: S.ay == null ? null : S.ay,
    cap: S.captain || null, sc: S.score || null, flag, holds,
    P: S.players.map(p => ({ id: p.id, x: r1(p.x), y: r1(p.y), hd: +(p.hd || 0).toFixed(2), role: p.role, team: p.team, al: p.alive, dd: p.dead, o: p.out, dn: p.down, inv: p.inv, st: p.st, s: p.stats, in: p.inside, oT: +(p.outT || 0).toFixed(1), tr: p.traps == null ? null : p.traps })),
    N: S.ents.map(e => ({ id: e.id, ty: e.type, k: e.kind || null, x: r1(e.x), y: r1(e.y), v: e.v == null ? null : e.v, tm: e.team || null, c: e.carrier || null, dt: e.dropT == null ? null : e.dropT, h: e.home || null, sn: e.seen || null })),
    ev: NS.recent.slice(-40).map(e => Object.assign({}, e))
  };
}
// 客户端：用房主的快照覆盖本地状态
function applySnap(v) {
  NS.lastSnapAt = Date.now();
  Object.assign(S, { t: v.t, phase: v.ph, phaseT: v.pt, winner: v.w, reason: v.r || '', home: v.home || undefined, base: v.base || undefined, captain: v.cap || undefined, score: v.sc || {} });
  if (v.fl != null) { S.fruitLeft = v.fl; S.fruitTotal = v.ft; }
  if (v.ax != null) { S.ax = v.ax; S.ay = v.ay; }
  S.holds = {}; for (const k in (v.holds || {})) S.holds[k] = Object.assign({}, v.holds[k]);
  S.ents = (v.N || []).map(e => ({ id: e.id, type: e.ty, kind: e.k || undefined, x: e.x, y: e.y, v: e.v, team: e.tm || undefined, carrier: e.c || null, dropT: e.dt == null ? null : e.dt, home: e.h || undefined, seen: e.sn || {} }));
  if (v.flag) { S.flag = {}; for (const t in v.flag) S.flag[t] = S.ents.find(e => e.id === v.flag[t]) || null; }
  for (const q of (v.P || [])) {
    const p = E.P(S, q.id); if (!p) continue;
    Object.assign(p, { role: q.role, team: q.team, alive: q.al !== false, dead: !!q.dd, out: !!q.o, down: q.dn || null, inv: q.inv || [], st: q.st || {}, stats: q.s || p.stats, inside: !!q.in, outT: q.oT || 0 });
    if (q.tr != null) p.traps = q.tr;
    if (p.isMe) continue;
    if (p.tx == null) { p.x = q.x; p.y = q.y; }
    p.tx = q.x; p.ty = q.y; p.hd = q.hd;
  }
  for (const e of (v.ev || [])) if (e.seq > NS.lastSeq) { NS.lastSeq = e.seq; S.events.push(e); }
}
function clientFrame(dt) {
  if (S.phase !== 'over') { S.t += dt; S.phaseT += dt; }
  const k = Math.min(1, dt * 6);
  for (const p of S.players) if (!p.isMe && p.tx != null) { p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k; }
}
function netInput(o) { LBSNET.a.push(rp('inputs/' + LBSNET.uid), Object.assign({ t: Date.now() }, o)); }
function netFrame() {
  const now = Date.now();
  if (!ON.host) {
    if (now - NS.lastPub > (cfg.mode === 'gps' ? 1000 : 500) && me && !me.out) {
      NS.lastPub = now;
      LBSNET.a.set(rp('pos/' + LBSNET.uid), Object.assign({ acc: r1(me.acc || 0), hd: +(me.hd || 0).toFixed(2), t: now }, toLL(me.x, me.y))).catch(() => { });
    }
    if (S.phase !== 'over' && now - NS.lastSnapAt > 15000 && !NS.staleWarned) { NS.staleWarned = true; toast('很久没收到房主的数据了，可能房主断网了', 'bad'); }
    if (now - NS.lastSnapAt < 5000) NS.staleWarned = false;
    return;
  }
  if (now - NS.lastBc > 350 || (S.phase === 'over' && !NS.finalSent)) {
    NS.lastBc = now; if (S.phase === 'over') NS.finalSent = true;
    LBSNET.a.set(rp('state'), snap()).catch(() => { });
  }
}
function netEndGame() { NS.finalSent = false; LBSNET.a.update(rp('meta'), { phase: 'over' }).catch(() => { }); }
async function netAgain() {
  stopGps();
  if (ON.host) {
    await LBSNET.a.update(rp('meta'), { phase: 'lobby', seed: null, roster: null }).catch(() => { });
    if (NS.cell && NS.meta) LBSNET.a.set('lobby/' + NS.cell + '/' + ON.code, { host: LBSNET.uid, gid: NS.meta.gid, lat: NS.meta.center.lat, lng: NS.meta.center.lng, created: Date.now(), name: myName(), n: Object.keys(NS.members).length, need: NS.meta.cfg.players }).catch(() => { });
  }
  enterNetLobby();
}
function netLeave(silent) {
  const code = ON.code; if (!code) return;
  unsubAll(); stopLobbyGps();
  if (ON.host) { LBSNET.a.update('rooms/' + code + '/meta', { phase: 'closed' }).catch(() => { }); if (NS.cell) LBSNET.a.remove('lobby/' + NS.cell + '/' + code).catch(() => { }); }
  else if (NS.meta && NS.meta.phase === 'lobby' && !silent) LBSNET.a.remove('rooms/' + code + '/members/' + LBSNET.uid).catch(() => { });
  ON.code = null; ON.host = false; ON.origin = null; NS.meta = null; NS.seed = null; NS.cell = null;
  if (/room=/.test(location.hash)) history.replaceState(null, '', location.pathname);
}
function quitToStore() { stopGps(); S = null; show('store'); }

/* ---------- 游戏 ---------- */
let S = null, me = null, V = null, zoom = 3.4, speed = 1, joy = { x: 0, y: 0 }, keys = {}, fx = [], shake = 0, target = null, watch = null, lastWarn = 0, lastT = 0, spectate = false, seenAct = '';
function launch() {
  stopLobby();
  const d = E.games[cfg.gid], gp = cfg.mode === 'gps' && gps;
  const M = gp ? E.makeMap(1, 480, true) : mapFor(cfg.place);
  const tmp = { map: M, rng: Math.random, center: cfg.off, radius: cfg.radius };
  const players = lob.list.map((p, i) => {
    let x = cfg.off.x + Math.cos(p.isMe ? 2.2 : p.a) * (p.isMe ? cfg.radius + 40 : p.dd), y = cfg.off.y + Math.sin(p.isMe ? 2.2 : p.a) * (p.isMe ? cfg.radius + 40 : p.dd);
    if (p.isMe && gp) { x = 0; y = 0; }
    const w = E.nearestWalkable(tmp, x, y);
    return { id: p.isMe ? 'me' : 'b' + i, name: p.name, isBot: !p.isMe, isMe: !!p.isMe, x: w.x, y: w.y, col: p.col };
  });
  const opts = Object.assign(optsFor(cfg.gid), { time: cfg.minutes * 60, myRole: cfg.myRole });
  S = E.create(cfg.gid, { seed: 1 + Math.floor(Math.random() * 1e9), map: M, center: { ...cfg.off }, radius: cfg.radius, players, opts, walkin: cfg.walkin, tol: gp ? 4 : 1.5, autoStart: true });
  me = E.P(S, 'me'); let gi = 0; for (const p of S.players) p.gcol = GHOST[gi++ % GHOST.length];
  fx = []; target = null; speed = 1; spectate = false; seenAct = ''; $('#spd').textContent = '1×';
  $('#spd').style.display = gp ? 'none' : ''; $('#joy').style.display = gp ? 'none' : '';
  if (gp) startGps();
  keepAwake();
  V = view(me.x, me.y, zoom, 1, 1);
  LOG.start(S);
  if (SA && gp) loadRoads(S);
  show('play'); $('#ov').classList.remove('on'); renderInv(); lastT = performance.now();
  toast(gp ? '真实 GPS 模式：走到游戏区里去' : '用摇杆走进黄色虚线圈', 'good');
}
function startGps() {
  stopGps();
  watch = navigator.geolocation.watchPosition(p => {
    if (!S || !me) return;
    const o = origin();
    me.x = (p.coords.longitude - o.lng) * 111320 * Math.cos(o.lat * Math.PI / 180);
    me.y = (p.coords.latitude - o.lat) * 111320;
    me.acc = p.coords.accuracy;
    const c = p.coords, ts = p.timestamp || Date.now(), g = me.gpsk || (me.gpsk = {});
    let spdC = null;
    if (g.ts != null && ts - g.ts >= 400) { spdC = hyp(me.x - g.x, me.y - g.y) / ((ts - g.ts) / 1000); g.spdS = g.spdS == null ? spdC : g.spdS * .6 + spdC * .4; }
    if (g.ts == null || ts - g.ts >= 400) { g.x = me.x; g.y = me.y; g.ts = ts; }
    if (c.heading != null && !isNaN(c.heading) && (c.speed || 0) > .6) { g.crs = c.heading; g.crsT = performance.now(); }
    else if (g.ax == null) { g.ax = me.x; g.ay = me.y; }
    else if (hyp(me.x - g.ax, me.y - g.ay) > 4) { g.crs = (Math.atan2(me.x - g.ax, me.y - g.ay) * 180 / Math.PI + 360) % 360; g.crsT = performance.now(); g.ax = me.x; g.ay = me.y; }
    me.spd = g.spdS;
    const r2 = v => v == null || isNaN(v) ? null : +(+v).toFixed(2);
    LOG.add('gps', { lat: +c.latitude.toFixed(7), lng: +c.longitude.toFixed(7), acc: r2(c.accuracy), spd: r2(c.speed), spdC: r2(spdC), spdS: r2(g.spdS), hd: r2(c.heading), crs: r2(g.crs), cmp: CMP.h != null && performance.now() - CMP.t < 3000 ? r2(CMP.h) : null, alt: r2(c.altitude), x: +me.x.toFixed(2), y: +me.y.toFixed(2), ts });
      me.fixT = performance.now();
  }, () => toast('定位中断了，检查一下定位权限', 'bad'), { enableHighAccuracy: true, maximumAge: 1000 });
}
let wl = null;
function keepAwake() { try { if (navigator.wakeLock && !wl) navigator.wakeLock.request('screen').then(l => { wl = l; l.addEventListener('release', () => { wl = null; }); }).catch(() => { }); } catch (e) { } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && cur === 'play' && S) keepAwake(); });
function stopGps() { if (watch != null) { navigator.geolocation.clearWatch(watch); watch = null; } }
function quitGame() { shutUp(); if (LOG.cur && S && S.phase !== 'over') { LOG.add('quit', { ph: S.phase }); LOG.save(true); } if (ON.code) netLeave(); stopGps(); if (wl) { wl.release().catch(() => { }); wl = null; } S = null; show('store'); }
$('#quit').addEventListener('click', () => {
  if (S && S.phase !== 'over') sheet(`<h3>退出这局？</h3><p class="sub">退出后这局对你来说就结束了。</p><div class="row"><button class="btn red" id="qy" style="flex:1">退出</button><button class="btn" data-close>继续玩</button></div>`);
  else quitGame();
});
document.addEventListener('click', e => { if (e.target.id === 'qy') { closeSheet(); quitGame(); } });
$('#zin').addEventListener('click', () => zoom = Math.min(9, zoom * 1.3));
$('#zout').addEventListener('click', () => zoom = Math.max(.8, zoom / 1.3));
$('#rulesb').addEventListener('click', () => rulesSheet(S ? S.gid : cfg.gid));
$('#spd').addEventListener('click', () => { speed = speed === 1 ? 2 : 1; $('#spd').textContent = speed + '×'; toast(speed === 2 ? '2 倍速（只在模拟里有）' : '正常速度'); });
{ // 摇杆 + 键盘 + 双指缩放
  const J = $('#joy'), K = J.querySelector('i'); let jid = null;
  const setJ = (e) => { const r = J.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; let dx = e.clientX - cx, dy = e.clientY - cy; const l = hyp(dx, dy), m = r.width / 2 - 10; if (l > m) { dx *= m / l; dy *= m / l; } K.style.transform = `translate(${dx}px,${dy}px)`; joy = { x: dx / m, y: -dy / m }; };
  J.addEventListener('pointerdown', e => { jid = e.pointerId; J.setPointerCapture(jid); setJ(e); e.preventDefault(); });
  J.addEventListener('pointermove', e => { if (e.pointerId === jid) setJ(e); });
  const rel = e => { if (e.pointerId === jid) { jid = null; joy = { x: 0, y: 0 }; K.style.transform = ''; } };
  J.addEventListener('pointerup', rel); J.addEventListener('pointercancel', rel);
  addEventListener('keydown', e => { keys[e.key] = 1; if (cur === 'play' && /^Arrow/.test(e.key)) e.preventDefault(); });
  addEventListener('keyup', e => { keys[e.key] = 0; });
  const cv = $('#gc'), pts = new Map(); let pd = 0, pz = 0;
  cv.addEventListener('pointerdown', e => { pts.set(e.pointerId, e); if (pts.size === 2) { const [a, b] = [...pts.values()]; pd = hyp(a.clientX - b.clientX, a.clientY - b.clientY); pz = zoom; } });
  cv.addEventListener('pointermove', e => { if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, e); if (pts.size === 2 && pd) { const [a, b] = [...pts.values()]; zoom = Math.max(.8, Math.min(9, pz * hyp(a.clientX - b.clientX, a.clientY - b.clientY) / pd)); } });
  const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pd = 0; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => { zoom = Math.max(.8, Math.min(9, zoom * (e.deltaY < 0 ? 1.1 : .9))); e.preventDefault(); }, { passive: false });
}
function renderInv() {
  if (!S || !me) return;
  const inv = me.inv, box = $('#inv');
  const sig = inv.join(',') + (S.phase === 'play' && E.ok(me) ? 1 : 0);
  if (box.dataset.sig === sig) return; box.dataset.sig = sig;
  box.innerHTML = [0, 1, 2].map(i => inv[i] ? `<button class="slot" data-slot="${i}" aria-label="使用${esc(itemName(inv[i]))}">${svg(inv[i], ICOL[inv[i]])}<span>${esc(itemName(inv[i]))}</span></button>` : `<div class="slot empty"><span>空</span></div>`).join('');
}
$('#inv').addEventListener('click', e => {
  const b = e.target.closest('[data-slot]'); if (!b || !S) return;
  const i = +b.dataset.slot, k = me.inv[i], it = E.itemDef(S, k);
  if (it.target === 'player') {
    const ts = E.targets(S, me.id, i);
    target = { slot: i, k };
    sheet(`<h3>${esc(it.name)}</h3><p class="sub">${esc(it.desc)}</p>${ts.length ? ts.map(t => `<button class="btn" data-tgt="${esc(t.id)}" style="width:100%;margin:4px 0;justify-content:space-between"><span>${esc(t.name)}</span><span style="color:var(--mute)">${t.d.toFixed(1)} 米</span></button>`).join('') : `<p class="notice">${it.range} 米内没有可以选的对手。地图上的圆圈就是 ${it.range} 米范围，靠近一点再试。</p>`}<button class="btn" data-close style="width:100%;margin-top:8px">取消</button>`);
    return;
  }
  if (ON.code && !ON.host) { netInput({ type: 'use', slot: i, item: k }); LOG.add('myUse', { item: k, sent: true }); return; }
  const r = E.useItem(S, me.id, i);
  LOG.add('myUse', { item: k, ok: r.ok, msg: r.msg || '' });
  if (!r.ok) toast(r.msg, 'bad'); else { toast(it.name + (r.n != null ? `：收走 ${r.n} 个` : ' 已启用'), 'good'); SFX.pick(); }
  renderInv();
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-tgt]'); if (!b || !S || !target) return;
  if (ON.code && !ON.host) { netInput({ type: 'use', slot: target.slot, item: target.k, target: b.dataset.tgt }); LOG.add('myUse', { item: target.k, target: b.dataset.tgt, sent: true }); closeSheet(); target = null; return; }
  const r = E.useItem(S, me.id, target.slot, b.dataset.tgt);
  { const tp = E.P(S, b.dataset.tgt); LOG.add('myUse', { item: target.k, target: b.dataset.tgt, d: tp ? +E.dist(me, tp).toFixed(2) : null, ok: r.ok, msg: r.msg || '' }); }
  closeSheet(); target = null;
  if (!r.ok) toast(r.msg, 'bad'); renderInv();
});
$('#acts').addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b || !S) return;
  if (ON.code && !ON.host) { netInput({ type: 'act', id: b.dataset.act }); seenAct = ''; return; }
  const r = S.def.act(S, me.id, b.dataset.act);
  if (!r.ok) toast(r.msg, 'bad'); else { SFX.pick(); toast(b.dataset.act === 'flag' ? '战旗插好了，对方看不到它' : '陷阱埋好了，对方看不到它', 'good'); }
  seenAct = '';
});

/* ---------- 事件 → 特效、提示、声音 ---------- */
const nm = id => { const p = E.P(S, id); return p ? (p.isMe ? '你' : p.name) : '?'; };
function burst(x, y, col, n, sp) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = (sp || 6) * (.4 + Math.random()); fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: .7 + Math.random() * .4, max: 1.1, col, r: .5 + Math.random() * .6 }); } }
function floatTxt(x, y, txt, col) { fx.push({ x, y, vx: 0, vy: 3, life: 1, max: 1, txt, col }); }
function handle(ev) {
  const p = ev.p ? E.P(S, ev.p) : null, mine = p && p.isMe;
  { const r = Object.assign({}, ev); delete r.t; r.type = undefined; if (p) { r.px = +p.x.toFixed(2); r.py = +p.y.toFixed(2); }
    const b = ev.by ? E.P(S, ev.by) : null; if (b) { r.byx = +b.x.toFixed(2); r.byy = +b.y.toFixed(2); if (p) r.d = +E.dist(p, b).toFixed(2); }
    if (ev.type === 'start') r.roles = S.players.map(q => [q.id, q.role, q.out ? 'late' : '']);
    LOG.add('ev:' + ev.type, r); }
  switch (ev.type) {
    case 'start':
      if (me.out) { spectate = true; toast('入场时限到了，你还没进圈，只能观战', 'bad'); break; }
      reveal(); break;
    case 'late': if (!mine) toast(`${p.name} 没按时进场，只能观战`); break;
    case 'play': toast('布阵结束，开打！去对面找旗', 'good'); SFX.good(); break;
    case 'eat': burst(ev.x, ev.y, '#ffd23f', mine ? 10 : 4, 5); if (mine) { SFX.eat(); floatTxt(ev.x, ev.y, '+1', '#ffd23f'); } break;
    case 'pick': burst(ev.x, ev.y, ICOL[ev.item] || '#fff', 8, 4); if (mine) { SFX.pick(); toast('拿到 ' + itemName(ev.item), 'good'); } break;
    case 'spawn': burst(ev.x, ev.y, ICOL[ev.item] || '#fff', 6, 2); break;
    case 'power': if (mine) { toast('能量豆！10 秒内贴身鬼就能反抓', 'good'); SFX.good(); } else toast(`${p.name} 吃了能量豆，鬼小心`); break;
    case 'deny': toast(`${nm(ev.p)} 把能量豆销毁了`); break;
    case 'freeze': {
      burst(p.x, p.y, '#7fe3ff', 18, 7);
      const why = ev.cause === 'trap' ? '踩中陷阱' : `被 ${nm(ev.by)} 冷冻`;
      if (mine) { SFX.freeze(); toast(`你${why}了，别动！`, 'ice'); }
      else if (ev.by === me.id) toast(`冻住了 ${p.name}`, 'ice');
      else if (E.canSee(S, me, p)) toast(`${p.name} ${why}`, 'ice');
      break;
    }
    case 'kill': {
      burst(p.x, p.y, ev.cause === 'chomped' ? '#2b44ff' : '#ff4d5e', 24, 9);
      const txt = { caught: `被 ${nm(ev.by)} 抓住了`, chomped: `被 ${nm(ev.by)} 反抓，回鬼屋复活`, 'moved-frozen': '冻住时乱动，出局', 'left-area': '离开游戏区太久，出局', tagged: `被 ${nm(ev.by)} 抓住，回大本营复活` }[ev.cause] || '出局';
      if (mine) { SFX.caught(); shake = .6; toast('你' + txt, 'bad'); if (me.dead) setTimeout(() => toast('你已经出局，现在可以看到所有人（观战）'), 1200); }
      else { toast(`${p.name} ${txt}`, ev.by === me.id ? 'good' : ''); if (ev.by === me.id) SFX.good(); }
      break;
    }
    case 'revive': if (mine) toast('复活了，5 秒护盾', 'good'); break;
    case 'grabfx': fx.push({ beam: 1, x: ev.x, y: ev.y, p: ev.p, life: .5, max: .5 }); break;
    case 'flagTaken': toast(`${ev.team === me.team ? '我方' : '敌方'}旗被 ${nm(ev.p)} 扛走了！`, ev.team === me.team ? 'bad' : 'good'); SFX.warn(); break;
    case 'flagDrop': toast(`${ev.team === 'red' ? '红' : '蓝'}旗掉在地上，30 秒后回家`); break;
    case 'flagHome': toast(`${ev.team === 'red' ? '红' : '蓝'}旗回到原位`); break;
    case 'score': toast(`${ev.team === 'red' ? '红队' : '蓝队'}得分！${nm(ev.p)} 把旗带回了家`, ev.team === me.team ? 'good' : 'bad'); SFX.good(); break;
    case 'trap': burst(ev.x, ev.y, '#ff8bd1', 16, 6); break;
    case 'flagAuto': if (ev.team === me.team) toast('布阵时没人插旗，系统把旗放在了大本营'); break;
    case 'reject': if (mine) toast(ev.msg || '没成功', 'bad'); break;
    case 'use': if (mine && ON.code && !ON.host) { toast(itemName(ev.item) + (ev.n != null ? `：收走 ${ev.n} 个` : ' 已启用'), 'good'); SFX.pick(); } break;
    case 'flagSet': case 'trapSet': if (mine && ON.code && !ON.host) { SFX.pick(); toast(ev.type === 'flagSet' ? '战旗插好了，对方看不到它' : '陷阱埋好了，对方看不到它', 'good'); } break;
    case 'over': LOG.finish(S); if (ON.code && ON.host) netEndGame(); setTimeout(endScreen, 900); break;
  }
}
function reveal() {
  const d = S.def, r = d.roles[me.role];
  const col = S.gid === 'ctf' ? TEAM[me.team] : me.role === 'ghost' ? me.gcol : '#ffd23f';
  ov(`<canvas id="rc" width="240" height="240"></canvas><h2 style="color:${col}">你是${esc(r.name)}</h2><p>${esc(r.goal)}</p>${S.gid === 'ctf' ? `<p class="sub">${S.captain[me.team] === me.id ? '你是旗手：走到自己半场，找个隐蔽位置插旗。' : '队友负责插旗，你可以埋陷阱。'}</p>` : ''}<button class="btn pri" id="ovx" style="width:100%">出发</button>`);
  const c = $('#rc').getContext('2d'); c.scale(2, 2);
  if (S.gid === 'ctf') flagS(c, 50, 100, 34, col, 0); else if (me.role === 'ghost') ghost(c, 60, 62, 40, col, 0, 0); else pac(c, 60, 60, 40, 0, .1);
  SFX.good();
  setTimeout(() => { if ($('#ovx')) $('#ov').classList.remove('on'); }, 3500);
}
function ov(html) { $('#ovc').innerHTML = html; $('#ov').classList.add('on'); }
document.addEventListener('click', e => {
  if (e.target.id === 'ovx') $('#ov').classList.remove('on');
  if (e.target.id === 'again') { $('#ov').classList.remove('on'); if (ON.code) netAgain(); else startLobby({ host: true }); }
  if (e.target.id === 'home') { $('#ov').classList.remove('on'); quitGame(); }
});
function endScreen() {
  if (!S) return; stopGps();
  const d = S.def, w = S.winner, won = w && (me.team === w || me.role === w);
  const rows = S.players.filter(p => !p.out).sort((a, b) => (b.stats.eat + b.stats.catch * 3 + b.stats.cap * 5) - (a.stats.eat + a.stats.catch * 3 + a.stats.cap * 5));
  ov(`<h2 style="color:${won ? 'var(--y)' : w ? 'var(--red)' : 'var(--ink)'}">${w ? (won ? '你们赢了' : esc(d.winnerName(w)) + '赢了') : (S.reason.includes('取消') ? '这局取消了' : '平局')}</h2><p>${esc(S.reason)}</p>
    <table><tr><th>玩家</th><th>角色</th><th>${S.gid === 'ctf' ? '夺旗' : '果子'}</th><th>抓人</th><th>状态</th></tr>${rows.map(p => `<tr><td>${esc(p.isMe ? '你' : p.name)}</td><td>${esc((d.roles[p.role] || {}).name || '-')}</td><td>${S.gid === 'ctf' ? p.stats.cap : p.stats.eat}</td><td>${p.stats.catch}</td><td>${p.dead ? '出局' : '存活'}</td></tr>`).join('')}</table>
    <div class="row" style="margin-bottom:8px"><button class="btn" data-exp="${esc(LOG.cur ? LOG.cur.id : '')}" data-kind="json" style="flex:1">导出这局测试日志</button></div>
    <div class="row"><button class="btn pri" id="again" style="flex:1">再开一局</button><button class="btn" id="home">回商店</button></div>`);
}

/* ---------- 每帧 ---------- */
function frame(now) {
  requestAnimationFrame(frame);
  const rdt = Math.min(.05, (now - lastT) / 1000); lastT = now;
  if (cur === 'store') drawHero(rdt);
  else if (cur === 'lobby') drawLobby(now);
  else if (cur === 'play' && S) { stepGame(rdt); drawGame(now / 1000); }
}
function stepGame(rdt) {
  const dt = rdt * (cfg.mode === 'gps' || ON.code ? 1 : speed);
  if (cfg.mode !== 'gps' || !gps) {
    let vx = joy.x, vy = joy.y;
    if (keys.ArrowLeft || keys.a) vx = -1; if (keys.ArrowRight || keys.d) vx = 1; if (keys.ArrowUp || keys.w) vy = 1; if (keys.ArrowDown || keys.s) vy = -1;
    const l = hyp(vx, vy); if (l > 1) { vx /= l; vy /= l; }
    const sp = S.phase === 'walkin' ? 4 : 3.2;
    E.moveMe(S, me, vx * sp, vy * sp, dt, !!me.dead || me.out);
  }
  if (cfg.mode === 'gps' && gps) {
    const now = performance.now(), g = me.gpsk || {};
    if (CMP.h != null && now - CMP.t < 2000) { me.hd = deg2hd(CMP.h); me.hdSrc = 'cmp'; }
    else if (g.crs != null && now - g.crsT < 15000) { me.hd = deg2hd(g.crs); me.hdSrc = 'crs'; }
    else me.hdSrc = null;
  }
  if (ON.code && !ON.host) clientFrame(dt);
  else {
    if (ON.code) hostBeforeStep();
    let left = dt; while (left > 0) { const d = Math.min(.1, left); E.step(S, d); left -= d; }
  }
  for (const ev of S.events.splice(0)) { if (ON.code && ON.host) hostQueueEvent(ev); handle(ev); voEv(ev); }
  if (ON.code) netFrame();
  LOG.tick(S, me);
  voTick();
  renderInv(); hud();
}
function hud() {
  const d = S.def, ph = S.phase;
  const role = me.role ? d.roles[me.role] : null;
  const col = S.gid === 'ctf' ? TEAM[me.team] : me.role === 'ghost' ? me.gcol : '#ffd23f';
  $('#role i').style.background = role ? col : '#a3add9';
  $('#role span').textContent = me.out ? '观战' : me.dead ? '已出局' : me.down ? '回营复活中' : role ? role.name : '待分配';
  $('#timer').innerHTML = `${fmt(E.left(S))}<small>${{ walkin: '入场倒计时', prep: '布阵', play: '剩余时间', over: '已结束' }[ph]}</small>`;
  const hs = ph === 'walkin' ? [['已进圈', S.players.filter(p => p.inside).length + '/' + S.players.length]] : d.hud(S, me);
  $('#stats').innerHTML = hs.map(([k, v]) => `<div class="pill"><b>${esc(k)}</b>${esc(v)}</div>`).join('');
  // 横幅
  let bn = '';
  const dc = hyp(me.x - S.center.x, me.y - S.center.y) - S.radius;
  if (ph === 'walkin') bn = me.inside ? '你已在游戏区内，等其他人进场' : `走进游戏区 · 还差 ${Math.ceil(dc)} 米`;
  else if (ph === 'prep') bn = E.ctfHalf(S, me) === me.team ? '布阵中：在自己半场插旗、埋陷阱，对方看不到' : '布阵阶段不能越过中线';
  else if (me.down) bn = `走回${S.gid === 'ctf' ? '大本营' : '鬼屋'}复活 · 还有 ${Math.round(hyp(me.x - me.down.x, me.y - me.down.y))} 米`;
  else if (E.ok(me) && !me.inside) bn = `你在游戏区外！${Math.ceil(S.opts.outGrace - me.outT)} 秒内回来`;
  else if (me.dead || me.out) bn = '观战中 · 你能看到所有人';
  if (cfg.mode === 'gps' && gps) {
    const stale = !me.fixT || performance.now() - me.fixT > 10000;
    bn = (bn ? bn + ' · ' : '') + (stale ? '等待 GPS 信号…' : `精度 ±${Math.round(me.acc || 0)} 米 · ${((me.spd || 0) * 3.6).toFixed(1)} km/h`) + (S.roadState === 'loading' ? ' · 正在读取附近马路' : '');
  }
  $('#banner').textContent = bn;
  // 警报
  let al = '';
  const f = me.st.frozen;
  if (f && E.ok(me)) {
    const off = hyp(me.x - f.ax, me.y - f.ay) > S.tol;
    al = off ? `<div><big>${Math.max(0, f.grace - f.mv).toFixed(1)}</big>你离开了定格点！马上回去，不然出局</div>` : `<div class="ice"><big>${Math.ceil(f.until - S.t)}</big>冻住了，站着别动</div>`;
    if (off && performance.now() - lastWarn > 350) { lastWarn = performance.now(); SFX.warn(); buzz(40); }
  } else for (const k in S.holds) {
    const h = S.holds[k];
    if (h.b === me.id) { al = `<div><big>${Math.max(0, h.need - h.t).toFixed(1)}</big>${esc(nm(h.a))} 贴着你！快跑</div>`; if (performance.now() - lastWarn > 300) { lastWarn = performance.now(); SFX.warn(); buzz(30); } break; }
    if (h.a === me.id) { al = `<div class="ice"><big>${Math.round(h.t / h.need * 100)}%</big>正在抓 ${esc(nm(h.b))}，贴住别放</div>`; break; }
  }
  $('#alert').innerHTML = al;
  // 夺旗布阵按钮
  const acts = d.actions ? d.actions(S, me) : [];
  const sig = acts.map(a => a.id + a.ok + a.label).join();
  if (sig !== seenAct) { seenAct = sig; $('#acts').innerHTML = acts.map(a => `<button class="btn ${a.ok ? 'pri' : ''}" data-act="${a.id}">${esc(a.label)}</button>`).join(''); }
}
function drawGame(t) {
  const cv = $('#gc'), { ctx, w, h } = fit(cv);
  const viewer = (me.dead || me.out) ? null : me;
  V.cx += (me.x - V.cx) * .15; V.cy += (me.y - V.cy) * .15; V.sc += (zoom - V.sc) * .2;
  let sx = 0, sy = 0; if (shake > 0) { shake -= .016; sx = (Math.random() - .5) * 14 * shake; sy = (Math.random() - .5) * 14 * shake; }
  const W = view(V.cx, V.cy, V.sc, w, h); W.x = x => w / 2 + (x - V.cx) * V.sc + sx; W.y = y => h / 2 - (y - V.cy) * V.sc + sy;
  drawMap(ctx, S.map, W, t);
  if (S.gid === 'ctf' && S.ax != null) {   // 两个半场
    const c = S.center, R = S.radius, nx = -S.ay, ny = S.ax;
    for (const tm of ['red', 'blue']) {
      const sg = tm === 'red' ? -1 : 1;
      ctx.fillStyle = tm === 'red' ? 'rgba(255,77,94,.09)' : 'rgba(61,165,255,.09)';
      ctx.beginPath(); ctx.moveTo(W.x(c.x + nx * R), W.y(c.y + ny * R));
      const a0 = Math.atan2(ny, nx);
      for (let i = 0; i <= 24; i++) { const a = a0 + sg * -i / 24 * Math.PI; ctx.lineTo(W.x(c.x + Math.cos(a) * R), W.y(c.y + Math.sin(a) * R)); }
      ctx.fill();
      const b = S.base[tm]; ctx.strokeStyle = TEAM[tm]; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(W.x(b.x), W.y(b.y), 6 * W.sc, 0, TAU); ctx.stroke();
      ctx.fillStyle = TEAM[tm]; ctx.font = '600 12px -apple-system,sans-serif'; ctx.textAlign = 'center'; ctx.fillText(tm === 'red' ? '红营' : '蓝营', W.x(b.x), W.y(b.y) + 6 * W.sc + 14);
    }
    ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 2; ctx.setLineDash([8, 8]); ctx.beginPath(); ctx.moveTo(W.x(c.x + nx * R), W.y(c.y + ny * R)); ctx.lineTo(W.x(c.x - nx * R), W.y(c.y - ny * R)); ctx.stroke(); ctx.setLineDash([]);
  }
  drawZone(ctx, W, S.center, S.radius, S.def.color, true);
  if (S.home && S.phase !== 'walkin') { const x = W.x(S.home.x), y = W.y(S.home.y); ctx.strokeStyle = '#ff8bd1'; ctx.lineWidth = 2; ctx.strokeRect(x - 5 * W.sc, y - 4 * W.sc, 10 * W.sc, 8 * W.sc); ctx.fillStyle = '#ff8bd1'; ctx.font = '600 12px -apple-system,sans-serif'; ctx.textAlign = 'center'; ctx.fillText('鬼屋', x, y + 4 * W.sc + 14); }
  const R = Math.max(9, 2.2 * W.sc);
  // 物品
  for (const e of S.ents) {
    if (viewer && !E.entVisible(S, viewer, e)) continue;
    const x = W.x(e.x), y = W.y(e.y);
    if (x < -40 || y < -40 || x > w + 40 || y > h + 40) continue;
    if (e.type === 'fruit') fruit(ctx, x, y, Math.max(6, 1.3 * W.sc), e.v, t);
    else if (e.type === 'item') itemTok(ctx, x, y, Math.max(9, 1.9 * W.sc), e.kind, t);
    else if (e.type === 'trap') trapS(ctx, x, y, Math.max(8, 2 * W.sc), TEAM[e.team]);
    else if (e.type === 'flag' && !e.carrier) { flagS(ctx, x, y, Math.max(8, 1.6 * W.sc), TEAM[e.team], t); if (e.dropT != null) { ctx.fillStyle = '#fff'; ctx.font = '12px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(Math.ceil(30 - (S.t - e.dropT)) + 's', x, y + 16); } }
  }
  // 贴身计时圈
  for (const k in S.holds) {
    const hd = S.holds[k], b = E.P(S, hd.b), a = E.P(S, hd.a);
    if (viewer && (!E.canSee(S, viewer, a) || !E.canSee(S, viewer, b))) continue;
    ctx.strokeStyle = hd.rule === 'chomp' ? '#2b44ff' : '#ff4d5e'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(W.x(b.x), W.y(b.y), R + 8, -Math.PI / 2, -Math.PI / 2 + TAU * hd.t / hd.need); ctx.stroke();
  }
  // 冷冻定格点
  for (const p of S.players) {
    const f = p.st.frozen; if (!f || !E.ok(p) || (viewer && !E.canSee(S, viewer, p))) continue;
    ctx.strokeStyle = 'rgba(127,227,255,.8)'; ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(W.x(f.ax), W.y(f.ay), Math.max(4, S.tol * W.sc), 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    if (hyp(p.x - f.ax, p.y - f.ay) > S.tol) { ctx.strokeStyle = '#ff4d5e'; ctx.beginPath(); ctx.moveTo(W.x(p.x), W.y(p.y)); ctx.lineTo(W.x(f.ax), W.y(f.ay)); ctx.stroke(); }
  }
  // 玩家
  const anyPower = S.players.some(p => p.st.power && E.ok(p));
  const order = S.players.slice().sort((a, b) => (a.isMe ? 1 : 0) - (b.isMe ? 1 : 0));
  for (const p of order) {
    if (p.out && !p.isMe) continue;
    if (viewer && !E.canSee(S, viewer, p)) continue;
    if (!viewer && p.dead && !p.isMe) continue;
    const x = W.x(p.x), y = W.y(p.y);
    if (x < -60 || y < -60 || x > w + 60 || y > h + 60) continue;
    const alpha = p.dead || p.out ? .35 : p.st.invis ? .45 : 1;
    if (p.st.shield) { ctx.strokeStyle = 'rgba(255,179,71,.9)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(x, y, R + 4 + Math.sin(t * 6), 0, TAU); ctx.stroke(); }
    if (S.gid === 'ctf' || !p.role) runner(ctx, x, y, R * .9, p.team ? TEAM[p.team] : (p.col || '#a3add9'), p.hd);
    else if (p.role === 'ghost') ghost(ctx, x, y, R, p.gcol, p.hd, t, p.down ? 'eyes' : anyPower ? 'scared' : null, alpha);
    else pac(ctx, x, y, R, p.hd, t, p.st.power && Math.sin(t * 14) > 0 ? '#fff6c2' : '#ffd23f', alpha);
    if (S.gid === 'ctf' && S.flag) for (const tm in S.flag) { const fl = S.flag[tm]; if (fl && fl.carrier === p.id) flagS(ctx, x + R * .6, y - R * .2, R * .8, TEAM[tm], t); }
    if (p.st.frozen && E.ok(p)) { ctx.fillStyle = 'rgba(127,227,255,.35)'; ctx.strokeStyle = '#bff3ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.rect(x - R * 1.3, y - R * 1.3, R * 2.6, R * 2.6); ctx.fill(); ctx.stroke(); }
    ctx.globalAlpha = alpha; ctx.fillStyle = p.isMe ? '#ffd23f' : '#e8ecff'; ctx.font = (p.isMe ? '700 13px' : '12px') + ' -apple-system,"PingFang SC",sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(p.isMe ? '我' : p.name, x, y - R - (p.isMe ? 26 : 6)); ctx.globalAlpha = 1;
    if (p.isMe) {
      ctx.strokeStyle = 'rgba(255,210,63,.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, R + 10 + (t * 20 % 10), 0, TAU); ctx.stroke();
      if (me.hdSrc || cfg.mode !== 'gps') {   // 朝向小尖头：指南针为实心黄，走路方向为浅黄
        const a = -me.hd, d0 = R + 9;
        ctx.save(); ctx.translate(x + Math.cos(a) * d0, y + Math.sin(a) * d0); ctx.rotate(a);
        ctx.fillStyle = me.hdSrc === 'crs' ? '#fff0b0' : '#ffd23f'; ctx.strokeStyle = '#0a0f2c'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(0, -9); ctx.lineTo(0, 9); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
      }
      if (me.inv.includes('freeze') && E.ok(me)) { ctx.strokeStyle = 'rgba(127,227,255,.45)'; ctx.setLineDash([4, 5]); ctx.beginPath(); ctx.arc(x, y, 5 * W.sc, 0, TAU); ctx.stroke(); ctx.setLineDash([]); }
      if (S.opts.vision === 'near' && E.ok(me)) { ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.beginPath(); ctx.arc(x, y, S.opts.visionRange * W.sc, 0, TAU); ctx.stroke(); }
      if (me.acc) { ctx.fillStyle = 'rgba(58,99,255,.15)'; ctx.beginPath(); ctx.arc(x, y, me.acc * W.sc, 0, TAU); ctx.fill(); }
    }
  }
  // 特效
  for (const f of fx) {
    f.life -= .016;
    if (f.beam) { const p = E.P(S, f.p); if (p) { ctx.strokeStyle = `rgba(199,155,255,${f.life * 2})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(W.x(f.x), W.y(f.y)); ctx.lineTo(W.x(p.x), W.y(p.y)); ctx.stroke(); } continue; }
    f.x += f.vx * .016; f.y += f.vy * .016; f.vx *= .94; f.vy *= .94;
    ctx.globalAlpha = Math.max(0, f.life / f.max);
    if (f.txt) { ctx.fillStyle = f.col; ctx.font = '700 16px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(f.txt, W.x(f.x), W.y(f.y)); }
    else { ctx.fillStyle = f.col; ctx.beginPath(); ctx.arc(W.x(f.x), W.y(f.y), Math.max(1.5, f.r * W.sc), 0, TAU); ctx.fill(); }
  }
  ctx.globalAlpha = 1; fx = fx.filter(f => f.life > 0);
  // 屏幕外指引：入场时指向游戏区，倒地时指向复活点
  const goal = S.phase === 'walkin' && !me.inside ? S.center : me.down ? me.down : (E.ok(me) && !me.inside ? S.center : null);
  if (goal) arrow(ctx, W, goal, w, h, me.down ? '#ff8bd1' : '#ffd23f');
  if (me.st.frozen && E.ok(me)) { const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .3, w / 2, h / 2, Math.max(w, h) * .7); g.addColorStop(0, 'rgba(127,227,255,0)'); g.addColorStop(1, 'rgba(127,227,255,.35)'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); }
}
function arrow(ctx, W, g, w, h, col) {
  const x = W.x(g.x), y = W.y(g.y);
  if (x > 30 && y > 120 && x < w - 30 && y < h - 160) return;
  const a = Math.atan2(y - h / 2, x - w / 2), r = Math.min(w, h) * .36, ax = w / 2 + Math.cos(a) * r, ay = h / 2 + Math.sin(a) * r;
  ctx.save(); ctx.translate(ax, ay); ctx.rotate(a); ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-8, -11); ctx.lineTo(-3, 0); ctx.lineTo(-8, 11); ctx.closePath(); ctx.fill(); ctx.restore();
}
function drawHero(dt) {
  const cv = $('#hc'); if (!cv.offsetParent) return;
  if (!demo || (demo.phase === 'over' && demo.phaseT > 0)) { if (demo && demo.phase === 'over') { demo.overT = (demo.overT || 0) + dt; if (demo.overT < 2.5) { } else newDemo(); } else newDemo(); }
  if (demo.phase !== 'over') { let l = dt * 1.6; while (l > 0) { const d = Math.min(.1, l); E.step(demo, d); l -= d; } }
  const evs = demo.events.splice(0);
  const { ctx, w, h } = fit(cv), sc = Math.min(w / 175, h / 150) * 1.05;
  const W = view(0, -8, sc, w, h), t = performance.now() / 1000;
  drawMap(ctx, demo.map, W, t);
  drawZone(ctx, W, demo.center, demo.radius, '#ffd23f', true);
  for (const e of demo.ents) { const x = W.x(e.x), y = W.y(e.y); if (e.type === 'fruit') fruit(ctx, x, y, Math.max(4, sc * 1.1), e.v, t); else itemTok(ctx, x, y, Math.max(7, sc * 1.9), e.kind, t); }
  let gi = 0;
  for (const p of demo.players) {
    if (p.dead) continue;
    const R = Math.max(6, sc * 2.2), x = W.x(p.x), y = W.y(p.y);
    if (p.role === 'ghost') ghost(ctx, x, y, R, GHOST[gi++ % 5], p.hd, t, p.down ? 'eyes' : null); else if (p.role) pac(ctx, x, y, R, p.hd, t);
    if (p.st.frozen) { ctx.strokeStyle = '#bff3ff'; ctx.strokeRect(x - R * 1.3, y - R * 1.3, R * 2.6, R * 2.6); }
  }
  for (const ev of evs) if (ev.type === 'kill' || ev.type === 'freeze') { const p = E.P(demo, ev.p); burstHero.push({ x: p.x, y: p.y, life: 1, col: ev.type === 'kill' ? '#ff4d5e' : '#7fe3ff' }); }
  for (const b of burstHero) { b.life -= dt; ctx.strokeStyle = b.col; ctx.globalAlpha = Math.max(0, b.life); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(W.x(b.x), W.y(b.y), (1 - b.life) * 30 + 6, 0, TAU); ctx.stroke(); }
  ctx.globalAlpha = 1; burstHero = burstHero.filter(b => b.life > 0);
}
let burstHero = [];
function drawLobby(now) {
  if (ON.code) { drawNetLobby(now); return; }
  const cv = $('#lc'); if (!cv.offsetParent || !lob) return;
  const { ctx, w, h } = fit(cv), gp = cfg.mode === 'gps';
  const M = gp ? E.makeMap(1, 480, true) : mapFor(cfg.place);
  const sc = Math.min(w, h) / ((cfg.radius + 70) * 2.1), W = view(cfg.off.x, cfg.off.y, sc, w, h);
  drawMap(ctx, M, W, 0); drawZone(ctx, W, cfg.off, cfg.radius, E.games[cfg.gid].color, true);
  lob.list.forEach((p, i) => {
    const a = p.isMe ? 2.2 : p.a, d = p.isMe ? cfg.radius + 40 : p.dd;
    const x = W.x(cfg.off.x + Math.cos(a) * d), y = W.y(cfg.off.y + Math.sin(a) * d);
    ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(x, y, p.isMe ? 7 : 5, 0, TAU); ctx.fill();
    ctx.strokeStyle = p.col; ctx.globalAlpha = .5 - (now / 1500 + i * .3) % 1 * .5; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 6 + (now / 1500 + i * .3) % 1 * 18, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
    ctx.fillStyle = '#e8ecff'; ctx.font = '12px -apple-system,sans-serif'; ctx.textAlign = 'center'; ctx.fillText(p.isMe ? '你' : p.name, x, y - 10);
  });
  // 推送波纹
  const r = ((now / 1000) % 2.5) / 2.5;
  ctx.strokeStyle = `rgba(255,210,63,${.5 * (1 - r)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(W.x(cfg.off.x), W.y(cfg.off.y), r * Math.max(w, h) * .7, 0, TAU); ctx.stroke();
}

/* ---------- 页面切换 ---------- */
let cur = 'store';
function show(id) {
  cur = id; $$('.scr').forEach(s => s.classList.toggle('on', s.id === id));
  window.scrollTo(0, 0);
  if (id === 'store') { renderStore(); schedulePush(); }
}
addEventListener('resize', () => { if (cur === 'create') drawCreate(); });
function boot(data) {
  if (data && data.cfg) { try { cfg = Object.assign(cfg, data.cfg, { mode: 'sim' }); } catch (e) { } }
  show('store'); requestAnimationFrame(t => { lastT = t; frame(t); });
  const m = /room=([A-Za-z0-9]{4})/.exec(location.hash || ''); if (m && SA) setTimeout(() => netJoinPrompt(m[1].toUpperCase()), 300);
}
window.LBS_DEBUG = () => ({ S, me, LOG, logCsv, ON, NS });   // 测试和排查用
if (hot) hot.snapshot(() => ({ cfg }));
hot && hot.ready ? hot.ready(boot) : boot(hot && hot.data || {});
}
