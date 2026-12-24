/* 游戏定义：吃豆人 · 夺旗。新游戏照这个格式 E.registerGame({...}) 就能接进商店。 */
(function (E) {
'use strict';
const D = E.dist, hyp = Math.hypot;
const near = (s, p, list, filt) => { let b = null, bd = 1e9; for (const q of list) { if (filt && !filt(q)) continue; const d = D(p, q); if (d < bd) { bd = d; b = q; } } return b ? { o: b, d: bd } : null; };
const shuffle = (s, a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(s.rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const seen = (s, p) => s.players.filter(q => q !== p && E.ok(q) && E.isEnemy(s, p, q) && E.canSee(s, p, q));
function flee(s, p, from) {
  let best = null, bs = -1e9;
  for (let k = 0; k < 10; k++) {
    const a = k / 10 * 6.283 + s.rng() * .3, x = p.x + Math.cos(a) * 22, y = p.y + Math.sin(a) * 22;
    if (!s.map.walkable(x, y) || hyp(x - s.center.x, y - s.center.y) > s.radius - 6) continue;
    const sc = hyp(x - from.x, y - from.y) - (k ? 0 : 0);
    if (sc > bs) { bs = sc; best = { x, y }; }
  }
  return best;
}

/* ============ 吃豆人 · 街区版 ============ */
E.registerGame({
  id: 'pacman', name: '吃豆人 · 街区版', short: '吃豆人', color: '#ffd23f', minPlayers: 3, maxPlayers: 20,
  tagline: '把街区变成迷宫：吃光果子，别被鬼贴身 3 秒。',
  options: [
    { k: 'ghosts', label: '鬼的数量', min: 1, max: 5, def: 2, unit: '个' },
    { k: 'fruit', label: '果子数量', min: 10, max: 80, step: 5, def: 30, unit: '个' },
    { k: 'catchDist', label: '抓捕距离', min: 2, max: 6, def: 3, unit: '米' },
    { k: 'catchHold', label: '贴身多久算抓住', min: 1, max: 5, def: 3, unit: '秒' },
    { k: 'freezeSec', label: '冷冻时长', min: 5, max: 30, step: 5, def: 15, unit: '秒' },
    { k: 'vision', label: '视野', type: 'select', choices: [['all', '全图可见'], ['near', '只看 60 米内']], def: 'all' }
  ],
  roles: { pac: { name: '吃豆人', speed: 2.7, goal: '吃光所有果子。被鬼贴身 3 秒会出局。' }, ghost: { name: '鬼', speed: 2.9, goal: '抓住所有吃豆人，或者拖到时间结束。' } },
  rules: [
    '开局随机分配角色：几个鬼，其余是吃豆人。',
    '地图上刷出果子和道具，走到上面就拿到。吃豆人能吃果子和道具，鬼只能拿道具。',
    '时间内果子吃光，吃豆人赢；鬼抓住所有吃豆人或时间到，鬼赢。',
    '鬼和吃豆人在 3 米内持续 3 秒算抓住。被抓的吃豆人出局，从游戏里消失，不能再吃东西。',
    '冷冻：冻住 5 米内一名对手，定格期间离开定格点 3 秒就出局。',
    '隔空取物：25 米内能拿的东西一次收走。能量豆：吃豆人 10 秒内能反抓鬼，被反抓的鬼要走回鬼屋复活。',
    '离开游戏圈 15 秒算出局。'
  ],
  items: {
    power: { id: 'power', name: '能量豆', desc: '吃豆人吃到后 10 秒内贴身鬼 1.5 秒可以反抓；鬼拿到只能把它销毁。', target: 'none', instant: true,
      use(s, u) { if (u.role === 'pac') { u.st.power = { until: s.t + 10 }; E.ev(s, 'power', { p: u.id }); } else E.ev(s, 'deny', { p: u.id }); } }
  },
  itemSpawn: { every: 22, max: 6, kinds: { freeze: 3, grab: 2, power: 2, shield: 2, invis: 1, radar: 1 } },
  setup(s) {
    const act = shuffle(s, E.active(s).slice());
    const ng = Math.max(1, Math.min(s.opts.ghosts, act.length - 1));
    const me = act.find(p => p.isMe);
    let ghosts = act.slice(0, ng);
    if (me && s.opts.myRole === 'ghost' && !ghosts.includes(me)) ghosts = [me, ...ghosts.slice(0, ng - 1)];
    if (me && s.opts.myRole === 'pac' && ghosts.includes(me)) ghosts = act.filter(p => p !== me).slice(0, ng);
    for (const p of act) { p.role = ghosts.includes(p) ? 'ghost' : 'pac'; p.team = p.role; }
    s.home = E.nearestWalkable(s, s.center.x, s.center.y, true);
    s.fruitTotal = s.opts.fruit; s.fruitLeft = 0;
    for (let i = 0; i < s.opts.fruit; i++) {
      const pt = E.randPoint(s, p => D(p, s.home) > 12 && s.ents.every(e => D(e, p) > 9));
      E.spawn(s, { type: 'fruit', x: pt.x, y: pt.y, v: i % 5 }); s.fruitLeft++;
    }
    for (let i = 0; i < 3; i++) E.spawnItem(s);
  },
  canPickItem: (s, p, k) => true,
  pick: {
    fruit: { by: (s, p) => p.role === 'pac', r: 3,
      on(s, p, e) { e.gone = true; s.fruitLeft--; p.stats.eat++; E.ev(s, 'eat', { p: p.id, x: e.x, y: e.y }); } }
  },
  contacts: [
    { id: 'catch', a: (s, g) => g.role === 'ghost' && !g.st.frozen, b: (s, c) => c.role === 'pac' && !c.st.shield,
      dist: s => s.opts.catchDist, hold: s => s.opts.catchHold,
      fire(s, g, c) { g.stats.catch++; E.kill(s, c, 'caught', g); } },
    { id: 'chomp', a: (s, c) => c.role === 'pac' && c.st.power && !c.st.frozen, b: (s, g) => g.role === 'ghost' && !g.st.shield,
      dist: s => s.opts.catchDist, hold: 1.5,
      fire(s, c, g) { c.stats.catch++; E.kill(s, g, 'chomped', c); } }
  ],
  onKill(s, p) {
    if (p.role === 'pac') { p.alive = false; p.dead = true; p.inv = []; p.st = {}; }
    else { p.down = { x: s.home.x, y: s.home.y }; p.st = {}; }
  },
  checkWin(s) {
    if (s.fruitLeft <= 0) return { winner: 'pac', reason: '果子全部吃光' };
    if (!s.players.some(p => p.role === 'pac' && E.ok(p))) return { winner: 'ghost', reason: '吃豆人全部被抓' };
    if (s.phaseT >= s.opts.time) return { winner: 'ghost', reason: '时间到，果子还没吃完' };
    return null;
  },
  winnerName: w => w === 'pac' ? '吃豆人' : w === 'ghost' ? '鬼' : '无人',
  hud(s, me) {
    const pacs = s.players.filter(p => p.role === 'pac' && !p.out);
    return [['果子', s.fruitLeft + '/' + s.fruitTotal], ['吃豆人', pacs.filter(E.ok).length + '/' + pacs.length]];
  },
  bot(s, p) {
    if (s.phase !== 'play') return null;
    const foes = seen(s, p);
    if (p.role === 'pac') {
      if (p.st.power) { const g = near(s, p, foes, q => !q.down && !q.st.shield); if (g && g.d < 40) return { x: g.o.x, y: g.o.y, sp: 1.1 }; }
      const g = near(s, p, foes, q => !q.down && !q.st.frozen);
      if (g && g.d < 18 && !p.st.shield) { const f = flee(s, p, g.o); if (f) return Object.assign(f, { sp: 1.05 }); }
      const it = near(s, p, s.ents, e => e.type === 'item' && (p.inv.length < 3 || e.kind === 'power'));
      const fr = near(s, p, s.ents, e => e.type === 'fruit');
      if (it && (it.d < 18 || !fr)) return { x: it.o.x, y: it.o.y };
      if (fr) return { x: fr.o.x, y: fr.o.y };
      return null;
    }
    const prey = near(s, p, foes, q => !q.st.shield && !q.st.power);
    if (prey && prey.d < 70) return { x: prey.o.x, y: prey.o.y, sp: prey.d < 10 ? 1.08 : 1 };
    const it = near(s, p, s.ents, e => e.type === 'item' && p.inv.length < 3);
    if (it && it.d < 35) return { x: it.o.x, y: it.o.y };
    if (!p.bt.pt || D(p, p.bt.pt) < 5 || s.t - (p.bt.ptT || 0) > 25) {
      const fr = s.ents.filter(e => e.type === 'fruit');
      p.bt.pt = fr.length ? fr[Math.floor(s.rng() * fr.length)] : E.randPoint(s); p.bt.ptT = s.t;
    }
    return p.bt.pt;
  },
  botAct(s, p) {
    const foes = seen(s, p), inv = p.inv;
    const idx = k => inv.indexOf(k);
    const close = near(s, p, foes, q => !q.down);
    if (idx('freeze') >= 0) {
      const t = E.targets(s, p.id, idx('freeze'));
      if (t.length && (p.role === 'ghost' || (close && close.d < 6))) { E.useItem(s, p.id, idx('freeze'), t[0].id); return; }
    }
    if (p.role === 'pac' && close && close.d < 9 && idx('shield') >= 0) { E.useItem(s, p.id, idx('shield')); return; }
    if (p.role === 'pac' && close && close.d < 20 && idx('invis') >= 0) { E.useItem(s, p.id, idx('invis')); return; }
    if (idx('grab') >= 0 && E.grabList(s, p).length >= (p.role === 'pac' ? 2 : 1)) { E.useItem(s, p.id, idx('grab')); return; }
    if (idx('radar') >= 0 && !foes.length) E.useItem(s, p.id, idx('radar'));
  }
});

/* ============ 夺旗 · 街区攻防 ============ */
const half = (s, p) => ((p.x - s.center.x) * s.ax + (p.y - s.center.y) * s.ay) < 0 ? 'red' : 'blue';
const lineDist = (s, p) => Math.abs((p.x - s.center.x) * s.ax + (p.y - s.center.y) * s.ay);
E.ctfHalf = half;
E.registerGame({
  id: 'ctf', name: '夺旗 · 街区攻防', short: '夺旗', color: '#ff4d5e', minPlayers: 4, maxPlayers: 20,
  tagline: '两队各藏一面旗、埋下陷阱，越过中线把对方的旗带回家。',
  options: [
    { k: 'prepSec', label: '布阵时间', min: 20, max: 120, step: 10, def: 40, unit: '秒' },
    { k: 'caps', label: '夺几次旗获胜', min: 1, max: 3, def: 1, unit: '次' },
    { k: 'traps', label: '每人陷阱', min: 0, max: 3, def: 1, unit: '个' },
    { k: 'reveal', label: '敌旗显形距离', min: 5, max: 30, step: 5, def: 15, unit: '米' },
    { k: 'tagHold', label: '贴身多久算抓住', min: 1, max: 5, def: 3, unit: '秒' },
    { k: 'freezeSec', label: '陷阱冻结时长', min: 5, max: 30, step: 5, def: 12, unit: '秒' },
    { k: 'vision', label: '视野', type: 'select', choices: [['near', '只看 60 米内'], ['all', '全图可见']], def: 'near' }
  ],
  roles: { red: { name: '红队', speed: 2.8, goal: '布阵时藏好旗、埋陷阱；开打后找到蓝旗带回红方半场。' }, blue: { name: '蓝队', speed: 2.8, goal: '布阵时藏好旗、埋陷阱；开打后找到红旗带回蓝方半场。' } },
  rules: [
    '分红蓝两队，游戏圈按中线一分为二。',
    '布阵阶段：每队走到自己半场的某个位置插旗，每人可以在脚下埋陷阱。对方看不到你的旗和陷阱。',
    '开打后越过中线去找敌旗。走到敌旗 15 米内它才显形，平时只有冷热提示。',
    '在自己半场贴身敌人 3 秒就抓住他，他要走回自己的大本营复活；扛着的旗当场掉落。',
    '踩中敌方陷阱会被冻住，定格期间离开定格点 3 秒就被淘汰回营。',
    '把敌旗扛回自己半场得 1 分。掉落的旗 30 秒没人碰就自动回家，己方摸到也立刻回家。',
    '先拿到目标分数的队赢；时间到比分数，平分算平局。'
  ],
  isEnemy: (s, a, b) => a.team !== b.team,
  prepSec: s => s.opts.prepSec,
  itemSpawn: { every: 30, max: 5, kinds: { radar: 3, sweep: 2, shield: 2, freeze: 2 },
    where: s => E.randPoint(s, p => lineDist(s, p) < s.radius * .45) },
  setup(s) {
    const a = s.rng() * 6.283; s.ax = Math.cos(a); s.ay = Math.sin(a);
    const act = shuffle(s, E.active(s).slice());
    const me = act.find(p => p.isMe);
    if (me) { act.splice(act.indexOf(me), 1); act.unshift(me); }
    act.forEach((p, i) => { p.team = p.role = i % 2 ? 'blue' : 'red'; p.traps = s.opts.traps; });
    s.base = {};
    for (const t of ['red', 'blue']) {
      const sg = t === 'red' ? -1 : 1;
      s.base[t] = E.nearestWalkable(s, s.center.x + s.ax * sg * s.radius * .72, s.center.y + s.ay * sg * s.radius * .72, true);
    }
    s.score = { red: 0, blue: 0 }; s.flag = {};
    s.captain = { red: act.find(p => p.team === 'red').id, blue: act.find(p => p.team === 'blue').id };
    for (const p of act) if (p.isBot) {
      p.bt.plan = E.randPoint(s, q => half(s, q) === p.team && lineDist(s, q) > 18, s.radius * .7);
      p.job = s.rng() < .62 ? 'atk' : 'def';
    }
  },
  clampMe(s, p) {                  // 模拟模式：布阵阶段不能越过中线
    if (s.phase !== 'prep' || !p.team) return;
    if (half(s, p) !== p.team) { const d = (p.x - s.center.x) * s.ax + (p.y - s.center.y) * s.ay, sg = p.team === 'red' ? -1 : 1; p.x -= s.ax * (d - sg * .5); p.y -= s.ay * (d - sg * .5); }
  },
  actions(s, p) {
    if (s.phase !== 'prep' || !E.ok(p)) return [];
    const a = [], own = half(s, p) === p.team && p.inside, road = !E.spawnOk(s, p.x, p.y);
    if (s.captain[p.team] === p.id && !s.flag[p.team]) a.push({ id: 'flag', label: '在脚下插旗', ok: own && lineDist(s, p) > 15 && !road, why: road ? '这里离马路太近，换个地方' : '要在自己半场、离中线 15 米以上' });
    if (p.traps > 0) a.push({ id: 'trap', label: `在脚下埋陷阱（剩 ${p.traps}）`, ok: own && !road, why: road ? '这里离马路太近，换个地方' : '只能埋在自己半场' });
    return a;
  },
  act(s, pid, id) {
    const p = E.P(s, pid), ac = this.actions(s, p).find(x => x.id === id);
    if (!ac || !ac.ok) return { ok: false, msg: ac ? ac.why : '现在不能这么做' };
    if (id === 'flag') { s.flag[p.team] = E.spawn(s, { type: 'flag', team: p.team, x: p.x, y: p.y, home: { x: p.x, y: p.y }, carrier: null, dropT: null }); E.ev(s, 'flagSet', { p: p.id, team: p.team }); }
    if (id === 'trap') { p.traps--; E.spawn(s, { type: 'trap', team: p.team, x: p.x, y: p.y, seen: {} }); E.ev(s, 'trapSet', { p: p.id }); }
    return { ok: true };
  },
  prepTick(s) {
    for (const p of s.players) if (p.isBot && E.ok(p) && p.bt.plan && D(p, p.bt.plan) < 3) {
      if (s.captain[p.team] === p.id && !s.flag[p.team]) this.act(s, p.id, 'flag');
      else if (p.traps > 0) { this.act(s, p.id, 'trap'); p.bt.plan = E.randPoint(s, q => half(s, q) === p.team && lineDist(s, q) > 5 && lineDist(s, q) < s.radius * .6); }
      else p.bt.plan = null;
    }
  },
  endPrep(s) {
    for (const t of ['red', 'blue']) if (!s.flag[t]) { const b = s.base[t]; s.flag[t] = E.spawn(s, { type: 'flag', team: t, x: b.x, y: b.y, home: { x: b.x, y: b.y }, carrier: null, dropT: null }); E.ev(s, 'flagAuto', { team: t }); }
  },
  entVisible(s, v, e) {
    if (e.type === 'trap') return e.team === v.team || !!(e.seen && e.seen[v.team]);
    if (e.type === 'flag') return e.team === v.team || !!e.carrier || e.dropT != null || !!v.st.reveal || D(v, e) <= s.opts.reveal;
    return true;
  },
  pick: {
    flag: { by: (s, p, e) => !e.carrier && (p.team !== e.team || e.dropT != null), r: 3, grab: false,
      on(s, p, e) {
        if (p.team === e.team) { e.x = e.home.x; e.y = e.home.y; e.dropT = null; E.ev(s, 'flagHome', { team: e.team, p: p.id }); return; }
        e.carrier = p.id; e.dropT = null; E.ev(s, 'flagTaken', { team: e.team, p: p.id });
      } },
    trap: { by: (s, p, e) => p.team !== e.team && !p.st.shield, r: 3, grab: false,
      on(s, p, e) { e.gone = true; E.freeze(s, p, s.opts.freezeSec, null, 'trap'); E.ev(s, 'trap', { p: p.id, x: e.x, y: e.y }); } }
  },
  contacts: [
    { id: 'tag', a: (s, a) => !a.st.frozen && half(s, a) === a.team, b: (s, b, a) => b.team !== a.team && !b.st.shield && half(s, b) === a.team,
      dist: 3, hold: s => s.opts.tagHold,
      fire(s, a, b) { a.stats.catch++; E.kill(s, b, 'tagged', a); } }
  ],
  onKill(s, p) {
    for (const t in s.flag) { const f = s.flag[t]; if (f && f.carrier === p.id) { f.carrier = null; f.x = p.x; f.y = p.y; f.dropT = s.t; E.ev(s, 'flagDrop', { team: t, x: p.x, y: p.y }); } }
    p.down = { x: s.base[p.team].x, y: s.base[p.team].y }; p.st = {};
  },
  tick(s) {
    for (const t in s.flag) {
      const f = s.flag[t]; if (!f) continue;
      if (f.carrier) {
        const c = E.P(s, f.carrier); f.x = c.x; f.y = c.y;
        if (half(s, c) === c.team) { s.score[c.team]++; c.stats.cap++; f.carrier = null; f.x = f.home.x; f.y = f.home.y; E.ev(s, 'score', { team: c.team, p: c.id }); }
      } else if (f.dropT != null && s.t - f.dropT > 30) { f.x = f.home.x; f.y = f.home.y; f.dropT = null; E.ev(s, 'flagHome', { team: t }); }
    }
  },
  checkWin(s) {
    for (const t of ['red', 'blue']) if (s.score[t] >= s.opts.caps) return { winner: t, reason: (t === 'red' ? '红队' : '蓝队') + '把敌旗带回了家' };
    if (s.phaseT >= s.opts.time) {
      const r = s.score.red, b = s.score.blue;
      return { winner: r > b ? 'red' : b > r ? 'blue' : null, reason: `时间到，比分 ${r} : ${b}` };
    }
    return null;
  },
  winnerName: w => w === 'red' ? '红队' : w === 'blue' ? '蓝队' : '平局',
  hud(s, me) {
    const h = [['红', s.score.red || 0], ['蓝', s.score.blue || 0]];
    if (me && me.team && s.phase === 'play') {
      const f = s.flag[me.team === 'red' ? 'blue' : 'red'];
      if (f) { const d = D(me, f); h.push(['敌旗', f.carrier === me.id ? '在你手上' : d < 15 ? '就在附近' : d < 40 ? '很近' : d < 80 ? '靠近了' : '很远']); }
    }
    return h;
  },
  bot(s, p) {
    if (s.phase === 'prep') return p.bt.plan || null;
    if (s.phase !== 'play') return null;
    const enemy = p.team === 'red' ? 'blue' : 'red', myFlag = s.flag[p.team], ef = s.flag[enemy];
    if (ef && ef.carrier === p.id) {               // 扛旗：走最近的路线越过中线
      const d = (p.x - s.center.x) * s.ax + (p.y - s.center.y) * s.ay, sg = p.team === 'red' ? -1 : 1;
      return Object.assign(E.nearestWalkable(s, p.x - s.ax * (d - sg * 10), p.y - s.ay * (d - sg * 10)), { sp: 1.1 });
    }
    const foes = seen(s, p);
    // 己方旗被扛走：全员追
    if (myFlag && myFlag.carrier) { const c = E.P(s, myFlag.carrier); if (E.canSee(s, p, c) || D(p, c) < 60) return { x: c.x, y: c.y, sp: 1.08 }; }
    if (myFlag && myFlag.dropT != null && D(p, myFlag) < 60) return myFlag;
    const intr = near(s, p, foes, q => half(s, q) === p.team);
    if (intr && half(s, p) === p.team && (intr.d < 14 || (p.job === 'def' && D(intr.o, myFlag || s.base[p.team]) < 40))) return { x: intr.o.x, y: intr.o.y, sp: 1.05 };
    if (p.job === 'def') {
      if (!p.bt.pt || D(p, p.bt.pt) < 4) { const c = myFlag || s.base[p.team]; const a = s.rng() * 6.28; p.bt.pt = E.nearestWalkable(s, c.x + Math.cos(a) * 18, c.y + Math.sin(a) * 18); }
      return p.bt.pt;
    }
    if (ef && E.entVisible(s, p, ef)) return ef;
    const thr = near(s, p, foes, q => half(s, q) === q.team && !q.st.frozen);
    if (thr && thr.d < 16 && half(s, p) !== p.team) { const f = flee(s, p, thr.o); if (f) return Object.assign(f, { sp: 1.05 }); }
    if (!p.bt.pt || D(p, p.bt.pt) < 5 || s.t - (p.bt.ptT || 0) > 30) {
      const b = s.base[enemy];
      p.bt.pt = s.rng() < .5 ? E.randPoint(s, q => half(s, q) === enemy && D(q, b) < 40) : E.randPoint(s, q => half(s, q) === enemy); p.bt.ptT = s.t;
    }
    return p.bt.pt;
  },
  botAct(s, p) {
    const i = k => p.inv.indexOf(k);
    if (i('freeze') >= 0) { const t = E.targets(s, p.id, i('freeze')); if (t.length) { E.useItem(s, p.id, i('freeze'), t[0].id); return; } }
    if (i('radar') >= 0 && half(s, p) !== p.team) { E.useItem(s, p.id, i('radar')); return; }
    if (i('sweep') >= 0 && half(s, p) !== p.team) { E.useItem(s, p.id, i('sweep')); return; }
    const f = s.flag[p.team === 'red' ? 'blue' : 'red'];
    if (i('shield') >= 0 && f && f.carrier === p.id) E.useItem(s, p.id, i('shield'));
  }
});

/* 即将上线：框架已支持，规则还在做。商店里展示用。 */
E.upcoming = [
  { id: 'zombie', name: '丧尸围城', color: '#7bdc6b', tagline: '一个丧尸开局，被贴身就变丧尸，撑到天亮的人赢。', parts: '贴身触发 + 角色转换' },
  { id: 'detective', name: '街头侦探', color: '#b07bff', tagline: '线索散落在街区，凶手混在玩家里。', parts: '隐藏角色 + 线索拾取' },
  { id: 'paint', name: '领地涂色', color: '#3de0ff', tagline: '走过的街道染成队伍颜色，面积大的队赢。', parts: '轨迹记录 + 面积计分' }
];
})(typeof module !== 'undefined' && module.exports ? require('./engine.js') : window.LBS);
