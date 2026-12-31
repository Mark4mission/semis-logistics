/* 보안 기록부(라우트 inspection) — 주기형 보안 점검 일지(일일 · 월간 · 분기 · 불시 · 위해물품 · 순찰 · 미주행 편별)의 기록과 누락 주기 확인.
   권한: 기록 mgr(seclog 2/2) · 양식 시스템관리자(seclogCfg 2/4). 첨부: 비공개 버킷 seclog/ 폴더. */
"use strict";

(() => {
  const { $, $$, esc, toast, openModal, closeModal, confirmModal, ui, icon } = SeMIS;
  const D = () => SeMIS.data;
  const MOD = "inspection";
  const KEY = "seclog", CFG = "seclogCfg";
  const TITLE = "보안 기록부";
  const FOLDER = "seclog";
  const FILE_MAX = 50 * 1024 * 1024;
  const LS_BY = "semisl:seclogBy";
  const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const p2 = (n) => String(n).padStart(2, "0");
  const toISO = (d) => d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
  let fixedToday = "", fixedNow = "";
  const todayISO = () => fixedToday || toISO(new Date());
  const nowHM = () => fixedNow || (p2(new Date().getHours()) + ":" + p2(new Date().getMinutes()));
  const isISO = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
  const isHM = (s) => /^\d{2}:\d{2}$/.test(String(s || ""));
  const utc = (s) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
  const fromUTC = (t) => { const d = new Date(t); return d.getUTCFullYear() + "-" + p2(d.getUTCMonth() + 1) + "-" + p2(d.getUTCDate()); };
  const addDays = (iso, n) => fromUTC(utc(iso) + n * 86400000);
  const dow = (iso) => new Date(utc(iso)).getUTCDay();          // 0 일 ~ 6 토
  const dot = (s) => String(s || "").replace(/-/g, ".");
  const norm = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  const me = () => (SeMIS.user && SeMIS.user.name) || "";
  const filesOf = (a) => (Array.isArray(a) ? a.filter(f => f && f.url) : []);
  const WD = ["일", "월", "화", "수", "목", "금", "토"];

  /* ── 양식 뼈대(점검 항목은 공용 DB에서 hq가 채운다) ── */
  const KINDS = { check: "점검", patrol: "순찰", flight: "편별", doc: "문서" };
  const CYCLES = { day: "매일", week: "매주", month: "매월", quarter: "분기", year: "연 1회 이상", event: "수시" };
  const DEF_TEMPLATES = [
    { id: "t-daily", name: "일일 보안점검", kind: "check", cycle: "day", days: "all", evidence: ["2.7", "4.3", "5.3"] },
    { id: "t-patrol", name: "보안 브리핑 · 순찰", kind: "patrol", cycle: "day", days: "all", rounds: 0, evidence: ["5.4"] },
    { id: "t-uld", name: "ULD · 화물장비 적재 전 확인", kind: "check", cycle: "day", days: "all", evidence: ["7.2", "7.6"] },
    { id: "t-hazmat", name: "위해물품 월간 점검", kind: "check", cycle: "month", evidence: ["4.2", "4.3"] },
    { id: "t-regular", name: "정기 보안점검", kind: "check", cycle: "quarter", evidence: ["2.7"] },
    { id: "t-surprise", name: "불시 보안점검", kind: "check", cycle: "year", evidence: ["2.7"] },
    { id: "t-selfaudit", name: "Quarterly Self-Audit (미주행)", kind: "check", cycle: "quarter", photo: false, evidence: ["9.1.2"] },
    { id: "t-guard", name: "주기 경비 (미주행)", kind: "flight", cycle: "event", evidence: ["9.4"] },
    { id: "t-hold", name: "화물칸 보안 점검 (미주행)", kind: "flight", cycle: "event", evidence: ["9.6"] },
    { id: "t-appoint", name: "위해물품 관리책임자 지정", kind: "doc", cycle: "year", evidence: ["4.1"] }
  ];
  /* 점검 주체(by) · 대상(target) · 대시보드 '다가오는 점검' 묶음(grp). 양식 편집에서 비우면 아래 기본값 */
  const GRPS = { terminal: "화물터미널 · 보안검색", hazmat: "위해물품", us: "미주행 (TSA)", aircraft: "항공기", etc: "기타" };
  const DEF_META = {
    "t-daily": { by: "보안감독자", target: "화물터미널 보안구역", grp: "terminal" },
    "t-patrol": { by: "보안감독자", target: "보안요원 · 터미널", grp: "terminal" },
    "t-uld": { by: "보안요원", target: "ULD · 화물장비", grp: "terminal" },
    "t-hazmat": { by: "위해물품 관리책임자", target: "위해물품", grp: "hazmat" },
    "t-regular": { by: "인천화물팀", target: "보안검색 현장 · 협력사", grp: "terminal" },
    "t-surprise": { by: "인천화물팀", target: "보안검색 현장", grp: "terminal" },
    "t-selfaudit": { by: "인천화물팀", target: "미주행 화물 보안절차", grp: "us" },
    "t-guard": { by: "보안요원", target: "미주행 항공기", grp: "us" },
    "t-hold": { by: "보안요원", target: "미주행 항공기 화물칸", grp: "us" },
    "t-appoint": { by: "인천화물팀", target: "위해물품 관리책임자", grp: "hazmat" }
  };
  const whoText = (t) => (t.by || t.target) ? `${t.by || "-"} → ${t.target || "-"}` : "";
  const cycLabel = (t) => t.kind === "flight" ? "편별" : t.cycle === "day" && t.days === "weekday" ? "평일" : CYCLES[t.cycle];
  /* 누락을 찾는 기간(최근 주기 수) */
  const WINDOW = { day: 30, week: 13, month: 12, quarter: 4, year: 2 };
  const EVENT_DAYS = { flight: 30, doc: 365, check: 365, patrol: 30 };

  /* ── 데이터 ──
     seclogCfg = { since, templates[{ id, name, kind(check|patrol|flight|doc), cycle(day|week|month|quarter|year|event),
                   days(all|weekday), from, items[{ id, text }], rounds, photo, evidence[], active, order, note, by, target, grp }],
                   vis{ 양식id: { m: dim|hide, msg } } }
       점검 항목 문구는 규정(민감보안정보)에서 오므로 코드에 두지 않고 공용 DB에만 둔다.
     seclog = [{ id, tid, date, time, by, checks[{ t, v(ok|ng|na) }], result(ok|ng), note, action,
                 rounds[{ t, by, note }], flight{ no, reg, dest }, files[], createdAt/By, updatedAt/By }]
       점검 항목은 문구째 남긴다(양식을 고쳐도 옛 기록은 그때 점검한 그대로).
     하드카피 집계(seclog 안 한 줄): { id: "hc-"+양식id, tid, hc: true, marks{ 주기키: ok|ng|miss }, cnt{ "YYYY-MM": 건수 }(편별 · 수시) }
     vis: hide = 어디에도 없는 것처럼(기록 · 통계 · 배지 · 증빙 · 달력), dim = 카드에 제목 + 안내만, 통계는 하드카피 집계로 */
  function cfg() {
    let c = D()[CFG];
    if (!c || typeof c !== "object" || Array.isArray(c)) c = D()[CFG] = { since: "", templates: [] };
    if (!Array.isArray(c.templates)) c.templates = [];
    return c;
  }
  /* 누락을 세기 시작하는 날 — 양식 저장 때 정한 날, 없으면 첫 기록일(기록을 시작한 날), 그것도 없으면 오늘 */
  function since() {
    const c = D()[CFG];
    if (c && isISO(c.since)) return c.since;
    const ds = logs().map(r => r.date).sort();
    return ds[0] || todayISO();
  }
  function fixT(t, i) {
    const x = Object.assign({ kind: "check", cycle: "day", days: "all", from: "", items: [], rounds: 0, photo: true, evidence: [], active: true, order: i, note: "" }, t);
    if (!KINDS[x.kind]) x.kind = "check";
    if (!CYCLES[x.cycle]) x.cycle = "day";
    if (x.kind === "flight") x.cycle = "event";
    x.items = (Array.isArray(x.items) ? x.items : []).filter(it => it && norm(it.text)).map(it => ({ id: it.id || uid("i"), text: norm(it.text) }));
    x.evidence = (Array.isArray(x.evidence) ? x.evidence : []).map(norm).filter(Boolean);
    x.rounds = Math.max(0, Math.round(Number(x.rounds) || 0));
    const m = DEF_META[x.id] || {};
    x.by = norm(x.by) || m.by || "";
    x.target = norm(x.target) || m.target || "";
    x.grp = GRPS[x.grp] ? x.grp : (m.grp || "etc");
    return x;
  }
  /* 표시(시스템관리자): 숨김 · 흐리게 */
  const VIS_MSG = "하드카피본 확인";
  function visMap() { const c = D()[CFG]; return c && c.vis && typeof c.vis === "object" && !Array.isArray(c.vis) ? c.vis : {}; }
  function visOf(id) {
    const v = visMap()[id];
    const m = v && (v.m === "dim" || v.m === "hide") ? v.m : "";
    return { m, msg: m === "dim" ? (norm(v.msg) || VIS_MSG) : "" };
  }
  const stripVis = (t) => { const x = Object.assign({}, t); delete x.vis; delete x.dimMsg; return x; };
  /* 숨김 · 사용 안 함까지 모든 양식 */
  function allTemplates() {
    const c = D()[CFG];
    const list = c && Array.isArray(c.templates) && c.templates.length ? c.templates : DEF_TEMPLATES;
    return list.filter(t => t && t.id && t.name).map((t, i) => { const x = fixT(t, i), v = visOf(x.id); x.vis = v.m; x.dimMsg = v.msg; return x; })
      .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
  }
  /* 쓰는 양식 — 숨긴 양식은 없는 것처럼 빠진다(all: 사용 안 함 포함) */
  function templates(all) { return allTemplates().filter(t => t.vis !== "hide" && (all || t.active !== false)); }
  const tplOf = (id) => allTemplates().find(t => t.id === id) || null;
  const hiddenSet = () => { const m = visMap(), o = {}; Object.keys(m).forEach(k => { if (m[k] && m[k].m === "hide") o[k] = true; }); return o; };
  /* 기록 — 하드카피 집계 줄 · 숨긴 양식의 기록은 빠진다 */
  const logs = () => { const hid = hiddenSet(); return (Array.isArray(D()[KEY]) ? D()[KEY] : []).filter(r => r && r.id && r.tid && !r.hc && isISO(r.date) && !hid[r.tid]); };
  /* 하드카피 집계 */
  const HCID = (tid) => "hc-" + tid;
  const MARKS = { ok: "확인", ng: "이상", miss: "누락" };
  const hcItem = (tid) => (Array.isArray(D()[KEY]) ? D()[KEY] : []).find(r => r && r.hc && r.tid === tid) || null;
  function marksOf(tid) {
    const h = hcItem(tid), m = h && h.marks && typeof h.marks === "object" ? h.marks : {}, o = {};
    Object.keys(m).forEach(k => { if (MARKS[m[k]]) o[k] = m[k]; });
    return o;
  }
  function cntOf(tid) {
    const h = hcItem(tid), m = h && h.cnt && typeof h.cnt === "object" ? h.cnt : {}, o = {};
    Object.keys(m).forEach(k => { const n = Math.round(Number(m[k])); if (/^\d{4}-\d{2}$/.test(k) && n > 0) o[k] = n; });
    return o;
  }
  const markDone = (v) => v === "ok" || v === "ng";
  function list() { let a = D()[KEY]; if (!Array.isArray(a)) a = D()[KEY] = []; return a; }
  const checksOf = (r) => (Array.isArray(r.checks) ? r.checks : []);
  const roundsOf = (r) => (Array.isArray(r.rounds) ? r.rounds : []).filter(x => x && isHM(x.t));
  const isNG = (r) => r.result === "ng" || checksOf(r).some(c => c && c.v === "ng");

  /* ── 주기 ── */
  function monday(iso) { const d = dow(iso); return addDays(iso, d === 0 ? -6 : 1 - d); }
  function periodOf(t, iso) {
    switch (t.cycle) {
      case "week": return "W" + monday(iso);
      case "month": return iso.slice(0, 7);
      case "quarter": return iso.slice(0, 4) + "-Q" + (Math.floor((Number(iso.slice(5, 7)) - 1) / 3) + 1);
      case "year": return iso.slice(0, 4);
      case "event": return iso;
      default: return iso;
    }
  }
  function periodLabel(t, k) {
    if (t.cycle === "week") return dot(k.slice(6)) + " 주";
    if (t.cycle === "month") return k.slice(0, 4) + "." + k.slice(5, 7);
    if (t.cycle === "quarter") return k.slice(0, 4) + " " + k.slice(-1) + "분기";
    if (t.cycle === "year") return k + "년";
    return dot(k.slice(5)) + "(" + WD[dow(k)] + ")";
  }
  /* 주기의 첫날 — 사후 기록 날짜 기본값 */
  function periodStart(t, k) {
    if (t.cycle === "week") return k.slice(1);
    if (t.cycle === "month") return k + "-01";
    if (t.cycle === "quarter") return k.slice(0, 4) + "-" + p2((Number(k.slice(-1)) - 1) * 3 + 1) + "-01";
    if (t.cycle === "year") return k + "-01-01";
    return k;
  }
  function periodEnd(t, k) {
    const st = periodStart(t, k);
    if (t.cycle === "week") return addDays(st, 6);
    const y = +st.slice(0, 4), m = +st.slice(5, 7);
    const last = (yy, mm) => { const d = new Date(Date.UTC(yy, mm, 0)); return d.toISOString().slice(0, 10); };   // mm 월의 말일
    if (t.cycle === "month") return last(y, m);
    if (t.cycle === "quarter") return last(y, m + 2);
    if (t.cycle === "year") return y + "-12-31";
    return k;
  }
  /* 다음 점검 기한 — 이번 주기를 아직 안 했으면 이번 주기 끝, 했으면 다음 주기 끝. 매일 · 수시는 { daily | event } */
  function nextDue(t, today) {
    today = today || todayISO();
    if (t.cycle === "event") return { event: true, due: "" };
    const s = status(t, today);
    if (t.cycle === "day") return { daily: true, due: today, done: s.cur.done, missing: s.missing.length };
    const end = periodEnd(t, s.cur.k);
    return { due: s.cur.done ? periodEnd(t, periodOf(t, addDays(end, 1))) : end, done: s.cur.done, missing: s.missing.length, cur: s.cur.k,
      last: s.cur.rs.map(r => r.date).sort().pop() || "" };
  }
  /* 기간 [from, to] 의 점검 일정(대시보드 달력) — 주 · 월 · 분기 · 연 양식만.
     기록한 날 { kind: "done" } · 기록 없는 주기의 마지막 날 { kind: "due" | "late" }. cell = "양식|주기"(openCell) */
  function calEvents(from, to, today) {
    today = today || todayISO();
    const out = [], all = logs();
    if (!isISO(from) || !isISO(to) || from > to) return out;
    templates().forEach(t => {
      if (t.cycle === "day" || t.cycle === "event") return;
      const first = periodOf(t, isISO(t.from) ? t.from : since());
      const rs = all.filter(r => r.tid === t.id), hm = marksOf(t.id);
      rs.filter(r => r.date >= from && r.date <= to).forEach(r =>
        out.push({ d: r.date, kind: "done", tid: t.id, name: t.name, ng: isNG(r), cell: t.id + "|" + periodOf(t, r.date) }));
      /* 하드카피 집계로 확인한 주기 — 전산 기록이 없으면 주기 끝(오늘을 넘지 않게)에 완료 */
      Object.keys(hm).forEach(k => {
        if (!markDone(hm[k]) || k < first || rs.some(r => periodOf(t, r.date) === k)) return;
        let d = periodEnd(t, k); if (d > today) d = today;
        if (d >= from && d <= to) out.push({ d, kind: "done", tid: t.id, name: t.name, ng: hm[k] === "ng", cell: t.id + "|" + k, hc: true });
      });
      let k = periodOf(t, from);
      for (let guard = 0; guard < 80; guard++) {
        const end = periodEnd(t, k);
        if (end > to) break;
        if (end >= from && k >= first && !doneIn(t, rs.filter(r => periodOf(t, r.date) === k)) && !markDone(hm[k]))
          out.push({ d: end, kind: end < today ? "late" : "due", tid: t.id, name: t.name, cell: t.id + "|" + k });
        k = periodOf(t, addDays(end, 1));
      }
    });
    return out;
  }
  /* 오늘로부터 최근 n개 주기(오래된 것 → 이번 주기). 평일만 양식은 주말을 건너뛴다 */
  function periodsBack(t, today, n) {
    const out = [];
    if (t.cycle === "day") {
      let d = today;
      for (let guard = 0; out.length < n && guard < n * 3; guard++, d = addDays(d, -1)) {
        if (t.days === "weekday" && (dow(d) === 0 || dow(d) === 6)) continue;
        out.unshift(d);
      }
      return out;
    }
    let y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
    if (t.cycle === "week") { let w = monday(today); for (let i = 0; i < n; i++, w = addDays(w, -7)) out.unshift("W" + w); return out; }
    if (t.cycle === "month") { for (let i = 0; i < n; i++) { out.unshift(y + "-" + p2(m)); m--; if (!m) { m = 12; y--; } } return out; }
    if (t.cycle === "quarter") { let q = Math.floor((m - 1) / 3) + 1; for (let i = 0; i < n; i++) { out.unshift(y + "-Q" + q); q--; if (!q) { q = 4; y--; } } return out; }
    if (t.cycle === "year") { for (let i = 0; i < n; i++) out.unshift(String(y - i)); return out; }
    return out;
  }
  /* 한 주기의 기록 완료 판정 — 순찰은 최소 횟수 이상 */
  function doneIn(t, rs) {
    if (!rs.length) return false;
    if (t.kind === "patrol" && t.rounds > 0) return rs.reduce((n, r) => n + roundsOf(r).length, 0) >= t.rounds;
    return true;
  }
  /* 양식 상태: 최근 주기 · 누락 · 이번 주기 완료 여부 (시작일 이전 주기는 보지 않는다) */
  function status(t, today) {
    today = today || todayISO();
    const rs = logs().filter(r => r.tid === t.id);
    if (t.cycle === "event") {
      const days = EVENT_DAYS[t.kind] || 30;
      const from = addDays(today, -(days - 1));
      const recent = rs.filter(r => r.date >= from && r.date <= today);
      /* 하드카피 월별 건수 — 기간과 겹치는 달을 센다 */
      const cnt = cntOf(t.id);
      const hcN = Object.keys(cnt).filter(m => periodEnd({ cycle: "month" }, m) >= from && m + "-01" <= today).reduce((n, m) => n + cnt[m], 0);
      return { event: true, days, recent, count: recent.length + hcN, hcN, ng: recent.filter(isNG).length, last: rs.map(r => r.date).sort().pop() || "" };
    }
    const hm = marksOf(t.id);
    const start = isISO(t.from) ? t.from : since();
    const cur = periodOf(t, today);
    const first = periodOf(t, start);
    const keys = periodsBack(t, today, WINDOW[t.cycle] || 30).filter(k => k >= first);
    const by = {};
    rs.forEach(r => { const k = periodOf(t, r.date); (by[k] = by[k] || []).push(r); });
    const cells = keys.map(k => {
      const g = by[k] || [], mk = hm[k] || "";
      const done = doneIn(t, g) || markDone(mk);
      return { k, cur: k === cur, done, part: !done && g.length > 0, ng: g.some(isNG) || mk === "ng", rs: g, hc: mk };
    });
    const past = cells.filter(c => !c.cur);
    const missing = past.filter(c => !c.done);
    const curCell = cells.find(c => c.cur) || { k: cur, cur: true, done: doneIn(t, by[cur] || []) || markDone(hm[cur]), rs: by[cur] || [], hc: hm[cur] || "" };
    return { cells, past, missing, cur: curCell, ng: cells.filter(c => c.ng).length, last: rs.map(r => r.date).sort().pop() || "" };
  }
  const missCount = (today) => templates().reduce((n, t) => { const s = status(t, today); return n + (s.event ? 0 : s.missing.length); }, 0);

  /* ── 수검 대응 센터 증빙: SemisEvidence.inspection(mid) → { ok, text } ──
     체크리스트 번호에 연결된 양식이 최근 주기에 빠짐없이 기록됐는지(편별 · 문서는 기간 안 기록 유무). 번호만 쓰고 원문은 쓰지 않는다. */
  function evidence(mid) {
    mid = String(mid || "");
    const ts = templates().filter(t => t.evidence.indexOf(mid) >= 0);
    if (!ts.length) return null;
    const today = todayISO();
    const parts = ts.map(t => {
      const s = status(t, today);
      if (s.event) return { ok: s.count > 0, text: `${t.name} ${s.count}건(${s.days === 365 ? "1년" : s.days + "일"})` };
      const n = s.past.length, k = n - s.missing.length;
      if (!n) return { ok: s.cur.done, text: `${t.name} ${s.cur.done ? "이번 주기 기록" : "기록 없음"}` };
      return { ok: s.missing.length === 0, text: `${t.name} ${k}/${n}${t.cycle === "day" ? "일" : t.cycle === "week" ? "주" : t.cycle === "month" ? "개월" : t.cycle === "quarter" ? "분기" : "년"}` };
    });
    return { ok: parts.every(p => p.ok), text: parts.map(p => p.text).join(" · ") };
  }
  if (typeof window !== "undefined") (window.SemisEvidence = window.SemisEvidence || {})[MOD] = evidence;

  /* ── 화면 상태 ── */
  let tab = "today", q = "", fTid = "", fMonth = "", fNG = false;
  const TABS = [["today", "오늘"], ["status", "기록 현황"], ["list", "기록 목록"], ["docs", "보고서 · 증빙"]];
  /* 종이 기록 · 결과 보고서 — 증빙 문서 서가(js/docshelf.js) */
  if (window.SemisDocs) SemisDocs.define(MOD, [
    { id: "monthly", label: "월간 자체 보안점검", short: "월간 점검" }, { id: "quarterly", label: "분기 자체 보안점검 · Self Audit", short: "분기 · Self Audit" },
    { id: "surprise", label: "불시 점검 · 대테러 훈련", short: "불시 · 대테러" }, { id: "hazmat", label: "위해물품 관리대장 (월별)", short: "위해물품 대장" },
    { id: "hazmgr", label: "위해물품 관리책임자", short: "관리책임자" }, { id: "patrol", label: "순찰 · 브리핑" }, { id: "misc", label: "기타" }
  ], { tab: "docs" });
  if (typeof window !== "undefined") (window.SemisDeep = window.SemisDeep || {})[MOD] = (sub) => { if (TABS.some(x => x[0] === sub)) { tab = sub; q = ""; } };
  const docsHTML = () => `<section class="card">${window.SemisDocs ? SemisDocs.groupsHTML(MOD) : ui.empty("문서함을 불러오지 못했습니다.")}</section>`;
  const routeNow = () => (typeof location !== "undefined" ? location.hash.replace(/^#\//, "") : "") || "dashboard";
  const canW = () => SeMIS.mayWrite("seclog", !!SeMIS.user && SeMIS.roleRank() >= 2 && SeMIS.user.role !== "vendor");
  const hay = (a) => a.map(v => String(v || "")).join(" ").toLowerCase();
  function fileChips(files) {
    return filesOf(files).map(f => `<a class="nb-file" href="${esc(f.url)}" target="_blank" rel="noopener">${icon("link", 14)}<span>${esc(f.name || "첨부")}</span></a>`).join("");
  }
  const evTags = (t) => t.evidence.length ? `<span class="sl-ev mono" title="수검 체크리스트 번호">${esc(t.evidence.join(" · "))}</span>` : "";

  /* ── 오늘 ── */
  /* 위해물품 적발 일지(js/hazfind.js) 칸 — 위해물품 묶음 양식 뒤(없으면 끝)에 둔다 */
  function hazAfter(pairs, kind) {
    if (!window.SemisHaz || !SemisHaz.canShow()) return pairs.map(p => p[1]).join("");
    let at = -1;
    pairs.forEach((p, i) => { if (p[0] && p[0].grp === "hazmat") at = i; });
    const out = pairs.map(p => p[1]);
    out.splice(at >= 0 ? at + 1 : out.length, 0, SemisHaz.slot(kind));
    return out.join("");
  }
  function todayHTML() {
    const t0 = todayISO();
    const ts = templates();
    const st = ts.map(t => ({ t, s: status(t, t0) }));
    const due = st.filter(x => !x.s.event && !x.s.cur.done).length;
    const miss = st.reduce((n, x) => n + (x.s.event ? 0 : x.s.missing.length), 0);
    const todayN = logs().filter(r => r.date === t0).length;
    const ng = logs().filter(r => r.date >= addDays(t0, -29) && isNG(r)).length + hcNgIn(addDays(t0, -29), t0);
    return ui.stats([
      { label: "이번 주기 미기록", value: due, sub: "양식 " + ts.filter(t => t.cycle !== "event").length + "종 중", tone: due ? "warn" : "ok" },
      { label: "누락", value: miss, sub: "지난 주기", tone: miss ? "bad" : "ok" },
      { label: "오늘 기록", value: todayN, sub: dot(t0) + "(" + WD[dow(t0)] + ")" },
      { label: "이상 (30일)", value: ng, tone: ng ? "warn" : "muted" }
    ]) + (ts.length ? `<div class="sl-cards">${hazAfter(st.map(x => [x.t, cardHTML(x.t, x.s, t0)]), "sl-card")}</div>` : ui.empty("사용 중인 점검 양식이 없습니다."));
  }
  /* 하드카피 집계의 '이상' 주기 수 — 날짜는 주기 끝(오늘을 넘지 않게) */
  function hcNgIn(from, to) {
    const t0 = todayISO();
    return templates().reduce((n, t) => {
      if (t.cycle === "event") return n;
      const hm = marksOf(t.id);
      return n + Object.keys(hm).filter(k => {
        if (hm[k] !== "ng") return false;
        let d = periodEnd(t, k); if (d > t0) d = t0;
        return d >= from && d <= to;
      }).length;
    }, 0);
  }
  /* 흐리게 — 제목과 안내 문구만(누르면 하드카피 집계) */
  const dimCardHTML = (t) => `<button type="button" class="sl-card is-dim" data-tid="${esc(t.id)}" data-sl-hc="${esc(t.id)}" aria-label="${esc(t.name + " — " + t.dimMsg)}">
      <span class="sl-card-h"><b>${esc(t.name)}</b></span>
      <span class="sl-dim">${icon("doc", 16)}<span>${esc(t.dimMsg)}</span></span>
    </button>`;
  function cardHTML(t, s, t0) {
    if (t.vis === "dim") return dimCardHTML(t);
    const w = canW();
    let state, tone, sub = "";
    if (s.event) {
      state = s.count ? `최근 ${s.days === 365 ? "1년" : s.days + "일"} ${s.count}건` : "기록 없음";
      tone = s.count ? "ok" : "none";
      sub = s.last ? "최근 " + dot(s.last) : "";
    } else {
      const cur = s.cur;
      const lb = t.cycle === "day" ? "오늘" : t.cycle === "week" ? "이번 주" : t.cycle === "month" ? "이번 달" : t.cycle === "quarter" ? "이번 분기" : "올해";
      if (t.kind === "patrol") {
        const n = cur.rs.reduce((a, r) => a + roundsOf(r).length, 0);
        const lastT = cur.rs.map(r => roundsOf(r).map(x => x.t)).reduce((a, b) => a.concat(b), []).sort().pop();
        state = `${lb} ${n}회${t.rounds ? " / " + t.rounds : ""}`; tone = cur.done ? "ok" : n ? "part" : "none";
        sub = lastT ? "마지막 " + lastT : "";
      } else {
        state = cur.done ? `${lb} 기록` : `${lb} 미기록`; tone = cur.done ? (cur.ng ? "ng" : "ok") : "none";
        if (!cur.done && t.cycle !== "day") state += ` · ${dot(periodEnd(t, cur.k)).slice(5)}까지`;
        sub = cur.done ? cur.rs.map(r => r.by).filter(Boolean).slice(0, 2).join(", ") : "";
      }
      if (s.missing.length) sub = (sub ? sub + " · " : "") + `누락 ${s.missing.length}`;
    }
    /* 이번 주기 기록 열기 — 고치기 · 지우기는 그 창에서 */
    const see = w && !s.event && s.cur.rs.length ? `<button type="button" class="btn btn-ghost btn-sm" data-sl-cell="${esc(t.id)}|${esc(s.cur.k)}">${icon("doc", 15)}<span>기록 보기</span></button>` : "";
    const btn = !w ? "" : t.kind === "patrol"
      ? `<button type="button" class="btn btn-ghost btn-sm" data-sl-round="${esc(t.id)}">${icon("plus", 15)}<span>순찰 기록</span></button>`
      : `<button type="button" class="btn btn-ghost btn-sm${s.event || !s.cur.done ? " is-due" : ""}" data-sl-new="${esc(t.id)}">${icon("plus", 15)}<span>${t.kind === "flight" ? "편 추가" : s.event || !s.cur.done ? "기록" : "추가 기록"}</span></button>`;
    return `<section class="sl-card" data-tone="${tone}" data-tid="${esc(t.id)}">
      <div class="sl-card-h"><b>${esc(t.name)}</b><span class="sl-cyc">${esc(cycLabel(t))}</span></div>
      ${whoText(t) ? `<div class="sl-who">${icon("user", 14)}<span>${esc(whoText(t))}</span></div>` : ""}
      <div class="sl-card-s"><span class="sl-dot" aria-hidden="true"></span><span>${esc(state)}</span></div>
      ${sub ? `<div class="sl-card-sub">${esc(sub)}</div>` : ""}
      <div class="sl-card-f">${evTags(t)}${!s.event && window.SemisAssist ? SemisAssist.taskTag(t.id, s.cur.k) : ""}<span class="spacer"></span>${see}${btn}</div>
    </section>`;
  }

  /* ── 기록 현황 ── */
  function statusHTML() {
    const t0 = todayISO();
    const ts = templates();
    return `<section class="card" id="sl-status">
      <div class="sl-legend"><span data-c="ok">기록</span><span data-c="ng">이상 있음</span><span data-c="part">일부</span><span data-c="miss">누락</span><span data-c="cur">진행 중</span></div>
      ${ts.length ? hazAfter(ts.map(t => [t, statusRow(t, t0)]), "sl-row") : ui.empty("사용 중인 점검 양식이 없습니다.")}
    </section>`;
  }
  function statusRow(t, t0) {
        const s = status(t, t0);
        const hcTag = t.vis === "dim" ? `<span class="sl-hc">${esc(t.dimMsg)}</span>` : "";
        if (s.event) return `<div class="sl-row${t.vis === "dim" ? " is-dim" : ""}"><div class="sl-row-h"><b>${esc(t.name)}</b><span class="sl-cyc">편별 · 수시</span>${hcTag}${evTags(t)}${t.vis === "dim" && canW() ? `<span class="spacer"></span><button type="button" class="sl-mbtn" data-sl-hc="${esc(t.id)}">집계 입력</button>` : ""}</div>
          <div class="sl-row-b">${s.count ? `최근 ${s.days === 365 ? "1년" : s.days + "일"} <b class="mono">${s.count}</b>건${s.ng ? ` · 이상 <b class="mono">${s.ng}</b>` : ""} · 최근 ${esc(dot(s.last))}` : "기록 없음"}</div></div>`;
        const k = s.past.length - s.missing.length;
        return `<div class="sl-row${t.vis === "dim" ? " is-dim" : ""}"><div class="sl-row-h"><b>${esc(t.name)}</b><span class="sl-cyc">${esc(cycLabel(t))}</span>${hcTag}${evTags(t)}
            <span class="spacer"></span><span class="sl-rate mono">${s.past.length ? k + "/" + s.past.length : "-"}</span></div>
          <div class="sl-strip" role="list">${s.cells.map(c => {
            const cls = c.cur ? (c.done ? (c.ng ? "ng" : "ok") : "cur") : c.done ? (c.ng ? "ng" : "ok") : c.part ? "part" : "miss";
            const lab = periodLabel(t, c.k) + " · " + ({ ok: "기록", ng: "이상 있음", part: "일부", miss: "누락", cur: "진행 중" })[cls] + (c.hc && !c.rs.length ? " (하드카피)" : "");
            return `<button type="button" class="sl-cell" role="listitem" data-c="${cls}" data-sl-cell="${esc(t.id)}|${esc(c.k)}" title="${esc(lab)}" aria-label="${esc(lab)}"></button>`;
          }).join("")}</div>
          ${s.missing.length ? `<div class="sl-miss"><span>누락</span>${s.missing.slice(-8).map(c => canW()
            ? `<button type="button" class="sl-mbtn mono" data-sl-late="${esc(t.id)}|${esc(c.k)}">${esc(periodLabel(t, c.k))}</button>`
            : `<span class="mono">${esc(periodLabel(t, c.k))}</span>`).join("")}${s.missing.length > 8 ? `<span class="cell-sub">외 ${s.missing.length - 8}</span>` : ""}</div>` : ""}
        </div>`;
  }

  /* ── 기록 목록 ── */
  function listRows() {
    return logs().filter(r => {
      if (fTid && r.tid !== fTid) return false;
      if (fMonth && r.date.slice(0, 7) !== fMonth) return false;
      if (fNG && !isNG(r)) return false;
      if (!q) return true;
      const t = tplOf(r.tid);
      return hay([t && t.name, r.by, r.note, r.action, r.flight && r.flight.no, r.flight && r.flight.reg, r.date]).indexOf(q.toLowerCase()) >= 0;
    }).sort((a, b) => (b.date + (b.time || "")).localeCompare(a.date + (a.time || "")));
  }
  function listBodyHTML() {
    const rows = listRows();
    if (!rows.length) return ui.empty(logs().length ? "조건에 맞는 기록이 없습니다." : "등록된 기록이 없습니다.");
    return `<div class="table-wrap"><table class="tbl tbl-cap sl-tbl" style="--cap:1320px">
      <thead><tr><th>일자</th><th>양식</th><th>점검자</th><th>결과</th><th>내용</th></tr></thead>
      <tbody>${rows.slice(0, 400).map(r => {
        const t = tplOf(r.tid);
        const rr = roundsOf(r);
        const ch = checksOf(r);
        const ng = ch.filter(c => c.v === "ng").length;
        const what = [r.flight && r.flight.no ? r.flight.no + (r.flight.reg ? " · " + r.flight.reg : "") : "",
          rr.length ? `순찰 ${rr.length}회 (${rr.map(x => x.t).sort().join(", ")})` : "", ch.length ? `항목 ${ch.length}${ng ? " · 이상 " + ng : ""}` : "",
          r.note].filter(Boolean).join(" · ");
        return `<tr data-slid="${esc(r.id)}" tabindex="0" class="is-click">
          <td class="c-date"><span class="mono">${esc(dot(r.date))}</span>${r.time ? `<div class="cell-sub mono">${esc(r.time)}</div>` : ""}</td>
          <td class="c-name"><b>${esc(t ? t.name : "삭제된 양식")}</b></td>
          <td class="c-by">${esc(r.by || "-")}</td>
          <td class="c-res">${isNG(r) ? ui.chip("이상", "amber") : ui.chip("적합", "green")}${filesOf(r.files).length ? ` <span class="cell-sub">${icon("link", 13)} ${filesOf(r.files).length}</span>` : ""}</td>
          <td class="c-what">${esc(what || "-")}${r.action ? `<div class="cell-sub">조치: ${esc(r.action)}</div>` : ""}</td></tr>`;
      }).join("")}</tbody></table></div>${rows.length > 400 ? `<p class="au-none">최근 400건만 표시 — 월 · 양식으로 좁히세요.</p>` : ""}`;
  }
  function listHTML() {
    const months = Array.from(new Set(logs().map(r => r.date.slice(0, 7)))).sort().reverse();
    if (fMonth && months.indexOf(fMonth) < 0) fMonth = "";
    const ts = templates(true);
    return `<section class="card" id="sl-list">
      <div class="toolbar">
        ${ui.search("sl-q", "양식 · 점검자 · 편명 · 내용 검색", q)}
        <label class="ck-f"><span>양식</span><select id="sl-ftid"><option value="">전체</option>${ts.map(t => `<option value="${esc(t.id)}" ${fTid === t.id ? "selected" : ""}>${esc(t.name)}</option>`).join("")}</select></label>
        ${months.length ? `<label class="ck-f"><span>월</span><select id="sl-fmon"><option value="">전체</option>${months.map(m => `<option value="${m}" ${fMonth === m ? "selected" : ""}>${m.replace("-", ".")}</option>`).join("")}</select></label>` : ""}
        <button type="button" class="pb-chk" id="sl-fng" aria-pressed="${fNG}">${icon("alert", 14)}<span>이상만</span></button>
      </div>
      <div id="sl-lbody">${listBodyHTML()}</div>
    </section>`;
  }

  /* ── 기록 입력 ── */
  function byDefault() {
    try { const v = localStorage.getItem(LS_BY); if (v) return v; } catch (e) { /* 저장소 없음 */ }
    return "";
  }
  function rememberBy(v) { try { if (v) localStorage.setItem(LS_BY, v); } catch (e) { /* 무시 */ } }
  const byNames = () => Array.from(new Set(logs().map(r => norm(r.by)).filter(Boolean))).slice(0, 40);
  async function uploadInto(files, fileList, done) {
    const arr = Array.from(fileList || []);
    if (!arr.length) return;
    if (!window.SemisSync || !SemisSync.uploadFile) { toast("오프라인에서는 올릴 수 없습니다.", true); return; }
    for (const file of arr) {
      if (file.size > FILE_MAX) { toast(file.name + ": 50MB를 넘습니다.", true); continue; }
      toast("업로드 중: " + file.name);
      try { const up = await SemisSync.uploadFile(file, FOLDER); files.push({ name: up.name || file.name, size: up.size || file.size || 0, url: up.url }); }
      catch (e) { toast("올리지 못했습니다: " + file.name, true); }
    }
    if (done) done();
  }
  const segV = (name, cur) => `<div class="sl-seg" role="group" aria-label="${esc(name)}">${[["ok", "적합"], ["ng", "이상"], ["na", "해당 없음"]].map(([v, lb]) =>
    `<button type="button" data-v="${v}" aria-pressed="${cur === v}">${lb}</button>`).join("")}</div>`;

  /* ── 원본 양식(js/formfill.js) — 양식에 등록한 엑셀 · 한글 · 워드 파일의 입력칸대로 적고, 값을 채운 새 파일로 내보낸다 ── */
  const VL = { ok: "적합", ng: "이상", na: "해당 없음" };
  const PERIODIC = { week: 1, month: 1, quarter: 1, year: 1 };
  const formOf = (t) => { const f = t && t.form; return window.SemisForm && f && f.url && Array.isArray(f.fields) && f.fields.some(x => !x.off && x.type !== "head") ? f : null; };
  const fieldsOf = (f) => f.fields.filter(x => x && !x.off);
  const isPick = (f) => f.type === "pick" || f.type === "mark" || f.type === "cols";
  const fillOf = (r) => (Array.isArray(r.fill) ? r.fill.filter(x => x && x.f) : []);
  const byForm = (r) => checksOf(r).some(c => c && c.f) || fillOf(r).length > 0;      // 원본 양식으로 적은 기록
  const segF = (name, f, cur) => `<div class="sl-seg" role="group" aria-label="${esc(name)}">${(f.opts || Object.keys(VL).map(k => [k, VL[k]])).map(([v, lb]) =>
    `<button type="button" data-v="${v}" aria-pressed="${cur === v}">${esc(lb)}</button>`).join("")}</div>`;
  const lines = (s) => String(s == null ? "" : s).replace(/\r\n?/g, "\n").split("\n").map(x => x.replace(/\s+$/, "")).join("\n").trim();
  /* 입력칸 → 기록 창 항목. ix: 고르는 칸의 차례(checks) */
  function formRows(fs, checks, xs) {
    let sec = "", q0 = "";
    return fs.filter(f => f.type !== "head").map(f => {
      const inp = (long, ph) => long ? `<textarea data-fx="${esc(f.id)}" rows="3" maxlength="2000" aria-label="${esc(f.q)}">${esc(xs[f.id] || "")}</textarea>`
        : `<input data-fx="${esc(f.id)}" value="${esc(xs[f.id] || "")}" maxlength="300" autocomplete="off" aria-label="${esc(ph || f.n || f.q)}"${ph ? ` placeholder="${esc(ph)}"` : ""}>`;
      const head = (f.sec && f.sec !== sec ? `<li class="sl-fsec">${esc(f.sec)}</li>` : "") , same = f.q === q0 && f.n;
      sec = f.sec || sec; q0 = f.q;
      if (isPick(f)) {
        const i = checks.findIndex(c => c.f === f.id);
        return head + `<li data-ci="${i}" data-ff="${esc(f.id)}"><span class="sl-ct">${esc(f.q)}</span>${segF("항목 " + (i + 1), f, checks[i].v)}${f.type === "cols" && !f.note ? "" : `<span class="sl-fnote">${inp(false, "비고")}</span>`}</li>`;
      }
      return head + `<li class="is-text${f.long ? " is-long" : ""}${same ? " is-sub" : ""}" data-ff="${esc(f.id)}">${same ? "" : `<span class="sl-ct">${esc(f.q)}</span>`}<label class="sl-fin">${f.n ? `<span>${esc(f.n)}</span>` : ""}${inp(f.long)}</label></li>`;
    }).join("");
  }
  const OFFTAG = ' <small class="sl-off">원본 양식에는 들어가지 않음</small>';
  const fileLabel = (f) => (SemisForm.EXT[SemisForm.extOf(f.name)] || "원본") + " 내보내기";
  function outName(t, r, ext) {
    return SemisForm.fileName([t ? t.name : "점검 기록", t && PERIODIC[t.cycle] ? periodLabel(t, periodOf(t, r.date)) : "", r.date.replace(/-/g, "")], ext);
  }
  /* 원본이 없는(또는 원본을 등록하기 전) 기록 → A4 기록지 */
  function sheetOf(t, r) {
    const fl = r.flight || {}, fs = fillOf(r), cs = checksOf(r);
    const head = [["일자", dot(r.date) + (r.time ? " " + r.time : "")], ["점검자", r.by || ""]];
    if (t && t.target) head.push(["점검 대상", t.target]);
    if (fl.no) head.push(["편명", fl.no]); if (fl.reg) head.push(["등록부호", fl.reg]); if (fl.dest) head.push(["목적지", fl.dest]);
    head.push(["결과", isNG(r) ? "이상" : "적합"]);
    const rows = cs.map(c => { const n = c.f && fs.find(x => x.f === c.f); return [c.t, (VL[c.v] || "") + (n ? "\n" + n.x : "")]; })
      .concat(fs.filter(x => !cs.some(c => c.f === x.f)).map(x => [x.q + (x.n && x.n !== x.q ? "\n" + x.n : ""), x.x]));
    const notes = [];
    if (roundsOf(r).length) notes.push(["순찰", roundsOf(r).map(x => [x.t, x.by, x.note].filter(Boolean).join("  ")).join("\n")]);
    if (r.action) notes.push(["이상 내용 · 조치", r.action]);
    if (r.note) notes.push(["메모", r.note]);
    if (filesOf(r.files).length) notes.push(["첨부", filesOf(r.files).map(f => f.name || "첨부").join("\n")]);
    return SemisForm.sheetDoc({ title: t ? t.name : "점검 기록", sub: t && PERIODIC[t.cycle] ? periodLabel(t, periodOf(t, r.date)) : dot(r.date), head, rows, notes });
  }
  /* how: file(원본 파일에 채워 새 이름으로) · print(인쇄 · PDF) */
  async function exportRecord(id, how) {
    const r = logs().find(x => x.id === id);
    if (!r || !window.SemisForm) return;
    const t = tplOf(r.tid), form = byForm(r) ? formOf(t) : null;
    if (!form) { if (how === "print") SemisForm.print(sheetOf(t, r), outName(t, r)); return; }
    try {
      const u8 = await SemisPreview.bytes(form.url), pkg = await SemisForm.open(form.name, u8), fs = fieldsOf(form);
      const data = { head: { date: r.date.replace(/^(\d+)-(\d+)-(\d+)$/, "$1. $2. $3."), by: r.by || "" }, v: {}, x: {} };
      /* 원본을 바꿔 등록해 문구가 달라진 칸에는 옛 답을 옮기지 않는다 */
      const same = (fid, q) => fs.find(f => f.id === fid && f.q === q);
      checksOf(r).forEach(c => { if (c.f && same(c.f, c.t)) data.v[c.f] = c.v; });
      let lost = checksOf(r).filter(c => c.f && !same(c.f, c.t)).length;
      fillOf(r).forEach(x => { const f = same(x.f, x.q); if (!f) lost++; else if (f.type === "head") data.head[x.f] = x.x; else data.x[x.f] = x.x; });
      const out = await SemisForm.fill(pkg, fs, data);
      if (how === "file") SemisForm.save(out, outName(t, r, SemisForm.extOf(form.name)));
      else SemisForm.print(await SemisForm.printDoc(form.name, out, outName(t, r)), outName(t, r));
      if (lost) toast(`원본 양식이 바뀌어 ${lost}칸은 비워 두었습니다.`, true);
    } catch (e) { toast("원본 양식을 열지 못했습니다.", true); }
  }

  /* 기록 폼 — tid 양식, rid 기존 기록(없으면 새로), preset { date } */
  function recordForm(tid, rid, preset) {
    if (!canW()) return;
    if (!rid) { const td = tplOf(tid); if (td && td.vis === "dim") return hcForm(td.id, preset && preset.k); }
    const x = rid ? logs().find(r => r.id === rid) : null;
    if (rid && !x) return;
    const t = tplOf(x ? x.tid : tid) || templates()[0];
    if (!t) return;
    const v = Object.assign({ date: (preset && preset.date) || todayISO(), time: x ? "" : nowHM(), by: byDefault(), checks: null, result: "ok",
      note: "", action: "", rounds: [], flight: { no: "", reg: "", dest: "" }, files: [] }, x ? JSON.parse(JSON.stringify(x)) : {});
    /* 점검 항목: 기존 기록은 그때 문구 그대로, 새 기록은 양식 항목 */
    const form = formOf(t), asForm = !!form && (!x || byForm(x) || !!(preset && preset.form));
    const ff = asForm ? fieldsOf(form) : [], xs = {};
    if (x) fillOf(x).forEach(o => { const f = ff.find(k => k.id === o.f); if (f && f.q === o.q) xs[o.f] = o.x; });
    const checks = asForm ? ff.filter(isPick).map(f => { const c = x && checksOf(x).find(o => o.f === f.id && o.t === f.q); return { t: f.q, v: c ? c.v : "", f: f.id }; })
      : x && checksOf(x).length ? checksOf(x).map(c => Object.assign({ t: c.t, v: c.v }, c.f ? { f: c.f } : {})) : t.items.map(it => ({ t: it.text, v: "" }));
    const okNames = Array.from(new Set(ff.filter(isPick).map(f => ((f.opts || []).find(o => o[0] === "ok") || ["", VL.ok])[1])));
    const allName = "모두 " + (okNames.length === 1 ? okNames[0] : VL.ok);
    const files = filesOf(v.files).map(f => Object.assign({}, f));
    const rounds = roundsOf(v).map(r => Object.assign({}, r));
    const fl = Object.assign({ no: "", reg: "", dest: "" }, v.flight || {});
    const canDel = !!x && SeMIS.canEdit();
    openModal(`<h3>${x ? "기록 수정" : "기록"} <small class="au-mh">${esc(t.name)}</small> <span class="sl-pk" id="sl-pk"></span></h3>
      ${x && form && !asForm ? `<div class="sl-useform"><button type="button" class="btn btn-ghost btn-sm" id="sl-useform">${icon("clipboard", 15)}<span>원본 양식으로 작성</span></button></div>` : ""}
      <div class="form-grid">
        <div class="form-row"><label for="sl-date">일자</label><input type="date" id="sl-date" value="${esc(v.date)}" max="${esc(todayISO())}"></div>
        <div class="form-row"><label for="sl-time">시각</label><input type="time" id="sl-time" value="${esc(v.time || "")}"></div>
      </div>
      <div class="form-row"><label for="sl-by">점검자</label><input id="sl-by" value="${esc(v.by || "")}" maxlength="40" autocomplete="off" list="sl-dl-by"></div>
      ${ff.filter(f => f.type === "head" && f.role === "etc").map(f => `<div class="form-row"><label for="sl-h-${esc(f.id)}">${esc(f.q)}</label><input id="sl-h-${esc(f.id)}" data-fx="${esc(f.id)}" value="${esc(xs[f.id] || "")}" maxlength="80" autocomplete="off"></div>`).join("")}
      ${t.kind === "flight" ? `<div class="form-grid sl-g3">
        <div class="form-row"><label for="sl-fno">편명</label><input id="sl-fno" value="${esc(fl.no)}" maxlength="12" autocomplete="off" placeholder="KJ000"></div>
        <div class="form-row"><label for="sl-freg">등록부호</label><input id="sl-freg" value="${esc(fl.reg)}" maxlength="10" autocomplete="off" placeholder="HL0000"></div>
        <div class="form-row"><label for="sl-fdst">목적지</label><input id="sl-fdst" value="${esc(fl.dest)}" maxlength="10" autocomplete="off"></div></div>` : ""}
      ${t.kind === "patrol" ? `<div class="form-row"><label>순찰${t.rounds ? ` <span class="cell-sub">(하루 ${t.rounds}회 이상)</span>` : ""}</label>
        <div id="sl-rounds" class="sl-rounds"></div>
        <button type="button" class="btn btn-ghost btn-sm" id="sl-radd">${icon("plus", 15)}<span>순찰 추가</span></button></div>` : ""}
      ${asForm ? `<div class="form-row"><label>점검 항목${checks.length ? ` <button type="button" class="sl-allok" id="sl-allok">${esc(allName)}</button>` : ""}</label>
        <ol class="sl-checks is-form" id="sl-checks">${formRows(ff, checks, xs)}</ol></div>${checks.length ? "" : `<div class="form-row"><label>결과</label><div id="sl-result">${segV("결과", v.result === "ng" ? "ng" : "ok")}</div></div>`}`
        : checks.length ? `<div class="form-row"><label>점검 항목 <button type="button" class="sl-allok" id="sl-allok">모두 적합</button></label>
        <ol class="sl-checks" id="sl-checks">${checks.map((c, i) => `<li data-ci="${i}"><span class="sl-ct">${esc(c.t)}</span>${segV("항목 " + (i + 1), c.v)}</li>`).join("")}</ol></div>`
        : `<div class="form-row"><label>결과</label><div id="sl-result">${segV("결과", v.result === "ng" ? "ng" : "ok")}</div></div>`}
      <div class="form-row sl-ngbox${isNG(Object.assign({}, v, { checks })) ? "" : " hidden"}" id="sl-ngbox"><label for="sl-action">이상 내용 · 조치${asForm ? OFFTAG : ""}</label>
        <textarea id="sl-action" rows="2" maxlength="1000">${esc(v.action || "")}</textarea></div>
      <div class="form-row"><label for="sl-note">메모${asForm ? OFFTAG : ""}</label><textarea id="sl-note" rows="2" maxlength="1000">${esc(v.note || "")}</textarea></div>
      <div class="form-row"><label>사진 · 파일</label>
        <div class="au-files au-files-edit" id="sl-files"></div>
        <input type="file" id="sl-cam" accept="image/*" capture="environment" hidden>
        <input type="file" id="sl-file" multiple hidden>
        <div class="sl-fbtns">${t.photo !== false ? `<button type="button" class="btn btn-ghost btn-sm" id="sl-cbtn">${icon("scan", 15)}<span>사진 찍기</span></button>` : ""}
          <button type="button" class="btn btn-ghost btn-sm" id="sl-fbtn">${icon("link", 15)}<span>파일 첨부</span></button></div></div>
      <datalist id="sl-dl-by">${byNames().map(n => `<option value="${esc(n)}">`).join("")}</datalist>
      <div class="modal-actions sl-acts">
        ${canDel ? '<button type="button" class="btn btn-danger" data-act="del">삭제</button>' : ""}
        ${x ? `${asForm ? `<button type="button" class="btn btn-ghost" data-act="file">${icon("download", 15)}<span>${esc(fileLabel(form))}</span></button>` : ""}
        <button type="button" class="btn btn-ghost" data-act="print">${icon("print", 15)}<span>인쇄 · PDF</span></button>` : ""}
        ${x ? '<span class="spacer" style="flex:1"></span>' : ""}
        <button type="button" class="btn btn-ghost" data-act="cancel">취소</button>
        <button type="button" class="btn btn-primary" data-act="ok">저장</button>
      </div>`, { wide: true });
    $$("#modal-box [data-fx]").forEach(el => el.oninput = () => { xs[el.dataset.fx] = el.value; });
    const uf = $("#sl-useform");
    if (uf) uf.onclick = () => recordForm(t.id, x.id, { form: true });
    /* 이 일자가 들어갈 주기 — 일자를 바꾸면 따라 바뀐다 */
    const paintPk = () => {
      const d = $("#sl-date").value, el = $("#sl-pk");
      const k = isISO(d) && (t.cycle === "week" || t.cycle === "month" || t.cycle === "quarter" || t.cycle === "year") ? periodOf(t, d) : "";
      el.textContent = k ? periodLabel(t, k) : "";
      el.classList.toggle("hidden", !k);
    };
    paintPk();
    $("#sl-date").onchange = paintPk;
    const ngNow = () => checks.some(c => c.v === "ng") || (!checks.length && $("#sl-result [aria-pressed=true]") && $("#sl-result [aria-pressed=true]").dataset.v === "ng");
    const syncNG = () => $("#sl-ngbox").classList.toggle("hidden", !ngNow());
    $$("#sl-checks li[data-ci]").forEach(li => $$("[data-v]", li).forEach(b => b.onclick = () => {
      const i = Number(li.dataset.ci);
      checks[i].v = checks[i].v === b.dataset.v ? "" : b.dataset.v;
      $$("[data-v]", li).forEach(o => o.setAttribute("aria-pressed", String(o.dataset.v === checks[i].v)));
      syncNG();
    }));
    const allok = $("#sl-allok");
    if (allok) allok.onclick = () => { checks.forEach((c, i) => { if (!c.v) c.v = "ok"; const li = $(`#sl-checks li[data-ci="${i}"]`); $$("[data-v]", li).forEach(o => o.setAttribute("aria-pressed", String(o.dataset.v === c.v))); }); syncNG(); };
    $$("#sl-result [data-v]").forEach(b => b.onclick = () => { $$("#sl-result [data-v]").forEach(o => o.setAttribute("aria-pressed", String(o === b))); syncNG(); });
    const paintRounds = () => {
      const box = $("#sl-rounds");
      if (!box) return;
      rounds.sort((a, b) => a.t.localeCompare(b.t));
      box.innerHTML = rounds.length ? rounds.map((r, i) => `<div class="sl-round"><input type="time" data-rt="${i}" value="${esc(r.t)}" aria-label="순찰 시각">
        <input data-rb="${i}" value="${esc(r.by || "")}" maxlength="40" placeholder="순찰자" list="sl-dl-by" aria-label="순찰자">
        <input data-rn="${i}" value="${esc(r.note || "")}" maxlength="200" placeholder="특이사항" aria-label="특이사항">
        <button type="button" class="mt-btn danger" data-rdel="${i}" aria-label="순찰 삭제">${icon("x", 14)}</button></div>`).join("") : '<p class="au-none">순찰 기록이 없습니다.</p>';
      $$("[data-rt]", box).forEach(el => el.onchange = () => { if (isHM(el.value)) rounds[Number(el.dataset.rt)].t = el.value; });
      $$("[data-rb]", box).forEach(el => el.oninput = () => { rounds[Number(el.dataset.rb)].by = norm(el.value); });
      $$("[data-rn]", box).forEach(el => el.oninput = () => { rounds[Number(el.dataset.rn)].note = norm(el.value); });
      $$("[data-rdel]", box).forEach(b => b.onclick = () => { rounds.splice(Number(b.dataset.rdel), 1); paintRounds(); });
    };
    paintRounds();
    const radd = $("#sl-radd");
    if (radd) radd.onclick = () => { rounds.push({ t: nowHM(), by: norm($("#sl-by").value), note: "" }); paintRounds(); };
    const paintFiles = () => {
      const box = $("#sl-files");
      box.innerHTML = files.map((f, i) => `<span class="au-file"><a class="nb-file" href="${esc(f.url)}" target="_blank" rel="noopener">${icon("link", 14)}<span>${esc(f.name || "첨부")}</span></a><button type="button" class="mt-btn danger" data-fdel="${i}" aria-label="첨부 삭제">${icon("x", 14)}</button></span>`).join("");
      $$("[data-fdel]", box).forEach(b => b.onclick = () => { files.splice(Number(b.dataset.fdel), 1); paintFiles(); });
    };
    paintFiles();
    [["#sl-cbtn", "#sl-cam"], ["#sl-fbtn", "#sl-file"]].forEach(([bs, is]) => {
      const b = $(bs), inp = $(is);
      if (b && inp) { b.onclick = () => inp.click(); inp.onchange = () => { const fl2 = Array.from(inp.files || []); inp.value = ""; uploadInto(files, fl2, paintFiles); }; }
    });
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    /* 화면 값 → 기록. 빠진 것이 있으면 알리고 null */
    const read = () => {
      const date = $("#sl-date").value, time = $("#sl-time").value;
      if (!isISO(date)) { toast("일자를 입력하세요.", true); $("#sl-date").focus(); return null; }
      if (date > todayISO()) { toast("앞으로의 날짜에는 기록할 수 없습니다.", true); return null; }
      const by = norm($("#sl-by").value);
      if (!by) { toast("점검자를 입력하세요.", true); $("#sl-by").focus(); return null; }
      if (checks.length && checks.some(c => !c.v)) { toast("점검 항목의 결과를 모두 선택하세요.", true); return null; }
      if (t.kind === "flight" && !norm($("#sl-fno").value)) { toast("편명을 입력하세요.", true); $("#sl-fno").focus(); return null; }
      if (t.kind === "patrol" && !rounds.length) { toast("순찰을 하나 이상 추가하세요.", true); return null; }
      const res = checks.length ? (checks.some(c => c.v === "ng") ? "ng" : "ok") : ($("#sl-result [aria-pressed=true]") || { dataset: { v: "ok" } }).dataset.v;
      const rec = {
        tid: t.id, date, time: isHM(time) ? time : "", by, checks: checks.map(c => Object.assign({ t: c.t, v: c.v }, c.f ? { f: c.f } : {})), result: res,
        action: res === "ng" ? norm($("#sl-action").value) : "", note: norm($("#sl-note").value), files: files.slice(),
        rounds: t.kind === "patrol" ? rounds.filter(r => isHM(r.t)).map(r => ({ t: r.t, by: norm(r.by), note: norm(r.note) })) : [],
        flight: t.kind === "flight" ? { no: norm($("#sl-fno").value).toUpperCase(), reg: norm($("#sl-freg").value).toUpperCase(), dest: norm($("#sl-fdst").value).toUpperCase() } : null
      };
      if (!rec.flight) delete rec.flight;
      if (asForm) rec.fill = ff.filter(f => !(f.type === "head" && f.role !== "etc") && lines(xs[f.id])).map(f => Object.assign({ f: f.id, q: f.q, x: lines(xs[f.id]) }, f.n ? { n: f.n } : {}));
      else if (x && x.fill) rec.fill = x.fill;
      return rec;
    };
    const store = (rec) => {
      const id = x ? x.id : uid("sl"), was = x ? JSON.parse(JSON.stringify(x)) : null;
      if (x) { Object.assign(x, rec); x.updatedAt = new Date().toISOString(); x.updatedBy = me(); }
      else list().push(Object.assign({ id, createdAt: new Date().toISOString(), createdBy: me() }, rec));
      rememberBy(rec.by);
      SeMIS.save(); closeModal(); paint();
      const acts = [undoAct(id, was)];
      if (asForm && !x) acts.unshift({ label: fileLabel(form), run: () => exportRecord(id, "file") });
      toast("저장했습니다.", false, acts.length > 1 ? acts : acts[0]);
    };
    $("#modal-box [data-act=ok]").onclick = () => { const rec = read(); if (rec) store(rec); };
    /* 내보내기 — 고친 값이 있으면 먼저 저장한다 */
    const same = (rec) => Object.keys(rec).every(k => JSON.stringify(rec[k]) === JSON.stringify(k === "files" ? filesOf(x.files) : x[k] === undefined && Array.isArray(rec[k]) ? [] : x[k] === undefined ? "" : x[k]));
    ["file", "print"].forEach(how => {
      const b = $(`#modal-box [data-act=${how}]`);
      if (b) b.onclick = () => { const rec = read(); if (!rec) return; if (!same(rec)) store(rec); exportRecord(x.id, how); };
    });
    const del = $("#modal-box [data-act=del]");
    if (del) del.onclick = () => confirmModal(`${t.name} ${dot(x.date)} 기록을 삭제합니다.`, () => {
      const was = JSON.parse(JSON.stringify(x));
      D()[KEY] = list().filter(r => r.id !== x.id);
      SeMIS.save(); paint(); toast("삭제했습니다.", false, undoAct(x.id, was));
    });
  }
  /* 토스트의 [되돌리기] — was: 바꾸기 전 기록(없으면 새로 넣은 기록이라 뺀다) */
  function undoAct(id, was) {
    return { label: "되돌리기", run: () => {
      if (!canW()) return;
      const a = list(), i = a.findIndex(r => r && r.id === id);
      if (!was) { if (i >= 0) a.splice(i, 1); }
      else if (i >= 0) a[i] = was; else a.push(was);
      SeMIS.save(); paint(); toast("되돌렸습니다.");
    } };
  }
  /* 순찰 +1 — 오늘 순찰 기록에 지금 시각을 더한다(없으면 새 기록) */
  function quickRound(tid) {
    if (!canW()) return;
    const t = tplOf(tid);
    if (!t) return;
    if (t.vis === "dim") return hcForm(t.id);
    const t0 = todayISO();
    const cur = logs().find(r => r.tid === t.id && r.date === t0);
    openModal(`<h3>순찰 기록 <small class="au-mh">${esc(t.name)} · ${esc(dot(t0))}</small></h3>
      <div class="form-grid">
        <div class="form-row"><label for="sl-qt">시각</label><input type="time" id="sl-qt" value="${esc(nowHM())}"></div>
        <div class="form-row"><label for="sl-qb">순찰자</label><input id="sl-qb" value="${esc(byDefault())}" maxlength="40" autocomplete="off" list="sl-dl-by"></div>
      </div>
      <div class="form-row"><label for="sl-qn">특이사항</label><input id="sl-qn" maxlength="200" autocomplete="off"></div>
      ${cur ? `<p class="cell-sub">오늘 ${roundsOf(cur).length}회 기록됨${roundsOf(cur).length ? " — " + esc(roundsOf(cur).map(r => r.t).sort().join(", ")) : ""}</p>` : ""}
      <datalist id="sl-dl-by">${byNames().map(n => `<option value="${esc(n)}">`).join("")}</datalist>
      <div class="modal-actions">
        ${cur ? '<button type="button" class="btn btn-ghost" data-act="full">전체 기록 열기</button><span class="spacer" style="flex:1"></span>' : ""}
        <button type="button" class="btn btn-ghost" data-act="cancel">취소</button>
        <button type="button" class="btn btn-primary" data-act="ok">저장</button>
      </div>`);
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    const full = $("#modal-box [data-act=full]");
    if (full) full.onclick = () => recordForm(t.id, cur.id);
    $("#modal-box [data-act=ok]").onclick = () => {
      const tm = $("#sl-qt").value, by = norm($("#sl-qb").value);
      if (!isHM(tm)) { toast("시각을 입력하세요.", true); return; }
      if (!by) { toast("순찰자를 입력하세요.", true); $("#sl-qb").focus(); return; }
      const round = { t: tm, by, note: norm($("#sl-qn").value) };
      let rec = logs().find(r => r.tid === t.id && r.date === t0);
      if (rec) { rec.rounds = roundsOf(rec).concat([round]).sort((a, b) => a.t.localeCompare(b.t)); rec.updatedAt = new Date().toISOString(); rec.updatedBy = me(); }
      else list().push({ id: uid("sl"), tid: t.id, date: t0, time: tm, by, checks: [], result: "ok", note: "", action: "", files: [],
        rounds: [round], createdAt: new Date().toISOString(), createdBy: me() });
      rememberBy(by);
      SeMIS.save(); closeModal(); paint(); toast("순찰을 기록했습니다.");
    };
  }
  /* 기록 현황 칸 누르기 — 그 주기의 기록이 있으면 열고, 없으면 사후 기록 */
  function openCell(key) {
    const i = String(key || "").indexOf("|");
    const t = tplOf(key.slice(0, i)), k = key.slice(i + 1);
    if (!t || t.vis === "hide") return;
    if (t.vis === "dim") return hcForm(t.id, k);
    const rs = logs().filter(r => r.tid === t.id && periodOf(t, r.date) === k);
    if (rs.length === 1 && canW()) return recordForm(t.id, rs[0].id);
    if (rs.length) { tab = "list"; fTid = t.id; fMonth = rs[0].date.slice(0, 7); q = ""; SeMIS.renderView(); return; }
    if (canW()) recordForm(t.id, "", { date: t.cycle === "day" ? k : periodStart(t, k) > todayISO() ? todayISO() : periodStart(t, k) });
  }

  /* ── 점검 양식 (시스템관리자) ── */
  function templatesForm() {
    if (!SeMIS.isAdmin()) return;   // 양식은 설정 — 시스템관리자
    const ts = templates(true).map(t => JSON.parse(JSON.stringify(stripVis(t))));
    const hidden = allTemplates().filter(t => t.vis === "hide").map(stripVis);      // 숨긴 양식은 보이지 않게 두고 그대로 저장
    const used = (id) => logs().some(r => r.tid === id);
    const row = (t, i) => `<div class="sl-tpl" data-ti="${i}">
      <div class="sl-tpl-h"><input data-k="name" value="${esc(t.name)}" maxlength="40" aria-label="양식 이름">
        <label class="sl-on"><input type="checkbox" data-k="active" ${t.active !== false ? "checked" : ""}> 사용</label>
        ${used(t.id) ? "" : `<button type="button" class="mt-btn danger" data-tdel="${i}" aria-label="양식 삭제">${icon("x", 14)}</button>`}</div>
      <div class="sl-tpl-g">
        <label>종류<select data-k="kind">${Object.keys(KINDS).map(k => `<option value="${k}" ${t.kind === k ? "selected" : ""}>${KINDS[k]}</option>`).join("")}</select></label>
        <label>주기<select data-k="cycle">${Object.keys(CYCLES).map(k => `<option value="${k}" ${t.cycle === k ? "selected" : ""}>${CYCLES[k]}</option>`).join("")}</select></label>
        <label>요일<select data-k="days"><option value="all" ${t.days !== "weekday" ? "selected" : ""}>매일</option><option value="weekday" ${t.days === "weekday" ? "selected" : ""}>평일만</option></select></label>
        <label>시작일<input type="date" data-k="from" value="${esc(t.from || "")}"></label>
        <label>순찰 최소<input type="number" min="0" max="48" data-k="rounds" value="${esc(t.rounds || 0)}"></label>
        <label>점검 주체<input data-k="by" value="${esc(t.by || "")}" maxlength="30" placeholder="보안감독자"></label>
        <label>점검 대상<input data-k="target" value="${esc(t.target || "")}" maxlength="40" placeholder="화물터미널 보안구역"></label>
        <label>대상 묶음<select data-k="grp">${Object.keys(GRPS).map(k => `<option value="${k}" ${t.grp === k ? "selected" : ""}>${esc(GRPS[k])}</option>`).join("")}</select></label>
        <label>체크리스트 번호<input data-k="evidence" value="${esc(t.evidence.join(", "))}" maxlength="60" placeholder="2.7, 4.3"></label>
      </div>
      <div class="sl-tpl-f"><b>원본 양식</b>${t.form ? `<a class="nb-file" href="${esc(t.form.url)}" target="_blank" rel="noopener">${icon("link", 14)}<span>${esc(t.form.name)}</span></a>` : ""}
        <button type="button" class="btn btn-ghost btn-sm" data-tfbtn="${i}">${t.form ? "파일 변경" : "파일 등록"}</button>${t.form ? `<button type="button" class="mt-btn danger" data-tfdel="${i}" aria-label="원본 양식 해제">${icon("x", 14)}</button>` : ""}
        <input type="file" data-tform="${i}" accept=".xlsx,.xlsm,.hwpx,.docx" hidden></div>
      ${t.form ? `<details class="sl-tpl-ff"><summary>입력칸 ${t.form.fields.filter(f => !f.off).length}</summary><ul>${t.form.fields.map((f, k) => `<li><label><input type="checkbox" data-tfon="${k}" ${f.off ? "" : "checked"}><span>${esc(f.q)}${f.n && f.n !== f.q ? " — " + esc(f.n) : ""}</span><em>${esc(f.type === "head" ? { date: "일자", by: "점검자" }[f.role] || "입력" : f.type === "text" ? "입력" : (f.opts ? f.opts.map(o => o[1]) : ["○", "×", "N/A"]).join(" / "))}</em></label></li>`).join("")}</ul></details>`
        : `<label class="sl-tpl-items">점검 항목 (한 줄에 하나)<textarea data-k="items" rows="3">${esc(t.items.map(it => it.text).join("\n"))}</textarea></label>`}
    </div>`;
    const paintRows = () => { $("#sl-tpls").innerHTML = ts.map(row).join(""); wireRows(); };
    const pull = () => $$("#sl-tpls .sl-tpl").forEach(el => {
      const t = ts[Number(el.dataset.ti)];
      $$("[data-k]", el).forEach(f => {
        const k = f.dataset.k;
        if (k === "active") t.active = f.checked;
        else if (k === "rounds") t.rounds = Math.max(0, Math.round(Number(f.value) || 0));
        else if (k === "evidence") t.evidence = f.value.split(/[,\s·]+/).map(norm).filter(s => /^\d+(\.\d+)*$/.test(s));
        else if (k === "items") {
          const old = t.items || [];
          t.items = f.value.split(/\n/).map(norm).filter(Boolean).map(text => ({ id: (old.find(o => o.text === text) || {}).id || uid("i"), text }));
        } else t[k] = k === "name" || k === "by" || k === "target" ? norm(f.value) : f.value;
      });
      $$("[data-tfon]", el).forEach(c => { const f = t.form && t.form.fields[Number(c.dataset.tfon)]; if (f) { if (c.checked) delete f.off; else f.off = true; } });
    });
    const wireRows = () => {
      $$("[data-tdel]").forEach(b => b.onclick = () => { pull(); ts.splice(Number(b.dataset.tdel), 1); paintRows(); });
      $$("[data-tfbtn]").forEach(b => b.onclick = () => $(`[data-tform="${b.dataset.tfbtn}"]`).click());
      $$("[data-tfdel]").forEach(b => b.onclick = () => { pull(); delete ts[Number(b.dataset.tfdel)].form; paintRows(); });
      $$("[data-tform]").forEach(inp => inp.onchange = () => { const f = (inp.files || [])[0], t = ts[Number(inp.dataset.tform)]; if (f && t) putForm(t, f); });
    };
    /* 원본 등록 — 입력칸을 먼저 읽어 보고 쓸 수 있는 파일만 올린다 */
    const FORM_ERR = { old: "옛 형식입니다. 엑셀은 xlsx, 한글은 hwpx, 워드는 docx로 저장해 등록하세요.", kind: "엑셀(xlsx) · 한글(hwpx) · 워드(docx) 파일만 등록할 수 있습니다.", empty: "입력칸을 찾지 못했습니다." };
    const putForm = async (t, file) => {
      if (file.size > FILE_MAX) { toast("50MB를 넘습니다.", true); return; }
      let fields;
      try { fields = SemisForm.detect(await SemisForm.open(file.name, new Uint8Array(await file.arrayBuffer()))).fields; }
      catch (e) { toast(FORM_ERR[e && e.code] || "파일을 읽지 못했습니다.", true); return; }
      if (!window.SemisSync || !SemisSync.uploadFile) { toast("오프라인에서는 올릴 수 없습니다.", true); return; }
      try {
        const up = await SemisSync.uploadFile(file, FOLDER);
        if (!$("#sl-tpls")) return;
        pull(); t.form = { name: up.name || file.name, url: up.url, fields, at: todayISO(), by: me() }; paintRows();
      } catch (e) { toast("올리지 못했습니다: " + file.name, true); }
    };
    openModal(`<h3>점검 양식</h3>
      <div class="sl-tpls" id="sl-tpls"></div>
      <button type="button" class="btn btn-ghost btn-sm" id="sl-tadd">${icon("plus", 15)}<span>양식 추가</span></button>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="cancel">취소</button><button type="button" class="btn btn-primary" data-act="ok">저장</button></div>`, { wide: true });
    paintRows();
    $("#sl-tadd").onclick = () => { pull(); ts.push(fixT({ id: uid("t"), name: "", from: todayISO() }, ts.length)); paintRows(); };
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    $("#modal-box [data-act=ok]").onclick = () => {
      pull();
      const out = ts.filter(t => t.name);
      if (!out.length) { toast("양식을 하나 이상 두세요.", true); return; }
      out.forEach((t, i) => { t.order = i; if (t.kind === "flight") t.cycle = "event"; });
      const since0 = since();                              // 첫 저장: 이미 쌓인 기록의 첫날부터(없으면 오늘)
      const c = cfg();
      if (!isISO(c.since)) c.since = since0;
      c.templates = out.map(fixT).map(stripVis).concat(hidden.map((t, i) => Object.assign(t, { order: out.length + i })));
      SeMIS.save(); closeModal(); paint(); toast("저장했습니다.");
    };
  }

  function setState(o) {
    o = o || {};
    if (o.tab) tab = o.tab; if (o.q !== undefined) q = String(o.q || "");
    if (o.fTid !== undefined) fTid = String(o.fTid || ""); if (o.fMonth !== undefined) fMonth = String(o.fMonth || "");
    if (o.fNG !== undefined) fNG = !!o.fNG;
  }

  /* ── 표시 관리 (시스템관리자) ── */
  function visForm() {
    if (!SeMIS.isAdmin()) return;
    const vm = visMap(), shown = allTemplates().filter(t => t.active !== false);
    SeMIS.ui.visForm({
      title: TITLE,
      rows: shown.map(t => ({ id: t.id, name: t.name, sub: cycLabel(t), m: t.vis, msg: (vm[t.id] && vm[t.id].msg) || "" })),
      onSave(map) {
        const keep = {};
        Object.keys(vm).forEach(id => { if (!shown.some(t => t.id === id)) keep[id] = vm[id]; });   // 목록에 없는(사용 안 함) 양식 값은 그대로
        cfg().vis = Object.assign(keep, map);
        SeMIS.save(); SeMIS.renderView(); toast("저장했습니다.");
      }
    });
  }

  /* ── 하드카피 집계 — 종이 대장을 보고 주기마다 확인 · 이상 · 누락(편별 · 수시는 월별 건수) ── */
  function hcForm(tid, focusK) {
    const t = tplOf(tid);
    if (!t || t.vis === "hide" || t.active === false) return;
    const w = canW(), t0 = todayISO();
    const start = isISO(t.from) ? t.from : since();
    const marks = marksOf(t.id), cnt = cntOf(t.id);
    const rs = logs().filter(r => r.tid === t.id);
    const recBy = {};
    rs.forEach(r => { const k = periodOf(t, r.date); (recBy[k] = recBy[k] || []).push(r); });
    const recDone = (k) => doneIn(t, recBy[k] || []);
    const dis = w ? "" : " disabled";
    const segFor = (k) => `<span class="hc-seg" role="group" aria-label="${esc(periodLabel(t, k))}">${Object.keys(MARKS).map(v =>
      `<button type="button" data-hk="${esc(k)}" data-hv="${v}" aria-pressed="${marks[k] === v}"${dis}>${MARKS[v]}</button>`).join("")}</span>`;
    let ym = "", body = "";
    const ev = t.cycle === "event";
    const firstYM = start.slice(0, 7), curYM = t0.slice(0, 7);
    const ymAdd = (m, n) => { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1)); return d.getUTCFullYear() + "-" + p2(d.getUTCMonth() + 1); };
    if (t.cycle === "day") {
      ym = /^\d{4}-\d{2}/.test(focusK || "") ? String(focusK).slice(0, 7) : curYM;
      if (ym < firstYM) ym = firstYM; if (ym > curYM) ym = curYM;
    }
    const dayGrid = () => {
      const f = ym + "-01", last = periodEnd({ cycle: "month" }, ym);
      const lead = dow(f);
      let cells = WD.map((x, i) => `<span class="hc-wd${i === 0 ? " is-sun" : i === 6 ? " is-sat" : ""}">${x}</span>`).join("");
      for (let i = 0; i < lead; i++) cells += `<span class="hc-d is-pad"></span>`;
      for (let d = f; d <= last; d = addDays(d, 1)) {
        const n = Number(d.slice(8)), we = dow(d) === 0 || dow(d) === 6;
        if (d < start || d > t0 || (t.days === "weekday" && we)) { cells += `<span class="hc-d is-off">${n}</span>`; continue; }
        if (recDone(d)) { cells += `<span class="hc-d is-rec" title="전산 기록">${n}</span>`; continue; }
        const v = marks[d] || "";
        cells += `<button type="button" class="hc-d" data-hd="${d}" data-v="${v}" aria-label="${esc(periodLabel(t, d) + " " + (MARKS[v] || "미입력"))}"${dis}>${n}</button>`;
      }
      return `<div class="hc-nav"><button type="button" class="btn btn-ghost btn-sm" data-hm="-1" aria-label="이전 달"${ym <= firstYM ? " disabled" : ""}>${icon("chevl", 15)}</button>
          <b>${ym.slice(0, 4)}년 ${Number(ym.slice(5))}월</b>
          <button type="button" class="btn btn-ghost btn-sm" data-hm="1" aria-label="다음 달"${ym >= curYM ? " disabled" : ""}>${icon("chevron", 15)}</button>
          ${w ? `<span class="spacer"></span><button type="button" class="btn btn-ghost btn-sm" id="hc-fill">빈 날 모두 확인</button>` : ""}</div>
        <div class="hc-grid">${cells}</div>
        <div class="hc-lg"><span data-v="ok">확인</span><span data-v="ng">이상</span><span data-v="miss">누락</span><span data-v="rec">전산 기록</span></div>`;
    };
    if (t.cycle === "day") body = `<div id="hc-day">${dayGrid()}</div>`;
    else if (ev) {
      const ms = [];
      for (let m = curYM, g = 0; m >= firstYM && g < 24; m = ymAdd(m, -1), g++) ms.push(m);
      body = `<ol class="hc-rows">${ms.map(m => {
        const dn = rs.filter(r => r.date.slice(0, 7) === m).length;
        return `<li><span class="hc-l mono">${m.replace("-", ".")}</span>${dn ? `<span class="hc-rec">전산 ${dn}건</span>` : ""}
          <label class="hc-cnt"><input type="number" min="0" max="999" inputmode="numeric" data-hc-m="${m}" value="${esc(cnt[m] || "")}" aria-label="${esc(m)} 건수"${dis}><span>건</span></label></li>`;
      }).join("")}</ol>`;
    } else {
      const keys = periodsBack(t, t0, Math.max(4, (WINDOW[t.cycle] || 12))).filter(k => k >= periodOf(t, start)).reverse();
      body = keys.length ? `<ol class="hc-rows">${keys.map(k => `<li data-hrow="${esc(k)}"${k === focusK ? ' class="is-focus"' : ""}><span class="hc-l">${esc(periodLabel(t, k))}${k === periodOf(t, t0) ? ' <small>진행 중</small>' : ""}</span>
          ${recDone(k) ? `<span class="hc-rec">전산 기록</span>` : segFor(k)}</li>`).join("")}</ol>` : ui.empty("집계할 주기가 없습니다.");
    }
    openModal(`<h3>하드카피 집계 <small class="au-mh">${esc(t.name)} · ${esc(cycLabel(t))}</small></h3>
      ${body}
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="cancel">${w ? "취소" : "닫기"}</button>${w ? '<button type="button" class="btn btn-primary" data-act="ok">저장</button>' : ""}</div>`, { wide: t.cycle === "day" });
    const wireDay = () => {
      const box = $("#hc-day");
      if (!box) return;
      $$("[data-hd]", box).forEach(b => b.onclick = () => {
        const order = ["", "ok", "ng", "miss"];
        const v = order[(order.indexOf(marks[b.dataset.hd] || "") + 1) % order.length];
        if (v) marks[b.dataset.hd] = v; else delete marks[b.dataset.hd];
        b.dataset.v = v;
        b.setAttribute("aria-label", periodLabel(t, b.dataset.hd) + " " + (MARKS[v] || "미입력"));
      });
      $$("[data-hm]", box).forEach(b => b.onclick = () => { ym = ymAdd(ym, Number(b.dataset.hm)); box.innerHTML = dayGrid(); wireDay(); });
      const fill = $("#hc-fill", box);
      if (fill) fill.onclick = () => { $$("[data-hd]", box).forEach(b => { if (!marks[b.dataset.hd]) { marks[b.dataset.hd] = "ok"; b.dataset.v = "ok"; } }); };
    };
    wireDay();
    $$("#modal-box [data-hk]").forEach(b => b.onclick = () => {
      const k = b.dataset.hk;
      if (marks[k] === b.dataset.hv) delete marks[k]; else marks[k] = b.dataset.hv;
      $$(`#modal-box [data-hk="${k}"]`).forEach(o => o.setAttribute("aria-pressed", String(marks[k] === o.dataset.hv)));
    });
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    const okb = $("#modal-box [data-act=ok]");
    if (okb) okb.onclick = () => {
      const c2 = {};
      if (ev) {
        $$("#modal-box [data-hc-m]").forEach(i => { const n = Math.round(Number(i.value)); if (i.value !== "" && (!Number.isFinite(n) || n < 0 || n > 999)) return; if (n > 0) c2[i.dataset.hcM] = n; });
        Object.keys(cnt).forEach(m => { if (!$(`#modal-box [data-hc-m="${m}"]`)) c2[m] = cnt[m]; });   // 목록 밖(오래된) 달은 그대로
      }
      const arr = list();
      let it = arr.find(r => r && r.hc && r.tid === t.id);
      if (!it) { it = { id: HCID(t.id), tid: t.id, hc: true, marks: {}, cnt: {} }; arr.push(it); }
      if (ev) it.cnt = c2; else it.marks = Object.assign({}, marks);
      it.updatedAt = new Date().toISOString(); it.updatedBy = me();
      SeMIS.save(); closeModal(); paint(); toast("저장했습니다.");
    };
  }

  /* ── 일정관리 연동 — 기간 [from, to] 의 점검 일정(일정관리가 그릴 때 계산, 일정 데이터에 저장하지 않음) ──
     주 · 월 · 분기 · 연 양식 = 주기 마감일마다 한 건, 매일 양식 = 날마다 '매일 점검' 한 건(양식 묶음). 편별 · 수시는 넣지 않는다.
     완료 체크(chk · mark) = 그 주기의 하드카피 집계를 '확인'(ok)으로 남기거나 지운다 — 기록부 누락 · 대시보드 · 수검 증빙에 그대로 잡힌다.
     전산 기록으로 끝난 양식(rec)과 '이상'(ng)은 일정에서 바꾸지 않고(기록부 · 집계 창에서), 해제는 '확인'만 지운다. 시작 전 주기는 체크하지 않는다 */
  function chkOf(parts, st, today, w) {
    const free = parts.filter(p => !p.rec && p.mark !== "ng");
    const edit = !!w && st <= today && free.length > 0;
    return { parts, edit, on: edit && free.some(p => p.mark !== "ok"), off: edit && free.some(p => p.mark === "ok") };
  }
  function calParts(ik) {
    const all = logs(), s0 = since();
    const part = (t, k) => ({ tid: t.id, k, name: t.name, rec: doneIn(t, all.filter(r => r.tid === t.id && periodOf(t, r.date) === k)), mark: marksOf(t.id)[k] || "" });
    const m = /^sld:(\d{4}-\d{2}-\d{2})$/.exec(String(ik || ""));
    if (m && fromUTC(utc(m[1])) === m[1]) {
      const d = m[1];
      const ts = templates().filter(t => t.cycle === "day" && d >= (isISO(t.from) ? t.from : s0) && !(t.days === "weekday" && (dow(d) === 0 || dow(d) === 6)));
      return ts.length ? { st: d, parts: ts.map(t => part(t, d)) } : null;
    }
    const p = /^sl:([^:]+):(.+)$/.exec(String(ik || ""));
    const t = p && templates().find(x => x.id === p[1]);
    if (!t || t.cycle === "day" || t.cycle === "event") return null;
    const k = p[2], st = periodStart(t, k);
    if (!isISO(st) || fromUTC(utc(st)) !== st || periodOf(t, st) !== k || k < periodOf(t, isISO(t.from) ? t.from : s0)) return null;
    return { st, parts: [part(t, k)] };
  }
  /* want = true | false(모든 양식) 또는 { 양식id: true|false }(고른 양식만). 바뀐 칸 수를 돌려준다 */
  function calMark(ik, want) {
    const P = calParts(ik);
    if (!P || !canW() || P.st > todayISO()) return 0;
    const arr = list(), at = new Date().toISOString(), by = me();
    let n = 0;
    P.parts.forEach(p => {
      if (p.rec || p.mark === "ng") return;
      const v = typeof want === "boolean" ? want
        : want && typeof want === "object" && Object.prototype.hasOwnProperty.call(want, p.tid) ? !!want[p.tid] : null;
      if (v === null || (v ? p.mark === "ok" : p.mark !== "ok")) return;
      let it = arr.find(r => r && r.hc && r.tid === p.tid);
      if (!it) { it = { id: HCID(p.tid), tid: p.tid, hc: true, marks: {}, cnt: {} }; arr.push(it); }
      if (!it.marks || typeof it.marks !== "object" || Array.isArray(it.marks)) it.marks = {};
      if (v) it.marks[p.k] = "ok"; else delete it.marks[p.k];
      it.updatedAt = at; it.updatedBy = by;
      n++;
    });
    if (n) SeMIS.save();
    return n;
  }
  function calItems(from, to, today) {
    today = today || todayISO();
    const out = [];
    if (!isISO(from) || !isISO(to) || from > to) return out;
    const ts = templates(), all = logs(), s0 = since(), w = canW();
    const mark = (ik) => (want) => calMark(ik, want);
    const navTo = (st) => () => { setState(st); if (routeNow() === MOD) SeMIS.renderView(); else SeMIS.navigate(MOD); };
    const dash = { lb: "점검 · 교육 대시보드", ico: "grid", run: () => SeMIS.navigate("aud-dash") };
    ts.forEach(t => {
      if (t.cycle === "day" || t.cycle === "event") return;
      const first = periodOf(t, isISO(t.from) ? t.from : s0);
      const rs = all.filter(r => r.tid === t.id), hm = marksOf(t.id);
      let k = periodOf(t, from);
      for (let guard = 0; guard < 400; guard++) {
        const end = periodEnd(t, k), st = periodStart(t, k);
        if (end > to) break;
        if (k >= first) {
          const g = rs.filter(r => periodOf(t, r.date) === k);
          const done = doneIn(t, g) || markDone(hm[k]);
          let go;
          if (!w) go = { lb: TITLE, ico: "clipboard", run: navTo({ tab: "status" }) };
          else if (t.vis === "dim") go = { lb: "하드카피 집계", ico: "clipboard", run: () => hcForm(t.id, k) };
          else if (st > today) go = { lb: TITLE, ico: "clipboard", run: navTo({ tab: "today" }) };
          else if (!done && end >= today) go = { lb: "점검표", ico: "clipboard", run: () => recordForm(t.id, "") };
          else go = { lb: "점검표", ico: "clipboard", run: () => openCell(t.id + "|" + k) };
          const ik = "sl:" + t.id + ":" + k;
          out.push({ ik, start: end, end, title: "[점검] " + t.name, done, late: !done && end < today, color: "red",
            sub: [periodLabel(t, k), whoText(t), t.vis === "dim" ? t.dimMsg : "", g.some(isNG) || hm[k] === "ng" ? "이상 있음" : ""].filter(Boolean).join(" · "),
            chk: chkOf([{ tid: t.id, k, name: t.name, rec: doneIn(t, g), mark: hm[k] || "" }], st, today, w), mark: mark(ik),
            go: [go, dash] });
        }
        k = periodOf(t, addDays(end, 1));
      }
    });
    const days = ts.filter(t => t.cycle === "day").map(t => {
      const by = {};
      all.forEach(r => { if (r.tid === t.id) (by[r.date] = by[r.date] || []).push(r); });
      return { t, first: isISO(t.from) ? t.from : s0, by, hm: marksOf(t.id) };
    });
    if (days.length) for (let d = from, g = 0; d <= to && g < 400; d = addDays(d, 1), g++) {
      const app = days.filter(m => d >= m.first && !(m.t.days === "weekday" && (dow(d) === 0 || dow(d) === 6)));
      if (!app.length) continue;
      const st = app.map(m => { const rec = doneIn(m.t, m.by[d] || []), mk = m.hm[d] || ""; return { t: m.t, rec, mark: mk, done: rec || markDone(mk) }; });
      const n = st.filter(x => x.done).length, N = st.length, past = d <= today;
      out.push({ ik: "sld:" + d, start: d, end: d, title: "[점검] 매일 점검" + (past && n < N ? " " + n + "/" + N : ""), done: past && n === N, late: d < today && n < N, soft: !past, color: "red",
        sub: st.map(x => x.t.name + (past ? (x.done ? " 완료" : " 미기록") : "")).join(" · "),
        chk: chkOf(st.map(x => ({ tid: x.t.id, k: d, name: x.t.name, rec: x.rec, mark: x.mark })), d, today, w), mark: mark("sld:" + d),
        go: [{ lb: d < today ? "기록 현황" : TITLE, ico: "clipboard", run: navTo({ tab: d < today ? "status" : "today" }) }, dash] });
    }
    return out;
  }

  /* ── 렌더 ── */
  function bodyHTML() { return tab === "status" ? statusHTML() : tab === "list" ? listHTML() : tab === "docs" ? docsHTML() : todayHTML(); }
  function wire(box) {
    const qi = $("#sl-q", box);
    if (qi) qi.oninput = () => {
      const v = ui.searchValue(qi.value);
      if (v === q) return;
      q = v;
      const b = document.getElementById("sl-lbody");
      if (b) { b.innerHTML = listBodyHTML(); wire(b); } else paint();
    };
    const ft = $("#sl-ftid", box); if (ft) ft.onchange = () => { fTid = ft.value; paint(); };
    const fm = $("#sl-fmon", box); if (fm) fm.onchange = () => { fMonth = fm.value; paint(); };
    const fn = $("#sl-fng", box); if (fn) fn.onclick = () => { fNG = !fNG; paint(); };
    $$("[data-sl-new]", box).forEach(b => b.onclick = () => recordForm(b.dataset.slNew, ""));
    $$("[data-sl-round]", box).forEach(b => b.onclick = () => quickRound(b.dataset.slRound));
    $$("[data-sl-cell]", box).forEach(b => b.onclick = () => openCell(b.dataset.slCell));
    $$("[data-sl-late]", box).forEach(b => b.onclick = () => openCell(b.dataset.slLate));
    $$("[data-sl-hc]", box).forEach(b => b.onclick = () => hcForm(b.dataset.slHc));
    if (window.SemisHaz) SemisHaz.fill(box);
    if (window.SemisDocs && tab === "docs") SemisDocs.wire(box, paint);
    $$("tr[data-slid]", box).forEach(tr => {
      const open = (ev) => { if (ev && ev.target.closest("a")) return; if (canW()) recordForm("", tr.dataset.slid); else viewRecord(tr.dataset.slid); };
      tr.onclick = open;
      tr.onkeydown = (ev) => { if (ev.key === "Enter") { ev.preventDefault(); open(); } };
    });
  }
  function viewRecord(id) {
    const r = logs().find(x => x.id === id);
    if (!r) return;
    const t = tplOf(r.tid);
    openModal(`<h3>${esc(t ? t.name : "기록")} <small class="au-mh">${esc(dot(r.date))} ${esc(r.time || "")}</small></h3>
      <dl class="eqd-grid"><div><dt>점검자</dt><dd>${esc(r.by || "-")}</dd></div><div><dt>결과</dt><dd>${isNG(r) ? "이상" : "적합"}</dd></div></dl>
      ${checksOf(r).length ? `<ol class="sl-checks is-view">${checksOf(r).map(c => `<li><span class="sl-ct">${esc(c.t)}</span>${ui.chip({ ok: "적합", ng: "이상", na: "해당 없음" }[c.v] || "-", c.v === "ng" ? "amber" : c.v === "ok" ? "green" : "gray")}</li>`).join("")}</ol>` : ""}
      ${roundsOf(r).length ? `<p>순찰 ${roundsOf(r).map(x => esc(x.t + (x.by ? " " + x.by : ""))).join(", ")}</p>` : ""}
      ${fillOf(r).length ? `<dl class="sl-fill">${fillOf(r).map(o => `<div><dt>${esc(o.n || o.q)}</dt><dd>${esc(o.x)}</dd></div>`).join("")}</dl>` : ""}
      ${r.action ? `<p>조치: ${esc(r.action)}</p>` : ""}${r.note ? `<p>${esc(r.note)}</p>` : ""}
      ${filesOf(r.files).length ? `<div class="au-files">${fileChips(r.files)}</div>` : ""}
      <div class="modal-actions">${byForm(r) && formOf(t) ? `<button type="button" class="btn btn-ghost" data-act="file">${icon("download", 15)}<span>${esc(fileLabel(formOf(t)))}</span></button>` : ""}
        <button type="button" class="btn btn-ghost" data-act="print">${icon("print", 15)}<span>인쇄 · PDF</span></button><span class="spacer" style="flex:1"></span>
        <button type="button" class="btn btn-primary" data-act="cancel">닫기</button></div>`, { wide: true });
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    $$("#modal-box [data-act=file], #modal-box [data-act=print]").forEach(b => b.onclick = () => exportRecord(r.id, b.dataset.act));
  }
  function paint() {
    const box = document.getElementById("sl-body");
    if (!box) { if (routeNow() === MOD || routeNow() === "aud-dash" || routeNow() === "schedule") SeMIS.renderView(); return; }   // 대시보드 · 일정관리에서 기록한 뒤
    box.innerHTML = bodyHTML();
    wire(box);
    if (SeMIS.renderNav) try { SeMIS.renderNav(); } catch (e) { /* 메뉴 배지만 영향 */ }
  }
  function render(root) {
    const act = [
      SeMIS.isAdmin() ? `<button type="button" class="btn btn-ghost btn-sm ph-rare" id="sl-vis" title="표시 · 흐리게 · 숨김">${icon("eye", 16)}<span>점검 표시 관리</span></button>` : "",
      SeMIS.isAdmin() ? `<button type="button" class="btn btn-ghost btn-sm ph-rare" id="sl-tpl">${icon("sliders", 16)}<span>점검 양식</span></button>` : "",
      canW() ? `<button type="button" class="btn btn-primary btn-sm" id="sl-add">${icon("plus", 16)}<span>기록</span></button>` : ""
    ].join("");
    root.innerHTML = ui.head({ title: TITLE, meta: "일일 · 정기 · 불시 점검 · 순찰 · 편별 점검", actions: act })
      + `<div class="eq-tabs" role="tablist" aria-label="보안 기록부 화면">${TABS.map(([id, lb]) =>
        `<button type="button" role="tab" class="eq-tab" data-sltab="${id}" aria-selected="${tab === id}">${esc(lb)}</button>`).join("")}</div>`
      + `<div id="sl-body">${bodyHTML()}</div>`;
    $$("[data-sltab]", root).forEach(b => b.onclick = () => { tab = b.dataset.sltab; SeMIS.renderView(); });
    const tb = $("#sl-tpl", root); if (tb) tb.onclick = templatesForm;
    const vb = $("#sl-vis", root); if (vb) vb.onclick = visForm;
    const ab = $("#sl-add", root); if (ab) ab.onclick = () => pickTemplate();
    wire(root);
  }
  /* 머리말 '기록' — 양식 고르기 */
  function pickTemplate() {
    const ts = templates().filter(t => t.vis !== "dim");
    if (!ts.length) { toast("사용 중인 점검 양식이 없습니다.", true); return; }
    openModal(`<h3>기록할 양식</h3><div class="sl-pick">${ts.map(t => `<button type="button" class="sl-pbtn" data-pick="${esc(t.id)}"><b>${esc(t.name)}</b><span>${esc([whoText(t), cycLabel(t)].filter(Boolean).join(" · "))}</span></button>`).join("")}</div>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="cancel">닫기</button></div>`);
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    $$("[data-pick]").forEach(b => b.onclick = () => { const t = tplOf(b.dataset.pick); if (t && t.kind === "patrol") quickRound(t.id); else recordForm(b.dataset.pick, ""); });
  }

  SeMIS.registerModule(MOD, {
    title: TITLE,
    navBadge() { const n = templates().filter(t => { const s = status(t); return !s.event && s.missing.length; }).length; return n || ""; },
    render
  });

  if (window.SemisSearch) SemisSearch.register({
    id: MOD, group: TITLE, ico: "clipboard", module: MOD,
    items: () => logs().slice(-300).map(r => { const t = tplOf(r.tid); return {
      title: (t ? t.name : "기록") + " " + dot(r.date), sub: [r.by, r.flight && r.flight.no, isNG(r) ? "이상" : ""].filter(Boolean).join(" · "),
      text: [t && t.name, r.by, r.note, r.action, r.flight && r.flight.no], route: MOD, pick: () => { tab = "list"; q = ""; fTid = r.tid; fMonth = r.date.slice(0, 7); fNG = false; }, focus: SeMIS.seekSel("data-slid", r.id) }; })
  });

  window.SemisSeclog = {
    DEF_TEMPLATES, templates, tplOf, status, evidence, periodOf, periodsBack, periodLabel, missCount, isNG,
    GRPS, DEF_META, whoText, cycLabel, periodEnd, nextDue, calEvents,
    recordForm, exportRecord, quickRound, templatesForm, openCell,
    allTemplates, visOf, marksOf, cntOf, hcForm, visForm, VIS_MSG, calItems, calParts, calMark, logs, hcNgIn,
    setToday(t, hm) { fixedToday = isISO(t) ? t : ""; fixedNow = isHM(hm) ? hm : ""; },
    getState() { return { tab, q, fTid, fMonth, fNG }; },
    setState
  };
})();
