/* 특별보안검색 — 대리점 예약 신청 일정과 실시 내역(월별 건수 · ULD · 소요시간), 엑셀 · PDF 보고서 출력.
   SeMIS.data.spBook = [{ id, date, ref(MAWB), flight, loose, rap, rkn, agent, shipper, region, dep, arr(ICN 터미널 출발 · 도착 "HH:MM"),
   status: "plan" | "done" | "cancel", note, at, who }] — 운송장 · 대리점 · 화주는 공용 DB 에만. 집계(건수 · ULD · 소요)는 완료만 센다 */
"use strict";

(() => {
  const { $, $$, esc, toast, openModal, closeModal, confirmModal, ui, icon } = SeMIS;
  const MOD = "sp-book";
  const KEY = "spBook";
  const TITLE = "특별보안검색";
  const D = () => SeMIS.data;
  const list = () => (Array.isArray(D()[KEY]) ? D()[KEY] : []).filter(r => r && typeof r === "object" && r.id);
  const STATUS = [
    { id: "plan", label: "예정", tone: "blue" },
    { id: "done", label: "완료", tone: "green" },
    { id: "cancel", label: "취소", tone: "gray" }
  ];
  const stOf = (id) => STATUS.find(s => s.id === id) || STATUS[1];
  const pad = (n) => String(n).padStart(2, "0");
  const isISO = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
  const WD = "일월화수목금토";
  const wday = (iso) => (isISO(iso) ? WD[new Date(iso + "T00:00:00Z").getUTCDay()] : "");
  const dot = (iso) => (isISO(iso) ? iso.slice(2).replace(/-/g, ".") : String(iso || ""));
  const dot4 = (iso) => (isISO(iso) ? iso.replace(/-/g, ".") : String(iso || ""));
  const norm = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  const num = (v) => { const n = parseInt(String(v == null ? "" : v).replace(/[^\d]/g, ""), 10); return n > 0 ? n : 0; };
  const uid = () => "sb" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const me = () => { const u = SeMIS.user; return u ? u.name || u.id || "" : ""; };
  let fixedToday = "";
  const todayISO = () => fixedToday || (() => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); })();

  /* "8:25" · "825" · "0825" · "08:25" → "08:25" (틀리면 "") */
  function hm(v) {
    const s = String(v == null ? "" : v).trim();
    const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(s) || /^(\d{1,2})(\d{2})$/.exec(s);
    if (!m) return "";
    const h = +m[1], mi = +m[2];
    return h < 24 && mi < 60 ? pad(h) + ":" + pad(mi) : "";
  }
  const toMin = (t) => { const v = hm(t); return v ? +v.slice(0, 2) * 60 + +v.slice(3) : null; };
  /* 소요 = ICN 터미널 출발 → 도착(도착이 더 이르면 자정을 넘긴 것) */
  function mins(r) {
    const a = toMin(r && r.dep), b = toMin(r && r.arr);
    if (a == null || b == null) return null;
    return b >= a ? b - a : b + 1440 - a;
  }
  const dur = (m) => { if (m == null || !isFinite(m)) return ""; const r = Math.round(m); return Math.floor(r / 60) + ":" + pad(r % 60); };
  /* 운송장 — 숫자 11자리면 앞 3자리 뒤에 하이픈 하나로 맞춘다(띄어쓰기 · 탭 · 하이픈이 섞여 들어옴) */
  function mawb(v) {
    const s = norm(v);
    const d = s.replace(/[\s-]/g, "");
    return /^\d{11}$/.test(d) ? d.slice(0, 3) + "-" + d.slice(3) : s.toUpperCase();
  }
  const flt = (v) => norm(v).replace(/\s+/g, "").toUpperCase();
  function qty(r) {
    const a = [];
    if (Number(r.loose)) a.push(r.loose + " PCS");
    if (Number(r.rap)) a.push("RAP " + r.rap);
    if (Number(r.rkn)) a.push("RKN " + r.rkn);
    return a.join(" · ");
  }
  /* 화주 묶음 이름 — ㈜ · (주) · 주식회사 · 띄어쓰기 차이는 같은 곳으로 */
  const shipKey = (s) => norm(s).replace(/㈜|\(주\)|주식회사/g, "").replace(/\s+/g, " ").trim().replace(/^SK(?=[가-힣])/i, "에스케이");
  /* 같은 화물 — MAWB(숫자만)가 둘 다 있으면 그것만, 한쪽이라도 없으면 날짜 · 편명(빗금 앞) · 대리점이 같을 때(Mark 기준) */
  const mawbKey = (v) => { const d = String(v || "").replace(/\D/g, ""); return d.length >= 8 ? d : ""; };
  const fltKey = (v) => String(v || "").split("/")[0].replace(/\s+/g, "").toUpperCase();
  function sameCargo(a, b) {
    const ma = mawbKey(a.ref), mb = mawbKey(b.ref);
    if (ma && mb) return ma === mb;
    return !!(a.date && a.date === b.date && fltKey(a.flight) && fltKey(a.flight) === fltKey(b.flight) && norm(a.agent).toUpperCase() === norm(b.agent).toUpperCase());
  }
  const live = (r) => stOf(r.status).id !== "cancel";
  function dupIds() {
    const rs = list().filter(live), out = new Set();
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) if (sameCargo(rs[i], rs[j])) { out.add(rs[i].id); out.add(rs[j].id); }
    return out;
  }

  function agg(rows) {
    const o = { n: rows.length, plan: 0, done: 0, cancel: 0, rap: 0, rkn: 0, loose: 0, min: 0, minN: 0 };
    rows.forEach(r => {
      const s = stOf(r.status).id;
      o[s]++;
      if (s !== "done") return;
      o.rap += Number(r.rap) || 0; o.rkn += Number(r.rkn) || 0; o.loose += Number(r.loose) || 0;
      const m = mins(r);
      if (m != null) { o.min += m; o.minN++; }
    });
    o.uld = o.rap + o.rkn;
    o.avg = o.minN ? o.min / o.minN : null;
    return o;
  }
  const byDate = (a, b) => String(a.date || "").localeCompare(String(b.date || "")) || String(a.dep || "").localeCompare(String(b.dep || ""));

  if (window.SemisDocs) SemisDocs.define(MOD, [
    { id: "rule", label: "처리기준 · 규정" }, { id: "form", label: "신청 양식" }, { id: "report", label: "공문 · 보고" }, { id: "misc", label: "기타" }
  ]);

  /* ── 목록 ── */
  let yearF = null, monF = "", stF = "", q = "";
  const years = () => Array.from(new Set(list().map(r => String(r.date || "").slice(0, 4)).filter(y => /^\d{4}$/.test(y)))).sort().reverse();
  function ensureYear() {
    const ys = years(), ty = todayISO().slice(0, 4);
    if (yearF === null) yearF = ys.indexOf(ty) >= 0 ? ty : (ys[0] || "");
    if (yearF && ys.indexOf(yearF) < 0) yearF = ys[0] || "";
    if (!yearF) monF = "";
  }
  const hay = (r) => [r.ref, String(r.ref || "").replace(/-/g, ""), r.flight, r.agent, r.shipper, r.region, r.note, stOf(r.status).label].join(" ").toLowerCase();
  const inScope = (r) => (!yearF || String(r.date || "").slice(0, 4) === yearF) && (!monF || String(r.date || "").slice(5, 7) === monF);
  const baseRows = () => list().filter(r => inScope(r) && (!q || hay(r).indexOf(q.toLowerCase()) >= 0)).sort(byDate).reverse();
  const scopeLabel = () => (yearF ? yearF + "년" + (monF ? " " + Number(monF) + "월" : "") : "전체 기간");

  function monthsHTML() {
    if (!yearF) return "";
    const ym0 = todayISO().slice(0, 7);
    const cs = Array.from({ length: 12 }, (_, i) => agg(list().filter(r => String(r.date || "").slice(0, 7) === yearF + "-" + pad(i + 1))));
    const mx = Math.max(1, ...cs.map(c => c.done));
    return `<div class="sp-months" role="group" aria-label="${esc(yearF)}년 월별 완료 건수">${cs.map((c, i) => {
      const mm = pad(i + 1);
      return `<button type="button" class="sp-m${monF === mm ? " on" : ""}${yearF + "-" + mm > ym0 ? " is-fut" : ""}" data-spm="${mm}" aria-pressed="${monF === mm}">
        <span class="sp-m-bar" aria-hidden="true"><i style="height:${Math.round(c.done / mx * 100)}%"></i></span><b class="mono">${c.done}</b><span>${i + 1}월</span>${c.plan ? `<em>예정 ${c.plan}</em>` : ""}</button>`;
    }).join("")}</div>`;
  }

  function tableHTML() {
    const base = baseRows();
    const rs = stF ? base.filter(r => stOf(r.status).id === stF) : base;
    const a = agg(base);
    const ys = years();
    const t = todayISO();
    const dups = dupIds();
    return `<div class="toolbar">${ui.search("sp-q", "운송장 · 편명 · 대리점 · 화주 검색", q)}
        ${ys.length ? `<div class="seg" role="group" aria-label="연도">${[["", "전체"]].concat(ys.map(v => [v, v])).map(([v, lb]) => `<button type="button" class="seg-btn" data-spy="${esc(v)}" aria-pressed="${v === yearF}">${esc(lb)}</button>`).join("")}</div>` : ""}</div>
      ${monthsHTML()}
      <div class="sx-types" role="group" aria-label="상태">${[{ id: "", label: "전체" }].concat(STATUS).map(s => `<button type="button" class="sx-type${stF === s.id ? " on" : ""}" data-sps="${s.id}" aria-pressed="${stF === s.id}"><span>${s.label}</span><b class="mono">${s.id ? a[s.id] : a.n}</b></button>`).join("")}</div>
      <div class="sp-sum"><span>${esc(scopeLabel())} 완료 기준</span><span>ULD <b class="mono">${a.uld}</b>${a.uld ? ` (RAP ${a.rap} · RKN ${a.rkn})` : ""}</span>${a.loose ? `<span>LOOSE <b class="mono">${a.loose}</b> PCS</span>` : ""}<span>평균 소요 <b class="mono">${a.avg == null ? "-" : dur(a.avg)}</b></span><span>총 소요 <b class="mono">${a.minN ? dur(a.min) : "-"}</b></span></div>
      <div id="sp-list">${rs.length ? `<div class="table-wrap"><table class="tbl sp-tbl">
        <thead><tr><th>날짜</th><th>MAWB</th><th>편명</th><th>수량</th><th>대리점</th><th>화주 · 지역</th><th>ICN 출발 – 도착</th><th>소요</th><th>상태</th><th>비고</th></tr></thead>
        <tbody>${rs.map(r => {
          const s = stOf(r.status), late = s.id === "plan" && r.date < t;
          return `<tr data-sp="${esc(r.id)}" class="is-click${s.id === "cancel" ? " is-cancel" : ""}">
          <td class="mono">${esc(dot(r.date) || "-")} <span class="sp-wd">${wday(r.date)}</span></td>
          <td class="mono" data-role="title">${esc(r.ref || "-")}</td><td class="mono">${esc(r.flight || "-")}</td><td class="sp-qty">${esc(qty(r) || "-")}</td>
          <td class="mono">${esc(r.agent || "-")}</td>
          <td>${esc(r.shipper || "-")}${r.region ? `<div class="cell-sub">${esc(r.region)}</div>` : ""}</td>
          <td class="mono">${r.dep || r.arr ? esc((r.dep || "?") + " – " + (r.arr || "?")) : "-"}</td>
          <td class="mono">${esc(dur(mins(r)) || "-")}</td>
          <td>${ui.chip(s.label, s.tone)}${late ? ` ${ui.chip("지남", "amber")}` : ""}${dups.has(r.id) ? ` ${ui.chip("중복 의심", "red")}` : ""}</td>
          <td>${r.note ? esc(r.note) : '<span class="cell-sub">-</span>'}</td></tr>`;
        }).join("")}</tbody></table></div>`
        : ui.empty(q || stF || monF ? "조건에 맞는 내역이 없습니다." : "등록된 내역이 없습니다.")}</div>`;
  }

  function upcomingHTML() {
    const t = todayISO();
    const rs = list().filter(r => stOf(r.status).id === "plan").sort(byDate);
    if (!rs.length) return "";
    return `<section class="card sp-up"><h2 class="card-title"><span class="ct-t">예정</span><span class="dc-meta"><b>${rs.length}</b>건</span></h2>
      <ul class="sp-up-list">${rs.map(r => `<li><button type="button" class="sp-up-row${r.date < t ? " is-late" : ""}" data-sp="${esc(r.id)}">
        <span class="sp-up-d mono">${esc(dot(r.date))} ${wday(r.date)}${r.dep ? " " + esc(r.dep) : ""}</span>
        <span class="sp-up-m mono">${esc(r.ref || "-")}</span>
        <span class="sp-up-a">${esc([r.agent, r.shipper || r.region].filter(Boolean).join(" · ") || "-")}</span>
        <span class="sp-up-q">${esc(qty(r))}</span>
        <span class="sp-up-s">${r.date < t ? ui.chip("지남", "amber") : r.date === t ? ui.chip("오늘", "blue") : ""}</span></button></li>`).join("")}</ul></section>`;
  }

  /* ── 보기 · 입력 ── */
  function view(id) {
    const r = list().find(x => x.id === id);
    if (!r) return;
    const s = stOf(r.status);
    const canW = SeMIS.canEdit();
    const row = (k, v, mono) => (v ? `<div><dt>${k}</dt><dd${mono ? ' class="mono"' : ""}>${esc(v)}</dd></div>` : "");
    const tm = r.dep || r.arr ? (r.dep || "?") + " – " + (r.arr || "?") : "";
    openModal(`<h3>${esc(r.ref || TITLE)} ${ui.chip(s.label, s.tone)}</h3>
      <dl class="pn-dl">${row("날짜", dot4(r.date) + (wday(r.date) ? " (" + wday(r.date) + ")" : ""), 1)}${row("편명", r.flight, 1)}${row("수량", qty(r))}
        ${row("대리점", r.agent)}${row("화주", r.shipper)}${row("지역", r.region)}${row("ICN 출발 – 도착", tm, 1)}${row("소요", dur(mins(r)), 1)}${row("비고", r.note)}</dl>
      <div class="modal-actions">${canW ? '<button type="button" class="link-btn" data-act="edit">수정</button><span class="spacer" style="flex:1"></span>' : ""}
        <button type="button" class="btn btn-ghost" data-act="cancel">닫기</button>${canW && s.id === "plan" ? '<button type="button" class="btn btn-primary" data-act="done">완료 입력</button>' : ""}</div>`);
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    const e = $("#modal-box [data-act=edit]"); if (e) e.onclick = () => form(id);
    const d = $("#modal-box [data-act=done]"); if (d) d.onclick = () => form(id, { status: "done" });
  }

  /* 입력 도움말 목록 — 많이 쓴 값부터 */
  function freq(key) {
    const m = new Map();
    list().forEach(r => { const v = norm(r[key]); if (v) m.set(v, (m.get(v) || 0) + 1); });
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko")).slice(0, 40).map(x => x[0]);
  }
  function form(id, preset) {
    if (!SeMIS.canEdit()) return;
    const c = id ? list().find(x => x.id === id) : null;
    const v = Object.assign({ date: todayISO(), status: "plan", ref: "", flight: "", loose: "", rap: "", rkn: "", agent: "", shipper: "", region: "", dep: "", arr: "", note: "" }, c || {}, preset || {});
    const txt = (n, extra) => `maxlength="${n}" autocomplete="off"${extra ? " " + extra : ""}`;
    const inp = (k, lb, attrs) => `<div class="form-row"><label for="sp-${k}">${lb}</label><input id="sp-${k}" ${attrs} value="${esc(v[k] === 0 ? "" : v[k])}"></div>`;
    const nn = 'type="number" min="0" max="999" step="1" inputmode="numeric"';
    const dl = (k) => `<datalist id="sp-dl-${k}">${freq(k).map(x => `<option value="${esc(x)}">`).join("")}</datalist>`;
    openModal(`<h3>${c ? "예약 수정" : "예약 등록"}</h3>
      <div class="form-grid">${inp("date", "날짜", 'type="date"')}<div class="form-row"><label for="sp-status">상태</label><select id="sp-status">${STATUS.map(s => `<option value="${s.id}"${stOf(v.status).id === s.id ? " selected" : ""}>${s.label}</option>`).join("")}</select></div></div>
      <div class="form-grid">${inp("ref", "MAWB", txt(40, 'placeholder="예: 994-XXXXXXXX"'))}${inp("flight", "편명", txt(40, 'placeholder="예: KJ182/24FEB"'))}</div>
      <div class="form-grid sp-g3">${inp("loose", "LOOSE (PCS)", nn)}${inp("rap", "ULD RAP", nn)}${inp("rkn", "ULD RKN", nn)}</div>
      <div class="form-grid">${inp("agent", "대리점", txt(40, 'list="sp-dl-agent"'))}${inp("shipper", "화주", txt(60, 'list="sp-dl-shipper"'))}</div>
      <div class="form-grid">${inp("region", "지역", txt(60, 'list="sp-dl-region"'))}${inp("note", "비고", txt(200))}</div>
      <div class="form-grid">${inp("dep", "ICN 터미널 출발", 'type="time"')}${inp("arr", "ICN 터미널 도착", 'type="time"')}</div>
      ${dl("agent")}${dl("shipper")}${dl("region")}
      <div class="modal-actions">${c ? '<button type="button" class="link-btn danger" data-act="del">삭제</button><span class="spacer" style="flex:1"></span>' : ""}
        <button type="button" class="btn btn-ghost" data-act="cancel">취소</button><button type="button" class="btn btn-primary" data-act="ok">저장</button></div>`, { wide: true });
    /* 도착 시각을 넣으면 실시한 것 */
    $("#sp-arr").addEventListener("change", () => { const s = $("#sp-status"); if ($("#sp-arr").value && s.value === "plan") s.value = "done"; });
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    const del = $("#modal-box [data-act=del]");
    if (del) del.onclick = () => confirmModal("이 예약을 지울까요?", () => { D()[KEY] = list().filter(x => x !== c); SeMIS.save(); toast("지웠습니다."); SeMIS.renderView(); });
    let warned = false;
    $("#modal-box [data-act=ok]").onclick = () => {
      const g = (k) => $("#sp-" + k).value;
      const rec = { date: g("date"), status: stOf(g("status")).id, ref: mawb(g("ref")), flight: flt(g("flight")), loose: num(g("loose")), rap: num(g("rap")), rkn: num(g("rkn")),
        agent: norm(g("agent")).toUpperCase(), shipper: norm(g("shipper")), region: norm(g("region")), dep: hm(g("dep")), arr: hm(g("arr")), note: norm(g("note")),
        at: new Date().toISOString(), who: me() };
      if (!isISO(rec.date)) { toast("날짜를 입력하세요.", true); return; }
      if (!rec.ref && !rec.agent) { toast("MAWB 또는 대리점을 입력하세요.", true); return; }
      const dup = live(rec) && list().some(x => x !== c && live(x) && sameCargo(x, rec));
      if (dup && !warned) { warned = true; toast("같은 화물(MAWB 또는 날짜 · 편명 · 대리점)이 이미 있습니다. 한 번 더 누르면 저장합니다.", true); return; }
      if (!Array.isArray(D()[KEY])) D()[KEY] = [];
      if (c) Object.assign(c, rec); else D()[KEY].push(Object.assign({ id: uid() }, rec));
      SeMIS.save(); closeModal(); toast("저장했습니다."); SeMIS.renderView();
    };
  }

  /* ── 출력 기간 ── */
  const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  function periodOf(kind, a, b) {
    if (kind === "m") { const [y, m] = String(a).split("-").map(Number); return { kind, from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(lastDay(y, m))}`, label: `${y}년 ${m}월`, slug: `${y}-${pad(m)}` }; }
    if (kind === "q") { const y = Number(a), n = Math.min(4, Math.max(1, Number(b) || 1)), m1 = n * 3 - 2, m2 = n * 3; return { kind, from: `${y}-${pad(m1)}-01`, to: `${y}-${pad(m2)}-${pad(lastDay(y, m2))}`, label: `${y}년 ${n}분기`, slug: `${y}-Q${n}` }; }
    if (kind === "y") { const y = Number(a); return { kind, from: `${y}-01-01`, to: `${y}-12-31`, label: `${y}년`, slug: String(y) }; }
    let f = isISO(a) ? a : todayISO(), t = isISO(b) ? b : f;
    if (t < f) { const x = f; f = t; t = x; }
    return { kind: "r", from: f, to: t, label: `${dot4(f)} – ${dot4(t)}`, slug: f.replace(/-/g, "") + "-" + t.replace(/-/g, "") };
  }
  const inPeriod = (p) => list().filter(r => isISO(r.date) && r.date >= p.from && r.date <= p.to).sort(byDate);
  function monthsIn(p) {
    const out = [];
    let y = +p.from.slice(0, 4), m = +p.from.slice(5, 7);
    const ey = +p.to.slice(0, 4), em = +p.to.slice(5, 7);
    while ((y < ey || (y === ey && m <= em)) && out.length < 240) { out.push(y + "-" + pad(m)); m++; if (m > 12) { m = 1; y++; } }
    return out;
  }
  function tops(rows, key) {
    const m = new Map();
    rows.filter(r => stOf(r.status).id === "done").forEach(r => {
      const k = (key === "shipper" ? shipKey(r.shipper) : norm(r[key]).toUpperCase()) || "(미기재)";
      m.set(k, (m.get(k) || 0) + 1);
    });
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko"));
  }
  const stampNow = () => { const d = new Date(); return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };

  /* ── PDF 보고서(인쇄 대화상자에서 PDF로 저장) — A4 가로: 요약 · 월별 · 대리점 · 화주 + 내역 ── */
  const PRINT_CSS = `@page{size:A4 landscape;margin:11mm 12mm}*{box-sizing:border-box}
body{margin:0;font-family:"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif;color:#1d2a2f;font-size:9.4pt;line-height:1.35;-webkit-print-color-adjust:exact;print-color-adjust:exact}
h1{font-size:17pt;margin:0 0 3px;letter-spacing:-.01em}h2{font-size:10.5pt;margin:0 0 6px;padding-bottom:3px;border-bottom:1.5px solid #1d2a2f}
.rp-h{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2.5px solid #0f766e;padding-bottom:7px;margin-bottom:11px}.rp-h p{margin:0;color:#3f4f55;font-size:10pt}
.rp-meta{text-align:right;color:#56656b;font-size:8.4pt}
.kpi{display:grid;grid-template-columns:repeat(6,1fr);gap:7px;margin-bottom:12px}.kpi div{border:1px solid #c9d3d1;border-top:2.5px solid #1d2a2f;padding:6px 9px}
.kpi span{display:block;font-size:8pt;color:#56656b}.kpi b{display:block;font-size:15pt;line-height:1.25}.kpi small{display:block;font-size:7.6pt;color:#56656b}
.two{display:grid;grid-template-columns:1.3fr 1fr;gap:14px;align-items:start}.stack>section+section{margin-top:10px}.stack td,.stack th{padding:2.5px 5px}
table{width:100%;border-collapse:collapse}th,td{border:1px solid #c3cecc;padding:3px 5px;text-align:center;vertical-align:middle}
th{background:#e7efec;font-weight:700;font-size:8.4pt}td.l{text-align:left}td.r{text-align:right}tfoot td{background:#f5f2e8;font-weight:700}
td.bar{width:26%;text-align:left}td.bar i{display:block;height:7px;background:#0f766e;border-radius:2px}
.detail{margin-top:12px}.detail.brk{break-before:page}.detail table{font-size:8pt}.detail thead{display:table-header-group}.detail tr{break-inside:avoid}
tr.cx td{color:#8a979b}.mono{font-variant-numeric:tabular-nums}.none{color:#8a979b;padding:10px 0}
.foot{margin-top:8px;font-size:7.6pt;color:#7b898e;text-align:right}`;
  const TOPN = 5;   /* 첫 장(A4 가로 한 장)에 대리점 · 화주 표가 함께 들어가는 줄 수 */
  function reportHTML(p) {
    const rs = inPeriod(p), a = agg(rs);
    const ms = monthsIn(p).map(ym => ({ ym, a: agg(rs.filter(r => r.date.slice(0, 7) === ym)) }));
    const mx = Math.max(1, ...ms.map(x => x.a.done));
    const ml = (ym) => (p.kind === "y" || p.kind === "q" || ms.length <= 12 && p.from.slice(0, 4) === p.to.slice(0, 4) ? Number(ym.slice(5)) + "월" : ym.replace("-", "."));
    const topTable = (title, key, head) => {
      const t = tops(rs, key), tot = t.reduce((s, x) => s + x[1], 0);
      const shown = t.slice(0, TOPN), rest = t.slice(TOPN).reduce((s, x) => s + x[1], 0);
      if (!tot) return `<section><h2>${title}</h2><p class="none">완료 내역 없음</p></section>`;
      return `<section><h2>${title}</h2><table><thead><tr><th>${head}</th><th>건수</th><th>비율</th></tr></thead><tbody>
        ${shown.map(([k, n]) => `<tr><td class="l">${esc(k)}</td><td class="mono">${n}</td><td class="mono">${(n / tot * 100).toFixed(1)}%</td></tr>`).join("")}
        ${rest ? `<tr><td class="l">기타 ${t.length - TOPN}곳</td><td class="mono">${rest}</td><td class="mono">${(rest / tot * 100).toFixed(1)}%</td></tr>` : ""}
        </tbody><tfoot><tr><td>합계</td><td class="mono">${tot}</td><td class="mono">100%</td></tr></tfoot></table></section>`;
    };
    const kpi = (lb, v, sub) => `<div><span>${lb}</span><b class="mono">${esc(v)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</div>`;
    const by = me();
    return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(TITLE)} 실시 현황 (${esc(p.label)})</title><style>${PRINT_CSS}</style></head><body>
      <header class="rp-h"><div><h1>${esc(TITLE)} 실시 현황</h1><p>기간 ${esc(dot4(p.from))} – ${esc(dot4(p.to))} (${esc(p.label)})</p></div>
        <div class="rp-meta">${esc(SeMIS.APP_NAME || "H:drive")}${by ? " · 작성 " + esc(by) : ""}<br>출력 ${esc(stampNow())}</div></header>
      <section class="kpi">${kpi("완료", a.done + "건", "건수 · ULD · 소요 = 완료 기준")}${kpi("ULD", a.uld, "RAP " + a.rap + " · RKN " + a.rkn)}${kpi("LOOSE", a.loose + " PCS", "")}
        ${kpi("평균 소요", a.avg == null ? "-" : dur(a.avg), a.minN ? a.minN + "건 · ICN 출발 → 도착" : "")}${kpi("총 소요", a.minN ? dur(a.min) : "-", "")}${kpi("취소 · 예정", a.cancel + " · " + a.plan, "전체 " + a.n + "건")}</section>
      <div class="two">
        <section><h2>월별</h2><table><thead><tr><th>월</th><th>완료</th><th>취소</th><th>예정</th><th>RAP</th><th>RKN</th><th>LOOSE</th><th>평균 소요</th><th>완료 건수</th></tr></thead><tbody>
          ${ms.map(x => `<tr><td>${esc(ml(x.ym))}</td><td class="mono">${x.a.done}</td><td class="mono">${x.a.cancel || ""}</td><td class="mono">${x.a.plan || ""}</td><td class="mono">${x.a.rap || ""}</td><td class="mono">${x.a.rkn || ""}</td><td class="mono">${x.a.loose || ""}</td><td class="mono">${x.a.avg == null ? "" : dur(x.a.avg)}</td><td class="bar"><i style="width:${Math.round(x.a.done / mx * 100)}%"></i></td></tr>`).join("")}
          </tbody><tfoot><tr><td>합계</td><td class="mono">${a.done}</td><td class="mono">${a.cancel}</td><td class="mono">${a.plan}</td><td class="mono">${a.rap}</td><td class="mono">${a.rkn}</td><td class="mono">${a.loose}</td><td class="mono">${a.avg == null ? "-" : dur(a.avg)}</td><td></td></tr></tfoot></table></section>
        <div class="stack">${topTable("대리점별 (완료)", "agent", "대리점")}${topTable("화주별 (완료)", "shipper", "화주")}</div>
      </div>
      <section class="detail${rs.length > 8 || ms.length > 6 ? " brk" : ""}"><h2>내역 (${rs.length}건)</h2>${rs.length ? `<table><thead><tr><th>번호</th><th>날짜</th><th>MAWB</th><th>편명</th><th>LOOSE</th><th>RAP</th><th>RKN</th><th>대리점</th><th>화주</th><th>지역</th><th>출발</th><th>도착</th><th>소요</th><th>상태</th><th>비고</th></tr></thead><tbody>
        ${rs.map((r, i) => `<tr${stOf(r.status).id === "cancel" ? ' class="cx"' : ""}><td class="mono">${i + 1}</td><td class="mono">${esc(dot(r.date))} ${wday(r.date)}</td><td class="mono">${esc(r.ref || "")}</td><td class="mono">${esc(r.flight || "")}</td>
          <td class="mono">${Number(r.loose) || ""}</td><td class="mono">${Number(r.rap) || ""}</td><td class="mono">${Number(r.rkn) || ""}</td><td>${esc(r.agent || "")}</td><td class="l">${esc(r.shipper || "")}</td><td class="l">${esc(r.region || "")}</td>
          <td class="mono">${esc(r.dep || "")}</td><td class="mono">${esc(r.arr || "")}</td><td class="mono">${esc(dur(mins(r)))}</td><td>${stOf(r.status).label}</td><td class="l">${esc(r.note || "")}</td></tr>`).join("")}
        </tbody></table>` : '<p class="none">내역 없음</p>'}</section>
      <div class="foot">${esc(SeMIS.APP_NAME || "H:drive")} · ${esc(TITLE)}</div></body></html>`;
  }
  function printDoc(html, label) {
    try {
      toast((label || "보고서") + " 준비 중…");
      const fr = document.createElement("iframe");
      fr.style.cssText = "position:fixed;right:0;bottom:0;width:2px;height:2px;border:0;visibility:hidden";
      document.body.appendChild(fr);
      const doc = fr.contentWindow.document;
      doc.open(); doc.write(html); doc.close();
      const fire = () => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { /* 인쇄 대화상자를 못 여는 브라우저 */ } };
      if (doc.readyState === "complete") setTimeout(fire, 300); else fr.onload = () => setTimeout(fire, 300);
      setTimeout(() => { try { fr.remove(); } catch (e) { /* 이미 닫힘 */ } }, 60000);
    } catch (e) { toast("인쇄 대화상자를 열 수 없습니다.", true); }
  }

  /* ── 엑셀(.xlsx) — 외부 라이브러리 없이(ZIP = SemisHwpx.zip). 연도 시트는 원래 대장 모양(2줄 머리) + 소요 · 상태 ── */
  const xesc = (v) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const colName = (i) => { let s = "", n = i + 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  /* 셀 모양 번호 = bookParts 의 cellXfs 순서 */
  const X = { title: 1, head: 2, text: 3, ctext: 4, int: 5, date: 6, time: 7, dur: 8, ttext: 9, tint: 10, tdur: 11, note: 12, pct: 13, tpct: 14 };
  const serial = (iso) => (Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 864e5;
  function sheetXML(sh) {
    const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const rows = sh.rows.map((row, ri) => `<row r="${ri + 1}">${(row || []).map((cell, ci) => {
      if (cell == null) return "";
      const o = typeof cell === "object" ? cell : { v: cell };
      const ref = colName(ci) + (ri + 1), st = o.s ? ` s="${o.s}"` : "";
      if (o.f) {
        if (typeof o.v === "number" && isFinite(o.v)) return `<c r="${ref}"${st}><f>${xesc(o.f)}</f><v>${Math.round(o.v * 1e9) / 1e9}</v></c>`;
        return `<c r="${ref}"${st} t="str"><f>${xesc(o.f)}</f><v>${xesc(o.v == null ? "" : o.v)}</v></c>`;
      }
      if (o.v == null || o.v === "") return o.s ? `<c r="${ref}"${st}/>` : "";
      /* 시각 · 날짜는 반올림하지 않는다 — 1e-9 만 잘라도 LibreOffice 가 08:25 를 08:24 로 보여 줌 */
      if (typeof o.v === "number" && isFinite(o.v)) return `<c r="${ref}"${st}><v>${o.v}</v></c>`;
      return `<c r="${ref}"${st} t="inlineStr"><is><t xml:space="preserve">${xesc(o.v)}</t></is></c>`;
    }).join("")}</row>`).join("");
    const fz = sh.freeze ? `<pane ySplit="${sh.freeze}" topLeftCell="A${sh.freeze + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/>` : "";
    const merges = (sh.merges || []).length ? `<mergeCells count="${sh.merges.length}">${sh.merges.map(m => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>` : "";
    return H + `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0">${fz}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="16.5"/>${(sh.widths || []).length ? `<cols>${sh.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : ""}<sheetData>${rows}</sheetData>${merges}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${sh.landscape ? "landscape" : "portrait"}" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  }
  function bookParts(sheets) {
    const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const NSM = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", NSR = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const PR = "http://schemas.openxmlformats.org/package/2006/relationships";
    const font = (b, sz, rgb) => `<font>${b ? "<b/>" : ""}<sz val="${sz}"/>${rgb ? `<color rgb="${rgb}"/>` : ""}<name val="맑은 고딕"/><family val="3"/></font>`;
    const line = '<left style="thin"><color rgb="FFB8C2C0"/></left><right style="thin"><color rgb="FFB8C2C0"/></right><top style="thin"><color rgb="FFB8C2C0"/></top><bottom style="thin"><color rgb="FFB8C2C0"/></bottom><diagonal/>';
    const xf = (nf, f, fill, b, al) => `<xf numFmtId="${nf}" fontId="${f}" fillId="${fill}" borderId="${b}" xfId="0"${nf ? ' applyNumberFormat="1"' : ""}${f ? ' applyFont="1"' : ""}${fill ? ' applyFill="1"' : ""}${b ? ' applyBorder="1"' : ""}${al ? ` applyAlignment="1"><alignment ${al}/></xf>` : "/>"}`;
    const C = 'horizontal="center" vertical="center"', V = 'vertical="center"';
    const xfs = [xf(0, 0, 0, 0), xf(0, 1, 0, 0), xf(0, 2, 2, 1, C + ' wrapText="1"'), xf(0, 0, 0, 1, V), xf(0, 0, 0, 1, C), xf(3, 0, 0, 1, C),
      xf(166, 0, 0, 1, C), xf(20, 0, 0, 1, C), xf(167, 0, 0, 1, C), xf(0, 2, 3, 1, C), xf(3, 2, 3, 1, C), xf(167, 2, 3, 1, C), xf(0, 3, 0, 0), xf(168, 0, 0, 1, C), xf(168, 2, 3, 1, C)];
    const styles = H + `<styleSheet xmlns="${NSM}"><numFmts count="3"><numFmt numFmtId="166" formatCode="m&quot;월&quot; d&quot;일&quot;"/><numFmt numFmtId="167" formatCode="[h]:mm"/><numFmt numFmtId="168" formatCode="0.0%"/></numFmts><fonts count="4">${font(false, 10)}${font(true, 14)}${font(true, 10)}${font(false, 9, "FF5B6B71")}</fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE7EFEC"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF5F2E8"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${line}</border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    const parts = [
      { name: "[Content_Types].xml", text: H + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>` },
      { name: "_rels/.rels", text: H + `<Relationships xmlns="${PR}"><Relationship Id="rId1" Type="${NSR}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
      { name: "xl/workbook.xml", text: H + `<workbook xmlns="${NSM}" xmlns:r="${NSR}"><bookViews><workbookView/></bookViews><sheets>${sheets.map((s, i) => `<sheet name="${xesc(String(s.name).replace(/[\\/?*[\]:]/g, " ").slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>` },
      { name: "xl/_rels/workbook.xml.rels", text: H + `<Relationships xmlns="${PR}">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${NSR}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${NSR}/styles" Target="styles.xml"/></Relationships>` },
      { name: "xl/styles.xml", text: styles }
    ];
    sheets.forEach((s, i) => parts.push({ name: "xl/worksheets/sheet" + (i + 1) + ".xml", text: sheetXML(s) }));
    return parts;
  }
  function bookSheets(p) {
    const rs = inPeriod(p);
    const stamp = "기간 " + dot4(p.from) + " – " + dot4(p.to) + " · " + (SeMIS.APP_NAME || "H:drive") + " 내보내기 " + stampNow();
    const sheets = [];
    const ic = (n) => (Number(n) ? { v: Number(n), s: X.int } : { s: X.int });
    const tc = (t) => { const m = toMin(t); return m == null ? { s: X.time } : { v: m / 1440, s: X.time }; };
    /* 연도별 대장 — 원래 엑셀과 같은 칸 순서, 소요 · 상태를 더함 */
    Array.from(new Set(rs.map(r => r.date.slice(0, 4)))).sort().forEach(y => {
      const yr = rs.filter(r => r.date.slice(0, 4) === y);
      const H1 = ["구 분", "날 짜", "MAWB", "편 명", "LOOSE", "ULD", "", "대리점", "화 주", "", "ICN 터미널", "", "소 요", "상 태", "비 고"];
      const H2 = ["", "", "", "", "", "RAP", "RKN", "", "社 名", "지 역", "출 발", "도 착", "", "", ""];
      const rows = [H1.map(v => ({ v, s: X.head })), H2.map(v => ({ v, s: X.head }))];
      yr.forEach((r, i) => {
        const m = mins(r);
        rows.push([{ v: i + 1, s: X.int }, { v: serial(r.date), s: X.date }, { v: r.ref || "", s: X.ctext }, { v: r.flight || "", s: X.ctext },
          ic(r.loose), ic(r.rap), ic(r.rkn), { v: r.agent || "", s: X.ctext }, { v: r.shipper || "", s: X.text }, { v: r.region || "", s: X.text },
          tc(r.dep), tc(r.arr), m == null ? { s: X.dur } : { v: m / 1440, s: X.dur }, { v: stOf(r.status).label, s: X.ctext }, { v: r.note || "", s: X.text }]);
      });
      const merges = ["A1:A2", "B1:B2", "C1:C2", "D1:D2", "E1:E2", "F1:G1", "H1:H2", "I1:J1", "K1:L1", "M1:M2", "N1:N2", "O1:O2"];
      const a = agg(yr), r0 = 3, r1 = rows.length, tr = rows.length + 1;
      const rng = (c) => `${c}${r0}:${c}${r1}`;
      const sumIf = (c, v, s) => ({ f: `SUMIFS(${rng(c)},${rng("N")},"완료")`, v, s });
      const T = { s: X.ttext };
      rows.push([{ f: `"완료 "&COUNTIF(${rng("N")},"완료")&"건"`, v: "완료 " + a.done + "건", s: X.ttext }, T, T, T,
        sumIf("E", a.loose, X.tint), sumIf("F", a.rap, X.tint), sumIf("G", a.rkn, X.tint), T, T, T, T, T, sumIf("M", a.min / 1440, X.tdur), T, T]);
      merges.push(`A${tr}:D${tr}`);
      sheets.push({ name: y.slice(2) + "년", widths: [6, 10, 15, 14, 7, 6, 6, 10, 24, 15, 8, 8, 8, 7, 22], freeze: 2, merges, rows, landscape: true });
    });
    /* 월별 집계 */
    const ms = monthsIn(p);
    const sm = [[{ v: TITLE + " 월별 집계 · " + p.label, s: X.title }], [{ v: "건수 · ULD · 소요 = 완료 기준 · " + stamp, s: X.note }], [],
      ["월", "완료", "취소", "예정", "RAP", "RKN", "ULD 계", "LOOSE", "총 소요", "평균 소요"].map(v => ({ v, s: X.head }))];
    const s0 = sm.length + 1;
    ms.forEach(ym => {
      const a = agg(rs.filter(r => r.date.slice(0, 7) === ym)), rn = sm.length + 1;
      sm.push([{ v: ym.replace("-", "."), s: X.ctext }, { v: a.done, s: X.int }, { v: a.cancel, s: X.int }, { v: a.plan, s: X.int }, { v: a.rap, s: X.int }, { v: a.rkn, s: X.int },
        { f: `E${rn}+F${rn}`, v: a.uld, s: X.int }, { v: a.loose, s: X.int }, { v: a.min / 1440, s: X.dur }, a.avg == null ? { s: X.dur } : { v: a.avg / 1440, s: X.dur }]);
    });
    const se = sm.length, at = agg(rs);
    sm.push([{ v: "합계", s: X.ttext }].concat(["B", "C", "D", "E", "F", "G", "H"].map((c, i) => ({ f: `SUM(${c}${s0}:${c}${se})`, v: [at.done, at.cancel, at.plan, at.rap, at.rkn, at.uld, at.loose][i], s: X.tint })))
      .concat([{ f: `SUM(I${s0}:I${se})`, v: at.min / 1440, s: X.tdur }, at.avg == null ? { s: X.tdur } : { v: at.avg / 1440, s: X.tdur }]));
    sheets.push({ name: "월별 집계", widths: [10, 8, 8, 8, 8, 8, 9, 9, 10, 10], freeze: 4, rows: sm });
    /* 대리점 · 화주별 완료 건수 */
    const ag = tops(rs, "agent"), sh = tops(rs, "shipper");
    const tot = ag.reduce((s, x) => s + x[1], 0);
    const ts = [[{ v: TITLE + " 대리점 · 화주별 완료 건수 · " + p.label, s: X.title }], [{ v: stamp, s: X.note }], [],
      ["대리점", "건수", "비율", null, "화주", "건수", "비율"].map(v => (v == null ? null : { v, s: X.head }))];
    const t0 = ts.length + 1, n = Math.max(ag.length, sh.length), tt = t0 + n;
    for (let i = 0; i < n; i++) {
      const rn = t0 + i, x = ag[i], y = sh[i];
      ts.push([x ? { v: x[0], s: X.text } : null, x ? { v: x[1], s: X.int } : null, x ? { f: `IF(B$${tt}=0,"",B${rn}/B$${tt})`, v: tot ? x[1] / tot : "", s: X.pct } : null, null,
        y ? { v: y[0], s: X.text } : null, y ? { v: y[1], s: X.int } : null, y ? { f: `IF(F$${tt}=0,"",F${rn}/F$${tt})`, v: tot ? y[1] / tot : "", s: X.pct } : null]);
    }
    ts.push([{ v: "합계", s: X.ttext }, { f: `SUM(B${t0}:B${Math.max(t0, tt - 1)})`, v: tot, s: X.tint }, { v: tot ? 1 : "", s: X.tpct }, null,
      { v: "합계", s: X.ttext }, { f: `SUM(F${t0}:F${Math.max(t0, tt - 1)})`, v: tot, s: X.tint }, { v: tot ? 1 : "", s: X.tpct }]);
    sheets.push({ name: "대리점 · 화주", widths: [14, 8, 9, 3, 28, 8, 9], freeze: 4, rows: ts });
    return sheets;
  }
  async function xlsxBytes(sheets) {
    const Z = window.SemisHwpx;
    if (!Z || !Z.zip) throw new Error("zip");
    const te = new TextEncoder();
    return Z.zip(bookParts(sheets).map(x => ({ name: x.name, data: te.encode(x.text) })));
  }
  async function exportXlsx(p) {
    try {
      const u8 = await xlsxBytes(bookSheets(p));
      const blob = new Blob([u8], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const url = URL.createObjectURL(blob);
      const el = document.createElement("a");
      el.href = url; el.download = TITLE + "_" + p.slug + ".xlsx"; el.rel = "noopener";
      document.body.appendChild(el); el.click();
      setTimeout(() => { URL.revokeObjectURL(url); el.remove(); }, 4000);
      toast(p.label + " 내역을 엑셀로 내려받았습니다.");
    } catch (e) { toast("엑셀 파일을 만들지 못했습니다.", true); }
  }

  /* 기간 고르기 → 엑셀 · PDF 보고서 */
  function outForm() {
    const ty = todayISO().slice(0, 4);
    const yOpts = Array.from(new Set(years().concat([ty]))).sort().reverse();
    const st = { kind: monF && yearF ? "m" : yearF ? "y" : "m", y: yearF || ty, m: monF || todayISO().slice(5, 7), qn: 0, from: (yearF || ty) + "-01-01", to: todayISO() };
    st.qn = Math.ceil(Number(st.m) / 3);
    const ySel = () => `<div class="form-row"><label for="sp-py">연도</label><select id="sp-py">${yOpts.map(y => `<option value="${y}"${y === st.y ? " selected" : ""}>${y}년</option>`).join("")}</select></div>`;
    const fields = () => st.kind === "m" ? ySel() + `<div class="form-row"><label for="sp-pm">월</label><select id="sp-pm">${Array.from({ length: 12 }, (_, i) => pad(i + 1)).map(m => `<option value="${m}"${m === st.m ? " selected" : ""}>${Number(m)}월</option>`).join("")}</select></div>`
      : st.kind === "q" ? ySel() + `<div class="form-row"><label for="sp-pq">분기</label><select id="sp-pq">${[1, 2, 3, 4].map(n => `<option value="${n}"${n === st.qn ? " selected" : ""}>${n}분기</option>`).join("")}</select></div>`
      : st.kind === "y" ? ySel()
      : `<div class="form-row"><label for="sp-pf">시작</label><input id="sp-pf" type="date" value="${esc(st.from)}"></div><div class="form-row"><label for="sp-pt">끝</label><input id="sp-pt" type="date" value="${esc(st.to)}"></div>`;
    const period = () => st.kind === "m" ? periodOf("m", st.y + "-" + st.m) : st.kind === "q" ? periodOf("q", st.y, st.qn) : st.kind === "y" ? periodOf("y", st.y) : periodOf("r", st.from, st.to);
    openModal(`<h3>보고서 · 엑셀</h3>
      <div class="seg sp-pk" role="group" aria-label="기간 단위">${[["m", "월"], ["q", "분기"], ["y", "연"], ["r", "기간"]].map(([k, lb]) => `<button type="button" class="seg-btn" data-pk="${k}" aria-pressed="${k === st.kind}">${lb}</button>`).join("")}</div>
      <div class="form-grid" id="sp-pfs"></div>
      <p class="sp-pinfo" id="sp-pinfo" aria-live="polite"></p>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="cancel">닫기</button><span class="spacer" style="flex:1"></span>
        <button type="button" class="btn btn-ghost" data-act="xlsx">${icon("down", 16)}<span>엑셀</span></button><button type="button" class="btn btn-primary" data-act="pdf">${icon("print", 16)}<span>PDF 보고서</span></button></div>`);
    const info = () => {
      const p = period(), a = agg(inPeriod(p));
      $("#sp-pinfo").textContent = `${p.label} · ${a.n ? `${a.n}건 (완료 ${a.done} · 취소 ${a.cancel} · 예정 ${a.plan})` : "내역 없음"}`;
      $$("#modal-box [data-act=xlsx], #modal-box [data-act=pdf]").forEach(b => { b.disabled = !a.n; });
    };
    const paint = () => {
      $("#sp-pfs").innerHTML = fields();
      const on = (id, fn) => { const el = $("#" + id); if (el) el.onchange = () => { fn(el.value); info(); }; };
      on("sp-py", v => { st.y = v; }); on("sp-pm", v => { st.m = v; }); on("sp-pq", v => { st.qn = Number(v); });
      on("sp-pf", v => { if (isISO(v)) st.from = v; }); on("sp-pt", v => { if (isISO(v)) st.to = v; });
      $$("#modal-box [data-pk]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.pk === st.kind)));
      info();
    };
    $$("#modal-box [data-pk]").forEach(b => b.onclick = () => { st.kind = b.dataset.pk; paint(); });
    paint();
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    $("#modal-box [data-act=xlsx]").onclick = () => exportXlsx(period());
    $("#modal-box [data-act=pdf]").onclick = () => { const p = period(); closeModal(); printDoc(reportHTML(p), TITLE + " 보고서"); };
  }

  /* ── 화면 ── */
  function stats() {
    const t = todayISO(), y = t.slice(0, 4), ym = t.slice(0, 7);
    const all = list();
    return { y, t,
      yr: agg(all.filter(r => String(r.date || "").slice(0, 4) === y)),
      prev: agg(all.filter(r => String(r.date || "").slice(0, 4) === String(+y - 1))),
      mo: agg(all.filter(r => String(r.date || "").slice(0, 7) === ym)),
      up: all.filter(r => stOf(r.status).id === "plan" && String(r.date || "") >= t).length };
  }
  function wire(root) {
    $$("[data-sp]", root).forEach(el => el.onclick = () => view(el.dataset.sp));
    $$("[data-spy]", root).forEach(b => b.onclick = () => { yearF = b.dataset.spy; monF = ""; SeMIS.renderView(); });
    $$("[data-spm]", root).forEach(b => b.onclick = () => { monF = monF === b.dataset.spm ? "" : b.dataset.spm; SeMIS.renderView(); });
    $$("[data-sps]", root).forEach(b => b.onclick = () => { stF = b.dataset.sps; SeMIS.renderView(); });
    const qi = $("#sp-q", root);
    if (qi) qi.oninput = () => {
      const v = ui.searchValue(qi.value);
      if (v === q) return;
      q = v;
      const host = qi.closest(".card");
      if (host) { ui.repaintKeep(host, tableHTML(), qi); wire(host); }
    };
  }
  function render(root) {
    ensureYear();
    const canW = SeMIS.canEdit();
    const s = stats();
    root.innerHTML = ui.head({ title: TITLE, actions: (canW ? `<button type="button" class="btn btn-primary btn-sm" id="sp-add">${icon("plus", 16)}<span>예약 등록</span></button>` : "")
        + `<button type="button" class="btn btn-ghost btn-sm" id="sp-out">${icon("down", 16)}<span>보고서 · 엑셀</span></button>` })
      + ui.stats([
        { label: "이번 달 완료", value: s.mo.done, sub: s.mo.plan ? "예정 " + s.mo.plan : "" },
        { label: s.y + "년 완료", value: s.yr.done, sub: s.prev.done ? (+s.y - 1) + "년 " + s.prev.done : "" },
        { label: s.y + "년 ULD", value: s.yr.uld, sub: "RAP " + s.yr.rap + " · RKN " + s.yr.rkn },
        { label: "평균 소요 (" + s.y + ")", value: s.yr.avg == null ? "-" : dur(s.yr.avg), sub: s.yr.minN ? s.yr.minN + "건 기준" : "" }
      ])
      + upcomingHTML()
      + `<section class="card" id="sp-card">${tableHTML()}</section>`
      + (window.SemisDocs ? SemisDocs.card(MOD) : "");
    const ad = $("#sp-add", root); if (ad) ad.onclick = () => form("");
    const ot = $("#sp-out", root); if (ot) ot.onclick = outForm;
    wire(root);
    if (window.SemisDocs) SemisDocs.wire(root, () => SeMIS.renderView());
  }

  SeMIS.registerModule(MOD, { title: TITLE, navBadge() { return stats().up || ""; }, render });
  if (window.SemisSearch) SemisSearch.register({
    id: MOD, group: TITLE, ico: "etd", module: MOD,
    items: () => list().map(r => ({ title: r.ref || TITLE, sub: [dot(r.date), stOf(r.status).label, r.agent, r.shipper].filter(Boolean).join(" · "),
      text: [r.ref, r.flight, r.agent, r.shipper, r.region, r.note], route: MOD,
      pick: () => { q = ""; stF = ""; yearF = String(r.date || "").slice(0, 4); monF = ""; }, focus: SeMIS.seekSel("data-sp", r.id) }))
  });
  window.SemisDeep = window.SemisDeep || {};
  window.SemisDeep[MOD] = () => { stF = ""; monF = ""; q = ""; yearF = null; };
  window.SemisSpBook = {
    STATUS, hm, mawb, flt, mins, dur, agg, qty, shipKey, sameCargo, dupIds, period: periodOf, rowsIn: inPeriod, monthsIn, sheets: bookSheets, xlsx: xlsxBytes, parts: bookParts, reportHTML, stats,
    setToday(t) { fixedToday = isISO(t) ? t : ""; },
    setState(o) { o = o || {}; ["yearF", "monF", "stF", "q"].forEach(k => { if (o[k] !== undefined) { if (k === "yearF") yearF = o[k]; else if (k === "monF") monF = o[k]; else if (k === "stF") stF = o[k]; else q = o[k]; } }); }
  };
})();
