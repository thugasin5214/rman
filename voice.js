/* 走出去 · 语音播报和震动的「台词」：只决定说什么、什么时候说、用哪种震动，不碰界面和声音。
 * 浏览器里挂到 window.LBSVOICE，Node 里 module.exports，方便单独测试。
 * 每条播报：{ text, pri, hap }
 *   pri 0 普通（正在说话就排队，队里旧的普通播报会被挤掉）· 1 重要（排到最前）· 2 紧急（打断正在说的）
 *   hap 震动类型：tick / item / danger / hit / round / warn（见 HAPTIC）
 */
(function (G) {
'use strict';
const hyp = Math.hypot, PI = Math.PI;

// 震动节奏（毫秒，震-停-震…）。iPhone 的 Safari 不支持震动，界面层会改用提示音。
const HAPTIC = {
  tick: [25],                         // 吃到果子
  item: [40, 50, 40],                 // 拿到道具、进圈
  warn: [60],                         // 被贴身时每隔一下
  danger: [300, 120, 300],            // 对手靠近
  hit: [700],                         // 被抓、被冻
  round: [120, 70, 120, 70, 120]      // 开局、开打、得分、结束
};

const norm = a => { a %= 2 * PI; if (a > PI) a -= 2 * PI; if (a <= -PI) a += 2 * PI; return a; };

// 相对方向：hd 是我面朝的地图角（东=0，逆时针，弧度）；没有朝向时按东南西北报
function relDir(me, t, hd) {
  const dx = t.x - me.x, dy = t.y - me.y;
  const ang = Math.atan2(dy, dx);
  if (hd == null || isNaN(hd)) {
    const b = ((90 - ang * 180 / PI) % 360 + 360) % 360;   // 北=0 顺时针
    return ['北边', '东北方', '东边', '东南方', '南边', '西南方', '西边', '西北方'][Math.round(b / 45) % 8];
  }
  const r = norm(ang - hd) * 180 / PI, a = Math.abs(r), side = r > 0 ? '左' : '右';
  if (a <= 22.5) return '正前方';
  if (a <= 67.5) return side + '前方';
  if (a <= 112.5) return side + '边';
  if (a <= 157.5) return side + '后方';
  return '正后方';
}
function distTxt(d) {
  if (d < 4) return '就在脚边';
  if (d < 100) return Math.max(5, Math.round(d / 5) * 5) + ' 米';
  if (d < 1000) return Math.round(d / 10) * 10 + ' 米';
  return (d / 1000).toFixed(1) + ' 公里';
}
const where = (me, t, hd, d) => { d = d == null ? hyp(t.x - me.x, t.y - me.y) : d; return d < 4 ? '就在脚边' : `在你${relDir(me, t, hd)} ${distTxt(d)}`; };
const timeTxt = s => s >= 60 ? (s % 60 ? `${Math.floor(s / 60)} 分 ${s % 60} 秒` : `${s / 60} 分钟`) : `${s} 秒`;

function create(E, o) {
  o = o || {};
  const st = {
    every: o.every || 20,          // 定时播报间隔（秒）
    nextMain: 3, mainN: 0, phase: null, inside: null, frozen: false, held: {}, danger: {}, lastDanger: -99,
    said: {}, noHdSaid: false, outWarn: -99, fruitSaid: null
  };
  const nm = (S, id) => { const p = E.P(S, id); return p ? (p.isMe ? '你' : p.name) : '有人'; };
  const itemName = (S, k) => { const d = E.itemDef(S, k); return d ? d.name : k; };
  const team = t => t === 'red' ? '红队' : '蓝队';
  const visibleFoes = (S, me) => S.players.filter(q => q !== me && E.ok(q) && E.isEnemy(S, me, q) && E.canSee(S, me, q));
  const nearest = (me, list) => { let b = null, bd = 1e9; for (const q of list) { const d = hyp(q.x - me.x, q.y - me.y); if (d < bd) { bd = d; b = q; } } return b ? { o: b, d: bd } : null; };

  // 现在谁对我有威胁（靠近要提醒），以及提醒时怎么说
  function threats(S, me) {
    if (!E.ok(me) || S.phase !== 'play' || me.st.shield) return [];
    const foes = visibleFoes(S, me);
    if (S.gid === 'pacman') {
      if (me.role === 'pac') return me.st.power ? [] : foes.filter(q => q.role === 'ghost' && !q.st.frozen).map(q => ({ q, txt: '鬼' }));
      return foes.filter(q => q.role === 'pac' && q.st.power).map(q => ({ q, txt: '有能量豆的吃豆人' }));
    }
    if (S.gid === 'ctf' && E.ctfHalf) {   // 只有在敌方半场才会被抓
      if (E.ctfHalf(S, me) === me.team) return [];
      return foes.filter(q => !q.st.frozen && E.ctfHalf(S, q) === q.team).map(q => ({ q, txt: '敌人' }));
    }
    return foes.map(q => ({ q, txt: '对手' }));
  }

  // 定时播报的主句：现在该往哪走
  function mainLine(S, me, hd) {
    const ph = S.phase;
    if (me.out || me.dead || ph === 'over') return null;
    if (me.st.frozen && E.ok(me)) return `冻住了，还有 ${Math.max(1, Math.ceil(me.st.frozen.until - S.t))} 秒，站着别动`;
    if (ph === 'walkin') {
      if (me.inside) return `你已在游戏区里，入场还剩 ${Math.max(0, Math.ceil(E.left(S)))} 秒`;
      const dc = hyp(me.x - S.center.x, me.y - S.center.y) - S.radius;
      return `游戏区在你${relDir(me, S.center, hd)}，还差 ${distTxt(Math.max(1, dc))}，入场还剩 ${Math.max(0, Math.ceil(E.left(S)))} 秒`;
    }
    if (me.down) return `复活点${where(me, me.down, hd)}`;
    if (!me.inside) return `你在游戏区外，圈在你${relDir(me, S.center, hd)}，赶紧回去`;
    if (S.gid === 'pacman') {
      if (me.role === 'pac') {
        const fr = nearest(me, S.ents.filter(e => e.type === 'fruit' && E.entVisible(S, me, e)));
        const it = nearest(me, S.ents.filter(e => e.type === 'item' && E.entVisible(S, me, e)));
        const parts = [];
        if (me.st.power) {
          const g = nearest(me, visibleFoes(S, me).filter(q => q.role === 'ghost' && !q.st.shield));
          if (g) parts.push(`能量豆还有 ${Math.max(1, Math.ceil(me.st.power.until - S.t))} 秒，鬼${where(me, g.o, hd, g.d)}，去反抓`);
        }
        if (fr) parts.push(`果子${where(me, fr.o, hd, fr.d)}`);
        if (it && it.d < 35 && (!fr || it.d < fr.d)) parts.push(`道具${itemName(S, it.o.kind)}${where(me, it.o, hd, it.d)}`);
        if (st.mainN % 3 === 0 && S.fruitTotal) parts.push(`还剩 ${S.fruitLeft} 个果子`);
        return parts.join('，') || null;
      }
      const pc = nearest(me, visibleFoes(S, me).filter(q => q.role === 'pac' && !q.st.power));
      const it = nearest(me, S.ents.filter(e => e.type === 'item' && E.entVisible(S, me, e)));
      const parts = [];
      if (pc) parts.push(`最近的吃豆人${where(me, pc.o, hd, pc.d)}`);
      else parts.push('附近没看到吃豆人');
      if (it && (it.d < 35 || !pc)) parts.push(`道具${itemName(S, it.o.kind)}${where(me, it.o, hd, it.d)}`);
      if (st.mainN % 3 === 0 && S.fruitTotal) parts.push(`果子还剩 ${S.fruitLeft} 个`);
      return parts.join('，');
    }
    if (S.gid === 'ctf') {
      const half = E.ctfHalf(S, me), enemy = me.team === 'red' ? 'blue' : 'red';
      const sideP = sg => ({ x: S.center.x + S.ax * sg * S.radius * .45, y: S.center.y + S.ay * sg * S.radius * .45 });
      const homeP = sideP(me.team === 'red' ? -1 : 1), foeP = sideP(me.team === 'red' ? 1 : -1);
      if (ph === 'prep') {
        if (half !== me.team) return `布阵阶段不能越过中线，本方半场在你${relDir(me, homeP, hd)}`;
        return S.captain && S.captain[me.team] === me.id && !(S.flag && S.flag[me.team]) ? '布阵中，你是旗手，找个隐蔽的地方插旗' : '布阵中，可以在脚下埋陷阱';
      }
      const ef = S.flag && S.flag[enemy], mf = S.flag && S.flag[me.team];
      if (ef && ef.carrier === me.id) {
        // 到中线的距离
        const dl = Math.abs((me.x - S.center.x) * S.ax + (me.y - S.center.y) * S.ay);
        return `你扛着敌旗，本方半场在你${relDir(me, homeP, hd)}，离中线大约 ${distTxt(Math.max(1, dl))}，快跑`;
      }
      const parts = [];
      if (mf && mf.carrier) { const c = E.P(S, mf.carrier); if (c && E.canSee(S, me, c)) parts.push(`我方旗被 ${c.name} 扛着，${where(me, c, hd)}`); else parts.push('我方旗被扛走了'); }
      if (ef && !ef.carrier) {
        const d = hyp(ef.x - me.x, ef.y - me.y);
        if (E.entVisible(S, me, ef)) parts.push(`敌旗${where(me, ef, hd, d)}`);
        else parts.push(`敌旗${d < 40 ? '很近了' : d < 80 ? '靠近了' : '还很远'}`);
      } else if (ef && ef.carrier) parts.push(`敌旗在${nm(S, ef.carrier)}手上`);
      if (half === me.team) parts.push(`敌方半场在你${relDir(me, foeP, hd)}`);
      parts.push(`比分 红 ${S.score.red || 0} 比 蓝 ${S.score.blue || 0}`);
      return parts.join('，');
    }
    return null;
  }

  // 每帧（或每零点几秒）调用一次：返回要说的话
  function tick(S, me, hd, now) {
    const out = [], t = S.t, ph = S.phase;
    if (!S || !me) return out;
    // 进圈
    if (st.inside === false && me.inside && (ph === 'walkin' || st.phase === 'walkin')) out.push({ text: '进圈了', pri: 1, hap: 'item' });
    st.inside = me.inside; st.phase = ph;
    // 时间节点
    const left = Math.ceil(E.left(S));
    const marks = ph === 'play' ? [180, 120, 60, 30, 10] : ph === 'walkin' && !me.inside ? [60, 30, 10] : ph === 'prep' ? [30, 10] : [];
    for (const m of marks) {
      const k = ph + m;
      if (left <= m && left > m - 3 && !st.said[k] && (ph !== 'play' || S.opts.time > m + 20)) {
        st.said[k] = 1;
        out.push({ text: ph === 'play' ? `还剩 ${timeTxt(m)}` : ph === 'prep' ? `布阵还剩 ${m} 秒` : `入场还剩 ${m} 秒，还没进圈`, pri: 1, hap: m <= 10 ? 'warn' : null });
      }
    }
    // 被贴身（快被抓了）
    const held = {};
    for (const k in S.holds) {
      const h = S.holds[k];
      if (h.b === me.id) { held[k] = 1; if (!st.held[k]) out.push({ text: `${nm(S, h.a)}贴着你，快跑`, pri: 2, hap: 'danger' }); }
    }
    st.held = held;
    // 对手靠近：进 18 米提醒一次，拉开到 28 米外才算解除
    const live = {};
    for (const { q, txt } of threats(S, me)) {
      const d = hyp(q.x - me.x, q.y - me.y);
      if (st.danger[q.id]) { if (d < 28) live[q.id] = 1; continue; }
      if (d < 18) {
        live[q.id] = 1;
        if (t - st.lastDanger > 4) { st.lastDanger = t; out.push({ text: `注意，${txt}${where(me, q, hd, d)}`, pri: 2, hap: 'danger' }); }
      }
    }
    st.danger = live;
    // 圈外警告（开打后），每 6 秒一次
    if (ph === 'play' && E.ok(me) && !me.inside && t - st.outWarn > 6) {
      st.outWarn = t;
      out.push({ text: `出圈了，圈在你${relDir(me, S.center, hd)}，${Math.max(1, Math.ceil(S.opts.outGrace - me.outT))} 秒内回去`, pri: 2, hap: 'warn' });
      st.nextMain = Math.max(st.nextMain, t + 6);
    }
    // 定时主句
    if (t >= st.nextMain && ph !== 'over') {
      const busy = out.some(x => x.pri >= 1);
      if (!busy) {
        let line = mainLine(S, me, hd);
        if (line && hd == null && !st.noHdSaid) { st.noHdSaid = true; line = '还没拿到你的朝向，先按东南西北报。' + line; }
        if (line) out.push({ text: line, pri: 0 });
        st.mainN++;
      }
      st.nextMain = t + (ph === 'walkin' && !me.inside ? Math.min(st.every, 15) : st.every);
    }
    return out;
  }

  // 游戏事件
  function ev(e, S, me) {
    const p = e.p ? E.P(S, e.p) : null, mine = !!(p && p.isMe), byMe = e.by != null && e.by === me.id;
    switch (e.type) {
      case 'start': {
        if (me.out) return [{ text: '入场时间到了，你没进圈，只能观战', pri: 2, hap: 'round' }];
        const r = me.role && S.def.roles[me.role];
        st.nextMain = S.t + 6;
        if (S.gid === 'ctf') return [{ text: `开始布阵，你是${team(me.team)}${S.captain && S.captain[me.team] === me.id ? '，你是旗手，去本方半场插旗' : ''}`, pri: 2, hap: 'round' }];
        return [{ text: `开始了，你是${r ? r.name : '玩家'}。${me.role === 'ghost' ? '去抓吃豆人' : '去吃果子，躲开鬼'}`, pri: 2, hap: 'round' }];
      }
      case 'play': st.nextMain = S.t + 5; return [{ text: '布阵结束，开打，去对面找旗', pri: 2, hap: 'round' }];
      case 'eat': if (!mine) return []; return S.fruitLeft > 0 && S.fruitLeft <= 5 ? [{ text: `吃到了，还剩 ${S.fruitLeft} 个`, pri: 0, hap: 'tick' }] : [{ hap: 'tick' }];
      case 'pick': return mine ? [{ text: `拿到${itemName(S, e.item)}`, pri: 1, hap: 'item' }] : [];
      case 'use': return mine && e.n != null ? [{ text: `收走 ${e.n} 个`, pri: 0 }] : [];
      case 'power':
        if (mine) return [{ text: '能量豆，10 秒内贴住鬼就能反抓', pri: 1, hap: 'item' }];
        if (me.role === 'ghost' && E.ok(me)) return [{ text: `${p.name}吃了能量豆，快躲开`, pri: 2, hap: 'danger' }];
        return [];
      case 'freeze':
        if (mine) return [{ text: `你被冻住了，站着别动 ${Math.max(1, Math.round((me.st.frozen ? me.st.frozen.until - S.t : 0)))} 秒`, pri: 2, hap: 'hit' }];
        if (byMe) return [{ text: `冻住了${p.name}`, pri: 1, hap: 'item' }];
        return [];
      case 'kill': {
        const txt = { caught: `被${nm(S, e.by)}抓住了`, chomped: `被${nm(S, e.by)}反抓，走回鬼屋复活`, 'moved-frozen': '冻住时乱动，出局了', 'left-area': '离开游戏区太久，出局了', tagged: `被${nm(S, e.by)}抓住，走回大本营复活` }[e.cause] || '出局了';
        if (mine) return [{ text: '你' + txt, pri: 2, hap: 'hit' }];
        if (byMe) return [{ text: `抓住了${p.name}`, pri: 1, hap: 'round' }];
        return [];
      }
      case 'revive': return mine ? [{ text: '复活了，有 5 秒护盾', pri: 1, hap: 'item' }] : [];
      case 'flagTaken':
        if (e.p === me.id) return [{ text: '拿到敌旗了，快跑回本方半场', pri: 2, hap: 'round' }];
        if (e.team === me.team) return [{ text: `我方旗被${nm(S, e.p)}扛走了`, pri: 2, hap: 'danger' }];
        return [{ text: `${nm(S, e.p)}扛起了敌旗`, pri: 1 }];
      case 'flagDrop': return [{ text: `${e.team === me.team ? '我方' : '敌方'}旗掉在地上了`, pri: 1 }];
      case 'flagHome': return [{ text: `${e.team === me.team ? '我方' : '敌方'}旗回到原位`, pri: 0 }];
      case 'score': return [{ text: `${team(e.team)}得分，红 ${S.score.red || 0} 比 蓝 ${S.score.blue || 0}`, pri: 2, hap: 'round' }];
      case 'flagSet': return mine ? [{ text: '旗插好了', pri: 1, hap: 'item' }] : [];
      case 'trapSet': return mine ? [{ text: '陷阱埋好了', pri: 0, hap: 'tick' }] : [];
      case 'reject': return mine && e.msg ? [{ text: e.msg, pri: 1 }] : [];
      case 'over': {
        const w = S.winner, won = w && (me.team === w || me.role === w);
        return [{ text: `游戏结束，${w ? (won ? '你们赢了' : S.def.winnerName(w) + '赢了') : '平局'}。${S.reason || ''}`, pri: 2, hap: 'round' }];
      }
    }
    return [];
  }

  return { st, tick, ev, mainLine, setEvery(s) { st.every = s; } };
}

const V = { HAPTIC, relDir, distTxt, create };
if (typeof module !== 'undefined' && module.exports) module.exports = V;
G.LBSVOICE = V;
})(typeof window !== 'undefined' ? window : globalThis);
