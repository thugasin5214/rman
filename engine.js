/* 走出去 · 真人 LBS 游戏规则引擎（原型）
 * 纯逻辑，不碰 DOM：浏览器里挂到 window.LBS，Node 里 module.exports。
 * 一局游戏 = 游戏定义(def) + 通用引擎：
 *   角色 roles · 可拾取物 pick · 道具库 items · 状态 statuses
 *   贴身触发 contacts(距离+停留时长) · 胜负 checkWin · AI bot
 * 坐标：米，x 向东，y 向北，原点为地图中心。
 */
(function (G) {
'use strict';
const E = { games: {}, items: {}, version: '0.1' };
const hyp = Math.hypot;
E.dist = (a, b) => hyp(a.x - b.x, a.y - b.y);
E.rng = function (seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
};
E.registerGame = d => (E.games[d.id] = d);
E.registerItem = d => (E.items[d.id] = d);
const val = (v, s) => typeof v === 'function' ? v(s) : v;

/* ---------- 地图：程序生成的街区（真实 App 换成高德 / Mapbox 的路网与建筑轮廓） ---------- */
E.makeMap = function (seed, half, blank) {
  const rng = E.rng(seed * 7 + 13), cell = 3, n = Math.ceil(half * 2 / cell);
  half = n * cell / 2;
  const blocks = [], parts = [], xs = [], ys = [], trees = [];
  if (!blank) {
    const lines = arr => { let p = -half - rng() * 30; while (p < half) { const w = rng() < .25 ? 14 : 9; arr.push({ p, w }); p += w + 40 + rng() * 36; } };
    lines(xs); lines(ys);
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
      const x0 = xs[i].p + xs[i].w, x1 = xs[i + 1].p, y0 = ys[j].p + ys[j].w, y1 = ys[j + 1].p;
      const r = rng(), kind = r < .58 ? 'bld' : r < .84 ? 'park' : 'plaza';
      const b = { x0, y0, x1, y1, kind };
      if (kind === 'bld') {
        const m = 4, gap = 6, vert = (x1 - x0) > (y1 - y0);
        let cnt = 1 + Math.floor(rng() * 3);
        const len = (vert ? x1 - x0 : y1 - y0) - 2 * m;
        let seg = (len - gap * (cnt - 1)) / cnt;
        if (seg < 10) { cnt = 1; seg = len; }
        for (let k = 0; k < cnt; k++) {
          const a = (vert ? x0 : y0) + m + k * (seg + gap);
          const pt = vert ? { x0: a, x1: a + seg, y0: y0 + m, y1: y1 - m } : { x0: x0 + m, x1: x1 - m, y0: a, y1: a + seg };
          pt.h = .3 + rng() * .7; parts.push(pt);
        }
      } else if (kind === 'park') {
        const k = Math.floor((x1 - x0) * (y1 - y0) / 160);
        for (let q = 0; q < k; q++) trees.push({ x: x0 + 3 + rng() * (x1 - x0 - 6), y: y0 + 3 + rng() * (y1 - y0 - 6), r: 1.2 + rng() * 1.6 });
      }
      blocks.push(b);
    }
  }
  const walk = new Uint8Array(n * n).fill(1);
  for (const p of parts) {
    const i0 = Math.max(0, Math.floor((p.x0 + half) / cell)), i1 = Math.min(n - 1, Math.floor((p.x1 + half) / cell));
    const j0 = Math.max(0, Math.floor((p.y0 + half) / cell)), j1 = Math.min(n - 1, Math.floor((p.y1 + half) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const cx = (i + .5) * cell - half, cy = (j + .5) * cell - half;
      if (cx > p.x0 && cx < p.x1 && cy > p.y0 && cy < p.y1) walk[j * n + i] = 0;
    }
  }
  const M = { seed, half, cell, n, walk, blocks, parts, xs, ys, trees, blank: !!blank };
  M.ci = x => Math.floor((x + half) / cell);
  M.cc = i => (i + .5) * cell - half;
  M.walkable = (x, y) => {
    const i = M.ci(x), j = M.ci(y);
    return i >= 0 && j >= 0 && i < n && j < n && walk[j * n + i] === 1;
  };
  // 广度优先距离场：从目标点出发，扩到 Bot 所在格就停；Bot 沿距离递减方向走
  const q = new Int32Array(n * n);
  M.field = (tx, ty, fx, fy, d) => {
    d = d || new Int32Array(n * n); d.fill(-1);
    const cl = v => Math.min(n - 1, Math.max(0, v));
    const i = cl(M.ci(tx)), j = cl(M.ci(ty)), stop = fx == null ? -1 : cl(M.ci(fy)) * n + cl(M.ci(fx));
    let h = 0, t = 0; d[j * n + i] = 0; q[t++] = j * n + i;
    while (h < t) {
      const c = q[h++];
      if (c === stop) break;
      const ci = c % n, cj = (c / n) | 0, dc = d[c] + 1;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = ci + di, nj = cj + dj;
        if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue;
        const k = nj * n + ni;
        if (d[k] >= 0 || !walk[k]) continue;
        if (di && dj && (!walk[cj * n + ni] || !walk[nj * n + ci])) continue;
        d[k] = dc; q[t++] = k;
      }
    }
    return d;
  };
  M.next = (fd, x, y) => {
    const ci = M.ci(x), cj = M.ci(y);
    if (ci < 0 || cj < 0 || ci >= n || cj >= n) return null;
    let best = fd[cj * n + ci], bi = -1, bj = -1;
    if (best < 0) best = 1e9;
    if (best === 0) return null;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ni = ci + di, nj = cj + dj;
      if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue;
      const v = fd[nj * n + ni];
      if (v >= 0 && v < best) { best = v; bi = ni; bj = nj; }
    }
    return bi < 0 ? null : { x: M.cc(bi), y: M.cc(bj) };
  };
  M.move = (p, dx, dy) => {
    if (!M.walkable(p.x, p.y)) { p.x += dx; p.y += dy; return; }
    if (M.walkable(p.x + dx, p.y + dy)) { p.x += dx; p.y += dy; }
    else if (M.walkable(p.x + dx, p.y)) p.x += dx;
    else if (M.walkable(p.x, p.y + dy)) p.y += dy;
  };
  return M;
};

