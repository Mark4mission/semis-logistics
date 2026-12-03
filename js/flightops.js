/* 운항 현황(#/flight) · 대시보드 지도 — 에어제타 화물기 실시간 위치(ADS-B) · 인천 접근 · 입출항 기록.
   데이터: Supabase Edge Function semis-logi-adsb(adsb.lol 중계, 2분마다 서버가 기록) — 해석은 js/flightcore.js.
   지도: Leaflet 1.9.4(assets/vendor/leaflet, 필요할 때만 로드) + OpenStreetMap 타일. 관리 항목은 기체 목록(공용 DB fleet)뿐.
   v1.79 지도 도구: 확대 18단계(활주로 · 유도로 구분) · 휠 · 더블클릭 · 손가락은 가리킨 곳 기준(대시보드는 Ctrl/⌘ + 휠 · 트랙패드 벌리기) ·
   내 위치(브라우저 위치 — 화면 안에서만, 저장 · 전송 없음, +/− 는 내 위치가 보이면 그 자리 기준) · 영역 확대(사각형 → 그 영역, Shift + 끌기도).
   v1.81 제자리 갱신: 지도는 지우고 다시 그리지 않고 표지 · 선 · 정보창을 제자리에서 고친다(열어 둔 정보창 · 보던 자리 유지, 지도가 저절로 움직이지 않음).
   v1.81 실시간(현장 웹앱만 — setLive): 서버가 5초마다 이어 보내는 위치(바뀐 기체만)를 받아 표지를 옮기고, 그 사이는 속도 · 방위로 이어 그린다.
     이어 받기를 못 쓰는 망에서는 15초마다 묻는다. 탭이 가려지면 멈춤. 기록 · 입출항은 기존 갱신(실시간 중에는 2분마다)이 맡는다.
   v1.81 처음 화면(setView): 정한 중심 · 반경이 한 화면에 들어오게(현장 웹앱 = 인천 활주로 4개의 가운데 · 반경 5NM).
   v1.83 지상 이동(실시간 지도만 · 10단계부터): 지상에서 움직이는(3kt 이상) 기체는 공항 묶음에 넣지 않고 제자리에 따로 그려 활주 · 유도 움직임을 보여 준다.
     멈춘 뒤 1분이 지나면 묶음(ICN n)으로 들어간다. 착륙 · 이륙 때 표지는 같은 것이 이어진다(색만 바뀜).
   v1.85 주기장: 무료 수신망은 인천에서 착륙 직전에 끊겨 주기 위치를 모르므로, 서버가 인천공항공사 운항 현황(화물기)의 주기장 번호와
     AIP 주기장 좌표를 행(stand)에 붙인다. 묶음 정보창 · 기체 정보창 · 출항 대기 표에 주기장(다른 출발 주기장), 14단계부터 주기장 자리에 기체를 그리고,
     묶음 목록에서 기체를 누르면 그 주기장으로 확대(17단계)해 정보창을 연다. */
"use strict";

