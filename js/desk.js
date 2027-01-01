/* 접수 카운터(옛 이름 메인 데스크, 주소 #/desk · 모듈 id desk 그대로) — 업무 문서를 올리면 AI 가 읽고 저장할 곳을 제안한다. 확인 · 고치기 후 '이대로 저장'하면 각 화면 자료에 들어간다.
   화면은 공통 패널(지원 카드 · 상단바 · 시작 바 · 모바일 탭 · 어디서나 끌어다 놓기 · #/desk): 안전보안파트 [올리기 · 확인] [올린 문서 기록(A4 인쇄)] / 직원 [올리기] [내가 올린 문서].
   교육 이수증 → 이수 기록 + 다음 이수 기간 일정 / 공문 · 회의 · 행사 → 일정 / 전파 통보 → 교육 전파 · 서명의 준비 중 교육(또는 종이 회람 기록) / 점검 결과 → 수검 지적사항 /
   보안 처리 보고서 → 보안 처리 대장 / 기록부 · 대장 스캔 → 하드카피 집계 + 문서함 / 그 밖 → 문서함.
   연락처 · 명단(엑셀 · CSV · 한글 · 워드 표)은 AI 없이 표를 읽어 업무 연락처 · 인원 관리와 대조한다(SemisContactIn) — 새로 · 빈 칸 채움만이면 바로 저장(되돌리기),
   바뀜 · 파일에 없음이 있거나 직원 접수 · AI 판독(PDF · 사진)이면 확인 뒤 저장.
   그 밖의 표 파일(미주행 재보안검색 실적 · 위기대응 조직표) · 비상연락망 보고 체계도 PDF · 그 원본 PPT 도 AI 없이 각 화면 판독기(window.SemisImporters)로 읽어
   확인 카드로 — 저장 · 되돌리기는 아르고 file_import 와 같은 규칙(판독기가 아니라고 하면 아래 AI 판독으로).
   DATA.desk = { cfg{ areas{ security, safety, industrial, dg } — 분야별 일정 담당(이름은 공용 DB 에만) },
     log[{ id, at, by, inbox?(직원 접수 id), file{ name, size, url, type }, status(reading|wait|done|kept), err, type, title, summary, ai(대기 중 판독 결과),
           acts[{ k, label, route }], doneAt, doneBy }] }
   권한: 열람 · 편집 hq(3). 원본은 비공개 버킷 desk/(hq), 저장할 때 대상 화면 폴더로 복사한다(Edge Function op copy).
   직원(user · manager): 원본은 desk-in/(올리기 1 · 열람 3) + 비공개 접수함(RPC semis_logi_desk_*). 자기 접수 · 처리 상태만 보고,
   안전보안파트 화면이 접수함을 가져와 판독 · 확인 · 저장한다(tools/sql/semis-logi-desk-inbox.sql). */
"use strict";

