/* 특별보안검색 활동보고서 게시판 — 특별보안검색 화면(js/spbook.js)의 '활동보고서' 탭.
   자료는 보안 처리 대장의 특별보안검색 기록(SeMIS.data.secCases 의 type "special") 그대로이고, 여기서는 구성 서류 · 이어진 예약과 함께 표로 보인다.
   고른 연도 · 검색어 · 거르기는 spbook.js 가 쥐고 넘겨 준다(탭을 오가도 같은 범위) */
"use strict";

(() => {
  const { esc, ui, icon } = SeMIS;
  const D = () => SeMIS.data;
  const B = () => window.SemisSpBook || null;
  const isISO = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
  const dot = (s) => (isISO(s) ? s.slice(2).replace(/-/g, ".") : String(s || ""));
  const WD = "일월화수목금토";
  const wday = (iso) => (isISO(iso) ? WD[new Date(iso + "T00:00:00Z").getUTCDay()] : "");
  const all = () => (Array.isArray(D().secCases) ? D().secCases : []).filter(c => c && c.id && c.type === "special");
  const years = () => Array.from(new Set(all().map(c => String(c.date || "").slice(0, 4)).filter(y => /^\d{4}$/.test(y))));
  const FILTERS = [["", "전체"], ["miss", "서류 미비"], ["nolink", "예약 미연결"]];

  /* 한 줄의 판정 — 구성 서류(빠진 것) · 이어진 예약. off = 사람이 '연결하지 않음'으로 둔 보고서 */
  function stateOf(c) {
    const b = B(), d = b ? b.docsOf(c) : null;
    return { d, miss: d ? b.DOCS.filter(([k]) => !d[k]) : [], ln: b ? b.linkOf(c.id) : null, off: c.sp === "none" };
  }
  const isMiss = (s) => !!s.d && s.miss.length > 0;
  const isLoose = (s) => !s.ln && !s.off;
  const hay = (c) => [c.ref, String(c.ref || "").replace(/\D/g, ""), c.flight, c.agent, c.shipper, c.region, c.uld, c.note, c.chk].join(" ").toLowerCase();
  /* o = { year, q, f } — 최근 먼저 */
  function rows(o) {
    o = o || {};
    const qq = String(o.q || "").toLowerCase();
    return all().filter(c => (!o.year || String(c.date || "").slice(0, 4) === o.year) && (!qq || hay(c).indexOf(qq) >= 0))
      .map(c => ({ c, s: stateOf(c) }))
      .filter(x => (o.f === "miss" ? isMiss(x.s) : o.f === "nolink" ? isLoose(x.s) : true))
      .sort((x, y) => String(y.c.date || "").localeCompare(String(x.c.date || "")) || String(y.c.dep || "").localeCompare(String(x.c.dep || "")));
  }
  const qtyTxt = (c) => [c.uld ? (/^\d+$/.test(String(c.uld)) ? "ULD " + c.uld : c.uld) : "", c.pcs ? c.pcs + " PCS" : ""].filter(Boolean).join(" · ") || "-";
  function bookCell(s) {
    const b = B();
    if (!s.ln) return s.off ? '<span class="cell-sub">연결 안 함</span>' : ui.chip("미연결", "amber");
    const e = b.eff(s.ln.bid), st = e ? b.STATUS.find(x => x.id === e.st) : null;
    return (st ? ui.chip(st.label, st.tone) : "") + (s.ln.auto ? ' <span class="cell-sub">자동</span>' : "");
  }
  function docsCell(c, s, dup) {
    const b = B();
    const chk = (dup ? " " + ui.chip("중복 의심", "red") : "") + (c.chk ? " " + ui.chip("확인 필요", "amber") : "");
    if (!s.d) return '<span class="cell-sub">미확인</span>' + chk;
    return (s.miss.length ? ui.chip(b.missText(s.miss), "red") : `<span class="sp-dk is-ok">${icon("check", 14)}<span>갖춤</span></span>`) + chk;
  }
  /* o = { year, years[], q, f, canAdd } */
  function tableHTML(o) {
    o = o || {};
    const b = B();
    if (!b) return ui.empty("특별보안검색 화면을 불러오지 못했습니다.");
    const f = o.f || "";
    const base = rows({ year: o.year, q: o.q });
    const n = { "": base.length, miss: base.filter(x => isMiss(x.s)).length, nolink: base.filter(x => isLoose(x.s)).length };
    const rs = f ? rows(o) : base;
    const ys = Array.from(new Set((o.years || []).concat(years()))).sort().reverse();
    const hm = b.hm;
    const dups = window.SemisCases && SemisCases.dupIds ? SemisCases.dupIds() : new Set();
    return `<div class="toolbar">${ui.search("sp-rq", "운송장 · 편명 · 대리점 · 화주 검색", o.q)}
        ${ys.length ? `<div class="seg" role="group" aria-label="연도">${[["", "전체"]].concat(ys.map(v => [v, v])).map(([v, lb]) => `<button type="button" class="seg-btn" data-spy="${esc(v)}" aria-pressed="${v === (o.year || "")}">${esc(lb)}</button>`).join("")}</div>` : ""}
        ${o.canAdd ? `<span class="spacer"></span><button type="button" class="btn btn-ghost btn-sm m-ed" id="sp-radd">${icon("plus", 16)}<span>활동보고서 등록</span></button>` : ""}</div>
      <div class="sx-types" role="group" aria-label="거르기">${FILTERS.map(([k, lb]) => `<button type="button" class="sx-type${f === k ? " on" : ""}" data-sprf="${k}" aria-pressed="${f === k}"><span>${lb}</span><b class="mono">${n[k]}</b></button>`).join("")}</div>
      <div id="sp-rlist">${rs.length ? `<div class="table-wrap"><table class="tbl sp-rtbl">
        <thead><tr><th>일자</th><th>운송장</th><th>편명</th><th>수량</th><th>대리점 · 화주</th><th>ICN 출발 – 도착</th><th>구성 서류</th><th>예약</th><th>원본</th></tr></thead>
        <tbody>${rs.map(({ c, s }) => {
          const fl = (c.files || [])[0];
          const tm = hm(c.dep) || hm(c.arr) ? (hm(c.dep) || "?") + " – " + (hm(c.arr) || "?") : "-";
          return `<tr data-spr="${esc(c.id)}" class="is-click">
          <td class="mono">${esc(dot(c.date) || "-")} <span class="sp-wd">${wday(c.date)}</span></td>
          <td class="mono" data-role="title">${esc(c.ref || "-")}</td><td class="mono">${esc(c.flight || "-")}</td><td class="sp-qty">${esc(qtyTxt(c))}</td>
          <td>${esc(c.agent || "-")}${c.shipper ? `<div class="cell-sub">${esc(c.shipper)}${c.region ? " · " + esc(c.region) : ""}</div>` : ""}</td>
          <td class="mono">${esc(tm)}</td>
          <td>${docsCell(c, s, dups.has(c.id))}</td><td>${bookCell(s)}</td>
          <td>${fl ? `<a class="nb-file sx-f" href="${esc(fl.url)}" target="_blank" rel="noopener" data-name="${esc(fl.name)}">${icon("doc", 14)}<span>${(c.files || []).length}</span></a>` : '<span class="cell-sub">없음</span>'}</td></tr>`;
        }).join("")}</tbody></table></div>`
        : ui.empty(o.q || f || o.year ? "조건에 맞는 활동보고서가 없습니다." : "등록된 활동보고서가 없습니다.")}</div>`;
  }

  if (window.SemisSearch) SemisSearch.register({
    id: "sp-rep", group: "특별보안검색 활동보고서", ico: "doc", module: "sp-book",
    items: () => all().map(c => ({ title: c.ref || "활동보고서", sub: [dot(c.date), c.flight, c.agent, c.shipper].filter(Boolean).join(" · "),
      text: [c.ref, c.flight, c.agent, c.shipper, c.note], route: "sp-book",
      pick: () => { if (B()) B().setState({ view: "rep", rq: "", rF: "", yearF: String(c.date || "").slice(0, 4), monF: "" }); }, focus: SeMIS.seekSel("data-spr", c.id) }))
  });
  window.SemisSpRep = { all, years, rows, stateOf, tableHTML, FILTERS };
})();
