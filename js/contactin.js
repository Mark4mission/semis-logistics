/* 연락처 · 명단 반영 — 표(엑셀 · CSV · 한글 · 워드)에서 사람 · 부서 공용 메일을 규칙으로 읽고(AI 를 부르지 않음) 업무 연락처 · 인원 관리와 대조한다.
   접수 카운터(SemisDesk)와 아르고(연락처 수정)가 쓴다: 읽기 → 대조(새로 · 빈 칸 채움 · 바뀜 · 파일에 없음 · 다른 화면의 같은 사람) → 고른 것만 저장 → 되돌리기.
   ※ 공개 저장소 — 이 파일에 이름 · 번호 · 메일 실데이터를 넣지 않는다(공용 DB phonebook · roster · contacts 에만) */
"use strict";

(() => {
  const D = () => SeMIS.data;
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const arr = (v) => (Array.isArray(v) ? v : []);
  const norm = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  const nosp = (s) => String(s == null ? "" : s).replace(/\s+/g, "").toLowerCase();
  const digits = (s) => String(s == null ? "" : s).replace(/[^\d]/g, "");
  const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const isISO = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
  const p2 = (n) => String(n).padStart(2, "0");
  let fixedToday = "";
  const todayISO = () => fixedToday || (() => { const d = new Date(); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); })();
  const SELF = "에어제타";
  const MAX_ROWS = 600;

  /* ── 읽기: 머리줄 찾기 ── */
  /* 순서가 중요 — '휴대전화'는 전화보다 먼저, '담당자'는 담당 업무보다 먼저 */
  const HEADS = [
    ["emp", /^(사번|사원번호|직원번호|empno|사원no)$/],
    ["name", /^(성명|이름|담당자|담당자명|성명\(국문\)|name)$/],
    ["email", /(이메일|전자우편|e-?mail|메일주소|^메일$|^mail$)/],
    ["mobile", /(휴대|핸드폰|모바일|^hp$|^h\.p\.?$|mobile|cell)/],
    ["ext", /내선/],
    ["office", /(전화|직통|사무실|연락처|^tel|phone|구내)/],
    ["rank", /^(직급|직위|position|grade)$/],
    ["role", /^(직책|보직|역할|role)$/],
    ["duty", /^(담당업무|업무|담당|직무|업무내용)$/],
    ["note", /^(비고|메모|참고|note|remarks?)$/],
    ["unit", /^(소속|부서|부서명|파트|팀|팀명|구분|섹션|조직|소속부서|department|dept|section|team)$/]
  ];
  /* 교육 이수자 · 실적 명단처럼 연락처가 아닌 표 — 이런 칸이 있으면 이 엔진은 손대지 않는다(판독 · 다른 흐름으로) */
  const NOT_CONTACT = /(과정|교육|수료|이수|점수|시험|일자|날짜|기간|시간|서명|건수|실적|금액|수량)/;
  const headOf = (v) => { const s = nosp(v).replace(/[:：]$/, ""); if (!s) return ""; const h = HEADS.find(x => x[1].test(s)); return h ? h[0] : ""; };
  const SHARED_RE = /^(공용|공통|대표|부서공용|팀공용|공용메일|대표메일|공용계정|공용주소|공용메일주소)$/;
  const SKIP_RE = /^(계|합계|소계|총계|-+|※.*)$/;
  const isPersonName = (v) => /^[가-힣]{2,5}$/.test(nosp(v)) || /^[A-Za-z][A-Za-z .'-]{1,30}$/.test(norm(v));
  const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
  const emailsIn = (v) => (String(v || "").match(EMAIL_RE) || []).map(m => m.toLowerCase());
  const domainOf = (m) => { const s = String(m || ""); const i = s.lastIndexOf("@"); return i > 0 ? s.slice(i + 1).toLowerCase() : ""; };

  /* 번호 모양 — 하이픈 없이 적은 번호만 맞춘다(업무 연락처와 같은 규칙) */
  function fmtPhone(d) {
    if (window.SemisPhonebook && SemisPhonebook.fmtPhone) return SemisPhonebook.fmtPhone(d);
    if (/^01\d{9}$/.test(d)) return d.slice(0, 3) + "-" + d.slice(3, 7) + "-" + d.slice(7);
    if (/^02\d{8}$/.test(d)) return "02-" + d.slice(2, 6) + "-" + d.slice(6);
    if (/^0\d{2}\d{7,8}$/.test(d)) return d.slice(0, 3) + "-" + d.slice(3, d.length - 4) + "-" + d.slice(-4);
    return d;
  }
  /* 칸 하나 → [{ t: mobile | office | ext, v }] — 'T 5470' · 'H.P' 같은 머리 글자는 뗀다 */
  function phonesIn(v) {
    const out = [];
    String(v == null ? "" : v).split(/[,/;\n]|\s{2,}/).forEach(part => {
      const s = part.replace(/^\s*(tel|t|h\.?p\.?|hp|m|내선|직통|☎|전화)[.:\s)]*/i, "").trim();
      const d = digits(s);
      if (!d || /[A-Za-z가-힣]{2,}/.test(s)) return;
      if (/^01\d{8,9}$/.test(d)) out.push({ t: "mobile", v: fmtPhone(d) });
      else if (d.length >= 3 && d.length <= 5 && s.replace(/[\s-]/g, "").length === d.length) out.push({ t: "ext", v: d });
      else if (d.length >= 7 && d.length <= 12) out.push({ t: "office", v: fmtPhone(d) });
    });
    return out;
  }
  const ROLE_SKIP = /^(팀원|사원|직원|-)$/;
  const titleOf = (rank, role) => [norm(rank), ROLE_SKIP.test(nosp(role)) ? "" : norm(role)].filter(Boolean).join("/");
  /* 표 위 제목 줄 · 파일 이름에서 '어느 부서의 연락처인지' — '◆ ○○팀 이메일 및 내선번호' → '○○팀' */
  const TITLE_JUNK = /(이메일|e-?mail|메일|내선번호|내선|전화번호|전화|연락처|연락망|비상연락망|주소록|명단|현황|목록|리스트|list|번호|\b및\b|최신|최종|수정본|\(\d+\)|\d{4}[.\-]?\d{1,2}[.\-]?\d{0,2}|\d{6,8})/gi;
  function cleanTitle(s) {
    let t = String(s || "").replace(/\.[A-Za-z0-9]{2,5}$/, "").replace(/[◆◇■□●○▶▷※★☆*·\-_[\]{}<>]/g, " ");
    t = t.replace(TITLE_JUNK, " ").replace(/\s(및|와|과)\s/g, " ");
    t = norm(t).replace(/^(및|와|과)\s|\s(및|와|과)$/g, "");
    return t.length >= 2 && t.length <= 40 ? t : "";
  }

  /* 칸 머리 · 병합된 소속(SemisRoster.gridOf 가 아래로 채움) → 사람 · 공용 줄 */
  function headerIndex(g) {
    for (let i = 0; i < Math.min(g.length, 25); i++) {
      const hs = g[i].map(headOf);
      const has = (k) => hs.indexOf(k) >= 0;
      if (has("name") && (has("email") || has("mobile") || has("ext") || has("office") || has("emp"))) return i;
    }
    return -1;
  }
  function parseGrid(g) {
    const h = headerIndex(g);
    if (h < 0) return null;
    const hd = g[h], hs = hd.map(headOf);
    if (hd.some(v => !headOf(v) && NOT_CONTACT.test(nosp(v)))) return { notContact: true };
    if (hs.filter(k => k === "name").length > 1) return { multiName: true };
    /* 소속 칸 = 머리 '소속 · 부서 …' + 그 뒤의 빈 머리 칸(가로 병합) */
    const unitCols = [];
    hs.forEach((k, i) => {
      if (k === "unit") { unitCols.push(i); for (let j = i + 1; j < hd.length && !norm(hd[j]) && !hs[j]; j++) unitCols.push(j); }
    });
    const col = (k) => hs.indexOf(k);
    const cName = col("name");
    const cols = (k) => hs.map((x, i) => (x === k ? i : -1)).filter(i => i >= 0);
    const title = g.slice(0, h).map(r => r.map(norm).filter(Boolean)).filter(r => r.length === 1).map(r => cleanTitle(r[0])).find(Boolean) || "";
    const cur = unitCols.map(() => "");
    const rows = [];
    for (let r = h + 1; r < g.length && rows.length < MAX_ROWS; r++) {
      const row = g[r];
      if (!row || !row.some(v => norm(v))) continue;
      let changed = false;
      unitCols.forEach((c, li) => {
        const v = norm(row[c]);
        if (v) { if (v !== cur[li]) { cur[li] = v; changed = true; for (let j = li + 1; j < cur.length; j++) cur[j] = ""; } }
        else if (changed) cur[li] = "";
      });
      const nm = norm(row[cName]);
      if (headOf(nm) === "name" || SKIP_RE.test(nosp(nm))) continue;
      const emails = cols("email").flatMap(c => emailsIn(row[c]));
      const ph = { mobile: "", office: "", ext: "" };
      ["mobile", "ext", "office"].forEach(k => cols(k).forEach(c => phonesIn(row[c]).forEach(p => {
        if (k === "mobile" && p.t !== "mobile") { if (!ph.office && p.t === "office") ph.office = p.v; return; }
        if (!ph[p.t]) ph[p.t] = p.v;
      })));
      const unit = cur.filter(Boolean).filter((v, i, a) => i === 0 || v !== a[i - 1]);
      const base = { unit, email: "", ...ph, emp: col("emp") >= 0 ? norm(row[col("emp")]).replace(/\.0$/, "").replace(/\s+/g, "") : "",
        title: titleOf(col("rank") >= 0 ? row[col("rank")] : "", col("role") >= 0 ? row[col("role")] : ""), rank: col("rank") >= 0 ? norm(row[col("rank")]) : "",
        duty: col("duty") >= 0 ? norm(row[col("duty")]) : "", note: col("note") >= 0 ? norm(row[col("note")]) : "" };
      if (isPersonName(nm) && !SHARED_RE.test(nosp(nm))) rows.push(Object.assign({ kind: "person", name: nm }, base, { email: emails[0] || "" }));
      else if ((SHARED_RE.test(nosp(nm)) || !nm) && (emails.length || ph.office || ph.ext || ph.mobile) && unit.length) {
        if (!emails.length) rows.push(Object.assign({ kind: "shared", name: "" }, base));
        else emails.forEach(m => rows.push(Object.assign({ kind: "shared", name: "" }, base, { email: m })));
      }
    }
    return { title, rows, heads: { emp: col("emp") >= 0, email: cols("email").length > 0, phone: cols("mobile").length + cols("ext").length + cols("office").length > 0 } };
  }
  /* 공용 줄의 번호가 같은 소속 사람 줄과 같으면(병합 칸) 그 사람 번호 — 공용 줄에는 넣지 않는다 */
  function dropSharedDup(rows) {
    const key = (x) => x.unit.join("/");
    rows.filter(x => x.kind === "shared").forEach(x => {
      const ps = rows.filter(p => p.kind === "person" && key(p) === key(x));
      ["office", "ext", "mobile"].forEach(k => { if (x[k] && ps.some(p => samePhone(p.office, x[k]) || samePhone(p.ext, x[k]) || samePhone(p.mobile, x[k]))) x[k] = ""; });
    });
    return rows.filter(x => x.kind === "person" || x.email || x.office || x.ext || x.mobile);
  }
  const majority = (xs) => { const m = {}; let best = "", n = 0; xs.map(norm).filter(Boolean).forEach(v => { m[v] = (m[v] || 0) + 1; if (m[v] > n) { n = m[v]; best = v; } }); return best; };
  function finish(rows, o) {
    rows = dropSharedDup(rows);
    return { src: o.src || "table", title: o.title || "", fname: String(o.name || ""), domain: majority(rows.map(x => domainOf(x.email))), rows, heads: o.heads || {} };
  }
  /* grids = SemisRoster.gridOf 결과들. 연락처 표가 아니면 null. 사번만 있는 인원 현황 표는 mode rosterxls(기존 '인원 현황 엑셀 반영' 규칙) */
  function parseGrids(grids, o) {
    o = o || {};
    let best = null, blocked = false;
    arr(grids).forEach(g => {
      const p = parseGrid(arr(g));
      if (!p) return;
      if (p.notContact || p.multiName) { blocked = blocked || p.notContact; return; }
      if (!best || p.rows.length > best.rows.length) best = p;
    });
    const rx = !blocked && window.SemisRoster && SemisRoster.parseRoster ? safe(() => SemisRoster.parseRoster(arr(grids))) : null;
    if (best && (best.heads.email || best.heads.phone) && best.rows.length >= 2)
      return finish(best.rows, { title: best.title || cleanTitle(o.name), name: o.name, heads: best.heads });
    if (rx && arr(rx.people).length >= 2) return { src: "rosterxls", title: cleanTitle(o.name), fname: String(o.name || ""), domain: "", rows: [], rx: clone(rx), heads: { emp: true } };
    return null;
  }
  function safe(f) { try { return f(); } catch (e) { return null; } }
  /* AI 판독(PDF · 사진)에서 온 줄 — 같은 모양으로 */
  function fromRows(list, o) {
    o = o || {};
    const rows = [];
    arr(list).slice(0, MAX_ROWS).forEach(c => {
      if (!isObj(c)) return;
      const unit = String(c.unit || "").split(/\s*[>›/·]\s*/).map(norm).filter(Boolean).slice(0, 4);
      const ph = { mobile: "", office: "", ext: "" };
      ["mobile", "office", "ext"].forEach(k => phonesIn(c[k]).forEach(p => { if (!ph[p.t]) ph[p.t] = p.v; }));
      const nm = norm(c.name);
      const base = { unit, email: emailsIn(c.email)[0] || "", ...ph, emp: norm(c.emp).replace(/\s+/g, ""), title: titleOf(c.rank, c.role), rank: norm(c.rank), duty: norm(c.duty), note: norm(c.note) };
      if (isPersonName(nm) && !SHARED_RE.test(nosp(nm))) rows.push(Object.assign({ kind: "person", name: nm }, base));
      else if (unit.length && (base.email || ph.office || ph.ext || ph.mobile)) rows.push(Object.assign({ kind: "shared", name: "" }, base));
    });
    if (rows.length < 1) return null;
    return finish(rows, { src: "ai", title: cleanTitle(o.title) || cleanTitle(o.name), name: o.name, heads: { email: rows.some(x => x.email), phone: true, emp: rows.some(x => x.emp) } });
  }
  /* 표를 담을 수 있는 형식만 — 한글 · 워드는 파일 이름이 연락처 · 명단일 때만(공문 속 참석자 표를 연락처로 오인하지 않게) */
  const TABLE_KINDS = ["xlsx", "xls", "csv"], DOC_KINDS = ["docx", "hwpx", "hwp"];
  const NAME_HINT = /(연락처|연락망|이메일|e-?mail|메일|전화번호|내선|명단|주소록|조직도|인원\s?현황)/i;
  const pvKind = (name) => (window.SemisPreview && SemisPreview.kindOf ? SemisPreview.kindOf(name) : "");
  const can = (name) => { const k = pvKind(name); return TABLE_KINDS.indexOf(k) >= 0 || (DOC_KINDS.indexOf(k) >= 0 && NAME_HINT.test(String(name || ""))); };
  async function readFile(file) {
    const name = String((file && file.name) || "");
    if (!can(name) || !window.SemisPreview || !SemisPreview.build || !window.SemisRoster || !SemisRoster.gridOf) return null;
    const u8 = new Uint8Array(await file.arrayBuffer());
    const out = await SemisPreview.build(name, u8);
    const grids = [];
    arr(out && out.parts).forEach(pt => {
      const d = new DOMParser().parseFromString(String(pt.doc || ""), "text/html");
      Array.from(d.querySelectorAll("table")).forEach(t => { if (!t.parentElement || !t.parentElement.closest("table")) grids.push(SemisRoster.gridOf(t)); });
    });
    return parseGrids(grids, { name });
  }

  /* ── 비교 ── */
  function samePhone(a, b) {
    const x = digits(a), y = digits(b);
    if (!x || !y) return false;
    if (x === y) return true;
    const s = x.length < y.length ? x : y, l = x.length < y.length ? y : x;
    return s.length >= 3 && s.length <= 5 && l.length >= 7 && l.slice(-s.length) === s;
  }
  /* 직급 · 직책: '과장' 에 '과장/팀원' 은 같은 말, '부장' → '부장/팀장' 은 덧붙임(채움) */
  function titleRel(cur, nw) {
    const sp = (s) => nosp(s).split("/").filter(Boolean);
    const a = sp(cur), b = sp(nw);
    if (!b.length) return "same";
    if (!a.length) return "fill";
    if (b.every(x => a.indexOf(x) >= 0)) return "same";
    if (a.every(x => b.indexOf(x) >= 0)) return "fill";
    return "chg";
  }
  const LB = { email: "이메일", office: "전화", ext: "내선", mobile: "휴대전화", title: "직급 · 직책", name: "이름", left: "재직" };

  /* ── 저장 곳 ── */
  const PB = () => (isObj(D().phonebook) ? D().phonebook : null);
  function ensurePB() {
    let s = PB();
    if (!s) s = D().phonebook = { asOf: "", notes: [], groups: [], rows: [] };
    if (!Array.isArray(s.groups)) s.groups = [];
    if (!Array.isArray(s.rows)) s.rows = [];
    return s;
  }
  const pbRows = () => arr(PB() && PB().rows).filter(r => isObj(r) && r.id);
  const pbGroups = () => arr(PB() && PB().groups).filter(g => isObj(g) && g.id);
  const RO = () => (isObj(D().roster) ? D().roster : null);
  const roPeople = () => arr(RO() && RO().people).filter(p => isObj(p) && p.id);
  const roActive = () => roPeople().filter(p => !p.left);
  const ctSecs = () => arr(isObj(D().contacts) ? D().contacts.sections : []).filter(s => isObj(s) && s.type === "people");
  const empKey = (s) => String(s == null ? "" : s).replace(/[^0-9A-Za-z]/g, "").toLowerCase().replace(/^kj(?=\d)/, "");
  const okey = (s) => String(s == null ? "" : s).replace(/㈜|\(주\)|주식회사|\([^)]*\)/g, "").replace(/[\s·.\-_]/g, "").toLowerCase();
  const pbWho = (r) => norm(r.name) || (norm(r.dept) ? norm(r.dept) + " 공용" : "(이름 없음)");
  const xWho = (x) => x.name || ((x.unit[x.unit.length - 1] || "") + " 공용");

  /* 어느 구역(업무 연락처) · 인원 관리에 넣을지 — 이미 있는 사람과 많이 겹치는 곳 */
  function votes(parsed) {
    const pv = {}, rows = pbRows(), dom = parsed.domain;
    let rv = 0;
    const ra = roActive();
    parsed.rows.filter(x => x.kind === "person").forEach(x => {
      let r = x.email ? rows.find(y => norm(y.name) && String(y.email || "").toLowerCase() === x.email) : null;
      if (!r) { const c = rows.filter(y => nosp(y.name) === nosp(x.name) && (!dom || !y.email || domainOf(y.email) === dom)); if (c.length === 1) r = c[0]; }
      if (r) pv[r.group] = (pv[r.group] || 0) + 1;
      const e = x.emp ? ra.find(p => p.emp && empKey(p.emp) === empKey(x.emp)) : null;
      const m = e || (x.email ? ra.find(p => String(p.email || "").toLowerCase() === x.email) : null) || (ra.filter(p => nosp(p.name) === nosp(x.name)).length === 1 ? ra.find(p => nosp(p.name) === nosp(x.name)) : null);
      if (m) rv++;
    });
    return { pv, rv };
  }
  function guess(parsed) {
    if (parsed.src === "rosterxls") return "roster";
    if (parsed.heads && parsed.heads.emp && parsed.rows.some(x => x.emp)) return "roster";
    const { pv, rv } = votes(parsed);
    const gs = pbGroups();
    let best = "", n = 0;
    gs.forEach(g => { if ((pv[g.id] || 0) > n) { n = pv[g.id]; best = g.id; } });
    if (rv > n && rv >= 2) return "roster";
    if (best) return best;
    const t = nosp(parsed.title), f = nosp(cleanTitle(parsed.fname));
    const hit = gs.find(g => { const k = nosp(g.name); return k && ((t && (k.indexOf(t) >= 0 || t.indexOf(k) >= 0)) || (f && (k.indexOf(f) >= 0 || f.indexOf(k) >= 0))); });
    return hit ? hit.id : "_new";
  }
  function targets(parsed) {
    const out = pbGroups().map(g => ({ id: g.id, label: "업무 연락처 › " + norm(g.name) }));
    out.push({ id: "_new", label: "업무 연락처 › 새 구역" });
    if (window.SemisRoster) out.push({ id: "roster", label: "인원 관리" });
    return parsed && parsed.src === "rosterxls" ? out.filter(x => x.id === "roster") : out;
  }

  /* ── 대조안 ──
     items[{ id, sec: chg 바뀜 | del 파일에 없음 | add 새로 | fill 빈 칸 채움 | also 다른 화면의 같은 사람, on, who, what, from, to, op{…} }]
     user 결정(12-03): 새로 · 채움만이면 자동 저장(접수 카운터), 바뀜 · 파일에 없음이 있으면 확인 — 파일에 없음도 미리 체크 */
  let seq = 0;
  const iid = () => "c" + (++seq);
  function plan(parsed, opt) {
    opt = opt || {};
    const target = opt.target || guess(parsed);
    const p = target === "roster" ? (parsed.src === "rosterxls" ? planRosterXls(parsed) : planRoster(parsed)) : planPB(parsed, target, opt.newName);
    p.items.forEach(i => { if (i.on === undefined) i.on = true; });
    p.counts = countOf(p.items);
    p.auto = !!(p.matched && !p.isNew && !p.counts.chg && !p.counts.del && !p.counts.also && (p.counts.add + p.counts.fill) > 0);
    return p;
  }
  function countOf(items) {
    const c = { chg: 0, del: 0, add: 0, fill: 0, also: 0 };
    items.forEach(i => { c[i.sec] = (c[i.sec] || 0) + 1; });
    return c;
  }
  function matchPB(x, rows, gid, used, dom, orgM) {
    const free = rows.filter(r => !used.has(r.id));
    if (x.email) {
      const e = free.filter(r => norm(r.name) && String(r.email || "").toLowerCase() === x.email);
      if (e.length) return e.find(r => r.group === gid) || e[0];
    }
    const c = free.filter(r => nosp(r.name) && nosp(r.name) === nosp(x.name)
      && (r.group === gid || (dom && domainOf(r.email) === dom) || (orgM && okey(r.org) === okey(orgM))));
    const inG = c.filter(r => r.group === gid);
    if (inG.length === 1) return inG[0];
    if (inG.length > 1) return { amb: inG.length };
    if (c.length === 1) return c[0];
    return c.length > 1 ? { amb: c.length } : null;
  }
  function diffFields(x, r, store, items, who, fields) {
    const push = (sec, f, from, to) => items.push({ id: iid(), sec, who, what: LB[f] || f, from, to, op: { s: store, id: r.id, f, to } });
    fields.forEach(f => {
      if (f === "title") {
        const nw = store === "roster" ? (x.rank || x.title.split("/")[0] || "") : x.title;
        const rel = titleRel(r.title, nw);
        if (rel !== "same") push(rel, "title", norm(r.title), nw);
      } else if (f === "email") {
        if (!x.email || String(r.email || "").toLowerCase() === x.email) return;
        push(r.email ? "chg" : "fill", "email", norm(r.email), x.email);
      } else if (f === "mobile") {
        if (!x.mobile || samePhone(r.mobile, x.mobile)) return;
        push(r.mobile ? "chg" : "fill", "mobile", norm(r.mobile), x.mobile);
      } else if (f === "office" || f === "ext") {
        const v = x[f];
        if (!v || samePhone(r.office, v) || samePhone(r.ext, v)) return;
        const tf = store === "roster" ? "office" : f;   // 인원 관리는 '구내전화' 한 칸
        if (store === "roster" && f === "ext" && x.office) return;
        push(r[tf] ? "chg" : "fill", tf, norm(r[tf]), v);
      }
    });
  }
  /* 바뀐 번호 · 메일을 가진 같은 사람(이름 같고 옛 값도 같음)이 다른 화면에 있으면 함께 고칠지 */
  function alsoFor(items, who, name, f, from, to, self) {
    if (!from || !to) return;
    const sameOld = (v) => (f === "email" ? String(v || "").toLowerCase() === String(from).toLowerCase() : samePhone(v, from));
    const k = nosp(name);
    const me = (s, id) => s === self.s && id === self.id;
    const taken = (s, id) => items.some(i => i.op && i.op.s === s && i.op.id === id && i.op.f);
    if (!k) return;
    if (f === "email" || f === "mobile" || f === "office" || f === "ext")
      pbRows().forEach(r => { if (!me("phonebook", r.id) && !taken("phonebook", r.id) && nosp(r.name) === k && sameOld(r[f])) items.push({ id: iid(), sec: "also", who, what: "업무 연락처 " + LB[f], from: norm(r[f]), to, op: { s: "phonebook", id: r.id, f, to } }); });
    const rf = f === "ext" ? "office" : f;
    if (rf === "email" || rf === "mobile" || rf === "office")
      roPeople().forEach(p => { if (!me("roster", p.id) && !taken("roster", p.id) && !p.left && nosp(p.name) === k && sameOld(p[rf])) items.push({ id: iid(), sec: "also", who, what: "인원 관리 " + LB[rf], from: norm(p[rf]), to, op: { s: "roster", id: p.id, f: rf, to } }); });
    if (rf === "mobile" || rf === "office")
      ctSecs().forEach(sc => arr(sc.rows).forEach(r => { if (isObj(r) && nosp(r.name) === k && sameOld(r[rf])) items.push({ id: iid(), sec: "also", who, what: "비상연락망 " + LB[rf], from: norm(r[rf]), to, op: { s: "contacts", sid: sc.id, id: r.id, f: rf, to } }); }));
  }
  function addAlso(items, nameOf) {
    items.filter(i => i.sec === "chg" && i.op && i.op.f && i.op.f !== "title").forEach(i => alsoFor(items, i.who, nameOf(i), i.op.f, i.from, i.to, i.op));
  }
  function planPB(parsed, target, newName) {
    const rows = pbRows(), g = target === "_new" ? null : pbGroups().find(x => x.id === target) || null;
    const gid = g ? g.id : "_new";
    const inG = g ? rows.filter(r => r.group === g.id) : [];
    const orgM = majority(inG.map(r => r.org)), deptM = majority(inG.filter(r => norm(r.name)).map(r => r.dept));
    const used = new Set(), items = [];
    let matched = 0;
    const nameOfItem = {};
    /* 새 구역을 고르면 파일 그대로 새 구역에 넣는다(다른 구역의 같은 사람과 맞추지 않음) */
    parsed.rows.filter(x => x.kind === "person").forEach(x => {
      const r = g ? matchPB(x, rows, gid, used, parsed.domain, orgM) : null;
      if (r && r.id) {
        used.add(r.id); matched++;
        const before = items.length;
        diffFields(x, r, "phonebook", items, pbWho(r) + (r.group !== gid ? " (" + (pbGroups().find(q => q.id === r.group) || {}).name + ")" : ""), ["title", "email", "office", "ext", "mobile"]);
        items.slice(before).forEach(i => { nameOfItem[i.id] = r.name; });
        return;
      }
      const rec = { group: gid, org: orgM, dept: deptM, name: x.name, title: x.title, duty: x.duty || x.unit.join(" · "), ext: x.ext, office: x.office, mobile: x.mobile, email: x.email, note: x.note, check: false, verify: "" };
      items.push({ id: iid(), sec: "add", who: x.name, what: "새로", to: [x.title, x.email, x.office || x.ext, x.mobile].filter(Boolean).join(" · "),
        on: !(r && r.amb), warn: r && r.amb ? "같은 이름 " + r.amb + "명 — 확인" : "", op: { s: "phonebook", add: rec } });
    });
    parsed.rows.filter(x => x.kind === "shared").forEach(x => {
      const leaf = x.unit[x.unit.length - 1] || "";
      const free = inG.filter(r => !used.has(r.id) && !norm(r.name));
      const r = (x.email && free.find(y => String(y.email || "").toLowerCase() === x.email))
        || (free.filter(y => nosp(y.dept) === nosp(leaf) && (!y.email || !x.email)).length === 1 ? free.find(y => nosp(y.dept) === nosp(leaf) && (!y.email || !x.email)) : null);
      if (r) { used.add(r.id); matched++; diffFields(x, r, "phonebook", items, pbWho(r), ["email", "office", "ext", "mobile"]); return; }
      const rec = { group: gid, org: orgM, dept: leaf, name: "", title: "공용", duty: x.unit.slice(0, -1).join(" · "), ext: x.ext, office: x.office, mobile: x.mobile, email: x.email, note: "", check: false, verify: "" };
      items.push({ id: iid(), sec: "add", who: xWho(x), what: "새로", to: [x.email, x.office || x.ext].filter(Boolean).join(" · "), op: { s: "phonebook", add: rec } });
    });
    /* 공용 줄이 없는 파일이면 구역의 공용(이름 없는) 줄은 지움 후보가 아님 */
    const hasShared = parsed.rows.some(x => x.kind === "shared");
    const miss = inG.filter(r => !used.has(r.id) && (hasShared || norm(r.name)));
    const inGMatched = inG.filter(r => used.has(r.id)).length;
    const base = inG.filter(r => hasShared || norm(r.name)).length;
    const partial = base > 0 && inGMatched / base < 0.5;
    miss.forEach(r => items.push({ id: iid(), sec: "del", who: pbWho(r), what: "목록에서 지움", from: [r.title, r.duty || r.dept].filter(Boolean).join(" · "), on: !partial, op: { s: "phonebook", del: r.id } }));
    addAlso(items, (i) => nameOfItem[i.id] || i.who);
    return { kind: "pb", target: gid, isNew: !g, newName: g ? "" : (newName || parsed.title || cleanTitle(parsed.fname) || "새 구역"),
      targetLabel: g ? "업무 연락처 › " + norm(g.name) : "업무 연락처 › 새 구역", route: "phonebook", items, matched, partial, total: parsed.rows.length };
  }
  function planRoster(parsed) {
    const ps = roPeople(), act = ps.filter(p => !p.left), used = new Set(), items = [], grpSeen = new Set();
    const G = (p) => (window.SemisRoster ? SemisRoster.groupOf(p) : norm(p.part || p.org));
    let matched = 0;
    parsed.rows.filter(x => x.kind === "person").forEach(x => {
      const free = act.filter(p => !used.has(p.id));
      let p = x.emp ? free.find(q => q.emp && empKey(q.emp) === empKey(x.emp)) : null;
      if (!p && x.email) p = free.find(q => String(q.email || "").toLowerCase() === x.email);
      let amb = 0;
      if (!p) {
        const c = free.filter(q => nosp(q.name) === nosp(x.name));
        const scoped = x.unit.length ? c.filter(q => x.unit.some(u => nosp(u) === nosp(G(q)) || nosp(u) === nosp(q.org))) : [];
        p = scoped.length === 1 ? scoped[0] : c.length === 1 ? c[0] : null;
        if (!p && c.length > 1) amb = c.length;
      }
      if (p) {
        used.add(p.id); matched++; grpSeen.add(G(p));
        diffFields(x, p, "roster", items, p.name, ["title", "email", "office", "ext", "mobile"]);
        if (x.emp && !p.emp) items.push({ id: iid(), sec: "fill", who: p.name, what: "사번", from: "", to: x.emp, op: { s: "roster", id: p.id, f: "emp", to: x.emp } });
        return;
      }
      items.push({ id: iid(), sec: "add", who: x.name, what: "새로", to: [x.unit.join(" · "), x.rank || x.title, x.email, x.office || x.ext, x.mobile].filter(Boolean).join(" · "),
        on: !amb, warn: amb ? "같은 이름 " + amb + "명 — 확인" : "", op: { s: "roster", add: { x } } });
    });
    const scope = act.filter(p => grpSeen.has(G(p)));
    const miss = scope.filter(p => !used.has(p.id));
    const partial = scope.length > 0 && (scope.length - miss.length) / scope.length < 0.5;
    miss.forEach(p => items.push({ id: iid(), sec: "del", who: p.name, what: "퇴직 · 전출 처리", from: [G(p), p.title].filter(Boolean).join(" · "), on: !partial, op: { s: "roster", left: p.id } }));
    addAlso(items, (i) => i.who);
    return { kind: "roster", target: "roster", isNew: false, targetLabel: "인원 관리", route: "roster", items, matched, partial, total: parsed.rows.length,
      groups: Array.from(grpSeen) };
  }
  /* 인원 현황 엑셀(사번 · 성명 · 파트 …) — 인원 관리의 '인원 현황 엑셀 반영'과 같은 규칙(SemisRoster.rosterDiff) */
  function planRosterXls(parsed) {
    const items = [];
    const df = window.SemisRoster ? SemisRoster.rosterDiff(parsed.rx) : { add: [], chg: [], gone: [] };
    df.add.forEach(n => items.push({ id: iid(), sec: "add", who: n.name, what: "새로", to: [n.part, n.emp, n.title].filter(Boolean).join(" · "), op: { s: "roster", addx: clone(n) } }));
    const RLB = { name: "이름", part: "파트", title: "직급", gender: "성별", left: "재직", emp: "사번" };
    df.chg.forEach(c => Object.keys(c.d).forEach(f => {
      const from = norm(c.p[f]), to = c.d[f];
      items.push({ id: iid(), sec: from ? "chg" : "fill", who: c.p.name, what: f === "left" ? "재직(복귀)" : RLB[f] || f, from: f === "left" ? "퇴직 · 전출 " + from : from, to: f === "left" ? "재직" : to,
        op: { s: "roster", id: c.p.id, f, to } });
    }));
    df.gone.forEach(p => items.push({ id: iid(), sec: "del", who: p.name, what: "퇴직 · 전출 처리", from: [p.part, p.title].filter(Boolean).join(" · "), op: { s: "roster", left: p.id } }));
    const n = df.chg.length + (arr(parsed.rx.people).length - df.add.length);
    return { kind: "roster", target: "roster", isNew: false, targetLabel: "인원 관리", route: "roster", items, matched: n > 0 ? n : 0, partial: false, total: arr(parsed.rx.people).length, xls: true };
  }

  /* ── 저장 · 되돌리기 ── ops[{ t: set | add | del | gadd, s(phonebook | roster | contacts), id, sid?, f?, b(이전), a(새 값), rec?, idx? }] */
  function store(s, sid) {
    if (s === "phonebook") return ensurePB().rows;
    if (s === "roster") { const r = RO() || (D().roster = { team: "인천화물팀", people: [], orgs: [] }); if (!Array.isArray(r.people)) r.people = []; return r.people; }
    if (s === "contacts") { const sc = ctSecs().find(x => x.id === sid); return sc ? (Array.isArray(sc.rows) ? sc.rows : (sc.rows = [])) : null; }
    return null;
  }
  const PALETTE = ["#d42a1e", "#1f4fd6", "#0f766e", "#178236", "#9b35c4", "#f58220", "#0369a1", "#a16207", "#d0306a", "#6f4323", "#646b73"];
  function nextColor() {
    const pal = window.SemisPhonebook && SemisPhonebook.PALETTE ? SemisPhonebook.PALETTE : PALETTE;
    const used = pbGroups().map(g => String(g.color || "").toLowerCase());
    return pal.find(c => used.indexOf(c.toLowerCase()) < 0) || pal[pbGroups().length % pal.length];
  }
  /* 새 사람의 소속 · 파트 — 파일 소속 칸이 명단의 파트 · 업체 이름과 같으면 그것, 아니면 같이 읽힌 사람들의 소속 */
  function rosterRec(x, ctx) {
    const gs = window.SemisRoster ? SemisRoster.groups() : [];
    const canon = (v) => (window.SemisRoster ? SemisRoster.canon(v) : norm(v));
    const hit = x.unit.map(u => gs.find(g => nosp(g.g) === nosp(canon(u)))).find(Boolean);
    const part = hit && hit.self ? hit.g : "";
    const vendor = hit && !hit.self ? (roPeople().find(p => p.org !== SELF && SemisRoster.groupOf(p) === hit.g) || {}).org || hit.g : "";
    const org = part ? SELF : vendor || ctx.orgM || SELF;
    return { id: uid("lp"), name: x.name.slice(0, 20), org: org.slice(0, 30), part: org === SELF ? (part || ctx.partM || "") : "", emp: x.emp.slice(0, 12), gender: "", title: (x.rank || x.title.split("/")[0] || "").slice(0, 20),
      left: "", note: "", duty: (x.duty || "").slice(0, 80), office: (x.office || x.ext || "").slice(0, 30), mobile: (x.mobile || "").slice(0, 20), email: (x.email || "").slice(0, 80) };
  }
  function commit(pl) {
    const on = arr(pl && pl.items).filter(i => i.on && i.op);
    const ops = [];
    let gid = pl.target, gname = "";
    if (pl.kind === "pb") {
      const s = ensurePB();
      if (gid === "_new") {
        if (!on.length) return { ops, lines: [], n: 0 };
        const g = { id: uid("g"), name: norm(pl.newName).slice(0, 40) || "새 구역", color: nextColor() };
        s.groups.push(g); ops.push({ t: "gadd", id: g.id }); gid = g.id; gname = g.name;
      } else gname = (pbGroups().find(g => g.id === gid) || {}).name || "";
    }
    const ctx = (() => {
      const G = (p) => (window.SemisRoster ? SemisRoster.groupOf(p) : norm(p.part || p.org));
      const ms = roActive().filter(p => arr(pl.groups).indexOf(G(p)) >= 0);
      return { orgM: majority(ms.map(p => p.org)), partM: majority(ms.filter(p => p.org === SELF).map(p => p.part)) };
    })();
    const t = todayISO();
    let n = 0;
    on.forEach(i => {
      const o = i.op, list = store(o.s, o.sid);
      if (!list) return;
      if (o.add) {
        const rec = o.s === "roster" ? rosterRec(o.add.x, ctx) : Object.assign({ id: uid("pb") }, clone(o.add), { group: gid });
        list.push(rec); ops.push({ t: "add", s: o.s, id: rec.id }); n++;
      } else if (o.addx) {
        const x = o.addx, rec = { id: uid("lp"), name: x.name, org: SELF, part: x.part || "", emp: x.emp, gender: x.gender || "", title: x.title || "", left: "", note: "" };
        list.push(rec); ops.push({ t: "add", s: o.s, id: rec.id }); n++;
      } else if (o.del) {
        const idx = list.findIndex(r => r && r.id === o.del);
        if (idx < 0) return;
        const rec = list.splice(idx, 1)[0];
        ops.push({ t: "del", s: o.s, sid: o.sid, rec: clone(rec), idx }); n++;
      } else if (o.left) {
        const p = list.find(r => r && r.id === o.left);
        if (!p || p.left) return;
        ops.push({ t: "set", s: o.s, id: p.id, f: "left", b: p.left === undefined ? "" : p.left, a: t }); p.left = t; n++;
      } else if (o.f) {
        const r = list.find(x => x && x.id === o.id);
        if (!r) return;
        const b = r[o.f] === undefined ? "" : r[o.f];
        ops.push({ t: "set", s: o.s, sid: o.sid, id: r.id, f: o.f, b, a: o.to }); r[o.f] = o.to; n++;
      }
    });
    if (pl.kind === "roster" && RO() && !RO().team) RO().team = "인천화물팀";
    const where = pl.kind === "pb" ? "업무 연락처 › " + gname : pl.kind === "edit" ? "연락처 수정" : "인원 관리";
    return { ops, n, gid, label: where + " · " + n + "건", route: pl.route };
  }
  function undo(ops) {
    let miss = 0;
    arr(ops).slice().reverse().forEach(o => {
      if (o.t === "gadd") {
        const s = PB();
        if (!s) { miss++; return; }
        if (pbRows().some(r => r.group === o.id)) { miss++; return; }
        s.groups = arr(s.groups).filter(g => !g || g.id !== o.id);
        return;
      }
      const list = store(o.s, o.sid);
      if (!list) { miss++; return; }
      if (o.t === "add") { const i = list.findIndex(r => r && r.id === o.id); if (i >= 0) list.splice(i, 1); else miss++; }
      else if (o.t === "del") { if (!list.some(r => r && r.id === o.rec.id)) list.splice(Math.min(o.idx, list.length), 0, clone(o.rec)); }
      else if (o.t === "set") {
        const r = list.find(x => x && x.id === o.id);
        if (!r || String(r[o.f] == null ? "" : r[o.f]) !== String(o.a == null ? "" : o.a)) { miss++; return; }   // 그 사이 다른 사람이 고친 값은 그대로
        r[o.f] = o.b;
      }
    });
    return { miss };
  }
  const SEC = { chg: "바뀜", del: "파일에 없음", add: "새로", fill: "빈 칸 채움", also: "다른 화면의 같은 사람" };
  function summary(pl) {
    const c = pl.counts || countOf(pl.items);
    return ["chg", "del", "also", "add", "fill"].filter(k => c[k]).map(k => SEC[k] + " " + c[k]).join(" · ") || "바뀐 것 없음";
  }

  /* ── 한 사람 고치기(아르고 contact_update) — 이름(+소속)으로 세 화면에서 찾는다 ── */
  function findPerson(name, org) {
    const k = nosp(name), ok = okey(org);
    if (!k) return [];
    const out = [];
    const gName = (id) => (pbGroups().find(g => g.id === id) || {}).name || "";
    pbRows().forEach(r => { if (nosp(r.name) === k && (!ok || okey(r.org).indexOf(ok) >= 0 || okey(r.dept).indexOf(ok) >= 0 || okey(gName(r.group)).indexOf(ok) >= 0)) out.push({ s: "phonebook", id: r.id, rec: r, where: "업무 연락처 › " + gName(r.group) }); });
    roPeople().forEach(p => { const G = window.SemisRoster ? SemisRoster.groupOf(p) : p.org; if (!p.left && nosp(p.name) === k && (!ok || okey(G).indexOf(ok) >= 0 || okey(p.org).indexOf(ok) >= 0)) out.push({ s: "roster", id: p.id, rec: p, where: "인원 관리 › " + G }); });
    ctSecs().forEach(sc => arr(sc.rows).forEach(r => { if (isObj(r) && nosp(r.name) === k && (!ok || okey(sc.title).indexOf(ok) >= 0)) out.push({ s: "contacts", sid: sc.id, id: r.id, rec: r, where: "비상연락망 › " + norm(sc.title) }); }));
    return out;
  }
  /* 칸 → 그 화면 칸 이름(없는 칸은 건너뜀) */
  const FIELD_OF = {
    phonebook: { email: "email", office: "office", ext: "ext", mobile: "mobile", title: "title" },
    roster: { email: "email", office: "office", ext: "office", mobile: "mobile", title: "title" },
    contacts: { office: "office", ext: "office", mobile: "mobile" }
  };
  function editPlan(hits, vals) {
    const items = [];
    hits.forEach(h => Object.keys(vals).forEach(k => {
      let v = norm(vals[k]);
      if (!v && v !== "") return;
      const f = FIELD_OF[h.s][k];
      if (!f) return;
      if (k === "email") { const e = emailsIn(v)[0]; if (v && !e) return; v = e || ""; }
      else if (k !== "title" && v) { const p = phonesIn(v)[0]; v = p ? p.v : v; }
      const cur = norm(h.rec[f]);
      const same = k === "email" ? cur.toLowerCase() === v.toLowerCase() : k === "title" ? nosp(cur) === nosp(v) : (v ? samePhone(cur, v) && digits(cur).length === digits(v).length : !cur);
      if (same) return;
      items.push({ id: iid(), sec: cur ? "chg" : "fill", on: true, who: norm(h.rec.name), what: h.where + " " + (LB[f] || f), from: cur, to: v, op: { s: h.s, sid: h.sid, id: h.id, f, to: v } });
    }));
    return { kind: "edit", target: "", items, route: hits[0] ? hits[0].s === "roster" ? "roster" : hits[0].s : "phonebook" };
  }

  /* 아르고 file_import — 연락처 · 명단 · 인원 현황 표(접수 카운터와 같은 대조). keep_missing = '파일에 없음'(삭제 · 퇴직 처리)은 하지 않음 */
  (window.SemisImporters = window.SemisImporters || []).push({
    id: "contacts", label: "연락처 · 명단(업무 연락처 · 인원 관리)", route: "phonebook", min: 3, keys: ["phonebook", "roster", "contacts"],
    ok: () => ["phonebook", "roster"].some(m => { const mn = SeMIS.menuForModule && SeMIS.menuForModule(m); return !!(mn && (SeMIS.navVisible ? SeMIS.navVisible(mn) : SeMIS.canSee(mn)) && SeMIS.hasModule(m)); }),
    can: (name) => can(name),
    async plan(file, opt) {
      let parsed = null;
      try { parsed = await readFile(file); } catch (e) { parsed = null; }
      if (!parsed) return { error: "연락처 · 명단 표(성명 + 메일 · 전화 · 사번 칸)가 아닙니다." };
      const pl = plan(parsed);
      if (opt && opt.keep_missing) pl.items.forEach(i => { if (i.sec === "del") i.on = false; });
      const on = pl.items.filter(i => i.on && i.op);
      const c = countOf(on);
      const lines = ["저장할 곳: " + (pl.targetLabel || pl.target) + " · " + (summary({ items: on }) || "바뀐 것 없음")]
        .concat(["chg", "del", "also", "add", "fill"].filter(k => c[k]).map(k => SEC[k] + ": " + on.filter(i => i.sec === k).slice(0, 3).map(i => i.who + (i.what && i.what !== "새로" ? " " + i.what : "") + (i.from || i.to ? " " + (i.from || "") + (i.to ? " → " + i.to : "") : "")).join(" / ") + (c[k] > 3 ? " …" : "")),
          pl.items.some(i => i.sec === "del" && !i.on) ? ["파일에 없는 사람은 그대로 둠"] : [], pl.items.some(i => i.warn) ? ["같은 이름이 여럿인 사람은 빼고 넣음 — 접수 카운터에서 골라 넣을 수 있음"] : []);
      return { n: on.length, lines, danger: !!(c.del || c.chg), pl, summary: { saved_to: pl.targetLabel || pl.target, counts: c } };
    },
    apply(p) {
      const r = commit(p.pl);
      if (!r.n) return { error: "반영할 줄을 찾지 못했습니다(그 사이 바뀌었을 수 있음)." };
      return { lines: p.lines, go: [{ label: r.route === "roster" ? "인원 관리" : "업무 연락처", route: r.route || "phonebook" }], result: Object.assign({ saved: r.n }, p.summary), log: "contacts " + r.label };
    }
  });

  window.SemisContactIn = {
    HEADS, can, readFile, parseGrids, parseGrid, fromRows, cleanTitle, phonesIn, samePhone, titleRel, guess, targets, plan, commit, undo, summary, SEC,
    findPerson, editPlan, setToday(t) { fixedToday = isISO(t) ? t : ""; }
  };
})();