/* ---------- 一局的创建 ---------- */
E.defaults = def => {
  const o = { time: 300, vision: 'all', visionRange: 60, outGrace: 15, freezeSec: 15 };
  for (const op of def.options || []) o[op.k] = op.def;
  return o;
};
E.create = function (gid, c) {
  const def = E.games[gid];
  const opts = Object.assign(E.defaults(def), c.opts || {});
  const s = {
    def, gid, opts, seed: c.seed, rng: E.rng(c.seed * 31 + 7),
    map: c.map || E.makeMap(c.seed, c.half || 480, c.blank),
    center: c.center || { x: 0, y: 0 }, radius: c.radius,
    t: 0, phase: 'walkin', phaseT: 0, walkin: c.walkin == null ? 60 : c.walkin,
    tol: c.tol || 1.5, players: [], ents: [], events: [], holds: {},
    winner: null, reason: '', nid: 1, nextItem: 0, score: {}, autoStart: c.autoStart !== false
  };
  for (const p of c.players) s.players.push(Object.assign({
    x: 0, y: 0, hd: 0, alive: true, out: false, down: null, dead: false,
    role: null, team: null, inv: [], st: {}, stats: { eat: 0, catch: 0, item: 0, cap: 0 }, outT: 0, bt: {}, inside: false
  }, p));
  return s;
};
E.ev = (s, type, d) => s.events.push(Object.assign({ type, t: s.t }, d));
E.P = (s, id) => s.players.find(p => p.id === id);
E.active = s => s.players.filter(p => !p.out);
E.ok = p => p && !p.out && p.alive && !p.down;
E.isEnemy = (s, a, b) => s.def.isEnemy ? s.def.isEnemy(s, a, b) : a.team !== b.team;
E.inside = (s, p) => hyp(p.x - s.center.x, p.y - s.center.y) <= s.radius;
E.spawn = (s, e) => { e.id = 'e' + (s.nid++); s.ents.push(e); return e; };
// 能不能在这里放东西：可走，且不在禁区（真实马路等，由 map.spawnOk 提供）
E.spawnOk = (s, x, y) => s.map.walkable(x, y) && (!s.map.spawnOk || s.map.spawnOk(x, y));
E.randPoint = function (s, pred, maxR, tries) {
  const R = maxR == null ? s.radius - 6 : maxR;
  for (let pass = 0; pass < 2; pass++) for (let k = 0; k < (tries || 400); k++) {
    const a = s.rng() * Math.PI * 2, r = Math.sqrt(s.rng()) * R;
    const p = { x: s.center.x + Math.cos(a) * r, y: s.center.y + Math.sin(a) * r };
    if ((pass ? s.map.walkable(p.x, p.y) : E.spawnOk(s, p.x, p.y)) && (!pred || pred(p))) return p;
  }
  return { x: s.center.x, y: s.center.y };
};
E.nearestWalkable = function (s, x, y, spawn) {
  const ok = spawn ? (px, py) => E.spawnOk(s, px, py) : (px, py) => s.map.walkable(px, py);
  if (ok(x, y)) return { x, y };
  for (let r = 3; r < 80; r += 3) for (let a = 0; a < 16; a++) {
    const px = x + Math.cos(a / 16 * Math.PI * 2) * r, py = y + Math.sin(a / 16 * Math.PI * 2) * r;
    if (ok(px, py)) return { x: px, y: py };
  }
  return spawn ? E.nearestWalkable(s, x, y) : { x, y };
};
// 禁区更新后，把已经在禁区里的果子、道具挪走（旗子和陷阱是玩家放的，不动）
E.relocateBlocked = function (s) {
  let n = 0;
  for (const e of s.ents) if ((e.type === 'fruit' || e.type === 'item') && !E.spawnOk(s, e.x, e.y)) {
    const p = E.randPoint(s, q => s.ents.every(o => o === e || E.dist(o, q) > 6)); e.x = p.x; e.y = p.y; n++;
  }
  return n;
};

