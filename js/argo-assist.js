/* 아르고 비서 — 부엉이가 화면을 옮겨 다니며 먼저 안내 · 제안하고, 확인을 받아 대신 처리한다(아르고 대화창은 js/argo.js).
   · 언제 말할지는 이 파일의 규칙이 판단한다 — AI 호출 없음. AI 는 'AI' 표시 단추(이 화면 정리 · 직접 물어보기)를 눌렀을 때만.
   · 저장은 내용을 먼저 보여 주고 누른 뒤에만, 되돌리기를 함께 준다. 할 일 등록은 안전보안파트 이상.
   · 말하지 않는 때: 글을 쓰는 중 · 창이나 패널이 열려 있을 때(일정 등록 창의 채우기 제안만 예외) · 위협전화 · SERP 실상황 · 첫 동기화 전.
     화면에 들어온 직후에만 말하고, 이미 작업을 시작했으면 숫자만 표시한다. 같은 용건은 하루 한 번.
   · 말 거는 정도(조용히 · 필요할 때만 · 적극적) · 끈 안내 · 오늘은 그만 = 계정별 화면 설정(navPrefs.aa, 이 브라우저).
   · 자동 시작은 브라우저에서만(jsdom 시험은 SemisAssist.start()). */
"use strict";

window.SemisAssist = (() => {
  const OWL = 66, IN_MS = 900, WIN_MS = 8000, REST_MS = 30000, HOP_MS = 45000, HOP_N = 4;
  const HIDE_AT = ["serp", "threat", "argo"];                       // 비상 상황 화면에는 부엉이도 두지 않는다
  const WARN = { week: 1, month: 5, quarter: 7, year: 14 };         // 점검 마감을 알리기 시작하는 날(남은 일수)
  const TRAIN_DAYS = 30, PAST_DAYS = 400;
  const WD = ["일", "월", "화", "수", "목", "금", "토"];
  const MODES = [["quiet", "조용히", "숫자만 표시하고, 누를 때만 말합니다."], ["need", "필요할 때만", "용건이 있을 때만 먼저 말합니다."], ["active", "적극적", "메뉴를 열 때마다 먼저 말합니다."]];

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const arr = (v) => (Array.isArray(v) ? v : []);
  const esc = (s) => SeMIS.esc(String(s == null ? "" : s));
  const D = () => SeMIS.data;
  const C = () => window.SemisCalendar;
  const A = () => window.SemisArgo;
  const isISO = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
  const p2 = (n) => String(n).padStart(2, "0");
  const dom = () => /jsdom/i.test((navigator && navigator.userAgent) || "");
  const tryDo = (f, d) => { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } };

  let fixed = "", fixedHM = "";
  const today = () => { if (fixed) return fixed; const d = new Date(); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); };
  const nowHM = () => { if (fixedHM) return fixedHM; const d = new Date(); return p2(d.getHours()) + ":" + p2(d.getMinutes()); };
  const add = (iso, n) => C().addDays(iso, n);
  const gap = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);
  const wd = (iso) => WD[new Date(iso + "T00:00:00Z").getUTCDay()];
  const md = (iso) => iso.slice(5, 7) + "." + iso.slice(8) + "(" + wd(iso) + ")";
  const ymd = (iso) => iso.slice(0, 4) + "." + md(iso);
  const rank = () => SeMIS.roleRank();
  const okMod = (m) => !!(A() && A().goOk(m));

  /* ── 계정별 설정 ── */
  const pref = () => { const p = SeMIS.navPrefs().aa; return p && typeof p === "object" ? p : {}; };
  const setPref = (o) => SeMIS.setNavPref({ aa: Object.assign({}, pref(), o) });
  const mode = () => (MODES.some(m => m[0] === pref().mode) ? pref().mode : "need");
  const muted = () => pref().mute === today();
  const isOff = (k) => arr(pref().off).indexOf(k) >= 0;
  /* 용건별 마지막으로 말한 날 — every 일이 지나야 다시 말한다(기본 하루 한 번) */
  const seen = (k, every) => { const d = (pref().seen || {})[k]; return isISO(d) && d <= today() && gap(d, today()) < (every || 1); };
  function mark(keys) {
    const lim = add(today(), -40), old = pref().seen || {}, n = {};
    Object.keys(old).forEach(k => { if (old[k] >= lim) n[k] = old[k]; });
    [].concat(keys).forEach(k => { n[k] = today(); });
    setPref({ seen: n });
  }

  const st = { on: false, uid: "", route: "", at: 0, ready: 0, acted: false, typed: 0, tok: 0, open: false, busy: false, key: "", o: null, target: null,
    pend: null, tour: null, nav: null, hops: [], lost: false, form: null, need: null, needAt: 0, idle: 0, muteOwl: false, x: 0, y: 0, z: 1 };
  let L = null, owl = null, bub = null, ring = null, badge = null, bin = null, timer = 0, gtimer = 0;

  /* ══ 용건 찾기 — 모두 이미 화면에 있는 자료로 센다 ══ */
  /* 순찰 시각은 최근 기록에서 가장 늦은 때를 기준으로 — 평소 시각이 지났는데 비어 있을 때만 */
  function patrolRow(t) {
    const P = window.SemisPatrol;
    if (!P || !okMod("daily-safety") || !SeMIS.mayWrite("patrol", rank() >= 2)) return null;
    const s = P.stOf(t);
    if (s !== "todo" && s !== "prog") return null;
    const days = P.days().filter(d => d && isISO(d.date) && d.date < t).sort((a, b) => b.date.localeCompare(a.date));
    const dow = new Date(t + "T00:00:00Z").getUTCDay();
    if ((dow === 0 || dow === 6) && ![7, 14, 21].some(n => P.hasPatrol(P.dayOf(add(t, -n))))) return null;   // 주말 순찰을 하지 않는 곳
    const r = P.dayOf(t) || {};
    const usual = (k, d) => days.map(x => x[k] && x[k].name && x[k].t).filter(Boolean).slice(0, 10).sort().pop() || d;
    const miss = [["am", "오전", "11:00"], ["pm", "오후", "17:00"]].filter(([k, , d]) => !(r[k] && r[k].name) && nowHM() > usual(k, d));
    if (!miss.length) return null;
    const nm = miss.map(m => m[1]).join(" · ") + "분";
    return { id: "patrol-" + miss.map(m => m[0]).join(""), label: "순찰일지 " + nm, val: "미작성", hot: 1, show: (s2) => dashStep(s2, '.td-row[data-go="daily-safety"]', "순찰일지 " + nm + "이 비어 있습니다", "순찰을 마쳤으면 바로 작성할 수 있습니다.", "작성하러 가기", () => SeMIS.navigate("daily-safety")) };
  }
  const canLog = () => SeMIS.mayWrite("seclog", rank() >= 2);
  const canTask = () => !!(window.SemisTasks && SemisTasks.canUse() && SemisTasks.canEdit() && okMod("tasks"));
  const refOf = (tid, k) => "seclog|" + tid + "|" + k;
  const taskOf = (ref) => (window.SemisTasks ? arr(D().tasks).find(x => x && x.ref === ref) : null) || null;
  /* 마감이 가까운 점검 — 전산으로 기록하는 주 · 월 · 분기 · 연 양식 */
  function checks(t) {
    const S = window.SemisSeclog;
    if (!S || !okMod("inspection")) return [];
    return S.templates().filter(x => x.vis !== "dim" && WARN[x.cycle]).map(x => {
      const n = S.nextDue(x, t), left = isISO(n.due) ? gap(t, n.due) : -1;
      if (n.done || left < 0 || left > WARN[x.cycle]) return null;
      const ref = refOf(x.id, n.cur);
      return { tid: x.id, k: n.cur, name: x.name, cycle: x.cycle, due: n.due, left, per: S.periodLabel(x, n.cur), ref, task: taskOf(ref) };
    }).filter(Boolean).sort((a, b) => a.due.localeCompare(b.due));
  }
  /* 할 일로 등록한 점검은 마감 하루 전부터 다시 알린다 */
  const openChecks = (t) => checks(t).filter(c => !c.task || c.left <= 1);
  /* 최근 사흘 안에 빠진 일일 점검 */
  function gaps(t) {
    const S = window.SemisSeclog;
    if (!S || !okMod("inspection") || !canLog()) return [];
    const from = add(t, -3), out = [];
    S.templates().filter(x => x.vis !== "dim" && x.cycle === "day").forEach(x => arr(S.status(x, t).missing).forEach(c => {
      const k = c && c.k ? c.k : c;
      if (isISO(k) && k >= from && k < t) out.push({ tid: x.id, name: x.name, k });
    }));
    return out.sort((a, b) => a.k.localeCompare(b.k));
  }
  /* 이수 기한이 가깝거나 지난 인원 — '미이수'는 날짜가 없어 뺀다 */
  function dues(t) {
    const T = window.SemisTraining;
    if (!T || !okMod("training")) return [];
    return arr(T.alertSummary(t).list).map(c => ({ name: c.p.name, dept: c.p.dept || "", course: c.g.name, st: c.st, d: T.ddDate(c), dd: T.ddLabel(c, t) }))
      .filter(c => isISO(c.d) && (c.st !== "soon" && c.st !== "ok" ? true : gap(t, c.d) <= TRAIN_DAYS)).sort((a, b) => a.d.localeCompare(b.d));
  }
  const people = (l) => new Set(l.map(c => c.name + "|" + c.dept)).size;
  const near = (l, t) => l.some(c => { const g = gap(t, c.d); return g >= 0 && g <= 7; });

  function dashRows(t) {
    const out = [], push = (r) => { if (r) out.push(r); };
    push(tryDo(() => patrolRow(t), null));
    if (window.SemisTasks && okMod("tasks") && SemisTasks.canUse()) {
      const n = tryDo(() => SemisTasks.todayData().late, 0);
      if (n) push({ id: "tasks", label: "기한이 지난 할 일", val: n + "건", hot: 1, show: (s) => dashStep(s, "#td-tk", "기한이 지난 할 일이 " + n + "건 있습니다", "마쳤으면 완료로, 아니면 기한을 고쳐 두시면 됩니다.", "할 일 열기", () => SeMIS.navigate("tasks")) });
    }
    if (window.SemisAudit && okMod("audit")) {
      const n = tryDo(() => SemisAudit.dashData().late, 0);
      if (n) push({ id: "audit", label: "기한이 지난 수검 지적", val: n + "건", hot: 1, show: (s) => dashStep(s, "#td-aud", "기한이 지난 수검 지적이 " + n + "건 있습니다", "조치 결과를 넣거나 기한을 확인해 주세요.", "수검 대응 열기", () => SeMIS.navigate("audit")) });
    }
    if (window.SemisDesk && SeMIS.supportOk("desk") && SemisDesk.canW()) {
      const n = tryDo(() => SemisDesk.pending().length, 0);
      if (n) push({ id: "desk", label: "접수 카운터 확인 대기", val: n + "건", show: (s) => dashStep(s, supEl("desk"), "확인을 기다리는 문서가 " + n + "건 있습니다", "내용을 확인하면 알맞은 화면에 저장됩니다.", "접수 카운터 열기", () => SeMIS.openSupport("desk")) });
    }
    const g = tryDo(() => gaps(t), []), c = tryDo(() => openChecks(t), []);
    if (g.length) push({ id: "gaps", label: "빠진 일일 점검", val: g.length + "건", hot: 1, at: "inspection", show: (s) => gapStep(s, g) });
    if (c.length) push({ id: "checks", label: c.length === 1 ? c[0].name : cycName(c) + " " + c.length + "건", val: md(c[0].due) + "까지", hot: 1, at: "inspection", show: (s) => checkStep(s) });
    const d = tryDo(() => dues(t), []);
    if (d.length) push({ id: "dues", label: "교육 이수 기한", val: people(d) + "명", weak: !near(d, t), at: "training", show: (s) => dueStep(s) });
    return out;
  }
  const cycName = (l) => (l.every(c => c.cycle === l[0].cycle) ? { week: "주간", month: "월간", quarter: "분기", year: "연간" }[l[0].cycle] + " 점검" : "점검");

  /* 화면마다 먼저 말할 용건 — { n(건수), keys(본 표시), every, talk } 또는 null */
  function needOf(route) {
    const t = today();
    if (route === "dashboard") {
      const rows = dashRows(t);
      if (!rows.length) return null;
      const hard = rows.filter(r => !r.weak), use = hard.length ? hard : rows;
      return { n: rows.length, off: "dashboard", every: hard.length ? 1 : 7, keys: use.map(r => "d:" + r.id), talk: () => morning() };
    }
    if (route === "inspection") {
      const g = gaps(t), c = openChecks(t);
      if (!g.length && !c.length) return null;
      return { n: g.length + c.length, off: "inspection", every: 1, keys: g.map(x => "g:" + x.tid + x.k).concat(c.map(x => "c:" + x.tid + x.k)), talk: () => (c.length ? checkStep() : gapStep(null, g)) };
    }
    if (route === "training") {
      const d = dues(t);
      if (!d.length) return null;
      return { n: people(d), off: "training", every: near(d, t) ? 1 : 7, keys: ["training"], talk: () => dueStep() };
    }
    return null;
  }
  function need() {
    if (!st.needAt || Date.now() - st.needAt > 60000) { st.need = tryDo(() => needOf(st.route), null); st.needAt = Date.now(); }
    return st.need;
  }
  const fresh = (n) => !!(n && n.keys.some(k => !seen(k, n.every)));

  /* ══ 말하는 때 ══ */
  const shown = (el) => !!el && (dom() || el.getClientRects().length > 0);
  const modalOn = () => { const m = $("#modal-overlay"); return !!m && !m.classList.contains("hidden"); };
  function canShow() {
    if (!SeMIS.user || !SeMIS.supportOk("argo")) return false;
    const lg = $("#login-overlay"), app = $("#app"), r = st.route;
    if (lg && !lg.classList.contains("hidden")) return false;
    if (window.SemisPanel && SemisPanel.stack && SemisPanel.stack.length) return false;
    if ($("#tour") || $("#asheet") || $("dialog[open]")) return false;
    if (app && app.classList.contains("sheet-open")) return false;
    return !(HIDE_AT.indexOf(r) >= 0 || r.indexOf("embed/") === 0);
  }
  /* 실상황 — 하루 안에 시작해 끝나지 않은 위협전화 · SERP 기록 */
  function crisis() {
    return ["SemisThreat", "SemisSerp"].some(k => {
      const r = tryDo(() => window[k].activeRun(), null), s = r ? Date.parse(r.start || "") : NaN;
      return !isNaN(s) && Date.now() - s < 864e5;
    });
  }
  const typing = () => {
    const a = document.activeElement;
    return Date.now() - st.typed < 3000 || !!(a && a !== document.body && !(L && L.contains(a)) && shown(a) && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable));
  };
  const synced = () => { const s = window.SemisSync; return !s || (s.status !== "init" && !tryDo(() => s.isStale(), false)); };
  const inWindow = () => { const d = Date.now() - Math.max(st.at, st.ready); return d >= IN_MS && d <= WIN_MS && !st.acted; };

  function tick() {
    if (!L) return;
    const show = canShow();
    if (L.hidden === show) { L.hidden = !show; if (show) dockNow(); }
    if (!show) { if (st.open) fold(true); return; }
    owl.classList.toggle("off", muted());
    if (!synced() || !(dom() || SeMIS.navPrefs().tourDone)) return;
    if (!st.ready) st.ready = Date.now();
    if (st.open || st.busy || st.nav) return;
    const c = crisis();
    if (muted() || c) { if (!st.pend || c) { st.pend = null; count(0); } return; }
    if (st.pend) return;
    const free = !document.hidden && !modalOn() && !typing() && inWindow(), m = mode();
    const n = need(), go = n && !isOff(n.off) && fresh(n);
    if (!go && st.lost && !isOff("lost") && !seen("lost")) {
      if (m === "quiet") { st.lost = false; return later(1, jobs); }
      if (free) { st.lost = false; mark("lost"); return jobs(true); }
    }
    if (go && m !== "quiet" && free) { mark(n.keys); return n.talk(); }
    if (go) return count(n.n);
    count(0);
    if (m === "active" && free && !isOff("offer") && !seen("a:" + st.route)) { const f = offer(); if (f) { mark("a:" + st.route); f(); } }
  }
  function later(n, fn) { st.pend = fn; count(n); }
  function count(n) { if (!badge) return; badge.textContent = n > 99 ? "99+" : String(n || ""); badge.hidden = !n; owl.setAttribute("aria-label", "아르고 비서" + (n ? " — 알릴 일 " + n + "건" : "")); }

  /* ══ 부엉이 ══ */
  function build() {
    L = document.createElement("div");
    L.className = "aa no-print"; L.id = "aa"; L.hidden = true;
    L.innerHTML = '<div class="aa-ring" aria-hidden="true"></div>' +
      '<button type="button" class="aa-owl" aria-label="아르고 비서" aria-expanded="false" aria-controls="aa-bub"><span class="aa-body" aria-hidden="true"></span><span class="aa-n" aria-hidden="true" hidden></span></button>' +
      '<section class="aa-bub" id="aa-bub" aria-label="아르고 안내" aria-live="polite" inert><span class="aa-tip" aria-hidden="true"></span><div class="aa-in"></div></section>';
    document.body.appendChild(L);
    ring = $(".aa-ring", L); owl = $(".aa-owl", L); bub = $(".aa-bub", L); badge = $(".aa-n", L); bin = $(".aa-in", L);
    face("idle");
    owl.addEventListener("click", () => { if (st.open) return fold(); const f = st.pend; if (f) { st.pend = null; count(0); f(); } else menu(); });
    bub.addEventListener("click", onBub);
    bub.addEventListener("submit", (e) => { e.preventDefault(); const q = $(".aa-f input", bub); if (q) findJob(q.value); });
  }
  function face(s) {
    const b = $(".aa-body", owl);
    b.innerHTML = window.SemisOwl ? SemisOwl.svg(s, OWL) : "";
    const g = $$("polygon", b);
    if (g[5]) { g[4].classList.add("aa-wl"); g[5].classList.add("aa-wr"); }
    owl.classList.toggle("think", s === "thinking");
  }
  const calm = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const phone = () => !!(SeMIS.isMobile && SeMIS.isMobile());
  const size = () => { const v = window.visualViewport; return { w: document.documentElement.clientWidth || window.innerWidth || 1024, h: v ? v.height + v.offsetTop : window.innerHeight || 768 }; };
  /* 모바일 하단 메뉴 위 */
  function floor() {
    const s = size(), tb = $("#tabbar"), r = !L.classList.contains("top") && phone() && shown(tb) ? tb.getBoundingClientRect() : null;
    return r && r.height && r.top < s.h ? r.top - 8 : s.h - (phone() ? 10 : 20);
  }
  const REST_Z = () => (phone() ? 0.73 : 0.82);
  const dock = () => { const s = size(); return { x: s.w - OWL - (phone() ? 10 : 20), y: floor() - OWL }; };
  const tf = (x, y, z, r) => "translate(" + x + "px," + y + "px)" + (r ? " rotate(" + r + "deg)" : "") + " scale(" + z + ")";
  function put(x, y, z) { st.x = x; st.y = y; if (z) st.z = z; owl.style.transform = tf(x, y, st.z); }
  function dockNow() { const d = dock(); put(d.x, d.y, REST_Z()); }
  async function fly(x, y, z) {
    const x0 = st.x, y0 = st.y, z0 = st.z, dx = x - x0, dy = y - y0, dist = Math.hypot(dx, dy);
    if (dist < 4 || calm() || !owl.animate || L.hidden) { put(x, y, z); return; }
    const lift = Math.min(150, 30 + dist * 0.2), n = 16, kf = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, e = t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
      kf.push({ transform: tf(x0 + dx * e, Math.max(4, y0 + dy * e - Math.sin(Math.PI * e) * lift), z0 + (z - z0) * e, Math.sin(Math.PI * t) * Math.max(-14, Math.min(14, dx / 24))) });
    }
    owl.classList.add("fly");
    const a = owl.animate(kf, { duration: Math.min(1000, 380 + dist * 0.75), easing: "linear" });
    put(x, y, z);
    try { await a.finished; } catch (e) { /* 새 비행이 이어받음 */ }
    owl.classList.remove("fly"); owl.classList.add("land");
    setTimeout(() => owl.classList.remove("land"), 360);
  }

  /* ══ 말풍선 ══ */
  function find(at) {
    if (!at) return null;
    if (typeof at === "function") return at();
    if (typeof at !== "string") return at.isConnected ? at : null;
    return (st.form ? $$(at, $("#modal-box")) : $$(at)).filter(e => !L.contains(e) && shown(e))[0] || null;
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  /* 대상을 가리지 않는 쪽부터 — 오른쪽 · 위 · 아래 · 왼쪽. 모바일은 아래 카드, 대상이 아래쪽이면 그 위 */
  function place(el) {
    const s = size(), w = bub.offsetWidth, h = bub.offsetHeight, top = OWL + 6, r = el ? el.getBoundingClientRect() : null;
    if (phone()) {
      let by = floor() - h;
      if (r && r.height && r.bottom + 8 > by && r.top < s.h) by = Math.max(OWL + 4, r.top - h - 14);
      return { bx: 10, by, ox: s.w - OWL - 16, oy: Math.max(2, by - OWL + 6), side: "n" };
    }
    const base = { bx: s.w - w - 20, by: s.h - h - 22, side: "n" };
    let c = base;
    if (r && r.width) {
      const my = clamp(r.top + Math.min(r.height, 60) / 2 - 40, top, Math.max(top, s.h - h - 14)), mx = clamp(r.left + r.width / 2 - w / 2, 14, Math.max(14, s.w - w - 14));
      c = [{ ok: r.right + 22 + w < s.w - 10, bx: r.right + 22, by: my, side: "l" },
        { ok: r.top - 24 - h > top, bx: mx, by: r.top - 24 - h, side: "b" },
        { ok: r.bottom + 26 + h < s.h - 10, bx: mx, by: r.bottom + 26, side: "t", beside: true },
        { ok: r.left - 22 - w > 10, bx: r.left - 22 - w, by: my, side: "r" }].find(o => o.ok) || base;
      if (c !== base) c.r = r;
    }
    const ox = c.beside ? (c.bx + w + OWL + 6 < s.w ? c.bx + w + 2 : c.bx - OWL - 2) : c.bx + w - OWL - 10;
    return Object.assign(c, { ox, oy: c.beside ? c.by + 4 : c.by - OWL + 5 });
  }
  function layBub(p) {
    bub.style.left = p.bx + "px"; bub.style.top = p.by + "px";
    const tip = $(".aa-tip", bub), w = bub.offsetWidth, h = bub.offsetHeight;
    tip.dataset.s = p.side; tip.style.left = tip.style.top = "";
    if (!p.r) return;
    if (p.side === "l" || p.side === "r") tip.style.top = clamp(p.r.top + Math.min(p.r.height, 60) / 2 - p.by - 7, 16, h - 30) + "px";
    else tip.style.left = clamp(p.r.left + p.r.width / 2 - p.bx - 7, 16, w - 30) + "px";
  }
  function layRing() {
    const el = st.target;
    if (!st.open || !el || !el.isConnected || !shown(el)) { ring.classList.remove("on"); return; }
    const r = el.getBoundingClientRect();
    Object.assign(ring.style, { left: r.left - 3 + "px", top: r.top - 3 + "px", width: r.width + 6 + "px", height: r.height + 6 + "px" });
    ring.classList.add("on");
  }
  function lay() { if (!st.open) return; const p = place(st.target); layBub(p); put(p.ox, p.oy, 1); layRing(); }
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  function boxOf(el) {
    for (let c = el.parentElement; c && c !== document.body && c !== document.documentElement; c = c.parentElement)
      if (c.scrollHeight > c.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(c).overflowY)) return c;
    return document.scrollingElement || document.documentElement;
  }
  async function reveal(el) {
    if (dom()) return;
    const s = size(), r = el.getBoundingClientRect(), b = boxOf(el), m = phone(), inBox = b !== document.scrollingElement && b.id !== "main";
    const k = inBox ? b.getBoundingClientRect() : { top: 0, bottom: s.h };
    const lo = Math.max(k.top, inBox ? 0 : m ? 110 : 90), hi = Math.min(k.bottom, m && !st.form ? s.h * 0.44 : s.h - 30);
    if (r.top >= lo && (r.bottom <= hi || r.height > hi - lo)) return;
    const want = m || r.height > hi - lo ? lo + 8 : lo + Math.max(0, (hi - lo - r.height) * 0.4);
    b.scrollTo({ top: b.scrollTop + r.top - want, behavior: calm() ? "auto" : "smooth" });
    let last = -1;
    for (let i = 0; i < 30 && last !== b.scrollTop; i++) { last = b.scrollTop; await wait(60); }
  }
  const X = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  const DOTS = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
  const AI = '<span class="aa-ai">AI</span>';
  /* o = { key(끌 수 있는 안내 이름), at(대상), step("1/3"), h, p, html(이 파일이 만든 것만), b: [[글자, 동작, 모양(pri · txt), AI 표시]], on: { 이름: 동작 }, face, stay } */
  function fill(o) {
    st.acts = Object.assign({}, o.on);
    const bs = arr(o.b).map((x, i) => { st.acts["b" + i] = x[1]; return `<button type="button" data-a="b${i}" class="${x[2] || ""}">${esc(x[0])}${x[3] ? AI : ""}</button>`; }).join("");
    bin.innerHTML = `<div class="aa-top"><h2>${esc(o.h)}</h2>${o.step ? `<span class="aa-step">${esc(o.step)}</span>` : ""}` +
      (o.key ? `<button type="button" class="aa-ib" data-a="more" aria-label="안내 설정" aria-expanded="false">${DOTS}</button>` : "") +
      `<button type="button" class="aa-ib" data-a="close" aria-label="닫기">${X}</button></div>` +
      '<div class="aa-more" hidden><button type="button" data-a="mute">오늘은 그만 알리기</button><button type="button" data-a="never">이 안내 끄기</button></div>' +
      (o.p ? `<p>${esc(o.p)}</p>` : "") + (o.html || "") + (bs ? `<div class="aa-b">${bs}</div>` : "");
    bin.scrollTop = 0;
  }
  async function say(o) {
    const my = ++st.tok;
    clearTimeout(st.idle);
    const byKey = L.contains(document.activeElement);
    st.busy = true; st.open = false; st.o = o; st.key = o.key || ""; st.pend = null;
    bub.classList.remove("on"); ring.classList.remove("on");
    L.classList.add("on"); L.classList.toggle("top", !!st.form);
    face("idle"); count(0);
    st.target = find(o.at);
    if (st.target) { await reveal(st.target); if (my !== st.tok) return; }
    fill(o);
    const p = place(st.target);
    await fly(p.ox, p.oy, 1);
    if (my !== st.tok) return;
    st.busy = false; st.open = true;
    lay();
    bub.classList.add("on"); bub.inert = false; owl.setAttribute("aria-expanded", "true");
    if (o.face) face(o.face);
    if (byKey) focusIn();
    rest();
  }
  /* 같은 자리에서 내용만 */
  function swap(o) {
    if (!st.open) return say(o);
    const byKey = bub.contains(document.activeElement);
    clearTimeout(st.idle);
    st.o = o; st.key = o.key || "";
    if (o.at) st.target = find(o.at);
    fill(o); face(o.face || "idle"); lay();
    if (byKey) focusIn();
    rest();
  }
  function focusIn() { const f = $(".aa-b button, .aa-m button, .aa-ib[data-a=close]", bub); if (f) tryDo(() => f.focus({ preventScroll: true })); }
  function rest() {
    clearTimeout(st.idle);
    const o = st.o;
    if (o && !o.stay) st.idle = setTimeout(() => { if (!st.open || st.o !== o) return; if (bub.matches(":hover") || bub.contains(document.activeElement)) return rest(); fold(); later(1, () => say(o)); }, REST_MS);
  }
  function fold(now) {
    const back = L.contains(document.activeElement) && document.activeElement !== owl;
    st.tok++; clearTimeout(st.idle);
    st.open = false; st.busy = false; st.target = null; st.o = null; st.tour = null; st.nav = null;
    bub.classList.remove("on"); bub.inert = true; ring.classList.remove("on"); owl.setAttribute("aria-expanded", "false");
    L.classList.remove("on");
    if (!st.form) L.classList.remove("top");
    face("idle");
    if (back) tryDo(() => owl.focus({ preventScroll: true }));
    const d = dock();
    if (now) put(d.x, d.y, REST_Z()); else fly(d.x, d.y, REST_Z());
  }
  function onBub(e) {
    const b = e.target.closest("[data-a]");
    if (!b) return;
    const a = b.dataset.a, key = st.key;
    if (a === "close") return fold();
    if (a === "more") { const m = $(".aa-more", bub); m.hidden = !m.hidden; b.setAttribute("aria-expanded", String(!m.hidden)); return; }
    if (a === "mute") { setPref({ mute: today() }); fold(); tick(); return SeMIS.toast("오늘은 먼저 말하지 않습니다.", false, { label: "되돌리기", run: () => { setPref({ mute: "" }); tick(); } }); }
    if (a === "never") { setPref({ off: arr(pref().off).filter(k => k !== key).concat(key) }); fold(); return SeMIS.toast("이 안내를 껐습니다.", false, { label: "되돌리기", run: () => setPref({ off: arr(pref().off).filter(k => k !== key) }) }); }
    if (st.acts && typeof st.acts[a] === "function") st.acts[a](b);
  }
  async function copy(text, btn) {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (e) { const x = $("textarea", bub); if (x) { x.focus(); x.select(); } }
    if (!btn || !btn.isConnected) return;
    const old = btn.textContent;
    btn.textContent = ok ? "복사했습니다" : "글을 선택했습니다";
    setTimeout(() => { if (btn.isConnected) btn.textContent = old; }, 1800);
  }

  /* 화면을 옮긴 뒤 이어서 — 대상이 그려질 때까지 잠깐 기다린다 */
  function goto(route, at, then) {
    const run = async () => {
      const my = st.tok;
      for (let i = 0; i < 25 && at && !find(at); i++) { await wait(100); if (my !== st.tok) return; }
      then();
    };
    if (SeMIS.currentRoute() === route) return run();
    const tour = st.tour, my = ++st.tok;
    clearTimeout(st.idle);
    st.open = false; st.busy = true; bub.classList.remove("on"); bub.inert = true; ring.classList.remove("on");
    st.tour = tour; st.nav = { route, run };
    SeMIS.navigate(route);
    setTimeout(() => { if (st.nav && st.nav.run === run && my === st.tok) fold(true); }, 6000);   // 화면이 열리지 않으면 제자리로
  }

  /* ══ 장면 1 — 오늘 챙길 일 ══ */
  function morning() {
    const rows = dashRows(today());
    if (!rows.length) return say({ h: "지금 챙길 일이 없습니다", face: "happy", b: [["닫기", () => fold()]] });
    mark(rows.map(r => "d:" + r.id));
    const on = {};
    rows.forEach((r, i) => { on["r" + i] = () => openRow(r, null); });
    say({ key: "dashboard", at: ".td-list", h: rows.length === 1 ? "챙길 일이 1건 있습니다" : "챙길 일이 " + rows.length + "가지 있습니다", on,
      html: `<ul class="aa-ls">${rows.map((r, i) => `<li><button type="button" data-a="r${i}"><b>${esc(r.label)}</b><span class="${r.hot ? "hot" : ""}">${esc(r.val)}</span></button></li>`).join("")}</ul>`,
      b: [[rows.length > 1 ? "차례로 보기" : "보기", () => { if (rows.length === 1) return openRow(rows[0], null); st.tour = { rows, i: 0 }; tour(); }, "pri"], ["나중에", () => fold()]] });
  }
  function openRow(r, s) { if (r.at) goto(r.at, null, () => r.show(s)); else r.show(s); }
  function tour() {
    const T = st.tour;
    if (!T) return;
    if (T.i >= T.rows.length) { st.tour = null; return say({ h: "챙길 일을 모두 확인했습니다", face: "happy", b: [["닫기", () => fold()]] }); }
    const last = T.i === T.rows.length - 1;
    openRow(T.rows[T.i], { step: (T.i + 1) + "/" + T.rows.length, last, next: () => { st.tour = T; T.i++; tour(); } });
  }
  const skip = (s, w) => (s ? [s.last ? "마침" : w || "다음", s.next] : ["닫기", () => fold()]);
  function dashStep(s, at, h, p, label, go) {
    say({ at, step: s && s.step, h, p, stay: !!s, b: s ? [[s.last ? "마침" : "다음", s.next, "pri"], [label, () => { fold(true); go(); }]] : [[label, () => { fold(true); go(); }, "pri"], ["닫기", () => fold()]] });
  }

  /* ══ 장면 2 — 점검 마감: 대신 할 일로 ══ */
  const card = (tid) => '.sl-card[data-tid="' + tid + '"]';
  const taskTitle = (c) => c.name + " 기록 (" + c.per + ")";
  function gapStep(s, g) {
    const x = g[0];
    mark(g.map(v => "g:" + v.tid + v.k));
    say({ key: "inspection", at: card(x.tid), step: s && s.step, stay: !!s, h: "빠진 일일 점검이 " + g.length + "건 있습니다", p: g.slice(0, 3).map(v => md(v.k) + " " + v.name).join(", ") + (g.length > 3 ? " 외 " + (g.length - 3) + "건" : ""),
      b: [["기록하기", () => { fold(true); SemisSeclog.openCell(x.tid + "|" + x.k); }, "pri"], skip(s, "다음")] });
  }
  function checkStep(s) {
    const t = today(), all = openChecks(t);
    if (!all.length) return s ? s.next() : fold();
    const c = all[0], list = all.filter(x => !x.task), one = all.length === 1;
    mark(all.map(x => "c:" + x.tid + x.k));
    const left = c.left === 0 ? "오늘까지입니다" : c.left + "일 남았습니다";
    const base = { key: "inspection", at: card(c.tid), step: s && s.step, stay: !!s, h: one ? c.name + " 기한이 " + left : cycName(all) + " " + all.length + "건, 기한이 " + left };
    const rec = canLog() ? ["바로 기록", () => { fold(true); SemisSeclog.openCell(c.tid + "|" + c.k); }] : null;
    if (!canTask() || !list.length)
      return say(Object.assign(base, { html: pv(all.map(x => [x.name, md(x.due) + "까지"])), b: [rec && [rec[0], rec[1], "pri"], skip(s, "다음")].filter(Boolean) }));
    const T = SemisTasks, who = T.meInPart() ? [T.me()] : [];
    const ask = Object.assign(base, { p: "대신 할 일로 등록해 드릴까요?", html: pv(list.map(x => [taskTitle(x), md(x.due) + "까지 · 담당 " + (who[0] || "미정")])),
      b: [[list.length > 1 ? list.length + "건 등록" : "등록", () => {
        const made = list.filter(x => !taskOf(x.ref)).map(x => T.make({ t: taskTitle(x), due: x.due, who, ref: x.ref }, "argo"));
        T.list(); made.forEach(k => D().tasks.push(k));
        saveTasks();
        swap({ at: base.at, step: base.step, stay: !!s, face: "happy", h: "할 일 " + made.length + "건을 등록했습니다", p: "그때까지 기록이 없으면 마감 하루 전에 다시 알려 드립니다.",
          b: [s ? [s.last ? "마침" : "다음", s.next, "pri"] : ["닫기", () => fold(), "pri"], ["되돌리기", () => {
            const ids = made.map(k => k.id);
            D().tasks = arr(D().tasks).filter(k => !k || ids.indexOf(k.id) < 0);
            if (!D().tasks.length && window.SemisSync && SemisSync.confirmWipe) SemisSync.confirmWipe("tasks");
            saveTasks();
            swap(ask);
          }]] });
      }, "pri"], rec, skip(s, "건너뛰기")].filter(Boolean) });
    say(ask);
  }
  /* 저장 뒤 다시 그려도 보던 자리 그대로 */
  function saveTasks() {
    const m = $("#main"), y = window.scrollY || 0, k = m ? m.scrollTop : 0;
    SeMIS.save(); st.needAt = 0; SeMIS.renderNav(); SeMIS.renderView();
    if (m) m.scrollTop = k;
    if (y) window.scrollTo(0, y);
  }
  const pv = (rows) => `<div class="aa-pv">${rows.map(([a, b]) => `<div><b>${esc(a)}</b><small>${esc(b)}</small></div>`).join("")}</div>`;
  /* 보안 기록부 카드의 표시 — 이 점검을 할 일로 등록해 두었을 때 */
  function taskTag(tid, k) { const x = canTask() ? taskOf(refOf(tid, k)) : null; return x && !x.done ? '<span class="aa-pill">할 일 등록됨</span>' : ""; }

  /* ══ 장면 3 — 되풀이하는 일정 채우기 ══ */
  /* 회차 · 달 · 날짜 표시를 뺀 제목 */
  const bare = (s) => String(s || "").toLowerCase().replace(/제?\s*\d+\s*(년도?|월|일|회차?|차|주차?|분기|\/\d+)?/g, "").replace(/[\s()[\]{}<>·.,:;/~\-–—_'"#]/g, "");
  const major = (l, f) => { const c = {}; l.forEach(e => { const v = String(f(e)); c[v] = (c[v] || 0) + 1; }); const k = Object.keys(c).sort((a, b) => c[b] - c[a])[0]; return c[k] * 2 > l.length ? l.map(f).filter(v => String(v) === k)[0] : undefined; };
  /* 마지막 세 번이 같은 규칙이면 { freq, nth, dow, next, label } */
  function pattern(ds, t) {
    const CA = C(), l = ds.slice(-3);
    if (l.length < 3) return null;
    const mi = (d) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)), dg = [gap(l[0], l[1]), gap(l[1], l[2])], mg = [mi(l[1]) - mi(l[0]), mi(l[2]) - mi(l[1])];
    const from = (d) => (d > t ? d : t), step = (n) => { let d = l[2]; do d = add(d, n); while (d < t); return d; };
    if (dg[0] === dg[1] && (dg[0] === 7 || dg[0] === 14)) return { freq: dg[0] === 7 ? "weekly" : "2week", next: step(dg[0]), label: (dg[0] === 7 ? "매주 " : "2주마다 ") + wd(l[2]) + "요일" };
    if (mg[0] !== mg[1] || (mg[0] !== 1 && mg[0] !== 3)) return null;
    const q = mg[0] === 3, nm = q ? "매분기" : "매월";
    const month = (d, n) => { const m = Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1 + n; return Math.floor(m / 12) + "-" + p2(m % 12 + 1); };
    const rs = l.map(d => CA.nthRuleOf(d)), ls = l.map(d => CA.nthRuleOf(d, true));
    const r = [ls, rs].filter(x => x.every(v => v.nth === x[0].nth && v.dow === x[0].dow)).map(x => x[0]).sort((a, b) => b.nth - a.nth)[0];
    if (r) {
      let n = mg[0], d = CA.nthOnOrAfter(month(l[2], n) + "-01", r);
      while (d < t) { n += mg[0]; d = CA.nthOnOrAfter(month(l[2], n) + "-01", r); }
      return { freq: q ? "quarterlyNth" : "monthlyNth", nth: r.nth, dow: r.dow, next: from(d), label: nm + (q ? " 첫 달과 같은 " : " ") + (r.nth < 0 ? "마지막" : ["", "첫째", "둘째", "셋째", "넷째"][r.nth]) + " " + WD[r.dow] + "요일" };
    }
    if (l.every(d => d.slice(8) === l[0].slice(8)) && Number(l[0].slice(8)) <= 28) {
      let n = mg[0], d = month(l[2], n) + "-" + l[2].slice(8);
      while (d < t) { n += mg[0]; d = month(l[2], n) + "-" + l[2].slice(8); }
      return { freq: q ? "quarterly" : "monthly", next: d, label: nm + " " + Number(l[2].slice(8)) + "일" };
    }
    return null;
  }
  /* 적은 일정명과 같은 지난 일정 — { dup(이미 앞으로 잡힌 것) } 또는 { n, dates, set(칸 값), pat } */
  function guess(title, t) {
    const CA = C(), k = bare(title);
    if (!CA || k.length < 2) return null;
    const all = arr(D().schedules).filter(e => e && isISO(e.start) && e.title && bare(e.title) === k && CA.canSeePriv(e) && !tryDo(() => CA.isInspEvent(e), false));
    const rep = all.filter(e => CA.isRepeat(e)).map(e => ({ e, occ: tryDo(() => CA.nextOccurrence(e, t), null) })).find(x => x.occ);
    if (rep) return { dup: rep.e, at: rep.occ.start, rep: true };
    const nx = all.filter(e => !CA.isRepeat(e) && e.start > t).sort((a, b) => a.start.localeCompare(b.start))[0];
    if (nx) return { dup: nx, at: nx.start };
    const past = all.filter(e => !CA.isRepeat(e) && e.start <= t && e.start >= add(t, -PAST_DAYS)).sort((a, b) => a.start.localeCompare(b.start));
    if (past.length < 2) return null;
    const l = past.slice(-3), m = (f) => major(l, f), set = {};
    const allDay = m(e => !!e.allDay);
    if (allDay === false) { const a = m(e => e.time || ""), b = m(e => e.timeEnd || ""); if (a) { set.time = a; if (b && b > a) set.timeEnd = b; } }
    set.assignee = m(e => e.assignee || "") || ""; set.room = m(e => !!e.room) === true; set.vehicle = m(e => !!e.vehicle) === true;
    const col = m(e => e.color || ""); if (col) set.color = col;
    const one = past.every(e => !e.end || e.end === e.start), pat = one ? pattern(past.map(e => e.start), t) : null;
    if (!pat && !set.time && !set.assignee && !set.room && !set.vehicle) return null;
    return { n: l.length, dates: l.map(e => e.start), set, pat };
  }
  const fld = (id) => $("#modal-box #" + id);
  /* 사람이 아직 손대지 않은 칸 */
  const same = (el) => !!el && (el.type === "checkbox" ? el.checked === el.defaultChecked : el.options ? !el.selectedOptions[0] || el.selectedOptions[0].defaultSelected || el.value === "none" : el.value === el.defaultValue);
  function onTitle() {
    clearTimeout(gtimer);
    gtimer = setTimeout(() => {
      const f = fld("f-title");
      if (!f || !st.form || st.form.done || !canShow() || isOff("form") || muted() || crisis()) return;
      const v = f.value.trim(), k = bare(v);
      if (st.form.k === k) return;
      const g = tryDo(() => guess(v, today()), null);
      st.form.k = k;
      if (!g) { if (st.open) fold(); return; }
      const run = () => offerFill(g);
      if (mode() === "quiet" || seen("f:" + k)) { if (st.open) fold(); L.classList.add("top"); return later(1, run); }
      mark("f:" + k);
      run();
    }, phone() ? 1500 : 700);
  }
  function offerFill(g) {
    const at = () => { const f = fld("f-title"); return f && (f.closest(".form-row") || f); };
    if (g.dup) return say({ key: "form", at, stay: true, h: g.rep ? "이미 반복 일정으로 등록되어 있습니다" : "앞으로 잡힌 같은 일정이 있습니다", html: pv([[g.dup.title, (g.rep ? C().repeatLabel(g.dup) + " · 다음 " : "") + ymd(g.at) + (g.dup.time && !g.dup.allDay ? " " + g.dup.time : "")]]),
      b: [["그 일정 보기", () => { st.form = null; fold(true); SeMIS.closeModal(); C().eventForm(g.dup.id, null, g.at); }, "pri"], ["그대로 등록", () => fold()]] });
    const s = g.set, day = g.pat && freeDay();
    const line = [s.time ? s.time + (s.timeEnd ? "~" + s.timeEnd : "") : "", day ? "" : g.pat ? g.pat.label : ""].filter(Boolean).join(" · ");
    const sub = [s.room ? "회의실 예약" : "", s.vehicle ? "차량 예약" : "", s.assignee ? "담당 " + s.assignee : ""].filter(Boolean).join(" · ");
    say({ key: "form", at, stay: true, h: "지난 " + g.n + "번과 같게 채울까요?", p: g.dates.map(d => Number(d.slice(5, 7)) + "." + Number(d.slice(8))).join(" · ") + (g.pat ? " — " + g.pat.label : " 일정 기준"),
      html: pv([[(day ? ymd(g.pat.next) + " " : "") + line || "같은 내용", sub]]), b: [["채우기", () => doFill(g), "pri"], ["직접 입력", () => fold()]] });
  }
  /* 달력에서 날짜를 골라 열었거나 직접 고친 날짜는 바꾸지 않는다 */
  const freeDay = () => { const a = fld("f-start"), b = fld("f-end"); return same(a) && same(b) && a.value === today(); };
  function setv(id, v, ev) {
    const e = fld(id);
    if (!e) return;
    if (e.type === "checkbox") e.checked = !!v; else e.value = v;
    e.dispatchEvent(new Event(ev || "change", { bubbles: true }));
    const b = e.type === "checkbox" ? e.closest("label") || e : e;
    b.classList.remove("aa-fill"); void b.offsetWidth; b.classList.add("aa-fill");
  }
  function doFill(g) {
    const s = g.set, day = g.pat && freeDay();
    st.form.done = true;
    if (day) { setv("f-start", g.pat.next); setv("f-end", g.pat.next); }
    if (s.time && same(fld("f-allday"))) { setv("f-allday", false); setv("f-time", s.time); if (s.timeEnd) setv("f-timeend", s.timeEnd); }
    if (s.assignee && same(fld("f-assignee"))) setv("f-assignee", s.assignee, "input");
    if (s.room && same(fld("f-room"))) setv("f-room", true);
    if (s.vehicle && same(fld("f-vehicle"))) setv("f-vehicle", true);
    const sw = s.color && $('#modal-box #f-colors .color-swatch[data-color="' + s.color + '"]');
    if (sw && !sw.classList.contains("sel")) sw.click();
    const d = fld("f-start").value, p = g.pat;
    const fits = p && same(fld("f-repeat")) && (d === p.next || (p.dow != null ? [false, true].some(l => { const r = C().nthRuleOf(d, l); return r.nth === p.nth && r.dow === p.dow; }) : p.freq === "weekly" || p.freq === "2week" ? wd(d) === wd(p.next) : d.slice(8) === p.next.slice(8)));
    if (!fits) return done("채웠습니다");
    say({ at: () => { const f = fld("f-repeat"); return f && f.closest(".form-row"); }, stay: true, face: "happy", h: "채웠습니다. 반복 일정으로 둘까요?", p: p.label + "에 자동으로 잡힙니다.",
      b: [["반복으로", () => {
        setv("f-repeat", p.freq);
        if (p.dow != null) { setv("f-nth", String(p.nth)); setv("f-dow", String(p.dow)); }
        done("반복으로 맞췄습니다");
      }, "pri"], ["이번만", () => done("이번 한 번만 등록합니다")]] });
  }
  function done(h) { say({ at: "#f-save", stay: true, h, p: "내용을 확인하고 저장을 누르면 등록됩니다." }); }
  /* 창이 열리고 닫힘 */
  function onModal() {
    const f = modalOn() ? fld("f-title") : null, form = !!(f && f.closest(".evf") && fld("f-start") && !fld("f-del"));
    if (form && (!st.form || st.form.el !== f)) { if (st.open) fold(true); st.form = { el: f, k: "", done: false }; st.pend = null; count(0); }
    else if (!form && st.form) { clearTimeout(gtimer); st.form = null; st.pend = null; count(0); L.classList.remove("top"); fold(); }
    else if (!form && modalOn() && st.open) fold(true);
  }

  /* ══ 장면 4 — 이수 안내문 ══ */
  function noteText(l, t) {
    const past = l.filter(c => c.d < t), rest = l.filter(c => c.d >= t);
    const row = (c) => "· " + c.name + " : " + c.course + ", " + ymd(c.d).replace(/\(.\)$/, "") + (c.d < t ? " 기한 경과" : "까지");
    return "[보안교육 이수 안내]\n아래 인원은 " + (rest.length ? "교육 이수 기한이 가깝습니다" : "교육 이수 기한이 지났습니다") + ". " + (rest.length ? "기한 전에" : "빠른 시일 안에") + " 교육을 마치고 이수증을 제출해 주시기 바랍니다.\n\n" +
      rest.concat(past).map(row).join("\n") + "\n\n문의: 안전보안파트" + (SeMIS.user && SeMIS.user.name ? " " + SeMIS.user.name : "");
  }
  function dueStep(s) {
    const t = today(), l = dues(t);
    if (!l.length) return s ? s.next() : fold();
    mark("training");
    const n = people(l), past = l.filter(c => c.d < t).length, c = l.find(x => x.d >= t) || l[l.length - 1];
    const f = [["안내문 작성", () => note(l, s), "pri"], skip(s, "건너뛰기")];
    say({ key: "training", at: ".tr-alert", step: s && s.step, stay: !!s, h: "이수 기한이 " + (past === l.length ? "지난" : "가까운") + " 인원이 " + n + "명입니다",
      p: (past && past < l.length ? "이 중 " + past + "건은 기한이 지났습니다. " : "") + (c.d >= t ? "가장 가까운 기한은 " + c.name + " " + md(c.d) + "입니다. " : "") + "안내문을 써 드릴까요?", b: f });
  }
  function note(l, s) {
    swap({ step: s && s.step, stay: true, h: "안내문을 작성했습니다", html: '<textarea class="aa-tx" aria-label="안내문" spellcheck="false"></textarea>', b: [["복사", (b) => copy($("textarea", bub).value, b), "pri"], skip(s)] });
    const x = $("textarea", bub);
    x.value = noteText(l, today());
    x.style.height = clamp(x.scrollHeight + 2, 150, Math.max(150, size().h * (phone() ? 0.3 : 0.42))) + "px";   // 글 길이만큼 — 말풍선 안에서 두 번 스크롤하지 않게
    st.target = null;
    lay();
  }

  /* ══ 장면 5 — 찾는 업무로 안내 ══ */
  const JOBS = [
    { t: "교육 이수증 등록", re: /이수|수료|자격|교육/, r: "training", at: "#tr-radd", h: "이수증은 여기서 등록합니다", w: 3 },
    { t: "보안점검 기록", re: /점검|기록부|브리핑|uld|위험물/i, r: "inspection", at: "#sl-add", h: "점검 기록은 여기서 시작합니다", w: 2 },
    { t: "일정 등록", re: /일정|회의|간담|연차|휴가|예약/, r: "schedule", at: "#cal-add", h: "일정은 여기서 등록합니다", w: 3 },
    { t: "할 일 등록", re: /할\s*일|task|업무|기한/i, r: "tasks", at: "#tk-add, #tk-quick", h: "할 일은 여기서 등록합니다", w: 3 },
    { t: "순찰일지 작성", re: /순찰/, r: "daily-safety", at: "#pt-body", h: "순찰일지는 여기서 작성합니다", w: 2 },
    { t: "회의록 작성", re: /회의록|서명/, r: "minutes", at: "#mn-add", h: "회의록은 여기서 작성합니다", w: 3 },
    { t: "수검 · 지적 등록", re: /수검|지적|감사|국토부|tsa/i, r: "audit", at: "#au-add", h: "수검은 여기서 등록합니다", w: 3 },
    { t: "안전점검 결과 등록", re: /안전\s*점검|순회|개선/, r: "safe-check", at: "#skc-add", h: "안전점검 결과는 여기서 등록합니다", w: 3 },
    { t: "주간업무보고 작성", re: /주간|보고/, r: "weekly", at: "#wk-add", h: "주간업무보고는 여기서 만듭니다", w: 3 },
    { t: "업무 연락처 찾기", re: /연락처|전화|번호/, r: "phonebook", at: "#pb-groups", h: "연락처는 여기서 찾습니다", w: 0 },
    { t: "비상연락망 보기", re: /비상|연락망|보고\s*체계/, r: "contacts", at: "#ct-body", h: "비상연락망입니다", w: 0 }
  ];
  const myJobs = () => JOBS.filter(j => okMod(j.r) && rank() >= j.w);
  function jobs(auto) {
    const been = st.hops.map(h => h.r), l = myJobs().map((j, i) => ({ j, o: (been.indexOf(j.r) >= 0 ? 0 : 100) + i })).sort((a, b) => a.o - b.o).slice(0, 4).map(x => x.j);
    st.hops = [];
    const on = {};
    l.forEach((j, i) => { on["j" + i] = () => lead(j); });
    say({ key: auto === true ? "lost" : "", stay: true, on, h: "찾으시는 업무가 있습니까?", p: "고르시면 그 자리로 안내합니다.",
      html: `<div class="aa-m">${l.map((j, i) => `<button type="button" data-a="j${i}"><span>${esc(j.t)}</span></button>`).join("")}</div><form class="aa-f"><input type="text" aria-label="찾는 업무" placeholder="예: 이수증" autocomplete="off" maxlength="60"><button type="submit">찾기</button></form>` });
  }
  function lead(j) { goto(j.r, j.at, () => { const el = find(j.at); say({ at: j.at, h: el ? j.h : j.t + " 화면입니다", p: el && /^(BUTTON|A)$/.test(el.tagName) ? "이 단추를 누르세요." : "", face: "happy" }); }); }
  function findJob(q) {
    q = String(q || "").trim();
    if (!q) return;
    const j = myJobs().filter(x => x.t.indexOf(q) >= 0)[0] || myJobs().filter(x => x.re.test(q)).sort((a, b) => (b.re.exec(q)[0].length - a.re.exec(q)[0].length))[0];
    if (j) return lead(j);
    fold(true);
    if (window.SemisSearch) SemisSearch.open(q);
  }

  /* ══ 화면 사용법 — 부엉이가 자리마다 옮겨 다니며 ══ */
  const HOW = {
    dashboard: [[".ds-tiles", "찾기 · 올리기 · 묻기", "세 칸 중 하나를 누르면 바로 시작합니다."], [".td-list", "오늘 확인할 항목", "칸을 누르면 그 업무 화면으로 갑니다."], ["#btn-new", "새로 만들기", "등록할 것을 골라 바로 입력합니다."]],
    schedule: [["#cal-add", "일정 등록", "전에 등록한 일정명을 넣으면 지난 내용으로 채워 드립니다."], ["#cal-jump", "날짜 이동", "보고 싶은 날짜를 고르면 바로 이동합니다."], ["#cal-find", "일정 검색", "제목 · 내용 · 담당자로 찾습니다."]],
    tasks: [["#tk-quick", "빠른 등록", "'내일 오후 3시 보고서'처럼 적으면 기한까지 알아듣습니다."], ["#tk-add", "할 일 등록", "담당 · 기한 · 메모를 나누어 넣습니다."], ["#tk-stats", "기한별 보기", "오늘 · 지난 기한만 골라 봅니다."]],
    inspection: [["#sl-add", "점검 기록", "오늘 한 점검을 여기서 기록합니다."], [".sl-card", "점검별 현황", "양식마다 이번 주기의 기록 여부와 기한이 보입니다."], ['[data-sltab="docs"]', "보고서 · 증빙", "수검 때 제출할 자료를 모아 봅니다."]],
    training: [["#tr-radd", "이수 등록", "이수일과 이수증을 여기서 등록합니다."], [".tr-alert", "만료 · 미이수 알림", "기한이 급한 인원부터 보입니다."], ["#tr-q", "인원 찾기", "이름 · 소속 · 직무로 찾습니다."]],
    minutes: [["#mn-add", "회의록 작성", "새 회의록을 만들고 참석자 서명까지 받습니다."], ["#mn-q", "회의록 검색", "제목 · 내용으로 찾습니다."], ["#mn-folders", "회의 종류", "회의별로 모아 봅니다."]],
    audit: [["#au-add", "수검 등록", "점검 기관 · 기간 · 지적사항을 관리합니다."], ["#au-list", "수검 목록", "누르면 준비 상황과 지적을 봅니다."], ["#au-finds", "지적사항", "조치 기한이 지난 것부터 확인하세요."]],
    weekly: [["#wk-add", "보고 만들기", "일정 · 할 일에서 초안을 모읍니다."], ["#wk-ai", "문장 다듬기", "개조식으로 다듬습니다. AI를 씁니다."], ["#wk-xlsx", "엑셀 내려받기", "팀 보고 양식 그대로 내려받습니다."]],
    "daily-safety": [["#pt-date", "날짜", "지난 날짜의 순찰일지도 볼 수 있습니다."], ["#pt-body", "순찰일지", "오전 · 오후 순찰과 확인 서명을 넣습니다."], ["#pt-print", "인쇄", "하드카피 양식 그대로 출력합니다."]],
    "safe-check": [["#skc-add", "안전점검 등록", "지적 · 사진 · 개선 조치를 함께 넣습니다."], ["#skc-list", "진행 결과", "누르면 사진과 1차 · 2차 조치를 나란히 봅니다."], ["#skc-xls", "엑셀", "점검 결과를 내려받습니다."]]
  };
  const howSteps = () => arr(HOW[st.route]).filter(x => !!find(x[0]));
  function how(i) {
    const l = howSteps(), x = l[i];
    if (!x) return fold();
    const b = [i === l.length - 1 ? ["마침", () => fold(), "pri"] : ["다음", () => how(i + 1), "pri"]];
    if (i) b.push(["이전", () => how(i - 1)]);
    say({ at: x[0], stay: true, step: (i + 1) + "/" + l.length, h: x[1], p: x[2], b });
  }

  /* ══ 이 화면 정리 — AI 를 쓰는 자리(단추를 눌렀을 때 한 번) ══ */
  const weekOf = (t) => { const d = (new Date(t + "T00:00:00Z").getUTCDay() + 6) % 7; return [add(t, -d), add(t, 6 - d)]; };
  const SUM = {
    dashboard: ["대시보드", (t) => ({ overview: A().status({ topic: "overview" }), today: A().status({ topic: "schedule", from: t, to: t }).items, check: dashRows(t).map(r => r.label + " " + r.val) })],
    schedule: ["일정관리 — 이번 주", (t) => { const [a, b] = weekOf(t); return A().status({ topic: "schedule", from: a, to: b }); }],
    inspection: ["보안 기록부", (t) => ({ missing: A().status({ topic: "seclog_missing" }).items, due: checks(t).map(c => c.name + " " + c.due + "까지") })],
    training: ["이수 · 자격", () => A().status({ topic: "training_due", days: 60 })],
    audit: ["수검 대응", () => A().status({ topic: "audit_open" })],
    tasks: ["할 일", () => A().records({ collection: "tasks", limit: 60 })]
  };
  const canSum = () => !!(A() && A().call && SUM[st.route] && okMod(st.route));
  async function summary() {
    const s = SUM[st.route];
    swap({ stay: true, face: "thinking", h: "화면을 정리하고 있습니다", html: '<div class="aa-sk" aria-hidden="true"><i></i><i></i><i></i></div>' });
    const my = st.tok, o = st.o;
    let text = "", err = "";
    try {
      const d = await A().call([{ role: "user", content: "[화면 정리] " + s[0] + " 화면을 업무 담당자에게 정리해 주세요. 도구는 쓰지 말고 아래 자료만 근거로 씁니다. 첫 줄은 가장 먼저 할 일 한 문장, 이어서 '- '로 3~5줄. 자료에 없는 내용은 쓰지 않습니다.\n자료(오늘 " + today() + "): " + A().capJSON(s[1](today())) }]);
      text = arr(d.content).filter(b => b && b.type === "text").map(b => b.text).join("\n").trim();
      if (!text) err = "정리한 내용을 받지 못했습니다.";
    } catch (e) { err = A().errText(e); }
    if (my !== st.tok || st.o !== o) return;
    if (err) return swap({ stay: true, face: "alert", h: "정리하지 못했습니다", p: err, b: [["닫기", () => fold()]] });
    swap({ stay: true, h: s[0] + " 정리", html: '<div class="aa-md-t">' + A().md(text) + "</div>", b: [["복사", (b) => copy(text, b), "pri"], ["닫기", () => fold()]] });
  }
  /* 적극적일 때 — 용건이 없는 화면에서도 한 번 */
  function offer() {
    const h = howSteps().length > 1;
    if (canSum()) return () => say({ key: "offer", h: "이 화면을 정리해 드릴까요?", p: h ? "처음이시면 사용법부터 안내합니다." : "", b: [["정리하기", summary, "pri", 1], h ? ["사용법", () => how(0)] : null, ["괜찮습니다", () => fold(), "txt"]].filter(Boolean) });
    return h ? () => say({ key: "offer", h: "이 화면 사용법을 안내할까요?", b: [["안내받기", () => how(0), "pri"], ["괜찮습니다", () => fold()]] }) : null;
  }

  /* ══ 부엉이를 눌렀을 때 ══ */
  function menu() {
    const n = st.form ? null : tryDo(() => needOf(st.route), null), inForm = !!st.form, m = mode();
    const it = [];
    if (n) it.push(["챙길 일 보기", () => { mark(n.keys); st.needAt = 0; n.talk(); }, n.n + "건"]);
    if (!inForm && canSum()) it.push(["이 화면 정리", summary, AI]);
    if (!inForm && howSteps().length > 1) it.push(["이 화면 사용법", () => how(0), ""]);
    if (!inForm && myJobs().length) it.push(["찾는 업무로 안내", () => jobs(), ""]);
    it.push(["직접 물어보기", () => { fold(true); A().open(); }, AI]);
    const on = {};
    it.forEach((x, i) => { on["m" + i] = x[1]; });
    MODES.forEach(x => { on["md-" + x[0]] = () => { setPref({ mode: x[0], mute: "" }); st.needAt = 0; menu(); }; });
    on.wake = () => { setPref({ mute: "" }); menu(); };
    on.reset = () => { setPref({ off: [] }); menu(); };
    const o = { stay: true, on, h: "무엇을 도와드릴까요?",
      html: `<div class="aa-m">${it.map((x, i) => `<button type="button" data-a="m${i}"><span>${esc(x[0])}</span>${x[2] === AI ? AI : esc(x[2])}</button>`).join("")}</div>` +
        `<div class="aa-md"><span id="aa-md-l">먼저 말하기</span><div class="aa-seg" role="group" aria-labelledby="aa-md-l">${MODES.map(x => `<button type="button" data-a="md-${x[0]}" aria-pressed="${x[0] === m}">${x[1]}</button>`).join("")}</div>` +
        `<small>${muted() ? "오늘은 먼저 말하지 않습니다." : esc(MODES.find(x => x[0] === m)[2])}</small>` +
        (muted() ? '<button type="button" class="aa-lk" data-a="wake">다시 알리기</button>' : "") + (arr(pref().off).length ? '<button type="button" class="aa-lk" data-a="reset">끈 안내 다시 켜기</button>' : "") + "</div>" };
    if (st.open && st.o && st.o.menu) { o.menu = 1; return swap(o); }
    o.menu = 1; say(o);
  }

  /* ══ 화면이 바뀔 때 ══ */
  function onView() {
    if (!L) return;
    const u = SeMIS.user ? String(SeMIS.user.id || "") : "", r = SeMIS.currentRoute();
    if (u !== st.uid) { Object.assign(st, { uid: u, route: "", ready: 0, hops: [], lost: false, pend: null, form: null }); fold(true); count(0); }
    st.needAt = 0;
    document.body.classList.toggle("aa-on", !!u && SeMIS.supportOk("argo"));
    if (r === st.route) { if (st.open) { if (st.o && st.o.at) st.target = find(st.o.at); lay(); } return; }
    const first = !st.route, acted = st.acted, now = Date.now(), nav = st.nav;
    st.route = r; st.at = now; st.acted = false; st.pend = null; count(0); st.lost = false;
    if (nav && nav.route === r) { st.nav = null; st.hops = []; L.hidden = !canShow(); nav.run(); return; }
    if (st.open || st.busy) fold(true);
    if (!first) {
      st.hops = (acted ? [] : st.hops.filter(h => now - h.at < HOP_MS)).concat({ at: now, r });
      if (new Set(st.hops.map(h => h.r)).size >= HOP_N) st.lost = true;   // 두 화면을 오가는 것은 헤맴이 아니다
    }
    tick();
  }
  function onDown(e) {
    if (!L || L.contains(e.target)) return;
    const t = e.target;
    if (t.closest && t.closest("#view, #modal-overlay, dialog")) st.acted = true;
    if (!st.open) return;
    if (st.o && st.o.menu && e.type === "pointerdown") return fold();
    if (st.target && st.target.contains(t) && !st.form && e.type === "pointerdown") fold();   // 가리킨 곳을 눌렀으면 할 말은 끝
  }
  function onKey(e) {
    if (e.key === "Escape" && L && !L.hidden && st.open) { e.preventDefault(); e.stopPropagation(); fold(); return; }
    if (L && !L.contains(e.target) && e.key && (e.key.length === 1 || e.key === "Process" || e.key === "Backspace")) { st.typed = Date.now(); onDown(e); }
  }

  function start() {
    if (st.on || typeof document === "undefined" || !document.body) return;
    st.on = true;
    build();
    let raf = 0;
    const follow = () => { if (!st.open || raf) return; raf = requestAnimationFrame(() => { raf = 0; if (st.open) lay(); }); };
    const resized = () => { if (st.open) lay(); else if (!st.busy) dockNow(); };
    document.addEventListener("scroll", (e) => { if (!L.contains(e.target)) follow(); }, { capture: true, passive: true });
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("input", (e) => { if (e.target && e.target.id === "f-title" && st.form) onTitle(); }, true);
    window.addEventListener("resize", resized);
    if (window.visualViewport) { visualViewport.addEventListener("resize", resized); visualViewport.addEventListener("scroll", resized); }
    const box = $("#modal-box"), ov = $("#modal-overlay");
    if (box && ov && window.MutationObserver) { const mo = new MutationObserver(onModal); mo.observe(box, { childList: true }); mo.observe(ov, { attributes: true, attributeFilter: ["class"] }); }
    SeMIS.onRerender(onView);
    if (!dom()) timer = setInterval(tick, 700);
    if (SeMIS.user) onView();
  }

  if (typeof document !== "undefined" && !dom()) { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start(); }

  return { start, stop() { clearInterval(timer); }, tick, menu, taskTag, guess, pattern, bare, needOf, dashRows, checks, gaps, dues, noteText, mode, JOBS, HOW, SUM, st,
    setToday(iso, hm) { fixed = isISO(iso) ? iso : ""; fixedHM = hm || ""; st.needAt = 0; } };
})();
