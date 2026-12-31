/* 교육 이수 화면(learn.html#코드) — 로그인 없는 공개 화면. ① 교육 안내 · 이름 확인 ② 교육 내용(끝까지 읽기 · 동영상 끝까지) ③ 서명 · 제출.
   보안: 코드 확인(semis_logi_learn_info) 뒤 작업증명 표(semis_logi_challenge → semis_logi_learn_ticket, 3시간)로만 이름 찾기 · 시작 · 제출.
   이름 찾기는 띄어쓰기를 뺀 이름이 같은 사람만 돌려준다. 최소 학습 시간은 서버가 처음 시작 시각부터 다시 잰다.
   자료 파일은 Edge semis-logi-learn(op media)이 시작 기록을 확인한 뒤 서명 URL. 작성 중 내용 · 진행 정도는 이 기기(localStorage, 6시간)에만 — 화면을 닫았다 다시 열면 이어서.
   코드 없이(learn.html · #my) 열면 '내 교육' — 이름 또는 사번(semis_logi_learn_mine_ticket → semis_logi_learn_mine)으로 남은 교육을 보고 눌러서 이수 */
"use strict";

(function () {
  const SUPA_URL = "https://mzyuzrxkdcpzxojenwat.supabase.co";
  // anon(publishable) 공개 키(sync.js 와 같은 값) — 이 화면은 공개 RPC · 학습 함수만 부른다
  const SUPA_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im16eXV6cnhrZGNwenhvamVud2F0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQxMTQ1MTYsImV4cCI6MjA5OTY5MDUxNn0.YqcCnEY8Bn-Bc2cbUHWl4m9GLMIifZbH5KqrbamU0YI";
  const RPC = SUPA_URL + "/rest/v1/rpc/";
  const FN = SUPA_URL + "/functions/v1/semis-logi-learn";
  const DRAFT = "semisl:learn:";
  const SELF_ORG = "에어제타";

  const MD = () => window.SemisLearnMd;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const norm = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  const nameKey = (s) => String(s == null ? "" : s).replace(/\s+/g, "");
  const dot = (s) => String(s || "").replace(/-/g, ".");
  const span = (a, b) => (a && b && a !== b ? dot(a) + " ~ " + dot(b).slice(5) : dot(a || b));
  const uid = () => {
    try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) { /* 아래로 */ }
    return "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
  };
  const ICO = {
    check: '<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7"/></svg>',
    play: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
    down: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/></svg>',
    open: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
    person: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.6"/><path d="M4.8 20c.9-3.6 3.7-5.6 7.2-5.6s6.3 2 7.2 5.6"/></svg>',
    next: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 6l6 6-6 6"/></svg>',
    done: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.5 12.5l4 4L18.5 7.5"/></svg>',
    star: '<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.9l2.7 5.6 6.1.8-4.5 4.2 1.2 6.1L12 16.6l-5.5 3 1.2-6.1-4.5-4.2 6.1-.8z"/></svg>',
    share: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5v11M8 7.5l4-4 4 4"/><path d="M7.5 10.5H6.5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-1"/></svg>',
    dots: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5.5" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="12" cy="18.5" r="1.9"/></svg>',
    book: '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.5C6.5 4.4 9.3 4.4 12 6c2.7-1.6 5.5-1.6 8-.5v13c-2.5-1.1-5.3-1.1-8 .5-2.7-1.6-5.5-1.6-8-.5z"/><path d="M12 6v13.5"/></svg>'
  };

  /* ── 상태 ── */
  const INIT = () => ({
    view: "load", code: "", info: null, err: "", errInfo: null,
    ticket: "", ticketExp: 0, ticketBusy: null,
    q: "", list: null, findMsg: "", pick: null, manual: null, known: false, via: null, next: null,
    rid: "", body: "", items: [], minSec: 0, elapsed0: 0, t0: 0, s0: 0, notice: "", person: null,
    media: {}, mediaExp: 0, mediaErr: "", seen: false, vids: {}, sid: "", ink: 0, msg: "", done: null, sign: "", cert: ""
  });
  const st = INIT();
  let now = () => Date.now();

  /* ── 서버 ── */
  const hdr = () => ({ apikey: SUPA_KEY, Authorization: "Bearer " + SUPA_KEY, "Content-Type": "application/json" });
  async function rpc(name, body) {
    const res = await fetch(RPC + name, { method: "POST", headers: hdr(), body: JSON.stringify(body || {}) });
    if (!res.ok) { const e = new Error("http " + res.status); e.status = res.status; throw e; }
    return res.json();
  }
  async function ensureTicket(force) {
    if (!force && st.ticket && st.ticketExp * 1000 - now() > 10 * 60000) return st.ticket;
    if (st.ticketBusy) return st.ticketBusy;
    st.ticketBusy = (async () => {
      let d = null;
      for (let i = 0; i < 2; i++) {
        const ch = await rpc("semis_logi_challenge", {});
        if (!ch || !ch.ok || !ch.c) throw new Error("challenge");
        const x = await window.SemisPow.solve(String(ch.c), Number(ch.d) || 18);
        d = await rpc("semis_logi_learn_ticket", { p_k: st.code, p_pow: { c: String(ch.c), x: String(x) } });
        if (!(d && /^pow/.test(String(d.error || "")))) break;
      }
      if (!d || !d.ok || !d.ticket) { const e = new Error(String((d && d.error) || "ticket")); e.code = d && d.error; e.d = d; throw e; }
      st.ticket = String(d.ticket); st.ticketExp = Number(d.exp) || Math.floor(now() / 1000) + 3 * 3600;
      return st.ticket;
    })();
    try { return await st.ticketBusy; } finally { st.ticketBusy = null; }
  }
  function warm() { if (!st.ticket && !st.ticketBusy) ensureTicket().catch(() => { /* 찾기 때 다시 */ }); }

  /* ── 작성 중 내용(이 탭) ── */
  /* 이어 하기 — 이름 · 진행 정도(끝까지 읽었는지 · 동영상 어디까지 봤는지)를 이 기기에 6시간 둔다.
     첨부를 열다가 화면을 닫아도 같은 주소로 다시 들어오면 그 자리부터(서버 기록은 같은 사람 · 같은 교육이면 이어진다) */
  const DRAFT_MS = 6 * 3600 * 1000;
  const store = () => { try { return window.localStorage; } catch (e) { return null; } };
  function saveDraft() {
    try {
      const vids = {}; Object.keys(st.vids || {}).forEach(i => { const v = st.vids[i]; vids[i] = { max: Math.floor(v.max || 0), done: !!v.done }; });
      store().setItem(DRAFT + st.code, JSON.stringify({ q: st.q, pick: st.pick, manual: st.manual, sid: st.sid, ts: Date.now(),
        on: st.view === "p2" || st.view === "p3" ? 1 : 0, seen: !!st.seen, vids, s0: Math.round(st.s0) || 0 }));
    } catch (e) { /* 저장소 없음 */ }
  }
  function loadDraft() {
    let d = null;
    try { d = JSON.parse(store().getItem(DRAFT + st.code) || "null"); } catch (e) { d = null; }
    if (!d || typeof d !== "object") return;
    if (d.ts && Date.now() - Number(d.ts) > DRAFT_MS) { dropDraft(); return; }
    st.q = norm(d.q).slice(0, 20);
    if (d.pick && typeof d.pick === "object" && /^[A-Za-z0-9_-]{1,40}$/.test(String(d.pick.pid || ""))) st.pick = d.pick;
    if (d.manual && typeof d.manual === "object") st.manual = { name: norm(d.manual.name).slice(0, 20), org: norm(d.manual.org).slice(0, 30), orgx: norm(d.manual.orgx).slice(0, 30), part: norm(d.manual.part).slice(0, 30), emp: norm(d.manual.emp).slice(0, 12) };
    if (/^[A-Za-z0-9-]{8,64}$/.test(String(d.sid || ""))) st.sid = d.sid;
    if (d.on) st.resume = { seen: !!d.seen, vids: d.vids && typeof d.vids === "object" ? d.vids : {}, s0: Number(d.s0) || Number(d.ts) || 0 };
  }
  /* 진행 초기화(v1.150) — 관리 화면에서 초기화하면 서버 기록의 시작 시각이 새로 잡힌다. 이 기기가 알던 시작보다 30초 넘게 늦으면 초기화된 것 → 이어 하지 않고 처음부터 */
  const RESET_MS = 30000, NOTICE = "교육 진행이 초기화되었습니다. 처음부터 다시 진행해 주세요.";
  const s0Of = (el) => now() - (Number(el) || 0) * 1000;
  const wasReset = (was, s0) => was > 0 && s0 - was > RESET_MS;
  function dropDraft() { try { store().removeItem(DRAFT + st.code); } catch (e) { /* 저장소 없음 */ } }

  /* ── 공통 그리기 ── */
  const app = () => $("#ln-app");
  function busy(on, text) {
    const b = $("#ln-busy");
    if (!b) return;
    b.classList.toggle("hidden", !on);
    if (text) $("#ln-busy-t").textContent = text;
  }
  function stepsHTML(n) {
    const lb = st.noBody ? ["본인 확인", "서명"] : ["본인 확인", "교육 내용", "서명"];
    if (st.noBody && n === 3) n = 2;
    return `<nav class="ln-steps" aria-label="진행 단계">${lb.map((t, i) => `${i ? '<span class="ln-step-line" aria-hidden="true"></span>' : ""}<span class="ln-step${i + 1 === n ? " on" : (i + 1 < n ? " ok" : "")}"${i + 1 === n ? ' aria-current="step"' : ""}><i>${i + 1}</i><span>${lb[i]}</span></span>`).join("")}</nav>`;
  }
  function heroHTML(full) {
    const f = st.info || {};
    const minTxt = f.minSec >= 60 ? "약 " + Math.round(f.minSec / 60) + "분" : (f.minSec > 0 ? "약 1분" : "");
    return `<section class="ln-hero">
      <div class="ln-kicker">${f.kind ? `<span class="ln-chip kind-${esc(f.kind)}">${esc(f.kind)} 교육</span>` : ""}<span class="mono">${esc(span(f.start, f.end))}</span></div>
      <h1>${esc(f.title || "교육")}</h1>
      ${full && f.overview ? `<p class="ln-ov">${esc(f.overview)}</p>` : ""}
      ${full ? `<dl class="ln-meta">${f.host ? `<dt>교육 주관</dt><dd>${esc(f.host)}</dd>` : ""}${f.place ? `<dt>장소</dt><dd>${esc(f.place)}</dd>` : ""}${minTxt ? `<dt>학습 시간</dt><dd>${minTxt}</dd>` : ""}</dl>` : ""}
    </section>`;
  }
  const ERR = {
    invalid: ["교육 주소를 확인할 수 없습니다", "받은 주소나 QR 코드가 맞는지 확인해 주세요."],
    closed: ["지금은 열려 있지 않은 교육입니다", "교육 담당 부서에 문의해 주세요."],
    before: ["교육 기간 전입니다", (i) => dot(i.start) + "부터 들을 수 있습니다."],
    after: ["교육 기간이 끝났습니다", (i) => dot(i.end) + "까지였습니다. 교육 담당 부서에 문의해 주세요."],
    limit: ["잠시 후 다시 시도해 주세요", (i) => "요청이 많습니다. " + (i.wait || 10) + "분 뒤에 다시 열어 주세요."],
    network: ["연결할 수 없습니다", "인터넷 연결을 확인한 뒤 새로 고침해 주세요."]
  };
  function errHTML() {
    const e = ERR[st.err] || ERR.network, i = st.errInfo || {};
    return `<section class="ln-card ln-err">${i.title ? `<p class="ln-msg info">${esc(i.title)}</p>` : ""}<h1>${esc(e[0])}</h1><p>${esc(typeof e[1] === "function" ? e[1](i) : e[1])}</p></section>`;
  }
  function fail(code, info) {
    st.view = "err"; st.err = ERR[code] ? code : "network"; st.errInfo = info || null;
    render();
  }

  /* ── ① 본인 확인 ── */
  const isSelf = (o) => o === SELF_ORG;
  function manualOk() {
    const m = st.manual;
    if (!m) return false;
    const org = m.org === "__x" ? norm(m.orgx) : m.org;
    if (nameKey(m.name).length < 2 || !org) return false;
    if (isSelf(org) && !/^[0-9A-Za-z-]{3,12}$/.test(nameKey(m.emp))) return false;
    return true;
  }
  const canNext1 = () => !!((st.pick && !st.pick.done) || (!st.pick && manualOk()));
  function pickHTML(p) {
    const sel = st.pick && st.pick.pid === p.pid;
    const note = p.done ? `<span class="ln-note ok">이미 이수했습니다 · <span class="mono">${esc(p.done)}</span></span>`
      : (!p.tgt ? `<span class="ln-note">이번 교육 대상 명단에는 없습니다. 본인이 맞으면 그대로 진행하세요.</span>` : "");
    return `<button type="button" class="ln-pick" data-pid="${esc(p.pid)}" aria-pressed="${sel}" ${p.done ? "disabled" : ""}>
      <b>${esc(p.name)}</b>
      <span class="ln-org">${esc([p.org, p.part, p.title].filter(Boolean).join(" · "))}</span>
      <span class="ln-emp">${p.emp ? `사번<span class="mono">${esc(p.emp)}</span>` : ""}</span>
      ${note}</button>`;
  }
  function manualHTML() {
    const m = st.manual || {}, f = st.info || {};
    const orgs = (f.orgs || []).filter(Boolean);
    const org = m.org === "__x" ? norm(m.orgx) : m.org;
    return `<div class="ln-manual" id="ln-manual">
      <p class="ln-msg info">명단에 없으면 소속을 고르고 이름을 적어 주세요.</p>
      <div class="ln-f"><label class="ln-l" for="ln-m-org">소속</label>
        <select id="ln-m-org"><option value="">선택</option>${orgs.map(o => `<option ${m.org === o ? "selected" : ""}>${esc(o)}</option>`).join("")}<option value="__x" ${m.org === "__x" ? "selected" : ""}>기타(직접 입력)</option></select></div>
      ${m.org === "__x" ? `<div class="ln-f"><label class="ln-l" for="ln-m-orgx">소속 이름</label><input id="ln-m-orgx" maxlength="30" autocomplete="organization" value="${esc(m.orgx || "")}"></div>` : ""}
      ${isSelf(org) ? `<div class="ln-f"><label class="ln-l" for="ln-m-part">파트</label><select id="ln-m-part"><option value="">선택</option>${(f.parts || []).map(p => `<option ${m.part === p ? "selected" : ""}>${esc(p)}</option>`).join("")}</select></div>
        <div class="ln-f"><label class="ln-l" for="ln-m-emp">사번</label><input id="ln-m-emp" inputmode="numeric" maxlength="12" autocomplete="off" value="${esc(m.emp || "")}"></div>` : ""}
      <div class="ln-f"><label class="ln-l" for="ln-m-name">이름</label><input id="ln-m-name" maxlength="20" autocomplete="name" value="${esc(m.name || "")}"></div>
    </div>`;
  }
  /* '내 교육'에서 누르고 들어온 교육 — 이름 찾기 대신 기억한 본인 한 줄 */
  function knownHTML() {
    const p = st.pick || {};
    return stepsHTML(1) + heroHTML(true) + `<section class="ln-card">
      <h2>본인 확인</h2>
      <div class="ln-me"><span class="ln-me-ico" aria-hidden="true">${ICO.person}</span>
        <span class="ln-me-t"><b>${esc(p.name)}</b><span>${esc([p.org, p.part, p.title].filter(Boolean).join(" · "))}</span></span>
        ${p.emp ? `<span class="ln-me-emp">사번<span class="mono">${esc(p.emp)}</span></span>` : ""}</div>
      <button type="button" class="ln-link" id="ln-me-not">본인이 아니면 이름으로 찾기</button>
      <p class="ln-msg" id="ln-me-msg"${st.findMsg ? "" : " hidden"}>${esc(st.findMsg)}</p>
    </section>
    <button type="button" class="ln-btn pri wide" id="ln-next1">${st.via && st.via.st === "doing" ? "이어서 하기" : "교육 시작"}</button>`;
  }
  function wireKnown() {
    $("#ln-me-not").onclick = () => {
      meDrop(); viaDrop();
      st.known = false; st.pick = null; st.list = null; st.q = ""; st.findMsg = ""; st.via = null;
      render(); const i = $("#ln-name"); if (i) i.focus();
    };
    $("#ln-next1").onclick = start;
  }
  function p1HTML() {
    if (st.known) return knownHTML();
    const L = st.list;
    return stepsHTML(1) + heroHTML(true) + `<section class="ln-card">
      <h2>본인 확인</h2>
      <div class="ln-f"><label class="ln-l" for="ln-name">이름</label>
        <div class="ln-row"><input id="ln-name" maxlength="20" autocomplete="name" enterkeyhint="search" value="${esc(st.q)}"><button type="button" class="ln-btn" id="ln-find">확인</button></div></div>
      <div id="ln-found">${st.findMsg ? `<p class="ln-msg">${esc(st.findMsg)}</p>` : ""}
        ${L && L.length ? `<div class="ln-res" role="group" aria-label="찾은 사람">${L.map(pickHTML).join("")}</div>` : ""}
        ${L && L.length === 0 ? `<p class="ln-msg">명단에서 찾지 못했습니다.</p>` : ""}
        ${st.manual ? manualHTML() : (L ? `<button type="button" class="ln-link" id="ln-manual-go">명단에 없나요? 직접 입력</button>` : "")}</div>
    </section>
    <button type="button" class="ln-btn pri wide" id="ln-next1" ${canNext1() ? "" : "disabled"}>다음</button>`;
  }
  async function find() {
    const v = norm($("#ln-name") ? $("#ln-name").value : st.q).slice(0, 20);
    st.q = v; st.findMsg = ""; st.pick = null;
    if (nameKey(v).length < 2) { st.findMsg = "이름을 두 글자 이상 적어 주세요."; st.list = null; render(); return; }
    busy(true, "확인하는 중");
    try {
      let d = null;
      for (let i = 0; i < 2; i++) {
        const tk = await ensureTicket(i > 0);
        d = await rpc("semis_logi_learn_find", { p_k: st.code, p_ticket: tk, p_name: v });
        if (!(d && d.error === "ticket")) break;
      }
      if (!d || !d.ok) {
        if (d && ERR[d.error] && d.error !== "invalid") { busy(false); fail(d.error, d); return; }
        st.findMsg = d && d.error === "name" ? "이름을 다시 확인해 주세요." : "확인하지 못했습니다. 잠시 후 다시 시도해 주세요.";
        st.list = null;
      } else {
        st.list = (d.list || []).slice(0, 10);
        const cand = st.list.filter(p => !p.done);
        if (cand.length === 1 && cand[0].tgt && st.list.length === 1) st.pick = cand[0];
        if (!st.list.length) st.manual = Object.assign({ org: "", orgx: "", part: "", emp: "" }, st.manual || {}, { name: v });
        else st.manual = null;
      }
    } catch (e) {
      st.findMsg = e && e.code && ERR[e.code] ? ERR[e.code][0] : "연결할 수 없습니다. 인터넷 연결을 확인해 주세요.";
    } finally { busy(false); }
    saveDraft();
    render();
    const pk = $(".ln-pick[aria-pressed=true]") || $(".ln-pick:not(:disabled)") || $("#ln-m-org");
    if (pk && pk.focus) pk.focus();
  }
  function wireP1() {
    const inp = $("#ln-name");
    if (inp) {
      inp.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && !ev.isComposing) { ev.preventDefault(); find(); } });
      inp.addEventListener("focus", warm, { once: true });
    }
    const fb = $("#ln-find"); if (fb) fb.onclick = find;
    $$(".ln-pick").forEach(b => { b.onclick = () => {
      const p = (st.list || []).find(x => x.pid === b.dataset.pid);
      if (!p || p.done) return;
      st.pick = p; st.manual = null; saveDraft(); render();
    }; });
    const mg = $("#ln-manual-go");
    if (mg) mg.onclick = () => { st.pick = null; st.manual = { name: st.q, org: "", orgx: "", part: "", emp: "" }; render(); const s = $("#ln-m-org"); if (s) s.focus(); };
    const upd = (k, re) => (ev) => { st.manual[k] = ev.target.value; if (re) render(); else { const n = $("#ln-next1"); if (n) n.disabled = !canNext1(); } saveDraft(); };
    if ($("#ln-m-org")) $("#ln-m-org").onchange = upd("org", true);
    if ($("#ln-m-orgx")) $("#ln-m-orgx").oninput = upd("orgx");
    if ($("#ln-m-part")) $("#ln-m-part").onchange = upd("part");
    if ($("#ln-m-emp")) $("#ln-m-emp").oninput = upd("emp");
    if ($("#ln-m-name")) $("#ln-m-name").oninput = upd("name");
    const nx = $("#ln-next1"); if (nx) nx.onclick = start;
  }
  /* 진행 정도를 처음으로 */
  function zero() {
    st.seen = false; st.vids = {};
    st.items.forEach(it => { if (it.type === "video") st.vids[it.i] = { max: 0, done: false }; });
  }
  async function start() {
    if (!canNext1()) return;
    const m = st.manual, org = m ? (m.org === "__x" ? norm(m.orgx) : m.org) : "";
    const p = st.pick ? { pid: st.pick.pid } : { name: norm(m.name), org, part: isSelf(org) ? norm(m.part) : "", emp: isSelf(org) ? nameKey(m.emp) : "" };
    busy(true, "교육을 여는 중");
    try {
      let d = null;
      for (let i = 0; i < 2; i++) {
        const tk = await ensureTicket(i > 0);
        d = await rpc("semis_logi_learn_start", { p_k: st.code, p_ticket: tk, p });
        if (!(d && d.error === "ticket")) break;
      }
      busy(false);
      if (!d || !d.ok) {
        if (d && ERR[d.error] && d.error !== "invalid") { fail(d.error, d); return; }
        st.findMsg = { emp: "사번을 확인해 주세요.", emp_name: "사번과 이름이 명단과 다릅니다. 다시 확인해 주세요.", name: "이름을 확인해 주세요.", org: "소속을 골라 주세요.", person: "명단에서 찾지 못했습니다. 다시 확인해 주세요." }[d && d.error] || "시작하지 못했습니다. 잠시 후 다시 시도해 주세요.";
        render(); return;
      }
      st.person = d.person || {};
      if (d.done) { st.done = { at: d.done, name: st.person.name, again: true }; st.view = "done"; dropDraft(); render(); return; }
      st.rid = String(d.rid || ""); st.body = String(d.body || ""); st.items = Array.isArray(d.items) ? d.items : [];
      st.minSec = Number(d.minSec) || 0; st.elapsed0 = Number(d.elapsed) || 0; st.t0 = now(); st.s0 = s0Of(d.elapsed); st.notice = "";
      st.media = {}; st.mediaExp = 0; st.mediaErr = "";
      zero();
      if (st.resume && wasReset(st.resume.s0, st.s0)) { st.resume = null; st.notice = NOTICE; }
      if (st.resume) {   // 닫았다 다시 연 경우 — 본 데까지 되살린다
        st.seen = !!st.resume.seen;
        Object.keys(st.vids).forEach(i => { const o = st.resume.vids[i]; if (o) { st.vids[i].max = Math.max(0, Number(o.max) || 0); st.vids[i].done = !!o.done; } });
        st.resume = null;
      }
      /* 집체 교육(읽을 내용 · 자료가 없음) — 교육 내용 쪽 없이 바로 서명 */
      st.noBody = !st.body.trim() && !st.items.length;
      st.view = st.noBody ? "p3" : "p2";
      saveDraft();
      render();
      try { window.scrollTo(0, 0); } catch (e) { /* 없음 */ }
      if (!st.noBody) loadMedia();
    } catch (e) {
      busy(false);
      st.findMsg = "연결할 수 없습니다. 인터넷 연결을 확인해 주세요.";
      render();
    }
  }

  /* ── ② 교육 내용 ── */
  const FAST = 1.2;
  const need = () => Math.ceil(st.minSec * 0.9);
  const elapsed = () => st.elapsed0 + Math.max(0, (now() - st.t0) / 1000);
  const left = () => Math.max(0, Math.ceil(need() - elapsed()));
  const vidsLeft = () => Object.keys(st.vids).filter(k => !st.vids[k].done).length;
  /* 동영상 교육은 시청이 끝나면 바로 다음(1.2배로 보면 시간이 모자랄 수 있어 시간은 제출 때 조용히 맞춘다) */
  const hasVid = () => Object.keys(st.vids).length > 0;
  const complete = () => st.seen && !vidsLeft() && (hasVid() || left() === 0);
  async function loadMedia() {
    if (!st.items.some(it => it.type === "image" || it.type === "video" || it.type === "doc")) return;
    for (let i = 0; i < 2; i++) {
      try {
        const res = await fetch(FN, { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ op: "media", k: st.code, ticket: st.ticket, rid: st.rid }) });
        let d = null;
        try { d = await res.json(); } catch (e) { d = null; }
        if (d && d.ok) {
          (d.urls || []).forEach(u => { st.media[u.i] = u.url; });
          st.mediaExp = now() + (Number(d.expires) || 10800) * 1000;
          st.mediaErr = "";
          paintMedia();
          return;
        }
        if (i === 0 && d && (d.error === "ticket" || d.error === "start")) { await ensureTicket(true); if ((await restart()) === "reset") return; continue; }
        st.mediaErr = "자료를 불러오지 못했습니다. 새로 고침해 주세요.";
      } catch (e) { st.mediaErr = "자료를 불러오지 못했습니다. 새로 고침해 주세요."; }
      break;
    }
    paintMedia();
  }
  /* 표가 바뀌면 같은 기록으로 다시 시작(서버가 처음 시작 시각을 지킨다). 그 사이 초기화됐으면 교육 내용 처음으로 보내고 "reset" */
  async function restart() {
    const p = st.pick ? { pid: st.pick.pid } : (() => { const m = st.manual, org = m.org === "__x" ? norm(m.orgx) : m.org; return { name: norm(m.name), org, part: isSelf(org) ? norm(m.part) : "", emp: isSelf(org) ? nameKey(m.emp) : "" }; })();
    const d = await rpc("semis_logi_learn_start", { p_k: st.code, p_ticket: st.ticket, p });
    if (!(d && d.ok && d.rid)) return false;
    const was = st.s0;
    st.rid = d.rid; st.elapsed0 = Number(d.elapsed) || 0; st.t0 = now(); st.s0 = s0Of(d.elapsed);
    if (st.noBody || !wasReset(was, st.s0)) return true;
    zero(); st.sid = ""; st.ink = 0; st.msg = ""; st.notice = NOTICE; st.view = "p2";
    saveDraft(); render();
    try { window.scrollTo(0, 0); } catch (e) { /* 없음 */ }
    loadMedia();
    return "reset";
  }
  function itemHTML(it) {
    const nm = esc(it.name || "");
    if (it.type === "image") return `<figure class="img"><img data-mi="${it.i}" alt="${nm}"></figure>`;
    if (it.type === "video") {
      const v = st.vids[it.i] || {};
      return `<figure class="vid"><video data-mi="${it.i}" controls playsinline preload="metadata" controlsList="nodownload noplaybackrate" disablepictureinpicture aria-label="교육 동영상"></video>
        <figcaption><button type="button" class="ln-spd" data-spd="${it.i}" aria-pressed="false">1.2배 빠르게</button><span class="ln-vst${v.done ? " ok" : ""}" data-vst="${it.i}">${v.done ? "시청 완료" : "끝까지 시청해 주세요"}</span></figcaption></figure>`;
    }
    /* 문서 — 브라우저가 바로 보여 주는 PDF · TXT 만 '열어 보기', 이름을 눌러도 같은 동작. 내려받기는 늘(원래 파일 이름으로) */
    const ext = extOf(it.name), view = VIEWABLE.test(ext);
    const fo = `data-mi="${it.i}" data-fo target="_blank" rel="noopener" aria-disabled="true"`, fd = `data-mi="${it.i}" data-fd aria-disabled="true"`;
    return `<div class="ln-file">
      <span class="ln-fext${ext === "PDF" ? " pdf" : ""}" aria-hidden="true">${esc(ext || "파일")}</span>
      <a class="ln-fname" ${view ? fo : fd} title="${nm}">${nm || "교육 자료"}</a>
      <span class="ln-facts">
        ${view ? `<a class="ln-fbtn" ${fo}>${ICO.open}<span>열어 보기</span></a>` : ""}
        <a class="ln-fbtn pri" ${fd}>${ICO.down}<span>내려받기</span></a>
      </span>
    </div>`;
  }
  const VIEWABLE = /^(PDF|TXT)$/;
  function extOf(name) { const m = /\.([A-Za-z0-9]{1,6})$/.exec(String(name || "").trim()); return m ? m[1].toUpperCase() : ""; }
  /* 저장소 서명 주소에 download= 를 붙이면 서버가 첨부(Content-Disposition)로 내려 준다 — 저장소 경로는 한글이 _ 로 바뀌어 있어 원래 이름을 넘긴다.
     a[download] 는 다른 출처라 브라우저가 무시하므로 서버 머리말에 맡긴다 */
  function dlHref(url, name) {
    const u = String(url || "").split("#")[0];
    return u + (u.indexOf("?") >= 0 ? "&" : "?") + "download=" + encodeURIComponent(String(name || "").trim());
  }
  /* 서명 주소는 3시간 — 오래 열어 둔 화면에서 누르면 먼저 새 주소를 받아 이어서 연다(새 창은 팝업 막힘을 피하려고 누를 때 바로 연다) */
  async function fileClick(ev) {
    const a = ev.currentTarget;
    if (a.getAttribute("aria-disabled") === "true") { ev.preventDefault(); return; }
    if (!st.mediaExp || now() < st.mediaExp - 5 * 60000) return;
    ev.preventDefault();
    const view = a.hasAttribute("data-fo");
    let w = null;
    if (view) { try { w = window.open("", "_blank"); } catch (e) { w = null; } }
    await loadMedia();
    const href = !st.mediaErr && st.mediaExp > now() ? a.getAttribute("href") : "";
    if (!href) { if (w) { try { w.close(); } catch (e) { /* 없음 */ } } return; }
    if (w) { try { w.opener = null; w.location.href = href; } catch (e) { api._open(href); } }
    else if (view) window.open(href, "_blank", "noopener");
    else api._open(href);
  }
  /* 본문의 [사진 n] = n 번째 사진 자료(관리 화면이 저장할 때 맞춘다). 본문에 나온 사진은 아래 자료 목록에 되풀이하지 않는다 */
  const bodyPic = (n) => st.items.filter(it => it.type === "image")[n - 1];
  function p2HTML() {
    const inb = MD() && MD().picsIn ? MD().picsIn(st.body).map(bodyPic).filter(Boolean) : [], rest = st.items.filter(it => inb.indexOf(it) < 0);
    return stepsHTML(2) + heroHTML(false) + `<section class="ln-card">
      <h2>교육 내용</h2>
      ${st.notice ? `<p class="ln-msg" id="ln-notice" role="status">${esc(st.notice)}</p>` : ""}
      <div class="ln-body">${MD() ? MD().html(st.body, { pic: (n) => { const it = bodyPic(n); return it ? itemHTML(it) : ""; } }) : esc(st.body)}</div>
      ${rest.length ? `<div class="ln-media">${rest.map(itemHTML).join("")}</div>` : ""}
      <p class="ln-msg" id="ln-media-err"${st.mediaErr ? "" : " hidden"}>${esc(st.mediaErr)}</p>
      <div class="ln-end" id="ln-end"></div>
    </section>
    <div class="ln-foot" id="ln-foot"><div class="ln-foot-in"><div class="ln-foot-t" id="ln-foot-t"></div>
      <button type="button" class="ln-btn pri" id="ln-next2" hidden>다음</button></div></div>`;
  }
  function paintMedia() {
    $$("[data-mi]").forEach(el => {
      const u = st.media[el.dataset.mi];
      if (!u) return;
      if (el.tagName === "A") {
        if (el.hasAttribute("data-fd")) {
          const it = st.items.find(x => String(x.i) === String(el.dataset.mi)), nm = String((it && it.name) || "").trim();
          el.href = dlHref(u, nm);
          if (nm) el.setAttribute("download", nm);
        } else el.href = u;
        el.removeAttribute("aria-disabled");
      }
      /* 그림 · 동영상은 처음 한 번만 — 주소를 새로 받아도 보던 동영상이 처음부터 다시 불러와지지 않게 */
      else if (!el.getAttribute("src")) el.setAttribute("src", u);
    });
    const me = $("#ln-media-err");
    if (me) { me.textContent = st.mediaErr; me.hidden = !st.mediaErr; }
  }
  function foot() {
    const t = $("#ln-foot-t"), nx = $("#ln-next2"), box = $("#ln-foot");
    if (!t || !nx) return;
    /* 동영상 교육은 시청이 끝나면 '다음'만 보인다(시간 막대 없음). 글 · 사진 교육은 남은 일 + 시간 막대 */
    const hv = hasVid(), vl = vidsLeft(), l = left();
    const todo = [];
    if (!hv && !st.seen) todo.push("끝까지 읽어 주세요");
    if (hv && !vl && !st.seen) todo.push("아래 끝까지 내려 주세요");
    if (!todo.length && !hv && l) todo.push(l + "초 뒤에 다음으로 넘어갈 수 있습니다");
    const pct = need() ? Math.min(100, Math.round(elapsed() / need() * 100)) : 100;
    t.innerHTML = complete() ? "<b>교육 내용을 모두 확인했습니다.</b>" : esc(todo.join(" · ")) + (hv ? "" : '<div class="ln-bar" aria-hidden="true"><i></i></div>');
    const bi = t.querySelector(".ln-bar i");   // CSP: 인라인 style 속성 대신 CSSOM
    if (bi) bi.style.width = pct + "%";
    nx.hidden = !complete();
    if (box) box.hidden = hv && !complete() && !todo.length;
  }
  let ticker = null, io = null;
  function checkEnd() {
    const e = $("#ln-end");
    if (!e || st.seen) return;
    const r = e.getBoundingClientRect();
    const h = window.innerHeight || document.documentElement.clientHeight || 0;
    if (h && r.top <= h + 4) { st.seen = true; saveDraft(); foot(); }
  }
  function wireVideo(v) {
    const i = v.dataset.mi, s = st.vids[i] || (st.vids[i] = { max: 0, done: false });
    let saved = Math.floor(s.max || 0);
    v.addEventListener("timeupdate", () => {
      if (!v.seeking && v.currentTime > s.max && v.currentTime - s.max < 2.5) s.max = v.currentTime;
      if (s.max - saved >= 5) { saved = Math.floor(s.max); saveDraft(); }
    });
    /* 이어 보기 — 전에 본 데서 시작 */
    v.addEventListener("loadedmetadata", () => { if (!s.done && s.max > 3 && v.currentTime < 1) { try { v.currentTime = Math.max(0, s.max - 2); } catch (e) { /* 없음 */ } } });
    v.addEventListener("seeking", () => { if (!s.done && v.currentTime > s.max + 1) v.currentTime = s.max; });
    /* 빠르게 보기는 1.2배까지만 */
    const spd = $(`[data-spd="${i}"]`);
    const paintSpd = () => { if (spd) { const on = v.playbackRate > 1.01; spd.setAttribute("aria-pressed", on ? "true" : "false"); spd.textContent = on ? "1.2배 보는 중" : "1.2배 빠르게"; } };
    v.addEventListener("ratechange", () => { if (!s.done && v.playbackRate > FAST + 0.01) v.playbackRate = FAST; paintSpd(); });
    if (spd) spd.onclick = () => { try { v.playbackRate = v.playbackRate > 1.01 ? 1 : FAST; } catch (e) { /* 없음 */ } paintSpd(); };
    /* 화면을 내려도 크기가 바뀌지 않게 — 영상 비율을 받아 자리를 고정(CSP: CSSOM) */
    v.addEventListener("loadedmetadata", () => { if (v.videoWidth && v.videoHeight) v.style.aspectRatio = v.videoWidth + " / " + v.videoHeight; });
    v.addEventListener("ended", () => {
      const dur = Number(v.duration) || 0;
      if (s.done || (dur && s.max < dur - 3)) return;
      s.done = true; saveDraft();
      const lb = $(`[data-vst="${i}"]`);
      if (lb) { lb.textContent = "시청 완료"; lb.classList.add("ok"); }
      foot();
    });
  }
  function wireP2() {
    $$("video[data-mi]").forEach(wireVideo);
    $$(".ln-file a[data-mi]").forEach(a => a.addEventListener("click", fileClick));
    const end = $("#ln-end");
    if (end && typeof window.IntersectionObserver === "function") {
      io = new IntersectionObserver((es) => { if (es.some(x => x.isIntersecting)) { st.seen = true; saveDraft(); foot(); } });
      io.observe(end);
    }
    window.addEventListener("scroll", checkEnd, { passive: true });
    setTimeout(checkEnd, 300);
    $("#ln-next2").onclick = () => { if (!complete()) return; st.view = "p3"; render(); try { window.scrollTo(0, 0); } catch (e) { /* 없음 */ } };
    paintMedia();
    foot();
    if (ticker) clearInterval(ticker);
    ticker = setInterval(() => { if (st.view !== "p2") { clearInterval(ticker); ticker = null; return; } foot(); }, 1000);
  }

  /* ── ③ 서명 ── */
  let pad = null;
  function p3HTML() {
    const p = st.person || {};
    /* 서명란이 화면 가운데 바로 보이게 — 위쪽은 이름 한 줄만 */
    return stepsHTML(3) + `<section class="ln-card ln-sign">
      <h2>서명</h2>
      <p class="ln-who1"><b>${esc(p.name || "")}</b><span>${esc([p.org, p.part].filter(Boolean).join(" · "))}</span>${p.emp ? `<span class="mono">${esc(p.emp)}</span>` : ""}</p>
      <div class="ln-pad${st.ink ? " inked" : ""}" id="ln-pad"><canvas id="ln-canvas" aria-label="서명란"></canvas><span class="ln-pad-ph">여기에 서명해 주세요</span></div>
      <div class="ln-pad-acts">${st.noBody ? "<span></span>" : '<button type="button" class="ln-link" id="ln-back">교육 내용 다시 보기</button>'}<button type="button" class="ln-link" id="ln-clear">지우기</button></div>
      <p class="ln-agree">교육 내용을 확인하였으며, 업무에서 지키겠습니다.</p>
      <p class="ln-msg" id="ln-msg"${st.msg ? "" : " hidden"}>${esc(st.msg)}</p>
      <button type="button" class="ln-btn pri wide" id="ln-submit" ${inkOk() ? "" : "disabled"}>제출</button>
    </section>`;
  }
  /* 서명이 됐는지 — 점 몇 개(획 수)만 세면 짧고 빠른 서명(폰은 움직임을 묶어 보내 점이 적음)이 '제출'을 못 켰다(v1.119) → 그은 길이도 본다 */
  const inkOk = () => st.ink >= 8 || (st.ink >= 3 && (st.inkLen || 0) >= 40);
  function wireP3() {
    const cv = $("#ln-canvas"), box = $("#ln-pad");
    st.ink = 0; st.inkLen = 0;
    const ctx = cv && cv.getContext ? cv.getContext("2d") : null;
    /* 다크 모드(v1.77.1) — 브라우저가 화면을 강제로 어둡게 하면 서명란 바탕(CSS)만 검게 바뀌어 검은 글씨가 안 보인다.
       보이는 서명란은 흰 바탕을 그림 안에 직접 칠하고(어둡게 뒤집혀도 바탕과 글씨가 함께 뒤집혀 늘 구분됨),
       제출용은 흰 바탕 없는 투명 그림(ink)에 같은 획을 따로 그린다 */
    const ink = ctx ? document.createElement("canvas") : null, ictx = ink && ink.getContext ? ink.getContext("2d") : null;
    const ctxs = [ctx, ictx].filter(Boolean);
    const paper = () => { if (!ctx) return; ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, cv.width, cv.height); ctx.restore(); };
    const fit = () => {
      if (!ctx) return;
      const r = cv.getBoundingClientRect(), dpr = Math.min(3, window.devicePixelRatio || 1);
      cv.width = Math.max(1, Math.round(r.width * dpr)); cv.height = Math.max(1, Math.round(r.height * dpr));
      if (ink) { ink.width = cv.width; ink.height = cv.height; }
      ctxs.forEach(x => { x.setTransform(dpr, 0, 0, dpr, 0, 0); x.lineCap = "round"; x.lineJoin = "round"; x.lineWidth = 2.6; x.strokeStyle = "#111827"; x.fillStyle = "#111827"; });
      paper();
    };
    fit();
    let down = false, last = null;
    const pt = (ev) => { const r = cv.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
    const mark = (d) => {
      st.ink++; st.inkLen = (st.inkLen || 0) + (d || 0);
      if (box) box.classList.add("inked");
      const sb = $("#ln-submit"); if (sb) sb.disabled = !inkOk();
    };
    /* 화면 고정(v1.76.3) — 서명란 안 손가락 움직임이 화면을 끌어 올리거나(iOS · 카카오톡 등 앱 안 브라우저는 touch-action 을 무시하기도 함)
       당겨서 새로고침 · 두 손가락 확대 · 길게 눌러 돋보기로 새지 않게 터치 이벤트 자체를 막는다(포인터 이벤트는 그대로 온다) */
    const hold = (ev) => { if (ev.cancelable) ev.preventDefault(); };
    if (box) ["touchstart", "touchmove", "touchend", "gesturestart", "gesturechange"].forEach(t => box.addEventListener(t, hold, { passive: false }));
    cv.addEventListener("pointerdown", (ev) => { if (ev.isPrimary === false) return; down = true; last = pt(ev); try { cv.setPointerCapture(ev.pointerId); } catch (e) { /* 없음 */ } ctxs.forEach(x => { x.beginPath(); x.arc(last.x, last.y, 1.2, 0, Math.PI * 2); x.fillStyle = "#111827"; x.fill(); }); mark(); ev.preventDefault(); });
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
    $("#ln-clear").onclick = () => { ctxs.forEach(x => { x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cv.width, cv.height); x.restore(); }); paper(); st.ink = 0; st.inkLen = 0; if (box) box.classList.remove("inked"); $("#ln-submit").disabled = true; };
    const bk = $("#ln-back"); if (bk) bk.onclick = () => { st.view = "p2"; render(); };
    $("#ln-submit").onclick = submit;
  }
  /* 서명 그림 — 가로 480px PNG(투명 바탕)로 줄여 보낸다 */
  function exportSign() {
    if (!pad || !pad.ctx) return "";
    const W = 480, H = Math.max(120, Math.round(pad.cv.height * W / Math.max(1, pad.cv.width)));
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const x = c.getContext("2d");
    x.drawImage(pad.ink || pad.cv, 0, 0, W, H);
    return c.toDataURL("image/png");
  }
  async function submit() {
    if (!inkOk()) return;
    const sign = api.exportSign();
    if (!/^data:image\/png;base64,/.test(sign)) { st.msg = "서명을 저장하지 못했습니다. 다시 서명해 주세요."; showMsg(); return; }
    if (!st.sid) st.sid = uid();
    saveDraft();
    busy(true, "제출하는 중");
    try {
      let d = null;
      for (let i = 0; i < 2; i++) {
        d = await rpc("semis_logi_learn_submit", { p_k: st.code, p_ticket: st.ticket, p: { rid: st.rid, sign, sid: st.sid, secs: Math.round(elapsed()) } });
        if (!(d && (d.error === "ticket" || d.error === "start") && i === 0)) break;
        await ensureTicket(true);
        const re = await restart();
        if (re === "reset") { busy(false); return; }
        if (!re) break;
      }
      /* 시간이 조금 모자라면(동영상을 1.2배로 본 경우) 안내 없이 기다렸다가 한 번 더 보낸다 — 최대 60초 */
      if (d && d.error === "too_fast" && hasVid() && (Number(d.wait) || 0) <= 60) {
        await new Promise(r => setTimeout(r, (Math.max(0, Number(d.wait) || 0) + 1) * 1000));
        d = await rpc("semis_logi_learn_submit", { p_k: st.code, p_ticket: st.ticket, p: { rid: st.rid, sign, sid: st.sid, secs: Math.round(elapsed()) } });
      }
      busy(false);
      /* 'done' = 이 기록은 이미 이수 처리됨(다른 창 · 앞 제출의 응답을 못 받은 경우 등). 빨간 안내 대신 완료 화면으로(v1.119 — 12-10 같은 자리에서
         서명을 세 번 다시 해도 '이미 이수했습니다' 글만 떠 완료가 안 되는 줄 안 일) */
      if (d && (d.ok || d.error === "done")) {
        st.done = { at: d.at || "", name: d.name || (st.person && st.person.name), again: !d.ok };
        st.sign = d.ok ? sign : ""; st.cert = "";
        st.view = "done"; dropDraft(); render();
        try { window.scrollTo(0, 0); } catch (e) { /* 없음 */ }
        return;
      }
      if (d && ERR[d.error] && d.error !== "invalid") { fail(d.error, d); return; }
      st.msg = d && d.error === "too_fast" ? "교육 내용을 확인하는 시간이 부족합니다. " + (d.wait || 10) + "초 뒤에 다시 제출해 주세요."
        : d && d.error === "sign" ? "서명을 다시 해 주세요."
        : "제출하지 못했습니다. 잠시 후 다시 눌러 주세요.";
    } catch (e) {
      busy(false);
      st.msg = "연결할 수 없습니다. 인터넷 연결을 확인한 뒤 다시 눌러 주세요.";
    }
    showMsg();
  }
  function showMsg() { const m = $("#ln-msg"); if (m) { m.textContent = st.msg; m.hidden = !st.msg; } }

  /* ── 완료 ── */
  /* 완료 화면 — 명단 사람이면 바로 아래 '다음 교육 진행하기' + 남은 교육(내 교육과 같은 서버 조회). 이수증은 그 아래 */
  function doneHTML() {
    const d = st.done || {}, mine = !!(st.pick && st.pick.pid);
    return heroHTML(false) + `<section class="ln-card ln-done">
      <div class="ln-done-ico">${ICO.check}</div>
      <h1>${d.again ? "이미 이수하셨습니다." : "수고하셨습니다."}</h1>
      <p>${esc(d.name || "")}님의 교육 이수${d.again ? "가 확인됩니다" : "가 접수되었습니다"}.</p>
      <p class="mono">${esc(d.at || "")}</p>
    </section>
    ${mine ? `<div class="ln-next" id="ln-next">${nextHTML()}</div>` : ""}
    ${!d.again && st.sign ? `<section class="ln-card ln-cert" id="ln-cert" hidden><h2>교육 이수증</h2><img id="ln-cert-img" alt="교육 이수증">
        ${isTouch() ? `<p class="ln-hold">이수증을 <b>길게 눌러</b> '이미지 저장'을 고르세요.</p>` : `<button type="button" class="ln-btn wide" id="ln-save">이수증 그림 내려받기</button>`}
        <p class="ln-msg info" id="ln-save-msg" hidden></p></section>` : ""}`;
  }
  function nextHTML() {
    const n = st.next || { state: "load", list: [] }, list = n.list || [];
    return `<button type="button" class="ln-btn pri wide ln-go" id="ln-go"${list.length ? "" : " disabled"}>${n.state === "load" ? '<span class="ln-spin sm" aria-hidden="true"></span>' : ""}<span>다음 교육 진행하기</span>${list.length ? ICO.next : ""}</button>
      ${list.length ? `<section class="ln-group" aria-labelledby="ln-next-h"><h2 class="ln-group-h" id="ln-next-h">남은 교육 <span class="mono">${list.length}</span></h2><ul class="ln-list">${list.map(rowHTML).join("")}</ul></section>` : ""}
      ${n.state === "ok" && !list.length ? `<p class="ln-next-msg">남은 교육이 없습니다. 모든 교육을 완료하셨습니다.</p>` : ""}
      ${n.state === "err" ? `<p class="ln-next-msg">남은 교육을 불러오지 못했습니다. <button type="button" class="ln-link" id="ln-next-re">다시 확인</button></p>` : ""}
      <button type="button" class="ln-link ln-tomy" id="ln-tomy">내 교육 목록 보기</button>`;
  }
  /* 다음 교육으로 넘어갈 때 본인을 이 기기에 기억(누를 때만 — 공용 기기에서 저절로 남지 않게) */
  function remember() { const m = meGet(); if (st.pick && st.pick.pid && (!m || m.pid !== st.pick.pid)) meSet(st.q || st.pick.name, st.pick); }
  function wireNext() {
    const list = (st.next && st.next.list) || [];
    const g = $("#ln-go"); if (g) g.onclick = () => { const c = list[0]; if (!c) return; remember(); viaSet(c.code, c.st === "doing" ? "doing" : "todo"); location.hash = c.code; };
    $$("#ln-next .ln-item[data-code]").forEach(a => a.addEventListener("click", () => { remember(); viaSet(a.dataset.code, a.dataset.st); }));
    const re = $("#ln-next-re"); if (re) re.onclick = loadNext;
    const tm = $("#ln-tomy"); if (tm) tm.onclick = () => { remember(); viaDrop(); location.hash = "my"; };
  }
  function paintNext() { const box = $("#ln-next"); if (!box) return; box.innerHTML = nextHTML(); wireNext(); }
  async function loadNext() {
    if (!(st.pick && st.pick.pid)) return;
    const code = st.code, pid = st.pick.pid, m = meGet();
    const q = m && m.pid === pid ? m.q : (st.q || st.pick.name);
    st.next = { state: "load", list: [] }; paintNext();
    let next = { state: "err", list: [] };
    try {
      const d = await mineLoad(q, pid), p = d && d.ok && d.people && d.people[0];
      if (p) next = { state: "ok", list: todoSort((Array.isArray(p.courses) ? p.courses : []).filter(c => c.st !== "done" && c.code !== code)) };
    } catch (e) { /* 아래 안내 */ }
    if (st.view !== "done" || st.code !== code) return;
    st.next = next; paintNext();
  }
  /* ── 교육 이수증(서명 포함) 카드 그림 — 사진첩에 저장 ── */
  const LG_A = [[0.846, 0.151], [0.613, 0.151], [0.109, 0.551], [0.372, 0.551], [0.372, 0.389], [0.65, 0.389]];
  const LG_B = [[0.861, 0.418], [0.673, 0.418], [0.673, 0.632], [0.395, 0.632], [0.126, 0.879], [0.524, 0.879]];
  const isTouch = () => (navigator.maxTouchPoints || 0) > 0 || "ontouchstart" in window;
  function drawLogo(x, ox, oy, h) {   // 회사 로고(글자 + 표지) — 높이 h
    const k = h / 30;
    x.save(); x.translate(ox, oy); x.scale(k, k);
    x.fillStyle = "#111"; x.textBaseline = "alphabetic"; x.textAlign = "left";
    x.font = "italic 900 25px 'Arial Black','Helvetica Neue',Arial,sans-serif";
    const w = x.measureText("AIRZETA").width || 118;
    x.save(); x.translate(1, 24.5); x.scale(118 / w, 1); x.fillText("AIRZETA", 0, 0); x.restore();
    const poly = (a, c) => { x.beginPath(); a.forEach(([px, py], i) => { const X = 123 + px * 30, Y = -1 + py * 30; if (i) x.lineTo(X, Y); else x.moveTo(X, Y); }); x.closePath(); x.fillStyle = c; x.fill(); };
    poly(LG_A, "#5a5a5a"); poly(LG_B, "#111");
    x.restore();
  }
  function wrapText(x, text, maxW, maxLines) {
    const out = []; let line = "";
    Array.from(String(text || "")).forEach(ch => {
      if (x.measureText(line + ch).width > maxW && line) { out.push(line); line = ch === " " ? "" : ch; } else line += ch;
    });
    if (line) out.push(line);
    if (out.length > maxLines) { out.length = maxLines; out[maxLines - 1] = out[maxLines - 1].slice(0, -1) + "…"; }
    return out;
  }
  function certCanvas(signImg) {
    const W = 720, H = 900, c = document.createElement("canvas");
    c.width = W; c.height = H;
    const x = c.getContext ? c.getContext("2d") : null;
    if (!x) return null;
    const f = st.info || {}, p = st.person || {}, d = st.done || {};
    const F = "-apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', sans-serif";
    x.fillStyle = "#ffffff"; x.fillRect(0, 0, W, H);
    x.fillStyle = "#0f766e"; x.fillRect(0, 0, W, 14);
    x.strokeStyle = "#d9dee0"; x.lineWidth = 2; x.strokeRect(1, 1, W - 2, H - 2);
    x.textAlign = "left"; x.textBaseline = "alphabetic";
    x.fillStyle = "#0f766e"; x.font = "700 26px " + F; x.fillText("교육 이수증", 56, 92);
    x.fillStyle = "#6b7780"; x.font = "500 22px " + F; x.textAlign = "right"; x.fillText((f.kind ? f.kind + " 교육" : "교육"), W - 56, 92); x.textAlign = "left";
    x.fillStyle = "#0e1a1f"; x.font = "700 40px " + F;
    let y = 170;
    wrapText(x, f.title || "교육", W - 112, 3).forEach(l => { x.fillText(l, 56, y); y += 54; });
    y += 14; x.strokeStyle = "#e3e7e9"; x.lineWidth = 2; x.beginPath(); x.moveTo(56, y); x.lineTo(W - 56, y); x.stroke(); y += 52;
    const row = (k, v) => { if (!v) return; x.fillStyle = "#6b7780"; x.font = "500 24px " + F; x.fillText(k, 56, y); x.fillStyle = "#0e1a1f"; x.font = "600 28px " + F; x.fillText(wrapText(x, v, W - 112 - 150, 1)[0] || "", 206, y); y += 50; };
    row("이름", d.name || p.name || "");
    row("소속", [p.org, p.part].filter(Boolean).join(" · "));
    row("사번", p.emp || "");
    row("이수 일시", d.at || "");
    const by = Math.max(y + 8, 520), bh = H - 130 - by;
    x.fillStyle = "#f6f8f8"; x.fillRect(56, by, W - 112, bh);
    x.strokeStyle = "#d9dee0"; x.lineWidth = 2; x.strokeRect(56, by, W - 112, bh);
    x.fillStyle = "#6b7780"; x.font = "500 20px " + F; x.fillText("서명", 72, by + 34);
    if (signImg && signImg.width) {
      const k = Math.min((W - 160) / signImg.width, (bh - 50) / signImg.height);
      const sw = signImg.width * k, sh = signImg.height * k;
      x.drawImage(signImg, (W - sw) / 2, by + 40 + (bh - 50 - sh) / 2, sw, sh);
    }
    drawLogo(x, 56, H - 84, 34);
    x.fillStyle = "#6b7780"; x.font = "500 20px " + F; x.textAlign = "right"; x.fillText("H:drive 교육 전파 · 서명", W - 56, H - 58);
    return c;
  }
  function makeCert() {
    return new Promise((res) => {
      try {
        const im = new Image();
        im.onload = () => { try { const c = certCanvas(im); res(c ? c.toDataURL("image/jpeg", 0.92) : ""); } catch (e) { res(""); } };
        im.onerror = () => res("");
        im.src = st.sign;
      } catch (e) { res(""); }
    });
  }
  /* 이수증 저장 — 휴대폰은 그림을 길게 눌러 저장(공유 창은 사진첩이 안 보여 헷갈린다는 의견 — Mark 11-14), PC 는 내려받기 */
  async function saveCert() {
    const msg = $("#ln-save-msg"), say = (t) => { if (msg) { msg.textContent = t; msg.hidden = !t; } };
    const HOLD = "그림을 길게 눌러 '이미지 저장'을 고르세요.";
    if (isTouch()) { say(HOLD); return; }
    const name = "edu-cert-" + (String((st.done && st.done.at) || "").slice(0, 10).replace(/-/g, "") || "0") + ".jpg";
    try {
      const bin = atob(String(st.cert).split(",")[1] || ""), u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      const blob = new Blob([u8], { type: "image/jpeg" });   // CSP: data: 주소는 fetch 하지 않는다
      const u = URL.createObjectURL(blob), a = document.createElement("a");
      a.href = u; a.download = name; a.rel = "noopener";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => { try { URL.revokeObjectURL(u); } catch (e) { /* 없음 */ } }, 4000);
      say("저장했습니다.");
    } catch (e) { say("그림을 마우스 오른쪽 단추로 눌러 저장하세요."); }
  }
  async function wireDone() {
    if ($("#ln-next")) { wireNext(); loadNext(); }
    const box = $("#ln-cert");
    if (!box) return;
    if (!st.cert) st.cert = await makeCert();
    const img = $("#ln-cert-img");
    if (!st.cert || !img) return;
    img.src = st.cert; box.hidden = false;
    const b = $("#ln-save"); if (b) b.onclick = saveCert;
  }

  /* ── 내 교육 — 이름 또는 사번으로 남은 교육을 보고, 누르면 그 교육(learn.html#코드)으로 ── */
  /* 본인은 이 기기에 12시간만 기억한다(같은 PC 를 여럿이 쓰는 사무실 — '다른 사람으로 확인'으로 바로 지움).
     교육 화면이 이름 찾기를 건너뛰는 것은 목록에서 누르고 들어온 그 교육뿐(이 탭 sessionStorage) — QR · 교육 주소로 바로 열면 늘 이름부터 */
  const ME = "semisl:learn:me", VIA = "semisl:learn:via", ME_MS = 12 * 3600 * 1000;
  const PID_RE = /^[A-Za-z0-9_-]{1,40}$/;
  const my = { ticket: "", exp: 0, busy: null, q: "", people: null, person: null, msg: "" };   // 표는 화면을 오가도 다시 풀지 않게 상태 밖에
  const tab = () => { try { return window.sessionStorage; } catch (e) { return null; } };
  function meGet() {
    let d = null;
    try { d = JSON.parse(store().getItem(ME) || "null"); } catch (e) { d = null; }
    if (!d || typeof d !== "object") return null;
    const age = Date.now() - Number(d.ts || 0);
    if (!PID_RE.test(String(d.pid || "")) || !(age >= -60000 && age < ME_MS)) { meDrop(); return null; }
    return d;
  }
  function meSet(q, p) {
    try { store().setItem(ME, JSON.stringify({ q: norm(q).slice(0, 30), pid: String(p.pid), name: norm(p.name).slice(0, 20), org: norm(p.org).slice(0, 30),
      part: norm(p.part).slice(0, 30), emp: norm(p.emp).slice(0, 12), title: norm(p.title).slice(0, 20), ts: Date.now() })); } catch (e) { /* 저장소 없음 */ }
  }
  function meDrop() { try { store().removeItem(ME); } catch (e) { /* 저장소 없음 */ } }
  function viaGet() {
    let d = null;
    try { d = JSON.parse(tab().getItem(VIA) || "null"); } catch (e) { d = null; }
    return d && /^[a-z2-9]{12}$/.test(String(d.code || "")) ? { code: d.code, st: d.st === "doing" ? "doing" : "todo" } : null;
  }
  function viaSet(code, s) { try { tab().setItem(VIA, JSON.stringify({ code, st: s })); } catch (e) { /* 저장소 없음 */ } }
  function viaDrop() { try { tab().removeItem(VIA); } catch (e) { /* 저장소 없음 */ } }
  function knownSetup() {
    const v = viaGet(), me = meGet();
    if (!v || v.code !== st.code || !me) return;
    if (st.pick && st.pick.pid !== me.pid) st.resume = null;   // 이 기기에 남은 다른 사람의 작성 중 내용은 잇지 않음
    st.via = v; st.known = true; st.manual = null; st.list = null; st.q = me.q;
    st.pick = { pid: me.pid, name: me.name, org: me.org, part: me.part, emp: me.emp, title: me.title, tgt: true, done: null };
  }

  async function ensureMine(force) {
    if (!force && my.ticket && my.exp * 1000 - now() > 10 * 60000) return my.ticket;
    if (my.busy) return my.busy;
    my.busy = (async () => {
      let d = null;
      for (let i = 0; i < 2; i++) {
        const ch = await rpc("semis_logi_challenge", {});
        if (!ch || !ch.ok || !ch.c) throw new Error("challenge");
        const x = await window.SemisPow.solve(String(ch.c), Number(ch.d) || 18);
        d = await rpc("semis_logi_learn_mine_ticket", { p_pow: { c: String(ch.c), x: String(x) } });
        if (!(d && /^pow/.test(String(d.error || "")))) break;
      }
      if (!d || !d.ok || !d.ticket) { const e = new Error(String((d && d.error) || "ticket")); e.code = d && d.error; e.d = d; throw e; }
      my.ticket = String(d.ticket); my.exp = Number(d.exp) || Math.floor(now() / 1000) + 3 * 3600;
      return my.ticket;
    })();
    try { return await my.busy; } finally { my.busy = null; }
  }
  async function mineLoad(q, pid) {
    let d = null;
    for (let i = 0; i < 2; i++) {
      const tk = await ensureMine(i > 0);
      d = await rpc("semis_logi_learn_mine", { p_ticket: tk, p_q: q, p_pid: pid || null });
      if (!(d && d.error === "ticket")) break;
    }
    return d;
  }
  const hasNum = (v) => /[0-9]/.test(v);
  const qOk = (v) => (hasNum(v) ? /^[0-9A-Za-z-]{3,14}$/.test(nameKey(v)) : nameKey(v).length >= 2);
  async function myFind() {
    const inp = $("#ln-my-q");
    const v = norm(inp ? inp.value : my.q).slice(0, 30);
    my.q = v; my.msg = ""; my.people = null;
    if (!qOk(v)) {
      my.msg = hasNum(v) ? "사번을 다시 확인해 주세요." : "이름을 두 글자 이상 적어 주세요.";
      render(); const i = $("#ln-my-q"); if (i) i.focus(); return;
    }
    busy(true, "확인하는 중");
    try {
      const d = await mineLoad(v, null);
      busy(false);
      if (!d || !d.ok) {
        if (d && d.error === "limit") { fail("limit", d); return; }
        my.msg = d && d.error === "emp" ? "사번을 다시 확인해 주세요." : d && d.error === "name" ? "이름을 다시 확인해 주세요." : "확인하지 못했습니다. 잠시 후 다시 시도해 주세요.";
      } else {
        const L = (d.people || []).slice(0, 10);
        if (L.length === 1) { myChoose(L[0]); return; }
        if (!L.length) my.msg = "명단에서 찾지 못했습니다. " + (d.by === "emp" ? "사번" : "이름") + "을 다시 확인해 주세요.";
        else my.people = L;
      }
    } catch (e) {
      busy(false);
      my.msg = e && e.code === "limit" ? ERR.limit[0] : "연결할 수 없습니다. 인터넷 연결을 확인해 주세요.";
    }
    render();
    const f = $(".ln-pick") || $("#ln-my-q");
    if (f && f.focus) f.focus();
  }
  function myChoose(p) {
    my.person = p; my.people = null; my.msg = "";
    meSet(my.q, p);
    st.view = "mlist"; render();
    try { window.scrollTo(0, 0); } catch (e) { /* 없음 */ }
  }
  function mFindHTML() {
    const L = my.people;
    return `<section class="ln-card ln-myf">
      <button type="button" class="ln-bm" id="ln-bm" aria-expanded="false" aria-controls="ln-bm-pop">${ICO.star}<span>즐겨찾기</span></button>
      <div class="ln-bm-pop" id="ln-bm-pop" role="dialog" aria-labelledby="ln-bm-h" hidden>${bmHTML()}</div>
      <span class="ln-myf-ico" aria-hidden="true">${ICO.book}</span>
      <h1>내 교육 확인</h1>
      <p class="ln-myf-sub">이름이나 사번을 넣으면 아직 마치지 않은 교육을 보여 드립니다.</p>
      <div class="ln-f"><label class="ln-l" for="ln-my-q">이름 또는 사번</label>
        <div class="ln-row"><input id="ln-my-q" maxlength="30" autocomplete="name" enterkeyhint="search" value="${esc(my.q)}"><button type="button" class="ln-btn" id="ln-my-go">확인</button></div></div>
      <p class="ln-msg" id="ln-my-msg"${my.msg ? "" : " hidden"}>${esc(my.msg)}</p>
      ${L && L.length ? `<h2 class="ln-myf-h">어느 분이신가요?</h2><div class="ln-res" role="group" aria-label="찾은 사람">${L.map(p => `<button type="button" class="ln-pick" data-pid="${esc(p.pid)}">
        <b>${esc(p.name)}</b><span class="ln-org">${esc([p.org, p.part, p.title].filter(Boolean).join(" · "))}</span>
        <span class="ln-emp">${p.emp ? `사번<span class="mono">${esc(p.emp)}</span>` : ""}</span></button>`).join("")}</div>` : ""}
    </section>`;
  }
  function wireMFind() {
    const inp = $("#ln-my-q");
    if (inp) {
      inp.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && !ev.isComposing) { ev.preventDefault(); myFind(); } });
      inp.addEventListener("focus", () => { if (!my.ticket && !my.busy) ensureMine().catch(() => { /* 확인 때 다시 */ }); }, { once: true });
    }
    $("#ln-my-go").onclick = myFind;
    wireBm();
    $$(".ln-pick[data-pid]").forEach(b => { b.onclick = () => { const p = (my.people || []).find(x => x.pid === b.dataset.pid); if (p) myChoose(p); }; });
  }
  /* 즐겨찾기(v1.117) — 웹 페이지가 브라우저 즐겨찾기를 직접 만들 수는 없어(옛 IE 의 AddFavorite 뿐) 이 기기에서 하는 방법만 한 줄로 보여 준다 */
  function bmEnv() {
    const ua = navigator.userAgent || "";
    if (isKakao()) return "kakao";
    if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1)) return "ios";
    if (/Android/i.test(ua)) return "android";
    return /Mac/i.test(navigator.platform || ua) ? "mac" : "pc";
  }
  const myUrl = () => location.origin + location.pathname;
  function bmHTML() {
    const e = bmEnv(), home = e === "ios" || e === "android";
    const how = {
      kakao: "카카오톡 안에서는 저장할 수 없습니다. 인터넷 브라우저로 연 뒤 저장해 주세요.",
      ios: `공유 단추<span class="ln-bm-i">${ICO.share}</span>› <b>홈 화면에 추가</b>`,
      android: `브라우저 메뉴<span class="ln-bm-i">${ICO.dots}</span>› <b>홈 화면에 추가</b>`,
      mac: "<kbd>⌘</kbd> + <kbd>D</kbd> 를 누르세요.",
      pc: "<kbd>Ctrl</kbd> + <kbd>D</kbd> 를 누르세요."
    }[e];
    return `<p class="ln-bm-h" id="ln-bm-h">${home ? "홈 화면에 넣어 두기" : "즐겨찾기에 넣어 두기"}</p>
      <p class="ln-bm-how" data-env="${e}">${how}</p>
      <div class="ln-bm-acts">${e === "kakao" ? `<button type="button" class="ln-btn pri" id="ln-bm-ext">브라우저로 열기</button>` : ""}<button type="button" class="ln-btn" id="ln-bm-copy">주소 복사</button></div>
      <p class="ln-bm-msg" id="ln-bm-msg" hidden></p>`;
  }
  function bmSet(on, focus) {
    const b = $("#ln-bm"), p = $("#ln-bm-pop");
    if (!b || !p) return;
    p.hidden = !on; b.setAttribute("aria-expanded", on ? "true" : "false");
    if (!on && focus) b.focus();
  }
  let bmDoc = false;
  function wireBm() {
    const b = $("#ln-bm"), p = $("#ln-bm-pop");
    if (!b || !p) return;
    b.onclick = (ev) => { ev.stopPropagation(); bmSet(p.hidden); };
    p.addEventListener("click", (ev) => ev.stopPropagation());
    $("#ln-bm-copy").onclick = async () => {
      const u = myUrl(), m = $("#ln-bm-msg");
      let ok = false;
      try { await navigator.clipboard.writeText(u); ok = true; } catch (e) { /* 아래 주소를 보여 줌 */ }
      m.hidden = false; m.classList.toggle("url", !ok); m.textContent = ok ? "주소를 복사했습니다." : u;
    };
    const ex = $("#ln-bm-ext"); if (ex) ex.onclick = () => { try { api._open(extUrl()); } catch (e) { /* 안내 그대로 */ } };
    if (bmDoc) return;
    bmDoc = true;
    document.addEventListener("click", () => bmSet(false));
    document.addEventListener("keydown", (ev) => { const pp = $("#ln-bm-pop"); if (ev.key === "Escape" && pp && !pp.hidden) bmSet(false, true); });
  }
  const isISO = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
  const todayKST = () => new Date(now() + 9 * 3600000).toISOString().slice(0, 10);
  const dDiff = (a, b) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 864e5);
  function rowHTML(c) {
    const d = isISO(c.end) ? dDiff(todayKST(), c.end) : null;
    const due = d == null || d > 3 ? "" : `<span class="ln-due">${d <= 0 ? "오늘 마감" : "D-" + d}</span>`;
    const mins = c.minSec > 0 ? "약 " + Math.max(1, Math.round(c.minSec / 60)) + "분" : "";
    return `<li><a class="ln-item" href="#${esc(c.code)}" data-code="${esc(c.code)}" data-st="${c.st === "doing" ? "doing" : "todo"}">
      <span class="ln-item-b"><span class="ln-item-t">${esc(c.title || "교육")}</span>
        <span class="ln-item-m">${c.kind ? `<span class="ln-chip kind-${esc(c.kind)}">${esc(c.kind)}</span>` : ""}${c.st === "doing" ? `<span class="ln-doing">진행 중</span>` : ""}${due}${isISO(c.end) ? `<span>${esc(dot(c.end).slice(5))}까지</span>` : ""}${mins ? `<span>${mins}</span>` : ""}</span></span>
      <span class="ln-item-go">${ICO.next}</span></a></li>`;
  }
  const doneRowHTML = (c) => `<li><span class="ln-dl-ico">${ICO.done}</span><span class="ln-dl-t">${esc(c.title || "교육")}</span><span class="ln-dl-at mono">${esc(String(c.at || "").slice(5, 10).replace("-", "."))}</span></li>`;
  /* 마감이 가까운 것부터, 같으면 하던 것 먼저 */
  function todoSort(list) {
    const due = (c) => (isISO(c.end) ? c.end : "9999");
    return list.sort((a, b) => (due(a) < due(b) ? -1 : due(a) > due(b) ? 1 : (b.st === "doing") - (a.st === "doing")));
  }
  function mListHTML() {
    const p = my.person || {}, cs = Array.isArray(p.courses) ? p.courses : [];
    const todo = cs.filter(c => c.st !== "done"), done = cs.filter(c => c.st === "done");
    todoSort(todo);
    const who = `<p class="ln-my-who"><span>${esc([p.org, p.part].filter(Boolean).join(" · "))}</span><button type="button" class="ln-link" id="ln-my-other">다른 사람으로 확인</button></p>`;
    const doneList = done.length ? `<section class="ln-group" aria-labelledby="ln-my-done"><h2 class="ln-group-h" id="ln-my-done">이수한 교육 <span class="mono">${done.length}</span></h2>
      <ul class="ln-dlist">${done.map(doneRowHTML).join("")}</ul></section>` : "";
    if (todo.length) {
      return `<section class="ln-card ln-my-hi"><h1>${esc(p.name)}님, 안녕하세요</h1>
        <p class="ln-my-sum">마치지 않은 교육이 <b>${todo.length}건</b> 있습니다.</p>${who}</section>
        <section class="ln-group" aria-labelledby="ln-my-todo"><h2 class="ln-group-h" id="ln-my-todo">남은 교육</h2><ul class="ln-list">${todo.map(rowHTML).join("")}</ul></section>
        ${doneList}`;
    }
    if (done.length) {
      return `<section class="ln-card ln-alldone"><div class="ln-alldone-ico">${ICO.done.replace('width="18" height="18"', 'width="40" height="40"').replace("<path ", '<path class="ln-draw" pathLength="1" ')}</div>
        <h1>모든 교육을 완료하셨습니다.</h1><p>${esc(p.name)}님, 수고 많으셨습니다.</p>${who}</section>${doneList}`;
    }
    return `<section class="ln-card ln-alldone none"><div class="ln-alldone-ico">${ICO.book}</div>
      <h1>지금 받으실 교육이 없습니다.</h1><p>새 교육이 열리면 같은 주소에서 확인하실 수 있습니다.</p>${who}</section>`;
  }
  function wireMList() {
    $$(".ln-item[data-code]").forEach(a => a.addEventListener("click", () => viaSet(a.dataset.code, a.dataset.st)));
    const o = $("#ln-my-other");
    if (o) o.onclick = () => {
      meDrop(); viaDrop();
      my.person = null; my.people = null; my.q = ""; my.msg = "";
      st.view = "mfind"; render();
      const i = $("#ln-my-q"); if (i) i.focus();
    };
  }
  async function myBoot() {
    viaDrop();
    const me = meGet();
    my.people = null; my.msg = "";
    if (!me) { my.person = null; st.view = "mfind"; render(); return; }
    my.q = me.q;
    st.view = "mload"; render();
    try {
      const d = await mineLoad(me.q, me.pid);
      if (d && d.ok && d.people && d.people.length) { my.person = d.people[0]; st.view = "mlist"; render(); return; }
      if (d && d.error === "limit") { fail("limit", d); return; }
      meDrop(); my.person = null; st.view = "mfind"; render();   // 명단이 바뀌었으면 다시 확인
    } catch (e) { fail(e && e.code === "limit" ? "limit" : "network", e && e.d); }
  }
  /* 같은 화면 안에서 주소(#)만 바뀔 때 — 목록 ↔ 교육 */
  function reset() {
    if (ticker) { clearInterval(ticker); ticker = null; }
    if (io) { try { io.disconnect(); } catch (e) { /* 없음 */ } io = null; }
    window.removeEventListener("scroll", checkEnd);
    busy(false); pad = null;
    Object.keys(st).forEach(k => { delete st[k]; });
    Object.assign(st, INIT());
    try { window.scrollTo(0, 0); } catch (e) { /* 없음 */ }
  }

  function render() {
    const a = app();
    if (!a) return;
    if (io) { try { io.disconnect(); } catch (e) { /* 없음 */ } io = null; }
    window.removeEventListener("scroll", checkEnd);
    if (st.view === "err") a.innerHTML = errHTML();
    else if (st.view === "p1") { a.innerHTML = p1HTML(); if (st.known) wireKnown(); else wireP1(); }
    else if (st.view === "mload") a.innerHTML = `<div class="ln-load"><span class="ln-spin" aria-hidden="true"></span><span>불러오는 중</span></div>`;
    else if (st.view === "mfind") { a.innerHTML = mFindHTML(); wireMFind(); }
    else if (st.view === "mlist") { a.innerHTML = mListHTML(); wireMList(); }
    else if (st.view === "p2") { a.innerHTML = p2HTML(); wireP2(); }
    else if (st.view === "p3") { st.msg = ""; a.innerHTML = p3HTML(); wireP3(); }
    else if (st.view === "done") { a.innerHTML = doneHTML(); wireDone(); }
    try { document.documentElement.classList.toggle("ln-signing", st.view === "p3"); } catch (e) { /* 없음 */ }
    const mine = /^m/.test(st.view) || (st.view === "err" && !st.code);
    const tt = $(".ln-top-t"); if (tt) tt.textContent = mine ? "내 교육" : "교육 이수";
    /* 교육 화면의 '내 교육' 돌아가기 — 내용 · 서명 쪽에서는 숨김(하던 것을 놓치지 않게) */
    const bk = $("#ln-top-back"); if (bk) bk.hidden = mine || !(st.view === "p1" || st.view === "done" || st.view === "err") || !(st.via || meGet());
    document.title = mine ? "내 교육 — H:drive" : (st.info && st.info.title ? st.info.title + " — " : "") + "교육 이수 — H:drive";
  }

  /* 화면 높이를 px 로 한 번 재서 CSS 변수에 둔다 — 주소창이 접히고 펴질 때(폭은 그대로)는 다시 재지 않아
     동영상 크기가 화면을 내릴 때 변하지 않는다. 폭이 바뀔 때(눕힘 · 세움)만 다시 잰다 */
  let vw0 = 0;
  function setVh(force) {
    try {
      const w = window.innerWidth || 0, h = window.innerHeight || 0;
      if (!h || (!force && w === vw0)) return;
      vw0 = w;
      document.documentElement.style.setProperty("--vhpx", h + "px");
    } catch (e) { /* 없음 */ }
  }
  /* 카카오톡 앱 안 브라우저(v1.77) — 화면을 올리고 내릴 때 주소창이 나타났다 사라지며 화면 전체가 위아래로 움직여 서명하기 어렵다.
     처음 열 때 한 번 인터넷 브라우저로 넘기고(kakaotalk://web/openExternal — 카카오 공식 문서에는 없고 널리 쓰이는 방식),
     안 열리면 여는 방법 안내 · '카카오톡에서 그대로 하기'(이 탭에서는 다시 묻지 않음) */
  const isKakao = () => { try { return /KAKAOTALK/i.test(navigator.userAgent || ""); } catch (e) { return false; } };
  const KSTAY = "semisl:learn:kakao-stay";
  const extUrl = () => "kakaotalk://web/openExternal?url=" + encodeURIComponent(location.href);
  function kakaoHTML() {
    return `<section class="ln-card ln-kakao">
      <h1>인터넷 브라우저에서 열어 주세요</h1>
      <p>카카오톡 안에서는 화면이 위아래로 움직여 서명하기 어렵습니다. 인터넷 브라우저가 열리면 그 화면에서 교육을 받으세요.</p>
      <button type="button" class="ln-btn pri wide" id="ln-kext">인터넷 브라우저로 열기</button>
      <div class="ln-khelp"><b>열리지 않으면</b>
        <p>안드로이드 — 화면 아래 ⋮(더보기) › 다른 브라우저로 열기</p>
        <p>아이폰 — 화면 아래 공유 단추 › Safari 로 열기</p></div>
      <button type="button" class="ln-link" id="ln-kstay">카카오톡에서 그대로 하기</button>
    </section>`;
  }
  function kakaoGate() {
    let stay = false;
    try { stay = sessionStorage.getItem(KSTAY) === "1"; } catch (e) { /* 없음 */ }
    if (stay || !isKakao()) return false;
    const a = app(); if (!a) return false;
    a.innerHTML = kakaoHTML();
    const open = () => { try { api._open(extUrl()); } catch (e) { /* 안내 화면 그대로 */ } };
    $("#ln-kext").onclick = open;
    $("#ln-kstay").onclick = () => { try { sessionStorage.setItem(KSTAY, "1"); } catch (e) { /* 없음 */ } boot(); };
    setTimeout(open, 0);
    return true;
  }
  let vhOn = false;
  async function boot() {
    setVh(true);
    if (!vhOn) { vhOn = true; try { window.addEventListener("resize", () => setVh(false)); window.addEventListener("orientationchange", () => setTimeout(() => setVh(true), 350)); } catch (e) { /* 없음 */ } }
    st.code = String(location.hash || "").replace(/^#\/?/, "").trim().toLowerCase();
    if (st.code === "" || st.code === "my") { st.code = ""; if (kakaoGate()) return; await myBoot(); return; }
    if (!/^[a-z2-9]{12}$/.test(st.code)) { fail("invalid"); return; }
    if (kakaoGate()) return;
    try {
      const d = await rpc("semis_logi_learn_info", { p_k: st.code });
      if (!d || !d.ok) { fail((d && d.error) || "network", d); return; }
      st.info = d;
      loadDraft();
      knownSetup();
      st.view = "p1";
      render();
      if (st.resume && canNext1()) { await start(); return; }   // 하던 교육 이어서
      st.resume = null;
      warm();
    } catch (e) { fail("network"); }
  }

  const api = { st, my, boot, render, find, start, submit, exportSign, foot, complete, left, makeCert, certCanvas, saveCert, setVh, reset, myFind, meGet,
    _open(u) { location.href = u; }, isKakao, extUrl,
    _clock(fn) { now = fn; }, _seen() { st.seen = true; foot(); } };
  window.SemisLearnApp = api;
  window.addEventListener("hashchange", () => { api.reset(); api.boot(); });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => api.boot());
  else api.boot();
})();
