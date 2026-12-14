/* 기록부 결재 화면(approve.html#링크) — 로그인 없는 공개 화면. 관리 화면이 만든 칸별 링크(40자)로 연다.
   ① 기록부 보기(요청할 때 넣어 둔 그대로 — semis_logi_learn_appr_view) ② 서명 ③ 완료(semis_logi_learn_appr_sign) · 창 닫기.
   기록부 HTML 은 스크립트 없이(sandbox) 틀 안에 A4 쪽으로 보여 준다 — 그 안 글 · 표 모양(인라인 style) 때문에 이 화면만 style-src 'unsafe-inline' */
"use strict";

(function () {
  const SUPA_URL = "https://mzyuzrxkdcpzxojenwat.supabase.co";
  // anon(publishable) 공개 키(sync.js 와 같은 값) — 이 화면은 결재 공개 함수만 부른다
  const SUPA_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im16eXV6cnhrZGNwenhvamVud2F0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQxMTQ1MTYsImV4cCI6MjA5OTY5MDUxNn0.YqcCnEY8Bn-Bc2cbUHWl4m9GLMIifZbH5KqrbamU0YI";
  const RPC = SUPA_URL + "/rest/v1/rpc/";
  const PAGE_W = 793.7;   // A4 폭(210mm)의 CSS px

  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dot = (s) => String(s || "").replace(/-/g, ".");
  const span = (a, b) => (a && b && a !== b ? dot(a) + " ~ " + dot(b).slice(5) : dot(a || b));
  const isKakao = () => { try { return /KAKAOTALK/i.test(navigator.userAgent || ""); } catch (e) { return false; } };
  const ICO = {
    check: '<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="ln-draw" pathLength="1" d="M5 12.5l4.2 4.2L19 7"/></svg>',
    info: '<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5v.01"/></svg>'
  };
  const THANKS = { w: "작성 결재를 마쳤습니다.", r: "검토해 주셔서 감사합니다.", a: "승인해 주셔서 감사합니다." };

  const st = { t: "", view: "load", d: null, err: "", at: "", ink: 0, inkLen: 0, busy: false };
  const inkOk = () => st.ink >= 8 || (st.ink >= 3 && st.inkLen >= 40);   // 점 수 또는 그은 길이(짧고 빠른 서명도 — 교육 화면과 같은 기준)
  let pad = null;

  async function rpc(name, body) {
    const res = await fetch(RPC + name, { method: "POST", headers: { apikey: SUPA_KEY, Authorization: "Bearer " + SUPA_KEY, "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
    if (!res.ok) { const e = new Error("http " + res.status); e.status = res.status; throw e; }
    return res.json();
  }
  const app = () => $("#ln-app");

  /* ── 화면 ── */
  const ERR = {
    invalid: ["열 수 없는 링크입니다.", "링크가 바뀌었거나 취소되었습니다. 요청하신 분께 확인해 주세요."],
    expired: ["결재 기한이 지났습니다.", "요청하신 분께 링크를 다시 받아 주세요."],
    limit: ["잠시 뒤 다시 열어 주세요.", "짧은 시간에 너무 많이 열었습니다."],
    net: ["연결이 원활하지 않습니다.", "인터넷 연결을 확인하고 다시 시도해 주세요."]
  };
  function errHTML() {
    const e = ERR[st.err] || ERR.net;
    return `<section class="ln-card ln-alldone none ap-msg"><div class="ln-alldone-ico">${ICO.info}</div>
      <h1>${e[0]}</h1><p>${e[1]}</p>${st.err === "net" ? `<button type="button" class="ln-btn pri wide ap-act" id="ap-retry">다시 시도</button>` : ""}</section>`;
  }
  function headHTML(d) {
    return `<section class="ln-card ap-head"><span class="ap-chip">${esc(d.label)} 결재</span>
      <h1>${esc(d.title || "교육")}</h1>
      <p class="ap-sub">교육 실시 결과 기록부${d.start || d.end ? " · " + esc(span(d.start, d.end)) : ""}</p>
      ${d.name ? `<p class="ap-to">${esc(d.name)} 님</p>` : ""}</section>`;
  }
  function viewHTML() {
    const d = st.d;
    return headHTML(d) + `<div class="ap-doc" id="ap-doc"><div class="ap-scale" id="ap-scale"><iframe id="ap-frame" title="교육 실시 결과 기록부" sandbox="allow-same-origin"></iframe></div></div>
      <div class="ap-bar"><button type="button" class="ln-btn pri wide" id="ap-go">서명하기</button></div>`;
  }
  function signHTML() {
    const d = st.d;
    return `<section class="ln-card ln-sign">
      <h2>${esc(d.label)} 서명</h2>
      <p class="ln-who1">${d.name ? `<b>${esc(d.name)}</b>` : ""}<span>${esc(d.title || "")}</span></p>
      <div class="ln-pad" id="ln-pad"><canvas id="ln-canvas" aria-label="서명란"></canvas><span class="ln-pad-ph">여기에 서명해 주세요</span></div>
      <div class="ln-pad-acts"><button type="button" class="ln-link" id="ap-back">기록부 다시 보기</button><button type="button" class="ln-link" id="ln-clear">지우기</button></div>
      <p class="ln-msg" id="ap-msg" hidden></p>
      <button type="button" class="ln-btn pri wide" id="ap-done" disabled>완료</button>
    </section>`;
  }
  function doneHTML(again) {
    const d = st.d || {};
    return `<section class="ln-card ln-alldone ap-msg"><div class="ln-alldone-ico">${ICO.check}</div>
      <h1>${again ? "이미 결재하셨습니다." : esc(THANKS[d.slot] || "결재를 마쳤습니다.")}</h1>
      <p>${esc(d.label || "")} 결재 · ${esc(dot(st.at))}</p>
      <button type="button" class="ln-btn wide ap-act" id="ap-close">창 닫기</button>
      <p class="ap-closed" id="ap-closed" hidden>이제 이 화면을 닫으셔도 됩니다.</p></section>`;
  }
  function render() {
    const a = app();
    if (!a) return;
    if (st.view === "load") a.innerHTML = `<div class="ln-load"><span class="ln-spin" aria-hidden="true"></span><span>불러오는 중</span></div>`;
    else if (st.view === "err") { a.innerHTML = errHTML(); const r = $("#ap-retry"); if (r) r.onclick = boot; }
    else if (st.view === "view") { a.innerHTML = viewHTML(); wireView(); }
    else if (st.view === "sign") { a.innerHTML = signHTML(); wireSign(); }
    else if (st.view === "done" || st.view === "again") { a.innerHTML = doneHTML(st.view === "again"); $("#ap-close").onclick = closeWin; }
    try { window.scrollTo(0, 0); } catch (e) { /* 없음 */ }
  }

  /* 기록부 — 넣어 둔 HTML 에 화면용 쪽 모양(흰 A4 · 그림자)만 더해 스크립트 없는 틀에. 화면 폭에 맞게 줄인다 */
  const SCREEN_CSS = "<style>@media screen{html{background:#e6e6eb}body{margin:0;padding:10px 0}.pg{box-sizing:border-box;width:210mm;min-height:297mm;margin:0 auto 10px;padding:12mm;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.14)}.pg table.ap{top:12mm;right:12mm}.lgf{display:none}}</style>";
  function docHTML(doc) { return /<\/head>/i.test(doc) ? doc.replace(/<\/head>/i, SCREEN_CSS + "</head>") : SCREEN_CSS + doc; }
  function wireView() {
    const fr = $("#ap-frame"), sc = $("#ap-scale"), box = $("#ap-doc");
    const size = () => {
      let h = 1123;
      try { h = Math.max(300, fr.contentDocument.documentElement.scrollHeight); } catch (e) { /* 기본 높이 */ }
      const k = Math.min(1, (box.clientWidth || PAGE_W) / (PAGE_W + 20));
      fr.style.width = (PAGE_W + 20) + "px"; fr.style.height = h + "px";
      sc.style.transform = "scale(" + k + ")"; sc.style.width = (PAGE_W + 20) + "px";
      box.style.height = Math.ceil(h * k) + "px";
    };
    fr.addEventListener("load", () => { size(); setTimeout(size, 300); });
    fr.srcdoc = docHTML(String(st.d.doc || ""));
    size();
    if (!st.rs) { st.rs = true; window.addEventListener("resize", () => { if (st.view === "view") size(); }); }
    $("#ap-go").onclick = () => { st.view = "sign"; render(); };
  }
  function wireSign() {
    const cv = $("#ln-canvas"), box = $("#ln-pad");
    st.ink = 0; st.inkLen = 0;
    const ctx = cv && cv.getContext ? cv.getContext("2d") : null;
    const ink = ctx ? document.createElement("canvas") : null, ictx = ink && ink.getContext ? ink.getContext("2d") : null;
    const ctxs = [ctx, ictx].filter(Boolean);
    const paper = () => { if (!ctx) return; ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, cv.width, cv.height); ctx.restore(); };
    if (ctx) {
      const r = cv.getBoundingClientRect(), dpr = Math.min(3, window.devicePixelRatio || 1);
      cv.width = Math.max(1, Math.round(r.width * dpr)); cv.height = Math.max(1, Math.round(r.height * dpr));
      if (ink) { ink.width = cv.width; ink.height = cv.height; }
      ctxs.forEach(x => { x.setTransform(dpr, 0, 0, dpr, 0, 0); x.lineCap = "round"; x.lineJoin = "round"; x.lineWidth = 2.6; x.strokeStyle = "#111827"; x.fillStyle = "#111827"; });
      paper();
    }
    let down = false, last = null;
    const pt = (ev) => { const r = cv.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
    const mark = (d) => { st.ink++; st.inkLen += d || 0; box.classList.add("inked"); $("#ap-done").disabled = !inkOk() || st.busy; };
    /* 서명란 안 손가락 움직임이 화면을 끌지 않게(앱 안 브라우저는 touch-action 을 무시하기도 함) */
    const hold = (ev) => { if (ev.cancelable) ev.preventDefault(); };
    ["touchstart", "touchmove", "touchend", "gesturestart", "gesturechange"].forEach(t => box.addEventListener(t, hold, { passive: false }));
    cv.addEventListener("pointerdown", (ev) => { if (ev.isPrimary === false) return; down = true; last = pt(ev); try { cv.setPointerCapture(ev.pointerId); } catch (e) { /* 없음 */ } ctxs.forEach(x => { x.beginPath(); x.arc(last.x, last.y, 1.2, 0, Math.PI * 2); x.fill(); }); mark(); ev.preventDefault(); });
    cv.addEventListener("pointermove", (ev) => {
      if (!down || ev.isPrimary === false) return;
      const p = pt(ev);
      ctxs.forEach(x => { x.beginPath(); x.moveTo(last.x, last.y); x.lineTo(p.x, p.y); x.stroke(); });
      const d = Math.hypot(p.x - last.x, p.y - last.y);
      last = p; mark(d); ev.preventDefault();
    });
    const up = () => { down = false; };
    cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up); cv.addEventListener("pointerleave", up);
    pad = { cv, ctx, ink: ictx ? ink : null };
    $("#ln-clear").onclick = () => { ctxs.forEach(x => { x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cv.width, cv.height); x.restore(); }); paper(); st.ink = 0; st.inkLen = 0; box.classList.remove("inked"); $("#ap-done").disabled = true; };
    $("#ap-back").onclick = () => { st.view = "view"; render(); };
    $("#ap-done").onclick = submit;
  }
  /* 서명 그림 — 가로 480px PNG(투명 바탕) */
  function exportSign() {
    if (!pad || !pad.ctx) return "";
    const W = 480, H = Math.max(120, Math.round(pad.cv.height * W / Math.max(1, pad.cv.width)));
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    c.getContext("2d").drawImage(pad.ink || pad.cv, 0, 0, W, H);
    return c.toDataURL("image/png");
  }
  async function submit() {
    if (!inkOk() || st.busy) return;
    const b = $("#ap-done"), m = $("#ap-msg");
    st.busy = true; b.disabled = true; b.textContent = "보내는 중…"; m.hidden = true;
    let d = null;
    try { d = await rpc("semis_logi_learn_appr_sign", { p_t: st.t, p_sign: api.exportSign() }); } catch (e) { d = null; }
    st.busy = false;
    if (d && d.ok) { st.at = String(d.at || ""); st.view = "done"; render(); return; }
    if (d && d.error === "done") { st.at = String(d.signedAt || ""); st.view = "again"; render(); return; }
    if (d && (d.error === "expired" || d.error === "invalid")) { st.err = d.error; st.view = "err"; render(); return; }
    b.disabled = false; b.textContent = "완료"; m.hidden = false;
    m.textContent = d && d.error === "limit" ? "잠시 뒤 다시 눌러 주세요." : "보내지 못했습니다. 다시 눌러 주세요.";
  }
  /* 창 닫기 — 카카오톡 안 브라우저는 카카오 방식, 그 밖은 window.close(스크립트가 연 창이 아니면 막힐 수 있어 안내를 띄움) */
  function closeWin() {
    try { if (isKakao()) api._open("kakaotalk://inappbrowser/close"); else window.close(); } catch (e) { /* 아래 안내 */ }
    setTimeout(() => { const p = $("#ap-closed"); if (p) p.hidden = false; }, 400);
  }

  async function boot() {
    st.t = String(location.hash || "").replace(/^#\/?/, "").trim().toLowerCase();
    if (!/^[0-9a-f]{40}$/.test(st.t)) { st.err = "invalid"; st.view = "err"; render(); return; }
    st.view = "load"; render();
    let d = null;
    try { d = await rpc("semis_logi_learn_appr_view", { p_t: st.t }); } catch (e) { d = null; }
    if (!d) { st.err = "net"; st.view = "err"; render(); return; }
    if (!d.ok) { st.err = ERR[d.error] ? d.error : "net"; if (d.error !== "limit" && !ERR[d.error]) st.err = "invalid"; st.view = "err"; render(); return; }
    st.d = d;
    if (d.state === "done") { st.at = String(d.signedAt || ""); st.view = "again"; render(); return; }
    document.title = (d.title ? d.title + " — " : "") + "결재 — H:drive";
    st.view = "view"; render();
  }

  const api = { st, boot, render, exportSign, _open(u) { location.href = u; }, isKakao, docHTML };
  window.SemisApprove = api;
  window.addEventListener("hashchange", () => boot());
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => api.boot());
  else api.boot();
})();
