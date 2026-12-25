/* 협력사 · 보안요원 — 위탁업체(보안검색 · 항공경비) 요원 현황 · 교육 이력 · 근무 배치와 업체 증빙.
   요원 자료의 원본은 CARES 다(2026-12-25 Mark 결정: 프로에스콤이 CARES 에 입력, H:drive 는 열람만). 여기에는 요원 추가 · 수정 · 삭제가 없다.
     요원 현황 · 교육 이력 = CARES 함수 staffFeed(SemisCares.staff()), 근무 배치 = dutyFeed(화면 조각은 js/screening.js) — 이 파일은 직접 부르지 않는다.
     받은 명부는 메모리에만. 못 읽으면 '연결 안 됨'만 보이고 업체 · 점검은 그대로 쓴다.
   SeMIS.data.partners 에서 쓰는 것은 vendors[](업체)뿐 — staff · moves · trainees 는 이관 전 자료라 읽지 않는다(지우지도 않는다). */
"use strict";

(() => {
  const { $, $$, esc, toast, openModal, closeModal, confirmModal, ui, icon } = SeMIS;
  const MOD = "partners";
  const TITLE = "협력사 · 보안요원";
  const KEY = "partners";
  const D = () => SeMIS.data;
  const P = () => { const v = D()[KEY]; return v && typeof v === "object" && !Array.isArray(v) ? v : {}; };
  const arr = (k) => (Array.isArray(P()[k]) ? P()[k] : []);
  const K = () => window.SemisCares;
  const feed = () => (K() && K().staff ? K().staff() : { data: null, err: "연동 모듈 없음", code: "http", loading: false, at: 0 });
  const roster = () => feed().data;
  const staff = () => (roster() ? roster().list : []);
  const vendors = () => arr("vendors");
  const isISO = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
  const dot = (s) => (isISO(s) ? s.slice(2).replace(/-/g, ".") : String(s || ""));
  const norm = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  const uid = (p) => (p || "ps") + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const routeNow = () => String(location.hash || "").replace(/^#\/?/, "").split(/[?/]/)[0];
  let fixedToday = "";
  const todayISO = () => fixedToday || (() => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); })();
  const addDays = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const dayDiff = (a, b) => Math.round((new Date(b + "T00:00:00Z") - new Date(a + "T00:00:00Z")) / 864e5);
  const shiftY = (iso, n) => { const [y, m, d] = iso.split("-").map(Number); const t = new Date(Date.UTC(y + n, m - 1, d)); if (t.getUTCMonth() !== m - 1) t.setUTCDate(0); return t.toISOString().slice(0, 10); };
  const KR_WIN = 30, SOON = 60, SUSP_M = 6;

  const CARES_TEXT = "CARES 보안요원 명부에서 확인";

  const JOBS = { screen: "보안검색", guard: "항공경비" };
  const POS_ORDER = { "팀장": 0, "반장": 0, "조장": 1, "대원": 2 };
  const UNITS = ["A반", "B반", "C반"];
  const TEAMS = ["A조", "B조", "C조", "일근"];
  const TAB_IDS = ["staff", "edu", "duty", "vendor"];

  if (window.SemisDocs) SemisDocs.define(MOD, [
    { id: "license", label: "인허가 · 지정" }, { id: "roster", label: "요원 현황 제출자료", short: "요원 현황" }, { id: "inspect", label: "정기 · 불시 점검" },
    { id: "edu", label: "교육 확인" }, { id: "tsa", label: "TSA 교육 확인", short: "TSA 교육" }, { id: "drug", label: "향정신성 물질 교육", short: "향정신성 교육" },
    { id: "sems", label: "보안관리체계 (SeMS)", short: "SeMS" }, { id: "misc", label: "기타" }
  ], { tab: "vendor" });

  /* 정기교육 만료 — 교육훈련지침 제13조: 1년 되는 날 전후 30일 안 이수면 기존 기한에서 1년 연장, 아니면 이수일부터 1년.
     시작점 = 인증평가(검색요원) 또는 초기교육(감독자). 이수 기간 경과 후 SUSP_M 개월까지 자격 정지, 그 뒤는 회복 기한 경과.
     항공경비요원(감독자 제외)은 지침 제21조②에 따라 특수경비원 직무교육으로 갈음 */
  const regDates = (s) => Object.keys(s.regs || {}).map(y => s.regs[y]).filter(isISO).sort();
  const baseDate = (s) => (s.cert && isISO(s.cert.end) ? s.cert.end : s.init && isISO(s.init.end) ? s.init.end : "");
  const exempt = (s) => s.job === "guard" && !s.sup && !regDates(s).length;
  function chainExp(s) {
    let exp = "";
    const pts = [baseDate(s)].concat(regDates(s)).filter(isISO).sort();
    pts.forEach(d => {
      if (exp && Math.abs(dayDiff(addDays(exp, 1), d)) <= KR_WIN) exp = addDays(shiftY(addDays(exp, 1), 1), -1);
      else exp = addDays(shiftY(d, 1), -1);
    });
    return exp;
  }
  const ST = {
    ok: ["유효", "green", 0], soon: ["임박", "amber", 1], win: ["이수 기간", "amber", 2], grace: ["유예", "amber", 2],
    susp: ["자격 정지", "red", 3], lapsed: ["회복 기한 경과", "red", 3], none: ["기록 없음", "red", 3], exempt: ["직무교육 갈음", "blue", 0]
  };
  function status(s, t) {
    t = t || todayISO();
    if (exempt(s)) return { st: "exempt", exp: "" };
    const exp = chainExp(s);
    if (!exp) return { st: "none", exp: "" };
    const anniv = addDays(exp, 1), winS = addDays(anniv, -KR_WIN), winE = addDays(anniv, KR_WIN);
    if (t < winS) return { st: dayDiff(t, exp) <= SOON ? "soon" : "ok", exp, winS, winE };
    if (t <= exp) return { st: "win", exp, winS, winE };
    if (t <= winE) return { st: "grace", exp, winS, winE };
    const [y, m, d] = addDays(winE, 1).split("-").map(Number);
    const rec = new Date(Date.UTC(y, m - 1 + SUSP_M, d)); rec.setUTCDate(rec.getUTCDate() - 1);
    return { st: t <= rec.toISOString().slice(0, 10) ? "susp" : "lapsed", exp, winS, winE };
  }
  const needAct = (s) => ST[status(s).st][2] >= 2;
  const stChip = (s) => { const x = status(s); return ui.chip(ST[x.st][0], ST[x.st][1]); };
  const supMark = (s) => (s.sup === "sup" ? '<span class="pn-sup" title="감독자">★</span>' : s.sup === "plan" ? '<span class="pn-sup is-plan" title="감독자 예정">☆</span>' : "");
  const roleOf = (s) => s.sup === "sup" ? (s.job === "screen" ? "보안검색감독자" : "항공경비감독자") : (s.job === "screen" ? "보안검색요원" : "항공경비요원");

  function stats() {
    const ss = staff();
    const g = ss.filter(s => s.job === "guard"), sc = ss.filter(s => s.job === "screen");
    const act = ss.filter(needAct);
    const qual = sc.filter(s => ["ok", "soon", "win", "grace"].indexOf(status(s).st) >= 0);
    return { all: ss.length, guard: g.length, screen: sc.length, sup: ss.filter(s => s.sup === "sup").length,
      plan: ss.filter(s => s.sup === "plan").length, act: act.length, qual: qual.length, chk: ss.filter(s => s.chk).length };
  }

  let tab = "staff", q = "", jobF = "", onlyAct = false;
  const TABS = [["staff", "요원 현황"], ["edu", "교육 이력"], ["duty", "근무 배치"], ["vendor", "업체 · 점검"]];
  const hay = (a) => a.map(v => String(v || "")).join(" ").toLowerCase();
  const match = (s) => !q || hay([s.name, s.unit, s.team, s.pos, JOBS[s.job], roleOf(s), s.note]).indexOf(q.toLowerCase()) >= 0;
  const segHTML = (name, items, cur) => `<div class="seg" role="group" aria-label="${esc(name)}">${items.map(([v, lb]) =>
    `<button type="button" class="seg-btn" data-pseg="${esc(name)}" data-v="${esc(v)}" aria-pressed="${String(v) === String(cur)}">${esc(lb)}</button>`).join("")}</div>`;
  const sortStaff = (a, b) => (POS_ORDER[a.pos] ?? 3) - (POS_ORDER[b.pos] ?? 3) || (a.no || 999) - (b.no || 999) || String(a.name).localeCompare(String(b.name), "ko");
  /* 명부 순서 — CARES 와 같게: 보안검색 먼저, 소속 순(조 없는 팀 전체 · A~C조 · 일근 / A~C반), 직책 · 번호 · 이름 */
  const groupOf = (s) => (s.job === "screen" ? (s.team || s.pos || "검색") : s.unit);
  const grpRank = (s) => (s.job === "screen" ? (s.team ? TEAMS.indexOf(s.team) + 1 || 90 : 0) : UNITS.indexOf(s.unit) + 1 || 90);
  const sortRoster = (a, b) => (a.job === b.job ? 0 : a.job === "screen" ? -1 : 1) || grpRank(a) - grpRank(b) || groupOf(a).localeCompare(groupOf(b), "ko") || sortStaff(a, b);

  function personChip(s) {
    const st = status(s);
    const dotCls = st.st === "exempt" ? "" : ` is-${ST[st.st][1]}`;
    return `<button type="button" class="pn-p${s.chk ? " is-chk" : ""}" data-ps="${esc(s.id)}">
      ${s.pos && s.pos !== "대원" ? `<span class="pn-pos">${esc(s.pos)}</span>` : ""}<span class="pn-n">${esc(s.name)}</span>${supMark(s)}
      ${st.st === "exempt" ? "" : `<i class="pn-dot${dotCls}" title="정기교육 ${esc(ST[st.st][0])}"></i>`}</button>`;
  }
  function boardCol(title, list, sub) {
    return `<section class="pn-col"${ui.mf("pt:" + title, !!q)}>
      <header class="pn-ch mf-h"><h4>${esc(title)}</h4><span class="mono">${list.length}</span>${sub ? `<small>${esc(sub)}</small>` : ""}</header>
      <div class="pn-ps">${list.length ? list.map(personChip).join("") : '<span class="cell-sub">없음</span>'}</div></section>`;
  }
  function staffHTML() {
    const ss = staff().filter(match);
    const g = (u) => ss.filter(s => s.job === "guard" && s.unit === u).sort(sortStaff);
    const sc = ss.filter(s => s.job === "screen").sort(sortStaff);
    const lead = sc.filter(s => !s.team);
    const otherG = ss.filter(s => s.job === "guard" && UNITS.indexOf(s.unit) < 0).sort(sortStaff);
    const otherS = sc.filter(s => s.team && TEAMS.indexOf(s.team) < 0);
    const pv = roster() || {}, moves = pv.moves || [], tr = pv.trainees || {};
    const movesHTML = moves.filter(m => m.out.concat(m.inn, m.join, m.quit).length).map(m =>
      `<div class="pn-mv"><b>${esc(m.unit)}</b>${[["전입", m.inn], ["전출", m.out], ["입사", m.join], ["퇴사", m.quit]].filter(x => (x[1] || []).length)
        .map(([k, v]) => `<span><small>${k}</small>${esc(v.join(", "))}</span>`).join("")}</div>`).join("");
    const trList = [["항공경비", tr.guard], ["보안검색", tr.screen]].filter(x => (x[1] || []).length);
    return `<div class="toolbar">${ui.search("pn-q", "이름 · 반 · 직책 검색", q)}
        <span class="pn-legend m-hide"><span><span class="pn-sup">★</span>감독자</span><span><span class="pn-sup is-plan">☆</span>감독자 예정</span><span><i class="pn-dot is-green"></i>정기교육 유효</span><span><i class="pn-dot is-amber"></i>임박 · 이수 기간</span><span><i class="pn-dot is-red"></i>조치 필요</span></span></div>
      <div id="pn-board">
        <div class="pn-band"><h3>항공경비 <span class="mono">${staff().filter(s => s.job === "guard").length}</span></h3></div>
        <div class="pn-board">${UNITS.map(u => boardCol(u, g(u))).join("")}${otherG.length ? boardCol("기타", otherG) : ""}</div>
        <div class="pn-band"><h3>보안검색 <span class="mono">${staff().filter(s => s.job === "screen").length}</span></h3>${lead.length ? `<span class="pn-lead">${lead.map(personChip).join("")}</span>` : ""}</div>
        <div class="pn-board">${TEAMS.map(tm => boardCol(tm, sc.filter(s => s.team === tm))).join("")}${otherS.length ? boardCol("기타", otherS) : ""}</div>
      </div>
      ${movesHTML || trList.length ? `<div class="pn-foot">${movesHTML ? `<div><h4>변동 사항</h4>${movesHTML}</div>` : ""}${trList.length ? `<div><h4>교육 중</h4>${trList.map(([k, v]) => `<div class="pn-mv"><b>${k}</b><span>${esc(v.join(", "))}</span></div>`).join("")}</div>` : ""}</div>` : ""}`;
  }

  const years = () => Array.from(new Set([].concat(...staff().map(s => Object.keys(s.regs || {}))))).filter(y => /^\d{4}$/.test(y)).sort().slice(-3);
  const spanTxt = (x) => (x && (x.text || "") && x.text !== "-" ? (isISO(x.end) && x.start !== x.end ? dot(x.start) + "~" + dot(x.end).slice(3) : dot(x.end || x.start) || x.text) : "-");
  function eduRows() {
    return staff().filter(s => (!jobF || s.job === jobF) && match(s) && (!onlyAct || needAct(s))).sort(sortRoster);
  }
  function eduHTML() {
    const ys = years();
    const rows = eduRows();
    const t = stats();
    return `<div class="toolbar">${ui.search("pn-q", "이름 · 반 검색", q)}
        ${segHTML("job", [["", "전체"], ["screen", "보안검색"], ["guard", "항공경비"]], jobF)}
        <button type="button" class="pb-chk" id="pn-act" aria-pressed="${onlyAct}">${icon("alert", 14)}<span>조치 필요만</span>${t.act ? `<b class="mono">${t.act}</b>` : ""}</button></div>
      <div id="pn-edu">${rows.length ? `<div class="table-wrap"><table class="tbl pn-tbl">
        <thead><tr><th>구분</th><th>성명</th><th>소속</th><th>초기교육</th><th>직무교육(OJT)</th><th>인증평가</th>${ys.map(y => `<th>정기 ${esc(y)}</th>`).join("")}<th>다음 기한</th><th>상태</th></tr></thead>
        <tbody>${rows.map(s => { const x = status(s); return `<tr data-ps="${esc(s.id)}" class="is-click">
          <td>${esc(roleOf(s))}</td>
          <td data-role="title"><b>${esc(s.name)}</b>${supMark(s)}${s.chk ? ` ${ui.chip("확인 필요", "amber")}` : ""}</td>
          <td>${esc(groupOf(s))}</td>
          <td class="mono">${esc(spanTxt(s.init))}</td><td class="mono">${esc(spanTxt(s.ojt))}</td><td class="mono">${esc(spanTxt(s.cert))}</td>
          ${ys.map(y => `<td class="mono">${esc(dot((s.regs || {})[y]) || "-")}</td>`).join("")}
          <td class="mono">${x.st === "exempt" ? '<span class="cell-sub">-</span>' : esc(dot(x.exp) || "-")}</td>
          <td>${stChip(s)}</td></tr>`; }).join("")}</tbody></table></div>
        <p class="pn-note">정기교육 기한 = 직전 교육 다음 해 같은 날 전날(국가민간항공보안 교육훈련지침 제13조, 전후 30일 이수 기간). 항공경비요원은 지침 제21조②에 따라 특수경비원 직무교육으로 갈음.</p>`
        : ui.empty(q || onlyAct || jobF ? "조건에 맞는 요원이 없습니다." : "등록된 요원이 없습니다.")}</div>`;
  }

  function vendorHTML(canW) {
    const vs = vendors();
    const inspDocs = window.SemisDocs ? SemisDocs.list(MOD, "inspect") : [];
    const lastInsp = inspDocs[0];
    return `<div class="pn-vendors">${vs.length ? vs.map(v => `<article class="pn-v" data-pv="${esc(v.id)}">
        <div class="pn-vh"><h4>${esc(v.name)}</h4>${v.kind ? ui.chip(v.kind, "blue") : ""}${canW ? `<button type="button" class="mt-btn m-ed" data-pv-edit="${esc(v.id)}" aria-label="업체 정보 수정">${icon("notes", 15)}</button>` : ""}</div>
        ${v.svc ? `<p class="pn-vs">${esc(v.svc)}</p>` : ""}
        <dl class="pn-vd">${[["지정 · 인가", v.lic], ["계약", v.contract], ["담당", v.contact], ["비고", v.note]].filter(x => x[1]).map(([k, x]) => `<div><dt>${k}</dt><dd>${esc(x)}</dd></div>`).join("")}</dl>
        ${v.id === "proscom" || vs.length === 1 ? `<div class="pn-vk">${roster() ? `<span>요원 <b class="mono">${staff().length}</b></span>` : ""}<span>최근 점검 <b class="mono">${lastInsp ? esc(dot(lastInsp.date)) : "-"}</b></span></div>` : ""}
      </article>`).join("") : ui.empty("등록된 업체가 없습니다.")}
      ${canW ? `<button type="button" class="link-btn pn-vadd m-ed" id="pn-vadd">${icon("plus", 14)}<span>업체 추가</span></button>` : ""}</div>
      ${window.SemisDocs ? SemisDocs.card(MOD, { title: "업체 증빙 문서" }) : ""}`;
  }

  function personView(id) {
    const s = staff().find(x => x.id === id);
    if (!s) return;
    const x = status(s);
    const ys = Object.keys(s.regs || {}).sort();
    openModal(`<h3>${esc(s.name)} ${supMark(s)} <small class="au-mh">${esc(roleOf(s))}</small></h3>
      <dl class="pn-dl">
        <div><dt>소속</dt><dd>${esc([JOBS[s.job], s.job === "screen" ? s.team : s.unit, s.pos].filter(Boolean).join(" · "))}</dd></div>
        <div><dt>초기교육</dt><dd class="mono">${esc((s.init && s.init.text) || "-")}</dd></div>
        <div><dt>직무교육(OJT)</dt><dd class="mono">${esc((s.ojt && s.ojt.text) || "-")}</dd></div>
        <div><dt>인증평가</dt><dd class="mono">${esc((s.cert && s.cert.text) || "-")}</dd></div>
        <div><dt>정기교육</dt><dd class="mono">${ys.length ? ys.map(y => esc(dot(s.regs[y]))).join(" · ") : "-"}</dd></div>
        <div><dt>다음 기한</dt><dd>${x.st === "exempt" ? "특수경비원 직무교육으로 갈음" : `<span class="mono">${esc(dot(x.exp) || "-")}</span>`} ${stChip(s)}</dd></div>
        ${x.winS ? `<div><dt>이수 기간</dt><dd class="mono">${esc(dot(x.winS))} ~ ${esc(dot(x.winE))}</dd></div>` : ""}
        ${s.note ? `<div><dt>비고</dt><dd>${esc(s.note)}</dd></div>` : ""}
        ${s.chk ? `<div><dt>확인 필요</dt><dd>${esc(s.chk)}</dd></div>` : ""}
      </dl>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="cancel">닫기</button></div>`);
    $("#modal-box [data-act=cancel]").onclick = closeModal;
  }
  function vendorForm(id) {
    if (!SeMIS.canEdit()) return;
    const v0 = id ? vendors().find(x => x && x.id === id) : null;
    const v = Object.assign({ name: "", kind: "", svc: "", lic: "", contract: "", contact: "", note: "" }, v0 || {});
    const f = (k, lb, ph) => `<div class="form-row"><label for="pv-${k}">${lb}</label><input id="pv-${k}" value="${esc(v[k])}" maxlength="160" autocomplete="off"${ph ? ` placeholder="${esc(ph)}"` : ""}></div>`;
    openModal(`<h3>${v0 ? "업체 정보" : "업체 추가"}</h3>
      <div class="form-grid">${f("name", "업체명")}${f("kind", "구분", "보안검색 · 경비 / 장비 유지보수 / 조업사")}</div>
      ${f("svc", "업무")}${f("lic", "지정 · 인가")}${f("contract", "계약")}${f("contact", "담당")}${f("note", "비고")}
      <div class="modal-actions">${v0 ? '<button type="button" class="link-btn danger" data-act="del">삭제</button><span class="spacer" style="flex:1"></span>' : ""}
        <button type="button" class="btn btn-ghost" data-act="cancel">취소</button><button type="button" class="btn btn-primary" data-act="ok">저장</button></div>`, { wide: true });
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    const del = $("#modal-box [data-act=del]");
    if (del) del.onclick = () => confirmModal(v0.name + " 업체를 삭제할까요?", () => { P().vendors = vendors().filter(x => x !== v0); SeMIS.save(); paint(); });
    $("#modal-box [data-act=ok]").onclick = () => {
      const rec = {};
      ["name", "kind", "svc", "lic", "contract", "contact", "note"].forEach(k => { rec[k] = norm($("#pv-" + k).value); });
      if (!rec.name) { toast("업체명을 입력하세요.", true); return; }
      const pv = P();
      if (!Array.isArray(pv.vendors)) pv.vendors = [];
      if (v0) Object.assign(v0, rec); else pv.vendors.push(Object.assign({ id: uid("vd") }, rec));
      D()[KEY] = pv;
      SeMIS.save(); closeModal(); toast("저장했습니다."); paint();
    };
  }

  /* 명부를 아직 못 받았을 때 */
  function waitHTML() {
    const f = feed();
    if (f.code === "role" || f.code === "login") return `<section class="card">${ui.empty(f.code === "role" ? "이 계정은 보안요원 명부를 볼 수 없습니다." : "로그인 후 볼 수 있습니다.")}</section>`;
    if (f.err && !f.loading) return `<section class="card"><p class="dy-msg">CARES 연결 안 됨 · ${esc(f.err)}<button type="button" class="link-btn" data-pn-retry>다시 시도</button></p></section>`;
    return `<section class="card"><div class="scr-wait dy-wait" role="status"><span class="cfe-spin" aria-hidden="true"></span>CARES에서 보안요원 명부를 불러오는 중입니다.</div></section>`;
  }
  const dutyOn = () => !!(window.SemisScreen && SemisScreen.boardHTML);
  function bodyHTML(canW) {
    if (tab === "vendor") return vendorHTML(canW);
    if (tab === "duty") return dutyOn() ? SemisScreen.boardHTML() : "";
    if (!roster()) return waitHTML();
    return `<section class="card">${tab === "edu" ? eduHTML() : staffHTML()}</section>`;
  }
  function wire(box) {
    const rt = $("[data-pn-retry]", box);
    if (rt) rt.onclick = () => { load(true); paint(); };
    $$("[data-ps]", box).forEach(el => el.onclick = () => personView(el.dataset.ps));
    $$("[data-pv-edit]", box).forEach(el => el.onclick = () => vendorForm(el.dataset.pvEdit));
    const va = $("#pn-vadd", box); if (va) va.onclick = () => vendorForm("");
    $$("[data-pseg]", box).forEach(b => b.onclick = () => { if (b.dataset.pseg === "job") jobF = b.dataset.v; paint(); });
    const ac = $("#pn-act", box); if (ac) ac.onclick = () => { onlyAct = !onlyAct; paint(); };
    const qi = $("#pn-q", box);
    if (qi) qi.oninput = () => {
      const v = ui.searchValue(qi.value);
      if (v === q) return;
      q = v;
      const host = qi.closest(".card");
      if (host) { ui.repaintKeep(host, tab === "edu" ? eduHTML() : staffHTML(), qi); wire(host); }
    };
    if (window.SemisDocs) SemisDocs.wire(box, paint);
  }
  function paint() {
    if (routeNow() !== MOD) return;
    const box = document.getElementById("pn-body");
    if (!box) { SeMIS.renderView(); return; }
    box.innerHTML = bodyHTML(SeMIS.canEdit());
    wire(box);
    if (SeMIS.renderNav) try { SeMIS.renderNav(); } catch (e) { /* 배지만 영향 */ }
    if (SeMIS.tidyView) try { SeMIS.tidyView(); } catch (e) { /* 정돈만 영향 */ }
  }
  /* CARES 명부 읽기 — 새로 받은 것이 있으면 화면을 다시 그린다(검색 입력 중이면 입력칸은 그대로) */
  function load(force) {
    if (!K() || !K().staff) return Promise.resolve();
    const at = feed().at;
    return K().load({ parts: ["staff"], force: !!force }).then(() => {
      if (feed().at === at || routeNow() !== MOD) return;
      const qi = document.activeElement && document.activeElement.id === "pn-q" ? document.activeElement : null;
      const host = qi && qi.closest(".card");
      const ae = document.activeElement, box = document.getElementById("pn-body");
      if (!qi && ae && box && box.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return;   // 문서 검색 등 입력 중
      if (host && roster()) { ui.repaintKeep(host, tab === "edu" ? eduHTML() : staffHTML(), qi); wire(host); return; }
      SeMIS.renderView();
    });
  }
  function metaText() {
    const r = roster(), f = feed();
    if (!r) return "CARES";
    const up = r.updatedAt ? K().mdk(K().dayKey(r.updatedAt)) + " " + K().hm(r.updatedAt) + " 수정" : "";
    return ["CARES", r.asOf ? "기준 " + dot(r.asOf) : "", up, f.err ? "갱신 실패" : ""].filter(Boolean).join(" · ");
  }
  function render(root) {
    const canW = SeMIS.canEdit();
    const t = stats();
    const people = tab === "staff" || tab === "edu";
    const act = tab === "vendor"
      ? (canW ? `<button type="button" class="btn btn-primary btn-sm" id="pn-dadd">${icon("plus", 16)}<span>점검 · 증빙 추가</span></button>` : "")
      : (people && K() ? `<a class="btn btn-ghost btn-sm" href="${esc(K().STAFF_URL)}" target="_blank" rel="noopener">${icon("external", 16)}<span>CARES 보안요원</span></a>` : "")
        + `<button type="button" class="btn btn-ghost btn-sm ph-rare" id="pn-refresh" title="CARES 자료 새로고침">${icon("refresh", 16)}<span>새로고침</span></button>`;
    root.innerHTML = ui.head({ title: TITLE, meta: people ? metaText() : tab === "duty" ? "CARES" : "", actions: act })
      + (people && roster() ? ui.stats([
        { label: "보안요원", value: t.all, sub: "검색 " + t.screen + " · 경비 " + t.guard },
        { label: "감독자", value: t.sup, sub: t.plan ? "예정 " + t.plan : "" },
        { label: "검색요원 자격 유효", value: t.screen ? t.qual + "/" + t.screen : "-", tone: t.screen && t.qual < t.screen ? "warn" : "" },
        { label: "정기교육 조치 필요", value: t.act, tone: t.act ? "bad" : "ok" }
      ]) : "")
      + `<div class="eq-tabs" role="tablist" aria-label="협력사 화면">${TABS.map(([id, lb]) =>
        `<button type="button" role="tab" class="eq-tab" data-ptab="${id}" aria-selected="${tab === id}">${esc(lb)}</button>`).join("")}</div>`
      + `<div id="pn-body">${bodyHTML(canW)}</div>`;
    $$("[data-ptab]", root).forEach(x => x.onclick = () => { tab = x.dataset.ptab; q = ""; SeMIS.renderView(); });
    const dd = $("#pn-dadd", root); if (dd) dd.onclick = () => window.SemisDocs && SemisDocs.form("", { mod: MOD, grp: "inspect", org: (vendors()[0] || {}).name || "" });
    const rf = $("#pn-refresh", root); if (rf) rf.onclick = () => { rf.disabled = true; (tab === "duty" ? SemisScreen.loadBoard(true) : load(true)).then(() => { rf.disabled = false; }); };
    wire(root);
    if (tab === "duty" && dutyOn()) SemisScreen.mountBoard(root);
    else load();
  }

  SeMIS.registerModule(MOD, {
    title: TITLE,
    navBadge() { return stats().act || ""; },   // 명부를 읽은 뒤에만
    render
  });

  if (window.SemisSearch) SemisSearch.register({
    id: MOD, group: TITLE, ico: "users", module: MOD,
    items: () => (ask(), staff()).map(s => ({ title: s.name, sub: [roleOf(s), s.job === "screen" ? s.team : s.unit, s.pos].filter(Boolean).join(" · "),
      text: [s.name, roleOf(s), s.unit, s.team], route: MOD, pick: () => { tab = "edu"; q = ""; jobF = ""; onlyAct = false; }, focus: SeMIS.seekSel("data-ps", s.id) }))
      .concat(vendors().map(v => ({ title: v.name, sub: v.svc || "협력사", route: MOD, pick: () => { tab = "vendor"; }, focus: SeMIS.seekSel("data-pv", v.id) })))
  });

  /* 통합 검색 · 수검 증빙이 명부를 쓸 때 — 아직 없으면 읽어 두고, 도착하면 그 화면을 한 번 다시 그린다 */
  let hooked = false, had = false;
  function ask() {
    if (!K() || !K().staff) return;
    if (!hooked) {
      hooked = true;
      K().onLoad(() => {
        const now = !!roster();
        if (now === had) return;
        had = now;
        if (!now) return;
        if (window.SemisSearch && SemisSearch.refresh) SemisSearch.refresh();
        if (window.SemisAudit && SemisAudit.refreshEv) SemisAudit.refreshEv();
        if (SeMIS.renderNav) try { SeMIS.renderNav(); } catch (e) { /* 배지만 영향 */ }
      });
    }
    had = !!roster();
    K().load({ parts: ["staff"] });
  }

  /* 수검 체크리스트 증빙 */
  const DOC = (g, days) => (window.SemisDocs ? SemisDocs.evid(MOD, g, days) : { ok: false, text: "" });
  function evidence(mid) {
    /* 인원 · 자격은 CARES 명부로 판정. 문서로 증빙하는 항목은 명부와 무관 */
    if (["3.1", "3.3", "3.4", "3.5", "9.2.1"].indexOf(mid) < 0) {
      ask();
      if (!roster()) {
        const d = mid === "1.3" ? DOC("edu", 400) : null;
        return d && d.ok ? d : { ok: false, text: CARES_TEXT };
      }
    }
    const t = stats();
    switch (mid) {
      case "3.1": return DOC("license");
      case "3.3": { const d = DOC("inspect", 365); return d.ok ? d : { ok: false, text: "1년 안 점검 기록 없음" }; }
      case "3.4": return DOC("drug");
      case "3.5": return DOC("sems");
      case "9.2.1": return DOC("tsa", 400);
      case "8.2": return t.screen ? { ok: t.qual === t.screen, text: "검색요원 자격 유효 " + t.qual + "/" + t.screen } : { ok: false, text: "요원 기록 없음" };
      case "1.3": {
        if (!t.all) return DOC("edu", 400);
        const d = DOC("edu", 400);
        return { ok: t.act === 0 || d.ok, text: "정기교육 조치 필요 " + t.act + "명" + (d.ok ? " · " + d.text : "") };
      }
      default: return t.all ? { ok: true, text: "보안요원 " + t.all + "명" } : { ok: false, text: "요원 기록 없음" };
    }
  }
  window.SemisEvidence = window.SemisEvidence || {};
  window.SemisEvidence[MOD] = evidence;
  window.SemisDeep = window.SemisDeep || {};
  window.SemisDeep[MOD] = (sub) => { if (TAB_IDS.indexOf(sub) >= 0) { tab = sub; q = ""; onlyAct = false; } };

  window.SemisPartners = {
    status, chainExp, stats, roleOf, needAct, ST, sortRoster, load,
    /* 인원 관리 '명단 가져오기'용 — { list: [{ name, pos, org }], err } */
    async people() {
      if (K() && K().staff) await K().load({ parts: ["staff"] });
      const v = vendors().find(x => x && /프로에스콤/.test(String(x.name || ""))) || vendors().find(x => x && /보안검색|경비/.test(String(x.kind || "")));
      const org = (v && norm(v.name)) || "프로에스콤";
      return { list: staff().map(s => ({ name: s.name, pos: s.pos, org })), err: roster() ? "" : feed().err || "CARES에 연결하지 못했습니다" };
    },
    setToday(t) { fixedToday = isISO(t) ? t : ""; },
    getState() { return { tab, q, jobF, onlyAct }; },
    setState(o) { o = o || {}; if (o.tab) tab = o.tab; if (o.q !== undefined) q = String(o.q || ""); if (o.jobF !== undefined) jobF = o.jobF; if (o.onlyAct !== undefined) onlyAct = !!o.onlyAct; }
  };
})();