/* ---------- 状态（通用，所有游戏共用） ---------- */
E.freeze = function (s, t, sec, by, cause) {
  t.st.frozen = { until: s.t + sec, ax: t.x, ay: t.y, mv: 0, grace: 3, by: by ? by.id : null, cause: cause || 'freeze' };
  E.ev(s, 'freeze', { p: t.id, by: by ? by.id : null, cause: cause || 'freeze' });
};
E.kill = function (s, p, cause, by) {
  delete p.st.frozen;
  E.ev(s, 'kill', { p: p.id, by: by ? by.id : null, cause });
  s.def.onKill(s, p, cause, by);
  for (const k in s.holds) if (s.holds[k].a === p.id || s.holds[k].b === p.id) delete s.holds[k];
};
E.canSee = function (s, v, t) {
  if (t === v) return true;
  if (t.out) return false;
  if (t.dead) return false;                       // 出局者从游戏里消失
  if (!E.isEnemy(s, v, t)) return true;
  if (t.down) return true;                        // 倒地（鬼回巢 / 回营复活）始终可见
  if (t.st.invis) return false;
  if (v.st.reveal) return true;
  if (s.opts.vision === 'all') return true;
  return E.dist(v, t) <= s.opts.visionRange;
};
E.entVisible = (s, v, e) => s.def.entVisible ? s.def.entVisible(s, v, e) : true;

