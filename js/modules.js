/* 대시보드(공지 · 안전보안 현황)와 시스템 설정 화면 */
"use strict";

(() => {
  const { $, $$, esc, fmtDate, toast, openModal, closeModal, confirmModal } = SeMIS;
  const D = () => SeMIS.data;
  const todayISO = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };   // 현지 날짜(UTC로 자르면 오전 9시 전엔 어제가 됨)
  const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  /* ── 대시보드 ── */
  /* 카드별 표시 권한 — 새 카드는 반드시 여기에 등록. vis: "all" | "mgr"(관리자 이상) | "hq"(안전보안파트 이상) | "adm" */
  const DASH_CARDS = {
    status:   "all",  // 무재해 경과일 · 보안등급
    notice:   "all",
    upcoming: "mgr",
    actions:  "mgr",  // 회의 결정사항(미완료 · 기한 경과)
    flight:   "all",  // 항공기 위치 지도 + 인천 접근 중 (js/flightops.js)
    screen:   "mgr",  // 검색 환경 띠(CARES 센서 3곳 + 결로 판정)
    serp:     "mgr",  // 위기대응 띠 — SERP 진행 중일 때만 (js/serp.js)
    threat:   "mgr",  // 위협전화 응대 띠 — 응대 진행 중일 때만 (js/threat.js)
    audit:    "mgr",  // 수검 대응 띠 — 60일 안 수검이 있을 때만 (js/audit.js)
    usr:      "mgr",  // 미주행 재보안검색 — 최근 달의 전월 대비 변화율만 (js/usrescreen.js)
    build:    "hq"
  };
  /* 메뉴 범위 계정 — 카드는 그 자료의 메뉴를 받았을 때만(등급 대신) */
  const DASH_SRC = { upcoming: "schedule", actions: "minutes", flight: "flight", screen: "scr-status", serp: "serp", threat: "threat", audit: "audit", usr: "sec-dash" };
  const cardVis = (id) => {
    if (SeMIS.scoped && SeMIS.scoped()) {
      if (id === "build") return false;
      return !DASH_SRC[id] || SeMIS.navVisible(SeMIS.menuForModule(DASH_SRC[id]));
    }
    const v = DASH_CARDS[id] || "all";
    const r = SeMIS.roleRank();
    return v === "all" || (v === "mgr" && r >= 2) || (v === "hq" && r >= 3) || (v === "adm" && r >= 4);
  };
  window.SemisDash = { DASH_CARDS, DASH_SRC, cardVis };
  const ico = (n, z) => SeMIS.icon(n, z);
  const WEEK = ["일", "월", "화", "수", "목", "금", "토"];
  const md = (iso) => String(iso || "").slice(5).replace("-", ".");
  const dotDate = (iso) => String(iso || "").replace(/-/g, ".");

  /* 무재해 경과일 — safetyBoard.since(기준일)부터 오늘까지 */
  function zeroDays() {
    const sb = D().safetyBoard || {};
    if (!sb.since) return null;
    const n = Math.round((new Date(todayISO()) - new Date(sb.since)) / 86400000);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  /* 회의 결정사항 중 미완료(열람 가능한 회의록만) */
  function openActions() {
    if (!window.SemisMinutes || !SemisMinutes.visibleAll) return [];
    let list = [];
    try { list = SemisMinutes.visibleAll(); } catch (e) { return []; }
    const out = [];
    list.forEach(m => (m.decisions || []).forEach(d => {
      if (!d || d.done || !String(d.task || "").trim()) return;
      out.push({ task: d.task, owner: d.owner || "", due: d.due || "", from: m.title || "", mid: m.id });
    }));
    const t = todayISO();
    return out.sort((a, b) => {
      const la = a.due && a.due < t, lb = b.due && b.due < t;
      if (la !== lb) return la ? -1 : 1;
      return String(a.due || "9999").localeCompare(String(b.due || "9999"));
    });
  }
  /* 다가오는 일정(반복 일정은 다음 회차) */
  function upcomingList() {
    const out = [];
    (D().schedules || []).forEach(s => {
      if (window.SemisCalendar && SemisCalendar.canSeePriv && !SemisCalendar.canSeePriv(s)) return;
      const rep = s.repeat && s.repeat.freq && s.repeat.freq !== "none";
      if (rep && window.SemisCalendar) {
        const open = SemisCalendar.nextOpenOccurrence ? SemisCalendar.nextOpenOccurrence(s, todayISO()) : null;
        const occ = open || SemisCalendar.nextOccurrence(s, todayISO());
        if (occ) out.push(Object.assign({}, s, {
          start: occ.start, end: occ.end,
          done: SemisCalendar.occDone ? SemisCalendar.occDone(s, occ.start) : !!s.done
        }));
      } else if ((s.end || s.start) >= todayISO()) out.push(s);
    });
    return out.sort((a, b) => String(a.start).localeCompare(String(b.start)));
  }
  /* 허브별 모듈 구축 현황 — 보이는 모듈 메뉴 기준(운영 = 모듈 js 등록 완료) */
  function buildStatus() {
    const rows = SeMIS.hubList(true).map(g => {
      const mods = SeMIS.hubModules(g.id);
      const live = mods.filter(m => SeMIS.hasModule(m.module) || !m.planned).length;
      return { id: g.id, label: g.label, ico: g.ico, live, total: mods.length };
    }).filter(r => r.total);
    const utilMods = SeMIS.utilEntries().filter(m => m.type === "module");
    if (utilMods.length) rows.push({ id: "", label: "관리", ico: "sliders",
      live: utilMods.filter(m => SeMIS.hasModule(m.module) || !m.planned).length, total: utilMods.length });
    return rows;
  }
  /* 대시보드 카드 · 띠는 그 메뉴를 볼 수 있을 때만(권한 · 숨김 따름) */
  const menuOk = (mod, api) => {
    const mn = (D().menus || []).find(m => m.type === "module" && m.module === mod);
    return !!(mn && SeMIS.navVisible(mn) && SeMIS.hasModule(mod) && (!api || window[api]));
  };
  const LV_TONE = { "평시": "ok", "관심": "info", "주의": "warn", "경계": "high", "심각": "crit" };
  const lvColor = (l) => ({ "평시": "badge-green", "관심": "badge-blue", "주의": "badge-amber",
    "경계": "badge-orange", "심각": "badge-red" }[l] || "badge-gray");
  const lvRange = (e2) => {
    if (!e2.date) return "";
    if (!e2.end) return e2.date + " ~";
    const sameYear = e2.end.slice(0, 4) === e2.date.slice(0, 4);
    return e2.date + " ~ " + (sameYear ? e2.end.slice(5) : e2.end);
  };

  function ticketHTML() {
    const d = D();
    const z = zeroDays();
    const cur = SeMIS.secCurrent();
    const nxt = SeMIS.secNext();
    const li = SeMIS.SEC_LEVELS.indexOf(cur.level);
    return `<section class="ticket tk-hero${z === null ? " no-zero" : ""}" aria-label="안전보안 현황">
      <div class="tk-main">
        <div class="tk-stage no-print" id="dash-3d" aria-hidden="true"></div>
        <div class="tk-top"><span class="tk-label">무재해 경과일</span><span class="tk-code">ICNKF</span></div>
        <div class="zero-n">${z === null ? "—" : "D+" + z}</div>
        <div class="tk-foot">
          <span class="tk-sub">${z === null ? "기준일이 설정되지 않았습니다" : esc(dotDate(d.safetyBoard.since)) + (d.safetyBoard.note ? " · " + esc(d.safetyBoard.note) : "") + " 기준"}</span>
        </div>
      </div>
      <div class="tk-perf" aria-hidden="true"></div>
      <div class="tk-side">
        <span class="tk-label">국가 항공보안등급</span>
        <div class="tk-level-wrap">
          <div class="tk-level" data-tone="${esc(LV_TONE[cur.level] || "info")}">${esc(cur.level)}</div>
          <div class="tk-sub">${cur.date ? esc(dotDate(cur.date)) + (cur.end ? " ~ " + esc(dotDate(cur.end)) : " 부터") : ""}</div>
          ${nxt ? `<div class="tk-next">${esc(dotDate(nxt.date))}부터 <b>${esc(nxt.level)}</b> 예약</div>` : ""}
        </div>
        <div class="lv-scale" aria-label="5단계 중 ${li + 1}단계">
          <div class="lv-bars">${SeMIS.SEC_LEVELS.map((l, i) => `<i class="${i === li ? "on" : ""}" data-tone="${esc(LV_TONE[l])}"></i>`).join("")}</div>
          <div class="lv-names">${SeMIS.SEC_LEVELS.map((l, i) => `<span class="${i === li ? "on" : ""}">${esc(l)}</span>`).join("")}</div>
        </div>
      </div>
      ${tkItems().length ? `<button type="button" class="tk-more no-print" id="btn-tk-more" aria-label="안전보안 현황 더보기" title="더보기">${ico("more", 18)}</button>` : ""}
    </section>`;
  }
  /* 현황판 ⋯ — 1년에 한두 번 쓰는 기능. 기준일 · 등급 변경은 시스템관리자, 이력 보기는 화물팀 관리자 이상 */
  function tkItems() {
    const out = [];
    if (SeMIS.roleRank() >= 2) out.push({ label: "보안등급 변경 이력", icon: ico("repeat"), run: levelHistModal });
    if (SeMIS.isAdmin()) {
      out.push({ label: "보안등급 변경", icon: ico("shield"), run: levelForm });
      out.push({ label: "무재해 기준일 설정", icon: ico("calendar"), run: zeroForm });
    }
    return out;
  }

  function levelHistModal() {
    const canWrite = SeMIS.isAdmin();
    const hist = SeMIS.levelSorted().slice().reverse();
    openModal(`
      <h3>국가 항공보안등급 변경 이력</h3>
      <div class="lv-hist" id="level-box">
        ${hist.map(e => `<div class="lv-row${e.end && e.end < todayISO() ? " expired" : ""}">
          <span class="lv-range">${esc(lvRange(e))}</span>
          <span class="badge ${lvColor(e.level)} lv-badge">${esc(e.level)}</span>
          <span class="lv-note">${esc(e.note || "")}</span>
          ${canWrite && hist.length > 1 ? `<button class="mt-btn danger" data-lvdel="${esc(e.id)}" title="삭제" aria-label="삭제">${ico("x", 16)}</button>` : "<span></span>"}
        </div>`).join("")}
      </div>
      <div class="modal-actions"><button class="btn btn-ghost" id="f-cancel">닫기</button></div>`);
    $("#f-cancel").onclick = closeModal;
    $$("#level-box [data-lvdel]").forEach(b => b.onclick = () =>
      confirmModal("이 등급 기록을 삭제하시겠습니까?", () => {
        D().levelHistory = D().levelHistory.filter(x => x.id !== b.dataset.lvdel);
        SeMIS.save(); SeMIS.renderSecBadge(); SeMIS.renderView(); toast("삭제되었습니다.");
      }));
  }

  /* '오늘' 카드 — 지금 챙길 것만 한 장에(행을 누르면 그 화면) */
  function todayRow(o) {
    return `<button type="button" class="td-row${o.tone ? " tone-" + o.tone : ""}${o.cls ? " " + esc(o.cls) : ""}" data-go="${esc(o.go)}"${o.id ? ` id="${esc(o.id)}"` : ""}${o.aid ? ` data-aid="${esc(o.aid)}"` : ""}>
      <span class="td-ico t-${esc(o.color || "teal")}" aria-hidden="true">${ico(o.icon, 19)}</span>
      <span class="td-body"><b class="td-t">${esc(o.title)}</b><span class="td-s">${o.sub || ""}</span></span>
      ${o.val != null && o.val !== "" ? `<span class="td-v">${o.val}</span>` : ""}
      <span class="td-chev" aria-hidden="true">${ico("chevron", 16)}</span>
    </button>`;
  }
  function todayHTML(upcoming, actions, late) {
    const t = todayISO();
    const rows = [];
    if (window.SemisPatrol && menuOk("daily-safety")) {
      const P = window.SemisPatrol;
      let st = "todo", r = null, wait = 0;
      try { r = P.dayOf(t); st = P.stOf(t); wait = P.pending(t).wait.filter(d => d !== t).length; } catch (e) { /* 순찰 자료 없음 */ }
      const LBL = { done: ["확인 완료", "green"], wait: ["확인 대기", "amber"], prog: ["작성 중", "blue"], todo: ["미작성", "gray"], off: ["휴무 · 당직", "gray"] };
      const slot = (k, nm) => { const x = r && r[k]; return x && x.name ? nm + " " + esc(x.name) + (x.t ? " " + esc(x.t) : "") : nm + " —"; };
      const sub = st === "off" ? "당직 " + esc((r && r.off && r.off.name) || "—") : slot("am", "오전") + " · " + slot("pm", "오후");
      const lb = LBL[st] || LBL.todo;
      rows.push(todayRow({ go: "daily-safety", icon: "patrol", color: "teal", title: "순찰일지",
        sub: sub + (wait ? ` · <em>확인 대기 ${wait}일</em>` : ""), val: `<span class="badge badge-${lb[1]}">${esc(lb[0])}</span>` }));
    }
    if (menuOk("schedule")) {
      const tod = upcoming.filter(s => !s.done && String(s.start) <= t && String(s.end || s.start) >= t);
      rows.push(todayRow({ go: "schedule", icon: "calendar", color: "blue", title: "오늘 일정",
        sub: tod.length ? tod.slice(0, 2).map(s => esc(s.title)).join(" · ") + (tod.length > 2 ? " 외 " + (tod.length - 2) : "") : "예정 없음",
        val: `<b class="mono">${tod.length}</b>` }));
    }
    if (menuOk("tasks", "SemisTasks")) {
      let d = null;
      try { d = SemisTasks.todayData(); } catch (e) { d = null; }
      if (d) rows.push(todayRow({ go: "tasks", id: "td-tk", icon: "check", color: d.late ? "amber" : "teal", title: "할 일",
        sub: SemisTasks.todaySub(d), val: `<b class="mono">${d.open}</b>`, tone: d.late ? "warn" : "" }));
    }
    if (menuOk("flight", "SemisFlight")) rows.push(todayRow({ go: "flight", id: "td-flt", icon: "plane", color: "amber", title: "인천 접근",
      sub: "불러오는 중", val: '<b class="mono">·</b>' }));
    if (cardVis("screen") && window.SemisScreen && SemisScreen.todayEnv && menuOk("scr-status")) {
      rows.push(todayRow({ go: "scr-status", id: "td-scr", icon: "scan", color: "teal", title: "검색 환경", sub: "불러오는 중", val: '<b class="mono">·</b>' }));
    }
    if (cardVis("screen") && window.SemisScreen && SemisScreen.dutyRowOk && menuOk("scr-status") && SemisScreen.dutyRowOk()) {
      rows.push(todayRow({ go: "scr-status", id: "td-duty", icon: "users", color: "blue", title: "오늘 근무", sub: "불러오는 중", val: '<b class="mono">·</b>' }));
    }
    if (cardVis("usr") && menuOk("sec-dash") && window.SemisUsr) {
      let u = null;
      try { u = SemisUsr.todayData(); } catch (e) { u = null; }
      if (u) rows.push(todayRow({ go: "sec-dash", id: "td-usr", cls: "td-wide", icon: "chart", color: "indigo", title: "미주행 재보안검색",
        sub: esc(Number(u.ym.slice(5)) + "월 · " + (u.prev ? "전월 대비" : "전월 자료 없음")),
        val: u.prev ? `<span class="ur-tdv"><small>MIX</small><b class="mono">${esc(SemisUsr.chgTxt(u.mix))}</b><small>THRU</small><b class="mono">${esc(SemisUsr.chgTxt(u.thru))}</b></span>` : "" }));
    }
    if (cardVis("audit") && menuOk("audit", "SemisAudit")) {
      let a = null;
      try { a = SemisAudit.dashData(); } catch (e) { a = null; }
      const pr = a && a.nx && SemisAudit.prep ? SemisAudit.prep(a.nx) : null;
      if (a) rows.push(todayRow({ go: "audit", id: "td-aud", aid: a.nx ? a.nx.id : "", icon: "clipboard", color: a.late ? "rose" : "slate", title: "수검",
        sub: (a.nx ? esc(SemisAudit.auditTitle(a.nx)) + (pr && pr.total ? " · 준비 " + pr.done + "/" + pr.total : "") : "") + (a.open ? (a.nx ? " · " : "") + "미결 지적 " + a.open + (a.late ? " · <em>기한 경과 " + a.late + "</em>" : "") : ""),
        val: `<b class="mono">${a.nx ? esc(SemisAudit.ddayText(a.nx)) : a.open}</b>`, tone: a.late ? "bad" : "" }));
    }
    if (menuOk("learn", "SemisLearn")) {
      let d = null;
      try { d = SemisLearn.todayData(); } catch (e) { d = null; }
      if (d) rows.push(todayRow({ go: "learn", id: "td-ln", icon: "notes", color: d.near ? "amber" : "green", title: "교육 전파",
        sub: SemisLearn.todaySub(d), val: `<b class="mono">${d.pct == null ? "·" : d.pct + "%"}</b>`, tone: d.near ? "warn" : "" }));
    }
    if (menuOk("safe-check", "SemisSafeCheck")) {
      let d = null;
      try { d = SemisSafeCheck.todayData(); } catch (e) { d = null; }
      if (d && (d.fresh || d.open || d.week)) rows.push(todayRow({ go: "safe-check", id: "td-skc", icon: "hardhat", color: d.fresh ? "amber" : "teal", title: "안전점검",
        sub: SemisSafeCheck.todaySub(d), val: `<b class="mono">${d.fresh || d.open}</b>`, tone: d.fresh ? "warn" : "" }));
    }
    if (actions.length) rows.push(todayRow({ go: "minutes", icon: "notes", color: late ? "rose" : "slate", title: "회의 결정사항",
      sub: "미완료 " + actions.length + (late ? " · <em>기한 경과 " + late + "</em>" : ""), val: `<b class="mono">${actions.length}</b>`, tone: late ? "bad" : "" }));
    /* 교육 이수 · 자격 — 만료·미이수(빨강) · DUE_DAYS 안 갱신(주황), 있을 때만 */
    if (window.SemisTraining && SemisTraining.alertSummary && menuOk("training")) {
      let a = null;
      try { a = SemisTraining.alertSummary(); } catch (e) { a = null; }
      if (a && a.n) rows.push(todayRow({ go: "training", id: "td-train", icon: "shield", color: a.bad ? "rose" : "amber", title: "교육 이수 · 자격",
        sub: [a.bad ? "<em>만료 · 미이수 " + a.bad + "</em>" : "", a.warn ? SemisTraining.DUE_DAYS + "일 안 " + a.warn : ""].filter(Boolean).join(" · "),
        val: `<b class="mono">${a.n}</b>`, tone: a.bad ? "bad" : "warn" }));
    }
    if (!rows.length) return "";
    const d = new Date();
    return `<div class="today-strip" role="group" aria-label="오늘">
      <div class="td-head"><h2>오늘</h2><span class="dc-meta mono">${esc(md(t))} ${WEEK[d.getDay()]}</span></div>
      <div class="td-list" data-n="${rows.length}">${rows.join("")}</div>
    </div>`;
  }
  /* 인천 접근 행 — 운항 현황 자료가 도착하면 채운다 */
  function paintTodayFlight() {
    if (typeof document === "undefined" || !document) return;
    const el = document.getElementById("td-flt");
    const FL = window.SemisFlight, FC = window.SemisFlightCore;
    if (!el || !FL || !FC) return;
    let md0 = null;
    try { md0 = FL.model(); } catch (e) { return; }
    const sub = el.querySelector(".td-s"), val = el.querySelector(".td-v");
    if (FL.state && FL.state.err && !(FL.state.ac || []).length) { sub.textContent = "위치 서버 연결 안 됨"; val.innerHTML = '<b class="mono">-</b>'; return; }
    const a = md0.appr;
    if (a.length) {
      const f = a[0];
      sub.textContent = (f.fno || f.f.reg) + " " + FC.kstHM(f.st.eta) + " 도착 예정" + (a.length > 1 ? " 외 " + (a.length - 1) : "");
    } else {
      const day0 = FC.kstDayStart(md0.now);
      const ev = FL.state && FL.state.events;
      const arr = ev ? FC.eventsOf(ev, { kind: "arr", apt: FC.HOME, since: day0 }).length : null;
      const dep = ev ? FC.eventsOf(ev, { kind: "dep", apt: FC.HOME, since: day0 }).length : null;
      sub.textContent = "접근 중 없음" + (arr != null ? " · 오늘 도착 " + arr + " · 출발 " + dep : "");
    }
    val.innerHTML = '<b class="mono">' + a.length + "</b>";
    el.classList.toggle("tone-warn", a.length > 0);
  }

  /* 시작 바 — 첫 화면 맨 위에 핵심 3종(검색 · 접수 카운터 · 아르고)을 큰 칸으로. 권한 없는 칸은 빼고 남은 수만큼 나눈다.
     누르면 코어가 data-sup 으로 연다(배지 · 부엉이는 SeMIS.renderSupport 가 채움) */
  const DESK_ICO = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 13.5 6 5.5h12l2.5 8V19a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z"/><path d="M3.5 13.5h5l1.5 2.5h4l1.5-2.5h5"/><path d="M12 10.5v-7"/><path d="m9.5 6 2.5-2.5L14.5 6"/></svg>';
  function startHTML() {
    const ok = (id) => !!(SeMIS.supportOk && SeMIS.supportOk(id));
    const ids = ["search", "desk", "argo"].filter(ok);
    if (ids.length < 2) return "";
    const L = SeMIS.SUP_LABEL || {}, name = (SeMIS.user && SeMIS.user.name) || "";
    const SHORT = { search: "화면 · 문서 · 사람 · 일정 찾기", desk: "문서 올리기 — 파일을 올리면 알아서 정리", argo: "AI 도우미 — 말로 물어보세요" };
    const tile = (id) => `<button type="button" class="ds-tile ds-${id}" data-sup="${id}">
        <span class="ds-ti${id === "argo" ? " is-owl" : ""}">${id === "search" ? ico("search", 26) : id === "desk" ? DESK_ICO : '<span class="sup-owl" data-z="44"></span>'}</span>
        <span class="ds-tt"><b>${esc(L[id] || id)}</b><small>${esc(SHORT[id])}</small></span>
        ${id === "search" ? `<kbd class="hf-k">${esc(SeMIS.keyHint ? SeMIS.keyHint() : "Ctrl K")}</kbd>` : id === "desk" ? '<b class="sup-n" hidden></b>' : ""}</button>`;
    return `<section class="dash-start no-print" aria-label="시작">
      <div class="ds-hi"><h2>${esc(name ? name + "님, 무엇을 할까요?" : "무엇을 할까요?")}</h2></div>
      <div class="ds-tiles" data-n="${ids.length}">${ids.map(tile).join("")}</div>
    </section>`;
  }

  SeMIS.registerModule("dashboard", {
    title: "대시보드",
    render(root) {
      const d = D();
      const canWrite = SeMIS.canEdit();
      const rank = SeMIS.roleRank();
      const BB = window.SemisBoard;
      const dashB = BB ? BB.dashBoards() : [];
      const noteB = dashB.find(b => BB.canWrite(b));
      const upcomingAll = upcomingList();
      const upcoming = upcomingAll.filter(s => !s.done);
      const wk = (() => { const d = new Date(Date.now() + 7 * 86400000); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); })();
      const soon = upcoming.filter(s => String(s.start) <= wk).length;
      const upShow = upcoming.slice(0, 4);
      const minutesOn = menuOk("minutes", "SemisMinutes");   // 회의록 메뉴를 숨기면 결정사항 칸 · 작성 단추도 함께 뺀다
      const actions = minutesOn && (SeMIS.scoped() ? cardVis("actions") : rank >= 2) ? openActions() : [];
      const late = actions.filter(a => a.due && a.due < todayISO()).length;
      const now = new Date();
      const today = todayISO();
      const schedMenu = SeMIS.data.menus.find(m => m.type === "module" && m.module === "schedule");
      const canSched = canWrite && SeMIS.hasModule("schedule") && schedMenu && SeMIS.navVisible(schedMenu);
      const canMinute = minutesOn && SemisMinutes.canWrite && SemisMinutes.canWrite();

      /* 머리말 — 만들기 단추 하나(펼치면 공지 · 일정 · 회의록). 하나뿐이면 그 이름으로 바로 */
      const NEW = [
        noteB ? { id: "notice", label: noteB.kind === "notice" ? "새 공지" : "새 글", ic: "megaphone" } : null,
        canSched ? { id: "sched", label: "일정 추가", ic: "calendar" } : null,
        canMinute ? { id: "minute", label: "회의록 작성", ic: "notes" } : null
      ].filter(Boolean);
      const acts = NEW.length > 1
        ? `<button type="button" class="btn btn-primary" id="btn-new" aria-haspopup="true">${ico("plus", 17)}<span>새로 만들기</span></button>`
        : NEW.length ? `<button type="button" class="btn btn-primary" id="btn-new">${ico(NEW[0].ic, 17)}<span>${esc(NEW[0].label)}</span></button>` : "";

      const upcomingCard = cardVis("upcoming") ? `<section class="sheet-col dash-up" aria-label="다가오는 일정">
          <div class="dc-head"><h2>다가오는 일정</h2><span class="dc-meta">7일 내 <b class="mono" id="dash-soon">${soon}</b>건</span>
            <span class="spacer"></span><button type="button" class="link-btn" id="btn-go-schedule" aria-label="다가오는 일정 전체 보기">전체 보기</button></div>
          <div id="upcoming-box" class="up-list">${upShow.length ? upShow.map(s => {
            const dd = new Date(s.start + "T00:00:00");
            const isToday = s.start === today;
            const range = s.end && s.end !== s.start ? md(s.start) + " – " + md(s.end) : "";
            const when = [(!s.allDay && s.time) ? s.time + (s.timeEnd ? "–" + s.timeEnd : "") : "", range].filter(Boolean).join(" · ");
            return `<div class="up-row">
              <div class="up-date"><b class="mono">${esc(md(s.start))}</b><span class="${isToday ? "today" : ""}">${isToday ? "오늘" : (isNaN(dd) ? "" : WEEK[dd.getDay()])}</span></div>
              <div class="up-body"><span class="up-title${s.done ? " done" : ""}">${esc(s.title)}</span>
                ${when || s.assignee ? `<span class="up-sub">${esc([when, s.assignee].filter(Boolean).join(" · "))}</span>` : ""}</div>
              <span class="up-dot ev-${esc(window.SemisCalendar && SemisCalendar.pickColor ? SemisCalendar.pickColor(s.color) : (s.color || "blue"))}" aria-hidden="true"></span>
            </div>`;
          }).join("") : '<div class="empty">예정된 일정이 없습니다.</div>'}</div>
        </section>` : "";

      const bOne = dashB.length === 1 ? dashB[0] : null;
      const bName = bOne ? ((SeMIS.menuForBoard(bOne.id) || {}).label || bOne.name) : "게시판 새 글";
      const noticeCol = dashB.length ? `<section class="sheet-col" aria-label="${esc(bName)}">
          <div class="dc-head"><h2>${esc(bName)}</h2><span class="dc-meta" id="dash-bbs-meta"></span><span class="spacer"></span>
            ${bOne ? `<button type="button" class="link-btn" data-dash-go="board/${esc(bOne.id)}" aria-label="${esc(bName)} 전체 보기">전체 보기</button>` : ""}</div>
          <div id="notice-list" class="notice-list"></div>
        </section>` : "";
      const actionCol = cardVis("actions") && minutesOn ? `<section class="sheet-col" aria-label="회의 결정사항">
          <div class="dc-head"><h2>회의 결정사항</h2><span class="spacer"></span><button type="button" class="link-btn" id="btn-go-minutes" aria-label="회의 결정사항 전체 보기">전체 보기</button></div>
          <div class="dc-nums">
            <div><span>미완료</span><b class="mono" id="dash-open-n">${actions.length}</b></div>
            <div class="${late ? "bad" : ""}"><span>기한 경과</span><b class="mono" id="dash-late-n">${late}</b></div>
          </div>
          <div id="actions-box" class="act-list"></div>
        </section>` : "";
      const guest = !SeMIS.scoped() && rank < 2;
      const todayCard = guest ? "" : todayHTML(upcoming, actions, late);
      root.innerHTML = `
        <div class="page-head">
          <div class="page-title">대시보드</div>
          <span class="page-meta mono">${esc(dotDate(today))} (${WEEK[now.getDay()]})</span>
          <span class="spacer"></span>
          ${acts}
        </div>
        ${!guest && cardVis("threat") && menuOk("threat", "SemisThreat") ? SemisThreat.dashHTML() : ""}
        ${!guest && cardVis("serp") && menuOk("serp", "SemisSerp") ? SemisSerp.dashHTML() : ""}
        ${startHTML()}
        ${cardVis("status") || todayCard ? `<section class="dash-now${guest ? " guest" : ""}${todayCard ? " has-today" : ""}" aria-label="안전보안 현황">${cardVis("status") ? ticketHTML() : ""}${todayCard}</section>` : ""}
        ${cardVis("flight") && menuOk("flight", "SemisFlight") ? SemisFlight.dashHTML() : ""}
        ${guest ? (noticeCol ? `<section class="dash-card">${noticeCol}</section>` : "")
          : [upcomingCard, noticeCol, actionCol].some(Boolean) ? `<div class="dash-sheet-wrap"><div class="dash-sheet cols-${[upcomingCard, noticeCol, actionCol].filter(Boolean).length}">${upcomingCard}${noticeCol}${actionCol}</div></div>` : ""}`;
      if (window.SemisHero3D && $("#dash-3d")) SemisHero3D.mount($("#dash-3d"));
      if (window.SemisFlight && $("#dash-flt")) SemisFlight.mountDash();
      if (window.SemisFlight && $("#td-flt")) {
        const st0 = SemisFlight.state;
        if (st0 && st0.ts) paintTodayFlight();
        SemisFlight.load({ events: true }).then(paintTodayFlight).catch(() => {});
      }
      $$(".today-strip [data-go]", root).forEach(el => el.onclick = () => SeMIS.navigate(el.dataset.go));
      const tdAud = $("#td-aud");   // 다가오는 수검이 있으면 그 수검을 바로 연다
      if (tdAud && tdAud.dataset.aid && window.SemisAudit && SemisAudit.open) tdAud.onclick = () => SemisAudit.open(tdAud.dataset.aid);
      const tdUsr = $("#td-usr");   // 화물보안 대시보드의 미주행 재보안검색 탭으로
      if (tdUsr) tdUsr.onclick = () => { if (window.SemisSecDash && SemisSecDash.setTab) SemisSecDash.setTab("usr"); SeMIS.navigate("sec-dash"); };
      if (window.SemisScreen && ($("#dash-scr") || $("#td-scr") || $("#td-duty"))) SemisScreen.mountDash();
      if (window.SemisLearn && $("#td-ln")) SemisLearn.mountToday();
      if (window.SemisSerp && $("#dash-serp")) SemisSerp.mountDash();
      if (window.SemisThreat && $("#dash-threat")) SemisThreat.mountDash();

      if (BB && $("#notice-list")) BB.paintDash($("#notice-list"), $("#dash-bbs-meta"));
      $$("[data-dash-go]", root).forEach(el => el.onclick = () => SeMIS.navigate(el.dataset.dashGo));

      if ($("#actions-box")) {
        const t = todayISO();
        $("#actions-box").innerHTML = actions.length
          ? actions.slice(0, 5).map(a => `<button type="button" class="act-row" data-mn-open="${esc(a.mid)}" title="${esc(a.from)}">
              <span class="badge ${a.due && a.due < t ? "badge-red" : a.due ? "badge-amber" : "badge-gray"}">${a.due ? esc(md(a.due)) : "기한 없음"}</span>
              <span class="act-t">${esc(a.task)}</span>
              <span class="act-m">${esc(a.owner || a.from)}</span></button>`).join("")
          : `<div class="ok-line">${ico("check", 16)}모든 결정사항 처리 완료</div>`;
        $$("#actions-box [data-mn-open]").forEach(el => el.onclick = () => {
          if (window.SemisMinutes && SemisMinutes.open) SemisMinutes.open(el.dataset.mnOpen);
          else SeMIS.navigate("minutes");
        });
        if ($("#btn-go-minutes")) $("#btn-go-minutes").onclick = () => SeMIS.navigate("minutes");
      }
      if ($("#btn-go-schedule")) $("#btn-go-schedule").onclick = () => SeMIS.navigate("schedule");
      const RUN = {
        notice: () => BB.write(noteB.id),
        sched: () => {
          SeMIS.navigate("schedule");
          SeMIS.renderView();
          const b = document.getElementById("cal-add");
          if (b) b.click();
        },
        minute: () => SemisMinutes.newMinute()
      };
      if ($("#btn-new")) $("#btn-new").onclick = () => {
        if (NEW.length === 1) { RUN[NEW[0].id](); return; }
        SeMIS.actionSheet(NEW.map(x => ({ label: x.label, icon: ico(x.ic), run: RUN[x.id] })), { title: "새로 만들기" }, $("#btn-new"));
      };
      if ($("#btn-tk-more")) $("#btn-tk-more").onclick = () => SeMIS.actionSheet(tkItems(), { title: "안전보안 현황" }, $("#btn-tk-more"));
      if (SeMIS.renderSupport) SeMIS.renderSupport();
    }
  });

  /* 공지 HTML 살균(script·이벤트 핸들러·javascript: 제거). <template> 로 파싱해 살균 중 이미지 로드·onerror 실행을 막는다.
     비공개 파일의 서명 URL·임시 그림은 표준 주소로 되돌린다(저장·표시 공통). */
  function sanitizeHtml(html) {
    const FA = window.SemisFileAuth;
    const tpl = document.createElement("template");
    tpl.innerHTML = FA ? FA.canon(String(html || "")) : String(html || "");
    const box = tpl.content;
    box.querySelectorAll("script,style,iframe,object,embed,form,link,meta,base,frame,frameset,svg,math").forEach(x => x.remove());
    if (FA) FA.canonNode(box);
    box.querySelectorAll("*").forEach(el => {
      Array.from(el.attributes).forEach(a => {
        const nm = a.name.toLowerCase();
        if (nm.indexOf("on") === 0 || nm === "srcdoc" || nm === "formaction") el.removeAttribute(a.name);
        else if ((nm === "href" || nm === "src" || nm === "xlink:href" || nm === "action" || nm === "background")
          && /^\s*(javascript|vbscript|data:text\/html)/i.test(a.value.replace(/[\u0000-\u001f]/g, ""))) el.removeAttribute(a.name);
      });
    });
    return tpl.innerHTML;
  }
  const HTML_TAG_RE = /<\/?(?:b|i|u|s|strong|em|br|p|div|span|ul|ol|li|table|thead|tbody|tr|td|th|a|img|h[1-6]|blockquote|pre|code|hr|font)\b[^>]*>/i;
  function looksLikeHtml(s) { return HTML_TAG_RE.test(String(s || "")); }

  /* 이스케이프된 채 굳어버린 본문 복구 — 요소 노드가 이미 있으면 손대지 않아 멱등 */
  function repairEscapedRich(rec, base) {
    if (!rec) return false;
    const hk = base + "Html";
    const html = String(rec[hk] || "");
    if (!html || html.indexOf("&lt;") < 0) return false;
    const probe = document.createElement("div");
    probe.innerHTML = html;
    if (probe.querySelector("*")) return false;
    const src = probe.textContent || "";
    if (!looksLikeHtml(src)) return false;
    const fixed = sanitizeHtml(src);
    const t = document.createElement("div");
    t.innerHTML = fixed;
    rec[hk] = fixed;
    rec[base] = (t.textContent || "").replace(/ /g, " ").trim();
    return true;
  }

  /* 리치 에디터 공용: 붙여넣기/드래그앤드롭 파일·이미지 삽입 */
  function wireRichMedia(ed, prefix) {
    const insert = (html) => {
      ed.focus();
      try { if (!document.execCommand("insertHTML", false, html)) ed.innerHTML += html; }
      catch (e) { ed.innerHTML += html; }
    };
    async function addFiles(fileList) {
      for (const f of Array.from(fileList || [])) {
        try {
          if (/^image\//.test(f.type)) {
            const slim = await shrinkImage(f, 1400);
            if (window.SemisSync && typeof fetch !== "undefined") {
              const up = await SemisSync.uploadFile(slim, prefix);
              insert(`<img src="${esc(up.url)}" alt="${esc(f.name)}">`);
            } else {
              await new Promise((res) => {
                const r = new FileReader();
                r.onload = () => { insert(`<img src="${r.result}" alt="">`); res(); };
                r.onerror = () => res();
                r.readAsDataURL(slim);
              });
            }
          } else {
            if (f.size > 10 * 1024 * 1024) { toast(f.name + ": 10MB를 초과합니다.", true); continue; }
            if (!window.SemisSync || typeof fetch === "undefined") { toast("오프라인에서는 파일 첨부가 불가합니다.", true); continue; }
            const up = await SemisSync.uploadFile(f, prefix);
            insert(`<a class="nb-file" href="${esc(up.url)}" target="_blank" rel="noopener">📎 ${esc(f.name)}</a>&nbsp;`);
          }
          toast("추가되었습니다: " + f.name);
        } catch (err) { toast("업로드 실패: " + f.name, true); }
      }
    }
    ed.addEventListener("paste", (ev) => {
      const cd = ev.clipboardData;
      const files = cd && cd.files;
      if (files && files.length) { ev.preventDefault(); addFiles(files); return; }
      if (!cd || !cd.getData) return;
      let htmlFlavor = "";
      try { htmlFlavor = cd.getData("text/html") || ""; } catch (e) { /* 일부 브라우저 미지원 */ }
      if (htmlFlavor) return;
      let plain = "";
      try { plain = cd.getData("text/plain") || ""; } catch (e) { return; }
      if (!plain || !looksLikeHtml(plain)) return;
      ev.preventDefault();
      insert(sanitizeHtml(plain));
      toast("붙여넣은 HTML 서식을 적용했습니다. (실행 취소: Ctrl+Z)");
    });
    ed.addEventListener("dragover", (ev) => ev.preventDefault());
    ed.addEventListener("drop", (ev) => {
      const files = ev.dataTransfer && ev.dataTransfer.files;
      if (files && files.length) { ev.preventDefault(); addFiles(files); }
    });
    return { insert, addFiles };
  }

  window.SemisNotice = { sanitizeHtml, shrinkImage, wireRichMedia, looksLikeHtml, repairEscapedRich };

  /* 이미지 축소(1400px, JPEG) — 실패 시 원본 유지 */
  function shrinkImage(file, maxW) {
    return new Promise((resolve) => {
      if (!/^image\//.test(file.type) || /gif|svg/.test(file.type) || file.size < 300 * 1024) return resolve(file);
      let url;
      try { url = URL.createObjectURL(file); } catch (e) { return resolve(file); }
      const img = new Image();
      img.onload = () => {
        try {
          const scale = Math.min(1, (maxW || 1400) / img.width);
          const cv = document.createElement("canvas");
          cv.width = Math.round(img.width * scale);
          cv.height = Math.round(img.height * scale);
          cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
          URL.revokeObjectURL(url);
          cv.toBlob(b => resolve(b ? new File([b], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file), "image/jpeg", 0.82);
        } catch (e) { resolve(file); }
      };
      img.onerror = () => { try { URL.revokeObjectURL(url); } catch (e) {} resolve(file); };
      img.src = url;
    });
  }

  function levelForm() {
    if (!SeMIS.isAdmin()) return;
    const cur = SeMIS.secCurrent();
    openModal(`
      <h3>국가 항공보안등급 변경</h3>
      <div class="form-row"><label>등급 (5단계)</label>
        <select id="f-level">${SeMIS.SEC_LEVELS.map(l =>
          `<option ${cur.level === l ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      <div class="form-grid">
        <div class="form-row"><label>시작일 (적용일)</label><input type="date" id="f-date" value="${esc(todayISO())}"></div>
        <div class="form-row"><label>종료일 (선택)</label><input type="date" id="f-end"></div>
      </div>
      <div class="form-hint" style="margin:-6px 0 12px">미래 시작일을 지정하면 <b>변경 예약</b>이 됩니다.
        종료일을 지정하면 그 다음 날부터 이전의 무기한 등급으로 자동 복귀하며, 비우면 다음 변경 시까지 적용됩니다.</div>
      <div class="form-row"><label>비고 (근거 등)</label><input id="f-note" maxlength="100" placeholder="예: 국토부 지침 제2026-OO호"></div>
      <div class="modal-actions">
        <button class="btn btn-ghost" id="f-cancel">취소</button>
        <button class="btn btn-primary" id="f-save">저장</button>
      </div>`);
    $("#f-cancel").onclick = closeModal;
    $("#f-save").onclick = () => {
      const date = $("#f-date").value;
      const end = $("#f-end").value;
      if (!date) { toast("시작일을 입력하세요.", true); return; }
      if (end && end < date) { toast("종료일이 시작일보다 빠릅니다.", true); return; }
      D().levelHistory.push({
        id: uid("lv"), date, end: end || "", level: $("#f-level").value,
        note: $("#f-note").value.trim(), by: SeMIS.user.name, at: new Date().toISOString()
      });
      SeMIS.save(); closeModal(); SeMIS.renderSecBadge(); SeMIS.renderView();
      toast(date > todayISO() ? "등급 변경이 예약되었습니다." : "보안등급이 변경되었습니다.");
    };
  }

  function zeroForm() {
    if (!SeMIS.isAdmin()) return;
    const sb = D().safetyBoard || { since: "", note: "" };
    openModal(`
      <h3>무재해 기준일 설정</h3>
      <div class="form-row"><label>기준일 (무재해 시작일)</label><input type="date" id="f-since" value="${esc(sb.since || "")}"></div>
      <div class="form-row"><label>비고</label><input id="f-znote" maxlength="80" value="${esc(sb.note || "")}" placeholder="예: 2026년 인천화물터미널 무재해 운동 개시"></div>
      <div class="form-hint">대시보드 상단과 안전보안 현황 카드에 <b>D+경과일</b>로 표시됩니다. 사고 발생 시 기준일을 다시 설정하세요.</div>
      <div class="modal-actions">
        <button class="btn btn-ghost" id="f-cancel">취소</button>
        <button class="btn btn-primary" id="f-save">저장</button>
      </div>`);
    $("#f-cancel").onclick = closeModal;
    $("#f-save").onclick = () => {
      const since = $("#f-since").value;
      if (since && since > todayISO()) { toast("기준일은 오늘 이전이어야 합니다.", true); return; }
      D().safetyBoard = { since: since || "", note: $("#f-znote").value.trim() };
      SeMIS.save(); closeModal(); SeMIS.renderView(); toast("저장되었습니다.");
    };
  }

  /* ── 시스템 설정(관리자 전용) ── */
  /* 원격 변경 · 저장으로 화면을 다시 그려도 보던 탭에 남는다 — 다른 화면에서 들어올 때만 첫 탭.
     onRerender 는 그리기가 끝난 뒤 불리므로 render 안에서 prevRoute = 직전에 그린 주소 */
  let setTab = "menus", prevRoute = "";
  SeMIS.onRerender(() => { prevRoute = location.hash; });
  SeMIS.registerModule("settings", {
    title: "시스템 설정",
    render(root) {
      if (!SeMIS.isAdmin()) {
        root.innerHTML = '<div class="card"><div class="empty">시스템관리자 전용 메뉴입니다.</div></div>';
        return;
      }
      const tabs = { menus: renderMenuTab, boards: (box) => { if (window.SemisBoard) SemisBoard.adminTab(box); else box.innerHTML = ""; }, users: renderUserTab, assignees: renderAssigneeTab,
        data: renderDataTab, storage: renderStorageTab, security: renderSecurityTab };
      const again = prevRoute === location.hash;     // 같은 화면을 다시 그린 것(원격 변경 등) — 사용자가 탭을 연 것이 아니다
      if (!again || !tabs[setTab]) setTab = "menus";
      const tb = (id, label) => `<button class="tab${id === setTab ? " active" : ""}" data-tab="${id}">${label}</button>`;
      root.innerHTML = `
        <div class="page-head">
          <div class="page-title">시스템 설정</div>
          <div class="page-desc">메뉴 · 사용자 권한 · 데이터 · 저장소 · 보안</div>
        </div>
        <div class="tabs">
          ${tb("menus", "메뉴 관리")}
          ${tb("boards", "게시판")}
          ${tb("users", "사용자 / 암호")}
          ${tb("assignees", "담당자 관리")}
          ${tb("data", "데이터 관리")}
          ${tb("storage", "저장소 관리")}
          ${tb("security", "보안")}
        </div>
        <div id="tab-body"></div>`;
      $$(".tab").forEach(t => t.onclick = () => {
        $$(".tab").forEach(x => x.classList.remove("active"));
        t.classList.add("active");
        setTab = t.dataset.tab;
        tabs[setTab]($("#tab-body"));
      });
      tabs[setTab]($("#tab-body"), again);
    }
  });

  /* ── 메뉴 관리 탭 ── */
  function renderMenuTab(box) {
    const menus = SeMIS.sortedMenus();
    const typeBadge = (m) =>
      m.type === "group" ? '<span class="badge badge-gray mt-type">허브</span>'
      : m.type === "bundle" ? '<span class="badge badge-blue mt-type">탭 묶음</span>'
      : m.type === "board" ? '<span class="badge badge-green mt-type">게시판 ' + esc(m.board || "") + (SeMIS.boardDef(m.board) ? "" : " · 없음") + '</span>'
      : m.type === "link" ? (m.open === "group"
        ? '<span class="badge badge-blue mt-type">링크 묶음 ⊞</span>'
        : m.open === "frame"
          ? '<span class="badge badge-blue mt-type">링크 ▣ 내부</span>'
          : '<span class="badge badge-blue mt-type">링크 ↗</span>')
      : (m.planned && !SeMIS.hasModule(m.module))
        ? '<span class="badge badge-amber mt-type">예정 모듈</span>'
        : '<span class="badge badge-green mt-type">모듈</span>';

    const row = (m, depth, grp) => `
      <div class="menu-tree-item ${depth ? "is-child" : ""}${depth > 1 ? " is-sub" : ""}${m.hidden ? " is-hidden" : ""}${grp ? " mf-h" : ""}" data-id="${esc(m.id)}">
        <span class="mt-ico">${m.type === "group" ? SeMIS.icon(m.ico, 18) : m.type === "bundle" ? SeMIS.icon("panel", 18) : m.type === "board" ? SeMIS.icon("bbs", 18) : m.type === "link" ? SeMIS.linkIconHTML(m, "mt-lki") : esc(m.icon || "▪")}</span>
        <span class="mt-label">${esc(m.label)}${m.tab && m.tab !== m.label ? ` <small class="mt-tab">탭: ${esc(m.tab)}</small>` : ""}
          ${m.hidden ? '<span class="badge badge-gray mt-type">숨김</span>' : ""}
          ${m.quick ? '<span class="badge badge-amber mt-type">고정</span>' : ""}</span>
        ${m.type === "link" && m.url
          ? `<span class="mt-url col-ext" title="${esc(m.url)}">${esc(m.url)}</span>`
          : m.type === "module" && m.module
            ? `<span class="mt-url col-ext mt-url-mod" title="라우트 #/${esc(m.module)}">#/${esc(m.module)}</span>`
            : m.type === "board" ? `<span class="mt-url col-ext mt-url-mod" title="라우트 #/board/${esc(m.board)}">#/board/${esc(m.board)}</span>` : ""}
        ${typeBadge(m)}
        ${m.type === "group" || m.type === "bundle" ? "" : m.type === "board"
          ? `<span class="badge badge-gray mt-type">${esc(SeMIS.VIS_LABEL[{ all: "all", mgr: "mgr", hq: "hq", admin: "admin" }[(SeMIS.boardDef(m.board) || {}).read] || "admin"] || "")}</span>`
          : `<span class="badge badge-gray mt-type">${esc(SeMIS.VIS_LABEL[m.vis || "all"] || "전체")}</span>`}
        <span class="mt-actions">
          <button type="button" class="mt-btn" data-up="${esc(m.id)}" title="위로" aria-label="위로">${SeMIS.icon("chevup", 16)}</button>
          <button type="button" class="mt-btn" data-down="${esc(m.id)}" title="아래로" aria-label="아래로">${SeMIS.icon("chevdown", 16)}</button>
          ${SeMIS.canHide(m)
            ? `<button type="button" class="mt-btn${m.hidden ? " on" : ""}" data-hide="${esc(m.id)}" title="${m.hidden ? "다시 표시" : "화면에서 숨기기"}" aria-label="${m.hidden ? "다시 표시" : "화면에서 숨기기"}">${SeMIS.icon(m.hidden ? "eyeoff" : "eye", 16)}</button>`
            : ""}
          <button type="button" class="mt-btn" data-edit="${esc(m.id)}" title="수정" aria-label="수정">${SeMIS.icon("edit", 16)}</button>
          ${m.module === "settings" || m.module === "dashboard" ? "" :
            `<button type="button" class="mt-btn danger" data-del="${esc(m.id)}" title="삭제" aria-label="삭제">${SeMIS.icon("trash", 16)}</button>`}
        </span>
        <button type="button" class="mt-more" data-mt-more="${esc(m.id)}" aria-label="${esc(m.label)} 관리">${SeMIS.icon("more", 20)}</button>
      </div>`;

    let html = `
      <div class="card">
        <div class="card-title">메뉴 구성 <span class="spacer"></span>
          <button class="btn btn-primary btn-sm" id="btn-add-menu">+ 메뉴 추가</button></div>
        <p class="form-hint m-hide" style="margin-bottom:12px"><b>허브</b>는 왼쪽 아이콘 줄에 표시되는 업무 묶음입니다. 허브 없는 항목은 아이콘 줄 아래(관리)에 놓입니다. 숨기기는 권한과 별개입니다.</p>
        <div id="menu-tree">`;
    /* 모바일: 허브는 제목 줄만(누르면 하위 메뉴) */
    const walk = (m, depth) => {
      const kids = depth < 2 ? menus.filter(c => c.parent === m.id) : [];
      const grp = depth === 0 && m.type === "group" && kids.length > 0;
      if (grp) html += `<div class="mt-grp"${SeMIS.ui.mf("hub:" + m.id)}>`;
      html += row(m, depth, grp);
      kids.forEach(c => walk(c, depth + 1));
      if (grp) html += `</div>`;
    };
    menus.filter(m => !m.parent || m.type === "group").forEach(m => walk(m, 0));
    html += `</div></div>`;
    box.innerHTML = html;

    $("#btn-add-menu").onclick = () => menuForm(null);
    /* 모바일: 줄마다 '…' → 액션 시트. 시트 항목은 줄의 원래 단추를 누른다 */
    $$("#menu-tree [data-mt-more]").forEach(b => b.onclick = () => {
      const rowEl = b.closest(".menu-tree-item");
      const acts = $$(".mt-actions .mt-btn", rowEl);
      SeMIS.actionSheet(acts.map(x => ({
        label: x.getAttribute("aria-label") || x.title || "실행",
        icon: x.querySelector("svg") ? x.querySelector("svg").outerHTML : "",
        danger: x.classList.contains("danger"), disabled: !!x.disabled,
        run: () => x.click()
      })), { title: (D().menus.find(x => x.id === b.dataset.mtMore) || {}).label || "" }, b);
    });
    $$("#menu-tree [data-edit]").forEach(b => b.onclick = () => menuForm(b.dataset.edit));
    $$("#menu-tree [data-up]").forEach(b => b.onclick = () => moveMenu(b.dataset.up, -1));
    $$("#menu-tree [data-down]").forEach(b => b.onclick = () => moveMenu(b.dataset.down, 1));
    $$("#menu-tree [data-hide]").forEach(b => b.onclick = () => {
      const m = D().menus.find(x => x.id === b.dataset.hide);
      if (!m || !SeMIS.canHide(m)) return;
      if (m.hidden) delete m.hidden; else m.hidden = true;
      SeMIS.save(); SeMIS.renderNav(); renderMenuTab($("#tab-body"));
      toast(m.hidden ? `"${m.label}" 메뉴를 화면에서 숨겼습니다.` : `"${m.label}" 메뉴를 다시 표시합니다.`);
    });
    $$("#menu-tree [data-del]").forEach(b => b.onclick = () => {
      const m = D().menus.find(x => x.id === b.dataset.del);
      const kids = D().menus.filter(x => x.parent === m.id).length;
      const msg = m.type === "bundle"
        ? `탭 묶음 "${m.label}"을(를) 삭제하시겠습니까? 안의 메뉴 ${kids}개는 허브로 옮겨집니다.`
        : m.type === "group"
        ? `허브 "${m.label}"와 하위 메뉴가 모두 삭제됩니다. 계속하시겠습니까?`
        : kids
          ? `"${m.label}"와 하위 링크 ${kids}개가 모두 삭제됩니다. 계속하시겠습니까?`
          : `메뉴 "${m.label}"을(를) 삭제하시겠습니까?`;
      confirmModal(msg, () => {
        if (m.type === "bundle") {
          D().menus.forEach(x => { if (x.parent === m.id) x.parent = m.parent || null; });
          D().menus = D().menus.filter(x => x.id !== m.id);
        } else D().menus = D().menus.filter(x => x.id !== m.id && x.parent !== m.id);
        SeMIS.save(); SeMIS.renderNav(); renderMenuTab($("#tab-body")); toast("삭제되었습니다.");
      });
    });
  }

  function moveMenu(id, dir) {
    const menus = SeMIS.sortedMenus();
    const me = menus.find(m => m.id === id);
    const siblings = menus.filter(m =>
      me.parent ? m.parent === me.parent : (!m.parent || m.type === "group"));
    const idx = siblings.findIndex(m => m.id === id);
    const swap = siblings[idx + dir];
    if (!swap) return;
    const real1 = D().menus.find(m => m.id === me.id);
    const real2 = D().menus.find(m => m.id === swap.id);
    const t = real1.seq; real1.seq = real2.seq; real2.seq = t;
    SeMIS.save(); SeMIS.renderNav(); renderMenuTab($("#tab-body"));
  }

  /* 메뉴 추가·수정 폼 — 시스템 설정 › 메뉴 관리와 바로가기 화면(js/shortcuts.js)이 함께 쓴다.
     opts.type "link" → 유형 선택 없이 링크(바로가기) 폼 · opts.parent → 소속 미리 선택 · opts.after(menu) → 저장 뒤 호출 */
  function menuForm(id, opts) {
    opts = opts || {};
    const m = id ? D().menus.find(x => x.id === id) : null;
    const groups = SeMIS.sortedMenus().filter(x => x.type === "group");
    const sets = SeMIS.sortedMenus().filter(x => x.type === "link" && x.open === "group" && (!m || x.id !== m.id));
    const bundles = SeMIS.sortedMenus().filter(x => x.type === "bundle");
    const isCore = m && m.type === "module";
    const lockLink = !m && opts.type === "link";
    const type = m ? m.type : "link";
    const parentSel = m ? m.parent : (opts.parent || null);
    const SC = window.SemisShortcuts;
    openModal(`
      <h3>${m ? (m.type === "link" ? "바로가기 수정" : "메뉴 수정") : (lockLink ? "바로가기 추가" : "메뉴 추가")}</h3>
      ${m || lockLink ? "" : `<div class="form-row"><label>유형</label>
        <select id="f-type">
          <option value="link">외부 링크 (웹주소 등록)</option>
          <option value="board">게시판 (게시판 ID 연결)</option>
          <option value="group">허브 (업무 묶음)</option>
          <option value="bundle">탭 묶음 (메뉴 여러 개를 한 줄 · 화면 위 탭으로)</option>
          <option value="planned">예정 모듈 (준비 중 안내 화면)</option>
        </select></div>`}
      <div class="form-row"><label>이름</label><input id="f-label" value="${esc(m ? m.label : "")}" maxlength="40" placeholder="메뉴 이름"></div>
      <div class="form-row" id="row-board" ${type === "board" ? "" : 'style="display:none"'}>
        <label for="f-board">게시판</label>
        <div class="bf-inl"><select id="f-board">${(SeMIS.data.boards || []).map(b => `<option value="${esc(b.id)}" ${m && m.board === b.id ? "selected" : ""}>${esc(b.id + " · " + b.name)}</option>`).join("")}</select>
          ${window.SemisBoard ? '<button type="button" class="link-btn" id="f-board-new">새 게시판 만들기</button>' : ""}</div>
        <div class="form-hint">읽기 · 쓰기 권한과 기능은 게시판 설정(시스템 설정 › 게시판)을 따릅니다.</div></div>
      <div class="form-row" id="row-icon" ${type === "group" || type === "bundle" || type === "board" || (type === "link" && SC) ? 'style="display:none"' : ""}>
        <label>아이콘 (검색·관리 화면용 이모지)</label><input id="f-icon" value="${esc(m ? m.icon || "" : "🔗")}" maxlength="4"></div>
      <div class="form-row" id="row-ico" ${type === "group" ? "" : 'style="display:none"'}>
        <label>허브 아이콘</label>
        <div class="ico-pick">${SeMIS.HUB_ICONS.map(k => `<label class="ico-opt" title="${esc(k)}">
          <input type="radio" name="f-ico" value="${esc(k)}" ${(m && m.ico ? m.ico : "folder") === k ? "checked" : ""}>${SeMIS.icon(k, 20)}</label>`).join("")}</div></div>
      <div class="form-row" id="row-url" ${type !== "link" ? 'style="display:none"' : ""}>
        <label>웹주소 (URL)</label><input id="f-url" value="${esc(m && m.url ? m.url : "")}" placeholder="https://...">
        <div class="form-hint">기존 구글 문서/시트/사이트 등 외부 주소를 그대로 연결합니다.</div></div>
      ${SC ? `<div class="form-row" id="row-lki" ${type === "link" ? "" : 'style="display:none"'}>${SC.pickerHTML(m)}</div>` : ""}
      <div class="form-row" id="row-open" ${type !== "link" ? 'style="display:none"' : ""}>
        <label>열기 방식</label>
        <select id="f-open">
          <option value="tab" ${!m || (m.open !== "frame" && m.open !== "group") ? "selected" : ""}>새 탭(새 창)에서 열기 ↗</option>
          <option value="frame" ${m && m.open === "frame" ? "selected" : ""}>시스템 내부 화면에서 열기 ▣</option>
          <option value="group" ${m && m.open === "group" ? "selected" : ""}>링크 묶음 — 하위 링크 카드 화면 ⊞</option>
        </select>
        <div class="form-hint">일부 사이트는 내부 열기(iframe)를 차단합니다. 화면이 비어 보이면 새 탭 방식으로 변경하세요.<br><b>링크 묶음</b>은 메뉴 한 줄로 두고, 눌렀을 때 하위 링크를 카드로 펼쳐 보여 줍니다. 하위 링크는 아래 '소속'에서 이 묶음을 선택해 추가하세요.</div></div>
      <div class="form-row" id="row-route" style="display:none">
        <label>모듈 ID (라우트)</label><input id="f-route" maxlength="30" placeholder="영문 소문자·숫자·하이픈 (예: dg-check)">
        <div class="form-hint">나중에 같은 ID로 모듈 파일이 등록되면 이 메뉴가 실화면으로 연결됩니다.</div></div>
      <div class="form-row" id="row-desc" ${m && m.planned ? "" : 'style="display:none"'}>
        <label>모듈 개요 (준비 중 화면에 표시)</label><textarea id="f-desc" maxlength="400">${esc(m && m.desc ? m.desc : "")}</textarea></div>
      <div class="form-row" id="row-parent" ${type === "group" ? 'style="display:none"' : ""}>
        <label>소속 (허브 · 묶음)</label>
        <select id="f-parent">
          <option value="">(허브 없음 · 아이콘 줄 아래 관리)</option>
          ${groups.map(g => `<option value="${esc(g.id)}" ${parentSel === g.id ? "selected" : ""}>${esc(g.label)}</option>`).join("")}
          ${type === "link" || !m ? sets.map(g => `<option value="${esc(g.id)}" ${parentSel === g.id ? "selected" : ""}>⊞ ${esc(g.label)} (링크 묶음)</option>`).join("") : ""}
          ${m && m.type === "module" ? bundles.map(g => `<option value="${esc(g.id)}" ${parentSel === g.id ? "selected" : ""}>▤ ${esc(g.label)} (탭 묶음)</option>`).join("") : ""}
        </select>
        <div class="form-hint">${m && m.type === "module" ? "탭 묶음을 고르면 메뉴는 묶음 한 줄로 모이고 화면 위 탭으로 오갑니다." : "링크 묶음을 고르면 사이드바에는 나오지 않고 그 묶음 화면 안의 카드로만 표시됩니다."}</div></div>
      <div class="form-row" id="row-tab" ${m && m.type === "module" ? "" : 'style="display:none"'}>
        <label>탭 이름 (탭 묶음 안에서 쓰는 짧은 이름)</label><input id="f-tab" value="${esc(m && m.tab ? m.tab : "")}" maxlength="20" placeholder="비우면 메뉴 이름"></div>
      <div class="form-row" id="row-vis" ${type === "group" || type === "bundle" || type === "board" ? 'style="display:none"' : ""}>
        <label>접근 권한</label>
        <select id="f-vis">
          <option value="all" ${!m || m.vis === "all" ? "selected" : ""}>전체 사용자</option>
          <option value="mgr" ${m && m.vis === "mgr" ? "selected" : ""}>화물팀 관리자 이상 (열람그룹)</option>
          <option value="hq" ${m && m.vis === "hq" ? "selected" : ""}>안전보안파트 이상 (편집그룹)</option>
          <option value="admin" ${m && m.vis === "admin" ? "selected" : ""}>시스템관리자만</option>
        </select></div>
      <div class="form-row" id="row-quick" ${type === "group" || type === "bundle" ? 'style="display:none"' : ""}>
        <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
          <input type="checkbox" id="f-quick" style="width:auto" ${m && m.quick ? "checked" : ""}> 홈 허브 '고정한 메뉴'에 표시</label></div>
      <div class="form-row" id="row-hide" ${m && !SeMIS.canHide(m) ? 'style="display:none"' : ""}>
        <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
          <input type="checkbox" id="f-hidden" style="width:auto" ${m && m.hidden ? "checked" : ""}> 화면에서 숨기기 (모든 권한 공통)</label>
        <div class="form-hint">권한과 별개입니다. 사이드바·통합검색·대시보드 카드에서 사라지며, 기능과 데이터는 그대로 유지됩니다.</div></div>
      <div class="modal-actions">
        <button class="btn btn-ghost" id="f-cancel">취소</button>
        <button class="btn btn-primary" id="f-save">저장</button>
      </div>`);

    const typeSel = $("#f-type");
    if (typeSel) typeSel.onchange = () => {
      const t = typeSel.value;
      $("#row-url").style.display = t === "link" ? "" : "none";
      $("#row-open").style.display = t === "link" ? "" : "none";
      $("#row-board").style.display = t === "board" ? "" : "none";
      $("#row-route").style.display = t === "planned" ? "" : "none";
      $("#row-desc").style.display = t === "planned" ? "" : "none";
      $("#row-parent").style.display = t === "group" ? "none" : "";
      $("#row-vis").style.display = t === "group" || t === "bundle" || t === "board" ? "none" : "";
      $("#row-quick").style.display = t === "group" || t === "bundle" ? "none" : "";
      $("#row-icon").style.display = t === "group" || t === "bundle" || t === "board" || (t === "link" && SC) ? "none" : "";
      $("#row-ico").style.display = t === "group" ? "" : "none";
      if ($("#row-lki")) $("#row-lki").style.display = t === "link" ? "" : "none";
    };
    if (SC && $("#row-lki")) SC.pickerWire($("#row-lki"));
    const fb = $("#f-board");
    const fillBoardName = () => {
      const b = fb && SeMIS.boardDef(fb.value);
      if (b && !$("#f-label").value.trim()) $("#f-label").value = b.name;
    };
    if (fb) fb.onchange = () => { if (!m) $("#f-label").value = ""; fillBoardName(); };
    if (typeSel) typeSel.addEventListener("change", () => { if (typeSel.value === "board") fillBoardName(); });
    const fbn = $("#f-board-new");
    if (fbn) fbn.onclick = () => { closeModal(); window.SemisBoard.boardForm(null, () => { if ($("#tab-body") && $("#menu-tree")) renderMenuTab($("#tab-body")); }); };
    $("#f-cancel").onclick = closeModal;
    const hiddenVal = () => !!($("#f-hidden") && $("#f-hidden").checked);
    const applyHidden = (obj) => { if (hiddenVal() && SeMIS.canHide(obj)) obj.hidden = true; else delete obj.hidden; return obj; };
    $("#f-save").onclick = () => {
      let saved = null;
      const label = $("#f-label").value.trim();
      if (!label) { toast("이름을 입력하세요.", true); return; }
      const t = m ? m.type : (typeSel ? typeSel.value : "link");
      const icon = $("#f-icon") ? $("#f-icon").value.trim() : "";
      if (t === "link") {
        const url = $("#f-url").value.trim();
        const open = ["frame", "group"].indexOf($("#f-open").value) >= 0 ? $("#f-open").value : "tab";
        if (open === "group" ? (url && !/^https?:\/\/.+/.test(url)) : !/^https?:\/\/.+/.test(url)) {
          toast(open === "group" ? "웹주소는 비워 두거나 https:// 형식으로 입력하세요." : "올바른 웹주소(https://...)를 입력하세요.", true); return;
        }
        const par = $("#f-parent").value || null;
        if (m && par === m.id) { toast("자기 자신을 소속으로 지정할 수 없습니다.", true); return; }
        if (m && open !== "group" && D().menus.some(x => x.parent === m.id)) {
          toast("하위 링크가 있는 묶음입니다. 하위 링크를 먼저 옮기거나 지우세요.", true); return;
        }
        if (open === "group" && par) {
          const pp = D().menus.find(x => x.id === par);
          if (pp && pp.type === "link" && pp.parent) { toast("링크 묶음은 두 단계까지만 지원합니다.", true); return; }
        }
        if (SC && SC.busy()) { toast("사이트 아이콘을 가져오는 중입니다. 잠시 뒤 저장하세요.", true); return; }
        const lkIcon = SC ? (m ? m.icon || "🔗" : "🔗") : icon;
        let obj;
        if (m) obj = applyHidden(Object.assign(m, { label, icon: lkIcon, url, open, parent: par, vis: $("#f-vis").value, quick: $("#f-quick").checked }));
        else {
          obj = applyHidden({ id: uid("mn"), seq: nextSeq(), type: "link", label, icon: lkIcon, url, open,
            parent: par, vis: $("#f-vis").value, quick: $("#f-quick").checked });
          D().menus.push(obj);
        }
        if (SC) SC.applyIcon(obj, SC.pickerRead());
        saved = obj;
      } else if (t === "board") {
        const bid = fb ? fb.value : "";
        if (!SeMIS.boardDef(bid)) { toast("게시판을 고르세요. 없으면 '새 게시판 만들기'로 먼저 만드세요.", true); return; }
        const par = $("#f-parent").value || null;
        const pp = par ? D().menus.find(x => x.id === par) : null;
        if (pp && pp.type !== "group") { toast("게시판 메뉴는 허브 안에 두거나 허브 없이 둡니다.", true); return; }
        if (m) applyHidden(Object.assign(m, { label, board: bid, parent: par, vis: "all", quick: $("#f-quick").checked }));
        else D().menus.push(applyHidden({ id: uid("bbs"), seq: nextSeq(), type: "board", label, board: bid, vis: "all", parent: par, quick: $("#f-quick").checked }));
      } else if (t === "group") {
        const pick = document.querySelector('#modal-box input[name="f-ico"]:checked');
        const ico = pick ? pick.value : "folder";
        if (m) applyHidden(Object.assign(m, { label, ico }));
        else D().menus.push(applyHidden({ id: uid("g"), seq: nextSeq(), type: "group", label, ico }));
      } else if (t === "bundle") {
        const par = $("#f-parent").value || null;
        const pp = par ? D().menus.find(x => x.id === par) : null;
        if (!pp || pp.type !== "group") { toast("탭 묶음은 허브 안에 둡니다. 소속 허브를 선택하세요.", true); return; }
        if (m) applyHidden(Object.assign(m, { label, parent: par }));
        else D().menus.push(applyHidden({ id: uid("bd"), seq: nextSeq(), type: "bundle", label, vis: "all", parent: par }));
      } else if (t === "planned") {
        const route = $("#f-route").value.trim().toLowerCase();
        if (!/^[a-z0-9][a-z0-9-]{1,29}$/.test(route)) { toast("모듈 ID는 영문 소문자·숫자·하이픈 2~30자입니다.", true); return; }
        if (D().menus.some(x => x.type === "module" && x.module === route)) { toast("이미 같은 모듈 ID의 메뉴가 있습니다.", true); return; }
        D().menus.push(applyHidden({ id: uid("mn"), seq: nextSeq(), type: "module", module: route, planned: true,
          desc: $("#f-desc").value.trim(), label, icon, parent: $("#f-parent").value || null,
          vis: $("#f-vis").value, quick: $("#f-quick").checked }));
      } else if (isCore) {
        applyHidden(Object.assign(m, { label, icon, parent: $("#f-parent").value || null, vis: $("#f-vis").value,
          quick: $("#f-quick") ? $("#f-quick").checked : !!m.quick }));
        const tab = $("#f-tab") ? $("#f-tab").value.trim() : "";
        if (tab) m.tab = tab; else delete m.tab;
        if (m.planned) m.desc = $("#f-desc").value.trim();
        if (m.module === "dashboard") { m.vis = "all"; m.parent = null; }
        if (m.module === "settings") { m.vis = "admin"; m.parent = null; }
      }
      SeMIS.save(); closeModal(); SeMIS.renderNav();
      if (opts.after) opts.after(saved || m);
      else if ($("#tab-body") && $("#menu-tree")) renderMenuTab($("#tab-body"));
      toast("저장되었습니다.");
    };
  }
  SeMIS.menuForm = menuForm;
  function nextSeq() {
    return D().menus.reduce((mx, m) => Math.max(mx, m.seq || 0), 0) + 1;
  }

  /* ── 사용자 · 암호 탭 ── */
  const ROLE_BADGE = { admin: "badge-red", hq: "badge-amber", manager: "badge-blue", user: "badge-gray", vendor: "badge-green" };
  const ROLE_OPTS = [
    ["user", "일반사용자 (화물팀 직원·조업사 — 일반·안내 열람)"],
    ["manager", "화물팀 관리자 (관리 항목 열람 전용)"],
    ["hq", "안전보안파트 (파트원 · 편집 가능)"],
    ["vendor", "협력업체 (지정한 메뉴만)"],
    ["admin", "시스템관리자"]];
  const vendorRowHTML = (u) => `
      <div class="form-row" id="row-vendor" ${u && u.role === "vendor" ? "" : 'style="display:none"'}>
        <label for="f-uvendor">업체명</label>
        <input id="f-uvendor" maxlength="30" value="${esc(u && u.vendor ? u.vendor : "")}" placeholder="예: ○○조업"></div>`;

  /* ── 메뉴 범위 — 계정마다 보이는 메뉴와 메뉴별 단계(숨김 · 열람 · 편집). 협력업체는 늘 지정(기본 홈만).
     메뉴 목록은 지금 메뉴 자료에서 만든다 — 새 모듈 · 게시판 · 링크 메뉴도 자동으로 나온다(자료 대응은 js/scope.js) ── */
  const SC_LV = [["", "숨김"], ["r", "열람"], ["w", "편집"]];
  function scopeItems() {
    const out = [];
    const menus = SeMIS.sortedMenus();
    const usable = (m) => m.type === "module" ? !(m.module === "dashboard" || m.module === "settings" || SeMIS.isPlannedMenu(m)) : (m.type === "board" || m.type === "link");
    const add = (m, hub, sub) => out.push({ id: m.id, label: m.label, sub: sub || "", hub, kind: m.type === "module" ? "mod" : m.type, hidden: !!SeMIS.menuHidden(m) });
    menus.filter(g => g.type === "group").forEach(g => {
      menus.filter(m => m.type !== "group" && SeMIS.hubOf(m) === g.id).forEach(m => {
        if (m.type === "bundle") menus.filter(x => x.type === "module" && x.parent === m.id && usable(x)).forEach(x => add(x, g, m.label));
        else if (usable(m)) add(m, g);
      });
    });
    const etc = { id: "_etc", label: "기타" };
    menus.filter(m => m.type !== "group" && !m.parent && usable(m) && !out.some(x => x.id === m.id)).forEach(m => add(m, etc));
    return out;
  }
  function scopeEditorHTML(u) {
    const role = (u && u.role) || "user";
    const sc = window.SemisScope ? SemisScope.norm(u && u.scope, role) : null;
    const items = scopeItems();
    const lvOf = (id) => (sc && sc.m && sc.m[id]) || "";
    const seg = (id, cur, opts) => `<div class="seg sc-seg" role="group" aria-label="${esc(id)} 단계">${opts.map(([v, lb]) =>
      `<button type="button" class="seg-btn" data-sc-id="${esc(id)}" data-v="${v}" aria-pressed="${cur === v}">${lb}</button>`).join("")}</div>`;
    let hub = null, rows = "";
    items.forEach(it => {
      if (!hub || hub.id !== it.hub.id) {
        hub = it.hub;
        rows += `<div class="sc-hub" data-sc-hub="${esc(hub.id)}"><b>${esc(hub.label)}</b><span class="spacer"></span>
          ${SC_LV.map(([v, lb]) => `<button type="button" class="link-btn" data-sc-bulk="${esc(hub.id)}" data-v="${v}">모두 ${lb}</button>`).join("")}</div>`;
      }
      const opts = it.kind === "link" ? [["", "숨김"], ["r", "보이기"]] : SC_LV;
      rows += `<div class="sc-row" data-sc-row="${esc(it.id)}" data-sc-in="${esc(it.hub.id)}">
        <span class="sc-name">${esc(it.label)}${it.sub ? ` <small>${esc(it.sub)}</small>` : ""}${it.kind === "board" ? ' <small>게시판</small>' : it.kind === "link" ? ' <small>외부 사이트</small>' : ""}${it.hidden ? ' <span class="badge badge-gray">숨긴 메뉴</span>' : ""}</span>
        ${seg(it.id, lvOf(it.id), opts)}</div>`;
    });
    return `
      <div class="form-row" id="row-scope"${role === "admin" ? ' style="display:none"' : ""}>
        <label>메뉴 범위 ${SeMIS.ui.tip("지정하면 고른 메뉴만 보입니다. 열람 = 보기만 · 편집 = 그 메뉴 안에서 안전보안파트와 같은 편집(시스템 설정은 제외). 접수 카운터 · 아르고는 쓰지 않습니다.", "메뉴 범위 설명")}</label>
        <div class="seg" role="group" aria-label="메뉴 범위">
          <button type="button" class="seg-btn" data-sc-mode="all" aria-pressed="${!sc}"${role === "vendor" ? " disabled" : ""}>전체 메뉴 (권한대로)</button>
          <button type="button" class="seg-btn" data-sc-mode="pick" aria-pressed="${!!sc}">지정 메뉴만</button>
        </div>
        <div class="sc-pick" id="sc-pick"${sc ? "" : " hidden"}>
          <div class="sc-sum">보이는 메뉴 <b class="mono" id="sc-n">0</b>개</div>
          <div class="sc-list">
            <div class="sc-row sc-home" data-sc-row="dashboard"><span class="sc-name"><b>홈 (대시보드)</b></span>
              ${seg("dashboard", sc && sc.home ? "r" : "", [["", "숨김"], ["r", "보이기"]])}</div>
            ${rows}
          </div>
          <label class="sc-cf" id="sc-cf-row"${role === "vendor" ? "" : " hidden"}><input type="checkbox" id="sc-cf"${sc && sc.cf ? " checked" : ""}> 대외비(계약 · 구입가) 보기</label>
        </div>
      </div>`;
  }
  /* 창의 범위 편집 — 역할을 바꾸면 협력업체는 지정으로 고정, 시스템관리자는 범위 없음 */
  function wireScopeEditor() {
    const box = $("#modal-box");
    const sel = $("#f-urole");
    const pick = $("#sc-pick"), row = $("#row-scope");
    if (!box || !sel || !pick || !row) return;
    const mode = () => (box.querySelector('[data-sc-mode="pick"]').getAttribute("aria-pressed") === "true" ? "pick" : "all");
    const setMode = (m) => {
      $$("[data-sc-mode]", box).forEach(b => b.setAttribute("aria-pressed", String(b.dataset.scMode === m)));
      pick.hidden = m !== "pick";
    };
    const count = () => { const n = $$(".sc-seg .seg-btn[aria-pressed=true]", pick).filter(b => b.dataset.v).length; const el = $("#sc-n"); if (el) el.textContent = n; };
    const setLv = (id, v) => $$('.seg-btn[data-sc-id="' + id + '"]', pick).forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === v)));
    const upd = () => {
      const role = sel.value;
      $("#row-vendor").style.display = role === "vendor" ? "" : "none";
      row.style.display = role === "admin" ? "none" : "";
      const allB = box.querySelector('[data-sc-mode="all"]');
      allB.disabled = role === "vendor";
      if (role === "vendor") setMode("pick");
      $("#sc-cf-row").hidden = role !== "vendor";
    };
    $$("[data-sc-mode]", box).forEach(b => { b.onclick = () => { if (!b.disabled) setMode(b.dataset.scMode); }; });
    pick.addEventListener("click", (ev) => {
      const b = ev.target.closest(".seg-btn[data-sc-id], [data-sc-bulk]");
      if (!b) return;
      if (b.dataset.scBulk) {
        $$('[data-sc-in="' + b.dataset.scBulk + '"]', pick).forEach(r => {
          const id = r.dataset.scRow;
          const has = !!r.querySelector('.seg-btn[data-v="' + b.dataset.v + '"]');
          setLv(id, has ? b.dataset.v : (b.dataset.v ? "r" : ""));
        });
      } else setLv(b.dataset.scId, b.dataset.v);
      count();
    });
    sel.addEventListener("change", upd);
    upd(); count();
    scopeEditorState.read = () => {
      const role = sel.value;
      if (role === "admin" || (role !== "vendor" && mode() === "all")) return null;
      const m = {};
      $$(".sc-row", pick).forEach(r => {
        const id = r.dataset.scRow;
        if (id === "dashboard") return;
        const on = r.querySelector(".seg-btn[aria-pressed=true]");
        if (on && on.dataset.v) m[id] = on.dataset.v;
      });
      const hb = pick.querySelector(".sc-home .seg-btn[aria-pressed=true]");
      const home = !!hb && hb.dataset.v === "r";
      const out = { home, m };
      if (role === "vendor") out.cf = !!($("#sc-cf") || {}).checked;
      return out;
    };
  }
  const scopeEditorState = { read: () => null };
  const scopeBadge = (u) => {
    const sc = window.SemisScope ? SemisScope.norm(u.scope, u.role) : null;
    return sc ? ` <span class="badge badge-amber" data-hint="메뉴 범위 — 지정한 메뉴만">메뉴 ${SemisScope.count(sc)}</span>` : "";
  };
  /* 계정·암호는 서버 전용 표에만 있다. 이 화면은 시스템관리자 RPC로 읽고 바꾼다. */
  const USER_ERR = {
    forbidden: "시스템관리자만 할 수 있습니다.",
    bad_id: "계정 ID는 영문·숫자·-·_ 2~20자입니다.",
    bad_name: "이름을 입력하세요(20자 이내).",
    bad_role: "권한을 선택하세요.",
    vendor: "업체명을 입력하세요.",
    bad_scope: "메뉴 범위를 다시 확인하세요.",
    dup_id: "이미 있는 계정 ID입니다.",
    not_found: "계정을 찾을 수 없습니다.",
    self_role: "로그인 중인 본인 계정의 권한은 낮출 수 없습니다.",
    protected: "이 계정은 삭제할 수 없습니다.",
    pw_short: "암호는 8자 이상이어야 합니다.",
    pw_long: "암호는 64자 이하로 정해 주세요.",
    pw_same_as_id: "계정 ID와 같은 암호는 쓸 수 없습니다.",
    pw_six_digits: "6자리 숫자는 회의 서명 코드와 겹쳐 쓸 수 없습니다.",
    pw_in_use: "다른 계정이 쓰고 있는 암호입니다.",
    network: "서버에 연결할 수 없습니다."
  };
  const userErr = (d) => USER_ERR[(d && d.error) || "network"] || ("처리하지 못했습니다 (" + ((d && d.error) || "오류") + ")");
  async function callAdmin(name, args) {
    try { return (await SemisSync.rpc(name, args || {})) || { ok: false, error: "network" }; }
    catch (e) { return { ok: false, error: "network" }; }
  }
  function fmtStamp(t) {
    const d = new Date(t);
    if (!t || isNaN(d)) return String(t || "");
    const p = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }
  /* 본인 계정을 바꿨으면 머리글 이름 등을 새로 받는다 */
  function refreshSelf(origId) {
    const me = SeMIS.user;
    if (!me || me.origId !== origId || !window.SemisSync) return;
    SemisSync.auth.whoami(false).then(d => { if (d && d.ok) SeMIS.sessionUpdated(d); }).catch(() => {});
  }
  function renderUserTab(box) {
    box.innerHTML = `
      <div class="card">
        <div class="card-title">사용자 계정 <span class="spacer"></span>
          <button class="btn btn-primary btn-sm" id="btn-add-user">+ 사용자 추가</button></div>
        <p class="form-hint m-hide" style="margin-bottom:12px">
          <b>암호만 입력</b>해 로그인하므로 계정마다 암호가 달라야 합니다. 암호는 서버에만 bcrypt로 보관되며, 바꾸면 그 계정의 다른 접속은 끊깁니다.</p>
        <div id="user-list" class="form-hint">불러오는 중…</div>
      </div>`;
    $("#btn-add-user").onclick = () => userForm();
    loadUsers();
  }
  async function loadUsers() {
    const el = $("#user-list");
    if (!el) return;
    const d = await callAdmin("semis_logi_users");
    const box = $("#user-list");
    if (!box) return;
    if (!d.ok) { box.textContent = userErr(d); return; }
    const users = Array.isArray(d.users) ? d.users : [];
    SeMIS.setAccounts(users);
    box.className = "";
    box.innerHTML = `<div class="table-wrap"><table class="tbl">
      <thead><tr><th>계정</th><th>이름</th><th>권한</th><th>최근 로그인</th><th style="width:240px">관리</th></tr></thead>
      <tbody>${users.map((u, i) => `<tr>
        <td><b>${esc(u.id)}</b>${u.base ? ' <span style="font-size:.81rem;color:var(--text-3)">기본</span>' : ""}</td>
        <td>${esc(u.name)}${u.vendor ? ` <span class="badge badge-green">${esc(u.vendor)}</span>` : ""}</td>
        <td><span class="badge ${ROLE_BADGE[u.role] || "badge-gray"}">${esc(SeMIS.ROLE_LABEL[u.role] || u.role)}</span>${scopeBadge(u)}</td>
        <td style="white-space:nowrap">${u.lastLoginAt ? esc(fmtStamp(u.lastLoginAt)) : "-"}${Number(u.sessions) ? ` <span class="badge badge-blue">접속 ${esc(String(u.sessions))}</span>` : ""}</td>
        <td>
          <button class="btn btn-ghost btn-sm" data-edit="${i}">수정</button>
          <button class="btn btn-ghost btn-sm" data-pw="${i}">암호 변경</button>
          ${u.origId === "mark3464" || (SeMIS.user && u.origId === SeMIS.user.origId) ? "" : `<button class="btn btn-danger btn-sm" data-del="${i}">삭제</button>`}
        </td></tr>`).join("")}
      </tbody></table></div>`;
    $$("[data-edit]", box).forEach(b => b.onclick = () => editUserForm(users[Number(b.dataset.edit)]));
    $$("[data-pw]", box).forEach(b => b.onclick = () => pwForm(users[Number(b.dataset.pw)]));
    $$("[data-del]", box).forEach(b => b.onclick = () => {
      const u = users[Number(b.dataset.del)];
      confirmModal(`사용자 "${u.id}" (${u.name})을(를) 삭제하시겠습니까?`, async () => {
        const r = await callAdmin("semis_logi_user_delete", { p_orig: u.origId });
        if (!r.ok) { toast(userErr(r), true); return; }
        toast("삭제되었습니다."); loadUsers();
      });
    });
  }

  function editUserForm(u) {
    const lockRole = u.origId === "mark3464";
    openModal(`
      <h3>계정 수정 — ${esc(u.origId)}${u.base ? ' <span class="badge badge-gray">기본 계정</span>' : ""}</h3>
      <div class="uf-form">
      <div class="form-grid">
        <div class="form-row"><label>계정 ID</label><input id="f-uid" maxlength="20" value="${esc(u.id)}"></div>
        <div class="form-row"><label>이름</label><input id="f-uname" maxlength="20" value="${esc(u.name)}"></div>
      </div>
      <div class="form-row"><label>권한${lockRole ? " (최고관리자 — 변경 불가)" : ""}</label>
        <select id="f-urole" ${lockRole ? "disabled" : ""}>
          ${ROLE_OPTS.map(([v, lb]) => `<option value="${v}" ${u.role === v ? "selected" : ""}>${lb}</option>`).join("")}
        </select></div>
      ${vendorRowHTML(u)}
      ${scopeEditorHTML(u)}
      </div>
      <div class="modal-actions">
        <button class="btn btn-ghost" id="f-cancel">취소</button>
        <button class="btn btn-primary" id="f-save">저장</button>
      </div>`, { wide: true });
    wireScopeEditor();
    $("#f-cancel").onclick = closeModal;
    $("#f-save").onclick = async () => {
      const id = $("#f-uid").value.trim(), name = $("#f-uname").value.trim();
      const role = lockRole ? "admin" : $("#f-urole").value;
      const vendor = role === "vendor" ? $("#f-uvendor").value.trim() : "";
      if (role === "vendor" && !vendor) { toast("업체명을 입력하세요.", true); return; }
      if (!/^[A-Za-z0-9_-]{2,20}$/.test(id)) { toast(USER_ERR.bad_id, true); return; }
      if (!name) { toast(USER_ERR.bad_name, true); return; }
      const btn = $("#f-save"); if (btn) btn.disabled = true;
      const r = await callAdmin("semis_logi_user_save", { p: { origId: u.origId, id, name, role, vendor, scope: scopeEditorState.read() } });
      if (btn) btn.disabled = false;
      if (!r.ok) { toast(userErr(r), true); return; }
      closeModal(); toast("계정 정보가 변경되었습니다."); loadUsers(); refreshSelf(u.origId);
    };
  }

  function pwForm(u) {
    openModal(`
      <h3>암호 변경 — ${esc(u.id)}</h3>
      <div class="form-row"><label>새 암호</label><input type="password" id="f-pw1" autocomplete="new-password" maxlength="64"></div>
      <div class="form-row"><label>새 암호 확인</label><input type="password" id="f-pw2" autocomplete="new-password" maxlength="64"></div>
      <div class="form-hint">8자 이상 · 다른 계정과 다른 암호</div>
      <div class="modal-actions">
        <button class="btn btn-ghost" id="f-cancel">취소</button>
        <button class="btn btn-primary" id="f-save">변경</button>
      </div>`);
    $("#f-cancel").onclick = closeModal;
    $("#f-save").onclick = async () => {
      const p1 = $("#f-pw1").value, p2 = $("#f-pw2").value;
      if (p1.length < 8) { toast(USER_ERR.pw_short, true); return; }
      if (p1 !== p2) { toast("암호가 일치하지 않습니다.", true); return; }
      const btn = $("#f-save"); if (btn) btn.disabled = true;
      const r = await callAdmin("semis_logi_set_password", { p_orig: u.origId, p_new: p1 });
      if (btn) btn.disabled = false;
      if (!r.ok) { toast(userErr(r), true); return; }
      closeModal();
      toast("암호가 변경되었습니다." + (Number(r.ended) ? " (다른 접속 " + r.ended + "건 종료)" : ""));
      loadUsers();
    };
  }

  function userForm() {
    openModal(`
      <h3>사용자 추가</h3>
      <div class="uf-form">
      <div class="form-grid">
        <div class="form-row"><label>계정 ID</label><input id="f-uid" maxlength="20" placeholder="영문/숫자"></div>
        <div class="form-row"><label>이름</label><input id="f-uname" maxlength="20" placeholder="표시 이름"></div>
      </div>
      <div class="form-row"><label>권한</label>
        <select id="f-urole">
          ${ROLE_OPTS.map(([v, lb]) => `<option value="${v}">${lb}</option>`).join("")}
        </select></div>
      ${vendorRowHTML(null)}
      <div class="form-row"><label>암호</label><input type="password" id="f-upw" autocomplete="new-password" maxlength="64" placeholder="8자 이상"></div>
      ${scopeEditorHTML(null)}
      </div>
      <div class="modal-actions">
        <button class="btn btn-ghost" id="f-cancel">취소</button>
        <button class="btn btn-primary" id="f-save">추가</button>
      </div>`, { wide: true });
    wireScopeEditor();
    $("#f-cancel").onclick = closeModal;
    $("#f-save").onclick = async () => {
      const id = $("#f-uid").value.trim(), name = $("#f-uname").value.trim(), pw = $("#f-upw").value;
      const role = $("#f-urole").value;
      const vendor = role === "vendor" ? $("#f-uvendor").value.trim() : "";
      if (!/^[A-Za-z0-9_-]{2,20}$/.test(id)) { toast(USER_ERR.bad_id, true); return; }
      if (!name) { toast(USER_ERR.bad_name, true); return; }
      if (role === "vendor" && !vendor) { toast("업체명을 입력하세요.", true); return; }
      if (pw.length < 8) { toast(USER_ERR.pw_short, true); return; }
      const btn = $("#f-save"); if (btn) btn.disabled = true;
      const r = await callAdmin("semis_logi_user_save", { p: { id, name, role, vendor, pw, scope: scopeEditorState.read() } });
      if (btn) btn.disabled = false;
      if (!r.ok) { toast(userErr(r), true); return; }
      closeModal(); toast("사용자가 추가되었습니다."); loadUsers();
    };
  }

  /* ── 보안: 자동 접속 방어 · 접속 중인 세션 · 접속 기록(시스템관리자) ── */
  const SEC_ACTION = {
    login: "로그인", login_fail: "로그인 실패", login_locked: "로그인 제한", logout: "로그아웃",
    sign_open: "회의 서명 접속", sign: "회의 서명", sign_info: "서명 정보 수정", sign_paused: "서명 코드 일시 중지",
    pw_change: "암호 변경", user_create: "계정 추가", user_update: "계정 수정", user_delete: "계정 삭제",
    sessions_end: "접속 일괄 종료"
  };
  const SEC_TONE = { login_fail: "badge-amber", login_locked: "badge-red", sign_paused: "badge-red", pw_change: "badge-blue", user_delete: "badge-red", sessions_end: "badge-red" };
  function renderSecurityTab(box) {
    box.innerHTML = `
      <div class="card">
        <div class="card-title">자동 접속 방어</div>
        <div id="sec-stats" class="form-hint">불러오는 중…</div>
      </div>
      <div class="card">
        <div class="card-title">접속 중 <span class="spacer"></span>
          <button class="btn btn-ghost btn-sm" id="sec-reload">${SeMIS.icon("refresh", 15)}<span>새로고침</span></button>
          <button class="btn btn-danger btn-sm" id="sec-end">다른 접속 모두 끊기</button></div>
        <div id="sec-sessions" class="form-hint">불러오는 중…</div>
      </div>
      <div class="card">
        <div class="card-title">접속 기록</div>
        <div id="sec-events" class="form-hint">불러오는 중…</div>
      </div>`;
    $("#sec-reload").onclick = () => loadSecurity();
    $("#sec-end").onclick = () => confirmModal("지금 이 화면을 뺀 모든 접속을 끊습니다. 계속하시겠습니까?", async () => {
      const r = await callAdmin("semis_logi_end_sessions");
      if (!r.ok) { toast(userErr(r), true); return; }
      toast("접속 " + (Number(r.ended) || 0) + "건을 끊었습니다."); loadSecurity();
    });
    loadSecurity();
  }
  async function loadSecurity() {
    const d = await callAdmin("semis_logi_security", { p_limit: 150 });
    const sb = $("#sec-sessions"), eb = $("#sec-events"), tb = $("#sec-stats");
    if (!sb || !eb || !tb) return;
    if (!d.ok) { tb.textContent = userErr(d); sb.textContent = ""; eb.textContent = ""; return; }
    const sessions = d.sessions || [], events = d.events || [], locked = d.locked || [], st = d.stats || {};
    sb.className = ""; eb.className = ""; tb.className = "";
    const raised = Number(st.powBits) > Number(st.powBase);
    tb.innerHTML = SeMIS.ui.stats([
      { label: "로그인 실패 (15분 · 전체)", value: String(st.fail15 || 0), tone: Number(st.fail15) >= 50 ? "bad" : "muted" },
      { label: "로그인 실패 (1시간)", value: String(st.fail60 || 0), tone: "muted" },
      { label: "접속 확인 난이도", value: String(st.powBits || "-"), sub: raised ? "상향됨" : "", tone: raised ? "warn" : "muted" },
      { label: "회의 서명 코드", value: st.signPaused ? "중지" : "정상", tone: st.signPaused ? "bad" : "ok" }
    ]) + `<p class="form-hint m-hide" style="margin-top:10px">같은 IP에서 15분 안에 20번 틀리면 15분 동안 제한됩니다. 전체 실패가 늘면 접속 확인 난이도가 자동으로 오르고,
        회의 서명 코드는 1시간 실패가 200회를 넘으면 15분 동안 받지 않습니다.</p>`;
    sb.innerHTML = (locked.length ? `<div class="badge badge-red" style="margin-bottom:8px">로그인 제한 중 IP ${locked.map(esc).join(", ")}</div>` : "") +
      (sessions.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>계정</th><th>종류</th><th>시작</th><th>최근 확인</th><th>IP</th></tr></thead><tbody>
        ${sessions.map(s => `<tr><td style="white-space:nowrap"><b>${esc(s.account)}</b> ${esc(s.name || "")}${s.current ? ' <span class="badge badge-green">이 화면</span>' : ""}</td>
          <td style="white-space:nowrap">${s.kind === "signer" ? "회의 서명" : "로그인"}</td>
          <td style="white-space:nowrap">${esc(fmtStamp(s.created))}</td>
          <td style="white-space:nowrap">${esc(fmtStamp(s.lastSeen))}</td>
          <td class="mono">${esc(s.ip || "")}</td></tr>`).join("")}</tbody></table></div>` : '<div class="empty">접속 중인 세션이 없습니다.</div>');
    eb.innerHTML = events.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th style="width:150px">시각</th><th>내용</th><th>계정</th><th>IP</th></tr></thead><tbody>
      ${events.map(e => {
        const det = e.detail || {};
        const extra = det.id ? " · " + det.id : (det.minute ? "" : "");
        return `<tr><td style="white-space:nowrap">${esc(fmtStamp(e.at))}</td>
          <td><span class="badge ${SEC_TONE[e.action] || "badge-gray"}">${esc(SEC_ACTION[e.action] || e.action)}</span>${esc(extra)}${det.name ? " · " + esc(det.name) : ""}</td>
          <td style="white-space:nowrap">${esc(e.actor || "-")}</td><td class="mono">${esc(e.ip || "")}</td></tr>`;
      }).join("")}</tbody></table></div>` : '<div class="empty">기록이 없습니다.</div>';
  }

  /* 일정 담당자 문자열(쉼표 등 구분 다중) → 이름 배열. calendar.js 와 같은 규칙 */
  const splitNames = (v) => String(v == null ? "" : v).split(/\s*[,、·]\s*/).map(x => x.trim()).filter(Boolean);
  const joinNames = (arr) => Array.from(new Set((arr || []).map(x => String(x).trim()).filter(Boolean))).join(", ");

  /* ── 담당자 관리 탭 ── */
  /* 일정관리 담당자 칩·필터·선택 버튼의 목록(DATA.assignees). 바꾼 내용은 공용 DB로 즉시 공유된다. */
  function renderAssigneeTab(box) {
    const list = SeMIS.assignees();
    const used = {};
    (D().schedules || []).forEach(sc => splitNames(sc && sc.assignee).forEach(n => { used[n] = (used[n] || 0) + 1; }));
    const free = Object.keys(used).filter(n => !list.some(a => a.name === n)).sort();
    box.innerHTML = `
      <div class="card">
        <div class="card-title">${SeMIS.icon("users", 17)}<span>일정 담당자</span><span class="spacer"></span>
          <button class="btn btn-primary btn-sm" id="btn-add-as">+ 담당자 추가</button></div>
        <p class="form-hint m-hide" style="margin-bottom:12px">
          일정관리의 <b>담당자 선택 버튼 · 필터 · 칩 태그</b>에 쓰이는 목록입니다. 일정 하나에 여러 명을 지정할 수 있습니다.<br>
          목록에 없는 이름을 직접 입력하면 아래 <b>직접 입력된 담당자</b>에 모이고, 담당자를 지워도 기존 일정의 이름은 남습니다.</p>
        <div class="table-wrap"><table class="tbl as-tbl">
          <colgroup><col style="width:70px"><col style="width:84px"><col><col><col style="width:90px"><col style="width:96px"><col style="width:150px"></colgroup>
          <thead><tr><th>순서</th><th>아이콘</th><th>이름</th><th>소속 / 직책</th><th>약칭</th><th>배정 일정</th><th>관리</th></tr></thead>
          <tbody>
          ${list.length ? list.map((a, i) => `<tr>
            <td>
              <button type="button" class="mt-btn" data-as-up="${esc(a.id)}" title="위로" aria-label="위로" ${i === 0 ? "disabled" : ""}>${SeMIS.icon("chevup", 16)}</button>
              <button type="button" class="mt-btn" data-as-down="${esc(a.id)}" title="아래로" aria-label="아래로" ${i === list.length - 1 ? "disabled" : ""}>${SeMIS.icon("chevdown", 16)}</button></td>
            <td style="font-size:1.15rem;text-align:center">${esc(a.emoji)}</td>
            <td><b>${esc(a.name)}</b></td>
            <td>${esc(a.title || "-")}</td>
            <td><span class="chip-tag as-chip">${esc(a.short)}</span></td>
            <td>${used[a.name] ? esc(String(used[a.name])) + "건" : '<span style="color:var(--text-3)">-</span>'}</td>
            <td>
              <button class="btn btn-ghost btn-sm" data-as-edit="${esc(a.id)}">수정</button>
              <button class="btn btn-danger btn-sm" data-as-del="${esc(a.id)}">삭제</button></td>
          </tr>`).join("") : '<tr><td colspan="7"><div class="empty">등록된 담당자가 없습니다. [+ 담당자 추가]로 등록하세요.</div></td></tr>'}
          </tbody></table></div>
      </div>
      <div class="card">
        <div class="card-title">${SeMIS.icon("edit", 17)}<span>직접 입력된 담당자</span><span class="badge badge-gray">${free.length}명</span></div>
        <p class="form-hint m-hide" style="margin-bottom:10px">일정에 직접 입력된, 목록에 없는 이름입니다.</p>
        ${free.length ? `<div class="as-free">${free.map(n =>
          `<span class="as-free-item">${esc(n)} <span class="as-free-n">${used[n]}건</span>
            <button class="btn btn-ghost btn-sm" data-as-promote="${esc(n)}">목록에 추가</button></span>`).join("")}</div>`
          : '<div class="empty" style="padding:18px">직접 입력된 담당자가 없습니다.</div>'}
      </div>`;

    $("#btn-add-as").onclick = () => assigneeForm(null);
    $$("[data-as-edit]", box).forEach(b => b.onclick = () => assigneeForm(b.dataset.asEdit));
    $$("[data-as-promote]", box).forEach(b => b.onclick = () => assigneeForm(null, b.dataset.asPromote));
    $$("[data-as-up]", box).forEach(b => b.onclick = () => moveAssignee(b.dataset.asUp, -1));
    $$("[data-as-down]", box).forEach(b => b.onclick = () => moveAssignee(b.dataset.asDown, 1));
    $$("[data-as-del]", box).forEach(b => b.onclick = () => {
      const a = SeMIS.assignees().find(x => x.id === b.dataset.asDel);
      if (!a) return;
      const n = used[a.name] || 0;
      confirmModal(`담당자 "${a.name}"을(를) 목록에서 삭제하시겠습니까?` +
        (n ? ` 배정된 일정 ${n}건의 담당자 이름은 그대로 유지됩니다.` : ""), () => {
        D().assignees = (D().assignees || []).filter(x => x.id !== a.id);
        SeMIS.save(); renderAssigneeTab($("#tab-body")); toast("삭제되었습니다.");
      });
    });
  }

  function moveAssignee(id, dir) {
    const list = SeMIS.assignees();
    const i = list.findIndex(a => a.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    const a = D().assignees.find(x => x.id === list[i].id);
    const b = D().assignees.find(x => x.id === list[j].id);
    const t = a.seq; a.seq = b.seq; b.seq = t;
    SeMIS.save(); renderAssigneeTab($("#tab-body"));
  }

  /* 담당자 추가·수정 폼 (preset: 직접 입력 이름을 목록으로 승격할 때 채워 넣을 이름) */
  function assigneeForm(id, preset) {
    const a = id ? SeMIS.assignees().find(x => x.id === id) : null;
    const nm = a ? a.name : (preset || "");
    openModal(`
      <h3>${a ? "담당자 수정" : "담당자 추가"}</h3>
      <div class="form-grid">
        <div class="form-row"><label>이름</label><input id="f-asname" maxlength="20" value="${esc(nm)}" placeholder="예: 홍길동"></div>
        <div class="form-row"><label>소속 / 직책 (선택)</label><input id="f-astitle" maxlength="30" value="${esc(a ? a.title : "")}" placeholder="예: 안전보안파트"></div>
      </div>
      <div class="form-grid">
        <div class="form-row"><label>아이콘 (이모지)</label><input id="f-asemoji" maxlength="4" value="${esc(a ? a.emoji : "👤")}"></div>
        <div class="form-row"><label>약칭 (일정 칩 표시)</label><input id="f-asshort" maxlength="3" value="${esc(a ? a.short : (nm ? nm.slice(-1) : ""))}" placeholder="예: 홍"></div>
      </div>
      <div class="form-hint">약칭은 캘린더 일정 칩에 표시되는 한두 글자입니다. 비우면 이름 끝 글자가 쓰입니다.</div>
      <div class="modal-actions">
        <button class="btn btn-ghost" id="f-cancel">취소</button>
        <button class="btn btn-primary" id="f-save">저장</button>
      </div>`);
    const nameEl = $("#f-asname"), shortEl = $("#f-asshort");
    nameEl.oninput = () => { if (!shortEl.dataset.touched) shortEl.value = nameEl.value.trim().slice(-1); };
    shortEl.oninput = () => { shortEl.dataset.touched = "1"; };
    $("#f-cancel").onclick = closeModal;
    $("#f-save").onclick = () => {
      const name = nameEl.value.trim();
      if (!name) { toast("이름을 입력하세요.", true); return; }
      if (SeMIS.assignees().some(x => x.name === name && (!a || x.id !== a.id))) {
        toast("이미 등록된 담당자입니다.", true); return;
      }
      const patch = {
        name,
        title: $("#f-astitle").value.trim(),
        emoji: $("#f-asemoji").value.trim() || "👤",
        short: shortEl.value.trim() || name.slice(-1)
      };
      if (a) {
        const rec = D().assignees.find(x => x.id === a.id);
        const oldName = rec.name;
        Object.assign(rec, patch);
        /* 이름을 바꾸면 이미 배정된 일정의 담당자도 함께 바꾼다 */
        if (oldName !== name) {
          (D().schedules || []).forEach(sc => {
            if (!sc || !sc.assignee) return;
            const ns = splitNames(sc.assignee);
            if (ns.indexOf(oldName) < 0) return;
            sc.assignee = joinNames(ns.map(n => (n === oldName ? name : n)));
          });
        }
      } else {
        const seq = (D().assignees || []).reduce((mx, x) => Math.max(mx, x.seq || 0), 0) + 1;
        D().assignees.push(Object.assign({ id: uid("as"), seq }, patch));
      }
      SeMIS.save(); closeModal(); renderAssigneeTab($("#tab-body")); toast("저장되었습니다.");
    };
  }

  /* ── 데이터 관리 탭 ── */
  function renderDataTab(box) {
    box.innerHTML = `
      <div class="card">
        <div class="card-title">${SeMIS.icon("database", 17)}<span>백업 / 복원</span></div>
        <p class="form-hint m-hide" style="margin-bottom:12px">
          모든 데이터는 공용 DB에 실시간 동기화됩니다. 이 탭에는 로그인한 동안만 사본이 남습니다.<br>
          백업 파일에는 민감 자료가 들어 있으니 암호가 걸린 저장소에만 보관하세요.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-primary" id="btn-export">${SeMIS.icon("down", 16)}<span>백업 파일 다운로드</span></button>
          <label class="btn btn-ghost" style="cursor:pointer">${SeMIS.icon("refresh", 16)}<span>백업 파일 복원</span>
            <input type="file" id="btn-import" accept=".json" style="display:none"></label>
        </div>
      </div>
      <div class="card">
        <div class="card-title">${SeMIS.icon("repeat", 17)}<span>변경 이력 (서버 자동 백업)</span></div>
        <p class="form-hint m-hide" style="margin-bottom:12px">
          공용 DB의 모든 컬렉션 변경 직전 값이 서버에 자동 보관됩니다(90일).<br>
          실수로 지운 데이터는 아래에서 그 시점으로 되돌릴 수 있습니다.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px">
          <select id="hist-key" class="hist-sel"></select>
          <button class="btn btn-ghost" id="btn-hist-reload">${SeMIS.icon("refresh", 16)}<span>불러오기</span></button>
        </div>
        <div id="hist-body" class="form-hint">불러오는 중…</div>
      </div>
      <div class="card">
        <div class="card-title">${SeMIS.icon("refresh", 17)}<span>초기화</span></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-ghost" id="btn-reset-menu">메뉴 기본값으로 재설정</button>
          <button class="btn btn-danger" id="btn-reset-all">이 탭의 데이터 사본 초기화</button>
        </div>
        <p class="form-hint m-hide" style="margin-top:10px">메뉴 재설정은 공지·일정·사용자는 유지합니다. 로컬 초기화 후에는 공용 DB에서 다시 동기화됩니다.</p>
      </div>
      <div class="card">
        <div class="card-title">${SeMIS.icon("calendar", 17)}<span>구글 캘린더 연동</span><span class="badge badge-gray">일정관리</span></div>
        <p class="form-hint m-hide" style="margin-bottom:12px">
          <b>Google → SeMIS</b> 공개 캘린더를 일정관리에 겹쳐 봅니다.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <button class="btn btn-primary" id="btn-gcal">${SeMIS.icon("link", 16)}<span>연동 설정 열기</span></button>
          <span class="form-hint" id="gcal-state"></span>
        </div>
      </div>
      <div class="card">
        <div class="card-title">${SeMIS.icon("info", 17)}<span>시스템 정보</span></div>
        <table class="tbl">
          <tr><td style="width:140px;color:var(--text-2)">버전</td><td>${esc(SeMIS.APP_NAME)} v${esc(SeMIS.VERSION)}</td></tr>
          <tr><td style="color:var(--text-2)">별칭</td><td>${esc(SeMIS.APP_ALIAS)}</td></tr>
          <tr><td style="color:var(--text-2)">저장 방식</td><td>Supabase 공용 DB(semis_logi_store) · 권한별 서버 접근 제어(RLS) · 파일은 비공개 저장소(서명 URL)</td></tr>
          <tr><td style="color:var(--text-2)">동기화</td><td><span id="sysinfo-sync">-</span> <button class="btn btn-ghost btn-sm" id="btn-sync-now" style="margin-left:8px">지금 동기화</button></td></tr>
          <tr><td style="color:var(--text-2)">인증 방식</td><td>서버 확인(bcrypt) · 로그인 세션(탭 단위) · 로그인 시도 제한</td></tr>
          <tr><td style="color:var(--text-2)">관련 시스템</td><td><a href="https://semis.pe.kr/" target="_blank" rel="noopener">SeMIS v2 (항공보안파트) ↗</a></td></tr>
          ${(() => { const b = buildStatus(); const lv = b.reduce((n, r) => n + r.live, 0), tt = b.reduce((n, r) => n + r.total, 0);
            return b.length ? `<tr><td style="color:var(--text-2)">모듈 구축 현황</td><td><b class="mono">${lv} / ${tt}</b>
              <div class="build-list" id="dash-build">${b.map(r => `<div class="build-row"><span class="br-l">${esc(r.label)}</span>
                <span class="br-bar"><i style="width:${r.total ? Math.round(r.live / r.total * 100) : 0}%"></i></span>
                <span class="br-n mono">${r.live}/${r.total}</span></div>`).join("")}</div></td></tr>` : ""; })()}
        </table>
      </div>`;

    $("#btn-export").onclick = () => {
      const blob = new Blob([JSON.stringify(D(), null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "semis-logistics-backup-" + todayISO().replace(/-/g, "") + ".json";
      a.click();
      URL.revokeObjectURL(a.href);
      toast("백업 파일이 다운로드되었습니다.");
    };
    $("#btn-import").onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const obj = JSON.parse(reader.result);
          if (!obj || !Array.isArray(obj.menus)) throw new Error("형식 오류");
          confirmModal("현재 데이터를 백업 파일 내용으로 교체합니다. 공용 DB에도 복원 내용이 반영됩니다. 계속하시겠습니까?", () => {
            sessionStorage.setItem(SeMIS.LS_DATA, JSON.stringify(obj));
            sessionStorage.setItem("semisl:forcePush", "1");
            toast("복원되었습니다. 새로고침합니다.");
            setTimeout(() => location.reload(), 700);
          });
        } catch (err) {
          toast("올바른 백업 파일이 아닙니다.", true);
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    };
    $("#btn-reset-menu").onclick = () =>
      confirmModal("메뉴 구성을 기본값으로 재설정합니다. (공지/일정/사용자는 유지)", () => {
        const cur = D();
        sessionStorage.setItem(SeMIS.LS_DATA, JSON.stringify(Object.assign({}, cur, { menus: null })));
        SeMIS.load();
        SeMIS.renderNav(); renderDataTab($("#tab-body")); toast("메뉴가 재설정되었습니다.");
      });
    $("#btn-reset-all").onclick = () =>
      confirmModal("이 탭의 데이터 사본을 지우고 공용 DB에서 다시 받습니다. 아직 저장되지 않은 변경은 사라집니다. 계속하시겠습니까?", () => {
        sessionStorage.removeItem(SeMIS.LS_DATA);
        sessionStorage.removeItem("semisl:pendingSync");
        sessionStorage.removeItem("semisl:forcePush");
        localStorage.removeItem(SeMIS.LS_UI);
        location.reload();
      });

    {   /* 변경 이력 */
      const sel = $("#hist-key"), body = $("#hist-body");
      const KEYS = (window.SemisSync && SemisSync.SYNC_KEYS) || [];
      const LABEL = { menus: "메뉴", notices: "공지사항", schedules: "일정", assignees: "담당자",
        minutes: "회의록", minuteFolders: "회의록 폴더", levelHistory: "보안등급 이력",
        safetyBoard: "현황판", contacts: "비상연락망", gcal: "구글 캘린더", assigneesSeeded: "담당자 시드",
        vault: "암호 관리", regulations: "규정", equipment: "검색장비", crisis: "위기대응 담당자", fleet: "기체 목록",
        audits: "수검 대응", phonebook: "업무 연락처" };
      if (sel) sel.innerHTML = '<option value="">전체 컬렉션</option>'
        + KEYS.map(k => `<option value="${esc(k)}">${esc(LABEL[k] || k)} (${esc(k)})</option>`).join("");
      const fmt = (t) => {
        const d = new Date(t);
        return isNaN(d) ? String(t || "") :
          d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0")
          + " " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
      };
      const load = () => {
        if (!window.SemisSync || !SemisSync.history) { if (body) body.textContent = "동기화 모듈이 로드되지 않았습니다."; return; }
        if (body) body.textContent = "불러오는 중…";
        SemisSync.history(sel ? sel.value : "", 60).then(rows => {
          if (!body) return;
          if (!rows.length) { body.textContent = "보관된 변경 이력이 없습니다."; return; }
          body.innerHTML = `<table class="tbl"><thead><tr>
              <th style="width:130px">변경 시각</th><th>컬렉션</th>
              <th style="width:110px">건수</th><th>변경자</th><th style="width:90px"></th></tr></thead><tbody>`
            + rows.map(r => {
                const drop = Number(r.old_len) > 0 && Number(r.new_len) === 0;
                return `<tr${drop ? ' style="background:var(--danger-soft,#fef2f2)"' : ""}>
                  <td>${esc(fmt(r.changed_at))}</td>
                  <td>${esc(LABEL[r.key] || r.key)}</td>
                  <td>${r.old_len == null ? "-" : esc(String(r.old_len))} → ${r.new_len == null ? "-" : esc(String(r.new_len))}${drop ? ' <span class="badge badge-red">전량삭제</span>' : ""}</td>
                  <td style="font-size:.85rem;color:var(--text-3)">${esc(r.changed_by || "")}</td>
                  <td><button class="btn btn-ghost btn-sm" data-hist="${esc(String(r.id))}">복원</button></td></tr>`;
              }).join("")
            + "</tbody></table>";
          $$("#hist-body [data-hist]").forEach(b => {
            b.onclick = () => confirmModal("이 시점의 값으로 되돌립니다. 현재 값은 다시 이력에 보관됩니다. 계속하시겠습니까?", () => {
              SemisSync.restoreHistory(b.dataset.hist)
                .then(k => { toast((LABEL[k] || k) + " 데이터를 되돌렸습니다."); load(); })
                .catch(() => toast("복원에 실패했습니다.", true));
            });
          });
        }).catch(() => { if (body) body.textContent = "변경 이력을 불러오지 못했습니다."; });
      };
      if (sel) sel.onchange = load;
      const rb = $("#btn-hist-reload"); if (rb) rb.onclick = load;
      load();
    }

    {
      const g = D().gcal || {};
      const st = $("#gcal-state");
      if (st) st.innerHTML = g.enabled
        ? "현재: <b>사용 중</b>" + (g.calendarId ? " · " + esc(g.calendarId) : " · 캘린더 ID 미입력")
        : "현재: 사용 안 함";
      const gb = $("#btn-gcal");
      if (gb) gb.onclick = () => {
        if (window.SemisCalendar && SemisCalendar.gcalForm) SemisCalendar.gcalForm();
        else toast("일정관리 모듈이 로드되지 않았습니다.", true);
      };
    }

    const syncInfo = $("#sysinfo-sync");
    if (syncInfo) {
      const label = { online: "🟢 연결됨 (실시간)", syncing: "🟡 동기화 중", offline: "🔴 오프라인 (로컬 저장)", init: "⏳ 연결 중" };
      const refresh = () => { syncInfo.textContent = window.SemisSync ? (label[SemisSync.status] || SemisSync.status) : "미사용 (localStorage 전용)"; };
      refresh();
      $("#btn-sync-now").onclick = () => {
        if (!window.SemisSync) { toast("동기화 모듈이 로드되지 않았습니다.", true); return; }
        SemisSync.syncNow().then(() => { refresh(); toast("동기화되었습니다."); })
          .catch(() => { refresh(); toast("동기화 실패 — 네트워크를 확인하세요.", true); });
      };
    }
  }

  /* ── 저장소 관리 탭(시스템관리자 전용) ── */
  /* 한도 — 지금 쓰는 Supabase 요금제의 기본 제공량(supabase.com/pricing · 2026-12-29). 요금제는 화면을 열 때마다 서버(semis-logi-plan)에서 읽는다.
     파일은 조직 합산(SeMIS v2 포함), 데이터베이스는 프로젝트별. 목록에 없는 요금제(enterprise 등)는 이름만 보이고 한도는 표시하지 않는다 */
  const PLAN = {
    free: { name: "무료", file: 1024 ** 3, db: 500 * 1024 ** 2 },
    pro: { name: "Pro", file: 100 * 1024 ** 3, db: 8 * 1024 ** 3 },
    team: { name: "Team", file: 100 * 1024 ** 3, db: 8 * 1024 ** 3 }
  };
  const PLAN_ERR = { unset: "확인 키 미등록", key: "확인 키 만료 또는 권한 없음", busy: "요청이 많아 잠시 뒤 다시 확인" };
  const BUCKET_LABEL = { "semis-logi-files": "H:drive", "semis-files": "SeMIS v2" };
  const FRESH_MS = 24 * 3600 * 1000;
  const FOLDER_LABEL = {
    "notices": "공지 이미지", "attach": "공지 첨부", "schedules": "일정 메모 첨부",
    "minutes": "회의록 첨부", "minutes-sign": "회의록 서명", "files": "기타", "": "(루트)",
    "bbs1": "게시판 (전체 열람)", "bbs2": "게시판 (관리자 이상)", "bbs3": "게시판 (파트 이상)", "bbs4": "게시판 (시스템관리자)"
  };
  const folderName = (f) => FOLDER_LABEL[f] || f || "(루트)";

  function fmtBytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + " B";
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
    if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + " MB";
    return (n / 1024 / 1024 / 1024).toFixed(2) + " GB";
  }
  const pct = (used, limit) => Math.max(0, Math.min(100, (used / limit) * 100));
  const gaugeTone = (p) => (p >= 85 ? "danger" : p >= 60 ? "warn" : "ok");

  function storeSizes() {
    const d = D();
    const keys = (window.SemisSync && SemisSync.SYNC_KEYS) ? SemisSync.SYNC_KEYS : Object.keys(d);
    const rows = keys.map(k => {
      let bytes = 0;
      try { bytes = JSON.stringify(d[k] === undefined ? null : d[k]).length; } catch (e) { bytes = 0; }
      const v = d[k];
      return { key: k, bytes, count: Array.isArray(v) ? v.length : (v && typeof v === "object" ? Object.keys(v).length : null) };
    }).sort((a, b) => b.bytes - a.bytes);
    return { rows, total: rows.reduce((s, r) => s + r.bytes, 0) };
  }
  function referencedPaths() {
    const set = new Set();
    let json = "";
    try { json = JSON.stringify(D()); } catch (e) { return set; }
    const base = (window.SemisSync && SemisSync.PUBLIC_PREFIX) || "/object/public/semis-logi-files/";
    const tail = base.slice(base.indexOf("/object/public/"));
    const re = new RegExp(tail.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "([A-Za-z0-9._\\-]+(?:/[A-Za-z0-9._\\-]+)*)", "g");
    let m;
    while ((m = re.exec(json))) set.add(m[1]);
    return set;
  }
  function orphanFiles(files, refs, nowMs) {
    if (!refs || !refs.size) return [];
    const now = nowMs || Date.now();
    return files.filter(f => {
      if (refs.has(f.path)) return false;
      const t = Date.parse(f.updated || "");
      if (Number.isFinite(t) && now - t < FRESH_MS) return false;
      return true;
    });
  }
  /* limit 이 없으면(요금제 확인 전 · 실패) 사용량만 — 틀린 한도를 보이지 않는다 */
  function gaugeHTML(label, used, limit, note) {
    const p = limit ? pct(used, limit) : 0;
    return `<div class="st-gauge">
      <div class="st-gauge-head"><b>${esc(label)}</b>
        <span class="spacer"></span>
        <span class="st-gauge-num">${used === null ? "-" : esc(fmtBytes(used))}${limit ? ` <span>/ ${esc(fmtBytes(limit))}</span>` : ""}</span></div>
      ${limit ? `<div class="st-bar"><div class="st-bar-fill ${gaugeTone(p)}" style="width:${p.toFixed(1)}%"></div></div>` : ""}
      <div class="st-gauge-foot">${[limit && used !== null ? p.toFixed(1) + "% 사용" : "", esc(note || "")].filter(Boolean).join(" · ")}</div>
    </div>`;
  }
  /* 용량 칸 — st = { plan: 서버 답 | null(확인 중), use: semis_logi_usage 답 | null | false(못 받음), files: 파일 목록 | null | false, ss } */
  function capacityView(st) {
    const pl = st.plan, key = pl && pl.ok ? String(pl.plan) : "";
    const known = Object.prototype.hasOwnProperty.call(PLAN, key) ? PLAN[key] : null;
    const name = known ? known.name : key ? key.charAt(0).toUpperCase() + key.slice(1) : "";
    const note = !pl ? "요금제를 확인하는 중…"
      : known && st.use === false ? "실제 사용량을 받지 못해 한도와 견주지 않습니다."
      : known ? known.name + " 요금제 기본 제공량 기준입니다. 파일 한도는 SeMIS v2와 합산합니다."
      : key ? name + " 요금제는 계약별 한도라 표시하지 않습니다."
      : "요금제를 확인하지 못해 한도를 표시하지 않습니다(" + (PLAN_ERR[pl.error] || "응답 없음") + ").";
    const cnt = (n) => n + "개 파일";
    let file, db;
    if (st.use) {
      const b = st.use.files || {}, ids = Object.keys(b).sort((x, y) => b[y].bytes - b[x].bytes);
      file = { used: ids.reduce((s, k) => s + (Number(b[k].bytes) || 0), 0), limit: known && known.file,
        note: ids.map(k => (BUCKET_LABEL[k] || k) + " " + fmtBytes(b[k].bytes) + "(" + b[k].n + "개)").join(" · ") || cnt(0) };
      db = { used: Number(st.use.db) || 0, limit: known && known.db, note: "H:drive 자료 " + fmtBytes(st.ss.total) + " · 나머지는 SeMIS v2 · 변경 이력 · 서버 기록" };
    } else {
      /* 실제 사용량을 못 받으면 H:drive 몫만 — 합산 한도와 견주지 않는다 */
      const wait = st.use === null, fs = Array.isArray(st.files) ? st.files : null;
      file = { used: fs && !wait ? fs.reduce((s, f) => s + f.size, 0) : null, limit: null,
        note: wait || st.files === null ? "불러오는 중…" : fs ? "H:drive 파일만 · " + cnt(fs.length) : "조회 실패" };
      db = { used: wait ? null : st.ss.total, limit: null, note: wait ? "불러오는 중…" : "H:drive 자료만(근사치) · " + st.ss.rows.length + "개 컬렉션" };
    }
    return { name, note, warn: !!pl && (!key || st.use === false), file, db };
  }
  function renderStorageTab(box) {
    const ss = storeSizes();
    box.innerHTML = `
      <div class="card">
        <div class="card-title">${SeMIS.icon("database", 17)}<span>저장 용량 현황</span><span id="st-plan"></span><span class="spacer"></span>
          <button class="btn btn-ghost btn-sm" id="st-reload">${SeMIS.icon("refresh", 15)}<span>새로고침</span></button></div>
        <div class="st-gauges" id="st-gauges"></div>
        <p class="form-hint" id="st-plan-note" style="margin-top:10px"></p>
      </div>
      <div class="card">
        <div class="card-title">${SeMIS.icon("folder", 17)}<span>분류별 파일</span></div>
        <div id="st-folders" class="st-loading">파일 목록을 불러오는 중…</div>
      </div>
      <div class="card">
        <div class="card-title">${SeMIS.icon("trash", 17)}<span>미참조 파일 정리</span></div>
        <p class="form-hint" style="margin-bottom:12px">어느 기록에서도 참조하지 않는 파일입니다(업로드 24시간 이내 제외). <b>삭제는 되돌릴 수 없습니다.</b></p>
        <div id="st-orphans" class="st-loading">참조 관계를 확인하는 중…</div>
      </div>
      <div class="card">
        <div class="card-title">${SeMIS.icon("chart", 17)}<span>컬렉션별 데이터 용량</span></div>
        <table class="tbl st-tbl">
          <colgroup><col style="width:38%"><col style="width:22%"><col style="width:20%"><col style="width:20%"></colgroup>
          <thead><tr><th>컬렉션</th><th>항목 수</th><th>용량</th><th>비중</th></tr></thead>
          <tbody>${ss.rows.map(r => `<tr>
            <td>${esc(r.key)}</td>
            <td>${r.count === null ? "-" : esc(String(r.count)) + "건"}</td>
            <td>${esc(fmtBytes(r.bytes))}</td>
            <td>${ss.total ? ((r.bytes / ss.total) * 100).toFixed(1) : "0.0"}%</td></tr>`).join("")}
          </tbody>
          <tfoot><tr><th>합계</th><th></th><th>${esc(fmtBytes(ss.total))}</th><th>100%</th></tr></tfoot>
        </table>
      </div>`;
    $("#st-reload").onclick = () => renderStorageTab(box);
    loadStorage(box, loadCapacity(ss));
  }
  /* 요금제 · 실제 사용량 — 화면을 열 때와 새로고침 때마다 서버에서 새로 받는다(저장하지 않음). 돌려주는 함수로 파일 목록 결과를 받는다 */
  let capSeq = 0;
  function loadCapacity(ss) {
    const my = ++capSeq, st = { plan: null, use: null, files: null, ss };
    const paint = () => {
      const g = $("#st-gauges");
      if (!g || my !== capSeq) return;
      const v = capacityView(st);
      $("#st-plan").innerHTML = v.name ? `<span class="badge badge-blue">${esc(v.name)} 요금제</span>` : "";
      g.innerHTML = `<div id="st-file-gauge">${gaugeHTML("파일 스토리지", v.file.used, v.file.limit, v.file.note)}</div>
        <div id="st-db-gauge">${gaugeHTML("데이터베이스", v.db.used, v.db.limit, v.db.note)}</div>`;
      const n = $("#st-plan-note");
      n.textContent = v.note; n.classList.toggle("m-hide", !v.warn);
    };
    const S = window.SemisSync, get = (f) => { try { return Promise.resolve(f()); } catch (e) { return Promise.reject(e); } };
    get(() => S.planInfo()).then(d => { st.plan = d && typeof d === "object" ? d : { ok: false, error: "api" }; }, () => { st.plan = { ok: false, error: "api" }; }).then(paint);
    get(() => S.rpc("semis_logi_usage", {})).then(d => { st.use = d && d.ok ? d : false; }, () => { st.use = false; }).then(paint);
    paint();
    return (files) => { st.files = files; paint(); };
  }
  function loadStorage(box, onFiles) {
    const fail = (msg) => {
      ["#st-folders", "#st-orphans"].forEach(sel => {
        const el = $(sel); if (el) { el.className = ""; el.innerHTML = `<div class="empty">${esc(msg)}</div>`; }
      });
      onFiles(false);
    };
    if (!window.SemisSync || !SemisSync.listFiles) { fail("동기화 모듈이 로드되지 않아 조회할 수 없습니다."); return; }
    const bbsRefs = window.SemisBoard ? SemisBoard.fileRefs() : Promise.resolve([]);
    const eduRefs = SemisSync.rpc("semis_logi_edu_files", {}).then(d => (d && d.ok && Array.isArray(d.paths) ? d.paths : null)).catch(() => null);
    Promise.all([SemisSync.listFiles(), bbsRefs, eduRefs]).then(([files, bbs, edu]) => {
      if (!$("#st-folders")) return;
      const total = files.reduce((s, f) => s + f.size, 0);
      onFiles(files);
      const byFolder = {};
      files.forEach(f => {
        const k = f.folder || "";
        if (!byFolder[k]) byFolder[k] = { files: 0, bytes: 0 };
        byFolder[k].files++; byFolder[k].bytes += f.size;
      });
      const folders = Object.keys(byFolder).sort((a, b) => byFolder[b].bytes - byFolder[a].bytes);
      const fb = $("#st-folders");
      fb.className = "";
      fb.innerHTML = folders.length ? `<table class="tbl st-tbl">
        <colgroup><col style="width:44%"><col style="width:18%"><col style="width:20%"><col style="width:18%"></colgroup>
        <thead><tr><th>분류</th><th>파일 수</th><th>용량</th><th>비중</th></tr></thead>
        <tbody>${folders.map(k => `<tr>
          <td>${esc(folderName(k))} <span class="st-dim">${esc(k || "-")}</span></td>
          <td>${byFolder[k].files}개</td>
          <td>${esc(fmtBytes(byFolder[k].bytes))}</td>
          <td>${total ? ((byFolder[k].bytes / total) * 100).toFixed(1) : "0.0"}%</td></tr>`).join("")}
        </tbody></table>` : '<div class="empty">업로드된 파일이 없습니다.</div>';
      paintOrphans(box, files, bbs, edu);
    }).catch(() => fail("파일 목록을 불러오지 못했습니다. 네트워크를 확인하세요."));
  }
  /* 게시판 글이 쓰는 파일 · 이수 등록 제출 파일(eduTest · 같은 파일 첨부)은 공용 자료에 없어 서버 목록(bbs · edu)으로 더한다 — 하나라도 못 받았으면(null) 정리를 잠근다 */
  function paintOrphans(box, files, bbs, edu) {
    const refs = referencedPaths();
    const ob = $("#st-orphans");
    if (!ob) return;
    ob.className = "";
    if (!files.length) { ob.innerHTML = '<div class="empty">파일이 없습니다.</div>'; return; }
    const tail = "/object/public/semis-logi-files/";
    (Array.isArray(bbs) ? bbs : []).forEach(u => { const i = String(u).indexOf(tail); if (i >= 0) refs.add(String(u).slice(i + tail.length)); });
    (Array.isArray(edu) ? edu : []).forEach(p => refs.add(String(p)));
    if (!refs.size || bbs === null || edu === null) {
      ob.innerHTML = '<div class="empty">⚠️ 참조 관계를 확인하지 못해 정리 기능을 잠갔습니다. (오삭제 방지)</div>';
      return;
    }
    const orphans = orphanFiles(files, refs).sort((a, b) => b.size - a.size);
    if (!orphans.length) { ob.innerHTML = '<div class="empty">✅ 미참조 파일이 없습니다.</div>'; return; }
    const sum = orphans.reduce((s, f) => s + f.size, 0);
    ob.innerHTML = `
      <div class="st-orphan-head">
        미참조 <b>${orphans.length}개</b> · 합계 <b>${esc(fmtBytes(sum))}</b>
        <span class="spacer"></span>
        <label class="st-chk"><input type="checkbox" id="st-all"> 전체 선택</label>
        <button class="btn btn-danger btn-sm" id="st-del" disabled>선택 삭제</button>
      </div>
      <table class="tbl st-tbl">
        <colgroup><col style="width:40px"><col style="width:40%"><col style="width:20%"><col style="width:14%"><col style="width:16%"></colgroup>
        <thead><tr><th></th><th>파일</th><th>분류</th><th>용량</th><th>등록일</th></tr></thead>
        <tbody>${orphans.map(f => `<tr>
          <td><input type="checkbox" class="st-o" data-path="${esc(f.path)}" data-size="${f.size}"></td>
          <td><a href="${esc(f.url)}" target="_blank" rel="noopener" class="st-file">${esc(f.name)}</a></td>
          <td>${esc(folderName(f.folder))}</td>
          <td>${esc(fmtBytes(f.size))}</td>
          <td>${esc(String(f.updated).slice(0, 10))}</td></tr>`).join("")}
        </tbody></table>`;
    const boxes = () => $$("#st-orphans .st-o");
    const picked = () => boxes().filter(c => c.checked);
    const sync = () => {
      const n = picked().length;
      const btn = $("#st-del");
      btn.disabled = !n;
      btn.textContent = n ? "선택 " + n + "개 삭제" : "선택 삭제";
    };
    boxes().forEach(c => c.onchange = sync);
    $("#st-all").onchange = (e) => { boxes().forEach(c => { c.checked = e.target.checked; }); sync(); };
    $("#st-del").onclick = () => {
      const sel = picked();
      if (!sel.length) return;
      const bytes = sel.reduce((s, c) => s + Number(c.dataset.size || 0), 0);
      confirmModal(`파일 ${sel.length}개(${fmtBytes(bytes)})를 영구 삭제합니다. 되돌릴 수 없습니다. 계속하시겠습니까?`, () => {
        const paths = sel.map(c => c.dataset.path);
        Promise.all(paths.map(p => SemisSync.deleteFile(p).then(() => 1).catch(() => 0)))
          .then(res => {
            const ok = res.reduce((a, b) => a + b, 0);
            toast(ok === paths.length ? `${ok}개 파일을 삭제했습니다.` : `${ok}/${paths.length}개 삭제 — 일부는 실패했습니다.`, ok !== paths.length);
            renderStorageTab(box);
          });
      });
    };
  }

  window.SemisStorage = { fmtBytes, storeSizes, referencedPaths, orphanFiles, folderName, capacityView, PLAN, FRESH_MS };
  window.SemisDashFx = { zeroDays, openActions, tkItems, buildStatus };
})();
