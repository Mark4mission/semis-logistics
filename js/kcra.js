/* 상용화주 · RA — 지정 현황, 보안검색업무 협약(계약 · 협약 화면 연결), 현장점검, 월별 반입 통계.
   SeMIS.data.kcra = { asOf, list[{ id, name, alias[](협약 상대방 대조용 별칭), kind(상용화주|RA), code(협약 번호), site, desig, desigDate, until, lastCheck, note }],
     stats{ title, cols[], rows[{ m("YYYY-MM"), v[] }], unit, note } } — 업체 · 수치는 공용 DB 에만.
   특별보안검색 관리 메뉴 묶음의 한 탭. 기준일(asOf)은 목록 · 통계를 고칠 때마다 그 날로 */
"use strict";

(() => {
  const { $, $$, esc, toast, openModal, closeModal, confirmModal, ui, icon } = SeMIS;
  const MOD = "kc-ra";
  const TITLE = "상용화주 · RA";
  const D = () => SeMIS.data;
  const K = () => { const v = D().kcra; return v && typeof v === "object" && !Array.isArray(v) ? v : {}; };
  const list = () => (Array.isArray(K().list) ? K().list : []).filter(Boolean);
  const isISO = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
  const dot = (s) => (isISO(s) ? s.slice(2).replace(/-/g, ".") : String(s || ""));
  const norm = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  const uid = () => "kc" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  let fixedToday = "";
  const todayISO = () => fixedToday || (() => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); })();
  const dayDiff = (a, b) => Math.round((new Date(b + "T00:00:00Z") - new Date(a + "T00:00:00Z")) / 864e5);

  if (window.SemisDocs) SemisDocs.define(MOD, [
    { id: "agree", label: "보안검색업무 협약 · 운영절차서", short: "협약 · 운영절차" }, { id: "desig", label: "상용화주 지정" }, { id: "check", label: "현장점검" },
    { id: "std", label: "보안기준 · 절차" }, { id: "stats", label: "통계" }, { id: "misc", label: "기타" }
  ]);

  /* 협약 — 계약 · 협약 화면의 상용화주 협약 중 상대방 이름이 같은 것 */
  const keyName = (s) => norm(s).replace(/[()㈜\s]/g, "").replace(/주식회사|코리아/g, "").toLowerCase();
  function agreementOf(k) {
    const cs = window.SemisContracts ? SemisContracts.list() : (Array.isArray(D().contracts) ? D().contracts : []);
    const kn = keyName(k.name), alias = (k.alias || []).map(keyName);
    return cs.find(c => /상용화주/.test(c.title || "") && [kn].concat(alias).some(n => n && (keyName(c.party).indexOf(n) >= 0 || n.indexOf(keyName(c.party)) >= 0))) || null;
  }
  function agreeChip(c) {
    if (!c) return ui.chip("협약 없음", "red");
    const s = window.SemisContracts ? SemisContracts.state(c) : { label: "등록", tone: "gray" };
    return ui.chip(s.label, s.tone);
  }
  const docsOf = (k) => (window.SemisDocs ? SemisDocs.list(MOD).filter(d => keyName(d.org) && keyName(d.org) === keyName(k.name)) : []);
  const lastCheckOf = (k) => {
    const ds = docsOf(k).filter(d => d.grp === "check" && isISO(d.date)).map(d => d.date);
    return [k.lastCheck].concat(ds).filter(isISO).sort().pop() || "";
  };

  const KINDS = ["상용화주", "RA"];
  const kindOf = (k) => (k.kind === "RA" ? "RA" : "상용화주");
  let kindF = "";
  function listHTML(canW) {
    const all = list();
    if (!all.length) return ui.empty("등록된 업체가 없습니다.");
    const ls = kindF ? all.filter(k => kindOf(k) === kindF) : all;
    const seg = `<div class="toolbar"><div class="seg" role="group" aria-label="구분">${[["", "전체"]].concat(KINDS.map(x => [x, x])).map(([v, lb]) =>
      `<button type="button" class="seg-btn" data-kck="${esc(v)}" aria-pressed="${v === kindF}">${esc(lb)} <b class="mono">${v ? all.filter(k => kindOf(k) === v).length : all.length}</b></button>`).join("")}</div></div>`;
    if (!ls.length) return seg + ui.empty("등록된 " + kindF + "가 없습니다.");
    return seg + `<div class="table-wrap"><table class="tbl kc-tbl">
      <thead><tr><th>업체</th><th>구분</th><th>협약 번호</th><th>협약 기간</th><th>지정</th><th>최근 현장점검</th><th>문서</th></tr></thead>
      <tbody>${ls.map(k => { const c = agreementOf(k); const lc = lastCheckOf(k); const old = lc && dayDiff(lc, todayISO()) > 365; return `<tr data-kc="${esc(k.id)}" class="is-click">
        <td data-role="title"><b>${esc(k.name)}</b>${k.site ? `<div class="cell-sub">${esc(k.site)}</div>` : ""}</td>
        <td>${ui.chip(kindOf(k), kindOf(k) === "RA" ? "blue" : "gray")}</td>
        <td class="mono">${esc(k.code || "-")}</td>
        <td>${c ? `<span class="mono">${esc(dot(c.from) || "")}~${esc(dot(c.to) || "")}</span> ` : ""}${agreeChip(c)}</td>
        <td>${k.desig || k.desigDate ? `<span class="cell-sub">${esc([k.desig, dot(k.desigDate)].filter(Boolean).join(" · "))}</span>` : '<span class="cell-sub">-</span>'}</td>
        <td>${lc ? `<span class="mono">${esc(dot(lc))}</span>${old ? " " + ui.chip("1년 경과", "amber") : ""}` : ui.chip("기록 없음", "gray")}</td>
        <td class="mono">${docsOf(k).length || "-"}</td></tr>`; }).join("")}</tbody></table></div>`;
  }
  /* ── 월별 반입 통계 — 연도별로 보고 월 한 줄씩 넣는다. 마지막 칸 이름이 '합계'면 앞 칸들의 합으로 채운다.
     월이 "YYYY-MM" 이 아닌 줄이 섞인 옛 자료는 연도로 나누지 않고 그대로 보이기만 한다 ── */
  const YM = /^\d{4}-\d{2}$/;
  const pad = (n) => String(n).padStart(2, "0");
  let statY = "";
  const statOf = () => { const st = K().stats; return st && Array.isArray(st.rows) && Array.isArray(st.cols) ? st : null; };
  const sumCol = (cols) => (cols.length > 1 && /합계$/.test(String(cols[cols.length - 1])) ? cols.length - 1 : -1);
  const statDated = (st) => st.rows.every(r => r && YM.test(String(r.m || "")));
  const statYears = (st) => Array.from(new Set(st.rows.map(r => String(r.m).slice(0, 4)))).sort().reverse();
  /* 지금 보는 연도의 줄(월 순) — 연도로 나눌 수 없으면 전체 */
  function statRows() {
    const st = statOf();
    if (!st) return [];
    if (!statDated(st)) return st.rows.slice();
    const ys = statYears(st);
    if (ys.indexOf(statY) < 0) statY = ys[0] || "";
    return st.rows.filter(r => String(r.m).slice(0, 4) === statY).sort((a, b) => String(a.m).localeCompare(String(b.m)));
  }
  function statsHTML(canW) {
    const st = statOf();
    if (!st || (!st.rows.length && !canW)) return "";
    const cols = st.cols, dated = statDated(st), rows = statRows(), ys = dated ? statYears(st) : [];
    const tot = cols.map((c, i) => rows.reduce((a, r) => a + (Number((r.v || [])[i]) || 0), 0));
    const mx = Math.max(1, ...rows.map(r => Number((r.v || [])[cols.length - 1]) || 0));
    const title = dated && statY ? String(st.title || "상용화주 반입 통계").replace(/^\d{4}(?=\s)/, statY) : (st.title || "상용화주 반입 통계");
    const edit = canW && dated;
    return `<section class="card" id="kc-stats"><div class="card-title">${icon("grid", 18)}<span>${esc(title)}</span>${st.unit ? `<small class="cell-sub">${esc(st.unit)}</small>` : ""}
        ${ys.length > 1 || edit ? '<span class="spacer"></span>' : ""}${ys.length > 1 ? `<div class="seg" role="group" aria-label="연도">${ys.map(y => `<button type="button" class="seg-btn" data-kcy="${esc(y)}" aria-pressed="${y === statY}">${esc(y)}</button>`).join("")}</div>` : ""}
        ${edit ? `<button type="button" class="link-btn m-ed" id="kc-sadd">${icon("plus", 14)}<span>월 입력</span></button>` : ""}</div>
      ${!rows.length ? ui.empty("입력된 월이 없습니다.") : `<div class="table-wrap"><table class="tbl kc-stat"><thead><tr><th>월</th>${cols.map(c => `<th>${esc(c)}</th>`).join("")}<th aria-label="막대"></th></tr></thead>
      <tbody>${rows.map(r => { const v = r.v || []; const last = Number(v[cols.length - 1]) || 0; return `<tr${edit ? ` data-kcm="${esc(r.m)}" class="is-click"` : ""}><td class="mono">${esc(r.m)}</td>${cols.map((c, i) => `<td class="mono">${esc(v[i] == null ? "-" : v[i])}</td>`).join("")}
        <td class="kc-bar"><i style="width:${Math.round(last / mx * 100)}%"></i></td></tr>`; }).join("")}</tbody>
      <tfoot><tr><td>합계</td>${tot.map(x => `<td class="mono"><b>${x}</b></td>`).join("")}<td></td></tr><tr><td>월 평균</td>${tot.map(x => `<td class="mono">${Math.round(x / rows.length)}</td>`).join("")}<td></td></tr></tfoot></table></div>`}
      ${st.note ? `<p class="pn-note">${esc(st.note)}</p>` : ""}</section>`;
  }
  /* 다음에 넣을 월 = 가장 늦은 월의 다음 달(이번 달을 넘지 않게) */
  function nextMonth(st) {
    const ym0 = todayISO().slice(0, 7);
    const last = st.rows.map(r => String(r.m)).filter(m => YM.test(m)).sort().pop();
    if (!last) return ym0;
    let y = +last.slice(0, 4), m = +last.slice(5, 7) + 1;
    if (m > 12) { m = 1; y++; }
    const nx = y + "-" + pad(m);
    return nx > ym0 ? ym0 : nx;
  }
  function statForm(m) {
    if (!SeMIS.canEdit()) return;
    const kv = K(), st = statOf();
    if (!st || !statDated(st)) return;
    const cols = st.cols, sc = sumCol(cols);
    const cur = m ? st.rows.find(r => r.m === m) || null : null;
    const ym = cur ? cur.m : nextMonth(st);
    const unit = st.unit ? " (" + st.unit + ")" : "";
    openModal(`<h3>${cur ? "월 통계 수정" : "월 통계 입력"}</h3>
      <div class="form-grid"><div class="form-row"><label for="ks-y">연도</label><input id="ks-y" type="number" min="2000" max="2100" step="1" inputmode="numeric" value="${esc(ym.slice(0, 4))}"${cur ? " disabled" : ""}></div>
        <div class="form-row"><label for="ks-m">월</label><select id="ks-m"${cur ? " disabled" : ""}>${Array.from({ length: 12 }, (_, i) => pad(i + 1)).map(x => `<option value="${x}"${x === ym.slice(5, 7) ? " selected" : ""}>${Number(x)}월</option>`).join("")}</select></div></div>
      <div class="form-grid">${cols.map((c, i) => (i === sc ? "" : `<div class="form-row"><label for="ks-v${i}">${esc(c + unit)}</label><input id="ks-v${i}" type="number" min="0" max="999999" step="1" inputmode="numeric" value="${esc(cur && cur.v && cur.v[i] != null ? cur.v[i] : "")}"></div>`)).join("")}</div>
      ${sc >= 0 ? `<p class="pn-note" id="ks-sum" aria-live="polite"></p>` : ""}
      <div class="modal-actions">${cur ? '<button type="button" class="link-btn danger" data-act="del">삭제</button><span class="spacer" style="flex:1"></span>' : ""}
        <button type="button" class="btn btn-ghost" data-act="cancel">취소</button><button type="button" class="btn btn-primary" data-act="ok">저장</button></div>`);
    const val = (i) => { const el = $("#ks-v" + i); const n = el ? parseInt(el.value, 10) : NaN; return n >= 0 ? n : null; };
    const vals = () => cols.map((c, i) => (i === sc ? null : val(i)));
    const sumOf = (vs) => vs.reduce((a, x, i) => (i === sc ? a : a + (x || 0)), 0);
    const paintSum = () => { const el = $("#ks-sum"); if (el) el.textContent = cols[sc] + " " + sumOf(vals()) + (st.unit ? " " + st.unit : ""); };
    cols.forEach((c, i) => { const el = $("#ks-v" + i); if (el) el.oninput = paintSum; });
    paintSum();
    const done = (msg) => { kv.asOf = todayISO(); D().kcra = kv; SeMIS.save(); closeModal(); toast(msg); SeMIS.renderView(); };
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    const del = $("#modal-box [data-act=del]");
    if (del) del.onclick = () => confirmModal(cur.m + " 통계를 지울까요?", () => { st.rows = st.rows.filter(r => r !== cur); done("지웠습니다."); });
    $("#modal-box [data-act=ok]").onclick = () => {
      const y = parseInt($("#ks-y").value, 10), key = cur ? cur.m : y + "-" + $("#ks-m").value;
      if (!YM.test(key) || y < 2000 || y > 2100) { toast("연도를 확인하세요.", true); return; }
      const vs = vals();
      if (!vs.some((x, i) => i !== sc && x != null)) { toast("수치를 입력하세요.", true); return; }
      if (!cur && st.rows.some(r => r.m === key)) { toast("이미 있는 월입니다. 표에서 그 줄을 눌러 고치세요.", true); return; }
      const v = vs.map((x, i) => (i === sc ? sumOf(vs) : x || 0));
      if (cur) cur.v = v; else st.rows.push({ m: key, v });
      st.rows.sort((a, b) => String(a.m).localeCompare(String(b.m)));
      statY = key.slice(0, 4);
      done("저장했습니다.");
    };
  }

  function view(id) {
    const k = list().find(x => x.id === id);
    if (!k) return;
    const c = agreementOf(k);
    const canW = SeMIS.canEdit();
    const ds = docsOf(k);
    openModal(`<h3>${esc(k.name)} <small class="au-mh">${esc(k.kind || "상용화주")}</small></h3>
      <dl class="pn-dl">
        ${k.site ? `<div><dt>터미널 · 지역</dt><dd>${esc(k.site)}</dd></div>` : ""}
        <div><dt>협약</dt><dd>${c ? `${esc(c.title)} · <span class="mono">${esc(dot(c.from))}~${esc(dot(c.to))}</span> ${agreeChip(c)}` : "계약 · 협약에 협약 없음"}</dd></div>
        <div><dt>협약 번호</dt><dd class="mono">${esc(k.code || "-")}</dd></div>
        <div><dt>지정</dt><dd>${esc([k.desig, dot(k.desigDate), k.until ? "유효 " + dot(k.until) : ""].filter(Boolean).join(" · ") || "-")}</dd></div>
        <div><dt>최근 현장점검</dt><dd class="mono">${esc(dot(lastCheckOf(k)) || "-")}</dd></div>
        ${k.note ? `<div><dt>비고</dt><dd>${esc(k.note)}</dd></div>` : ""}
      </dl>
      ${ds.length ? `<div class="form-row"><label>문서</label><ul class="dk-list">${ds.map(d => `<li class="dk-row"><span class="dk-ext mono">${esc(SemisDocs.labelOf(MOD, d.grp).slice(0, 2))}</span><div class="dk-main"><div class="dk-t">${(d.files || [])[0] ? `<a class="nb-file" href="${esc(d.files[0].url)}" target="_blank" rel="noopener" data-name="${esc(d.files[0].name)}">${esc(d.title)}</a>` : esc(d.title)}</div><div class="dk-meta">${esc(dot(d.date))}</div></div></li>`).join("")}</ul></div>` : ""}
      <div class="modal-actions">${canW ? '<button type="button" class="link-btn" data-act="edit">수정</button><span class="spacer" style="flex:1"></span>' : ""}<button type="button" class="btn btn-ghost" data-act="cancel">닫기</button></div>`, { wide: true });
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    const e = $("#modal-box [data-act=edit]"); if (e) e.onclick = () => form(id);
  }
  function form(id) {
    if (!SeMIS.canEdit()) return;
    const k = id ? list().find(x => x.id === id) : null;
    const v = Object.assign({ name: "", kind: "상용화주", code: "", site: "", desig: "", desigDate: "", until: "", lastCheck: "", note: "" }, k || {});
    const f = (key, lb, type) => `<div class="form-row"><label for="kf-${key}">${lb}</label><input id="kf-${key}" ${type ? `type="${type}"` : 'maxlength="120" autocomplete="off"'} value="${esc(v[key])}"></div>`;
    openModal(`<h3>${k ? "업체 수정" : "업체 추가"}</h3>
      <div class="form-grid">${f("name", "업체명")}<div class="form-row"><label for="kf-kind">구분</label><select id="kf-kind">${["상용화주", "RA"].map(x => `<option ${v.kind === x ? "selected" : ""}>${x}</option>`).join("")}</select></div></div>
      <div class="form-grid">${f("code", "협약 번호")}${f("site", "터미널 · 지역")}</div>
      <div class="form-grid">${f("desig", "지정 근거 · 번호")}${f("desigDate", "지정일", "date")}</div>
      <div class="form-grid">${f("until", "지정 유효기한", "date")}${f("lastCheck", "최근 현장점검", "date")}</div>
      ${f("note", "비고")}
      <div class="modal-actions">${k ? '<button type="button" class="link-btn danger" data-act="del">삭제</button><span class="spacer" style="flex:1"></span>' : ""}
        <button type="button" class="btn btn-ghost" data-act="cancel">취소</button><button type="button" class="btn btn-primary" data-act="ok">저장</button></div>`, { wide: true });
    $("#modal-box [data-act=cancel]").onclick = closeModal;
    const del = $("#modal-box [data-act=del]");
    if (del) del.onclick = () => confirmModal(k.name + "을(를) 목록에서 삭제할까요?", () => { const kv = K(); kv.list = list().filter(x => x !== k); kv.asOf = todayISO(); D().kcra = kv; SeMIS.save(); SeMIS.renderView(); });
    $("#modal-box [data-act=ok]").onclick = () => {
      const rec = { kind: $("#kf-kind").value };
      ["name", "code", "site", "desig", "note"].forEach(x => { rec[x] = norm($("#kf-" + x).value); });
      ["desigDate", "until", "lastCheck"].forEach(x => { rec[x] = $("#kf-" + x).value || ""; });
      if (!rec.name) { toast("업체명을 입력하세요.", true); return; }
      const kv = K();
      if (!Array.isArray(kv.list)) kv.list = [];
      if (k) Object.assign(k, rec); else kv.list.push(Object.assign({ id: uid() }, rec));
      kv.asOf = todayISO();
      D().kcra = kv;
      SeMIS.save(); closeModal(); toast("저장했습니다."); SeMIS.renderView();
    };
  }

  function stats() {
    const ls = list();
    const ag = ls.map(agreementOf);
    const valid = ag.filter(c => c && (!window.SemisContracts || SemisContracts.state(c).k !== "exp")).length;
    const checks = ls.map(lastCheckOf).filter(isISO).sort();
    /* 월 평균 = 지금 보는 연도(기본 최근 연도) 기준 */
    const st = statOf(), rows = statRows();
    const avg = st && rows.length ? Math.round(rows.reduce((a, r) => a + (Number((r.v || [])[st.cols.length - 1]) || 0), 0) / rows.length) : null;
    return { n: ls.length, ra: ls.filter(k => kindOf(k) === "RA").length, valid, last: checks.pop() || "", noCheck: ls.filter(k => !lastCheckOf(k)).length,
      avg, avgY: st && statDated(st) ? statY : "", avgN: rows.length, unit: st && st.unit ? st.unit : "" };
  }
  function render(root) {
    const canW = SeMIS.canEdit();
    const t = stats();
    root.innerHTML = ui.head({ title: TITLE, meta: K().asOf ? "기준 " + dot(K().asOf) : "", actions: canW ? `<button type="button" class="btn btn-primary btn-sm" id="kc-add">${icon("plus", 16)}<span>업체 추가</span></button>` : "" })
      + ui.stats([
        { label: t.ra ? "상용화주 · RA" : "상용화주", value: t.n, sub: t.ra ? "상용화주 " + (t.n - t.ra) + " · RA " + t.ra : "" },
        { label: "협약 유효", value: t.n ? t.valid + "/" + t.n : "-", tone: t.valid < t.n ? "warn" : "ok" },
        { label: "최근 현장점검", value: t.last ? dot(t.last) : "-", sub: t.noCheck ? "기록 없음 " + t.noCheck + "곳" : "" },
        { label: "월 평균 반입", value: t.avg == null ? "-" : t.avg, sub: t.avg == null ? "" : [t.avgY ? t.avgY + "년 " + t.avgN + "개월" : "", t.unit || "차량 대수"].filter(Boolean).join(" · ") }
      ])
      + `<section class="card" id="kc-card">${listHTML(canW)}</section>` + statsHTML(canW)
      + (window.SemisDocs ? SemisDocs.card(MOD) : "");
    const ad = $("#kc-add", root); if (ad) ad.onclick = () => form("");
    $$("[data-kc]", root).forEach(el => el.onclick = () => view(el.dataset.kc));
    $$("[data-kck]", root).forEach(b => b.onclick = () => { kindF = b.dataset.kck; SeMIS.renderView(); });
    $$("[data-kcy]", root).forEach(b => b.onclick = () => { statY = b.dataset.kcy; SeMIS.renderView(); });
    $$("[data-kcm]", root).forEach(el => el.onclick = () => statForm(el.dataset.kcm));
    const sa = $("#kc-sadd", root); if (sa) sa.onclick = () => statForm("");
    if (window.SemisDocs) SemisDocs.wire(root, () => SeMIS.renderView());
  }

  SeMIS.registerModule(MOD, { title: TITLE, render });
  if (window.SemisSearch) SemisSearch.register({
    id: MOD, group: TITLE, ico: "doc", module: MOD,
    items: () => list().map(k => ({ title: k.name, sub: [k.kind, k.code].filter(Boolean).join(" · "), text: [k.name, k.code, k.site], route: MOD, focus: SeMIS.seekSel("data-kc", k.id) }))
  });

  function evidence(mid) {
    const t = stats();
    if (!t.n) return { ok: false, text: "상용화주 없음" };
    if (mid === "6.5.1") {
      const s = K().stats;
      return s && (s.rows || []).length ? { ok: true, text: "월별 반입 통계 " + s.rows.length + "개월" } : { ok: false, text: "통계 없음" };
    }
    const doc = window.SemisDocs ? SemisDocs.evid(MOD, ["agree", "desig"]) : { ok: false };
    return { ok: t.valid === t.n && doc.ok, text: "협약 유효 " + t.valid + "/" + t.n + (t.last ? " · 현장점검 " + dot(t.last) : "") };
  }
  window.SemisEvidence = window.SemisEvidence || {};
  window.SemisEvidence[MOD] = evidence;
  window.SemisKcra = { stats, agreementOf, lastCheckOf, statRows, statForm, setToday(t) { fixedToday = isISO(t) ? t : ""; },
    setState(o) { o = o || {}; if (o.kindF !== undefined) kindF = o.kindF; if (o.statY !== undefined) statY = o.statY; } };
})();