/* ---------- 道具 ---------- */
E.itemDef = (s, k) => (s.def.items && s.def.items[k]) || E.items[k];
E.targets = function (s, pid, slot) {
  const p = E.P(s, pid), it = E.itemDef(s, p.inv[slot]);
  if (!it || it.target !== 'player') return [];
  return s.players.filter(t => t !== p && E.ok(t) && E.dist(p, t) <= it.range && it.valid(s, p, t))
    .map(t => ({ id: t.id, name: t.name, d: E.dist(p, t) })).sort((a, b) => a.d - b.d);
};
E.useItem = function (s, pid, slot, tid) {
  const p = E.P(s, pid);
  if (s.phase !== 'play' || !E.ok(p)) return { ok: false, msg: '现在不能用道具' };
  if (p.st.frozen) return { ok: false, msg: '冻住时不能用道具' };
  const k = p.inv[slot], it = E.itemDef(s, k);
  if (!it) return { ok: false, msg: '没有这个道具' };
  let t = null;
  if (it.target === 'player') {
    t = E.P(s, tid);
    if (!E.ok(t) || t === p) return { ok: false, msg: '选一个目标' };
    if (E.dist(p, t) > it.range) return { ok: false, msg: `目标超出 ${it.range} 米` };
    if (!it.valid(s, p, t)) return { ok: false, msg: '不能对这个人用' };
  }
  if (it.check) { const m = it.check(s, p); if (m) return { ok: false, msg: m }; }
  const r = it.use(s, p, t) || {};
  p.inv.splice(slot, 1);
  E.ev(s, 'use', { p: p.id, item: k, target: t ? t.id : null, n: r.n });
  return Object.assign({ ok: true }, r);
};
E.pickItem = function (s, p, e) {
  const it = E.itemDef(s, e.kind);
  if (s.def.canPickItem && !s.def.canPickItem(s, p, e.kind)) return false;
  if (it.instant) { e.gone = true; it.use(s, p, null); E.ev(s, 'pick', { p: p.id, item: e.kind, x: e.x, y: e.y }); return true; }
  if (p.inv.length >= 3) return false;
  e.gone = true; p.inv.push(e.kind); p.stats.item++;
  E.ev(s, 'pick', { p: p.id, item: e.kind, x: e.x, y: e.y });
  return true;
};
// 某个东西能不能被这个人拾取（走到上面，或被隔空取物）
E.pickRule = (s, p, e) => {
  if (e.gone) return null;
  if (e.type === 'item') return (!s.def.canPickItem || s.def.canPickItem(s, p, e.kind)) && (E.itemDef(s, e.kind).instant || p.inv.length < 3) ? { r: 3, on: () => E.pickItem(s, p, e) } : null;
  const rule = s.def.pick && s.def.pick[e.type];
  if (!rule || !rule.by(s, p, e)) return null;
  return { r: val(rule.r, s) || 3, on: () => rule.on(s, p, e), grab: rule.grab !== false };
};

