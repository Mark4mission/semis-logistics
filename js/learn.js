/* 교육 전파 · 서명 — 교육 자료를 올려 임직원 · 협력업체가 PC · 휴대폰(learn.html#코드)으로 이수하고 서명한다. 진행률 · 교육 실시 결과 기록부(A4 · 엑셀).
   SeMIS.data.learn = { courses[{ id, code, state(draft|open|closed), title, kind, overview, host, place, start, end, body, minSec, ssi,
     items[{ id, type(doc|image|video), name, size, url, dur, shots[](동영상 장면 그림 주소) }],
     items 중 inb: 1 = 본문 사진(v1.149) — 본문 글의 "[사진 n]" 줄이 n 번째 사진 자료를 가리킨다(저장할 때 맨 앞에 모아 번호를 맞춤 · 학습 화면은 자료 순서로 찾음)
     refs[같은 꼴 — AI 요약에만 쓰고 학습 화면 · 기록부에는 내보내지 않는 자료(v1.76, 서버는 items 만 읽음)], targets{ groups[], add[], except[] }, excuse{ pid: 사유 }, dissem, createdAt/By, updatedAt/By }] }
   명단은 인원 관리(js/roster.js — SeMIS.data.roster). 그룹 = 에어제타 직원은 파트, 그 밖은 소속. 대상 판정은 서버(semis_logi_private.learn_is_target)와 같다.
   이수 기록 · 서명 그림은 비공개 표 — RPC semis_logi_learn_stats(manager) · _signs(manager) · _admin(hq) */
"use strict";

