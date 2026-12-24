/* 走出去 · 联机层（Firebase Realtime Database）
 * 只做三件事：登录（匿名）、读写数据库、地理格子编码。房间和对局逻辑在 app.js。
 * 测试时可以用 window.LBS_NET_ADAPTER 注入一个内存版数据库。
 */
(function (G) {
'use strict';
const SDK = 'https://www.gstatic.com/firebasejs/10.14.1/';
const clean = v => v === undefined ? null : JSON.parse(JSON.stringify(v));

function loadScript(src) {
  return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('加载失败 ' + src)); document.head.appendChild(s); });
}

// Firebase 版适配器：所有路径都是 'rooms/ABCD/pos/uid' 这样的字符串
function firebaseAdapter(cfg) {
  let db = null, uid = null;
  return {
    async init() {
      if (!G.firebase) { await loadScript(SDK + 'firebase-app-compat.js'); await loadScript(SDK + 'firebase-auth-compat.js'); await loadScript(SDK + 'firebase-database-compat.js'); }
      const app = G.firebase.apps.length ? G.firebase.app() : G.firebase.initializeApp(cfg);
      const cred = await app.auth().signInAnonymously();
      uid = cred.user.uid; db = app.database();
      return uid;
    },
    uid: () => uid,
    set: (p, v) => db.ref(p).set(clean(v)),
    update: (p, v) => db.ref(p).update(clean(v)),
    remove: p => db.ref(p).remove(),
    push: (p, v) => { const r = db.ref(p).push(); r.set(clean(v)); return r.key; },
    get: p => db.ref(p).once('value').then(s => s.val()),
    on(p, cb) { const r = db.ref(p), f = s => cb(s.val()); r.on('value', f, e => cb(null, e)); return () => r.off('value', f); },
    onChild(p, cb) { const r = db.ref(p), f = s => cb(s.key, s.val()); r.on('child_added', f, () => { }); return () => r.off('child_added', f); },
    onDisconnectRemove: p => db.ref(p).onDisconnect().remove(),
    cancelDisconnect: p => db.ref(p).onDisconnect().cancel(),
    serverTime: () => G.firebase.database.ServerValue.TIMESTAMP
  };
}

/* geohash：把经纬度变成格子，「附近的房间」按格子查 */
const B32 = '0123456789bcdefghjkmnpqrstuvwxyz';
function geohash(lat, lng, len) {
  let la = [-90, 90], lo = [-180, 180], h = '', bit = 0, ch = 0, even = true;
  while (h.length < len) {
    const r = even ? lo : la, v = even ? lng : lat, mid = (r[0] + r[1]) / 2;
    if (v >= mid) { ch = ch * 2 + 1; r[0] = mid; } else { ch = ch * 2; r[1] = mid; }
    even = !even;
    if (++bit === 5) { h += B32[ch]; bit = 0; ch = 0; }
  }
  return h;
}
// 自己所在格子加周围一圈（5 位约 5 公里一格）
function cellsAround(lat, lng) {
  const set = new Set();
  for (const dy of [-.035, 0, .035]) for (const dx of [-.05, 0, .05]) set.add(geohash(lat + dy, lng + dx / Math.max(.2, Math.cos(lat * Math.PI / 180)), 5));
  return [...set];
}

const CODE_CH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({ length: 4 }, () => CODE_CH[Math.floor(Math.random() * CODE_CH.length)]).join('');

const NET = {
  ready: false, uid: null, a: null, err: null,
  configured: () => !!(G.LBS_NET_ADAPTER || (G.FIREBASE_CONFIG && G.FIREBASE_CONFIG.apiKey && G.FIREBASE_CONFIG.databaseURL)),
  async init() {
    if (NET.ready) return NET.uid;
    NET.a = G.LBS_NET_ADAPTER || firebaseAdapter(G.FIREBASE_CONFIG);
    NET.uid = await NET.a.init(); NET.ready = true; return NET.uid;
  },
  geohash, cellsAround, newCode, clean
};
G.LBSNET = NET;
})(window);