/* ---------- 主循环 ---------- */
E.step = function (s, dt) {
  if (s.phase === 'over') return;
  s.t += dt; s.phaseT += dt;
  const def = s.def;
  for (const p of s.players) p.inside = E.inside(s, p);

  if (s.phase === 'walkin') {
    for (const p of s.players) if (p.isBot) botMove(s, p, dt, walkTarget(s, p), 1.6);
    const all = E.active(s).every(p => p.inside);
    if (s.phaseT >= s.walkin || (all && s.autoStart && s.phaseT > 1)) E.start(s);
    return;
  }
  // 状态到期 + 冷冻判定
  for (const p of s.players) {
    for (const k in p.st) {
      const st = p.st[k];
      if (st.until != null && s.t >= st.until) { delete p.st[k]; E.ev(s, 'statusEnd', { p: p.id, st: k }); }
    }
    const f = p.st.frozen;
    if (f && E.ok(p)) {
      const off = hyp(p.x - f.ax, p.y - f.ay) > s.tol;
      if (off) { f.mv += dt; if (f.mv >= f.grace) { E.kill(s, p, 'moved-frozen'); continue; } }
      else f.mv = 0;
    }
    if (p.down && hyp(p.x - p.down.x, p.y - p.down.y) < 6) {
      p.down = null; p.st.shield = { until: s.t + 5 };
      E.ev(s, 'revive', { p: p.id });
    }
  }
  // AI
  for (const p of s.players) {
    if (!p.isBot || p.out || p.dead) continue;
    if (p.st.frozen) continue;                         // Bot 守规矩：冻住就不动
    if (p.down) { botMove(s, p, dt, p.down, 1); continue; }
    const g = def.bot ? def.bot(s, p) : null;
    if (g) botMove(s, p, dt, g, g.sp || 1);
    if (s.phase === 'play' && def.botAct && s.t - (p.bt.act || 0) > .7) { p.bt.act = s.t; def.botAct(s, p); }
  }
  if (s.phase === 'prep') {
    if (def.prepTick) def.prepTick(s, dt);
    if (s.phaseT >= val(def.prepSec, s)) { if (def.endPrep) def.endPrep(s); s.phase = 'play'; s.phaseT = 0; E.ev(s, 'play'); }
    return;
  }
  // 越界：离开游戏圈超过 outGrace 秒出局
  for (const p of s.players) {
    if (!E.ok(p)) { p.outT = 0; continue; }
    if (!p.inside) { p.outT += dt; if (p.outT >= s.opts.outGrace) { p.outT = 0; E.kill(s, p, 'left-area'); } }
    else p.outT = 0;
  }
  // 拾取
  for (const e of s.ents) {
    if (e.gone) continue;
    for (const p of s.players) {
      if (!E.ok(p) || p.st.frozen) continue;
      const r = E.pickRule(s, p, e);
      if (r && E.dist(p, e) <= r.r) { r.on(); if (e.gone) break; }
    }
  }
  s.ents = s.ents.filter(e => !e.gone);
  // 贴身触发：两人在 dist 米内持续 hold 秒
  const live = {};
  for (const c of def.contacts || []) {
    const d = val(c.dist, s), hold = val(c.hold, s);
    for (const a of s.players) {
      if (!E.ok(a) || !c.a(s, a)) continue;
      for (const b of s.players) {
        if (a === b || !E.ok(b) || !c.b(s, b, a)) continue;
        const key = c.id + ':' + a.id + ':' + b.id;
        if (E.dist(a, b) <= d) {
          const h = s.holds[key] || (s.holds[key] = { rule: c.id, a: a.id, b: b.id, t: 0, need: hold });
          h.t += dt; live[key] = 1;
          if (h.t >= hold) { delete s.holds[key]; delete live[key]; c.fire(s, a, b); }
        }
      }
    }
  }
  for (const k in s.holds) if (!live[k]) delete s.holds[k];
  if (def.tick) def.tick(s, dt);
  // 道具刷新
  const sp = def.itemSpawn;
  if (sp && s.t >= s.nextItem) {
    s.nextItem = s.t + sp.every;
    if (s.ents.filter(e => e.type === 'item').length < sp.max) E.spawnItem(s);
  }
  const w = def.checkWin(s);
  if (w) E.end(s, w.winner, w.reason);
};
E.spawnItem = function (s) {
  const sp = s.def.itemSpawn, ks = Object.keys(sp.kinds);
  let tot = 0; for (const k of ks) tot += sp.kinds[k];
  let r = s.rng() * tot, kind = ks[0];
  for (const k of ks) { r -= sp.kinds[k]; if (r <= 0) { kind = k; break; } }
  const pt = sp.where ? sp.where(s) : E.randPoint(s, p => s.ents.every(e => E.dist(e, p) > 8));
  E.spawn(s, { type: 'item', kind, x: pt.x, y: pt.y });
  E.ev(s, 'spawn', { item: kind, x: pt.x, y: pt.y });
};
E.start = function (s) {
  for (const p of s.players) if (!p.inside) { p.out = true; E.ev(s, 'late', { p: p.id }); }
  const act = E.active(s);
  if (act.length < (s.def.minPlayers || 2)) { E.end(s, null, '按时进场的人数不够，这局取消'); return; }
  s.def.setup(s);
  s.phase = s.def.prepSec ? 'prep' : 'play'; s.phaseT = 0;
  s.nextItem = s.t + 4;
  E.ev(s, 'start');
};
E.end = function (s, winner, reason) { s.phase = 'over'; s.winner = winner; s.reason = reason; E.ev(s, 'over', { winner, reason }); };
E.left = s => s.phase === 'walkin' ? s.walkin - s.phaseT : s.phase === 'prep' ? val(s.def.prepSec, s) - s.phaseT : s.opts.time - s.phaseT;

