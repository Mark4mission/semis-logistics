/* 규정 관리 — 항공보안(reg-sec) · 안전관리(reg-safety) · 위험물 기준(reg-dg) 규정 열람(PDF · 외부 링크)과 개정 아이디어 노트(열람 mgr+, 편집 hq+).
   DATA.regulations = [{ id, scope: "sec"|"safety"|"dg", title, rev, date, org, lang, linkUrl, fileUrl, fileName,
     diffUrl, diffName(신구대조표 PDF, 선택), note, ideas: [{ id, loc, kind, content, status, author, created }], updated }] */
"use strict";

(() => {
  const { $, $$, esc, toast, openModal, closeModal, confirmModal } = SeMIS;
  const D = () => SeMIS.data;
  const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  const SCOPES = {
    sec: { route: "reg-sec", title: "항공보안 규정", icon: "📘",
           desc: "화물 보안 관련 법령 · 자체 보안규정",
           orgPh: "예: CYB0xx / 국토교통부 / 화물서비스팀" },
    safety: { route: "reg-safety", title: "안전관리 규정", icon: "🦺",
           desc: "표준업무절차 · 교범 · 품질/안전 절차서",
           orgPh: "예: CYB027 / 화물서비스팀" },
    dg: { route: "reg-dg", title: "위험물(DG) 기준", icon: "☢️",
           desc: "위험물 교범 · 취급 기준",
           orgPh: "예: CYA002 / 화물서비스팀" }
  };
  const SHORT = { sec: "항공보안", safety: "안전관리", dg: "위험물" };
  const PDF_MAX = 25 * 1024 * 1024;
  const LANGS = ["", "국문", "영문", "국·영문"];
  const IDEA_KINDS = ["신규", "변경", "삭제"];
  const IDEA_STATUS = ["검토중", "반영완료", "보류"];
  const KIND_BADGE = { "신규": "badge-green", "변경": "badge-amber", "삭제": "badge-red" };
  const ST_BADGE = { "검토중": "badge-blue", "반영완료": "badge-green", "보류": "badge-gray" };

  const list = () => (Array.isArray(D().regulations) ? D().regulations : []);
  const byScope = (scope) => list().filter(r => r && r.scope === scope);
  const ideasOf = (r) => (r && Array.isArray(r.ideas) ? r.ideas : []);
  const canSeeIdeas = () => SeMIS.roleRank() >= 2;   // 내부 검토 자료: 화물팀 관리자 이상

  let query = { sec: "", safety: "", dg: "" };

  function stats(scope) {
    const l = byScope(scope);
    return {
      total: l.length,
      pdf: l.filter(r => r.fileUrl).length,
      link: l.filter(r => r.linkUrl).length,
      latest: l.reduce((mx, r) => (r.date && r.date > mx ? r.date : mx), ""),
      ideas: l.reduce((n, r) => n + ideasOf(r).length, 0),
      open: l.reduce((n, r) => n + ideasOf(r).filter(i => i.status === "검토중").length, 0)
    };
  }
  /* 검색 — 낱말마다 모두 들어 있어야(통합 검색과 같은 방식). 원문 · 신구대조표 파일명 포함 */
  const termsOf = (q) => String(q || "").trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5);
  const hayOf = (r) => [r.title, r.rev, r.org, r.note, r.lang, r.fileName, r.diffName, r.date].map(v => String(v || "")).join(" \n ").toLowerCase();
  const matchQ = (r, q) => { const ts = termsOf(q); return !ts.length || ts.every(t => hayOf(r).indexOf(t) >= 0); };
  const reEsc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  function mark(text, ts) {
    const v = String(text == null ? "" : text);
    if (!ts.length) return esc(v);
    const re = new RegExp("(" + ts.map(reEsc).join("|") + ")", "gi");
    return v.split(re).map((p, i) => (i % 2 ? '<mark class="dk-hl">' + esc(p) + "</mark>" : esc(p))).join("");
  }
  const docsOn = (scope) => !!window.SemisDocs && (SemisDocs.list(SCOPES[scope].route).length > 0 || SeMIS.canEdit());
  function filtered(scope) {
    const q = query[scope] || "";
    return byScope(scope).filter(r => matchQ(r, q))
      .sort((a, b) => String(a.org || "힣").localeCompare(String(b.org || "힣"), "ko")
        || String(a.title).localeCompare(String(b.title), "ko"));
  }

  async function uploadPdf(file, prefix, cb) {
    if (!file) return;
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name || "");
    if (!isPdf) { toast("PDF 파일만 업로드할 수 있습니다.", true); return; }
    if (file.size > PDF_MAX) { toast(file.name + ": 25MB를 초과합니다.", true); return; }
    if (!window.SemisSync || typeof fetch === "undefined") { toast("오프라인에서는 업로드할 수 없습니다.", true); return; }
    toast("업로드 중: " + file.name);
    try {
      const up = await SemisSync.uploadFile(file, prefix);
      cb({ url: up.url, name: file.name });
      toast("업로드되었습니다: " + file.name);
    } catch (e) { toast("업로드 실패 — 네트워크를 확인하세요.", true); }
  }

  function viewPdf(url, title) {
    openModal(`
      <h3 style="display:flex;align-items:center;gap:8px">📄 <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(title)}</span></h3>
      <iframe class="reg-pdf-frame" src="${esc(url)}" title="${esc(title)}"></iframe>
      <div class="modal-actions">
        <a class="btn btn-ghost" href="${esc(url)}" target="_blank" rel="noopener">새 탭에서 열기 ↗</a>
        <button class="btn btn-primary" id="rg-view-close">닫기</button>
      </div>`, { wide: true });
    $("#rg-view-close").onclick = closeModal;
  }

  function regForm(scope, id) {
    const sc = SCOPES[scope];
    const x = id ? list().find(r => r.id === id) : null;
    let file = x && x.fileUrl ? { url: x.fileUrl, name: x.fileName || "규정.pdf" } : null;
    let diff = x && x.diffUrl ? { url: x.diffUrl, name: x.diffName || "신구대조표.pdf" } : null;

    openModal(`
      <h3>${x ? "규정 수정" : "규정 등록"} <span class="badge badge-gray">${esc(sc.title)}</span></h3>
      <div class="form-row"><label>규정명 (제목)</label>
        <input id="rg-title" value="${esc(x ? x.title : "")}" maxlength="120" placeholder="예: 화물 표준업무절차 (CSOP)"></div>
      <div class="form-grid">
        <div class="form-row"><label>버전 (Revision)</label>
          <input id="rg-rev" value="${esc(x ? x.rev || "" : "")}" maxlength="30" placeholder="예: Rev.03 / 제4차 개정"></div>
        <div class="form-row"><label>제·개정일자</label>
          <input type="date" id="rg-date" value="${esc(x ? x.date || "" : "")}"></div>
      </div>
      <div class="form-grid">
        <div class="form-row"><label>관리번호 / 주관부서</label>
          <input id="rg-org" value="${esc(x ? x.org || "" : "")}" maxlength="80" placeholder="${esc(sc.orgPh)}"></div>
        <div class="form-row"><label>언어</label>
          <select id="rg-lang">${LANGS.map(l =>
            `<option value="${esc(l)}" ${(x ? x.lang || "" : "") === l ? "selected" : ""}>${esc(l || "(지정 안 함)")}</option>`).join("")}</select></div>
      </div>
      <div class="form-row"><label>규정 링크 (URL)</label>
        <input id="rg-link" value="${esc(x ? x.linkUrl || "" : "")}" maxlength="500" placeholder="https:// — 법제처 · Drive 등 원문 링크">
        <div class="form-hint">링크 또는 PDF 중 하나 이상</div></div>
      <div class="form-row"><label>규정 원문 PDF</label>
        <div id="rg-file-box" class="nb-files-view"></div>
        <label class="btn btn-ghost btn-sm" style="cursor:pointer;align-self:flex-start">📄 PDF 업로드 (25MB 이하)
          <input type="file" id="rg-file" accept="application/pdf,.pdf" style="display:none"></label></div>
      <div class="form-row"><label>신구대조표 PDF (선택)</label>
        <div id="rg-diff-box" class="nb-files-view"></div>
        <label class="btn btn-ghost btn-sm" style="cursor:pointer;align-self:flex-start">📑 신구대조표 업로드
          <input type="file" id="rg-diff" accept="application/pdf,.pdf" style="display:none"></label></div>
      <div class="form-row"><label>비고</label>
        <input id="rg-note" value="${esc(x ? x.note || "" : "")}" maxlength="200" placeholder="적용 범위, 관련 근거 등"></div>
      <div class="modal-actions">
        ${x && SeMIS.canDelete() ? '<button class="btn btn-danger" id="rg-del" style="margin-right:auto">삭제</button>' : ""}
        <button class="btn btn-ghost" id="rg-cancel">취소</button>
        <button class="btn btn-primary" id="rg-save">저장</button>
      </div>`, { wide: true });

    const chip = (f, rmId) => f
      ? `<span class="nb-file">📄 ${esc(f.name)} <button type="button" class="mt-btn danger" id="${rmId}" title="첨부 제거">✕</button></span>`
      : '<span class="form-hint">업로드된 파일이 없습니다.</span>';
    const renderFiles = () => {
      $("#rg-file-box").innerHTML = chip(file, "rg-file-rm");
      if (file && $("#rg-file-rm")) $("#rg-file-rm").onclick = () => { file = null; renderFiles(); };
      $("#rg-diff-box").innerHTML = chip(diff, "rg-diff-rm");
      if (diff && $("#rg-diff-rm")) $("#rg-diff-rm").onclick = () => { diff = null; renderFiles(); };
    };
    renderFiles();
    $("#rg-file").onchange = (e) => {
      const f = e.target.files[0]; e.target.value = "";
      uploadPdf(f, "regs", (up) => { file = up; renderFiles(); });
    };
    $("#rg-diff").onchange = (e) => {
      const f = e.target.files[0]; e.target.value = "";
      uploadPdf(f, "regs-diff", (up) => { diff = up; renderFiles(); });
    };

    $("#rg-cancel").onclick = closeModal;
    if (x && $("#rg-del")) $("#rg-del").onclick = () =>
      confirmModal(`규정 "${x.title}"을(를) 삭제하시겠습니까? 개정 아이디어 노트도 함께 삭제됩니다.`, () => {
        D().regulations = list().filter(r => r.id !== x.id);
        SeMIS.save(); closeModal(); SeMIS.renderView(); toast("삭제되었습니다.");
      });
    $("#rg-save").onclick = () => {
      const title = $("#rg-title").value.trim();
      if (!title) { toast("규정명을 입력하세요.", true); return; }
      const linkUrl = $("#rg-link").value.trim();
      if (linkUrl && !/^https?:\/\/.+/.test(linkUrl)) { toast("올바른 링크(https://...)를 입력하세요.", true); return; }
      const rec = {
        title, rev: $("#rg-rev").value.trim(), date: $("#rg-date").value,
        org: $("#rg-org").value.trim(), lang: $("#rg-lang").value, linkUrl,
        fileUrl: file ? file.url : "", fileName: file ? file.name : "",
        diffUrl: diff ? diff.url : "", diffName: diff ? diff.name : "",
        note: $("#rg-note").value.trim(), updated: new Date().toISOString()
      };
      let saved;
      if (x) { Object.assign(x, rec); saved = x; }
      else { saved = Object.assign({ id: uid("rg"), scope, ideas: [] }, rec); D().regulations.push(saved); }
      /* 검색어가 걸린 채로 저장하면 방금 저장한 규정이 목록에서 빠져 사라진 것처럼 보인다 → 검색어에 안 걸리면 검색어를 풀고 알린다 */
      const cleared = !!query[scope] && !matchQ(saved, query[scope].toLowerCase());
      if (cleared) query[scope] = "";
      SeMIS.save(); closeModal(); SeMIS.renderView();
      toast(cleared ? "저장되었습니다. 검색어를 지우고 전체 목록을 표시합니다." : "저장되었습니다.");
    };
  }

  /* 개정 아이디어 노트 — 열람 mgr+ · 편집 hq+ */
  function ideaList(regId) {
    const r = list().find(v => v.id === regId);
    if (!r) return;
    const canWrite = SeMIS.canEdit();
    const notes = ideasOf(r).slice().sort((a, b) => String(b.created).localeCompare(String(a.created)));
    openModal(`
      <h3 style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">개정 아이디어 노트
        <span class="badge badge-gray" style="max-width:100%;overflow:hidden;text-overflow:ellipsis">${esc(r.title)}${r.rev ? " · " + esc(r.rev) : ""}</span></h3>
      ${canWrite ? '<button class="btn btn-primary btn-sm" id="rg-idea-add" style="margin-bottom:10px">+ 아이디어 추가</button>' : ""}
      <div id="rg-idea-list">
        ${notes.length ? notes.map(n => `
          <div class="reg-idea">
            <div class="reg-idea-head">
              <span class="badge ${KIND_BADGE[n.kind] || "badge-gray"}">${esc(n.kind || "변경")}</span>
              <span class="badge ${ST_BADGE[n.status] || "badge-blue"}">${esc(n.status || "검토중")}</span>
              ${n.loc ? `<span class="reg-idea-loc">${esc(n.loc)}</span>` : ""}
              <span class="spacer"></span>
              ${canWrite ? `<button type="button" class="mt-btn" data-iedit="${esc(n.id)}" aria-label="수정" title="수정">${SeMIS.icon("edit", 15)}</button>
                <button type="button" class="mt-btn danger" data-idel="${esc(n.id)}" aria-label="삭제" title="삭제">${SeMIS.icon("x", 15)}</button>` : ""}
            </div>
            <div class="reg-idea-body">${esc(n.content).replace(/\n/g, "<br>")}</div>
            <div class="reg-idea-meta">${esc(n.author || "")} · ${esc(String(n.created || "").slice(0, 10))}</div>
          </div>`).join("") : '<div class="empty">등록된 아이디어가 없습니다.</div>'}
      </div>
      <div class="modal-actions"><button class="btn btn-ghost" id="rg-idea-close">닫기</button></div>`, { wide: true });

    $("#rg-idea-close").onclick = closeModal;
    if (canWrite) {
      $("#rg-idea-add").onclick = () => ideaForm(regId, null);
      $$("#rg-idea-list [data-iedit]").forEach(b => b.onclick = () => ideaForm(regId, b.dataset.iedit));
      $$("#rg-idea-list [data-idel]").forEach(b => b.onclick = () =>
        confirmModal("이 아이디어를 삭제하시겠습니까?", () => {
          r.ideas = ideasOf(r).filter(n => n.id !== b.dataset.idel);
          SeMIS.save(); SeMIS.renderView(); ideaList(regId); toast("삭제되었습니다.");
        }));
    }
  }

  function ideaForm(regId, ideaId) {
    const r = list().find(v => v.id === regId);
    if (!r) return;
    const n = ideaId ? ideasOf(r).find(v => v.id === ideaId) : null;
    openModal(`
      <h3>${n ? "아이디어 수정" : "아이디어 추가"} <span class="badge badge-gray">${esc(r.title)}</span></h3>
      <div class="form-row"><label>규정 위치</label>
        <input id="ri-loc" value="${esc(n ? n.loc || "" : "")}" maxlength="80" placeholder="예: 제3장 3.2.1항 / p.14"></div>
      <div class="form-grid">
        <div class="form-row"><label>검토 구분</label>
          <select id="ri-kind">${IDEA_KINDS.map(k =>
            `<option ${(n ? n.kind : "변경") === k ? "selected" : ""}>${k}</option>`).join("")}</select></div>
        <div class="form-row"><label>상태</label>
          <select id="ri-status">${IDEA_STATUS.map(st =>
            `<option ${(n ? n.status : "검토중") === st ? "selected" : ""}>${st}</option>`).join("")}</select></div>
      </div>
      <div class="form-row"><label>검토 내용</label>
        <textarea id="ri-content" rows="5" maxlength="2000"
          placeholder="신규 반영 / 변경 / 삭제가 필요한 내용과 사유, 참고 근거 등">${esc(n ? n.content || "" : "")}</textarea></div>
      <div class="modal-actions">
        <button class="btn btn-ghost" id="ri-cancel">취소</button>
        <button class="btn btn-primary" id="ri-save">저장</button>
      </div>`);
    $("#ri-cancel").onclick = () => ideaList(regId);
    $("#ri-save").onclick = () => {
      const content = $("#ri-content").value.trim();
      if (!content) { toast("검토 내용을 입력하세요.", true); return; }
      const rec = { loc: $("#ri-loc").value.trim(), kind: $("#ri-kind").value,
        status: $("#ri-status").value, content };
      if (n) Object.assign(n, rec);
      else {
        if (!Array.isArray(r.ideas)) r.ideas = [];
        r.ideas.push(Object.assign({ id: uid("ri"), author: SeMIS.user ? SeMIS.user.name : "",
          created: new Date().toISOString() }, rec));
      }
      SeMIS.save(); SeMIS.renderView(); ideaList(regId); toast("저장되었습니다.");
    };
  }

  function tableHTML(scope) {
    const items = filtered(scope);
    const showIdeas = canSeeIdeas();
    const ts = termsOf(query[scope]);
    const nDocs = query[scope] && docsOn(scope) ? SemisDocs.count(SCOPES[scope].route, query[scope]) : 0;
    if (!items.length) return query[scope]
      ? '<div class="empty">"' + esc(query[scope]) + '" 와(과) 일치하는 규정이 없습니다. (전체 ' + byScope(scope).length + '건' +
        (nDocs ? ' · 아래 문서 ' + nDocs + '건' : "") +
        ')<button type="button" class="btn btn-ghost btn-sm" data-rg-clear style="margin-top:10px">검색 해제</button></div>'
      : '<div class="empty">등록된 규정이 없습니다.</div>';
    const canWrite = SeMIS.canEdit();
    return `<div class="table-wrap"><table class="tbl tbl-cap" style="--cap:1260px"><thead><tr>
        <th style="min-width:250px">규정명 <span class="th-hint">(누르면 원문)</span></th>
        <th style="width:104px">신구대조표</th>
        <th style="width:150px">버전</th><th style="width:118px">제·개정일자</th>
        ${showIdeas ? '<th style="width:86px">노트</th>' : ""}
        ${canWrite ? '<th style="width:44px" class="no-print"><span class="sr-only">수정</span></th>' : ""}</tr></thead><tbody>
      ${items.map(r => {
        const openCnt = ideasOf(r).filter(i => i.status === "검토중").length;
        const subBits = [r.org, r.note].filter(Boolean);
        const fhit = ts.length ? [r.fileName, r.diffName].filter(n => n && ts.some(t => n.toLowerCase().indexOf(t) >= 0)) : [];
        const sub = (subBits.length ? `<div style="font-size:.78rem;color:var(--text-3)">${subBits.map(x => mark(x, ts)).join(" · ")}</div>` : "") +
          (fhit.length ? `<div class="dk-fhit">${fhit.map(n => mark(n, ts)).join(" · ")}</div>` : "");
        const langTag = r.lang ? ` <span class="badge badge-gray reg-lang">${esc(r.lang)}</span>` : "";
        const titleCell = r.fileUrl
          ? `<button type="button" class="tbl-open" data-rg-pdf="${esc(r.id)}" title="원문 PDF 열람">${SeMIS.icon("doc", 15)}<span>${mark(r.title, ts)}</span></button>`
          : (r.linkUrl
            ? `<a class="tbl-open" href="${esc(r.linkUrl)}" target="_blank" rel="noopener" title="원문 링크 열기">${SeMIS.icon("link", 15)}<span>${mark(r.title, ts)}</span></a>`
            : `<b>${mark(r.title, ts)}</b>`);
        return `
      <tr data-rg-row="${esc(r.id)}">
        <td>${titleCell}${langTag}${r.fileUrl && r.linkUrl ? ` <a class="link-btn" href="${esc(r.linkUrl)}" target="_blank" rel="noopener">링크</a>` : ""}${sub}</td>
        <td>${r.diffUrl ? `<button type="button" class="link-btn" data-rg-diff="${esc(r.id)}">보기</button>` : "-"}</td>
        <td>${r.rev ? `<span class="badge badge-blue" style="white-space:nowrap">${mark(r.rev, ts)}</span>` : "-"}</td>
        <td style="font-size:.84rem;white-space:nowrap">${esc(r.date || "-")}</td>
        ${showIdeas ? `<td><button type="button" class="link-btn" data-rg-idea="${esc(r.id)}" title="개정 아이디어 노트">노트 ${ideasOf(r).length}${openCnt ? `<span class="reg-idea-open">${openCnt}</span>` : ""}</button></td>` : ""}
        ${canWrite ? `<td class="no-print"><button type="button" class="mt-btn m-ed" data-rg-edit="${esc(r.id)}" aria-label="규정 수정" title="규정 수정">${SeMIS.icon("edit", 15)}</button></td>` : ""}
      </tr>`; }).join("")}</tbody></table></div>`;
  }

  function renderPage(root, scope) {
    const sc = SCOPES[scope];
    const canWrite = SeMIS.canEdit();
    const s = stats(scope);
    root.innerHTML = `
      <div class="page-head">
        <div class="page-title">${esc(sc.title)}</div>
        <span class="spacer"></span>
        ${canWrite ? '<button class="btn btn-primary" id="rg-add">+ 규정 등록</button>' : ""}
        <div class="page-desc">${esc(sc.desc)}</div>
      </div>
      <div class="stat-row">
        <div class="stat"><div class="stat-label">등록 규정</div><div class="stat-value">${s.total}</div><div class="stat-sub">${esc(sc.title)}</div></div>
        <div class="stat"><div class="stat-label">최근 제·개정</div><div class="stat-value" style="font-size:1.05rem;padding-top:5px">${esc(s.latest || "-")}</div><div class="stat-sub">가장 최근 개정일</div></div>
        <div class="stat"><div class="stat-label">PDF 보관</div><div class="stat-value">${s.pdf}</div><div class="stat-sub">웹 열람 가능</div></div>
        ${canSeeIdeas()
          ? `<div class="stat"><div class="stat-label">개정 아이디어</div><div class="stat-value" style="color:var(--warning)">${s.open}</div><div class="stat-sub">검토중 / 전체 ${s.ideas}건</div></div>`
          : `<div class="stat"><div class="stat-label">링크 연결</div><div class="stat-value">${s.link}</div><div class="stat-sub">외부 원문 링크</div></div>`}
      </div>
      <div class="card">
        <div class="cal-toolbar">
          <input id="rg-search" class="ct-search" type="search" style="max-width:300px"
            placeholder="${docsOn(scope) ? "규정명 · 문서명 · 파일명 검색" : "규정명 · 관리번호 · 파일명 검색"}" value="${esc(query[scope])}" autocomplete="off"
            aria-label="${docsOn(scope) ? "규정 · 문서 검색" : "규정 검색"}">
          <span id="rg-fnote" class="rg-fnote" hidden></span>
          <button type="button" class="btn btn-ghost btn-sm" id="rg-clear" hidden>검색 해제</button>
        </div>
        <div id="rg-body">${tableHTML(scope)}</div>
      </div>${docsOn(scope) ? SemisDocs.card(sc.route, { title: scope === "sec" ? "SSOP 첨부 · 지침 · 통보 문서" : "관련 문서", q: query[scope] }) : ""}`;
    if (window.SemisDocs) SemisDocs.wire(root, () => renderPage(root, scope));

    const wire = () => {
      $$("#rg-body [data-rg-clear]").forEach(b => b.onclick = () => clearQuery());
      $$("#rg-body [data-rg-pdf]").forEach(b => b.onclick = (ev) => {
        ev.stopPropagation();
        const r = list().find(v => v.id === b.dataset.rgPdf);
        if (r) viewPdf(r.fileUrl, r.title + (r.rev ? " (" + r.rev + ")" : ""));
      });
      $$("#rg-body [data-rg-diff]").forEach(b => b.onclick = (ev) => {
        ev.stopPropagation();
        const r = list().find(v => v.id === b.dataset.rgDiff);
        if (r) viewPdf(r.diffUrl, "신구대조표 — " + r.title);
      });
      $$("#rg-body [data-rg-idea]").forEach(b => b.onclick = (ev) => {
        ev.stopPropagation();
        ideaList(b.dataset.rgIdea);
      });
      if (canWrite) $$("#rg-body [data-rg-edit]").forEach(b => b.onclick = (ev) => {
        ev.stopPropagation();
        regForm(scope, b.dataset.rgEdit);
      });
    };
    /* 검색 중이면 "검색 결과 N / 전체 M"과 해제 버튼 — 필터가 켜진 줄 모르고 "규정이 안 보인다"고 오해하지 않게 */
    const paintFilter = () => {
      const q = query[scope], note = $("#rg-fnote"), btn = $("#rg-clear");
      if (!note || !btn) return;
      note.hidden = !q; btn.hidden = !q;
      if (!q) return;
      /* 다른 규정 화면에도 맞는 것이 있으면 그 화면으로 가는 단추(같은 검색어로) — 어느 규정에 있는지 몰라 화면마다 다시 찾지 않게 */
      const others = Object.keys(SCOPES).filter(k => k !== scope && modOk(SCOPES[k].route)).map(k => {
        const n = byScope(k).filter(r => matchQ(r, q)).length + (window.SemisDocs ? SemisDocs.count(SCOPES[k].route, q) : 0);
        return n ? `<button type="button" class="link-btn rg-jump" data-rg-jump="${esc(k)}">${esc(SHORT[k])} <b class="mono">${n}</b></button>` : "";
      }).filter(Boolean);
      note.innerHTML = '검색 결과 규정 <b>' + filtered(scope).length + '</b>건 / 전체 ' + byScope(scope).length + '건' +
        (docsOn(scope) ? ' · 문서 <b>' + SemisDocs.count(sc.route, q) + '</b>건' : "") +
        (others.length ? '<span class="rg-others"><span>다른 규정</span>' + others.join("") + "</span>" : "");
      $$("[data-rg-jump]", note).forEach(b => b.onclick = () => {
        const k = b.dataset.rgJump;
        query[k] = q;
        SeMIS.navigate(SCOPES[k].route);
      });
    };
    /* 검색칸 하나로 규정표와 아래 문서 목록을 함께 거른다(검색칸은 다시 그리지 않음 — 한글 조합 보호) */
    const repaint = () => {
      $("#rg-body").innerHTML = tableHTML(scope); wire();
      if (docsOn(scope)) SemisDocs.refresh(root, sc.route, { q: query[scope] });
      paintFilter();
    };
    const clearQuery = () => { query[scope] = ""; $("#rg-search").value = ""; repaint(); };
    $("#rg-search").oninput = () => {
      const v = SeMIS.ui.searchValue($("#rg-search").value);
      if (v === query[scope]) return;
      query[scope] = v;
      repaint();
    };
    $("#rg-clear").onclick = clearQuery;
    if (canWrite) $("#rg-add").onclick = () => regForm(scope, null);
    wire();
    paintFilter();
  }

  if (window.SemisDocs) SemisDocs.define("reg-sec", [
    { id: "ssop", label: "팀 보안표준업무절차(SSOP) · 첨부", short: "SSOP · 첨부" }, { id: "tsa", label: "TSA · 해외 당국 규정", short: "TSA · 해외" },
    { id: "gov", label: "국토부 보안조치 · 지침", short: "국토부 지침" }, { id: "notice", label: "개정 통보" }, { id: "misc", label: "기타" }
  ], { pick: (q) => { query.sec = q; } });
  /* 안전관리 · 위험물 화면의 문서도 결과 위치 안내 때 화면 검색어를 풀 수 있게(분류 정의 없음 — 기존 표시 그대로) */
  if (window.SemisDocs) { SemisDocs.define("reg-safety", [], { pick: (q) => { query.safety = q; } }); SemisDocs.define("reg-dg", [], { pick: (q) => { query.dg = q; } }); }
  Object.keys(SCOPES).forEach(scope => {
    SeMIS.registerModule(SCOPES[scope].route, {
      title: SCOPES[scope].title,
      navBadge() { return list().filter(r => r.scope === scope).length || ""; },   // 허브 패널 메뉴 옆 건수
      render(root) { renderPage(root, scope); }
    });
  });

  /* 통합 검색 — 규정(이 파일은 search.js 보다 먼저 읽혀 대기열에 맡긴다) */
  const modOk = (route) => {
    const mn = SeMIS.menuForModule ? SeMIS.menuForModule(route) : null;
    return !!mn && (SeMIS.navVisible ? SeMIS.navVisible(mn) : SeMIS.canSee(mn));
  };
  const searchProvider = {
    id: "regs", group: "규정", ico: "book", minRank: 2,
    items: () => list().filter(r => r && r.id && SCOPES[r.scope] && modOk(SCOPES[r.scope].route)).map(r => {
      const sc = SCOPES[r.scope];
      return {
        title: r.title, sub: [sc.title, r.rev, r.date, r.org, r.fileName].filter(Boolean).join(" · "),
        text: [r.title, r.rev, r.org, r.note, r.lang, r.fileName, r.diffName, r.date, sc.title], route: sc.route,
        /* 결과 위치 안내 — 화면 검색어를 풀고 전체 표에서 그 규정 줄을 강조 */
        pick: () => { query[r.scope] = ""; }, focus: '[data-rg-row="' + String(r.id).replace(/["\\]/g, "\\$&") + '"]' };
    })
  };
  if (window.SemisSearch) SemisSearch.register(searchProvider);
  else (window.__semisSearchQ = window.__semisSearchQ || []).push(searchProvider);

  /* 외부 노출(테스트 겸용) */
  window.SemisRegs = {
    SCOPES, LANGS, IDEA_KINDS, IDEA_STATUS,
    list, byScope, stats, filtered, matchQ, termsOf, ideasOf, canSeeIdeas,
    getQuery: (scope) => query[scope] || "",
    setQuery: (scope, q) => { query[scope] = String(q || ""); },
    regForm, ideaList, ideaForm, viewPdf
  };
})();
