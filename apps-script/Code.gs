/* 우리반 증권거래소 — 앱스 스크립트 (자동 생성) */
/* 우리반 증권거래소 — 칠판·패드 연결 규칙 (앱스 스크립트와 시험용 가짜 서버가 같이 씀)
   칠판(교사 화면)이 게임의 주인이다. 서버는 칠판 상태를 패드에 나눠 주고, 패드 주문을 칠판에 넘겨 줄 뿐이다. */
var SERVER = (function () {
  function hash(s) { var h = 5381; s = String(s); for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }
  function okCode(c) { return /^[0-9]{4,6}$/.test(String(c || '')); }
  function handle(DB, q, now) {
    var code = String(q.code || '');
    if (!okCode(code)) return { err: 'code' };
    var meta = DB.get('m:' + code);
    if (q.a === 'open') {
      if (!q.key || String(q.key).length < 12) return { err: 'key' };
      if (meta && meta.kh !== hash(q.key) && now - meta.at < 6 * 3600000) return { err: 'taken' };
      DB.put('m:' + code, { kh: hash(q.key), at: now });
      DB.putC('q:' + code, []);
      return { ok: 1, now: now };
    }
    if (!meta) return { err: 'nogame' };
    var teacher = q.key && hash(q.key) === meta.kh;
    if (q.a === 'push') {
      if (!teacher) return { err: 'key' };
      if (q.st) { q.st.sAt = now; DB.put('s:' + code, q.st); }
      if (q.priv) for (var t in q.priv) DB.put('n:' + code + ':' + t, q.priv[t]);
      var got = DB.lock(function () { var a = DB.getC('q:' + code) || []; if (a.length) DB.putC('q:' + code, []); return a; });
      var seen = {}, bound = {}, n = (q.st && q.st.teams ? q.st.teams.length : (q.nTeams || 8));
      for (var i = 0; i < n; i++) { seen[i] = DB.seen(code, i); bound[i] = DB.get('b:' + code + ':' + i) ? 1 : 0; }
      return { ok: 1, now: now, inbox: got, seen: seen, bound: bound };
    }
    if (q.a === 'unbind') {
      if (!teacher) return { err: 'key' };
      DB.del('b:' + code + ':' + parseInt(q.team, 10));
      return { ok: 1, now: now };
    }
    var team = parseInt(q.team, 10);
    // 패드 한 대가 처음 고른 모둠에 묶인다. 다른 패드는 선생님이 풀어 줄 때까지 그 모둠을 못 쓴다.
    function bindOk() {
      if (!(team >= 0 && team < 8) || !q.dev) return false;
      var k = 'b:' + code + ':' + team, b = DB.get(k);
      if (!b) { DB.put(k, { dev: String(q.dev).slice(0, 24), at: now }); return true; }
      return b.dev === String(q.dev).slice(0, 24);
    }
    if (q.a === 'pull') {
      var st = DB.get('s:' + code);
      if (!st) return { ok: 1, now: now, wait: 1 };
      var out = { ok: 1, now: now };
      if (team >= 0 && team < (st.teams || []).length) {
        if (!bindOk()) { out.taken = 1; team = -1; } else DB.mark(code, team, now);
      }
      if (q.v !== st.v || out.taken) out.st = st;
      if (team >= 0) out.notes = DB.get('n:' + code + ':' + team) || [];
      return out;
    }
    if (q.a === 'order' || q.a === 'rumor') {
      if (!(team >= 0 && team < 8) || !q.id) return { err: 'bad' };
      if (!bindOk()) return { err: 'taken' };
      var item = { k: q.a, team: team, id: String(q.id).slice(0, 24), at: now, round: parseInt(q.round, 10) || 0 };
      if (q.a === 'order') { item.s = String(q.s || '').slice(0, 12); item.q = Math.max(-9999, Math.min(9999, parseInt(q.q, 10) || 0)); if (!item.q) return { err: 'bad' }; }
      else { item.text = String(q.text || '').slice(0, 30); if (!item.text.trim()) return { err: 'bad' }; }
      DB.mark(code, team, now);
      DB.lock(function () { var a = DB.getC('q:' + code) || []; if (a.length < 300) a.push(item); DB.putC('q:' + code, a); });
      return { ok: 1, now: now };
    }
    return { err: 'what' };
  }
  return { handle: handle, hash: hash };
})();


/* ===== 앱스 스크립트 연결부 =====
   배포: 배포 > 새 배포 > 웹 앱 / 실행: 나 / 액세스: 모든 사용자 */
function cache_() { return CacheService.getScriptCache(); }
function props_() { return PropertiesService.getScriptProperties(); }
var DB = {
  get: function (k) { var v = cache_().get(k); if (v == null) { v = props_().getProperty(k); if (v != null) cache_().put(k, v, 21600); } return v ? JSON.parse(v) : null; },
  put: function (k, o) { var v = JSON.stringify(o); cache_().put(k, v, 21600); props_().setProperty(k, v); },
  del: function (k) { cache_().remove(k); props_().deleteProperty(k); },
  getC: function (k) { var v = cache_().get(k); return v ? JSON.parse(v) : null; },
  putC: function (k, o) { cache_().put(k, JSON.stringify(o), 21600); },
  mark: function (code, t, now) { cache_().put('p:' + code + ':' + t, String(now), 21600); },
  seen: function (code, t) { return Number(cache_().get('p:' + code + ':' + t) || 0); },
  lock: function (fn) { var l = LockService.getScriptLock(); l.waitLock(10000); try { return fn(); } finally { l.releaseLock(); } }
};
// 7일 지난 게임 기록은 새 게임을 열 때 지운다.
function cleanup_(now) {
  var all = props_().getProperties();
  Object.keys(all).forEach(function (k) {
    if (k.indexOf('m:') !== 0) return;
    try { if (now - JSON.parse(all[k]).at > 7 * 86400000) { var c = k.slice(2); Object.keys(all).forEach(function (j) { if (j === k || j === 's:' + c || j.indexOf('n:' + c + ':') === 0 || j.indexOf('b:' + c + ':') === 0) props_().deleteProperty(j); }); } } catch (e) { }
  });
}
function doPost(e) {
  var q = {}; try { q = JSON.parse(e.postData.contents); } catch (err) { }
  var now = Date.now(), res;
  if (q.a === 'open') { try { cleanup_(now); } catch (err) { } }
  try { res = SERVER.handle(DB, q, now); } catch (err) { res = { err: 'server', msg: String(err) }; }
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}
function doGet() { return ContentService.createTextOutput('우리반 증권거래소 서버 작동 중'); }