/* ---------- Bot 移动：沿距离场走，带墙体滑动 ---------- */
function walkTarget(s, p) {
  if (!p.bt.wt) { const a = s.rng() * 6.283, r = Math.sqrt(s.rng()) * s.radius * .7; p.bt.wt = E.nearestWalkable(s, s.center.x + Math.cos(a) * r, s.center.y + Math.sin(a) * r); }
  return p.bt.wt;
}
function botMove(s, p, dt, g, mult) {
  const role = s.def.roles && s.def.roles[p.role];
  const speed = (p.speed || (role && role.speed) || 2.6) * (mult || 1);
  const d = hyp(g.x - p.x, g.y - p.y);
  if (d < .4) return;
  const b = p.bt, M = s.map;
  let tx = g.x, ty = g.y;
  if (d > 4 && !M.blank) {
    const moved = !b.g || hyp(b.g.x - g.x, b.g.y - g.y) > Math.max(6, d * .25);
    let nx = b.fd && !moved ? M.next(b.fd, p.x, p.y) : null;
    if (!nx || s.t - (b.ft || -9) > 2.5) {
      b.g = { x: g.x, y: g.y }; b.ft = s.t + s.rng() * .5;
      b.fd = M.field(g.x, g.y, p.x, p.y, b.fd); nx = M.next(b.fd, p.x, p.y);
    }
    if (nx) { tx = nx.x; ty = nx.y; }
  }
  const dx = tx - p.x, dy = ty - p.y, l = hyp(dx, dy) || 1, st = Math.min(speed * dt, l);
  p.hd = Math.atan2(dy, dx);
  s.map.move(p, dx / l * st, dy / l * st);
}
E.moveMe = function (s, p, vx, vy, dt, free) {
  if (!vx && !vy) return;
  p.hd = Math.atan2(vy, vx);
  if (free) { p.x += vx * dt; p.y += vy * dt; return; }
  s.map.move(p, vx * dt, vy * dt);
  if (s.def.clampMe) s.def.clampMe(s, p);
};

/* ---------- 标准道具库：任何游戏都可启用 ---------- */
E.registerItem({ id: 'freeze', name: '冷冻', desc: '冻住 5 米内一名对手。被冻的人位置定格，离开定格点 3 秒就出局。', target: 'player', range: 5,
  valid: (s, u, t) => E.isEnemy(s, u, t) && !t.st.shield && !t.st.frozen,
  use(s, u, t) { E.freeze(s, t, s.opts.freezeSec || 15, u); } });
E.registerItem({ id: 'grab', name: '隔空取物', desc: '把 25 米内能拿的果子和道具一次全收走，不用走过去。', target: 'none', range: 25,
  check(s, u) { return E.grabList(s, u).length ? null : '25 米内没有能拿的东西'; },
  use(s, u) { const l = E.grabList(s, u); for (const x of l) { E.ev(s, 'grabfx', { p: u.id, x: x.e.x, y: x.e.y }); x.r.on(); } return { n: l.length }; } });
E.grabList = (s, u) => s.ents.filter(e => E.dist(u, e) <= 25).map(e => ({ e, r: E.pickRule(s, u, e) })).filter(x => x.r && x.r.grab !== false && (x.e.type !== 'item' || !E.itemDef(s, x.e.kind).instant || true));
E.registerItem({ id: 'invis', name: '隐身', desc: '20 秒内对手地图上看不到你。', target: 'none', use(s, u) { u.st.invis = { until: s.t + 20 }; } });
E.registerItem({ id: 'radar', name: '雷达', desc: '12 秒内看到所有对手（隐身的除外），夺旗里还能看到敌旗。', target: 'none', use(s, u) { u.st.reveal = { until: s.t + 12 }; } });
E.registerItem({ id: 'shield', name: '护盾', desc: '15 秒内不会被抓、被冻、踩中陷阱。', target: 'none', use(s, u) { u.st.shield = { until: s.t + 15 }; } });
E.registerItem({ id: 'sweep', name: '探雷', desc: '让 40 米内的敌方陷阱对你的队伍现形。', target: 'none',
  use(s, u) { let n = 0; for (const e of s.ents) if (e.type === 'trap' && e.team !== u.team && E.dist(u, e) <= 40) { e.seen = e.seen || {}; e.seen[u.team] = 1; n++; } return { n }; } });

if (typeof module !== 'undefined' && module.exports) module.exports = E;
G.LBS = E;
})(typeof window !== 'undefined' ? window : globalThis);
