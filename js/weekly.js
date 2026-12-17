/* 주간업무보고 — 일정관리(일정 · 할 일 · 점검 기한 · 교육 전파)에 회의록 · 수검 · 안전점검 · 접수 카운터 요약을 붙여 엮는 안전보안파트 임원 보고.
   칸(전주 실시 · 금주 계획)마다 중요도 순 1~5개 · A4 한 장 · 제목 끝 상태 괄호 · 사진 · 작은 표/그래프, 팀 양식(KF 시트) 엑셀 · A4 인쇄.
   SeMIS.data.weeklyReports = { "YYYY-MM-DD"(금주 일요일): { prev, cur, at, by } }
     칸(prev = 전주 실시 · cur = 금주 계획) = { own: true, ov{ 자동 항목 키: 고친 칸 }, add[{ id, …고친 칸 }] }
     고친 칸: c = sec | saf | etc · t = 제목 · d = 세부 줄(줄바꿈) · o = 순서 · s = 상태(done prog plan res late hold none — 없으면 자동)
             sel = 1 꼭 넣기 | -1 뺌(없으면 중요도로 고름) · img = [{ url, name }] 그림(없으면 자동, [] = 그림 없음)
             viz(표 · 그래프) = 없으면 자동 | false 넣지 않음 | { k } 자동 자료를 그 모양(rank 가로 막대 · split 나눈 막대 · meter 비율)으로 | { k, title, sub, rows[{label,v}] | ok, n } 직접 넣은 값
     옛 자료의 c = "off" 는 sel = -1 로 읽는다.
   자동 항목 키: a:<제목> 일정(같은 제목 회차 묶음) · g:spb 특별보안검색 묶음 · t:<id> 할 일 · sl:<양식> 점검 기한 · sld 일일 점검 · ln:<id> 교육 전파 · x:safety 안전점검
   전주 칸은 고치기 전까지 지난주 보고의 금주 칸(같은 날짜 범위)을 이어받는다(상태는 다시 계산). */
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
    res: { label: "결과", rgb: "6D28D9" }, late: { label: "지연", rgb: "B91C1C" }, hold: { label: "보류", rgb: "A16207" }
  };
  const ST_IDS = Object.keys(ST);
  /* 선별 — 칸마다 5개까지 · 엑셀 A4 세로 57% 한 장(18pt 행 약 76줄 — 여유를 두어 72) */
  const MAX_ITEMS = 5;
  const PAGE_ROWS = 72;
  const FIG_ROWS = 6;            // 그림 · 표 띠 = 6행(108pt)
  const FIG_PX = 144;            // 띠 높이(px, 96dpi)
  const ROW_PX = 24;             // 엑셀 한 행(18pt)
  const MIN_SCORE = 0;           // 이보다 낮은 항목(회색 · 반복 · 일상 점검)은 자리가 남아도 넣지 않는다 — 칸이 비면 하나는 넣는다
  const SEC_SCORE = 10;          // 분류마다 하나를 먼저 넣는 문턱(이보다 낮으면 다른 분류의 중요한 항목이 먼저)
  /* 분류 낱말 — 제목은 2점, 메모는 1점(최대 2점). 같으면 분야별 담당(접수 카운터) → 제목에서 먼저 나온 쪽 */
  const SEC_RE = /보안|검색|경찰|k-?9|테러|위협|위해물품|출입|경비|프로에스콤|proscom|\btsa\b|ncsp|acc3|\baeo\b|\bssi\b|x-?ray|\betd\b|cctv|서지항|서항청|항공청|acmr|\bipo\b|정보보호|\bdlp\b|\bcsd\b|상용화주|\bbup\b|\bta\b|셔터/gi;
  const SAF_RE = /안전|위험성|위험물|소방|화재|재해|보건|산업|관리감독자|작업환경|순회점검|비상조치|리튬|배터리|지게차|\bgse\b|\bsms\b|iosa|\bism\b|우기|혹한기|협의체|현지적응|추락|낙하|보호구/gi;
  /* 근태 · 개인 일정 — 기본은 보고서에서 빼 두고 '보고서에 넣지 않은 항목'에서 골라 넣는다. 노랑 = 연차 등 휴무 색 */
  const LEAVE_RE = /연차|반차|휴가|휴무|대체휴|당직|회식|점심|저녁|식사|외식|송년|동아리|모임|생일|병가|조퇴|외출|경조/;
  /* 임원 보고 중요도 낱말 — A 당국 · 사고 · 위반, B 의사결정 · 대외 기관, C 일반 업무 */
  const IMP_A = /수검|감독|감사|국토부|국토교통부|항공청|\btsa\b|acc3|iosa|사고|위반|적발|위해물품|테러|비상|재해|화재|침입|도난|분실|장애/i;
  const IMP_B = /협의회|간담회|위원회|회의|방문|개정|규정|계약|예산|품의|결재|공문|보고|훈련|설명회|협의|면담|인증|심사|평가|경찰|합동|세관|출입국|군부대|공항공사/i;
  const IMP_C = /점검|교육|설치|교체|도입|개선|구축|정비|시행|실시/i;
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
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, " ")
    .replace(/(\+?\d{1,3}[\s.-])?\(?0?\d{1,3}\)?[\s.-]\d{3,4}[\s.-]\d{4}/g, " ")
    .replace(/근태계\s*문서번호\s*\d+/g, " ");
  /* 첫 문장(보고 한 줄) — 길면 낱말 경계에서 자른다 */
  function sentence(s, max) {
    max = max || 70;
    let t = clean(scrub(String(s || "").split(/\n/).find(x => clean(x)) || ""));
    const m = /^(.+?(?:다|함|음|임|됨|요|정)\.)(\s|$)/.exec(t);
    if (m) t = m[1];
    if (t.length > max) { const cut = t.slice(0, max); const sp = cut.lastIndexOf(" "); t = (sp > max * 0.6 ? cut.slice(0, sp) : cut) + "…"; }
    return t;
  }

  /* ── 주 · 칸 ── */
  function rangeOf(wk, c) { return c === "prev" ? [addDays(wk, -7), addDays(wk, -1)] : [wk, addDays(wk, 6)]; }
  const hdrText = (wk, c) => { const [f, t] = rangeOf(wk, c); return (c === "prev" ? COLS[0] : COLS[1]).label + " (" + md(f) + " ~ " + md(t) + ")"; };
  const fileName = (wk) => TITLE + mmdd(wk) + "~" + mmdd(addDays(wk, 6)) + "_" + PART + ".xlsx";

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
    if (m) return "지적 사항 조치: " + (m[1].length > 40 ? m[1].slice(0, 40) + "…" : m[1]);
    m = /^\[(?:할 일|점검|교육)\]\s*(.+)$/.exec(s);
    return m ? m[1] : s;
  }
  const tkey = (title) => String(title || "").toLowerCase().replace(/[\s[\](){}<>「」『』【】·•.,:;!?'"`~_\-/\\|]+/g, "");
  function areaSets() {
    const dk = D().desk, a = dk && isObj(dk.cfg) && isObj(dk.cfg.areas) ? dk.cfg.areas : {};
    return { sec: new Set(splitNames(a.security)), saf: new Set(splitNames(a.safety).concat(splitNames(a.industrial), splitNames(a.dg))) };
  }
  function classify(evs) {
    const title = evs.map(e => clean(e.title)).join(" ");
    if (evs.some(e => e.color === "yellow") || LEAVE_RE.test(title)) return { c: "off", why: "근태 · 개인 일정" };
    const strip = (s) => s.replace(/안전\s*보안\s*파트/g, " ");
    const tt = strip(title), mm = strip(evs.map(e => String(e.memo || "")).join(" "));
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
  /* 메모 · 공문 요지 — 경영진이 읽을 핵심만. 인사말 · 연락처 · 링크 · 이미 줄에 있는 일시 · 장소 · 담당은 빼고, 끝말은 개조식(명사형)으로, 한 줄(약 36자)에 맞춘다 */
  const SUM_MAX = 3, SUM_LEN = 36;
  const SUM_SKIP = /^(안녕하|수고|감사|고맙|이상입니다|참고\s*(바랍|부탁|하시)|확인\s*부탁|잘\s*부탁|첨부\s*(파일)?\s*(참조|참고)|아래와\s*같이|다음과\s*같이|별첨\s*참조)/;
  const SUM_LABEL = /^(일시|일자|날짜|시간|시각|장소|담당|담당자|참석|참석자|연락처|전화|문의|첨부|비고|기간|기한)\s*[:：]/;
  function gaejo(s) {
    let t = clean(s).replace(/^([-–·•*▶▷►◆◇■□○●◦※✔✓>]+|\(?\d{1,2}[.)]|[①-⑳]|[가-하][.)])\s*/, "").replace(/[.。…!]+$/, "");
    t = t.replace(/(요청|부탁|안내|공유|보고|말씀)\s*드립니다$/, "$1").replace(/드립니다$/, "드림")
      .replace(/(이었|였)습니다$/, "").replace(/입니다$/, "")
      .replace(/(하였|했)습니다$/, "함").replace(/합니다$/, "함")
      .replace(/(되었|됐)습니다$/, "됨").replace(/됩니다$/, "됨")
      .replace(/있습니다$/, "있음").replace(/없습니다$/, "없음").replace(/바랍니다$/, "바람").replace(/겠습니다$/, "할 예정");
    return clean(t);
  }
  function shortPt(s, max) {
    max = max || SUM_LEN;
    let t = gaejo(s);
    if (t.length > max) { const cut = t.slice(0, max); const sp = cut.lastIndexOf(" "); t = (sp > max * 0.6 ? cut.slice(0, sp) : cut) + "…"; }
    return t;
  }
  const squash = (s) => String(s || "").replace(/[\s·,.()\[\]「」'"-]/g, "").toLowerCase();
  /* 메모 글 → 요점(앞에서부터, 이미 보고서 줄 · 제목에 있는 말은 건너뜀) */
  function memoPts(raw, b, n) {
    const have = [b.t0].concat(b.lines).map(squash).join("|");
    const out = [];
    String(scrub(raw || "")).split(/\n+/).forEach(line => {
      clean(line).split(/(?<=[다음함됨임요]\.)\s+/).forEach(x0 => {
        if (out.length >= n) return;
        const x = clean(x0);
        if (!x || x.length < 4 || SUM_SKIP.test(x) || SUM_LABEL.test(x) || !/[가-힣A-Za-z]{2}/.test(x)) return;
        const t = shortPt(x), q = squash(t.replace(/…$/, ""));
        if (q.length < 3 || have.indexOf(q) >= 0 || out.some(y => squash(y) === squash(t))) return;
        out.push(t);
      });
    });
    return out;
  }
  /* 맨 아래 줄 묶음 — 하나면 한 줄, 둘 이상이면 머리 줄 + ○ */
  const sumBlock = (pts) => (!pts || !pts.length ? [] : pts.length === 1 ? ["□ (주요 내용): " + pts[0]] : ["□ (주요 내용)"].concat(pts.map(p => "○ " + p)));
  /* 일정 메모 — 연락처 · 주소 · 근태 문서번호는 빼고 참고로만(보고서에 자동으로 넣지 않음) */
  function memoOf(evs) {
    const e = evs.find(x => clean(x.memo));
    if (!e) return "";
    return scrub(e.memo)
      .replace(/수검 대응 센터에서 관리되는 일정입니다\.?/g, " ")
      .split(/\n+/).map(clean).filter(Boolean).slice(0, 8).join("\n").slice(0, 600);
  }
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
  const docName = (n) => clean(String(n || "").replace(/\.[A-Za-z0-9]{1,5}$/, "").replace(/^[a-z0-9]{12,24}_/, ""));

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
      st0: "plan", bonus: 0, res: false, rep: false, sum: [], cont: false };
  }
  /* 6하 줄 — 자동으로 넣는 줄(lines)은 일시 · 장소 포함 4줄까지, 나머지는 고치기 창 '더 넣을 수 있는 내용' */
  function put(b, k, x, auto) {
    x = clean(x);
    if (!x) return;
    const line = "□ (" + k + "): " + x;
    if (b.lines.indexOf(line) >= 0 || b.facts.indexOf(line) >= 0) return;
    if (auto && b.lines.length < 4) b.lines.push(line); else b.facts.push(line);
  }
  function schedItems(from, to, col, today, ix, hide) {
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
      const mp = evs.map(e => /^\s*장소\s*[:：]\s*(.+)$/m.exec(String(e.memo || ""))).find(Boolean);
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
          put(b, "내용", sentence(au.f.text, 70), true);
          if (au.f.owner) put(b, "담당", au.f.owner, false);
        } else {
          put(b, "기관", [a.org, a.kind].filter(Boolean).join(" · "), true);
          if (a.scope) put(b, "범위", sentence(a.scope, 60), false);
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
        if (ds.length) { put(b, "결정", sentence(ds[0].task, 60) + (ds.length > 1 ? " 외 " + (ds.length - 1) + "건" : ""), true); b.res = true; }
        if (att.length) {
          const orgs = Array.from(new Set(att.map(x => clean(x.org)).filter(Boolean)));
          put(b, "참석", att.length + "명" + (orgs.length ? " — " + orgs.slice(0, 4).join(" · ") + (orgs.length > 4 ? " 등" : "") : ""), !ds.length);
        }
        ds.slice(1, 4).forEach(x => put(b, "결정", sentence(x.task, 70), false));
        b.bonus += 8;
      }
      /* 접수 카운터로 올린 공문 — AI 요약 첫 문장 */
      const dk = deskOf(ix, uniq[0].e, bits.links);
      if (dk) { b.sum.push("공문: " + shortPt(sentence(dk.summary, 200), SUM_LEN)); b.bonus += 8; }
      if (b.docs.length) { put(b, "근거", docName(b.docs[0].name), !dk && !au && !mn); b.bonus += 4; }
      /* 안전점검 진행결과 — 전주 칸의 안전점검 일정에 붙인다(없으면 따로 한 항목) */
      /* 일정 이름이 점검이거나, 안전점검 결과 엑셀(안전점검 진행결과로 가져오는 그 파일 — 파일 이름에 순회 · 안전점검 등)을 붙인 일정이면 그 일정에 붙여 한 항목으로 */
      const safeDoc = b.docs.some(d => /\.xls[xm]?$/i.test(String(d.name || d.url)) && SAFE_CHK_RE.test(docName(d.name || d.url)));
      /* 손으로 뺀 일정에는 붙이지 않는다 — 그때는 따로 한 항목(빼기로 겹친 것을 정리한 경우) */
      if (safe && !safeUsed && (SAFE_CHK_RE.test(b.t0) || safeDoc) && !(hide && hide.has(key))) { safeFacts(b, safe); safeUsed = true; }
      if (b.who.length) put(b, "담당", b.who.join(", "), false);
      if (b.memo) b.memo.split("\n").filter(x => !/^장소\s*[:：]/.test(x)).slice(0, 3).forEach(x => put(b, "메모", x, false));
      if (b.memo) b.sum.push(...memoPts(b.memo, b, SUM_MAX - b.sum.length));
      /* 상태 */
      const allDone = uniq.every(o => o.dn);
      if (au && au.f) b.st0 = au.f.status === "done" ? "done" : (au.f.due && au.f.due < today) || col === "prev" ? "late" : "plan";
      else if (allDone) b.st0 = "done";
      else if (col === "prev") b.st0 = uniq.some(o => o.en > to) ? "prog" : "done";
      else if (uniq.some(o => o.s < from) || (uniq.some(o => o.s <= today) && uniq.some(o => o.en >= today))) b.st0 = "prog";
      else b.st0 = uniq.every(o => o.en < today) ? "done" : "plan";
      if (b.st0 === "done" && b.res) b.st0 = "res";
      /* 전주에 시작해 금주까지 이어지고 아직 안 끝난 일 — 금주 칸에 싣는다(report 의 이어짐 규칙) */
      b.cont = col === "cur" && b.st0 === "prog" && !allDone && uniq.some(o => o.s < from);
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
      const cl = classify([{ title: t.t, memo: t.memo, color: "", assignee: arrOf(t.who).join(",") }]);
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
      if (ln && clean(ln.x)) put(b, t.done ? "결과" : "진행", sentence(ln.x, 70), true);
      if (t.memo) scrub(t.memo).split(/\n+/).map(clean).filter(Boolean).slice(0, 3).forEach(x => put(b, "메모", x, false));
      if (b.who.length) put(b, "담당", b.who.join(", "), false);
      b.memo = t.memo ? clean(scrub(t.memo)).slice(0, 300) : "";
      if (t.memo) b.sum = memoPts(t.memo, b, SUM_MAX);
      if (t.file && t.file.url && FILE_RE.test(t.file.url)) b.docs.push({ url: t.file.url, name: t.file.name || "" });
      const late = !t.done && t.due < today;
      b.st0 = t.done ? "done" : late || col === "prev" ? "late" : ns.length ? "prog" : "plan";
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
      b.st0 = done ? (b.res ? "res" : "done") : late || col === "prev" ? "late" : "plan";
      b.bonus += done ? -10 : 0;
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
      b.st0 = x.done ? "done" : x.start <= today && today <= x.end ? "prog" : col === "prev" ? (x.end > to ? "prog" : "done") : x.start < from ? "prog" : "plan";
      b.cont = col === "cur" && !x.done && x.start < from;
      b.bonus += 4;
      return b;
    });
  }
  function scoreOf(b, col) {
    const t = b.t0 + " " + b.lines.join(" ");
    let s = IMP_A.test(t) ? 25 : IMP_B.test(t) ? 12 : IMP_C.test(t) ? 6 : 0;
    s += b.bonus;
    s += b.st0 === "late" ? 18 : b.st0 === "res" ? 8 : b.st0 === "prog" ? 4 : b.st0 === "done" && col === "prev" ? 3 : 0;
    if (b.pics.length) s += 4;
    if (b.viz) s += 6;
    if (b.docs.length) s += 2;
    s += Math.min(6, Math.max(0, b.lines.length + (b.sum.length ? 1 : 0) - 1) * 2);
    return s;
  }
  function autoItems(from, to, col, hide) {
    col = col === "prev" ? "prev" : "cur";
    const today = todayISO(), ix = deskIdx();
    const items = schedItems(from, to, col, today, ix, hide).concat(taskItems(from, to, col, today), seclogItems(from, to, col, today), learnItems(from, to, col, today));
    items.forEach(b => { b.d0 = b.lines.concat(sumBlock(b.sum)).join("\n"); b.score = scoreOf(b, col); });
    return items.sort((a, b) => a.first.localeCompare(b.first) || a.t0.localeCompare(b.t0, "ko"));
  }

  /* ── 저장 자료 ── */
  const store = () => (isObj(D()[KEY]) ? D()[KEY] : {});
  const recOf = (wk) => (isObj(store()[wk]) ? store()[wk] : null);
  const colOwn = (r, c) => (r && isObj(r[c]) && r[c].own ? r[c] : null);
  const okSec = (c) => SEC_IDS.indexOf(c) >= 0;
  const okSt = (s) => ST_IDS.indexOf(s) >= 0 || s === "none";
  const num = (v) => (typeof v === "number" && isFinite(v) ? v : null);
  const picList = (v) => (Array.isArray(v) ? v.filter(p => isObj(p) && typeof p.url === "string" && FILE_RE.test(p.url)).slice(0, 2).map(p => ({ url: p.url, name: String(p.name || "") })) : null);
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
  /* 칸의 모든 후보 = 자동 항목(+ 고친 값) + 직접 넣은 항목 */
  function colView(wk, c) {
    const [from, to] = rangeOf(wk, c);
    const src = colSrc(wk, c);
    /* 이어지는 일은 지난주 '금주 계획'에서 고친 제목 · 내용 · 꼭 넣기를 이어받는다(이 칸에서 고치기 전까지, 상태는 새로 계산) */
    /* 이번 주 전주 칸(왼쪽)에서 고친 값이 먼저 — 없으면 지난주 금주 계획(전주 칸이 이어받기 전 그대로) */
    const last = c === "cur" ? colOwn(recOf(addDays(wk, -7)), "cur") : null, left = c === "cur" ? colSrc(wk, "prev").ov : null;
    const items = [];
    const hide = new Set(Object.keys(src.ov).filter(k => isObj(src.ov[k]) && (src.ov[k].sel === -1 || src.ov[k].c === "off")));
    autoItems(from, to, c, hide).forEach((a, i) => {
      let o = isObj(src.ov[a.key]) ? src.ov[a.key] : null, inhOv = null;
      const from0 = a.cont && !o ? (left && isObj(left[a.key]) ? left[a.key] : last && isObj(last.ov) && isObj(last.ov[a.key]) ? last.ov[a.key] : null) : null;
      if (from0) { inhOv = clone(from0); delete inhOv.s; delete inhOv.o; o = inhOv; }
      o = o || {};
      let sel = o.sel === 1 || o.sel === -1 ? o.sel : 0;
      if (o.c === "off" && !sel) sel = -1;
      const cat = okSec(o.c) ? o.c : a.c0 === "off" ? "etc" : a.c0;
      const s = okSt(o.s) ? o.s : "";
      items.push({ key: a.key, auto: true, base: a, c: cat, t: typeof o.t === "string" ? o.t : a.t0, d: typeof o.d === "string" ? o.d : a.d0,
        o: num(o.o), seq: i, ed: typeof o.t === "string" || typeof o.d === "string", s, st: s === "none" ? "" : s || a.st0, sel,
        img: picList(o.img), viz: vizOf(o.viz, a.viz), vzRaw: o.viz, score: a.score, inhOv });
    });
    src.add.forEach((m, i) => {
      if (!isObj(m) || !m.id || !okSec(m.c)) return;
      const s = okSt(m.s) ? m.s : "";
      items.push({ key: "m:" + m.id, id: m.id, auto: false, base: null, c: m.c, t: String(m.t || ""), d: String(m.d || ""), o: num(m.o), seq: 1e4 + i, ed: false,
        s, st: s === "none" ? "" : s || (c === "prev" ? "done" : "plan"), sel: m.sel === -1 ? -1 : 0, img: picList(m.img), viz: vizOf(m.viz, null), vzRaw: m.viz, score: 1000 });
    });
    return { wk, c, from, to, inh: src.inh, items };
  }
  const findItem = (v, key) => (v.items || v.all || []).find(x => x.key === key) || null;

  /* ── 선별 · 한 장 맞춤 ── */
  /* 그림 띠 = 사진(자동은 2장 — 표가 있으면 1장, 개선 전후 한 쌍은 그대로 · 직접 고르면 2장까지) + 표 · 그래프 1개 */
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
  function pickCol(v) {
    v.items.forEach(it => {
      it.inc = false; it.out = ""; it.forced = it.sel === 1 || (!it.auto && it.sel !== -1);
      it.figs = figsOf(it); it.figOn = it.figs.length > 0;
      if (it.sel === -1) it.out = it.auto && it.base.c0 === "off" ? it.base.why : "직접 뺌";
      else if (it.auto && it.base.c0 === "off" && it.sel !== 1) it.out = it.base.why;
      /* 이어짐 — 전주 칸에서는 빼고(금주 칸에 실림), 금주 칸에서는 꼭 넣기처럼(중요도 낮음 · 근태는 제외) */
      if (it.carry && v.c === "prev") { it.out = "금주로 이어짐"; it.forced = false; }
      else if (it.carry && v.c === "cur" && !it.out && it.score >= MIN_SCORE) it.forced = true;
    });
    const forced = v.items.filter(it => it.forced);
    const pool = v.items.filter(it => !it.forced && !it.out).sort(rankSort);
    const chosen = forced.slice();
    /* 분류마다 하나(중요도 충분할 때) → 나머지는 점수 순 */
    SEC_IDS.map(sid => pool.find(x => x.c === sid && x.score >= SEC_SCORE)).filter(Boolean).sort(rankSort).forEach(x => {
      if (chosen.length < MAX_ITEMS && !chosen.some(y => y.c === x.c)) chosen.push(x);
    });
    pool.forEach(x => { if (chosen.length < MAX_ITEMS && chosen.indexOf(x) < 0 && x.score >= MIN_SCORE) chosen.push(x); });
    if (!chosen.length && pool.length) chosen.push(pool[0]);
    chosen.forEach(x => { x.inc = true; });
    pool.forEach(x => { if (!x.inc) x.out = x.score < MIN_SCORE ? "중요도 낮음" : "칸마다 " + MAX_ITEMS + "개까지"; });
  }
  /* 분류 안 순서 — 직접 정한 순서(o) → 중요도 */
  function arrange(v) {
    const rank = v.items.slice().sort(rankSort);
    const ord = (x) => (x.o != null ? x.o : 1e5 + rank.indexOf(x) * 10);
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
    const steps = [
      () => order().find(o => o.x.figOn && o.v.items.filter(y => y.inc).sort(rankSort).indexOf(o.x) >= 3),
      () => order().find(o => o.v.items.filter(y => y.inc && y.c === o.x.c).length > 1),
      () => order().find(o => o.x.figOn),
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
  function report(wk) {
    const rep = { wk, prev: colView(wk, "prev"), cur: colView(wk, "cur") };
    /* 이어짐: 전주에 시작해 금주까지 이어지고 안 끝난 자동 항목(전주 칸 상태가 '진행'이고 손으로 다른 상태를 정하지 않은 것) */
    const cont = new Set(rep.cur.items.filter(x => x.auto && x.base.cont).map(x => x.key));
    rep.prev.items.forEach(x => { x.carry = !!(x.auto && x.base.st0 === "prog" && (!x.s || x.s === "prog") && cont.has(x.key)); });
    const pv = new Map(rep.prev.items.filter(x => x.auto).map(x => [x.key, x]));
    rep.cur.items.forEach(x => { const p = pv.get(x.key); x.carry = !!(x.auto && x.base.cont && !(p && p.s && p.s !== "prog")); });
    COLS.forEach(cc => pickCol(rep[cc.id]));
    fitPage(rep);
    COLS.forEach(cc => arrange(rep[cc.id]));
    rep.secIds = secsShown(rep.prev, rep.cur);
    rep.rows = sheetRows(rep);
    rep.over = rep.rows.length > PAGE_ROWS;
    return rep;
  }

  /* 쓰기 — 칸을 처음 고칠 때 이어받은 내용을 그 칸에 복사해 둔다 */
  function mutate(wk, c, fn) {
    if (!isObj(D()[KEY])) D()[KEY] = {};
    const all = D()[KEY];
    if (!isObj(all[wk])) all[wk] = {};
    const r = all[wk];
    if (!colOwn(r, c)) { const s = colSrc(wk, c); r[c] = { own: true, ov: clone(s.ov) || {}, add: clone(s.add) || [] }; }
    const col = r[c];
    if (!isObj(col.ov)) col.ov = {};
    if (!Array.isArray(col.add)) col.add = [];
    fn(col);
    Object.keys(col.ov).forEach(k => { if (!isObj(col.ov[k]) || !Object.keys(col.ov[k]).length) delete col.ov[k]; });
    r.at = new Date().toISOString(); r.by = me();
    SeMIS.save();
  }
  /* 항목 고치기 — 자동 항목은 일정에서 만든 값과 다를 때만 저장(같으면 원본이 바뀔 때 따라감)
     p: c · t · d · s("" = 자동) · sel(0 · 1 · -1) · img(null = 자동 · [] · [{url,name}]) · viz(null = 자동 · false · { k … }) · pos · restore */
  function setItem(wk, c, key, p) {
    const v0 = colView(wk, c), it = findItem(v0, key);
    if (!it) return false;
    mutate(wk, c, col => {
      if (it.auto) {
        const o = Object.assign({}, isObj(col.ov[key]) ? col.ov[key] : it.inhOv || {});
        const b = it.base;
        if (o.c === "off") { delete o.c; if (o.sel == null) o.sel = -1; }
        if (p.c !== undefined && okSec(p.c)) { if (p.c === b.c0 || (b.c0 === "off" && p.c === "etc")) delete o.c; else o.c = p.c; }
        if (p.t !== undefined) { if (p.t === b.t0) delete o.t; else o.t = p.t; }
        if (p.d !== undefined) { if (p.d === b.d0) delete o.d; else o.d = p.d; }
        if (p.restore) { delete o.t; delete o.d; }
        if (p.s !== undefined) { if (okSt(p.s)) o.s = p.s; else delete o.s; }
        if (p.sel !== undefined) { if (p.sel === 1 || p.sel === -1) o.sel = p.sel; else delete o.sel; }
        if (p.img !== undefined) { if (p.img === null) delete o.img; else o.img = picList(p.img) || []; }
        if (p.viz !== undefined) { const z = p.viz === false ? null : cleanViz(p.viz); if (p.viz === false) o.viz = false; else if (z) o.viz = z; else delete o.viz; }
        col.ov[key] = o;
      } else {
        const m = col.add.find(x => x && x.id === it.id);
        if (!m) return;
        if (p.c !== undefined && okSec(p.c)) m.c = p.c;
        if (p.t !== undefined) m.t = p.t;
        if (p.d !== undefined) m.d = p.d;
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
        if (x.auto) col.ov[x.key] = Object.assign({}, isObj(col.ov[x.key]) ? col.ov[x.key] : {}, { o });
        else { const m = col.add.find(y => y && y.id === x.id); if (m) m.o = o; }
      });
    });
  }
  function addItem(wk, c, p) {
    const v = report(wk)[c], sec = v.secs.find(s => s.id === p.c);
    const id = uid();
    const rec = { id, c: p.c, t: p.t, d: p.d || "", o: sec.items.reduce((mx, x) => Math.max(mx, x.o != null ? x.o : (sec.items.indexOf(x) + 1) * 10), 0) + 10 };
    if (okSt(p.s)) rec.s = p.s;
    if (p.img && p.img.length) rec.img = picList(p.img);
    const z = cleanViz(p.viz);
    if (z && vzHasVals(z)) rec.viz = z;
    mutate(wk, c, col => { col.add.push(rec); });
    return id;
  }
  function delItem(wk, c, id) { mutate(wk, c, col => { col.add = col.add.filter(x => !(x && x.id === id)); }); }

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
  const VZ_KINDS = ["rank", "split", "meter"];
  const VZ_LB = { rank: "가로 막대", split: "나눈 막대", meter: "비율", days: "요일 칸" };
  const vzHasVals = (z) => (z.k === "meter" ? z.n != null : !!z.rows);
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
    if (z.k === "days") { const c = arrOf(z.days), m = (st) => c.filter(x => x && x.st === st).length; return [{ label: "기록", v: m("ok") }, { label: "누락", v: m("miss") }, { label: "예정", v: m("wait") }].filter(r => r.v > 0); }
    return vzRows(z).map(r => ({ label: r.label, v: r.v }));
  }
  function vizAs(z, k) {
    if (!z) return null;
    if (z.k === k) return clone(z);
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
  function vizOf(raw, auto) {
    if (raw === false) return null;
    const z = cleanViz(raw);
    if (!z) return auto || null;
    if (!vzHasVals(z)) {
      const cv = auto ? vizAs(auto, z.k) : null;
      if (!cv) return null;
      if (z.title) cv.title = z.title;
      if (z.sub != null) cv.sub = z.sub;
      return cv;
    }
    return Object.assign({ title: "", sub: "" }, z);
  }
  function vizSVG(z) {
    const { W } = VZ, H = vizDims(z).h;
    const tx = (x, y, s, o) => `<text x="${x}" y="${y}" font-size="${(o && o.size) || 10}"${o && o.bold ? ' font-weight="700"' : ""}${o && o.end ? ' text-anchor="end"' : o && o.mid ? ' text-anchor="middle"' : ""} fill="${(o && o.fill) || VZ.ink}">${esc(s)}</text>`;
    const short = (s, n) => { const t = String(s).replace(/\s*·\s*/g, "·"); return t.length > n ? t.slice(0, n) + "…" : t; };
    let body = "", aria = z.title + (z.sub ? " " + z.sub : "");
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
      + tx(8, 15, z.title, { bold: true, size: 11 }) + (z.sub ? tx(W - 8, 15, z.sub, { end: true, fill: VZ.ink2 }) : "") + body + "</svg>";
  }
  /* 그림 띠 높이(엑셀 행 수) — 사진이 있으면 FIG_ROWS, 표 · 그래프만 있으면 그 높이만큼 */
  function figRows(it) {
    const figs = arrOf(it && it.figs);
    if (!figs.length) return 0;
    if (figs.some(f => f.k !== "viz")) return FIG_ROWS;
    const h = Math.max(0, ...figs.map(f => vizDims(f.viz).h));
    return Math.max(2, Math.ceil((h + 6) / ROW_PX));
  }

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
        let x = 0;
        const figs = arrOf(cell.it.figs).filter(f => media && media.get(f));
        const many = figs.length >= 3;
        figs.forEach(f => {
          const m = media.get(f);
          let w = m.w, hh = m.h;
          if (many && f.k === "pic" && w > 150) { hh = Math.round(hh * 150 / w); w = 150; }
          const a = anchorAt(h ? 17 : 1, x);
          if (!rid.has(m)) {
            const nm = "image" + (files.length + 1) + "." + m.ext;
            files.push({ name: "xl/media/" + nm, data: m.data, store: true, ext: m.ext });
            rid.set(m, "rId" + (rels.length + 1));
            rels.push(`<Relationship Id="${rid.get(m)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${nm}"/>`);
          }
          const nm = (f.k === "viz" ? "표 " : "사진 ") + (ri + 1) + "행";
          anchors.push(`<xdr:oneCellAnchor><xdr:from><xdr:col>${a.col}</xdr:col><xdr:colOff>${a.off * EMU}</xdr:colOff><xdr:row>${ri}</xdr:row><xdr:rowOff>${4 * EMU}</xdr:rowOff></xdr:from><xdr:ext cx="${w * EMU}" cy="${hh * EMU}"/>`
            + `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${anchors.length + 2}" name="${xesc(nm)}" descr="${xesc(f.k === "viz" ? f.viz.title : f.cap || f.name || "사진")}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>`
            + `<xdr:blipFill><a:blip r:embed="${rid.get(m)}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${w * EMU}" cy="${hh * EMU}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`);
          x += w + 10;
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
  async function exportXlsx(w) {
    w = w || wk;
    try {
      const u8 = await xlsxBytes(w);
      const blob = new Blob([u8], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = fileName(w); a.rel = "noopener";
      document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 4000);
      toast("엑셀로 내려받았습니다 — " + fileName(w) + (xlsxBytes.fail ? " (그림 " + xlsxBytes.fail + "개는 넣지 못했습니다)" : ""));
    } catch (e) { toast("엑셀 파일을 만들지 못했습니다.", true); }
  }

  /* ── A4 인쇄(세로) — 엑셀과 같은 구성, 줄은 종이 폭에 맞춰 자연스럽게 · 넘치면 글자를 줄여 한 장에 ── */
  const indCls = (l) => { const n = /^ */.exec(l)[0].length; return n >= 10 ? "i4" : n >= 7 ? "i3" : n >= 4 ? "i2" : n >= 1 ? "i1" : "i0"; };
  const stSpan = (it, pre) => (stLabel(it.st) ? ` <span class="${pre}st ${pre}st-${it.st}">(${esc(stLabel(it.st))})</span>` : "");
  function figsHTML(it, pre, big) {
    if (!it.figOn || !arrOf(it.figs).length) return "";
    return `<div class="${pre}figs">` + it.figs.map(f => f.k === "viz"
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
      .fg.fv { flex: 0 0 auto; }
      .fv svg { display: block; width: 44mm; height: auto; max-width: 100%; }
      .foot { margin-top: 4px; font-size: 7.5pt; color: #555; text-align: right; }
    </style></head><body>
      <div class="cap"><b>${esc(TITLE)} — 인천화물팀 ${esc(PART)}</b><span>${esc(dotYMD(w))} ~ ${esc(dotYMD(addDays(w, 6)))}</span></div>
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
  async function aiCall(items) {
    const A = window.SemisSync && SemisSync.auth;
    const tok = A && A.token ? A.token() : "", url = window.SemisSync && SemisSync.FN_ARGO;
    const fail = (c) => { const e = new Error(c); e.code = c; return e; };
    if (!tok) throw fail("auth");
    if (!url || typeof fetch === "undefined") throw fail("offline");
    let res, d = null;
    try { res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "x-semis-token": tok }, body: JSON.stringify({ mode: "weekly", items }) }); }
    catch (e) { throw fail("offline"); }
    try { d = await res.json(); } catch (e) { d = null; }
    if (!res.ok || !d || d.ok !== true || !Array.isArray(d.items)) throw fail((d && d.error) || "http");
    return d.items;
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
  async function aiPayload(it, c, budget) {
    const b = it.base;
    const facts = [];
    if (b) { facts.push(...b.facts); if (b.memo) facts.push(...b.memo.split("\n").map(x => "메모: " + x)); }
    const docs = [];
    for (const f of (b ? b.docs : []).slice(0, 2)) { try { const t = await docText(f); if (t) docs.push({ name: docName(f.name), text: t }); } catch (e) { /* 못 읽은 첨부는 뺀다 */ } }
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
    let t = clean(scrub(ans.title)).replace(/\s*\((완료|진행|예정|결과|지연|보류)\)\s*$/, "").slice(0, 200);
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
  async function polishAll() {
    if (!SeMIS.canEdit() || aiBusy) return;
    const rep = report(wk);
    const list = [];
    COLS.forEach(cc => rep[cc.id].secs.forEach(s => s.items.forEach(it => list.push({ c: cc.id, it }))));
    if (!list.length) { toast("보고서에 넣은 항목이 없습니다."); return; }
    await polishRun(list.slice(0, 12));
  }
  /* 항목 하나만(제목 줄의 AI 단추) — 같은 미리 보기 · 되돌리기 */
  async function polishOne(c, key) {
    if (!SeMIS.canEdit() || aiBusy) return;
    const rep = report(wk), it = findItem(rep[c], key);
    if (!it) return;
    await polishRun([{ c, it }]);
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
  let wk = "";          // 보고 주(금주 일요일)
  let mcol = "cur";     // 좁은 화면에서 보는 칸
  const ensureWk = () => { if (!isISO(wk) || dowOf(wk) !== 0) wk = weekOf(todayISO()); return wk; };
  /* 줄 수 · 글자 수가 많거나, AI 만 읽을 수 있는 첨부(공문 · 메모 그림)가 있는 항목 */
  const LONG_ROWS = 9, LONG_CHARS = 300;
  function aiNeed(it) {
    const rows = detailLines(it.d).reduce((n, l) => n + (l ? wrap(l).length : 0), 0);
    if (rows >= LONG_ROWS || String(it.d || "").length >= LONG_CHARS) return "long";
    const b = it.base;
    if (b && (b.docs.length || b.pics.some(p => p && !p.cap)) && !b.sum.some(x => /^공문:/.test(x))) return "att";
    return "";
  }
  function itemHTML(it, i, c, canW) {
    const attrs = canW ? ` role="button" tabindex="0" data-wki="${esc(c + "|" + it.key)}"` : ` data-wki="${esc(c + "|" + it.key)}"`;
    /* 고칠 수 있으면 모든 항목(왼쪽 · 오른쪽 칸 같게), 길거나 AI 만 읽을 첨부가 있으면 강조 */
    const need = canW ? aiNeed(it) : "";
    const ai = canW ? `<button type="button" class="wk-aiq${need ? " wk-aiq-l" : ""}" data-wkai="${esc(c + "|" + it.key)}" data-hint="${need === "long" ? "내용이 깁니다 — 이 항목만 AI로 핵심만 줄이기" : need === "att" ? "첨부 공문 · 그림을 AI가 읽고 요약하기" : "이 항목만 AI로 다듬기"}" aria-label="이 항목만 AI로 다듬기">AI</button>` : "";
    const pin = it.sel === 1 ? `<span class="wk-pin" data-hint="꼭 넣은 항목">${icon("pin", 13)}<span class="sr-only">꼭 넣음</span></span>` : "";
    const src = it.auto ? `<span class="wk-src" data-hint="${esc((it.ed ? "가져와 고친 항목 · " : "가져온 항목 · ") + (it.base.when || ""))}">${icon(it.base.src === "task" ? "check" : "calendar", 14)}</span>` : "";
    return `<div class="wk-it${canW ? " can" : ""}"${attrs}><div class="wk-t"><span class="wk-n">${i + 1}.</span><span class="wk-tt">${esc(clean(it.t))}${stSpan(it, "wk-")}</span>${ai}${pin}${src}</div>`
      + detailLines(it.d).map(l => (l ? `<div class="wk-ln wk-${indCls(l)}">${esc(l.trim())}</div>` : '<div class="wk-ln wk-gap"></div>')).join("") + figsHTML(it, "wk-", false) + "</div>";
  }
  function secCellHTML(v, sid, canW) {
    const sec = v.secs.find(s => s.id === sid);
    return `<div class="wk-sh">[${esc(sec.label)}]</div>`
      + (sec.items.length ? sec.items.map((it, i) => itemHTML(it, i, v.c, canW)).join("") : '<div class="wk-none">- 해당 없음</div>');
  }
  function sheetHTML(rep, canW) {
    const hd = (v) => `<div class="wk-c wk-hc" data-col="${v.c}"><span>${esc(hdrText(wk, v.c))}</span>${v.inh ? `<span class="wk-inh" data-hint="지난주 보고의 금주 계획을 이어받았습니다 — 고치면 이 칸에 저장됩니다">지난주 계획</span>` : ""}</div>`;
    return `<section class="card wk-card" id="wk-sheet" data-mcol="${mcol}">
      <div class="wk-mseg seg" role="group" aria-label="보는 칸">${COLS.map(c => `<button type="button" class="seg-btn" data-wkm="${c.id}" aria-pressed="${c.id === mcol}">${esc(c.short)}</button>`).join("")}</div>
      <div class="wk-sheet">
        <div class="wk-row wk-hdr">${hd(rep.prev)}${hd(rep.cur)}</div>
        <div class="wk-row wk-part"><div class="wk-c">${esc(PART)}</div></div>
        ${rep.secIds.map(sid => `<div class="wk-row wk-body" data-sec="${sid}"><div class="wk-c" data-col="prev">${secCellHTML(rep.prev, sid, canW)}</div><div class="wk-c" data-col="cur">${secCellHTML(rep.cur, sid, canW)}</div></div>`).join("")}
      </div></section>`;
  }
  /* 보고서에 넣지 않은 항목 — 분야(색) · 사유로 묶어 정렬, 검색 · 분야 · 사유 거르기(화면에서 바로, 다시 그려도 유지) */
  const OFF_CAT = [{ id: "saf", label: "안전", tone: "green" }, { id: "sec", label: "보안", tone: "blue" }, { id: "etc", label: "기타", tone: "gray" }, { id: "off", label: "근태 · 개인", tone: "amber" }];
  const OFF_WHY = [{ id: "max", label: "칸 수 초과", re: /칸마다/ }, { id: "page", label: "1장 분량", re: /1장/ }, { id: "low", label: "중요도 낮음", re: /중요도/ },
    { id: "carry", label: "금주로 이어짐", re: /이어짐/ }, { id: "man", label: "직접 뺌", re: /직접/ }, { id: "leave", label: "근태 · 개인 일정", re: /근태|개인/ }, { id: "etc", label: "그 밖", re: /./ }];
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
  const offHit = (r) => (!offF.cat || r.cat === offF.cat) && (!offF.why || r.why === offF.why)
    && (!offF.q || (clean(r.it.t) + " " + (r.it.base ? r.it.base.when : "") + " " + (r.it.out || "") + " " + r.c.short).toLowerCase().indexOf(offF.q.toLowerCase()) >= 0);
  function outHTML(rep, canW) {
    const rows = offRows(rep);
    if (!rows.length) return "";
    const cnt = (k, v) => rows.filter(r => r[k] === v).length;
    const cats = OFF_CAT.filter(x => cnt("cat", x.id)), whys = OFF_WHY.filter(x => cnt("why", x.id));
    if (offF.cat && !cats.some(x => x.id === offF.cat)) offF.cat = "";
    if (offF.why && !whys.some(x => x.id === offF.why)) offF.why = "";
    const chip = (k, id, label, n, tone) => `<button type="button" class="sx-type${offF[k] === id ? " on" : ""}${tone ? " wk-oc-" + tone : ""}" data-wkof="${k}|${id}" aria-pressed="${offF[k] === id}">${tone ? '<i class="wk-odot" aria-hidden="true"></i>' : ""}<span>${esc(label)}</span><b class="mono">${n}</b></button>`;
    const shown = rows.filter(offHit).length;
    return `<section class="card" id="wk-off"><h2 class="card-title"><span class="ct-t">보고서에 넣지 않은 항목</span><span class="dc-meta" id="wk-ocnt">${shown === rows.length ? rows.length + "건" : shown + " / " + rows.length + "건"}</span></h2>
      <div class="wk-otools">${ui.search("wk-oq", "항목 · 일시 · 사유 검색", offF.q)}
        <div class="sx-types" role="group" aria-label="분야">${chip("cat", "", "전체 분야", rows.length)}${cats.map(x => chip("cat", x.id, x.label, cnt("cat", x.id), x.tone)).join("")}</div>
        <div class="sx-types" role="group" aria-label="사유">${chip("why", "", "모든 사유", rows.length)}${whys.map(x => chip("why", x.id, x.label, cnt("why", x.id))).join("")}</div></div>
      <div class="table-wrap"><table class="tbl wk-otbl"><thead><tr><th>분야</th><th>칸</th><th>일시</th><th>항목</th><th>사유</th></tr></thead><tbody>
      ${rows.map(r => { const ct = OFF_CAT.find(x => x.id === r.cat), it = r.it;
        return `<tr data-wki="${esc(r.c.id + "|" + it.key)}" data-wkcat="${r.cat}" data-wkwhy="${r.why}" class="wk-or wk-oc-${ct.tone}${canW ? " wk-orow" : ""}"${offHit(r) ? "" : " hidden"}><td><span class="wk-ocat">${esc(ct.label)}</span></td><td>${esc(r.c.short)}</td><td>${esc(it.base ? it.base.when : "")}</td><td data-role="title">${esc(clean(it.t))}</td><td><span class="wk-owhy">${esc(it.out || "")}</span></td></tr>`; }).join("")}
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
      $("#wk-ocnt", sec).textContent = n === rows.length ? rows.length + "건" : n + " / " + rows.length + "건";
      $(".wk-onone", sec).hidden = n > 0;
      $$("[data-wkof]", sec).forEach(b => { const [k, id] = b.dataset.wkof.split("|"); const on = offF[k] === id; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
    };
    const qi = $("#wk-oq", sec);
    qi.oninput = () => { offF.q = qi.value.trim(); apply(); };
    $$("[data-wkof]", sec).forEach(b => b.onclick = () => { const [k, id] = b.dataset.wkof.split("|"); offF[k] = offF[k] === id ? "" : id; apply(); });
  }
  function barHTML(rep) {
    const tw = weekOf(todayISO());
    return `<div class="wk-bar">
      <div class="wk-nav" role="group" aria-label="보고 주">
        <button type="button" class="icon-btn" id="wk-prev" aria-label="이전 주" data-hint="이전 주">${icon("chevl", 18)}</button>
        <b class="wk-range">${esc(dotYMD(wk))}(일) ~ ${esc(dotYMD(addDays(wk, 6)).slice(6))}(토)</b>
        <button type="button" class="icon-btn" id="wk-next" aria-label="다음 주" data-hint="다음 주">${icon("chevron", 18)}</button>
      </div>${wk !== tw ? '<button type="button" class="link-btn" id="wk-today">이번 주</button>' : ""}
      ${rep.over ? `<span class="wk-over" role="status">${icon("alert", 14)}<span>A4 한 장을 넘습니다 — 꼭 넣은 항목을 줄여 주세요</span></span>` : ""}</div>`;
  }
  function render(root) {
    ensureWk();
    const canW = SeMIS.canEdit();
    const r = recOf(wk);
    const rep = report(wk);
    const meta = r && r.at ? "저장 " + stamp(r.at) + (r.by ? " · " + r.by : "") : "초안";
    root.innerHTML = ui.head({ title: TITLE, meta, actions:
        `<button type="button" class="btn btn-primary" id="wk-xlsx">${icon("down", 16)}<span>엑셀 내려받기</span></button>`
        + (canW ? `<button type="button" class="btn btn-ghost btn-sm" id="wk-ai">${icon("edit", 16)}<span>AI 다듬기</span></button>` : "")
        + (canW ? `<button type="button" class="btn btn-ghost btn-sm" id="wk-add">${icon("plus", 16)}<span>항목 추가</span></button>` : "")
        + (canW && r ? `<button type="button" class="btn btn-ghost btn-sm ph-rare" id="wk-reset">${icon("refresh", 16)}<span>초안으로 되돌리기</span></button>` : "")
        + `<button type="button" class="btn btn-ghost btn-sm no-print" data-print-btn="1" id="wk-print">${icon("print", 17)}<span>인쇄</span></button>` })
      + barHTML(rep) + sheetHTML(rep, canW) + outHTML(rep, canW);
    wire(root, canW);
    wireOff(root, rep);
  }
  function go(w) { wk = w; SeMIS.renderView(); }
  function wire(root, canW) {
    $("#wk-xlsx", root).onclick = () => exportXlsx(wk);
    $("#wk-print", root).onclick = () => printDoc(reportHTML(wk));
    const ab = $("#wk-ai", root); if (ab) ab.onclick = polishAll;
    const ad = $("#wk-add", root); if (ad) ad.onclick = () => addForm();
    const rs = $("#wk-reset", root); if (rs) rs.onclick = resetWeek;
    $("#wk-prev", root).onclick = () => go(addDays(wk, -7));
    $("#wk-next", root).onclick = () => go(addDays(wk, 7));
    const td = $("#wk-today", root); if (td) td.onclick = () => go(weekOf(todayISO()));
    $$("[data-wkm]", root).forEach(b => b.onclick = () => {
      mcol = b.dataset.wkm;
      const s = $("#wk-sheet", root); if (s) s.dataset.mcol = mcol;
      $$("[data-wkm]", root).forEach(x => x.setAttribute("aria-pressed", String(x.dataset.wkm === mcol)));
    });
    if (!canW) return;
    const open = (el) => { const i = el.dataset.wki.indexOf("|"); editForm(el.dataset.wki.slice(0, i), el.dataset.wki.slice(i + 1)); };
    $$("[data-wkai]", root).forEach(b => {
      b.onclick = (e) => { e.stopPropagation(); const i = b.dataset.wkai.indexOf("|"); polishOne(b.dataset.wkai.slice(0, i), b.dataset.wkai.slice(i + 1)); };
      b.onkeydown = (e) => e.stopPropagation();
    });
    $$(".wk-it[data-wki], .wk-orow[data-wki]", root).forEach(el => {
      el.onclick = (e) => { if (e.target.closest("a, [data-wkai]")) return; open(el); };
      if (el.classList.contains("wk-it")) el.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(el); } };
    });
  }
  function resetWeek() {
    const r = recOf(wk);
    if (!r) return;
    SeMIS.confirmModal(dotYMD(wk) + " 주의 고친 내용을 지우고 자동으로 만든 초안으로 되돌릴까요?", () => {
      const w = wk, keep = clone(r);
      delete D()[KEY][w];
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
    return `<div class="wk-pics">${cur.map((p, i) => th(p, "wkpx", i)).join("")}${cur.length < 2 ? cand.map((p, i) => th(p, "wkpa", i)).join("") : ""}
      ${cur.length < 2 ? `<button type="button" class="btn btn-ghost btn-sm" id="wk-fup"${busy ? " disabled" : ""}>${icon("image", 15)}<span>${busy ? "올리는 중…" : "사진 올리기"}</span></button>` : ""}</div>`;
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
      const nm = "weekly_" + Date.now().toString(36) + ".jpg";
      try { out = new File([b], nm, { type: "image/jpeg" }); } catch (e) { out = b; out.name = nm; }
    } catch (e) { if (!/^image\/(jpeg|png|gif|webp)$/.test(file.type || "")) throw e; }
    const up = await SemisSync.uploadFile(out, FOLDER);
    return { url: up.url, name: file.name || out.name || "" };
  }
  function editForm(c, key) {
    if (!SeMIS.canEdit()) return;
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
    const vs = { title: src0 ? src0.title || "" : "", sub: src0 ? src0.sub || "" : "", rows: vizRowsOf(src0).slice(0, 4), ok: m0 ? m0.ok : null, n: m0 ? m0.n : null };
    /* 더 넣을 수 있는 내용 — 나머지 사실 + 세부 내용을 고쳐 빠진 자동 줄(안전점검 결과 등) */
    const have = new Set(detailLines(it.d).map(x => x.trim()));
    const xfacts = b ? b.lines.concat(b.facts).filter((f, i, a) => !have.has(f) && a.indexOf(f) === i) : [];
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
      <div class="form-row"><label for="wk-fd">세부 내용</label>${insHTML(true)}<textarea id="wk-fd" rows="6" maxlength="3000" placeholder="□ (일시): 12월 7일(월) 10:00&#10;□ (내용): …">${esc(it.d)}</textarea></div>
      ${xfacts.length ? `<div class="wk-facts"><span class="wk-fl">더 넣을 수 있는 내용</span>${xfacts.map((f, i) => `<button type="button" class="wk-fact" data-wkfact="${i}">${icon("plus", 12)}<span>${esc(f.replace(/^□ /, ""))}</span></button>`).join("")}</div>` : ""}
      <div class="form-row"><label>그림</label><div id="wk-fpics">${picsHTML(pics, cands(), false)}</div><input type="file" id="wk-ffile" accept="image/*" hidden></div>
      <div class="form-row"><label>표 · 그래프</label>${segHTML("vz", vzKinds, vk)}<div id="wk-fvz" class="wk-vzed"></div></div>
      ${b ? `<p class="wk-from">${icon(b.src === "task" ? "check" : "calendar", 14)}<span>${esc({ sched: "일정", task: "할 일", seclog: "점검 기한", learn: "교육 전파", safety: "안전점검" }[b.src] || "일정")} · ${esc(b.when)}${b.who.length ? " · " + esc(b.who.join(", ")) : ""}</span></p>` : ""}
      ${b && b.memo ? `<details class="wk-memo"><summary>${b.src === "task" ? "할 일 메모" : "일정 메모"}</summary><div class="wk-memo-x">${esc(b.memo)}</div><button type="button" class="link-btn" id="wk-fmemo">세부 내용에 넣기</button></details>` : ""}
      </div>
      <div class="modal-actions">${it.auto && it.ed ? '<button type="button" class="link-btn" data-act="restore">자동 문장으로</button>' : ""}${it.auto ? "" : '<button type="button" class="link-btn danger" data-act="del">삭제</button>'}
        <span class="spacer" style="flex:1"></span><button type="button" class="btn btn-ghost" data-act="cancel">취소</button><button type="button" class="btn btn-primary" data-act="ok">저장</button></div>`, { sticky: true });
    const box = $("#modal-box"), ta = $("#wk-fd");
    wireIns(box, ta);
    wireSeg(box, "cls", (k) => { $("#wk-fp").innerHTML = posOptions(v, it, k); });
    wireSeg(box, "inc", (k) => { $("#wk-fpr").hidden = k === "-1"; });
    wireSeg(box, "st", () => {});
    $$("[data-wkfact]", box).forEach(x => x.onclick = () => { appendLine(ta, xfacts[Number(x.dataset.wkfact)]); x.disabled = true; ta.focus(); });
    const mb = $("#wk-fmemo");
    if (mb) mb.onclick = () => {
      const ls = b.memo.split("\n");
      appendLine(ta, ["□ (내용): " + ls[0]].concat(ls.slice(1).map(x => "○ " + x)).join("\n"));
      ta.focus();
    };
    const fin = $("#wk-ffile");
    const addFile = async (f) => {
      if (!f || !/^image\//.test(f.type || "") || pics.length >= 2 || upBusy) return;
      upBusy = true; paintPics();
      try { pics.push(await uploadPic(f)); picTouched = true; } catch (e) { toast("사진을 올리지 못했습니다.", true); }
      upBusy = false; paintPics();
    };
    function paintPics() {
      const host = $("#wk-fpics");
      if (!host) return;
      host.innerHTML = picsHTML(pics, cands(), upBusy);
      $$("[data-wkpx]", host).forEach(x => x.onclick = () => { pics.splice(Number(x.dataset.wkpx), 1); picTouched = true; paintPics(); });
      $$("[data-wkpa]", host).forEach(x => x.onclick = () => { if (pics.length < 2) { pics.push(cands()[Number(x.dataset.wkpa)]); picTouched = true; paintPics(); } });
      const up = $("#wk-fup", host); if (up) up.onclick = () => fin.click();
    }
    paintPics();
    const vzCur = (k) => cleanViz(k === "meter" ? { k, title: vs.title, sub: vs.sub, ok: vs.ok, n: vs.n } : { k, title: vs.title, sub: vs.sub, rows: vs.rows });
    function readVz() {
      const host = $("#wk-fvz"), g = (id) => { const x = $("#" + id, host); return x ? x.value : null; }, num0 = (x) => (x === "" || x == null ? null : Number(x));
      if (!host) return;
      if (g("wk-vzt") != null) { vs.title = g("wk-vzt"); vs.sub = g("wk-vzs"); }
      if ($("#wk-vzl0", host)) vs.rows = [0, 1, 2, 3].map(i => ({ label: g("wk-vzl" + i), v: num0(g("wk-vzv" + i)) }));
      if ($("#wk-vzok", host)) { vs.ok = num0(g("wk-vzok")); vs.n = num0(g("wk-vzn")); }
    }
    function paintVz() {
      const host = $("#wk-fvz"), k = vk;
      if (k === "none") { host.innerHTML = ""; return; }
      if (k === "auto") { host.innerHTML = `<div class="wk-vzpv">${vizSVG(autoZ)}</div><p class="wk-vzn">일정 · 기록 자료로 자동 — 자료가 바뀌면 따라 바뀝니다.</p>`; return; }
      /* 막대 ↔ 비율로 바꿀 때 아직 안 넣은 값은 있는 값에서 옮긴다 */
      const rz = cleanViz({ k: "rank", rows: vs.rows });
      if (k === "meter" && vs.n == null && rz) { vs.ok = rz.rows[0].v; vs.n = rz.rows.reduce((t, x) => t + x.v, 0); }
      if (k !== "meter" && !rz && vs.n) vs.rows = [{ label: "완료", v: vs.ok }, { label: "남음", v: Math.max(0, vs.n - vs.ok) }].filter(r => r.v > 0);
      const rows = [0, 1, 2, 3].map(i => vs.rows[i] || { label: "", v: null });
      const nv = (v) => (v == null || !isFinite(v) ? "" : String(v));
      const numIn = (id, v, lb, ph) => `<input id="${id}" type="number" min="0" step="any" inputmode="decimal" value="${esc(nv(v))}" aria-label="${esc(lb)}"${ph ? ` placeholder="${esc(ph)}"` : ""}>`;
      host.innerHTML = `<div class="wk-vzg">
          <div class="wk-vzf"><input id="wk-vzt" maxlength="16" autocomplete="off" placeholder="그림 제목 (예: 지적 유형)" value="${esc(vs.title)}" aria-label="그림 제목"><input id="wk-vzs" maxlength="16" autocomplete="off" placeholder="오른쪽 작은 글 (예: 3건)" value="${esc(vs.sub)}" aria-label="오른쪽 작은 글"></div>
          ${k === "meter" ? `<div class="wk-vzm"><span>완료</span>${numIn("wk-vzok", vs.ok, "완료 값")}<span>/ 전체</span>${numIn("wk-vzn", vs.n, "전체 값")}</div>`
            : `<div class="wk-vzr">${rows.map((r, i) => `<input id="wk-vzl${i}" maxlength="12" autocomplete="off" placeholder="이름 ${i + 1}" value="${esc(r.label || "")}" aria-label="이름 ${i + 1}">${numIn("wk-vzv" + i, r.v, "값 " + (i + 1), "값")}`).join("")}</div>`}
        </div><div class="wk-vzpv" id="wk-vzpv"></div>`;
      const pv = () => { readVz(); const z = vzCur(k); $("#wk-vzpv", host).innerHTML = z && vzHasVals(z) ? vizSVG(vizOf(z, null)) : '<p class="wk-vzn">이름 · 값을 넣으면 미리 보입니다.</p>'; };
      $$("input", host).forEach(x => { x.oninput = pv; });
      pv();
    }
    wireSeg(box, "vz", (k) => { readVz(); vk = k; paintVz(); });
    paintVz();
    fin.onchange = () => { const f = fin.files && fin.files[0]; fin.value = ""; addFile(f); };
    box.addEventListener("paste", (e) => {
      const f = Array.from((e.clipboardData && e.clipboardData.files) || []).find(x => /^image\//.test(x.type || ""));
      if (f) { e.preventDefault(); addFile(f); }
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
    $("[data-act=cancel]", box).onclick = closeModal;
    const rb = $("[data-act=restore]", box);
    if (rb) rb.onclick = () => { setItem(wk, c, key, { restore: true }); closeModal(); toast("자동 문장으로 되돌렸습니다."); SeMIS.renderView(); };
    const db = $("[data-act=del]", box);
    if (db) db.onclick = () => {
      const w = wk, before = clone(recOf(w));
      delItem(w, c, it.id);
      closeModal();
      toast("항목을 삭제했습니다.", false, { label: "되돌리기", run: () => {
        if (!isObj(D()[KEY])) D()[KEY] = {};
        if (before) D()[KEY][w] = before; else delete D()[KEY][w];
        SeMIS.save(); SeMIS.renderView();
      } });
      SeMIS.renderView();
    };
    $("[data-act=ok]", box).onclick = () => {
      if (upBusy) { toast("사진을 올리는 중입니다."); return; }
      const t = clean($("#wk-ft").value);
      if (!t) { toast("제목을 적어 주세요.", true); $("#wk-ft").focus(); return; }
      const sel = Number(segVal(box, "inc") || 0);
      const p = { c: segVal(box, "cls") || it.c, t, d: ta.value.replace(/\s+$/, ""), s: segVal(box, "st"), sel };
      if (picTouched) p.img = pics;
      readVz();
      if (vk === "auto") p.viz = null;
      else if (vk === "none") p.viz = autoZ ? false : null;   // 자동 자료가 없으면 '없음'이 곧 기본값 — 따로 적지 않음
      else {
        const z = vzCur(vk);
        if (!z || !vzHasVals(z)) { toast("표 · 그래프의 이름과 값을 하나 이상 넣어 주세요.", true); return; }
        /* 자동 자료를 모양만 바꾼 것이면 모양만 저장(자료가 바뀌면 따라감) */
        const az = autoZ ? cleanViz(vizAs(autoZ, vk)) : null;
        p.viz = az && JSON.stringify(az) === JSON.stringify(z) ? { k: vk } : z;
      }
      if (sel !== -1) p.pos = Number($("#wk-fp").value);
      setItem(wk, c, key, p);
      closeModal();
      toast(sel === -1 ? "보고서에서 뺐습니다." : "저장했습니다.");
      SeMIS.renderView();
    };
  }
  function addForm(pre) {
    if (!SeMIS.canEdit()) return;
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

  /* ── 아르고 — 읽기(argos_records weekly) · 쓰기(weekly_item) ── */
  const ST_WORD = { 완료: "done", 진행: "prog", 예정: "plan", 결과: "res", 지연: "late", 보류: "hold", 없음: "none" };
  function argoItem(it) {
    return { key: it.key, sec: SECS.find(s => s.id === it.c).label, title: clean(it.t), status: stLabel(it.st) || undefined,
      lines: detailLines(it.d).map(x => x.trim()).filter(Boolean), figures: it.figOn ? it.figs.length : undefined, pinned: it.sel === 1 || undefined, manual: !it.auto || undefined };
  }
  function argoRows() {
    const tw = weekOf(todayISO());
    const weeks = new Set(Object.keys(store()).filter(w => isISO(w) && dowOf(w) === 0));
    [tw, addDays(tw, -7), addDays(tw, 7)].forEach(w => weeks.add(w));
    return Array.from(weeks).sort().reverse().slice(0, 12).map(w => {
      const rep = report(w);
      const col = (c) => rep[c].secs.flatMap(s => s.items).map(argoItem);
      return { id: w, week: w + " ~ " + addDays(w, 6), saved: !!recOf(w) || undefined, over_one_page: rep.over || undefined,
        prev: col("prev"), cur: col("cur"),
        left_out: COLS.flatMap(cc => rep[cc.id].out.slice(0, 12).map(it => ({ col: cc.id, key: it.key, title: clean(it.t), reason: it.out }))) };
    });
  }
  function argoPrep(inp) {
    const day = isISO(inp.week) ? inp.week : todayISO(), w = weekOf(day);
    const c = inp.col === "prev" || inp.col === "cur" ? inp.col : "";
    if (!c) return { error: "col(prev = 전주 실시 · cur = 금주 계획)이 필요합니다." };
    const p = {};
    const secIn = inp.sec != null ? (okSec(inp.sec) ? inp.sec : (SECS.find(s => s.label === inp.sec) || {}).id) : undefined;
    if (inp.sec != null && !secIn) return { error: "sec 는 sec · saf · etc(보안 · 안전 · 기타)입니다." };
    if (secIn) p.c = secIn;
    if (inp.title != null) { const t = clean(inp.title).replace(/\s*\((완료|진행|예정|결과|지연|보류)\)\s*$/, ""); if (!t) return { error: "제목(title)이 비었습니다." }; p.t = t.slice(0, 200); }
    if (inp.lines != null) {
      const ls = Array.isArray(inp.lines) ? inp.lines : String(inp.lines).split(/\r?\n/);
      if (!ls.every(x => typeof x === "string")) return { error: "lines 는 글(줄바꿈 구분)이어야 합니다." };
      p.d = ls.map(x => clean(scrub(x))).filter(Boolean).join("\n").slice(0, 3000);
    }
    if (inp.status != null) {
      const s = inp.status === "auto" ? "" : ST_WORD[inp.status] || inp.status;
      if (s !== "" && !okSt(s)) return { error: "status 는 auto · done · prog · plan · res · late · hold · none 입니다." };
      p.s = s;
    }
    if (inp.include != null) {
      const m = { auto: 0, pin: 1, hide: -1 };
      if (!(inp.include in m)) return { error: "include 는 auto · pin · hide 입니다." };
      p.sel = m[inp.include];
    }
    const rep = report(w);
    const lab = COLS.find(x => x.id === c).short + " · " + dotYMD(w) + " 주";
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
      return { title: TITLE + " " + mmdd(w) + "~" + mmdd(addDays(w, 6)), sub: PART + (r && r.by ? " · " + r.by : ""), text: ts, route: MOD, pick: () => { wk = w; } };
    })
  });
  window.SemisDeep = window.SemisDeep || {};
  window.SemisDeep[MOD] = () => { wk = ""; };
  window.SemisWeekly = {
    SECS, COLS, ST, KF_COLS, WRAP, MAX_ITEMS, PAGE_ROWS, FIG_ROWS,
    weekOf, rangeOf, occs, autoItems, classify, memoOf, whenText, splitPlace, tidyTitle, tkey, htmlBits, sentence, scrub,
    colView, colSrc, report, figsOf, setItem, addItem, delItem, placeAt, mutate,
    stdLine, detailLines, textW, wrap, colLines, sheetRows, bookParts, xlsxBytes, fileName, reportHTML, hdrText, vizSVG, vizDims, vzFold, figRows, cellText, fitDoc, gaejo, memoPts, sumBlock, aiNeed, polishOne, cleanViz, vizOf, vizAs,
    editForm, addForm, exportXlsx, polishAll, polishItems, aiPayload, aiClean, aiCall,
    argoRows, argoPrep, argoRun,
    setToday(t) { fixedToday = isISO(t) ? t : ""; },
    setWeek(w) { wk = isISO(w) ? weekOf(w) : ""; },
    get week() { return ensureWk(); }
  };
})();