(() => {
  const { $, $$, esc, toast, openModal, closeModal, confirmModal, ui, icon } = SeMIS;
  const MOD = "learn", KEY = "learn";
  const TITLE = "교육 전파 · 서명";
  const R = () => window.SemisRoster;
  const SELF = "에어제타", TEAM = "인천화물팀", LEAD_HOME = "UCC";   // 팀장 서명 칸이 들어갈 서명지
  const KINDS = ["보안", "안전", "위험물", "기타"];
  const FILE_MAX = 50 * 1024 * 1024;
  const OLD_PLACE = "온라인(H:drive)";   // v1.76.2 전 기본 장소 — H:drive 는 공식 명칭이 아니라 '온라인'으로
  const D = () => SeMIS.data;
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const L = () => (isObj(D()[KEY]) ? D()[KEY] : (D()[KEY] = { courses: [] }));
  const P = () => (R() ? R().data() : { people: [], orgs: [] });
  const courses = () => (Array.isArray(L().courses) ? L().courses : (L().courses = [])).filter(isObj);
  const people = () => (R() ? R().people() : []);
  const active = () => people().filter(p => !p.left);
  const md = () => window.SemisLearnMd;
  const isISO = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
  const p2 = (n) => String(n).padStart(2, "0");
  let fixedToday = "";
  const todayISO = () => fixedToday || (() => { const d = new Date(); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); })();
  const dot = (s) => (isISO(s) ? s.replace(/-/g, ".") : String(s || ""));
  const dayDiff = (a, b) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 864e5);
  const addDays = (iso, n) => { const t = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) + n * 864e5); return t.getUTCFullYear() + "-" + p2(t.getUTCMonth() + 1) + "-" + p2(t.getUTCDate()); };
  const span = (a, b) => (a && b && a !== b ? dot(a) + " ~ " + dot(b).slice(5) : dot(a || b));
  const norm = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  const nkey = (s) => String(s == null ? "" : s).replace(/\s+/g, "").toLowerCase();
  const uid = (p) => (p || "x") + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const who = () => (SeMIS.user && SeMIS.user.name) || "";
  const canW = () => SeMIS.canEdit();
  /* 교육 담당자(만든 사람 · 교육을 연 사람) — 진행 현황의 미완료 · 진행 중 연락처는 담당자 화면에만 */
  const isOwner = (c) => { const me = who(); return !!me && !!c && (c.createdBy === me || c.openedBy === me); };
  const kb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + "MB" : Math.max(1, Math.round((n || 0) / 1024)) + "KB");
  const mmss = (s) => { s = Math.round(s || 0); return s >= 60 ? Math.floor(s / 60) + "분" + (s % 60 ? " " + (s % 60) + "초" : "") : s + "초"; };
  /* 학습 주소 코드 — 공개 저장소에서 추측하지 못하게 무작위 12자(서버 형식 [a-z2-9]) */
  function newCode() {
    const A = "abcdefghjkmnpqrstuvwxyz23456789";
    const r = new Uint8Array(12);
    try { crypto.getRandomValues(r); } catch (e) { for (let i = 0; i < 12; i++) r[i] = Math.floor(Math.random() * 256); }
    return Array.from(r, b => A[b % A.length]).join("");
  }
  function learnUrl(code) {
    let base = "https://hdrive.kr/";
    try { if (location.protocol.indexOf("http") === 0) base = location.origin + location.pathname.replace(/[^/]*$/, ""); } catch (e) { /* 기본 주소 */ }
    return base + "learn.html" + (code ? "#" + code : "");
  }

  /* ── 명단 · 그룹 — 인원 관리(js/roster.js)의 명단을 읽는다 ── */
  const groupOf = (p) => (R() ? R().groupOf(p) : "");
  const orgLabel = (p) => (R() ? R().orgLabel(p) : "");
  const groups = () => (R() ? R().groups() : []);
  const unitOf = (m) => (m.lead ? (P().team || TEAM) : m.group);   // 진행 현황 소속 칸 — 팀장은 파트 대신 팀 이름
  const arrOf = (v) => (Array.isArray(v) ? v : []);
  function isTarget(c, p) {
    const t = (c && c.targets) || {};
    if (arrOf(t.add).indexOf(p.id) >= 0) return true;
    if (arrOf(t.except).indexOf(p.id) >= 0) return false;
    return arrOf(t.groups).indexOf(groupOf(p)) >= 0;
  }
  const targetCount = (c) => active().filter(p => isTarget(c, p)).length;

  /* ── 이수 기록(서버) ── */
  const S = { rows: null, at: 0, busy: null, err: "", signs: {}, appr: {} };
  const rpc = (name, args) => (window.SemisSync && SemisSync.rpc ? SemisSync.rpc(name, args) : Promise.reject(new Error("offline")));
  function loadStats(force) {
    if (S.busy) return S.busy;
    if (!force && S.rows && Date.now() - S.at < 60000) return Promise.resolve(false);
    if (SeMIS.roleRank() < 2) return Promise.resolve(false);
    S.busy = rpc("semis_logi_learn_stats", { p: {} }).then(d => {
      if (!d || !d.ok) throw new Error((d && d.error) || "stats");
      S.rows = Array.isArray(d.rows) ? d.rows : []; S.at = Date.now(); S.err = ""; return true;
    }).catch(e => { S.err = String((e && e.message) || e); if (!S.rows) S.rows = null; return false; })
      .then(v => { S.busy = null; return v; });
    return S.busy;
  }
  async function loadSigns(cid, force) {
    if (!force && S.signs[cid]) return S.signs[cid];
    const d = await rpc("semis_logi_learn_signs", { p_cid: cid });
    if (!d || !d.ok) throw new Error((d && d.error) || "signs");
    S.signs[cid] = isObj(d.signs) ? d.signs : {};
    return S.signs[cid];
  }
  const rowsOf = (c) => (S.rows || []).filter(r => r.cid === c.id && r.state !== "void");

  /* 진행 — 대상(명단) ∪ 이수한 사람(대상 밖 · 명단 외 포함) */
  function prog(c) {
    const rows = rowsOf(c), byPid = {};
    rows.forEach(r => { if (r.pid) byPid[r.pid] = r; });
    const ex = isObj(c.excuse) ? c.excuse : {};
    const mem = [];
    people().forEach(p => {
      const r = byPid[p.id], tg = !p.left && isTarget(c, p);
      if (!tg && !(r && r.state === "ok")) return;
      mem.push({ key: "p:" + p.id, pid: p.id, name: p.name, org: p.org || "", part: p.part || "", emp: p.emp || "", gender: p.gender || "", title: p.title || "",
        group: groupOf(p), tgt: tg, row: r || null, note: !r || r.state !== "ok" ? norm(ex[p.id]) : "", mobile: norm(p.mobile), office: norm(p.office) });
    });
    rows.filter(r => !r.pid || !people().some(p => p.id === r.pid)).forEach(r => {
      mem.push({ key: "r:" + r.rid, pid: "", name: r.name, org: r.org, part: r.part, emp: r.emp, gender: r.gender || "", title: "",
        group: groupOf(r), tgt: false, manual: !!r.manual, row: r, note: "" });
    });
    mem.forEach(m => { m.st = m.row && m.row.state === "ok" ? "ok" : m.note ? "excused" : m.row ? "start" : "todo"; });
    /* 팀장(에어제타 · 직책 '팀장')은 어느 파트에도 속하지 않는 팀 총괄 — 화면 소속은 팀 이름(unitOf),
       서명지는 UCC 서명지 맨 앞 칸. UCC 서명지가 없는 교육(다른 파트만 대상 + 팀장 개별 추가)이면 에어제타 파트 첫 서명지 맨 앞 칸(없으면 제자리) */
    const lead = mem.filter(m => m.pid && m.org === SELF && norm(m.title) === "팀장");
    if (lead.length) {
      const home = R() && R().canon ? R().canon(LEAD_HOME) : LEAD_HOME;
      const gs = new Set(mem.filter(m => m.org === SELF && lead.indexOf(m) < 0).map(m => m.group));
      const host = gs.has(home) ? home : Array.from(gs).sort((a, b) => a.localeCompare(b, "ko"))[0];
      lead.forEach(m => { if (host) m.group = host; m.lead = true; });
    }
    const by = new Map();
    mem.forEach(m => { if (!by.has(m.group)) by.set(m.group, { g: m.group, self: m.org === SELF, mem: [] }); by.get(m.group).mem.push(m); });
    const gl = Array.from(by.values()).sort((a, b) => (b.self - a.self) || a.g.localeCompare(b.g, "ko"));
    gl.forEach(g => { g.n = g.mem.length; g.ok = g.mem.filter(m => m.st === "ok").length; g.pct = g.n ? Math.round(g.ok / g.n * 100) : 0; });
    const ok = mem.filter(m => m.st === "ok").length;
    /* 제외(v1.128) — 무효(void) 기록 가운데 진행 현황에 남지 않는 사람(명단 외 · 대상 밖). 집계 · 기록부에는 없고 '제외' 보기에서만(제외 취소).
       초기화한 기록(reset, v1.152)은 '아직 시작하지 않은 사람'이라 제외에도 넣지 않는다 */
    const shown = new Set(mem.map(m => m.pid).filter(Boolean));
    const out = (S.rows || []).filter(r => r.cid === c.id && r.state === "void" && !r.reset && !(r.pid && shown.has(r.pid)))
      .map(r => ({ key: "r:" + r.rid, pid: "", name: r.name, org: r.org, part: r.part, emp: r.emp, gender: r.gender || "", title: "",
        group: groupOf(r), tgt: false, manual: !!r.manual, row: r, note: "", st: "out" }));
    return { mem, out, groups: gl, n: mem.length, ok, start: mem.filter(m => m.st === "start").length, manual: mem.filter(m => m.manual).length,
      pct: mem.length ? Math.round(ok / mem.length * 100) : 0, loaded: !!S.rows };
  }
  function statusOf(c, t) {
    t = t || todayISO();
    if (c.state === "draft") return { k: "draft", label: "준비 중", tone: "gray" };
    if (c.state === "closed") return { k: "closed", label: "마감", tone: "gray" };
    if (isISO(c.start) && t < c.start) return { k: "soon", label: "예정", tone: "blue" };
    if (isISO(c.end) && t > c.end) return { k: "ended", label: "기간 끝남", tone: "orange" };
    return { k: "live", label: "진행 중", tone: "green" };
  }

  /* ── 상태 ── */
  let view = "list", sel = "", filt = "all", q = "", dq = "", dfilt = "all", dgrp = "", dtab = "mem";
  let edit = null;
  const memo = {}, vmemo = {};    // 올린 문서의 글(이 화면에서만 — AI 요약용)
  const cur = () => courses().find(c => c.id === sel) || null;
  function go(v, id) { view = v; if (id !== undefined) sel = id; if (location.hash.replace(/^#\//, "") === MOD) SeMIS.renderView(); else SeMIS.navigate(MOD); }

  /* ═════════ 목록 ═════════ */
  const pgBar = (pct) => `<span class="ln-pg" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, pct))}%"></i></span>`;
  function doneCell(c) {
    if (c.state === "draft") return `<span class="ln-dim">-</span>`;
    if (!S.rows) return `<span class="ln-dim">${S.err ? "불러오지 못함" : "불러오는 중"}</span>`;
    const g = prog(c);
    return `<span class="ln-done">${pgBar(g.pct)}<b class="mono">${g.ok}/${g.n}</b><span class="mono ln-dim">${g.pct}%</span></span>`;
  }
  function listRows() {
    const t = todayISO(), qq = q.toLowerCase();
    return courses().filter(c => {
      const s = statusOf(c, t).k;
      if (filt === "live" && s !== "live") return false;
      if (filt === "soon" && s !== "soon") return false;
      if (filt === "end" && s !== "ended" && s !== "closed") return false;
      if (filt === "draft" && s !== "draft") return false;
      return !qq || [c.title, c.kind, c.host, c.overview].join(" ").toLowerCase().indexOf(qq) >= 0;
    }).sort((a, b) => String(b.start || "").localeCompare(String(a.start || "")) || String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  }
  function listBody() {
    const rs = listRows();
    if (!rs.length) return ui.empty(q ? "검색 결과가 없습니다." : filt === "live" ? "진행 중인 교육이 없습니다." : "해당하는 교육이 없습니다.",
      canW() && !courses().length ? `<button type="button" class="btn btn-primary btn-sm" data-ln-new>${icon("plus", 15)}<span>새 교육</span></button>` : "");
    const t = todayISO();
    return `<div class="table-wrap"><table class="tbl ln-tbl"><thead><tr><th>교육명</th><th>구분</th><th>기간</th><th>대상</th><th>완료</th><th>상태</th></tr></thead><tbody>
      ${rs.map(c => { const s = statusOf(c, t), d = s.k === "live" && isISO(c.end) ? dayDiff(t, c.end) : null;
        return `<tr class="is-click" data-ln="${esc(c.id)}"><td data-role="title"><button type="button" class="ln-tl" data-ln="${esc(c.id)}">${esc(c.title || "(제목 없음)")}</button></td>
          <td>${c.kind ? ui.chip(c.kind, c.kind === "안전" ? "amber" : c.kind === "보안" ? "blue" : "gray") : ""}</td>
          <td class="mono">${esc(span(c.start, c.end))}${d != null && d <= 3 ? ` <span class="ln-dd">${d ? "D-" + d : "오늘 마감"}</span>` : ""}</td>
          <td class="mono">${S.rows && c.state !== "draft" ? prog(c).n : targetCount(c)}</td><td>${doneCell(c)}</td><td>${ui.chip(s.label, s.tone)}</td></tr>`; }).join("")}
    </tbody></table></div>`;
  }
  function listView(root) {
    const t = todayISO(), cs = courses();
    const live = cs.filter(c => statusOf(c, t).k === "live");
    const near = live.filter(c => isISO(c.end) && dayDiff(t, c.end) <= 3).length;
    const pcts = S.rows ? live.map(c => prog(c)) : [];
    const avg = pcts.length ? Math.round(pcts.reduce((n, g) => n + g.ok, 0) / Math.max(1, pcts.reduce((n, g) => n + g.n, 0)) * 100) : null;
    const nog = active().filter(p => !p.gender).length;
    const segs = [["live", "진행 중"], ["soon", "예정"], ["end", "끝남"], ["draft", "준비 중"], ["all", "전체"]];
    root.innerHTML = ui.head({ title: TITLE, meta: "기준 " + dot(t),
      actions: (canW() ? `<button type="button" class="btn btn-primary" data-ln-new>${icon("plus", 17)}<span>새 교육</span></button>` : "")
        + `<button type="button" class="btn btn-ghost ph-rare" id="ln-my-link">${icon("link", 16)}<span>내 교육 확인 주소</span></button>`
        + `<button type="button" class="btn btn-ghost ph-rare" id="ln-to-roster">${icon("users", 16)}<span>인원 관리</span></button>` })
      + ui.stats([
        { label: "진행 중", value: live.length, sub: near ? "3일 안 마감 " + near : "" , tone: near ? "warn" : "" },
        { label: "진행 중 완료율", value: avg == null ? "-" : avg + "%", tone: avg == null ? "" : avg >= 90 ? "ok" : "warn" },
        { label: "전체 교육", value: cs.length },
        { label: "명단(인원 관리)", value: active().length + "명", sub: nog ? "성별 미입력 " + nog : "", tone: nog ? "warn" : "" }
      ])
      + `<section class="card" id="ln-list"><div class="toolbar">${ui.search("ln-q", "교육명 검색", q)}
          <div class="seg" role="group" aria-label="상태">${segs.map(([k, lb]) => `<button type="button" class="seg-btn" data-lnf="${k}" aria-pressed="${filt === k}">${lb}</button>`).join("")}</div></div>
        <div id="ln-list-b">${listBody()}</div></section>`;
    const qi = $("#ln-q", root);
    qi.oninput = () => { const v = ui.searchValue(qi.value); if (v === q) return; q = v; $("#ln-list-b", root).innerHTML = listBody(); wireRows(root); };
    $$("[data-lnf]", root).forEach(b => b.onclick = () => { filt = b.dataset.lnf; SeMIS.renderView(); });
    $("#ln-to-roster", root).onclick = () => SeMIS.navigate("roster");
    $("#ln-my-link", root).onclick = myLinkModal;
    wireRows(root);
    if (!S.rows || Date.now() - S.at > 60000) loadStats().then(ch => { if (ch && view === "list" && routeIs()) { $("#ln-list-b", root) && SeMIS.renderView(); } });
  }
  const routeIs = () => location.hash.replace(/^#\//, "") === MOD;
  function wireRows(root) {
    $$("[data-ln-new]", root).forEach(b => b.onclick = () => openEdit(""));
    $$("[data-ln]", root).forEach(el => el.onclick = (ev) => { ev.stopPropagation(); go("detail", el.dataset.ln); });
  }

  /* ═════════ 상세 ═════════ */
  const ST_LB = { ok: ["완료", "green"], start: ["진행 중", "blue"], excused: ["사유", "amber"], todo: ["미완료", "gray"], out: ["제외", "gray"] };
  /* 명단 외 제외 · 제외 취소 — 시스템 관리자만(서버 무효 · 되살리기는 hq 이상 그대로) */
  const canOut = () => canW() && !!SeMIS.isAdmin();
  function memRows(c, g) {
    const qq = dq.toLowerCase();
    return (dfilt === "out" ? g.out : g.mem).filter(m => (dfilt === "all" || dfilt === "out" || (dfilt === "ok" && m.st === "ok") || (dfilt === "todo" && m.st !== "ok") || (dfilt === "man" && (m.manual || !m.tgt)))
      && (!dgrp || m.group === dgrp) && (!qq || [m.name, m.org, m.part, m.emp].join(" ").toLowerCase().indexOf(qq) >= 0))
      .sort((a, b) => (a.st === "ok") - (b.st === "ok") || a.group.localeCompare(b.group, "ko") || a.name.localeCompare(b.name, "ko"));
  }
  function memBody(c, g) {
    if (!g.loaded) return ui.empty(S.err ? "이수 기록을 불러오지 못했습니다." : "이수 기록을 불러오는 중입니다.");
    const rs = memRows(c, g), signs = S.signs[c.id] || {};
    if (!rs.length) return ui.empty(g.n || dfilt === "out" ? "조건에 맞는 사람이 없습니다." : "대상이 없습니다. 교육 수정에서 대상을 고르세요.");
    const own = isOwner(c), adm = canOut();
    return `<div class="table-wrap"><table class="tbl ln-mem"><thead><tr><th>이름</th><th>소속</th><th>사번</th><th>상태</th>${own ? "<th>연락처</th>" : ""}<th>완료 일시</th><th>서명</th>${canW() ? "<th></th>" : ""}</tr></thead><tbody>
      ${rs.map(m => { const lb = ST_LB[m.st], r = m.row;
        return `<tr><td data-role="title"><b>${esc(m.name)}</b>${m.manual ? ` ${ui.chip("명단 외", "orange")}` : !m.tgt ? ` ${ui.chip("대상 외", "purple")}` : ""}</td>
          <td>${esc(unitOf(m))}${m.org !== SELF && m.org !== m.group ? "" : ""}</td><td class="mono">${esc(m.emp || "-")}</td>
          <td>${ui.chip(lb[0], lb[1])}${m.note ? ` <span class="ln-dim">${esc(m.note)}</span>` : ""}</td>
          ${own ? `<td class="ln-tel">${telCell(m)}</td>` : ""}
          <td class="mono">${esc(r && r.at && r.state !== "start" ? r.at.slice(2).replace(/-/g, ".") : r && (r.state === "start" || m.st === "out") ? "시작 " + String(r.start || "").slice(5).replace(/-/g, ".") : "")}</td>
          <td>${r && r.state === "ok" && signs[r.rid] ? `<img class="ln-sg" src="${esc(signs[r.rid])}" alt="${esc(m.name)} 서명">` : ""}</td>
          ${canW() ? `<td class="td-act">${m.st !== "out" || adm ? `<button type="button" class="mt-btn" data-lnm="${esc(m.key)}" title="${esc(m.name)} 관리" aria-label="${esc(m.name)} 관리">${icon("more", 16)}</button>` : ""}</td>` : ""}</tr>`; }).join("")}
    </tbody></table></div>`;
  }
  /* 완료한 사람은 비움 · 번호가 없으면 '-' */
  function telCell(m) {
    if (m.st === "ok") return "";
    const mob = m.mobile ? `<a class="mono" href="tel:${esc(m.mobile.replace(/[^0-9+]/g, ""))}">${esc(m.mobile)}</a>` : "";
    const off = m.office ? `<span class="mono ln-dim">구내 ${esc(m.office)}</span>` : "";
    return mob || off ? mob + (mob && off ? "<br>" : "") + off : `<span class="ln-dim">-</span>`;
  }
  function grpBody(g) {
    if (!g.loaded) return ui.empty("이수 기록을 불러오는 중입니다.");
    if (!g.groups.length) return ui.empty("대상이 없습니다.");
    return `<div class="table-wrap"><table class="tbl ln-grp"><thead><tr><th>파트 · 소속</th><th>대상</th><th>완료</th><th>진행 중</th><th>미완료</th><th>완료율</th></tr></thead><tbody>
      ${g.groups.map(x => { const st = x.mem.filter(m => m.st === "start").length;
        return `<tr class="is-click" data-lng="${esc(x.g)}"><td data-role="title"><button type="button" class="ln-tl" data-lng="${esc(x.g)}">${esc(x.g)}</button></td><td class="mono">${x.n}</td><td class="mono">${x.ok}</td><td class="mono">${st}</td>
          <td class="mono">${x.n - x.ok - st}</td><td><span class="ln-done">${pgBar(x.pct)}<span class="mono">${x.pct}%</span></span></td></tr>`; }).join("")}
    </tbody></table></div>`;
  }
  function itemLine(it) {
    const tp = { doc: "문서", image: "사진", video: "동영상" }[it.type] || "파일";
    return `<li><span class="ln-it-k">${tp}</span><a class="nb-file" href="${esc(it.url)}" target="_blank" rel="noopener" data-name="${esc(it.name)}">${esc(it.name)}</a><span class="ln-dim mono">${kb(it.size)}${it.dur ? " · " + mmss(it.dur) : ""}</span></li>`;
  }
  function detailView(root) {
    const c = cur();
    if (!c) { view = "list"; listView(root); return; }
    const t = todayISO(), s = statusOf(c, t), g = prog(c);
    if (dfilt === "out" && !g.out.length) dfilt = "all";
    const dv = c.dissem && window.SemisDissem && arrOf(D().dissem && D().dissem.events).find(e => e && e.id === c.dissem);
    const rare = (id, ic, lb) => `<button type="button" class="btn btn-ghost ph-rare" data-lnx="${id}">${icon(ic, 16)}<span>${lb}</span></button>`;
    root.innerHTML = ui.head({ title: c.title || "(제목 없음)", meta: [c.kind ? c.kind + " 교육" : "", span(c.start, c.end)].filter(Boolean).join(" · "),
      actions: `<button type="button" class="btn btn-ghost" id="ln-back">${icon("chevl", 16)}<span>목록</span></button>`
        + (canW() ? `<button type="button" class="btn btn-primary" data-lnx="link">${icon("link", 17)}<span>주소 · QR</span></button>` : "")
        + (canW() ? rare("edit", "edit", "수정") : "")
        + rare("xlsx", "down", "기록부 엑셀")
        + (canW() && c.state === "open" ? rare("close", "lock", "마감") : "")
        + (canW() && c.state === "closed" ? rare("reopen", "refresh", "다시 열기") : "")
        + (canW() && canReset(s, g) ? rare("reset", "refresh", "교육 진행 초기화") : "")
        + (canW() ? rare("del", "trash", "삭제") : "")
        + `<button type="button" class="btn btn-ghost btn-sm no-print" data-print-btn="1" id="ln-print">${icon("print", 17)}<span>인쇄</span></button>` })
      + ui.stats([
        { label: "상태", value: s.label, sub: s.k === "live" && isISO(c.end) ? "마감 " + dot(c.end).slice(5) : "" },
        { label: "대상", value: g.loaded ? g.n + "명" : "-", sub: g.loaded ? [g.manual ? "명단 외 " + g.manual : "", g.out.length ? "제외 " + g.out.length : ""].filter(Boolean).join(" · ") : "" },
        { label: "완료", value: g.loaded ? g.ok + "명" : "-", sub: g.loaded && g.start ? "진행 중 " + g.start : "", tone: g.loaded ? (g.ok === g.n && g.n ? "ok" : "") : "" },
        { label: "완료율", value: g.loaded ? g.pct + "%" : "-", tone: g.loaded && g.n ? (g.pct >= 90 ? "ok" : "warn") : "" }
      ])
      + `<section class="card" id="ln-prog"><h2 class="card-title"><span class="ct-t">진행 현황</span></h2>
          ${ui.tabs("lnd", [["mem", "대상자"], ["grp", "파트 · 소속별"]], dtab)}
          ${ui.pane("lnd", "mem", dtab, `<div class="toolbar">${ui.search("ln-dq", "이름 · 사번 검색", dq)}
              <div class="seg" role="group" aria-label="상태">${[["all", "전체"], ["ok", "완료"], ["todo", "미완료"], ["man", "명단 · 대상 외"]].concat(g.out.length ? [["out", "제외 " + g.out.length]] : []).map(([k, lb]) => `<button type="button" class="seg-btn" data-lndf="${k}" aria-pressed="${dfilt === k}">${lb}</button>`).join("")}</div>
              <label class="ck-f"><span class="m-hide">파트</span><select id="ln-dgrp" aria-label="파트 · 소속"><option value="">전체</option>${g.groups.map(x => `<option ${x.g === dgrp ? "selected" : ""}>${esc(x.g)}</option>`).join("")}</select></label></div>
            <div id="ln-mem-b">${memBody(c, g)}</div>`)}
          ${ui.pane("lnd", "grp", dtab, grpBody(g))}
        </section>
        ${apprShown(c) ? apprCard(c, g) : ""}
        <section class="card ln-info"><h2 class="card-title"><span class="ct-t">교육 내용</span>${c.ssi ? ` ${ui.chip("민감보안정보", "red")}` : ""}</h2>
          <dl class="ln-dl"><dt>교육 주관</dt><dd>${esc(c.host || "-")}</dd><dt>장소</dt><dd>${esc(c.place || "-")}</dd>${c.offline ? "<dt>방식</dt><dd>집체 교육 · 서명만</dd>" : `<dt>최소 학습 시간</dt><dd>${mmss(c.minSec || 0)}</dd>`}
            ${dv ? `<dt>보안 전파교육</dt><dd>${esc(dot(dv.date) + " " + (dv.title || ""))}</dd>` : ""}</dl>
          ${c.overview ? `<p class="ln-ov">${esc(c.overview)}</p>` : ""}
          <div class="ln-sum">${md() ? md().html(RC(c).body || "", { pic: (n) => picFig(picsOf(c)[n - 1]) }) : esc(RC(c).body || "")}</div>
          ${filesOf(c).length ? `<ul class="ln-items">${filesOf(c).map(itemLine).join("")}</ul>` : ""}
          ${arrOf(c.refs).length ? `<p class="ln-dim ln-note">요약에만 쓴 자료(첨부 배포 안 함) ${arrOf(c.refs).length}개</p><ul class="ln-items ln-refs">${arrOf(c.refs).filter(isObj).map(itemLine).join("")}</ul>` : ""}
          ${arrOf(c.photos).length ? `<p class="ln-dim">교육 장면 사진 ${arrOf(c.photos).length}장(기록부에 들어갑니다)</p><div class="ln-ths">${arrOf(c.photos).map(p => `<a href="${esc(p.url)}" target="_blank" rel="noopener" data-name="${esc(p.name)}">${thumb(p)}</a>`).join("")}</div>` : ""}
        </section>`;
    $("#ln-back", root).onclick = () => go("list");
    $("#ln-print", root).onclick = () => printRecord(c);
    $$("[data-lnx]", root).forEach(b => b.onclick = () => act(c, b.dataset.lnx));
    ui.wireTabs(root, "lnd", (id) => { dtab = id; });
    const di = $("#ln-dq", root);
    const repaint = () => { const box = $("#ln-mem-b", root); if (box) { box.innerHTML = memBody(c, prog(c)); wireMem(root, c); } };
    di.oninput = () => { const v = ui.searchValue(di.value); if (v === dq) return; dq = v; repaint(); };
    $$("[data-lndf]", root).forEach(b => b.onclick = () => { dfilt = b.dataset.lndf; $$("[data-lndf]", root).forEach(x => x.setAttribute("aria-pressed", String(x === b))); repaint(); });
    $("#ln-dgrp", root).onchange = (ev) => { dgrp = ev.target.value; repaint(); };
    $$("[data-lng]", root).forEach(el => el.onclick = (ev) => { ev.stopPropagation(); dgrp = el.dataset.lng; dtab = "mem"; SeMIS.renderView(); });
    wireMem(root, c);
    wireAppr(root, c);
    const need = !S.rows || Date.now() - S.at > 60000;
    Promise.all([need ? loadStats() : Promise.resolve(false), c.state !== "draft" && !S.signs[c.id] ? loadSigns(c.id).then(() => true, () => false) : Promise.resolve(false),
      apprShown(c) && !c.apprOff && !S.appr[c.id] ? loadAppr(c.id).then(() => true, () => false) : Promise.resolve(false)])
      .then(([a, b, d]) => { if ((a || b || d) && view === "detail" && sel === c.id && routeIs()) SeMIS.renderView(); });
  }
  function wireMem(root, c) {
    $$("[data-lnm]", root).forEach(b => b.onclick = () => memMenu(c, b.dataset.lnm));
  }
  function memMenu(c, key) {
    const g = prog(c), m = g.mem.concat(g.out).find(x => x.key === key);
    if (!m || !canW()) return;
    const r = m.row, off = m.st === "out";
    const opts = [];
    if (off) { if (canOut()) opts.push(["in", "제외 취소"]); }
    else if (m.pid && m.st !== "ok") opts.push(["note", m.note ? "미실시 사유 고치기" : "미실시 사유 적기"]);
    if (!off && r && r.state === "start") opts.push(["reset", "교육 진행 초기화"]);
    if (m.pid && m.tgt) opts.push(["drop", "교육 대상에서 빼기"]);
    if (m.pid && !m.tgt && people().some(p => p.id === m.pid && !p.left)) opts.push(["back", "교육 대상으로 되돌리기"]);
    if (!off && r && r.state === "ok") opts.push(["void", "이수 무효(다시 받기)"]);
    if (!off && r && !m.pid) opts.push(["link", "명단 사람과 연결"]);
    if (!off && r && !m.pid && canOut()) opts.push(["out", "교육 대상에서 제외"]);
    if (!opts.length) { toast("할 수 있는 작업이 없습니다."); return; }
    openModal(`<h3>${esc(m.name)} <small class="ln-dim">${esc(unitOf(m))}</small></h3>
      <div class="ln-acts">${opts.map(([k, lb]) => `<button type="button" class="btn btn-ghost" data-mk="${k}">${esc(lb)}</button>`).join("")}</div>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="cancel">닫기</button></div>`);
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    $$("#modal-box [data-mk]").forEach(b => b.onclick = () => {
      const k = b.dataset.mk;
      if (k === "note") return noteForm(c, m);
      if (k === "void") return confirmModal(m.name + "님의 이수를 무효로 할까요? 다시 학습 · 서명해야 완료됩니다.", () => adminAct({ act: "void", rid: r.rid }));
      if (k === "reset") return confirmModal(m.name + "님의 교육 진행을 초기화할까요? 처음부터 다시 시작합니다." + (m.pid ? "" : " 다시 시작할 때까지 진행 현황에 보이지 않습니다."), () => resetRun(c, { rid: r.rid }, m.name + "님의 교육 진행을 초기화했습니다."));
      if (k === "link") return linkPerson(c, m);
      if (k === "out") return confirmModal(m.name + "님을 이 교육 대상에서 제외할까요? 대상 · 완료율 · 기록부에서 빠집니다." + (m.st === "ok" ? " 이수 기록 · 서명도 기록부에 나오지 않습니다." : ""), () => adminAct({ act: "void", rid: r.rid }));
      if (k === "in") return adminAct({ act: "restore", rid: r.rid });
      if (k === "drop") return confirmModal(m.name + "님을 이 교육 대상에서 뺄까요?" + (m.st === "ok" ? " 이수 기록은 남고 '대상 외'로 보입니다." : ""), () => setTarget(c, m.pid, false));
      if (k === "back") return setTarget(c, m.pid, true);
    });
  }
  /* 대상에서 빼기 · 되돌리기 — 그룹으로 들어온 사람은 except, 개별 추가한 사람은 add 에서 뺀다 */
  function setTarget(c, pid, on) {
    if (!canW()) return;
    const p = people().find(x => x.id === pid);
    if (!p) return;
    if (!isObj(c.targets)) c.targets = { groups: [], add: [], except: [] };
    const t = c.targets;
    t.groups = arrOf(t.groups); t.add = arrOf(t.add).filter(x => x !== pid); t.except = arrOf(t.except).filter(x => x !== pid);
    const inG = t.groups.indexOf(groupOf(p)) >= 0;
    if (on && !inG) t.add.push(pid);
    if (!on && inG) t.except.push(pid);
    if (!on && isObj(c.excuse)) delete c.excuse[pid];
    c.updatedAt = new Date().toISOString(); c.updatedBy = who();
    SeMIS.save(); closeModal(); toast(on ? p.name + "님을 대상에 넣었습니다." : p.name + "님을 대상에서 뺐습니다."); SeMIS.renderView();
  }
  function noteForm(c, m) {
    const ex = isObj(c.excuse) ? c.excuse : {};
    openModal(`<h3>미실시 사유 — ${esc(m.name)}</h3>
      <div class="form-row"><label for="ln-note">사유</label><input id="ln-note" maxlength="20" placeholder="예: 병가 · 출장 · 휴직" value="${esc(ex[m.pid] || "")}"></div>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="cancel">취소</button><button type="button" class="btn btn-primary" data-act="ok">저장</button></div>`);
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    $("#modal-box [data-act=ok]").onclick = () => {
      const v = norm($("#ln-note").value).slice(0, 20);
      if (!isObj(c.excuse)) c.excuse = {};
      if (v) c.excuse[m.pid] = v; else delete c.excuse[m.pid];
      c.updatedAt = new Date().toISOString(); c.updatedBy = who();
      SeMIS.save(); closeModal(); SeMIS.renderView();
    };
  }
  function linkPerson(c, m) {
    const cand = active().filter(p => nkey(p.name) === nkey(m.name)).concat(active().filter(p => nkey(p.name) !== nkey(m.name) && p.org === m.org).slice(0, 30));
    openModal(`<h3>명단 사람과 연결 — ${esc(m.name)}</h3>
      <div class="form-row"><label for="ln-lk">명단</label><select id="ln-lk">${cand.map(p => `<option value="${esc(p.id)}">${esc(p.name + " · " + orgLabel(p) + (p.emp ? " · " + p.emp : ""))}</option>`).join("") || '<option value="">맞는 사람이 없습니다</option>'}</select></div>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="cancel">취소</button><button type="button" class="btn btn-primary" data-act="ok" ${cand.length ? "" : "disabled"}>연결</button></div>`);
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    $("#modal-box [data-act=ok]").onclick = () => { const pid = $("#ln-lk").value; if (pid) adminAct({ act: "link", rid: m.row.rid, pid }); };
  }
  /* said(d) = 끝난 뒤 안내(없으면 '반영했습니다') · none = 바꿀 기록이 없을 때 안내 */
  async function adminAct(p, said, none) {
    try {
      const d = await rpc("semis_logi_learn_admin", { p });
      if (!d || !d.ok) throw new Error((d && d.error) || "admin");
      closeModal(); if (said) said(d); else toast("반영했습니다.");
      S.at = 0; delete S.signs[p.cid || sel];
      await loadStats(true);
      if (routeIs() && view !== "edit") SeMIS.renderView();
    } catch (e) {
      const m = String(e.message);
      toast(m === "dup" ? "그 사람은 이미 이수 기록이 있습니다." : m === "none" && none ? none : "반영하지 못했습니다.", true);
    }
  }

  /* ── 교육 진행 초기화(v1.152) — 한 사람(진행 중) 또는 교육 전체. 기록을 '시작 전'으로 돌려 처음부터 다시 받게 한다(학습 화면의 이어 하기도 버린다 — learn-app.js).
     서버는 지우지 않고 초기화 표시만 하므로 토스트의 [되돌리기]로 돌아온다. 이수를 마친 한 사람은 종전 '이수 무효(다시 받기)' */
  const going = (g) => g.mem.filter(m => m.row && m.row.state === "start").length;
  /* 마감 · 기간 끝남이면 다시 받을 수 없으므로 단추를 보이지 않는다 */
  const canReset = (s, g) => (s.k === "live" || s.k === "soon") && g.loaded && going(g) + g.ok > 0;
  function resetRun(c, p, msg) {
    if (!canW()) return;
    return adminAct(Object.assign({ act: "reset" }, p), (d) => toast(msg, false, { label: "되돌리기", run: () => {
      if (!canW()) return;
      adminAct({ act: "unreset", cid: c.id, at: d.at }, (u) => toast(u.n < d.n ? "되돌렸습니다. 이미 다시 시작한 " + (d.n - u.n) + "명은 그대로입니다." : "되돌렸습니다."), "이미 다시 시작해 되돌릴 수 없습니다.");
    } }));
  }
  async function resetAll(c) {
    if (!canW()) return;
    await loadStats(true);   // 방금 이수한 사람까지 세려고 새로 받음
    const g = prog(c), a = going(g), b = g.ok;
    if (!g.loaded || a + b < 1) { toast(g.loaded ? "초기화할 진행 기록이 없습니다." : "이수 기록을 불러오지 못했습니다.", true); if (g.loaded && routeIs()) SeMIS.renderView(); return; }
    const lost = `이수 기록 · 서명 ${b}건도 초기화`;
    const opt = (v, on, lb, n, sub) => `<label class="ln-rso"><input type="radio" name="ln-rs" value="${v}"${on ? " checked" : ""}><span><b>${lb}</b> <span class="mono">${n}명</span>${sub ? `<small class="ln-dim">${sub}</small>` : ""}</span></label>`;
    openModal(`<h3>교육 진행 초기화 <small class="ln-dim">${esc(c.title)}</small></h3>
      ${a && b ? `<div class="ln-rs" role="radiogroup" aria-label="초기화할 사람">${opt("start", true, "진행 중인 사람만", a, "")}${opt("all", false, "완료한 사람까지 모두", a + b, lost)}</div>`
        : `<p>${a ? "진행 중인" : "완료한"} <b class="mono">${a || b}명</b>을 시작 전으로 되돌립니다.${b ? " " + lost + "합니다." : ""}</p>`}
      <p class="ln-dim">초기화한 사람은 처음부터 다시 받아야 완료됩니다.</p>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="cancel">취소</button><button type="button" class="btn btn-danger" data-act="ok">초기화</button></div>`);
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    const go = $("#modal-box [data-act=ok]");
    go.onclick = () => {
      const pick = $("#modal-box [name=ln-rs]:checked"), all = pick ? pick.value === "all" : !a;
      go.disabled = true;
      resetRun(c, { cid: c.id, all }, (all ? a + b : a) + "명의 교육 진행을 초기화했습니다.").then(() => { go.disabled = false; });
    };
  }
  function act(c, k) {
    if (k === "link") return linkModal(c);
    if (k === "edit") return openEdit(c.id);
    if (k === "xlsx") return exportXlsx(c);
    if (k === "dissem") return dissemApply(c);
    if (k === "close") return confirmModal("교육을 마감할까요? 학습 주소로 더 이상 이수할 수 없습니다.", () => { setState(c, "closed"); });
    if (k === "reopen") return setState(c, "open");
    if (k === "reset") return resetAll(c);
    if (k === "del") return confirmModal(c.state === "draft" ? "이 교육을 지울까요?" : "이 교육을 지울까요? 이수 기록 · 서명이 함께 지워지고 전파 현황에서도 빠집니다.", async () => {
      const id = c.id;
      L().courses = courses().filter(x => x.id !== id);
      SeMIS.save();
      try { await rpc("semis_logi_learn_admin", { p: { act: "purge", cid: id } }); } catch (e) { /* 다음에 다시 정리 */ }
      try { await rpc("semis_logi_learn_appr", { p: { act: "purge", cid: id } }); } catch (e) { /* 다음에 다시 정리 */ }
      delete S.appr[id];
      go("list", "");
    });
  }
  function setState(c, st) {
    if (!canW()) return;
    c.state = st; c.updatedAt = new Date().toISOString(); c.updatedBy = who();
    if (st === "open") c.openedBy = who();
    SeMIS.save(); toast(st === "open" ? "교육을 열었습니다." : st === "closed" ? "교육을 마감했습니다." : "저장했습니다."); SeMIS.renderView();
  }

  /* 주소 · QR */
  function linkModal(c) {
    if (!canW()) return;
    const url = learnUrl(c.code), Q = window.SemisQR;
    openModal(`<h3>교육 주소 · QR <small class="ln-dim">${esc(c.title)}</small></h3>
      ${c.state !== "open" ? `<p class="ln-warn">${c.state === "draft" ? "아직 준비 중입니다. 교육을 열어야 이 주소로 들어올 수 있습니다." : "마감된 교육입니다."}</p>` : ""}
      <div class="ln-link"><div class="ln-qr">${Q ? Q.svg(url, { ecc: "M", size: 200, margin: 2 }) : ""}</div>
        <div class="ln-link-r"><code class="ln-url mono" id="ln-url">${esc(url)}</code>
          <div class="ln-acts"><button type="button" class="btn btn-ghost btn-sm" id="ln-copy">${icon("copy", 15)}<span>주소 복사</span></button>
            <a class="btn btn-ghost btn-sm" href="${esc(url)}" target="_blank" rel="noopener">${icon("external", 15)}<span>이 기기에서 교육 받기</span></a>
            <button type="button" class="btn btn-ghost btn-sm" id="ln-qrp">${icon("print", 15)}<span>QR 안내문 인쇄</span></button>
            <button type="button" class="btn btn-ghost btn-sm" id="ln-copy-t">${icon("copy", 15)}<span>안내 문구 복사</span></button></div>
          <p class="ln-dim">${esc(span(c.start, c.end))} · 대상 ${targetCount(c)}명</p>
          <p class="ln-sendtxt" id="ln-sendtxt">${esc(courseText(c, url))}</p></div></div>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="cancel">닫기</button>
        ${c.state === "draft" ? `<button type="button" class="btn btn-primary" id="ln-open">교육 열기</button>` : ""}</div>`, { wide: true });
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    $("#ln-copy").onclick = async () => { try { await navigator.clipboard.writeText(url); toast("주소를 복사했습니다."); } catch (e) { toast("복사하지 못했습니다. 주소를 직접 선택해 복사하세요.", true); } };
    $("#ln-qrp").onclick = () => printQR(c, url);
    $("#ln-copy-t").onclick = async () => { try { await navigator.clipboard.writeText(courseText(c, url)); toast("안내 문구를 복사했습니다. 메일이나 카카오톡에 붙여 넣으세요."); } catch (e) { toast("복사하지 못했습니다. 글을 직접 선택해 복사하세요.", true); } };
    const op = $("#ln-open");
    if (op) op.onclick = () => {
      if (!isISO(c.start) || !isISO(c.end)) { toast("교육 기간을 먼저 정하세요.", true); return; }
      if (!c.offline && !String(c.body || "").trim() && !arrOf(c.items).length) { toast("교육 내용을 먼저 넣으세요.", true); return; }
      c.state = "open"; c.updatedAt = new Date().toISOString(); c.updatedBy = who(); c.openedBy = who();
      SeMIS.save(); toast("교육을 열었습니다."); linkModal(c); SeMIS.renderView();
    };
  }

  /* 내 교육 확인 주소 — 모두에게 같은 주소 하나(learn.html). 받은 사람이 이름 · 사번으로 남은 교육을 보고 눌러서 이수 */
  const MY_STEPS = ["휴대폰 카메라로 QR 을 비춥니다.", "이름이나 사번을 넣습니다.", "남은 교육을 눌러 끝까지 보고 서명합니다."];
  const myText = (url) => "[교육 안내] 아직 마치지 않은 교육이 있는지 확인해 주세요.\n아래 주소를 열고 이름이나 사번을 넣으면 남은 교육을 바로 이수할 수 있습니다.\n" + url;
  /* 교육 하나의 안내 문구 — 이 교육 주소 + 모두 같은 '남은 교육 확인' 주소(고정) */
  const courseText = (c, url) => "[교육 안내] " + c.title + "\n교육 기간: " + span(c.start, c.end) + "\n교육 받기: " + url
    + "\n\n아직 마치지 않은 다른 교육은 아래 주소에서 이름이나 사번을 넣어 확인하고 바로 이수할 수 있습니다.\n" + learnUrl("");
  function myLinkModal() {
    const url = learnUrl(""), Q = window.SemisQR;
    const copy = async (txt, done) => { try { await navigator.clipboard.writeText(txt); toast(done); } catch (e) { toast("복사하지 못했습니다. 글을 직접 선택해 복사하세요.", true); } };
    openModal(`<h3>내 교육 확인 주소</h3>
      <div class="ln-link"><div class="ln-qr">${Q ? Q.svg(url, { ecc: "M", size: 200, margin: 2 }) : ""}</div>
        <div class="ln-link-r"><code class="ln-url mono" id="ln-url">${esc(url)}</code>
          <div class="ln-acts"><button type="button" class="btn btn-ghost btn-sm" id="ln-copy">${icon("copy", 15)}<span>주소 복사</span></button>
            <button type="button" class="btn btn-ghost btn-sm" id="ln-copy-t">${icon("copy", 15)}<span>안내 문구 복사</span></button>
            <a class="btn btn-ghost btn-sm" href="${esc(url)}" target="_blank" rel="noopener">${icon("external", 15)}<span>이 기기에서 열기</span></a>
            <button type="button" class="btn btn-ghost btn-sm" id="ln-qrp">${icon("print", 15)}<span>QR 안내문 인쇄</span></button></div>
          <p class="ln-sendtxt" id="ln-sendtxt">${esc(myText(url))}</p></div></div>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="cancel">닫기</button></div>`, { wide: true });
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    $("#ln-copy").onclick = () => copy(url, "주소를 복사했습니다.");
    $("#ln-copy-t").onclick = () => copy(myText(url), "안내 문구를 복사했습니다. 메일이나 카카오톡에 붙여 넣으세요.");
    $("#ln-qrp").onclick = () => printQR(null, url, { kicker: "교육 안내", title: "내 교육 확인", sub: "아직 마치지 않은 교육을 확인하고 바로 이수할 수 있습니다.", steps: MY_STEPS });
  }

  /* ── 결재(v1.118) — 기록부 첫 장 팀명 · 파트명 줄 오른쪽 결재란(작성 · 검토 · 승인 — v1.119 맨 위에서 내림: 위 여백은 펀치 구멍 자리). 기본 넣음, 교육마다 '결재란 없이' · '검토 생략'(c.apprOff · c.apprNoRev).
     칸마다 결재자 링크(approve.html#40자)를 만든다. 요청할 때 기록부를 지금 모양 그대로(그림을 넣은 HTML 한 장) 서버에 넣어 결재자가 본 것이 남는다.
     결재 순서(작성 → 검토 → 승인) 강제는 아직 없다 — 칸마다 따로 받는다 */
  const AP_SLOTS = [["w", "작성"], ["r", "검토"], ["a", "승인"]];
  const apSlots = (c) => AP_SLOTS.filter(([k]) => k !== "r" || !c.apprNoRev);
  const apLabel = (k) => (AP_SLOTS.find(x => x[0] === k) || ["", ""])[1];
  const apprShown = (c) => c.state !== "draft" && SeMIS.roleRank() >= 2;
  const apprUrl = (t) => learnUrl("").replace(/learn\.html$/, "approve.html") + "#" + t;
  const apDay = (s) => String(s || "").slice(5, 10).replace("-", ".");
  async function loadAppr(cid, force) {
    if (!force && S.appr[cid]) return S.appr[cid];
    const d = await rpc("semis_logi_learn_appr", { p: { act: "list", cid } });
    if (!d || !d.ok) throw new Error((d && d.error) || "appr");
    S.appr[cid] = arrOf(d.rows).filter(isObj);
    return S.appr[cid];
  }
  function apprCard(c, g) {
    const rows = S.appr[c.id], by = {}, w = canW();
    arrOf(rows).forEach(r => { by[r.slot] = r; });
    const sw = (id, on, lb) => `<label class="ln-apsw"><input type="checkbox" id="${id}"${on ? " checked" : ""}${w ? "" : " disabled"}><span>${lb}</span></label>`;
    const bt = (k, a, lb) => (w ? `<button type="button" class="btn btn-ghost btn-sm" data-apx="${a}" data-slot="${k}">${lb}</button>` : "");
    const line = ([k, lb]) => {
      const r = by[k];
      let st, act;
      if (!r) { st = `<span class="ln-dim">요청 안 함</span>`; act = bt(k, "ask", "결재 요청"); }
      else if (r.state === "done") {
        const dn = g.loaded ? g.ok - (Number(r.n) || 0) : 0;
        const more = dn > 0 ? `<span class="ln-apwarn">결재 뒤 이수 ${dn}명</span>` : dn < 0 ? `<span class="ln-apwarn">결재 뒤 이수 기록 변경</span>` : "";
        st = `${r.sign ? `<img class="ln-apsg" src="${esc(r.sign)}" alt="">` : ""}<span>${esc(r.name ? r.name + " · " : "")}${esc(apDay(r.signedAt))} 결재</span>${more}`;
        act = bt(k, "redo", "다시 받기");
      } else if (r.expired) { st = `<span class="ln-apwarn">기한 지남</span><span>${esc(r.name || "")}</span>`; act = bt(k, "ask", "다시 요청") + bt(k, "clear", "취소"); }
      else { st = `<span class="ln-apwait">결재 대기</span><span>${esc(r.name ? r.name + " · " : "")}${esc(apDay(r.exp))}까지</span>`; act = bt(k, "relink", "링크 다시 만들기") + bt(k, "clear", "취소"); }
      return `<li class="ln-apl"><span class="ln-apk">${lb}</span><span class="ln-aps">${st}</span><span class="ln-apb">${act}</span></li>`;
    };
    return `<section class="card ln-appr" id="ln-appr"><h2 class="card-title"><span class="ct-t">결재</span></h2>
      <div class="ln-apopt">${sw("ln-ap-on", !c.apprOff, "기록부에 결재란")}${c.apprOff ? "" : sw("ln-ap-rev", !c.apprNoRev, "검토 칸")}</div>
      ${c.apprOff ? `<p class="ln-dim">결재란 없이 인쇄합니다.</p>` : rows ? `<ul class="ln-apls">${apSlots(c).map(line).join("")}</ul>` : `<p class="ln-dim">불러오는 중</p>`}
    </section>`;
  }
  function wireAppr(root, c) {
    const flag = (k, v) => { if (!canW()) return; c[k] = v; c.updatedAt = new Date().toISOString(); c.updatedBy = who(); SeMIS.save(); SeMIS.renderView(); };
    const on = $("#ln-ap-on", root), rv = $("#ln-ap-rev", root);
    if (on) on.onchange = () => flag("apprOff", !on.checked);
    if (rv) rv.onchange = () => flag("apprNoRev", !rv.checked);
    $$("[data-apx]", root).forEach(b => b.onclick = () => apprAct(c, b.dataset.apx, b.dataset.slot));
  }
  function apprAct(c, a, k) {
    if (!canW()) return;
    if (a === "clear") return confirmModal(apLabel(k) + " 결재 요청을 취소할까요? 보낸 링크는 더 이상 열리지 않습니다.", async () => {
      try { const d = await rpc("semis_logi_learn_appr", { p: { act: "clear", cid: c.id, slot: k } }); if (!d || !d.ok) throw new Error("clear"); }
      catch (e) { toast("취소하지 못했습니다. 잠시 뒤 다시 해 보세요.", true); return; }
      try { await loadAppr(c.id, true); } catch (e) { /* 다음에 */ }
      toast("결재 요청을 취소했습니다."); SeMIS.renderView();
    });
    apprAsk(c, k, a);
  }
  function apprAsk(c, k, mode) {
    const prev = arrOf(S.appr[c.id]).find(r => r.slot === k), lb = apLabel(k);
    openModal(`<h3>${lb} 결재 요청 <small class="ln-dim">${esc(c.title)}</small></h3>
      <div class="form-row"><label for="ln-ap-name">결재자 이름</label><input id="ln-ap-name" maxlength="30" autocomplete="off" placeholder="비워 둬도 됩니다" value="${esc(prev && prev.name || "")}"></div>
      <p class="ln-dim">지금 기록부를 결재자에게 보냅니다. 링크는 14일 동안 열립니다.</p>
      ${mode === "redo" ? `<p class="ln-warn">받은 서명을 지우고 새로 받습니다.</p>` : mode === "relink" ? `<p class="ln-warn">먼저 보낸 링크는 더 이상 열리지 않습니다.</p>` : ""}
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="cancel">닫기</button><button type="button" class="btn btn-primary" id="ln-ap-go">링크 만들기</button></div>`);
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    const go = $("#ln-ap-go");
    go.onclick = async () => {
      const name = norm($("#ln-ap-name").value).slice(0, 30);
      go.disabled = true; go.textContent = "기록부를 만드는 중…";
      let d = null;
      try { const doc = await recordSnapshot(c); d = await rpc("semis_logi_learn_appr", { p: { act: "issue", cid: c.id, slot: k, name, doc, redo: mode === "redo" } }); }
      catch (e) { d = null; }
      if (!d || !d.ok || !d.token) {
        go.disabled = false; go.textContent = "링크 만들기";
        toast(d && d.error === "doc" ? "기록부가 너무 큽니다. 사진을 줄여 주세요." : d && d.error === "signed" ? "이미 결재했습니다." : "링크를 만들지 못했습니다. 잠시 뒤 다시 해 보세요.", true);
        return;
      }
      try { await loadAppr(c.id, true); } catch (e) { /* 다음에 */ }
      apprLinkModal(c, k, name, String(d.token), String(d.exp || ""));
      SeMIS.renderView();
    };
  }
  const apprText = (c, k, url) => "[결재 요청] 교육 실시 결과 기록부 — " + c.title + "\n" + apLabel(k) + " 결재 부탁드립니다. 아래 주소를 열면 기록부를 보고 서명할 수 있습니다.\n" + url;
  function apprLinkModal(c, k, name, token, exp) {
    const url = apprUrl(token), Q = window.SemisQR;
    const copy = async (txt, done) => { try { await navigator.clipboard.writeText(txt); toast(done); } catch (e) { toast("복사하지 못했습니다. 글을 직접 선택해 복사하세요.", true); } };
    openModal(`<h3>${apLabel(k)} 결재 링크 <small class="ln-dim">${esc(name || c.title)}</small></h3>
      <div class="ln-link"><div class="ln-qr">${Q ? Q.svg(url, { ecc: "M", size: 200, margin: 2 }) : ""}</div>
        <div class="ln-link-r"><code class="ln-url mono" id="ln-url">${esc(url)}</code>
          <div class="ln-acts"><button type="button" class="btn btn-ghost btn-sm" id="ln-copy">${icon("copy", 15)}<span>주소 복사</span></button>
            <button type="button" class="btn btn-ghost btn-sm" id="ln-copy-t">${icon("copy", 15)}<span>안내 문구 복사</span></button>
            <a class="btn btn-ghost btn-sm" href="${esc(url)}" target="_blank" rel="noopener">${icon("external", 15)}<span>이 기기에서 열기</span></a></div>
          <p class="ln-dim">${exp ? esc(dot(exp.slice(0, 10))) + "까지 · " : ""}이 링크는 지금만 보입니다. 잃어버리면 '링크 다시 만들기'</p>
          <p class="ln-sendtxt" id="ln-sendtxt">${esc(apprText(c, k, url))}</p></div></div>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="cancel">닫기</button></div>`, { wide: true });
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    $("#ln-copy").onclick = () => copy(url, "주소를 복사했습니다.");
    $("#ln-copy-t").onclick = () => copy(apprText(c, k, url), "안내 문구를 복사했습니다. 카카오톡이나 메일에 붙여 넣으세요.");
  }
  /* 기록부 첫 장 결재란 — 서명한 칸은 그림 + 날짜, 나머지는 빈칸(종이에 손으로 서명해도 되게) */
  function apprBox(c, rows) {
    const by = {}, sl = apSlots(c);
    arrOf(rows).forEach(r => { if (r && r.state === "done") by[r.slot] = r; });
    return `<table class="ap n${sl.length}"><tr><th rowspan="2" class="apk">결<br>재</th>${sl.map(([, lb]) => `<th>${lb}</th>`).join("")}</tr>
      <tr>${sl.map(([k]) => { const r = by[k]; return `<td class="aps">${r && r.sign ? `<img src="${esc(r.sign)}" alt="">` : ""}${r ? `<span class="apd">${esc(apDay(r.signedAt))}</span>` : ""}</td>`; }).join("")}</tr></table>`;
  }

  /* 보안 전파교육 이행표 — 파트별 완료 현황을 전파교육 건의 파트 칸으로 */
  const DV_KEY = (g) => { const m = /\(([^)]+)\)\s*$/.exec(g); return norm(m ? m[1] : g).replace(/파트$|팀$/, ""); };
  function dvGuess(g, depts) {
    const k = DV_KEY(g);
    const hit = depts.find(d => norm(d.label).replace(/\s*\(.*\)$/, "") === k) || depts.find(d => k && (norm(d.label).indexOf(k) >= 0 || k.indexOf(norm(d.label).replace(/\s*\(.*\)$/, "")) >= 0));
    return hit ? hit.id : "";
  }
  function dissemApply(c) {
    const ev = arrOf(D().dissem && D().dissem.events).find(e => e && e.id === c.dissem);
    if (!ev || !canW()) return;
    const depts = (window.SemisDissem && arrOf(D().dissem.depts).length ? D().dissem.depts : (window.SemisDissem ? SemisDissem.DEF_DEPTS : [])).filter(Boolean);
    const g = prog(c);
    const gs = g.groups.filter(x => x.ok);
    if (!gs.length) { toast("아직 완료한 사람이 없습니다.", true); return; }
    openModal(`<h3>전파교육 이행표 반영 <small class="ln-dim">${esc(ev.title || "")}</small></h3>
      <div class="table-wrap"><table class="tbl"><thead><tr><th></th><th>파트 · 소속</th><th>완료</th><th>이행표 칸</th></tr></thead><tbody>
      ${gs.map((x, i) => `<tr><td><input type="checkbox" data-dvi="${i}" ${x.ok === x.n ? "checked" : ""} aria-label="${esc(x.g)} 반영"></td><td>${esc(x.g)}</td><td class="mono">${x.ok}/${x.n}</td>
        <td><select data-dvs="${i}" aria-label="${esc(x.g)} 이행표 칸"><option value="">-</option>${depts.map(d => `<option value="${esc(d.id)}" ${dvGuess(x.g, depts) === d.id ? "selected" : ""}>${esc(d.label)}</option>`).join("")}</select></td></tr>`).join("")}
      </tbody></table></div>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="cancel">취소</button><button type="button" class="btn btn-primary" data-act="ok">반영</button></div>`, { wide: true });
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    $("#modal-box [data-act=ok]").onclick = () => {
      let n = 0;
      if (!isObj(ev.res)) ev.res = {};
      gs.forEach((x, i) => {
        const on = $(`#modal-box [data-dvi="${i}"]`).checked, d = $(`#modal-box [data-dvs="${i}"]`).value;
        if (!on || !d) return;
        const last = x.mem.filter(m => m.st === "ok" && m.row && m.row.at).map(m => m.row.at.slice(0, 10)).sort().pop() || todayISO();
        const prev = isObj(ev.res[d]) ? ev.res[d] : {};
        ev.res[d] = Object.assign({}, prev, { date: last, note: "온라인 이수 " + x.ok + "/" + x.n + " (H:drive 교육 전파)", files: arrOf(prev.files) });
        if (arrOf(ev.targets).length && ev.targets.indexOf(d) < 0) ev.targets.push(d);
        n++;
      });
      if (!n) { toast("반영할 칸을 고르세요.", true); return; }
      SeMIS.save(); closeModal(); toast("이행표 " + n + "칸에 반영했습니다.");
    };
  }

  /* ═════════ 만들기 · 고치기 ═════════ */
  /* 집체 교육(offline) — 학습 화면에는 내용을 보내지 않고(body · items 비움 → 이름 확인 뒤 바로 서명),
     기록부에 넣을 내용은 recBody · recItems 에 둔다. 화면 · 기록부는 RC(c) 로 읽는다 */
  const RC = (c) => (c && c.offline ? Object.assign({}, c, { body: c.recBody || "", items: arrOf(c.recItems) }) : c);
  /* 본문 사진 · 그 밖 자료. 화면에 놓는 그림 — 서명 주소를 이미 알면 바로(다시 그릴 때 깜빡이지 않게), 모르면 fileauth 가 바꿔 끼운다 */
  const picsOf = (c) => arrOf(RC(c).items).filter(i => isObj(i) && i.inb && i.type === "image");
  const filesOf = (c) => arrOf(RC(c).items).filter(i => isObj(i) && !i.inb);
  const srcOf = (u) => { const FA = window.SemisFileAuth; return (FA && FA.resolveSync && FA.resolveSync(u)) || u || ""; };
  const thumb = (it) => `<img class="ln-th" src="${esc(srcOf(it.url))}" alt="${esc(it.name)}">`;
  const picFig = (it, x) => (it ? `<figure class="ln-bp"><img src="${esc(srcOf(it.url))}" alt="${esc(it.name)}">${x || ""}</figure>` : "");
  function blank() {
    const t = todayISO();
    return { id: "", code: "", state: "draft", title: "", kind: "보안", overview: "", host: "안전보안파트", place: "온라인", start: t, end: addDays(t, 7),
      body: "", fmt: "md", minSec: 0, ssi: false, offline: false, items: [], pics: [], photos: [], targets: { groups: [], add: [], except: [] }, excuse: {}, dissem: "" };
  }
  /* 준비 중 교육 하나 — 접수 카운터의 전파 통보가 쓴다(교육명 · 구분 · 기한 · 원본만, 교육 내용 · 대상은 편집 화면에서) */
  function addDraft(o) {
    const e = blank(), f = isObj(o.file) && o.file.url ? o.file : null;
    e.title = norm(o.title).slice(0, 120); e.kind = o.kind;
    if (isISO(o.due) && o.due >= e.start) e.end = o.due;
    if (f) e.items = [{ id: uid("li"), type: typeOf(f), name: f.name, size: f.size || 0, url: f.url }];
    const out = buildOut(e);
    L().courses = courses().concat([out]);
    return out;
  }
  function openEdit(id) {
    if (!canW()) return;
    const c = id ? courses().find(x => x.id === id) : null;
    edit = JSON.parse(JSON.stringify(c || blank()));
    edit.targets = isObj(edit.targets) ? edit.targets : { groups: [], add: [], except: [] };
    if (edit.place === OLD_PLACE) edit.place = "온라인";
    ["groups", "add", "except"].forEach(k => { edit.targets[k] = arrOf(edit.targets[k]).slice(); });
    if (edit.offline) { edit.body = edit.recBody || ""; edit.items = arrOf(edit.recItems); }
    delete edit.recBody; delete edit.recItems;
    edit.fmt = md() && md().isTxt(edit.body) ? "txt" : "md";
    edit.body = md() ? md().unTxt(edit.body) : String(edit.body || "");
    edit.pics = picsOf({ items: edit.items }).map((i, k) => Object.assign({}, i, { n: k + 1 }));   // 본문 사진 — n = 글의 [사진 n]
    edit.items = arrOf(edit.items).filter(i => isObj(i) && !(i.inb && i.type === "image")).map(i => Object.assign({}, i, { nosh: false }))
      .concat(arrOf(edit.refs).filter(isObj).map(i => Object.assign({}, i, { nosh: true })));
    delete edit.refs;
    edit.photos = arrOf(edit.photos).slice();
    edit._auto = !c || !c.minSec;
    go("edit", id || "");
  }
  const autoMin = (e) => {
    const vid = arrOf(e.items).filter(i => i.type === "video" && !i.nosh).reduce((n, i) => n + (Number(i.dur) || 0), 0);
    const rd = md() ? md().readSec(e.body || "") : 30;
    // 동영상은 1.2배속 시청을 허용하므로 길이의 80% 만 센다(서버는 최소 시간의 90% 를 확인)
    return Math.min(3600, Math.ceil((rd + vid * 0.8) / 10) * 10);
  };
  function tgtSummary(e) {
    const n = active().filter(p => isTarget(e, p)).length;
    return `대상 <b class="mono">${n}</b>명` + (e.targets.add.length ? ` · 개별 추가 ${e.targets.add.length}` : "") + (e.targets.except.length ? ` · 제외 ${e.targets.except.length}` : "");
  }
  let tq = "";
  function tgtPeople(e) {
    const qq = nkey(tq);
    if (!qq) return "";
    const ps = active().filter(p => [p.name, p.org, p.part, p.emp].map(nkey).join(" ").indexOf(qq) >= 0).slice(0, 30);
    if (!ps.length) return `<p class="ln-dim">찾는 사람이 없습니다.</p>`;
    return `<ul class="ln-tp">${ps.map(p => `<li><label><input type="checkbox" data-tp="${esc(p.id)}" ${isTarget(e, p) ? "checked" : ""}> <b>${esc(p.name)}</b> <span class="ln-dim">${esc(orgLabel(p))}${p.emp ? " · " + esc(p.emp) : ""}</span></label></li>`).join("")}</ul>`;
  }
  /* 뺀 사람 — 다시 넣기 */
  function tgtExcept(e) {
    const ps = e.targets.except.map(id => people().find(p => p.id === id)).filter(p => p && !p.left);
    if (!ps.length) return "";
    return `<div class="ln-tx"><span class="ln-l">대상에서 뺀 사람</span>${ps.map(p => `<button type="button" class="ln-txb" data-tx="${esc(p.id)}" title="${esc(p.name)} 다시 넣기" aria-label="${esc(p.name)} 다시 넣기">${esc(p.name)} <small>${esc(orgLabel(p))}</small> ${icon("x", 12)}</button>`).join("")}</div>`;
  }
  function paintTx(root) {
    const box = $("#le-tx", root); if (!box) return;
    box.innerHTML = tgtExcept(edit);
    $$("[data-tx]", box).forEach(b => b.onclick = () => { edit.targets.except = edit.targets.except.filter(x => x !== b.dataset.tx); $("#le-tsum", root).innerHTML = tgtSummary(edit); paintTx(root); paintTp(root); });
  }
  function itemRow(it, i) {
    const tp = { doc: "문서", image: "사진", video: "동영상" }[it.type] || "파일";
    return `<li${it.nosh ? ' class="ln-nosh"' : ""}><span class="ln-it-k">${tp}</span><span class="ln-it-n">${esc(it.name)}</span><span class="ln-dim mono">${kb(it.size)}${it.dur ? " · " + mmss(it.dur) : ""}</span>
      <label class="ln-sh" title="끄면 AI 요약에만 쓰고 학습 화면 · 기록부 첨부에는 넣지 않습니다"><input type="checkbox" data-ish="${i}" ${it.nosh ? "" : "checked"}> 첨부 배포</label>
      <span class="ln-it-a">${i ? `<button type="button" class="mt-btn" data-iu="${i}" title="위로" aria-label="${esc(it.name)} 위로">${icon("chevup", 15)}</button>` : ""}<button type="button" class="mt-btn" data-ix="${i}" title="빼기" aria-label="${esc(it.name)} 빼기">${icon("x", 15)}</button></span></li>`;
  }
  const photoRow = (it, i) => `<li>${thumb(it)}<span class="ln-it-n">${esc(it.name)}</span><span class="ln-dim mono">${kb(it.size)}</span>
      <span class="ln-it-a"><button type="button" class="mt-btn" data-px="${i}" title="빼기" aria-label="${esc(it.name)} 빼기">${icon("x", 15)}</button></span></li>`;
  function paintPhotos(root) {
    const ul = $("#le-photos", root); if (!ul) return;
    ul.innerHTML = edit.photos.map(photoRow).join("");
    $$("[data-px]", ul).forEach(b => b.onclick = () => { edit.photos.splice(Number(b.dataset.px), 1); paintPhotos(root); });
  }
  /* 사진 한 장 올리기 — 큰 사진은 긴 변 2400px 로 줄이고(SemisDocRead.prep), 브라우저가 그리지 못하는 형식(PC 의 HEIC 등)은 받지 않는다(인쇄에 빈칸으로 나옴) */
  const PIC_OK = /\.(jpe?g|png|webp|gif)$/i;
  let picBusy = 0;
  async function upPic(f) {
    if (typeOf(f) !== "image") { toast(f.name + " — 사진 파일만 넣습니다.", true); return null; }
    if (f.size > FILE_MAX) { toast(f.name + " — 50MB 를 넘습니다.", true); return null; }
    toast(f.name + " 올리는 중…");
    picBusy++;
    try {
      let g = f;
      if (window.SemisDocRead && SemisDocRead.prep) { try { g = await SemisDocRead.prep(f); } catch (e) { g = f; } }
      if (!PIC_OK.test(g.name || "")) { toast(f.name + " — 화면에 보일 수 없는 형식입니다. JPG 로 바꿔 넣어 주세요.", true); return null; }
      const up = await SemisSync.uploadFile(g, "learn");
      return { name: up.name, size: up.size, url: up.url };
    } catch (e) { toast(f.name + " — 올리지 못했습니다.", true); return null; } finally { picBusy--; }
  }
  const canUp = () => { if (window.SemisSync && SemisSync.uploadFile) return true; toast("오프라인에서는 올릴 수 없습니다.", true); return false; };
  async function addPhotos(root, files) {
    if (!files.length || !canUp()) return;
    const e = edit;
    for (const f of files) {
      if (e.photos.length >= 4) { toast("사진은 4장까지 넣습니다.", true); break; }
      const p = await upPic(f);
      if (p && edit === e) { e.photos.push(Object.assign({ id: uid("lp") }, p)); paintPhotos(root); toast("교육 장면 사진을 넣었습니다."); }
    }
  }
  /* 본문 사진 — 올린 뒤 글에 "[사진 n]" 줄로 넣는다(커서가 있던 줄 아래, 없으면 끝). AI 에는 보내지 않는다 */
  const PIC_MAX = 6;
  const usedPics = (e) => (md() ? md().picsIn(e.body).filter(n => e.pics.some(p => p.n === n)) : []);
  async function addPics(root, files) {
    if (!files.length || !md() || !canUp()) return;
    pullForm(root);
    const e = edit, ns = [];
    for (const f of files) {
      if (usedPics(e).length + ns.length >= PIC_MAX) { toast("본문 사진은 " + PIC_MAX + "장까지 넣습니다.", true); break; }
      const p = await upPic(f);
      if (!p || edit !== e) continue;
      const n = e.pics.reduce((m, x) => Math.max(m, x.n), 0) + 1;
      e.pics.push(Object.assign({ id: uid("li"), type: "image", inb: 1, n }, p)); ns.push(n);
    }
    const ta = document.getElementById("le-body");
    if (!ns.length || edit !== e || !ta) return;
    const v = ta.value;
    let at = ta._seen ? ta.selectionEnd : v.length;
    const nl = v.indexOf("\n", at); at = nl < 0 ? v.length : nl;
    const line = v.slice(v.lastIndexOf("\n", at - 1) + 1, at);
    const s = (line.trim() ? "\n" : "") + ns.map(md().picMark).join("\n") + (nl < 0 ? "\n" : "");
    mdPut(ta, v, at, at, s, at + s.length, at + s.length);
    toast(ns.length > 1 ? "본문에 사진 " + ns.length + "장을 넣었습니다." : "본문에 사진을 넣었습니다.");
  }
  function dropPic(ta, n) {
    const v = ta.value, out = md().mapPics(v, x => (x === n ? null : x));
    if (out !== v) mdPut(ta, v, 0, v.length, out, out.length, out.length);
  }
  function editView(root) {
    const e = edit;
    if (!e) { view = "list"; listView(root); return; }
    const gs = groups(), txt = e.fmt === "txt";
    const dvs = arrOf(D().dissem && D().dissem.events).filter(Boolean).sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))).slice(0, 60);
    const am = autoMin(e);
    root.innerHTML = ui.head({ title: e.id ? "교육 수정" : "새 교육", meta: e.id ? e.title : "",
      actions: `<button type="button" class="btn btn-ghost" id="ln-ecancel">취소</button><button type="button" class="btn btn-primary" id="ln-esave">${icon("check", 17)}<span>저장</span></button>
        <button type="button" class="btn btn-ghost btn-sm no-print" data-print-btn="1" id="ln-eprint" title="지금 적은 내용으로 기록부 인쇄">${icon("print", 17)}<span>인쇄</span></button>` })
      + `<section class="card ln-form"><h2 class="card-title"><span class="ct-t">기본 정보</span></h2>
        <div class="ln-grid">
          <div class="form-row ln-span2"><label for="le-title">교육명</label><input id="le-title" maxlength="80" value="${esc(e.title)}" placeholder="예: 11월 협력업체 합동안전보건협의체 결과"></div>
          <div class="form-row"><label>구분</label><div class="seg" role="group" aria-label="구분">${KINDS.map(k => `<button type="button" class="seg-btn" data-lek="${k}" aria-pressed="${e.kind === k}">${k}</button>`).join("")}</div></div>
          <div class="form-row"><label>방식 ${ui.tip ? ui.tip("집체 교육은 교육장에서 QR 로 이름 확인 뒤 바로 서명만 받습니다. 교육 내용 · 사진은 끝난 뒤에 넣어 기록부로 인쇄합니다.") : ""}</label><div class="seg" role="group" aria-label="방식"><button type="button" class="seg-btn" data-lem="0" aria-pressed="${!e.offline}">온라인 학습</button><button type="button" class="seg-btn" data-lem="1" aria-pressed="${!!e.offline}">집체 교육(서명만)</button></div></div>
          <div class="form-row"><label for="le-start">교육 기간</label><div class="ln-dates"><input type="date" id="le-start" value="${esc(e.start)}"><span>~</span><input type="date" id="le-end" value="${esc(e.end)}" aria-label="마감일"></div></div>
          <div class="form-row"><label for="le-host">교육 주관</label><input id="le-host" maxlength="60" value="${esc(e.host)}"></div>
          <div class="form-row"><label for="le-place">장소</label><input id="le-place" maxlength="60" value="${esc(e.place)}"></div>
          <div class="form-row ln-span2"><label for="le-ov">개요 ${ui.tip ? ui.tip("학습 첫 화면에 제목과 함께 보이는 2~3줄 안내입니다.") : ""}</label><textarea id="le-ov" rows="3" maxlength="600">${esc(e.overview)}</textarea></div>
        </div></section>
      <section class="card ln-form"><h2 class="card-title"><span class="ct-t">${e.offline ? "교육 내용(기록부용)" : "교육 자료 · 요약"}</span></h2>
        ${e.offline ? `<p class="ln-dim ln-note">집체 교육 — 아래 내용은 학습 화면에 나오지 않고 기록부 '교육 내용' 칸에만 들어갑니다. 교육이 끝난 뒤에 고쳐도 됩니다.</p>` : ""}
        <label class="ln-ck"><input type="checkbox" id="le-ssi" ${e.ssi ? "checked" : ""}> 민감보안정보(SSI) — AI 에 보내지 않고 직접 작성 <small class="ln-dim">자료를 올리기 전에 표시</small></label>
        <label class="ln-drop" id="le-drop"><input type="file" id="le-file" multiple hidden accept=".pdf,.hwp,.hwpx,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,image/*,video/mp4,video/webm,video/quicktime">
          ${icon("clip", 22)}<span><b>파일을 끌어다 놓거나 눌러서 고르기</b><small>${e.offline ? "공문 · 보고서 · 규정 등 문서를 올리면 AI 가 기록부에 들어갈 분량으로 정리합니다" : "문서 · 사진 · 동영상(50MB 이하) — 올리면 교육명 · 개요 · 교육 내용을 자동으로 채웁니다"}</small></span></label>
        <ul class="ln-items" id="le-items">${e.items.map(itemRow).join("")}</ul>
        ${e.items.length ? `<p class="ln-dim ln-note">'첨부 배포'를 끈 자료는 AI 요약에만 쓰고 ${e.offline ? "기록부" : "학습 화면 · 기록부"}에는 넣지 않습니다.</p>` : ""}
        <div class="ln-sumbar"><b>교육 내용(한 쪽 요약)</b><span class="spacer"></span>
          ${e.ssi ? "" : `<button type="button" class="btn btn-ghost btn-sm" id="le-ai">${icon("star", 15)}<span>AI 요약 만들기</span></button>`}</div>
        <p class="ln-dim ln-note">문서(PDF · HWPX · DOCX · PPTX · XLSX) · 사진 · 동영상을 올리면 기록부 한 칸 분량으로 자동 정리해 왼쪽에 넣고, 오른쪽에 미리 보여 줍니다. 동영상은 화면 장면의 글 · 자막만 읽습니다(말소리 제외). 다시 만들려면 [AI 요약 만들기].<span class="ln-mdonly"${txt ? " hidden" : ""}> 표는 <span class="mono">| 칸 | 칸 |</span>, 흐름은 <span class="mono">[접수] -&gt; [보고]</span>, 글자색은 글을 고른 뒤 색 단추(<span class="mono">{빨강:글}</span>)로 적습니다.</span></p>
        <div class="ln-mdbar"><span class="ln-fmtw"><span class="ln-fmt-l" id="le-fmt-l">편집 방식</span><span class="ln-fmt" role="group" aria-labelledby="le-fmt-l" data-on="${e.fmt}">${FMTS.map(([k, lb]) => `<button type="button" class="ln-fmt-b" data-lefmt="${k}" aria-pressed="${e.fmt === k}">${lb}</button>`).join("")}</span></span>
          <span class="ln-mdsep" aria-hidden="true"></span>
          <span class="ln-mdtools" role="toolbar" aria-label="글자 서식"><button type="button" class="ln-mdb" data-md="b"><b>굵게</b></button><span class="ln-mdsep" aria-hidden="true"></span>${MD_BTNS}<button type="button" class="ln-mdb mdc-x" data-md="x">서식 지우기</button><span class="ln-mdsep" aria-hidden="true"></span><button type="button" class="ln-mdb ln-mdpic" id="le-pic-btn">${icon("image", 15)}<span>사진 넣기</span></button><input type="file" id="le-pic" multiple hidden accept="image/*"></span>
          <small class="ln-dim ln-txtonly"${txt ? "" : " hidden"}>줄바꿈 · 띄어쓰기 그대로</small></div>
        <div class="ln-ed"><textarea id="le-body" rows="14" maxlength="20000" placeholder="${txt ? TXT_PH : MD_PH}">${esc(e.body)}</textarea>
          <div class="ln-sum ln-prev" id="le-prev" aria-label="미리보기" data-ph="사진을 여기에 끌어다 놓으면 본문에 들어갑니다">${prevHTML(e.fmt, e.body)}</div></div>
        <div id="le-phz"><div class="ln-sumbar"><b>교육 장면 사진</b><small class="ln-dim">기록부에만 들어갑니다(4장까지) — 교육이 끝난 뒤 추가</small><span class="spacer"></span>
          <button type="button" class="btn btn-ghost btn-sm" id="le-photo-btn">${icon("plus", 15)}<span>사진 추가</span></button><input type="file" id="le-photo" multiple hidden accept="image/*"></div>
        <ul class="ln-items" id="le-photos">${e.photos.map(photoRow).join("")}</ul></div>
        <div class="form-row ln-min"${e.offline ? " hidden" : ""}><label for="le-min">최소 학습 시간</label><div class="ln-dates"><input type="number" id="le-min" min="0" max="3600" step="10" value="${e._auto ? am : Number(e.minSec) || 0}"><span>초</span>
          <button type="button" class="link-btn" id="le-auto">자동(${mmss(am)})</button></div></div>
      </section>
      <section class="card ln-form"><h2 class="card-title"><span class="ct-t">대상</span><span class="dc-meta" id="le-tsum">${tgtSummary(e)}</span></h2>
        <div class="ln-gs">${gs.map(x => `<label class="ln-g${x.self ? "" : " v"}"><input type="checkbox" data-tg="${esc(x.g)}" ${e.targets.groups.indexOf(x.g) >= 0 ? "checked" : ""}> ${esc(x.g)} <small class="mono">${x.n}</small></label>`).join("") || `<p class="ln-dim">명단이 비어 있습니다. 비상 · 연락 › 인원 관리에서 먼저 등록하세요.</p>`}</div>
        <div class="ln-tq"><span class="ln-l" id="le-tql">개별 추가 · 제외</span>${ui.search("le-tq", "이름 · 사번으로 찾기", tq)}</div>
        <div id="le-tp">${tgtPeople(e)}</div>
        <div id="le-tx">${tgtExcept(e)}</div>
      </section>`;
    wireEdit(root);
  }
  /* 글자 서식 단추 — 고른 글(여러 줄이면 줄마다, 목록 · 제목 기호는 밖에)을 한 덩어리로 보고 굵게 · 색을 켜고 끈다.
     덩어리는 늘 {색:**글**} 한 모양으로 다시 써서 겹치지 않게 한다(겹친 ** 는 미리보기가 깨짐). 같은 단추를 다시 누르면 끔.
     고른 글이 서식 표시 바로 안쪽이거나 같은 종류 서식 덩어리의 일부면 그 덩어리 전체로 넓힌다.
     고른 글이 없으면 커서가 있는 서식 덩어리, 그것도 없으면 '글자' 자리를 넣어 골라 둔다. 되돌리기(Ctrl Z)가 되게 insertText 를 먼저 쓴다 */
  const MD_COLORS = [["빨강", "r"], ["파랑", "b"], ["초록", "g"], ["주황", "o"]];
  const MD_BTNS = MD_COLORS.map(([n, c]) => `<button type="button" class="ln-mdb mdc-${c}" data-md="${n}">${n}</button>`).join("");
  const MD_COLOR_RE = /\{(빨강|파랑|초록|주황):([^{}\n]*)\}/g;
  /* 편집 방식 — MD(서식 기호) · TXT(붙여 넣은 글 그대로 + 굵게 · 글자색). 저장 글에는 learn-md 의 표시로 남는다 */
  const FMTS = [["md", "MD"], ["txt", "TXT"]];
  const MD_PH = "## 소제목&#10;- 실무자가 지킬 것&#10;**강조**", TXT_PH = "메일 · 문서의 글을 그대로 붙여 넣으세요";
  const packBody = (fmt, text) => (md() ? md().pack(fmt, text) : String(text || ""));
  const prevHTML = (fmt, text) => (md() ? md().html(packBody(fmt, text), { pic: (n) => picFig(edit && arrOf(edit.pics).find(p => p.n === n),
    `<button type="button" class="ln-bpx" data-bpx="${n}" title="본문에서 빼기" aria-label="사진 ${n} 본문에서 빼기">${icon("x", 15)}</button>`) }) : esc(text));
  const MD_SKIP = /^\s*\|.*\|\s*$|^\s*\[[^\]\n]{1,40}\](\s*(->|→)\s*\[[^\]\n]{1,40}\]){1,7}\s*$/;
  const MD_CNAME = "빨강|파랑|초록|주황";
  const MD_CUNIT = new RegExp("^\\{(" + MD_CNAME + "):([\\s\\S]*)\\}$");
  const isColorUnit = (x) => { const m = MD_CUNIT.exec(x); return !!m && (!/[{}]/.test(m[2]) || isColorUnit(m[2])); };
  /* 겉 껍질(굵게 · 색 — 겹친 것도) → { t 안 글, b, c } */
  function fmtPeel(x) {
    let t = x, b = false, c = "", m;
    for (let i = 0; i < 16; i++) {
      if (t.length >= 4 && t.slice(0, 2) === "**" && t.slice(-2) === "**") {
        const inn = t.slice(2, -2);
        if (inn.indexOf("**") < 0 || (inn.slice(0, 2) === "**" && inn.slice(-2) === "**") || isColorUnit(inn)) { b = true; t = inn; continue; }
      }
      if ((m = MD_CUNIT.exec(t)) && (!/[{}]/.test(m[2]) || isColorUnit(m[2]))) { c = m[1]; t = m[2]; continue; }
      break;
    }
    return { t, b, c };
  }
  const stripColor = (x) => { let y = x, z; do { z = y; y = y.replace(MD_COLOR_RE, "$2"); } while (y !== z); return y; };
  const stripBold = (x) => x.replace(/\*\*([^*\n]+?)\*\*/g, "$1").replace(/\*{2,}/g, "");
  function fmtBuild(t, b, c, clear) {
    if (clear) t = stripBold(stripColor(t));
    if (b) t = stripBold(t);
    if (c) t = stripColor(t);
    const o = b ? "**" + t + "**" : t;
    return c ? "{" + c + ":" + o + "}" : o;
  }
  /* 한 줄 안 서식 덩어리 [시작, 끝, 종류 b|c, 안 글 시작, 안 글 끝] */
  function fmtSpans(v, pos) {
    const a = v.lastIndexOf("\n", pos - 1) + 1, e = v.indexOf("\n", pos), line = v.slice(a, e < 0 ? v.length : e), out = [];
    let m;
    const cr = new RegExp("\\{(?:" + MD_CNAME + "):[^{}\\n]*\\}", "g"), br = /\*\*[^*\n]+?\*\*/g;
    while ((m = cr.exec(line))) { const x0 = a + m.index, x1 = x0 + m[0].length; out.push([x0, x1, "c", x0 + m[0].indexOf(":") + 1, x1 - 1]); }
    while ((m = br.exec(line))) { const x0 = a + m.index, x1 = x0 + m[0].length; out.push([x0, x1, "b", x0 + 2, x1 - 2]); }
    return out;
  }
  /* 고른 글 바로 바깥의 서식 표시까지 넓힘 — '**' ⋯ '**' · '{빨강:' ⋯ '}' */
  function fmtGrow(v, s, t) {
    const cl = new RegExp("\\{(?:" + MD_CNAME + "):$");
    for (let i = 0; i < 16; i++) {
      const L = v.slice(Math.max(0, s - 8), s), R = v.slice(t, t + 2);
      let m;
      if (L.slice(-2) === "**" && R === "**") { s -= 2; t += 2; continue; }
      if ((m = cl.exec(L)) && R.charAt(0) === "}") { s -= m[0].length; t += 1; continue; }
      break;
    }
    return [s, t];
  }
  function mdApply(ta, kind, txtMode) {
    const v = ta.value;
    let s = ta.selectionStart, t = ta.selectionEnd;
    const nl = v.indexOf("\n", s), oneLine = nl < 0 || nl >= t;
    if (s === t) {
      const sp = fmtSpans(v, s).filter(x => x[0] <= s && s <= x[1]).sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]))[0];
      if (sp) [s, t] = fmtGrow(v, sp[0], sp[1]);
      else if (kind === "x") { toast("서식을 지울 글을 고르세요."); return; }
      else {
        const a = kind === "b" ? "**" : "{" + kind + ":", b = kind === "b" ? "**" : "}";
        mdPut(ta, v, s, t, a + "글자" + b, s + a.length, s + a.length + 2);
        return;
      }
    } else if (oneLine && v.slice(s, t).trim()) {
      [s, t] = fmtGrow(v, s, t);
      /* 고른 범위는 덩어리를 통째로 품거나 덩어리 안 글 속에 있어야 한다 — 표시를 가로지르면 그 덩어리까지 넓혀 반쪽 표시가 남지 않게 */
      for (let i = 0, moved = true; moved && i < 8; i++) {
        moved = false;
        fmtSpans(v, s).forEach(x => {
          const over = x[0] < t && s < x[1], whole = s <= x[0] && t >= x[1], inner = s >= x[3] && t <= x[4];
          if (over && !whole && !inner) { s = Math.min(s, x[0]); t = Math.max(t, x[1]); moved = true; }
        });
        if (moved) [s, t] = fmtGrow(v, s, t);
      }
      /* 같은 종류 서식 덩어리의 일부만 골랐으면 그 덩어리로(굵게 안 굵게 · 색 안 색은 미리보기가 깨짐) */
      const want = kind === "b" ? "b" : kind === "x" ? "" : "c";
      const en = fmtSpans(v, s).filter(x => x[0] <= s && t <= x[1] && (x[1] - x[0]) > (t - s) && (!want || x[2] === want))
        .sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]))[0];
      if (en) [s, t] = fmtGrow(v, en[0], en[1]);
    }
    const sel = v.slice(s, t), lines = sel.split("\n");
    const segs = lines.map(x => {
      if (!txtMode && MD_SKIP.test(x)) return null;
      const m = /^(\s*(?:#{2,}\s+|[-*•·]\s+|\d{1,2}[.)]\s+)?)(.*?)(\s*)$/.exec(x);
      return m && m[2] ? { pre: m[1], post: m[3], f: fmtPeel(m[2]) } : null;
    });
    const live = segs.filter(Boolean);
    if (!live.length) { toast(txtMode ? "서식을 넣을 글을 고르세요." : "표 · 흐름 줄 전체에는 넣을 수 없습니다. 칸 안의 글만 고르세요."); return; }
    const allB = live.every(g => g.f.b), allC = live.every(g => g.f.c === kind);
    const out = lines.map((x, i) => {
      const g = segs[i];
      if (!g) return x;
      const f = g.f;
      const body = kind === "x" ? fmtBuild(f.t, false, "", true)
        : kind === "b" ? fmtBuild(f.t, !allB, f.c, false)
        : fmtBuild(f.t, f.b, allC ? "" : kind, false);
      return g.pre + body + g.post;
    }).join("\n");
    if (out === sel) { toast(kind === "x" ? "지울 서식이 없습니다." : "바뀐 것이 없습니다."); return; }
    mdPut(ta, v, s, t, out, s, s + out.length);
  }
  function mdPut(ta, v, s, t, out, f, g) {
    if (out.length - (t - s) + v.length > 20000) { toast("교육 내용이 너무 깁니다.", true); return; }
    const want = v.slice(0, s) + out + v.slice(t);
    ta.focus();
    ta.setSelectionRange(s, t);
    let ok = false;
    try { ok = !!(document.execCommand && document.execCommand("insertText", false, out)); } catch (e) { ok = false; }
    if (!ok || ta.value !== want) ta.value = want;
    ta.setSelectionRange(f, g);
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  }
  function pullForm(root) {
    const e = edit, v = (id) => { const x = $("#" + id, root); return x ? x.value : ""; };
    e.title = norm(v("le-title")).slice(0, 80); e.host = norm(v("le-host")).slice(0, 60); e.place = norm(v("le-place")).slice(0, 60);
    e.overview = String(v("le-ov")).trim().slice(0, 600); e.start = v("le-start"); e.end = v("le-end");
    e.body = String(v("le-body")).replace(/\s+$/, "").slice(0, 20000);
    const ssi = $("#le-ssi", root); e.ssi = !!(ssi && ssi.checked);
    const mn = Number(v("le-min")); e.minSec = isFinite(mn) ? Math.max(0, Math.min(3600, Math.round(mn))) : 0;

  }
  function wireEdit(root) {
    const e = edit;
    $("#ln-ecancel", root).onclick = () => { edit = null; go(e.id ? "detail" : "list", e.id || sel); };
    $("#ln-esave", root).onclick = () => saveEdit(root);
    /* 수정 화면의 인쇄도 기록부 — 저장하지 않은 지금 내용으로 */
    $("#ln-eprint", root).onclick = () => {
      if (picBusy) { toast("사진을 올리는 중입니다. 잠시 뒤 다시 눌러 주세요."); return; }
      pullForm(root);
      const c = buildOut(e);
      if (!sheetData(c).length) { toast("대상을 먼저 고르세요.", true); return; }
      printRecord(c);
    };
    const tl0 = $("#le-title", root); if (tl0) tl0.addEventListener("input", () => { e._tAuto = false; });
    $$("[data-lek]", root).forEach(b => b.onclick = () => { e.kind = b.dataset.lek; $$("[data-lek]", root).forEach(x => x.setAttribute("aria-pressed", String(x === b))); });
    const body = $("#le-body", root), prev = $("#le-prev", root), mn = $("#le-min", root);
    body.oninput = () => { e.body = body.value; if (prev) prev.innerHTML = prevHTML(e.fmt, body.value); if (e._auto) mn.value = autoMin(e); $("#le-auto", root).textContent = "자동(" + mmss(autoMin(e)) + ")"; };
    body.addEventListener("focus", () => { body._seen = true; });
    /* 화면 캡처 · 복사한 사진 붙여넣기 — 글이 함께 있으면(표 · 문서 복사) 글을 그대로 둔다 */
    body.addEventListener("paste", (ev) => {
      const cd = ev.clipboardData, fs = cd ? Array.from(cd.files || []).filter(f => typeOf(f) === "image") : [];
      if (!fs.length || (cd.getData && cd.getData("text/plain"))) return;
      ev.preventDefault(); addPics(root, fs);
    });
    if (prev) prev.onclick = (ev) => { const b = ev.target.closest && ev.target.closest("[data-bpx]"); if (b) dropPic(body, Number(b.dataset.bpx)); };
    const cb = $("#le-pic-btn", root), ci = $("#le-pic", root);
    cb.addEventListener("mousedown", (ev) => ev.preventDefault());
    cb.onclick = () => ci.click();
    ci.onchange = () => { const fs = Array.from(ci.files || []); ci.value = ""; addPics(root, fs); };
    $$("[data-md]", root).forEach(b => {
      b.addEventListener("mousedown", (ev) => ev.preventDefault());   // 입력 칸 선택을 잃지 않게
      b.onclick = () => mdApply(body, b.dataset.md, e.fmt === "txt");
    });
    /* 방식만 바꾸고 글은 그대로 — 화면을 다시 그리지 않아 쓰던 자리 · 되돌리기가 남는다 */
    $$("[data-lefmt]", root).forEach(b => b.onclick = () => {
      const f = b.dataset.lefmt === "txt" ? "txt" : "md";
      if (e.fmt === f) return;
      e.fmt = f;
      $$("[data-lefmt]", root).forEach(x => x.setAttribute("aria-pressed", String(x.dataset.lefmt === f)));
      const tg = $(".ln-fmt", root); if (tg) tg.dataset.on = f;
      [[".ln-mdonly", f === "txt"], [".ln-txtonly", f !== "txt"]].forEach(([q, hide]) => { const x = $(q, root); if (x) x.hidden = hide; });
      body.placeholder = (f === "txt" ? TXT_PH : MD_PH).replace(/&#10;/g, "\n");
      if (prev) prev.innerHTML = prevHTML(f, body.value);
    });
    mn.oninput = () => { e._auto = false; };
    $("#le-auto", root).onclick = () => { e._auto = true; mn.value = autoMin(e); };
    $("#le-ssi", root).onchange = () => { pullForm(root); SeMIS.renderView(); };
    $$("[data-lem]", root).forEach(b => b.onclick = () => {
      pullForm(root); e.offline = b.dataset.lem === "1";
      if (e.offline && (!e.place || e.place === "온라인" || e.place === OLD_PLACE)) e.place = "";
      if (!e.offline && !e.place) e.place = "온라인";
      SeMIS.renderView();
    });
    const pb = $("#le-photo-btn", root); if (pb) pb.onclick = () => { const x = $("#le-photo", root); if (x) x.click(); };
    const ph = $("#le-photo", root); if (ph) ph.onchange = () => { const fs = Array.from(ph.files || []); ph.value = ""; addPhotos(root, fs); };
    paintPhotos(root);
    $$("[data-tg]", root).forEach(cb => cb.onchange = () => {
      const g = cb.dataset.tg, gs = e.targets.groups;
      if (cb.checked) { if (gs.indexOf(g) < 0) gs.push(g); } else e.targets.groups = gs.filter(x => x !== g);
      const inG = new Set(active().filter(p => groupOf(p) === g).map(p => p.id));
      e.targets.add = e.targets.add.filter(id => !inG.has(id)); e.targets.except = e.targets.except.filter(id => !inG.has(id));
      $("#le-tsum", root).innerHTML = tgtSummary(e); paintTp(root); paintTx(root);
    });
    const tqi = $("#le-tq", root);
    tqi.oninput = () => { const v = ui.searchValue(tqi.value); if (v === tq) return; tq = v; paintTp(root); };
    paintTp(root); paintTx(root);
    const fi = $("#le-file", root), drop = $("#le-drop", root);
    fi.onchange = () => { addFiles(root, Array.from(fi.files || [])); fi.value = ""; };
    drop.addEventListener("dragover", (ev) => { ev.preventDefault(); drop.classList.add("on"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("on"));
    drop.addEventListener("drop", (ev) => { ev.preventDefault(); ev.stopPropagation(); drop.classList.remove("on"); addFiles(root, Array.from((ev.dataTransfer && ev.dataTransfer.files) || [])); });
    wireItems(root);
    const ai = $("#le-ai", root); if (ai) ai.onclick = () => aiSum(root);
  }
  /* 수정 화면에 끌어 놓기 — 사진은 본문으로(교육 장면 사진 칸 위면 그 칸으로), 문서 · 동영상은 교육 자료로.
     창 전체가 받는 접수 카운터(js/desk.js)보다 먼저 받아 '접수 카운터로 보낼까요?' 가 뜨지 않게 한다. 자료 칸(#le-drop)은 스스로 받는다 */
  let dragT = null;
  const dragOff = () => { clearTimeout(dragT); $$(".ln-dragon").forEach(x => x.classList.remove("ln-dragon")); };
  const dragTo = (ev) => {
    if (ev.defaultPrevented || view !== "edit" || !edit || !routeIs()) return null;
    const v = $("#view"), t = ev.target, ty = ev.dataTransfer && ev.dataTransfer.types;
    if (!v || !t || !t.closest || !v.contains(t) || !$("#le-body", v) || !ty || Array.from(ty).indexOf("Files") < 0) return null;
    const ph = !!t.closest("#le-phz");
    return { root: v, ph, el: ph ? $("#le-phz", v) : $(".ln-ed", v) };
  };
  if (typeof document !== "undefined") {
    document.addEventListener("dragover", (ev) => {
      const z = dragTo(ev);
      if (!z) { if (dragT) dragOff(); return; }
      ev.preventDefault();
      try { ev.dataTransfer.dropEffect = "copy"; } catch (e) { /* 읽기 전용 */ }
      if (!z.el.classList.contains("ln-dragon")) { dragOff(); z.el.classList.add("ln-dragon"); }
      clearTimeout(dragT); dragT = setTimeout(dragOff, 400);
    });
    document.addEventListener("drop", (ev) => {
      const z = dragTo(ev);
      dragOff();
      if (!z) return;
      ev.preventDefault();
      const fs = Array.from(ev.dataTransfer.files || []), im = fs.filter(f => typeOf(f) === "image"), etc = fs.filter(f => typeOf(f) !== "image");
      if (z.ph) { addPhotos(z.root, fs); return; }
      if (im.length) addPics(z.root, im).then(() => { if (etc.length) addFiles(z.root, etc); }); else addFiles(z.root, etc);
    });
  }
  function paintTp(root) {
    const box = $("#le-tp", root);
    if (!box) return;
    box.innerHTML = tgtPeople(edit);
    $$("[data-tp]", box).forEach(cb => cb.onchange = () => {
      const e = edit, p = people().find(x => x.id === cb.dataset.tp);
      if (!p) return;
      const inG = e.targets.groups.indexOf(groupOf(p)) >= 0;
      e.targets.add = e.targets.add.filter(x => x !== p.id); e.targets.except = e.targets.except.filter(x => x !== p.id);
      if (cb.checked && !inG) e.targets.add.push(p.id);
      if (!cb.checked && inG) e.targets.except.push(p.id);
      $("#le-tsum", root).innerHTML = tgtSummary(e); paintTx(root);
    });
  }
  function wireItems(root) {
    $$("[data-ish]", root).forEach(cb => cb.onchange = () => { const it = edit.items[Number(cb.dataset.ish)]; if (!it) return; it.nosh = !cb.checked; paintItems(root); });
    $$("[data-ix]", root).forEach(b => b.onclick = () => { edit.items.splice(Number(b.dataset.ix), 1); paintItems(root); });
    $$("[data-iu]", root).forEach(b => b.onclick = () => { const i = Number(b.dataset.iu); const x = edit.items.splice(i, 1)[0]; edit.items.splice(i - 1, 0, x); paintItems(root); });
  }
  function paintItems(root) {
    $("#le-items", root).innerHTML = edit.items.map(itemRow).join("");
    const mn = $("#le-min", root); if (edit._auto && mn) mn.value = autoMin(edit);
    const au = $("#le-auto", root); if (au) au.textContent = "자동(" + mmss(autoMin(edit)) + ")";
    wireItems(root);
  }
  const typeOf = (f) => (/^video\//.test(f.type || "") || /\.(mp4|webm|mov|m4v)$/i.test(f.name || "") ? "video" : /^image\//.test(f.type || "") || /\.(jpe?g|png|gif|webp|heic)$/i.test(f.name || "") ? "image" : "doc");
  function videoDur(file) {
    return new Promise((res) => {
      let done = false;
      const fin = (v) => { if (done) return; done = true; try { URL.revokeObjectURL(u); } catch (e) { /* 없음 */ } res(v); };
      let u = "";
      try {
        u = URL.createObjectURL(file);
        const v = document.createElement("video");
        v.preload = "metadata";
        v.onloadedmetadata = () => fin(isFinite(v.duration) ? Math.round(v.duration) : 0);
        v.onerror = () => fin(0);
        v.src = u;
        setTimeout(() => fin(0), 8000);
      } catch (e) { fin(0); }
    });
  }
  /* 동영상 주요 장면 — 길이를 n 등분한 가운데 장면을 JPEG(data URL)로. 실패하면 받은 만큼만 */
  function frames(src, n, cross, W0, q0) {
    return new Promise((res) => {
      const out = []; let done = false, k = 0, ts = [];
      let v = null;
      const fin = () => { if (done) return; done = true; try { v.removeAttribute("src"); v.load(); } catch (e) { /* 없음 */ } res(out); };
      try {
        v = document.createElement("video");
        if (cross) v.crossOrigin = "anonymous";
        v.muted = true; v.playsInline = true; v.preload = "auto";
        const next = () => { if (k >= ts.length) return fin(); try { v.currentTime = ts[k]; } catch (e) { fin(); } };
        v.onloadedmetadata = () => {
          const d = isFinite(v.duration) ? v.duration : 0;
          if (!d || !v.videoWidth) return fin();
          ts = Array.from({ length: n }, (_, i) => d * (i + 0.5) / n); next();
        };
        v.onseeked = () => {
          try {
            let W = W0 || 480, H = Math.max(1, Math.round(W * v.videoHeight / v.videoWidth));
            if (W0 && H > W0) { H = W0; W = Math.max(1, Math.round(H * v.videoWidth / v.videoHeight)); } /* 세로 영상 — 긴 변 기준 */
            const c = document.createElement("canvas"); c.width = W; c.height = H;
            c.getContext("2d").drawImage(v, 0, 0, W, H);
            out.push(c.toDataURL("image/jpeg", q0 || 0.72));
          } catch (e) { return fin(); }
          k++; next();
        };
        v.onerror = fin;
        setTimeout(fin, 30000);
        v.src = src;
      } catch (e) { fin(); }
    });
  }
  const dataFile = (d, name) => { const m = /^data:([^;]+);base64,(.*)$/.exec(d); return m ? new File([b64u8(m[2])], name, { type: m[1] }) : null; };
  /* 올릴 때 장면 8장을 뽑아 4장은 저장소에 같이 두고(기록부 '교육 내용' 칸), 8장은 이 화면에서 AI 요약에 쓴다 */
  const VF_N = 8, VF_W = 640, VF_Q = 0.7;
  async function videoShots(file, key) {
    let u = "";
    try {
      u = URL.createObjectURL(file);
      const all = await frames(u, VF_N, false, VF_W, VF_Q), out = [];
      if (key && all.length) vmemo[key] = all;
      const fs = all.length > 4 ? all.filter((_, i) => i % 2 === 0).slice(0, 4) : all;
      for (let i = 0; i < fs.length; i++) {
        const f = dataFile(fs[i], "shot" + (i + 1) + ".jpg");
        if (!f) continue;
        const up = await SemisSync.uploadFile(f, "learn");
        if (up && up.url) out.push(up.url);
      }
      return out;
    } catch (e) { return []; } finally { try { URL.revokeObjectURL(u); } catch (e) { /* 없음 */ } }
  }
  async function addFiles(root, files) {
    if (!files.length) return;
    if (!window.SemisSync || !SemisSync.uploadFile) { toast("오프라인에서는 올릴 수 없습니다.", true); return; }
    pullForm(root);
    const added = [];
    for (const f of files) {
      if (f.size > FILE_MAX) { toast(f.name + " — 50MB 를 넘습니다. 줄여서 다시 올려 주세요.", true); continue; }
      const type = typeOf(f);
      toast(f.name + " 올리는 중…");
      try {
        const up = await SemisSync.uploadFile(f, "learn");
        const it = { id: uid("li"), type, name: up.name, size: up.size, url: up.url };
        if (type === "video") { it.dur = await videoDur(f); const sh = await videoShots(f, up.url); if (sh.length) it.shots = sh; }
        if (type === "doc" && window.SemisDocRead) {
          try { const x = await SemisDocRead.extract(f); if (x && x.mode === "text" && x.text) memo[up.url] = x.text; } catch (e) { /* 요약 때 다시 */ }
        }
        edit.items.push(it); added.push(it);
        paintItems(root);
      } catch (e) { toast(f.name + " — 올리지 못했습니다.", true); }
    }
    if (!edit.title) { const d = edit.items.find(i => i.type === "doc") || edit.items[0]; if (d) { const tl = $("#le-title", root); if (tl && !tl.value) { tl.value = d.name.replace(/\.[^.]+$/, "").slice(0, 80); edit._tAuto = true; } } }
    if (!added.length) return;
    /* 올리면 바로 교육명 · 개요 · 교육 내용을 채운다 — SSI 표시 교육 · SSI 로 보이는 파일 이름은 보내지 않는다 */
    if (edit.ssi) { toast("올렸습니다."); return; }
    if (added.some(i => SSI_NAME.test(i.name))) { toast("올렸습니다. 파일 이름에 SSI · 대외비 표시가 있어 AI 로 정리하지 않았습니다.", true); return; }
    aiSum(root, true);
  }
  /* AI 요약 — PDF · 사진은 저장소 원본, 그 밖 문서는 글을 뽑아 보내고, 동영상은 화면 장면(JPEG)을 보낸다(말소리는 읽지 못함) */
  const SSI_NAME = /(^|[^a-z])ssi([^a-z]|$)|민감보안|대외비|비밀/i;
  async function partOf(it) {
    const path = String(it.url || "").replace(/^.*\/object\/public\/semis-logi-files\//, "");
    if (/\.pdf$/i.test(it.name) || it.type === "image") return { name: it.name, path };
    if (memo[it.url]) return { name: it.name, text: memo[it.url] };
    const DR = window.SemisDocRead, FA = window.SemisFileAuth;
    if (!DR || !FA) return null;
    const u = await FA.resolve(it.url);
    const r = await fetch(u);
    if (!r.ok) return null;
    const t = await DR.textOf(it.name, new Uint8Array(await r.arrayBuffer()));
    if (t) memo[it.url] = t;
    return t ? { name: it.name, text: t } : null;
  }
  async function framesOf(it, n) {
    let fs = vmemo[it.url];
    if (!fs || !fs.length) {
      const FA = window.SemisFileAuth;
      if (!FA) return [];
      fs = await frames(await FA.resolve(it.url), VF_N, true, VF_W, VF_Q);
      if (fs.length) vmemo[it.url] = fs;
    }
    const pick = fs.length > n ? Array.from({ length: n }, (_, i) => Math.min(fs.length - 1, Math.floor((i + 0.5) * fs.length / n))) : fs.map((_, i) => i);
    const d = Number(it.dur) || 0;
    return pick.map(i => { const m = /^data:image\/jpeg;base64,(.+)$/.exec(fs[i]); return m ? { name: it.name, frame: m[1], at: d ? Math.round(d * (i + 0.5) / fs.length) : 0 } : null; }).filter(Boolean);
  }
  /* AI 가 PDF 원본을 거절하면(형식 · 크기 · 그 밖 400대) 이 화면에서 pdf.js 로 뽑은 글로 한 번 더 — 크레딧 · 키 · 붐빔은 다시 해도 같으므로 제외 */
  const pdfRetry = (c) => c === "pdf" || c === "too_large" || (/^ai 4\d\d$/.test(String(c || "")) && c !== "ai 404");
  async function pdfTextPart(it) {
    const k = "t:" + it.url;
    if (memo[k] == null) {
      const DR = window.SemisDocRead, FA = window.SemisFileAuth;
      if (!DR || !DR.pdfText || !FA) return null;
      const r = await fetch(await FA.resolve(it.url));
      if (!r.ok) return null;
      memo[k] = String(await DR.pdfText(await r.blob()) || "");
    }
    return memo[k].trim() ? { name: it.name, text: memo[k] } : null;
  }
  const AI_MSG = {
    read: "문서 글을 읽지 못했습니다. PDF 로 저장해 다시 올려 주세요.",
    video: "동영상 장면을 읽지 못했습니다. 교육 내용을 직접 적어 주세요.",
    busy: "AI 가 바쁩니다. 잠시 뒤 [AI 요약 만들기]를 눌러 주세요.",
    too_large: "파일이 커서 요약하지 못했습니다.",
    credit: "AI 사용 한도(크레딧)가 소진되어 요약하지 못했습니다. 시스템관리자에게 알려 주세요.",
    bad_key: "AI 연결 설정(키)에 문제가 있어 요약하지 못했습니다. 시스템관리자에게 알려 주세요.",
    no_key: "AI 연결 설정(키)이 없어 요약하지 못했습니다. 시스템관리자에게 알려 주세요.",
    pdf: "PDF 내용을 읽지 못했습니다(글자 없이 그림으로만 된 문서일 수 있음). 교육 내용을 직접 적어 주세요.",
    unsupported: "이 형식은 요약할 수 없습니다. PDF 로 저장해 다시 올려 주세요.",
    parse: "AI 답을 정리하지 못했습니다. [AI 요약 만들기]로 다시 해 보세요.",
    network: "서버에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 해 보세요."
  };
  function aiErrText(code, detail) {
    const m = AI_MSG[code] || ("요약하지 못했습니다(" + code + "). [AI 요약 만들기]로 다시 해 보세요.");
    return detail && SeMIS.isAdmin && SeMIS.isAdmin() ? m + " — AI 사유: " + String(detail).slice(0, 160) : m;
  }
  const bodyTxt = (s) => (md() ? md().noPics(s || "") : String(s || "")).trim();   // 본문 사진 줄을 뺀 글
  let aiBusy = false;
  async function aiSum(root, auto) {
    pullForm(root);
    const e = edit;
    if (e.ssi) return;
    const docs = e.items.filter(i => i.type !== "video").slice(0, 4), vids = e.items.filter(i => i.type === "video").slice(0, 4);
    if (!docs.length && !vids.length) { if (!auto) toast("요약할 문서 · 사진 · 동영상을 먼저 올리세요.", true); return; }
    if (aiBusy) { if (!auto) toast("정리하는 중입니다. 잠시만 기다려 주세요."); return; }
    const go2 = async () => {
      if (aiBusy) return;
      aiBusy = true;
      const btn = $("#le-ai", root); if (btn) btn.disabled = true;
      toast("자료를 읽고 정리하는 중… (30초 안팎)");
      const body0 = e.body;
      try {
        const parts = (await Promise.all(docs.map(it => partOf(it).catch(() => null)))).filter(Boolean);
        const per = vids.length ? Math.max(2, Math.floor(VF_N / vids.length)) : 0;
        for (const v of vids) { const fr = await framesOf(v, per).catch(() => []); fr.forEach(x => parts.push(x)); }
        if (!parts.length) throw new Error(docs.length ? "read" : "video");
        const first = docs[0] || vids[0];
        const send = async (ps) => {
          const res = await fetch(SemisSync.URL + "/functions/v1/semis-logi-learn", { method: "POST",
            headers: { "Content-Type": "application/json", "x-semis-token": SemisSync.auth.token() },
            body: JSON.stringify({ op: "sum", name: first.name, title: e._tAuto ? "" : e.title, parts: ps }) });
          try { return await res.json(); } catch (x) { return null; }
        };
        let d = await send(parts);
        const pdfs = docs.filter(it => /\.pdf$/i.test(it.name));
        if (d && !d.ok && pdfs.length && pdfRetry(d.error)) {
          const tx = {};
          for (const it of pdfs) { const t = await pdfTextPart(it).catch(() => null); if (t) tx[it.name] = t; }
          if (Object.keys(tx).length) {
            const d2 = await send(parts.map(p => (p.path && tx[p.name]) || p));
            if (d2 && (d2.ok || !pdfRetry(d2.error))) d = d2;
          }
        }
        if (!d || !d.ok || !d.data) { const er = new Error((d && d.error) || "ai"); er.detail = d && d.detail; throw er; }
        const live = view === "edit" && edit === e;
        if (live && document.body.contains(root) && $("#le-body", root)) pullForm(root);
        const put = () => {
          if (d.data.title && (!e.title || e._tAuto)) { e.title = d.data.title; e._tAuto = false; }
          if (d.data.overview && (!e.overview || e.overview === e._aiOv)) { e.overview = d.data.overview; e._aiOv = e.overview; }
          if (d.data.body) {   // AI 요약은 서식 글 · 본문 사진은 끝에 그대로 둔다
            const ps = usedPics(e).map(md().picMark).join("\n");
            e.body = d.data.body + (ps ? "\n\n" + ps : ""); e._aiBody = e.body; e.fmt = "md";
          }
          if (e._auto) e.minSec = autoMin(e);
          toast(vids.length && !docs.length ? "동영상 장면으로 정리했습니다(말소리는 반영되지 않음). 확인하고 고치세요." : "교육명 · 개요 · 교육 내용을 넣었습니다. 확인하고 고치세요.");
          if (view === "edit" && edit === e) SeMIS.renderView();
        };
        // 기다리는 동안 손으로 고친 내용은 묻고 바꾼다
        if (bodyTxt(e.body) && bodyTxt(e.body) !== bodyTxt(body0)) confirmModal("정리하는 동안 고친 교육 내용을 AI 요약으로 바꿀까요?", put); else put();
      } catch (x) {
        toast(aiErrText(x && x.name === "TypeError" ? "network" : String(x.message || x), x.detail), true);
      } finally {
        aiBusy = false;
        const b2 = $("#le-ai", root); if (b2) b2.disabled = false;
      }
    };
    const cur = bodyTxt(e.body);
    if (cur && !(auto && cur === bodyTxt(e._aiBody))) confirmModal(auto ? "새로 올린 자료로 교육 내용을 다시 정리할까요? 지금 적힌 내용이 바뀝니다." : "지금 적힌 교육 내용을 AI 요약으로 바꿀까요?", go2); else go2();
  }
  const itemOut = (i) => Object.assign({ id: i.id, type: i.type, name: i.name, size: i.size, url: i.url }, i.dur ? { dur: i.dur } : {}, arrOf(i.shots).length ? { shots: arrOf(i.shots).slice(0, 4) } : {}, i.inb ? { inb: 1 } : {});
  /* 편집 중인 내용 → 저장할 교육 정의. 본문 사진은 글에 남은 것만, 나온 순서대로 자료 맨 앞에 두고 번호를 1부터 다시 매긴다 */
  function buildOut(e) {
    const now = new Date().toISOString(), used = usedPics(e);
    const pics = used.map(n => e.pics.find(p => p.n === n));
    const text = md() ? md().mapPics(e.body, n => (used.indexOf(n) >= 0 ? used.indexOf(n) + 1 : n)) : e.body;
    const out = { id: e.id || uid("lc"), code: e.code || newCode(), state: e.state || "draft", title: e.title, kind: KINDS.indexOf(e.kind) >= 0 ? e.kind : "기타",
      overview: e.overview, host: e.host, place: e.place, start: e.start, end: e.end, body: packBody(e.fmt, text), minSec: e.minSec, ssi: !!e.ssi,
      items: pics.concat(e.items.filter(i => !i.nosh)).map(itemOut), refs: e.items.filter(i => i.nosh).map(itemOut),
      photos: arrOf(e.photos).slice(0, 4).map(i => ({ id: i.id, name: i.name, size: i.size, url: i.url })),
      targets: { groups: e.targets.groups.slice(), add: e.targets.add.slice(), except: e.targets.except.slice() },
      excuse: isObj(e.excuse) ? e.excuse : {}, dissem: e.dissem || "",
      createdAt: e.createdAt || now, createdBy: e.createdBy || who(), updatedAt: now, updatedBy: who() };
    if (e.openedBy) out.openedBy = e.openedBy;
    ["apprOff", "apprNoRev"].forEach(k => { if (e[k]) out[k] = e[k]; });   // 결재란 설정 — 고쳐 저장해도 유지
    if (e.offline) { out.offline = true; out.recBody = out.body; out.recItems = out.items; out.body = ""; out.items = []; out.minSec = 0; }
    return out;
  }
  function saveEdit(root) {
    if (picBusy) { toast("사진을 올리는 중입니다. 잠시 뒤 저장해 주세요."); return; }
    pullForm(root);
    const e = edit;
    if (!e.title) { toast("교육명을 적으세요.", true); $("#le-title", root).focus(); return; }
    if (!isISO(e.start) || !isISO(e.end) || e.start > e.end) { toast("교육 기간을 확인하세요.", true); $("#le-start", root).focus(); return; }
    if (!e.offline && !String(e.body || "").trim() && !e.items.some(i => !i.nosh)) { toast(e.items.length ? "교육 내용(요약)을 넣거나 자료 하나는 '첨부 배포'로 두세요." : "교육 내용(요약)이나 자료를 넣으세요.", true); return; }
    const out = buildOut(e);
    const i = courses().findIndex(x => x.id === out.id);
    if (i >= 0) L().courses.splice(L().courses.indexOf(courses()[i]), 1, out); else L().courses.push(out);
    SeMIS.save();
    edit = null;
    toast(out.state === "draft" ? "저장했습니다. 주소 · QR 에서 교육을 열면 학습할 수 있습니다." : "저장했습니다.");
    go("detail", out.id);
  }

  /* ═════════ 교육 실시 결과 기록부 — A4 · 엑셀(종이 양식과 같은 칸) ═════════ */
  /* 회사 로고(순찰일지 인쇄와 같은 그림, 색은 회사 CI — 관리대장 · 달력 인쇄와 같은 빨강 #df4552 · 남색 #1b3088) — 인쇄물 아래쪽에 작게 */
  const LG_A = [[0.846, 0.151], [0.613, 0.151], [0.109, 0.551], [0.372, 0.551], [0.372, 0.389], [0.65, 0.389]];
  const LG_B = [[0.861, 0.418], [0.673, 0.418], [0.673, 0.632], [0.395, 0.632], [0.126, 0.879], [0.524, 0.879]];
  /* 심벌은 자리(123, -1)를 좌표에 미리 더한다 — <g transform> 을 쓰면 Chrome 인쇄가 모든 쪽에 되풀이하는(position: fixed) 로고의 2쪽부터 심벌을 빼고 글자만 찍음 */
  const lgPts = (a) => a.map(([x, y]) => (x * 30 + 123).toFixed(1) + "," + (y * 30 - 1).toFixed(1)).join(" ");
  const LOGO_SVG = `<svg viewBox="0 0 156 30" aria-label="AIRZETA" role="img"><text x="1" y="24.5" textLength="118" lengthAdjust="spacingAndGlyphs" font-family="'Arial Black','Helvetica Neue',Arial,sans-serif" font-weight="900" font-style="italic" font-size="25" fill="#1b3088">AIRZETA</text><polygon points="${lgPts(LG_A)}" fill="#df4552"/><polygon points="${lgPts(LG_B)}" fill="#1b3088"/></svg>`;
  const yy = (iso) => (isISO(iso) ? "'" + iso.slice(2, 4) + ". " + Number(iso.slice(5, 7)) + ". " + Number(iso.slice(8, 10)) : "");
  const md2 = (iso) => (isISO(iso) ? Number(iso.slice(5, 7)) + ". " + Number(iso.slice(8, 10)) : "");
  const period = (c) => (c.start && c.end && c.start !== c.end ? yy(c.start) + " ~ " + (c.start.slice(0, 4) === c.end.slice(0, 4) ? md2(c.end) : yy(c.end)) : yy(c.start || c.end));
  function sheetData(c) {
    const g = prog(c);
    return g.groups.map(x => {
      const cnt = (arr) => ({ n: arr.length, m: arr.filter(m => m.gender === "M").length, f: arr.filter(m => m.gender === "F").length });
      const done = x.mem.filter(m => m.st === "ok"), miss = x.mem.filter(m => m.st !== "ok");
      const why = {}; miss.forEach(m => { const k = m.note || "미이수"; why[k] = (why[k] || 0) + 1; });
      const mem = x.mem.slice().sort((a, b) => (!!b.lead - !!a.lead) || a.name.localeCompare(b.name, "ko"));
      return { g: x.g, team: x.self ? (P().team || TEAM) : x.g, part: x.self ? x.g : "-", tgt: cnt(x.mem), done: cnt(done), miss: cnt(miss),
        why: Object.keys(why).map(k => k + (why[k] > 1 || Object.keys(why).length > 1 ? " " + why[k] : "")).join(", "), mem };
    });
  }
  const signOf = (m, signs) => (m.st === "ok" && m.row && signs[m.row.rid] ? signs[m.row.rid] : "");
  const P1 = 18, PN = 50;   // 쪽당 대상자 수(첫 쪽 · 다음 쪽) — 두 사람씩 한 줄
  function chunks(mem) { const out = [mem.slice(0, P1)]; for (let i = P1; i < mem.length; i += PN) out.push(mem.slice(i, i + PN)); return out; }
  const PRINT_CSS = `* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  @page { size: A4 portrait; margin: 12mm 12mm; }
  body { font-family: "Malgun Gothic", "맑은 고딕", "Apple SD Gothic Neo", sans-serif; color: #000; margin: 0; font-size: 10.5pt; }
  .pg { page-break-after: always; }
  .pg:last-child { page-break-after: auto; }
  h1 { text-align: center; font-size: 18pt; letter-spacing: .3em; margin: 0 0 6mm; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  td, th { border: 1px solid #000; padding: 1.2mm 1.6mm; text-align: center; vertical-align: middle; font-weight: 400; height: 7.4mm; word-break: keep-all; }
  th { background: #f2f2f2; }
  .gap td { border: 0; height: 2.5mm; padding: 0; }
  .ow { border-width: 1.6px; }
  .tl { text-align: left; }
  .bd { height: 84mm; vertical-align: top; text-align: left; padding: 2.5mm 3mm; overflow: hidden; font-size: 9.5pt; line-height: 1.5; }
  .bd .in { height: 78mm; overflow: hidden; display: flex; flex-direction: column; gap: 1.5mm; }
  .bd .tx { flex: 1 1 auto; min-height: 0; overflow: hidden; }
  .bd .tx .md-txt { white-space: pre-wrap; tab-size: 4; }
  .bd table { width: 100%; margin: 1.5mm 0; font-size: .95em; } .bd table th, .bd table td { height: auto; padding: .8mm 1.5mm; text-align: left; border: .4px solid #555; } .bd table th { background: #f1f1f1; }
  .bd .mdc-r { color: #c62828; } .bd .mdc-b { color: #1d4ed8; } .bd .mdc-g { color: #15803d; } .bd .mdc-o { color: #b45309; }
  .bd .md-flow { display: flex; flex-wrap: wrap; gap: 1mm 1.5mm; align-items: center; margin: 1.5mm 0; } .bd .md-flow > span { border: .4px solid #555; border-radius: 1.5mm; padding: .6mm 2mm; } .bd .md-flow i { font-style: normal; }
  .bd .mr { flex: none; display: flex; gap: 1.5mm; justify-content: center; align-items: center; }
  .bd .mr span { flex: 1 1 0; min-width: 0; display: block; text-align: center; }
  .bd .mr img { display: inline-block; max-width: 100%; object-fit: contain; border: .3px solid #999; vertical-align: top; }
  .bd .mr.vd img { width: 100%; height: auto; max-height: 30mm; }
  .bd .md-pics { display: flex; gap: 1.5mm; justify-content: center; align-items: center; margin: .8mm 0; } .bd .md-pics:first-child { margin-top: 0; }
  .bd .md-pics .bp { flex: 1 1 0; min-width: 0; display: block; text-align: center; line-height: 0; }
  .bd .md-pics img { display: inline-block; max-width: 100%; max-height: 76mm; object-fit: contain; border: .3px solid #999; }
  .lgf { position: fixed; right: 0; bottom: 0; width: 26mm; height: 5mm; } .lgf svg { display: block; width: 100%; height: 100%; }
  .bd h3 { font-size: 1.05em; margin: 2mm 0 1mm; } .bd h3:first-child { margin-top: 0; } .bd h4 { font-size: 1em; margin: 1.5mm 0 .5mm; }
  .bd .tx.tight h3 { margin: 1mm 0 .4mm; } .bd .tx.tight h4 { margin: .8mm 0 .2mm; } .bd .tx.tight p { margin: .3mm 0; } .bd .tx.tight ul, .bd .tx.tight ol { margin: .2mm 0 .4mm 4mm; } .bd .tx.tight li { margin: 0; }
  .bd .tx.tight table { margin: .6mm 0; } .bd .tx.tight table th, .bd .tx.tight table td { padding: .2mm 1mm; } .bd .tx.tight .md-flow { margin: .6mm 0; gap: .5mm 1mm; } .bd .tx.tight .md-flow > span { padding: .2mm 1.2mm; }
  .bd p { margin: .8mm 0; } .bd ul, .bd ol { margin: .5mm 0 1mm 5mm; padding: 0; } .bd li { margin: .3mm 0; }
  .sg { height: 9mm; padding: .5mm; } .sg img { max-height: 8mm; max-width: 100%; display: block; margin: 0 auto; }
  .nt { font-size: 9pt; color: #333; }
  td.mt { padding: 0; height: auto; } table.mem { border-style: hidden; } .mono { font-family: Consolas, "D2Coding", monospace; font-size: 9.5pt; }
  .cont { font-size: 9pt; color: #333; margin: 0 0 2mm; }
  td.apw { border: 0; padding: 0 0 0 4mm; height: auto; vertical-align: middle; }
  table.ap { margin-left: auto; table-layout: fixed; } table.ap.n3 { width: 69.5mm; } table.ap.n2 { width: 48.5mm; }
  .ap th, .ap td { height: auto; padding: .3mm .5mm; font-size: 9pt; } .ap th { height: 5mm; } .ap th.apk { width: 6.5mm; line-height: 1.5; }
  .ap td.aps { height: 14mm; position: relative; } .ap td.aps img { display: block; max-width: 19mm; max-height: 9.5mm; margin: 0 auto; }
  .ap .apd { position: absolute; left: 0; right: 0; bottom: .4mm; font-size: 6.5pt; color: #444; text-align: center; }`;
  /* 교육 대상자 칸(v1.78.1) — 대상자명 · 사번 · 서명 × 2, 여섯 칸 같은 너비. 위쪽 표와 칸 경계가 달라 한 칸(colspan 7) 안의 표로 그린다 */
  function memRowsHTML(list, signs) {
    let h = "";
    for (let i = 0; i < list.length; i += 2) {
      const cell = (m) => `<td>${m ? esc(m.name) : ""}</td><td class="mono">${m ? esc(m.emp || "") : ""}</td><td class="sg">${m && signOf(m, signs) ? `<img src="${esc(signOf(m, signs))}" alt="">` : m && m.st !== "ok" && m.note ? `<span class="nt">${esc(m.note)}</span>` : ""}</td>`;
      h += `<tr>${cell(list[i])}${cell(list[i + 1])}</tr>`;
    }
    return h;
  }
  const memTable = (part, signs) => `<tr><th>교육 대상자</th><td colspan="7" class="mt"><table class="mem"><colgroup>${'<col style="width:16.666%">'.repeat(6)}</colgroup>
        <tr><th>대상자명</th><th>사번</th><th>서명</th><th>대상자명</th><th>사번</th><th>서명</th></tr>${memRowsHTML(part, signs)}</table></td></tr>`;
  /* 교육 내용 칸 — 요약 글 + 사진(칸에 맞춤) + 동영상 주요 장면(나란히) */
  /* 기록부에 넣을 글 — 본문. 글이 없으면 개요, 본문 사진만 있으면 개요 + 사진 */
  function recText(c) {
    const b = String(c.body || ""), raw = md() ? md().unTxt(b) : b, ov = String(c.overview || "").trim();
    if (bodyTxt(raw) || !ov) return b;
    return ov + (raw.trim() ? "\n\n" + raw.trim() : "");
  }
  function contentHTML(c0, media) {
    const c = RC(c0), m = media || {}, pics = picsOf(c0);
    const txt = recText(c).trim();
    const pic = (n) => (pics[n - 1] ? `<span class="bp"><img src="${esc((m.pics && m.pics[n - 1]) || pics[n - 1].url)}" alt=""></span>` : "");
    const body = txt ? (md() ? md().html(txt, { pic }) : esc(txt)) : "";
    const imgs = arrOf(m.images).slice(0, 4), vids = arrOf(m.videos).filter(v => v && v.length).slice(0, 2);
    const ih = (txt ? 28 : 70) - (imgs.length ? vids.length * (txt ? 8 : 26) : 0);
    return `<div class="in">${body ? `<div class="tx">${body}</div>` : ""}
      ${imgs.length ? `<div class="mr">${imgs.map(u => `<span><img src="${esc(u)}" alt="" style="max-height:${Math.max(18, ih)}mm"></span>`).join("")}</div>` : ""}
      ${vids.map(v => `<div class="mr vd">${v.slice(0, 4).map(u => `<span><img src="${esc(u)}" alt=""></span>`).join("")}</div>`).join("")}</div>`;
  }
  function recordHTML(c, signs, media, appr) {
    const sh = sheetData(c);
    const box = c.apprOff ? "" : apprBox(c, appr);
    const cols = `<colgroup><col style="width:13%"><col style="width:17%"><col style="width:11%"><col style="width:11%"><col style="width:11%"><col style="width:12%"><col style="width:10%"><col style="width:15%"></colgroup>`;
    const body = contentHTML(c, media);
    const pages = sh.map(s => chunks(s.mem).map((part, pi, all) => {
      if (pi > 0) return `<section class="pg"><p class="cont">교육 실시 결과 기록부 — ${esc(s.part !== "-" ? s.part : s.team)} · ${esc(c.title)} (${pi + 1}/${all.length})</p><table>${cols}
        ${memTable(part, signs)}</table></section>`;
      return `<section class="pg"><h1>교육 실시 결과 기록부</h1><table>${cols}
        <tr><th>팀명</th><td colspan="2">${esc(s.team)}</td>${box ? `<td colspan="5" rowspan="2" class="apw">${box}</td>` : `<td colspan="5" style="border:0"></td>`}</tr>
        <tr><th>파트명·소속</th><td colspan="2">${esc(s.part)}</td>${box ? "" : `<td colspan="5" style="border:0"></td>`}</tr>
        <tr class="gap"><td colspan="8"></td></tr>
        <tr><th>교육명</th><td colspan="7" class="tl">${esc(c.title)}</td></tr>
        <tr><th rowspan="4">인원<br>(명)</th><th>구 분</th><th>계</th><th>남</th><th>여</th><th colspan="3">미실시 사유</th></tr>
        <tr><th>교육대상</th><td>${s.tgt.n}</td><td>${s.tgt.m}</td><td>${s.tgt.f}</td><td colspan="3"></td></tr>
        <tr><th>교육실시</th><td>${s.done.n}</td><td>${s.done.m}</td><td>${s.done.f}</td><td colspan="3"></td></tr>
        <tr><th>교육미실시</th><td>${s.miss.n}</td><td>${s.miss.m}</td><td>${s.miss.f}</td><td colspan="3">${esc(s.miss.n ? s.why : "")}</td></tr>
        <tr><th rowspan="2">교육 진행</th><th>교육 주관</th><th colspan="3">교육 장소</th><th colspan="3">교육 일시</th></tr>
        <tr><td>${esc(c.host || "")}</td><td colspan="3">${esc(c.place || "")}</td><td colspan="3">${esc(period(c))}</td></tr>
        <tr><th>교육 내용</th><td colspan="7" class="bd">${body}</td></tr>
        ${memTable(part, signs)}
      </table></section>`;
    }).join("")).join("");
    return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>교육 실시 결과 기록부 — ${esc(c.title)}</title><style>${PRINT_CSS}</style></head><body><div class="lgf">${LOGO_SVG}</div>${pages || "<p>대상이 없습니다.</p>"}</body></html>`;
  }
  async function getSigns(c) {
    if (c.state === "draft") return {};
    try { await loadStats(true); return await loadSigns(c.id, true); } /* 늘 새로 — 방금 서명한 사람이 빠지지 않게 */ catch (e) { toast("서명을 불러오지 못했습니다. 서명 없이 만듭니다.", true); return {}; }
  }
  /* 기록부에 넣을 사진 · 동영상 장면 — 서명 주소로 바꿔서. 장면이 저장돼 있지 않은 옛 동영상은 그 자리에서 뽑는다 */
  async function recordMedia(c) {
    const FA = window.SemisFileAuth, sign = async (u) => { try { return FA && FA.resolve ? (await FA.resolve(u)) || u : u; } catch (e) { return u; } };
    const out = { images: [], videos: [], pics: [] };
    for (const p of picsOf(c)) out.pics.push(await sign(p.url));
    for (const ph of arrOf(c.photos)) { if (out.images.length < 4) { try { out.images.push(await sign(ph.url)); } catch (e) { /* 그 사진만 빼고 */ } } }
    for (const it of filesOf(c)) {
      try {
        if (it.type === "image" && out.images.length < 4) out.images.push(await sign(it.url));
        else if (it.type === "video" && out.videos.length < 2) {
          let sh = [];
          if (arrOf(it.shots).length) for (const u of it.shots) sh.push(await sign(u));
          else sh = await frames(await sign(it.url), 4, true);
          if (sh.length) out.videos.push(sh);
        }
      } catch (e) { /* 그 자료만 빼고 */ }
    }
    return out;
  }
  /* '교육 내용' 칸에 글 · 표가 다 들어가게 — 글이 먼저다. 넘치면 본문 사진(76 → 40mm) → 사진 → 동영상 장면 → 본문 사진(26mm) → 글자(8pt)
     → 줄 간격 · 표 여백 → 글자(7pt) → 사진 더 작게(12mm) → 본문 사진(14mm) 순으로 줄이고, 그래도 넘치면 사진 · 장면을 빼고 글자를 6pt 까지.
     다 못 넣으면 false. 표 · 소제목 글자는 em 이라 함께 줄어든다. 자리가 남으면 교육 장면 사진을 빈자리까지 키운다(v1.149) */
  function fitRecord(doc) {
    let left = 0;
    try {
      Array.from(doc.querySelectorAll(".bd .in")).forEach(box => {
        const tx = box.querySelector(".tx");
        if (!tx) return;
        const over = () => tx.scrollHeight > tx.clientHeight + 1;
        const imgs = Array.from(box.querySelectorAll(".mr:not(.vd) img")), vd = Array.from(box.querySelectorAll(".mr.vd img"));
        const setI = (h) => imgs.forEach(im => { im.style.maxHeight = h + "mm"; });
        const bp = Array.from(tx.querySelectorAll(".bp img"));
        const setP = (h) => bp.forEach(im => { im.style.maxHeight = h + "mm"; });
        const setV = (h) => vd.forEach(im => { im.style.maxHeight = h + "mm"; im.style.width = "auto"; });
        const font = (to) => { while (over() && fs > to) { fs -= 0.5; tx.style.fontSize = fs + "pt"; tx.style.lineHeight = fs < 7 ? "1.25" : fs < 9 ? "1.35" : "1.45"; } };
        let h = 28, vh = 30, ph = 76, fs = 10;
        const pics = (to) => { while (over() && bp.length && ph > to) { ph -= 2; setP(ph); } };
        pics(40);
        while (over() && imgs.length && h > 18) { h -= 2; setI(h); }
        while (over() && vd.length && vh > 16) { vh -= 2; setV(vh); }
        pics(26);
        font(8);
        if (over()) tx.classList.add("tight");
        font(7);
        while (over() && imgs.length && h > 12) { h -= 2; setI(h); }
        while (over() && vd.length && vh > 12) { vh -= 2; setV(vh); }
        pics(14);
        font(6.5);   // 사진을 빼기 전에 글을 한 번 더 줄인다
        if (over()) Array.from(box.querySelectorAll(".mr")).reverse().forEach(r => { if (over()) r.style.display = "none"; });
        font(6);
        if (over()) { left++; return; }
        /* 남는 자리만큼 다시 키운다 — 본문 사진 먼저, 다음 교육 장면 사진 */
        const grow = (n, set, from, to) => { let g = from; while (n && g < to) { set(g + 2); if (over()) { set(g); break; } g += 2; } };
        grow(bp.length, setP, ph, 76);
        if (!vd.length) grow(imgs.length, setI, h, 70);
      });
    } catch (e) { /* 맞추지 못하면 그대로 인쇄 */ }
    return left === 0;
  }
  /* 교육 전파 현황(js/dissem.js)이 읽는 교육별 · 그룹별 이행 — 준비 중 교육은 빼고 */
  function dissemRows() {
    return courses().filter(c => c.state !== "draft").map(c => {
      const g = prog(c);
      const last = (x) => x.mem.filter(m => m.st === "ok" && m.row && m.row.at).map(m => String(m.row.at).slice(0, 10)).sort().pop() || "";
      return { id: c.id, date: c.start || "", end: c.end || "", title: c.title || "", kind: c.kind || "", offline: !!c.offline, state: c.state, loaded: g.loaded, n: g.n, ok: g.ok,
        groups: g.groups.filter(x => x.mem.some(m => m.tgt) || x.ok).map(x => ({ g: x.g, self: !!x.self, n: x.n, ok: x.ok, last: last(x) })) };
    });
  }
  let REC_WAIT = 8000;   // 그림을 기다리는 최대 시간(시험은 짧게)
  /* 기록부를 보이지 않는 틀에 그리고 글 맞춤까지 — 인쇄와 결재 요청(그대로 넣기)이 함께 쓴다 */
  async function recordFrame(c, quiet) {
    const signs = await getSigns(c);
    let appr = [];
    if (!c.apprOff && c.state !== "draft") { try { appr = await loadAppr(c.id, true); } catch (e) { appr = []; } }
    let media = null;
    if (arrOf(c.photos).length || arrOf(RC(c).items).some(i => i.type === "image" || i.type === "video")) { if (!quiet) toast("기록부를 만드는 중…"); try { media = await recordMedia(c); } catch (e) { media = null; } }
    const html = recordHTML(c, signs, media, appr);
    const fr = document.createElement("iframe");
    fr.style.cssText = "position:fixed;left:-10000px;top:0;width:186mm;height:200px;border:0;visibility:hidden";   // 인쇄 폭(A4 − 여백)으로 놓아야 글 맞춤을 잴 수 있다
    document.body.appendChild(fr);
    const doc = fr.contentWindow.document;
    doc.open(); doc.write(html); doc.close();
    const imgs = Array.from(doc.images || []).filter(i => !i.complete);
    const ready = Promise.all(imgs.map(i => new Promise(r => { i.onload = i.onerror = r; })));
    await Promise.race([ready, new Promise(r => setTimeout(r, REC_WAIT))]);
    const lost = Array.from(doc.querySelectorAll(".bd img")).some(i => i.complete && !i.naturalWidth);
    const fit = fitRecord(doc), cut = Array.from(doc.querySelectorAll(".bd .mr")).some(r => r.style.display === "none");
    return { fr, doc, lost, fit, cut };
  }
  async function printRecord(c) {
    let f;
    try { f = await recordFrame(c); } catch (e) { toast("인쇄 대화상자를 열 수 없습니다.", true); return; }
    if (f.lost) toast("사진을 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 인쇄해 주세요.", true);
    else if (!f.fit) toast("교육 내용이 길어 기록부 칸에 다 들어가지 않습니다. 내용을 줄여 주세요.", true);
    else if (f.cut) toast("교육 내용이 길어 교육 장면 사진이 기록부에서 빠졌습니다. 내용을 줄여 주세요.", true);
    setTimeout(() => { try { f.fr.contentWindow.focus(); f.fr.contentWindow.print(); } catch (e) { /* 무시 */ } }, 300);
    setTimeout(() => { try { f.fr.remove(); } catch (e) { /* 무시 */ } }, 60000);
  }
  /* 결재 요청에 넣을 기록부 — 그림 주소(서명 주소는 시간이 지나면 막힘)를 그림 자체(JPEG)로 바꿔 한 장으로.
     파트마다 같은 사진이 되풀이되므로 서버 한도(1,200만 자)에 가까우면 사진을 더 줄여 다시 */
  const SNAP_MAX = 11e6, SNAP_STEPS = [[1400, 0.82], [1000, 0.75], [700, 0.7]];
  async function imgShot(u, side, q) {
    const b = await (await fetch(u)).blob();
    const bm = await createImageBitmap(b);
    const k = Math.min(1, side / Math.max(bm.width, bm.height));
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(bm.width * k)); cv.height = Math.max(1, Math.round(bm.height * k));
    cv.getContext("2d").drawImage(bm, 0, 0, cv.width, cv.height);
    return { src: cv.toDataURL("image/jpeg", q), w: cv.width, h: cv.height };
  }
  async function recordSnapshot(c) {
    const f = await recordFrame(c, true);
    try {
      const web = Array.from(f.doc.images || []).map(im => ({ im, src: im.getAttribute("src") || "" })).filter(x => /^https?:/i.test(x.src));
      let out = "";
      for (const [side, q] of SNAP_STEPS) {
        const got = {};
        for (const x of web) {
          try { if (!got[x.src]) got[x.src] = (await imgShot(x.src, side, q)).src; x.im.setAttribute("src", got[x.src]); } catch (e) { /* 그 그림은 주소 그대로 */ }
        }
        out = "<!doctype html>" + f.doc.documentElement.outerHTML;
        if (!web.length || out.length <= SNAP_MAX) break;
      }
      return out;
    } finally { try { f.fr.remove(); } catch (e) { /* 무시 */ } }
  }
  function printQR(c, url, o) {
    const Q = window.SemisQR;
    o = o || { kicker: (c.kind || "") + " 교육", title: c.title, sub: "교육 기간 " + span(c.start, c.end),
      steps: ["휴대폰 카메라로 QR 을 비춥니다.", "이름을 넣고 사번을 확인합니다.", "교육 내용을 끝까지 보고 서명합니다."] };
    const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(o.title)}</title><style>@page { size: A4 portrait; margin: 18mm; }
      body { font-family: "Malgun Gothic", "Apple SD Gothic Neo", sans-serif; text-align: center; color: #0e1a1f; } h1 { font-size: 22pt; margin: 18mm 0 4mm; } .k { color: #b45309; font-weight: 700; font-size: 13pt; }
      .p { font-size: 13pt; color: #333; margin: 2mm 0 10mm; } .qr svg { width: 92mm; height: 92mm; } .u { font-family: monospace; font-size: 11pt; margin-top: 6mm; word-break: break-all; }
      ol { text-align: left; display: inline-block; font-size: 13pt; line-height: 1.9; margin-top: 10mm; }
      .lgf { position: fixed; left: 50%; bottom: 0; width: 34mm; height: 6.5mm; margin-left: -17mm; } .lgf svg { display: block; width: 100%; height: 100%; }</style></head><body>
      <div class="k">${esc(o.kicker)}</div><h1>${esc(o.title)}</h1><p class="p">${esc(o.sub)}</p>
      <div class="qr">${Q ? Q.svg(url, { ecc: "M", size: 340, margin: 2 }) : ""}</div><div class="u">${esc(url)}</div>
      <ol>${o.steps.map(x => `<li>${esc(x)}</li>`).join("")}</ol><div class="lgf">${LOGO_SVG}</div></body></html>`;
    const fr = document.createElement("iframe");
    fr.style.cssText = "position:fixed;right:0;bottom:0;width:2px;height:2px;border:0;visibility:hidden";
    document.body.appendChild(fr);
    const doc = fr.contentWindow.document;
    doc.open(); doc.write(html); doc.close();
    setTimeout(() => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { /* 무시 */ } }, 300);
    setTimeout(() => { try { fr.remove(); } catch (e) { /* 무시 */ } }, 60000);
  }

  /* 엑셀 — 그룹마다 시트 하나, 종이 양식 칸(B~I) 그대로 + 서명 그림 */
  const xesc = (v) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const b64u8 = (s) => { const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  const pngSize = (u8) => (u8.length > 24 && u8[1] === 0x50 ? { w: (u8[16] << 24 | u8[17] << 16 | u8[18] << 8 | u8[19]) >>> 0, h: (u8[20] << 24 | u8[21] << 16 | u8[22] << 8 | u8[23]) >>> 0 } : { w: 480, h: 200 });
  /* 셀 모양: 0 기본 · 1 제목 · 2 머리(회색 · 가운데) · 3 값(가운데) · 4 값(왼쪽) · 5 내용(왼쪽 위 · 줄바꿈) · 6 빈 칸(테두리 없음) */
  /* 엑셀 '교육 내용' 칸(C16:I36 — 약 520 × 470px) 사진 자리 — 글이 차지할 높이를 어림해 그 아래 남는 자리에 줄(본문 사진 · 교육 장면 사진)마다 나란히. 자리가 없으면 넣지 않는다 */
  const XL_COLS = [["C", 111], ["D", 85], ["E", 68], ["F", 68], ["G", 30], ["H", 81], ["I", 90]], XL_ROW = 23, XL_W = 520, XL_H = 470;
  function bookPics(text, rows) {
    const live = rows.filter(r => r.length);
    if (!live.length) return [];
    const wide = (x) => Array.from(x).reduce((n, ch) => n + (ch.charCodeAt(0) > 255 ? 2 : 1), 0);
    const used = text.trim() ? text.split("\n").reduce((n, x) => n + Math.max(1, Math.ceil(wide(x) / 72)), 0) * 18 + 8 : 6;
    const rh = Math.floor((XL_H - used) / live.length) - 6, out = [];
    if (rh < 60) return [];
    let y = used;
    live.forEach(r => {
      const cw = (XL_W - 6 * (r.length - 1)) / r.length;
      const box = r.map(p => { const k = Math.min(cw / p.w, rh / p.h, 1); return { p, w: Math.round(p.w * k), h: Math.round(p.h * k) }; });
      let x = Math.max(4, Math.round((XL_W - box.reduce((n, b) => n + b.w, 0) - 6 * (r.length - 1)) / 2));
      box.forEach(b => {
        let k = 0, dx = x;
        while (k < XL_COLS.length - 1 && dx >= XL_COLS[k][1]) { dx -= XL_COLS[k][1]; k++; }
        out.push({ col: 2 + k, row: 15 + Math.floor(y / XL_ROW), dx, dy: y % XL_ROW, w: b.w, h: b.h, jpg: true, b64: b.p.src.replace(/^data:image\/jpeg;base64,/, "") });
        x += b.w + 6;
      });
      y += Math.max.apply(null, box.map(b => b.h)) + 6;
    });
    return out;
  }
  /* 엑셀에 넣을 사진(그림 자체) — [본문 사진[], 교육 장면 사진[]] */
  async function bookMedia(c) {
    if (!picsOf(c).length && !arrOf(c.photos).length) return [];
    const m = await recordMedia(Object.assign({}, c, { items: picsOf(c), recItems: picsOf(c) })), out = [];
    for (const us of [m.pics, m.images]) {
      const r = [];
      for (const u of us) { try { r.push(await imgShot(u, 1400, 0.82)); } catch (e) { /* 그 사진만 빼고 */ } }
      out.push(r);
    }
    return out;
  }
  function recordBook(c, signs, media) {
    const sheets = sheetData(c).map(s => {
      const cells = {}, merges = [], heights = {}, imgs = [];
      const put = (ref, v, st) => { cells[ref] = { v, s: st }; };
      const box = (r1, c1, r2, c2, st) => { for (let r = r1; r <= r2; r++) for (let k = c1; k <= c2; k++) { const ref = "ABCDEFGHIJ"[k] + r; if (!cells[ref]) cells[ref] = { v: "", s: st }; } };
      const mg = (a, b) => merges.push(a + ":" + b);
      put("B4", "교육 실시 결과 기록부", 1); mg("B4", "I4"); heights[4] = 30;
      put("B6", "팀명", 2); put("C6", s.team, 3); box(6, 3, 6, 3, 3); mg("C6", "D6");
      put("B7", "파트명*소속", 2); put("C7", s.part, 3); box(7, 3, 7, 3, 3); mg("C7", "D7");
      put("B9", "교육명", 2); put("C9", c.title, 4); box(9, 3, 9, 8, 4); mg("C9", "I9");
      put("B10", "인원\n(명)", 2); box(11, 1, 13, 1, 2); mg("B10", "B13");
      ["구 분", "계", "남", "여"].forEach((v, i) => put("CDEF"[i] + "10", v, 2)); put("G10", "미실시 사유", 2); box(10, 7, 10, 8, 2); mg("G10", "I10");
      [["교육대상", s.tgt, ""], ["교육실시", s.done, ""], ["교육미실시", s.miss, s.miss.n ? s.why : ""]].forEach(([lb, x, w], i) => {
        const r = 11 + i; put("C" + r, lb, 2); put("D" + r, x.n, 3); put("E" + r, x.m, 3); put("F" + r, x.f, 3); put("G" + r, w, 3); box(r, 7, r, 8, 3); mg("G" + r, "I" + r);
      });
      put("B14", "교육 진행", 2); box(15, 1, 15, 1, 2); mg("B14", "B15");
      put("C14", "교육 주관", 2); put("D14", "교육 장소", 2); box(14, 4, 14, 5, 2); mg("D14", "F14"); put("G14", "교육 일시", 2); box(14, 7, 14, 8, 2); mg("G14", "I14");
      put("C15", c.host || "", 3); put("D15", c.place || "", 3); box(15, 4, 15, 5, 3); mg("D15", "F15"); put("G15", period(c), 3); box(15, 7, 15, 8, 3); mg("G15", "I15");
      heights[15] = 27;
      put("B16", "교육 내용", 2); box(17, 1, 36, 1, 2); mg("B16", "B36");
      const txt = md() ? md().plain(recText(RC(c))) : String(RC(c).body || "");
      bookPics(txt, arrOf(media)).forEach(p => imgs.push(p));
      put("C16", txt, 5); box(16, 2, 36, 8, 5); mg("C16", "I36");
      for (let r = 16; r <= 36; r++) heights[r] = 17.25;
      const n = Math.max(1, Math.ceil(s.mem.length / 2)), r0 = 37, rn = r0 + n;
      put("B37", "교육 대상자", 2); box(38, 1, rn, 1, 2); mg("B37", "B" + rn);
      put("C37", "대상자명", 2); put("D37", "서명", 2); box(37, 4, 37, 4, 2); mg("D37", "E37"); put("F37", "대상자명", 2); box(37, 6, 37, 6, 2); mg("F37", "G37"); put("H37", "서명", 2); box(37, 8, 37, 8, 2); mg("H37", "I37");
      for (let i = 0; i < n; i++) {
        const r = r0 + 1 + i; heights[r] = 30;
        [[s.mem[i * 2], "C", "D", "E", 3], [s.mem[i * 2 + 1], "F", "H", "I", 7]].forEach(([m, nc, sc, ec, col]) => {
          if (nc === "F") { put("F" + r, m ? m.name : "", 3); box(r, 6, r, 6, 3); mg("F" + r, "G" + r); }
          else put("C" + r, m ? m.name : "", 3);
          const sg = m ? signOf(m, signs) : "";
          put(sc + r, !sg && m && m.st !== "ok" ? m.note || "" : "", 3); box(r, sc === "D" ? 4 : 8, r, sc === "D" ? 4 : 8, 3); mg(sc + r, ec + r);
          if (sg) imgs.push({ col, row: r - 1, b64: sg.replace(/^data:image\/png;base64,/, "") });
        });
      }
      return { name: (s.part !== "-" ? s.part : s.team).replace(/[\\/?*[\]:]/g, " ").slice(0, 31), cells, merges, heights, imgs, last: rn };
    });
    return sheets;
  }
  function bookParts(sheets) {
    const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const NSM = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", NSR = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", PR = "http://schemas.openxmlformats.org/package/2006/relationships";
    const te = new TextEncoder();
    const font = (b, sz) => `<font>${b ? "<b/>" : ""}<sz val="${sz}"/><name val="맑은 고딕"/><family val="3"/></font>`;
    const bd = '<border><left style="thin"><color auto="1"/></left><right style="thin"><color auto="1"/></right><top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom><diagonal/></border>';
    const xf = (f, fill, b, al) => `<xf numFmtId="0" fontId="${f}" fillId="${fill}" borderId="${b}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment ${al}/></xf>`;
    const CC = 'horizontal="center" vertical="center" wrapText="1"';
    const xfs = [`<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>`, xf(1, 0, 0, 'horizontal="center" vertical="center"'), xf(0, 2, 1, CC), xf(0, 0, 1, CC),
      xf(0, 0, 1, 'horizontal="left" vertical="center" wrapText="1"'), xf(2, 0, 1, 'horizontal="left" vertical="top" wrapText="1"'), xf(0, 0, 0, CC)];
    const styles = X + `<styleSheet xmlns="${NSM}"><fonts count="3">${font(false, 11)}${font(true, 16)}${font(false, 10)}</fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF2F2F2"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>${bd}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    const parts = [], media = [];
    const widths = { A: 1.1, B: 12.4, C: 15.1, D: 11.4, E: 9, F: 9, G: 3.5, H: 10.8, I: 12.1, J: 1 };
    sheets.forEach((sh, si) => {
      const rowsN = Math.max(sh.last, 45);
      const byRow = {};
      Object.keys(sh.cells).forEach(ref => { const m = /^([A-J])(\d+)$/.exec(ref); (byRow[m[2]] = byRow[m[2]] || []).push([m[1], sh.cells[ref]]); });
      let data = "";
      for (let r = 1; r <= rowsN; r++) {
        const cs = (byRow[r] || []).sort((a, b) => a[0].localeCompare(b[0]));
        const ht = sh.heights[r] ? ` ht="${sh.heights[r]}" customHeight="1"` : "";
        if (!cs.length && !ht) continue;
        data += `<row r="${r}"${ht}>${cs.map(([col, o]) => {
          const ref = col + r, st = o.s ? ` s="${o.s}"` : "";
          if (typeof o.v === "number") return `<c r="${ref}"${st}><v>${o.v}</v></c>`;
          if (o.v === "" || o.v == null) return `<c r="${ref}"${st}/>`;
          return `<c r="${ref}"${st} t="inlineStr"><is><t xml:space="preserve">${xesc(o.v)}</t></is></c>`;
        }).join("")}</row>`;
      }
      const hasImg = sh.imgs.length > 0;
      parts.push({ name: `xl/worksheets/sheet${si + 1}.xml`, text: X + `<worksheet xmlns="${NSM}" xmlns:r="${NSR}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews><sheetFormatPr defaultRowHeight="16.5"/><cols>${Object.keys(widths).map((k, i) => `<col min="${i + 1}" max="${i + 1}" width="${widths[k]}" customWidth="1"/>`).join("")}</cols><sheetData>${data}</sheetData><mergeCells count="${sh.merges.length}">${sh.merges.map(m => `<mergeCell ref="${m}"/>`).join("")}</mergeCells><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/>${hasImg ? '<drawing r:id="rId1"/>' : ""}</worksheet>` });
      if (!hasImg) return;
      parts.push({ name: `xl/worksheets/_rels/sheet${si + 1}.xml.rels`, text: X + `<Relationships xmlns="${PR}"><Relationship Id="rId1" Type="${NSR}/drawing" Target="../drawings/drawing${si + 1}.xml"/></Relationships>` });
      const rels = [], anchors = [];
      sh.imgs.forEach((im, k) => {
        const u8 = b64u8(im.b64), sz = im.jpg ? im : pngSize(u8), fn = im.jpg ? `photo${si + 1}_${k + 1}.jpeg` : `sign${si + 1}_${k + 1}.png`;
        media.push({ name: "xl/media/" + fn, data: u8 });
        rels.push(`<Relationship Id="rId${k + 1}" Type="${NSR}/image" Target="../media/${fn}"/>`);
        const hpx = im.jpg ? im.h : 34, wpx = im.jpg ? im.w : Math.max(20, Math.min(140, Math.round(hpx * sz.w / Math.max(1, sz.h)))), E = 9525;
        anchors.push(`<xdr:oneCellAnchor><xdr:from><xdr:col>${im.col}</xdr:col><xdr:colOff>${E * (im.jpg ? im.dx : 6)}</xdr:colOff><xdr:row>${im.row}</xdr:row><xdr:rowOff>${E * (im.jpg ? im.dy : 3)}</xdr:rowOff></xdr:from><xdr:ext cx="${wpx * E}" cy="${hpx * E}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${k + 2}" name="${im.jpg ? "사진" : "서명"} ${k + 1}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId${k + 1}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${wpx * E}" cy="${hpx * E}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`);
      });
      parts.push({ name: `xl/drawings/drawing${si + 1}.xml`, text: X + `<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${NSR}">${anchors.join("")}</xdr:wsDr>` });
      parts.push({ name: `xl/drawings/_rels/drawing${si + 1}.xml.rels`, text: X + `<Relationships xmlns="${PR}">${rels.join("")}</Relationships>` });
    });
    const used = new Set();
    const names = sheets.map((s, i) => { let n = s.name || "시트" + (i + 1), k = 2; while (used.has(n)) n = (s.name || "시트").slice(0, 28) + " " + k++; used.add(n); return n; });
    const head = [
      { name: "[Content_Types].xml", text: X + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>${s.imgs.length ? `<Override PartName="/xl/drawings/drawing${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>` : ""}`).join("")}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>` },
      { name: "_rels/.rels", text: X + `<Relationships xmlns="${PR}"><Relationship Id="rId1" Type="${NSR}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
      { name: "xl/workbook.xml", text: X + `<workbook xmlns="${NSM}" xmlns:r="${NSR}"><bookViews><workbookView/></bookViews><sheets>${names.map((n, i) => `<sheet name="${xesc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><definedNames>${names.map((n, i) => `<definedName name="_xlnm.Print_Area" localSheetId="${i}">'${xesc(n.replace(/'/g, "''"))}'!$A$1:$J$${Math.max(sheets[i].last, 45)}</definedName>`).join("")}</definedNames></workbook>` },
      { name: "xl/_rels/workbook.xml.rels", text: X + `<Relationships xmlns="${PR}">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${NSR}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${NSR}/styles" Target="styles.xml"/></Relationships>` },
      { name: "xl/styles.xml", text: styles }
    ];
    return head.concat(parts).map(p => ({ name: p.name, data: te.encode(p.text) })).concat(media);
  }
  async function xlsxBytes(c, signs, media) {
    const Z = window.SemisHwpx;
    if (!Z || !Z.zip) throw new Error("zip");
    const sh = recordBook(c, signs, media);
    if (!sh.length) throw new Error("empty");
    return Z.zip(bookParts(sh));
  }
  async function exportXlsx(c) {
    try {
      const signs = await getSigns(c);
      const u8 = await xlsxBytes(c, signs, await bookMedia(c));
      const blob = new Blob([u8], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href = url; a.download = "교육실시결과기록부_" + String(c.title || "교육").replace(/[\\/:*?"<>|]/g, " ").slice(0, 40) + ".xlsx"; a.rel = "noopener";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) { toast(String(e.message) === "empty" ? "대상이 없습니다." : "엑셀을 만들지 못했습니다.", true); }
  }

  /* ═════════ 일정관리 · 대시보드 · 검색 ═════════ */
  function calItems(from, to, today) {
    const t = today || todayISO();
    return courses().filter(c => c.state !== "draft" && isISO(c.start) && isISO(c.end) && c.start <= to && c.end >= from).map(c => {
      const g = S.rows ? prog(c) : null;
      return { ik: "ln:" + c.id, start: c.start, end: c.end, title: "[교육] " + c.title, color: "green",
        done: c.state === "closed" || c.end < t || !!(g && g.n && g.ok === g.n), late: false,
        sub: [TITLE, span(c.start, c.end), g ? "완료 " + g.ok + "/" + g.n : ""].filter(Boolean).join(" · "),
        go: [{ lb: TITLE, ico: "notes", run: () => go("detail", c.id) }] };
    });
  }
  function liveList(t) {
    t = t || todayISO();
    return courses().filter(c => statusOf(c, t).k === "live").sort((a, b) => String(a.end).localeCompare(String(b.end)));
  }
  function todayData(t) {
    const ls = liveList(t);
    if (!ls.length) return null;
    const gs = S.rows ? ls.map(prog) : null;
    const n = gs ? gs.reduce((s, g) => s + g.n, 0) : 0, ok = gs ? gs.reduce((s, g) => s + g.ok, 0) : 0;
    return { n: ls.length, first: ls[0], pct: gs && n ? Math.round(ok / n * 100) : null, near: ls.filter(c => dayDiff(t || todayISO(), c.end) <= 3).length };
  }
  function todaySub(d) { return esc(d.first.title) + (d.n > 1 ? " 외 " + (d.n - 1) + "건" : "") + " · 마감 " + esc(dot(d.first.end).slice(5)) + (d.near ? " · <em>3일 안 마감 " + d.near + "</em>" : ""); }
  function mountToday() {
    const el = document.getElementById("td-ln");
    if (!el) return;
    loadStats().then(() => {
      const d = todayData(), v = el.querySelector(".td-v");
      if (d && v) v.innerHTML = `<b class="mono">${d.pct == null ? "-" : d.pct + "%"}</b>`;
    });
  }
  function dashPane(t) {
    const ls = liveList(t);
    const near = courses().filter(c => statusOf(c, t).k === "soon").slice(0, 2);
    if (!ls.length && !near.length) return `<p class="ie-ok">${icon("check", 16)}<span>진행 중인 교육 전파가 없습니다.</span></p>`;
    const row = (c) => {
      const g = S.rows ? prog(c) : null, d = isISO(c.end) ? dayDiff(t, c.end) : null, s = statusOf(c, t);
      return `<button type="button" class="ln-dash-r" data-ln-open="${esc(c.id)}"><span class="ln-dash-t"><b>${esc(c.title)}</b><small>${esc(s.k === "soon" ? "시작 " + dot(c.start).slice(5) : span(c.start, c.end))}${s.k === "live" && d != null ? " · " + (d ? "D-" + d : "오늘 마감") : ""}</small></span>
        <span class="ln-done">${g ? pgBar(g.pct) + `<b class="mono">${g.ok}/${g.n}</b><span class="mono ln-dim">${g.pct}%</span>` : `<span class="ln-dim">${s.k === "soon" ? "예정" : "…"}</span>`}</span></button>`;
    };
    return `<div class="ln-dash">${ls.slice(0, 5).map(row).join("")}${near.map(row).join("")}</div>`;
  }
  function wireDash(root, rerender) {
    $$("[data-ln-open]", root).forEach(b => b.onclick = () => go("detail", b.dataset.lnOpen));
    if (!S.rows || Date.now() - S.at > 60000) loadStats().then(ch => { if (ch && typeof rerender === "function") rerender(); });
  }
  function remote() {
    S.at = 0;
    delete S.signs[sel];
    if (sel && S.appr[sel] && view === "detail") loadAppr(sel, true).then(() => { if (view === "detail" && routeIs()) SeMIS.renderView(); }, () => { /* 다음에 */ });
    loadStats(true).then(ch => {
      const r = location.hash.replace(/^#\//, "") || "dashboard";
      if (!ch) return;
      if ((r === MOD && view !== "edit") || r === "aud-dash") SeMIS.renderView();
      else if (r === "dashboard") mountToday();
    });
  }

  function render(root) {
    if (view === "detail") return detailView(root);
    if (view === "edit") return editView(root);
    view = "list";
    return listView(root);
  }

  SeMIS.registerModule(MOD, {
    title: TITLE,
    navBadge() { const d = todayData(); return d && d.near ? d.near : ""; },
    render
  });
  if (window.SemisSearch) SemisSearch.register({
    id: MOD, group: TITLE, ico: "notes", module: MOD,
    items: () => courses().map(c => ({ title: c.title, sub: [c.kind ? c.kind + " 교육" : "", span(c.start, c.end), statusOf(c).label].filter(Boolean).join(" · "),
      text: [c.title, c.kind, c.overview], route: MOD, pick: () => { view = "detail"; sel = c.id; } }))
  });

  window.SemisLearn = {
    TITLE, SELF, KINDS, groupOf, groups, isTarget, isOwner, prog, statusOf, loadStats, loadSigns, calItems, todayData, todaySub, mountToday, dashPane, wireDash, remote,
    RC, picsOf, buildOut, bookPics, dissemRows, fitRecord, recordHTML, contentHTML, apprBox, apprUrl, recordSnapshot, loadAppr, recordMedia, frames, LOGO_SVG, recordBook, bookParts, xlsxBytes, sheetData, learnUrl, newCode, autoMin, period,
    open(id) { go("detail", id); }, openEdit, addDraft, go,
    setToday(t) { fixedToday = isISO(t) ? t : ""; },
    setState(o) { o = o || {}; if (o.view) view = o.view; if (o.sel !== undefined) sel = o.sel; if (o.filt) filt = o.filt; if (o.q !== undefined) q = o.q; if (o.dfilt) dfilt = o.dfilt; if (o.dtab) dtab = o.dtab; if (o.dgrp !== undefined) dgrp = o.dgrp; if (o.reset) { view = "list"; sel = ""; filt = "all"; q = ""; dq = ""; dfilt = "all"; dgrp = ""; dtab = "mem"; edit = null; } },
    _recWait(ms) { REC_WAIT = ms; }, _S: S, _setRows(rows) { S.rows = rows; S.at = rows ? Date.now() : 0; }, _setSigns(cid, m) { S.signs[cid] = m; }, _edit: () => edit, _vmemo: vmemo
  };
})();
