/* 주간업무보고 — 일정관리(일정 · 할 일 · 점검 기한 · 교육 전파)에 회의록 · 수검 · 안전점검 · 접수 카운터 요약을 붙여 엮는 안전보안파트 임원 보고.
   칸(전주 실시 · 금주 계획)마다 중요도 순 1~5개 · A4 한 장 · 제목 끝 상태 괄호 · 사진 · 작은 표/그래프, 팀 양식(KF 시트) 엑셀 · A4 인쇄.
   보고 주기(v1.130): 보고는 다음 주에 한다 — 지금 쓰는 보고 = 이번 주(일~토)가 '전주', 다음 주가 '금주'. 키 = 금주 일요일(K),
     기준일 = K-2(전주 금요일) · 보고일 = K+3(금주 수요일). 마감 전까지 자동 항목은 일정 · 메모를 그대로 따라가고(v1.154), 마감하거나 보고일이 지나면 그때 자료를 적어 두고(fix) 잠근다(done) · 엑셀을 보관(file)한다.
   SeMIS.data.weeklyReports = { "YYYY-MM-DD"(금주 일요일): { prev, cur, at, by, fix?, done?, keep?, file?, open? } }
     칸(prev = 전주 실시 · cur = 금주 계획) = { own: true, ov{ 자동 항목 키: 고친 칸 }, add[{ id, …고친 칸 }] }
     고친 칸: c = sec | saf | etc · t = 제목 · d = 세부 줄(줄바꿈) · o = 순서 · s = 상태(done prog plan res late hold post cancel none — 없으면 자동)
             sel = 1 꼭 넣기 | -1 뺌(없으면 중요도로 고름) · img = [{ url, name }] 그림(없으면 자동, [] = 그림 없음)
             sg = 글을 고칠 때의 일정 내용 표시(바뀌면 '다시 불러오기') · ref = 그 일정 id · src = 함께 합친 항목의 키 · bk = { t, d } 다시 불러오기 전의 고친 글 · to = 이 직접 항목을 대신하는 자동 항목 키
             viz(표 · 그래프) = 없으면 자동 | false 넣지 않음 | { k } 자동 자료를 그 모양(rank 가로 막대 · split 나눈 막대 · meter 비율 · span 기간 막대)으로 | { k, title, sub, rows[{label,v}] | ok, n | s, e, p } 직접 넣은 값
     fix = { at, by, prev{ 키: 자동 항목 }, cur{ … } } 마감 때 자료 — 마감한 보고(와 보고일이 지난 뒤 다시 연 보고)는 원천(일정 등)이 바뀌어도 이 자료로 그린다
     done = 보고 마감 시각(잠금) · keep = { prev{ 키: { f: 그림 0|1 } }, cur } 마감 때 실린 항목 · file = { url, name, size, at } 보관한 엑셀 · open = 보고일이 지난 뒤 손으로 다시 연 보고(자동 마감 안 함) · on = 기준일이 지나 보고를 기다린다는 표시(다음 보고가 계획을 이어받음)
     옛 자료의 c = "off" 는 sel = -1 로 읽는다.
   자동 항목 키: a:<제목> 일정(같은 제목 회차 묶음) · g:spb 특별보안검색 묶음 · t:<id> 할 일 · sl:<양식> 점검 기한 · sld 일일 점검 · ln:<id> 교육 전파 · x:safety 안전점검
   전주 칸은 고치기 전까지 지난 보고의 금주 칸(같은 날짜 범위)을 이어받는다(상태는 다시 계산).
   계획 → 실적: 지난 보고의 금주 칸에 실린 항목은 이번 보고 전주 칸에 그대로 실린다(제목 · 순서 연결, 일정이 옮겨졌으면 연기 · 없어졌으면 취소). */
"use strict";

(() => {
  const { $, $$, esc, toast, openModal, closeModal, ui, icon } = SeMIS;
  const MOD = "weekly";
  const KEY = "weeklyReports";
  const TITLE = "주간업무보고";
  const PART = "안전보안파트";
  const FOLDER = "weekly";
  const SECS = [{ id: "saf", label: "안전" }, { id: "sec", label: "보안" }, { id: "etc", label: "기타" }];
  const SEC_IDS = SECS.map(s => s.id);
  const COLS = [{ id: "prev", label: "전주 실시 사항", short: "전주 실시" }, { id: "cur", label: "금주 계획 사항", short: "금주 계획" }];
  const NONE_LINE = "    - 해당 없음";
  /* 상태 — 제목 끝 괄호. 색은 흰 바탕 글자 대비 4.5:1 이상(인쇄 흑백에서도 괄호 글자로 읽힘) */
  const ST = {
    done: { label: "완료", rgb: "1A7F37" }, prog: { label: "진행", rgb: "2457C5" }, plan: { label: "예정", rgb: "5F6B7A" },
    res: { label: "결과", rgb: "6D28D9" }, late: { label: "지연", rgb: "B91C1C" }, hold: { label: "보류", rgb: "A16207" },
    post: { label: "연기", rgb: "C2410C" }, cancel: { label: "취소", rgb: "4B5563" }
  };
  const ST_IDS = Object.keys(ST);
  /* 선별 — 칸마다 5개까지 · 엑셀 A4 세로 57% 한 장(18pt 행 약 76줄 — 여유를 두어 72) */
  const MAX_ITEMS = 5;
  const PLAN_EXTRA = 2;   // 전주 칸 — 지난 보고 계획 항목 말고 자동으로 더 싣는 수(계획이 칸을 다 채웠을 때)
  const PAGE_ROWS = 72;
  const FIG_ROWS = 6;            // 그림 · 표 띠 = 6행(108pt)
  const FIG_PX = 144;            // 띠 높이(px, 96dpi)
  const FIG_W = 560;             // 띠 너비(px) — 엑셀 반쪽(B:P 568 · R:AF 601) 안
  const PIC_MAX = 6;             // 한 항목에 넣는 사진 수(Mark 12-29 — 여러 장)
  const ROW_PX = 24;             // 엑셀 한 행(18pt)
  const MIN_SCORE = 0;           // 이보다 낮은 항목(회색 · 반복 · 일상 점검)은 자리가 남아도 넣지 않는다 — 칸이 비면 하나는 넣는다
  const SEC_SCORE = 10;          // 분류마다 하나를 먼저 넣는 문턱(이보다 낮으면 다른 분류의 중요한 항목이 먼저)
  /* 분류 낱말 — 제목은 2점, 메모는 1점(최대 2점). 같으면 분야별 담당(접수 카운터) → 제목에서 먼저 나온 쪽 */
  const SEC_RE = /보안|검색|경찰|k-?9|테러|위협|위해물품|출입|경비|프로에스콤|proscom|\btsa\b|ncsp|acc3|\baeo\b|\bssi\b|x-?ray|\betd\b|cctv|서지항|서항청|항공청|acmr|\bipo\b|정보보호|\bdlp\b|\bcsd\b|상용화주|\bbup\b|\bta\b|셔터/gi;
  const SAF_RE = /안전|위험성|위험물|소방|화재|재해|보건|산업|관리감독자|작업환경|순회점검|비상조치|리튬|배터리|지게차|\bgse\b|\bsms\b|iosa|\bism\b|우기|혹한기|협의체|현지적응|추락|낙하|보호구|대피|소화(?:기|설비|전)/gi;
  /* 보고 제외(근태 · 개인 · 메모) 판정과 '보고 건' 묶기는 js/weekcase.js — 제외한 것은 '보고서에 넣지 않은 항목'에서 골라 넣을 수 있다 */
  const WC = window.SemisWeekCase;
  /* 임원 보고 중요도 낱말 — A 당국 · 사고 · 위반, B 의사결정 · 대외 기관, C 일반 업무 */
  const IMP_A = /수검|감독|감사|국토부|국토교통부|항공청|\btsa\b|acc3|iosa|사고|위반|적발|위해물품|테러|비상(?!\s*연락)|재해|화재|침입|도난|분실|장애|고장|파손|훼손|(?:폐문|폐쇄|개폐|작동)\s*불(?:가|능|량)/i;
  const IMP_B = /협의회|간담회|위원회|회의|방문|개정|규정|계약|예산|품의|결재|공문|보고|훈련|설명회|협의|면담|인증|심사|평가|경찰|합동|세관|출입국|군부대|공항공사|국정원|국가정보원|소방서|우정|우편|안전보건공단|노동부|견학/i;
  const IMP_C = /점검|교육|설치|교체|도입|개선|구축|정비|시행|실시/i;
  /* 당국 · 대외 기관과의 만남 · 점검 */
  const OUT_RE = /국정원|국가정보원|국토부|국토교통부|항공청|세관|출입국|경찰|소방서|우정|노동부|안전보건공단/, MEET_RE = /미팅|면담|회의|간담회|점검|방문|합동|훈련|수검/;
  const SAFE_CHK_RE = /안전\s*점검|순회\s*점검|합동\s*점검|현장\s*점검/;
  const WD = "일월화수목금토";
  /* 엑셀 한 칸(A:P · Q:AF) 줄 너비 — 맑은 고딕 11pt 숫자 폭 단위. 넘으면 다음 행으로 나눈다(병합 칸은 높이가 늘지 않음) */
  const WRAP = 80;
  /* 팀 양식(KF) 열 너비 A ~ AG — 원본 주간업무보고 엑셀과 같게(행을 그대로 붙여 넣을 수 있게) */
  const KF_COLS = [5.75, 7.375, 3.75, 5, 5, 3.25, 6.625, 4.625, 6.625, 6.75, 4.25, 3.75, 2.375, 3.375, 5.125, 3.125,
    3.125, 2.125, 4.875, 4.875, 4.875, 4.875, 4.875, 4.875, 4.875, 5.25, 4.875, 4.875, 4.875, 3, 3, 13, 4.125];
  const FILE_RE = /\/storage\/v1\/object\//;

  const D = () => SeMIS.data;
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const arrOf = (v) => (Array.isArray(v) ? v : []);
  const isISO = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
  const clean = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  const pad = (n) => String(n).padStart(2, "0");
  const dayNo = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5;
  const isoOf = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
  const addDays = (iso, n) => isoOf(dayNo(iso) + n);
  const dowOf = (iso) => new Date(dayNo(iso) * 864e5).getUTCDay();
  const weekOf = (iso) => addDays(iso, -dowOf(iso));
  const md = (iso) => Number(iso.slice(5, 7)) + "월 " + Number(iso.slice(8, 10)) + "일";
  const mdw = (iso) => md(iso) + "(" + WD[dowOf(iso)] + ")";
  const dotYMD = (iso) => Number(iso.slice(0, 4)) + ". " + Number(iso.slice(5, 7)) + ". " + Number(iso.slice(8, 10)) + ".";
  const mmdd = (iso) => iso.slice(5, 7) + "." + iso.slice(8, 10);
  const uid = () => "wi" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const me = () => { const u = SeMIS.user; return u ? u.name || u.id || "" : ""; };
  const clone = (v) => JSON.parse(JSON.stringify(v == null ? null : v));
  const splitNames = (v) => String(v == null ? "" : v).split(/\s*[,、·]\s*/).map(x => x.trim()).filter(Boolean);
  let fixedToday = "";
  const todayISO = () => fixedToday || (() => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); })();
  const tm = (v) => (/^\d{2}:\d{2}$/.test(String(v || "")) ? v : "");
  const stamp = (at) => { const d = new Date(at); return isNaN(d) ? "" : pad(d.getMonth() + 1) + "." + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()); };
  const modCan = (m) => {
    try { const mn = SeMIS.menuForModule && SeMIS.menuForModule(m); return !!(mn && SeMIS.navVisible && SeMIS.navVisible(mn) && SeMIS.hasModule && SeMIS.hasModule(m)); }
    catch (e) { return false; }
  };
  /* 연락처 · 주소 · 근태 문서번호 — 보고서 · AI 로 넘기기 전에 지운다 */
  const scrub = (s) => String(s == null ? "" : s)
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\S*\s*<\s*[\w.+-]+@[\w-]+(\.[\w-]+)+\s*>/g, " ")
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, " ")
    .replace(/(\+?\d{1,3}[\s.-])?\(?0?\d{1,3}\)?[\s.-]\d{3,4}[\s.-]\d{4}/g, " ")
    .replace(/근태계\s*문서번호\s*\d+/g, " ");
  /* 첫 문장(보고 한 줄) — 자르지 않는다(엑셀을 다른 시트에 그대로 붙여 쓰므로 '…' 없이 문장 끝까지, 길면 엑셀에서 다음 줄로) */
  function sentence(s) {
    let t = clean(scrub(String(s || "").split(/\n/).find(x => clean(x)) || ""));
    const m = /^(.+?(?:다|함|음|임|됨|요|정)\.)(\s|$)/.exec(t);
    if (m) t = m[1];
    return t;
  }

  /* 예전 판(v1.132 까지)이 '…'로 줄여 고정해 둔 문장 — 원천(일정 메모 · 할 일 · 수검 · 회의록 · 접수 공문)에서 앞부분이 같은 온전한 문장을 찾아
     되살린다. 그 항목의 일정 · 할 일에서 먼저 찾고, 없으면 전체에서. 하나로 정해질 때만 바꾸고 아니면 그대로 둔다(저장 자료는 고치지 않음 — 그릴 때만) */
  const CLIP_RE = /^(\s*(?:○\s*|□\s*\(([^)]*)\):\s*)(?:공문:\s*)?)(.+?)\s*…$/;
  let clipAll = null;
  function clipTexts(base) {
    const out = [];
    const ids = base && Array.isArray(base.ids) ? base.ids.map(String) : null;
    const tid = base && /^t:/.test(String(base.key || "")) ? String(base.key).slice(2) : "";
    arrOf(D().schedules).forEach(e => { if (isObj(e) && e.memo && (!ids || ids.indexOf(String(e.id)) >= 0)) out.push(String(e.memo)); });
    let tl = [];
    try { tl = window.SemisTasks && window.SemisTasks.list ? window.SemisTasks.list() : arrOf(D().tasks); } catch (er) { tl = arrOf(D().tasks); }
    arrOf(tl).forEach(t => {
      if (!isObj(t) || (base && t.id !== tid)) return;
      if (t.memo) out.push(String(t.memo));
      arrOf(t.notes).forEach(x => { if (x && x.x) out.push(String(x.x)); });
    });
    if (base) return out;
    arrOf(D().audits).forEach(a => { if (!isObj(a)) return; if (a.scope) out.push(String(a.scope)); arrOf(a.findings).forEach(f => { if (f && f.text) out.push(String(f.text)); }); });
    arrOf(D().minutes).forEach(m => arrOf(m && m.decisions).forEach(x => { if (x && x.task) out.push(String(x.task)); }));
    const dk = D().desk;
    arrOf(dk && dk.log).forEach(x => { if (isObj(x) && x.summary) out.push(String(x.summary)); });
    return out;
  }
  /* 후보 = { a: 요지 꼴(개조식) 비교 열쇠, pt: 요지 꼴 온전한 문장 } · { b: 원문 꼴 열쇠, raw: 첫 문장 } */
  function clipCands(texts, t0) {
    const fresh = [], old = [];
    texts.forEach(s => String(scrub(s)).split(/\n+/).forEach(line => {
      const L = clean(line);
      if (!L) return;
      const st = sentence(L);
      if (st.length >= 6) old.push({ b: squash(st), raw: st });
      /* 옛 조각(예전 판 그대로 · 길 수 있음) */
      L.split(/(?<=[다음함됨임요]\.)\s+/).concat([st]).forEach(x0 => { const x = clean(x0); if (x.length >= 6) old.push({ a: squash(gaejo(x)), a2: squash(x), pt: shortPt(x) }); });
    }));
    /* 지금 판 요점 조각(짧음)을 먼저 */
    texts.forEach(s => memoLines(s).forEach(L => ptPieces(L, t0).forEach(x0 => { const x = clean(x0); if (x.length >= 4) fresh.push({ a: squash(gaejo(x)), a2: squash(x), pt: shortPt(x) }); })));
    return [fresh, old];
  }
  function unclipLine(line, pools) {
    const m = CLIP_RE.exec(line);
    if (!m) return line;
    const q = squash(m[3]);
    if (q.length < 6) return line;
    const pt = /^\s*○/.test(m[1]) || m[2] === "주요 내용" || /공문:\s*$/.test(m[1]);
    for (const get of pools) {
      for (const list of get()) {
        const hit = new Set();
        list.forEach(c => { if (pt ? c.a != null && (c.a.indexOf(q) === 0 || c.a2.indexOf(q) === 0) : c.b != null && c.b.indexOf(q) === 0) hit.add(pt ? c.pt : c.raw); });
        if (hit.size === 1) return m[1] + Array.from(hit)[0];
        if (hit.size > 1) return line;
      }
    }
    return line;
  }
  function unclip(d, base) {
    if (typeof d !== "string" || d.indexOf("…") < 0) return d;
    let own = null;
    const pools = [];
    if (base) pools.push(() => own || (own = clipCands(clipTexts(base), base.t0)));
    pools.push(() => {
      if (!clipAll || clipAll.d !== D() || Date.now() - clipAll.at > 3000) clipAll = { d: D(), at: Date.now(), list: clipCands(clipTexts(null)) };
      return clipAll.list;
    });
    return d.split("\n").map(l => unclipLine(l, pools)).join("\n");
  }

  /* ── 주 · 칸 ── */
  function rangeOf(wk, c) { return c === "prev" ? [addDays(wk, -7), addDays(wk, -1)] : [wk, addDays(wk, 6)]; }
  const hdrText = (wk, c) => { const [f, t] = rangeOf(wk, c); return (c === "prev" ? COLS[0] : COLS[1]).label + " (" + md(f) + " ~ " + md(t) + ")"; };
  const fileName = (wk) => TITLE + mmdd(wk) + "~" + mmdd(addDays(wk, 6)) + "_" + PART + ".xlsx";
  /* 보고 주기 — 키 K = 금주 일요일. 기준일 = 전주 금요일, 보고일 = 금주 수요일. 지금 쓰는 보고 = 이번 주가 '전주'인 보고 */
  const basisOf = (wk) => addDays(wk, -2);
  const dueOf = (wk) => addDays(wk, 3);
  const nowWeek = () => addDays(weekOf(todayISO()), 7);

  /* ── 일정 → 회차 ── */
  const CAL = () => window.SemisCalendar;
  function occs(from, to) {
    const C = CAL();
    const out = [];
    arrOf(D().schedules).forEach(e => {
      if (!e || typeof e !== "object" || e.priv || !isISO(e.start) || !clean(e.title)) return;
      const end = isISO(e.end) && e.end >= e.start ? e.end : e.start;
      const dur = dayNo(end) - dayNo(e.start);
      const rep = !!(C && C.isRepeat && C.isRepeat(e));
      let starts;
      if (rep && C.occurrenceStarts) starts = arrOf(C.occurrenceStarts(e, addDays(from, -dur), to, 400));
      else starts = [e.start];
      starts.forEach(s => {
        if (!isISO(s)) return;
        const en = addDays(s, dur);
        let dn = !!e.done;
        if (C && C.occDone) { try { dn = !!C.occDone(e, s); } catch (er) { dn = !!e.done; } }
        if (s <= to && en >= from) out.push({ e, s, en, t: e.allDay ? "" : tm(e.time), te: e.allDay ? "" : tm(e.timeEnd), dn, rep });
      });
    });
    return out;
  }
  const timeLabel = (o) => (o.t ? o.t + (o.te && o.te !== o.t ? "~" + o.te : "") : "");
  function whenText(list) {
    const one = (o) => (o.en !== o.s ? mdw(o.s) + " ~ " + mdw(o.en) : mdw(o.s));
    if (list.length === 1) { const tl = timeLabel(list[0]); return one(list[0]) + (tl ? " " + tl : ""); }
    const tls = list.map(timeLabel);
    const same = tls[0] && tls.every(x => x === tls[0]);
    if (list.length > 4) return mdw(list[0].s) + " ~ " + mdw(list[list.length - 1].en) + " 중 " + list.length + "회" + (same ? " / 각 " + tls[0] : "");
    if (list.every(o => o.en === o.s) && same) return list.map(one).join(", ") + " / 각 " + tls[0];
    return list.map((o, i) => one(o) + (tls[i] ? " " + tls[i] : "")).join(", ");
  }
  /* 제목 끝 '@장소'는 장소 줄로 */
  function splitPlace(title) {
    const m = /^(.*\S)\s*@\s*([^@]{1,30})$/.exec(title);
    return m ? { t: m[1].trim(), p: m[2].trim() } : { t: title, p: "" };
  }
  /* 연동 일정 머리표 — 보고서 제목은 업무 말로 */
  function tidyTitle(t) {
    const s = clean(t);
    let m = /^\[수검\]\s*(.+)$/.exec(s);
    if (m) return /수검/.test(m[1]) ? m[1] : m[1] + " 수검";
    m = /^\[지적\s*조치\]\s*(.+)$/.exec(s);
    if (m) return "지적 사항 조치: " + m[1];
    m = /^\[(?:할 일|점검|교육)\]\s*(.+)$/.exec(s);
    return m ? m[1] : s;
  }
  const tkey = (title) => String(title || "").toLowerCase().replace(/[\s[\](){}<>「」『』【】·•.,:;!?'"`~_\-/\\|]+/g, "");
  function areaSets() {
    const dk = D().desk, a = dk && isObj(dk.cfg) && isObj(dk.cfg.areas) ? dk.cfg.areas : {};
    return { sec: new Set(splitNames(a.security)), saf: new Set(splitNames(a.safety).concat(splitNames(a.industrial), splitNames(a.dg))) };
  }
  function classify(evs, task) {
    const title = evs.map(e => clean(e.title)).join(" ");
    const nz = evs.map(e => WC.noise({ title: e.title, yellow: e.color === "yellow", task: !!task, star: !!e.star })).find(Boolean);
    if (nz) return { c: "off", why: nz };
    const strip = (s) => s.replace(/안전\s*보안\s*파트/g, " ");
    const tt = strip(title), mm = strip(evs.map(memoText).join(" "));
    const n = (re, s) => (s.match(re) || []).length;
    const sec = n(SEC_RE, tt) * 2 + Math.min(n(SEC_RE, mm), 2), saf = n(SAF_RE, tt) * 2 + Math.min(n(SAF_RE, mm), 2);
    if (!sec && !saf) return { c: "etc", why: "" };
    if (sec !== saf) return { c: sec > saf ? "sec" : "saf", why: "" };
    const ar = areaSets(), names = evs.flatMap(e => splitNames(e.assignee));
    const a1 = names.filter(x => ar.sec.has(x)).length, a2 = names.filter(x => ar.saf.has(x)).length;
    if (a1 !== a2) return { c: a1 > a2 ? "sec" : "saf", why: "" };
    const i1 = tt.search(SEC_RE), i2 = tt.search(SAF_RE);
    if (i1 >= 0 && (i2 < 0 || i1 < i2)) return { c: "sec", why: "" };
    if (i2 >= 0) return { c: "saf", why: "" };
    return { c: "etc", why: "" };
  }
  /* 메모 · 공문 요지 — 경영진이 읽을 핵심만. 인사말 · 연락처 · 링크 · 이미 줄에 있는 일시 · 장소 · 담당은 빼고, 끝말은 개조식(명사형)으로, 군말을 덜어 짧게.
     자르지는 않는다(Mark 12-22 — 엑셀을 다른 부서 통합 시트에 그대로 붙여 쓴다 · '…' 대신 문장 끝까지, 길면 엑셀에서 다음 줄로) */
  const SUM_MAX = 3, MORE_MAX = 10;
  const SUM_SKIP = /^(안녕하|수고|감사|고맙|이상입니다|참고\s*(바랍|부탁|하시)|확인\s*부탁|잘\s*부탁|첨부\s*(파일)?\s*(참조|참고)|아래와\s*같이|다음과\s*같이|별첨\s*참조)/;
  const SUM_LABEL = /^(?:점검\s*|실시\s*|회신\s*|교육\s*|훈련\s*)?(일\s*시|일자|날짜|일\s*정|시간|시각|장\s*소|담당|담당자|(?:당사\s*)?참석|참석자|점검관|수검자|연락처|전화|문의|첨부|비고|기간|기한|회신|방법|점검자|수신|발신|참조|(?:받는|보낸)\s*(?:사람|날짜)|제목|근거|문서\s*번호|주소|e-?mail|mobile(\s*phone)?|tel|fax|휴대폰|핸드폰)\s*[:：]/i;
  /* 메모 글 — 일정의 memo 는 서식(HTML)에서 글자만 이어 붙인 것이라 줄 · 표 칸이 한데 붙는다(예: '…을재강조', '구분내용실시 근거…').
     서식이 있으면 거기서 줄(문단 · 줄바꿈)과 표(첫 칸: 나머지 칸)를 살려 다시 만든다. 편집기가 줄 끝에서 끊은 문장은 잇는다 */
  const HT_DEC = (x) => String(x).replace(/&nbsp;|\u00a0/g, " ").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  const mtc = new Map();
  function memoText(e) {
    const h = String(e && e.memoHtml || ""), plain = String(e && e.memo || "");
    if (!h || !/<(?:p|div|br|tr|li|td|a)\b/i.test(h)) return plain;
    if (mtc.has(h)) return mtc.get(h);
    const cell = (x) => clean(HT_DEC(x.replace(/<(?:br|\/?p|\/?div|\/?li)\b[^>]*>/gi, " ").replace(/<[^>]+>/g, "")));
    const t = h.replace(/\s+/g, " ").replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<a\b[^>]*\bhref\s*=\s*"([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (m, u, x) => (FILE_RE.test(u) || /^\s*https?:/i.test(x.replace(/<[^>]+>/g, "")) ? " " : x))
      .replace(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi, (m, r) => { const cs = r.split(/<\/t[dh]>/i).map(cell).filter(Boolean); return "\n" + (cs.length > 1 ? (/^(구분|분야|항목|순번|번호|no\.?)$/i.test(cs[0]) ? "" : cs[0].replace(/\s*[:：]$/, "") + ": " + cs.slice(1).join(" · ")) : cs[0] || "") + "\n"; })
      .replace(/(?:<br\b[^>]*>\s*){2,}/gi, "\n\u0001\n").replace(/<\/?(?:br|p|div|li|h\d|table|ul|ol)\b[^>]*>/gi, "\n").replace(/<[^>]+>/g, "");
    const out = [];
    let brk = true;
    HT_DEC(t).split("\n").forEach(raw => {
      const l = clean(raw.replace(/\u0001/g, ""));
      if (!l) { if (raw) brk = true; return; }
      const p = out.length ? out[out.length - 1] : "";
      if (!brk && p.length >= 36 && !/(?:[.!?:)\]]|[다함됨음임요것시정료능]|확인|회신|관리|점검|보고|요청|강화|준수|제출|협조|참조|조치|개선|교육|완료|예정|실시|시행|진행|표명|발생|설치|운영|반영|지원|안내|통보|공유|보류|연기|취소|종료|검토|추진|확보|발송|접수|이수|참석|처리|적용|유지)$/.test(p)
        && !/^(?:[-–•·▶▷○●□■※*[【]|\(?\d{1,2}[.)]|[가-하][.)]|[①-⑳])/.test(l) && !/^[가-힣A-Za-z ]{2,12}\s?[:：]/.test(l)) out[out.length - 1] = p + " " + l;
      else out.push(l);
      brk = false;
    });
    /* 첨부 링크만 있는 메모 — 파일 이름은 근거 줄에 따로 적으므로 내용으로 쓰지 않는다 */
    const r = out.join("\n") || (/<a\b/i.test(h) ? "" : plain);
    if (mtc.size > 400) mtc.clear();
    mtc.set(h, r);
    return r;
  }
  function gaejo(s) {
    let t = clean(s).replace(/^([-–·•*▶▷►◆◇■□○●◦※✔✓>]+|\(?\d{1,2}[.)](?!\d)|[①-⑳]|[가-하][.)])\s*/, "").replace(/[.。…!]+$/, "");
    t = t.replace(/(요청|부탁|안내|공유|보고|말씀)\s*드립니다$/, "$1").replace(/드립니다$/, "드림")
      .replace(/(이었|였)습니다$/, "").replace(/입니다$/, "")
      .replace(/(하였|했)습니다$/, "함").replace(/합니다$/, "함")
      .replace(/(되었|됐)습니다$/, "됨").replace(/됩니다$/, "됨")
      .replace(/있습니다$/, "있음").replace(/없습니다$/, "없음").replace(/바랍니다$/, "바람")
      .replace(/하겠습니다$/, "할 예정").replace(/되겠습니다$/, "될 예정").replace(/겠습니다$/, "겠음");
    return clean(t);
  }
  /* 군말 덜기 — 뜻은 그대로: 앞머리 이음말('아래 협조요청서와 관련하여,' · '이에' · '금번'), 콜론 앞 띄어쓰기, '12 월' 띄어쓰기, '…해 주시기 바람' → '… 요망' */
  function tighten(s) {
    const t0 = clean(s);
    let t = t0.replace(/^(아래|하기|상기)\s*(의\s*)?(협조\s*요청서?|요청서|공문|메일|내용|건|사항)?\s*(와|과|에)?\s*관련(하여서|하여|해서|해)?\s*,?\s*/, "")
      .replace(/^(이에\s*따라서?|이에|따라서|또한|그리고|한편|금번)\s*,?\s+/, "");
    t = t.replace(/\s+([:：])\s*/g, ": ").replace(/,(?=[가-힣A-Za-z])/g, ", ").replace(/(\d)\s+(년|월|일)(?=[\s\d)]|$)/g, "$1$2")
      .replace(/([가-힣]{2,})[을를]\s*기하여\s*주시기\s*바(?:랍니다|람)$/, "$1 요망")
      .replace(/(\S{2,}?)(?:해|하여)\s*주시면\s*감사(?:할 예정|하겠음|드림)$/, "$1 요망")
      .replace(/(\S{2,}?)(?:해|하여)\s*주시기\s*바(?:랍니다|람)$/, "$1 요망").replace(/(\S{2,}?)하시기\s*바(?:랍니다|람)$/, "$1 요망");
    t = clean(t);
    return t.length >= 4 ? t : t0;
  }
  function shortPt(s) {
    return tighten(gaejo(s));
  }
  const squash = (s) => String(s || "").replace(/[\s·,.()\[\]「」'"-]/g, "").toLowerCase();
  /* ── 본부장 보고 규칙(Mark 12-23 — 본부장이 최종 확인하는 문서) ──
     깨진 기호(메일 주소를 지우고 남은 '< >') · 폴더 경로('A > B > C') · 실무자에게만 쓸모 있는 지시(셀 색 · 읽기 전용 · 경로 · 수신처) ·
     이름만 늘어놓은 줄 · 제목 되풀이는 빼고, '요망 · 필요'처럼 부탁하는 끝은 보고 말로 — 금주 · 진행 중 = '… 예정', 전주 완료 = 한 일 그대로 */
  const junk = (s) => clean(String(s == null ? "" : s).replace(/<\s*>|\(\s*\)|\[\s*\]|「\s*」|【\s*】/g, " ").replace(/(?<=[가-힣]\))(?=[A-Z]{2,}\b)/g, " "))
    .replace(/^[\s,;·]+|[\s,;·:]+$/g, "");
  function pathStrip(s) {
    let t = String(s == null ? "" : s);
    const n = (t.match(/>/g) || []).length;
    if (n >= 3 || (n >= 2 && /폴더|드라이브|경로|자료실|공유|\\/.test(t))) t = t.replace(/(?:<[^<>\n]{1,40}>\s*)?(?:[^<>\n.:;]{1,40}?\s*>\s*){2,}[^<>\n,.;]{0,40}/g, " ");
    return t.replace(/(?:[A-Za-z]:\\|\\\\)[^\s,]*/g, " ");
  }
  const PRAC = /읽기\s*전용|다른\s*이름으로\s*저장|(?:연두|노란|노랑|초록|녹|빨간|빨강|주황|파란|파랑|분홍|하늘|보라|회)색\s*(?:으로|로)?\s*(?:변경|표시|칠|음영|바꿔|바꾸)|(?:아래|하기|상기|첨부)\s*(?:의\s*)?(?:경로|링크|주소|url)|경로(?:를|에서|에|로)?\s*(?:확인|참고|참조|따라|들어|접속)|(?:링크|url)(?:를|을)?\s*(?:클릭|눌러|참고)|(?:참고|참조|숙지)\s*(?:하시기\s*바|하여\s*주시|해\s*주시|바람|바랍|부탁|요망)|문의\s*(?:사항|하시|바람|바랍|주시|처)|수신처|수신자|(?:폴더|드라이브)(?:에|에서|로)\s*(?:저장|업로드|올려)/i;
  const NAME_SRC = "[가-힣]{2,4}\\s*(?:프로|파트장|팀장|과장|차장|부장|대리|주임|사원|매니저|본부장|상무|전무|실장|센터장|지점장|소장|책임|선임|수석|소방[위장교경사]|경[위감사장]|사무관|주무관|감독관|조사관)님?|(?:프로|파트장|팀장|과장|차장|부장|대리|주임|매니저)님?\\s+[가-힣]{2,4}(?=[\\s,·]|$)";
  const NAME_1 = new RegExp(NAME_SRC), NAME_G = new RegExp(NAME_SRC, "g");
  /* 사람 이름 · 직함을 빼면 남는 말이 거의 없는 줄(예: '시정조치1, 3 홍길동 프로, 김철수 파트장님') */
  const ORG_G = /[가-힣A-Za-z]{2,10}(?:소방서|소방대|경찰서|경찰대|세관|본부|공사|팀|파트|청)(?=[\s\/,·:]|$)/g;
  const nameOnly = (x) => NAME_1.test(x) && (String(x).replace(NAME_G, " ").replace(ORG_G, " ").match(/[가-힣A-Za-z]/g) || []).length < 6;
  const ASK_END = /\s*(?:(?:하여|해)\s*주시기\s*바(?:람|랍니다)|하시기\s*바(?:람|랍니다)|요망|바람|바랍니다|부탁(?:드림|드립니다)?|필요(?:함|합니다)?)$/;
  function bossEnd(x, done) {
    if (!ASK_END.test(x)) return x;
    const t = x.replace(ASK_END, "").replace(/([가-힣])에\s+철저$/, "$1 철저").replace(/([가-힣])[을를]\s+(완료|제출|작성|반영|시행|실시|점검|확인|보고|조치|개선|검토|회신|공유|전달|교육|설치|변경|등록|준비)$/, "$1 $2").replace(/[\s,]+$/, "");
    return t.length < 2 ? x : done ? t : t + " 예정";
  }
  const dupT = (x, tks) => { const q = squash(x); return q.length >= 3 && tks.some(tk => tk && (q === tk || tk.indexOf(q) >= 0 || (q.indexOf(tk) >= 0 && q.length - tk.length <= 4))); };
  /* 세부 줄에 규칙 적용 — 자동 항목(o.auto)은 '주요 내용' 묶음(메모 · 공문에서 뽑은 요점)까지, 고친 · 직접 넣은 글은 깨진 기호만 지운다. 저장한 자료는 그대로 */
  function bossD(d, o) {
    const src = String(d == null ? "" : d);
    if (!src) return src;
    const tks = [squash(o.t), squash(o.t0)];
    const done = o.c === "prev" && /^(done|res|cancel)$/.test(o.st || "");
    const pt = (v) => {
      const y = junk(pathStrip(v));
      if (!y || !/[가-힣A-Za-z]{2}/.test(y) || PRAC.test(y) || nameOnly(y) || dupT(y, tks)) return "";
      return bossEnd(tighten(y), done);
    };
    const out = [];
    let sum = -1;
    src.split("\n").forEach(raw => {
      const m = /^(\s*)([\s\S]*)$/.exec(raw), ind = m[1], body = m[2];
      if (!body.trim()) { out.push(raw); return; }
      if (!o.auto) { const y = junk(body); if (y) out.push(ind + y); return; }
      const h = /^□\s*\(주요 내용\)\s*(?:[:：]\s*([\s\S]*))?$/.exec(body.trim());
      if (h) {
        if (h[1] != null) { sum = -1; const v = pt(h[1]); if (v) out.push(ind + "□ (주요 내용): " + v); return; }
        sum = out.length; out.push(ind + "□ (주요 내용)"); return;
      }
      if (/^□\s*\(추진 사항\)$/.test(body.trim())) { sum = -1; out.push(ind + "□ (추진 사항)"); return; }
      if (sum >= 0 && /^○/.test(body.trim())) { const v = pt(body.trim().replace(/^○\s*/, "")); if (v) out.push(ind + "○ " + v); return; }
      if (/^□/.test(body.trim())) sum = -1;
      const y = junk(pathStrip(body));
      if (y && !/^□\s*\([^)]*\)\s*[:：]?$/.test(y)) out.push(ind + y);
    });
    /* 머리 줄만 남은 '주요 내용'은 빼고, 요점이 하나만 남으면 한 줄로 */
    for (let i = out.length - 1; i >= 0; i--) {
      const hm = /^(\s*)□ \(주요 내용\)$/.exec(out[i]);
      if (!hm) continue;
      let j = i + 1;
      while (j < out.length && /^\s*○ /.test(out[j])) j++;
      if (j === i + 1) out.splice(i, 1);
      else if (j === i + 2) out.splice(i, 2, hm[1] + "□ (주요 내용): " + out[i + 1].trim().replace(/^○\s*/, ""));
    }
    return out.join("\n");
  }
  /* 한 줄 → 요점 조각. 문장 끝(…다. · …함.)에서 나누고, 줄바꿈 없이 붙어 온 글(메일 · 공문 붙여 넣기)은
     번호(1. · 가.) · 글머리(▶ · • · ※ · ' - ') · 'OO : ' 이름표 앞에서 더 나눈다. 짧은 머리말 + 첫 번호 줄은 '머리말: 내용' 한 조각으로.
     제목을 되풀이한 앞머리('제목: <제목>')는 뺀다 */
  const PT_ENUM = /^(?:\d{1,2}|[가-하])[.)]\s/;
  const enumKind = (x) => (/^\d{1,2}[.)]\s/.test(x) ? 1 : /^[가-하][.)]\s/.test(x) ? 2 : 0);
  function dropTitle(x, tk) {
    let r = x.replace(/^제\s*목\s*[:：]\s*/, "");
    if (tk && squash(r).indexOf(tk) === 0) {
      let q = "";
      for (const ch of r) { q += ch; if (squash(q).length >= tk.length) break; }
      r = r.slice(q.length);
    }
    r = clean(r.replace(/^[\s\-–:：,]+/, ""));
    return /^[<\[【(][^>\]】)]{0,15}[>\]】)]$/.test(r) ? "" : r;
  }
  function ptPieces(line, t0) {
    const out = [];
    const L = clean(line).replace(/(^|\s)([가-힣])\s+([가-힣])\s*(?=[:：])/g, "$1$2$3");
    L.split(/(?<=[가-힣][다음함됨임요]\.)\s*(?=\S)/).forEach(sen => {
      const fr = sen.split(/\s+(?=(?:\d{1,2}|[가-하])[.)]\s)|\s*(?=[▶•※])|(?<!\d)\s+-\s+(?!\d)|\s+(?=[가-힣A-Za-z]{2,8}(?:\s[가-힣A-Za-z]{1,8})?\s?[:：]\s)/)
        .map(x => clean(String(x || "").replace(/^[▶•※]\s*/, ""))).filter(Boolean);
      /* '우리 팀 조치: …' 처럼 이름표가 두 낱말인 것은 다시 붙인다 */
      for (let i = 0; i + 1 < fr.length; i++) if (fr[i].length <= 6 && !enumKind(fr[i]) && !/[:：.]$/.test(fr[i]) && /^[가-힣A-Za-z]{2,8}\s?[:：]\s/.test(fr[i + 1])) fr.splice(i, 2, fr[i] + " " + fr[i + 1]);
      for (let i = 0; i < fr.length; i++) {
        let x = fr[i];
        const nx = fr[i + 1];
        if (nx && enumKind(nx) && enumKind(x) !== enumKind(nx) && x.replace(PT_ENUM, "").length <= 14 && !/[가-힣][다음함됨임요]\.$/.test(x)) {
          x = x.replace(PT_ENUM, "").replace(/[:：]\s*$/, "") + ": " + nx.replace(PT_ENUM, ""); i++;
        }
        out.push(x);
      }
    });
    const tk = squash(t0 || "");
    return out.map(x => dropTitle(x, tk)).filter(Boolean);
  }
  /* 메모에서 고를 말 — 자리(SUM_MAX)가 모자랄 때 앞에서부터가 아니라 보고할 값이 큰 것부터: 전주 칸은 결과 · 조치 · 확인한 것, 금주 칸은 할 일 · 기한.
     명단 · 동선 · 준비물은 뒤로. 소제목('4. 주요 확인 사항') 아래 줄은 소제목의 뜻을 따른다 */
  const PT_RES = /완료|종료|마침|마무리|조치|시정|개선|교체|복구|설치|도입|재발\s*방지|신설|제정|개정|갱신|강화|구축|체결|제출|회신|통보|전달|결과|확인|적발|발견|이상\s*(?:없|무)|실시|이수|지적|승인|결정|확정|합의|통과|합격|표명|반응|의견|효과|원인|특이\s*사항|배치|진행\s*중|경과/;
  const PT_NEXT = /예정|계획|향후|추후|까지|추진|요망|검토|준비|기한|시행/;
  const PT_LESS = /명단|명부|연락처|동선|준비물|집결|차량|식사|숙소|복장|좌석|명함|붙임|첨부|별첨|분류|점검명|양식|(?:회신|작성|제출)\s*(?:방법|내용)|참석|참가자|문의/;
  const PT_AIM = /^(?:목적|개요|배경|취지|주요\s*내용|내용|요지)/;
  /* 원인 · 대책은 단순 처리(지정 · 완료)보다 먼저 */
  const PT_KEY = /원인|재발\s*방지|대책|도입|시정|개선/;
  const headOf = (x) => { const m = /^([^:：]{1,16})\s*[:：]/.exec(x); return m ? m[1] : ""; };
  function ptScore(x, col) {
    const h = headOf(x), prev = col !== "cur";
    /* 전주 칸에서 '… 실시 예정'은 한 일이 아니다 */
    const past = prev && !/예정|계획(?!서)|요망/.test(x);
    return (x.length < 10 ? -1.5 : 0) - (x.length <= 14 && /(?:계획|위치|기한|명단|일정|결과|현황|사항|내용)$/.test(x) ? 3 : 0) + (PT_RES.test(x) ? (past ? 3 : 1) : past && /[함됨]$|[했였]음$/.test(x) && !/위함$/.test(x) ? 1 : 0) + (PT_NEXT.test(x) ? (prev ? 0.5 : 3) : 0) + (PT_AIM.test(x) ? 1.5 : 0) + (PT_KEY.test(x) ? 1 : 0) - (PT_LESS.test(h || x.slice(0, 10)) ? 5 : 0)
      + (/\d\s*(?:건|명|대|개|회|%|개소|곳)/.test(x) ? 0.5 : 0) + (/^\(?(?:\d{1,2}월\s*\d{1,2}일|\d{1,2}\s*[/.]\s*\d{1,2}(?!\d))/.test(x) ? 1 : 0);
  }
  /* 소제목 줄인가 — '3. 주요 진행 내용' · '[붙임] …' · '■ 결과' 처럼 짧고 값이 없는 줄. 그 뜻(가중치)을 돌려준다 */
  function headW(l, col) {
    const m = /^(?:(?:\d{1,2}|[가-하])[.)]|[■▣◆●▶□○※])\s*(.{2,24})$/.exec(l) || /^[[【<]\s*([^\]】>]{2,16})\s*[\]】>].{0,16}$/.exec(l);
    const x = m ? clean(m[1]).replace(/\s*[:：]\s*$/, "") : "";
    if (!x || /[:：]|\d|[.!?]$/.test(x)) return null;
    if (PT_LESS.test(x)) return -6;
    if (/[다음함됨임]$/.test(x)) return null;
    return /예정|계획|향후|추후/.test(x) ? (col === "cur" ? 3 : 0) : /결과|지적|개선|조치|반응|의견|결론|특이/.test(x) ? 3 : /진행|경과|주요|확인|요지|핵심/.test(x) ? 2 : 0;
  }
  /* 메모 줄 — 괄호가 덜 닫힌 줄은 다음 줄과 잇는다(줄바꿈이 괄호 안에서 끊긴 메모) */
  function memoLines(raw) {
    const out = [];
    let acc = "";
    const open = (t) => (t.match(/\(/g) || []).length - (t.match(/\)/g) || []).length;
    /* 보고서 모양으로 적은 메모('□ (주요 내용): …')는 이름표를 풀어 읽는다 — 일시 · 장소 줄은 아래에서 빠진다 */
    const flat = (l) => l.replace(/^\s*[□○■●]?\s*\(([^()]{1,10})\)\s*[:：]\s*/, (m, k) => (/내용$/.test(k) ? "" : clean(k) + ": "));
    String(scrub(raw || "")).split(/\n+/).map(l => junk(pathStrip(flat(l)))).filter(Boolean).forEach(l => {
      acc = acc ? acc + " " + l : l;
      if (open(acc) <= 0 || acc.length > 400) { out.push(acc); acc = ""; }
    });
    if (acc) out.push(acc);
    return out;
  }
  /* 메모 글 → 요점(이미 보고서 줄 · 제목에 있는 말은 건너뜀). n 개를 넘으면 보고할 값이 큰 것(ptScore)만 메모에 적힌 순서대로.
     고른 말의 값은 b.sw 에, 남은 말은 b.more 에(고치기 창 '더 넣을 수 있는 내용') */
  function memoPts(raw, b, n, col) {
    const have = [b.t0].concat(b.lines).map(squash).join("|");
    const out = [], ws = [];
    let sw = 0;
    const ls = memoLines(raw);
    ls.forEach((line, li) => {
      /* 소제목 = 짧은 번호 줄 뒤에 다른 모양의 줄이 이어질 때만(짧은 번호 줄만 늘어놓은 목록은 내용) */
      const hw = li + 1 < ls.length && headW(ls[li + 1], col) == null ? headW(line, col) : null;
      if (hw != null) { sw = hw; return; }
      ptPieces(line, b.t0).forEach(x0 => {
        const x = clean(x0.replace(/\(?\s*(?:첨부|별첨|붙임)\s*#?\s*\d*\s*(?:참조|참고)\s*\)?/g, " ").replace(/^(?:주요\s*)?내용\s*[:：]\s*/, ""));
        if (!x || x.length < 4 || (x.length <= 10 && /(?:개요|내용|사항|배경|목적|현황|안내|방법|대상)$/.test(x)) || SUM_SKIP.test(x) || SUM_LABEL.test(x) || !/[가-힣A-Za-z]{2}/.test(x) || PRAC.test(x) || nameOnly(x) || dupT(x, [squash(b.t0)])) return;
        const t = shortPt(x), q = squash(t.replace(/…$/, ""));
        if (q.length < 3 || have.indexOf(q) >= 0 || out.some(y => squash(y) === squash(t))) return;
        out.push(t); ws.push(ptScore(t, col) + sw);
      });
    });
    const by = out.map((t, i) => ({ t, i, w: ws[i] + (i ? 0 : 1) + (out.length > 1 ? 0.6 * i / out.length : 0) }));
    const top = by.slice().sort((x, y) => y.w - x.w || x.i - y.i).slice(0, Math.max(0, n)).sort((x, y) => x.i - y.i);
    b.more = arrOf(b.more).concat(by.filter(x => top.indexOf(x) < 0 && x.w > -4).map(x => x.t));
    b.sw = arrOf(b.sum).map((x, i) => (Array.isArray(b.sw) && b.sw[i] != null ? b.sw[i] : 9)).concat(top.map(x => x.w));
    return top.map(x => x.t);
  }
  /* 맨 아래 줄 묶음 — 하나면 한 줄, 둘 이상이면 머리 줄 + ○ */
  const sumBlock = (pts) => (!pts || !pts.length ? [] : pts.length === 1 ? ["□ (주요 내용): " + pts[0]] : ["□ (주요 내용)"].concat(pts.map(p => "○ " + p)));
  /* 일정 메모 — 그 항목의 일정 모두 · 끝까지(진행상황 · 결과는 아래에 이어 적는다). 연락처 · 주소 · 근태 문서번호는 뺀다 */
  const MEMO_LINES = 80, MEMO_MAX = 4000;
  function memoCut(txt) {
    const out = [], seen = new Set();
    let n = 0;
    for (const l of String(txt || "").split(/\n+/).map(clean).filter(Boolean)) {
      const q = squash(l);
      if (q.length > 6 && seen.has(q)) continue;
      /* 줄 단위로(줄 가운데서 끊지 않음) */
      if (out.length >= MEMO_LINES || (out.length && n + l.length > MEMO_MAX)) break;
      seen.add(q); out.push(l); n += l.length + 1;
    }
    return out.join("\n");
  }
  const memoOf = (evs) => memoCut(evs.filter(x => clean(x.memo)).map(e => scrub(memoText(e)).replace(/수검 대응 센터에서 관리되는 일정입니다\.?/g, " ")).join("\n"));
  /* 메모 서식(HTML)의 첨부 링크 · 그림 — 그림은 공용 저장소 파일만(밖 주소를 불러오지 않게) */
  function htmlBits(html) {
    const out = { links: [], imgs: [] };
    if (!html) return out;
    const dec = (s) => String(s).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
    String(html).replace(/<a\b[^>]*\bhref\s*=\s*"([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (m, h, t) => {
      const url = dec(h);
      if (/^https?:\/\//i.test(url)) out.links.push({ url, name: clean(dec(t.replace(/<[^>]+>/g, ""))) || url.slice(url.lastIndexOf("/") + 1) });
      return m;
    });
    String(html).replace(/<img\b[^>]*\bsrc\s*=\s*"([^"]+)"[^>]*>/gi, (m, s) => { const url = dec(s); if (FILE_RE.test(url)) out.imgs.push({ url, name: "" }); return m; });
    return out;
  }
  const docName = (n) => clean(String(n || "").replace(/\.[A-Za-z0-9]{1,5}$/, "").replace(/^[a-z0-9]{12,24}_/, "").replace(/^📎\s*/u, "").replace(/\s*[-–_]?\s*[\w.+-]+@[\w-]+(?:\.[\w-]+)+\s*$/, ""));

  /* ── 보완 자료 찾기 ── */
  function deskIdx() {
    const dk = D().desk, by = { name: new Map(), ev: [] };
    arrOf(dk && dk.log).forEach(x => {
      if (!isObj(x) || !clean(x.summary)) return;
      const nm = x.file && x.file.name ? tkey(docName(x.file.name)) : "";
      if (nm) by.name.set(nm, x);
      arrOf(x.acts).forEach(a => { if (a && a.k === "event" && a.label) by.ev.push({ lb: tkey(a.label), x }); });
    });
    return by;
  }
  function deskOf(ix, e, links) {
    for (const l of links) { const x = ix.name.get(tkey(docName(l.name))); if (x) return x; }
    const tk = tkey(e.title), dk = String(e.start).replace(/-/g, "");
    const hit = ix.ev.find(v => v.lb.indexOf(tk) >= 0 && v.lb.indexOf(dk) >= 0);
    return hit ? hit.x : null;
  }
  function auditOf(e) {
    const id = String(e && e.id || ""), L = arrOf(D().audits);
    if (id.indexOf("aud_") === 0) { const a = L.find(x => x && "aud_" + x.id === id); return a ? { a, f: null } : null; }
    if (id.indexOf("audf_") === 0) {
      for (const a of L) { const f = arrOf(a && a.findings).find(x => x && "audf_" + x.id === id); if (f) return { a, f }; }
    }
    return null;
  }
  const STOP = new Set(["회의", "미팅", "관련", "정기", "안전보안파트", "인천화물팀", "주간", "월간"]);
  const toks = (s) => Array.from(new Set(String(s || "").toLowerCase().replace(/\[[^\]]*\]/g, " ").split(/[^0-9a-z가-힣]+/).filter(w => w.length >= 2 && !STOP.has(w) && !/^제?\d+차?$/.test(w))));
  function minutesOf(dates, title) {
    const M = window.SemisMinutes;
    let all = [];
    try { all = M && M.visibleAll ? M.visibleAll() : arrOf(D().minutes); } catch (e) { all = arrOf(D().minutes); }
    const tk = toks(title), key = tkey(title);
    return all.find(m => {
      if (!m || !dates.has(m.date)) return false;
      const mt = String(m.title || "") + " " + (M && M.folderName ? M.folderName(m.folder) || "" : "");
      const k2 = tkey(m.title);
      return toks(mt).some(w => tk.indexOf(w) >= 0) || (k2 && key && (k2.indexOf(key) >= 0 || key.indexOf(k2) >= 0));
    }) || null;
  }
  const FT = { car: "시정조치", rec: "개선권고", onsite: "현장시정", obs: "관찰사항" };
  /* 안전점검 진행결과 — 그 기간에 지적한 것 · 조치를 마친 것, 개선 전후 사진 한 쌍 */
  function safetyIn(from, to) {
    const S = window.SemisSafeCheck;
    const L = arrOf(D().safetyChecks).filter(r => r && isISO(r.date));
    if (!S || !L.length) return null;
    const found = L.filter(r => r.date >= from && r.date <= to);
    const fixed = L.filter(r => { const d = S.doneDate(r); return isISO(d) && d >= from && d <= to; });
    if (!found.length && !fixed.length) return null;
    const kinds = new Map();
    found.forEach(r => { const k = S.kindOf ? S.kindOf(r) : ""; const kd = arrOf(S.KINDS).find(x => x.id === k); const lb = kd ? kd.label : "기타"; kinds.set(lb, (kinds.get(lb) || 0) + 1); });
    const rows = Array.from(kinds.entries()).sort((a, b) => b[1] - a[1]).map(([label, v]) => ({ label, v }));
    const pic = (p) => (p && p.url ? { url: p.url, th: p.th || "", name: p.name || "" } : null);
    let pics = [];
    const pair = fixed.find(r => arrOf(r.photos).length && S.final && (() => { const f = S.stageOf(r, S.final(r).k); return f && f.photos.length; })());
    if (pair) {
      const fin = S.stageOf(pair, S.final(pair).k);
      pics = [Object.assign(pic(pair.photos[0]), { cap: "지적" }), Object.assign(pic(fin.photos[0]), { cap: "개선" })];
    } else {
      const one = found.find(r => arrOf(r.photos).length);
      if (one) pics = [Object.assign(pic(one.photos[0]), { cap: "지적" })];
    }
    const open = found.filter(r => !S.isDone(r)).length;
    /* 점검일 · 개선 완료한 지적의 점검일 · 그 주 끝까지 개선을 마치지 못한 지적(누적) */
    const uniqD = (rs) => Array.from(new Set(rs.map(r => r.date))).sort();
    const pend = L.filter(r => r.date <= to && !(S.isDone(r) && isISO(S.doneDate(r)) && S.doneDate(r) <= to)).length;
    return { n: found.length, fixed: fixed.length, open, pend, fd: uniqD(found), xd: uniqD(fixed), rows, pics };
  }
  /* 금주 계획 — 개선을 마치지 못한 지적(지난주까지 점검분). 끝날 때까지 매주 '금주 계획'에 남는다 */
  function safetyPlan(from) {
    const S = window.SemisSafeCheck;
    if (!S) return null;
    const L = arrOf(D().safetyChecks).filter(r => r && isISO(r.date) && r.date < from && !S.isDone(r));
    if (!L.length) return null;
    return { n: L.length, fd: Array.from(new Set(L.map(r => r.date))).sort() };
  }
  const mdList = (ds) => (ds.length > 3 ? ds.slice(0, 2).map(md).join(", ") + " 외 " + (ds.length - 2) + "회" : ds.map(md).join(", "));

  /* ── 자동 항목 ── */
  function newBase(key, src) {
    return { key, src, c0: "etc", why: "", t0: "", when: "", first: "", who: [], place: "", memo: "", lines: [], facts: [], pics: [], viz: null, docs: [],
      st0: "plan", bonus: 0, res: false, rep: false, sum: [], cont: false, ids: [], plan: null, gone: false };
  }
  /* 6하 줄 — 자동으로 넣는 줄(lines)은 일시 · 장소 포함 4줄까지, 나머지는 고치기 창 '더 넣을 수 있는 내용' */
  function put(b, k, x, auto) {
    x = clean(x);
    if (!x) return;
    const line = "□ (" + k + "): " + x;
    if (b.lines.indexOf(line) >= 0 || b.facts.indexOf(line) >= 0) return;
    if (auto && b.lines.length < 4) b.lines.push(line); else b.facts.push(line);
  }
  function schedItems(from, to, col, today, ix, hide, at) {
    const g = new Map();
    occs(from, to).forEach(o => { const k = o.e.spb ? "g:spb" : "a:" + tkey(o.e.title); if (!g.has(k)) g.set(k, []); g.get(k).push(o); });
    const out = [];
    const safe = col === "prev" ? safetyIn(from, to) : null;
    let safeUsed = false;
    g.forEach((list, key) => {
      list.sort((a, b) => (a.s + " " + a.t).localeCompare(b.s + " " + b.t));
      const seen = new Set();
      const uniq = list.filter(o => { const k = o.s + "|" + o.en + "|" + o.t; if (seen.has(k)) return false; seen.add(k); return true; });
      const evs = Array.from(new Set(uniq.map(o => o.e)));
      const b = newBase(key, "sched");
      const cl = classify(evs);
      b.c0 = key === "g:spb" ? "sec" : cl.c; b.why = cl.why;
      const sp = splitPlace(clean(uniq[0].e.title));
      b.t0 = key === "g:spb" ? "특별보안검색" : tidyTitle(sp.t);
      b.when = whenText(uniq);
      b.first = uniq[0].s + " " + uniq[0].t;
      b.who = Array.from(new Set(evs.flatMap(e => splitNames(e.assignee))));
      b.ids = evs.map(e => String(e.id || "")).filter(Boolean).slice(0, 12);
      const mp = evs.map(e => /^\s*장소\s*[:：]\s*(.+)$/m.exec(memoText(e))).find(Boolean);
      b.place = sp.p || (mp ? clean(mp[1]) : "");
      b.memo = key === "g:spb" ? "" : memoOf(evs);
      b.rep = uniq.some(o => o.rep);
      put(b, "일시", b.when, true);
      if (b.place) put(b, "장소", b.place, true);
      const bits = { links: [], imgs: [] };
      evs.forEach(e => { const h = htmlBits(e.memoHtml); bits.links.push(...h.links); bits.imgs.push(...h.imgs); });
      bits.links.forEach(l => { if (FILE_RE.test(l.url) && !b.docs.some(d => d.url === l.url)) b.docs.push({ url: l.url, name: l.name }); });
      bits.imgs.forEach(p => { if (!b.pics.some(x => x.url === p.url)) b.pics.push(p); });
      /* 특별보안검색 — 예약별 일정을 한 항목으로(대리점별 건수) */
      if (key === "g:spb") {
        /* 대리점은 부호로 묶고(이름으로 적은 일정도 같은 곳으로), 보고 줄에는 경영진이 알아보게 이름을 붙인다 — EIK(익스피다이터스) */
        const SB = window.SemisSpBook;
        const akey = (x) => (SB && SB.agentKey ? SB.agentKey(x) || x : x), aname = (k) => (SB && SB.agentName ? SB.agentName(k) : "");
        const by = new Map();
        evs.forEach(e => { const raw = clean(String(e.title || "").replace(/^\[특별보안검색\]\s*/, "")); const a = raw ? akey(raw) : "기타"; by.set(a, (by.get(a) || 0) + uniq.filter(o => o.e === e).length); });
        const rows = Array.from(by.entries()).sort((x, y) => y[1] - x[1]).map(([label, v]) => ({ label, v }));
        put(b, col === "prev" ? "실적" : "예정", uniq.length + "건 — " + rows.map(r => r.label + (aname(r.label) ? "(" + aname(r.label) + ")" : "") + " " + r.v).join(" · "), true);
        if (rows.length >= 2) b.viz = { k: "rank", title: "대리점별", sub: uniq.length + "건", rows: rows.slice(0, 4) };
        b.bonus += 6 + Math.min(6, uniq.length * 2);
      }
      /* 수검 · 지적 조치(수검 대응 센터 연동 일정) */
      const au = evs.map(auditOf).find(Boolean);
      if (au) {
        const a = au.a;
        b.bonus += 20;
        if (au.f) {
          put(b, "내용", sentence(au.f.text), true);
          if (au.f.owner) put(b, "담당", au.f.owner, false);
        } else {
          put(b, "기관", [a.org, a.kind].filter(Boolean).join(" · "), true);
          if (a.scope) put(b, "범위", sentence(a.scope), false);
          const fs = arrOf(a.findings).filter(f => f && FT[f.type]);
          const past = isISO(a.end || a.start) && (a.end || a.start) <= to && (a.end || a.start) < today;
          if (a.outcome === "none" && past) { put(b, "결과", "지적 사항 없음", true); b.res = true; }
          else if (fs.length) {
            const cnt = Object.keys(FT).map(k => ({ label: FT[k], v: fs.filter(f => f.type === k).length })).filter(r => r.v);
            const dn = fs.filter(f => f.status === "done").length;
            put(b, "결과", cnt.map(r => r.label + " " + r.v).join(" · ") + " (조치 완료 " + dn + "/" + fs.length + ")", true);
            b.viz = { k: "split", title: "지적 사항", sub: "조치 완료 " + dn + "/" + fs.length, rows: vzFold(cnt, 4) };
            b.res = true;
          }
        }
      }
      /* 회의록 — 같은 날 · 비슷한 이름 */
      const mn = minutesOf(new Set(uniq.map(o => o.s)), sp.t);
      if (mn) {
        const ds = arrOf(mn.decisions).filter(x => x && clean(x.task));
        const att = arrOf(mn.attendees).filter(Boolean);
        if (ds.length) { put(b, "결정", sentence(ds[0].task) + (ds.length > 1 ? " 외 " + (ds.length - 1) + "건" : ""), true); b.res = true; }
        if (att.length) {
          const orgs = Array.from(new Set(att.map(x => clean(x.org)).filter(Boolean)));
          put(b, "참석", att.length + "명" + (orgs.length ? " — " + orgs.slice(0, 4).join(" · ") + (orgs.length > 4 ? " 등" : "") : ""), !ds.length);
        }
        ds.slice(1, 4).forEach(x => put(b, "결정", sentence(x.task), false));
        b.bonus += 8;
      }
      /* 접수 카운터로 올린 공문 — AI 요약 첫 문장 */
      const dk = deskOf(ix, uniq[0].e, bits.links);
      if (dk) { b.sum.push("공문: " + shortPt(sentence(dk.summary))); b.bonus += 8; }
      if (b.docs.length) { put(b, "근거", docName(b.docs[0].name), !dk && !au && !mn); b.bonus += 4; }
      /* 안전점검 진행결과 — 전주 칸의 안전점검 일정에 붙인다(없으면 따로 한 항목) */
      /* 일정 이름이 점검이거나, 안전점검 결과 엑셀(안전점검 진행결과로 가져오는 그 파일 — 파일 이름에 순회 · 안전점검 등)을 붙인 일정이면 그 일정에 붙여 한 항목으로 */
      const safeDoc = b.docs.some(d => /\.xls[xm]?$/i.test(String(d.name || d.url)) && SAFE_CHK_RE.test(docName(d.name || d.url)));
      /* 손으로 뺀 일정에는 붙이지 않는다 — 그때는 따로 한 항목(빼기로 겹친 것을 정리한 경우) */
      if (safe && !safeUsed && (SAFE_CHK_RE.test(b.t0) || safeDoc) && !(hide && hide.has(key))) { safeFacts(b, safe); safeUsed = true; }
      if (b.who.length) put(b, "담당", b.who.join(", "), false);
      if (b.memo) { const pts = memoPts(b.memo, b, SUM_MAX - b.sum.length, col); b.sum.push(...pts); pts.concat(arrOf(b.more)).slice(0, MORE_MAX).forEach(x => put(b, "메모", x, false)); }
      /* 상태 */
      const allDone = uniq.every(o => o.dn);
      if (au && au.f) b.st0 = au.f.status === "done" ? "done" : (au.f.due && au.f.due < today) || col === "prev" ? "late" : "plan";
      else if (allDone) b.st0 = "done";
      else if (col === "prev") b.st0 = uniq.some(o => o.en > to) ? (uniq.every(o => o.s > today) ? "plan" : "prog")
        : today > to || uniq.every(o => o.en < today) ? "done" : uniq.some(o => o.s <= today) ? "prog" : "plan";
      else if (uniq.some(o => o.s < from) || (uniq.some(o => o.s <= today) && uniq.some(o => o.en >= today))) b.st0 = "prog";
      else b.st0 = uniq.every(o => o.en < today) ? "done" : "plan";
      if (b.st0 === "done" && b.res) b.st0 = "res";
      /* 전주에 시작해 금주까지 이어지고 아직 안 끝난 일 — 금주 칸에 싣는다(report 의 이어짐 규칙) */
      b.cont = col === "cur" && b.st0 === "prog" && !allDone && uniq.some(o => o.s < from);
      /* 여러 주에 걸쳐 이어지는 일(반복 아님 · 한 건) — 기간 막대로 어디까지 왔는지(기준일 표시). 다른 표 · 그래프가 없을 때만 */
      if (!b.viz && key !== "g:spb" && uniq.length === 1 && !uniq[0].rep && !allDone && weekOf(uniq[0].s) !== weekOf(uniq[0].en) && uniq[0].en >= from)
        b.viz = { k: "span", title: "진행 기간", s: uniq[0].s, e: uniq[0].en, at: at || today };
      /* 일정 색 · 반복 — 회색 = 중요도 낮음, 보라 = 앱 개발 */
      const cs = evs.map(e => e.color);
      if (cs.indexOf("red") >= 0) b.bonus += 4;
      if (cs.indexOf("brown") >= 0) b.bonus += 4;
      if (cs.indexOf("blue") >= 0) b.bonus += 2;
      if (cs.every(x => x === "gray")) b.bonus -= 20;
      if (cs.every(x => x === "purple")) b.bonus -= 4;
      if (b.rep) b.bonus -= 10;
      if (uniq.length >= 3 && key !== "g:spb") b.bonus -= 4;
      out.push(b);
    });
    const sp = col === "cur" ? safetyPlan(from) : null;
    if (sp) {
      const b = newBase("x:safefix", "safety");
      b.c0 = "saf"; b.t0 = "안전점검 지적 사항 개선 조치"; b.first = from + " 98";
      b.when = mdw(from) + " ~ " + mdw(to);
      put(b, "대상", "미완료 " + sp.n + "건 (" + mdList(sp.fd) + " 점검분)", true);
      put(b, "조치", "개선 완료 시 다음 주 보고에 결과 · 사진 보고", true);
      b.st0 = "prog"; b.bonus += 4; b.safe = true;
      out.push(b);
    }
    if (safe && !safeUsed) {
      const b = newBase("x:safety", "safety");
      b.c0 = "saf"; b.t0 = "안전점검 지적 사항 조치"; b.first = from + " 99";
      b.when = mdw(from) + " ~ " + mdw(to);
      put(b, "기간", b.when, true);
      safeFacts(b, safe);
      b.st0 = "res"; b.bonus += 14;
      out.push(b);
    }
    return out;
  }
  /* 보고 시점 — 지적은 점검한 주, 개선 완료는 완료한 주의 다음 주 보고(전주 실시). 마치지 못한 지적은 금주 계획(safetyPlan) */
  function safeFacts(b, s) {
    if (s.n) put(b, "지적", mdList(s.fd) + " 점검 " + s.n + "건 — " + s.rows.slice(0, 3).map(r => r.label + " " + r.v).join(", "), true);
    put(b, "조치", "개선 완료 " + s.fixed + "건" + (s.fixed && s.xd.join() !== s.fd.join() ? " (" + mdList(s.xd) + " 점검분)" : "") + (s.pend ? " · 미완료 " + s.pend + "건" : " · 미완료 없음"), true);
    if (s.rows.length) b.viz = { k: "split", title: "지적 유형", sub: "조치 완료 " + s.fixed + "건", rows: vzFold(s.rows, 4) };
    s.pics.forEach(p => { if (!b.pics.some(x => x.url === p.url)) b.pics.push(p); });
    b.res = true; b.bonus += 6; b.safe = true;
  }
  /* 할 일(Task 관리 — 기한이 그 주인 것 = 일정관리에 보이는 할 일) */
  function taskItems(from, to, col, today) {
    const T = window.SemisTasks;
    if (!T || !T.canUse || !T.canUse() || !modCan("tasks")) return [];
    return T.list().filter(t => t && t.id && isISO(t.due) && t.due >= from && t.due <= to).map(t => {
      const b = newBase("t:" + t.id, "task");
      const cl = classify([{ title: t.t, memo: t.memo, color: "", assignee: arrOf(t.who).join(","), star: t.star }], true);
      b.c0 = cl.c; b.why = cl.why;
      b.t0 = clean(t.t).slice(0, 120);
      b.when = mdw(t.due) + (t.time ? " " + t.time : "");
      b.first = t.due + " " + (t.time || "");
      b.who = arrOf(t.who).slice();
      b.place = clean(t.place);
      put(b, "기한", b.when, true);
      if (b.place) put(b, "장소", b.place, true);
      if (arrOf(t.teams).length) put(b, "관련", t.teams.join(", "), true);
      const ns = arrOf(t.notes), ln = ns[ns.length - 1];
      if (ln && clean(ln.x)) put(b, t.done ? "결과" : "진행", sentence(ln.x), true);
      b.memo = memoCut(scrub(t.memo || ""));
      if (b.memo) { b.sum = memoPts(b.memo, b, SUM_MAX, col); b.sum.concat(arrOf(b.more)).slice(0, MORE_MAX).forEach(x => put(b, "메모", x, false)); }
      ns.slice(0, -1).reverse().slice(0, 4).forEach(x => { if (x && clean(x.x)) put(b, "진행", sentence(x.x), false); });
      if (b.who.length) put(b, "담당", b.who.join(", "), false);
      if (t.file && t.file.url && FILE_RE.test(t.file.url)) b.docs.push({ url: t.file.url, name: t.file.name || "" });
      const late = !t.done && t.due < today;
      b.st0 = t.done ? "done" : late || (col === "prev" && today > to) ? "late" : ns.length ? "prog" : "plan";
      b.bonus += 2 + (t.star ? 15 : 0);
      const cat = T.catOf ? T.catOf(t) : "";
      if (cat === "check" || cat === "doc") b.bonus += 4;
      return b;
    });
  }
  /* 점검 기한(보안 기록부) — 주기 점검은 양식마다, 매일 점검은 한 항목(요일별 기록 띠) */
  function seclogItems(from, to, col, today) {
    const S = window.SemisSeclog;
    if (!S || typeof S.calItems !== "function" || !modCan("inspection")) return [];
    let L = [];
    try { L = arrOf(S.calItems(from, to, today)); } catch (e) { L = []; }
    const out = [];
    const per = new Map();
    L.filter(x => x && /^sl:/.test(x.ik)).forEach(x => { const tid = x.ik.split(":")[1]; if (!per.has(tid)) per.set(tid, []); per.get(tid).push(x); });
    per.forEach((xs, tid) => {
      const b = newBase("sl:" + tid, "seclog");
      b.c0 = "sec";
      b.t0 = tidyTitle(xs[0].title);
      b.when = xs.map(x => mdw(x.end)).join(", ");
      b.first = xs[0].end + " 98";
      put(b, "기한", b.when, true);
      const sub = clean(xs[0].sub);
      if (sub) put(b, "대상", sub.replace(/ · 이상 있음$/, ""), true);
      if (xs.some(x => /이상 있음/.test(x.sub || ""))) { put(b, "결과", "이상 있음", true); b.res = true; }
      const done = xs.every(x => x.done), late = xs.some(x => x.late);
      b.st0 = done ? (b.res ? "res" : "done") : late || (col === "prev" && today > to) ? "late" : "plan";
      b.bonus += done ? -10 : late ? 0 : -14;
      out.push(b);
    });
    const days = L.filter(x => x && /^sld:/.test(x.ik));
    if (days.length) {
      const b = newBase("sld", "seclog");
      b.c0 = "sec"; b.t0 = "보안 기록부 일일 점검"; b.first = from + " 97";
      const by = {}; days.forEach(x => { by[x.start] = x; });
      const cells = [];
      for (let d = from; d <= to; d = addDays(d, 1)) {
        const x = by[d];
        cells.push({ d: WD[dowOf(d)], st: !x ? "none" : x.done ? "ok" : x.soft || d >= today ? "wait" : "miss" });
      }
      const past = cells.filter(c => c.st === "ok" || c.st === "miss"), ok = cells.filter(c => c.st === "ok").length, miss = past.length - ok;
      b.when = mdw(from) + " ~ " + mdw(to);
      put(b, "기간", b.when, true);
      if (past.length) put(b, "이행", past.length + "일 중 " + ok + "일 기록" + (miss ? " · 누락 " + miss + "일" : ""), true);
      b.viz = { k: "days", title: "일일 점검", sub: past.length ? "기록 " + ok + "/" + past.length + "일" : "예정", days: cells };
      b.st0 = miss ? "late" : past.length === cells.filter(c => c.st !== "none").length && past.length ? "done" : past.length ? "prog" : "plan";
      b.bonus += miss ? 0 : -12;
      out.push(b);
    }
    return out;
  }
  /* 교육 전파 */
  function learnItems(from, to, col, today) {
    const L = window.SemisLearn;
    if (!L || typeof L.calItems !== "function" || !modCan("learn")) return [];
    let xs = [];
    try { xs = arrOf(L.calItems(from, to, today)); } catch (e) { xs = []; }
    return xs.filter(x => x && x.ik).map(x => {
      const b = newBase(x.ik, "learn");
      const t = tidyTitle(x.title);
      const cl = classify([{ title: t, memo: "" }]);
      b.c0 = cl.c === "off" ? "etc" : cl.c;
      b.t0 = t;
      b.when = x.end && x.end !== x.start ? mdw(x.start) + " ~ " + mdw(x.end) : mdw(x.start);
      b.first = x.start + " 96";
      put(b, "기간", b.when, true);
      const m = /완료\s*(\d+)\s*\/\s*(\d+)/.exec(String(x.sub || ""));
      if (m && +m[2]) {
        const okN = +m[1], n = +m[2];
        put(b, "이수", okN + "/" + n + "명 (" + Math.round(okN / n * 100) + "%)", true);
        b.viz = { k: "meter", title: "교육 이수", sub: okN + "/" + n + "명", ok: okN, n };
      }
      b.st0 = x.done ? "done" : x.start <= today && today <= x.end ? "prog" : col === "prev" ? (x.start > today ? "plan" : x.end > to ? "prog" : "done") : x.start < from ? "prog" : "plan";
      b.cont = col === "cur" && !x.done && x.start < from;
      b.bonus += 4;
      return b;
    });
  }
  function scoreOf(b, col) {
    const t = b.t0 + " " + b.lines.join(" ");
    let s = IMP_A.test(t) ? 25 : IMP_B.test(t) ? 12 : IMP_C.test(t) ? 6 : 0;
    if (OUT_RE.test(b.t0) && MEET_RE.test(b.t0)) s += 6;
    s += b.bonus;
    s += b.st0 === "late" ? 18 : b.st0 === "res" ? 8 : b.st0 === "prog" ? 4 : b.st0 === "done" && col === "prev" ? 3 : 0;
    if (b.pics.length) s += 4;
    if (b.viz) s += 6;
    if (b.docs.length) s += 2;
    s += Math.min(6, Math.max(0, b.lines.length + (b.sum.length ? 1 : 0) - 1) * 2);
    return s;
  }
  /* 날짜로 정하는 상태의 '오늘' — 기준일(전주 금요일)이 지난 보고는 전주 칸 = 그 주가 끝난 것으로, 금주 칸 = 아직 시작 전으로 본다
     (기준일 뒤에 열어도 금주 계획이 '완료'로 바뀌지 않게). 점검 기록(일일 점검)의 전주 칸은 실제 오늘 — 아직 안 온 날을 누락으로 세지 않는다 */
  function autoItems(from, to, col, hide) {
    col = col === "prev" ? "prev" : "cur";
    const real = todayISO(), wkK = col === "prev" ? addDays(from, 7) : from, after = real > basisOf(wkK);
    const today = !after ? real : col === "prev" ? (real > wkK ? real : wkK) : addDays(wkK, -1);
    const at = after ? basisOf(wkK) : real, ix = deskIdx();
    const items = schedItems(from, to, col, today, ix, hide, at).concat(taskItems(from, to, col, today), seclogItems(from, to, col, col === "prev" ? real : today), learnItems(from, to, col, today));
    items.forEach(b => { b.d0 = b.lines.concat(sumBlock(b.sum)).join("\n"); b.score = scoreOf(b, col); b.sg = sgOf(b); });
    return items.sort((a, b) => a.first.localeCompare(b.first) || a.t0.localeCompare(b.t0, "ko"));
  }

  /* ── 저장 자료 ── */
  const store = () => (isObj(D()[KEY]) ? D()[KEY] : {});
  const recOf = (wk) => (isObj(store()[wk]) ? store()[wk] : null);
  const colOwn = (r, c) => (r && isObj(r[c]) && r[c].own ? r[c] : null);
  /* 보고 단계(Mark 2026-12-31 — 마감 전까지는 일정 · 메모를 실시간으로) — draft 작성 중(원천 그대로, 보고일까지) · done 보고 끝(잠금 · 엑셀 보관)
     · fix 보고일이 지난 뒤 다시 연 보고(자동 항목은 마감 때 자료, 문구는 고칠 수 있음). 그 밖에 남은 고정 자료(옛 판의 기준일 고정)는 쓰지 않는다 */
  const fixOf = (wk) => { const r = recOf(wk); return r && isObj(r.fix) && (r.done || (r.open && todayISO() > dueOf(wk))) ? r.fix : null; };
  const stageOf = (wk) => { const r = recOf(wk); return r && r.done ? "done" : fixOf(wk) ? "fix" : "draft"; };
  const locked = (wk) => stageOf(wk) === "done";
  const canW = (wk) => SeMIS.canEdit() && !locked(wk);
  /* 고정 자료 ↔ 자동 항목 — 그릴 때 쓰는 칸만(빈 값은 뺀다) */
  const FIX_KEYS = ["key", "src", "c0", "why", "t0", "when", "first", "who", "place", "memo", "lines", "facts", "pics", "viz", "docs", "st0", "res", "rep", "sum", "cont", "safe", "ids", "plan", "gone", "mem", "cx", "dt", "clk", "sub", "d0", "score"];
  /* 마감한 보고에 남기지 않는 칸 — 고칠 때만 쓰는 보완 자료(문장은 d0 에 있다) */
  const SLIM_DROP = ["facts", "memo", "why", "lines", "sum", "docs", "cx", "dt", "clk", "sub"];
  function packBase(b, slim) {
    const o = {};
    FIX_KEYS.forEach(k => {
      let v = b[k];
      if (slim && SLIM_DROP.indexOf(k) >= 0) return;
      if (k === "memo" && typeof v === "string") v = v.slice(0, 1500);
      if (k === "facts" && Array.isArray(v)) v = v.slice(0, 10);
      if (v == null || v === "" || v === false || (Array.isArray(v) && !v.length)) return;
      o[k] = clone(v);
    });
    return o;
  }
  function fixedBases(m) {
    return Object.keys(m).map(k => (isObj(m[k]) ? Object.assign(newBase(k, m[k].src || "sched"), clone(m[k]), { key: k }) : null)).filter(Boolean)
      .map(b => { if (typeof b.d0 !== "string") b.d0 = b.lines.concat(sumBlock(b.sum)).join("\n"); b.d0 = unclip(b.d0, b); if (typeof b.score !== "number") b.score = 0; return b; })
      .sort((a, b) => String(a.first).localeCompare(String(b.first)) || a.t0.localeCompare(b.t0, "ko"));
  }
  const okSec = (c) => SEC_IDS.indexOf(c) >= 0;

  /* ══ 보고 건 — 준비 · 진행 · 결과 보고처럼 나뉜 일정 · 할 일을 한 항목으로 ══
     원천(autoItems)은 그대로 두고, 칸에 싣기 직전에 같은 건을 하나로 합친다. 한 건의 판별은 이름 · 날짜(js/weekcase.js), 여기서는 줄을 만든다.
     · 열쇠 = 대표 일정의 열쇠. 합친 항목을 고치면 ov[열쇠].g = 1 — 그 열쇠가 계속 대표다.
     · 그 칸에서 따로 고친 · 뺀 일정(g 없음)과 '따로 떼기'한 일정(보고 기록 grp.split)은 묶지 않는다.
     · 고정한 보고는 합친 결과와 함께 재료(sub)도 적어 두어 고정 뒤에도 뗄 수 있다. */
  const CASE_BACK = 28, CASE_FWD = 28;
  function grpOf(wk) {
    const split = new Set(), join = {};
    for (let i = 4; i >= 0; i--) {
      const r = recOf(addDays(wk, -7 * i)), g = r && isObj(r.grp) ? r.grp : null;
      if (!g) continue;
      if (isObj(g.split)) Object.keys(g.split).forEach(k => { if (g.split[k]) split.add(k); else split.delete(k); });
      if (isObj(g.join)) Object.assign(join, g.join);
    }
    return { split, join };
  }
  /* 두 칸 앞뒤 4주의 일정 · 할 일 · 교육 전파에서 같은 건을 찾는다 */
  function caseIndex(wk) {
    if (!WC) return [];
    const r0 = addDays(wk, -7), r1 = addDays(wk, 6), w0 = addDays(r0, -CASE_BACK), w1 = addDays(r1, CASE_FWD), today = todayISO();
    const nodes = [], by = new Map();
    occs(w0, w1).forEach(o => {
      if (o.e.spb || WC.noise({ title: o.e.title, yellow: o.e.color === "yellow" })) return;
      if (o.rep && /^(daily|weekly|2week)$/.test(String(o.e.repeat && o.e.repeat.freq))) return;
      const k = "a:" + tkey(o.e.title);
      if (!by.has(k)) by.set(k, []);
      by.get(k).push(o);
    });
    by.forEach((list, k) => {
      /* 같은 이름이 여러 번이면 보고 기간에 걸친 회차와 그 앞뒤 열흘만 한 덩어리로 */
      list.sort((a, b) => a.s.localeCompare(b.s));
      let use = list.filter(o => o.s <= r1 && o.en >= r0);
      if (!use.length) { const p = list.filter(o => o.en < r0); use = [p.length ? p[p.length - 1] : list[0]]; }
      const lo = addDays(use[0].s, -10), hi = addDays(use[use.length - 1].en, 10);
      use = list.filter(o => o.en >= lo && o.s <= hi);
      const e = use[0].e, au = use.map(o => auditOf(o.e)).find(Boolean);
      const en = use.reduce((m, o) => (o.en > m ? o.en : m), use[0].en);
      nodes.push({ k, title: clean(e.title), s: dayNo(use[0].s), e: dayNo(en), src: "sched", per: use.some(o => o.rep), g: au ? "aud:" + au.a.id : "", dn: use.every(o => o.dn) || en < today,
        oc: use.map(o => [o.s, o.en]) });
    });
    const T = window.SemisTasks;
    if (T && T.canUse && T.canUse() && modCan("tasks")) T.list().forEach(t => {
      if (!t || !t.id || !isISO(t.due) || t.due < w0 || t.due > w1 || WC.noise({ title: t.t, task: true, star: t.star })) return;
      nodes.push({ k: "t:" + t.id, title: clean(t.t), s: dayNo(t.due), e: dayNo(t.due), src: "task", dn: !!t.done, oc: [[t.due, t.due]] });
    });
    const L = window.SemisLearn;
    if (L && typeof L.calItems === "function" && modCan("learn")) {
      let xs = [];
      try { xs = arrOf(L.calItems(w0, w1, today)); } catch (e) { xs = []; }
      xs.filter(x => x && x.ik && isISO(x.start)).forEach(x => nodes.push({ k: x.ik, title: tidyTitle(x.title), s: dayNo(x.start), e: dayNo(isISO(x.end) ? x.end : x.start), src: "learn", dn: !!x.done, oc: [[x.start, isISO(x.end) ? x.end : x.start]] }));
    }
    return WC.cluster(nodes, grpOf(wk)).map(cs => {
      const nm = WC.caseTitle(cs.lead, cs.mem);
      return { t: tidyTitle(nm.t), own: nm.own, lat: nm.lat, lead: cs.lead.k, ls: cs.lead.s, le: cs.lead.e, mem: cs.mem };
    });
  }
  /* 그 칸에서 사람이 손댄 일정인가 — 순서(o)만 바뀐 것은 아님. g = 합친 항목째 고친 것 · ref · sg 는 표시일 뿐 */
  const ownEdit = (o) => isObj(o) && !o.g && Object.keys(o).some(k => !/^(o|g|ref|sg)$/.test(k));
  const kvOf = (l) => { const m = /^□\s*\(([^)]+)\)\s*[:：]\s*(.+)$/.exec(String(l).trim()); return m ? { k: m[1], v: m[2] } : null; };
  /* 합치기 — subs 그 칸에 든 원래 항목(1개 이상), cx 건의 이름 · 대표 · 앞뒤 단계 */
  function mergeBases(subs, cx, col, anchor) {
    subs = subs.slice().sort((a, b) => a.first.localeCompare(b.first));
    const iso = (b) => (b.dt && isISO(b.dt[0]) ? b.dt : [b.first.slice(0, 10), b.first.slice(0, 10)]);
    const wt = (b) => (b.clk ? -10 : 0) + WC.weight({ title: b.t0, src: b.src, s: dayNo(iso(b)[0]), e: dayNo(iso(b)[1]) }) + (b.key === cx.lead ? 100 : 0);
    const L = subs.slice().sort((a, b) => wt(b) - wt(a))[0], hasLead = L.key === cx.lead;
    const b = Object.assign(newBase(L.key, L.src), clone(L), { sub: undefined, plan: L.plan || null });
    b.key = anchor || L.key;
    const names = subs.map(x => x.t0);
    /* 제목 — 본 일정이 이 칸에 있으면 그 이름, 앞뒤 단계만 있으면 '준비 · 결과 보고' */
    if (/^(post|cancel)$/.test(L.st0) && subs.length === 1) b.t0 = L.t0;
    else if (hasLead) b.t0 = cx.own && subs.length === 1 ? L.t0 : cx.t;
    else b.t0 = WC.phaseTitle(cx.t, dayNo(iso(subs[subs.length - 1])[1]) <= cx.ls ? "pre" : dayNo(iso(subs[0])[0]) >= cx.le ? "post" : "", names);
    /* 단계 줄 — 같은 날 일정 · 할 일에 두 번 적은 것은 하나로, 제목이 된 본 일정은 빼고 */
    const steps = [];
    subs.forEach(x => {
      if (hasLead && cx.own && x === L) return;
      const d = iso(x), tw = steps.find(y => y.d[0] === d[0] && WC.twin(y.n, x.t0));
      const open = /^(late|prog|plan)$/.test(x.st0);
      if (tw) { if (open) tw.open = true; if (tw.c && !x.clk) { tw.n = x.t0; tw.c = false; } return; }
      if (hasLead && cx.own && d[0] === iso(L)[0] && WC.twin(L.t0, x.t0)) return;
      steps.push({ d, n: x.t0, c: !!x.clk, open, w: wt(x), x: x.st0 === "post" ? " (연기)" : x.st0 === "cancel" ? " (취소)" : "" });
    });
    const dtx = (d) => (d[1] !== d[0] ? mdw(d[0]) + " ~ " + mdw(d[1]) : mdw(d[0]));
    const stp = (y) => dtx(y.d) + " " + WC.stepText(y.n, cx.lat) + (y.x || "") + (col === "prev" && y.open && y.d[1] < todayISO() ? " (미완료)" : "");
    const kv = (x) => arrOf(x.lines).map(l => ({ l, m: kvOf(l) })).filter(y => y.m);
    const WHEN = /^(일시|기한|기간)$/, lines = [];
    const d0 = subs.reduce((m, x) => (iso(x)[0] < m ? iso(x)[0] : m), iso(subs[0])[0]), d1 = subs.reduce((m, x) => (iso(x)[1] > m ? iso(x)[1] : m), iso(subs[0])[1]);
    if (subs.length > 1) b.when = dtx([d0, d1]);
    if ((hasLead && cx.own) || subs.length === 1 || !steps.length) kv(L).filter(y => WHEN.test(y.m.k)).forEach(y => lines.push(y.l));
    else lines.push("□ (일시): " + b.when);
    kv(L).filter(y => y.m.k === "장소").forEach(y => lines.push(y.l));
    if (cx.moved) lines.push("□ (변경): " + mdw(cx.moved) + "로 연기");
    if (cx.past) lines.push("□ (경과): " + mdw(cx.past.d) + " " + WC.stepText(cx.past.t, cx.lat) + " 완료");
    if (subs.length === 1) { if (b.t0 !== L.t0 && steps.length && squash(b.t0).indexOf(squash(WC.stepText(steps[0].n, cx.lat))) < 0) lines.push("□ (내용): " + WC.stepText(steps[0].n, cx.lat)); }
    else if (steps.length === 1) lines.push(hasLead && cx.own ? "□ (추진 사항): " + stp(steps[0]) : "□ (내용): " + WC.stepText(steps[0].n, cx.lat));
    else if (steps.length) {
      const top = steps.length > STEP_MAX ? steps.slice().sort((x, y) => y.w - x.w).slice(0, STEP_MAX) : steps;
      lines.push("□ (추진 사항)", ...steps.filter(y => top.indexOf(y) >= 0).map(y => "○ " + stp(y)));
    }
    /* 결과 · 결정 · 수치 줄 — 대표 것은 모두, 나머지에서는 두 줄까지 */
    kv(L).filter(y => !WHEN.test(y.m.k) && y.m.k !== "장소").forEach(y => lines.push(y.l));
    let n = 0;
    const rest = [];
    subs.filter(x => x !== L).forEach(x => kv(x).forEach(y => {
      if (WHEN.test(y.m.k) || lines.indexOf(y.l) >= 0) return;
      if (n < 2 && /^(결과|결정|이수|실적|지적|조치)$/.test(y.m.k)) { n++; lines.push(y.l); } else rest.push(y.l);
    }));
    if (cx.next) lines.push("□ (향후): " + mdw(cx.next.d) + " " + WC.stepText(cx.next.t, cx.lat) + (cx.next.n > 1 ? " 외 " + (cx.next.n - 1) + "건" : ""));
    b.lines = lines;
    if (subs.length > 1) {
      const uniq = (k, key) => { const seen = new Set(); return [L].concat(subs.filter(x => x !== L)).flatMap(x => arrOf(x[k])).filter(v => { const q = key ? key(v) : String(v); if (seen.has(q)) return false; seen.add(q); return true; }); };
      b.facts = rest.concat(uniq("facts")).filter((x, i, a) => a.indexOf(x) === i && lines.indexOf(x) < 0).slice(0, 14);
      const have = lines.map(squash).join("|");
      const pts = [L].concat(subs.filter(x => x !== L && !x.clk)).flatMap(x => arrOf(x.sum).map((t, i) => ({ t, w: Array.isArray(x.sw) && x.sw[i] != null ? x.sw[i] : ptScore(t, col) }))).filter((x, i, a) => a.findIndex(y => squash(y.t) === squash(x.t)) === i && have.indexOf(squash(x.t)) < 0);
      const ptop = pts.slice().sort((x, y) => y.w - x.w || pts.indexOf(x) - pts.indexOf(y)).slice(0, steps.length >= 3 ? 2 : SUM_MAX);
      b.sum = pts.filter(x => ptop.indexOf(x) >= 0).map(x => x.t); b.sw = pts.filter(x => ptop.indexOf(x) >= 0).map(x => x.w);
      pts.filter(x => ptop.indexOf(x) < 0).forEach(x => b.facts.push("□ (메모): " + x.t));
      b.pics = uniq("pics", v => v.url); b.docs = uniq("docs", v => v.url); b.who = uniq("who"); b.ids = uniq("ids").slice(0, 24);
      b.memo = memoCut(subs.map(x => x.memo).filter(Boolean).join("\n"));
      if (!b.viz || b.viz.k === "span") b.viz = (subs.find(x => x.viz && x.viz.k !== "span") || {}).viz || b.viz;
      b.first = subs[0].first;
      if (b.c0 === "etc") b.c0 = (subs.find(x => okSec(x.c0) && x.c0 !== "etc") || {}).c0 || "etc";
      /* 상태 — 모두 끝났으면 완료 · 결과, 본 일정이 늦었거나 남은 것이 모두 늦었으면 지연, 일부만 끝났으면 진행 */
      const sts = subs.map(x => x.st0), fin = (x) => /^(done|res|post|cancel)$/.test(x), left = sts.filter(x => !fin(x));
      b.res = subs.some(x => x.res);
      b.st0 = !left.length ? (b.res ? "res" : "done") : left.every(x => x === "late") && (left.length === sts.length || L.st0 === "late") ? "late" : left.length < sts.length || left.indexOf("prog") >= 0 || left.indexOf("late") >= 0 ? "prog" : "plan";
      b.bonus = Math.max.apply(null, subs.map(x => x.bonus)) + Math.min(6, 2 * (subs.length - 1));
      b.safe = subs.some(x => x.safe); b.rep = L.rep;
      b.mem = subs.map(x => ({ k: x.key, t: x.t0, w: x.when }));
      b.sub = subs.map(x => { const y = packBase(x, false); delete y.sub; return y; });
      b.sg = hash(subs.map(x => x.sg).filter(Boolean).sort().join("|"));
    }
    b.cx = cx; b.cont = false; b.gone = false; b.why = "";
    /* 분류 — 원래 이름에 단서가 없으면 건의 이름으로 */
    if (b.c0 === "etc" && b.t0 !== L.t0) { const k = classify([{ title: b.t0, memo: "" }]).c; if (okSec(k)) b.c0 = k; }
    b.d0 = b.lines.concat(sumBlock(b.sum)).join("\n");
    b.score = scoreOf(b, col);
    if (/^(post|cancel)$/.test(b.st0)) b.score = Math.min(b.score, 12);
    return b;
  }
  const STEP_MAX = 4;
  const CLERK_LESS = 10;   // 업로드 · 회신 같은 서류 처리만 있는 항목의 중요도 낮춤
  /* 임원 보고 이름으로 — 보낸 곳 · 안내 · 요청 말을 덜고, 이름 끝의 (연기) · (취소)는 상태로 */
  function trimBase(b) {
    if (!/^(sched|task|learn)$/.test(b.src) || b.key === "g:spb" || b.c0 === "off") return;
    const m = /\s*[([]\s*(연기|취소)(?:\s*됨)?\s*[)\]]\s*$/.exec(b.t0);
    if (m && b.t0.length - m[0].length >= 4) { b.t0 = clean(b.t0.slice(0, m.index)); b.st0 = m[1] === "연기" ? "post" : "cancel"; b.sum = []; b.viz = null; b.cont = false; b.d0 = b.lines.join("\n"); b.score = Math.min(b.score, 12); }
    b.clk = WC.clerical(b.t0) && !/(?:공유|전달)[\s!]*$/.test(b.t0);
    b.t0 = WC.execTitle(b.t0);
  }
  function groupBases(bases, wk, c, ov, cases) {
    if (!WC) return bases;
    const [from, to] = rangeOf(wk, c), other = rangeOf(wk, c === "prev" ? "cur" : "prev");
    const inR = (n, r) => n.oc.some(o => o[0] <= r[1] && o[1] >= r[0]);
    bases.forEach(trimBase);
    const by = new Map(bases.map(b => [b.key, b])), out = new Set(bases);
    cases.forEach(cs => {
      const mem = cs.mem.filter(n => by.has(n.k));
      mem.forEach(n => { const b = by.get(n.k), o = n.oc.filter(x => x[0] <= to && x[1] >= from); if (o.length) b.dt = [o[0][0], o[o.length - 1][1]]; });
      let inn = mem.map(n => by.get(n.k)).filter(b => b.c0 !== "off" && !ownEdit(ov[b.key]));
      /* 합친 항목끼리 다시 합쳤을 때 — 남긴 쪽이 대표, 빼 둔 쪽은 따로 둔다 */
      if (inn.some(b => isObj(ov[b.key]) && ov[b.key].g && ov[b.key].sel !== -1)) inn = inn.filter(b => !(isObj(ov[b.key]) && ov[b.key].sel === -1));
      if (!inn.length) return;
      const keys = new Set(inn.map(b => b.key)), rest = cs.mem.filter(n => !by.has(n.k)), both = cs.mem.some(n => inR(n, other));
      /* 앞뒤 단계 — 같은 장의 옆 칸에 이미 있으면 적지 않는다 */
      const a = c === "cur" && !both ? rest.filter(n => isoOf(n.e) < from && n.dn).pop() : null;
      const z = c === "cur" || !both ? rest.filter(n => isoOf(n.s) > to) : [];
      const cx = { t: cs.t, own: cs.own, lat: cs.lat, lead: cs.lead, ls: cs.ls, le: cs.le };
      if (a) cx.past = { d: isoOf(a.e), t: a.title };
      /* 연기한 일 — 같은 건의 뒤 일정이 있으면 옮긴 날짜를 적는다 */
      if (inn.length === 1 && inn[0].st0 === "post" && inn[0].dt) { const mv = cs.mem.find(n => isoOf(n.s) > inn[0].dt[1] && !WC.clerical(n.title)); if (mv) cx.moved = isoOf(mv.s); }
      if (z.length && !cx.moved) cx.next = { d: isoOf(z[0].s), t: z[0].title, n: z.length };
      /* 이어지는 일(전주에 시작해 금주까지) — 그 건의 전주 단계가 그것뿐일 때만 이어짐으로 보고 그 열쇠를 대표로 */
      const ct = inn.find(b => b.cont), onlyCt = ct && cs.mem.filter(n => inR(n, other)).every(n => n.k === ct.key);
      const g = inn.find(b => isObj(ov[b.key]) && ov[b.key].g);
      const m = mergeBases(inn, cx, c, onlyCt ? ct.key : g ? g.key : "");
      if (onlyCt) m.cont = true;
      keys.forEach(k => out.delete(by.get(k)));
      out.add(m);
      if (inn.every(b => b.clk)) m.score -= CLERK_LESS / 2;
    });
    out.forEach(b => { if (WC.routine(b.t0)) b.score -= CLERK_LESS * 2; });
    out.forEach(b => { if (!b.cx && (b.src === "sched" || b.src === "task") && b.c0 !== "off" && b.key !== "g:spb" && !b.safe && !b.res && b.clk) b.score -= CLERK_LESS; });
    return Array.from(out).sort((a, b) => a.first.localeCompare(b.first) || a.t0.localeCompare(b.t0, "ko"));
  }
  /* 따로 떼기 — 이 보고부터(두 칸 모두 · 다음 보고에도) 그 일정을 묶지 않는다 */
  function splitItem(wk, k) {
    if (!canW(wk) || !k) return false;
    recMut(wk, r => { if (!isObj(r.grp)) r.grp = {}; if (!isObj(r.grp.split)) r.grp.split = {}; r.grp.split[k] = 1; r.at = new Date().toISOString(); r.by = me(); });
    return true;
  }
  /* 손으로(또는 AI 답을 확인하고) 합친 일정은 다음 보고에서도 한 건으로 — 첫 항목이 대표 */
  function joinItems(wk, its) {
    const ks = Array.from(new Set(its.filter(x => x && x.auto && /^(a:|t:|l)/.test(x.key)).flatMap(x => { const m = arrOf(x.base.mem).map(y => y.k); return m.length ? m : [x.key]; })));
    if (ks.length < 2 || locked(wk)) return false;
    recMut(wk, r => {
      if (!isObj(r.grp)) r.grp = {};
      if (!isObj(r.grp.join)) r.grp.join = {};
      ks.forEach(k => { r.grp.join[k] = ks[0]; if (isObj(r.grp.split)) delete r.grp.split[k]; });
      const sp = grpOf(wk).split;
      ks.forEach(k => { if (sp.has(k)) { if (!isObj(r.grp.split)) r.grp.split = {}; r.grp.split[k] = 0; } });
    });
    return true;
  }
  /* 고정한 보고에서 따로 떼기 — 적어 둔 재료(sub)로 나머지를 다시 합치고 뗀 것은 한 항목으로 */
  function splitFixed(autos, wk, c) {
    const { split } = grpOf(wk);
    if (!split.size) return autos;
    return autos.flatMap(b => {
      if (!Array.isArray(b.sub) || !b.sub.some(x => split.has(x.key))) return [b];
      const all = b.sub.map(x => Object.assign(newBase(x.key, x.src || "sched"), clone(x)));
      const off = all.filter(x => split.has(x.key)), rest = all.filter(x => !split.has(x.key));
      const out = rest.length ? [mergeBases(rest, b.cx || { t: b.t0, own: true, lead: b.key, ls: 0, le: 0 }, c, rest.some(x => x.key === b.key) ? b.key : "")] : [];
      const all2 = out.concat(off);
      if (b.plan) { const h = all2.find(x => x.key === b.plan.key || arrOf(x.mem).some(m => m.k === b.plan.key)) || all2[0]; h.plan = b.plan; }
      if (b.cont) { const h = all2.find(x => x.key === b.key); if (h) h.cont = true; }
      return all2;
    });
  }
  const okSt = (s) => ST_IDS.indexOf(s) >= 0 || s === "none";
  const num = (v) => (typeof v === "number" && isFinite(v) ? v : null);
  const picList = (v) => (Array.isArray(v) ? v.filter(p => isObj(p) && typeof p.url === "string" && FILE_RE.test(p.url)).slice(0, PIC_MAX).map(p => ({ url: p.url, name: String(p.name || "") })) : null);
  /* 지난주 금주 계획을 이어받을 때 상태는 다시 계산(예정 → 이번 주 전주 칸에서는 완료 등) */
  const noSt = (o) => { const c = clone(o); if (isObj(c)) Object.keys(c).forEach(k => { if (isObj(c[k])) delete c[k].s; }); else if (Array.isArray(c)) c.forEach(x => { if (isObj(x)) delete x.s; }); return c; };
  function colSrc(wk, c) {
    const own = colOwn(recOf(wk), c);
    if (own) return { ov: isObj(own.ov) ? own.ov : {}, add: arrOf(own.add), inh: false };
    if (c === "prev") {
      const p = colOwn(recOf(addDays(wk, -7)), "cur");
      if (p) return { ov: noSt(isObj(p.ov) ? p.ov : {}), add: noSt(arrOf(p.add)), inh: true };
    }
    return { ov: {}, add: [], inh: false };
  }
  /* ── 계획 → 실적 ── 지난 보고(wk-7)의 금주 칸에 실린 항목. 지난 보고를 저장 · 마감한 적이 없으면 연결하지 않는다(기준일이 지난 보고는 화면을 열 때 autoKeep 이 기록을 만든다) */
  function planOf(wk, depth) {
    if (depth >= 1) return null;
    const pw = addDays(wk, -7);
    if (!recOf(pw)) return null;
    let rep;
    try { rep = report(pw, { depth: depth + 1 }); } catch (e) { return null; }
    const out = [];
    rep.cur.secs.forEach(sec => sec.items.forEach(it => out.push({ key: it.key, auto: !!it.auto, id: it.id || "", c: it.c, t: clean(it.t), te: !!it.auto && it.base && clean(it.t) !== clean(it.base.t0),
      st: it.st, i: out.length, src: it.base ? it.base.src : "", ids: it.base ? arrOf(it.base.ids) : [], mem: it.base ? arrOf(it.base.mem).map(m => m.k) : [], pin: it.sel === 1, when: it.base ? it.base.when : "", d: it.d, s: it.s, img: it.img, vzRaw: it.vzRaw })));
    return out;
  }
  /* 계획에 있었는데 이번 전주 기간에 원천이 없는 항목 — 일정이 뒤로 옮겨졌으면 연기, 없어졌으면 취소(상태 · 문구는 고칠 수 있다) */
  function stubOf(p, from, to) {
    const b = newBase(p.key, p.src || "sched");
    b.c0 = okSec(p.c) ? p.c : "etc"; b.t0 = p.t; b.first = from + " 95"; b.gone = true; b.when = p.when || "";
    let st = "cancel", line = "해당 기간 실적 없음";
    if (/^a:/.test(p.key)) {
      const later = occs(addDays(to, 1), addDays(to, 120)).filter(o => !o.rep && ("a:" + tkey(o.e.title) === p.key || p.ids.indexOf(String(o.e.id || "")) >= 0))
        .sort((x, y) => x.s.localeCompare(y.s))[0];
      if (later) { st = "post"; line = whenText([later]) + "로 연기"; }
      else line = "일정 취소";
    } else if (/^t:/.test(p.key)) {
      const T = window.SemisTasks;
      const t = T && T.list && T.canUse && T.canUse() ? T.list().find(x => x && x.id === p.key.slice(2)) : null;
      if (!t) line = "할 일 삭제";
      else if (t.done) { st = "done"; line = "완료"; }
      else if (isISO(t.due) && t.due > to) { st = "post"; line = "기한 " + mdw(t.due) + "로 변경"; }
      else { st = "late"; line = "기한 경과 · 미완료"; }
    } else if (p.key === "x:safefix") { st = "prog"; line = "개선 조치 계속 진행"; }
    else if (p.key === "g:spb") line = "실적 없음";
    if (p.when) put(b, "계획", (/^t:/.test(p.key) ? "기한 " : "") + p.when, true);
    put(b, st === "post" ? "변경" : "결과", line, true);
    b.st0 = st;
    b.d0 = b.lines.join("\n"); b.score = 0;
    return b;
  }
  function linkPlan(autos, plan, from, to) {
    const pk = new Set(plan.map(p => p.key));
    const used = new Set();
    plan.filter(p => p.auto).forEach(p => {
      let a = autos.find(x => x.key === p.key);
      /* 일정 이름을 바꿔 키가 달라진 것 — 같은 일정(id)이면 같은 일 */
      if (!a && p.ids.length) a = autos.find(x => x.src === "sched" && !pk.has(x.key) && !used.has(x.key) && arrOf(x.ids).some(id => p.ids.indexOf(id) >= 0));
      /* 금주 계획 '지적 사항 개선 조치' → 전주 실시 안전점검 결과 */
      if (!a && p.key === "x:safefix") a = autos.find(x => x.safe && !used.has(x.key));
      /* 한 건으로 묶인 항목 안에 있는 계획 — 그 항목이 이 계획의 실적이다(여러 계획이 한 건이면 앞의 것 하나만 적는다) */
      if (!a) { const ks = [p.key].concat(p.mem || []); a = autos.find(x => (arrOf(x.mem).some(m => ks.indexOf(m.k) >= 0) || (!pk.has(x.key) && ks.indexOf(x.key) >= 0))); if (a && a.plan) return; }
      if (!a) { a = stubOf(p, from, to); autos.push(a); }
      used.add(a.key);
      a.plan = { key: p.key, t: p.te || a.gone ? p.t : "", c: p.c, i: p.i, st: p.st || "" };
      if (p.pin) a.plan.pin = 1;
    });
    return autos;
  }
  /* 고친 값의 꼭 넣기(1) · 빼기(-1) · 자동 선별(0) — 옛 c: "off" 는 빼기 */
  const selOf = (o) => (!isObj(o) ? 0 : o.sel === 1 || o.sel === -1 ? o.sel : o.c === "off" ? -1 : 0);
  /* 마감 후 등록 — 마감한 뒤에 새로 적었거나 이 기간으로 옮겨 온 일정 · 할 일(보고일이 지난 뒤 다시 연 보고에서만). 보고서는 그대로 두고 '넣지 않은 항목'에 후보로만 보인다.
     넣으면(+) 그때 내용을 고정 자료에 적어 둔다(setItem). 두 칸에 걸치면 전주 칸에만 */
  function lateBases(wk, c, fx, hide) {
    const keys = new Set(), ids = new Set();
    COLS.forEach(cc => { const m = isObj(fx[cc.id]) ? fx[cc.id] : {}; Object.keys(m).forEach(k => { if (!isObj(m[k])) return; keys.add(k); arrOf(m[k].mem).forEach(x => keys.add(x.k)); arrOf(m[k].ids).forEach(x => ids.add(x)); }); });
    const pick = (cc) => { const [a, b] = rangeOf(wk, cc); return autoItems(a, b, cc, hide).filter(x => /^(sched|task)$/.test(x.src) && x.c0 !== "off" && !x.rep && !keys.has(x.key) && !x.ids.some(i => ids.has(i))); };
    const out = pick("prev");
    const list = c === "prev" ? out : pick("cur").filter(x => !out.some(y => y.key === x.key));
    list.forEach(b => { if (WC) trimBase(b); b.late = true; b.cont = false; });
    return list;
  }
  /* ── 고친 글 ↔ 지금 일정(Mark 2026-12-31) ──
     손대지 않은 항목은 마감 전까지 일정 · 메모를 그대로 따라간다. 직접 고쳤거나 AI 로 다듬은 글은 덮어쓰지 않고, 고칠 때의 일정 내용 표시(sg)와
     지금 것이 다르면 '다시 불러오기'를 보인다(누를 때만 바꾼다). 누르기 전의 글은 bk 에 남겨 되살릴 수 있다.
     · 직접 넣은 항목(지난주 계획에 적은 것 포함)은 같은 일정을 찾아(ref → 제목 → 날짜 · 시각 · 낱말) 잇는다. 다시 불러오면 그 일정의 자동 항목이 대신 실린다(to).
     · 여러 항목을 합친 글(src)은 지금 내용으로 다시 이어 붙인다. */
  const hash = (x) => { let h = 5381; const t = String(x); for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(36); };
  /* 일정 · 할 일만 — 이름 · 일시 · 장소 · 결과 줄과 메모 전체(고르기 · 줄 순서와 무관하게) */
  const sgOf = (b) => (/^(sched|task)$/.test(b.src) ? hash(squash(b.t0 + "|" + b.lines.concat(b.facts).filter(x => !/^□ \(메모\)/.test(x)).sort().join("|") + "|" + (b.memo || ""))) : "");
  const refOf = (b) => (arrOf(b.ids).length ? b.ids.slice() : [b.key]);
  const refHit = (r, b) => refOf(b).some(x => r.indexOf(x) >= 0);
  /* 제목을 바꾼 일정 — 키(제목)가 달라져도 적어 둔 일정 id(ref)로 고친 값을 잇는다 */
  function ovFollow(ov, raw) {
    const has = new Set(raw.map(b => b.key)), out = Object.assign({}, ov), from = {};
    Object.keys(ov).forEach(k => {
      const r = isObj(ov[k]) ? arrOf(ov[k].ref) : [];
      if (!r.length || has.has(k)) return;
      const b = raw.find(x => !isObj(out[x.key]) && refHit(r, x));
      if (b) { out[b.key] = ov[k]; from[b.key] = k; }
    });
    return { ov: out, from };
  }
  const ovTake = (col, it) => { if (it.ovk && !isObj(col.ov[it.key]) && isObj(col.ov[it.ovk])) { col.ov[it.key] = col.ov[it.ovk]; delete col.ov[it.ovk]; } return isObj(col.ov[it.key]) ? col.ov[it.key] : null; };
  const grams = (x) => { const t = squash(x), g = new Set(); for (let i = 0; i + 1 < t.length; i++) g.add(t.slice(i, i + 2)); return g; };
  const hits = (a, b) => { let n = 0; a.forEach(x => { if (b.has(x)) n++; }); return n; };
  /* 직접 넣은 항목 m 과 일정 b 가 같은 일인가 — 이름이 같거나, 비슷한 이름에 날짜 · 시각 · 고유 낱말이 맞을 때(LINK_MIN 이상) */
  const LINK_MIN = 0.85;
  function linkScore(m, b, w) {
    if (tkey(m.t) === tkey(b.t0) || "a:" + tkey(m.t) === b.key) return 3;
    const g1 = grams(m.t), g2 = grams(b.t0);
    if (!g1.size || !g2.size) return 0;
    const at = whenIn(m.d, w), tm = /(\d{1,2}):(\d{2})/.exec(m.d || ""), bt = /(\d{1,2}):(\d{2})/.exec(b.first.slice(10));
    const mins = (x) => Number(x[1]) * 60 + Number(x[2]);
    const day = at ? at.s === b.first.slice(0, 10) : null, body = (b.t0 + " " + b.memo).toLowerCase();
    return 2 * hits(g1, g2) / (g1.size + g2.size) + (day == null ? 0 : day ? 0.3 : -0.4) + (day && tm && bt && Math.abs(mins(tm) - mins(bt)) <= 30 ? 0.3 : 0)
      + ((m.t.toLowerCase().match(/[a-z][a-z0-9]{2,}/g) || []).some(x => x !== "icn" && body.indexOf(x) >= 0) ? 0.3 : 0);
  }
  /* 표시(sg)가 없는 예전 글 — 일정 메모에서 고른 말이 글에 거의 없으면 바뀐 것으로 본다 */
  const covers = (it, b) => { const g = grams(b.sum.join(" ")); return squash(b.memo).length < 40 || !g.size || hits(g, grams(it.t + " " + it.d)) / g.size >= 0.35; };
  function linkSrcs(items, w) {
    const by = new Map(items.map(x => [x.key, x])), used = new Set();
    items.forEach(x => arrOf(x.src).forEach(k => used.add(k)));
    const free = items.filter(x => x.auto && x.base.sg && x.base.c0 !== "off" && !x.base.gone && x.sel !== 1 && !x.ed && !used.has(x.key));
    const pairs = [];
    items.forEach(it => {
      if (it.auto) { if (it.ed && it.base.sg) it.srcs = [it].concat(arrOf(it.src).map(k => by.get(k)).filter(Boolean)); }
      else if (arrOf(it.src).length) it.srcs = it.src.map(k => by.get(k)).filter(Boolean);
      else if (it.sel !== -1) free.forEach(a => { const n = it.ref && refHit(it.ref, a.base) ? 9 : linkScore(it, a.base, w); if (n >= LINK_MIN) pairs.push({ it, a, n }); });
    });
    const took = new Set();
    pairs.sort((x, y) => y.n - x.n).forEach(p => { if (p.it.link || took.has(p.a.key)) return; p.it.link = p.a; p.it.srcs = [p.a]; took.add(p.a.key); });
    items.forEach(it => {
      const ss = arrOf(it.srcs).filter(x => x.auto && x.base.sg);
      if (!ss.length) return;
      it.sig = ss.length === 1 ? ss[0].base.sg : hash(ss.map(x => x.base.sg).sort().join("|"));
      it.stale = it.sg ? it.sg !== it.sig : !!it.link && !covers(it, it.link.base);
    });
  }
  /* 칸의 모든 후보 = 자동 항목(+ 고친 값) + 직접 넣은 항목. 고정 자료(fix)가 있으면 원천 대신 그것으로 — opt.live 는 고정을 무시(다시 고정할 때) · opt.seal 은 방금 적은 고정 자료로(마감할 때) */
  function colView(wk, c, opt) {
    opt = opt || {};
    const [from, to] = rangeOf(wk, c);
    const src = colSrc(wk, c);
    const fx = opt.live ? null : opt.seal ? recOf(wk).fix : fixOf(wk);
    /* 이어지는 일은 지난주 '금주 계획'에서 고친 제목 · 내용 · 꼭 넣기 · 빼기를 이어받는다(이 칸에서 고치기 전까지, 상태는 새로 계산) */
    /* 이번 주 전주 칸(왼쪽)에서 고친 값이 먼저 — 없으면 지난주 금주 계획(전주 칸이 이어받기 전 그대로) */
    const last = c === "cur" ? colOwn(recOf(addDays(wk, -7)), "cur") : null, left = c === "cur" ? colSrc(wk, "prev").ov : null;
    const items = [];
    const hide = new Set(Object.keys(src.ov).filter(k => isObj(src.ov[k]) && (src.ov[k].sel === -1 || src.ov[k].c === "off")));
    /* pm = 지난 보고 계획에 있던 직접 항목(키 → 순서 · 그때 상태). 고정한 보고는 그때 적어 둔 것(fix.pm) */
    let autos, plan = null, pm = null, ovx = { ov: src.ov, from: {} };
    if (fx && isObj(fx[c])) {
      autos = splitFixed(fixedBases(fx[c]), wk, c); if (c === "prev" && isObj(fx.pm)) pm = fx.pm;
      if (!opt.depth && stageOf(wk) === "fix") autos = autos.concat(lateBases(wk, c, fx, hide));
    }
    else {
      if (!opt.cases) opt.cases = {};
      if (!opt.cases[wk]) opt.cases[wk] = caseIndex(wk);
      const raw = autoItems(from, to, c, hide);
      ovx = ovFollow(src.ov, raw);
      autos = groupBases(raw, wk, c, ovx.ov, opt.cases[wk]);
      if (c === "prev") {
        plan = planOf(wk, opt.depth || 0);
        if (plan) { autos = linkPlan(autos, plan, from, to); pm = {}; plan.forEach(p => { if (!p.auto) pm[p.key] = { i: p.i, st: p.st || "" }; }); }
      }
    }
    const at = todayISO() > basisOf(wk) ? basisOf(wk) : todayISO();
    autos.forEach((a, i) => {
      let o = isObj(ovx.ov[a.key]) ? ovx.ov[a.key] : null, inhOv = null;
      const from0 = a.cont && !o ? (left && isObj(left[a.key]) ? left[a.key] : last && isObj(last.ov) && isObj(last.ov[a.key]) ? last.ov[a.key] : null) : null;
      if (from0) {
        inhOv = clone(from0); delete inhOv.s; delete inhOv.o;
        /* 꼭 넣기 · 빼기는 누른 칸에만 — 전주 칸에서 정한 것은 넘기지 않고, 지난주 '금주 계획'에서 정한 것만 잇는다 */
        const ls = selOf(last && isObj(last.ov) ? last.ov[a.key] : null);
        if (inhOv.c === "off") delete inhOv.c;
        if (ls) inhOv.sel = ls; else delete inhOv.sel;
        o = inhOv;
      }
      const dOwn = !src.inh && !inhOv && !!o && typeof o.d === "string";
      o = o || {};
      const pl = isObj(a.plan) ? a.plan : null;
      const sel = selOf(o);
      const cat = okSec(o.c) ? o.c : pl && okSec(pl.c) ? pl.c : a.c0 === "off" ? "etc" : a.c0;
      const s = okSt(o.s) ? o.s : "", st = s === "none" ? "" : s || a.st0;
      const t = typeof o.t === "string" ? o.t : pl && pl.t ? pl.t : a.t0;
      const dAuto = bossD(a.d0, { auto: true, t, t0: a.t0, c, st });
      items.push({ key: a.key, auto: true, base: a, c: cat, t, d: typeof o.d === "string" ? bossD(unclip(o.d, a), { auto: false }) : dAuto, dAuto,
        o: num(o.o), seq: i, ed: typeof o.t === "string" || typeof o.d === "string", s, st, sel,
        img: picList(o.img), viz: vizOf(o.viz, a.viz, at), vzRaw: o.viz, score: a.score, inhOv, plan: pl, dOwn,
        ovk: ovx.from[a.key] || "", sg: String(o.sg || ""), src: arrOf(o.src), bk: isObj(o.bk) ? o.bk : null });
    });
    const byKey = new Map(items.map(x => [x.key, x])), gone = new Set();
    const manual = (m, i, virt) => {
      if (!isObj(m) || !m.id || !okSec(m.c)) return;
      /* 다시 불러온 직접 항목 — 이어진 일정의 자동 항목이 대신 실린다. 그 일정이 없어지면 적은 글로 돌아온다 */
      const rep = m.to ? byKey.get(m.to) || byKey.get(Object.keys(ovx.from).find(k => ovx.from[k] === m.to)) : null;
      if (rep) {
        const p = pm && isObj(pm["m:" + m.id]) ? pm["m:" + m.id] : null;
        gone.add("m:" + m.id);
        if (p && !rep.plan) rep.plan = rep.base.plan = { key: rep.key, t: "", c: rep.c, i: num(p.i) || 0, st: okSt(p.st) ? p.st : "" };
        return;
      }
      const s = okSt(m.s) ? m.s : "";
      items.push({ key: "m:" + m.id, id: m.id, auto: false, base: null, c: m.c, t: String(m.t || ""), d: bossD(unclip(String(m.d || "")), { auto: false }), o: num(m.o), seq: 1e4 + i, ed: false,
        s, st: s === "none" ? "" : s || (c === "prev" ? "done" : "plan"), sel: m.sel === -1 ? -1 : 0, img: picList(m.img), viz: vizOf(m.viz, null, at), vzRaw: m.viz, score: 1000, virt: !!virt,
        sg: String(m.sg || ""), ref: arrOf(m.ref).length ? m.ref : null, src: arrOf(m.src), bk: isObj(m.bk) ? m.bk : null });
    };
    src.add.forEach((m, i) => manual(m, i, false));
    /* 지난 보고에 직접 넣은 계획 항목 — 이 칸을 먼저 고쳐 이어받지 못했으면 여기서 붙인다(고치면 이 칸에 저장) */
    if (plan) plan.filter(p => !p.auto && p.id && !gone.has(p.key) && !items.some(x => x.key === p.key))
      .forEach((p, i) => manual({ id: p.id, c: p.c, t: p.t, d: p.d, img: p.img || undefined, viz: p.vzRaw }, 5e3 + i, true));
    if (pm) items.forEach(x => { const m = !x.auto && isObj(pm[x.key]) ? pm[x.key] : null; if (m) x.plan = { key: x.key, t: "", c: x.c, i: num(m.i) || 0, st: okSt(m.st) ? m.st : "" }; });
    if (!fx && !opt.live && !opt.depth) linkSrcs(items, wk);
    return { wk, c, from, to, inh: src.inh, items };
  }
  const findItem = (v, key) => (v.items || v.all || []).find(x => x.key === key) || null;

  /* ── 선별 · 한 장 맞춤 ── */
  /* 그림 띠 = 사진(자동은 2장 — 표가 있으면 1장, 개선 전후 한 쌍은 그대로 · 직접 고르면 PIC_MAX 장까지) + 표 · 그래프 1개 */
  const autoPics = (b, hasViz) => b.pics.slice(0, (hasViz === undefined ? b.viz : hasViz) && !(b.pics[0] && b.pics[0].cap) ? 1 : 2);
  function figsOf(it) {
    const out = [];
    const viz = isObj(it.viz) ? it.viz : null;
    const pics = it.img != null ? it.img : it.base ? autoPics(it.base, !!viz) : [];
    pics.forEach(p => out.push(Object.assign({ k: "pic" }, p)));
    if (viz) out.push({ k: "viz", viz });
    return out;
  }
  const rankSort = (a, b) => b.score - a.score || String(a.base ? a.base.first : "~").localeCompare(String(b.base ? b.base.first : "~")) || a.seq - b.seq;
  /* 계획했던 일이 금주로 이어질 때 전주 칸에는 짧게(일시 줄만 · 그림 없이) — 자세한 내용 · 진행 막대는 금주 칸 */
  function briefD(d) {
    const ls = detailLines(d).map(x => x.trim()).filter(Boolean);
    const w = ls.find(x => /^□ \((일시|기간|기한)\)/.test(x));
    return w || ls[0] || "";
  }
  function pickCol(v, keep) {
    v.items.forEach(it => {
      it.inc = false; it.out = ""; it.pool = false; it.forced = it.sel === 1 || (!it.auto && it.sel !== -1) || (!!it.plan && it.sel !== -1);
      it.figs = figsOf(it); it.figOn = it.figs.length > 0;
      if (it.sel === -1) it.out = it.auto && it.base.c0 === "off" ? it.base.why : "직접 뺌";
      else if (it.auto && it.base.c0 === "off" && it.sel !== 1 && !(it.plan && it.plan.pin)) { it.out = it.base.why; it.forced = false; }
      else if (it.auto && it.base.late && it.sel !== 1) it.out = "마감 후 등록";
      /* 이어짐 — 전주 칸에서는 빼고(금주 칸에 실림), 금주 칸에서는 꼭 넣기처럼(중요도 낮음 · 근태는 제외).
         지난 보고에서 계획했던 일은 전주 칸에도 (진행)으로 남긴다 — 계획한 일이 어떻게 됐는지 빠짐없이 보이게 */
      if (it.carry && v.c === "prev") {
        if ((it.plan || it.sel === 1) && it.sel !== -1) { if (!it.dOwn) { it.d = briefD(it.d); it.brief = true; } if (it.img == null) it.figOn = false; }
        else { it.out = "금주로 이어짐"; it.forced = false; }
      }
      else if (it.carry && v.c === "cur" && !it.out && it.score >= MIN_SCORE) it.forced = true;
    });
    /* 마감한 보고 — 그때 실린 항목 · 그림 그대로(다시 고르지 않는다) */
    if (keep) {
      v.items.forEach(it => { const k = isObj(keep[it.key]) ? keep[it.key] : null; it.inc = !!k; it.forced = it.inc; it.figOn = !!(k && k.f && it.figs.length); if (!it.inc && !it.out) it.out = "보고서에 넣지 않음"; if (it.inc) it.out = ""; });
      return;
    }
    const forced = v.items.filter(it => it.forced);
    /* pool = 자동 선별 대상 — 넣을지 뺄지 아직 정하지 않은 항목(+ · − 단추가 둘 다 뜻이 있다) */
    const pool = v.items.filter(it => !it.forced && !it.out).sort(rankSort);
    pool.forEach(it => { it.pool = true; });
    const chosen = forced.slice();
    /* 지난 보고 계획이 전주 칸을 다 채워도 계획에 없던 일을 실을 자리 PLAN_EXTRA 개는 남긴다 */
    const cap = v.c === "prev" && forced.some(it => it.plan) ? Math.max(MAX_ITEMS, forced.length + PLAN_EXTRA) : MAX_ITEMS;
    /* 분류마다 하나(중요도 충분할 때) → 나머지는 점수 순 */
    SEC_IDS.map(sid => pool.find(x => x.c === sid && x.score >= SEC_SCORE)).filter(Boolean).sort(rankSort).forEach(x => {
      if (chosen.length < cap && !chosen.some(y => y.c === x.c)) chosen.push(x);
    });
    pool.forEach(x => { if (chosen.length < cap && chosen.indexOf(x) < 0 && x.score >= MIN_SCORE) chosen.push(x); });
    if (!chosen.length && pool.length) chosen.push(pool[0]);
    chosen.forEach(x => { x.inc = true; });
    pool.forEach(x => { if (!x.inc) x.out = x.score < MIN_SCORE ? "중요도 낮음" : cap > MAX_ITEMS ? "계획 외 " + PLAN_EXTRA + "개까지" : "칸마다 " + MAX_ITEMS + "개까지"; });
  }
  /* 분류 안 순서 — 직접 정한 순서(o) → 중요도 */
  function arrange(v) {
    const rank = v.items.slice().sort(rankSort);
    /* 순서 — 직접 정한 순서 → 지난 보고의 계획 순서(계획했던 일을 먼저, 같은 차례로) → 중요도 */
    const ord = (x) => (x.o != null ? x.o : x.plan ? 5e4 + x.plan.i * 10 : 1e5 + rank.indexOf(x) * 10);
    v.secs = SECS.map(s => ({ id: s.id, label: s.label, items: v.items.filter(x => x.inc && x.c === s.id).sort((a, b) => ord(a) - ord(b) || a.seq - b.seq) }));
    v.out = v.items.filter(x => !x.inc).sort((a, b) => (a.out === b.out ? 0 : /근태|직접/.test(a.out) ? 1 : -1) || rankSort(a, b));
    v.all = v.items;
    v.off = v.out;
  }
  function secsShown(vp, vc) {
    const s = SEC_IDS.filter(id => [vp, vc].some(v => v.secs.find(x => x.id === id).items.length));
    return s.length ? s : ["saf", "sec"];
  }
  /* 한 장을 넘으면: ① 하위(셋째 뒤) 항목의 그림 ② 중요도 낮은 항목(분류마다 하나는 남김) ③ 남은 그림 ④ 분류 마지막 항목 순으로 줄인다 — 꼭 넣기는 그대로 */
  function fitPage(rep) {
    const n = () => { COLS.forEach(cc => arrange(rep[cc.id])); return sheetRows(rep).length; };
    if (n() <= PAGE_ROWS) return;
    const chosen = () => COLS.flatMap(cc => rep[cc.id].items.filter(x => x.inc && !x.forced).map(x => ({ x, v: rep[cc.id] })));
    const order = () => chosen().sort((a, b) => a.x.score - b.x.score);
    const ownPic = (x) => !!(x.img && x.img.length);   // 직접 고른 사진은 그림만 따로 빼지 않는다
    const steps = [
      () => order().find(o => o.x.figOn && !ownPic(o.x) && o.v.items.filter(y => y.inc).sort(rankSort).indexOf(o.x) >= 3),
      () => order().find(o => o.v.items.filter(y => y.inc && y.c === o.x.c).length > 1),
      () => order().find(o => o.x.figOn && !ownPic(o.x)),
      () => order().find(o => o.v.items.filter(y => y.inc).length > 1)
    ];
    for (let k = 0; k < steps.length; k++) {
      for (let guard = 0; guard < 40; guard++) {
        const o = steps[k]();
        if (!o) break;
        if (k === 0 || k === 2) o.x.figOn = false;
        else { o.x.inc = false; o.x.out = "1장 분량"; }
        if (n() <= PAGE_ROWS) return;
      }
    }
  }
  function report(wk, opt) {
    opt = opt || {};
    const rep = { wk, prev: colView(wk, "prev", opt), cur: colView(wk, "cur", opt) };
    const r0 = recOf(wk), keep = !opt.live && r0 && r0.done && isObj(r0.keep) ? r0.keep : null;
    rep.stage = opt.live ? "draft" : stageOf(wk);
    /* 이어짐: 전주에 시작해 금주까지 이어지고 안 끝난 자동 항목(전주 칸 상태가 '진행'이고 손으로 다른 상태를 정하지 않은 것) */
    const cont = new Set(rep.cur.items.filter(x => x.auto && x.base.cont).map(x => x.key));
    rep.prev.items.forEach(x => { x.carry = !!(x.auto && x.base.st0 === "prog" && (!x.s || x.s === "prog") && cont.has(x.key)); });
    const pv = new Map(rep.prev.items.filter(x => x.auto).map(x => [x.key, x]));
    rep.cur.items.forEach(x => { const p = pv.get(x.key); x.carry = !!(x.auto && x.base.cont && !(p && p.s && p.s !== "prog")); });
    COLS.forEach(cc => pickCol(rep[cc.id], keep ? (isObj(keep[cc.id]) ? keep[cc.id] : {}) : null));
    if (!keep) fitPage(rep);
    COLS.forEach(cc => arrange(rep[cc.id]));
    rep.secIds = secsShown(rep.prev, rep.cur);
    rep.rows = sheetRows(rep);
    rep.over = rep.rows.length > PAGE_ROWS;
    return rep;
  }

  /* 쓰기 — 칸을 처음 고칠 때 이어받은 내용을 그 칸에 복사해 둔다 */
  function mutate(wk, c, fn) {
    if (locked(wk)) return false;   // 마감한 보고는 어느 길로도 고치지 않는다(다시 열기 뒤에만)
    if (!isObj(D()[KEY])) D()[KEY] = {};
    const all = D()[KEY];
    if (!isObj(all[wk])) all[wk] = {};
    const r = all[wk];
    if (!colOwn(r, c)) { const s = colSrc(wk, c); r[c] = { own: true, ov: clone(s.ov) || {}, add: clone(s.add) || [] }; }
    const col = r[c];
    if (!isObj(col.ov)) col.ov = {};
    if (!Array.isArray(col.add)) col.add = [];
    fn(col);
    Object.keys(col.ov).forEach(k => { if (!isObj(col.ov[k]) || !Object.keys(col.ov[k]).some(x => !/^(g|ref|sg)$/.test(x))) delete col.ov[k]; });
    r.at = new Date().toISOString(); r.by = me();
    SeMIS.save();
  }
  /* 항목 고치기 — 자동 항목은 일정에서 만든 값과 다를 때만 저장(같으면 원본이 바뀔 때 따라감)
     p: c · t · d · s("" = 자동) · sel(0 · 1 · -1) · img(null = 자동 · [] · [{url,name}]) · viz(null = 자동 · false · { k … }) · pos · restore · src(함께 합친 항목의 키) · bk(다시 불러오기 전의 글, null = 지움) */
  function setItem(wk, c, key, p) {
    if (locked(wk)) return false;
    const v0 = colView(wk, c), it = findItem(v0, key);
    if (!it) return false;
    /* 글을 새로 고치면 지금 일정 내용을 보고 고친 것 — 그때의 표시(sg)를 적는다. 글은 그대로 두고 다른 칸만 고치면 표시도 그대로 */
    const chg = (p.t !== undefined && clean(p.t) !== clean(it.t)) || (p.d !== undefined && p.d !== it.d) || p.src !== undefined;
    const sigNow = () => { const ks = p.src !== undefined ? p.src : it.src, ss = (it.auto ? [it] : it.link && !arrOf(ks).length ? [it.link] : []).concat(arrOf(ks).map(k => findItem(v0, k))).filter(x => x && x.auto && x.base.sg); return !ss.length ? "" : ss.length === 1 ? ss[0].base.sg : hash(ss.map(x => x.base.sg).sort().join("|")); };
    const mark = (o, on) => { if (p.src !== undefined) { if (p.src.length) o.src = p.src.slice(0, 8); else delete o.src; } if (!on) { delete o.sg; delete o.src; return; } if (chg || !o.sg) { const g = sigNow(); if (g && (chg || !it.stale)) o.sg = g; else if (!g) delete o.sg; } };
    mutate(wk, c, col => {
      if (it.auto) {
        const o = Object.assign({}, ovTake(col, it) || it.inhOv || {});
        const b = it.base;
        if (o.c === "off") { delete o.c; if (o.sel == null) o.sel = -1; }
        if (p.c !== undefined && okSec(p.c)) { if (p.c === b.c0 || (b.c0 === "off" && p.c === "etc")) delete o.c; else o.c = p.c; }
        if (p.t !== undefined) { if (p.t === b.t0) delete o.t; else o.t = p.t; }
        if (p.d !== undefined) { if (p.d === b.d0 || (typeof it.dAuto === "string" && p.d === it.dAuto)) delete o.d; else o.d = p.d; }
        if (p.restore) { if (it.ed) setBk(o, bkOf(it)); delete o.t; delete o.d; }
        setBk(o, p.bk);
        mark(o, typeof o.t === "string" || typeof o.d === "string");
        if (/^a:/.test(key) && arrOf(b.ids).length) o.ref = b.ids.slice(0, 12);
        if (p.s !== undefined) { if (okSt(p.s)) o.s = p.s; else delete o.s; }
        if (p.sel !== undefined) { if (p.sel === 1 || p.sel === -1) o.sel = p.sel; else delete o.sel; }
        if (p.img !== undefined) { if (p.img === null) delete o.img; else o.img = picList(p.img) || []; }
        if (p.viz !== undefined) { const z = p.viz === false ? null : cleanViz(p.viz); if (p.viz === false) o.viz = false; else if (z) o.viz = z; else delete o.viz; }
        /* 합친 항목째 고친 것 — 이 열쇠가 계속 그 건의 대표 */
        if (arrOf(b.mem).length > 1) o.g = 1;
        col.ov[key] = o;
        /* 마감 후 등록한 일정을 넣으면 지금 내용을 고정 자료에 적는다 — 그 뒤 일정이 바뀌어도 보고서는 그대로 */
        if (b.late && o.sel === 1) { const fx = fixOf(wk); if (fx) { if (!isObj(fx[c])) fx[c] = {}; fx[c][key] = packBase(b, false); } }
      } else {
        let m = col.add.find(x => x && x.id === it.id);
        if (!m && it.virt) { m = { id: it.id, c: it.c, t: it.t, d: it.d }; if (it.img && it.img.length) m.img = clone(it.img); if (isObj(it.vzRaw)) m.viz = clone(it.vzRaw); col.add.push(m); }
        if (!m) return;
        if (p.c !== undefined && okSec(p.c)) m.c = p.c;
        if (p.t !== undefined) m.t = p.t;
        if (p.d !== undefined) m.d = p.d;
        setBk(m, p.bk);
        mark(m, true);
        if (it.link && m.sg) m.ref = refOf(it.link.base).slice(0, 12);
        if (p.s !== undefined) { if (okSt(p.s)) m.s = p.s; else delete m.s; }
        if (p.sel !== undefined) { if (p.sel === -1) m.sel = -1; else delete m.sel; }
        if (p.img !== undefined) { if (p.img === null || !p.img.length) delete m.img; else m.img = picList(p.img); }
        if (p.viz !== undefined) { const z = p.viz === false ? null : cleanViz(p.viz); if (z && vzHasVals(z)) m.viz = z; else delete m.viz; }
      }
    });
    if (p.pos != null) placeAt(wk, c, key, p.pos);
    return true;
  }
  /* 분류 안 순서 — 보고서에 넣은 그 분류 항목의 순서 값을 10, 20, … 으로 다시 매긴다 */
  function placeAt(wk, c, key, pos) {
    const rep = report(wk), v = rep[c], it = findItem(v, key);
    if (!it || !it.inc) return;
    const list = v.secs.find(s => s.id === it.c).items.filter(x => x.key !== key);
    list.splice(Math.max(0, Math.min(list.length, pos)), 0, it);
    mutate(wk, c, col => {
      list.forEach((x, i) => {
        const o = (i + 1) * 10;
        if (x.auto) col.ov[x.key] = Object.assign({}, ovTake(col, x) || {}, { o });
        else { const m = col.add.find(y => y && y.id === x.id); if (m) m.o = o; }
      });
    });
  }
  function addItem(wk, c, p) {
    if (locked(wk)) return "";
    const v = report(wk)[c], sec = v.secs.find(s => s.id === p.c);
    const id = uid();
    const rec = { id, c: p.c, t: p.t, d: p.d || "", o: sec.items.reduce((mx, x) => Math.max(mx, x.o != null ? x.o : (sec.items.indexOf(x) + 1) * 10), 0) + 10 };
    if (okSt(p.s)) rec.s = p.s;
    if (p.img && p.img.length) rec.img = picList(p.img);
    const z = cleanViz(p.viz);
    if (z && vzHasVals(z)) rec.viz = z;
    if (arrOf(p.src).length) rec.src = p.src.slice(0, 8);
    mutate(wk, c, col => { col.add.push(rec); });
    /* 같은 일정이 있으면 지금 내용을 보고 적은 것으로 — 뒤에 일정이 바뀔 때만 '다시 불러오기' */
    const x = findItem(colView(wk, c), "m:" + id);
    if (x && x.sig) mutate(wk, c, col => { const m = col.add.find(y => y && y.id === id); if (m) { m.sg = x.sig; if (x.link) m.ref = refOf(x.link.base).slice(0, 12); } });
    return id;
  }
  const setBk = (o, bk) => { if (bk === undefined) return; if (isObj(bk)) { o.bk = { t: String(bk.t || ""), d: String(bk.d || "") }; if (okSt(bk.s)) o.bk.s = bk.s; } else delete o.bk; };
  const bkOf = (it) => ({ t: it.t, d: it.d, s: it.s });
  /* 전주 칸의 (예정) · (진행)은 계획할 때 고른 상태 — 다시 불러오면 지금 일정의 상태를 따른다. 손으로 고른 완료 · 연기 · 지연 등은 그대로 */
  const oldSt = (s, c) => c === "prev" && (s === "plan" || s === "prog");
  /* 다시 불러오기 — 고친 글을 지금 일정 내용으로. 돌려주는 값 = 바뀐 항목의 키(직접 넣은 항목은 이어진 일정의 자동 항목) */
  function reloadItem(wk, c, key) {
    const it = findItem(colView(wk, c), key);
    if (!it || locked(wk) || !reCan(it)) return "";
    if (arrOf(it.src).length) {
      const d = mergeRule(it.srcs.map(x => ({ t: x.t, d: x.auto ? x.dAuto : x.d }))).d;
      return setItem(wk, c, key, { d, src: it.src, bk: bkOf(it) }) ? key : "";
    }
    if (it.auto) return setItem(wk, c, key, oldSt(it.s, c) ? { restore: true, s: "" } : { restore: true }) ? key : "";
    const a = it.link;
    mutate(wk, c, col => {
      let m = col.add.find(x => x && x.id === it.id);
      if (!m) { m = { id: it.id, c: it.c, t: it.t, d: it.d }; if (it.img && it.img.length) m.img = clone(it.img); if (isObj(it.vzRaw)) m.viz = clone(it.vzRaw); col.add.push(m); }
      m.to = a.key;
      const o = Object.assign({}, ovTake(col, a) || a.inhOv || {}, { sel: 1 });
      setBk(o, bkOf(it));
      ["t", "d", "c", "sg", "src"].forEach(k => delete o[k]);
      if (it.c !== a.base.c0) o.c = it.c;
      if (it.o != null) o.o = it.o;
      if (it.s && !oldSt(it.s, c)) o.s = it.s; else delete o.s;
      if (it.img && it.img.length) o.img = clone(it.img);
      if (isObj(it.vzRaw)) o.viz = clone(it.vzRaw);
      if (/^a:/.test(a.key) && arrOf(a.base.ids).length) o.ref = a.base.ids.slice(0, 12);
      col.ov[a.key] = o;
    });
    return a.key;
  }
  /* 다시 불러올 수 있는가 — 고친 글이 있고 지금 일정이 있는 항목 */
  const reCan = (it) => !!(it && (it.auto ? it.ed : arrOf(it.src).length ? arrOf(it.srcs).length : it.link));
  /* 그대로 두기 — 바뀐 일정을 보았고 고친 글을 쓴다 */
  function keepItem(wk, c, key) {
    const it = findItem(colView(wk, c), key);
    if (!it || !it.sig || locked(wk)) return false;
    mutate(wk, c, col => {
      if (it.auto) { const o = ovTake(col, it) || (it.inhOv ? (col.ov[key] = clone(it.inhOv)) : null); if (o) o.sg = it.sig; return; }
      let m = col.add.find(x => x && x.id === it.id);
      if (!m) { m = { id: it.id, c: it.c, t: it.t, d: it.d }; if (it.img && it.img.length) m.img = clone(it.img); if (isObj(it.vzRaw)) m.viz = clone(it.vzRaw); col.add.push(m); }
      m.sg = it.sig; if (it.link) m.ref = refOf(it.link.base).slice(0, 12);
    });
    return true;
  }
  /* 고친 글 되살리기 — 다시 불러오기 전의 글로(지금 글을 또 고쳤으면 서로 바꾼다) */
  function backItem(wk, c, key) {
    const it = findItem(colView(wk, c), key);
    if (!it || !it.bk || locked(wk)) return false;
    return setItem(wk, c, key, Object.assign({ t: it.bk.t, d: it.bk.d, bk: it.ed || !it.auto ? bkOf(it) : null }, okSt(it.bk.s) ? { s: it.bk.s } : {}));
  }
  /* 표시가 없는 예전 글에 지금 일정 내용을 적어 둔다 — 이 뒤에 바뀌는 것부터 알린다(이미 달라 보이는 것은 두고) */
  function stampOld(wk) {
    if (stageOf(wk) !== "draft" || !recOf(wk)) return;
    const todo = [];
    COLS.forEach(cc => { if (colOwn(recOf(wk), cc.id)) colView(wk, cc.id).items.forEach(it => { if (it.sig && !it.sg && !it.stale && !it.virt && !it.inhOv && (it.auto ? it.ed : true)) todo.push({ c: cc.id, it }); }); });
    if (!todo.length) return;
    recMut(wk, r => todo.forEach(({ c, it }) => {
      const o = it.auto ? r[c].ov[it.ovk || it.key] : arrOf(r[c].add).find(x => x && x.id === it.id);
      if (!isObj(o)) return;
      o.sg = it.sig;
      if (it.auto ? /^a:/.test(it.key) && arrOf(it.base.ids).length : it.link) o.ref = refOf(it.auto ? it.base : it.link.base).slice(0, 12);
    }));
  }
  /* 지난 보고의 금주 계획에 있던 직접 항목은 전주 칸에서 지우지 않는다 — 보고서에서만 뺀다(넣지 않은 항목에 남아 다시 넣을 수 있다) */
  function delItem(wk, c, id) {
    const pl = c === "prev" ? planOf(wk, 0) : null;
    if (pl && pl.some(p => !p.auto && p.id === id) && setItem(wk, c, "m:" + id, { sel: -1 })) return "hide";
    mutate(wk, c, col => { col.add = col.add.filter(x => !(x && x.id === id)); });
    return "del";
  }

  /* ── 칸 옮기기 — 전주 ↔ 금주 (Mark 2026-12-28) ──
     항목을 반대 칸으로 옮기거나 복사하면서 새 기간을 정한다. 기간은 원래 일정 · 할 일에도 그대로 반영한다(이동 = 그 일정의 날짜를 바꿈, 복사 = 새 일정).
     · 원래 일정이 없는 항목(직접 넣은 항목 · 점검 기한 · 교육 · 안전점검)은 보고서에서만 — 직접 넣은 항목이라도 제목이 같은 일정이 그 칸에 있으면 그 일정을 함께.
     · 고정한 보고는 고정 자료(fix)에서도 그 항목만 옮긴다. 지난 보고의 계획이던 항목은 전주 칸에 '(연기)'로 남는다(계획 → 실적 규칙).
     · 되돌리기 = 바뀐 일정 · 할 일과 그 주 보고 기록을 함께 */
  const otherCol = (c) => (c === "prev" ? "cur" : "prev");
  const WHEN_L = /^(\s*□\s*\((?:일시|기간|기한)\)\s*[:：]\s*)(.*)$/m;
  const DAY_X = "(?:\\s*\\([일월화수목금토]\\))?";
  const SPAN_X = new RegExp("(?:(\\d{4})년\\s*)?(\\d{1,2})월\\s*(\\d{1,2})일" + DAY_X + "(?:\\s*[~∼–-]\\s*(?:(\\d{4})년\\s*)?(?:(\\d{1,2})월\\s*)?(\\d{1,2})일" + DAY_X + ")?");
  const spanText = (s, e) => (e && e !== s ? mdw(s) + " ~ " + mdw(e) : mdw(s));
  /* 세부 내용의 일시 줄에서 기간 읽기 — 연도가 없으면 그 보고 주에서 가장 가까운 해 */
  function whenIn(d, w) {
    const l = WHEN_L.exec(String(d || "")), m = l && SPAN_X.exec(l[2]);
    if (!m) return null;
    const iso = (y, mo, dd) => { const x = y + "-" + pad(mo) + "-" + pad(dd); return isISO(x) && isoOf(dayNo(x)) === x ? x : ""; };
    const near = (mo, dd) => [-1, 0, 1].map(k => iso(Number(w.slice(0, 4)) + k, mo, dd)).filter(Boolean).sort((a, b) => Math.abs(dayNo(a) - dayNo(w)) - Math.abs(dayNo(b) - dayNo(w)))[0] || "";
    const s = m[1] ? iso(m[1], m[2], m[3]) : near(m[2], m[3]);
    if (!s) return null;
    if (!m[6]) return { s, e: s };
    const mo = m[5] || m[2];
    let e = iso(m[4] || s.slice(0, 4), mo, m[6]);
    if (e && e < s && !m[4]) e = iso(Number(s.slice(0, 4)) + 1, mo, m[6]);
    return { s, e: e && e >= s ? e : s };
  }
  /* 일시 줄의 기간만 바꾼다 — 시각 · 덧붙인 말은 그대로, 날짜가 여럿이면 통째로 */
  const whenSwap = (d, s, e) => String(d || "").replace(WHEN_L, (all, hd, v) => {
    const m = SPAN_X.exec(v);
    if (!m) return all;
    const rest = v.slice(m.index + m[0].length);
    return hd + (/\d{1,2}일/.test(rest) ? spanText(s, e) : v.slice(0, m.index) + spanText(s, e) + rest);
  });
  /* 그 항목의 원래 일정 · 할 일. 한 주에 여러 번 되풀이되는 일정은 날짜 하나로 옮길 수 없어 보고서에서만 다룬다 */
  function mvOrigins(w, c, it) {
    const b = it.base, out = [];
    if (b && (b.gone || b.key === "g:spb")) return out;
    const mem = b ? arrOf(b.mem).map(m => m.k) : [], keys = mem.length ? mem : [b ? it.key : "a:" + tkey(it.t)];
    if (!SeMIS.mayWrite || SeMIS.mayWrite("schedules", true)) {
      const [from, to] = rangeOf(w, c), ids = new Set(b ? arrOf(b.ids) : []);
      const evs = arrOf(D().schedules), os = occs(from, to).filter(o => !o.e.spb && o.e.id && (keys.indexOf("a:" + tkey(o.e.title)) >= 0 || ids.has(String(o.e.id))));
      /* 고정한 뒤 다른 주로 옮긴 일정 — id 로 찾는다 */
      evs.forEach(e => { if (e && e.id && ids.has(String(e.id)) && !os.some(o => o.e === e) && !e.spb && isISO(e.start) && !CAL().isRepeat(e)) os.push({ e, s: e.start, en: isISO(e.end) && e.end >= e.start ? e.end : e.start, dn: !!e.done, rep: false }); });
      os.filter(o => !o.rep || os.filter(x => x.e === o.e).length === 1)
        .forEach(o => out.push({ type: "sched", id: String(o.e.id), k: "a:" + tkey(o.e.title), t: clean(o.e.title), s: o.s, e: o.en, rep: o.rep, dn: o.dn, roll: !!(o.e.autoDefer || o.e.autoExtend) }));
    }
    const T = window.SemisTasks;
    if (T && T.canEdit && T.canEdit()) T.list().forEach(t => { if (t && isISO(t.due) && keys.indexOf("t:" + t.id) >= 0) out.push({ type: "task", id: t.id, k: "t:" + t.id, t: clean(t.t), s: t.due, e: t.due, rep: false, dn: !!t.done }); });
    return out.sort((x, y) => x.s.localeCompare(y.s) || x.t.localeCompare(y.t, "ko"));
  }
  /* 새 기간 제시 — 옆 주의 같은 요일부터 같은 날수. 이미 두 칸에 걸친 일정은 옮겨 갈 칸에 드는 쪽만 */
  function mvPropose(w, c, s, e) {
    const [f2, t2] = rangeOf(w, otherCol(c)), dur = dayNo(e) - dayNo(s);
    if (s <= t2 && e >= f2) return c === "prev" ? { s: s < f2 ? f2 : s, e } : { s, e: e > t2 ? t2 : e };
    let ns = addDays(f2, dowOf(s));
    if (c === "cur" && addDays(ns, dur) > t2) ns = addDays(t2, -dur);
    return { s: ns, e: addDays(ns, dur) };
  }
  /* 창에 보일 것 — 원래 일정마다 지금 기간 · 제시 기간. 원래 일정이 없으면 세부 내용의 일시 줄로(없으면 빈칸) */
  function mvPlan(w, c, key) {
    const it = findItem(colView(w, c), key);
    if (!it) return null;
    const org = mvOrigins(w, c, it), now = org.length ? null : whenIn(it.d, w);
    const rows = org.length ? org.map(o => Object.assign({}, o, { to: mvPropose(w, c, o.s, o.e) })) : [{ type: "text", t: clean(it.t), s: now ? now.s : "", e: now ? now.e : "", to: now ? mvPropose(w, c, now.s, now.e) : { s: "", e: "" } }];
    const [from, to] = rangeOf(w, c), ks = new Set(org.map(o => o.k)), mem = it.base ? arrOf(it.base.mem) : [];
    return { it, c, c2: otherCol(c), org: org.length, rows, left: org.length > 0 && mem.some(m => !ks.has(m.k)),
      multi: !org.length && occs(from, to).some(o => o.rep && "a:" + tkey(o.e.title) === (it.base ? it.key : "a:" + tkey(it.t))) };
  }
  const mvIn = (w, c2, p) => { const [f, t] = rangeOf(w, c2); return isISO(p.s) && isISO(p.e) && p.s <= p.e && p.s <= t && p.e >= f; };
  /* per = 줄마다 { s, e } · null(그 일정은 그대로). 돌려줌 = { undo } · 옮길 수 없으면 null */
  function moveItem(w, c, key, opt) {
    if (locked(w)) return null;
    const pl = mvPlan(w, c, key);
    if (!pl) return null;
    const { it, c2, rows } = pl, b = it.base, copy = opt.mode === "copy", today = todayISO(), T = window.SemisTasks, C = CAL();
    const per = rows.map((r, i) => { const p = opt.per ? opt.per[i] : r.to; return p && (p.s || p.e || pl.org) ? { s: p.s, e: r.type === "task" ? p.s : p.e || p.s } : null; });
    if (per.some(p => p && !mvIn(w, c2, p)) || (pl.org && !per.some(Boolean))) return null;
    const before = clone(recOf(w)), snaps = [], moved = [];
    const nid = () => "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    if (pl.org) rows.forEach((r, i) => {
      const p = per[i];
      if (!p) return;
      const open = c2 === "cur" && p.e >= today;   // 앞으로 할 일이 되면 완료 표시를 푼다
      if (r.type === "task") {
        const t = T.list().find(x => x.id === r.id), now = new Date().toISOString();
        if (!t) return;
        if (copy) {
          const f = clone(t); delete f.notes;
          const n = T.make(Object.assign(f, { due: p.s }), t.src);
          D()[T.KEY].push(n); snaps.push({ k: T.KEY, id: n.id, rec: null }); moved.push({ k: "t:" + n.id, p });
        } else {
          snaps.push({ k: T.KEY, id: t.id, rec: clone(t) });
          t.due = p.s; t.upAt = now; t.upBy = T.me();
          if (open && t.done) Object.assign(t, { done: false, doneAt: "", doneBy: "" });
          moved.push({ k: r.k, p });
        }
        return;
      }
      const e = D().schedules.find(x => x && String(x.id) === r.id);
      if (!e) return;
      if (copy || r.rep) {
        const n = Object.assign(clone(e), { id: nid(), start: p.s, end: p.e, repeat: { freq: "none", until: "" }, done: !copy && r.dn && !open, doneFrom: "", doneDates: [], undoneDates: [] });
        delete n.gcalId; delete n.src;
        if (c2 === "prev") { n.autoDefer = false; n.autoExtend = false; }
        if (!copy) { snaps.push({ k: "schedules", id: e.id, rec: clone(e) }); C.exAdd(e, r.s); }
        D().schedules.push(n); snaps.push({ k: "schedules", id: n.id, rec: null });
      } else {
        snaps.push({ k: "schedules", id: e.id, rec: clone(e) });
        e.start = p.s; e.end = p.e;
        if (open && e.done) e.done = false;
        /* 자동 미룸 · 자동 연장 일정을 지난 주로 옮기면 다시 오늘로 밀리지 않게 완료로 */
        else if (c2 === "prev" && r.roll && p.e < today) e.done = true;
        C.backSyncInsp(e);
      }
      moved.push({ k: r.k, p });
    });
    mvRecord(w, c, c2, it, { copy, moved, per: per[0], part: pl.left || (pl.org > 0 && per.some(p => !p)), stay: rows.filter((r, i) => r.k && !per[i]).map(r => r.k) });
    SeMIS.save();
    return { undo() {
      snaps.slice().reverse().forEach(s => {
        const L = D()[s.k], i = L.findIndex(x => x && x.id === s.id);
        if (!s.rec) { if (i >= 0) L.splice(i, 1); return; }
        if (i >= 0) L[i] = s.rec; else L.push(s.rec);
        if (s.k === "schedules") C.backSyncInsp(s.rec);
      });
      if (!isObj(D()[KEY])) D()[KEY] = {};
      if (before) D()[KEY][w] = before; else Reflect.deleteProperty(D()[KEY], w);
      SeMIS.save();
    } };
  }
  /* 보고 기록 쪽 — 옮겨 간 칸에 싣고(꼭 넣기), 이동이면 원래 칸에서 뺀다 */
  function mvRecord(w, c, c2, it, x) {
    const b = it.base, ks = new Set(x.moved.map(m => m.k)), hit = (y) => y.auto && (ks.has(y.key) || arrOf(y.base.mem).some(m => ks.has(m.k)));
    const span = x.moved.length ? { s: x.moved.map(m => m.p.s).sort()[0], e: x.moved.map(m => m.p.e).sort().pop() } : x.per;
    const d2 = span ? whenSwap(it.d, span.s, span.e) : it.d, fx = fixOf(w);
    const vz = it.vzRaw === false || (isObj(it.vzRaw) && it.vzRaw.k !== "span") ? it.vzRaw : undefined;
    if (!it.auto || !x.moved.length) {
      const old = whenIn(it.d, w), pics = it.img != null ? it.img : b ? autoPics(b, !!it.viz) : [];
      addItem(w, c2, { c: it.c, t: it.t, d: d2, img: pics, viz: vz || (it.viz && it.viz.k !== "span" ? it.viz : null) });
      /* 같은 이름의 일정은 직접 넣은 항목이 대신한다 — 두 번 실리지 않게 */
      if (ks.size) { const y = colView(w, c2).items.find(hit); if (y && !y.base.late && [y.key].concat(arrOf(y.base.mem).map(m => m.k)).every(k => ks.has(k))) setItem(w, c2, y.key, { sel: -1 }); }
      if (x.copy) return;
      if (it.plan) setItem(w, c, it.key, Object.assign({ s: "post" }, old && span ? { d: "□ (계획): " + spanText(old.s, old.e) + "\n□ (변경): " + spanText(span.s, span.e) + "로 연기" } : {}));
      else if (it.auto) setItem(w, c, it.key, { sel: -1 });
      else mutate(w, c, col => { col.add = col.add.filter(m => !(m && m.id === it.id)); });
      return;
    }
    if (fx) {
      const [f2, t2] = rangeOf(w, c2), subs = autoItems(f2, t2, c2).filter(y => ks.has(y.key));
      subs.forEach(y => { if (WC) trimBase(y); const m = x.moved.find(z => z.k === y.key); y.dt = [m.p.s, m.p.e]; y.cont = false; });
      const cx = Object.assign({ t: it.t, own: true, lat: "", lead: it.key }, b.cx, { ls: span ? dayNo(span.s) : 0, le: span ? dayNo(span.e) : 0 });
      ["past", "next", "moved"].forEach(k => delete cx[k]);
      const nb = subs.length > 1 ? mergeBases(subs, cx, c2, "") : subs[0];
      if (nb) { if (!isObj(fx[c2])) fx[c2] = {}; fx[c2][nb.key] = packBase(nb, false); }
      if (!x.copy && isObj(fx[c]) && fx[c][it.key]) {
        const rest = arrOf(b.sub).filter(y => !ks.has(y.key)).map(y => Object.assign(newBase(y.key, y.src || "sched"), clone(y)));
        /* 이름이 같은 일정 가운데 하나만 옮겼으면 남은 쪽은 지금 자료로 */
        const stay = x.stay.filter(k => ks.has(k));
        if (stay.length) autoItems(...rangeOf(w, c), c).filter(y => stay.indexOf(y.key) >= 0).forEach(y => { if (WC) trimBase(y); rest.push(y); });
        delete fx[c][it.key];
        if (rest.length) { const rb = rest.length > 1 || b.cx ? mergeBases(rest, Object.assign({ t: it.t, own: true, lat: "", lead: rest[0].key }, b.cx), c, rest.some(y => y.key === it.key) ? it.key : "") : rest[0]; if (b.plan) rb.plan = clone(b.plan); fx[c][rb.key] = packBase(rb, false); }
        else if (b.plan) { const sb = stubOf({ key: it.key, src: b.src, c: it.c, t: it.t, when: b.when, ids: arrOf(b.ids) }, ...rangeOf(w, c)); sb.plan = clone(b.plan); fx[c][it.key] = packBase(sb, false); }
      }
    }
    if (!x.copy && !x.part) mutate(w, c, col => { delete col.ov[it.key]; if (it.ovk) delete col.ov[it.ovk]; });
    const y = colView(w, c2).items.find(hit);
    if (!y) return;
    const p = { sel: 1 };
    /* 고친 제목 · 내용 · 분류 · 그림도 함께 — 옮긴 것만으로 된 항목이고 그 칸에서 따로 고친 적이 없을 때 */
    if (!x.part && !y.ed && [y.key].concat(arrOf(y.base.mem).map(m => m.k)).every(k => ks.has(k) || (x.copy && k === it.key))) {
      if (it.t !== b.t0) p.t = it.t;
      if (it.d !== it.dAuto) p.d = d2;
      if (it.c !== b.c0) p.c = it.c;
      if (it.img != null) p.img = it.img;
      if (vz !== undefined) p.viz = vz;
    }
    setItem(w, c2, y.key, p);
  }

  /* ── 보고 마감 · 엑셀 보관 ──
     마감 전까지는 원천(일정 · 할 일 · 기록)을 그대로 읽는다 — 일정 · 메모를 고치면 손대지 않은 항목이 바로 바뀐다.
     마감(closeWeek): 그때의 자동 항목(fixWeek)과 실린 항목 · 그림(keep)을 적어 두고 잠근다. 그 뒤로 일정이 바뀌어도 보고서는 그대로. 엑셀을 만들어 저장소(weekly)에 올려 둔다(file) — 자료실 목록의 첨부.
     자동(autoKeep): 보고일이 지난 보고를 마감 — 편집 권한 · 온라인일 때 화면이 부른다. 보고일이 지난 뒤 손으로 다시 연 보고(open)는 자동 마감하지 않는다 */
  const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const recMut = (wk, fn) => { if (!isObj(D()[KEY])) D()[KEY] = {}; const all = D()[KEY]; if (!isObj(all[wk])) all[wk] = {}; fn(all[wk]); SeMIS.save(); };
  /* 교육 이수 집계처럼 서버에서 따로 받는 수치 — 고정 전에 받아 둔다(못 받으면 있는 대로) */
  async function ensureSources() {
    const L = window.SemisLearn;
    if (!L || typeof L.loadStats !== "function" || !modCan("learn")) return;
    try { await Promise.race([L.loadStats(), new Promise(res => setTimeout(res, 8000))]); } catch (e) { /* 집계 없이 */ }
  }
  function snapOf(wk, slimKeys) {
    const rep = report(wk, { live: true });
    const snap = { at: new Date().toISOString(), by: me() };
    COLS.forEach(cc => { const m = {}; rep[cc.id].items.forEach(x => { if (x.auto) m[x.key] = packBase(x.base, false); }); snap[cc.id] = m; });
    const pm = {};
    rep.prev.items.forEach(x => { if (!x.auto && x.plan) pm[x.key] = { i: x.plan.i, st: x.plan.st || "" }; });
    if (Object.keys(pm).length) snap.pm = pm;
    snap.virt = rep.prev.items.filter(x => !x.auto && x.virt).map(x => { const m = { id: x.id, c: x.c, t: x.t, d: x.d }; if (x.img && x.img.length) m.img = clone(x.img); if (isObj(x.vzRaw)) m.viz = clone(x.vzRaw); return m; });
    return snap;
  }
  async function fixWeek(wk, opt) {
    if (!SeMIS.canEdit() || !isISO(wk) || dowOf(wk) !== 0) return false;
    if (!(opt && opt.quick)) await ensureSources();
    const snap = snapOf(wk);
    /* 전주 칸이 지난 보고를 이어받고 있었으면 그 내용을 이 칸에 적어 둔다(지난 보고가 뒤에 바뀌어도 그대로) */
    const sp = colSrc(wk, "prev"), virt = snap.virt; delete snap.virt;
    recMut(wk, r => {
      if (!colOwn(r, "prev") && (sp.inh || virt.length)) r.prev = { own: true, ov: clone(sp.ov) || {}, add: clone(sp.add) || [] };
      /* 지난 보고 계획의 직접 항목 가운데 아직 이 칸에 없는 것 — 고정 뒤에는 지난 보고를 다시 읽지 않으므로 여기 적어 둔다 */
      const col = colOwn(r, "prev");
      if (col && virt.length) { if (!Array.isArray(col.add)) col.add = []; virt.forEach(m => { if (!col.add.some(x => x && x.id === m.id)) col.add.push(m); }); }
      r.fix = snap; delete r.keep;
    });
    return true;
  }
  /* 마감 때 적어 두는 것 — 고정 자료는 실린 항목(그림 켬/끔)만 남기고 자동 후보는 덜어 낸다(자료가 해마다 쌓이지 않게) */
  function sealWeek(wk, file) {
    const rep = report(wk, { seal: true });
    const keep = {}, slim = {};
    COLS.forEach(cc => {
      keep[cc.id] = {}; slim[cc.id] = {};
      rep[cc.id].items.forEach(x => { if (!x.inc) return; keep[cc.id][x.key] = { f: x.figOn ? 1 : 0 }; if (x.auto) slim[cc.id][x.key] = packBase(x.base, true); });
    });
    recMut(wk, r => {
      const fx = isObj(r.fix) ? r.fix : { at: new Date().toISOString(), by: me() };
      const pm = {};
      if (isObj(fx.pm)) Object.keys(fx.pm).forEach(k => { if (keep.prev[k]) pm[k] = fx.pm[k]; });
      r.fix = { at: fx.at, by: fx.by, prev: slim.prev, cur: slim.cur };
      if (Object.keys(pm).length) r.fix.pm = pm;
      r.keep = keep; r.done = new Date().toISOString(); delete r.open;
      if (file) r.file = file;
      /* 사람이 고친 값(ov) · 직접 넣은 항목(add)은 실리지 않았어도 지우지 않는다 — 다시 열면 그대로 쓴다 */
    });
  }
  async function storeXlsx(wk) {
    if (!window.SemisSync || !SemisSync.uploadFile) throw new Error("offline");
    const u8 = await xlsxBytes(wk);
    const name = fileName(wk);
    let f;
    try { f = new File([u8], name, { type: XLSX_MIME }); } catch (e) { f = new Blob([u8], { type: XLSX_MIME }); f.name = name; }
    const up = await SemisSync.uploadFile(f, FOLDER);
    return { url: up.url, name, size: u8.length, at: new Date().toISOString(), by: me() };
  }
  async function closeWeek(wk) {
    if (!SeMIS.canEdit() || !isISO(wk) || dowOf(wk) !== 0) return false;
    if (!fixOf(wk)) await fixWeek(wk);
    sealWeek(wk, null);
    let file = null;
    try { file = await storeXlsx(wk); } catch (e) { file = null; }
    if (file && locked(wk)) recMut(wk, r => { r.file = file; });
    return true;
  }
  /* 마감은 했는데 엑셀을 못 올린 보고(오프라인 등) — 다음에 다시 */
  async function refile(wk) {
    if (!SeMIS.canEdit() || !locked(wk)) return false;
    let file = null;
    try { file = await storeXlsx(wk); } catch (e) { return false; }
    if (locked(wk)) recMut(wk, r => { r.file = file; });
    return true;
  }
  /* 다시 열기 — 보고일까지는 다시 '작성 중'(지금 일정 · 메모로), 보고일이 지났으면 마감 때 자료 그대로 문구만 고친다 */
  function reopenWeek(wk) {
    if (!SeMIS.canEdit() || !locked(wk)) return false;
    const live = todayISO() <= dueOf(wk);
    recMut(wk, r => { delete r.done; delete r.keep; if (live) { delete r.fix; delete r.open; } else r.open = true; });
    return true;
  }
  let keepBusy = false, keepTried = {};
  const online = () => !!(window.SemisSync && SemisSync.status === "online" && SemisSync.canWrite && SemisSync.canWrite(KEY));
  /* 자동 마감 — 지난주 · 이번 주 보고와 저장해 둔 보고 가운데 보고일이 지난 것. 오래된 것부터(다음 보고의 계획 연결이 마감 자료를 읽게) */
  async function autoKeep(force) {
    if (keepBusy || !SeMIS.canEdit() || !(force || online())) return 0;
    keepBusy = true;
    let n = 0;
    try {
      const today = todayISO(), tw = weekOf(today);
      const ks = new Set(Object.keys(store()).filter(w => isISO(w) && dowOf(w) === 0 && !locked(w)));
      [addDays(tw, -7), tw, addDays(tw, 7)].forEach(w => ks.add(w));
      for (const w of Array.from(ks).sort()) {
        if (today > dueOf(w) && !locked(w) && !fixOf(w)) { if (await closeWeek(w)) n++; }
        else if (today > basisOf(w) && !recOf(w)) { recMut(w, r => { r.on = today; }); n++; }   // 보고를 기다리는 보고 — 다음 보고가 이 계획을 이어받게
      }
      if (weekOf(today) !== nowWeek()) stampOld(weekOf(today));
      stampOld(nowWeek());
      for (const w of Object.keys(store()).filter(x => isISO(x) && locked(x) && !isObj(store()[x].file) && !keepTried[x]).sort().slice(-4)) { keepTried[w] = 1; if (await refile(w)) n++; }
    } catch (e) { /* 다음에 다시 */ }
    keepBusy = false;
    return n;
  }

  /* ── 줄 모양(엑셀 · 인쇄 · 화면 공통) ── */
  /* 들여쓰기 — 사용자가 띄어 쓴 줄은 그대로, 아니면 기호마다 원본 양식 자리(□ 5칸 · ○ 10칸 · - 4칸) */
  function stdLine(raw) {
    const s = String(raw == null ? "" : raw).replace(/\t/g, "    ").replace(/\s+$/, "");
    if (!s.trim()) return "";
    /* □ · ○ 줄은 띄어 쓴 칸 수와 상관없이 양식 자리로(붙여 넣거나 손으로 띄운 줄도 칸마다 같게) — 기호 없는 줄 · - 줄만 띄운 그대로 */
    const t = s.replace(/^\s+/, "");
    if (/^[□■]/.test(t)) return "     " + t;
    if (/^[○●◦]/.test(t)) return "          " + t;
    if (/^\s/.test(s)) return s;
    if (/^[-–·•]/.test(s)) return "    " + s;
    return "     " + s;
  }
  function detailLines(d) {
    const out = [];
    String(d == null ? "" : d).split(/\r?\n/).map(stdLine).forEach(l => { if (l || (out.length && out[out.length - 1] !== "")) out.push(l); });
    while (out.length && out[out.length - 1] === "") out.pop();
    return out;
  }
  /* 글자 폭(맑은 고딕 11pt, 숫자 폭 = 1) */
  function cw(ch) {
    const c = ch.codePointAt(0);
    if (c === 0x20) return 0.5;
    if ((c >= 0x1100 && c <= 0x11ff) || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3) || (c >= 0xf900 && c <= 0xfaff)
      || (c >= 0xfe30 && c <= 0xfe4f) || (c >= 0xff00 && c <= 0xff60) || (c >= 0xffe0 && c <= 0xffe6) || (c >= 0x2460 && c <= 0x27bf)) return 1.85;
    if (c >= 0x41 && c <= 0x5a) return 1.15;
    if (c >= 0x30 && c <= 0x39) return 1;
    if (c >= 0x61 && c <= 0x7a) return 0.95;
    return 0.6;
  }
  const textW = (s) => Array.from(String(s)).reduce((a, ch) => a + cw(ch), 0);
  function wrap(s, max) {
    max = max || WRAP;
    if (textW(s) <= max) return [s];
    const lead = /^ */.exec(s)[0];
    const mk = /^ *([□■○●◦※]|[-–·•]|\d+[.)])\s/.exec(s);
    const hang = lead + " ".repeat(mk ? (/^\d/.test(mk[1]) ? mk[1].length + 1 : /[-–·•]/.test(mk[1]) ? 2 : 5) : 2);
    const out = [];
    let line = lead, has = false;
    s.slice(lead.length).split(" ").forEach(w0 => {
      let w = w0;
      if (!w) { if (has) line += " "; return; }
      let cand = has ? line + " " + w : line + w;
      if (textW(cand) > max && has) { out.push(line.replace(/\s+$/, "")); line = hang; cand = line + w; }
      while (textW(cand) > max) {
        const chars = Array.from(w);
        let cut = line, i = 0;
        while (i < chars.length && textW(cut + chars[i]) <= max) cut += chars[i++];
        if (!i) cut += chars[i++];
        out.push(cut);
        w = chars.slice(i).join(""); line = hang; cand = line + w;
      }
      line = cand; has = true;
    });
    if (has || !out.length) out.push(line.replace(/\s+$/, ""));
    return out;
  }
  const stLabel = (st) => (st && ST[st] ? ST[st].label : "");
  const titleText = (it) => clean(it.t) + (stLabel(it.st) ? " (" + stLabel(it.st) + ")" : "");
  /* 한 칸(전주 · 금주)의 한 분류 → 엑셀 행 [{ k: sec | title | line | fig | blank, x, st?, it?, n? }] */
  function colLines(v, sid) {
    const sec = v.secs.find(s => s.id === sid);
    const out = [{ k: "sec", x: " [" + sec.label + "]" }];
    if (!sec.items.length) { out.push({ k: "line", x: NONE_LINE }, { k: "blank", x: "" }); return out; }
    sec.items.forEach((it, i) => {
      const tl = wrap(" " + (i + 1) + ". " + titleText(it));
      tl.forEach((x, j) => out.push({ k: "title", x, st: j === tl.length - 1 ? it.st : "" }));
      detailLines(it.d).forEach(l => { if (!l) out.push({ k: "blank", x: "" }); else wrap(l).forEach(x => out.push({ k: "line", x })); });
      if (it.figOn) for (let n = 0, m = figRows(it); n < m; n++) out.push({ k: "fig", x: "", it, n });
      out.push({ k: "blank", x: "" });
    });
    return out;
  }
  /* 보고서 행 — 머리(전주 · 금주) · 파트 · 분류별 묶음(두 칸 같은 행에서 시작) */
  function sheetRows(rep) {
    if (typeof rep === "string") rep = report(rep);
    const vp = rep.prev, vc = rep.cur, w = rep.wk;
    const rows = [{ k: "hdr", l: hdrText(w, "prev"), r: hdrText(w, "cur") }, { k: "part", l: PART }];
    secsShown(vp, vc).forEach(sid => {
      const L = colLines(vp, sid), R = colLines(vc, sid);
      for (let i = 0; i < Math.max(L.length, R.length); i++) rows.push({ k: "body", l: L[i] || { k: "blank", x: "" }, r: R[i] || { k: "blank", x: "" } });
    });
    return rows;
  }

  /* ── 표 · 그래프(작은 그림, SVG) — 화면 · 인쇄는 그대로, 엑셀은 PNG 로. 자료 성격으로 모양을 고른다 ──
     rank = 순위 비교(가로 막대 · 한 색) · split = 한 묶음의 구성(나눈 막대 · 칸 안 건수 + 범례) · meter = 비율 하나(큰 숫자 + 막대)
     · days = 요일 칸(기록 ✓ 초록 · 누락 ✕ 빨강 · 해당 없음 –). 글자는 본문보다 작게, 높이는 내용만큼 */
  const VZ = { W: 200, bar: "#257de0", track: "#cce3fd", ok: "#0aac23", miss: "#dc3c3d", none: "#eef0f3", ink: "#191919", ink2: "#666666", line: "#d9dde3",
    cat: ["#257de0", "#f47230", "#00b894", "#f2a600"], catInk: ["#ffffff", "#ffffff", "#ffffff", "#0b0b0b"],
    font: "'Malgun Gothic','맑은 고딕','Apple SD Gothic Neo','Noto Sans KR',sans-serif" };
  const VZ_TOP = 24;
  const vzRows = (z) => arrOf(z.rows).filter(r => r && r.v > 0).slice(0, 4);
  function vizDims(z) {
    const n = vzRows(z).length;
    const h = z.k === "rank" ? VZ_TOP + n * 16 + 6
      : z.k === "split" ? 50 + Math.ceil(Math.max(1, n) / 2) * 14 + 2
      : z.k === "meter" ? 58
      : z.k === "span" ? 64
      : z.k === "days" ? 74 : 48;
    return { w: VZ.W, h };
  }
  /* 4개를 넘는 구성은 넷째부터 '기타'로 합친다 */
  function vzFold(rows, k) {
    const xs = arrOf(rows).filter(r => r && r.v > 0);
    if (xs.length <= k) return xs;
    xs.sort((a, b) => b.v - a.v);
    return xs.slice(0, k - 1).concat([{ label: "기타", v: xs.slice(k - 1).reduce((s, r) => s + r.v, 0) }]);
  }
  /* 고치기 창에서 고르는 모양 — 자동(자료 성격대로) · 넣지 않음 · 가로 막대 · 나눈 막대 · 비율, 값은 자동 자료에서 옮기거나 직접 넣는다(자료가 없는 금주 계획 · 직접 넣은 항목도) */
  const VZ_KINDS = ["rank", "split", "meter", "span"];
  const VZ_LB = { rank: "가로 막대", split: "나눈 막대", meter: "비율", days: "요일 칸", span: "기간 막대" };
  const vzHasVals = (z) => (z.k === "meter" ? z.n != null : z.k === "span" ? !!(z.s && z.e) : !!z.rows);
  /* 기간 막대 — 시작 ~ 종료 가운데 기준일(at)까지 지난 날 수. p(직접 넣은 진행률 %)가 있으면 막대는 그 값, 기준일은 눈금으로 */
  function spanOf(z) {
    const total = Math.max(1, dayNo(z.e) - dayNo(z.s) + 1);
    const at = isISO(z.at) ? z.at : z.s;
    const gone = Math.max(0, Math.min(total, dayNo(at) - dayNo(z.s) + 1));
    const tp = Math.round(gone / total * 100);
    const p = typeof z.p === "number" && isFinite(z.p) ? Math.max(0, Math.min(100, Math.round(z.p))) : tp;
    return { total, gone, tp, p, own: typeof z.p === "number" && isFinite(z.p), at, weeks: Math.ceil((dayNo(z.e) - dayNo(weekOf(z.s)) + 1) / 7), wn: Math.max(1, Math.min(Math.ceil((dayNo(z.e) - dayNo(weekOf(z.s)) + 1) / 7), Math.floor((dayNo(at) - dayNo(weekOf(z.s))) / 7) + 1)) };
  }
  function cleanViz(z) {
    if (!isObj(z) || VZ_KINDS.indexOf(z.k) < 0) return null;
    const s = (v, n) => clean(v).slice(0, n);
    const out = { k: z.k };
    if (z.title != null) out.title = s(z.title, 16);
    if (z.sub != null) out.sub = s(z.sub, 16);
    if (z.k === "meter") {
      if (z.n != null || z.ok != null) {
        const n = Number(z.n), ok = Number(z.ok);
        if (!(isFinite(n) && isFinite(ok) && n > 0 && ok >= 0 && ok <= n && n <= 1e7)) return null;
        out.ok = ok; out.n = n;
      }
    } else if (z.k === "span") {
      if (z.s != null || z.e != null) {
        if (!(isISO(z.s) && isISO(z.e) && z.e >= z.s && dayNo(z.e) - dayNo(z.s) <= 3660)) return null;
        out.s = z.s; out.e = z.e;
        if (isISO(z.at)) out.at = z.at;
      }
      if (z.p != null && z.p !== "") { const pv = Number(z.p); if (!(isFinite(pv) && pv >= 0 && pv <= 100)) return null; out.p = Math.round(pv); }
    } else if (z.rows != null) {
      const rows = arrOf(z.rows).map(r => (isObj(r) ? { label: s(r.label, 12), v: Number(r.v) } : null)).filter(r => r && r.label && isFinite(r.v) && r.v > 0 && r.v <= 1e7).slice(0, 4);
      if (!rows.length) return null;
      out.rows = rows;
    }
    return out;
  }
  function vizRowsOf(z) {
    if (!z) return [];
    if (z.k === "meter") return [{ label: "완료", v: z.ok }, { label: "남음", v: Math.max(0, z.n - z.ok) }].filter(r => r.v > 0);
    if (z.k === "span") { if (!vzHasVals(z)) return []; const sp = spanOf(z); return [{ label: "지남", v: sp.gone }, { label: "남음", v: sp.total - sp.gone }].filter(r => r.v > 0); }
    if (z.k === "days") { const c = arrOf(z.days), m = (st) => c.filter(x => x && x.st === st).length; return [{ label: "기록", v: m("ok") }, { label: "누락", v: m("miss") }, { label: "예정", v: m("wait") }].filter(r => r.v > 0); }
    return vzRows(z).map(r => ({ label: r.label, v: r.v }));
  }
  function vizAs(z, k) {
    if (!z) return null;
    if (z.k === k) return clone(z);
    if (k === "span") return null;     // 기간(시작 · 종료일)은 다른 자료에서 옮길 수 없다
    if (k === "meter") {
      let ok, n;
      if (z.k === "days") { const c = arrOf(z.days); ok = c.filter(x => x && x.st === "ok").length; n = ok + c.filter(x => x && x.st === "miss").length; }
      else { const rows = vizRowsOf(z); ok = rows.length ? rows[0].v : 0; n = rows.reduce((t, r) => t + r.v, 0); }
      return n > 0 ? { k, title: z.title || "", sub: ok + "/" + n, ok, n } : null;
    }
    const rows = vizRowsOf(z);
    return rows.length ? { k, title: z.title || "", sub: z.sub || "", rows: k === "split" ? vzFold(rows, 4) : rows.slice(0, 4) } : null;
  }
  /* 저장 값 → 그릴 표 · 그래프(없으면 null) */
  function vizOf(raw, auto, at) {
    if (raw === false) return null;
    const z = cleanViz(raw);
    if (!z) return auto || null;
    if (!vzHasVals(z)) {
      const cv = auto ? vizAs(auto, z.k) : null;
      if (!cv) return null;
      if (z.title) cv.title = z.title;
      if (z.sub != null) cv.sub = z.sub;
      if (z.k === "span" && z.p != null) cv.p = z.p;
      return cv;
    }
    /* 직접 넣은 기간 막대의 기준일 — 자동 자료의 기준일, 없으면 이 보고의 기준일(그 전에는 오늘) */
    if (z.k === "span" && !z.at) z.at = auto && auto.k === "span" && isISO(auto.at) ? auto.at : isISO(at) ? at : todayISO();
    return Object.assign({ title: "", sub: "" }, z);
  }
  function vizSVG(z) {
    const { W } = VZ, H = vizDims(z).h;
    const tx = (x, y, s, o) => `<text x="${x}" y="${y}" font-size="${(o && o.size) || 10}"${o && o.bold ? ' font-weight="700"' : ""}${o && o.end ? ' text-anchor="end"' : o && o.mid ? ' text-anchor="middle"' : ""} fill="${(o && o.fill) || VZ.ink}">${esc(s)}</text>`;
    const short = (s, n) => { const t = String(s).replace(/\s*·\s*/g, "·"); return t.length > n ? t.slice(0, n) + "…" : t; };
    let body = "", sub = z.sub || "", aria = z.title + (z.sub ? " " + z.sub : "");
    if (z.k === "rank") {
      const rows = vzRows(z), max = Math.max(1, ...rows.map(r => r.v)), x0 = 72, bw = 96;
      rows.forEach((r, i) => {
        const y = VZ_TOP + i * 16, w = Math.max(3, Math.round(bw * r.v / max));
        body += `<g><title>${esc(r.label + " " + r.v)}</title>${tx(8, y + 11, short(r.label, 6), { fill: VZ.ink2 })}`
          + `<path d="M${x0} ${y + 4}h${w - 3}a3 3 0 0 1 3 3v2a3 3 0 0 1-3 3h${-(w - 3)}z" fill="${VZ.bar}"/>${tx(x0 + w + 4, y + 11, String(r.v), { bold: true })}</g>`;
      });
      aria += " — " + rows.map(r => r.label + " " + r.v).join(", ");
    } else if (z.k === "split") {
      const rows = vzRows(z), sum = rows.reduce((s, r) => s + r.v, 0) || 1, x0 = 8, full = W - 16, gap = 2;
      const avail = full - gap * Math.max(0, rows.length - 1);
      let x = x0;
      const fits = rows.map(() => true);
      rows.forEach((r, i) => {
        const w = i === rows.length - 1 ? x0 + full - x : Math.max(2, Math.round(avail * r.v / sum));
        const lab = String(r.v);
        fits[i] = w >= lab.length * 6 + 8;
        body += `<g><title>${esc(r.label + " " + r.v + "건 (" + Math.round(r.v / sum * 100) + "%)")}</title><rect x="${x}" y="${VZ_TOP}" width="${Math.max(1, w)}" height="18" rx="3" fill="${VZ.cat[i]}"/>`
          + (fits[i] ? tx(x + 4, VZ_TOP + 13, lab, { bold: true, fill: VZ.catInk[i] }) : "") + "</g>";
        x += w + gap;
      });
      rows.forEach((r, i) => {
        const lx = i % 2 ? W / 2 + 2 : 8, ly = 56 + Math.floor(i / 2) * 14;
        body += `<rect x="${lx}" y="${ly - 8}" width="8" height="8" rx="2" fill="${VZ.cat[i]}"/>` + tx(lx + 12, ly, short(r.label, 7) + (fits[i] ? "" : " " + r.v), { fill: VZ.ink2 });
      });
      aria += " — " + rows.map(r => r.label + " " + r.v).join(", ");
    } else if (z.k === "meter") {
      const p = z.n ? Math.round(z.ok / z.n * 100) : 0, tw = W - 16;
      body += tx(8, 40, p + "%", { size: 16, bold: true })
        + `<rect x="8" y="46" width="${tw}" height="6" rx="3" fill="${VZ.track}"/>` + (p ? `<rect x="8" y="46" width="${Math.max(6, Math.round(tw * p / 100))}" height="6" rx="3" fill="${VZ.bar}"/>` : "");
      aria += " — " + p + "%";
    } else if (z.k === "span") {
      /* 큰 숫자(진행률) · 기간 · 막대(주 경계 눈금) · 기준일 표시 ▲ — 직접 넣은 진행률이면 막대 = 진행률, ▲ = 기준일(일정 대비 앞섬 · 늦음이 보인다) */
      const sp = spanOf(z), x0 = 8, tw = W - 16, by = 37, bh = 7;
      const fw = Math.round(tw * sp.p / 100), mx = Math.max(x0 + 3, Math.min(x0 + tw - 3, x0 + Math.round(tw * sp.tp / 100)));
      const sd = (iso) => Number(iso.slice(5, 7)) + "." + Number(iso.slice(8, 10)) + ".";
      if (!sub) sub = sp.weeks > 1 ? sp.weeks + "주 중 " + sp.wn + "주차" : sp.total + "일 중 " + sp.gone + "일째";
      body += tx(8, 32, sp.p + "%", { size: 16, bold: true }) + tx(W - 8, 32, sd(z.s) + " ~ " + sd(z.e), { end: true, fill: VZ.ink2 })
        + `<rect x="${x0}" y="${by}" width="${tw}" height="${bh}" rx="4" fill="${VZ.track}"/>` + (fw ? `<rect x="${x0}" y="${by}" width="${Math.max(bh, fw)}" height="${bh}" rx="4" fill="${VZ.bar}"/>` : "");
      for (let d = addDays(weekOf(z.s), 7), g = 0; d <= z.e && g < 60; d = addDays(d, 7), g++) { const x = x0 + Math.round(tw * (dayNo(d) - dayNo(z.s)) / sp.total); if (x > x0 + 4 && x < x0 + tw - 4) body += `<rect x="${x}" y="${by}" width="1" height="${bh}" fill="#ffffff"/>`; }
      body += `<path d="M${mx} ${by + bh + 1}l-4 5h8z" fill="${VZ.ink}"/>`
        + tx(Math.max(x0, Math.min(x0 + tw, mx)), by + bh + 16, "기준 " + sd(sp.at), mx > W * 0.7 ? { end: true, size: 9.5, fill: VZ.ink2 } : mx < W * 0.3 ? { size: 9.5, fill: VZ.ink2 } : { mid: true, size: 9.5, fill: VZ.ink2 });
      aria += " — " + sd(z.s) + " ~ " + sd(z.e) + ", " + sp.p + "% (" + sp.total + "일 중 " + sp.gone + "일째)";
    } else if (z.k === "days") {
      const cells = arrOf(z.days).slice(0, 7), cw = 20, gap = 3, x0 = Math.round((W - cells.length * cw - (cells.length - 1) * gap) / 2);
      cells.forEach((c, i) => {
        const x = x0 + i * (cw + gap), fill = c.st === "ok" ? VZ.ok : c.st === "miss" ? VZ.miss : c.st === "wait" ? "#ffffff" : VZ.none;
        const mark = c.st === "ok" ? "✓" : c.st === "miss" ? "✕" : c.st === "wait" ? "·" : "–";
        const lbl = { ok: "기록", miss: "누락", wait: "예정", none: "해당 없음" }[c.st] || "";
        body += `<g><title>${esc(c.d + " " + lbl)}</title><rect x="${x}" y="${VZ_TOP}" width="${cw}" height="18" rx="3" fill="${fill}" stroke="${c.st === "wait" ? "#c4c9d1" : fill}"/>`
          + tx(x + cw / 2, VZ_TOP + 13, mark, { mid: true, bold: true, size: 11, fill: c.st === "ok" || c.st === "miss" ? "#ffffff" : VZ.ink2 }) + tx(x + cw / 2, VZ_TOP + 29, c.d, { mid: true, size: 9.5, fill: VZ.ink2 }) + "</g>";
      });
      body += tx(W / 2, 67, "✓ 기록 · ✕ 누락", { mid: true, size: 9.5, fill: VZ.ink2 });
      aria += " — " + cells.map(c => c.d + (c.st === "ok" ? " 기록" : c.st === "miss" ? " 누락" : "")).join(", ");
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(aria)}" font-family="${VZ.font}">`
      + `<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="4" fill="#ffffff" stroke="${VZ.line}"/>`
      + tx(8, 15, z.title, { bold: true, size: 11 }) + (sub ? tx(W - 8, 15, sub, { end: true, fill: VZ.ink2 }) : "") + body + "</svg>";
  }
  /* 그림 띠 나누기 — [{ figs, rows, w(사진 한 장 최대 너비 · 없으면 원래대로), h }]
     사진 2장까지는 표와 함께 한 줄(6행), 3 · 4장은 한 줄에 줄여 싣고(6행), 5 · 6장은 석 장씩 두 줄(5행씩). 3장부터 표 · 그래프는 아래 줄 */
  function figBands(it) {
    const figs = arrOf(it && it.figs), pics = figs.filter(f => f.k !== "viz"), viz = figs.filter(f => f.k === "viz");
    const vrow = () => Math.max(2, Math.ceil((Math.max(0, ...viz.map(f => vizDims(f.viz).h)) + 6) / ROW_PX));
    if (!figs.length) return [];
    if (!pics.length) return [{ figs, rows: vrow() }];
    if (pics.length <= 2) return [{ figs, rows: FIG_ROWS }];
    const per = pics.length <= 4 ? pics.length : 3, out = [];
    const rows = pics.length > per ? FIG_ROWS - 1 : FIG_ROWS, w = Math.floor((FIG_W - 10 * (per - 1)) / per);
    for (let i = 0; i < pics.length; i += per) out.push({ figs: pics.slice(i, i + per), rows, w, h: rows * ROW_PX - 8 });
    if (viz.length) out.push({ figs: viz, rows: vrow() });
    return out;
  }
  /* 그림 띠 높이(엑셀 행 수) */
  const figRows = (it) => figBands(it).reduce((n, b) => n + b.rows, 0);

  /* ── 엑셀(.xlsx) — 팀 주간업무보고 KF 시트와 같은 열 · 병합 · 글꼴 · 채움 · 테두리 · 인쇄 설정. ZIP = SemisHwpx.zip ── */
  const xesc = (v) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const colName = (i) => { let s = "", n = i + 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const FILL = { none: 0, white: 2, pink: 3, lav: 4 };
  const XFONT = (b, rgb) => `<sz val="11"/><color rgb="FF${rgb || "000000"}"/>`;
  function styleBook() {
    const borders = [], xfs = [], bIdx = {}, xIdx = {};
    const side = (n, on) => (on ? `<${n} style="thin"><color indexed="64"/></${n}>` : `<${n}/>`);
    const border = (L, R, T, B) => {
      const k = "" + +!!L + +!!R + +!!T + +!!B;
      if (bIdx[k] == null) { bIdx[k] = borders.length; borders.push(`<border>${side("left", L)}${side("right", R)}${side("top", T)}${side("bottom", B)}<diagonal/></border>`); }
      return bIdx[k];
    };
    border(0, 0, 0, 0);
    const xf = (o) => {
      const k = JSON.stringify(o);
      if (xIdx[k] != null) return xIdx[k];
      const b = border(o.L, o.R, o.T, o.B), f = o.bold ? 1 : 0, fl = FILL[o.fill || "none"];
      xIdx[k] = xfs.length;
      xfs.push(`<xf numFmtId="0" fontId="${f}" fillId="${fl}" borderId="${b}" xfId="0"${f ? ' applyFont="1"' : ""}${fl ? ' applyFill="1"' : ""}${b ? ' applyBorder="1"' : ""} applyAlignment="1"><alignment horizontal="${o.al === "c" ? "center" : "left"}" vertical="center" wrapText="1"/></xf>`);
      return xIdx[k];
    };
    xfs.push('<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>');
    xIdx["{}"] = 0;
    const font = (b) => `<font>${b ? "<b/>" : ""}${XFONT(b)}<name val="맑은 고딕"/><family val="3"/><charset val="129"/></font>`;
    const solid = (rgb) => `<fill><patternFill patternType="solid"><fgColor rgb="${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;
    const xml = () => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
      + `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2">${font(false)}${font(true)}</fonts>`
      + `<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${solid("FFFFFFFF")}${solid("FFFFE4E1")}${solid("FFE6E6FA")}</fills>`
      + `<borders count="${borders.length}">${borders.join("")}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>`
      + `<cellXfs count="${xfs.length}">${xfs.join("")}</cellXfs><cellStyles count="1"><cellStyle name="표준" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    return { xf, xml };
  }
  /* 제목 줄 — 끝의 상태 괄호만 상태 색(글자 묶음 서식) */
  function cellText(text, st) {
    const lb = stLabel(st), tail = lb ? "(" + lb + ")" : "";
    if (!tail || !text.endsWith(tail)) return `<is><t xml:space="preserve">${xesc(text)}</t></is>`;
    const rp = (rgb) => `<rPr><b/>${XFONT(true, rgb)}<rFont val="맑은 고딕"/><family val="3"/><charset val="129"/></rPr>`;
    return `<is><r>${rp("000000")}<t xml:space="preserve">${xesc(text.slice(0, -tail.length))}</t></r><r>${rp(ST[st].rgb)}<t xml:space="preserve">${xesc(tail)}</t></r></is>`;
  }
  /* 행 → 칸 32개(A ~ AF). 반쪽 = A:P(0~15) · Q:AF(16~31), 파트 행은 A:AF 한 칸. figs = 그림 띠 첫 행 [{ half, row, it }] */
  function sheetXML(rows, st, drawing) {
    const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const last = rows.length;
    const merges = [];
    const body = rows.map((row, ri) => {
      const rn = ri + 1, isLast = rn === last;
      const cells = [];
      const half = (h, cell) => {
        const c0 = h ? 16 : 0, kind = cell.k, text = cell.x;
        const base = row.k === "hdr" ? { bold: true, fill: "pink", al: "c", T: 1, B: 1 } : { bold: kind === "sec" || kind === "title", fill: "white", al: "l", B: isLast ? 1 : 0 };
        for (let i = 0; i < 16; i++) {
          const o = Object.assign({}, base, { L: i === 0 ? 1 : 0, R: i === 15 ? 1 : 0 });
          Object.keys(o).forEach(k => { if (!o[k]) delete o[k]; });
          const ref = colName(c0 + i) + rn, s = st.xf(o);
          cells.push(i === 0 && text ? `<c r="${ref}" s="${s}" t="inlineStr">${kind === "title" ? cellText(text, cell.st) : `<is><t xml:space="preserve">${xesc(text)}</t></is>`}</c>` : `<c r="${ref}" s="${s}"/>`);
        }
        merges.push(colName(c0) + rn + ":" + colName(c0 + 15) + rn);
      };
      if (row.k === "part") {
        for (let i = 0; i < 32; i++) {
          const o = { bold: true, fill: "lav", al: "c", T: 1, B: 1 };
          if (i === 0) o.L = 1; if (i === 31) o.R = 1;
          const ref = colName(i) + rn, s = st.xf(o);
          cells.push(i === 0 ? `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xesc(row.l)}</t></is></c>` : `<c r="${ref}" s="${s}"/>`);
        }
        merges.push("A" + rn + ":AF" + rn);
      } else if (row.k === "hdr") { half(0, { k: "", x: row.l }); half(1, { k: "", x: row.r }); }
      else { half(0, row.l); half(1, row.r); }
      return `<row r="${rn}" spans="1:32" ht="18" customHeight="1">${cells.join("")}</row>`;
    }).join("");
    const cols = KF_COLS.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("") + `<col min="${KF_COLS.length + 1}" max="16384" width="9"/>`;
    return X + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
      + `<sheetPr/><dimension ref="A1:AF${last}"/><sheetViews><sheetView showGridLines="0" tabSelected="1" view="pageBreakPreview" zoomScaleNormal="100" zoomScaleSheetLayoutView="100" workbookViewId="0"><selection sqref="A1:P1"/></sheetView></sheetViews>`
      + `<sheetFormatPr defaultColWidth="9" defaultRowHeight="18" customHeight="1"/><cols>${cols}</cols><sheetData>${body}</sheetData>`
      + `<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>`
      + '<printOptions horizontalCentered="1"/><pageMargins left="0.11811023622047245" right="0.11811023622047245" top="0.55118110236220474" bottom="0.19685039370078741" header="0.31496062992125984" footer="0.23622047244094491"/>'
      + '<pageSetup paperSize="9" scale="57" fitToHeight="3" orientation="portrait"/>' + (drawing ? '<drawing r:id="rId1"/>' : "") + "</worksheet>";
  }
  /* 그림 자리 — 칸 너비(맑은 고딕 11pt 숫자 폭 약 8px)로 x 를 열 · 열 안 위치로 바꾼다 */
  const EMU = 9525;
  const colPx = (i) => Math.round(KF_COLS[i] * 8);
  function anchorAt(col0, x) {
    let c = col0;
    while (c < col0 + 15 && x >= colPx(c)) { x -= colPx(c); c++; }
    return { col: c, off: Math.max(0, Math.round(x)) };
  }
  function drawingOf(rows, media) {
    const anchors = [], rels = [], files = [];
    const rid = new Map();
    rows.forEach((row, ri) => {
      if (row.k !== "body") return;
      [row.l, row.r].forEach((cell, h) => {
        if (!cell || cell.k !== "fig" || cell.n !== 0) return;
        let top = ri;
        figBands(cell.it).forEach(band => {
        const r0 = top;
        top += band.rows;
        let x = 0;
        const figs = band.figs.filter(f => media && media.get(f));
        const many = figs.length >= 3;
        figs.forEach(f => {
          const m = media.get(f);
          let w = m.w, hh = m.h;
          if (band.w) { const k = Math.min(1, band.w / w, band.h / hh); w = Math.round(w * k); hh = Math.round(hh * k); }
          else if (many && f.k === "pic" && w > 150) { hh = Math.round(hh * 150 / w); w = 150; }
          const a = anchorAt(h ? 17 : 1, x);
          if (!rid.has(m)) {
            const nm = "image" + (files.length + 1) + "." + m.ext;
            files.push({ name: "xl/media/" + nm, data: m.data, store: true, ext: m.ext });
            rid.set(m, "rId" + (rels.length + 1));
            rels.push(`<Relationship Id="${rid.get(m)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${nm}"/>`);
          }
          const nm = (f.k === "viz" ? "표 " : "사진 ") + (r0 + 1) + "행";
          anchors.push(`<xdr:oneCellAnchor><xdr:from><xdr:col>${a.col}</xdr:col><xdr:colOff>${a.off * EMU}</xdr:colOff><xdr:row>${r0}</xdr:row><xdr:rowOff>${4 * EMU}</xdr:rowOff></xdr:from><xdr:ext cx="${w * EMU}" cy="${hh * EMU}"/>`
            + `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${anchors.length + 2}" name="${xesc(nm)}" descr="${xesc(f.k === "viz" ? f.viz.title : f.cap || f.name || "사진")}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>`
            + `<xdr:blipFill><a:blip r:embed="${rid.get(m)}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${w * EMU}" cy="${hh * EMU}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`);
          x += w + 10;
        });
        });
      });
    });
    return anchors.length ? { anchors, rels, files } : null;
  }
  function bookParts(rep, media) {
    if (typeof rep === "string") rep = report(rep);
    const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const NSM = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", NSR = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const PR = "http://schemas.openxmlformats.org/package/2006/relationships";
    const rows = rep.rows || sheetRows(rep), st = styleBook();
    const dr = media ? drawingOf(rows, media) : null;
    const sheet = sheetXML(rows, st, !!dr);
    const exts = dr ? Array.from(new Set(dr.files.map(f => f.ext))) : [];
    const parts = [
      { name: "[Content_Types].xml", text: X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
        + exts.map(e => `<Default Extension="${e}" ContentType="image/${e}"/>`).join("")
        + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        + (dr ? '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>' : "")
        + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
      { name: "_rels/.rels", text: X + `<Relationships xmlns="${PR}"><Relationship Id="rId1" Type="${NSR}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
      { name: "xl/workbook.xml", text: X + `<workbook xmlns="${NSM}" xmlns:r="${NSR}"><bookViews><workbookView/></bookViews><sheets><sheet name="KF" sheetId="1" r:id="rId1"/></sheets>`
        + `<definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">KF!$A$1:$AF$${rows.length}</definedName><definedName name="_xlnm.Print_Titles" localSheetId="0">KF!$1:$1</definedName></definedNames><calcPr calcId="191029"/></workbook>` },
      { name: "xl/_rels/workbook.xml.rels", text: X + `<Relationships xmlns="${PR}"><Relationship Id="rId1" Type="${NSR}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${NSR}/styles" Target="styles.xml"/></Relationships>` },
      { name: "xl/styles.xml", text: st.xml() },
      { name: "xl/worksheets/sheet1.xml", text: sheet }
    ];
    if (dr) {
      parts.push({ name: "xl/worksheets/_rels/sheet1.xml.rels", text: X + `<Relationships xmlns="${PR}"><Relationship Id="rId1" Type="${NSR}/drawing" Target="../drawings/drawing1.xml"/></Relationships>` });
      parts.push({ name: "xl/drawings/drawing1.xml", text: X + `<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${NSR}">${dr.anchors.join("")}</xdr:wsDr>` });
      parts.push({ name: "xl/drawings/_rels/drawing1.xml.rels", text: X + `<Relationships xmlns="${PR}">${dr.rels.join("")}</Relationships>` });
      dr.files.forEach(f => parts.push({ name: f.name, data: f.data, store: true }));
    }
    return parts;
  }
  /* 그림 준비 — 사진은 서명 주소로 받아 가운데를 맞춰 자르고(가로세로 0.75~1.6) JPEG, 표는 SVG 를 PNG 로. 못 만든 그림은 자리만 남는다 */
  function loadImg(src) {
    return new Promise((res, rej) => {
      const img = new Image();
      const t = setTimeout(() => rej(new Error("timeout")), 20000);
      img.onload = () => { clearTimeout(t); res(img); };
      img.onerror = () => { clearTimeout(t); rej(new Error("decode")); };
      img.src = src;
    });
  }
  const blobU8 = async (b) => new Uint8Array(await new Response(b).arrayBuffer());
  function canvasBlob(cv, type, q) { return new Promise((res, rej) => { if (!cv.toBlob) { rej(new Error("canvas")); return; } cv.toBlob(b => (b ? res(b) : rej(new Error("blob"))), type, q); }); }
  async function picJpeg(url) {
    const FA = window.SemisFileAuth;
    const src = FA && FA.resolve ? (await FA.resolve(url)) || url : url;
    const r = await fetch(src);
    if (!r || !r.ok) throw new Error("http");
    const u = URL.createObjectURL(await r.blob());
    let img;
    try { img = await loadImg(u); } finally { URL.revokeObjectURL(u); }
    const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
    if (!w0 || !h0) throw new Error("size");
    const a = Math.max(0.75, Math.min(1.6, w0 / h0));
    let sw = w0, sh = h0;
    if (w0 / h0 > a) sw = h0 * a; else sh = w0 / a;
    const H = FIG_PX * 2, W = Math.round(H * a);
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const g = cv.getContext && cv.getContext("2d");
    if (!g) throw new Error("canvas");
    g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
    g.drawImage(img, (w0 - sw) / 2, (h0 - sh) / 2, sw, sh, 0, 0, W, H);
    return { data: await blobU8(await canvasBlob(cv, "image/jpeg", 0.86)), ext: "jpeg", w: Math.round(FIG_PX * a), h: FIG_PX };
  }
  async function vizPng(z) {
    const img = await loadImg("data:image/svg+xml;charset=utf-8," + encodeURIComponent(vizSVG(z)));
    const cv = document.createElement("canvas");
    const dm = vizDims(z);
    cv.width = dm.w * 2; cv.height = dm.h * 2;
    const g = cv.getContext && cv.getContext("2d");
    if (!g) throw new Error("canvas");
    g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
    g.drawImage(img, 0, 0, cv.width, cv.height);
    return { data: await blobU8(await canvasBlob(cv, "image/png")), ext: "png", w: dm.w, h: dm.h };
  }
  async function figMedia(rep) {
    const figs = [];
    COLS.forEach(cc => rep[cc.id].items.forEach(it => { if (it.inc && it.figOn) figs.push(...it.figs); }));
    const map = new Map();
    let can = false;
    try { const cv = document.createElement("canvas"); can = !!(cv.getContext && cv.getContext("2d")); } catch (e) { can = false; }
    if (!can) return { map, fail: figs.length };   // 그림을 그릴 수 없는 환경 — 글만
    const FA = window.SemisFileAuth;
    const urls = figs.filter(f => f.k === "pic").map(f => f.url);
    if (FA && FA.resolve && urls.length) await Promise.all(urls.map(u => Promise.resolve(FA.resolve(u)).catch(() => u)));
    await Promise.all(figs.map(async f => { try { map.set(f, f.k === "viz" ? await vizPng(f.viz) : await picJpeg(f.url)); } catch (e) { /* 빠진 그림은 자리만 */ } }));
    return { map, fail: figs.length - map.size };
  }
  async function xlsxBytes(w) {
    const Z = window.SemisHwpx;
    if (!Z || !Z.zip) throw new Error("zip");
    const rep = report(w || wk);
    const m = await figMedia(rep);
    const te = new TextEncoder();
    const u8 = await Z.zip(bookParts(rep, m.map).map(p => (p.data ? { name: p.name, data: p.data, store: true } : { name: p.name, data: te.encode(p.text) })));
    xlsxBytes.fail = m.fail;
    return u8;
  }
  function saveBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name; a.rel = "noopener";
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 4000);
  }
  /* 마감한 보고 = 그때 보관한 파일 그대로(없거나 못 받으면 고정 자료로 다시 만든다) */
  async function exportXlsx(w) {
    w = w || wk;
    const r = recOf(w), kept = r && r.done && isObj(r.file) && FILE_RE.test(String(r.file.url || "")) ? r.file : null;
    if (kept) {
      try {
        const FA = window.SemisFileAuth;
        const src = FA && FA.resolve ? (await FA.resolve(kept.url)) || kept.url : kept.url;
        const res = await fetch(src);
        if (!res || !res.ok) throw new Error("http");
        saveBlob(await res.blob(), kept.name || fileName(w));
        toast("보관한 엑셀을 내려받았습니다 — " + (kept.name || fileName(w)));
        return;
      } catch (e) { /* 아래에서 다시 만든다 */ }
    }
    try {
      const u8 = await xlsxBytes(w);
      saveBlob(new Blob([u8], { type: XLSX_MIME }), fileName(w));
      toast("엑셀로 내려받았습니다 — " + fileName(w) + (xlsxBytes.fail ? " (그림 " + xlsxBytes.fail + "개는 넣지 못했습니다)" : ""));
    } catch (e) { toast("엑셀 파일을 만들지 못했습니다.", true); }
  }

  /* ── A4 인쇄(세로) — 엑셀과 같은 구성, 줄은 종이 폭에 맞춰 자연스럽게 · 넘치면 글자를 줄여 한 장에 ── */
  const indCls = (l) => { const n = /^ */.exec(l)[0].length; return n >= 10 ? "i4" : n >= 7 ? "i3" : n >= 4 ? "i2" : n >= 1 ? "i1" : "i0"; };
  const stSpan = (it, pre) => (stLabel(it.st) ? ` <span class="${pre}st ${pre}st-${it.st}">(${esc(stLabel(it.st))})</span>` : "");
  function figsHTML(it, pre, big) {
    if (!it.figOn || !arrOf(it.figs).length) return "";
    const n = it.figs.filter(f => f.k !== "viz").length;
    return `<div class="${pre}figs${n > 2 ? " " + pre + "fn" + (n === 4 ? 4 : 3) : ""}">` + it.figs.map(f => f.k === "viz"
      ? `<div class="${pre}fg ${pre}fv">${vizSVG(f.viz)}</div>`
      : `<figure class="${pre}fg"><img src="${esc(big ? f.url : f.th || f.url)}" alt="${esc(f.cap || docName(f.name) || "사진")}"${big ? "" : ' loading="lazy"'}>${f.cap ? `<figcaption>${esc(f.cap)}</figcaption>` : ""}</figure>`).join("") + "</div>";
  }
  function colHTML(v, sid) {
    const sec = v.secs.find(s => s.id === sid);
    const ln = (l) => (l ? `<div class="ln ${indCls(l)}">${esc(l.trim())}</div>` : '<div class="ln gap"></div>');
    if (!sec.items.length) return `<div class="sh">[${esc(sec.label)}]</div>${ln(NONE_LINE)}`;
    return `<div class="sh">[${esc(sec.label)}]</div>` + sec.items.map((it, i) => `<div class="it"><div class="t">${i + 1}. ${esc(clean(it.t))}${stSpan(it, "")}</div>${detailLines(it.d).map(ln).join("")}${figsHTML(it, "", true)}</div>`).join("");
  }
  function reportHTML(w) {
    w = w || wk;
    const rep = report(w), vp = rep.prev, vc = rep.cur;
    const d = new Date();
    const now = d.getFullYear() + "." + pad(d.getMonth() + 1) + "." + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
    return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(TITLE)} ${esc(mmdd(w))}~${esc(mmdd(addDays(w, 6)))}</title><style>
      @page { size: A4 portrait; margin: 12mm 10mm; }
      * { box-sizing: border-box; }
      body { margin: 0; font-family: "Malgun Gothic", "맑은 고딕", "Apple SD Gothic Neo", sans-serif; font-size: 9.5pt; color: #000; line-height: 1.45; word-break: keep-all; overflow-wrap: break-word; }
      .cap { display: flex; justify-content: space-between; align-items: baseline; margin: 0 0 4px; font-size: 8.5pt; color: #444; }
      .cap b { font-size: 11pt; color: #000; }
      table { width: 100%; border-collapse: collapse; table-layout: fixed; }
      th, td { border: 1px solid #000; vertical-align: top; padding: 3px 6px; }
      th { background: #ffe4e1; font-weight: 700; text-align: center; }
      tr.part td { background: #e6e6fa; font-weight: 700; text-align: center; }
      tbody tr.sec td { border-top: 0; border-bottom: 0; padding-top: 6px; padding-bottom: 4px; }
      tbody tr.sec:last-child td { border-bottom: 1px solid #000; }
      tr { break-inside: avoid; page-break-inside: avoid; }
      .sh { font-weight: 700; }
      .it { margin-bottom: 7px; break-inside: avoid; }
      .t { font-weight: 700; padding-left: .3em; }
      .st { white-space: nowrap; }
      ${ST_IDS.map(k => `.st-${k} { color: #${ST[k].rgb}; }`).join(" ")}
      .ln { --wi: .3em; padding-left: calc(var(--wi) + 1.1em); text-indent: -1.1em; white-space: pre-wrap; }
      .i1 { --wi: .6em; } .i2 { --wi: 1.2em; } .i3 { --wi: 1.9em; } .i4 { --wi: 2.6em; }
      .gap { height: .6em; }
      .figs { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 2mm; margin: 1.5mm 0 0 1.6em; }
      .fg { margin: 0; flex: 0 1 auto; min-width: 0; }
      .fg img { display: block; height: 21mm; width: auto; max-width: 100%; object-fit: cover; border: .3pt solid #999; }
      .fg figcaption { font-size: 7pt; color: #444; text-align: center; line-height: 1.2; }
      .fn3 .fg { max-width: calc((100% - 4mm) / 3); } .fn4 .fg { max-width: calc((100% - 6mm) / 4); }
      .fn3 .fg img, .fn4 .fg img { height: auto; max-height: 21mm; }
      .fg.fv { flex: 0 0 auto; }
      .fn3 .fg.fv, .fn4 .fg.fv { flex: 0 0 100%; max-width: 100%; }
      .fv svg { display: block; width: 44mm; height: auto; max-width: 100%; }
      .foot { margin-top: 4px; font-size: 7.5pt; color: #555; text-align: right; }
    </style></head><body>
      <div class="cap"><b>${esc(TITLE)} — 인천화물팀 ${esc(PART)}</b><span>기준일 ${esc(dotYMD(basisOf(w)))}(${WD[dowOf(basisOf(w))]}) · 보고 ${esc(dotYMD(dueOf(w)))}(${WD[dowOf(dueOf(w))]})</span></div>
      <table><colgroup><col style="width:49.5%"><col></colgroup>
      <thead><tr><th>${esc(hdrText(w, "prev"))}</th><th>${esc(hdrText(w, "cur"))}</th></tr></thead>
      <tbody><tr class="part"><td colspan="2">${esc(PART)}</td></tr>
      ${rep.secIds.map(sid => `<tr class="sec"><td>${colHTML(vp, sid)}</td><td>${colHTML(vc, sid)}</td></tr>`).join("")}
      </tbody></table>
      <div class="foot">${esc(SeMIS.APP_NAME || "H:drive")} · ${esc(TITLE)} · 출력 ${esc(now)}${me() ? " · " + esc(me()) : ""}</div></body></html>`;
  }
  /* A4 세로 인쇄 면(273mm) 보다 길면 글자 · 그림을 함께 줄인다(65% 까지) — 한 장 원칙 */
  const PAGE_H = 273 * 96 / 25.4, PAGE_W = 190 * 96 / 25.4;
  function fitDoc(doc) {
    try {
      const h = doc.documentElement.scrollHeight;
      if (h > PAGE_H) doc.body.style.zoom = String(Math.max(0.65, Math.floor(PAGE_H / h * 1000) / 1000));
    } catch (e) { /* 재기 실패 = 원래 크기 */ }
  }
  async function printDoc(html) {
    let fr = null;
    try {
      const signed = window.SemisFileAuth && SemisFileAuth.signHtml ? await SemisFileAuth.signHtml(html) : html;
      fr = document.createElement("iframe");
      fr.style.cssText = `position:fixed;left:-10000px;top:0;width:${Math.round(PAGE_W)}px;height:${Math.round(PAGE_H)}px;border:0;visibility:hidden`;
      document.body.appendChild(fr);
      const doc = fr.contentWindow.document;
      doc.open(); doc.write(signed); doc.close();
      const imgs = Array.from(doc.images || []);
      await Promise.race([Promise.all(imgs.map(im => (im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; })))), new Promise(r => setTimeout(r, 4000))]);
      fitDoc(doc);
      setTimeout(() => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { /* 인쇄 대화상자를 못 여는 브라우저 */ } }, 120);
      setTimeout(() => { try { fr.remove(); } catch (e) { /* 이미 닫힘 */ } }, 120000);
    } catch (e) { toast("인쇄 대화상자를 열 수 없습니다.", true); if (fr) try { fr.remove(); } catch (x) { /* noop */ } }
  }

  /* ── AI 다듬기(아르고 Edge mode weekly) — 사실만 · 개조식 · 6하 요소, 결과는 확인 뒤 반영 ── */
  const AI_ERR = {
    auth: "로그인이 필요합니다.", forbidden: "안전보안파트 이상만 쓸 수 있습니다.", limit: "오늘 AI 사용량을 모두 썼습니다.", busy: "AI 사용량이 많습니다. 잠시 뒤 다시 시도해 주세요.",
    offline: "인터넷 연결을 확인해 주세요.", no_key: "AI 설정이 없습니다(시스템관리자).", ai_format: "AI 답을 읽지 못했습니다. 다시 시도해 주세요."
  };
  const aiErrText = (e) => AI_ERR[e && e.code] || "AI 답을 받지 못했습니다. 잠시 뒤 다시 시도해 주세요.";
  async function aiCall(items, merge, draft) {
    const A = window.SemisSync && SemisSync.auth;
    const tok = A && A.token ? A.token() : "", url = window.SemisSync && SemisSync.FN_ARGO;
    const fail = (c) => { const e = new Error(c); e.code = c; return e; };
    if (!tok) throw fail("auth");
    if (!url || typeof fetch === "undefined") throw fail("offline");
    let res, d = null;
    try { res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "x-semis-token": tok }, body: JSON.stringify(Object.assign({ mode: "weekly", items }, merge ? { merge: true } : draft ? { draft: true } : {})) }); }
    catch (e) { throw fail("offline"); }
    try { d = await res.json(); } catch (e) { d = null; }
    if (!res.ok || !d || d.ok !== true || !Array.isArray(d.items)) throw fail((d && d.error) || "http");
    return draft ? { items: d.items, drop: arrOf(d.drop) } : d.items;
  }
  /* 첨부 문서(공문 PDF 등)의 글 — 앞부분만 */
  async function docText(f) {
    const FA = window.SemisFileAuth, R = window.SemisDocRead;
    if (!R) return "";
    const src = FA && FA.resolve ? (await FA.resolve(f.url)) || f.url : f.url;
    const r = await fetch(src);
    if (!r || !r.ok) return "";
    const blob = await r.blob();
    const name = f.name && /\.[A-Za-z0-9]{2,5}$/.test(f.name) ? f.name : f.url.slice(f.url.lastIndexOf("/") + 1);
    let file;
    try { file = new File([blob], name, { type: blob.type }); } catch (e) { file = blob; file.name = name; }
    let t = "";
    if (R.kindOf(name) === "pdf") t = await R.pdfText(file);
    else { const x = await R.extract(file); t = x && x.text ? x.text : ""; }
    return clean(scrub(t)).slice(0, 3000);
  }
  /* 메모에 붙인 그림(공문 사진 · 화면 캡처 등) — 긴 변 1280px JPEG 로 줄여 AI 가 글을 읽게 한다. 못 만들면 뺀다 */
  async function aiImg(p) {
    if (typeof document === "undefined") return null;
    const cv = document.createElement("canvas");
    const g = cv.getContext && cv.getContext("2d");
    if (!g || !cv.toDataURL) return null;
    const FA = window.SemisFileAuth;
    const src = FA && FA.resolve ? (await FA.resolve(p.url)) || p.url : p.url;
    const r = await fetch(src);
    if (!r || !r.ok) return null;
    const u = URL.createObjectURL(await r.blob());
    let img;
    try { img = await loadImg(u); } finally { URL.revokeObjectURL(u); }
    const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
    if (!w0 || !h0) return null;
    const k = Math.min(1, 1280 / Math.max(w0, h0));
    cv.width = Math.max(1, Math.round(w0 * k)); cv.height = Math.max(1, Math.round(h0 * k));
    g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
    g.drawImage(img, 0, 0, cv.width, cv.height);
    const d = String(cv.toDataURL("image/jpeg", 0.8)).split(",")[1] || "";
    return d.length > 100 && d.length <= AI_IMG_MAX ? { media_type: "image/jpeg", data: d } : null;
  }
  const AI_IMG_MAX = 1400000, AI_IMG_N = 6;
  const SSI_RE = /\bSSI\b|민감\s*보안\s*정보|sensitive\s+security\s+information/i;   // 민감보안정보 문서는 AI 에 보내지 않는다
  async function aiPayload(it, c, budget) {
    /* 직접 넣은 항목은 이어진 일정, 합친 항목은 합친 일정 모두의 메모를 근거로. 메모는 끝까지 — 300자 묶음 12개(서버 한도)에 채워 보낸다 */
    const b = it.base || (it.link && it.link.base) || null, bs = [b].concat(arrOf(it.srcs).map(x => x.base)).filter((x, i, a) => x && a.indexOf(x) === i);
    const facts = b ? b.facts.filter(x => !/^□ \(메모\)/.test(x)).slice(0, 6) : [];
    if (it.base !== b) facts.unshift(...b.lines.slice(0, 3));
    const mls = memoCut(bs.map(x => scrub(x.memo || "")).join("\n")).split("\n").filter(Boolean);
    const heavy = mls.map((x, i) => ({ x, i, w: ptScore(x.replace(/^[^가-힣A-Za-z]+/, ""), c) }));
    let room = (12 - facts.length) * 280;
    const pickm = new Set(heavy.slice().sort((x, y) => y.w - x.w || x.i - y.i).filter(x => (room -= x.x.length + 3) > 0).map(x => x.i));
    heavy.filter(x => pickm.has(x.i)).forEach(({ x }) => { const i = facts.length - 1; if (i >= 0 && /^메모: /.test(facts[i]) && facts[i].length + x.length + 3 <= 300) facts[i] += " / " + x; else facts.push("메모: " + x); });
    const docs = [];
    for (const f of (b ? b.docs : []).filter(x => !SSI_RE.test(x.name || "") && !/docs-ssi\//.test(x.url || "")).slice(0, 2)) { try { const t = await docText(f); if (t && !SSI_RE.test(t)) docs.push({ name: docName(f.name), text: t }); } catch (e) { /* 못 읽은 첨부는 뺀다 */ } }
    /* 메모 그림만(안전점검 지적 · 개선 사진처럼 이름표가 붙은 현장 사진은 빼고) */
    const imgs = [];
    for (const p of (b ? b.pics : []).filter(x => x && !x.cap).slice(0, 2)) {
      if (budget && budget.n <= 0) break;
      try { const m = await aiImg(p); if (m) { imgs.push(m); if (budget) budget.n--; } } catch (e) { /* 못 읽은 그림은 뺀다 */ }
    }
    const out = { key: it.key, col: c === "prev" ? "전주 실시" : "금주 계획", sec: SECS.find(s => s.id === it.c).label, status: stLabel(it.st), title: clean(it.t),
      lines: detailLines(it.d).map(x => x.trim()).filter(Boolean).slice(0, 12), facts: facts.map(x => clean(scrub(x)).slice(0, 300)).filter(Boolean).slice(0, 12), docs };
    if (imgs.length) out.imgs = imgs;
    return out;
  }
  /* 답 정리 — 연락처는 지우고, 원래 (일시)·(기한)·(기간) 줄을 AI 가 뺐으면 맨 앞에 되살린다 */
  function aiClean(orig, ans) {
    if (!isObj(ans)) return null;
    let t = clean(scrub(ans.title)).replace(/\s*\((완료|진행|예정|결과|지연|보류|연기|취소)\)\s*$/, "").slice(0, 200);
    const ls = arrOf(ans.lines).map(x => clean(scrub(x))).filter(Boolean).slice(0, 8).map(x => x.slice(0, 300));
    if (!t && !ls.length) return null;
    const keep = detailLines(orig.d).map(x => x.trim()).filter(x => /^□ \((일시|기한|기간)\)/.test(x));
    keep.slice().reverse().forEach(k => { const lb = /^□ \((\S+?)\)/.exec(k)[1]; if (!ls.some(x => x.indexOf("(" + lb + ")") >= 0)) ls.unshift(k); });
    return { t: t || clean(orig.t), d: ls.join("\n") };
  }
  async function polishItems(list) {
    const payload = [];
    const budget = { n: AI_IMG_N };
    for (const x of list) payload.push(await aiPayload(x.it, x.c, budget));
    const ans = await aiCall(payload);
    return list.map((x, i) => {
      const a = ans.find(y => y && y.key === x.it.key) || ans[i];
      return Object.assign({}, x, { next: aiClean(x.it, a) });
    }).filter(x => x.next && (x.next.t !== clean(x.it.t) || x.next.d !== x.it.d));
  }
  let aiBusy = false;
  /* ── AI 보고서 작성 — 두 칸의 후보(실린 항목 + 자리가 모자라 빠진 항목)를 한 번에 보내 보고할 것을 고르고, 같은 건은 합치고, 본부장 보고 문장으로 쓴다.
     결과는 미리 보고 고른 것만 반영(되돌리기). 근태 · 개인 메모 · 직접 뺀 항목은 보내지 않는다 ── */
  const DRAFT_MAX = 26, DRAFT_OUT = 7;
  /* AI 가 빼자고 해도 빼지 않는 항목 — 꼭 넣은 것 · 직접 쓴 것 · 지난 보고에서 계획한 것 */
  const draftKeep = (it) => it.sel === 1 || !it.auto || !!it.plan;
  function draftList(rep) {
    const out = [];
    COLS.forEach(cc => {
      const v = rep[cc.id];
      v.secs.forEach(s => s.items.forEach(it => out.push({ c: cc.id, it, inc: true })));
      v.out.filter(it => it.auto && it.pool && it.score >= MIN_SCORE).sort(rankSort).slice(0, DRAFT_OUT).forEach(it => out.push({ c: cc.id, it, inc: false }));
    });
    return out.slice(0, DRAFT_MAX).map((x, i) => Object.assign(x, { id: (x.c === "prev" ? "p" : "c") + (i + 1) }));
  }
  /* AI 답 → 바꿀 일(rows) — 항목마다 { x, next, merge[], add } · 뺄 항목 { x, drop 사유 }. 모르는 key · 다른 칸 · 두 번 쓴 항목은 버린다 */
  function draftRows(list, ans) {
    const by = new Map(list.map(x => [x.id, x])), used = new Set();
    let rows = [];
    arrOf(ans.items).forEach(a => {
      const x = isObj(a) ? by.get(String(a.key)) : null;
      if (!x || used.has(x.id)) return;
      used.add(x.id);
      const merge = arrOf(a.merge).map(k => by.get(String(k))).filter(y => y && y !== x && y.c === x.c && !used.has(y.id));
      merge.forEach(y => used.add(y.id));
      const next = aiClean(x.it, a);
      if (!next) return;
      if (next.t === clean(x.it.t) && next.d === x.it.d && x.inc && !merge.length) return;
      rows.push({ x, next, merge, add: !x.inc });
    });
    arrOf(ans.drop).forEach(a => {
      const x = isObj(a) ? by.get(String(a.key)) : null;
      if (!x || used.has(x.id) || !x.inc || draftKeep(x.it)) return;
      used.add(x.id);
      rows.push({ x, drop: clean(scrub(a.why)).slice(0, 40) || "보고 중요도 낮음" });
    });
    /* 새로 넣기는 그 칸에 자리(MAX_ITEMS)가 남는 만큼만 */
    COLS.forEach(cc => {
      let n = list.filter(x => x.c === cc.id && x.inc).length - rows.reduce((t, r) => t + (r.x.c !== cc.id ? 0 : (r.drop ? 1 : 0) + arrOf(r.merge).filter(y => y.inc).length - (r.add && arrOf(r.merge).some(y => y.inc) ? 1 : 0)), 0);
      rows = rows.filter(r => { if (r.x.c !== cc.id || !r.add || r.merge.some(y => y.inc)) return true; n++; return n <= MAX_ITEMS; });
    });
    return rows.sort((a, b) => (a.x.c === b.x.c ? 0 : a.x.c === "prev" ? -1 : 1) || (a.drop ? 1 : 0) - (b.drop ? 1 : 0));
  }
  function draftApply(w, rows) {
    rows.forEach(r => {
      if (r.drop) { setItem(w, r.x.c, r.x.it.key, { sel: -1 }); return; }
      const p = { t: r.next.t, d: r.next.d };
      if (r.add) p.sel = 1;
      if (r.merge.length) p.src = arrOf(r.x.it.src).concat(r.merge.map(y => y.it.key));
      setItem(w, r.x.c, r.x.it.key, p);
      r.merge.forEach(y => setItem(w, y.c, y.it.key, { sel: -1 }));
      if (r.merge.length) joinItems(w, [r.x.it].concat(r.merge.map(y => y.it)));
    });
  }
  async function draftAll() {
    if (!canW(wk) || aiBusy) return;
    const w = wk, list = draftList(report(w));
    if (!list.length) { toast("보고할 항목이 없습니다."); return; }
    aiBusy = true;
    toast("AI가 보고서를 작성하는 중입니다…");
    let rows;
    try {
      const items = [], budget = { n: 3 };
      for (const x of list) {
        /* 첨부 · 그림은 보고서에 실린 항목만 읽는다 */
        const it = x.inc ? x.it : Object.assign({}, x.it, { base: Object.assign({}, x.it.base, { docs: [], pics: [] }) });
        const p = await aiPayload(it, x.c, budget);
        p.key = x.id; p.in = x.inc; if (draftKeep(x.it)) p.keep = true;
        p.docs = p.docs.map(z => ({ name: z.name, text: z.text.slice(0, 1500) }));
        items.push(p);
      }
      rows = draftRows(list, await aiCall(items, false, true));
    } catch (e) { aiBusy = false; toast(aiErrText(e), true); return; }
    aiBusy = false;
    if (!rows.length) { toast("바꿀 내용이 없습니다."); return; }
    draftPreview(w, rows);
  }
  function draftPreview(w, rows) {
    const ln = (d) => detailLines(d).map(l => `<span>${esc(l.trim())}</span>`).join("");
    const one = (r, i) => {
      const sec = SECS.find(s => s.id === r.x.it.c).label, tag = r.drop ? "빼기" : r.merge.length ? (r.merge.length + 1) + "건 합침" : r.add ? "새로 넣기" : "문장";
      return `<label class="wk-ai-it"><input type="checkbox" data-wai="${i}" checked><span class="wk-ai-c"><span class="wk-ai-h">${esc(sec)} · ${esc(tag)}</span>`
        + (r.drop ? `<span class="wk-ai-n wk-ai-x"><b>${esc(clean(r.x.it.t))}</b><span>${esc(r.drop)}</span></span>`
          : `<span class="wk-ai-b"><span class="wk-ai-o"><b>${esc(clean(r.x.it.t))}</b>${ln(r.x.it.d)}${r.merge.map(y => `<b>+ ${esc(clean(y.it.t))}</b>`).join("")}</span><span class="wk-ai-n"><b>${esc(r.next.t)}</b>${ln(r.next.d)}</span></span>`)
        + "</span></label>";
    };
    openModal(`<h3>AI 보고서 작성 — ${esc(mdwDot(dueOf(w)))} 보고</h3>
      <div class="wk-ai">${COLS.map(cc => { const h = rows.map((r, i) => (r.x.c === cc.id ? one(r, i) : "")).join(""); return h ? `<div class="wk-mg-h">${esc(cc.label)}</div>` + h : ""; }).join("")}</div>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="cancel">취소</button><button type="button" class="btn btn-primary" data-act="ok">고른 내용 반영</button></div>`, { sticky: true, wide: true });
    const box = $("#modal-box"), okb = $("[data-act=ok]", box);
    const pick = () => $$("[data-wai]", box).filter(x => x.checked).map(x => rows[Number(x.dataset.wai)]);
    $$("[data-wai]", box).forEach(x => { x.onchange = () => { okb.disabled = !pick().length; }; });
    $("[data-act=cancel]", box).onclick = closeModal;
    okb.onclick = () => {
      const p = pick();
      closeModal();
      if (!p.length || locked(w)) return;
      const before = clone(recOf(w));
      draftApply(w, p);
      toast(p.length + "건을 반영했습니다.", false, { label: "되돌리기", run: () => { if (!isObj(D()[KEY])) D()[KEY] = {}; if (before) D()[KEY][w] = before; else Reflect.deleteProperty(D()[KEY], w); SeMIS.save(); SeMIS.renderView(); } });
      SeMIS.renderView();
    };
  }
  /* 항목 하나만(제목 줄의 AI 단추) — 같은 미리 보기 · 되돌리기 */
  async function polishOne(c, key) {
    if (!canW(wk) || aiBusy) return;
    const rep = report(wk), it = findItem(rep[c], key);
    if (!it) return;
    await polishRun([{ c, it }]);
  }
  /* ── 항목 합치기 — 같은 칸에서 2건 이상 골라 한 항목으로. AI가 제목 · 세부 줄을 자연스럽게 하나로 묶고(본부장 보고 말투),
     AI를 쓸 수 없으면 규칙으로 이어 붙인다(일시 · 기한은 한 줄에 모음). 합친 항목은 직접 넣은 항목, 원래 항목은 보고서에서 뺀다(되돌리기) ── */
  const MERGE_MAX = 6;
  function mergeForm() {
    if (!canW(wk) || aiBusy) return;
    const rep = report(wk);
    const groups = COLS.map(cc => ({ c: cc.id, label: cc.short, items: [].concat(...rep[cc.id].secs.map(s => s.items)) })).filter(g => g.items.length);
    if (!groups.some(g => g.items.length >= 2)) { toast("한 칸에 보고서 항목이 2건 이상 있어야 합칠 수 있습니다."); return; }
    openModal(`<h3>항목 합치기</h3>
      <div class="wk-mg">${groups.map(g => `<div class="wk-mg-col"><div class="wk-mg-h">${esc(g.label)}</div>${g.items.map(it => `<label class="wk-mg-it"><input type="checkbox" data-wmg="${esc(g.c + "|" + it.key)}"><span class="wk-mg-sec">${esc(SECS.find(x => x.id === it.c).label)}</span><span class="wk-mg-t">${esc(clean(it.t))}</span></label>`).join("")}</div>`).join("")}</div>
      <p class="cell-sub wk-mg-note">같은 칸에서 ${MERGE_MAX}건까지 고릅니다. 합친 항목을 보고서에 넣고 원래 항목은 뺍니다.</p>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="cancel">취소</button><button type="button" class="btn btn-primary" data-act="ok" disabled>합치기</button></div>`, { sticky: true });
    const box = $("#modal-box"), okb = $("[data-act=ok]", box);
    const picked = () => $$("[data-wmg]", box).filter(x => x.checked).map(x => x.dataset.wmg);
    const colOf = (k) => k.slice(0, k.indexOf("|"));
    const sync = () => {
      const p = picked(), c = p.length ? colOf(p[0]) : "";
      $$("[data-wmg]", box).forEach(x => { x.disabled = !x.checked && ((!!c && colOf(x.dataset.wmg) !== c) || p.length >= MERGE_MAX); });
      okb.disabled = p.length < 2;
      okb.textContent = p.length >= 2 ? p.length + "건 합치기" : "합치기";
    };
    $$("[data-wmg]", box).forEach(x => { x.onchange = sync; });
    $("[data-act=cancel]", box).onclick = closeModal;
    okb.onclick = () => {
      const p = picked();
      if (p.length < 2) return;
      closeModal();
      mergeRun(colOf(p[0]), p.map(k => k.slice(k.indexOf("|") + 1)));
    };
  }
  /* 규칙으로 합치기 — 제목은 이어 쓰고(길면 '외 n건'), 같은 이름표 줄(일시 · 기한 · 장소 …)은 값을 한 줄에 모으고, 나머지 줄은 겹치지 않게 차례로 */
  function mergeRule(its) {
    const ts = its.map(x => clean(x.t));
    const t = ts.join(" · ").length <= 40 ? ts.join(" · ") : ts[0] + " 외 " + (ts.length - 1) + "건";
    const out = [], lab = {}, seen = new Set();
    its.forEach(it => detailLines(it.d).map(x => x.trim()).filter(Boolean).forEach(l => {
      const m = /^□ \(([^)]+)\)\s*[:：]\s*(.+)$/.exec(l);
      if (m && m[1] !== "주요 내용") {
        if (lab[m[1]] == null) { lab[m[1]] = out.length; out.push({ lb: m[1], vs: [m[2]] }); }
        else if (out[lab[m[1]]].vs.indexOf(m[2]) < 0) out[lab[m[1]]].vs.push(m[2]);
        return;
      }
      const q = squash(l);
      if (seen.has(q)) return;
      seen.add(q); out.push({ x: l });
    }));
    return { t, d: out.map(o => (o.lb ? "□ (" + o.lb + "): " + o.vs.join(" · ") : o.x)).join("\n") };
  }
  async function mergeRun(c, keys) {
    const w = wk, v = report(w)[c];
    const its = keys.map(k => findItem(v, k)).filter(Boolean);
    if (its.length < 2 || aiBusy) return;
    aiBusy = true;
    toast("AI가 " + its.length + "개 항목을 하나로 합치는 중입니다…");
    let next = null, why = "";
    try {
      const payload = [], budget = { n: 0 };
      for (const it of its) payload.push(await aiPayload(it, c, budget));
      const ans = await aiCall(payload, true);
      /* 답이 여러 건이면 합치기를 모르는 서버(옛 판) — 규칙으로 */
      const a = ans.length === 1 ? ans[0] : null;
      if (isObj(a)) {
        const t = clean(scrub(a.title)).replace(/\s*\((완료|진행|예정|결과|지연|보류|연기|취소)\)\s*$/, "").slice(0, 200);
        const ls = arrOf(a.lines).map(x => clean(scrub(x))).filter(Boolean).slice(0, 8).map(x => x.slice(0, 300));
        if (t && ls.length) next = { t, d: ls.join("\n") };
      }
      if (!next) why = "AI 답을 읽지 못했습니다.";
    } catch (e) { why = aiErrText(e); }
    aiBusy = false;
    mergePreview(w, c, its, next || mergeRule(its), next ? "" : why);
  }
  function mergePreview(w, c, its, nx, why) {
    const sts = Array.from(new Set(its.map(x => x.st || "")));
    openModal(`<h3>항목 합치기 — ${its.length}건</h3>
      <div class="wk-form">
      <div class="wk-mg-src"><b>합칠 항목</b>${its.map(x => `<span>${esc(clean(x.t))}</span>`).join("")}</div>
      ${why ? `<p class="wk-mg-why" role="status">${icon("info", 14)}<span>${esc(why)} 규칙으로 이어 붙였습니다 — 고친 뒤 반영해 주세요.</span></p>` : ""}
      <div class="form-row"><label>분류</label>${segHTML("cls", SECS.map(x => [x.id, x.label]), its[0].c)}</div>
      <div class="form-row"><label for="wk-mt">제목</label><input id="wk-mt" maxlength="200" autocomplete="off" value="${esc(nx.t)}"></div>
      <div class="form-row"><label for="wk-md">세부 내용</label><textarea id="wk-md" rows="8" maxlength="3000">${esc(nx.d)}</textarea></div>
      </div>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="cancel">취소</button><button type="button" class="btn btn-primary" data-act="ok">합쳐서 넣기</button></div>`, { sticky: true });
    const box = $("#modal-box");
    wireSeg(box, "cls", () => {});
    $("[data-act=cancel]", box).onclick = closeModal;
    $("[data-act=ok]", box).onclick = () => {
      const t = clean($("#wk-mt").value);
      if (!t) { toast("제목을 적어 주세요.", true); $("#wk-mt").focus(); return; }
      if (locked(w)) { closeModal(); return; }
      const all = isObj(D()[KEY]) ? D()[KEY] : null, before = all && isObj(all[w]) ? clone(all[w]) : null;
      const id = addItem(w, c, { c: segVal(box, "cls") || its[0].c, t, d: $("#wk-md").value.replace(/\s+$/, ""), s: sts.length === 1 && sts[0] ? sts[0] : undefined, src: its.map(x => x.key) });
      if (!id) { closeModal(); return; }
      its.forEach(it => setItem(w, c, it.key, { sel: -1 }));
      joinItems(w, its);
      closeModal();
      toast("합쳤습니다 — 원래 항목은 보고서에서 뺐습니다.", false, { label: "되돌리기", run: () => { const a = D()[KEY]; if (before) a[w] = before; else Reflect.deleteProperty(a, w); SeMIS.save(); SeMIS.renderView(); } });
      SeMIS.renderView();
    };
    setTimeout(() => { const i = $("#wk-mt"); if (i) i.focus(); }, 30);
  }
  async function polishRun(list) {
    aiBusy = true;
    toast(list.length > 1 ? "AI가 " + list.length + "개 항목을 다듬는 중입니다…" : "AI가 '" + clean(list[0].it.t).slice(0, 20) + "' 항목을 다듬는 중입니다…");
    let out;
    try { out = await polishItems(list); } catch (e) { aiBusy = false; toast(aiErrText(e), true); return; }
    aiBusy = false;
    if (!out.length) { toast("바꿀 문장이 없습니다."); return; }
    const w = wk;
    openModal(`<h3>AI 다듬기 — ${out.length > 1 ? out.length + "개 항목" : esc(clean(out[0].it.t).slice(0, 30))}</h3>
      <div class="wk-ai">${out.map((x, i) => `<label class="wk-ai-it"><input type="checkbox" data-wai="${i}" checked>
        <span class="wk-ai-c"><span class="wk-ai-h">${esc(COLS.find(c => c.id === x.c).short)} · ${esc(SECS.find(s => s.id === x.it.c).label)}</span>
        <span class="wk-ai-b"><span class="wk-ai-o"><b>${esc(clean(x.it.t))}</b>${detailLines(x.it.d).map(l => `<span>${esc(l.trim())}</span>`).join("")}</span>
        <span class="wk-ai-n"><b>${esc(x.next.t)}</b>${detailLines(x.next.d).map(l => `<span>${esc(l.trim())}</span>`).join("")}</span></span></span></label>`).join("")}</div>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="cancel">취소</button><button type="button" class="btn btn-primary" data-act="ok">고른 항목 반영</button></div>`, { sticky: true });
    const box = $("#modal-box");
    $("[data-act=cancel]", box).onclick = closeModal;
    $("[data-act=ok]", box).onclick = () => {
      const pick = $$("[data-wai]", box).filter(x => x.checked).map(x => out[Number(x.dataset.wai)]);
      closeModal();
      if (!pick.length) return;
      const before = clone(recOf(w));
      pick.forEach(x => setItem(w, x.c, x.it.key, { t: x.next.t, d: x.next.d }));
      toast(pick.length + "개 항목을 반영했습니다.", false, { label: "되돌리기", run: () => {
        if (!isObj(D()[KEY])) D()[KEY] = {};
        if (before) D()[KEY][w] = before; else delete D()[KEY][w];
        SeMIS.save(); SeMIS.renderView();
      } });
      SeMIS.renderView();
    };
  }

  /* ── 화면 ── */
  let wk = "";          // 보고 주(금주 일요일) — 기본은 지금 쓰는 보고(이번 주가 전주)
  let mcol = "prev";    // 좁은 화면에서 보는 칸
  let scr = "rep";      // rep 보고서 · shelf 자료실(보고 목록 · 보관한 엑셀)
  const shelfS = { q: "", page: 1 };
  const SHELF_SIZE = 20;
  const ensureWk = () => { if (!isISO(wk) || dowOf(wk) !== 0) wk = nowWeek(); return wk; };
  const mdwDot = (iso) => Number(iso.slice(5, 7)) + ". " + Number(iso.slice(8, 10)) + ".(" + WD[dowOf(iso)] + ")";
  const STAGE_LB = { draft: "작성 중", fix: "다시 열림", done: "보고 끝" };
  /* 줄 수 · 글자 수가 많거나, AI 만 읽을 수 있는 첨부(공문 · 메모 그림)가 있는 항목 */
  const LONG_ROWS = 9, LONG_CHARS = 300;
  function aiNeed(it) {
    const rows = detailLines(it.d).reduce((n, l) => n + (l ? wrap(l).length : 0), 0);
    if (rows >= LONG_ROWS || String(it.d || "").length >= LONG_CHARS) return "long";
    const b = it.base;
    if (b && (b.docs.length || b.pics.some(p => p && !p.cap)) && !b.sum.some(x => /^공문:/.test(x))) return "att";
    return "";
  }
  /* + 넣기 · − 빼기 — 본문(넣은 항목)과 '보고서에 넣지 않은 항목' 표 공통. off = 넣지 않은 항목 표.
     누르면 달라지는 단추만 보인다: 아직 정하지 않은 자동 선별 항목(it.pool)은 + · − 둘 다, 이미 정해진 항목은 반대쪽 하나만 —
     본문의 꼭 넣은 · 직접 넣은 · 지난 보고 계획 · 이어지는 항목은 − 만, 표의 직접 뺀 · 근태 · 금주로 이어진 항목은 + 만.
     꼭 넣기 · 빼기를 자동 선별로 되돌리기 = 항목을 눌러 고치기 창 */
  const incCan = (it, off) => (off ? { p: true, m: !!it.pool } : { p: !!it.pool, m: true });
  function incBtns(c, it, off) {
    const k = esc(c + "|" + it.key), can = incCan(it, off);
    const b = (a, t, ic) => `<button type="button" class="wk-ib wk-ib-${a}" data-wkact="${a}" data-wkk="${k}" aria-label="${esc(t)}" data-hint="${esc(t)}">${icon(ic, 13)}</button>`;
    return `<span class="wk-inc">${!off && it.sel === 1 ? pinHTML() : ""}${can.p ? b("p", off ? "보고서에 넣기" : "꼭 넣기", "plus") : ""}${can.m ? b("m", off ? "빼 두기 — 자동으로 넣지 않음" : "보고서에서 빼기", "minus") : ""}</span>`;
  }
  const pinHTML = () => `<span class="wk-pin" data-hint="꼭 넣은 항목">${icon("pin", 13)}<span class="sr-only">꼭 넣음</span></span>`;
  /* +/− 누름 — 바꾼 뒤 되돌리기(보고서 기록 통째로) */
  function incAct(btn) {
    if (!canW(wk)) return;
    const k = btn.dataset.wkk, i = k.indexOf("|"), c = k.slice(0, i), key = k.slice(i + 1), off = !!btn.closest("#wk-off");
    const w = wk, it = findItem(report(w)[c], key), act = btn.dataset.wkact;
    if (!it || !incCan(it, off)[act]) return;
    const all = isObj(D()[KEY]) ? D()[KEY] : null, before = all && isObj(all[w]) ? clone(all[w]) : null;
    if (!setItem(w, c, key, { sel: act === "m" ? -1 : it.auto ? 1 : 0 })) return;
    const msg = act === "p" ? (off ? "보고서에 넣었습니다." : "꼭 넣기로 정했습니다.") : off ? "빼 두었습니다." : "보고서에서 뺐습니다.";
    toast(msg, false, { label: "되돌리기", run: () => { const a = D()[KEY]; if (before) a[w] = before; else Reflect.deleteProperty(a, w); SeMIS.save(); SeMIS.renderView(); } });
    SeMIS.renderView();
  }
  /* 고친 글 뒤에 일정이 바뀐 항목 — 그때만 보이는 줄(화면에서만, 인쇄 · 엑셀에는 없음) */
  const reHint = (it) => "'" + clean(it.link ? it.link.base.t0 : it.auto ? it.base.t0 : it.t) + "' 일정의 지금 내용으로 바꿉니다 — 고친 글은 되살릴 수 있습니다";
  const staleHTML = (it, c) => `<div class="wk-re"><span class="wk-re-t">일정 내용이 바뀌었습니다</span><button type="button" class="wk-reb" data-wkre="${esc(c + "|" + it.key)}" data-hint="${esc(reHint(it))}">${icon("refresh", 13)}<span>다시 불러오기</span></button></div>`;
  /* 다시 불러오기 · 고친 글 되살리기 · 그대로 두기 — 바꾼 뒤 되돌리기(보고서 기록 통째로) */
  function reAct(c, key, how) {
    if (!canW(wk)) return;
    const w = wk, all = isObj(D()[KEY]) ? D()[KEY] : null, before = all && isObj(all[w]) ? clone(all[w]) : null;
    const ok = how === "back" ? backItem(w, c, key) : how === "keep" ? keepItem(w, c, key) : reloadItem(w, c, key);
    if (!ok) { toast("이어진 일정을 찾지 못했습니다.", true); return; }
    toast(how === "back" ? "고친 글로 되살렸습니다." : how === "keep" ? "고친 글을 그대로 둡니다." : "지금 일정 내용으로 바꿨습니다.", false, { label: "되돌리기", run: () => { const a = D()[KEY]; if (before) a[w] = before; else Reflect.deleteProperty(a, w); SeMIS.save(); SeMIS.renderView(); } });
    SeMIS.renderView();
  }
  function itemHTML(it, i, c, canW) {
    const attrs = canW ? ` role="button" tabindex="0" data-wki="${esc(c + "|" + it.key)}"` : ` data-wki="${esc(c + "|" + it.key)}"`;
    /* 고칠 수 있으면 모든 항목(왼쪽 · 오른쪽 칸 같게), 길거나 AI 만 읽을 첨부가 있으면 강조 */
    const need = canW ? aiNeed(it) : "";
    const ai = canW ? `<button type="button" class="wk-aiq${need ? " wk-aiq-l" : ""}" data-wkai="${esc(c + "|" + it.key)}" data-hint="${need === "long" ? "내용이 깁니다 — 이 항목만 AI로 핵심만 줄이기" : need === "att" ? "첨부 공문 · 그림을 AI가 읽고 요약하기" : "이 항목만 AI로 다듬기"}" aria-label="이 항목만 AI로 다듬기">AI</button>` : "";
    /* 꼭 넣은 표시 · 넣기 · 빼기 = 제목 오른쪽 (열람만이면 꼭 넣은 표시만) */
    const pin = canW ? incBtns(c, it, false) : it.sel === 1 ? pinHTML() : "";
    const mm = it.auto ? arrOf(it.base.mem) : [];
    const src = it.auto ? `<span class="wk-src" data-hint="${esc(mm.length > 1 ? "일정 " + mm.length + "건을 묶은 항목 · " + mm.slice(0, 3).map(m => m.t).join(", ") + (mm.length > 3 ? " 외 " + (mm.length - 3) + "건" : "") : (it.ed ? "가져와 고친 항목 · " : "가져온 항목 · ") + (it.base.when || ""))}">${icon(mm.length > 1 ? "merge" : it.base.src === "task" ? "check" : "calendar", 14)}</span>` : "";
    return `<div class="wk-it${canW ? " can" : ""}"${attrs}><div class="wk-t"><span class="wk-n">${i + 1}.</span><span class="wk-tt">${esc(clean(it.t))}${stSpan(it, "wk-")}</span>${ai}${pin}${src}</div>`
      + (canW && it.stale ? staleHTML(it, c) : "")
      + detailLines(it.d).map(l => (l ? `<div class="wk-ln wk-${indCls(l)}">${esc(l.trim())}</div>` : '<div class="wk-ln wk-gap"></div>')).join("") + figsHTML(it, "wk-", false) + "</div>";
  }
  function secCellHTML(v, sid, canW) {
    const sec = v.secs.find(s => s.id === sid);
    return `<div class="wk-sh">[${esc(sec.label)}]</div>`
      + (sec.items.length ? sec.items.map((it, i) => itemHTML(it, i, v.c, canW)).join("") : '<div class="wk-none">- 해당 없음</div>');
  }
  function sheetHTML(rep, canW) {
    const hd = (v) => `<div class="wk-c wk-hc" data-col="${v.c}"><span>${esc(hdrText(wk, v.c))}</span>${v.inh ? `<span class="wk-inh" data-hint="지난 보고의 금주 계획을 이어받았습니다 — 고치면 이 칸에 저장됩니다">지난 보고 계획</span>` : ""}</div>`;
    return `<section class="card wk-card" id="wk-sheet" data-mcol="${mcol}">
      <div class="wk-mseg seg" role="group" aria-label="보는 칸">${COLS.map(c => `<button type="button" class="seg-btn" data-wkm="${c.id}" aria-pressed="${c.id === mcol}">${esc(c.short)}</button>`).join("")}</div>
      <div class="wk-sheet">
        <div class="wk-row wk-hdr">${hd(rep.prev)}${hd(rep.cur)}</div>
        <div class="wk-row wk-part"><div class="wk-c">${esc(PART)}</div></div>
        ${rep.secIds.map(sid => `<div class="wk-row wk-body" data-sec="${sid}"><div class="wk-c" data-col="prev">${secCellHTML(rep.prev, sid, canW)}</div><div class="wk-c" data-col="cur">${secCellHTML(rep.cur, sid, canW)}</div></div>`).join("")}
      </div></section>`;
  }
  /* 보고서에 넣지 않은 항목 — 분야(색) · 사유로 묶어 정렬, 검색 · 분야 · 사유 거르기(화면에서 바로, 다시 그려도 유지) */
  const OFF_CAT = [{ id: "saf", label: "안전", tone: "green" }, { id: "sec", label: "보안", tone: "blue" }, { id: "etc", label: "기타", tone: "gray" }, { id: "off", label: "보고 제외", tone: "amber" }];
  const OFF_WHY = [{ id: "late", label: "마감 후 등록", re: /마감 후/ }, { id: "max", label: "칸 수 초과", re: /칸마다|계획 외/ }, { id: "page", label: "1장 분량", re: /1장/ }, { id: "low", label: "중요도 낮음", re: /중요도/ },
    { id: "carry", label: "금주로 이어짐", re: /이어짐/ }, { id: "man", label: "직접 뺌", re: /직접/ }, { id: "leave", label: "근태 · 개인 · 메모", re: /근태|개인|메모/ }, { id: "etc", label: "그 밖", re: /./ }];
  const offF = { q: "", cat: "", why: "" };
  const offCat = (it) => (it.auto && it.base && it.base.c0 === "off" ? "off" : okSec(it.c) ? it.c : "etc");
  const offWhy = (it) => (OFF_WHY.find(w => w.re.test(String(it.out || ""))) || OFF_WHY[OFF_WHY.length - 1]).id;
  function offRows(rep) {
    const rows = [];
    COLS.forEach((c, ci) => rep[c.id].out.forEach(it => rows.push({ c, ci, it, cat: offCat(it), why: offWhy(it) })));
    const wi = (id) => OFF_WHY.findIndex(w => w.id === id), cix = (id) => OFF_CAT.findIndex(x => x.id === id);
    return rows.sort((a, b) => wi(a.why) - wi(b.why) || cix(a.cat) - cix(b.cat) || a.ci - b.ci
      || String(a.it.base ? a.it.base.first : "~").localeCompare(String(b.it.base ? b.it.base.first : "~")));
  }
  /* 보고 제외(근태 · 개인 · 메모)는 '보고 제외' · 그 사유를 고르거나 검색할 때만 보인다 */
  const offHit = (r) => (offF.cat ? r.cat === offF.cat : r.cat !== "off" || !!offF.q || offF.why === "leave") && (!offF.why || r.why === offF.why)
    && (!offF.q || (clean(r.it.t) + " " + (r.it.base ? r.it.base.when : "") + " " + (r.it.out || "") + " " + r.c.short).toLowerCase().indexOf(offF.q.toLowerCase()) >= 0);
  const offCnt = (n, base) => (n === base && !offF.cat && !offF.why && !offF.q ? base + "건" : n + " / " + base + "건");
  function outHTML(rep, canW) {
    const rows = offRows(rep);
    if (!rows.length) return "";
    const cnt = (k, v) => rows.filter(r => r[k] === v).length;
    const cats = OFF_CAT.filter(x => cnt("cat", x.id)), whys = OFF_WHY.filter(x => cnt("why", x.id));
    if (offF.cat && !cats.some(x => x.id === offF.cat)) offF.cat = "";
    if (offF.why && !whys.some(x => x.id === offF.why)) offF.why = "";
    const chip = (k, id, label, n, tone) => `<button type="button" class="sx-type${offF[k] === id ? " on" : ""}${tone ? " wk-oc-" + tone : ""}" data-wkof="${k}|${id}" aria-pressed="${offF[k] === id}">${tone ? '<i class="wk-odot" aria-hidden="true"></i>' : ""}<span>${esc(label)}</span><b class="mono">${n}</b></button>`;
    const shown = rows.filter(offHit).length, base = rows.filter(r => r.cat !== "off").length;
    return `<section class="card" id="wk-off"><h2 class="card-title"><span class="ct-t">보고서에 넣지 않은 항목</span><span class="dc-meta" id="wk-ocnt">${offCnt(shown, base)}</span></h2>
      <div class="wk-otools">${ui.search("wk-oq", "항목 · 일시 · 사유 검색", offF.q)}
        <div class="sx-types" role="group" aria-label="분야"><span class="wk-ofl">분야</span>${chip("cat", "", "전체", base)}${cats.map(x => chip("cat", x.id, x.label, cnt("cat", x.id), x.tone)).join("")}</div>
        <div class="sx-types" role="group" aria-label="사유"><span class="wk-ofl">사유</span>${chip("why", "", "전체", base)}${whys.map(x => chip("why", x.id, x.label, cnt("why", x.id))).join("")}</div></div>
      <div class="table-wrap"><table class="tbl wk-otbl"><thead><tr><th>분야</th><th>칸</th><th>일시</th><th>항목</th><th>사유</th></tr></thead><tbody>
      ${rows.map(r => { const ct = OFF_CAT.find(x => x.id === r.cat), it = r.it;
        return `<tr data-wki="${esc(r.c.id + "|" + it.key)}" data-wkcat="${r.cat}" data-wkwhy="${r.why}" class="wk-or wk-oc-${ct.tone}${canW ? " wk-orow" : ""}"${offHit(r) ? "" : " hidden"}><td><span class="wk-ocat">${esc(ct.label)}</span></td><td>${esc(r.c.short)}</td><td>${esc(it.base ? it.base.when : "")}</td><td data-role="title">${canW ? `<span class="wk-otl"><span>${esc(clean(it.t))}</span>${incBtns(r.c.id, it, true)}</span>` : esc(clean(it.t))}</td><td><span class="wk-owhy">${esc(it.out || "")}</span></td></tr>`; }).join("")}
      </tbody></table><p class="wk-onone cell-sub"${shown ? " hidden" : ""}>조건에 맞는 항목이 없습니다.</p></div></section>`;
  }
  function wireOff(root, rep) {
    const sec = $("#wk-off", root);
    if (!sec) return;
    const rows = offRows(rep);
    const apply = () => {
      const trs = $$("tbody tr", sec);
      let n = 0;
      trs.forEach((tr, i) => { const hit = rows[i] && offHit(rows[i]); tr.hidden = !hit; if (hit) n++; });
      $("#wk-ocnt", sec).textContent = offCnt(n, rows.filter(r => r.cat !== "off").length);
      $(".wk-onone", sec).hidden = n > 0;
      $$("[data-wkof]", sec).forEach(b => { const [k, id] = b.dataset.wkof.split("|"); const on = offF[k] === id; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
    };
    const qi = $("#wk-oq", sec);
    qi.oninput = () => { offF.q = qi.value.trim(); apply(); };
    $$("[data-wkof]", sec).forEach(b => b.onclick = () => { const [k, id] = b.dataset.wkof.split("|"); offF[k] = offF[k] === id ? "" : id; apply(); });
  }
  function barHTML(rep, canE) {
    const nw = nowWeek(), r = recOf(wk), st = rep ? rep.stage : stageOf(wk), today = todayISO();
    /* 지금 쓰는 보고를 볼 때 — 아직 보고 전인 지난 보고(보고일이 안 지남)로 가는 길 */
    const pw = addDays(nw, -7), wait = scr === "rep" && wk === nw && !locked(pw) && today <= dueOf(pw);
    const stg = st === "done" ? `<span class="wk-stg wk-stg-done" data-hint="보고가 끝나 잠긴 보고서 — 내용은 바뀌지 않고 엑셀은 자료실에 보관됩니다">${icon("lock", 13)}<span>보고 끝${r && r.done ? " · " + stamp(r.done).slice(0, 5) + " 마감" : ""}</span></span>`
      : st === "fix" ? `<span class="wk-stg wk-stg-fix" data-hint="보고일이 지난 뒤 다시 연 보고 — 자료는 마감 때 그대로이고 문구를 고칠 수 있습니다. 마감 후 등록한 일정은 '보고서에 넣지 않은 항목'에서 넣습니다">${icon("edit", 13)}<span>다시 열림</span></span>`
      : `<span class="wk-stg" data-hint="마감 전까지 일정 · 메모가 자동으로 반영됩니다. 직접 고친 항목은 그대로 두고, 일정이 바뀌면 '다시 불러오기'가 나옵니다">작성 중</span>`;
    const seg = `<div class="seg wk-scr" role="group" aria-label="보기">${[["rep", "보고서"], ["shelf", "자료실"]].map(([k, lb]) => `<button type="button" class="seg-btn" data-wkscr="${k}" aria-pressed="${k === scr}">${lb}</button>`).join("")}</div>`;
    if (scr === "shelf") return `<div class="wk-bar">${seg}</div>`;
    return `<div class="wk-bar">${seg}
      <div class="wk-nav" role="group" aria-label="보고 주">
        <button type="button" class="icon-btn" id="wk-prev" aria-label="이전 보고" data-hint="이전 보고">${icon("chevl", 18)}</button>
        <b class="wk-range">${esc(dotYMD(dueOf(wk)))}(${WD[dowOf(dueOf(wk))]}) 보고</b>
        <button type="button" class="icon-btn" id="wk-next" aria-label="다음 보고" data-hint="다음 보고">${icon("chevron", 18)}</button>
      </div><span class="wk-basis">기준일 <b>${esc(mdwDot(basisOf(wk)))}</b></span>${stg}
      ${canE && (st === "fix" || (st === "draft" && today > basisOf(wk))) ? `<span class="wk-stact"><button type="button" class="btn btn-ghost btn-sm" id="wk-close" data-hint="보고서를 잠그고 엑셀을 자료실에 보관합니다">${icon("lock", 15)}<span>보고 마감</span></button>${st === "fix" ? `<button type="button" class="btn btn-ghost btn-sm" id="wk-refix" data-hint="마감 때 자료를 버리고 지금 일정 · 기록으로 바꿉니다">${icon("refresh", 15)}<span>자료 다시 가져오기</span></button>` : ""}</span>` : ""}
      ${canE && st === "done" ? `<span class="wk-stact"><button type="button" class="btn btn-ghost btn-sm" id="wk-reopen">${icon("edit", 15)}<span>다시 열기</span></button></span>` : ""}
      ${wk !== nw ? '<button type="button" class="link-btn" id="wk-today">지금 쓰는 보고</button>' : ""}
      ${wait ? `<button type="button" class="link-btn" id="wk-wait" data-hint="아직 마감하지 않은 지난 보고서">${esc(mdwDot(dueOf(pw)))} 보고분</button>` : ""}
      ${rep && rep.over ? `<span class="wk-over" role="status">${icon("alert", 14)}<span>A4 한 장을 넘습니다 — 꼭 넣은 항목을 줄여 주세요</span></span>` : ""}</div>`;
  }
  /* 자료실 — 보고 목록(게시판 모양). 첨부 = 보관한 엑셀(마감 전에는 지금 내용으로 만들어 받는다) */
  function shelfRows() {
    const ks = new Set(Object.keys(store()).filter(w => isISO(w) && dowOf(w) === 0));
    ks.add(nowWeek());
    return Array.from(ks).sort().reverse().map(w => {
      const r = recOf(w), ts = [];
      COLS.forEach(c => {
        const o = colOwn(r, c.id);
        if (o) { arrOf(o.add).forEach(m => m && ts.push(m.t)); Object.values(isObj(o.ov) ? o.ov : {}).forEach(x => isObj(x) && x.t && ts.push(x.t)); }
        const fx = r && isObj(r.fix) && isObj(r.fix[c.id]) ? r.fix[c.id] : null;
        if (fx) Object.values(fx).forEach(b => isObj(b) && b.t0 && ts.push(b.t0));
      });
      const file = r && isObj(r.file) && FILE_RE.test(String(r.file.url || "")) ? r.file : null;
      return { w, r, st: stageOf(w), file, title: TITLE + " " + mmdd(w) + " ~ " + mmdd(addDays(w, 6)), by: (r && (r.by || (isObj(r.fix) && r.fix.by))) || "",
        text: (mmdd(w) + " " + mmdd(addDays(w, -7)) + " " + w + " " + ts.join(" ")).toLowerCase() };
    });
  }
  const sizeText = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : n >= 1024 ? Math.round(n / 1024) + " KB" : (n || 0) + " B");
  function shelfHTML() {
    const all = shelfRows(), q = shelfS.q.toLowerCase();
    const rows = all.filter(x => !q || (x.title + " " + x.text).toLowerCase().indexOf(q) >= 0);
    const last = Math.max(1, Math.ceil(rows.length / SHELF_SIZE));
    shelfS.page = Math.max(1, Math.min(last, shelfS.page));
    const page = rows.slice((shelfS.page - 1) * SHELF_SIZE, shelfS.page * SHELF_SIZE);
    const no = (x) => all.length - all.indexOf(x);
    const badge = (st) => `<span class="badge badge-${st === "done" ? "gray" : st === "fix" ? "blue" : "green"} wk-sb">${STAGE_LB[st]}</span>`;
    const fileBtn = (x) => `<button type="button" class="bb-f wk-sf" data-wkdl="${x.w}" title="${esc((x.file && x.file.name) || fileName(x.w))}">${icon("down", 14)}<span>${esc((x.file && x.file.name) || fileName(x.w))}</span></button>`
      + (x.file && x.file.size ? `<span class="cell-sub mono">${esc(sizeText(x.file.size))}</span>` : x.st === "done" ? "" : '<span class="cell-sub">지금 내용</span>');
    const pg = (p, lbl, aria, dis, cur) => `<button type="button" class="bb-pg${cur ? " on" : ""}" data-wkpg="${p}"${dis ? " disabled" : ""}${cur ? ' aria-current="page"' : ""} aria-label="${esc(aria)}">${lbl}</button>`;
    const pager = last <= 1 ? "" : `<nav class="bb-pager" aria-label="쪽 이동">${pg(Math.max(1, shelfS.page - 1), "‹", "앞 쪽", shelfS.page === 1)}${Array.from({ length: last }, (_, i) => pg(i + 1, String(i + 1), (i + 1) + " 쪽", false, i + 1 === shelfS.page)).join("")}${pg(Math.min(last, shelfS.page + 1), "›", "다음 쪽", shelfS.page === last)}<span class="bb-pgi mono">${shelfS.page} / ${last}</span></nav>`;
    const body = !rows.length ? ui.empty("조건에 맞는 보고가 없습니다.")
      : SeMIS.isMobile && SeMIS.isMobile() ? `<div class="bb-mlist">${page.map(x => `<div class="bb-mi wk-smi" data-wks="${x.w}" role="button" tabindex="0">
          <span class="bb-mt"><span class="bb-mtt">${esc(x.title)}</span>${badge(x.st)}</span>
          <span class="bb-ms">기준일 ${esc(mdwDot(basisOf(x.w)))} · 보고일 ${esc(mdwDot(dueOf(x.w)))}${x.by ? " · " + esc(x.by) : ""}</span>
          <span class="wk-smf">${fileBtn(x)}</span></div>`).join("")}</div>`
      : `<div class="table-wrap"><table class="tbl bb-tbl wk-stbl tbl-keep" data-no-stack>
        <colgroup><col class="c-no"><col><col class="c-file"><col class="c-at"><col class="c-at"><col class="c-st"><col class="c-by"></colgroup>
        <thead><tr><th class="bb-no">번호</th><th>제목</th><th>첨부</th><th class="bb-at">기준일</th><th class="bb-at">보고일</th><th class="bb-at">상태</th><th>작성자</th></tr></thead>
        <tbody>${page.map(x => `<tr class="bb-row${x.w === nowWeek() ? " is-now" : ""}" data-wks="${x.w}">
          <td class="bb-no mono">${no(x)}</td>
          <td class="bb-tc" data-role="title"><div class="bb-tw"><a class="bb-t" href="#${MOD}" data-wkopen="${x.w}" title="전주 ${esc(mmdd(addDays(x.w, -7)))} ~ ${esc(mmdd(addDays(x.w, -1)))} 실시 · 금주 ${esc(mmdd(x.w))} ~ ${esc(mmdd(addDays(x.w, 6)))} 계획">${esc(x.title)}</a></div></td>
          <td class="bb-fc"><div class="bb-fw">${fileBtn(x)}</div></td>
          <td class="bb-at wk-sd">${esc(mdwDot(basisOf(x.w)))}</td><td class="bb-at wk-sd">${esc(mdwDot(dueOf(x.w)))}</td>
          <td class="bb-at">${badge(x.st)}</td><td class="bb-by">${esc(x.by)}</td></tr>`).join("")}</tbody></table></div>`;
    return `<section class="card bb-card wk-shelf" id="wk-shelf">
      <div class="bb-meta"><span>전체 <b class="mono">${all.length}</b>건${q ? ` · <q>${esc(shelfS.q)}</q> 검색 <b class="mono">${rows.length}</b>건` : ""}</span><span class="spacer"></span>${ui.search("wk-sq", "보고 기간 · 항목 제목 검색", shelfS.q)}</div>
      <div id="wk-sbody">${body}${pager}</div></section>`;
  }
  function wireShelf(root) {
    const open = (w) => { scr = "rep"; go(w); };
    const body = () => {
      $$("[data-wkdl]", root).forEach(b => { b.onclick = (e) => { e.preventDefault(); e.stopPropagation(); exportXlsx(b.dataset.wkdl); }; b.onkeydown = (e) => e.stopPropagation(); });
      $$("[data-wkopen]", root).forEach(a => a.onclick = (e) => { e.preventDefault(); open(a.dataset.wkopen); });
      $$(".wk-smi[data-wks]", root).forEach(el => { el.onclick = (e) => { if (e.target.closest("[data-wkdl]")) return; open(el.dataset.wks); }; el.onkeydown = (e) => { if (e.key === "Enter") open(el.dataset.wks); }; });
      $$("[data-wkpg]", root).forEach(b => b.onclick = () => { shelfS.page = Number(b.dataset.wkpg); SeMIS.renderView(); });
    };
    body();
    const qi = $("#wk-sq", root);
    if (qi) {
      let comp = false;
      const run = () => { if (comp) return; shelfS.q = ui.searchValue ? ui.searchValue(qi.value) : qi.value.trim(); shelfS.page = 1; const h = document.createElement("div"); h.innerHTML = shelfHTML(); const nb = $("#wk-sbody", h), ob = $("#wk-sbody", root); if (nb && ob) { ob.innerHTML = nb.innerHTML; const m0 = $(".bb-meta > span", h), m1 = $(".bb-meta > span", root); if (m0 && m1) m1.innerHTML = m0.innerHTML; body(); } };
      qi.addEventListener("compositionstart", () => { comp = true; });
      qi.addEventListener("compositionend", () => { comp = false; run(); });
      qi.oninput = run;
    }
  }
  /* 화면을 연 김에 — 교육 이수 집계를 받아 두고(없을 때 한 번), 보고일이 지난 보고를 마감(편집 권한 · 온라인) */
  let lnAsked = false;
  function kick(root) {
    if (!online()) return;
    const L = window.SemisLearn;
    if (!lnAsked && L && typeof L.loadStats === "function" && L._S && !L._S.rows && modCan("learn")) {
      lnAsked = true;
      Promise.resolve(L.loadStats()).then(ch => { if (ch && root.isConnected && $("#wk-sheet", root)) SeMIS.renderView(); }).catch(() => {});
    }
    { const cnt = () => Object.keys(store()).filter(locked).length, c0 = cnt();
      autoKeep().then(n => { if (n && root.isConnected && $(".wk-bar", root)) { if (cnt() > c0) toast("보고일이 지난 보고를 마감 · 보관했습니다."); SeMIS.renderView(); } }).catch(() => {}); }
  }
  function render(root) {
    ensureWk();
    const canE = SeMIS.canEdit();
    if (scr === "shelf") {
      root.innerHTML = ui.head({ title: TITLE, meta: "자료실" }) + barHTML(null) + shelfHTML();
      wireScr(root); wireShelf(root); kick(root);
      return;
    }
    const cw = canW(wk);
    const r = recOf(wk);
    const rep = report(wk);
    const st = rep.stage;
    const meta = r && r.at ? "저장 " + stamp(r.at) + (r.by ? " · " + r.by : "") : st === "draft" ? "초안" : "";
    const edited = !!(r && (colOwn(r, "prev") || colOwn(r, "cur") || isObj(r.grp)));
    /* 머리 단추 = 쓰기(항목 추가 · 합치기 · AI 보고서 작성) | 내보내기(엑셀 · 인쇄). 고정 · 마감 단추는 보고 단계 표시 옆(barHTML) */
    root.innerHTML = ui.head({ title: TITLE, meta, actions:
        (cw ? `<button type="button" class="btn btn-ghost btn-sm" id="wk-add">${icon("plus", 16)}<span>항목 추가</span></button>` : "")
        + (cw ? `<button type="button" class="btn btn-ghost btn-sm" id="wk-merge">${icon("merge", 16)}<span>항목 합치기</span></button>` : "")
        + (cw ? `<button type="button" class="btn btn-ghost btn-sm" id="wk-ai">${icon("edit", 16)}<span>AI 보고서 작성</span></button>` : "")
        + (cw && edited ? `<button type="button" class="btn btn-ghost btn-sm ph-rare" id="wk-reset">${icon("refresh", 16)}<span>초안으로 되돌리기</span></button>` : "")
        + (cw ? '<span class="wk-hsep" aria-hidden="true"></span>' : "")
        + `<button type="button" class="btn btn-primary" id="wk-xlsx">${icon("down", 16)}<span>엑셀 내려받기</span></button>`
        + `<button type="button" class="btn btn-ghost btn-sm no-print" data-print-btn="1" id="wk-print">${icon("print", 17)}<span>인쇄</span></button>` })
      + barHTML(rep, canE) + sheetHTML(rep, cw) + outHTML(rep, cw);
    wire(root, cw);
    wireOff(root, rep);
    kick(root);
  }
  function go(w) { wk = w; SeMIS.renderView(); }
  function wireScr(root) {
    $$("[data-wkscr]", root).forEach(b => b.onclick = () => { if (scr === b.dataset.wkscr) return; scr = b.dataset.wkscr; SeMIS.renderView(); });
  }
  function wire(root, cw) {
    wireScr(root);
    $("#wk-xlsx", root).onclick = () => exportXlsx(wk);
    $("#wk-print", root).onclick = () => printDoc(reportHTML(wk));
    const ab = $("#wk-ai", root); if (ab) ab.onclick = draftAll;
    const ad = $("#wk-add", root); if (ad) ad.onclick = () => addForm();
    const mg = $("#wk-merge", root); if (mg) mg.onclick = mergeForm;
    const rs = $("#wk-reset", root); if (rs) rs.onclick = resetWeek;
    const rf = $("#wk-refix", root); if (rf) rf.onclick = refixAsk;
    const cl = $("#wk-close", root); if (cl) cl.onclick = closeAsk;
    const ro = $("#wk-reopen", root); if (ro) ro.onclick = reopenAsk;
    $("#wk-prev", root).onclick = () => go(addDays(wk, -7));
    $("#wk-next", root).onclick = () => go(addDays(wk, 7));
    const td = $("#wk-today", root); if (td) td.onclick = () => go(nowWeek());
    const wt = $("#wk-wait", root); if (wt) wt.onclick = () => go(addDays(nowWeek(), -7));
    $$("[data-wkm]", root).forEach(b => b.onclick = () => {
      mcol = b.dataset.wkm;
      const s = $("#wk-sheet", root); if (s) s.dataset.mcol = mcol;
      $$("[data-wkm]", root).forEach(x => x.setAttribute("aria-pressed", String(x.dataset.wkm === mcol)));
    });
    if (!cw) return;
    const open = (el) => { const i = el.dataset.wki.indexOf("|"); editForm(el.dataset.wki.slice(0, i), el.dataset.wki.slice(i + 1)); };
    $$("[data-wkai]", root).forEach(b => {
      b.onclick = (e) => { e.stopPropagation(); const i = b.dataset.wkai.indexOf("|"); polishOne(b.dataset.wkai.slice(0, i), b.dataset.wkai.slice(i + 1)); };
      b.onkeydown = (e) => e.stopPropagation();
    });
    $$("[data-wkact]", root).forEach(b => {
      b.onclick = (e) => { e.stopPropagation(); incAct(b); };
      b.onkeydown = (e) => e.stopPropagation();
    });
    $$("[data-wkre]", root).forEach(b => {
      b.onclick = (e) => { e.stopPropagation(); const i = b.dataset.wkre.indexOf("|"); reAct(b.dataset.wkre.slice(0, i), b.dataset.wkre.slice(i + 1), "re"); };
      b.onkeydown = (e) => e.stopPropagation();
    });
    $$(".wk-it[data-wki], .wk-orow[data-wki]", root).forEach(el => {
      el.onclick = (e) => { if (justDragged() || e.target.closest("a, [data-wkai], [data-wkact], [data-wkre]")) return; open(el); };
      if (el.classList.contains("wk-it")) el.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(el); } };
    });
    wireDrag(root);
  }
  /* 보고 마감 · 다시 열기 · 자료 다시 가져오기(보고일이 지난 뒤 다시 연 보고를 지금 일정 · 기록으로) */
  function refixAsk() {
    if (!SeMIS.canEdit() || locked(wk)) return;
    const w = wk, before = clone(recOf(w));
    SeMIS.confirmModal("마감 때 자료를 버리고 지금 일정 · 기록으로 다시 가져올까요? 고친 문구는 그대로 둡니다.", async () => {
      closeModal();
      await fixWeek(w);
      toast("지금 자료로 바꿨습니다.", false, { label: "되돌리기", run: () => { if (before) { D()[KEY][w] = before; SeMIS.save(); SeMIS.renderView(); } } });
      SeMIS.renderView();
    });
  }
  function closeAsk() {
    if (!SeMIS.canEdit() || locked(wk)) return;
    const w = wk;
    SeMIS.confirmModal(mdwDot(dueOf(w)) + " 보고를 마감할까요? 보고서를 잠그고 엑셀을 자료실에 보관합니다.", async () => {
      closeModal();
      await closeWeek(w);
      toast(recOf(w) && recOf(w).file ? "마감하고 엑셀을 자료실에 보관했습니다." : "마감했습니다. 엑셀은 다음에 접속할 때 보관합니다.");
      SeMIS.renderView();
    });
  }
  function reopenAsk() {
    if (!SeMIS.canEdit() || !locked(wk)) return;
    const w = wk;
    SeMIS.confirmModal("마감한 보고를 다시 열까요? 고친 뒤 '보고 마감'을 누르면 엑셀을 새로 보관합니다.", () => {
      closeModal();
      reopenWeek(w);
      toast("다시 열었습니다 — 고친 뒤 보고 마감을 눌러 주세요.");
      SeMIS.renderView();
    });
  }
  function resetWeek() {
    const r = recOf(wk);
    if (!r || locked(wk)) return;
    SeMIS.confirmModal(mdwDot(dueOf(wk)) + " 보고의 고친 내용을 지우고 자동으로 만든 초안으로 되돌릴까요?", () => {
      const w = wk, keep = clone(r);
      /* 다시 연 보고의 마감 때 자료는 남긴다(고친 문구 · 넣은 항목만 지움) */
      if (fixOf(w)) { delete r.prev; delete r.cur; delete r.grp; delete r.at; delete r.by; } else delete D()[KEY][w];
      SeMIS.save();
      closeModal();
      toast("초안으로 되돌렸습니다.", false, { label: "되돌리기", run: () => { if (!isObj(D()[KEY])) D()[KEY] = {}; D()[KEY][w] = keep; SeMIS.save(); SeMIS.renderView(); } });
      SeMIS.renderView();
    });
  }

  /* ── 입력 창 ── */
  const segHTML = (name, list, cur) => `<div class="seg wk-fseg" role="group" aria-label="${esc(name)}">${list.map(([k, lb]) => `<button type="button" class="seg-btn" data-wkf="${esc(name)}" data-v="${esc(k)}" aria-pressed="${k === cur}">${esc(lb)}</button>`).join("")}</div>`;
  const insHTML = (ai) => `<div class="wk-ins" role="group" aria-label="줄 기호 넣기">${[["□ ", "□ 항목"], ["○ ", "○ 세부"], ["- ", "- 줄"]].map(([v, lb]) => `<button type="button" class="wk-qb" data-wkins="${esc(v)}">${esc(lb)}</button>`).join("")}${ai ? `<button type="button" class="link-btn wk-aib" id="wk-fai">${icon("edit", 14)}<span>AI로 다듬기</span></button>` : ""}</div>`;
  function wireSeg(box, name, onPick) {
    $$(`[data-wkf="${name}"]`, box).forEach(b => b.onclick = () => {
      $$(`[data-wkf="${name}"]`, box).forEach(x => x.setAttribute("aria-pressed", String(x === b)));
      onPick(b.dataset.v);
    });
  }
  const segVal = (box, name) => { const b = $(`[data-wkf="${name}"][aria-pressed="true"]`, box); return b ? b.dataset.v : ""; };
  /* 기호를 커서가 있는 줄 머리에 — 이미 글이 있으면 새 줄로 */
  function wireIns(box, ta) {
    $$("[data-wkins]", box).forEach(b => b.onclick = () => {
      const v = b.dataset.wkins, s = ta.value, p = ta.selectionStart == null ? s.length : ta.selectionStart;
      const head = s.slice(0, p), atStart = !head || /\n$/.test(head);
      const ins = (atStart ? "" : "\n") + (v === "□ " ? "□ (항목): " : v);
      ta.value = head + ins + s.slice(p);
      const at = head.length + ins.length;
      ta.focus();
      try { ta.setSelectionRange(at, at); } catch (e) { /* 숨은 입력칸 */ }
    });
  }
  const appendLine = (ta, line) => { ta.value = ta.value.replace(/\s+$/, "") + (ta.value.trim() ? "\n" : "") + line; };
  function posOptions(v, it, c) {
    const items = v.secs.find(s => s.id === c).items.filter(x => !it || x.key !== it.key);
    const cur = it && it.c === c && it.inc ? v.secs.find(s => s.id === c).items.findIndex(x => x.key === it.key) : items.length;
    return Array.from({ length: items.length + 1 }, (_, i) => `<option value="${i}"${i === cur ? " selected" : ""}>${i + 1}번째${i === items.length ? " (끝)" : ""}</option>`).join("");
  }
  /* 그림 고르기 — 지금 그림(× 빼기) · 원본에서 찾은 그림(+ 넣기) · 사진 올리기(파일 · 붙여넣기) */
  function picsHTML(cur, cand, busy) {
    const th = (p, act, i) => `<span class="wk-pic${act === "wkpa" ? " is-cand" : ""}"><img src="${esc(p.th || p.url)}" alt="${esc(p.cap || docName(p.name) || "사진")}"><button type="button" class="wk-pic-b" data-${act}="${i}" aria-label="${act === "wkpx" ? "그림 빼기" : "그림 넣기"}" data-hint="${act === "wkpx" ? "빼기" : "넣기"}">${icon(act === "wkpx" ? "x" : "plus", 13)}</button></span>`;
    return `<div class="wk-pics">${cur.map((p, i) => th(p, "wkpx", i)).join("")}${cur.length < PIC_MAX ? cand.map((p, i) => th(p, "wkpa", i)).join("") : ""}
      ${cur.length < PIC_MAX || busy ? `<button type="button" class="btn btn-ghost btn-sm" id="wk-fup"${busy ? " disabled" : ""}>${icon("image", 15)}<span>${busy ? "올리는 중…" + (typeof busy === "string" ? " " + busy : "") : "사진 올리기"}</span></button>` : ""}</div>`;
  }
  async function uploadPic(file) {
    if (!window.SemisSync || !SemisSync.uploadFile) throw new Error("offline");
    let out = file;
    try {
      const u = URL.createObjectURL(file);
      let img;
      try { img = await loadImg(u); } finally { URL.revokeObjectURL(u); }
      const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height, s = Math.min(1, 1600 / Math.max(w0, h0));
      const cv = document.createElement("canvas");
      cv.width = Math.max(1, Math.round(w0 * s)); cv.height = Math.max(1, Math.round(h0 * s));
      const g = cv.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
      const b = await canvasBlob(cv, "image/jpeg", 0.84);
      const nm = "weekly_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) + ".jpg";
      try { out = new File([b], nm, { type: "image/jpeg" }); } catch (e) { out = b; out.name = nm; }
    } catch (e) { if (!/^image\/(jpeg|png|gif|webp)$/.test(file.type || "")) throw e; }
    const up = await SemisSync.uploadFile(out, FOLDER);
    return { url: up.url, name: file.name || out.name || "" };
  }
  function editForm(c, key) {
    if (!canW(wk)) return;
    const rep = report(wk), v = rep[c], it = findItem(v, key);
    if (!it) return;
    const col = COLS.find(x => x.id === c), b = it.base;
    const autoSt = b ? b.st0 : c === "prev" ? "done" : "plan";
    const incTxt = it.inc ? "보고서에 넣음" : "넣지 않음 — " + (it.out || "");
    let pics = (it.img != null ? it.img : b ? autoPics(b, !!it.viz) : []).slice(), picTouched = false, upBusy = false;
    /* 표 · 그래프 — 고른 모양(vk)과 고치는 값(vs). 값은 지금 그림(없으면 자동 자료)에서 시작 */
    const autoZ = b && b.viz ? b.viz : null, z0 = cleanViz(it.vzRaw);
    let vk = it.vzRaw === false ? "none" : z0 ? z0.k : autoZ ? "auto" : "none";
    const src0 = it.viz || autoZ || null, m0 = src0 ? vizAs(src0, "meter") : null;
    const sp0 = src0 && src0.k === "span" ? src0 : autoZ && autoZ.k === "span" ? autoZ : null;
    const vs = { title: src0 ? src0.title || "" : "", sub: src0 ? src0.sub || "" : "", rows: vizRowsOf(src0).slice(0, 4), ok: m0 ? m0.ok : null, n: m0 ? m0.n : null,
      s: sp0 ? sp0.s : "", e: sp0 ? sp0.e : "", p: sp0 && typeof sp0.p === "number" ? sp0.p : null };
    /* 더 넣을 수 있는 내용 — 나머지 사실 + 세부 내용을 고쳐 빠진 자동 줄(안전점검 결과 등) */
    const have = new Set(detailLines(it.d).map(x => x.trim())), hd = squash(it.d);
    const lb = b || (it.link && it.link.base) || null;
    const xfacts = lb ? lb.lines.concat(lb.facts).filter((f, i, a) => !have.has(f) && a.indexOf(f) === i && !/^□\s*\([^)]*\)\s*$/.test(f) && !(/^□ \(메모\)/.test(f) && hd.indexOf(squash(kvOf(f) ? kvOf(f).v : f)) >= 0)) : [];
    const mem = b ? arrOf(b.mem) : [];
    const vzKinds = (autoZ ? [["auto", "자동(" + (VZ_LB[autoZ.k] || "") + ")"]] : []).concat([["none", "넣지 않음"]], VZ_KINDS.map(k => [k, VZ_LB[k]]));
    const cands = () => (b ? b.pics : []).filter(p => !pics.some(x => x.url === p.url));
    openModal(`<h3>${esc(col.short)} · 항목 고치기</h3>
      <div class="wk-form">
      <div class="form-grid wk-g2b">
        <div class="form-row"><label>분류</label>${segHTML("cls", SECS.map(s => [s.id, s.label]), it.c)}</div>
        <div class="form-row"><label>보고서</label>${segHTML("inc", [["0", "자동 선별"], ["1", "꼭 넣기"], ["-1", "빼기"]], String(it.sel))}<small class="wk-incw">${esc(incTxt)}</small></div>
      </div>
      <div class="form-row"><label>상태 <span class="wk-lbx">제목 끝 괄호</span></label>${segHTML("st", [["", "자동(" + (stLabel(autoSt) || "없음") + ")"]].concat(ST_IDS.map(k => [k, ST[k].label]), [["none", "표시 안 함"]]), it.s)}</div>
      <div class="form-grid wk-g2">
        <div class="form-row"><label for="wk-ft">제목</label><input id="wk-ft" maxlength="200" autocomplete="off" value="${esc(it.t)}"></div>
        <div class="form-row" id="wk-fpr"${it.sel === -1 ? " hidden" : ""}><label for="wk-fp">순서</label><select id="wk-fp">${posOptions(v, it, it.c)}</select></div>
      </div>
      ${it.stale ? `<div class="wk-re wk-re-f" role="status"><span class="wk-re-t">일정 내용이 바뀌었습니다</span><button type="button" class="wk-reb" data-act="re" data-hint="${esc(reHint(it))}">${icon("refresh", 13)}<span>다시 불러오기</span></button><button type="button" class="link-btn" data-act="keep">그대로 두기</button></div>` : ""}
      <div class="form-row"><label for="wk-fd">세부 내용</label>${insHTML(true)}<textarea id="wk-fd" rows="6" maxlength="3000" placeholder="□ (일시): 12월 7일(월) 10:00&#10;□ (내용): …">${esc(it.d)}</textarea></div>
      ${mem.length > 1 ? `<div class="form-row wk-mem"><label>묶인 일정 <span class="wk-lbx">${mem.length}건</span></label><ul class="wk-meml">${mem.map((m, i) => `<li><span class="wk-memw">${esc(m.w || "")}</span><span class="wk-memt">${esc(m.t)}</span><button type="button" class="link-btn" data-wkmem="${i}">따로 떼기</button></li>`).join("")}</ul></div>` : ""}
      ${xfacts.length ? `<div class="wk-facts"><span class="wk-fl">더 넣을 수 있는 내용</span>${xfacts.map((f, i) => `<button type="button" class="wk-fact" data-wkfact="${i}">${icon("plus", 12)}<span>${esc(f.replace(/^□ /, ""))}</span></button>`).join("")}</div>` : ""}
      <div class="form-row"><label>그림 <span class="wk-lbx">사진 ${PIC_MAX}장까지</span></label><div id="wk-fpics">${picsHTML(pics, cands(), false)}</div><input type="file" id="wk-ffile" accept="image/*" multiple hidden></div>
      <div class="form-row"><label>표 · 그래프</label>${segHTML("vz", vzKinds, vk)}<div id="wk-fvz" class="wk-vzed"></div></div>
      ${b ? `<p class="wk-from">${icon(b.src === "task" ? "check" : "calendar", 14)}<span>${esc({ sched: "일정", task: "할 일", seclog: "점검 기한", learn: "교육 전파", safety: "안전점검" }[b.src] || "일정")} · ${esc(b.when)}${b.who.length ? " · " + esc(b.who.join(", ")) : ""}</span></p>` : ""}
      ${lb && lb.memo ? `<details class="wk-memo"><summary>${lb.src === "task" ? "할 일 메모" : "일정 메모"}</summary><div class="wk-memo-x">${esc(lb.memo)}</div><button type="button" class="link-btn" id="wk-fmemo">세부 내용에 넣기</button></details>` : ""}
      </div>
      <div class="modal-actions">${reCan(it) && !it.stale ? `<button type="button" class="link-btn" data-act="re" data-hint="${esc(reHint(it))}">다시 불러오기</button>` : ""}${it.bk ? '<button type="button" class="link-btn" data-act="back" data-hint="다시 불러오기 전에 고쳐 둔 글로 바꿉니다">고친 글 되살리기</button>' : ""}${it.auto ? "" : '<button type="button" class="link-btn danger" data-act="del">삭제</button>'}<button type="button" class="link-btn" data-act="mv">${c === "prev" ? "금주 계획으로" : "전주 실시로"} 옮기기</button>
        <span class="spacer" style="flex:1"></span><button type="button" class="btn btn-ghost" data-act="cancel">취소</button><button type="button" class="btn btn-primary" data-act="ok">저장</button></div>`, { sticky: true });
    const box = $("#modal-box"), ta = $("#wk-fd");
    wireIns(box, ta);
    wireSeg(box, "cls", (k) => { $("#wk-fp").innerHTML = posOptions(v, it, k); });
    wireSeg(box, "inc", (k) => { $("#wk-fpr").hidden = k === "-1"; });
    wireSeg(box, "st", () => {});
    $$("[data-wkfact]", box).forEach(x => x.onclick = () => { appendLine(ta, xfacts[Number(x.dataset.wkfact)]); x.disabled = true; ta.focus(); });
    const mb = $("#wk-fmemo");
    if (mb) mb.onclick = () => {
      const ls = lb.memo.split("\n");
      appendLine(ta, ["□ (내용): " + ls[0]].concat(ls.slice(1).map(x => "○ " + x)).join("\n"));
      ta.focus();
    };
    const fin = $("#wk-ffile");
    const picHost = $("#wk-fpics");
    /* 여러 장 — 고른 순서대로 하나씩 올린다. 자리가 모자라면 앞에서부터, 창을 닫으면 멈춘다 */
    const addFiles = async (list) => {
      const fs = Array.from(list || []).filter(f => f && /^image\//.test(f.type || ""));
      if (!fs.length || upBusy) return;
      const room = PIC_MAX - pics.length, go = fs.slice(0, Math.max(0, room)), over = fs.length - go.length;
      let bad = 0;
      for (let i = 0; i < go.length && picHost.isConnected; i++) {
        upBusy = go.length > 1 ? (i + 1) + "/" + go.length : true; paintPics();
        try { pics.push(await uploadPic(go[i])); picTouched = true; } catch (e) { bad++; }
      }
      upBusy = false;
      if (!picHost.isConnected) return;
      paintPics();
      const msg = (bad ? (go.length > 1 ? "사진 " + bad + "장을" : "사진을") + " 올리지 못했습니다." : "") + (over ? (bad ? " " : "") + "사진은 " + PIC_MAX + "장까지 넣을 수 있어 " + over + "장은 뺐습니다." : "");
      if (msg) toast(msg, true);
    };
    function paintPics() {
      const host = picHost;
      if (!host.isConnected) return;
      host.innerHTML = picsHTML(pics, cands(), upBusy);
      $$("[data-wkpx]", host).forEach(x => x.onclick = () => { pics.splice(Number(x.dataset.wkpx), 1); picTouched = true; paintPics(); });
      $$("[data-wkpa]", host).forEach(x => x.onclick = () => { if (pics.length < PIC_MAX) { pics.push(cands()[Number(x.dataset.wkpa)]); picTouched = true; paintPics(); } });
      const up = $("#wk-fup", host); if (up) up.onclick = () => fin.click();
    }
    paintPics();
    const vzCur = (k) => cleanViz(k === "meter" ? { k, title: vs.title, sub: vs.sub, ok: vs.ok, n: vs.n }
      : k === "span" ? { k, title: vs.title, sub: vs.sub, s: vs.s, e: vs.e, p: vs.p } : { k, title: vs.title, sub: vs.sub, rows: vs.rows });
    function readVz() {
      const host = $("#wk-fvz"), g = (id) => { const x = $("#" + id, host); return x ? x.value : null; }, num0 = (x) => (x === "" || x == null ? null : Number(x));
      if (!host) return;
      if (g("wk-vzt") != null) { vs.title = g("wk-vzt"); vs.sub = g("wk-vzs"); }
      if ($("#wk-vzl0", host)) vs.rows = [0, 1, 2, 3].map(i => ({ label: g("wk-vzl" + i), v: num0(g("wk-vzv" + i)) }));
      if ($("#wk-vzok", host)) { vs.ok = num0(g("wk-vzok")); vs.n = num0(g("wk-vzn")); }
      if ($("#wk-vzds", host)) { vs.s = g("wk-vzds") || ""; vs.e = g("wk-vzde") || ""; vs.p = num0(g("wk-vzp")); }
    }
    function paintVz() {
      const host = $("#wk-fvz"), k = vk;
      if (k === "none") { host.innerHTML = ""; return; }
      if (k === "auto") { host.innerHTML = `<div class="wk-vzpv">${vizSVG(autoZ)}</div><p class="wk-vzn">일정 · 기록 자료로 자동 — 자료가 바뀌면 따라 바뀝니다.</p>`; return; }
      /* 막대 ↔ 비율로 바꿀 때 아직 안 넣은 값은 있는 값에서 옮긴다 */
      const rz = cleanViz({ k: "rank", rows: vs.rows });
      if (k === "meter" && vs.n == null && rz) { vs.ok = rz.rows[0].v; vs.n = rz.rows.reduce((t, x) => t + x.v, 0); }
      if (k !== "meter" && k !== "span" && !rz && vs.n) vs.rows = [{ label: "완료", v: vs.ok }, { label: "남음", v: Math.max(0, vs.n - vs.ok) }].filter(r => r.v > 0);
      if (k === "span" && !vs.title) vs.title = "진행 기간";
      const rows = [0, 1, 2, 3].map(i => vs.rows[i] || { label: "", v: null });
      const nv = (v) => (v == null || !isFinite(v) ? "" : String(v));
      const numIn = (id, v, lb, ph) => `<input id="${id}" type="number" min="0" step="any" inputmode="decimal" value="${esc(nv(v))}" aria-label="${esc(lb)}"${ph ? ` placeholder="${esc(ph)}"` : ""}>`;
      host.innerHTML = `<div class="wk-vzg">
          <div class="wk-vzf"><input id="wk-vzt" maxlength="16" autocomplete="off" placeholder="그림 제목 (예: 지적 유형)" value="${esc(vs.title)}" aria-label="그림 제목"><input id="wk-vzs" maxlength="16" autocomplete="off" placeholder="오른쪽 작은 글 (예: 3건)" value="${esc(vs.sub)}" aria-label="오른쪽 작은 글"></div>
          ${k === "meter" ? `<div class="wk-vzm"><span>완료</span>${numIn("wk-vzok", vs.ok, "완료 값")}<span>/ 전체</span>${numIn("wk-vzn", vs.n, "전체 값")}</div>`
            : k === "span" ? `<div class="wk-vzm wk-vzsp"><span>기간</span><input id="wk-vzds" type="date" value="${esc(vs.s)}" aria-label="시작일"><span>~</span><input id="wk-vzde" type="date" value="${esc(vs.e)}" aria-label="종료일"><span>진행률</span>${numIn("wk-vzp", vs.p, "진행률(%)", "자동")}<span>%</span></div>`
            : `<div class="wk-vzr">${rows.map((r, i) => `<input id="wk-vzl${i}" maxlength="12" autocomplete="off" placeholder="이름 ${i + 1}" value="${esc(r.label || "")}" aria-label="이름 ${i + 1}">${numIn("wk-vzv" + i, r.v, "값 " + (i + 1), "값")}`).join("")}</div>`}
        </div><div class="wk-vzpv" id="wk-vzpv"></div>`;
      const pv = () => { readVz(); const z = vzCur(k); $("#wk-vzpv", host).innerHTML = z && vzHasVals(z) ? vizSVG(vizOf(z, autoZ && autoZ.k === "span" ? autoZ : null, todayISO() > basisOf(wk) ? basisOf(wk) : todayISO()))
        : `<p class="wk-vzn">${k === "span" ? "시작일 · 종료일을 넣으면 미리 보입니다. 진행률을 비우면 지난 날 수로 계산합니다." : "이름 · 값을 넣으면 미리 보입니다."}</p>`; };
      $$("input", host).forEach(x => { x.oninput = pv; });
      pv();
    }
    wireSeg(box, "vz", (k) => { readVz(); vk = k; paintVz(); });
    paintVz();
    fin.onchange = () => { const fs = Array.from(fin.files || []); fin.value = ""; addFiles(fs); };
    box.addEventListener("paste", (e) => {
      const fs = Array.from((e.clipboardData && e.clipboardData.files) || []).filter(x => /^image\//.test(x.type || ""));
      if (fs.length) { e.preventDefault(); addFiles(fs); }
    });
    const aib = $("#wk-fai");
    if (aib) aib.onclick = async () => {
      if (aiBusy) return;
      aiBusy = true; aib.disabled = true;
      try {
        const cur = Object.assign({}, it, { t: clean($("#wk-ft").value) || it.t, d: ta.value });
        const r = await polishItems([{ c, it: cur }]);
        if (r.length) { $("#wk-ft").value = r[0].next.t; ta.value = r[0].next.d; toast("AI가 다듬은 문장입니다 — 확인한 뒤 저장하세요."); }
        else toast("바꿀 문장이 없습니다.");
      } catch (e) { toast(aiErrText(e), true); }
      aiBusy = false; aib.disabled = false;
    };
    $$("[data-wkmem]", box).forEach(x => { x.onclick = () => {
      const w = wk, m = mem[Number(x.dataset.wkmem)], before = clone(recOf(w));
      if (!m || !splitItem(w, m.k)) return;
      closeModal();
      toast("묶음에서 뗐습니다: " + m.t, false, { label: "되돌리기", run: () => { if (!isObj(D()[KEY])) D()[KEY] = {}; if (before) D()[KEY][w] = before; else Reflect.deleteProperty(D()[KEY], w); SeMIS.save(); SeMIS.renderView(); } });
      SeMIS.renderView();
    }; });
    $("[data-act=cancel]", box).onclick = closeModal;
    ["re", "back", "keep"].forEach(a => { const x = $("[data-act=" + a + "]", box); if (x) x.onclick = () => { closeModal(); reAct(c, key, a); }; });
    const db = $("[data-act=del]", box);
    if (db) db.onclick = () => {
      const w = wk, before = clone(recOf(w));
      const how = delItem(w, c, it.id);
      closeModal();
      toast(how === "hide" ? "지난 보고 계획에 있던 항목 — 보고서에서만 뺐습니다." : "항목을 삭제했습니다.", false, { label: "되돌리기", run: () => {
        if (!isObj(D()[KEY])) D()[KEY] = {};
        if (before) D()[KEY][w] = before; else delete D()[KEY][w];
        SeMIS.save(); SeMIS.renderView();
      } });
      SeMIS.renderView();
    };
    const save = () => {
      if (upBusy) { toast("사진을 올리는 중입니다."); return false; }
      const t = clean($("#wk-ft").value);
      if (!t) { toast("제목을 적어 주세요.", true); $("#wk-ft").focus(); return false; }
      const sel = Number(segVal(box, "inc") || 0);
      const p = { c: segVal(box, "cls") || it.c, t, d: ta.value.replace(/\s+$/, ""), s: segVal(box, "st"), sel };
      if (picTouched) p.img = pics;
      readVz();
      if (vk === "auto") p.viz = null;
      else if (vk === "none") p.viz = autoZ ? false : null;   // 자동 자료가 없으면 '없음'이 곧 기본값 — 따로 적지 않음
      else {
        const z = vzCur(vk);
        if (!z || !vzHasVals(z)) { toast(vk === "span" ? "기간 막대의 시작일과 종료일을 넣어 주세요." : "표 · 그래프의 이름과 값을 하나 이상 넣어 주세요.", true); return false; }
        /* 자동 자료를 모양만 바꾼 것이면 모양만 저장(자료가 바뀌면 따라감) */
        const az = autoZ ? cleanViz(vizAs(autoZ, vk)) : null;
        if (vk === "span" && az && az.s === z.s && az.e === z.e && (z.title || "") === (az.title || "") && !z.sub) p.viz = z.p != null ? { k: vk, p: z.p } : { k: vk };
        else p.viz = az && JSON.stringify(az) === JSON.stringify(z) ? { k: vk } : z;
      }
      if (sel !== -1) p.pos = Number($("#wk-fp").value);
      setItem(wk, c, key, p);
      return true;
    };
    $("[data-act=ok]", box).onclick = () => {
      const out = segVal(box, "inc") === "-1";
      if (!save()) return;
      closeModal();
      toast(out ? "보고서에서 뺐습니다." : "저장했습니다.");
      SeMIS.renderView();
    };
    /* 반대 칸으로 옮기기 — 고치던 것이 있으면 먼저 저장 */
    const state = () => { readVz(); return JSON.stringify([$("#wk-ft").value, ta.value, segVal(box, "cls"), segVal(box, "inc"), segVal(box, "st"), $("#wk-fp").value, picTouched, vk, vs]); }, s0 = state();
    $("[data-act=mv]", box).onclick = () => { if (state() !== s0) { if (!save()) return; SeMIS.renderView(); } closeModal(); moveForm(c, key); };
  }
  function addForm(pre) {
    if (!canW(wk)) return;
    pre = pre || {};
    openModal(`<h3>항목 추가</h3>
      <div class="wk-form">
      <div class="form-grid wk-g2b">
        <div class="form-row"><label>칸</label>${segHTML("col", COLS.map(c => [c.id, c.short]), pre.c || "cur")}</div>
        <div class="form-row"><label>분류</label>${segHTML("cls", SECS.map(s => [s.id, s.label]), pre.cls || "sec")}</div>
      </div>
      <div class="form-row"><label for="wk-ft">제목</label><input id="wk-ft" maxlength="200" autocomplete="off" placeholder="예: 위험물보관소 안내 플래카드 신규 설치"></div>
      <div class="form-row"><label for="wk-fd">세부 내용</label>${insHTML(false)}<textarea id="wk-fd" rows="6" maxlength="3000" placeholder="□ (일시): 12월 15일(화)&#10;□ (내용): …"></textarea></div>
      </div>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="cancel">취소</button><button type="button" class="btn btn-primary" data-act="ok">추가</button></div>`, { sticky: true });
    const box = $("#modal-box");
    wireIns(box, $("#wk-fd"));
    wireSeg(box, "col", () => {}); wireSeg(box, "cls", () => {});
    $("[data-act=cancel]", box).onclick = closeModal;
    $("[data-act=ok]", box).onclick = () => {
      const t = clean($("#wk-ft").value);
      if (!t) { toast("제목을 적어 주세요.", true); $("#wk-ft").focus(); return; }
      const c = segVal(box, "col") || "cur", cls = segVal(box, "cls") || "sec";
      addItem(wk, c, { c: cls, t, d: $("#wk-fd").value.replace(/\s+$/, "") });
      closeModal();
      toast("추가했습니다.");
      SeMIS.renderView();
    };
    setTimeout(() => { const i = $("#wk-ft"); if (i) i.focus(); }, 30);
  }

  /* ── 칸 옮기기 창 · 끌기 ── */
  function moveForm(c, key) {
    if (!canW(wk)) return;
    const w = wk, pl = mvPlan(w, c, key);
    if (!pl) return;
    const { it, c2, rows } = pl, lb = COLS.find(x => x.id === c2).short, many = rows.length > 1, today = todayISO();
    const [f2, t2] = rangeOf(w, c2);
    const row = (r, i) => `<div class="wk-mvr" data-mvr="${i}">${many ? `<label class="wk-mvc"><input type="checkbox" id="wk-mvc${i}" checked><span>${esc(r.t)}</span></label>` : ""}
        ${r.s ? `<span class="wk-mvo">지금 ${esc(spanText(r.s, r.e))}</span>` : ""}
        <span class="wk-mvd"><input type="date" id="wk-mvs${i}" value="${esc(r.to.s)}" aria-label="${r.type === "task" ? "새 기한" : "새 시작일"}">${r.type === "task" ? "" : `<span>~</span><input type="date" id="wk-mve${i}" value="${esc(r.to.e)}" aria-label="새 종료일">`}</span></div>`;
    openModal(`<h3>${esc(lb)}${c2 === "cur" ? "으로" : "로"} 옮기기</h3>
      <div class="wk-form wk-mv">
      <p class="wk-mvt">${esc(clean(it.t))}</p>
      <div class="form-row"><label>방식</label>${segHTML("mv", [["move", "이동"], ["copy", "복사"]], "move")}</div>
      <div class="form-row"><label>${rows.every(r => r.type === "task") ? "기한" : "기간"}</label>${rows.map(row).join("")}</div>
      <p class="wk-mvn" id="wk-mvn" aria-live="polite"></p>
      </div>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="cancel">취소</button><button type="button" class="btn btn-primary" data-act="ok">이동</button></div>`, { sticky: true });
    const box = $("#modal-box"), val = (id) => { const x = $("#" + id, box); return x ? x.value : ""; }, on = (i) => { const x = $("#wk-mvc" + i, box); return !x || x.checked; };
    const read = () => rows.map((r, i) => (on(i) ? { s: val("wk-mvs" + i), e: r.type === "task" ? val("wk-mvs" + i) : val("wk-mve" + i) } : null));
    const note = () => {
      const copy = segVal(box, "mv") === "copy", per = read(), act = rows.filter((r, i) => per[i]), task = act.length > 0 && act.every(r => r.type === "task");
      const out = [!pl.org ? (pl.multi ? "한 주에 여러 번 되풀이되는 일정이라 보고서에서만 바뀝니다." : "일정관리와 연결되지 않은 항목이라 보고서에서만 바뀝니다.") : copy ? (task ? "Task 관리에 새 할 일로 추가되고 원래 할 일은 그대로입니다." : "일정관리에 새 일정으로 추가되고 원래 일정은 그대로입니다.") : task ? "Task 관리의 원래 기한도 바뀝니다." : "일정관리의 원래 일정도 이 기간으로 바뀝니다."];
      if (copy && act.some(r => r.type === "sched" && r.s <= t2 && r.e >= f2)) out.push("원래 일정이 이미 " + lb + "에도 걸쳐 있습니다.");
      if (!copy && act.some(r => r.rep)) out.push("반복 일정은 이 회차만 옮깁니다.");
      if (!copy && c2 === "cur" && rows.some((r, i) => per[i] && r.dn && per[i].e >= today)) out.push("완료 표시는 해제됩니다.");
      if (!copy && it.plan && per.every(Boolean)) out.push("지난 보고의 계획이라 전주 실시에는 '(연기)'로 남습니다.");
      $("#wk-mvn", box).textContent = out.join(" ");
      $("[data-act=ok]", box).textContent = copy ? "복사" : "이동";
    };
    wireSeg(box, "mv", note);
    rows.forEach((r, i) => {
      const s = $("#wk-mvs" + i, box), e = $("#wk-mve" + i, box), ck = $("#wk-mvc" + i, box);
      /* 시작일을 바꾸면 날수를 지켜 종료일도 따라간다 */
      let was = r.to.s;
      s.onchange = () => { if (e && isISO(s.value)) { e.value = isISO(was) && isISO(e.value) && e.value >= was ? addDays(s.value, dayNo(e.value) - dayNo(was)) : s.value; was = s.value; } note(); };
      if (e) e.onchange = note;
      if (ck) ck.onchange = () => { s.disabled = !ck.checked; if (e) e.disabled = !ck.checked; note(); };
    });
    note();
    $("[data-act=cancel]", box).onclick = closeModal;
    $("[data-act=ok]", box).onclick = () => {
      const per = read(), mode = segVal(box, "mv") === "copy" ? "copy" : "move";
      if (!per.some(Boolean)) { toast("옮길 일정을 골라 주세요.", true); return; }
      const bad = per.findIndex(p => p && (pl.org || p.s || p.e) && !mvIn(w, c2, { s: p.s, e: p.e || p.s }));
      if (bad >= 0) {
        const p = per[bad];
        toast(isISO(p.s) && isISO(p.e) && p.e < p.s ? "종료일이 시작일보다 빠릅니다." : lb + " 기간(" + md(f2) + " ~ " + md(t2) + ")에 드는 날짜로 정해 주세요.", true);
        $("#wk-mvs" + bad, box).focus();
        return;
      }
      const list = (inc) => { const x = report(w); return COLS.flatMap(y => x[y.id].items.filter(z => !!z.inc === inc).map(z => ({ k: y.id + "|" + z.key, t: clean(z.t) }))); }, had = list(true).map(z => z.k);
      const r = moveItem(w, c, key, { mode, per });
      closeModal();
      if (!r) { toast("옮기지 못했습니다. 화면을 새로 고친 뒤 다시 시도해 주세요.", true); SeMIS.renderView(); return; }
      /* 칸 수 · 한 장 분량에 맞추느라 다른 항목이 빠졌으면 알린다 */
      const gone = list(false).filter(z => z.k !== c + "|" + key && had.indexOf(z.k) >= 0);
      toast(lb + (mode === "copy" ? "에 복사했습니다." : c2 === "cur" ? "으로 옮겼습니다." : "로 옮겼습니다.") + (gone.length ? " 보고서 분량에 맞춰 " + gone.length + "건('" + gone[0].t + "'" + (gone.length > 1 ? " 등" : "") + ")은 빠졌습니다." : ""), false, { label: "되돌리기", run: () => { r.undo(); SeMIS.renderView(); } });
      SeMIS.renderView();
    };
  }
  /* 끌기 — 일정관리와 같은 방식(포인터 이벤트 · 끌림 그림). 마우스 · 펜만, 손가락은 화면 넘기기 그대로(고치기 창의 단추로 옮긴다) */
  let drag = null, dragAt = 0;
  const justDragged = () => Date.now() - dragAt < 300;
  function colAt(x, y) {
    let l = [];
    try { l = document.elementsFromPoint ? document.elementsFromPoint(x, y) || [] : []; } catch (e) { l = []; }
    for (const el of l) { const cell = el && el.closest ? el.closest("#wk-sheet .wk-c[data-col], #wk-sheet .wk-hc[data-col]") : null; if (cell) return cell.dataset.col; }
    return "";
  }
  function dragEnd() {
    const st = drag;
    drag = null;
    if (!st) return null;
    document.removeEventListener("pointermove", dragMove, true);
    document.removeEventListener("pointerup", dragUp, true);
    document.removeEventListener("pointercancel", dragEnd, true);
    document.removeEventListener("keydown", dragKey, true);
    if (st.ghost) st.ghost.remove();
    st.el.classList.remove("wk-drag");
    const s = $("#wk-sheet"); if (s) s.removeAttribute("data-drop");
    document.body.classList.remove("wk-dragging");
    if (st.moved) dragAt = Date.now();
    return st;
  }
  function dragMove(ev) {
    const st = drag;
    if (!st) return;
    if (!st.moved) {
      if (Math.abs(ev.clientX - st.x) + Math.abs(ev.clientY - st.y) < 6) return;   // 누르기(고치기)와 구분
      st.moved = true;
      st.el.classList.add("wk-drag");
      document.body.classList.add("wk-dragging");
      const g = document.createElement("div");
      g.className = "wk-ghost"; g.setAttribute("aria-hidden", "true");
      g.textContent = ($(".wk-tt", st.el) || st.el).textContent;
      document.body.appendChild(g);
      st.ghost = g;
    }
    if (ev.cancelable) ev.preventDefault();   // 글자 선택 막기
    st.ghost.style.transform = "translate(" + (ev.clientX + 12) + "px," + (ev.clientY + 10) + "px)";
    const c = colAt(ev.clientX, ev.clientY), to = c && c !== st.c ? c : "", s = $("#wk-sheet");
    if (s && st.to !== to) { if (to) s.dataset.drop = to; else s.removeAttribute("data-drop"); }
    st.to = to;
  }
  function dragUp(ev) {
    const st = dragEnd();
    if (!st || !st.moved) return;
    ev.stopPropagation();
    if (st.to && st.w === wk) moveForm(st.c, st.key);
  }
  function dragKey(ev) { if (ev.key === "Escape" && drag) { ev.stopPropagation(); dragEnd(); } }
  function wireDrag(root) {
    /* 그림 · 글의 브라우저 기본 끌기가 가로채지 않게 */
    $$(".wk-it[data-wki]", root).forEach(el => el.addEventListener("dragstart", (ev) => { if (drag) ev.preventDefault(); }));
    $$(".wk-it[data-wki]", root).forEach(el => el.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0 || (ev.pointerType && ev.pointerType !== "mouse" && ev.pointerType !== "pen") || ev.target.closest("a, button")) return;
      dragEnd();
      const i = el.dataset.wki.indexOf("|");
      drag = { el, w: wk, c: el.dataset.wki.slice(0, i), key: el.dataset.wki.slice(i + 1), x: ev.clientX, y: ev.clientY, moved: false, to: "", ghost: null };
      document.addEventListener("pointermove", dragMove, true);
      document.addEventListener("pointerup", dragUp, true);
      document.addEventListener("pointercancel", dragEnd, true);
      document.addEventListener("keydown", dragKey, true);
    }));
  }

  /* ── 아르고 — 읽기(argos_records weekly) · 쓰기(weekly_item) ── */
  const ST_WORD = { 완료: "done", 진행: "prog", 예정: "plan", 결과: "res", 지연: "late", 보류: "hold", 연기: "post", 취소: "cancel", 없음: "none" };
  function argoItem(it) {
    return { key: it.key, sec: SECS.find(s => s.id === it.c).label, title: clean(it.t), status: stLabel(it.st) || undefined,
      lines: detailLines(it.d).map(x => x.trim()).filter(Boolean), figures: it.figOn ? it.figs.length : undefined, pinned: it.sel === 1 || undefined, manual: !it.auto || undefined,
      planned: it.plan ? true : undefined };
  }
  function argoRows() {
    const nw = nowWeek();
    const weeks = new Set(Object.keys(store()).filter(w => isISO(w) && dowOf(w) === 0));
    [nw, addDays(nw, -7)].forEach(w => weeks.add(w));
    return Array.from(weeks).sort().reverse().slice(0, 12).map(w => {
      const rep = report(w);
      const col = (c) => rep[c].secs.flatMap(s => s.items).map(argoItem);
      const r = recOf(w);
      return { id: w, current: w === nw || undefined, prev_week: addDays(w, -7) + " ~ " + addDays(w, -1), week: w + " ~ " + addDays(w, 6),
        basis: basisOf(w), report_date: dueOf(w), stage: STAGE_LB[rep.stage], file: r && r.file ? r.file.name : undefined,
        saved: !!r || undefined, over_one_page: rep.over || undefined,
        prev: col("prev"), cur: col("cur"),
        left_out: COLS.flatMap(cc => rep[cc.id].out.filter(it => offCat(it) !== "off").slice(0, 12).map(it => ({ col: cc.id, key: it.key, title: clean(it.t), reason: it.out }))) };
    });
  }
  function argoPrep(inp) {
    const w = isISO(inp.week) ? weekOf(inp.week) : nowWeek();
    if (locked(w)) return { error: "마감한 보고입니다(" + dotYMD(dueOf(w)) + " 보고분) — 화면에서 [다시 열기] 뒤에 고칩니다." };
    const c = inp.col === "prev" || inp.col === "cur" ? inp.col : "";
    if (!c) return { error: "col(prev = 전주 실시 · cur = 금주 계획)이 필요합니다." };
    const p = {};
    const secIn = inp.sec != null ? (okSec(inp.sec) ? inp.sec : (SECS.find(s => s.label === inp.sec) || {}).id) : undefined;
    if (inp.sec != null && !secIn) return { error: "sec 는 sec · saf · etc(보안 · 안전 · 기타)입니다." };
    if (secIn) p.c = secIn;
    if (inp.title != null) { const t = clean(inp.title).replace(/\s*\((완료|진행|예정|결과|지연|보류|연기|취소)\)\s*$/, ""); if (!t) return { error: "제목(title)이 비었습니다." }; p.t = t.slice(0, 200); }
    if (inp.lines != null) {
      const ls = Array.isArray(inp.lines) ? inp.lines : String(inp.lines).split(/\r?\n/);
      if (!ls.every(x => typeof x === "string")) return { error: "lines 는 글(줄바꿈 구분)이어야 합니다." };
      p.d = ls.map(x => clean(scrub(x))).filter(Boolean).join("\n").slice(0, 3000);
    }
    if (inp.status != null) {
      const s = inp.status === "auto" ? "" : ST_WORD[inp.status] || inp.status;
      if (s !== "" && !okSt(s)) return { error: "status 는 auto · done · prog · plan · res · late · hold · post · cancel · none 입니다." };
      p.s = s;
    }
    if (inp.include != null) {
      const m = { auto: 0, pin: 1, hide: -1 };
      if (!(inp.include in m)) return { error: "include 는 auto · pin · hide 입니다." };
      p.sel = m[inp.include];
    }
    const rep = report(w);
    const lab = COLS.find(x => x.id === c).short + " · " + dotYMD(dueOf(w)) + " 보고";
    if (inp.key) {
      const it = findItem(rep[c], String(inp.key));
      if (!it) return { error: "항목을 찾지 못했습니다(key 확인 — argos_records weekly): " + String(inp.key).slice(0, 60) };
      if (inp.remove === true) {
        if (it.auto) return { error: "일정 · 할 일에서 온 항목은 지울 수 없습니다 — include hide 로 보고서에서 뺍니다." };
        return { w, c, it, remove: true, lines: [lab, "삭제: " + clean(it.t)] };
      }
      if (!Object.keys(p).length) return { error: "바꿀 칸이 없습니다." };
      const ch = [];
      if (p.c) ch.push("분류 → " + SECS.find(s => s.id === p.c).label);
      if (p.t) ch.push("제목 → " + p.t);
      if (p.d != null) ch.push("세부 " + detailLines(p.d).length + "줄");
      if (p.s !== undefined) ch.push("상태 → " + (p.s === "" ? "자동" : p.s === "none" ? "표시 안 함" : ST[p.s].label));
      if (p.sel !== undefined) ch.push(p.sel === 1 ? "꼭 넣기" : p.sel === -1 ? "보고서에서 빼기" : "자동 선별");
      return { w, c, it, p, lines: [lab, clean(it.t)].concat(ch) };
    }
    if (inp.remove === true) return { error: "지울 항목의 key 가 필요합니다." };
    if (!p.c || !p.t) return { error: "새 항목은 sec(분류)와 title(제목)이 필요합니다." };
    return { w, c, p, isNew: true, lines: [lab, "추가 · " + SECS.find(s => s.id === p.c).label + " — " + p.t].concat(p.d ? detailLines(p.d).map(x => x.trim()) : []) };
  }
  function argoRun(x) {
    let key;
    if (x.remove) { delItem(x.w, x.c, x.it.id); key = x.it.key; }
    else if (x.isNew) {
      const id = addItem(x.w, x.c, { c: x.p.c, t: x.p.t, d: x.p.d || "", s: x.p.s });
      key = "m:" + id;
      if (x.p.sel === -1) setItem(x.w, x.c, key, { sel: -1 });
    } else { setItem(x.w, x.c, x.it.key, x.p); key = x.it.key; }
    wk = x.w;
    return { lines: x.lines, go: [{ label: TITLE, route: MOD }], result: { week: x.w, col: x.c, key, removed: x.remove || undefined },
      log: "weekly_item " + x.w + " " + x.c + " " + key + (x.remove ? " 삭제" : x.isNew ? " 추가" : " 고침") };
  }

  SeMIS.registerModule(MOD, { title: TITLE, render });
  /* 통합 검색 — 저장한 주의 항목 제목 */
  if (window.SemisSearch) SemisSearch.register({
    id: MOD, group: TITLE, ico: "notes", module: MOD,
    items: () => Object.keys(store()).filter(isISO).sort().reverse().map(w => {
      const r = recOf(w);
      const ts = [];
      COLS.forEach(c => { const o = colOwn(r, c.id); if (!o) return; arrOf(o.add).forEach(m => m && ts.push(m.t)); Object.values(isObj(o.ov) ? o.ov : {}).forEach(x => isObj(x) && x.t && ts.push(x.t)); });
      return { title: TITLE + " " + mmdd(w) + "~" + mmdd(addDays(w, 6)), sub: PART + (r && r.by ? " · " + r.by : ""), text: ts, route: MOD, pick: () => { wk = w; scr = "rep"; } };
    })
  });
  window.SemisDeep = window.SemisDeep || {};
  window.SemisDeep[MOD] = () => { wk = ""; scr = "rep"; };
  window.SemisWeekly = {
    SECS, COLS, ST, KF_COLS, WRAP, MAX_ITEMS, PAGE_ROWS, FIG_ROWS, PIC_MAX, figBands,
    weekOf, rangeOf, occs, autoItems, classify, memoOf, ptPieces, whenText, splitPlace, tidyTitle, tkey, htmlBits, sentence, scrub,
    colView, colSrc, report, figsOf, setItem, addItem, delItem, placeAt, mutate, mvPlan, moveItem, moveForm, whenIn, whenSwap,
    stdLine, detailLines, textW, wrap, colLines, sheetRows, bookParts, xlsxBytes, fileName, reportHTML, hdrText, vizSVG, vizDims, vzFold, figRows, cellText, fitDoc, gaejo, tighten, shortPt, unclip, bossD, mergeRule, mergeForm, pathStrip, junk, memoPts, sumBlock, aiNeed, polishOne, cleanViz, vizOf, vizAs,
    editForm, addForm, exportXlsx, polishItems, draftAll, draftList, draftRows, draftApply, splitItem, joinItems, caseIndex, memoText, aiPayload, aiClean, aiCall,
    argoRows, argoPrep, argoRun,
    basisOf, dueOf, nowWeek, stageOf, locked, planOf, spanOf, fixWeek, closeWeek, reopenWeek, refile, autoKeep, shelfRows, storeXlsx, reloadItem, keepItem, backItem, memoPts,
    setToday(t) { fixedToday = isISO(t) ? t : ""; },
    setWeek(w) { wk = isISO(w) ? weekOf(w) : ""; },
    get week() { return ensureWk(); }
  };
})();
