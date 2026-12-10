/* 주간업무보고 — 일정관리의 전주 · 금주 일정을 보안 · 안전 · 기타 개조식으로 엮은 안전보안파트 임원 보고, 팀 양식(KF 시트) 엑셀 · A4 인쇄.
   SeMIS.data.weeklyReports = { "YYYY-MM-DD"(금주 일요일): { prev, cur, at, by } }
     칸(prev = 전주 실시 · cur = 금주 계획) = { own: true, ov{ 자동 항목 키: { c, t, d, o } }, add[{ id, c, t, d, o }] }
     c = sec | saf | etc | off(보고서에서 뺌) · t = 제목 · d = 세부 줄(줄바꿈) · o = 순서
   자동 항목 = 그 주 일정(나에게만 보이기 제외)을 제목별로 묶은 것 — 키는 제목(띄어쓰기 · 문장부호 무시).
   전주 칸은 고치기 전까지 지난주 보고의 금주 칸(같은 날짜 범위)을 이어받는다 */
"use strict";

(() => {
  const { $, $$, esc, toast, openModal, closeModal, ui, icon } = SeMIS;
  const MOD = "weekly";
  const KEY = "weeklyReports";
  const TITLE = "주간업무보고";
  const PART = "안전보안파트";
  const SECS = [{ id: "sec", label: "보안" }, { id: "saf", label: "안전" }, { id: "etc", label: "기타" }];
  const SEC_IDS = SECS.map(s => s.id);
  const COLS = [{ id: "prev", label: "전주 실시 사항", short: "전주 실시" }, { id: "cur", label: "금주 계획 사항", short: "금주 계획" }];
  const NONE_LINE = "    - 해당 없음";
  /* 분류 낱말 — 제목은 2점, 메모는 1점(최대 2점). 같으면 분야별 담당(접수 카운터) → 제목에서 먼저 나온 쪽 */
  const SEC_RE = /보안|검색|경찰|k-?9|테러|위협|위해물품|출입|경비|프로에스콤|proscom|\btsa\b|ncsp|acc3|\baeo\b|\bssi\b|x-?ray|\betd\b|cctv|서지항|서항청|항공청|acmr|\bipo\b|정보보호|\bdlp\b|\bcsd\b|상용화주|\bbup\b|\bta\b|셔터/gi;
  const SAF_RE = /안전|위험성|위험물|소방|화재|재해|보건|산업|관리감독자|작업환경|순회점검|비상조치|리튬|배터리|지게차|\bgse\b|\bsms\b|iosa|\bism\b|우기|혹한기|협의체|현지적응|추락|낙하|보호구/gi;
  /* 근태 · 개인 일정 — 기본은 보고서에서 빼 두고 '보고서에서 뺀 일정'에서 골라 넣는다. 노랑 = 연차 등 휴무 색 */
  const LEAVE_RE = /연차|반차|휴가|휴무|대체휴|당직|회식|점심|저녁|식사|외식|송년|동아리|모임|생일|병가|조퇴|외출|경조/;
  const WD = "일월화수목금토";
  /* 엑셀 한 칸(A:P · Q:AF) 줄 너비 — 맑은 고딕 11pt 숫자 폭 단위. 넘으면 다음 행으로 나눈다(병합 칸은 높이가 늘지 않음) */
  const WRAP = 80;
  /* 팀 양식(KF) 열 너비 A ~ AG — 원본 주간업무보고 엑셀과 같게(행을 그대로 붙여 넣을 수 있게) */
  const KF_COLS = [5.75, 7.375, 3.75, 5, 5, 3.25, 6.625, 4.625, 6.625, 6.75, 4.25, 3.75, 2.375, 3.375, 5.125, 3.125,
    3.125, 2.125, 4.875, 4.875, 4.875, 4.875, 4.875, 4.875, 4.875, 5.25, 4.875, 4.875, 4.875, 3, 3, 13, 4.125];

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

  /* ── 주 · 칸 ── */
  function rangeOf(wk, c) { return c === "prev" ? [addDays(wk, -7), addDays(wk, -1)] : [wk, addDays(wk, 6)]; }
  const hdrText = (wk, c) => { const [f, t] = rangeOf(wk, c); return (c === "prev" ? COLS[0] : COLS[1]).label + " (" + md(f) + " ~ " + md(t) + ")"; };
  const fileName = (wk) => TITLE + mmdd(wk) + "~" + mmdd(addDays(wk, 6)) + "_" + PART + ".xlsx";

  /* ── 일정 → 회차 ── */
  function occs(from, to) {
    const C = window.SemisCalendar;
    const out = [];
    arrOf(D().schedules).forEach(e => {
      if (!e || typeof e !== "object" || e.priv || !isISO(e.start) || !clean(e.title)) return;
      const end = isISO(e.end) && e.end >= e.start ? e.end : e.start;
      const dur = dayNo(end) - dayNo(e.start);
      let starts;
      if (C && C.isRepeat && C.isRepeat(e) && C.occurrenceStarts) starts = arrOf(C.occurrenceStarts(e, addDays(from, -dur), to, 400));
      else starts = [e.start];
      starts.forEach(s => {
        if (!isISO(s)) return;
        const en = addDays(s, dur);
        if (s <= to && en >= from) out.push({ e, s, en, t: e.allDay ? "" : tm(e.time), te: e.allDay ? "" : tm(e.timeEnd) });
      });
    });
    return out;
  }
  const timeLabel = (o) => (o.t ? o.t + (o.te && o.te !== o.t ? "~" + o.te : "") : "");
  function whenText(list) {
    const one = (o) => (o.en !== o.s ? mdw(o.s) + " ~ " + mdw(o.en) : mdw(o.s));
    if (list.length === 1) { const tl = timeLabel(list[0]); return one(list[0]) + (tl ? " " + tl : ""); }
    const tls = list.map(timeLabel);
    if (list.every(o => o.en === o.s) && tls[0] && tls.every(x => x === tls[0])) return list.map(one).join(", ") + " / 각 " + tls[0];
    return list.map((o, i) => one(o) + (tls[i] ? " " + tls[i] : "")).join(", ");
  }
  /* 제목 끝 '@장소'는 장소 줄로 */
  function splitPlace(title) {
    const m = /^(.*\S)\s*@\s*([^@]{1,30})$/.exec(title);
    return m ? { t: m[1].trim(), p: m[2].trim() } : { t: title, p: "" };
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
  /* 일정 메모 — 연락처 · 주소 · 근태 문서번호는 빼고 참고로만(보고서에 자동으로 넣지 않음) */
  function memoOf(evs) {
    const e = evs.find(x => clean(x.memo));
    if (!e) return "";
    return String(e.memo)
      .replace(/https?:\/\/\S+/g, " ")
      .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, " ")
      .replace(/(\+?\d{1,3}[\s.-])?\(?0?\d{1,3}\)?[\s.-]\d{3,4}[\s.-]\d{4}/g, " ")
      .replace(/근태계\s*문서번호\s*\d+/g, " ")
      .replace(/수검 대응 센터에서 관리되는 일정입니다\.?/g, " ")
      .split(/\n+/).map(clean).filter(Boolean).slice(0, 8).join("\n").slice(0, 600);
  }
  function autoItems(from, to) {
    const g = new Map();
    occs(from, to).forEach(o => { const k = "a:" + tkey(o.e.title); if (!g.has(k)) g.set(k, []); g.get(k).push(o); });
    const items = [];
    g.forEach((list, key) => {
      list.sort((a, b) => (a.s + " " + a.t).localeCompare(b.s + " " + b.t));
      const seen = new Set();
      const uniq = list.filter(o => { const k = o.s + "|" + o.en + "|" + o.t; if (seen.has(k)) return false; seen.add(k); return true; });
      const evs = Array.from(new Set(uniq.map(o => o.e)));
      const cl = classify(evs);
      const sp = splitPlace(clean(uniq[0].e.title));
      const when = whenText(uniq);
      const d = ["□ (일시): " + when];
      if (sp.p) d.push("□ (장소): " + sp.p);
      const who = Array.from(new Set(evs.flatMap(e => splitNames(e.assignee))));
      items.push({ key, c0: cl.c, why: cl.why, t0: sp.t, d0: d.join("\n"), when, who, first: uniq[0].s + " " + uniq[0].t, memo: memoOf(evs) });
    });
    return items.sort((a, b) => a.first.localeCompare(b.first) || a.t0.localeCompare(b.t0, "ko"));
  }

  /* ── 저장 자료 ── */
  const store = () => (isObj(D()[KEY]) ? D()[KEY] : {});
  const recOf = (wk) => (isObj(store()[wk]) ? store()[wk] : null);
  const colOwn = (r, c) => (r && isObj(r[c]) && r[c].own ? r[c] : null);
  const okC = (c) => SEC_IDS.indexOf(c) >= 0 || c === "off";
  const num = (v) => (typeof v === "number" && isFinite(v) ? v : null);
  /* 칸 원본 — 고친 칸이면 그 칸, 전주 칸은 아직 고치지 않았으면 지난주 보고의 금주 칸(inh) */
  function colSrc(wk, c) {
    const own = colOwn(recOf(wk), c);
    if (own) return { ov: isObj(own.ov) ? own.ov : {}, add: arrOf(own.add), inh: false };
    if (c === "prev") {
      const p = colOwn(recOf(addDays(wk, -7)), "cur");
      if (p) return { ov: isObj(p.ov) ? p.ov : {}, add: arrOf(p.add), inh: true };
    }
    return { ov: {}, add: [], inh: false };
  }
  /* 칸 보기 = 자동 항목(+ 고친 값) + 직접 넣은 항목, 분류별 순서대로 */
  function colView(wk, c) {
    const [from, to] = rangeOf(wk, c);
    const src = colSrc(wk, c);
    const items = [];
    autoItems(from, to).forEach((a, i) => {
      const o = isObj(src.ov[a.key]) ? src.ov[a.key] : {};
      const ed = typeof o.t === "string" || typeof o.d === "string";
      items.push({ key: a.key, auto: true, c: okC(o.c) ? o.c : a.c0, t: typeof o.t === "string" ? o.t : a.t0, d: typeof o.d === "string" ? o.d : a.d0,
        o: num(o.o) != null ? o.o : (i + 1) * 10, seq: i, ed, base: a, why: okC(o.c) && o.c === "off" ? (a.c0 === "off" ? a.why : "직접 뺌") : a.why });
    });
    src.add.forEach((m, i) => {
      if (!isObj(m) || !m.id || SEC_IDS.indexOf(m.c) < 0) return;
      items.push({ key: "m:" + m.id, id: m.id, auto: false, c: m.c, t: String(m.t || ""), d: String(m.d || ""), o: num(m.o) != null ? m.o : 1e6 + i, seq: 1e4 + i, ed: false });
    });
    const by = (a, b) => a.o - b.o || a.seq - b.seq;
    return {
      wk, c, from, to, inh: src.inh,
      secs: SECS.map(s => ({ id: s.id, label: s.label, items: items.filter(x => x.c === s.id).sort(by) })),
      off: items.filter(x => x.c === "off").sort((a, b) => a.seq - b.seq),
      all: items
    };
  }
  const findItem = (v, key) => v.all.find(x => x.key === key) || null;
  function secsShown(vp, vc) {
    const s = SEC_IDS.filter(id => [vp, vc].some(v => v.secs.find(x => x.id === id).items.length));
    return s.length ? s : ["sec", "saf"];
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
  /* 항목 고치기 — 자동 항목은 일정에서 만든 값과 다를 때만 저장(같으면 일정이 바뀔 때 따라감) */
  function setItem(wk, c, key, p) {
    const v0 = colView(wk, c), it = findItem(v0, key);
    if (!it) return false;
    mutate(wk, c, col => {
      if (it.auto) {
        const o = Object.assign({}, isObj(col.ov[key]) ? col.ov[key] : {});
        if (p.c !== undefined) { if (p.c === it.base.c0) delete o.c; else o.c = p.c; }
        if (p.t !== undefined) { if (p.t === it.base.t0) delete o.t; else o.t = p.t; }
        if (p.d !== undefined) { if (p.d === it.base.d0) delete o.d; else o.d = p.d; }
        if (p.restore) { delete o.t; delete o.d; }
        col.ov[key] = o;
      } else {
        const m = col.add.find(x => x && x.id === it.id);
        if (!m) return;
        if (p.c !== undefined && SEC_IDS.indexOf(p.c) >= 0) m.c = p.c;
        if (p.t !== undefined) m.t = p.t;
        if (p.d !== undefined) m.d = p.d;
      }
    });
    if (p.pos != null) placeAt(wk, c, key, p.pos);
    return true;
  }
  /* 분류 안 순서 — 그 분류 항목의 순서 값을 10, 20, … 으로 다시 매긴다 */
  function placeAt(wk, c, key, pos) {
    const v = colView(wk, c), it = findItem(v, key);
    if (!it || it.c === "off") return;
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
    const v = colView(wk, c), sec = v.secs.find(s => s.id === p.c);
    const id = uid();
    mutate(wk, c, col => { col.add.push({ id, c: p.c, t: p.t, d: p.d || "", o: sec.items.reduce((mx, x) => Math.max(mx, x.o), 0) + 10 }); });
    return id;
  }
  function delItem(wk, c, id) { mutate(wk, c, col => { col.add = col.add.filter(x => !(x && x.id === id)); }); }

  /* ── 줄 모양(엑셀 · 인쇄 · 화면 공통) ── */
  /* 들여쓰기 — 사용자가 띄어 쓴 줄은 그대로, 아니면 기호마다 원본 양식 자리(□ 5칸 · ○ 10칸 · - 4칸) */
  function stdLine(raw) {
    const s = String(raw == null ? "" : raw).replace(/\t/g, "    ").replace(/\s+$/, "");
    if (!s.trim()) return "";
    if (/^\s/.test(s)) return s;
    if (/^[○●◦]/.test(s)) return "          " + s;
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
  /* 한 칸(전주 · 금주)의 한 분류 → 엑셀 행 [{ k: sec | title | line | blank, x }] */
  function colLines(v, sid) {
    const sec = v.secs.find(s => s.id === sid);
    const out = [{ k: "sec", x: " [" + sec.label + "]" }];
    if (!sec.items.length) { out.push({ k: "line", x: NONE_LINE }, { k: "blank", x: "" }); return out; }
    sec.items.forEach((it, i) => {
      wrap(" " + (i + 1) + ". " + clean(it.t)).forEach(x => out.push({ k: "title", x }));
      detailLines(it.d).forEach(l => { if (!l) out.push({ k: "blank", x: "" }); else wrap(l).forEach(x => out.push({ k: "line", x })); });
      out.push({ k: "blank", x: "" });
    });
    return out;
  }
  /* 보고서 행 — 머리(전주 · 금주) · 파트 · 분류별 묶음(두 칸 같은 행에서 시작) */
  function sheetRows(wk) {
    const vp = colView(wk, "prev"), vc = colView(wk, "cur");
    const rows = [{ k: "hdr", l: hdrText(wk, "prev"), r: hdrText(wk, "cur") }, { k: "part", l: PART }];
    secsShown(vp, vc).forEach(sid => {
      const L = colLines(vp, sid), R = colLines(vc, sid);
      for (let i = 0; i < Math.max(L.length, R.length); i++) rows.push({ k: "body", l: L[i] || { k: "blank", x: "" }, r: R[i] || { k: "blank", x: "" } });
    });
    return rows;
  }

  /* ── 엑셀(.xlsx) — 팀 주간업무보고 KF 시트와 같은 열 · 병합 · 글꼴 · 채움 · 테두리 · 인쇄 설정. ZIP = SemisHwpx.zip ── */
  const xesc = (v) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const colName = (i) => { let s = "", n = i + 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const FILL = { none: 0, white: 2, pink: 3, lav: 4 };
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
    const font = (b) => `<font>${b ? "<b/>" : ""}<sz val="11"/><color rgb="FF000000"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font>`;
    const solid = (rgb) => `<fill><patternFill patternType="solid"><fgColor rgb="${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;
    const xml = () => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
      + `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2">${font(false)}${font(true)}</fonts>`
      + `<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${solid("FFFFFFFF")}${solid("FFFFE4E1")}${solid("FFE6E6FA")}</fills>`
      + `<borders count="${borders.length}">${borders.join("")}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>`
      + `<cellXfs count="${xfs.length}">${xfs.join("")}</cellXfs><cellStyles count="1"><cellStyle name="표준" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    return { xf, xml };
  }
  /* 행 → 칸 32개(A ~ AF). 반쪽 = A:P(0~15) · Q:AF(16~31), 파트 행은 A:AF 한 칸 */
  function sheetXML(rows, st) {
    const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const last = rows.length;
    const merges = [];
    const body = rows.map((row, ri) => {
      const rn = ri + 1, isLast = rn === last;
      const cells = [];
      const half = (h, text, kind) => {
        const c0 = h ? 16 : 0;
        const base = row.k === "hdr" ? { bold: true, fill: "pink", al: "c", T: 1, B: 1 } : { bold: kind === "sec" || kind === "title", fill: "white", al: "l", B: isLast ? 1 : 0 };
        for (let i = 0; i < 16; i++) {
          const o = Object.assign({}, base, { L: i === 0 ? 1 : 0, R: i === 15 ? 1 : 0 });
          Object.keys(o).forEach(k => { if (!o[k]) delete o[k]; });
          const ref = colName(c0 + i) + rn, s = st.xf(o);
          cells.push(i === 0 && text ? `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xesc(text)}</t></is></c>` : `<c r="${ref}" s="${s}"/>`);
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
      } else if (row.k === "hdr") { half(0, row.l, ""); half(1, row.r, ""); }
      else { half(0, row.l.x, row.l.k); half(1, row.r.x, row.r.k); }
      return `<row r="${rn}" spans="1:32" ht="18" customHeight="1">${cells.join("")}</row>`;
    }).join("");
    const cols = KF_COLS.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("") + `<col min="${KF_COLS.length + 1}" max="16384" width="9"/>`;
    return X + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
      + `<sheetPr/><dimension ref="A1:AF${last}"/><sheetViews><sheetView showGridLines="0" tabSelected="1" view="pageBreakPreview" zoomScaleNormal="100" zoomScaleSheetLayoutView="100" workbookViewId="0"><selection sqref="A1:P1"/></sheetView></sheetViews>`
      + `<sheetFormatPr defaultColWidth="9" defaultRowHeight="18" customHeight="1"/><cols>${cols}</cols><sheetData>${body}</sheetData>`
      + `<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>`
      + '<printOptions horizontalCentered="1"/><pageMargins left="0.11811023622047245" right="0.11811023622047245" top="0.55118110236220474" bottom="0.19685039370078741" header="0.31496062992125984" footer="0.23622047244094491"/>'
      + '<pageSetup paperSize="9" scale="57" fitToHeight="3" orientation="portrait"/></worksheet>';
  }
  function bookParts(wk) {
    const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const NSM = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", NSR = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const PR = "http://schemas.openxmlformats.org/package/2006/relationships";
    const rows = sheetRows(wk), st = styleBook();
    const sheet = sheetXML(rows, st);
    return [
      { name: "[Content_Types].xml", text: X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
      { name: "_rels/.rels", text: X + `<Relationships xmlns="${PR}"><Relationship Id="rId1" Type="${NSR}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
      { name: "xl/workbook.xml", text: X + `<workbook xmlns="${NSM}" xmlns:r="${NSR}"><bookViews><workbookView/></bookViews><sheets><sheet name="KF" sheetId="1" r:id="rId1"/></sheets>`
        + `<definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">KF!$A$1:$AF$${rows.length}</definedName><definedName name="_xlnm.Print_Titles" localSheetId="0">KF!$1:$1</definedName></definedNames><calcPr calcId="191029"/></workbook>` },
      { name: "xl/_rels/workbook.xml.rels", text: X + `<Relationships xmlns="${PR}"><Relationship Id="rId1" Type="${NSR}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${NSR}/styles" Target="styles.xml"/></Relationships>` },
      { name: "xl/styles.xml", text: st.xml() },
      { name: "xl/worksheets/sheet1.xml", text: sheet }
    ];
  }
  async function xlsxBytes(wk) {
    const Z = window.SemisHwpx;
    if (!Z || !Z.zip) throw new Error("zip");
    const te = new TextEncoder();
    return Z.zip(bookParts(wk).map(p => ({ name: p.name, data: te.encode(p.text) })));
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
      toast("엑셀로 내려받았습니다 — " + fileName(w));
    } catch (e) { toast("엑셀 파일을 만들지 못했습니다.", true); }
  }

  /* ── A4 인쇄(세로) — 엑셀과 같은 구성, 줄은 종이 폭에 맞춰 자연스럽게 ── */
  const indCls = (l) => { const n = /^ */.exec(l)[0].length; return n >= 10 ? "i4" : n >= 7 ? "i3" : n >= 4 ? "i2" : n >= 1 ? "i1" : "i0"; };
  function colHTML(v, sid, cls) {
    const sec = v.secs.find(s => s.id === sid);
    const ln = (l) => (l ? `<div class="${cls.ln} ${cls.pre}${indCls(l)}">${esc(l.trim())}</div>` : `<div class="${cls.ln} ${cls.pre}gap"></div>`);
    if (!sec.items.length) return `<div class="${cls.sh}">[${esc(sec.label)}]</div>${ln(NONE_LINE)}`;
    return `<div class="${cls.sh}">[${esc(sec.label)}]</div>` + sec.items.map((it, i) => `<div class="${cls.it}"><div class="${cls.t}">${i + 1}. ${esc(clean(it.t))}</div>${detailLines(it.d).map(ln).join("")}</div>`).join("");
  }
  function reportHTML(w) {
    w = w || wk;
    const vp = colView(w, "prev"), vc = colView(w, "cur");
    const cls = { sh: "sh", it: "it", t: "t", ln: "ln", pre: "" };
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
      .ln { --wi: .3em; padding-left: calc(var(--wi) + 1.1em); text-indent: -1.1em; white-space: pre-wrap; }
      .i1 { --wi: .6em; } .i2 { --wi: 1.2em; } .i3 { --wi: 1.9em; } .i4 { --wi: 2.6em; }
      .gap { height: .6em; }
      .foot { margin-top: 4px; font-size: 7.5pt; color: #555; text-align: right; }
    </style></head><body>
      <div class="cap"><b>${esc(TITLE)} — 인천화물팀 ${esc(PART)}</b><span>${esc(dotYMD(w))} ~ ${esc(dotYMD(addDays(w, 6)))}</span></div>
      <table><colgroup><col style="width:49.5%"><col></colgroup>
      <thead><tr><th>${esc(hdrText(w, "prev"))}</th><th>${esc(hdrText(w, "cur"))}</th></tr></thead>
      <tbody><tr class="part"><td colspan="2">${esc(PART)}</td></tr>
      ${secsShown(vp, vc).map(sid => `<tr class="sec"><td>${colHTML(vp, sid, cls)}</td><td>${colHTML(vc, sid, cls)}</td></tr>`).join("")}
      </tbody></table>
      <div class="foot">${esc(SeMIS.APP_NAME || "H:drive")} · ${esc(TITLE)} · 출력 ${esc(now)}${me() ? " · " + esc(me()) : ""}</div></body></html>`;
  }
  async function printDoc(html) {
    let fr = null;
    try {
      const signed = window.SemisFileAuth && SemisFileAuth.signHtml ? await SemisFileAuth.signHtml(html) : html;
      fr = document.createElement("iframe");
      fr.style.cssText = "position:fixed;right:0;bottom:0;width:2px;height:2px;border:0;visibility:hidden";
      document.body.appendChild(fr);
      const doc = fr.contentWindow.document;
      doc.open(); doc.write(signed); doc.close();
      setTimeout(() => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { /* 인쇄 대화상자를 못 여는 브라우저 */ } }, 200);
      setTimeout(() => { try { fr.remove(); } catch (e) { /* 이미 닫힘 */ } }, 120000);
    } catch (e) { toast("인쇄 대화상자를 열 수 없습니다.", true); if (fr) try { fr.remove(); } catch (x) { /* noop */ } }
  }

  /* ── 화면 ── */
  let wk = "";          // 보고 주(금주 일요일)
  let mcol = "cur";     // 좁은 화면에서 보는 칸
  const ensureWk = () => { if (!isISO(wk) || dowOf(wk) !== 0) wk = weekOf(todayISO()); return wk; };
  const scrCls = { sh: "wk-sh", it: "wk-it", t: "wk-t", ln: "wk-ln", pre: "wk-" };
  function itemHTML(it, i, c, canW) {
    const attrs = canW ? ` role="button" tabindex="0" data-wki="${esc(c + "|" + it.key)}"` : ` data-wki="${esc(c + "|" + it.key)}"`;
    const src = it.auto ? `<span class="wk-src" data-hint="${esc((it.ed ? "일정에서 가져와 고친 항목 · " : "일정에서 가져온 항목 · ") + it.base.when)}">${icon("calendar", 14)}</span>` : "";
    return `<div class="wk-it${canW ? " can" : ""}"${attrs}><div class="wk-t"><span class="wk-n">${i + 1}.</span><span class="wk-tt">${esc(clean(it.t))}</span>${src}</div>`
      + detailLines(it.d).map(l => (l ? `<div class="wk-ln wk-${indCls(l)}">${esc(l.trim())}</div>` : '<div class="wk-ln wk-gap"></div>')).join("") + "</div>";
  }
  function secCellHTML(v, sid, canW) {
    const sec = v.secs.find(s => s.id === sid);
    return `<div class="wk-sh">[${esc(sec.label)}]</div>`
      + (sec.items.length ? sec.items.map((it, i) => itemHTML(it, i, v.c, canW)).join("") : '<div class="wk-none">- 해당 없음</div>');
  }
  function sheetHTML(canW) {
    const vp = colView(wk, "prev"), vc = colView(wk, "cur");
    const hd = (v) => `<div class="wk-c wk-hc" data-col="${v.c}"><span>${esc(hdrText(wk, v.c))}</span>${v.inh ? `<span class="wk-inh" data-hint="지난주 보고의 금주 계획을 이어받았습니다 — 고치면 이 칸에 저장됩니다">지난주 계획</span>` : ""}</div>`;
    return `<section class="card wk-card" id="wk-sheet" data-mcol="${mcol}">
      <div class="wk-mseg seg" role="group" aria-label="보는 칸">${COLS.map(c => `<button type="button" class="seg-btn" data-wkm="${c.id}" aria-pressed="${c.id === mcol}">${esc(c.short)}</button>`).join("")}</div>
      <div class="wk-sheet">
        <div class="wk-row wk-hdr">${hd(vp)}${hd(vc)}</div>
        <div class="wk-row wk-part"><div class="wk-c">${esc(PART)}</div></div>
        ${secsShown(vp, vc).map(sid => `<div class="wk-row wk-body" data-sec="${sid}"><div class="wk-c" data-col="prev">${secCellHTML(vp, sid, canW)}</div><div class="wk-c" data-col="cur">${secCellHTML(vc, sid, canW)}</div></div>`).join("")}
      </div></section>`;
  }
  function offHTML(canW) {
    const rows = [];
    COLS.forEach(c => colView(wk, c.id).off.forEach(it => rows.push({ c, it })));
    if (!rows.length) return "";
    return `<section class="card" id="wk-off"><h2 class="card-title"><span class="ct-t">보고서에서 뺀 일정</span><span class="dc-meta">${rows.length}건</span></h2>
      <div class="table-wrap"><table class="tbl wk-otbl"><thead><tr><th>칸</th><th>일시</th><th>일정</th><th>사유</th></tr></thead><tbody>
      ${rows.map(({ c, it }) => `<tr data-wki="${esc(c.id + "|" + it.key)}"${canW ? ' class="wk-orow"' : ""}><td>${esc(c.short)}</td><td>${esc(it.base.when)}</td><td data-role="title">${esc(clean(it.t))}</td><td>${esc(it.why || "")}</td></tr>`).join("")}
      </tbody></table></div></section>`;
  }
  function barHTML() {
    const tw = weekOf(todayISO());
    return `<div class="wk-bar">
      <div class="wk-nav" role="group" aria-label="보고 주">
        <button type="button" class="icon-btn" id="wk-prev" aria-label="이전 주" data-hint="이전 주">${icon("chevl", 18)}</button>
        <b class="wk-range">${esc(dotYMD(wk))}(일) ~ ${esc(dotYMD(addDays(wk, 6)).slice(6))}(토)</b>
        <button type="button" class="icon-btn" id="wk-next" aria-label="다음 주" data-hint="다음 주">${icon("chevron", 18)}</button>
      </div>${wk !== tw ? '<button type="button" class="link-btn" id="wk-today">이번 주</button>' : ""}</div>`;
  }
  function render(root) {
    ensureWk();
    const canW = SeMIS.canEdit();
    const r = recOf(wk);
    const meta = r && r.at ? "저장 " + stamp(r.at) + (r.by ? " · " + r.by : "") : "초안";
    root.innerHTML = ui.head({ title: TITLE, meta, actions:
        `<button type="button" class="btn btn-primary" id="wk-xlsx">${icon("down", 16)}<span>엑셀 내려받기</span></button>`
        + (canW ? `<button type="button" class="btn btn-ghost btn-sm" id="wk-add">${icon("plus", 16)}<span>항목 추가</span></button>` : "")
        + (canW && r ? `<button type="button" class="btn btn-ghost btn-sm ph-rare" id="wk-reset">${icon("refresh", 16)}<span>초안으로 되돌리기</span></button>` : "")
        + `<button type="button" class="btn btn-ghost btn-sm no-print" data-print-btn="1" id="wk-print">${icon("print", 17)}<span>인쇄</span></button>` })
      + barHTML() + sheetHTML(canW) + offHTML(canW);
    wire(root, canW);
  }
  function go(w) { wk = w; SeMIS.renderView(); }
  function wire(root, canW) {
    $("#wk-xlsx", root).onclick = () => exportXlsx(wk);
    $("#wk-print", root).onclick = () => printDoc(reportHTML(wk));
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
    $$(".wk-it[data-wki], .wk-orow[data-wki]", root).forEach(el => {
      el.onclick = (e) => { if (e.target.closest("a")) return; open(el); };
      if (el.classList.contains("wk-it")) el.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(el); } };
    });
  }
  function resetWeek() {
    const r = recOf(wk);
    if (!r) return;
    SeMIS.confirmModal(dotYMD(wk) + " 주의 고친 내용을 지우고 일정에서 만든 초안으로 되돌릴까요?", () => {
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
  const insHTML = () => `<div class="wk-ins" role="group" aria-label="줄 기호 넣기">${[["□ ", "□ 항목"], ["○ ", "○ 세부"], ["- ", "- 줄"]].map(([v, lb]) => `<button type="button" class="wk-qb" data-wkins="${esc(v)}">${esc(lb)}</button>`).join("")}</div>`;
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
  function posOptions(v, it, c) {
    const items = v.secs.find(s => s.id === c).items.filter(x => !it || x.key !== it.key);
    const cur = it && it.c === c ? v.secs.find(s => s.id === c).items.findIndex(x => x.key === it.key) : items.length;
    return Array.from({ length: items.length + 1 }, (_, i) => `<option value="${i}"${i === cur ? " selected" : ""}>${i + 1}번째${i === items.length ? " (끝)" : ""}</option>`).join("");
  }
  function editForm(c, key) {
    if (!SeMIS.canEdit()) return;
    const v = colView(wk, c), it = findItem(v, key);
    if (!it) return;
    const col = COLS.find(x => x.id === c);
    const cats = SECS.map(s => [s.id, s.label]).concat(it.auto ? [["off", "빼기"]] : []);
    openModal(`<h3>${esc(col.short)} · 항목 고치기</h3>
      <div class="wk-form">
      <div class="form-row"><label>분류</label>${segHTML("cls", cats, it.c)}</div>
      <div class="form-grid wk-g2">
        <div class="form-row"><label for="wk-ft">제목</label><input id="wk-ft" maxlength="200" autocomplete="off" value="${esc(it.t)}"></div>
        <div class="form-row" id="wk-fpr"${it.c === "off" ? " hidden" : ""}><label for="wk-fp">순서</label><select id="wk-fp">${posOptions(v, it, it.c === "off" ? "sec" : it.c)}</select></div>
      </div>
      <div class="form-row"><label for="wk-fd">세부 내용</label>${insHTML()}<textarea id="wk-fd" rows="7" maxlength="3000" placeholder="□ (일시): 12월 7일(월) 10:00&#10;□ (목적): …">${esc(it.d)}</textarea></div>
      ${it.auto ? `<p class="wk-from">${icon("calendar", 14)}<span>일정 · ${esc(it.base.when)}${it.base.who.length ? " · " + esc(it.base.who.join(", ")) : ""}</span></p>` : ""}
      ${it.auto && it.base.memo ? `<details class="wk-memo"><summary>일정 메모</summary><div class="wk-memo-x">${esc(it.base.memo)}</div><button type="button" class="link-btn" id="wk-fmemo">세부 내용에 넣기</button></details>` : ""}
      </div>
      <div class="modal-actions">${it.auto && it.ed ? '<button type="button" class="link-btn" data-act="restore">일정 내용으로</button>' : ""}${it.auto ? "" : '<button type="button" class="link-btn danger" data-act="del">삭제</button>'}
        <span class="spacer" style="flex:1"></span><button type="button" class="btn btn-ghost" data-act="cancel">취소</button><button type="button" class="btn btn-primary" data-act="ok">저장</button></div>`, { sticky: true });
    const box = $("#modal-box"), ta = $("#wk-fd");
    wireIns(box, ta);
    wireSeg(box, "cls", (k) => {
      $("#wk-fpr").hidden = k === "off";
      if (k !== "off") $("#wk-fp").innerHTML = posOptions(v, it, k);
    });
    const mb = $("#wk-fmemo");
    if (mb) mb.onclick = () => {
      const ls = it.base.memo.split("\n");
      const add = ["□ (내용): " + ls[0]].concat(ls.slice(1).map(x => "○ " + x)).join("\n");
      ta.value = ta.value.replace(/\s+$/, "") + (ta.value.trim() ? "\n" : "") + add;
      ta.focus();
    };
    $("[data-act=cancel]", box).onclick = closeModal;
    const rb = $("[data-act=restore]", box);
    if (rb) rb.onclick = () => { setItem(wk, c, key, { restore: true }); closeModal(); toast("일정 내용으로 되돌렸습니다."); SeMIS.renderView(); };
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
      const t = clean($("#wk-ft").value);
      if (!t) { toast("제목을 적어 주세요.", true); $("#wk-ft").focus(); return; }
      const cls = segVal(box, "cls") || it.c;
      const p = { c: cls, t, d: ta.value.replace(/\s+$/, "") };
      if (cls !== "off") p.pos = Number($("#wk-fp").value);
      setItem(wk, c, key, p);
      closeModal();
      toast(cls === "off" ? "보고서에서 뺐습니다." : "저장했습니다.");
      SeMIS.renderView();
    };
  }
  function addForm(pre) {
    if (!SeMIS.canEdit()) return;
    pre = pre || {};
    openModal(`<h3>항목 추가</h3>
      <div class="wk-form">
      <div class="form-grid wk-g2">
        <div class="form-row"><label>칸</label>${segHTML("col", COLS.map(c => [c.id, c.short]), pre.c || "cur")}</div>
        <div class="form-row"><label>분류</label>${segHTML("cls", SECS.map(s => [s.id, s.label]), pre.cls || "sec")}</div>
      </div>
      <div class="form-row"><label for="wk-ft">제목</label><input id="wk-ft" maxlength="200" autocomplete="off" placeholder="예: 위험물보관소 안내 플래카드 신규 설치"></div>
      <div class="form-row"><label for="wk-fd">세부 내용</label>${insHTML()}<textarea id="wk-fd" rows="7" maxlength="3000" placeholder="□ (일시): 12월 15일(화)&#10;□ (내용): …"></textarea></div>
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
    SECS, COLS, KF_COLS, WRAP,
    weekOf, rangeOf, occs, autoItems, classify, memoOf, whenText, splitPlace, tkey,
    colView, colSrc, setItem, addItem, delItem, placeAt, mutate,
    stdLine, detailLines, textW, wrap, colLines, sheetRows, bookParts, xlsxBytes, fileName, reportHTML, hdrText,
    editForm, addForm, exportXlsx,
    setToday(t) { fixedToday = isISO(t) ? t : ""; },
    setWeek(w) { wk = isISO(w) ? weekOf(w) : ""; },
    get week() { return ensureWk(); }
  };
})();