(() => {
  const { $, $$, esc, toast, openModal, closeModal, confirmModal, ui, icon } = SeMIS;
  const D = () => SeMIS.data;
  const MOD = "desk", KEY = "desk", TITLE = "접수 카운터", FOLDER = "desk", FOLDER_IN = "desk-in";
  const SUB = "문서 올리기 — 파일을 올리면 알아서 정리";
  const FILE_MAX = 50 * 1024 * 1024, LOG_MAX = 500, STALE_MS = 10 * 60 * 1000;
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const isISO = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
  const isHM = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s || ""));
  const norm = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  const str = (v, n) => (typeof v === "string" || typeof v === "number" ? norm(v).slice(0, n || 200) : "");
  const nosp = (s) => String(s || "").replace(/\s+/g, "");
  const p2 = (n) => String(n).padStart(2, "0");
  const toISO = (d) => d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
  let fixedToday = "";
  const todayISO = () => fixedToday || toISO(new Date());
  const addDays = (iso, n) => { const t = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) + n * 864e5); return t.getUTCFullYear() + "-" + p2(t.getUTCMonth() + 1) + "-" + p2(t.getUTCDate()); };
  const dot = (s) => (isISO(s) ? s.replace(/-/g, ".") : String(s || ""));
  const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const me = () => { const u = SeMIS.user; return u ? u.name || u.id || "" : ""; };
  const canW = () => !!SeMIS.user && SeMIS.user.role !== "vendor" && SeMIS.roleRank() >= 3;
  const canUse = () => { const u = SeMIS.user; return !!u && u.role !== "vendor" && u.role !== "signer" && SeMIS.roleRank() >= 1; };
  const num = (v) => { const n = Number(v); return v === "" || v == null || !isFinite(n) ? null : n; };
  const fmtSize = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + "MB" : Math.max(1, Math.round((n || 0) / 1024)) + "KB");
  /* 붙여넣은 캡처 이름(capName) — 사진 줄이기(SemisDocRead.prep)가 .jpg 로 바꿀 수 있다 */
  const CAP_RE = /^화면캡처_\d{8}_\d{6}(?:_\d+)?\.(?:png|jpe?g|webp|gif)$/i;
  const isCap = (name) => CAP_RE.test(String(name || ""));

  const TYPES = {
    cert: ["교육 이수증", "green"], notice: ["공문 · 회의 · 행사", "blue"], dissem: ["전파 통보", "amber"], audit: ["점검 결과", "red"],
    special: ["보안 처리 보고서", "blue"], hardcopy: ["기록부 · 대장 스캔", "gray"], contact: ["연락처 · 명단", "blue"], import: ["파일 반영", "blue"], other: ["기타 문서", "gray"]
  };
  const AREAS = [["security", "보안"], ["safety", "안전"], ["industrial", "산업안전"], ["dg", "위험물"]];
  /* 일정 색 — 회의 파랑 · 교육 초록 · 점검 · 심사 빨강 · 규정 · 절차 갈색 · 견학 · 참고 회색(일정관리 운영 기준) */
  const CATS = { meeting: ["회의", "blue", ["1d"]], training: ["교육", "green", ["1w", "1d"]], inspection: ["점검 · 심사", "red", ["1w", "1d"]],
    regulation: ["규정 · 절차", "brown", ["1w"]], deadline: ["기한", "red", ["1w", "1d"]], event: ["행사 · 견학", "gray", ["1d"]], other: ["기타", "gray", ["1d"]] };
  const KINDS = {
    cert: { label: "교육 이수 기록", save: "교육 기록에 저장", folder: "training", route: "training" },
    event: { label: "일정", save: "일정에 저장", folder: "schedules", route: "schedule" },
    dissem: { label: "종이 회람 기록", save: "교육 전파 현황에 저장", folder: "dissem", route: "dissem" },
    audit: { label: "수검 · 지적사항", save: "수검 기록에 저장", folder: "audits", route: "audit" },
    case: { label: "보안 처리 대장", save: "보안 처리 대장에 저장", folder: "cases", route: "sec-cases" },
    hc: { label: "기록부 하드카피 확인", save: "하드카피 집계에 저장", folder: "", route: "inspection" },
    shelf: { label: "문서함", save: "문서함에 저장", folder: "docs", route: "" },
    task: { label: "할 일", save: "Task 관리에 할 일로 저장", folder: "tasks", route: "tasks" },
    cx: { label: "연락처 · 명단", save: "연락처에 저장", folder: "", route: "phonebook" },
    imp: { label: "파일 반영", save: "반영", folder: "", route: "" },
    sp: { label: "특별보안검색", save: "특별보안검색", folder: "", route: "sp-book" }
  };
  const ST = { reading: ["내용 확인 중", "amber"], wait: ["확인 대기", "blue"], done: ["저장됨", "green"], kept: ["보관", "gray"] };
  const FTYPES = { car: "시정조치", rec: "개선권고", onsite: "현장시정", obs: "관찰사항" };
  const BODIES = { gov: "국토부 · 지방항공청", foreign: "해외 당국 · 화주", internal: "사내 심사" };
  const ROOM = (place) => /회의실/.test(place) && /화물\s*터미널/.test(place);

  /* ── 자료 ── */
  function V() {
    let v = D()[KEY];
    if (!isObj(v)) v = D()[KEY] = { cfg: {}, log: [] };
    if (!isObj(v.cfg)) v.cfg = {};
    if (!Array.isArray(v.log)) v.log = [];
    return v;
  }
  const logs = () => V().log.filter(x => x && x.id);
  const findLog = (id) => logs().find(x => x.id === id) || null;
  const areaNames = (a) => { const m = isObj(V().cfg.areas) ? V().cfg.areas : {}; return norm(m[a] || ""); };
  const TRD = () => { const t = D().training; return isObj(t) ? t : { courses: [], people: [], records: [], sessions: [] }; };
  const people = () => (Array.isArray(TRD().people) ? TRD().people : []).filter(p => p && p.id);
  const activeP = () => people().filter(p => !(isISO(p.left) && p.left <= todayISO()));
  const courses = () => (window.SemisTraining ? SemisTraining.courses() : []).filter(c => c && !c.vendor);
  const courseOf = (id) => courses().find(c => c.id === id) || null;
  const audits = () => (Array.isArray(D().audits) ? D().audits : []).filter(a => a && a.id && !a.cancelled)
    .sort((a, b) => String(b.start || "").localeCompare(String(a.start || "")));
  const auditTitle = (a) => (window.SemisAudit ? SemisAudit.auditTitle(a) : norm([a.org, a.kind].join(" ")));
  const templates = () => (window.SemisSeclog ? SemisSeclog.templates() : []);
  const tplOf = (id) => templates().find(t => t.id === id) || null;
  const caseTypes = () => (window.SemisCases ? SemisCases.TYPES : []);
  const dissemKinds = () => (window.SemisDissem ? SemisDissem.KINDS : ["기타"]);
  /* 전파 통보를 둘 곳 — 기본은 교육 전파 · 서명의 준비 중 교육(교육을 지우면 전파 현황에서도 빠짐). 종이로 돌린 것만 전파 현황에 따로 기록 */
  const LN = () => (window.SemisLearn && SemisLearn.addDraft ? window.SemisLearn : null);
  const learnOk = () => { const m = LN() && SeMIS.menuForModule("learn"); return !!m && !m.hidden && SeMIS.canSee(m); };
  const toLearn = (a) => a.k === "dissem" && a.to === "learn" && !!LN();
  const learnKind = (s) => (/위험물|\bDGR?\b|DGR/i.test(s) ? "위험물" : /안전/.test(s) && !/보안/.test(s) ? "안전" : "보안");
  function shelfMods() {
    if (!window.SemisDocs) return [];
    const seen = {};
    return (D().menus || []).filter(m => m && m.type === "module" && SemisDocs.groupsOf(m.module).length && SeMIS.canSee(m))
      .filter(m => (seen[m.module] ? false : (seen[m.module] = true)))
      .map(m => ({ mod: m.module, label: m.label, groups: SemisDocs.groupsOf(m.module) }));
  }
  const shelfOk = (mod, grp) => shelfMods().some(m => m.mod === mod && m.groups.some(g => g.id === grp));
  /* 문서함 줄의 이전 판 수 — 저장한 뒤 지울지 묻는다(SemisDocs.askOld) */
  const olderOf = (a, e) => (window.SemisDocs && SemisDocs.olderOf
    ? SemisDocs.olderOf({ mod: a.mod, title: norm(a.title), date: isISO(a.date) ? a.date : "", files: e && e.file ? [{ name: e.file.name }] : [] }).length : 0);
  const pathOf = (url) => { const pre = window.SemisSync ? SemisSync.PUBLIC_PREFIX : ""; const u = String(url || ""); return pre && u.indexOf(pre) === 0 ? decodeURIComponent(u.slice(pre.length)) : ""; };

  /* AI 에 보내는 목록 — 이름 · 연락처는 넣지 않는다 */
  function catalog() {
    const shelves = [];
    shelfMods().forEach(m => m.groups.forEach(g => shelves.push({ mod: m.mod, grp: g.id, label: m.label + " › " + g.label })));
    return {
      today: todayISO(),
      courses: courses().map(c => ({ id: c.id, name: c.name, kind: c.kind })),
      audits: audits().slice(0, 40).map(a => ({ id: a.id, title: auditTitle(a), start: a.start || "" })),
      templates: templates().map(t => ({ id: t.id, name: t.name, cycle: t.cycle })),
      caseTypes: caseTypes().map(t => ({ id: t.id, label: t.label })),
      shelves, dissemKinds: dissemKinds()
    };
  }

  /* 판독 결과 정리 — 형식 · 목록 밖 값은 비운다 */
  function clean(o) {
    o = isObj(o) ? o : {};
    const d = (v) => (isISO(v) ? v : ""), hm = (v) => (isHM(v) ? v : "");
    const arr = (v, n) => (Array.isArray(v) ? v.filter(isObj).slice(0, n) : []);
    const ids = (xs) => xs.map(x => x.id);
    const cIds = ids(courses()), aIds = ids(audits()), tIds = ids(templates()), kIds = ids(caseTypes());
    const out = {
      type: o.type === "contacts" ? "contact" : TYPES[o.type] ? o.type : "other", title: str(o.title, 120), summary: str(o.summary, 600), date: d(o.date), org: str(o.org, 60),
      conf: Math.max(0, Math.min(1, Number(o.conf) || 0)),
      certs: arr(o.certs, 60).map(c => {
        const h = Number(c.hours);
        return { name: str(c.name, 30), emp: str(c.emp, 20).replace(/\s+/g, "").toUpperCase(), cid: cIds.indexOf(c.cid) >= 0 ? c.cid : "",
          course: str(c.course, 80), date: d(c.date), expire: d(c.expire), org: str(c.org, 60), certNo: str(c.certNo, 40),
          hours: isFinite(h) && h > 0 && h < 1000 ? h : null };
      }),
      events: arr(o.events, 20).map(e => ({ title: str(e.title, 120), start: d(e.start), end: d(e.end), time: hm(e.time), timeEnd: hm(e.timeEnd),
        place: str(e.place, 80), cat: CATS[e.cat] ? e.cat : "other", area: AREAS.some(a => a[0] === e.area) ? e.area : "", memo: str(e.memo, 200) })).filter(e => e.title && e.start),
      contacts: arr(o.contacts, 600).map(c => ({ unit: str(c.unit, 80), name: str(c.name, 30), rank: str(c.rank, 30), role: str(c.role, 30), email: str(c.email, 120),
        ext: str(c.ext, 30), office: str(c.office, 40), mobile: str(c.mobile, 30), emp: str(c.emp, 20), note: str(c.note, 80) })).filter(c => c.name || c.email || c.office || c.ext || c.mobile),
      dissem: null, audit: null, case: null, hardcopy: null, shelf: null
    };
    if (isObj(o.dissem) && str(o.dissem.title)) out.dissem = { kind: dissemKinds().indexOf(o.dissem.kind) >= 0 ? o.dissem.kind : "", title: str(o.dissem.title, 160), due: d(o.dissem.due) };
    if (isObj(o.audit)) {
      const a = o.audit;
      out.audit = { auditId: aIds.indexOf(a.auditId) >= 0 ? a.auditId : "", body: BODIES[a.body] ? a.body : "gov", org: str(a.org, 60), kind: str(a.kind, 60),
        start: d(a.start), end: d(a.end),
        findings: arr(a.findings, 60).map(f => ({ type: FTYPES[f.type] ? f.type : "obs", ref: str(f.ref, 60), text: str(f.text, 500), due: d(f.due) })).filter(f => f.text) };
    }
    if (isObj(o.case)) {
      const c = o.case, x = { type: kIds.indexOf(c.type) >= 0 ? c.type : "", date: d(c.date) };
      ["ref", "flight", "pcs", "uld", "agent", "shipper", "region", "by", "result", "note"].forEach(k => { x[k] = str(c[k], 120); });
      x.start = hm(c.start); x.end = hm(c.end); x.dep = hm(c.dep); x.arr = hm(c.arr);
      /* 특별보안검색 묶음(활동보고서 · 검색 결과 · 수출신고필증) 중 첨부에 든 것 — 판독이 답하지 않으면 null(사람이 확인) */
      const dk = isObj(c.docs) ? c.docs : null;
      x.docs = dk ? { rpt: dk.report === true || dk.rpt === true, res: dk.result === true || dk.res === true, exp: dk.export === true || dk.exp === true } : null;
      out.case = x;
    }
    if (isObj(o.hardcopy)) {
      const h = o.hardcopy, n = Math.round(Number(h.count));
      out.hardcopy = { tid: tIds.indexOf(h.tid) >= 0 ? h.tid : "", date: d(h.date), result: h.result === "ng" ? "ng" : "ok", count: n > 0 && n < 1000 ? n : null, note: str(h.note, 200) };
    }
    if (isObj(o.shelf)) {
      const s = o.shelf;
      out.shelf = shelfOk(s.mod, s.grp) ? { mod: s.mod, grp: s.grp, title: str(s.title, 120), date: d(s.date) } : null;
    }
    return out;
  }

  /* ── 반영안 ── */
  /* 이수증 이름이 영문(SANGIL CHOI)이면 한글 명단과 맞지 않는다 — 판독 이름 · 파일 이름 안에 명단 이름이 낱말로(앞뒤가 글자가 아님) 든 사람이
     한 명뿐일 때만 그 사람. '이수' 같은 이름이 '이수증'에 걸리지 않게 앞뒤 글자를 본다 */
  const LETTER = "A-Za-z\u00C0-\u024F\uAC00-\uD7A3";
  function nameIn(hints, ps) {
    const ids = [];
    ps.forEach(p => {
      const nm = norm(p.name);
      if (nosp(nm).length < 2) return;
      const re = new RegExp("(^|[^" + LETTER + "])" + nm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s*") + "(?![" + LETTER + "])", "i");
      if (hints.some(h => re.test(h)) && ids.indexOf(p.id) < 0) ids.push(p.id);
    });
    return ids.length === 1 ? ids[0] : "";
  }
  function matchPerson(name, emp, fileName) {
    const ps = activeP();
    if (emp) { const e = ps.find(p => nosp(p.emp).toUpperCase() === emp); if (e) return e.id; }
    const n = nosp(name);
    const hit = n ? ps.find(p => nosp(p.name) === n) : null;
    if (hit) return hit.id;
    return nameIn([norm(name), norm(fileName)].filter(Boolean), ps) || "_new";
  }
  const dupRec = (pid, cid, date) => (TRD().records || []).some(r => r && r.pid === pid && r.cid === cid && r.date === date);
  let seq = 0;
  const aid = () => "a" + (++seq);
  function certAct(c, on, fileName) {
    const pid = matchPerson(c.name, c.emp, fileName);
    const cr = courseOf(c.cid);
    const a = { id: aid(), k: "cert", on, name: c.name, emp: c.emp, pid, cid: c.cid, date: c.date, expire: c.expire, hours: c.hours == null ? "" : String(c.hours),
      org: c.org, certNo: c.certNo, course: c.course, sched: !!(cr && Number(cr.cycle) > 0) };
    if (pid !== "_new" && dupRec(pid, a.cid, a.date)) a.on = false;
    return a;
  }
  function eventAct(e, on, src) {
    return { id: aid(), k: "event", on, title: e.title, start: e.start, end: e.end, time: e.time, timeEnd: e.timeEnd, place: e.place, cat: e.cat,
      area: e.area, assignee: areaNames(e.area), room: ROOM(e.place), memo: e.memo, file: src !== false };
  }
  /* 할 일은 Task 관리를 쓸 수 있는 화면에서만 제안한다(서버 권한표 tasks 3/3 과 같은 조건).
     메뉴를 숨기면(되돌리기 — 설계 §13) 할 일 줄을 만들지 않고 기한 일정 줄을 예전처럼 켠다 */
  const tasksOk = () => !!(window.SemisTasks && SemisTasks.canUse() && goOk("tasks"));
  function taskAct(f, on) {
    return Object.assign({ id: aid(), k: "task", on, t: "", due: "", time: "", place: "", who: "", teams: "", memo: "", file: true }, f);
  }
  /* 민감보안정보 K 연결(서항청 보안점검 · TSA 평가 · 분기 점검 · Self Audit — Mark 결정 3 · 9)의 분류를 제안하면 SSI 칸을 켜 둔다. 그 밖은 꺼짐 */
  const SSI_AT = ["audit/gov", "audit/foreign", "inspection/quarterly"];
  function shelfAct(s, on, ai) {
    s = s || {};
    return { id: aid(), k: "shelf", on, mod: s.mod || "", grp: s.grp || "", title: s.title || (ai && ai.title) || "", date: s.date || (ai && ai.date) || todayISO(),
      org: (ai && ai.org) || "", ssi: SSI_AT.indexOf(s.mod + "/" + s.grp) >= 0 };
  }
  /* 점검표 · 체크리스트(빈 양식)는 수검 · 점검 활동에 쓰는 문서 — 판독이 서가 위치를 못 고르면 제목 · 파일명의 분명한 말로만 고른다(Mark 결정 8 · 11-12, 먼저 맞는 것):
     AEO · 수출입 안전관리 → 수검 aeo · TSA · EU(ACC3) · 해외 당국(자체 점검 아님) → foreign ·
     자체 보안 점검(자체 … 보안 · 보안 … 자체 · Self Audit · TSA · ACC3 자체 점검 — 맨 EU 는 아님 · 자체보안계획은 자체 점검 아님 · 부서 이름 '안전보안파트'의 보안은 보안 말이 아님)
     → 보안 기록부(분기 · 1Q~4Q · Q1~Q4 · Self Audit → quarterly · 월간 → monthly, 주기 없으면 수검 misc) ·
     국토부 · 지방항공청(서항청 · 서지항) 보안점검 · 항공보안감독관 → gov · 그 밖은 수검 misc(사람이 고름).
     자동 제안은 국토부 항공안전 점검(양쪽 K 연결)을 고르지 않음 — 판독(AI) 또는 사람이 고름(checklist 는 CHECK_TO 에 없음).
     손으로 채운 기록부 스캔(hardcopy)은 보안 기록부 쪽이라 제외 */
  const CHECK_RE = /(?:점검|심사|평가)\s?표(?![준시현])|체크\s?리스트|(?:점검|심사)\s?양식|che?c?k\s?-?\s?list/i;
  const GOV_RE = /국토(?:교통)?부|지방항공청|서항청|서지항/;
  const SELF_RE = /자체(?!\s?보안\s?계획)|self/i;
  const SELF_SEC_RE = /자체(?!\s?보안\s?계획).*보안(?!\s?파트)|보안(?!\s?파트).*자체(?!\s?보안\s?계획)|self\s?-?\s?audit|security.*self|self.*security/i;
  const TSA_RE = /(?:^|[^a-z])(?:tsa|eu|acc3)(?![a-z])/i;
  const SELF_TSA_RE = /(?:^|[^a-z])(?:tsa|acc3)(?![a-z])/i;
  const QUARTER_RE = /분기|quarter|self\s?-?\s?audit|(?:^|[^a-z0-9])(?:[1-4]\s?q|q[1-4])(?![a-z0-9])/i;
  const secSelf = (s) => SELF_SEC_RE.test(s) || (SELF_TSA_RE.test(s) && SELF_RE.test(s));
  const CHECK_TO = [
    ["audit", "aeo", (s) => /(?:^|[^a-z])aeo(?![a-z])|수출입\s?안전관리/i.test(s)],
    ["audit", "foreign", (s) => (TSA_RE.test(s) || /해외|외국\s?당국/.test(s)) && !SELF_RE.test(s)],
    ["inspection", "quarterly", (s) => secSelf(s) && QUARTER_RE.test(s)],
    ["inspection", "monthly", (s) => secSelf(s) && /월간|monthly/i.test(s)],
    ["audit", "misc", secSelf],
    ["audit", "gov", (s) => /보안\s?감독관/.test(s) || (GOV_RE.test(s) && /보안/.test(s))]
  ];
  function guessShelf(ai, name) {
    if (ai && ai.type === "hardcopy") return null;
    const s = [ai && ai.title, name].filter(Boolean).join(" ");
    if (!CHECK_RE.test(s)) return null;
    const [mod, grp] = CHECK_TO.find(([, , is]) => is(s)) || ["audit", "misc"];
    if (!shelfOk(mod, grp)) return null;
    return { mod, grp, title: (ai && ai.title) || "", date: (ai && ai.date) || "" };
  }
  /* 연락처 · 명단 — 대조안(SemisContactIn.plan)을 줄 하나로. 저장할 곳을 바꾸면 다시 대조한다 */
  function cxAct(parsed, on, target) {
    const pl = SemisContactIn.plan(parsed, target ? { target } : {});
    return { id: aid(), k: "cx", on, parsed, target: pl.target, pl };
  }
  /* 특별보안검색 보고서 줄 — 구성 서류 체크(dk = 판독이나 사람이 확인함), 이을 예약(sp: 예약 id | _new | none, 비면 사람이 고름),
     그 예약에 이미 이은 기록이 있으면 거기에 합치기(빠진 수출신고필증을 나중에 올린 경우) */
  const SB = () => window.SemisSpBook || null;
  function caseSp(a, fresh) {
    if (a.k !== "case" || a.type !== "special" || !SB()) return a;
    if (fresh) {
      const d = a.docs;
      a.d_rpt = !!(d && d.rpt); a.d_res = !!(d && d.res); a.d_exp = !!(d && d.exp); a.dk = !!d;
      delete a.docs;
    }
    if (!a.spPick) a.sp = SB().autoPick(a) || (SB().suggest(a).some(x => x.s >= 20) ? "" : "_new");
    const cs = a.sp && a.sp !== "_new" && a.sp !== "none" ? SB().casesOf(a.sp) : [];
    a.into = cs[0] || "";
    if (a.merge === undefined || !a.into) a.merge = !!a.into;
    return a;
  }
  const docsAct = (a) => (a.dk ? { rpt: !!a.d_rpt, res: !!a.d_res, exp: !!a.d_exp } : null);
  /* 아르고(special_report)가 쓰는 보고서 줄 — 판독 결과와 같은 정리(clean) · 연결 추천(caseSp). booking = 예약 id | "new" | "none" | 비움(추천) */
  function specialAct(o, booking) {
    const c = clean({ type: "special", case: Object.assign({}, isObj(o) ? o : {}, { type: "special" }) }).case;
    const a = caseSp(Object.assign({ id: aid(), k: "case", on: true }, c), true);
    if (booking) { a.sp = booking === "new" ? "_new" : booking === "none" ? "none" : String(booking); a.spPick = true; a.merge = undefined; caseSp(a); }
    return a;
  }
  function spSay(a) {
    const B = SB();
    if (!B || a.type !== "special") return "";
    const d = docsAct(a), miss = d ? B.DOCS.filter(([k]) => !d[k]) : [];
    const to = a.sp === "_new" ? "예약 대장에 새로 등록" : a.sp === "none" ? "예약과 잇지 않음" : a.sp ? B.label(a.sp, true) + " 예약" : "예약 고르기 필요";
    return to + " · " + (!d ? "구성 서류 확인 필요" : miss.length ? B.missText(miss) + "(미완료)" : "서류 갖춤");
  }

  function plan(ai, name) {
    ai = ai || clean({});
    const T = ai.type, out = [];
    /* 붙여넣은 화면 캡처는 내용을 옮기는 것이 목적 — 일정 · 할 일의 원본 첨부는 끄고 제안한다(문서함 보관은 그대로) */
    const fileOn = !isCap(name);
    ai.certs.forEach(c => out.push(certAct(c, T === "cert", name)));
    /* 제출 · 회신 기한은 할 일로 켜고 같은 기한의 일정 줄은 끈다 — 할 일이 일정관리에 칩으로 보이므로 둘 다 켜면 달력에 같은 기한이 두 번 뜬다.
       할 일 줄은 그 일정 줄 바로 뒤(사람이 나란히 보고 고름) */
    const tk = tasksOk();
    const teams = tk && ai.org && SemisTasks.teamNames().indexOf(ai.org) >= 0 ? ai.org : "";
    /* 이수증 · 점검 결과 등은 수검 · 이수 흐름이 그 기한을 따로 관리하므로 할 일 줄도 꺼서 제안한다 */
    const evOn = T === "notice" || T === "dissem" || T === "other";
    ai.events.forEach(e => {
      const dl = tk && e.cat === "deadline";
      out.push(eventAct(e, evOn && !dl, fileOn));
      if (dl) out.push(taskAct({ t: (ai.title && ai.title !== e.title ? e.title + " — " + ai.title : e.title).slice(0, 300), due: e.start, time: e.time, place: e.place,
        who: areaNames(e.area), teams, memo: String(ai.summary || "").slice(0, 2000), file: fileOn }, evOn));
    });
    if (ai.dissem) out.push({ id: aid(), k: "dissem", on: T === "dissem", to: learnOk() ? "learn" : "paper", lk: learnKind(ai.dissem.title), date: ai.date || todayISO(), title: ai.dissem.title, kind: ai.dissem.kind || dissemKinds().slice(-1)[0], src: ai.org, due: ai.dissem.due });
    if (ai.audit) {
      const a = ai.audit;
      out.push({ id: aid(), k: "audit", on: T === "audit", auditId: a.auditId || "_new", body: a.body, org: a.org || ai.org, kind: a.kind, start: a.start, end: a.end,
        findings: a.findings.map(f => Object.assign({ on: true }, f)) });
    }
    if (ai.case) {
      const a = caseSp(Object.assign({ id: aid(), k: "case", on: T === "special" }, ai.case, { date: ai.case.date || ai.date }), true);
      /* 판독이 서류를 답하지 않았으면 파일 이름(예: '…수출신고필증….pdf')으로 */
      const nd = a.type === "special" && !a.dk && SB() ? SB().docsByName(name) : null;
      if (nd) { a.d_rpt = nd.includes("rpt"); a.d_res = nd.includes("res"); a.d_exp = nd.includes("exp"); a.dk = true; }
      out.push(a);
    }
    if (ai.hardcopy) out.push(Object.assign({ id: aid(), k: "hc", on: T === "hardcopy" && !!ai.hardcopy.tid }, ai.hardcopy, { date: ai.hardcopy.date || ai.date }));
    if (ai.contacts && ai.contacts.length && window.SemisContactIn) {
      const px = SemisContactIn.fromRows(ai.contacts, { title: ai.title, name });
      if (px) out.push(cxAct(px, T === "contact"));
    }
    const sh = ai.shelf || (T === "other" ? guessShelf(ai, name) : null);
    if (sh || T === "hardcopy" || T === "other") out.push(shelfAct(sh, (T === "hardcopy" || T === "other") && !!sh, ai));
    return out;
  }

  /* ── 반영 ── */
  function check(a) {
    switch (a.k) {
      case "cert":
        if (a.pid === "_new" ? !norm(a.name) : !people().some(p => p.id === a.pid)) return "이수자를 고르세요.";
        if (!courseOf(a.cid)) return "과정을 고르세요.";
        if (!isISO(a.date)) return "수료일을 입력하세요.";
        return "";
      case "event": return !norm(a.title) ? "일정 이름을 입력하세요." : !isISO(a.start) ? "일정 날짜를 입력하세요." : "";
      case "dissem": return !norm(a.title) ? (toLearn(a) ? "교육명을 입력하세요." : "전파 내용을 입력하세요.") : !toLearn(a) && !isISO(a.date) ? "전파일을 입력하세요." : "";
      case "audit":
        if (a.auditId !== "_new" && !audits().some(x => x.id === a.auditId)) return "수검을 고르세요.";
        if (a.auditId === "_new" && !norm(a.org) && !norm(a.kind)) return "점검 기관이나 유형을 입력하세요.";
        return "";
      case "case": return !caseTypes().some(t => t.id === a.type) ? "처리 유형을 고르세요." : !isISO(a.date) ? "처리 일자를 입력하세요."
        : a.type === "special" && SB() && !a.sp ? "이을 특별보안검색 예약을 고르세요." : "";
      case "hc": {
        const t = tplOf(a.tid);
        if (!t) return "기록부 양식을 고르세요.";
        if (!isISO(a.date)) return "기록 날짜를 입력하세요.";
        return "";
      }
      case "shelf": return !shelfOk(a.mod, a.grp) ? "문서함 위치(화면 · 묶음)를 고르세요." : !norm(a.title) ? "문서 이름을 입력하세요." : "";
      case "cx":
        if (!a.pl || !a.pl.items.some(i => i.on)) return a.pl && !a.pl.items.length ? "바뀐 것이 없습니다. '보관만 하기'를 누르세요." : "저장할 항목을 하나 이상 고르세요.";
        return a.pl.isNew && !norm(a.pl.newName) ? "새 구역 이름을 입력하세요." : "";
      case "imp": {
        const d = impOf(a.imp);
        if (!d || !impOk(d)) return "이 계정은 이 화면에 반영할 수 없습니다.";
        return a.n ? "" : "지금 자료와 같습니다. 바뀐 것이 없습니다. '보관만 하기'를 누르세요.";
      }
      case "task":
        if (!norm(a.t)) return "할 일 내용을 입력하세요.";
        if (a.due && !realDay(a.due)) return "날짜를 바르게 입력하세요.";
        if (a.time && !isHM(a.time)) return "시각을 바르게 입력하세요.";
        return a.time && !a.due ? "시각은 날짜와 함께 입력하세요." : "";
      default: return "알 수 없는 항목";
    }
  }
  /* 형식만 맞는 날(2026-13-01 · 02-30)은 할 일 칸 정리(SemisTasks.norm)가 말없이 비우므로 저장 전에 막는다 */
  const realDay = (s) => { const n = Date.parse(s + "T00:00:00Z"); return isISO(s) && !isNaN(n) && new Date(n).toISOString().slice(0, 10) === s; };
  const folderFor = (a) => (a.k === "imp" ? a.folder || "" : a.k === "shelf" ? (a.ssi ? "docs-ssi" : "docs") : (a.k === "event" || a.k === "task") && !a.file ? "" : toLearn(a) ? "learn" : KINDS[a.k].folder);
  /* 되돌리기 기록은 30일까지만(이전 값 · 지운 줄이 들어 있으므로) */
  function pruneUndo() {
    const lim = Date.now() - 30 * 864e5;
    logs().forEach(x => { if ((x.undo || x.iundo) && Date.parse(x.doneAt || x.at || 0) < lim) { delete x.undo; delete x.iundo; } });
  }
  const canUndo = (e) => !!e && ((Array.isArray(e.undo) && e.undo.length > 0) || (Array.isArray(e.iundo) && e.iundo.length > 0));
  /* 저장한 곳 이름 — 표 반영은 화면마다 이름이 다르다 */
  const kindLabel = (a) => (a.k === "imp" ? a.what || KINDS.imp.label : a.k === "dissem" && (toLearn(a) || a.route === "learn") ? "교육 전파 · 서명" : (KINDS[a.k] || {}).label);
  const saveOf = (a) => (a.k === "imp" ? impName(a.label) + "에 반영" : toLearn(a) ? "교육 전파 · 서명에 저장(준비 중)" : KINDS[a.k].save);
  const impName = (s) => String(s || "").replace(/\s*\(.*\)\s*$/, "").trim();

  /* ── 파일 바로 반영 — 화면 판독기(window.SemisImporters, 연락처 · 명단은 위 SemisContactIn 길이라 뺌).
     숫자 · 이름은 AI 없이 판독기가 파일에서 직접 읽어 지금 자료와 대조한다. 대조 결과(plan)는 이 탭 메모리에만 —
     새로 고친 뒤 · 다른 탭에서 저장하면 원본을 다시 받아 다시 대조한다(그 사이 바뀐 자료 기준) ── */
  const impMem = {};        // 접수 id → { 판독기 id: plan }
  const importers = () => (Array.isArray(window.SemisImporters) ? window.SemisImporters : [])
    .filter(d => d && d.id && d.id !== "contacts" && typeof d.plan === "function" && typeof d.apply === "function" && typeof d.can === "function");
  const impOf = (id) => importers().find(d => d.id === id) || null;
  const impOk = (d) => canW() && SeMIS.roleRank() >= (d.min || 3) && (typeof d.ok === "function" ? !!d.ok() : goOk(d.mod || d.route));
  async function impPlans(file, name) {
    const out = [];
    for (const d of importers().filter(x => impOk(x) && x.can(name))) {
      let pl = null;
      try { pl = await d.plan(file, {}); } catch (er) { pl = null; }
      if (pl && !pl.error) out.push({ d, pl });
    }
    return out;
  }
  const impInfo = (d, pl) => ({ id: d.id, label: str(d.label, 80), route: d.route || "", folder: d.folder || "", note: str(d.note, 200), noun: str(d.noun, 20), n: Math.max(0, Number(pl.n) || 0),
    lines: (Array.isArray(pl.lines) ? pl.lines : []).slice(0, 30).map(s => String(s).slice(0, 300)), danger: !!pl.danger });
  const impAct = (x, on) => ({ id: aid(), k: "imp", on, imp: x.id, label: x.label, route: x.route, folder: x.folder, note: x.note, noun: x.noun || "", n: x.n, lines: x.lines, danger: x.danger });
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const pickColor = (cat) => (CATS[cat] || CATS.other)[1];
  function schedRec(o) {
    return Object.assign({ memo: "", memoHtml: "", end: o.start, allDay: true, time: "", timeEnd: "", color: "blue", assignee: "", vehicle: false, room: false,
      reminders: [], repeat: { freq: "none", until: "" }, done: false, doneFrom: "", doneDates: [], undoneDates: [], priv: false, owner: "", autoDefer: false, autoExtend: false }, o);
  }
  function schedules() { if (!Array.isArray(D().schedules)) D().schedules = []; return D().schedules; }

  /* 다음 이수 기간 — 지침 제13조 · 위험물 규칙의 이수 기간 시작일(지났으면 오늘)에 한 건. 같은 사람 · 같은 묶음은 덮어쓴다 */
  function nextTraining(pid, cid) {
    const TR = window.SemisTraining;
    const c = courseOf(cid), p = people().find(x => x.id === pid);
    if (!TR || !c || !p || !(Number(c.cycle) > 0)) return null;
    const g = TR.fams().find(x => x.fam === (c.fam || c.id));
    if (!g) return null;
    const s = TR.famStatus(p, g, todayISO());
    if (!s || !isISO(s.exp)) return null;
    const win = isISO(s.winS);
    let start = win ? s.winS : addDays(s.exp, -30);
    if (start < todayISO()) start = todayISO();
    const memo = (win ? "이수 기간 " + dot(s.winS) + " ~ " + dot(s.winE) + " · " : "") + "유효기한 " + dot(s.exp) + " — 접수 카운터(" + c.name + ")";
    const id = "dsk_tr_" + p.id + "_" + g.fam;
    const area = g.rule === "dg" ? "dg" : "security";
    const rec = schedRec({ id, src: "desk", title: "[교육] " + p.name + " " + g.name + (win ? " 이수 기간" : " 유효기한 임박"), memo, start, end: start,
      color: "green", assignee: areaNames(area), reminders: ["1w"] });
    const arr = schedules(), cur = arr.find(x => x && x.id === id);
    if (cur) Object.assign(cur, rec); else arr.push(rec);
    return { start, exp: s.exp };
  }

  function commit(acts, files, e) {
    const out = [];
    const nowS = new Date().toISOString(), by = me();
    const fileArr = (a) => { const f = files[folderFor(a)]; return f ? [Object.assign({}, f)] : []; };
    const csv = (s) => SemisTasks.splitNames(s).map(norm).filter(Boolean);
    acts.forEach(a => {
      if (a.k === "cert") {
        const t = D().training = isObj(D().training) ? D().training : { courses: [], people: [], records: [], sessions: [] };
        ["people", "records"].forEach(k => { if (!Array.isArray(t[k])) t[k] = []; });
        let pid = a.pid;
        if (pid === "_new") {
          const p = { id: uid("tp"), name: norm(a.name), emp: String(a.emp || "").replace(/\s+/g, "").toUpperCase().slice(0, 20), dept: "", roles: [], apt: {}, left: "",
            note: "접수 카운터 등록", pledge: "", pledgeFiles: [], createdAt: nowS, createdBy: by };
          t.people.push(p); pid = p.id;
        }
        const calc = window.SemisTraining ? SemisTraining.previewExpire(pid, a.cid, a.date, "") : "";
        t.records.push({ id: uid("tr"), pid, cid: a.cid, date: a.date, expire: isISO(a.expire) && a.expire !== calc ? a.expire : "", hours: num(a.hours), score: null,
          org: norm(a.org), certNo: norm(a.certNo), note: "", files: fileArr(a), src: "desk", createdAt: nowS, createdBy: by });
        const p = people().find(x => x.id === pid), c = courseOf(a.cid);
        out.push({ k: "cert", label: "이수 기록 · " + (p ? p.name : "") + " · " + (c ? c.name : ""), route: "training" });
        if (a.sched) { const n = nextTraining(pid, a.cid); if (n) out.push({ k: "event", label: "다음 이수 일정 " + dot(n.start), route: "schedule" }); }
      } else if (a.k === "event") {
        const f = files[folderFor(a)];
        const cat = CATS[a.cat] ? a.cat : "other";
        const memo = [norm(a.memo), a.place ? "장소: " + norm(a.place) : ""].filter(Boolean).join("\n");
        const html = memo.split("\n").map(l => "<p>" + esc(l) + "</p>").join("") +
          (f ? '<p><a href="' + esc(f.url) + '" target="_blank" rel="noopener">' + esc(f.name) + "</a></p>" : "");
        const time = isHM(a.time) ? a.time : "";
        schedules().push(schedRec({ id: uid("s"), title: norm(a.title), memo, memoHtml: window.SemisNotice ? SemisNotice.sanitizeHtml(html) : html,
          start: a.start, end: isISO(a.end) && a.end >= a.start ? a.end : a.start, allDay: !time, time, timeEnd: time && isHM(a.timeEnd) ? a.timeEnd : "",
          color: pickColor(cat), assignee: norm(a.assignee), room: !!a.room, reminders: CATS[cat][2].slice() }));
        out.push({ k: "event", label: "일정 · " + dot(a.start) + " " + norm(a.title), route: "schedule" });
      } else if (toLearn(a)) {
        const c = LN().addDraft({ title: a.title, kind: a.lk, due: a.due, file: fileArr(a)[0] });
        out.push({ k: "dissem", label: "교육(준비 중) · " + c.title, route: "learn" });
      } else if (a.k === "dissem") {
        const v = isObj(D().dissem) ? D().dissem : (D().dissem = {});
        if (!Array.isArray(v.events)) v.events = [];
        const depts = Array.isArray(v.depts) && v.depts.length ? v.depts : (window.SemisDissem ? SemisDissem.DEF_DEPTS : []);
        v.events.push({ id: uid("dv"), date: a.date, title: norm(a.title), kind: a.kind, src: norm(a.src), notice: fileArr(a), docs: [],
          targets: depts.map(d => d.id), res: {}, note: isISO(a.due) ? "기한 " + dot(a.due) : "" });
        out.push({ k: "dissem", label: "종이 회람 · " + norm(a.title), route: "dissem" });
      } else if (a.k === "audit") {
        if (!Array.isArray(D().audits)) D().audits = [];
        let au = a.auditId !== "_new" ? D().audits.find(x => x && x.id === a.auditId) : null;
        if (!au) {
          let s = isISO(a.start) ? a.start : "", en = isISO(a.end) ? a.end : "";
          if (!s && en) { s = en; en = ""; }
          au = { id: uid("au"), body: BODIES[a.body] ? a.body : "gov", org: norm(a.org), kind: norm(a.kind), start: s, end: en && en !== s ? en : "", place: "", lead: "",
            scope: "", memo: "", outcome: "", cancelled: false, linkCal: true, noCalMain: false, checklist: [], findings: [], files: [], createdAt: nowS, createdBy: by };
          D().audits.push(au);
        }
        au.files = (Array.isArray(au.files) ? au.files : []).concat(fileArr(a));
        if (!Array.isArray(au.findings)) au.findings = [];
        const fs = (a.findings || []).filter(f => f.on && norm(f.text));
        fs.forEach(f => au.findings.push({ id: uid("fd"), type: FTYPES[f.type] ? f.type : "obs", ref: norm(f.ref), text: norm(f.text), action: "", owner: "",
          due: isISO(f.due) ? f.due : "", status: "open", doneDate: "", files: [] }));
        if (fs.length && au.outcome === "none") au.outcome = "";
        au.updatedAt = nowS; au.updatedBy = by;
        if (window.SemisAudit) SemisAudit.syncCalendar(au);
        out.push({ k: "audit", label: "수검 · " + auditTitle(au) + (fs.length ? " · 지적 " + fs.length + "건" : ""), route: "audit" });
      } else if (a.k === "case") {
        if (!Array.isArray(D().secCases)) D().secCases = [];
        const sp = a.type === "special" && SB();
        const F = ["ref", "flight", "pcs", "uld", "agent", "shipper", "region", "start", "end", "by", "result", "note"];
        /* 특별보안검색 첨부에는 그 파일이 가진 서류를 적어 둔다 — 보안 처리 대장 입력 창이 첨부로 서류를 다시 셈 */
        const dd = sp ? docsAct(a) : null;
        const fa = fileArr(a).map(f => (dd ? Object.assign(f, { doc: SemisSpBook.DOCS.map(([k]) => k).filter(k => dd[k]) }) : f));
        let rec = sp && a.merge && a.into ? D().secCases.find(x => x && x.id === a.into && x.type === "special") : null;
        const merged = !!rec;
        if (rec) {
          /* 같은 예약의 기존 기록에 서류를 더한다 — 빈 칸만 채우고, 서류는 있는 쪽을 살린다 */
          rec.files = (Array.isArray(rec.files) ? rec.files : []).concat(fa);
          F.concat(["dep", "arr"]).forEach(k => { if (!norm(rec[k]) && norm(a[k])) rec[k] = k === "dep" || k === "arr" ? (isHM(a[k]) ? a[k] : "") : norm(a[k]); });
          const d = docsAct(a);
          if (d) { const o = isObj(rec.docs) ? rec.docs : {}; rec.docs = { rpt: !!(o.rpt || d.rpt), res: !!(o.res || d.res), exp: !!(o.exp || d.exp) }; }
          rec.at = nowS; rec.who = by;
        } else {
          rec = { id: uid("sc"), type: a.type, date: a.date, files: fa, at: nowS, who: by, chk: "" };
          F.forEach(k => { rec[k] = norm(a[k]); });
          if (sp) { rec.dep = isHM(a.dep) ? a.dep : ""; rec.arr = isHM(a.arr) ? a.arr : ""; const d = docsAct(a); if (d) rec.docs = d; }
          D().secCases.push(rec);
        }
        const t = caseTypes().find(x => x.id === a.type);
        out.push({ k: "case", label: (t ? t.label : "처리") + " · " + dot(a.date) + (rec.ref ? " · " + rec.ref : "") + (merged ? " · 기존 기록에 합침" : ""), route: sp ? "sp-book" : "sec-cases" });
        if (sp && a.sp) {
          let bid = a.sp;
          if (bid === "_new") {
            const b = SemisSpBook.fromCase(rec);
            if (!Array.isArray(D().spBook)) D().spBook = [];
            D().spBook.push(b); bid = b.id;
          }
          rec.sp = bid;
          if (bid !== "none") {
            const evs = SemisSpBook.syncSchedule(bid);
            const ef = SemisSpBook.eff(bid);
            out.push({ k: "sp", label: "특별보안검색 · " + SemisSpBook.label(bid, true) + (ef ? " · " + ((SemisSpBook.STATUS.find(x => x.id === ef.st) || {}).label || "") : "") + (ef && ef.st === "part" ? " · " + (ef.docs ? SemisSpBook.missText(ef.miss) : "서류 확인 필요") : ""), route: "sp-book" });
            evs.forEach(ev => out.push({ k: "event", label: "일정 마침 · " + norm(ev.title), route: "schedule" }));
          }
        }
      } else if (a.k === "hc") {
        const t = tplOf(a.tid);
        if (!Array.isArray(D().seclog)) D().seclog = [];
        let it = D().seclog.find(r => r && r.hc && r.tid === t.id);
        if (!it) { it = { id: "hc-" + t.id, tid: t.id, hc: true, marks: {}, cnt: {} }; D().seclog.push(it); }
        if (!isObj(it.marks)) it.marks = {};
        if (!isObj(it.cnt)) it.cnt = {};
        let lb;
        if (t.cycle === "event") {
          const m = a.date.slice(0, 7), n = Math.max(1, Math.round(Number(a.count) || 1));
          it.cnt[m] = (Math.round(Number(it.cnt[m])) || 0) + n;
          lb = m.replace("-", ".") + " " + n + "건";
        } else {
          const k = SemisSeclog.periodOf(t, a.date);
          it.marks[k] = a.result === "ng" ? "ng" : "ok";
          lb = SemisSeclog.periodLabel(t, k) + " " + (a.result === "ng" ? "이상" : "확인");
        }
        it.updatedAt = nowS; it.updatedBy = by;
        out.push({ k: "hc", label: "하드카피 · " + t.name + " " + lb, route: "inspection" });
      } else if (a.k === "shelf") {
        if (!Array.isArray(D().docs)) D().docs = [];
        /* sum = 판독 요약(검색 색인용 — 화면에는 보이지 않음). 민감보안정보 문서는 요약도 남기지 않는다 */
        const sum = !a.ssi && e && e.summary ? norm(e.summary).slice(0, 300) : "";
        D().docs.push(Object.assign({ id: uid("dk"), mod: a.mod, grp: a.grp, title: norm(a.title), date: isISO(a.date) ? a.date : "", ser: "", org: norm(a.org), note: "",
          ssi: !!a.ssi, mids: [], files: fileArr(a), src: "desk", at: nowS, by }, sum ? { sum } : {}));
        const m = shelfMods().find(x => x.mod === a.mod);
        out.push({ k: "shelf", label: "문서함 · " + (m ? m.label : a.mod) + " › " + (window.SemisDocs ? SemisDocs.labelOf(a.mod, a.grp) : a.grp), route: a.mod });
      } else if (a.k === "cx") {
        const r = SemisContactIn.commit(a.pl);
        if (e) e.undo = (Array.isArray(e.undo) ? e.undo : []).concat(r.ops);
        out.push({ k: "cx", label: r.label, route: r.route });
      } else if (a.k === "task") {
        const f = files[folderFor(a)];
        const tk = SemisTasks.make({ t: a.t, due: a.due, time: a.time, place: a.place, who: csv(a.who), teams: csv(a.teams), memo: a.memo,
          file: f ? { name: f.name, url: f.url } : null }, "desk");
        if (!Array.isArray(D().tasks)) D().tasks = [];
        D().tasks.push(tk);
        out.push({ k: "task", label: "할 일 · " + (tk.due ? dot(tk.due) + " " : "") + norm(tk.t), route: "tasks" });
      }
    });
    return out;
  }

  /* 표 반영 한 줄 — 판독기 apply(원본 사본은 판독기 폴더 · 미리보기 그림을 올리는 판독기는 비동기). 실패하면 { error } */
  async function runImp(a, files, e) {
    const d = impOf(a.imp), pl = a._pl;
    if (!d || !pl) return { error: impName(a.label) + ": 반영하지 못했습니다." };
    let r;
    try { r = await d.apply(pl, files[folderFor(a)] || null, e && e.file ? e.file.name : ""); } catch (er) { r = null; }
    if (!r || r.error) return { error: impName(a.label) + ": " + ((r && r.error) || "반영하지 못했습니다.") };
    const g = Array.isArray(r.go) && r.go[0] && r.go[0].route ? r.go[0].route : a.route;
    const head = r.label || (Array.isArray(r.lines) && r.lines[0]) || (pl.lines && pl.lines[0]) || "";
    return { k: "imp", label: impName(a.label) + (head ? " · " + String(head).slice(0, 80) : ""), route: g && goOk(g) ? g : "", what: impName(a.label) };
  }

  /* ── 접수 · 판독 ── */
  const busy = {};          // id → up | read | apply (이 탭에서 진행 중)
  const temp = [];          // 올리는 중인 파일 [{ id, name, size }]
  const drafts = {};        // id → 저장할 내용(고치는 중)
  const fixOpen = {};       // id → { aid: true } — [고치기]로 펼친 줄
  let filterS = "", repaintT = null;
  const ERR = {
    no_key: "AI 설정이 없습니다. 시스템관리자에게 알려 주세요.", busy: "AI 사용량이 많습니다. 잠시 뒤 '다시 읽기'를 눌러 주세요.",
    too_large: "읽을 수 있는 크기(PDF 15MB · 사진 5MB)를 넘습니다. 나눠서 올리거나 '보관만 하기'를 누르세요.",
    unsupported: "읽을 수 없는 형식입니다.", parse: "읽은 내용을 정리하지 못했습니다. '다시 읽기'를 눌러 주세요.", forbidden: "권한이 없습니다.", file: "원본 파일을 찾지 못했습니다.",
    credit: "AI 사용 한도(크레딧)가 소진되어 읽지 못했습니다. 시스템관리자에게 알려 주세요. '보관만 하기'로 먼저 보관할 수 있습니다.",
    bad_key: "AI 연결 설정이 맞지 않습니다. 시스템관리자에게 알려 주세요.",
    pdf: "AI가 이 PDF를 열지 못했습니다. 한글 · 워드에서 PDF로 다시 저장해 올리거나 '보관만 하기'를 누르세요."
  };
  /* 판독 실패 안내 — 모르는 코드는 코드를 붙여 보이고, 시스템관리자에게는 AI 가 준 사유(영문)도 */
  function errText(er) {
    const c = String((er && er.code) || "");
    let s = ERR[c] || (c ? "내용을 읽지 못했습니다(" + c + "). '다시 읽기'를 눌러 주세요." : "내용을 읽지 못했습니다. '다시 읽기'를 눌러 주세요.");
    if (er && er.detail && SeMIS.isAdmin && SeMIS.isAdmin()) s += " — " + String(er.detail).slice(0, 200);
    return s;
  }
  /* PDF 원본을 AI 가 거절(PDF 처리 실패 · 그 밖 400대)하면 화면에서 뽑은 글로 한 번 더 — 크레딧 · 키 · 붐빔은 글로 바꿔도 같으므로 제외 */
  const pdfRetry = (c) => c === "pdf" || (/^ai 4\d\d$/.test(String(c || "")) && c !== "ai 404");
  const PID = "desk";
  function repaint() {
    if (repaintT) return;
    repaintT = setTimeout(() => {
      repaintT = null;
      if (window.SemisPanel && SemisPanel.isOpen(PID)) SemisPanel.refresh(PID, headPatch());
      if (SeMIS.renderSupport) SeMIS.renderSupport();
    }, 30);
  }
  let mood = "", moodT = null;      // 부엉이 — 저장 직후 happy · 실패 직후 alert (잠깐)
  function setMood(m) {
    mood = m; clearTimeout(moodT);
    moodT = setTimeout(() => { mood = ""; repaint(); }, 2600);
  }

  async function intake(list) {
    if (!canUse()) { toast("이 계정은 접수 카운터를 쓸 수 없습니다.", true); return; }
    if (!window.SemisSync || !SemisSync.uploadFile || !window.SemisDocRead) { toast("오프라인에서는 올릴 수 없습니다.", true); return; }
    if (!canW()) return submit(list);
    for (const file of Array.from(list || [])) {
      if (!file) continue;
      if (file.size > FILE_MAX) { toast(file.name + ": 50MB를 넘습니다.", true); continue; }
      const id = uid("dk");
      temp.push({ id, name: file.name, size: file.size || 0 });
      busy[id] = "up"; repaint();
      let x, up;
      try {
        x = await SemisDocRead.extract(file);
        up = await SemisSync.uploadFile(x.file, FOLDER);
      } catch (e) {
        temp.splice(temp.findIndex(t => t.id === id), 1); delete busy[id];
        toast("올리지 못했습니다: " + file.name, true); repaint();
        continue;
      }
      temp.splice(temp.findIndex(t => t.id === id), 1);
      const e = { id, at: new Date().toISOString(), by: me(), file: { name: up.name || x.file.name, size: up.size || x.file.size || 0, url: up.url, type: x.kind },
        status: "reading", type: "", title: "", summary: "" };
      const v = V();
      v.log.unshift(e);
      if (v.log.length > LOG_MAX) v.log = v.log.slice(0, LOG_MAX);
      SeMIS.save();
      read(e.id, x);
    }
  }
  async function read(id, x) {
    const e0 = findLog(id);
    if (!e0) return;
    /* 연락처 · 명단 표 — AI 를 부르지 않고 표를 직접 읽는다. 연락처 표가 아니면 아래 판독으로 */
    if (window.SemisContactIn && x.file && SemisContactIn.can(e0.file && e0.file.name)) {
      busy[id] = "read"; repaint();
      let cx = null;
      try { cx = await SemisContactIn.readFile(x.file); } catch (er) { cx = null; }
      delete busy[id];
      if (cx) { contactRead(id, e0, cx); return; }
    }
    /* 화면에 바로 넣는 파일(미주행 재보안검색 · 위기대응 조직표 · 보고 체계도 PDF · 원본 PPT) — 맞는 판독기가 있으면 AI 를 부르지 않는다 */
    const nm = e0.file && e0.file.name;
    if (x.file && importers().some(d => impOk(d) && d.can(nm))) {
      busy[id] = "read"; repaint();
      let hits = [];
      try { hits = await impPlans(x.file, nm); } catch (er) { hits = []; }
      delete busy[id];
      if (hits.length) { impRead(id, e0, hits); return; }
    }
    if (x.mode === "none") {
      e0.status = "wait"; e0.ai = null;
      e0.err = SemisDocRead.whyText ? SemisDocRead.whyText(x) : "내용을 읽지 못했습니다.";
      e0.info = true;
      delete busy[id]; SeMIS.save(); repaint();
      return;
    }
    busy[id] = "read"; repaint();
    let ai = null, err = "";
    const call = (text) => SemisSync.filesCall({ op: "desk-read", path: pathOf(e0.file.url), name: e0.file.name, text: text || "", cat: catalog() });
    try {
      ai = clean((await call(x.mode === "text" ? x.text : "")).data);
    } catch (er) {
      let last = er;
      if (x.kind === "pdf" && x.mode === "file" && pdfRetry(er && er.code) && SemisDocRead.pdfText) {
        try {
          const t = await SemisDocRead.pdfText(x.file);
          if (t.trim()) ai = clean((await call(t)).data);
        } catch (er2) { if (er2 && er2.code) last = er2; }
      }
      if (!ai) err = errText(last);
    }
    const e = findLog(id) || (V().log.unshift(e0), e0);
    e.status = "wait";
    delete e.info;
    if (ai) { e.ai = ai; e.type = ai.type; e.title = ai.title; e.summary = ai.summary; delete e.err; }
    else { e.ai = null; e.err = err; setMood("alert"); }
    delete drafts[id]; delete fixOpen[id]; delete busy[id];
    SeMIS.save(); repaint();
  }
  const cxWho = (cx) => {
    const ps = cx.src === "rosterxls" ? (cx.rx && cx.rx.people || []).length : cx.rows.filter(x => x.kind === "person").length;
    const sh = cx.rows.filter(x => x.kind === "shared").length;
    return ps + "명" + (sh ? " · 공용 " + sh : "");
  };
  /* 연락처 표를 읽은 뒤 — 새로 · 빈 칸 채움만이면 바로 저장(안전보안파트가 직접 올린 표만), 아니면 확인 대기 */
  function contactRead(id, e0, cx) {
    const e = findLog(id) || (V().log.unshift(e0), e0);
    const pl = SemisContactIn.plan(cx);
    Object.assign(e, { status: "wait", type: "contact", title: (cx.title ? cx.title + " " : "") + (cx.src === "rosterxls" ? "인원 현황" : "연락처"),
      summary: cxWho(cx) + " — " + SemisContactIn.summary(pl), cx });
    delete e.ai; delete e.err; delete e.info;
    delete drafts[id]; delete fixOpen[id];
    if (pl.auto && !e.inbox && canW()) {
      const r = SemisContactIn.commit(pl);
      pruneUndo();
      Object.assign(e, { status: "done", acts: [{ k: "cx", label: r.label, route: r.route }], undo: r.ops, doneAt: new Date().toISOString(), doneBy: me() });
      delete e.cx;
      setMood("happy");
      SeMIS.save(); repaint();
      try { SeMIS.renderView(); } catch (er) { /* 뒤 화면만 영향 */ }
      toast("연락처를 저장했습니다 — " + r.label, false, { label: "되돌리기", run: () => undoLog(id) });
      return;
    }
    SeMIS.save(); repaint();
  }
  /* 표를 읽은 뒤 — 늘 확인 카드(바뀐 것이 없으면 그렇다고 알림) */
  function impRead(id, e0, hits) {
    const e = findLog(id) || (V().log.unshift(e0), e0);
    impMem[id] = {};
    hits.forEach(h => { impMem[id][h.d.id] = h.pl; });
    const info = hits.map(h => impInfo(h.d, h.pl));
    Object.assign(e, { status: "wait", type: "import", title: impName(info[0].label), summary: info[0].n ? info[0].lines[0] || "" : "지금 자료와 같음", imp: info });
    delete e.ai; delete e.err; delete e.info; delete e.cx;
    delete drafts[id]; delete fixOpen[id];
    SeMIS.save(); repaint();
  }
  /* 저장 되돌리기 — 연락처(칸 단위)와 표 반영(항목 단위 비교) 모두. 그 사이 다른 사람이 고친 칸은 그대로 */
  function undoLog(id) {
    const e = findLog(id);
    const hasC = !!e && Array.isArray(e.undo) && e.undo.length > 0 && !!window.SemisContactIn;
    const hasI = !!e && Array.isArray(e.iundo) && e.iundo.length > 0 && !!(window.SemisArgo && SemisArgo.invert);
    if (!hasC && !hasI) { toast("되돌릴 기록이 없습니다.", true); return; }
    let miss = 0;
    if (hasI) { e.iundo.slice().reverse().forEach(op => { if (!SemisArgo.invert(op)) miss++; }); delete e.iundo; }
    if (hasC) { const r = SemisContactIn.undo(e.undo); miss += Number(r && r.miss) || 0; delete e.undo; }
    e.undone = new Date().toISOString();
    e.acts = (e.acts || []).map(a => ((a.k === "cx" && hasC) || (a.k === "imp" && hasI) ? Object.assign({}, a, { label: a.label + " — 되돌림" }) : a));
    SeMIS.save(); repaint();
    try { SeMIS.renderView(); } catch (er) { /* 뒤 화면만 영향 */ }
    toast(miss ? "되돌렸습니다 — 그 사이 바뀐 " + miss + "곳은 건너뛰었습니다." : "되돌렸습니다.");
  }
  /* 다시 읽기 — 저장된 원본을 받아 글을 다시 뽑는다(직원 접수를 가져올 때도 이 길) */
  async function reread(id) {
    const e = findLog(id);
    if (!e || busy[id]) return;
    busy[id] = "read"; repaint();
    try {
      const f = await fetchOrig(e);
      const x = SemisDocRead.kindOf(e.file.name) === "image" ? { kind: "image", mode: "file", file: f, text: "" } : await SemisDocRead.extract(f);
      e.status = "reading";
      await read(id, x);
    } catch (er) {
      delete busy[id];
      if (e.status === "reading") { e.status = "wait"; e.err = "원본을 받지 못했습니다. '다시 읽기'를 눌러 주세요."; SeMIS.save(); }
      toast("원본을 받지 못했습니다.", true); repaint();
    }
  }
  /* 저장된 원본 받기(서명 주소) */
  async function fetchOrig(e) {
    const p = pathOf(e.file.url);
    const s = await SemisSync.signFiles([p]);
    const url = s.urls[p];
    if (!url) throw new Error("sign");
    const r = await fetch(url);
    if (!r.ok) throw new Error("fetch");
    const blob = await r.blob();
    let f;
    try { f = new File([blob], e.file.name, { type: blob.type }); } catch (er) { f = blob; f.name = e.file.name; }
    return f;
  }
  /* 처리 결과 한 줄(직원이 보는 '저장한 곳') — 화면 이름만, 사람 이름 · 내용은 넣지 않는다 */
  const resultText = (acts) => Array.from(new Set((acts || []).map(kindLabel).filter(Boolean))).join(" · ").slice(0, 200);
  function closeInbox(e, status) {
    if (!e || !e.inbox || !window.SemisSync || !SemisSync.rpc) return Promise.resolve(false);
    return SemisSync.rpc("semis_logi_desk_close", { p_id: e.inbox, p_status: status, p_result: status === "done" ? resultText(e.acts) : "" })
      .then(d => !!(d && d.ok)).catch(() => false);
  }
  async function apply(id) {
    const e = findLog(id), acts = (drafts[id] || []).filter(a => a.on);
    if (!e || busy[id]) return;
    if (!acts.length) { toast("저장할 곳을 하나 이상 고르세요.", true); return; }
    for (const a of acts) { const m = check(a); if (m) { (fixOpen[id] = fixOpen[id] || {})[a.id] = true; repaint(); toast((a.k === "imp" ? impName(a.label) : kindLabel(a)) + ": " + m, true); return; } }
    busy[id] = "apply"; repaint();
    /* 표 반영 — 대조 결과가 이 탭에 없으면 원본을 다시 받아 다시 대조 */
    const imps = acts.filter(a => a.k === "imp");
    for (const a of imps) {
      let pl = (impMem[id] || {})[a.imp];
      if (!pl) {
        try { pl = await impOf(a.imp).plan(await fetchOrig(e), {}); } catch (er) { pl = null; }
        if (!pl || pl.error) { delete busy[id]; toast(impName(a.label) + ": 원본을 다시 읽지 못했습니다" + (pl && pl.error ? " — " + pl.error : ". 다시 눌러 주세요."), true); repaint(); return; }
        (impMem[id] = impMem[id] || {})[a.imp] = pl;
      }
      if (!pl.n) { delete busy[id]; toast(impName(a.label) + ": 바뀔 것이 없습니다(그 사이 반영되었을 수 있음).", true); repaint(); return; }
      a._pl = pl;
    }
    const files = {};
    try {
      const from = pathOf(e.file.url);
      for (const fd of Array.from(new Set(acts.map(folderFor).filter(Boolean)))) {
        const d = await SemisSync.filesCall({ op: "copy", from, prefix: fd });
        files[fd] = { name: e.file.name, size: e.file.size || 0, url: d.url };
      }
    } catch (er) {
      delete busy[id]; toast("파일을 옮기지 못했습니다. 다시 눌러 주세요.", true); repaint();
      return;
    }
    const had = new Set((Array.isArray(D().docs) ? D().docs : []).map(d => d && d.id));
    /* 표 반영을 먼저 — 하나라도 못 하면 표 자료를 되돌리고 아무것도 저장하지 않는다. 되돌리기 = 항목 단위 비교(아르고와 같은 방식) */
    const ikeys = Array.from(new Set(imps.reduce((s, a) => s.concat((impOf(a.imp) || {}).keys || []), [])));
    const before = {};
    ikeys.forEach(k => { before[k] = clone(D()[k]); });
    const idone = [];
    for (const a of imps) {
      const r = await runImp(a, files, e);
      if (r.error) {
        ikeys.forEach(k => { D()[k] = before[k]; });
        delete busy[id]; toast(r.error, true); repaint();
        return;
      }
      idone.push(r);
    }
    const iops = [];
    if (window.SemisArgo && SemisArgo.diff) ikeys.forEach(k => SemisArgo.diff(before[k], D()[k], [k], iops));
    const done = idone.concat(commit(acts.filter(a => a.k !== "imp"), files, e));
    const fresh = (Array.isArray(D().docs) ? D().docs : []).filter(d => d && d.id && !had.has(d.id)).map(d => d.id);
    const cur = findLog(id) || e;
    Object.assign(cur, { status: "done", acts: done, doneAt: new Date().toISOString(), doneBy: me() });
    if (iops.length) cur.iundo = iops;
    delete cur.ai; delete cur.err; delete cur.info; delete cur.cx; delete cur.imp; delete impMem[id];
    if (done.some(x => x.k === "cx" || x.k === "imp")) pruneUndo();
    delete drafts[id]; delete fixOpen[id]; delete busy[id];
    setMood("happy");
    SeMIS.save(); repaint();
    try { SeMIS.renderNav(); } catch (er) { /* save() 는 메뉴를 다시 그리지 않는다 — 패널 배지(Task 관리 등)만 영향 */ }
    closeInbox(cur, "done");
    const go = done.find(x => x.route && goOk(x.route));
    const where = Array.from(new Set(done.map(kindLabel).filter(Boolean)));
    const cxDone = done.find(x => x.k === "cx" || x.k === "imp");
    toast("저장했습니다 — " + (cxDone ? cxDone.label : where.length > 2 ? where.slice(0, 2).join(" · ") + " 외 " + (where.length - 2) + "곳" : where.join(" · ")), false,
      [go ? { label: "바로 가기", run: () => { close(); SeMIS.navigate(go.route); } } : null, cxDone && canUndo(cur) ? { label: "되돌리기", run: () => undoLog(id) } : null].filter(Boolean));
    if (cxDone) { try { SeMIS.renderView(); } catch (er) { /* 뒤 화면만 영향 */ } }
    if (fresh.length && window.SemisDocs && SemisDocs.askOld) SemisDocs.askOld(fresh);
  }
  const goOk = (route) => { const mn = SeMIS.menuForModule && SeMIS.menuForModule(route); return !!(mn && SeMIS.navVisible(mn) && SeMIS.hasModule(route)); };
  function keep(id) {
    const e = findLog(id);
    if (!e) return;
    Object.assign(e, { status: "kept", doneAt: new Date().toISOString(), doneBy: me(), acts: [] });
    delete e.ai; delete e.imp; delete impMem[id]; delete drafts[id]; delete fixOpen[id];
    SeMIS.save(); repaint();
    closeInbox(e, "kept");
    toast("보관했습니다. '올린 문서 기록'에서 찾을 수 있습니다.");
  }
  function drop(id) {
    const e = findLog(id);
    if (!e) return;
    const fromStaff = !!e.inbox;
    confirmModal(fromStaff ? "직원이 올린 문서를 처리하지 않고 지웁니다. 올린 사람 화면에는 '반려'로 보입니다." : "올린 기록을 지웁니다. 각 화면에 저장한 자료는 그대로 남습니다.", async () => {
      if (fromStaff && !(await closeInbox(e, "back"))) { toast("접수함에 알리지 못했습니다. 잠시 뒤 다시 지워 주세요.", true); return; }
      V().log = logs().filter(x => x.id !== id);
      delete drafts[id]; delete fixOpen[id]; delete impMem[id];
      if (SeMIS.isAdmin() && SemisSync.deleteFile) SemisSync.deleteFile(pathOf(e.file.url)).catch(() => {});
      SeMIS.save(); repaint();
    });
  }
  const draftOf = (e) => drafts[e.id] || (drafts[e.id] = e.cx && window.SemisContactIn ? [cxAct(e.cx, true)]
    : Array.isArray(e.imp) && e.imp.length ? e.imp.map((x, i) => impAct(x, i === 0 && x.n > 0)) : plan(e.ai || null, e.file && e.file.name));
  const stale = (e) => e.status === "reading" && !busy[e.id] && Date.now() - Date.parse(e.at || 0) > STALE_MS;

  /* ── 직원 접수(안전보안파트 미만) — desk-in/ 에 올리고 비공개 접수함에 한 줄. 안전보안파트 화면이 가져가 판독한다 ── */
  let mine = null, mineAt = 0;
  const MST = { new: ["확인 대기", "blue"], taken: ["확인 중", "amber"], done: ["저장됨", "green"], kept: ["보관", "gray"], back: ["반려", "red"], cancel: ["올리기 취소", "gray"] };
  async function submit(list) {
    let sent = 0;
    for (const file of Array.from(list || [])) {
      if (!file) continue;
      if (file.size > FILE_MAX) { toast(file.name + ": 50MB를 넘습니다.", true); continue; }
      const id = uid("up");
      temp.push({ id, name: file.name, size: file.size || 0 });
      repaint();
      try {
        const k = SemisDocRead.kindOf(file.name);
        const f = k === "image" && SemisDocRead.prep ? await SemisDocRead.prep(file) : file;
        const up = await SemisSync.uploadFile(f, FOLDER_IN);
        const d = await SemisSync.rpc("semis_logi_desk_submit", { p: { path: pathOf(up.url), name: String(up.name || f.name || "file").slice(0, 160), size: up.size || f.size || 0, ftype: SemisDocRead.kindOf(f.name || file.name) } });
        if (!d || !d.ok) throw Object.assign(new Error("submit"), { code: d && d.error });
        if (Array.isArray(mine) && d.item) mine.unshift(d.item);
        sent++;
      } catch (er) {
        toast("올리지 못했습니다: " + file.name + (er && er.code === "rate" ? " — 잠시 뒤 다시 올려 주세요." : ""), true);
      } finally {
        const i = temp.findIndex(t => t.id === id);
        if (i >= 0) temp.splice(i, 1);
        repaint();
      }
    }
    if (sent) { toast("올렸습니다. 안전보안파트가 확인한 뒤 알맞은 화면에 정리합니다."); loadMine(true); }
  }
  async function loadMine(force) {
    if (!canUse() || canW() || !window.SemisSync || !SemisSync.rpc) return;
    if (!force && mine && Date.now() - mineAt < 20000) return;
    try {
      const d = await SemisSync.rpc("semis_logi_desk_mine", {});
      if (d && d.ok && Array.isArray(d.items)) { mine = d.items; mineAt = Date.now(); repaint(); }
    } catch (e) { /* 다음에 다시 */ }
  }
  async function cancelMine(id) {
    try {
      const d = await SemisSync.rpc("semis_logi_desk_cancel", { p_id: id });
      if (!d || !d.ok) throw new Error("cancel");
      toast("올리기를 취소했습니다.");
    } catch (e) { toast("취소하지 못했습니다. 이미 확인 중일 수 있습니다.", true); }
    loadMine(true);
  }
  const minePending = () => (Array.isArray(mine) ? mine.filter(x => x.status === "new" || x.status === "taken").length : 0);

  /* 안전보안파트 화면 — 직원 접수를 가져와 '확인 대기'로(한 사람만 가져가도록 서버가 잠근다) */
  let inboxBusy = 0, inboxAt = 0;          // inboxBusy = 시작 시각(응답 없는 요청이 90초 넘게 막지 않게)
  const kindOfName = (n) => (window.SemisDocRead ? SemisDocRead.kindOf(n) : "other");
  async function pullInbox(force) {
    if (!canW() || (inboxBusy && Date.now() - inboxBusy < 90000) || !window.SemisSync || !SemisSync.rpc || !SemisSync.auth || !SemisSync.auth.token || !SemisSync.auth.token()) return;
    if (!force && Date.now() - inboxAt < 60000) return;
    inboxBusy = inboxAt = Date.now();
    try {
      const d = await SemisSync.rpc("semis_logi_desk_inbox", {});
      const list = d && d.ok && Array.isArray(d.items) ? d.items : [];
      for (const it of list) {
        if (!it || !it.id || !/^desk-in\//.test(String(it.path || ""))) continue;
        const have = logs().find(e => e.inbox === it.id);
        if (have) { if (have.status === "done" || have.status === "kept") closeInbox(have, have.status); continue; }
        const t = await SemisSync.rpc("semis_logi_desk_take", { p_id: it.id }).catch(() => null);
        if (!t || !t.ok || logs().some(e => e.inbox === it.id)) continue;
        const e = { id: uid("dk"), at: it.at || new Date().toISOString(), by: str(it.by, 40), inbox: it.id,
          file: { name: str(it.name, 160) || "file", size: Number(it.size) || 0, url: SemisSync.PUBLIC_PREFIX + it.path, type: kindOfName(it.name) },
          status: "reading", type: "", title: "", summary: "" };
        const v = V();
        v.log.unshift(e);
        if (v.log.length > LOG_MAX) v.log = v.log.slice(0, LOG_MAX);
        SeMIS.save(); repaint();
        reread(e.id);
      }
    } catch (er) { /* 다음 차례에 */ }
    inboxBusy = 0;
  }
  function remoteInbox() {
    if (canW()) pullInbox(true);
    else if (isOpen()) loadMine(true);
  }

  /* ── 화면: 확인 카드 ── */
  const opt = (v, lb, cur) => `<option value="${esc(v)}"${String(cur) === String(v) ? " selected" : ""}>${esc(lb)}</option>`;
  const fld = (lb, html, wide) => `<label class="dk-f${wide ? " dk-w" : ""}"><span>${esc(lb)}</span>${html}</label>`;
  const inp = (a, f, lb, type, wide, extra) => fld(lb, `<input${type ? ` type="${type}"` : ""} data-f="${f}" value="${esc(a[f] == null ? "" : a[f])}"${extra || ""}>`, wide);
  const sel = (a, f, lb, opts, re, wide) => fld(lb, `<select data-f="${f}"${re ? " data-re" : ""}>${opts}</select>`, wide);
  const ck = (a, f, lb) => `<label class="dk-ck"><input type="checkbox" data-f="${f}"${a[f] ? " checked" : ""}><span>${esc(lb)}</span></label>`;
  /* 이을 예약 선택지 · 합치기 칸 — 운송장 · 날짜 등을 고치면 그 자리만 다시 그린다(입력 중인 칸의 포커스를 지키려고) */
  function spOpts(a) {
    const B = SB(), sg = B.suggest(a), auto = B.autoPick(a);
    if (a.sp && a.sp !== "_new" && a.sp !== "none" && !sg.some(x => x.id === a.sp)) sg.unshift({ id: a.sp, label: B.label(a.sp) });
    return opt("", "선택", a.sp) + sg.map(x => opt(x.id, x.label + (x.id === auto ? " (추천)" : ""), a.sp)).join("") + opt("_new", "예약 대장에 새로 등록", a.sp) + opt("none", "잇지 않음", a.sp);
  }
  function spMerge(a) {
    if (!a.into) return "";
    const ic = (Array.isArray(D().secCases) ? D().secCases : []).find(x => x && x.id === a.into);
    return ck(a, "merge", "이 예약의 기존 기록에 합치기" + (ic ? " (" + [dot(ic.date), norm(ic.ref)].filter(Boolean).join(" ") + " 보고서)" : ""));
  }
  function spBody(a) {
    const docs = `<div class="dk-f dk-w"><span>구성 서류${a.dk ? "" : " — 확인 필요"}</span><div class="sx-docs">${SB().DOCS.map(([k, lb]) => ck(a, "d_" + k, lb)).join("")}</div></div>`;
    return docs + sel(a, "sp", "이을 특별보안검색 예약", spOpts(a), true, true) + `<div class="dk-w" data-sp-merge>${spMerge(a)}</div>`;
  }
  function actBody(a) {
    switch (a.k) {
      case "cert": {
        const ps = activeP().slice().sort((x, y) => String(x.name).localeCompare(String(y.name), "ko"));
        const c = courseOf(a.cid);
        const pid = a.pid === "_new" ? "" : a.pid;
        const calc = pid && c && isISO(a.date) && window.SemisTraining ? SemisTraining.previewExpire(pid, a.cid, a.date, "") : "";
        const dup = pid && dupRec(pid, a.cid, a.date);
        return sel(a, "pid", "이수자", ps.map(p => opt(p.id, p.name + (p.dept ? " · " + p.dept : ""), a.pid)).join("") + opt("_new", "새 인원 등록", a.pid), true)
          + (a.pid === "_new" ? inp(a, "name", "새 인원 이름") + inp(a, "emp", "사번") : "")
          + sel(a, "cid", "과정", opt("", "선택", a.cid) + courses().map(x => opt(x.id, x.name, a.cid)).join(""), true, true)
          + inp(a, "date", "수료일", "date", false, " data-re") + inp(a, "expire", "유효기한(이수증)", "date")
          + inp(a, "hours", "교육 시간", "number", false, ' min="0" step="0.5"') + inp(a, "org", "교육기관") + inp(a, "certNo", "이수증 번호")
          + (c && Number(c.cycle) > 0 ? ck(a, "sched", "다음 이수 기간 일정") : "")
          + `<p class="dk-note">${a.course ? "이수증: " + esc(a.course) : ""}${calc ? " · 계산 유효기한 " + esc(dot(calc)) : ""}${dup ? " · " + ui.chip("이미 등록된 기록", "amber") : ""}</p>`;
      }
      case "event":
        return inp(a, "title", "일정", "", true) + inp(a, "start", "시작일", "date") + inp(a, "end", "종료일", "date") + inp(a, "time", "시작", "time") + inp(a, "timeEnd", "종료", "time")
          + sel(a, "cat", "구분", Object.keys(CATS).map(k => opt(k, CATS[k][0], a.cat)).join(""))
          + sel(a, "area", "분야", opt("", "-", a.area) + AREAS.map(x => opt(x[0], x[1], a.area)).join(""), true)
          + fld("담당", `<input data-f="assignee" value="${esc(a.assignee)}" list="dk-dl-as" autocomplete="off">`)
          + inp(a, "place", "장소", "", true) + inp(a, "memo", "메모", "", true) + ck(a, "room", "회의실") + ck(a, "file", "원본 첨부");
      case "dissem":
        return (learnOk() ? sel(a, "to", "저장할 곳", opt("learn", "교육 전파 · 서명 (온라인 · 집체 서명)", a.to) + opt("paper", "전파 현황 (종이 회람)", a.to), true, true) : "")
          + (toLearn(a) ? inp(a, "title", "교육명", "", true) + sel(a, "lk", "구분", LN().KINDS.map(k => opt(k, k, a.lk)).join("")) + inp(a, "due", "기한", "date")
            : inp(a, "title", "전파 내용", "", true) + inp(a, "date", "전파일", "date") + sel(a, "kind", "구분", dissemKinds().map(k => opt(k, k, a.kind)).join(""))
              + inp(a, "src", "발신") + inp(a, "due", "기한", "date"));
      case "audit": {
        const isNew = a.auditId === "_new";
        return sel(a, "auditId", "수검", opt("_new", "새 수검 등록", a.auditId) + audits().slice(0, 40).map(x => opt(x.id, auditTitle(x) + (x.start ? " · " + dot(x.start) : ""), a.auditId)).join(""), true, true)
          + (isNew ? sel(a, "body", "구분", Object.keys(BODIES).map(k => opt(k, BODIES[k], a.body)).join("")) + inp(a, "org", "점검 기관") + inp(a, "kind", "점검 유형")
            + inp(a, "start", "시작일", "date") + inp(a, "end", "종료일", "date") : "")
          + `<div class="dk-w dk-finds">${(a.findings || []).map((f, i) => `<div class="dk-find" data-fi="${i}">
              <label class="dk-ck"><input type="checkbox" data-ff="on"${f.on ? " checked" : ""}><span class="sr-only">저장</span></label>
              <select data-ff="type" aria-label="지적 구분">${Object.keys(FTYPES).map(k => opt(k, FTYPES[k], f.type)).join("")}</select>
              <input data-ff="text" value="${esc(f.text)}" aria-label="지적 내용">
              <input data-ff="ref" value="${esc(f.ref)}" placeholder="근거" aria-label="근거 조항">
              <input type="date" data-ff="due" value="${esc(f.due)}" aria-label="조치 기한"></div>`).join("") || '<p class="dk-note">지적사항 없음 — 결과 문서만 붙입니다.</p>'}
            <button type="button" class="link-btn" data-fadd>${icon("plus", 14)}<span>지적 추가</span></button></div>`;
      }
      case "case": {
        const sp = a.type === "special" && SB();
        return sel(a, "type", "유형", opt("", "선택", a.type) + caseTypes().map(t => opt(t.id, t.label, a.type)).join(""), true) + inp(a, "date", "일자", "date")
          + inp(a, "ref", "운송장(MAWB)") + inp(a, "flight", "편명") + inp(a, "pcs", "수량") + inp(a, "uld", "ULD") + inp(a, "agent", "대리점")
          + inp(a, "shipper", "화주") + inp(a, "region", "지역") + inp(a, "start", "조업 시작", "time") + inp(a, "end", "조업 종료", "time")
          + (sp ? inp(a, "dep", "ICN 터미널 출발", "time") + inp(a, "arr", "ICN 터미널 도착", "time") : "")
          + inp(a, "by", "확인") + inp(a, "result", "처리 결과", "", true) + inp(a, "note", "비고", "", true)
          + (sp ? spBody(a) : "");
      }
      case "hc": {
        const t = tplOf(a.tid);
        return sel(a, "tid", "기록부 양식", opt("", "선택", a.tid) + templates().map(x => opt(x.id, x.name + " (" + (SemisSeclog.cycLabel ? SemisSeclog.cycLabel(x) : x.cycle) + ")", a.tid)).join(""), true, true)
          + inp(a, "date", "기록 날짜", "date", false, " data-re")
          + (t && t.cycle === "event" ? inp(a, "count", "건수", "number", false, ' min="1"') : sel(a, "result", "결과", opt("ok", "확인", a.result) + opt("ng", "이상", a.result)))
          + (t && t.cycle !== "event" && isISO(a.date) ? `<p class="dk-note">주기: ${esc(SemisSeclog.periodLabel(t, SemisSeclog.periodOf(t, a.date)))}</p>` : "");
      }
      case "shelf": {
        const ms = shelfMods(), m = ms.find(x => x.mod === a.mod);
        return sel(a, "mod", "화면", opt("", "선택", a.mod) + ms.map(x => opt(x.mod, x.label, a.mod)).join(""), true)
          + sel(a, "grp", "묶음", opt("", "선택", a.grp) + (m ? m.groups.map(g => opt(g.id, g.label, a.grp)).join("") : ""))
          + inp(a, "title", "문서 이름", "", true) + inp(a, "date", "문서 일자", "date") + inp(a, "org", "기관") + ck(a, "ssi", "민감보안정보");
      }
      case "cx": return cxBody(a);
      case "imp":
        return (a.n ? `<ul class="dk-impl">${(a.lines || []).map(l => `<li>${esc(l)}</li>`).join("")}</ul>` : `<p class="dk-note">지금 자료와 같습니다. 바뀐 것이 없습니다.</p>`)
          + (a.danger ? `<p class="dk-note">${ui.chip("확인", "amber")} 지워지거나 바뀌는 값이 있습니다. 위 내용을 보고 저장하세요.</p>` : "");
      case "task":
        return fld("내용", `<textarea data-f="t" rows="2" maxlength="300">${esc(a.t)}</textarea>`, true) + inp(a, "due", "날짜", "date") + inp(a, "time", "시각", "time")
          + inp(a, "place", "장소", "", true) + fld("담당", `<input data-f="who" value="${esc(a.who)}" list="dk-dl-as" autocomplete="off">`) + inp(a, "teams", "관련 팀")
          + inp(a, "memo", "메모", "", true) + ck(a, "file", "원본 첨부");
      default: return "";
    }
  }
  /* 저장할 곳 한 줄 요약 — 무엇이 어디에 들어가는지만 */
  function rowSub(a) {
    const d = (s) => (isISO(s) ? dot(s) : "");
    switch (a.k) {
      case "cert": {
        const p = a.pid === "_new" ? null : people().find(x => x.id === a.pid);
        const c = courseOf(a.cid);
        return [p ? p.name : (norm(a.name) ? norm(a.name) + "(새 인원)" : "이수자 미정"), c ? c.name : (a.course || "과정 미정"), a.date ? "수료 " + d(a.date) : ""].filter(Boolean).join(" · ")
          + (a.sched ? " · 다음 교육 일정 포함" : "");
      }
      case "event": return [d(a.start) + (isISO(a.end) && a.end > a.start ? "~" + d(a.end) : "") + (isHM(a.time) ? " " + a.time : ""), norm(a.title), a.assignee ? "담당 " + norm(a.assignee) : ""].filter(Boolean).join(" · ");
      case "dissem": return [toLearn(a) ? a.lk : d(a.date), norm(a.title)].filter(Boolean).join(" · ");
      case "audit": {
        const au = a.auditId !== "_new" ? audits().find(x => x.id === a.auditId) : null;
        const n = (a.findings || []).filter(f => f.on && norm(f.text)).length;
        return (au ? auditTitle(au) : "새 수검 · " + [norm(a.org), norm(a.kind)].filter(Boolean).join(" ")) + " · 지적 " + n + "건";
      }
      case "case": { const t = caseTypes().find(x => x.id === a.type); return [t ? t.label : "유형 미정", d(a.date), norm(a.ref)].filter(Boolean).join(" · ") + (a.type === "special" && SB() ? " → " + spSay(a) : ""); }
      case "hc": { const t = tplOf(a.tid); return [t ? t.name : "양식 미정", d(a.date), t && t.cycle === "event" ? (Number(a.count) || 1) + "건" : a.result === "ng" ? "이상" : "확인"].filter(Boolean).join(" · "); }
      case "shelf": {
        const m = shelfMods().find(x => x.mod === a.mod);
        return [(m ? m.label : "화면 미정") + (a.grp && window.SemisDocs ? " › " + SemisDocs.labelOf(a.mod, a.grp) : ""), norm(a.title)].filter(Boolean).join(" · ") + (a.ssi ? " · 민감보안정보" : "");
      }
      case "task": return [d(a.due) + (isISO(a.due) && isHM(a.time) ? " " + a.time : ""), norm(a.t), norm(a.who) ? "담당 " + norm(a.who) : ""].filter(Boolean).join(" · ");
      case "imp": return a.n ? String((a.lines || [])[0] || "") : "바뀐 것 없음";
      case "cx": {
        const pl = a.pl, on = pl.items.filter(i => i.on);
        const lb = pl.isNew ? "업무 연락처 › 새 구역 " + (norm(pl.newName) || "") : pl.targetLabel;
        return lb + " · " + (on.length ? on.length + "건 — " + SemisContactIn.summary({ items: on }) : "고른 항목 없음");
      }
      default: return "";
    }
  }
  /* 연락처 대조 — 묶음(바뀜 · 파일에 없음 · 다른 화면 · 새로 · 빈 칸 채움)마다 체크. 새로 · 채움이 많으면 접어 둔다 */
  const CX_ORDER = ["chg", "del", "also", "add", "fill"];
  const CX_HINT = { del: "체크한 줄은 목록에서 지웁니다", also: "같은 사람의 옛 번호 · 메일" };
  function cxBody(a) {
    const pl = a.pl, ts = SemisContactIn.targets(a.parsed);
    const head = sel(a, "target", "저장할 곳", ts.map(t => opt(t.id, t.label, pl.isNew ? "_new" : pl.target)).join(""), true, true)
      + (pl.isNew ? fld("새 구역 이름", `<input data-f="newName" value="${esc(pl.newName || "")}" maxlength="40">`, true) : "")
      + (pl.partial && pl.items.some(i => i.sec === "del") ? `<p class="dk-note">${pl.kind === "roster" ? "파일이 이 파트 · 소속의 일부만 담고 있어" : "파일이 이 구역의 일부만 담고 있어"} '파일에 없음'은 체크하지 않았습니다.</p>` : "");
    if (!pl.items.length) return head + `<p class="dk-note">지금 자료와 같습니다. 바뀐 것이 없습니다.</p>`;
    const li = (i) => `<li><label class="dkx-i${i.warn ? " is-warn" : ""}"><input type="checkbox" data-ci="${esc(i.id)}"${i.on ? " checked" : ""}>
      <span class="dkx-w"><b>${esc(i.who)}</b><span class="dkx-f">${esc(i.what)}</span></span>
      <span class="dkx-v">${i.from ? `<s>${esc(i.from)}</s>` : ""}${i.from && i.to ? `<span aria-hidden="true">→</span><span class="sr-only">에서</span>` : ""}${i.to ? `<span>${esc(i.to)}</span>` : ""}${i.warn ? ui.chip(i.warn, "amber") : ""}</span></label></li>`;
    return head + CX_ORDER.map(k => {
      const xs = pl.items.filter(i => i.sec === k);
      if (!xs.length) return "";
      const n = xs.filter(i => i.on).length, fold = (k === "add" || k === "fill") && xs.length > 6;
      const list = `<ul class="dkx-l">${xs.map(li).join("")}</ul>`;
      return `<section class="dkx-sec" data-sec="${k}"><div class="dkx-h"><label class="dkx-all"><input type="checkbox" data-cs="${k}"${n === xs.length ? " checked" : ""}${n && n < xs.length ? ' data-mixed="1"' : ""}>
        <b>${esc(SemisContactIn.SEC[k])}</b><span class="mono">${n === xs.length ? xs.length : n + " / " + xs.length}</span></label>${CX_HINT[k] ? `<small>${esc(CX_HINT[k])}</small>` : ""}</div>
        ${fold ? `<details class="dkx-d"><summary>${xs.length}건 보기</summary>${list}</details>` : list}</section>`;
    }).join("");
  }
  function actHTML(e, a) {
    const msg = a.on ? check(a) : "";
    const dup = a.k === "cert" && a.pid !== "_new" && dupRec(a.pid, a.cid, a.date);
    const olds = a.k === "shelf" && a.on && shelfOk(a.mod, a.grp) ? olderOf(a, e) : 0;
    const fx = (fixOpen[e.id] || {})[a.id];
    const open = !!fx || !!msg || (fx === undefined && (a.k === "imp" || (a.k === "cx" && a.pl.items.some(i => i.sec === "chg" || i.sec === "del" || i.sec === "also" || i.warn))));
    return `<div class="dkc-row${a.on ? " on" : ""}" data-aid="${esc(a.id)}">
      <div class="dkc-rh"><label class="dkc-ck"><input type="checkbox" data-f="on"${a.on ? " checked" : ""}>
        <span class="dkc-rt"><b>${esc(saveOf(a))}</b><small>${esc(rowSub(a))}</small></span></label>
        ${dup ? ui.chip("이미 등록된 기록", "amber") : ""}${olds ? ui.chip("이전 판 " + olds + "건", "amber") : ""}${msg ? `<span class="dkc-need">${icon("alert", 14)}${esc(msg)}</span>` : ""}
        <button type="button" class="btn btn-ghost dkc-fix" data-fix aria-expanded="${open}">${icon(open ? "chevup" : "edit", 16)}<span>${open ? "접기" : "고치기"}</span></button></div>
      <div class="dk-ab${a.k === "cx" || a.k === "imp" ? " dkx" : ""}"${open ? "" : " hidden"}>${actBody(a)}</div></div>`;
  }
  /* 한 문장 확인 — 판독 결과에서 핵심 값만 강조 */
  function cxSay(a, title, k) {
    const c = SemisContactIn.summary({ items: a.pl.items }), cnt = a.pl.counts || {};
    const ps = a.parsed.src === "rosterxls" ? (a.parsed.rx && a.parsed.rx.people || []).length : a.parsed.rows.filter(x => x.kind === "person").length;
    const sh = a.parsed.rows.filter(x => x.kind === "shared").length;
    return (title ? k(title) + " " : "") + (a.parsed.src === "rosterxls" ? "인원 현황" : "연락처") + " 명단입니다. " + k(ps + "명") + (sh ? " · 공용 " + k(sh + "곳") : "") + "을 읽었습니다."
      + (a.pl.items.length ? " " + k(a.pl.isNew ? "업무 연락처 › 새 구역" : a.pl.targetLabel) + " 자료와 대조하니 " + c + "입니다." : " 지금 자료와 같습니다.")
      + (cnt.chg || cnt.del || cnt.also ? " 바뀌는 값과 지울 줄을 확인해 주세요." : "");
  }
  function sayHTML(e, acts) {
    const cxa = acts.find(a => a.k === "cx");
    const k = (s) => `<mark class="dkc-k">${esc(s)}</mark>`;
    if (e.cx && cxa) {
      const n = acts.filter(a => a.on).length;
      return `<div class="dkc-say"><span class="dkc-owl" aria-hidden="true">${window.SemisOwl ? SemisOwl.svg("idle", 36) : ""}</span><div><p class="dkc-s">${cxSay(cxa, e.cx.title, k)}${n ? " 아래 " + k(n + "곳") + "에 저장할까요?" : ""}</p>
        <p class="dkc-sum">표를 바로 읽었습니다(AI 사용 안 함).</p></div></div>`;
    }
    const ima = acts.filter(a => a.k === "imp");
    if (Array.isArray(e.imp) && e.imp.length && ima.length) {
      const a = ima[0], n = acts.filter(x => x.on).length;
      const s = k(impName(a.label)) + " " + (a.noun || "표") + "입니다. " + (a.n ? "지금 자료와 대조한 결과입니다." : "지금 자료와 같습니다. 바뀐 것이 없습니다.")
        + (n ? " 아래 " + k(n + "곳") + "에 저장할까요?" : " 저장할 것이 없으면 '보관만 하기'를 누르세요.");
      return `<div class="dkc-say"><span class="dkc-owl" aria-hidden="true">${window.SemisOwl ? SemisOwl.svg("idle", 36) : ""}</span><div><p class="dkc-s">${s}</p>
        <p class="dkc-sum">${a.noun ? "파일을" : "표를"} 바로 읽었습니다(AI 사용 안 함).${a.note ? " " + esc(a.note) : ""}</p></div></div>`;
    }
    const ai = e.ai;
    if (!ai) return "";
    let s = "";
    const T = ai.type;
    if (T === "cert" && ai.certs.length) {
      const c = ai.certs[0], cr = courseOf(c.cid);
      s = k(c.name || "이름 미상") + "님의 " + k((cr && cr.name) || c.course || "교육") + " 이수증입니다." + (c.date ? " 수료일은 " + k(dot(c.date)) + "입니다." : "")
        + (ai.certs.length > 1 ? " 이 문서에 " + k(ai.certs.length + "명") + "이 있습니다." : "");
    } else if (T === "notice" && ai.events.length) {
      const v = ai.events[0];
      s = k(v.title) + " — " + k(dot(v.start) + (v.time ? " " + v.time : "")) + " 일정이 있는 문서입니다.";
    } else if (T === "dissem" && ai.dissem) s = k(ai.dissem.title) + " 전파 통보입니다." + (ai.dissem.due ? " 기한은 " + k(dot(ai.dissem.due)) + "입니다." : "");
    else if (T === "audit" && ai.audit) {
      const n = ai.audit.findings.length;
      s = k([ai.audit.org || ai.org, ai.audit.kind].filter(Boolean).join(" ") || "점검") + " 결과입니다." + (n ? " 지적사항 " + k(n + "건") + "이 있습니다." : "");
    } else if (T === "special" && ai.case) {
      const t = caseTypes().find(x => x.id === ai.case.type);
      s = k(t ? t.label : "보안 처리") + " 보고서입니다." + (ai.case.date ? " 처리일은 " + k(dot(ai.case.date)) + "입니다." : "");
      const ca = acts.find(x => x.k === "case" && x.type === "special");
      if (ca && SB()) {
        const d = docsAct(ca), miss = d ? SB().DOCS.filter(([kk]) => !d[kk]) : [];
        s += !d ? " 구성 서류(활동보고서 · 검색 결과 · 수출신고필증)를 확인해 주세요."
          : miss.length ? " " + k(miss.map(x => x[1]).join(" · ")) + "이 빠져 있어 특별보안검색에는 " + k("미완료") + "로 표시됩니다."
          : " 서류 3종이 모두 있습니다.";
        if (ca.sp && ca.sp !== "_new" && ca.sp !== "none") s += " " + k(SB().label(ca.sp, true)) + " 예약에 잇습니다.";
        else if (!ca.sp) s += " 이을 예약을 골라 주세요.";
      }
    }
    else if (T === "hardcopy" && ai.hardcopy) { const t = tplOf(ai.hardcopy.tid); s = k(t ? t.name : "기록부") + " 스캔입니다."; }
    else if (T === "contact" && cxa) s = cxSay(cxa, ai.title, k);
    else s = ai.title ? k(ai.title) + " 문서입니다." : "";
    const n = acts.filter(a => a.on).length;
    s += n ? " 아래 " + k(n + "곳") + "에 저장할까요?" : " 저장할 곳을 고르거나 '보관만 하기'를 누르세요.";
    return `<div class="dkc-say"><span class="dkc-owl" aria-hidden="true">${window.SemisOwl ? SemisOwl.svg("idle", 36) : ""}</span><div><p class="dkc-s">${s}</p>${ai.summary ? `<p class="dkc-sum">${esc(ai.summary)}</p>` : ""}</div></div>`;
  }
  function itemHTML(e) {
    const b = busy[e.id];
    const st = b === "read" || e.status === "reading" ? (stale(e) ? ["읽기 멈춤", "red"] : ST.reading) : b === "apply" ? ["저장 중", "amber"] : ST[e.status] || ST.wait;
    const ty = TYPES[e.type];
    const acts = e.status === "wait" && !b ? draftOf(e) : [];
    const lock = !!b || e.status === "reading" && !stale(e);
    const n = acts.filter(a => a.on).length;
    return `<article class="dk-item dkc" data-dk="${esc(e.id)}">
      <header class="dk-ih">${icon("doc", 18)}<a class="nb-file dk-fn" href="${esc(e.file.url)}" target="_blank" rel="noopener" data-name="${esc(e.file.name)}">${esc(e.file.name)}</a>
        <small class="mono">${esc(fmtSize(e.file.size))}</small>${e.inbox ? ui.chip("직원 접수", "blue") : ""}${ty ? ui.chip(ty[0], ty[1]) : ""}${ui.chip(st[0], st[1])}<span class="spacer"></span>
        <small class="dk-by">${esc(dot(String(e.at || "").slice(0, 10)))} ${esc(e.by || "")}</small>
        <button type="button" class="icon-btn dkc-more" data-do="more" aria-label="${esc(e.file.name)} 더보기" title="더보기"${lock ? " disabled" : ""}>${icon("more", 20)}</button></header>
      ${e.status === "wait" && !b ? sayHTML(e, acts) : ""}
      ${e.status === "reading" || b === "read" ? `<p class="dkc-wait">${stale(e) ? "읽기가 멈췄습니다. 더보기(…) › '다시 읽기'를 눌러 주세요." : "내용을 읽고 있습니다. 창을 닫아도 계속 읽습니다."}</p>` : ""}
      ${e.err ? `<p class="${e.info ? "dkc-info" : "dk-err"}" role="${e.info ? "note" : "alert"}">${icon(e.info ? "info" : "alert", 16)}<span>${esc(e.err)}</span></p>` : ""}
      ${acts.length ? `<div class="dkc-acts">${acts.map(a => actHTML(e, a)).join("")}</div>` : ""}
      ${e.status === "wait" && !b ? `<div class="dkc-add"><span>저장할 곳 추가</span>
        <button type="button" class="link-btn" data-add="event">${icon("plus", 14)}<span>일정</span></button>
        <button type="button" class="link-btn" data-add="cert">${icon("plus", 14)}<span>이수 기록</span></button>
        <button type="button" class="link-btn" data-add="shelf">${icon("plus", 14)}<span>문서함</span></button>${tasksOk() ? `
        <button type="button" class="link-btn" data-add="task">${icon("plus", 14)}<span>할 일</span></button>` : ""}</div>
      <footer class="dkc-foot">
        <button type="button" class="btn btn-ghost dkc-keep" data-do="keep"${lock ? " disabled" : ""}>보관만 하기</button><span class="spacer"></span>
        <button type="button" class="btn btn-primary dkc-go" data-do="apply"${lock || !n ? " disabled" : ""}>${icon("check", 18)}<span>이대로 저장${n ? " · " + n + "곳" : ""}</span></button></footer>` : ""}</article>`;
  }

  /* ── 패널 ── */
  let tab = "up";
  const pending = () => logs().filter(e => e.status === "wait" || e.status === "reading");
  const reading = () => logs().filter(e => (e.status === "reading" && !stale(e)) || busy[e.id] === "read").length + temp.length;
  function headPatch() {
    if (!canW()) {
      const n = minePending();
      return { sub: SUB, mascot: mood || (temp.length ? "thinking" : "idle"),
        tabs: [{ id: "up", label: "올리기" }, { id: "mine", label: "내가 올린 문서", badge: n || "" }] };
    }
    const n = pending().length, r = reading();
    return {
      sub: [r ? "내용 확인 중 " + r : "", n ? "확인 대기 " + n : ""].filter(Boolean).join(" · ") || SUB,
      mascot: mood || (r ? "thinking" : "idle"),
      tabs: [{ id: "up", label: "올리기 · 확인", badge: n || "" }, { id: "log", label: "올린 문서 기록" }]
    };
  }
  function open(t) {
    if (!canUse()) { toast("이 계정은 접수 카운터를 쓸 수 없습니다.", true); return null; }
    const tabs = canW() ? ["up", "log"] : ["up", "mine"];
    if (tabs.indexOf(t) >= 0) tab = t;
    if (tabs.indexOf(tab) < 0) tab = "up";
    if (canW()) pullInbox(); else loadMine();
    return SeMIS.ui.panel(Object.assign({
      id: PID, title: TITLE, tab, cls: "pnl-desk",
      onTab: (x) => { tab = x; if (x === "mine") loadMine(); }, render: paint,
      actions: SeMIS.isAdmin() ? '<button type="button" class="btn btn-ghost btn-sm ph-rare" data-dk-areas>' + SeMIS.icon("users", 16) + '<span>분야별 담당</span></button>' : "",
      onActs: (box) => { const b = box.querySelector("[data-dk-areas]"); if (b) b.onclick = areasForm; },
      print: () => TITLE + " — " + (tab === "mine" ? "내가 올린 문서" : "올린 문서 기록")
    }, headPatch()));
  }
  const close = () => { if (window.SemisPanel) SemisPanel.close(PID); };
  const isOpen = () => !!(window.SemisPanel && SemisPanel.isOpen(PID));

  function logRows() {
    return logs().filter(e => e.status !== "wait" && e.status !== "reading" && (!filterS || e.status === filterS)).slice(0, 200);
  }
  function logHTML() {
    const rs = logRows();
    const segs = [["", "전체"], ["done", "저장됨"], ["kept", "보관"]];
    return `<div class="toolbar no-print"><div class="seg" role="group" aria-label="처리 상태">${segs.map(([v, lb]) => `<button type="button" class="seg-btn" data-dks="${v}" aria-pressed="${filterS === v}">${lb}</button>`).join("")}</div>
        <span class="spacer"></span><small class="dk-cnt">${rs.length}건</small></div>
      ${rs.length ? `<div class="table-wrap"><table class="tbl dk-tbl"><thead><tr><th>올린 날</th><th>파일</th><th>구분</th><th>제목</th><th>저장한 곳</th><th>처리</th></tr></thead>
      <tbody>${rs.map(e => { const ty = TYPES[e.type]; return `<tr>
        <td class="mono">${esc(dot(String(e.at || "").slice(0, 10)))}<div class="cell-sub">${esc(e.by || "")}${e.inbox ? " · 직원 접수" : ""}</div></td>
        <td><a class="nb-file" href="${esc(e.file.url)}" target="_blank" rel="noopener" data-name="${esc(e.file.name)}">${esc(e.file.name)}</a></td>
        <td>${ty ? ui.chip(ty[0], ty[1]) : "-"}</td><td data-role="title">${esc(e.title || "-")}</td>
        <td>${(e.acts || []).length ? (e.acts || []).map(a => `<button type="button" class="dk-go" data-go="${esc(a.route || "")}">${esc(a.label)}</button>`).join("") : '<span class="cell-sub">보관</span>'}${canUndo(e) && canW() ? `<button type="button" class="link-btn dk-undo no-print" data-undo="${esc(e.id)}">되돌리기</button>` : ""}</td>
        <td class="mono">${esc(dot(String(e.doneAt || "").slice(0, 10)))}<div class="cell-sub">${esc(e.doneBy || "")}</div></td></tr>`; }).join("")}</tbody></table></div>`
        : ui.empty("올린 문서 기록이 없습니다.")}`;
  }
  function mineHTML(all) {
    if (!Array.isArray(mine)) return `<p class="dkc-wait">불러오는 중입니다…</p>`;
    const rs = all ? mine : mine.slice(0, 5);
    if (!rs.length) return all ? ui.empty("아직 올린 문서가 없습니다.") : "";
    const row = (x) => { const s = MST[x.status] || MST.new; return `<tr>
        <td class="mono">${esc(dot(String(x.at || "").slice(0, 10)))}</td>
        <td data-role="title">${esc(x.name || "")}</td>
        <td>${ui.chip(s[0], s[1])}</td>
        <td>${esc(x.status === "done" ? (x.result || "저장됨") : x.status === "back" ? "처리하지 않음 — 필요하면 안전보안파트에 문의" : x.status === "kept" ? "문서만 보관" : "")}</td>
        <td class="td-act">${x.status === "new" ? `<button type="button" class="link-btn danger" data-cancel="${esc(x.id)}">올리기 취소</button>` : esc(dot(String(x.done_at || "").slice(0, 10)))}</td></tr>`; };
    return `${all ? "" : `<h3 class="dkc-h">내가 올린 문서 <small>최근 ${rs.length}건</small></h3>`}
      <div class="table-wrap"><table class="tbl dk-tbl"><thead><tr><th>올린 날</th><th>파일</th><th>상태</th><th>처리 결과</th><th>처리일</th></tr></thead>
      <tbody>${rs.map(row).join("")}</tbody></table></div>
      ${!all && mine.length > rs.length ? `<button type="button" class="link-btn" data-tab-mine>${mine.length}건 모두 보기</button>` : ""}`;
  }
  function stepsHTML() {
    const hq = canW();
    const r = hq ? reading() : temp.length, w = hq ? pending().filter(e => e.status === "wait").length : 0;
    const cur = r ? 2 : w ? 3 : 1;
    const names = hq ? ["파일 올리기", "내용 확인 중", "확인하고 저장"] : ["파일 올리기", "안전보안파트 확인", "알맞은 화면에 저장"];
    return `<ol class="dkc-steps" aria-label="진행 단계">${names.map((nm, i) => {
      const k = i + 1, done = hq && k < cur, now = hq ? k === cur : k === 1;
      return `<li class="${done ? "is-done" : ""}${now ? " is-now" : ""}"${now ? ' aria-current="step"' : ""}><span class="dkc-n" aria-hidden="true">${done ? icon("check", 16) : k}</span><span>${esc(nm)}</span></li>`;
    }).join("")}</ol>${hq && r ? '<p class="dkc-note">창을 닫아도 계속 읽습니다. 다 되면 접수 카운터 숫자로 알려 드립니다.</p>' : ""}`;
  }
  function upHTML() {
    const hq = canW();
    const pd = hq ? pending() : [];
    const asNames = (SeMIS.assignees ? SeMIS.assignees() : []).map(a => a.name);
    return stepsHTML() + `<section class="dkc-drop no-print" id="dk-drop">
          <span class="dk-dico">${icon("up", 28)}</span>
          <div class="dk-dt"><b>파일을 여기에 놓으세요</b><small>PDF · 사진 · 한글 · 워드 · 엑셀 · 파워포인트 — 어느 화면에서든 끌어다 놓아도 됩니다</small>
            <small class="dk-pst">화면 캡처는 <kbd>${isMac() ? "⌘ V" : "Ctrl V"}</kbd> 로 붙여넣기</small></div>
          <div class="dk-db"><button type="button" class="btn btn-primary dkc-pick" id="dk-pick">${icon("plus", 18)}<span>파일 고르기</span></button>
            <button type="button" class="btn btn-ghost dk-cam" id="dk-cam">${icon("image", 18)}<span>사진 찍기</span></button></div>
          <input type="file" id="dk-file" multiple hidden><input type="file" id="dk-photo" accept="image/*" capture="environment" hidden></section>
        <ul class="dkc-ex no-print" aria-label="올리면 이렇게 정리됩니다">
          <li><b>교육 이수증</b><span>교육 기록 + 다음 교육 일정</span></li>
          <li><b>공문 · 회의 통보</b><span>일정</span></li>
          <li><b>점검 결과</b><span>수검 · 지적사항</span></li>
          <li><b>연락처 · 명단 엑셀</b><span>업무 연락처 · 인원 관리</span></li></ul>`
      + (temp.length || pd.length ? `<section class="dk-queue" aria-label="확인 대기">
          ${temp.map(t => `<article class="dk-item is-up"><header class="dk-ih">${icon("doc", 18)}<span class="dk-fn">${esc(t.name)}</span><small class="mono">${esc(fmtSize(t.size))}</small>${ui.chip("올리는 중", "amber")}</header></article>`).join("")}
          ${pd.map(itemHTML).join("")}</section>`
        : hq ? `<div class="dk-none"><span class="dk-owl"></span><p>확인할 문서가 없습니다.</p></div>` : "")
      + (hq ? "" : `<section class="dkc-mine">${mineHTML(false)}</section>`)
      + `<datalist id="dk-dl-as">${asNames.map(n => `<option value="${esc(n)}"></option>`).join("")}</datalist>`;
  }
  function paint(body, h) {
    body.innerHTML = tab === "log" ? `<section class="dk-log" id="dk-log">${logHTML()}</section>`
      : tab === "mine" ? `<section class="dk-log">${mineHTML(true)}</section>` : upHTML();
    const pb = h && h.el ? h.el.querySelector(".pnl-print") : null;
    if (pb) pb.hidden = tab === "up";
    const ow = body.querySelector(".dk-owl");
    if (ow && window.SemisOwl) SemisOwl.mount(ow, { size: 96, state: "idle" });
    wire(body);
    const raf = window.requestAnimationFrame || ((f) => setTimeout(f, 16));
    if (SeMIS.tidyTables) raf(() => SeMIS.tidyTables(body));
  }
  function setField(a, el) {
    const f = el.dataset.f;
    let v = el.type === "checkbox" ? el.checked : el.value;
    if (f === "area") a.assignee = areaNames(v);
    if (f === "place" && ROOM(v)) a.room = true;
    if (f === "mod") a.grp = "";
    if (f === "cid") { const c = courseOf(v); a.sched = !!(c && Number(c.cycle) > 0); }
    if (a.k === "cx" && f === "target") { const nm = a.pl.newName; a.pl = SemisContactIn.plan(a.parsed, { target: v, newName: nm }); }
    if (a.k === "cx" && f === "newName") { a.pl.newName = String(v).slice(0, 40); return; }
    a[f] = v;
    if (a.k === "case") {
      if (f === "sp") { a.spPick = true; a.merge = undefined; }
      if (/^d_(rpt|res|exp)$/.test(f)) a.dk = true;
      caseSp(a);
    }
  }
  function wire(root) {
    const dz = $("#dk-drop", root);
    if (dz) {
      const fi = $("#dk-file", root), ph = $("#dk-photo", root);
      $("#dk-pick", root).onclick = (ev) => { ev.stopPropagation(); fi.click(); };
      $("#dk-cam", root).onclick = (ev) => { ev.stopPropagation(); ph.click(); };
      dz.onclick = (ev) => { if (!ev.target.closest("button")) fi.click(); };
      [fi, ph].forEach(i => { i.onchange = () => { const l = Array.from(i.files || []); i.value = ""; intake(l); }; });
      dz.addEventListener("dragover", (ev) => { ev.preventDefault(); dz.classList.add("on"); });
      dz.addEventListener("dragleave", () => dz.classList.remove("on"));
      dz.addEventListener("drop", (ev) => { ev.preventDefault(); dz.classList.remove("on"); dragOff(); intake(Array.from((ev.dataTransfer && ev.dataTransfer.files) || [])); });
    }
    const ar = $("#dk-areas", root); if (ar) ar.onclick = areasForm;
    $$("[data-dks]", root).forEach(b => b.onclick = () => { filterS = b.dataset.dks; if (isOpen()) SemisPanel.refresh(PID); });
    $$("[data-go]", root).forEach(b => b.onclick = () => { if (!b.dataset.go) return; close(); SeMIS.navigate(b.dataset.go); });
    $$("[data-undo]", root).forEach(b => b.onclick = () => confirmModal("이 문서로 저장한 " + (Array.isArray((findLog(b.dataset.undo) || {}).iundo) ? "표 자료" : "연락처") + "를 저장 전으로 되돌립니다. 그 사이 다른 사람이 고친 칸은 그대로 둡니다.", () => undoLog(b.dataset.undo)));
    $$("[data-cancel]", root).forEach(b => b.onclick = () => cancelMine(b.dataset.cancel));
    $$("[data-tab-mine]", root).forEach(b => b.onclick = () => SemisPanel.setTab(PID, "mine"));
    $$(".dk-item[data-dk]", root).forEach(wireItem);
  }
  function wireItem(card) {
    const id = card.dataset.dk, e = findLog(id);
    if (!e) return;
    const repaintCard = (focusSel) => {
      const n = document.createElement("div");
      n.innerHTML = itemHTML(findLog(id) || e);
      const nc = n.firstElementChild;
      card.replaceWith(nc);
      wireItem(nc);
      if (focusSel) { const f = nc.querySelector(focusSel); if (f) { try { f.focus(); } catch (er) { /* 포커스 불가 */ } } }
    };
    const onEdit = (ev) => {
      const el = ev.target, box = el.closest("[data-aid]");
      if (!box) return;
      const a = (drafts[id] || []).find(x => x.id === box.dataset.aid);
      if (!a) return;
      if (el.dataset.ff) {
        const fr = el.closest("[data-fi]"), f = a.findings && a.findings[Number(fr.dataset.fi)];
        if (f) f[el.dataset.ff] = el.type === "checkbox" ? el.checked : el.value;
        return;
      }
      if ((el.dataset.ci || el.dataset.cs) && a.k === "cx") {
        if (ev.type !== "change") return;
        if (el.dataset.ci) { const it = a.pl.items.find(i => i.id === el.dataset.ci); if (it) it.on = el.checked; }
        else a.pl.items.forEach(i => { if (i.sec === el.dataset.cs) i.on = el.checked; });
        repaintCard('[data-aid="' + a.id + '"] [data-' + (el.dataset.ci ? 'ci="' + el.dataset.ci : 'cs="' + el.dataset.cs) + '"]');
        return;
      }
      if (!el.dataset.f) return;
      setField(a, el);
      if (ev.type === "change" && a.k === "case" && a.type === "special" && SB() && /^(date|ref|flight|uld|agent|shipper|dep)$/.test(el.dataset.f)) {
        const sp = box.querySelector('select[data-f="sp"]'), mg = box.querySelector("[data-sp-merge]");
        if (sp) sp.innerHTML = spOpts(a);
        if (mg) mg.innerHTML = spMerge(a);
      }
      if (ev.type === "change" && (el.hasAttribute("data-re") || el.dataset.f === "on" || el.dataset.f === "area" || /^d_/.test(el.dataset.f)))
        repaintCard('[data-aid="' + a.id + '"] [data-f="' + el.dataset.f + '"]');
      else if (ev.type === "change") {          // 요약 줄 · 확인 문장만 새로
        const sub = box.querySelector(".dkc-rt small");
        if (sub) sub.textContent = rowSub(a);
      }
    };
    card.addEventListener("input", onEdit);
    card.addEventListener("change", onEdit);
    $$("[data-mixed]", card).forEach(i => { i.indeterminate = true; });
    $$("[data-fix]", card).forEach(b => b.onclick = () => {
      const aid = b.closest("[data-aid]").dataset.aid;
      const m = fixOpen[id] = fixOpen[id] || {};
      m[aid] = b.getAttribute("aria-expanded") !== "true";
      repaintCard('[data-aid="' + aid + '"] [data-fix]');
    });
    $$("[data-fadd]", card).forEach(b => b.onclick = () => {
      const a = (drafts[id] || []).find(x => x.id === b.closest("[data-aid]").dataset.aid);
      if (a) { (a.findings = a.findings || []).push({ on: true, type: "obs", ref: "", text: "", due: "" }); repaintCard(); }
    });
    $$("[data-add]", card).forEach(b => b.onclick = () => {
      const ds = draftOf(e), k = b.dataset.add, ai = e.ai || null;
      let a;
      const fileOn = !isCap(e.file && e.file.name);
      if (k === "event") a = eventAct({ title: (ai && ai.title) || "", start: (ai && ai.date) || todayISO(), end: "", time: "", timeEnd: "", place: "", cat: "other", area: "", memo: "" }, true, fileOn);
      else if (k === "cert") a = certAct({ name: "", emp: "", cid: "", date: "", expire: "", org: "", certNo: "", hours: null, course: "" }, true);
      else if (k === "task") a = taskAct({ t: (ai && ai.title) || "", file: fileOn }, true);
      else a = shelfAct(guessShelf(ai, e.file && e.file.name), true, ai);
      ds.push(a);
      (fixOpen[id] = fixOpen[id] || {})[a.id] = true;
      repaintCard('[data-aid="' + a.id + '"] [data-fix]');
    });
    $$("[data-do]", card).forEach(b => b.onclick = () => {
      const d = b.dataset.do;
      if (d === "apply") apply(id); else if (d === "keep") keep(id); else if (d === "more") moreSheet(e, b);
    });
  }
  function moreSheet(e, from) {
    const canRe = e.file.type !== "legacy" && e.file.type !== "other";
    const items = [];
    if (canRe) items.push({ label: "다시 읽기", icon: icon("refresh"), run: () => reread(e.id) });
    items.push({ label: "원본 보기", icon: icon("eye"), run: () => { const a = document.querySelector('[data-dk="' + e.id + '"] .dk-fn'); if (a) a.click(); } });
    items.push({ label: e.inbox ? "처리하지 않고 지우기(반려)" : "지우기", icon: icon("trash"), danger: true, run: () => drop(e.id) });
    SeMIS.actionSheet(items, { title: e.file.name }, from);
  }
  function areasForm() {
    if (!SeMIS.isAdmin()) return;   // 분야별 일정 담당은 설정 — 시스템관리자
    const m = isObj(V().cfg.areas) ? V().cfg.areas : {};
    openModal(`<h3>분야별 담당</h3>
      ${AREAS.map(([k, lb]) => `<div class="form-row"><label for="dk-a-${k}">${esc(lb)}</label><input id="dk-a-${k}" value="${esc(m[k] || "")}" list="dk-dl-as" autocomplete="off" placeholder="이름, 이름"></div>`).join("")}
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="cancel">취소</button><button type="button" class="btn btn-primary" data-act="ok">저장</button></div>`);
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    $("#modal-box [data-act=ok]").onclick = () => {
      const o = {};
      AREAS.forEach(([k]) => { const v = norm($("#dk-a-" + k).value); if (v) o[k] = v; });
      V().cfg.areas = o;
      SeMIS.save(); closeModal(); toast("저장했습니다.");
    };
  }

  /* ── 어디서나 끌어다 놓기 — 다른 화면의 첨부 칸은 그대로(그 칸이 먼저 처리). 계정마다 처음 한 번은 보낼지 묻는다 ── */
  const deskOn = () => { const app = document.getElementById("app"); return !!SeMIS.supportOk && SeMIS.supportOk("desk") && !!app && !app.classList.contains("hidden"); };
  const modalOpen = () => { const m = document.getElementById("modal-overlay"); return !!m && !m.classList.contains("hidden"); };
  const hasFiles = (ev) => !!ev.dataTransfer && Array.from(ev.dataTransfer.types || []).indexOf("Files") >= 0;
  let dragT = null;
  const dragOff = () => { clearTimeout(dragT); dragT = null; document.body.classList.remove("desk-drag"); };
  function sendDropped(l) {
    const go = () => {
      tab = "up";
      if (!isOpen()) open("up"); else SemisPanel.setTab(PID, "up");
      intake(l);
    };
    const P = SeMIS.navPrefs ? SeMIS.navPrefs() : {};
    if (P.dropOk || isOpen()) { go(); return; }
    openModal(`<h3>접수 카운터로 보낼까요?</h3>
      <p class="dkc-ask">${l.length === 1 ? "<b>" + esc(l[0].name) + "</b>" : "<b>파일 " + l.length + "개</b>"}를 접수 카운터에 올립니다. ${canW() ? "내용을 읽고 저장할 곳을 제안합니다." : "안전보안파트가 확인한 뒤 알맞은 화면에 정리합니다."}</p>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="cancel">취소</button><button type="button" class="btn btn-primary" data-act="ok">보내기</button></div>`);
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    $("#modal-box [data-act=ok]").onclick = () => { closeModal(); if (SeMIS.setNavPref) SeMIS.setNavPref({ dropOk: 1 }); go(); };
  }
  if (typeof window !== "undefined" && window.addEventListener) {
    window.addEventListener("dragover", (ev) => {
      if (ev.defaultPrevented || !hasFiles(ev) || !deskOn() || modalOpen()) return;
      ev.preventDefault();
      try { ev.dataTransfer.dropEffect = "copy"; } catch (e) { /* 읽기 전용 */ }
      document.body.classList.add("desk-drag");
      clearTimeout(dragT); dragT = setTimeout(dragOff, 400);     // 끌기를 취소하면 dragleave 가 오지 않는 브라우저가 있다
    });
    window.addEventListener("dragleave", (ev) => { if (!ev.relatedTarget) dragOff(); });
    window.addEventListener("drop", (ev) => {
      dragOff();
      if (ev.defaultPrevented || !hasFiles(ev) || !deskOn() || modalOpen()) return;
      ev.preventDefault();
      const l = Array.from(ev.dataTransfer.files || []);
      if (!l.length) return;
      sendDropped(l);
    });
    /* 직원 접수 가져오기 — 3분마다(탭이 보일 때) · 다시 보일 때 */
    setInterval(() => { if (typeof document === "undefined" || document.visibilityState !== "hidden") pullInbox(); }, 180000);
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") pullInbox(); });
  }

  /* ── 붙여넣기 — 접수 카운터가 열려 있을 때 클립보드의 이미지(화면 캡처)를 미리보기로 보이고 [올리기]를 눌러야 올린다.
     입력칸 안의 붙여넣기 · 다른 창(모달)이 떠 있을 때는 건드리지 않는다 ── */
  const IMG_EXT = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };
  const editable = (el) => !!el && el.nodeType === 1 && (!!el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  const isMac = () => { const n = typeof navigator !== "undefined" ? navigator : {}; return /Mac|iPhone|iPad/i.test(String(n.platform || n.userAgent || "")); };
  /* 클립보드 이미지는 이름이 image.png 뿐 — 시각을 붙인 이름으로. 파일 이름이 따로 있는 것(파인더에서 복사한 파일)은 그대로 */
  function capName(f, at, i) {
    const nm = String((f && f.name) || "");
    if (nm && !/^image\.(png|jpe?g|webp|gif)$/i.test(nm)) return nm;
    const s = toISO(at).replace(/-/g, "") + "_" + p2(at.getHours()) + p2(at.getMinutes()) + p2(at.getSeconds());
    return "화면캡처_" + s + (i ? "_" + (i + 1) : "") + "." + (IMG_EXT[f && f.type] || "png");
  }
  function clipImages(cd) {
    if (!cd) return [];
    let l = Array.from(cd.items || []).filter(it => it && it.kind === "file" && IMG_EXT[it.type]).map(it => it.getAsFile()).filter(Boolean);
    if (!l.length) l = Array.from(cd.files || []).filter(f => f && IMG_EXT[f.type]);   // 같은 그림이 items · files 양쪽에 오는 브라우저가 있다
    const at = new Date();
    return l.map((f, i) => {
      const name = capName(f, at, l.length > 1 ? i : 0);
      if (name === f.name) return f;
      try { return new File([f], name, { type: f.type, lastModified: at.getTime() }); } catch (e) { f.name = name; return f; }
    });
  }
  let pasteUrls = [];
  const freePaste = () => { pasteUrls.forEach(u => { try { URL.revokeObjectURL(u); } catch (e) { /* 없음 */ } }); pasteUrls = []; };
  function pastePreview(files) {
    freePaste();
    pasteUrls = files.map(f => { try { return URL.createObjectURL(f); } catch (e) { return ""; } });
    const size = files.reduce((n, f) => n + (f.size || 0), 0);
    openModal(`<h3>캡처 이미지 올리기</h3>
      <div class="dk-paste" id="dk-paste">${files.map((f, i) => pasteUrls[i] ? `<img src="${esc(pasteUrls[i])}" alt="${esc(f.name)}">` : "").join("")}</div>
      <p class="dk-paste-f"><b>${esc(files.length === 1 ? files[0].name : "이미지 " + files.length + "개")}</b> <small class="mono">${esc(fmtSize(size))}</small></p>
      <p class="dkc-ask">${canW() ? "내용을 읽고 저장할 곳을 제안합니다." : "안전보안파트가 확인한 뒤 알맞은 화면에 정리합니다."} SSI(민감보안정보) 화면은 올리지 마세요.</p>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="cancel">취소</button><button type="button" class="btn btn-primary" data-act="ok">올리기</button></div>`);
    $("#modal-box [data-act=cancel]").onclick = () => { closeModal(); freePaste(); };
    const ok = $("#modal-box [data-act=ok]");
    ok.onclick = () => {
      closeModal(); freePaste();
      if (!isOpen()) open("up"); else if (tab !== "up") { tab = "up"; SemisPanel.setTab(PID, "up"); }
      intake(files);
    };
    try { ok.focus(); } catch (e) { /* 포커스 불가 */ }
  }
  function onPaste(ev) {
    if (ev.defaultPrevented || !isOpen() || !canUse() || editable(ev.target)) return;
    const pv = modalOpen() ? document.getElementById("dk-paste") : null;
    if (modalOpen() && !pv) return;
    const l = clipImages(ev.clipboardData);
    if (!l.length) { if (!pv) toast("붙여넣을 이미지가 없습니다. 화면을 캡처한 뒤 다시 붙여넣으세요.", true); return; }
    ev.preventDefault();
    pastePreview(l);
  }
  if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("paste", onPaste);

  SeMIS.registerSupport("desk", { ok: canUse, badge: () => (canW() ? pending().length : minePending()) || "", open: () => open() });
  if (SeMIS.onSupport) SeMIS.onSupport(() => { if (canW()) pullInbox(); });
  SeMIS.registerPanelRoute(MOD, () => open());
  SeMIS.onRerender(() => { if (isOpen()) repaint(); });
  if (window.SemisSearch) SemisSearch.register({
    id: MOD, group: TITLE, ico: "doc", minRank: 1,
    items: () => (canUse() ? [{ title: TITLE, sub: SUB + (canW() ? " · 확인 대기 " + pending().length : ""), text: [TITLE, "메인 데스크", "문서 올리기", "올린 문서", "접수", "업로드"], route: "", pick: () => open("up") }] : [])
      .concat(canW() ? logs().map(e => ({ title: e.title || e.file.name, sub: [(TYPES[e.type] || [""])[0], dot(String(e.at || "").slice(0, 10)), (ST[e.status] || [""])[0]].filter(Boolean).join(" · "),
        text: [e.title, e.summary, e.file.name], route: "", pick: () => open(e.status === "wait" || e.status === "reading" ? "up" : "log") })) : [])
  });

  window.SemisDesk = { TYPES, KINDS, CATS, AREAS, clean, plan, guessShelf, check, commit, specialAct, catalog, matchPerson, nextTraining, intake, read, reread, apply, keep, drop, folderFor, pathOf, shelfMods, undoLog, cxAct,
    importers, impPlans, impMem,
    drafts, busy, fixOpen, open, close, isOpen, pending, sayHTML, rowSub, itemHTML, pullInbox, remoteInbox, loadMine, submit, sendDropped, resultText,
    TITLE, SUB, canUse, canW, get mine() { return mine; }, set mine(v) { mine = v; },
    get tab() { return tab; }, setToday(t) { fixedToday = isISO(t) ? t : ""; } };
})();