(() => {
  const { $, $$, esc, toast, openModal, closeModal, confirmModal, ui, icon } = SeMIS;
  const F = window.SemisFlightCore;
  const MOD = "flight";
  const TITLE = "운항 현황";
  const LEAFLET_VER = "1.9.4";
  const FN_URL = "https://mzyuzrxkdcpzxojenwat.supabase.co/functions/v1/semis-logi-adsb";
  const REFRESH_MS = 60000;
  const TYPES = ["B744", "B763", "B738"];
  const MAX_Z = 18;       // OSM 타일은 19까지 — 18이면 인천 활주로 4개 · 유도로가 또렷이 갈림
  const ME_Z = 15;        // 내 위치로 갈 때 가장 깊은 단계
  const ME_SPAN = 3000;   // 내 위치 둘레로 적어도 3 km 를 보여 줌(오차가 크면 오차 원이 다 들어오게)
  /* 실시간(v1.81) */
  const LIVE_FRESH = 20000;   // 받은 지 · 자료 나이가 이 안이면 '실시간'
  const LIVE_WATCH = 16000;   // 이어 받는 중 이만큼 아무것도 안 오면 끊고 다시 연결
  const LIVE_POLL = 15000;    // 이어 받기를 못 쓰는 망 — 묻는 간격
  const LIVE_BASE = 120000;   // 실시간 수신 중 기본 갱신(입출항 기록 · 기체 목록) 간격
  const LIVE_SHOW = 800;      // 탭이 다시 보인 뒤 이만큼 머물러야 실시간을 이음(창이 깜빡일 때 연결을 여러 번 열지 않게)
  const DR_HOLD = 18000;      // 마지막 위치에서 속도 · 방위로 이어 그리는 한도 — 넘으면 그 자리에 멈춤
  const DR_NEW = 20000;       // 이보다 묵은 위치로는 이어 그리기를 시작하지 않음
  const DR_BLEND = 900;       // 새 위치를 받았을 때 그려진 자리와의 차이를 푸는 시간
  const DR_MIN_GS = 30;       // 이 속도(kt) 아래는 이어 그리지 않음
  const ANIM_MS = 66;
  /* 지상 이동(v1.83) */
  const GND_MOVE_KT = 3;      // 이 속도부터 '움직임'(주기 중 떨림은 0~1kt)
  const GND_LINGER = 60000;   // 마지막으로 움직인 뒤 이만큼은 따로 그림 — 지나면 공항 묶음으로
  const GND_SEEN = 15000;     // 이 안에 받은 위치만 '지금 움직임'으로 침
  const GND_Z = 10;           // 이 단계부터 따로 그림(멀리서 보면 묶음과 겹쳐 지저분함)
  const DR_HOLD_GND = 7000;   // 지상은 이어 그리기를 짧게(자주 서고 꺾으므로)
  /* 주기장(v1.85) — 서버가 인천공항공사 운항 현황(화물기)에서 받은 주기장 번호 + AIP 좌표(행의 stand) */
  const STAND_Z = 14;         // 이 단계부터 주기장을 아는 인천 지상 기체를 주기장 자리에 따로 그림(그 아래는 공항 묶음)
  const STAND_FOCUS_Z = 17;   // 묶음 목록에서 누르면 이 단계로 그 주기장에 맞춤
  /* 지나간 길(v1.90) — 대시보드 · 현장 지도는 최근 1시간(서버 기록 4분 간격 + 실시간 점), 운항 현황은 이륙부터 전부(서버 기록) */
  const TRAIL_MIN = 60;           // 분
  const TRAIL_GAP_LIVE = 15000;   // 실시간 점 간격 — 방향이 10° 넘게 꺾이면 3초 만에도(선회가 각지지 않게)
  const TRAIL_TURN = 10;
  const TRAIL_LIVE_MAX = 600;     // 기체마다 들고 있는 실시간 점 상한
  const TRAIL_TAIL = 250;         // 이어 그리는 표지에 선 끝을 맞추는 간격(ms)

  const state = { ts: 0, err: "", ac: [], events: null, trail: 0, fetchedAt: 0, srcErr: "", ver: 0, busy: null, me: null, fleet: null, auth: true, srvAt: 0, srvRx: 0 };

  /* ── 데이터 ── */
  function fleet() {
    const f = SeMIS.data && SeMIS.data.fleet;
    if (Array.isArray(f) && f.length) return f;
    return Array.isArray(state.fleet) && state.fleet.length ? state.fleet : F.DEFAULT_FLEET;
  }
  /* 위치 서버 출입 — H:drive 는 로그인 세션, 현장 웹앱(flight.html)은 SeMIS.flightAuth() 가 PIN 표를 줌 */
  function authHdr() {
    if (typeof SeMIS.flightAuth === "function") return SeMIS.flightAuth() || {};
    const t = window.SemisSync && SemisSync.auth && typeof SemisSync.auth.token === "function" ? SemisSync.auth.token() : "";
    return t ? { "x-semis-token": t } : {};
  }
  /* 경로 단계 — 0 없음 · 1 최근 1시간(대시보드 · 현장 지도) · 2 이륙부터 전부(운항 현황). 화면에 있는 지도가 정함(부른 쪽이 빠뜨려도 지도가 비지 않게) */
  function trailNeed() {
    if (typeof document === "undefined" || !document) return 0;
    return document.getElementById("fo-page") ? 2 : document.getElementById("dash-flt") ? 1 : 0;
  }
  function load(opts) {
    const o = opts || {};
    const wantTrail = Math.max(o.trail === true ? 2 : Number(o.trail) || 0, trailNeed()), wantEvents = !!o.events;
    const age = Date.now() - state.ts;
    if (!o.force && state.ts && age < 30000 && !state.err && state.trail >= wantTrail && (!wantEvents || state.events)) return Promise.resolve(state);
    if (state.busy) return state.busy;
    state.busy = (async () => {
      try {
        const key = window.SemisSync && SemisSync.ANON;
        const qs = [wantTrail === 2 ? "trail=1" : wantTrail ? "trail=" + TRAIL_MIN : "", wantEvents ? "events=1" : ""].filter(Boolean).join("&");
        /* fetch 에 cache: "no-store" 를 주지 않는다(v1.81.1) — 주면 브라우저가 사전 확인(OPTIONS) 기억도 건너뛰어 요청마다 서버 호출이 2건.
           응답이 Cache-Control: no-store 라 보관되지는 않는다(아래 실시간 요청도 같음) */
        const r = await fetch(FN_URL + (qs ? "?" + qs : ""), {
          headers: Object.assign(key ? { apikey: key, Authorization: "Bearer " + key } : {}, authHdr()) });
        if (r && r.status === 401) {
          state.auth = false;
          if (typeof SeMIS.onFlightAuth === "function") SeMIS.onFlightAuth();
          throw new Error("auth");
        }
        if (!r || !r.ok) throw new Error("HTTP " + (r ? r.status : "-"));
        const j = await r.json();
        if (!j || Array.isArray(j) || !Array.isArray(j.ac)) throw new Error("응답 형식");
        state.auth = true;
        state.ac = j.ac;
        if (Array.isArray(j.fleet)) state.fleet = j.fleet.filter(f => f && /^[0-9a-f]{6}$/.test(String(f.hex)) && typeof f.reg === "string");
        state.fetchedAt = j.fetched_at ? Date.parse(j.fetched_at) : Date.now();
        state.srcErr = j.err || "";
        if (wantEvents) state.events = Array.isArray(j.events) ? j.events : [];
        state.trail = wantTrail;
        const sa = j.now ? Date.parse(j.now) : NaN;
        if (Number.isFinite(sa)) { state.srvAt = sa; state.srvRx = Date.now(); }
        state.err = "";
        liveSync();
      } catch (e) {
        state.err = String((e && e.message) || e);
      } finally {
        state.ts = Date.now();
        state.ver++;
        state.busy = null;
      }
      return state;
    })();
    return state.busy;
  }
  /* 기체 목록 × 서버 상태 → 판정 */
  function model(now) {
    now = now || Date.now();
    const by = {};
    (state.ac || []).forEach(r => { by[F.normHex(r.hex)] = r; });
    const items = fleet().map(f => {
      const row = mergeLive(by[F.normHex(f.hex)] || null, live.rows[F.normHex(f.hex)]);
      const st = F.status(row, now);
      return { f, row, st, fno: row && row.flight ? F.fnoOf(row.flight) : "", dep: F.lastDep(state.events, F.normHex(f.hex)) };
    });
    const of = (c) => items.filter(x => x.st.code === c);
    return {
      items, now,
      appr: of("appr").sort((a, b) => a.st.dHome - b.st.dHome),
      air: of("air"), emg: of("emg"), lost: of("lost"), none: of("none"),
      gnd: of("gnd"), gndHome: of("gnd").filter(x => x.st.at === F.HOME), gndAway: of("gnd").filter(x => x.st.at !== F.HOME)
    };
  }
  const typeName = (it) => F.AC_TYPES[(it.row && it.row.type) || it.f.type] || it.f.model || it.f.type || "";
  const nf = (n) => Number(n).toLocaleString("en-US");
  const altTxt = (r) => (r && r.alt != null ? nf(Math.round(r.alt / 25) * 25) + " ft" : "");
  const gsTxt = (r) => (r && r.gs != null ? Math.round(r.gs) + " kt" : "");
  function whereTxt(it) {
    const st = it.st;
    if (st.code === "gnd") return st.at ? F.aptName(st.at) : "공항 밖 지상";
    if (!st.pos) return "";
    const home = F.apt(F.HOME);
    const near = F.nearestApt(st.pos, 60);
    if (near && near !== F.HOME) return F.aptName(near) + " 부근";
    return "인천 " + F.dir8(F.bearing(home, st.pos)) + "쪽 " + nf(Math.round(st.dHome)) + " km";
  }
  function updText() {
    if (liveFresh()) return "실시간 " + F.kstHM(live.t) + ":" + String(new Date(live.t).getUTCSeconds()).padStart(2, "0");
    if (!state.ts) return "불러오는 중";
    if (state.err && !state.ac.length) return "연결 실패";
    return F.kstHM(state.fetchedAt || state.ts) + " 기준" + (state.err ? " · 갱신 실패" : "");
  }

  /* ── 실시간(v1.81) ──
     서버 한 줄 = [hex, lat, lon, alt, gs, trk, vr, 지상(1 · 0 · null), sqk, 비상, 편명, 위치 나이(초), 수신 나이(초)], 묶음 = { t 기준 시각(ms), a 그 뒤 지난 ms, ac }.
     받은 줄은 기체별로 들고 있다가 model() 이 서버 기록(DB)보다 새로울 때만 덮어쓴다. 시각은 서버 기준(t) 그대로 —
     이어 그리기용 시각(_pl)만 이 기기 시계로 따로 둔다: 위치 시각 + skew(= 받은 때 − (t + a), 기기 시계와 서버 시계의 차이).
     기기 시계가 틀려도 움직임은 맞고, 기본 갱신으로 온 서버 기록에도 같은 식을 써서 두 자료가 번갈아 와도 표지가 끊기지 않는다. */
  const live = { kinds: {}, rows: {}, t: 0, rx: 0, age: 0, skew: null, err: false, on: false, gen: 0, ctrl: null, wake: null,
    mode: "stream", fails: 0, pollUntil: 0, offUntil: 0, got: 0, bytes: 0, msgs: 0, conns: 0,
    move: {},                    // 기체별 마지막으로 지상에서 움직인 때(이 기기 시계) — v1.83
    tr: {} };                    // 기체별 지나간 길 실시간 점 [서버 시각 ms, lat, lon, trk] — v1.90
  const fnum = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const liveFresh = () => !!live.t && Date.now() - live.rx < LIVE_FRESH && live.age < LIVE_FRESH;
  /* 서버 기록 줄에 이어 그리기용 시각을 붙임 — 실시간을 한 번이라도 받은 뒤에만(H:drive 에서는 그대로) */
  function withPl(row) {
    if (!row || live.skew == null || !row.pos_at) return row;
    const t = Date.parse(row.pos_at);
    return Number.isFinite(t) ? Object.assign({}, row, { _pl: t + live.skew }) : row;
  }
  function mergeLive(row, lv) {
    if (!lv) return withPl(row);
    if (row && row.seen_at && !(Date.parse(lv.seen_at) > Date.parse(row.seen_at))) return withPl(row);   // 서버 기록이 더 새로움
    const o = Object.assign({ hex: lv.hex }, row || {});
    if (lv.lat != null && lv.lon != null) { o.lat = lv.lat; o.lon = lv.lon; o.pos_at = lv.pos_at; o._pl = lv._pl; }
    o.gnd = lv.g === 1 ? true : lv.g === 0 ? false : !!(row && row.gnd);                          // 모름 = 직전 상태 유지(서버 기록과 같은 규칙)
    if (o.gnd) o.alt = null; else if (lv.alt != null) o.alt = lv.alt;
    if (lv.gs != null) o.gs = lv.gs;
    if (lv.trk != null) o.trk = lv.trk;
    if (lv.vr != null) o.vr = lv.vr;
    o.sqk = lv.sqk; o.emg = lv.emg;
    if (lv.flight) o.flight = lv.flight;
    o.seen_at = lv.seen_at;
    return o;
  }
  function liveTake(j, rx) {
    if (!j || typeof j.t !== "number" || !Array.isArray(j.ac)) return false;
    if (!(j.t > 0)) return true;                                   // 서버가 아직 원본을 못 받음 — 연결은 살아 있음
    const a = Math.max(0, Number(j.a) || 0);
    j.ac.forEach(r => {
      if (!Array.isArray(r) || typeof r[0] !== "string") return;
      const hex = F.normHex(r[0]);
      if (!/^[0-9a-f]{6}$/.test(hex)) return;
      const sp = fnum(r[11]) == null ? null : r[11] * 1000, sn = (fnum(r[12]) || 0) * 1000;
      const has = fnum(r[1]) != null && fnum(r[2]) != null && sp != null;
      const was = live.rows[hex];
      live.rows[hex] = { hex, lat: has ? r[1] : null, lon: has ? r[2] : null, alt: fnum(r[3]), gs: fnum(r[4]), trk: fnum(r[5]), vr: fnum(r[6]),
        g: r[7] === 1 ? 1 : r[7] === 0 ? 0 : (was ? was.g : null),      // 모름 = 직전에 받은 상태(활주 중 값이 흔들려도 표지가 오락가락하지 않게)
        sqk: r[8] ? String(r[8]).slice(0, 4) : null, emg: r[9] === 1,
        flight: typeof r[10] === "string" && /^[A-Z0-9]{2,8}$/.test(r[10]) ? r[10] : null,
        pos_at: has ? new Date(j.t - sp).toISOString() : null, seen_at: new Date(j.t - sn).toISOString(), _pl: has ? rx - a - sp : null };
      trailLive(hex, live.rows[hex], has ? j.t - sp : null);
    });
    live.t = j.t; live.rx = rx; live.age = a; live.skew = rx - (j.t + a); live.err = !!j.e;
    return true;
  }
  /* 지나간 길 실시간 점(v1.90) — 공중(지상 여부 0)일 때만 15초 간격(꺾이면 3초), 1시간 넘은 점은 버림. 지상(1)이면 비움 = 다음 이륙부터 새로 */
  function trailLive(hex, r, t) {
    if (r.g === 1) { delete live.tr[hex]; return; }
    if (r.g !== 0 || t == null || r.lat == null || r.lon == null) return;
    const a = live.tr[hex] || (live.tr[hex] = []), l = a[a.length - 1];
    if (l && t <= l[0]) return;                                       // 같은 위치를 다시 받음(이어 받기는 바뀐 기체만이지만 묻는 방식은 전체)
    if (l && t - l[0] < TRAIL_GAP_LIVE) {
      const turn = r.trk != null && l[3] != null ? Math.abs(((r.trk - l[3]) % 360 + 540) % 360 - 180) : 0;
      if (!(t - l[0] >= 3000 && turn >= TRAIL_TURN)) return;
    }
    a.push([t, r.lat, r.lon, r.trk]);
    const cut = t - TRAIL_MIN * 60000;
    while (a.length && (a[0][0] < cut || a.length > TRAIL_LIVE_MAX)) a.shift();
  }
  /* 서버 시계로 지금 — 실시간을 받았으면 그 차이로, 아니면 기본 응답의 now 로(기기 시계가 틀려도 1시간 자르기가 맞게) */
  function srvNow() {
    const now = Date.now();
    if (live.skew != null) return now - live.skew;
    return state.srvAt ? state.srvAt + (now - state.srvRx) : now;
  }
  /* 최근 1시간 지나간 길 — 서버 기록(첫 실시간 점보다 앞선 것만) + 실시간 점, 끝은 지금 자리. 점이 없으면 null */
  function recentTrail(it, at) {
    const hex = F.normHex(it.f.hex), cut = srvNow() - TRAIL_MIN * 60000;
    const lv = live.tr[hex] || [], t0 = lv.length ? lv[0][0] : Infinity;
    const pts = [];
    const db = it.row && Array.isArray(it.row.trail) ? it.row.trail : [];
    db.forEach(p => {
      if (!Array.isArray(p) || fnum(p[0]) == null || fnum(p[1]) == null || fnum(p[2]) == null) return;
      const t = p[0] * 1000;
      if (t >= cut && t < t0) pts.push([t, p[1], p[2]]);
    });
    lv.forEach(p => { if (p[0] >= cut) pts.push(p); });
    if (!pts.length) return null;
    const out = [];
    let ref = at[1];
    for (let i = pts.length - 1; i >= 0; i--) { const lo = near(lonN(pts[i][2]), ref); out.unshift([pts[i][1], lo]); ref = lo; }
    out.push(at);
    return out;
  }
  /* 한 묶음에 여러 건이 와도 화면은 한 번만 — 지도 표지 · 접근 목록 글자만 제자리에서 고침 */
  let applyT = 0;
  function liveApply() {
    if (applyT) return;
    applyT = setTimeout(() => { applyT = 0; state.ver++; paintDash(); }, 0);
  }
  const reqHdr = () => {
    const key = window.SemisSync && SemisSync.ANON;
    return Object.assign(key ? { apikey: key, Authorization: "Bearer " + key } : {}, authHdr());
  };
  function authLost() {
    state.auth = false;
    if (typeof SeMIS.onFlightAuth === "function") SeMIS.onFlightAuth();
  }
  const sseData = (blk) => {
    const d = blk.split("\n").filter(l => l.indexOf("data:") === 0).map(l => l.slice(5).trim()).join("");
    if (!d) return null;
    try { return JSON.parse(d); } catch (e) { return null; }
  };
  /* 이어 받기 — 연결 하나로 서버가 끝낼 때(100초 남짓)까지. 돌려주는 값 대신 live.got(받은 건수)으로 성공을 판단 */
  async function liveStream(gen) {
    const ctrl = typeof AbortController === "function" ? new AbortController() : null;
    live.ctrl = ctrl;
    let wd = 0;
    const arm = () => { clearTimeout(wd); wd = setTimeout(() => { if (ctrl) ctrl.abort(); }, LIVE_WATCH); };
    try {
      arm();
      const r = await fetch(FN_URL + "?live=1&stream=1", { headers: reqHdr(), signal: ctrl ? ctrl.signal : undefined });
      if (r && r.status === 401) { authLost(); throw new Error("auth"); }
      if (!r || !r.ok) throw new Error("HTTP " + (r ? r.status : "-"));
      const ct = (r.headers && r.headers.get && r.headers.get("content-type")) || "";
      if (ct.indexOf("text/event-stream") < 0) throw new Error("nolive");           // 서버가 실시간을 모름(이전 판)
      if (!r.body || !r.body.getReader || typeof TextDecoder !== "function") throw new Error("nostream");
      live.conns++;
      const rd = r.body.getReader(), dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const c = await rd.read();
        if (gen !== live.gen) { try { rd.cancel(); } catch (e) { /* 이미 끊김 */ } return; }
        if (c.done) return;
        arm();
        live.bytes += c.value ? c.value.length : 0;
        buf += dec.decode(c.value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const j = sseData(buf.slice(0, i));
          buf = buf.slice(i + 2);
          if (!j) continue;
          if (j.end) { try { rd.cancel(); } catch (e) { /* 이미 끝남 */ } return; }
          if (liveTake(j, Date.now())) { live.got++; live.msgs++; liveApply(); }
        }
        if (buf.length > 65536) throw new Error("big");
      }
    } finally {
      clearTimeout(wd);
      if (live.ctrl === ctrl) live.ctrl = null;
    }
  }
  async function livePoll(gen) {
    const ctrl = typeof AbortController === "function" ? new AbortController() : null;
    live.ctrl = ctrl;
    const wd = setTimeout(() => { if (ctrl) ctrl.abort(); }, 10000);
    try {
      const r = await fetch(FN_URL + "?live=1", { headers: reqHdr(), signal: ctrl ? ctrl.signal : undefined });
      if (r && r.status === 401) { authLost(); throw new Error("auth"); }
      if (!r || !r.ok) throw new Error("HTTP " + (r ? r.status : "-"));
      const j = await r.json();
      if (!j || typeof j.t !== "number" || !Array.isArray(j.ac) || (j.ac.length && !Array.isArray(j.ac[0]))) throw new Error("nolive");
      if (gen !== live.gen) return;
      live.conns++;
      if (liveTake(j, Date.now())) { live.got++; live.msgs++; liveApply(); }
    } finally {
      clearTimeout(wd);
      if (live.ctrl === ctrl) live.ctrl = null;
    }
  }
  function liveWanted() {
    if (typeof document === "undefined" || !document || document.hidden || state.auth === false || typeof fetch !== "function") return false;
    return Object.keys(live.kinds).some(k => live.kinds[k] && maps[k] && maps[k].el.isConnected);
  }
  const liveSleep = (ms) => new Promise(res => {
    const done = () => { clearTimeout(id); if (live.wake === done) live.wake = null; res(); };
    const id = setTimeout(done, ms);
    live.wake = done;
  });
  async function liveLoop() {
    const gen = ++live.gen;
    live.on = true;
    while (gen === live.gen && liveWanted()) {
      const now = Date.now();
      if (now < live.offUntil) { await liveSleep(Math.min(live.offUntil - now, 60000)); continue; }
      const stream = live.mode === "stream" || now >= live.pollUntil;
      let res = "";
      live.got = 0;
      try { await (stream ? liveStream(gen) : livePoll(gen)); } catch (e) { res = String((e && e.message) || e); }
      if (gen !== live.gen) return;
      if (res === "auth") break;
      if (res === "nolive") { live.offUntil = Date.now() + 600000; continue; }      // 10분 뒤 다시 확인 — 그동안은 기본 갱신만
      if (live.got) {
        live.fails = 0;
        live.mode = stream ? "stream" : "poll";
        await liveSleep(stream ? 250 : LIVE_POLL);
        continue;
      }
      live.fails++;
      if (stream && (res === "nostream" || live.fails >= (live.mode === "poll" ? 1 : 2))) {   // 이어 받기가 안 되는 망 — 한동안 묻는 방식으로
        live.mode = "poll";
        live.pollUntil = res === "nostream" ? Infinity : Date.now() + (live.pollUntil ? 1800000 : 600000);
        live.fails = 0;
        continue;
      }
      await liveSleep(Math.min(60000, 2000 * Math.pow(2, Math.min(live.fails, 5))));
    }
    if (gen === live.gen) live.on = false;
  }
  function liveStop() {
    live.gen++;
    live.on = false;
    if (live.ctrl) { try { live.ctrl.abort(); } catch (e) { /* 이미 끝남 */ } live.ctrl = null; }
    if (live.wake) live.wake();
  }
  function liveSync() {
    if (liveWanted()) { if (!live.on) liveLoop(); } else if (live.on) liveStop();
  }
  /* 실시간을 쓸 지도 — 지금은 대시보드 지도("dash")만(현장 웹앱이 켬). H:drive 는 켜지 않는다 */
  function setLive(kind, on) {
    if (kind !== "dash") return;
    live.kinds[kind] = !!on;
    liveSync();
  }
  if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("online", () => { live.fails = 0; if (live.wake) live.wake(); liveSync(); });

  /* ── 지도 (Leaflet) ── */
  let leafletP = null;
  function loadLeaflet() {
    if (window.L && window.L.map) return Promise.resolve(window.L);
    if (leafletP) return leafletP;
    leafletP = new Promise((res, rej) => {
      if (!document.querySelector("link[data-leaflet]")) {
        const l = document.createElement("link");
        l.rel = "stylesheet"; l.href = "assets/vendor/leaflet/leaflet.css?v=" + LEAFLET_VER; l.dataset.leaflet = "1";
        document.head.appendChild(l);
      }
      const s = document.createElement("script");
      s.src = "assets/vendor/leaflet/leaflet.js?v=" + LEAFLET_VER; s.async = true;
      s.onload = () => (window.L && window.L.map ? res(window.L) : rej(new Error("leaflet")));
      s.onerror = () => { leafletP = null; rej(new Error("leaflet")); };
      document.head.appendChild(s);
    });
    return leafletP;
  }
  const PLANE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.6c.9 0 1.45 1 1.45 2.2v5.5l7.8 4.6v2.1l-7.8-2.4v4.9l2.5 1.8v1.6L12 21.2l-3.95.7v-1.6l2.5-1.8v-4.9l-7.8 2.4v-2.1l7.8-4.6V3.8c0-1.2.55-2.2 1.45-2.2z"/></svg>';
  const lonN = (lon) => (lon < -30 ? lon + 360 : lon);          // 태평양 중심 — 미주는 동쪽으로 이어 붙인다
  const near = (lon, ref) => { while (lon - ref > 180) lon -= 360; while (lon - ref < -180) lon += 360; return lon; };
  const maps = {};

  function mountMap(el, kind) {
    if (!el) return;
    loadLeaflet().then(L => {
      if (!el.isConnected) return;
      let m = maps[kind];
      if (m && m.el !== el) { try { m.map.remove(); } catch (e) { /* 이미 떨어진 지도 */ } m = null; }
      if (!m) {
        const map = L.map(el, { zoomSnap: 0.25, minZoom: 1.5, maxZoom: MAX_Z, worldCopyJump: false,
          scrollWheelZoom: true, attributionControl: true });
        map.attributionControl.setPrefix(false);
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: MAX_Z, maxNativeZoom: 19, className: "fo-tiles",
          attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · 위치 <a href="https://adsb.lol" target="_blank" rel="noopener">adsb.lol</a>'
        }).addTo(map);
        map.setView([37.46, 126.44], 4);
        m = maps[kind] = { L, map, el, layer: L.layerGroup().addTo(map), meLayer: L.layerGroup().addTo(map), marks: {}, items: {}, home: null,
          fitted: false, dirty: false, painting: false, sepGnd: false, standZ: false, lbl: [], boxing: false };
        /* 공항 묶음 목록에서 기체를 누르면 그 주기장으로(정보창도 지도 안에 있으므로 지도 틀에서 받음) */
        const standGo = (e) => {
          const b = e.target && e.target.closest ? e.target.closest("[data-fo-stand]") : null;
          if (!b || !el.contains(b)) return;
          if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          goStand(kind, b.getAttribute("data-fo-stand"));
        };
        el.addEventListener("click", standGo);
        el.addEventListener("keydown", standGo);
        map.on("zoomend moveend resize", () => declutter(kind));
        map.on("zoomend", () => {                                        // 확대 애니메이션 중에 미뤄 둔 그리기 · 지상 이동 표시 단계(GND_Z)를 넘나든 때
          if (m.painting) return;
          if (m.dirty || (live.kinds[kind] && (map.getZoom() >= GND_Z) !== m.sepGnd) || (map.getZoom() >= STAND_Z) !== m.standZ) paintMap(kind);
        });
        map.on("resize", () => { if (!m.fitted && view[kind]) homeView(kind); });
        anchorZoom(m);
        if (kind !== "full") wheelGate(m);
        boxTool(m);
        el.classList.add("is-ready");
      }
      paintMap(kind);
      paintMe(kind);
      liveSync();
      setTimeout(() => { if (maps[kind] === m) m.map.invalidateSize(); }, 60);
    }).catch(() => {
      if (!el.isConnected) return;
      el.classList.add("is-failed");
      el.innerHTML = '<div class="fo-map-msg">지도를 불러오지 못했습니다.</div>';
    });
  }

  /* ── 지도 도구 (v1.79) ── */
  const toolsHTML = (kind) => `<div class="fo-tools" role="group" aria-label="지도 도구">
      ${view[kind] ? `<button type="button" class="fo-tool" data-fo-home="${kind}" title="${esc(view[kind].label)}" aria-label="${esc(view[kind].label)}">${icon("home", 17)}</button>` : ""}
      <button type="button" class="fo-tool" data-fo-fit="${kind}" title="전체 항공기 보기" aria-label="전체 항공기 보기">${icon("grid", 16)}</button>
      <button type="button" class="fo-tool" data-fo-loc="${kind}" title="내 위치" aria-label="내 위치로 이동">${icon("locate", 17)}</button>
      <button type="button" class="fo-tool" data-fo-box="${kind}" aria-pressed="false" title="영역 확대 — 지도에 사각형을 그리면 그 영역으로 확대 (Shift + 끌기도 됨)" aria-label="영역 확대">${icon("zoombox", 17)}</button>
    </div>`;

  /* 처음 화면(v1.81) — 정한 중심에서 반경 nm 해리가 한 화면에 다 들어오는 가장 깊은 정수 단계(타일이 또렷하고 이음매가 없음).
     정해 두면 지도는 전체 항공기 대신 이 화면으로 열리고, 도구에 이 화면으로 돌아오는 단추가 생긴다 */
  const view = {};
  function setView(kind, o) {
    const ok = o && Number.isFinite(o.lat) && Number.isFinite(o.lon) && o.nm > 0;
    view[kind] = ok ? { lat: o.lat, lon: o.lon, nm: Number(o.nm), label: String(o.label || "처음 화면") } : null;
  }
  function homeView(kind) {
    const m = maps[kind], v = view[kind];
    if (!m || !v) return false;
    const sz = m.map.getSize();
    if (!(sz.x >= 80 && sz.y >= 80)) return false;                 // 지도 칸이 아직 안 잡힘 — 다음 그리기 · 크기 변화 때 다시
    const c = m.L.latLng(v.lat, lonN(v.lon));
    const z = m.map.getBoundsZoom(c.toBounds(v.nm * 1852 * 2));
    m.fitted = true;
    m.map.setView(c, Math.max(3, Math.min(MAX_Z, Math.floor(z + 1e-6))), { animate: false });
    return true;
  }
  /* 내 위치가 지금 화면 안에 있으면 그 자리(지도 좌표 — 태평양 중심 경도) */
  function meAnchor(m) {
    if (!state.me) return null;
    const ll = m.L.latLng(state.me.lat, lonN(state.me.lon));
    return m.map.getBounds().contains(ll) ? ll : null;
  }
  /* +/− 단추(zoomIn · zoomOut) — 내 위치가 화면에 보이면 그 자리를 붙잡고, 아니면 화면 가운데(Leaflet 기본) */
  function anchorZoom(m) {
    const { L, map } = m;
    const step = (d, o, sign) => {
      const z = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), map.getZoom() + sign * (d || map.options.zoomDelta || 1)));
      if (z === map.getZoom()) return map;
      const a = meAnchor(m);
      return a ? map.setZoomAround(a, z, o) : L.Map.prototype.setZoom.call(map, z, o);
    };
    map.zoomIn = (d, o) => step(d, o, 1);
    map.zoomOut = (d, o) => step(d, o, -1);
  }
  /* 대시보드 지도: 그냥 휠은 화면 스크롤, Ctrl/⌘ + 휠(맥 트랙패드 벌리기 포함)만 가리킨 곳 기준 확대 */
  function wheelGate(m) {
    m.map.getContainer().addEventListener("wheel", (e) => {
      if (!(e.ctrlKey || e.metaKey)) e.stopImmediatePropagation();
    }, { capture: true, passive: true });
  }
  /* 영역 확대: 단추로 켜고 지도 위에 사각형을 끌면 그 영역으로 — 마우스 · 손가락 모두. 끝나면 꺼짐, Esc · 단추 다시 = 끔 */
  function boxTool(m) {
    const { L, map } = m;
    const c = map.getContainer();
    let st = null;
    const drop = () => { if (st && st.box) L.DomUtil.remove(st.box); st = null; };
    m.setBoxing = (v) => {
      m.boxing = !!v;
      drop();
      c.classList.toggle("is-boxing", m.boxing);
      if (m.boxing) map.dragging.disable(); else map.dragging.enable();
      const b = c.parentNode && c.parentNode.querySelector("[data-fo-box]");
      if (b) b.setAttribute("aria-pressed", m.boxing ? "true" : "false");
    };
    const inCtl = (e) => e.target && e.target.closest && e.target.closest(".leaflet-control, .leaflet-popup");
    c.addEventListener("pointerdown", (e) => {
      if (!m.boxing || st || inCtl(e) || (e.pointerType === "mouse" && e.button !== 0)) return;
      e.preventDefault(); e.stopImmediatePropagation();
      st = { id: e.pointerId, p0: map.mouseEventToContainerPoint(e), box: null };
      try { c.setPointerCapture(e.pointerId); } catch (x) { /* 캡처 못 해도 이동은 받음 */ }
    }, true);
    c.addEventListener("pointermove", (e) => {
      if (!st || e.pointerId !== st.id) return;
      e.preventDefault(); e.stopImmediatePropagation();
      const p = map.mouseEventToContainerPoint(e);
      if (!st.box) { if (p.distanceTo(st.p0) < 4) return; st.box = L.DomUtil.create("div", "leaflet-zoom-box fo-zbox", c); }
      const b = L.bounds(st.p0, p), sz = b.getSize();
      L.DomUtil.setPosition(st.box, b.min);
      st.box.style.width = sz.x + "px"; st.box.style.height = sz.y + "px";
    }, true);
    const end = (e) => {
      if (!st || e.pointerId !== st.id) return;
      e.stopImmediatePropagation();
      const p0 = st.p0, p = map.mouseEventToContainerPoint(e), drew = !!st.box;
      drop();
      if (e.type === "pointercancel" || !drew) return;
      const sz = L.bounds(p0, p).getSize();
      if (sz.x < 12 || sz.y < 12) return;                       // 너무 작은 사각형 = 다시 그리기
      map.fitBounds(L.latLngBounds(map.containerPointToLatLng(p0), map.containerPointToLatLng(p)), { maxZoom: MAX_Z });
      m.fitted = true;
      m.setBoxing(false);
      m.swallow = true;                                          // 바로 뒤따르는 click 이 표지 정보창을 열지 않게
      setTimeout(() => { m.swallow = false; }, 0);
    };
    c.addEventListener("pointerup", end, true);
    c.addEventListener("pointercancel", end, true);
    c.addEventListener("click", (e) => {
      if ((m.boxing || m.swallow) && !inCtl(e)) { e.stopImmediatePropagation(); e.preventDefault(); }
    }, true);
  }
  if (typeof document !== "undefined") document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    Object.keys(maps).forEach(k => { const m = maps[k]; if (m && m.boxing) m.setBoxing(false); });
  });
  function toggleBox(kind) {
    const m = maps[kind];
    if (m && m.setBoxing) m.setBoxing(!m.boxing);
  }
  /* 내 위치 표시(파란 점 + 오차 원) — 두 지도에 함께. 서버로 보내거나 저장하지 않음 */
  function paintMe(kind) {
    const m = maps[kind];
    if (!m || !m.meLayer || !m.el.isConnected) return;
    const { L } = m;
    m.meLayer.clearLayers();
    const me = state.me;
    if (!me) return;
    const ll = [me.lat, lonN(me.lon)];
    if (me.acc > 25) L.circle(ll, { radius: me.acc, weight: 1, color: "#2563eb", opacity: .45, fillColor: "#3b82f6", fillOpacity: .08, interactive: false }).addTo(m.meLayer);
    L.marker(ll, { icon: L.divIcon({ className: "fo-mk", iconSize: [18, 18], iconAnchor: [9, 9], html: '<span class="fo-me"></span>' }),
      keyboard: false, zIndexOffset: -200, title: "내 위치" })
      .bindPopup(`<div class="fo-pop"><div class="fo-pop-h"><b>내 위치</b></div><dl>${me.acc ? `<dt>오차</dt><dd>약 ${esc(nf(me.acc))} m</dd>` : ""}<dt>확인</dt><dd>${esc(F.kstHM(me.at))}</dd></dl></div>`,
        { className: "fo-popup", maxWidth: 220 })
      .addTo(m.meLayer);
  }
  function locate(kind, btn) {
    const geo = typeof navigator !== "undefined" && navigator.geolocation;
    if (!geo) { toast("이 브라우저에서는 위치를 확인할 수 없습니다."); return; }
    if (btn) { btn.disabled = true; btn.classList.add("is-busy"); }
    const done = () => { if (btn) { btn.disabled = false; btn.classList.remove("is-busy"); } };
    geo.getCurrentPosition((p) => {
      done();
      const c = p && p.coords;
      if (!c || !isFinite(c.latitude) || !isFinite(c.longitude)) { toast("현재 위치를 확인하지 못했습니다."); return; }
      state.me = { lat: c.latitude, lon: c.longitude, acc: Math.max(0, Math.round(Number(c.accuracy) || 0)), at: Date.now() };
      Object.keys(maps).forEach(paintMe);
      const m = maps[kind];
      if (!m || !m.el.isConnected) return;
      const ll = m.L.latLng(state.me.lat, lonN(state.me.lon));
      const z = m.map.getBoundsZoom(ll.toBounds(Math.max(ME_SPAN, Math.min(state.me.acc * 2.4, 400000))));
      m.map.setView(ll, Math.max(3, Math.min(ME_Z, Math.floor(z))));   // 정수 단계 — 타일이 또렷하고 이음매가 없음
      m.fitted = true;
    }, (err) => {
      done();
      toast(err && err.code === 1 ? "위치 권한이 꺼져 있습니다. 주소창의 위치 권한을 허용한 뒤 다시 누르세요." : "현재 위치를 확인하지 못했습니다.");
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  }
  function popHTML(it) {
    const st = it.st, r = it.row || {};
    const mv = st.code === "gnd" && (Number(r.gs) || 0) >= GND_MOVE_KT &&         // 지상 이동 중 — 방금 받은 위치일 때만(착륙 추정 기체의 마지막 속도는 접근 속도)
      Number.isFinite(r._pl) && Date.now() - r._pl <= GND_SEEN;
    const rows = [
      ["상태", esc(st.label) + (mv ? " · 이동 중" : "") + (st.code === "lost" ? " · " + esc(F.ago(st.seen)) : "")],
      it.dep ? ["출발", esc((F.aptName(it.dep.apt) || "공항 미상") + " " + F.kstWhen(Date.parse(it.dep.at))) + (it.dep.inferred ? " (추정)" : "")] : null,
      st.code !== "gnd" && r.alt != null ? ["고도", esc(altTxt(r)) + (r.vr != null && Math.abs(r.vr) >= 300 ? ` <small>${r.vr > 0 ? "상승" : "강하"} ${esc(nf(Math.abs(Math.round(r.vr))))} ft/분</small>` : "")] : null,
      (st.code !== "gnd" || mv) && r.gs != null ? ["속도", esc(gsTxt(r))] : null,
      st.code === "appr" ? ["인천까지", esc(nf(Math.round(st.dHome)) + " km · 도착 예상 " + F.kstHM(st.eta))] : null,
      st.code === "gnd" && st.since ? ["도착", esc(F.kstWhen(st.since) + " · " + F.dur(Date.now() - st.since) + " 지상")] : null,
      standOf(it) ? ["주기장", `<b class="mono">${esc(standOf(it).st)}</b>` + (standDep(standOf(it)) ? ` <small>${esc(standDep(standOf(it)))}</small>` : "")] : null,
      r.sqk ? ["스쿽", esc(r.sqk)] : null,
      st.seen ? ["수신", esc(F.kstHM(st.seen) + " · " + F.ago(st.seen))] : null
    ].filter(Boolean);
    return `<div class="fo-pop"><div class="fo-pop-h"><b class="mono">${esc(it.fno || it.f.reg)}</b><span>${esc(it.f.reg)} · ${esc(typeName(it))}</span></div>
      <dl>${rows.map(x => `<dt>${x[0]}</dt><dd>${x[1]}</dd>`).join("")}</dl></div>`;
  }
  /* 주기장 — 인천 지상 기체만. 지도 좌표(ll)가 없으면 번호만 보임 */
  function standOf(it) {
    const s = it && it.row && it.row.stand;
    return it && it.st.code === "gnd" && it.st.at === F.HOME && s && typeof s.st === "string" && s.st ? s : null;
  }
  function standLL(it) {
    const s = standOf(it), ll = s && s.ll;
    return Array.isArray(ll) && ll.length === 2 && Number.isFinite(ll[0]) && Number.isFinite(ll[1]) && Math.abs(ll[0] - 37.46) < 0.1 && Math.abs(ll[1] - 126.44) < 0.1 ? ll : null;
  }
  /* "651" · 출발 편이 있으면 "출발 KJ971 18:30" · 출발 주기장이 다르면 "→ 645" */
  function standDep(s) {
    const d = s && s.dep;
    if (!d || !d.flt) return "";
    const t = Date.parse(d.at);
    return "출발 " + F.fnoOf(d.flt) + (Number.isFinite(t) ? " " + F.kstHM(t) : "") + (d.st && d.st !== s.st ? " → " + d.st : "");
  }
  /* 지상 기체 한 줄 상태 — 방금 도착(30분 안) · 지상 이동 중(수신 중 · 5kt 이상) · 주기 중 · 마지막 수신 */
  function gndState(it, now) {
    const st = it.st, r = it.row || {};
    now = now || Date.now();
    if (st.since && now - st.since < 30 * 60000) return { t: "방금 도착", tone: "blue" };
    if (st.live && (Number(r.gs) || 0) >= 5) return { t: "지상 이동 중", tone: "amber" };
    if (st.live) return { t: "주기 중", tone: "gray" };
    return { t: F.ago(st.seen, now) + " 수신", tone: "gray" };
  }
  /* 공항 묶음(지상 여러 대) 정보창 — 기체마다 두 줄: 등록부호 · 기종 / 도착 편 · 시각 · 지상 시간 · 상태 */
  function aptPopHTML(g) {
    const now = Date.now();
    const rows = g.list.slice().sort((a, b) => (a.st.since || 0) - (b.st.since || 0)).map(it => {
      const st = it.st, gs = gndState(it, now), sd = standOf(it);
      const sub = [it.fno ? it.fno + " 도착" : "", st.since ? F.kstWhen(st.since, now) : "", st.since ? F.dur(now - st.since) + " 지상" : ""].filter(Boolean).join(" · ");
      const go = standLL(it) ? ` class="is-go" data-fo-stand="${esc(F.normHex(it.f.hex))}" role="button" tabindex="0" title="주기장으로 이동"` : "";
      return `<li${go}><div class="pl-1"><b class="mono">${esc(it.f.reg)}</b><span>${esc(typeName(it))}</span>${ui.chip(gs.t, gs.tone)}</div>
        ${sd ? `<div class="pl-s"><b>주기장 <span class="mono">${esc(sd.st)}</span></b>${standDep(sd) ? `<span>${esc(standDep(sd))}</span>` : ""}</div>` : ""}
        <div class="pl-2">${esc(sub || "도착 시각 미상")}</div></li>`;
    }).join("");
    return `<div class="fo-pop fo-pop-apt"><div class="fo-pop-h"><b>${esc(g.at ? F.aptName(g.at) : "지상")}</b><span>지상 ${g.list.length}대</span></div>
      <ul class="fo-pop-list">${rows}</ul></div>`;
  }
  function acIcon(L, it, opts) {
    const lbl = opts.label ? `<span class="fo-lb"><b>${esc(it.fno || it.f.reg)}</b>${it.fno ? esc(it.f.reg) : ""}</span>` : "";
    return L.divIcon({
      className: "fo-mk", iconSize: [30, 30], iconAnchor: [15, 15],
      html: `<span class="fo-ac${opts.est ? " is-est" : ""}" data-tone="${esc(it.st.code)}" style="--r:${Math.round(opts.rot || 0)}deg">${PLANE}</span>${lbl}`
    });
  }
  const aptIcon = (L, w) => L.divIcon({ className: "fo-mk", iconSize: [54, 26], iconAnchor: [27, 13],
    html: `<span class="fo-apt${w.home ? " is-home" : ""}"><b>${esc(w.g.at || "지상")}</b><i>${w.g.list.length}</i></span>` });
  const POP_AC = { className: "fo-popup", maxWidth: 280 }, POP_APT = { className: "fo-popup", minWidth: 250, maxWidth: 320 };
  const TRAIL_COL = { appr: "#b45309" };
  const sameLL = (p, q2) => Math.abs(p[0] - q2[0]) < 1e-7 && Math.abs(p[1] - q2[1]) < 1e-7;

  /* 이어 그리기(v1.81 · 실시간 지도만) — 마지막 위치에서 속도 · 방위로 지금 있을 자리. DR_HOLD 를 넘으면 그 자리에 멈춘다.
     새 위치를 받으면 그려진 자리와의 차이(oLat · oLon)를 DR_BLEND 동안 풀어 표지가 튀지 않게 한다 */
  function drOf(it, now) {
    const r = it.row, c = it.st.code, gnd = c === "gnd";
    if (!r || !(gnd || c === "air" || c === "appr" || c === "emg") || !Number.isFinite(r._pl) || r.trk == null) return null;
    if (!(r.gs >= (gnd ? GND_MOVE_KT : DR_MIN_GS))) return null;
    return { lat: r.lat, lon: r.lon, t: r._pl, gs: r.gs, trk: r.trk, hold: gnd ? DR_HOLD_GND : DR_HOLD, fresh: now - r._pl <= DR_NEW, oLat: 0, oLon: 0, ot: 0 };
  }
  function drPos(dr, now) {
    const dt = Math.max(0, Math.min(now - dr.t, dr.hold || DR_HOLD));
    const p = dt ? F.destPoint(dr, dr.trk, dr.gs * 1.852 * dt / 3600000) : dr;
    const k = dr.ot ? Math.max(0, 1 - (now - dr.ot) / DR_BLEND) : 0;
    return [p.lat + dr.oLat * k, near(lonN(p.lon), lonN(dr.lon)) + dr.oLon * k];
  }
  const drSame = (a, b) => a.t === b.t && a.lat === b.lat && a.lon === b.lon && a.gs === b.gs && a.trk === b.trk;
  /* 표지를 옮김 — 열린 정보창은 자리만 따라가게(Leaflet 기본은 옮길 때마다 내용을 다시 그리고 지도를 정보창 쪽으로 끌어감) */
  function moveMk(x, ll) {
    x.mk.setLatLng(ll);
    const p = x.mk.getPopup && x.mk.getPopup();
    if (p && p.isOpen && p.isOpen()) {
      p._latlng = x.mk.getLatLng();
      if (typeof p._updatePosition === "function") p._updatePosition();
    }
  }
  /* 정보창 내용 — 바뀐 때만. 열려 있어도 지도를 끌어가지 않게 그 순간만 자동 이동을 끔 */
  function setPop(x, html) {
    if (x.pop === html) return;
    x.pop = html;
    const p = x.mk.getPopup && x.mk.getPopup();
    if (!p) return;
    const ap = p.options.autoPan;
    p.options.autoPan = false;
    try { p.setContent(html); } finally { p.options.autoPan = ap; }
  }
  const setRot = (x) => {
    const el = x.mk.getElement && x.mk.getElement(), ac = el && el.querySelector(".fo-ac");
    if (ac) ac.style.setProperty("--r", Math.round(x.rot) + "deg");
  };
  function makeItem(m, w, now) {
    const { L, layer } = m;
    const x = { type: w.type, icon: w.sig, z: w.z, at: w.at, pop: w.pop, dr: null, rot: w.trk == null ? 0 : w.trk };
    let at = w.at;
    if (w.type === "apt") {
      x.mk = L.marker(at, { icon: aptIcon(L, w), keyboard: true, title: w.title, zIndexOffset: w.z });
    } else {
      if (w.type === "lost") {
        x.dot = L.circleMarker(w.last, { radius: 3, weight: 1.5, color: "#5b6b71", fillColor: "#fff", fillOpacity: 1, interactive: false }).addTo(layer);
        if (w.est) x.line = L.polyline([w.last, w.at], { color: "#5b6b71", weight: 1.5, dashArray: "4 5", interactive: false }).addTo(layer);
      } else if (w.trail) {
        x.trail = L.polyline(w.trail, { color: TRAIL_COL[w.it.st.code] || "#0f766e", weight: 2, opacity: .55, interactive: false }).addTo(layer);
        x.tcol = w.it.st.code;
      }
      if (w.dr && w.dr.fresh) { x.dr = w.dr; at = drPos(x.dr, now); }
      x.mk = L.marker(at, { icon: acIcon(L, w.it, { label: true, est: w.type === "lost", rot: x.rot }), keyboard: true, title: w.title, zIndexOffset: w.z });
      if (x.trail && x.dr) tailTo(x, now);
    }
    x.mk.bindPopup(w.pop, w.type === "apt" ? POP_APT : POP_AC).addTo(layer);
    if (typeof x.mk._movePopup === "function") x.mk.off("move", x.mk._movePopup);     // 정보창은 moveMk 가 직접 옮김
    return x;
  }
  function syncItem(m, x, w, now) {
    const { L, layer } = m;
    const redraw = x.icon !== w.sig;                                                  // 상태 · 편명 · 대수가 바뀐 때만 표지를 새로 그림
    if (redraw) { x.icon = w.sig; x.mk.options.title = w.title; }
    if (w.type === "apt") {
      if (redraw) x.mk.setIcon(aptIcon(L, w));
      if (!sameLL(x.at, w.at)) moveMk(x, w.at);
    } else {
      if (w.trk != null) x.rot += ((w.trk - x.rot) % 360 + 540) % 360 - 180;         // 가까운 쪽으로 돌림(359° → 1° 가 한 바퀴 돌지 않게)
      if (redraw) x.mk.setIcon(acIcon(L, w.it, { label: true, est: w.type === "lost", rot: x.rot }));
      else setRot(x);
      if (x.z !== w.z) { x.z = w.z; x.mk.setZIndexOffset(w.z); }
      if (w.type === "lost") {
        x.dot.setLatLng(w.last);
        if (w.est && !x.line) x.line = L.polyline([w.last, w.at], { color: "#5b6b71", weight: 1.5, dashArray: "4 5", interactive: false }).addTo(layer);
        else if (w.est) x.line.setLatLngs([w.last, w.at]);
        else if (x.line) { layer.removeLayer(x.line); x.line = null; }
        if (!sameLL(x.at, w.at)) moveMk(x, w.at);
      } else {
        if (w.trail && !x.trail) x.trail = L.polyline(w.trail, { color: TRAIL_COL[w.it.st.code] || "#0f766e", weight: 2, opacity: .55, interactive: false }).addTo(layer);
        else if (w.trail) x.trail.setLatLngs(w.trail);
        else if (x.trail) { layer.removeLayer(x.trail); x.trail = null; }
        if (x.trail && x.tcol !== w.it.st.code) { x.tcol = w.it.st.code; x.trail.setStyle({ color: TRAIL_COL[x.tcol] || "#0f766e" }); }
        if (w.dr && x.dr && drSame(w.dr, x.dr)) moveMk(x, drPos(x.dr, now));          // 같은 위치 — 이어 그리던 대로
        else if (w.dr && w.dr.fresh) {
          const cur = x.mk.getLatLng(), nw = drPos(w.dr, now);
          const dLat = cur.lat - nw[0], dLon = cur.lng - nw[1];
          if (Math.abs(dLat) < 0.05 && Math.abs(dLon) < 0.08) { w.dr.oLat = dLat; w.dr.oLon = dLon; w.dr.ot = now; }   // 멀면(5 km 남짓) 그냥 옮김
          x.dr = w.dr;
          moveMk(x, drPos(x.dr, now));
        } else {
          x.dr = null;
          const cur = x.mk.getLatLng();
          if (!sameLL([cur.lat, cur.lng], w.at)) moveMk(x, w.at);
        }
        if (x.trail && x.dr) tailTo(x, now);                                         // 선 끝 = 이어 그리는 표지 자리
      }
    }
    x.at = w.at;
    setPop(x, w.pop);
  }
  /* 지나간 길의 끝을 표지 자리로(v1.90) — 이어 그리는 동안 선이 표지 뒤에 처지지 않게 */
  function tailTo(x, now) {
    const a = x.trail.getLatLngs();
    if (a.length < 2) return;
    x.tt = now;
    a[a.length - 1] = x.mk.getLatLng();
    x.trail.setLatLngs(a);
  }
  function dropItem(m, x) {
    [x.mk, x.dot, x.line, x.trail].forEach(l => { if (l) m.layer.removeLayer(l); });
  }
  /* 주기장으로 — 그 주기장에 맞춰 확대하고 기체 정보창을 연다 */
  function goStand(kind, hex) {
    const m = maps[kind];
    if (!m || !m.el.isConnected) return;
    const it = model().items.find(x => F.normHex(x.f.hex) === hex);
    const ll = it && standLL(it);
    if (!ll) return;
    m.map.closePopup();
    m.fitted = true;
    m.map.setView([ll[0], ll[1]], STAND_FOCUS_Z, { animate: false });
    paintMap(kind);
    const x = m.items["ac:" + hex];
    if (x && x.mk) x.mk.openPopup();
  }
  /* 지도 그리기 — 기체 · 공항 묶음마다 표지를 하나씩 두고 제자리에서 고친다(없어진 것만 지움). 보던 자리 · 열어 둔 정보창은 그대로 */
  function paintMap(kind) {
    const m = maps[kind];
    if (!m || !m.el.isConnected) return;
    if (m.map._animatingZoom) { m.dirty = true; return; }       // 확대 애니메이션 중에 옮기면 표지가 튐 — 끝난 뒤(zoomend)에
    if (m.painting) return;
    m.painting = true;
    try { paintMapNow(kind, m); } finally { m.painting = false; }
  }
  function paintMapNow(kind, m) {
    m.dirty = false;
    const { L, layer } = m;
    const now = Date.now();
    const PR = { emg: 0, appr: 1, air: 2, lost: 3 };
    const md = model(now);
    const pts = [], want = {}, groups = {};
    const full = kind === "full", liveOn = !!live.kinds[kind];
    if (!m.fitted && view[kind]) homeView(kind);                    // 처음 화면이 정해진 지도 — 그리기 전에 맞춤(아래 단계 판단이 그 화면 기준이 되게)
    const sepGnd = m.sepGnd = liveOn && m.map.getZoom() >= GND_Z;   // 지상 이동 기체를 따로 그릴지
    const atStand = m.standZ = m.map.getZoom() >= STAND_Z;           // 주기장을 아는 인천 지상 기체를 주기장 자리에 그릴지
    const home = F.apt(F.HOME);
    if (!m.home) m.home = L.circleMarker([home.lat, home.lon], { radius: 5, weight: 2, color: "#0b1f26", fillColor: "#fff", fillOpacity: 1, interactive: false }).addTo(layer);

    md.items.forEach(it => {
      const st = it.st;
      if (!st.pos) return;
      const trk = it.row && it.row.trk != null ? Number(it.row.trk) : null;
      if (st.code === "gnd") {
        /* 지상 이동(v1.83): 방금 받은 위치에서 3kt 이상이면 '움직임'으로 적어 두고, 마지막 움직임 뒤 1분까지는 묶음에 넣지 않고 제자리에 따로 그린다 */
        if (liveOn) {
          const r = it.row;
          if (r && Number.isFinite(r._pl) && now - r._pl <= GND_SEEN && (Number(r.gs) || 0) >= GND_MOVE_KT) live.move[it.f.hex] = now;
        }
        if (!(sepGnd && live.move[it.f.hex] && now - live.move[it.f.hex] < GND_LINGER)) {
          const sll = atStand ? standLL(it) : null;
          if (sll) {                                                     // 주기장(v1.85) — 편명 · 등록부호 이름표, 방향은 모름(위쪽)
            const sat = [sll[0], sll[1]], stitle = (it.fno || it.f.reg) + " 주기장 " + standOf(it).st;
            want["ac:" + it.f.hex] = { type: "ac", it, at: sat, trail: null, trk: null, pr: 3, z: 50, title: stitle, pop: popHTML(it),
              sig: ["std", it.fno, it.f.reg, stitle].join("|"), dr: null };
            pts.push(sat);
            return;
          }
          const k = st.at || "@" + it.f.hex;
          (groups[k] = groups[k] || { at: st.at, pos: st.at ? F.apt(st.at) : st.pos, list: [] }).list.push(it);
          return;
        }
        const gat = [st.pos.lat, lonN(st.pos.lon)];
        const gtitle = (it.fno || it.f.reg) + " " + st.label + ((Number(it.row.gs) || 0) >= GND_MOVE_KT ? " · 이동 중" : "");
        want["ac:" + it.f.hex] = { type: "ac", it, at: gat, trail: null, trk, pr: 2, z: 100, title: gtitle, pop: popHTML(it),
          sig: ["gnd", it.fno, it.f.reg, gtitle].join("|"), dr: drOf(it, now) };
        pts.push(gat);
        return;
      }
      const lon = lonN(st.pos.lon);
      if (st.code === "lost") {
        const last = [st.pos.lat, lon];
        const at = st.est ? [st.est.lat, near(st.est.lon, lon)] : last;
        const title = it.f.reg + " " + st.label;
        want["ac:" + it.f.hex] = { type: "lost", it, at, last, est: !!st.est, trk, pr: PR.lost, z: 0, title, pop: popHTML(it),
          sig: ["lost", it.fno, it.f.reg, title].join("|") };
        pts.push(at);
        return;
      }
      const at = [st.pos.lat, lon];
      let trail = null;
      if (full && it.row && Array.isArray(it.row.trail) && it.row.trail.length > 1) {
        const tr = it.row.trail;
        trail = [];
        let ref = lon;
        for (let i = tr.length - 1; i >= 0; i--) { const lo = near(tr[i][2], ref); trail.unshift([tr[i][1], lo]); ref = lo; }
        trail.push(at);
      } else if (!full) trail = recentTrail(it, at);                   // 대시보드 · 현장 지도 — 최근 1시간(v1.90)
      const title = (it.fno || it.f.reg) + " " + st.label;
      want["ac:" + it.f.hex] = { type: "ac", it, at, trail, trk, pr: PR[st.code] == null ? 3 : PR[st.code], z: st.code === "appr" || st.code === "emg" ? 500 : 0,
        title, pop: popHTML(it), sig: [st.code, it.fno, it.f.reg, title].join("|"), dr: liveOn ? drOf(it, now) : null };
      pts.push(at);
    });
    Object.keys(groups).forEach(k => {
      const g = groups[k];
      const at = [g.pos.lat, lonN(g.pos.lon)];
      const isHome = g.at === F.HOME;
      const title = (g.at ? F.aptName(g.at) : "지상") + " " + g.list.length + "대";
      want["apt:" + k] = { type: "apt", g, at, home: isHome, z: -100, title, pop: aptPopHTML(g), sig: [g.at, isHome ? 1 : 0, g.list.length].join("|") };
      pts.push(at);
    });

    Object.keys(m.items).forEach(k => {
      if (want[k] && want[k].type === m.items[k].type) return;
      dropItem(m, m.items[k]);
      delete m.items[k];
    });
    m.marks = {};
    m.lbl = [];
    Object.keys(want).forEach(k => {
      const w = want[k];
      let x = m.items[k];
      if (x) syncItem(m, x, w, now);
      else x = m.items[k] = makeItem(m, w, now);
      if (w.type === "apt") w.g.list.forEach(it => { m.marks[it.f.hex] = x.mk; });
      else { m.marks[w.it.f.hex] = x.mk; m.lbl.push({ mk: x.mk, pr: w.pr }); }
    });
    if (!m.fitted && !view[kind]) fitMap(kind, pts);
    declutter(kind);
    const leg = m.el.parentNode && m.el.parentNode.querySelector(".fo-legend");
    const lh = legendHTML(md);
    if (leg && leg._h !== lh) { leg.innerHTML = lh; leg._h = lh; }
    animKick();
  }
  /* 이어 그리기 — 실시간 지도에서 움직이는 표지만, 1초에 15번쯤. 움직일 것이 없으면 멈추고 다음 그리기 때 다시 돈다 */
  let animId = 0, animLast = 0;
  const raf = (f) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(f) : setTimeout(f, ANIM_MS));
  const drMoving = (dr, now) => now - dr.t < (dr.hold || DR_HOLD) || (dr.ot && now - dr.ot < DR_BLEND);
  function animKick() {
    if (animId) return;
    const now = Date.now();
    const any = Object.keys(live.kinds).some(k => live.kinds[k] && maps[k] && maps[k].el.isConnected &&
      Object.keys(maps[k].items).some(i => maps[k].items[i].dr && drMoving(maps[k].items[i].dr, now)));
    if (any) animId = raf(animStep);
  }
  function animStep() {
    animId = 0;
    if (typeof document === "undefined" || !document) return;
    const now = Date.now();
    if (now - animLast >= ANIM_MS) {
      animLast = now;
      let any = false;
      Object.keys(live.kinds).forEach(kind => {
        const m = maps[kind];
        if (!live.kinds[kind] || !m || !m.el.isConnected) return;
        Object.keys(m.items).forEach(k => {
          const x = m.items[k];
          if (!x.dr || !drMoving(x.dr, now)) return;
          any = true;
          if (m.map._animatingZoom) return;
          moveMk(x, drPos(x.dr, now));
          if (x.trail && (now - (x.tt || 0) >= TRAIL_TAIL || !drMoving(x.dr, now + ANIM_MS))) tailTo(x, now);   // 멈추기 직전에도 한 번
        });
      });
      if (!any) return;
    }
    animId = raf(animStep);
  }
  /* 이름표 겹침 정리 — 비상 · 접근 · 비행 · 신호 없음 순으로 오른쪽 → 왼쪽 → 숨김(누르면 팝업으로 확인) */
  function declutter(kind) {
    const m = maps[kind];
    if (!m || !m.el.isConnected || !m.lbl.length) return;
    const hit = (a, b) => a.left < b.right + 2 && a.right + 2 > b.left && a.top < b.bottom + 1 && a.bottom + 1 > b.top;
    const icons = $$(".fo-ac, .fo-apt", m.el).map(x => x.getBoundingClientRect());
    const placed = [];
    m.lbl.slice().sort((a, b) => a.pr - b.pr).forEach(x => {
      const el = x.mk.getElement && x.mk.getElement();
      const lb = el && el.querySelector(".fo-lb");
      if (!lb) return;
      el.classList.remove("lb-l", "lb-x");
      const own = el.querySelector(".fo-ac").getBoundingClientRect();
      const clear = (r) => !placed.some(p => hit(r, p)) && !icons.some(i => i !== own && !(i.left === own.left && i.top === own.top) && hit(r, i));
      let r = lb.getBoundingClientRect();
      if (clear(r)) { placed.push(r); return; }
      el.classList.add("lb-l");
      r = lb.getBoundingClientRect();
      if (clear(r)) { placed.push(r); return; }
      el.classList.remove("lb-l");
      el.classList.add("lb-x");
    });
  }
  function fitMap(kind, pts) {
    const m = maps[kind];
    if (!m) return;
    if (!pts) {
      pts = [];
      m.layer.eachLayer(l => { if (l.getLatLng && l.options && l.options.icon) pts.push(l.getLatLng()); });
    }
    if (pts.length) {
      m.map.fitBounds(m.L.latLngBounds(pts).pad(kind === "full" ? 0.12 : 0.18), { maxZoom: 6, animate: false });
      m.fitted = true;
    }
  }
  function legendHTML(md) {
    const n = (a) => a.length;
    return [
      ["air", "비행 중", n(md.air) + n(md.emg)], ["appr", "인천 접근", n(md.appr)],
      ["gnd", "지상", n(md.gnd)], ["lost", "신호 없음", n(md.lost)]
    ].map(x => `<span data-tone="${x[0]}"><i></i>${esc(x[1])} <b class="mono">${x[2]}</b></span>`).join("");
  }
  function focusAc(kind, hex) {
    const m = maps[kind];
    const mk = m && m.marks[hex];
    if (!mk) return;
    m.map.setView(mk.getLatLng(), Math.max(m.map.getZoom(), 7), { animate: true });
    mk.openPopup();
  }

  /* ── 인천 접근 중 목록 (대시보드 · 운항 현황 공용) ── */
  function apprListHTML(md) {
    if (!md.appr.length) return '<p class="fo-none">지금 인천으로 접근 중인 항공기가 없습니다.</p>';
    return `<ol class="appr-list">${md.appr.map(it => {
      const st = it.st, r = it.row || {};
      const from = it.dep && it.dep.apt ? F.aptName(it.dep.apt) + " 출발" : "";
      return `<li><button type="button" class="appr-row" data-fo-focus="${esc(it.f.hex)}">
        <span class="ar-id"><b class="mono">${esc(it.fno || it.f.reg)}</b><span>${esc(it.f.reg)} · ${esc(typeName(it))}</span></span>
        <span class="ar-eta"><b class="mono">${esc(F.kstHM(st.eta))}</b><small>${esc(F.until(st.eta, md.now))} 후</small></span>
        <span class="ar-sub">${esc([from, nf(Math.round(st.dHome)) + " km", altTxt(r)].filter(Boolean).join(" · "))}${r.vr != null && r.vr <= -300 ? ' <span class="ar-dn" aria-label="강하 중">' + icon("down", 13) + "</span>" : ""}</span>
      </button></li>`;
    }).join("")}</ol>`;
  }

  /* 최근 인천 도착(12시간) — 접근 목록 아래 */
  function recentArrHTML(md) {
    if (!state.events) return "";
    const list = F.eventsOf(state.events, { kind: "arr", apt: F.HOME, since: md.now - 12 * 3600000 }).slice(0, 4);
    if (!list.length) return "";
    return `<div class="dflt-h dflt-h2"><h3>최근 인천 도착</h3></div><ul class="arr-mini">${list.map(e => {
      const t = Date.parse(e.at);
      const it = md.items.find(x => F.normHex(x.f.hex) === F.normHex(e.hex));
      return `<li><b class="mono">${esc(F.kstHM(t))}</b><span class="mono">${esc(F.fnoOf(e.flight) || "—")}</span><span>${esc(e.reg || (it ? it.f.reg : ""))}</span><small>${esc(F.ago(t, md.now))}</small></li>`;
    }).join("")}</ul>`;
  }

  /* ── 대시보드 ── */
  function dashHTML() {
    const md = model();
    return `<section class="dash-flt" id="dash-flt" aria-label="운항 현황">
      <div class="dc-head"><h2>운항 현황</h2><span class="dc-meta" id="dflt-meta">${esc(updText())}</span>
        <span class="spacer"></span><button type="button" class="link-btn" data-fo-go>전체 보기</button></div>
      <div class="dflt-body">
        <div class="fo-mapwrap dflt-mapwrap">
          <div class="fo-map" id="dflt-map" role="region" aria-label="에어제타 항공기 위치 지도"><div class="fo-map-msg">지도 불러오는 중</div></div>
          <div class="fo-legend" aria-hidden="true">${legendHTML(md)}</div>
          ${toolsHTML("dash")}
        </div>
        <aside class="dflt-side" aria-label="인천 접근 중">
          <div class="dflt-h"><h3>인천 접근 중</h3><b class="mono" id="dflt-n">${md.appr.length}</b></div>
          <div id="dflt-appr">${apprListHTML(md)}</div>
          <div id="dflt-arr">${recentArrHTML(md)}</div>
        </aside>
      </div>
    </section>`;
  }
  function wireCommon(box, kind) {
    $$("[data-fo-focus]", box).forEach(b => b.onclick = () => focusAc(kind, b.dataset.foFocus));
    $$("[data-fo-fit]", box).forEach(b => b.onclick = () => fitMap(b.dataset.foFit));
    $$("[data-fo-home]", box).forEach(b => b.onclick = () => homeView(b.dataset.foHome));
    $$("[data-fo-loc]", box).forEach(b => b.onclick = () => locate(b.dataset.foLoc, b));
    $$("[data-fo-box]", box).forEach(b => b.onclick = () => toggleBox(b.dataset.foBox));
    $$("[data-fo-go]", box).forEach(b => b.onclick = () => SeMIS.navigate(MOD));
  }
  function paintDash() {
    const box = typeof document !== "undefined" && document ? document.getElementById("dash-flt") : null;   // 창이 닫힌 뒤 늦은 응답
    if (!box) return;
    const md = model();
    setText($("#dflt-meta", box), updText());
    setText($("#dflt-n", box), md.appr.length);
    const a = paintAppr($("#dflt-appr", box), md), b = setHTML($("#dflt-arr", box), recentArrHTML(md));
    if (a || b || !box._wired) { box._wired = true; wireCommon(box, "dash"); }
    paintMap("dash");
  }
  /* 바뀐 것만 고침(v1.81) — 글자가 같으면 손대지 않고, 접근 목록은 기체 구성이 같으면 줄 단추를 그대로 둔 채 안의 글자만 바꾼다
     (갱신 순간에 누르고 있던 줄 · 초점이 사라지지 않음 — 줄 안쪽은 CSS 로 누름을 받지 않게 해 단추가 늘 대상) */
  function setText(el, v) { v = String(v); if (el && el.textContent !== v) el.textContent = v; }
  function setHTML(el, html) {
    if (!el || el._h === html) return false;
    el.innerHTML = html; el._h = html;
    return true;
  }
  function paintAppr(host, md) {
    if (!host) return false;
    const html = apprListHTML(md);
    if (host._h === html) return false;
    const keys = md.appr.map(it => it.f.hex).join(",");
    const rows = $$(".appr-row", host);
    if (keys && host._k === keys && rows.length === md.appr.length) {
      const tmp = document.createElement("div");
      tmp.innerHTML = html;
      $$(".appr-row", tmp).forEach((nw, i) => { if (rows[i].innerHTML !== nw.innerHTML) rows[i].innerHTML = nw.innerHTML; });
      host._h = html;
      return false;
    }
    host.innerHTML = html; host._h = html; host._k = keys;
    return true;
  }
  function mountDash() {
    const box = document.getElementById("dash-flt");
    if (!box) return;
    box._wired = true;
    wireCommon(box, "dash");
    mountMap($("#dflt-map", box), "dash");
    load({ events: true }).then(() => paintDash());
    ensureTimer();
  }

  /* ── 운항 현황 화면 ── */
  function statsHTML(md) {
    const day0 = F.kstDayStart(md.now);
    const arr = F.eventsOf(state.events, { kind: "arr", apt: F.HOME, since: day0 });
    const dep = F.eventsOf(state.events, { kind: "dep", apt: F.HOME, since: day0 });
    const flying = md.air.length + md.appr.length + md.emg.length;
    const evSub = (e) => (e ? F.kstHM(Date.parse(e.at)) + " " + (F.fnoOf(e.flight) || e.reg || "") : "");
    return ui.stats([
      { label: "비행 중", value: flying, sub: md.appr.length ? "인천 접근 " + md.appr.length : "" },
      { label: "인천 지상", value: md.gndHome.length },
      { label: "해외 지상", value: md.gndAway.length },
      { label: "신호 없음", value: md.lost.length, tone: md.lost.length ? "muted" : "", sub: md.none.length ? "수신 기록 없음 " + md.none.length : "" },
      { label: "오늘 인천 도착", value: state.events ? arr.length : "-", sub: evSub(arr[0]) },
      { label: "오늘 인천 출발", value: state.events ? dep.length : "-", sub: evSub(dep[0]) }
    ]);
  }
  function alertHTML(md) {
    const bad = md.emg;
    if (!bad.length && !(state.err && !state.ac.length)) return "";
    if (bad.length) return `<div class="fo-alert" role="alert">${icon("alert", 18)}<div>${bad.map(it =>
      `<b>${esc(it.fno || it.f.reg)} · ${esc(it.f.reg)}</b> ${esc(it.st.label)} — ${esc(whereTxt(it))}`).join("<br>")}</div></div>`;
    return `<div class="fo-alert is-soft">${icon("alert", 18)}<div>위치 서버에 연결하지 못했습니다. <button type="button" class="link-btn" data-fo-retry>다시 시도</button></div></div>`;
  }
  /* 오늘 도착 · 출발 한 줄 — 시각 · 편명(기체) · 상대 공항(도착이면 출발지, 출발이면 도착지 · 비행 상태) */
  function evRow(e, md) {
    const t = Date.parse(e.at);
    const it = md.items.find(x => F.normHex(x.f.hex) === F.normHex(e.hex));
    const reg = e.reg || (it ? it.f.reg : "");
    /* 앞뒤 기록이 같은 편이어야 짝으로 본다 — 편명이 다르거나 같은 공항으로 돌아온 것이면 중간 공항(수신 없는 지역)을 놓친 것 */
    const fa = F.fnoOf(e.flight);
    const pair = (x) => x && x.apt && x.apt !== e.apt && !(fa && F.fnoOf(x.flight) && F.fnoOf(x.flight) !== fa);
    let other = "";
    if (e.kind === "arr") {
      const d = F.prevDep(state.events, e.hex, t);
      other = d ? (pair(d) ? F.aptName(d.apt) + " 출발" : "출발지 미상") : "";
    } else {
      const a = F.nextArr(state.events, e.hex, t);
      if (a) other = pair(a) ? F.aptName(a.apt) + " " + F.kstHM(Date.parse(a.at)) + " 도착"
        : a.apt === e.apt ? "행선 미상 · " + F.kstHM(Date.parse(a.at)) + " " + F.aptName(a.apt) + " 복귀" : "행선 미상";
      else if (it && it.dep && it.dep.at === e.at && ["air", "appr", "emg", "lost"].indexOf(it.st.code) >= 0)
        other = it.st.code === "lost" ? "신호 없음 · " + F.kstHM(it.st.seen) + " 수신" : it.st.label;
    }
    return `<tr><td class="mono fo-t">${esc(F.kstHM(t))}</td>
      <td class="fo-fn"><b class="mono">${esc(F.fnoOf(e.flight) || "—")}</b><small class="mono">${esc(reg)}</small></td>
      <td class="fo-oth${other ? "" : " is-empty"}">${esc(other || "—")}</td>
      <td class="fo-note">${e.inferred ? ui.chip("시각 추정", "gray") : ""}</td></tr>`;
  }
  function boardsHTML(md) {
    const day0 = F.kstDayStart(md.now);
    const arr = F.eventsOf(state.events, { kind: "arr", apt: F.HOME, since: day0 });
    const dep = F.eventsOf(state.events, { kind: "dep", apt: F.HOME, since: day0 });
    /* 출항 대기 = 인천에 서 있는 기체(스케줄을 쓰지 않으므로 다음 편은 모름). 도착 시각은 날짜까지, 지상 시간 · 상태를 함께 */
    const waitRows = md.gndHome.slice().sort((a, b) => (a.st.since || 0) - (b.st.since || 0)).map(it => {
      const st = it.st, gs = gndState(it, md.now);
      const sd = standOf(it);
      return `<tr>
        <td class="fo-fn"><b class="mono">${esc(it.f.reg)}</b><small>${esc(typeName(it))}</small></td>
        <td class="fo-fn fo-std"><b class="mono">${esc(sd ? sd.st : "—")}</b>${sd && standDep(sd) ? `<small>${esc(standDep(sd))}</small>` : ""}</td>
        <td class="fo-fn"><span class="mono">${esc(st.since ? F.kstWhen(st.since, md.now) : "—")}</span><small>${esc([it.fno, st.since ? F.dur(md.now - st.since) + " 지상" : ""].filter(Boolean).join(" · "))}</small></td>
        <td class="fo-note">${ui.chip(gs.t, gs.tone)}</td></tr>`;
    }).join("");
    const evTable = (list, empty, head, key) => list.length
      ? `<table class="tbl fo-tbl" data-fold="${key}"><thead><tr><th>시각</th><th>편명</th><th>${esc(head)}</th><th></th></tr></thead><tbody>${list.map(e => evRow(e, md)).join("")}</tbody></table>`
      : `<p class="fo-none">${esc(empty)}</p>`;
    return `<div class="fo-boards">
      <section class="card fo-board" aria-label="인천 입항">
        <h2 class="card-title">${icon("down", 18)}<span>인천 입항</span></h2>
        <div class="fo-sub"><h3>접근 중</h3><span class="mono">${md.appr.length}</span></div>
        ${apprListHTML(md)}
        <div class="fo-sub"><h3>오늘 도착</h3><span class="mono">${state.events ? arr.length : "-"}</span></div>
        ${state.events ? evTable(arr, "오늘 도착 기록이 없습니다.", "출발지", "arr") : '<p class="fo-none">불러오는 중</p>'}
      </section>
      <section class="card fo-board" aria-label="인천 출항">
        <h2 class="card-title"><span class="fo-up">${icon("down", 18)}</span><span>인천 출항</span></h2>
        <div class="fo-sub"><h3>출항 대기 · 인천 지상</h3><span class="mono">${md.gndHome.length}</span></div>
        ${waitRows ? `<table class="tbl fo-tbl" data-fold="wait"><thead><tr><th>기체</th><th>주기장</th><th>인천 도착</th><th>상태</th></tr></thead><tbody>${waitRows}</tbody></table>` : '<p class="fo-none">인천에 서 있는 항공기가 없습니다.</p>'}
        <div class="fo-sub"><h3>오늘 출발</h3><span class="mono">${state.events ? dep.length : "-"}</span></div>
        ${state.events ? evTable(dep, "오늘 출발 기록이 없습니다.", "행선", "dep") : '<p class="fo-none">불러오는 중</p>'}
      </section>
    </div>`;
  }
  function fleetHTML(md) {
    const order = { emg: 0, appr: 1, air: 2, lost: 3, gnd: 4, none: 5 };
    const list = md.items.slice().sort((a, b) => (order[a.st.code] - order[b.st.code]) || a.f.reg.localeCompare(b.f.reg));
    return `<section class="card" aria-label="기체 현황">
      <h2 class="card-title">${icon("grid", 18)}<span>기체 현황</span><span class="spacer"></span><span class="fo-cnt mono">${md.items.length}대</span></h2>
      <div class="table-wrap"><table class="tbl fo-fleet" data-fold="fleet">
        <thead><tr><th>기체</th><th>상태</th><th>편명</th><th>위치</th><th>고도 · 속도</th><th>출발</th><th>수신</th></tr></thead>
        <tbody>${list.map(it => {
          const st = it.st, r = it.row || {};
          const fly = st.code === "air" || st.code === "appr" || st.code === "emg";
          return `<tr data-fo-row="${esc(it.f.hex)}">
            <td class="c-ac"><b class="mono">${esc(it.f.reg)}</b><small>${esc(typeName(it))}</small></td>
            <td class="c-st">${ui.chip(st.label, st.tone)}</td>
            <td class="c-fno mono${it.fno ? "" : " is-empty"}">${esc(it.fno || "—")}</td>
            <td class="c-wh${whereTxt(it) ? "" : " is-empty"}">${esc(whereTxt(it) || "—")}</td>
            <td class="c-alt mono${fly ? "" : " is-empty"}">${fly ? esc([altTxt(r), gsTxt(r)].filter(Boolean).join(" · ")) : "—"}</td>
            <td class="c-dep">${it.dep && (fly || st.code === "lost") ? esc((it.dep.apt ? F.aptName(it.dep.apt) : "공항 미상") + " " + F.kstWhen(Date.parse(it.dep.at), md.now)) : "—"}</td>
            <td class="c-seen${st.seen ? "" : " is-empty"}">${st.seen ? esc(F.ago(st.seen, md.now)) : "—"}</td></tr>`;
        }).join("")}</tbody></table></div>
    </section>`;
  }
  function logHTML() {
    const list = F.eventsOf(state.events, { since: Date.now() - 48 * 3600000 });
    return `<section class="card" aria-label="입출항 기록">
      <h2 class="card-title">${icon("clipboard", 18)}<span>입출항 기록</span><span class="spacer"></span><span class="fo-cnt">최근 48시간</span></h2>
      ${!state.events ? '<p class="fo-none">불러오는 중</p>' : list.length ? `<div class="table-wrap"><table class="tbl fo-log" data-fold="log">
        <thead><tr><th>일시</th><th>구분</th><th>공항</th><th>편명</th><th>기체</th><th></th></tr></thead>
        <tbody>${list.map(e => {
          const t = Date.parse(e.at);
          return `<tr><td class="mono fo-t">${esc(F.kstISO(t).slice(5).replace("-", ".") + " " + F.kstHM(t))}</td>
            <td>${e.kind === "arr" ? ui.chip("도착", "blue") : ui.chip("출발", "green")}</td>
            <td>${esc(e.apt ? F.aptName(e.apt) + " (" + e.apt + ")" : "공항 미상")}</td>
            <td class="mono">${esc(F.fnoOf(e.flight) || "—")}</td>
            <td class="mono">${esc(e.reg || "")}</td>
            <td class="fo-note">${e.inferred ? ui.chip("시각 추정", "gray") : ""}</td></tr>`;
        }).join("")}</tbody></table></div>` : '<p class="fo-none">최근 48시간 입출항 기록이 없습니다.</p>'}
    </section>`;
  }
  /* 모바일: 긴 목록은 앞의 몇 줄만 — '더 보기'로 펼친 상태는 1분 갱신 뒤에도 유지 */
  const unfold = {};
  const FOLD_N = { arr: 4, dep: 4, wait: 4, fleet: 5, log: 5 };
  function foldLists(root) {
    const mob = SeMIS.isMobile && SeMIS.isMobile();
    $$("table[data-fold]", root).forEach(t => {
      const key = t.dataset.fold, n = FOLD_N[key] || 5;
      const rows = t.tBodies[0] ? t.tBodies[0].rows.length : 0;
      const host = t.closest(".table-wrap") || t;
      const old = host.nextElementSibling && host.nextElementSibling.classList.contains("fo-more") ? host.nextElementSibling : null;
      if (old) old.remove();
      const fold = mob && rows > n && !unfold[key];
      t.classList.toggle("fo-folded", fold);
      if (t.tBodies[0]) Array.from(t.tBodies[0].rows).forEach((tr, i) => tr.classList.toggle("fo-x", i >= n));
      if (!mob || rows <= n) return;
      const b = document.createElement("button");
      b.type = "button"; b.className = "fo-more";
      b.textContent = fold ? (rows - n) + "건 더 보기" : "접기";
      b.onclick = () => { unfold[key] = !unfold[key]; foldLists(root); };
      host.parentNode.insertBefore(b, host.nextSibling);
    });
  }
  function paintPage() {
    const root = document.getElementById("fo-page");
    if (!root) return;
    const md = model();
    $("#fo-upd").textContent = updText();
    $("#fo-alertbox", root).innerHTML = alertHTML(md);
    $("#fo-stats", root).innerHTML = statsHTML(md);
    $("#fo-boardbox", root).innerHTML = boardsHTML(md);
    $("#fo-fleetbox", root).innerHTML = fleetHTML(md);
    $("#fo-logbox", root).innerHTML = logHTML();
    wireCommon(root, "full");
    foldLists(root);
    $$("[data-fo-row]", root).forEach(tr => tr.onclick = () => {
      const mp = document.getElementById("fo-map");
      if (mp && mp.scrollIntoView) mp.scrollIntoView({ behavior: "smooth", block: "center" });
      focusAc("full", tr.dataset.foRow);
    });
    const rt = $("[data-fo-retry]", root);
    if (rt) rt.onclick = () => refresh(true);
    const leg = root.querySelector(".fo-legend");
    if (leg) leg.innerHTML = legendHTML(md);
    paintMap("full");
  }
  async function refresh(force) {
    const btn = document.getElementById("fo-refresh");
    if (btn) { btn.disabled = true; btn.classList.add("is-busy"); }
    const onPage = !!document.getElementById("fo-page");
    await load({ trail: onPage, events: true, force: !!force });
    if (btn) { btn.disabled = false; btn.classList.remove("is-busy"); }
    paintPage(); paintDash();
  }
  function render(root) {
    const canEdit = SeMIS.canEdit();
    root.innerHTML = ui.head({
      title: TITLE,
      meta: "에어제타 화물기 " + fleet().length + "대 · ADS-B 실시간",
      actions: `<span class="fo-upd" id="fo-upd">${esc(updText())}</span>
        <button type="button" class="btn btn-ghost btn-sm ph-rare" id="fo-refresh" title="위치 새로고침">${icon("refresh", 16)}<span>새로고침</span></button>
        ${SeMIS.isAdmin() ? `<button type="button" class="btn btn-ghost btn-sm ph-rare" id="fo-fleet-edit">${icon("sliders", 16)}<span>기체 목록</span></button>
          <button type="button" class="btn btn-ghost btn-sm ph-rare" id="fo-field">${icon("lock", 16)}<span>현장용 화면 · PIN</span></button>` : ""}`
    }) + `<div id="fo-page">
      <div id="fo-alertbox"></div>
      <div id="fo-stats"></div>
      <section class="card fo-mapcard" aria-label="항공기 위치">
        <div class="fo-mapwrap">
          <div class="fo-map fo-map-full" id="fo-map" role="region" aria-label="에어제타 항공기 위치 지도"><div class="fo-map-msg">지도 불러오는 중</div></div>
          <div class="fo-legend" aria-hidden="true"></div>
          ${toolsHTML("full")}
        </div>
      </section>
      <div id="fo-boardbox"></div>
      <div id="fo-fleetbox"></div>
      <div id="fo-logbox"></div>
    </div>`;
    $("#fo-refresh", root).onclick = () => refresh(true);
    const fe = $("#fo-fleet-edit", root);
    if (fe) fe.onclick = fleetModal;
    const ff = $("#fo-field", root);
    if (ff) ff.onclick = fieldModal;
    paintPage();
    mountMap($("#fo-map", root), "full");
    load({ trail: true, events: true }).then(() => { paintPage(); });
    ensureTimer();
  }

  /* 1분마다 — 운항 현황 · 대시보드를 보고 있고 탭이 보일 때만 */
  let timer = 0;
  function ensureTimer() {
    if (timer || typeof setInterval === "undefined") return;
    timer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      const onPage = !!document.getElementById("fo-page"), onDash = !!document.getElementById("dash-flt");
      if (!onPage && !onDash) return;
      if (!onPage && liveFresh() && Date.now() - state.ts < LIVE_BASE - 5000) return;   // 실시간 수신 중 — 기록 · 기체 목록은 2분마다
      load({ trail: onPage, events: true, force: true }).then(() => { paintPage(); paintDash(); });
    }, REFRESH_MS);
  }
  /* 다른 탭에 있다 돌아오면 바로 갱신 */
  let showT = 0;
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => {
    clearTimeout(showT);                                              // 가려지면 실시간 연결을 바로 끊고, 돌아오면 잠깐 머문 뒤 다시 잇는다
    if (document.hidden) liveSync(); else showT = setTimeout(liveSync, LIVE_SHOW);
    if (document.hidden) return;
    if (!document.getElementById("fo-page") && !document.getElementById("dash-flt")) return;
    if (Date.now() - state.ts > REFRESH_MS) refresh(false);
  });

  /* ── 기체 목록 편집 (시스템관리자) ── */
  function fleetModal() {
    if (!SeMIS.isAdmin()) return;
    let rows = fleet().map(f => Object.assign({}, f));
    const rowHTML = (f, i) => `<div class="fl-row" data-i="${i}">
      <input class="fl-reg mono" value="${esc(f.reg)}" placeholder="HL7421" aria-label="등록부호" maxlength="8">
      <input class="fl-hex mono" value="${esc(f.hex)}" placeholder="71bc21" aria-label="ICAO 주소(16진수 6자리)" maxlength="6">
      <select class="fl-type" aria-label="기종">${TYPES.concat(TYPES.indexOf(f.type) < 0 && f.type ? [f.type] : []).map(t => `<option value="${esc(t)}"${t === f.type ? " selected" : ""}>${esc(F.AC_TYPES[t] || t)}</option>`).join("")}</select>
      <input class="fl-model" value="${esc(f.model || "")}" placeholder="747-400F" aria-label="형식">
      <button type="button" class="mt-btn danger" data-fl-del="${i}" title="삭제" aria-label="삭제">${icon("x", 16)}</button></div>`;
    const paint = () => {
      $("#fl-list").innerHTML = rows.map(rowHTML).join("");
      $$("#fl-list .fl-reg").forEach(inp => inp.oninput = () => {
        const row = inp.closest(".fl-row"), hx = $(".fl-hex", row);
        const auto = F.hlHex(inp.value);
        if (auto && (!hx.value || hx.dataset.auto === "1" || F.hlHex(rows[+row.dataset.i].reg) === hx.value)) { hx.value = auto; hx.dataset.auto = "1"; }
      });
      $$("#fl-list [data-fl-del]").forEach(b => b.onclick = () => { collect(); rows.splice(+b.dataset.flDel, 1); paint(); });
    };
    const collect = () => {
      rows = $$("#fl-list .fl-row").map(r => ({
        reg: $(".fl-reg", r).value.trim().toUpperCase(), hex: F.normHex($(".fl-hex", r).value).slice(0, 6),
        type: $(".fl-type", r).value, model: $(".fl-model", r).value.trim()
      }));
    };
    openModal(`<h3>기체 목록</h3>
      <div class="fl-head"><span>등록부호</span><span>ICAO 주소 ${ui.tip("트랜스폰더 고유 주소(16진수 6자리). HL74xx·HL75xx·HL76xx·HL8xxx는 등록부호를 넣으면 자동으로 채워진다.", "ICAO 주소 설명")}</span><span>기종</span><span>형식</span><span></span></div>
      <div id="fl-list" class="fl-list"></div>
      <div class="fl-foot"><button type="button" class="btn btn-soft btn-sm" id="fl-add">${icon("plus", 16)}<span>기체 추가</span></button>
        <button type="button" class="link-btn" id="fl-reset">기본값(15대)</button></div>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" id="fl-cancel">취소</button><button type="button" class="btn btn-primary" id="fl-save">저장</button></div>`, { wide: true });
    paint();
    $("#fl-add").onclick = () => { collect(); rows.push({ reg: "", hex: "", type: "B744", model: "" }); paint(); const r = $$("#fl-list .fl-reg"); if (r.length) r[r.length - 1].focus(); };
    $("#fl-reset").onclick = () => { rows = F.DEFAULT_FLEET.map(f => Object.assign({}, f)); paint(); };
    $("#fl-cancel").onclick = closeModal;
    $("#fl-save").onclick = () => {
      collect();
      const list = rows.filter(r => r.reg || r.hex);
      const bad = list.find(r => !/^[A-Z0-9-]{3,8}$/.test(r.reg) || !/^[0-9a-f]{6}$/.test(r.hex));
      if (bad) { toast((bad.reg || "빈 칸") + " — 등록부호와 ICAO 주소(16진수 6자리)를 확인하세요."); return; }
      const dup = list.find((r, i) => list.findIndex(x => x.hex === r.hex) !== i);
      if (dup) { toast(dup.reg + " — ICAO 주소가 겹칩니다."); return; }
      if (!list.length) { toast("기체를 한 대 이상 두어야 합니다."); return; }
      SeMIS.data.fleet = list;
      SeMIS.save();
      closeModal();
      toast("기체 목록을 저장했습니다. 다음 갱신부터 반영됩니다.");
      paintPage(); paintDash();
    };
  }

  /* ── 현장용 화면(flight.html) PIN (시스템관리자) — PIN 은 서버(bcrypt)에만, 화면은 상태만 받음 ── */
  const FIELD_PAGE = "flight.html";
  const fieldUrl = () => { try { return new URL(FIELD_PAGE, location.href).href.replace(/[?#].*$/, ""); } catch (e) { return FIELD_PAGE; } };
  const PIN_RE = /^[0-9]{6,10}$/;
  async function fieldCall(p) {
    if (!window.SemisSync || !SemisSync.rpc) throw new Error("offline");
    return SemisSync.rpc("semis_logi_flight_admin", { p });
  }
  function fieldModal() {
    if (!SeMIS.isAdmin()) return;
    const url = fieldUrl(), Q = window.SemisQR;
    openModal(`<h3>현장용 운항 현황</h3>
      <div class="fp-link"><div class="fp-qr">${Q ? Q.svg(url, { ecc: "M", size: 148, margin: 2 }) : ""}</div>
        <div class="fp-link-r"><code class="mono fp-url" id="fp-url">${esc(url)}</code>
          <div class="fp-acts"><button type="button" class="btn btn-ghost btn-sm" id="fp-copy">${icon("copy", 15)}<span>주소 복사</span></button>
            <a class="btn btn-ghost btn-sm" id="fp-ins" href="install.html" target="_blank" rel="noopener">${icon("down", 15)}<span>앱 설치 안내</span></a></div>
          <p class="fp-st" id="fp-st" aria-live="polite">불러오는 중</p></div></div>
      <div class="fp-form">
        <label class="fp-f"><span>새 PIN</span><input type="password" id="fp-a" inputmode="numeric" autocomplete="new-password" maxlength="10" placeholder="숫자 6~10자리"></label>
        <label class="fp-f"><span>한 번 더</span><input type="password" id="fp-b" inputmode="numeric" autocomplete="new-password" maxlength="10"></label>
      </div>
      <div class="modal-actions"><button type="button" class="btn btn-ghost fp-cut" id="fp-cut" hidden>현장 접속 모두 끊기</button><span class="spacer"></span>
        <button type="button" class="btn btn-ghost" data-act="cancel">닫기</button><button type="button" class="btn btn-primary" id="fp-save">PIN 저장</button></div>`);
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    $("#fp-copy").onclick = async () => { try { await navigator.clipboard.writeText(url); toast("주소를 복사했습니다."); } catch (e) { toast("복사하지 못했습니다. 주소를 직접 선택해 복사하세요.", true); } };
    const paintSt = async () => {
      const st = $("#fp-st");
      if (!st) return;
      try {
        const d = await fieldCall({ act: "info" });
        if (!$("#fp-st")) return;
        const when = (v) => (v ? F.kstISO(Date.parse(v)).replace(/-/g, ".") + " " + F.kstHM(Date.parse(v)) : "");
        st.innerHTML = d && d.set
          ? `${ui.chip("PIN 설정됨", "green")} <span>${esc(when(d.at))}${d.by ? " · " + esc(d.by) : ""}</span>` +
            (d.last ? `<br><span class="fp-dim">마지막 접속 ${esc(when(d.last))}</span>` : "") +
            (d.fails ? `<br><span class="fp-dim">하루 틀린 시도 ${esc(String(d.fails))}회</span>` : "") +
            (d.strict ? "" : `<br>${ui.chip("서버 확인 준비 중", "amber")}`)
          : `${ui.chip("PIN 미설정", "gray")}`;
        const cut = $("#fp-cut");
        if (cut) cut.hidden = !(d && d.set);
      } catch (e) {
        st.textContent = e && e.status === 403 ? "권한이 없습니다." : "서버에서 상태를 받지 못했습니다.";
      }
    };
    paintSt();
    $("#fp-save").onclick = async () => {
      const a = $("#fp-a").value.trim(), b = $("#fp-b").value.trim();
      if (!PIN_RE.test(a)) { toast("PIN 은 숫자 6~10자리입니다.", true); $("#fp-a").focus(); return; }
      if (a !== b) { toast("두 번 넣은 PIN 이 다릅니다.", true); $("#fp-b").focus(); return; }
      const btn = $("#fp-save");
      btn.disabled = true;
      try {
        const d = await fieldCall({ act: "pin", pin: a });
        if (!d || !d.ok) throw new Error((d && d.error) || "fail");
        $("#fp-a").value = ""; $("#fp-b").value = "";
        toast("현장용 PIN 을 저장했습니다. 현장 기기는 새 PIN 으로 다시 들어옵니다.");
        paintSt();
      } catch (e) {
        toast("PIN 을 저장하지 못했습니다.", true);
      } finally { if ($("#fp-save")) $("#fp-save").disabled = false; }
    };
    $("#fp-cut").onclick = () => confirmModal("현장 기기의 접속을 모두 끊습니다. 다시 들어오려면 PIN 을 넣어야 합니다.", async () => {
      try {
        const d = await fieldCall({ act: "cut" });
        if (!d || !d.ok) throw new Error("fail");
        toast("현장 접속을 모두 끊었습니다.");
      } catch (e) { toast("끊지 못했습니다.", true); }
    });
  }

  SeMIS.registerModule(MOD, {
    title: TITLE,
    navBadge() { const n = model().appr.length; return n || ""; },
    render
  });

  if (window.SemisSearch) SemisSearch.register({
    id: MOD, group: TITLE, ico: "plane", module: MOD,
    items: () => fleet().map(f => ({ title: f.reg, sub: (F.AC_TYPES[f.type] || f.type) + " · " + (f.model || ""), route: MOD, focus: SeMIS.seekSel("data-fo-row", f.hex) }))
  });

  window.SemisFlight = { dashHTML, mountDash, paintDash, load, model, state, refresh, fleet, aptPopHTML, gndState, maps, MAX_Z, fieldUrl, goStand, standOf,
    setLive, setView, homeView, live, liveTake, drPos };
})();
